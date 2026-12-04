use std::collections::HashSet;
use std::ffi::OsStr;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{Mutex, OnceLock};

use serde::{Deserialize, Serialize};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const ENCODER_PRIORITY: [(&str, &str, bool); 4] = [
    ("h264_nvenc", "NVIDIA NVENC", true),
    ("h264_amf", "AMD AMF", true),
    ("h264_qsv", "Intel QuickSync", true),
    ("libx264", "CPU Fallback (x264)", false),
];

const MISSING_FFMPEG_MESSAGE: &str = "FFmpeg não foi encontrado no sistema. Instale pelo terminal (winget install Gyan.FFmpeg) ou adicione o executável em src-tauri/binaries/.";

static ENCODER_CACHE: OnceLock<Mutex<Option<EncoderInfo>>> = OnceLock::new();

/// Metadata describing FFmpeg availability and the selected H.264 video encoder.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct EncoderInfo {
    pub ffmpeg_available: bool,
    pub ffmpeg_path: Option<String>,
    pub encoder_id: String,
    pub label: String,
    pub is_hardware: bool,
    pub diagnostic_message: Option<String>,
}

/// Creates a child [`Command`] that suppresses console windows on Windows.
pub fn hidden_command(program: impl AsRef<OsStr>) -> Command {
    #[allow(unused_mut)]
    let mut cmd = Command::new(program);
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd
}

fn candidate_sidecar_paths() -> Vec<PathBuf> {
    let file_names = ["ffmpeg.exe", "ffmpeg-x86_64-pc-windows-msvc.exe", "ffmpeg"];
    let mut paths = Vec::new();

    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            for name in file_names {
                paths.push(exe_dir.join(name));
                paths.push(exe_dir.join("binaries").join(name));
            }
        }
    }

    for rel in [
        "src-tauri/binaries/ffmpeg.exe",
        "src-tauri/binaries/ffmpeg-x86_64-pc-windows-msvc.exe",
        "binaries/ffmpeg.exe",
        "binaries/ffmpeg-x86_64-pc-windows-msvc.exe",
    ] {
        paths.push(PathBuf::from(rel));
    }

    paths
}

fn verify_ffmpeg_executable(candidate: &Path) -> bool {
    hidden_command(candidate)
        .arg("-version")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .is_ok_and(|status| status.success())
}

/// Resolves the FFmpeg executable from bundled sidecar folders or the system `PATH`.
pub fn resolve_ffmpeg_binary() -> Result<PathBuf, String> {
    for candidate in candidate_sidecar_paths() {
        if candidate.is_file() && verify_ffmpeg_executable(&candidate) {
            return Ok(candidate);
        }
    }

    for path_cmd in ["ffmpeg", "ffmpeg.exe"] {
        let candidate = PathBuf::from(path_cmd);
        if verify_ffmpeg_executable(&candidate) {
            return Ok(candidate);
        }
    }

    Err(MISSING_FFMPEG_MESSAGE.to_string())
}

/// Parses `ffmpeg -encoders` output and returns matching H.264 encoders in priority order.
pub fn parse_listed_encoders(ffmpeg_encoders_stdout: &str) -> Vec<(String, String, bool)> {
    let mut listed = HashSet::new();

    for line in ffmpeg_encoders_stdout.lines() {
        let trimmed = line.trim_start();
        if !trimmed.starts_with('V') {
            continue;
        }
        let mut parts = trimmed.split_whitespace();
        let Some(flags) = parts.next() else {
            continue;
        };
        if flags.len() < 6 {
            continue;
        }
        if let Some(encoder_name) = parts.next() {
            listed.insert(encoder_name);
        }
    }

    ENCODER_PRIORITY
        .iter()
        .filter(|(id, _, _)| listed.contains(*id))
        .map(|(id, label, is_hw)| ((*id).to_string(), (*label).to_string(), *is_hw))
        .collect()
}

/// Selects the highest-priority H.264 encoder present in `ffmpeg -encoders` output.
pub fn select_best_encoder_from_output(
    ffmpeg_encoders_stdout: &str,
) -> Option<(String, String, bool)> {
    parse_listed_encoders(ffmpeg_encoders_stdout)
        .into_iter()
        .next()
}

