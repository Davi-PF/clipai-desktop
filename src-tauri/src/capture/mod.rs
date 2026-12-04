pub mod audio_loopback;
pub mod config;
pub mod game_detector;
pub mod segments;

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Child, Stdio};
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant};

use chrono::Utc;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, Runtime, State};
use uuid::Uuid;

use self::audio_loopback::{start_wasapi_audio_stream, AudioLoopbackHandle};
use self::config::{
    buffer_dir_path, clips_dir_path, config_file_path, load_config_from_file, save_config_to_file,
    RecordingConfig,
};
use self::game_detector::detect_active_game;
use self::segments::{
    build_concat_manifest, collect_buffer_segments, compute_segment_wrap,
    select_chronological_segments, SEGMENT_DURATION_SECS,
};
use crate::encoder::{build_video_encoder_args, detect_encoder_info, hidden_command};
use crate::hotkey::register_capture_hotkey;
use crate::tray::sync_tray_menu_state;

pub const CLIP_SAVED_EVENT: &str = "clip:saved";
pub const CLIP_ERROR_EVENT: &str = "clip:error";
pub const RECORDING_STATUS_EVENT: &str = "recording:status-changed";

const CLIPS_INDEX_FILE: &str = "clips_index.json";

/// Metadata for a saved local `.mp4` replay clip.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LocalClip {
    pub id: String,
    pub file_path: String,
    pub file_name: String,
    pub file_size_bytes: u64,
    pub duration_secs: u32,
    pub detected_game: String,
    pub created_at: String,
}

/// Live status snapshot of the circular Replay Buffer engine.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RecordingStatus {
    pub is_recording: bool,
    pub config: RecordingConfig,
    pub active_encoder: Option<String>,
    pub buffer_dir: String,
    pub clips_dir: String,
    pub last_error: Option<String>,
}

struct ActiveBufferProcess {
    child: Child,
    audio_handle: Option<AudioLoopbackHandle>,
}

struct ReplayRuntimeState {
    config: RecordingConfig,
    config_path: PathBuf,
    buffer_dir: PathBuf,
    clips_dir: PathBuf,
    active_process: Option<ActiveBufferProcess>,
    active_encoder: Option<String>,
    last_error: Option<String>,
}

/// Thread-safe Tauri state managing the circular Replay Buffer and local clips directory.
pub struct ReplayBufferManager {
    runtime: Mutex<ReplayRuntimeState>,
    save_lock: Mutex<()>,
}

impl ReplayBufferManager {
    /// Initializes the manager from persisted configuration on disk.
    pub fn load_or_default() -> Self {
        let cfg_path = config_file_path();
        let config = load_config_from_file(&cfg_path);
        Self {
            runtime: Mutex::new(ReplayRuntimeState {
                config,
                config_path: cfg_path,
                buffer_dir: buffer_dir_path(),
                clips_dir: clips_dir_path(),
                active_process: None,
                active_encoder: None,
                last_error: None,
            }),
            save_lock: Mutex::new(()),
        }
    }

    fn snapshot_from_state(state: &mut ReplayRuntimeState) -> RecordingStatus {
        if let Some(active) = state.active_process.as_mut() {
            if let Ok(Some(_)) = active.child.try_wait() {
                state.active_process = None;
                state.active_encoder = None;
            }
        }

        RecordingStatus {
            is_recording: state.active_process.is_some(),
            config: state.config.clone(),
            active_encoder: state.active_encoder.clone(),
            buffer_dir: state.buffer_dir.display().to_string(),
            clips_dir: state.clips_dir.display().to_string(),
            last_error: state.last_error.clone(),
        }
    }

    /// Returns the current live recording status snapshot.
    pub fn status(&self) -> RecordingStatus {
        match self.runtime.lock() {
            Ok(mut guard) => Self::snapshot_from_state(&mut guard),
            Err(_) => RecordingStatus {
                is_recording: false,
                config: RecordingConfig::default(),
                active_encoder: None,
                buffer_dir: buffer_dir_path().display().to_string(),
                clips_dir: clips_dir_path().display().to_string(),
                last_error: Some("Falha interna ao ler o estado de gravação.".to_string()),
            },
        }
    }

    /// Stores a non-fatal diagnostic message on the runtime state.
    pub fn set_last_error(&self, message: Option<String>) {
        if let Ok(mut guard) = self.runtime.lock() {
            guard.last_error = message;
        }
    }

