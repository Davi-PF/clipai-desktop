use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager, Runtime, Window, WindowEvent,
};

pub const MAIN_WINDOW_LABEL: &str = "main";
pub const TRAY_ID: &str = "clipai-tray";
pub const MENU_OPEN_ID: &str = "open";
pub const MENU_QUIT_ID: &str = "quit";
pub const MENU_OPEN_LABEL: &str = "Abrir CLIPAÍ";
pub const MENU_QUIT_LABEL: &str = "Sair";

/// Actions triggered by the Windows System Tray context menu.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TrayAction {
    OpenMainWindow,
    QuitApp,
}

/// Maps a tray menu item identifier to a semantic tray action.
pub fn resolve_tray_action(menu_id: &str) -> Option<TrayAction> {
    match menu_id {
        MENU_OPEN_ID => Some(TrayAction::OpenMainWindow),
        MENU_QUIT_ID => Some(TrayAction::QuitApp),
        _ => None,
    }
}

/// Unminimizes, reveals, and focuses the main application window.
pub fn restore_main_window<R: Runtime>(app: &AppHandle<R>) {
    if let Some(window) = app.get_webview_window(MAIN_WINDOW_LABEL) {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

/// Initializes the Tauri v2 System Tray icon and PT-BR context menu.
pub fn setup_system_tray<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    let open_item = MenuItem::with_id(app, MENU_OPEN_ID, MENU_OPEN_LABEL, true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, MENU_QUIT_ID, MENU_QUIT_LABEL, true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open_item, &separator, &quit_item])?;

    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .menu(&menu)
        .tooltip("CLIPAÍ Desktop")
        .show_menu_on_left_click(false)
        .on_menu_event(
            |app, event| match resolve_tray_action(event.id().as_ref()) {
                Some(TrayAction::OpenMainWindow) => restore_main_window(app),
                Some(TrayAction::QuitApp) => app.exit(0),
                None => {}
            },
        )
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                restore_main_window(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    builder.build(app)?;
    Ok(())
}

/// Hides the main window into the tray when the user clicks the window close button (X).
pub fn handle_window_close_to_tray<R: Runtime>(window: &Window<R>, event: &WindowEvent) {
    if window.label() != MAIN_WINDOW_LABEL {
        return;
    }

    if let WindowEvent::CloseRequested { api, .. } = event {
        api.prevent_close();
        let _ = window.hide();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tray_menu_labels_use_pt_br_copy() {
        assert_eq!(MENU_OPEN_LABEL, "Abrir CLIPAÍ");
        assert_eq!(MENU_QUIT_LABEL, "Sair");
    }

    #[test]
    fn resolve_tray_action_maps_known_and_unknown_ids() {
        assert_eq!(
            resolve_tray_action(MENU_OPEN_ID),
            Some(TrayAction::OpenMainWindow)
        );
        assert_eq!(resolve_tray_action(MENU_QUIT_ID), Some(TrayAction::QuitApp));
        assert_eq!(resolve_tray_action("unknown"), None);
    }
}
