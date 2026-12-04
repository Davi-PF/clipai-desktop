use std::str::FromStr;

use tauri::{AppHandle, Runtime};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

/// Validates and normalizes a global shortcut string for Tauri's global-shortcut plugin.
pub fn normalize_shortcut(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("O atalho global não pode ficar vazio.".to_string());
    }

    Shortcut::from_str(trimmed)
        .map(|_| trimmed.to_string())
        .map_err(|_| {
            format!(
                "Atalho global inválido: '{trimmed}'. Use combinações como F8, F9 ou Ctrl+Shift+R."
            )
        })
}

/// Unregisters previous shortcuts and binds `shortcut_str` to trigger `save_replay_clip`.
pub fn register_capture_hotkey<R: Runtime>(
    app: &AppHandle<R>,
    shortcut_str: &str,
) -> Result<(), String> {
    let normalized = normalize_shortcut(shortcut_str)?;
    let _ = app.global_shortcut().unregister_all();

    app.global_shortcut()
        .on_shortcut(normalized.as_str(), |app_handle, _shortcut, event| {
            if event.state == ShortcutState::Pressed {
                crate::capture::trigger_save_clip_async(app_handle.clone());
            }
        })
        .map_err(|err| format!("Não foi possível registrar o atalho global '{normalized}': {err}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_valid_global_shortcuts() {
        assert_eq!(normalize_shortcut("F8").expect("F8 should parse"), "F8");
        assert_eq!(
            normalize_shortcut("  F9  ").expect("trimmed F9 should parse"),
            "F9"
        );
        assert_eq!(
            normalize_shortcut("CommandOrControl+Shift+S").expect("combo should parse"),
            "CommandOrControl+Shift+S"
        );
    }

    #[test]
    fn rejects_empty_or_invalid_shortcuts() {
        assert!(normalize_shortcut("   ").is_err());
        assert!(normalize_shortcut("NotARealKey+123").is_err());
    }
}