    /// Validates, persists, and applies updated recording preferences.
    pub fn update_config(&self, next_config: RecordingConfig) -> Result<RecordingStatus, String> {
        let mut guard = self
            .runtime
            .lock()
            .map_err(|_| "Falha interna ao atualizar configuração.".to_string())?;
        let saved = save_config_to_file(&guard.config_path, &next_config)?;
        guard.config = saved;
        guard.last_error = None;
        Ok(Self::snapshot_from_state(&mut guard))
    }

    /// Starts the background FFmpeg circular Replay Buffer process.
    pub fn start(&self) -> Result<RecordingStatus, String> {
        let encoder = detect_encoder_info();
        if !encoder.ffmpeg_available {
            return Err(encoder.diagnostic_message.unwrap_or_else(|| {
                "FFmpeg não está disponível para iniciar o Replay Buffer.".to_string()
            }));
        }
        let ffmpeg_path = PathBuf::from(
            encoder
                .ffmpeg_path
                .as_deref()
                .ok_or_else(|| "Caminho do executável FFmpeg indisponível.".to_string())?,
        );

        let mut guard = self
            .runtime
            .lock()
            .map_err(|_| "Falha interna ao iniciar o Replay Buffer.".to_string())?;

        if guard.active_process.is_some() {
            return Ok(Self::snapshot_from_state(&mut guard));
        }

        reset_directory(&guard.buffer_dir)?;
        fs::create_dir_all(&guard.clips_dir)
            .map_err(|err| format!("Não foi possível preparar a pasta de clipes: {err}"))?;

        let use_ddagrab = probe_ddagrab_available(&ffmpeg_path);
        let audio_stream = start_wasapi_audio_stream(guard.config.capture_mic);
        let audio_port = audio_stream.as_ref().map(|(port, _)| *port);
        let audio_handle = audio_stream.map(|(_, handle)| handle);

        let args = build_buffer_ffmpeg_args(
            &guard.config,
            &encoder.encoder_id,
            &guard.buffer_dir,
            use_ddagrab,
            audio_port,
        );

        let mut child = hidden_command(&ffmpeg_path)
            .args(&args)
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|err| format!("Não foi possível iniciar o processo FFmpeg: {err}"))?;

        thread::sleep(Duration::from_millis(350));
        if let Ok(Some(exit_status)) = child.try_wait() {
            drop(audio_handle);
            let _ = fs::remove_dir_all(&guard.buffer_dir);
            return Err(format!(
                "O gravador FFmpeg encerrou inesperadamente (código {exit_status})."
            ));
        }

        guard.active_process = Some(ActiveBufferProcess {
            child,
            audio_handle,
        });
        guard.active_encoder = Some(encoder.label);
        guard.last_error = None;