fn probe_encoder_runtime(ffmpeg_path: &Path, encoder_id: &str) -> bool {
    hidden_command(ffmpeg_path)
        .args([
            "-hide_banner",
            "-loglevel",
            "error",
            "-f",
            "lavfi",
            "-i",
            "color=c=black:s=256x256:r=30",
            "-frames:v",
            "1",
            "-pix_fmt",
            "yuv420p",
            "-c:v",
            encoder_id,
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

fn run_encoder_detection() -> EncoderInfo {
    let Ok(ffmpeg_path) = resolve_ffmpeg_binary() else {
        return EncoderInfo {
            ffmpeg_available: false,
            ffmpeg_path: None,
            encoder_id: "unavailable".to_string(),
            label: "FFmpeg ausente".to_string(),
            is_hardware: false,
            diagnostic_message: Some(MISSING_FFMPEG_MESSAGE.to_string()),
        };
    };

    let output = hidden_command(&ffmpeg_path)
        .args(["-hide_banner", "-encoders"])
        .stdin(Stdio::null())
        .output();

    let stdout = match output {
        Ok(res) if res.status.success() => String::from_utf8_lossy(&res.stdout).into_owned(),
        _ => {
            return EncoderInfo {
                ffmpeg_available: true,
                ffmpeg_path: Some(ffmpeg_path.display().to_string()),
                encoder_id: "libx264".to_string(),
                label: "CPU Fallback (x264)".to_string(),
                is_hardware: false,
                diagnostic_message: Some(
                    "Não foi possível listar encoders do FFmpeg; usando fallback CPU.".to_string(),
                ),
            };
        }
    };

    let candidates = parse_listed_encoders(&stdout);
    for (id, label, is_hw) in &candidates {
        if probe_encoder_runtime(&ffmpeg_path, id) {
            return EncoderInfo {
                ffmpeg_available: true,
                ffmpeg_path: Some(ffmpeg_path.display().to_string()),
                encoder_id: id.clone(),
                label: label.clone(),
                is_hardware: *is_hw,
                diagnostic_message: None,
            };
        }
    }

    let (fallback_id, fallback_label, fallback_hw) =
        candidates.into_iter().last().unwrap_or_else(|| {
            (
                "libx264".to_string(),
                "CPU Fallback (x264)".to_string(),
                false,
            )
        });

    EncoderInfo {
        ffmpeg_available: true,
        ffmpeg_path: Some(ffmpeg_path.display().to_string()),
        encoder_id: fallback_id,
        label: fallback_label,
        is_hardware: fallback_hw,
        diagnostic_message: Some(
            "Nenhum encoder de GPU respondeu ao teste; utilizando fallback CPU.".to_string(),
        ),
    }
}

/// Detects FFmpeg and the best usable H.264 encoder, caching positive detections.
pub fn detect_encoder_info() -> EncoderInfo {
    let cache = ENCODER_CACHE.get_or_init(|| Mutex::new(None));
    if let Ok(guard) = cache.lock() {
        if let Some(cached) = guard.as_ref() {
            return cached.clone();
        }
    }

    let detected = run_encoder_detection();
    if detected.ffmpeg_available {
        if let Ok(mut guard) = cache.lock() {
            *guard = Some(detected.clone());
        }
    }
    detected
}

/// Builds FFmpeg video encoding arguments sized for the target resolution and frame rate.
pub fn build_video_encoder_args(encoder_id: &str, resolution: &str, fps: u32) -> Vec<String> {
    let (bitrate, maxrate, bufsize) = match resolution {
        "720p" => ("8M", "10M", "16M"),
        _ => ("12M", "16M", "24M"),
    };
    let gop = (fps.max(1) * 2).to_string();

    let mut args = match encoder_id {
        "h264_nvenc" => vec![
            "-c:v".to_string(),
            "h264_nvenc".to_string(),
            "-preset".to_string(),
            "p4".to_string(),
            "-b:v".to_string(),
            bitrate.to_string(),
        ],
        "h264_amf" => vec![
            "-c:v".to_string(),
            "h264_amf".to_string(),
            "-usage".to_string(),
            "transcoding".to_string(),
            "-b:v".to_string(),
            bitrate.to_string(),
        ],
        "h264_qsv" => vec![
            "-c:v".to_string(),
            "h264_qsv".to_string(),
            "-preset".to_string(),
            "veryfast".to_string(),
            "-b:v".to_string(),
            bitrate.to_string(),
        ],
        _ => vec![
            "-c:v".to_string(),
            "libx264".to_string(),
            "-preset".to_string(),
            "ultrafast".to_string(),
            "-tune".to_string(),
            "zerolatency".to_string(),
            "-crf".to_string(),
            "23".to_string(),
        ],
    };

    args.extend([
        "-maxrate".to_string(),
        maxrate.to_string(),
        "-bufsize".to_string(),
        bufsize.to_string(),
        "-g".to_string(),
        gop,
    ]);

    args
}

/// Returns FFmpeg and hardware encoder metadata over Tauri v2 IPC.
#[tauri::command]
pub fn get_encoder_info() -> EncoderInfo {
    detect_encoder_info()
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE_ENCODERS_ALL: &str = r#"
Encoders:
 V..... = Video
 A..... = Audio
 ------
 V....D libx264              libx264 H.264 / AVC / MPEG-4 AVC
 V....D libx264rgb           libx264 H.264 / AVC RGB
 V....D h264_amf             AMD AMF H.264 Encoder
 V....D h264_nvenc           NVIDIA NVENC H.264 encoder
 V..... h264_qsv             H.264 / Intel Quick Sync Video
"#;

    #[test]
    fn prefers_nvenc_over_amf_qsv_and_libx264() {
        let best = select_best_encoder_from_output(SAMPLE_ENCODERS_ALL)
            .expect("should detect best encoder");
        assert_eq!(
            best,
            ("h264_nvenc".to_string(), "NVIDIA NVENC".to_string(), true)
        );

        let ordered = parse_listed_encoders(SAMPLE_ENCODERS_ALL);
        let ids: Vec<&str> = ordered.iter().map(|(id, _, _)| id.as_str()).collect();
        assert_eq!(ids, vec!["h264_nvenc", "h264_amf", "h264_qsv", "libx264"]);
    }

    #[test]
    fn falls_back_through_amf_qsv_and_libx264_in_order() {
        let amf_only = " V....D h264_qsv Intel QSV\n V....D h264_amf AMD AMF\n V....D libx264 CPU";
        assert_eq!(
            select_best_encoder_from_output(amf_only),
            Some(("h264_amf".to_string(), "AMD AMF".to_string(), true))
        );

        let qsv_only = " V....D libx264 CPU\n V..... h264_qsv Intel QSV";
        assert_eq!(
            select_best_encoder_from_output(qsv_only),
            Some(("h264_qsv".to_string(), "Intel QuickSync".to_string(), true))
        );

        let cpu_only = " V....D libx264 libx264 H.264";
        assert_eq!(
            select_best_encoder_from_output(cpu_only),
            Some((
                "libx264".to_string(),
                "CPU Fallback (x264)".to_string(),
                false
            ))
        );
    }

    #[test]
    fn ignores_libx264rgb_and_handles_empty_or_invalid_output() {
        let rgb_only = " V....D libx264rgb RGB only\n A....D aac AAC";
        assert_eq!(select_best_encoder_from_output(rgb_only), None);
        assert_eq!(select_best_encoder_from_output(""), None);
        assert_eq!(
            select_best_encoder_from_output("not an encoder table"),
            None
        );
    }

    #[test]
    fn builds_expected_video_args_for_resolutions_and_encoders() {
        let nvenc_1080 = build_video_encoder_args("h264_nvenc", "1080p", 60);
        assert!(nvenc_1080.windows(2).any(|w| w == ["-c:v", "h264_nvenc"]));
        assert!(nvenc_1080.windows(2).any(|w| w == ["-b:v", "12M"]));
        assert!(nvenc_1080.windows(2).any(|w| w == ["-g", "120"]));

        let x264_720 = build_video_encoder_args("libx264", "720p", 30);
        assert!(x264_720.windows(2).any(|w| w == ["-c:v", "libx264"]));
        assert!(x264_720.windows(2).any(|w| w == ["-maxrate", "10M"]));
        assert!(x264_720.windows(2).any(|w| w == ["-g", "60"]));
    }
}
