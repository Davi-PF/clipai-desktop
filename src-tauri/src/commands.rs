use serde::{Deserialize, Serialize};

/// Diagnostic metadata returned by the native Rust core to the React UI.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AppInfo {
    pub name: String,
    pub version: String,
    pub os: String,
    pub arch: String,
    pub status: String,
}

/// Builds the application diagnostic payload from compile-time and runtime constants.
pub fn build_app_info() -> AppInfo {
    AppInfo {
        name: "CLIPAÍ Desktop".to_string(),
        version: env!("CARGO_PKG_VERSION").to_string(),
        os: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        status: "ready".to_string(),
    }
}

/// Returns application diagnostics over Tauri v2 IPC.
#[tauri::command]
pub fn get_app_info() -> AppInfo {
    build_app_info()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn get_app_info_returns_expected_diagnostic_fields() {
        let info = get_app_info();

        assert_eq!(info.name, "CLIPAÍ Desktop");
        assert_eq!(info.version, env!("CARGO_PKG_VERSION"));
        assert_eq!(info.status, "ready");
        assert!(!info.os.is_empty());
        assert!(!info.arch.is_empty());
    }

    #[test]
    fn app_info_serializes_with_expected_json_keys() {
        let info = build_app_info();
        let json = serde_json::to_value(&info).expect("AppInfo should serialize to JSON");

        assert_eq!(json["name"], "CLIPAÍ Desktop");
        assert_eq!(json["version"], env!("CARGO_PKG_VERSION"));
        assert_eq!(json["status"], "ready");
        assert!(json["os"].is_string());
        assert!(json["arch"].is_string());
    }
}