        Ok(Self::snapshot_from_state(&mut guard))
    }

    /// Stops any active FFmpeg Replay Buffer child process and removes temporary segments.
    pub fn stop(&self) -> RecordingStatus {
        let (active_process, buffer_dir) = {
            let Ok(mut guard) = self.runtime.lock() else {
                return self.status();
            };
            guard.active_encoder = None;
            (guard.active_process.take(), guard.buffer_dir.clone())
        };

        if let Some(mut active) = active_process {
            terminate_ffmpeg_child(&mut active.child);
            if let Some(mut audio) = active.audio_handle {
                audio.stop();
            }
        }

        let _ = fs::remove_dir_all(&buffer_dir);
        self.status()
    }

    /// Concatenates the latest ring-buffer segments into a local `.mp4` clip without re-encoding.
    pub fn save_clip(&self) -> Result<LocalClip, String> {
        let detected_game = detect_active_game();
        let _save_guard = self
            .save_lock
            .lock()
            .map_err(|_| "Falha interna ao sincronizar salvamento do clipe.".to_string())?;

        let (config, buffer_dir, clips_dir) = {
            let mut guard = self
                .runtime
                .lock()
                .map_err(|_| "Falha interna ao consultar o buffer.".to_string())?;
            let status = Self::snapshot_from_state(&mut guard);
            if !status.is_recording {
                return Err("Inicie o Replay Buffer antes de salvar um clipe.".to_string());
            }
            (
                guard.config.clone(),
                guard.buffer_dir.clone(),
                guard.clips_dir.clone(),
            )
        };

        let encoder = detect_encoder_info();
        let ffmpeg_path = encoder
            .ffmpeg_path
            .ok_or_else(|| "FFmpeg indisponível para exportar o clipe.".to_string())?;

        let all_segments = collect_buffer_segments(&buffer_dir);
        let selected = select_chronological_segments(&all_segments, config.buffer_duration_secs);
        if selected.is_empty() {
            return Err(
                "O Replay Buffer ainda está gravando o primeiro bloco (aguarde alguns segundos)."
                    .to_string(),
            );
        }

        fs::create_dir_all(&clips_dir)
            .map_err(|err| format!("Não foi possível criar a pasta de clipes: {err}"))?;

        let staging_dir = buffer_dir.join(format!("staging_{}", Uuid::new_v4().simple()));
        fs::create_dir_all(&staging_dir)
            .map_err(|err| format!("Não foi possível preparar segmentos temporários: {err}"))?;

        let staged_paths = copy_segments_to_staging(&selected, &staging_dir)?;
        let manifest_path = staging_dir.join("list.txt");
        let manifest = build_concat_manifest(&staged_paths);
        fs::write(&manifest_path, manifest)
            .map_err(|err| format!("Não foi possível gerar lista de concatenação: {err}"))?;

        let now = Utc::now();
        let clip_id = Uuid::new_v4().to_string();
        let file_name = format!("clip_{}.mp4", now.format("%Y%m%d_%H%M%S_%3f"));
        let output_path = clips_dir.join(&file_name);

        let concat_output = hidden_command(&ffmpeg_path)
            .args([
                "-hide_banner",
                "-loglevel",
                "error",
                "-y",
                "-f",
                "concat",
                "-safe",
                "0",
                "-i",
                &manifest_path.to_string_lossy(),
                "-c",
                "copy",
                "-bsf:a",
                "aac_adtstoasc",
                "-movflags",
                "+faststart",
                &output_path.to_string_lossy(),
            ])
            .stdin(Stdio::null())
            .output();

        let _ = fs::remove_dir_all(&staging_dir);

        let output = concat_output
            .map_err(|err| format!("Falha ao executar concatenação no FFmpeg: {err}"))?;
        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(format!("Não foi possível montar o arquivo MP4: {stderr}"));
        }

        let file_size_bytes = fs::metadata(&output_path)
            .map(|meta| meta.len())
            .unwrap_or(0);
        if file_size_bytes == 0 {
            let _ = fs::remove_file(&output_path);
            return Err("O arquivo MP4 exportado ficou vazio.".to_string());
        }

        let estimated_duration = ((staged_paths.len() as u32) * SEGMENT_DURATION_SECS)
            .min(config.buffer_duration_secs)
            .max(1);

        let clip = LocalClip {
            id: clip_id,
            file_path: output_path.display().to_string(),
            file_name,
            file_size_bytes,
            duration_secs: estimated_duration,
            detected_game,
            created_at: now.to_rfc3339(),
        };

        let mut clips = load_clips_index(&clips_dir);
        clips.insert(0, clip.clone());
        save_clips_index(&clips_dir, &clips)?;

        Ok(clip)
    }

    /// Lists all existing local `.mp4` replay clips ordered from newest to oldest.
    pub fn list_clips(&self) -> Result<Vec<LocalClip>, String> {
        let clips_dir = {
            let guard = self
                .runtime
                .lock()
                .map_err(|_| "Falha interna ao listar clipes locais.".to_string())?;
            guard.clips_dir.clone()
        };

        let clips = load_clips_index(&clips_dir);
        let existing: Vec<LocalClip> = clips
            .into_iter()
            .filter(|clip| Path::new(&clip.file_path).is_file())
            .collect();

        if clips_dir.is_dir() {
            let _ = save_clips_index(&clips_dir, &existing);
        }

        Ok(existing)
    }

    /// Deletes a saved local `.mp4` clip file and removes its index entry.
    pub fn delete_clip(&self, clip_id: &str) -> Result<(), String> {
        let clips_dir = {
            let guard = self
                .runtime
                .lock()
                .map_err(|_| "Falha interna ao excluir clipe.".to_string())?;
            guard.clips_dir.clone()
        };

        let mut clips = load_clips_index(&clips_dir);
        let Some(pos) = clips.iter().position(|clip| clip.id == clip_id) else {
            return Err("Clipe local não encontrado.".to_string());
        };

        let target = clips.remove(pos);
        let target_path = PathBuf::from(&target.file_path);

        if target_path.starts_with(&clips_dir) && target_path.is_file() {
            fs::remove_file(&target_path)
                .map_err(|err| format!("Não foi possível remover o arquivo do clipe: {err}"))?;
        }

        save_clips_index(&clips_dir, &clips)
    }
}

