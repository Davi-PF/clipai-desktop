use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

pub const APP_DIR_NAME: &str = "com.clipai.desktop";

/// Persistent user preferences for the circular Replay Buffer and global capture hotkey.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RecordingConfig {
    pub buffer_duration_secs: u32,
    pub resolution: String,
    pub fps: u32,
    pub hotkey: String,
    pub capture_mic: bool,
}

impl Default for RecordingConfig {
    fn default() -> Self {
        Self {
            buffer_duration_secs: 30,
            resolution: "1080p".to_string(),
            fps: 60,
            hotkey: "F8".to_string(),
            capture_mic: false,
        }
    }
}

impl RecordingConfig {
    /// Validates configuration constraints and returns a normalized copy.
    pub fn validate(&self) -> Result<Self, String> {
        if !matches!(self.buffer_duration_secs, 30 | 60) {
            return Err("A duração do Replay Buffer deve ser 30s ou 60s.".to_string());
        }

        let normalized_resolution = self.resolution.trim().to_ascii_lowercase();
        if !matches!(normalized_resolution.as_str(), "720p" | "1080p") {
            return Err("A resolução deve ser 720p ou 1080p.".to_string());
        }

        if !matches!(self.fps, 30 | 60) {
            return Err("A taxa de quadros deve ser 30 FPS ou 60 FPS.".to_string());
        }

        let normalized_hotkey = self.hotkey.trim();
        if normalized_hotkey.is_empty()
            || normalized_hotkey.chars().any(|ch| ch.is_control())
            || normalized_hotkey.len() > 64
        {
            return Err("Informe um atalho global válido (ex.: F8).".to_string());
        }

        Ok(Self {
            buffer_duration_secs: self.buffer_duration_secs,
            resolution: normalized_resolution,
            fps: self.fps,
            hotkey: normalized_hotkey.to_string(),
            capture_mic: self.capture_mic,
        })
    }

    /// Returns the target vertical resolution in pixels (`720` or `1080`).
    pub fn target_height(&self) -> u32 {
        if self.resolution == "720p" {
            720
        } else {
            1080
        }
    }
}

/// Base local application data directory (`%LOCALAPPDATA%/com.clipai.desktop`).
pub fn app_data_dir() -> PathBuf {
    dirs::data_local_dir()
        .unwrap_or_else(std::env::temp_dir)
        .join(APP_DIR_NAME)
}

/// Path to the persistent recording configuration JSON file.
pub fn config_file_path() -> PathBuf {
    app_data_dir().join("config.json")
}

/// Directory where saved `.mp4` replay clips are stored locally.
pub fn clips_dir_path() -> PathBuf {
    app_data_dir().join("clips")
}

/// Temporary directory holding circular MPEG-TS buffer segments (`%TEMP%/clipai-buffer`).
pub fn buffer_dir_path() -> PathBuf {
    std::env::temp_dir().join("clipai-buffer")
}

/// Loads `RecordingConfig` from disk, returning `Default` when missing or invalid.
pub fn load_config_from_file(path: &Path) -> RecordingConfig {
    let Ok(contents) = fs::read_to_string(path) else {
        return RecordingConfig::default();
    };
    let Ok(parsed) = serde_json::from_str::<RecordingConfig>(&contents) else {
        return RecordingConfig::default();
    };
    parsed.validate().unwrap_or_default()
}

/// Validates and persists `RecordingConfig` to disk as pretty JSON.
pub fn save_config_to_file(
    path: &Path,
    config: &RecordingConfig,
) -> Result<RecordingConfig, String> {
    let validated = config.validate()?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|err| format!("Não foi possível criar pasta de configuração: {err}"))?;
    }
    let json = serde_json::to_string_pretty(&validated)
        .map_err(|err| format!("Não foi possível serializar a configuração: {err}"))?;
    fs::write(path, json)
        .map_err(|err| format!("Não foi possível salvar a configuração em disco: {err}"))?;
    Ok(validated)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_config_matches_sprint2_specification() {
        let cfg = RecordingConfig::default();
        assert_eq!(cfg.buffer_duration_secs, 30);
        assert_eq!(cfg.resolution, "1080p");
        assert_eq!(cfg.fps, 60);
        assert_eq!(cfg.hotkey, "F8");
        assert!(!cfg.capture_mic);
        assert_eq!(cfg.target_height(), 1080);
    }

    #[test]
    fn validate_accepts_valid_variants_and_rejects_invalid_values() {
        let valid = RecordingConfig {
            buffer_duration_secs: 60,
            resolution: "720P".to_string(),
            fps: 30,
            hotkey: " F9 ".to_string(),
            capture_mic: true,
        }
        .validate()
        .expect("valid configuration should pass");

        assert_eq!(valid.resolution, "720p");
        assert_eq!(valid.hotkey, "F9");
        assert_eq!(valid.target_height(), 720);

        let bad_duration = RecordingConfig {
            buffer_duration_secs: 45,
            ..RecordingConfig::default()
        };
        assert!(bad_duration.validate().is_err());

        let bad_res = RecordingConfig {
            resolution: "4k".to_string(),
            ..RecordingConfig::default()
        };
        assert!(bad_res.validate().is_err());

        let bad_fps = RecordingConfig {
            fps: 144,
            ..RecordingConfig::default()
        };
        assert!(bad_fps.validate().is_err());

        let bad_hotkey = RecordingConfig {
            hotkey: "   ".to_string(),
            ..RecordingConfig::default()
        };
        assert!(bad_hotkey.validate().is_err());
    }

    #[test]
    fn config_persists_and_reloads_roundtrip() {
        let temp_dir = std::env::temp_dir().join(format!("clipai_cfg_{}", uuid::Uuid::new_v4()));
        let cfg_path = temp_dir.join("config.json");

        assert_eq!(load_config_from_file(&cfg_path), RecordingConfig::default());

        let updated = RecordingConfig {
            buffer_duration_secs: 60,
            resolution: "720p".to_string(),
            fps: 30,
            hotkey: "F9".to_string(),
            capture_mic: true,
        };
        save_config_to_file(&cfg_path, &updated).expect("saving config should succeed");

        let reloaded = load_config_from_file(&cfg_path);
        assert_eq!(reloaded, updated);

        let _ = fs::remove_dir_all(&temp_dir);
    }
}
