/// Maps a foreground executable path or file name to a friendly CLIPAÍ game label.
pub fn map_executable_to_game(
    exe_path_or_name: Option<&str>,
    _window_title: Option<&str>,
) -> String {
    let Some(raw) = exe_path_or_name else {
        return "Outro".to_string();
    };

    let file_name = raw
        .trim()
        .rsplit(['\\', '/'])
        .next()
        .unwrap_or("")
        .to_ascii_lowercase();

    match file_name.as_str() {
        "cs2.exe" => "CS2".to_string(),
        "valorant-win64-shipping.exe" | "valorant.exe" => "Valorant".to_string(),
        "league of legends.exe" => "League of Legends".to_string(),
        "javaw.exe" | "minecraft.windows.exe" => "Minecraft".to_string(),
        "fortniteclient-win64-shipping.exe" => "Fortnite".to_string(),
        "rocketleague.exe" => "Rocket League".to_string(),
        "gta5.exe" | "gta5_enhanced.exe" => "GTA V".to_string(),
        _ => "Outro".to_string(),
    }
}

/// Detects the active game from the foreground Windows process without injecting DLLs.
pub fn detect_active_game() -> String {
    #[cfg(windows)]
    {
        let (exe_path, window_title) = read_foreground_process_metadata();
        map_executable_to_game(exe_path.as_deref(), window_title.as_deref())
    }

    #[cfg(not(windows))]
    {
        "Outro".to_string()
    }
}

#[cfg(windows)]
fn read_foreground_process_metadata() -> (Option<String>, Option<String>) {
    use windows::core::PWSTR;
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_FORMAT,
        PROCESS_QUERY_LIMITED_INFORMATION,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        GetForegroundWindow, GetWindowTextW, GetWindowThreadProcessId,
    };

    // SAFETY: Standard Win32 read-only window/process metadata queries; handles are closed cleanly.
    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd.0.is_null() {
            return (None, None);
        }

        let mut title_buf = [0u16; 256];
        let title_len = GetWindowTextW(hwnd, &mut title_buf);
        let window_title = if title_len > 0 {
            Some(String::from_utf16_lossy(&title_buf[..title_len as usize]))
        } else {
            None
        };

        let mut pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        if pid == 0 {
            return (None, window_title);
        }

        let Ok(handle) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else {
            return (None, window_title);
        };

        let mut exe_buf = [0u16; 1024];
        let mut size = exe_buf.len() as u32;
        let query_result = QueryFullProcessImageNameW(
            handle,
            PROCESS_NAME_FORMAT(0),
            PWSTR(exe_buf.as_mut_ptr()),
            &mut size,
        );
        let _ = CloseHandle(handle);

        let exe_path = if query_result.is_ok() && size > 0 {
            Some(String::from_utf16_lossy(&exe_buf[..size as usize]))
        } else {
            None
        };

        (exe_path, window_title)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_known_windows_game_executables() {
        assert_eq!(map_executable_to_game(Some("cs2.exe"), None), "CS2");
        assert_eq!(
            map_executable_to_game(
                Some(
                    r"C:\Riot Games\VALORANT\live\ShooterGame\Binaries\Win64\VALORANT-Win64-Shipping.exe"
                ),
                Some("VALORANT")
            ),
            "Valorant"
        );
        assert_eq!(
            map_executable_to_game(
                Some(r"C:\Riot Games\League of Legends\Game\League of Legends.exe"),
                None
            ),
            "League of Legends"
        );
        assert_eq!(map_executable_to_game(Some("javaw.exe"), None), "Minecraft");
        assert_eq!(
            map_executable_to_game(Some("Minecraft.Windows.exe"), None),
            "Minecraft"
        );
        assert_eq!(
            map_executable_to_game(Some("FortniteClient-Win64-Shipping.exe"), None),
            "Fortnite"
        );
        assert_eq!(
            map_executable_to_game(Some("RocketLeague.exe"), None),
            "Rocket League"
        );
        assert_eq!(map_executable_to_game(Some("GTA5.exe"), None), "GTA V");
    }

    #[test]
    fn falls_back_to_outro_for_unknown_or_missing_processes() {
        assert_eq!(map_executable_to_game(Some("explorer.exe"), None), "Outro");
        assert_eq!(map_executable_to_game(Some(""), None), "Outro");
        assert_eq!(map_executable_to_game(None, Some("Desktop")), "Outro");
    }
}