fn reset_directory(dir: &Path) -> Result<(), String> {
    if dir.exists() {
        let _ = fs::remove_dir_all(dir);
    }
    fs::create_dir_all(dir)
        .map_err(|err| format!("Não foi possível criar diretório temporário do buffer: {err}"))
}

fn copy_segments_to_staging(
    selected: &[PathBuf],
    staging_dir: &Path,
) -> Result<Vec<PathBuf>, String> {
    let mut staged = Vec::with_capacity(selected.len());
    for (idx, src) in selected.iter().enumerate() {
        let dest = staging_dir.join(format!("part_{idx:03}.ts"));
        fs::copy(src, &dest)
            .map_err(|err| format!("Não foi possível copiar segmento do buffer: {err}"))?;
        staged.push(dest);
    }
    Ok(staged)
}

fn terminate_ffmpeg_child(child: &mut Child) {
    if let Some(mut stdin) = child.stdin.take() {
        let _ = stdin.write_all(b"q\n");
        let _ = stdin.flush();
    }

    let deadline = Instant::now() + Duration::from_millis(1500);
    while Instant::now() < deadline {
        if let Ok(Some(_)) = child.try_wait() {
            return;
        }
        thread::sleep(Duration::from_millis(50));
    }

    let _ = child.kill();
    let _ = child.wait();
}

fn probe_ddagrab_available(ffmpeg_path: &Path) -> bool {
    hidden_command(ffmpeg_path)
        .args([
            "-hide_banner",
            "-loglevel",
            "error",
            "-f",
            "lavfi",
            "-i",
            "ddagrab=framerate=30:draw_mouse=1",
            "-vf",
            "hwdownload,format=bgra",
            "-frames:v",
            "1",
            "-f",
            "null",
            "-",
        ])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .is_ok_and(|status| status.success())
}

fn build_buffer_ffmpeg_args(
    config: &RecordingConfig,
    encoder_id: &str,
    buffer_dir: &Path,
    use_ddagrab: bool,
    audio_port: Option<u16>,
) -> Vec<String> {
    let fps_str = config.fps.to_string();
    let height = config.target_height();
    let mut args = vec![
        "-hide_banner".to_string(),
        "-loglevel".to_string(),
        "error".to_string(),
    ];

    if use_ddagrab {
        args.extend([
            "-f".to_string(),
            "lavfi".to_string(),
            "-i".to_string(),
            format!("ddagrab=framerate={fps_str}:draw_mouse=1"),
        ]);
    } else {
        args.extend([
            "-f".to_string(),
            "gdigrab".to_string(),
            "-framerate".to_string(),
            fps_str,
            "-draw_mouse".to_string(),
            "1".to_string(),
            "-i".to_string(),
            "desktop".to_string(),
        ]);
    }

    if let Some(port) = audio_port {
        args.extend([
            "-f".to_string(),
            "f32le".to_string(),
            "-ar".to_string(),
            "48000".to_string(),
            "-ac".to_string(),
            "2".to_string(),
            "-i".to_string(),
            format!("tcp://127.0.0.1:{port}"),
        ]);
    } else {
        args.extend([
            "-f".to_string(),
            "lavfi".to_string(),
            "-i".to_string(),
            "anullsrc=channel_layout=stereo:sample_rate=48000".to_string(),
        ]);
    }

    let vf = if use_ddagrab {
        format!("hwdownload,format=bgra,scale=-2:{height},format=yuv420p")
    } else {
        format!("scale='trunc(oh*a/2)*2':{height},format=yuv420p")
    };

    args.extend(["-vf".to_string(), vf]);
    args.extend(build_video_encoder_args(
        encoder_id,
        &config.resolution,
        config.fps,
    ));

    let wrap = compute_segment_wrap(config.buffer_duration_secs).to_string();
    let segment_pattern = buffer_dir
        .join("seg_%03d.ts")
        .to_string_lossy()
        .into_owned();

    args.extend([
        "-c:a".to_string(),
        "aac".to_string(),
        "-b:a".to_string(),
        "160k".to_string(),
        "-f".to_string(),
        "segment".to_string(),
        "-segment_time".to_string(),
        SEGMENT_DURATION_SECS.to_string(),
        "-segment_wrap".to_string(),
        wrap,
        "-segment_format".to_string(),
        "mpegts".to_string(),
        "-reset_timestamps".to_string(),
        "1".to_string(),
        "-y".to_string(),
        segment_pattern,
    ]);

    args
}

fn load_clips_index(clips_dir: &Path) -> Vec<LocalClip> {
    let index_path = clips_dir.join(CLIPS_INDEX_FILE);
    let Ok(raw) = fs::read_to_string(index_path) else {
        return Vec::new();
    };
    serde_json::from_str::<Vec<LocalClip>>(&raw).unwrap_or_default()
}

fn save_clips_index(clips_dir: &Path, clips: &[LocalClip]) -> Result<(), String> {
    fs::create_dir_all(clips_dir)
        .map_err(|err| format!("Não foi possível criar pasta de índice dos clipes: {err}"))?;
    let json = serde_json::to_string_pretty(clips)
        .map_err(|err| format!("Não foi possível serializar lista de clipes: {err}"))?;
    fs::write(clips_dir.join(CLIPS_INDEX_FILE), json)
        .map_err(|err| format!("Não foi possível gravar índice de clipes: {err}"))
}

fn broadcast_status<R: Runtime>(app: &AppHandle<R>, status: &RecordingStatus) {
    sync_tray_menu_state(app, status.is_recording, &status.config.hotkey);
    let _ = app.emit(RECORDING_STATUS_EVENT, status);
}

/// Gracefully stops any active Replay Buffer process before application shutdown.
pub fn shutdown_replay_buffer<R: Runtime>(app: &AppHandle<R>) {
    let manager = app.state::<ReplayBufferManager>();
    let _ = manager.stop();
}

/// Toggles Replay Buffer state from the Windows System Tray menu.
pub fn toggle_replay_buffer_from_tray<R: Runtime>(app: &AppHandle<R>) {
    let manager = app.state::<ReplayBufferManager>();
    let current = manager.status();
    if current.is_recording {
        let next = manager.stop();
        broadcast_status(app, &next);
    } else {
        match manager.start() {
            Ok(next) => broadcast_status(app, &next),
            Err(message) => {
                manager.set_last_error(Some(message.clone()));
                let snapshot = manager.status();
                broadcast_status(app, &snapshot);
                let _ = app.emit(CLIP_ERROR_EVENT, message);
            }
        }
    }
}

/// Runs `save_replay_clip` on a background thread and emits `"clip:saved"` or `"clip:error"`.
pub fn trigger_save_clip_async<R: Runtime>(app: AppHandle<R>) {
    thread::spawn(move || {
        let manager = app.state::<ReplayBufferManager>();
        match manager.save_clip() {
            Ok(clip) => {
                let _ = app.emit(CLIP_SAVED_EVENT, &clip);
            }
            Err(message) => {
                let _ = app.emit(CLIP_ERROR_EVENT, message);
            }
        }
    });
}

/// Returns the current Replay Buffer status snapshot over Tauri v2 IPC.
#[tauri::command]
pub fn get_recording_status(manager: State<'_, ReplayBufferManager>) -> RecordingStatus {
    manager.status()
}

/// Starts the background Replay Buffer over Tauri v2 IPC.
#[tauri::command]
pub fn start_replay_buffer<R: Runtime>(
    app: AppHandle<R>,
    manager: State<'_, ReplayBufferManager>,
) -> Result<RecordingStatus, String> {
    let status = manager.start()?;
    broadcast_status(&app, &status);
    Ok(status)
}

/// Stops the background Replay Buffer and removes temporary segments over Tauri v2 IPC.
#[tauri::command]
pub fn stop_replay_buffer<R: Runtime>(
    app: AppHandle<R>,
    manager: State<'_, ReplayBufferManager>,
) -> RecordingStatus {
    let status = manager.stop();
    broadcast_status(&app, &status);
    status
}

/// Updates and persists recording preferences and re-registers the global shortcut if changed.
#[tauri::command]
pub fn update_recording_config<R: Runtime>(
    app: AppHandle<R>,
    manager: State<'_, ReplayBufferManager>,
    config: RecordingConfig,
) -> Result<RecordingStatus, String> {
    let previous = manager.status().config;
    let normalized = config.validate()?;

    if previous.hotkey != normalized.hotkey {
        if let Err(err) = register_capture_hotkey(&app, &normalized.hotkey) {
            let _ = register_capture_hotkey(&app, &previous.hotkey);
            return Err(err);
        }
    }

    let was_recording = manager.status().is_recording;
    let needs_restart = was_recording
        && (previous.buffer_duration_secs != normalized.buffer_duration_secs
            || previous.resolution != normalized.resolution
            || previous.fps != normalized.fps
            || previous.capture_mic != normalized.capture_mic);

    let mut status = manager.update_config(normalized)?;
    if needs_restart {
        let _ = manager.stop();
        status = manager.start()?;
    }

    broadcast_status(&app, &status);
    Ok(status)
}

/// Saves the active Replay Buffer into a local `.mp4` file and emits `"clip:saved"`.
#[tauri::command]
pub fn save_replay_clip<R: Runtime>(
    app: AppHandle<R>,
    manager: State<'_, ReplayBufferManager>,
) -> Result<LocalClip, String> {
    let clip = manager.save_clip()?;
    let _ = app.emit(CLIP_SAVED_EVENT, &clip);
    Ok(clip)
}

/// Lists saved local `.mp4` replay clips over Tauri v2 IPC.
#[tauri::command]
pub fn list_local_clips(manager: State<'_, ReplayBufferManager>) -> Result<Vec<LocalClip>, String> {
    manager.list_clips()
}

/// Deletes a saved local `.mp4` replay clip over Tauri v2 IPC.
#[tauri::command]
pub fn delete_local_clip(
    manager: State<'_, ReplayBufferManager>,
    clip_id: String,
) -> Result<(), String> {
    manager.delete_clip(&clip_id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_ddagrab_and_gdigrab_ffmpeg_arguments_cleanly() {
        let cfg = RecordingConfig {
            buffer_duration_secs: 60,
            resolution: "720p".to_string(),
            fps: 60,
            hotkey: "F8".to_string(),
            capture_mic: false,
        };
        let dir = PathBuf::from("C:/temp/clipai-buffer");

        let dda_args = build_buffer_ffmpeg_args(&cfg, "h264_nvenc", &dir, true, Some(51234));
        assert!(dda_args
            .iter()
            .any(|arg| arg.contains("ddagrab=framerate=60")));
        assert!(dda_args.iter().any(|arg| arg == "tcp://127.0.0.1:51234"));
        assert!(dda_args.windows(2).any(|w| w == ["-segment_wrap", "14"]));

        let gdi_args = build_buffer_ffmpeg_args(&cfg, "libx264", &dir, false, None);
        assert!(gdi_args.windows(2).any(|w| w == ["-f", "gdigrab"]));
        assert!(gdi_args
            .iter()
            .any(|arg| arg == "anullsrc=channel_layout=stereo:sample_rate=48000"));
    }

    #[test]
    fn clips_index_persists_and_filters_deleted_files() {
        let temp_dir = std::env::temp_dir().join(format!("clipai_clips_{}", Uuid::new_v4()));
        fs::create_dir_all(&temp_dir).expect("temp dir should be created");

        let clip_file = temp_dir.join("clip_test.mp4");
        fs::write(&clip_file, b"mp4-bytes").expect("mock mp4 should be written");

        let clip = LocalClip {
            id: "clip-1".to_string(),
            file_path: clip_file.display().to_string(),
            file_name: "clip_test.mp4".to_string(),
            file_size_bytes: 9,
            duration_secs: 30,
            detected_game: "Valorant".to_string(),
            created_at: "2026-12-03T23:45:00Z".to_string(),
        };

        save_clips_index(&temp_dir, std::slice::from_ref(&clip)).expect("index should save");
        let loaded = load_clips_index(&temp_dir);
        assert_eq!(loaded, vec![clip]);

        let _ = fs::remove_dir_all(&temp_dir);
    }
}
