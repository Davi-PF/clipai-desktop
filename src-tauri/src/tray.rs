use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager, Runtime, Window, WindowEvent,
};

pub const MAIN_WINDOW_LABEL: &str = "main";
pub const TRAY_ID: &str = "clipai-tray";

pub const MENU_TOGGLE_BUFFER_ID: &str = "toggle_buffer";
pub const MENU_SAVE_CLIP_ID: &str = "save_clip";
pub const MENU_OPEN_ID: &str = "open";
pub const MENU_QUIT_ID: &str = "quit";

pub const MENU_START_BUFFER_LABEL: &str = "Iniciar Replay Buffer";
pub const MENU_STOP_BUFFER_LABEL: &str = "Parar Replay Buffer";
pub const MENU_OPEN_LABEL: &str = "Abrir CLIPAÍ";
pub const MENU_QUIT_LABEL: &str = "Sair";

/// Formats the localized PT-BR tray label for the instant save action.
pub fn format_save_clip_label(hotkey: &str) -> String {
    format!("Salvar Clipe Agora ({hotkey})")
}

/// Actions triggered by the Windows System Tray context menu.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TrayAction {
    ToggleBuffer,
    SaveClipNow,
    OpenMainWindow,
    QuitApp,
}

/// Maps a tray menu item identifier to a semantic tray action.
pub fn resolve_tray_action(menu_id: &str) -> Option<TrayAction> {
    match menu_id {
        MENU_TOGGLE_BUFFER_ID => Some(TrayAction::ToggleBuffer),
        MENU_SAVE_CLIP_ID => Some(TrayAction::SaveClipNow),
        MENU_OPEN_ID => Some(TrayAction::OpenMainWindow),
        MENU_QUIT_ID => Some(TrayAction::QuitApp),
        _ => None,
    }
}

/// Managed handles allowing runtime updates to dynamic tray menu items.
pub struct TrayMenuHandles<R: Runtime> {
    toggle_buffer_item: MenuItem<R>,
    save_clip_item: MenuItem<R>,
}

/// Updates dynamic tray menu text when Replay Buffer state or hotkey changes.
pub fn sync_tray_menu_state<R: Runtime>(app: &AppHandle<R>, is_recording: bool, hotkey: &str) {
    if let Some(handles) = app.try_state::<TrayMenuHandles<R>>() {
        let toggle_label = if is_recording {
            MENU_STOP_BUFFER_LABEL
        } else {
            MENU_START_BUFFER_LABEL
        };
        let _ = handles.toggle_buffer_item.set_text(toggle_label);
        let _ = handles
            .save_clip_item
            .set_text(format_save_clip_label(hotkey));
    }
}

/// Shows, unminimizes, and focuses the main application window.
pub fn restore_main_window<R: Runtime>(app: &AppHandle<R>) {
    if let Some(window) = app.get_webview_window(MAIN_WINDOW_LABEL) {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

/// Initializes the Tauri v2 System Tray icon and PT-BR context menu.
pub fn setup_system_tray<R: Runtime>(app: &AppHandle<R>, hotkey: &str) -> tauri::Result<()> {
    let toggle_buffer_item = MenuItem::with_id(
        app,
        MENU_TOGGLE_BUFFER_ID,
        MENU_START_BUFFER_LABEL,
        true,
        None::<&str>,
    )?;
    let save_clip_item = MenuItem::with_id(
        app,
        MENU_SAVE_CLIP_ID,
        format_save_clip_label(hotkey),
        true,
        None::<&str>,
    )?;
    let separator_top = PredefinedMenuItem::separator(app)?;
    let open_item = MenuItem::with_id(app, MENU_OPEN_ID, MENU_OPEN_LABEL, true, None::<&str>)?;
    let separator_bottom = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, MENU_QUIT_ID, MENU_QUIT_LABEL, true, None::<&str>)?;

    let menu = Menu::with_items(
        app,
        &[
            &toggle_buffer_item,
            &save_clip_item,
            &separator_top,
            &open_item,
            &separator_bottom,
            &quit_item,
        ],
    )?;

    app.manage(TrayMenuHandles {
        toggle_buffer_item,
        save_clip_item,
    });

    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .menu(&menu)
        .tooltip("CLIPAÍ Desktop")
        .show_menu_on_left_click(false)
        .on_menu_event(
            |app, event| match resolve_tray_action(event.id().as_ref()) {
                Some(TrayAction::ToggleBuffer) => {
                    crate::capture::toggle_replay_buffer_from_tray(app)
                }
                Some(TrayAction::SaveClipNow) => {
                    crate::capture::trigger_save_clip_async(app.clone())
                }
                Some(TrayAction::OpenMainWindow) => restore_main_window(app),
                Some(TrayAction::QuitApp) => {
                    crate::capture::shutdown_replay_buffer(app);
                    app.exit(0);
                }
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
        assert_eq!(MENU_START_BUFFER_LABEL, "Iniciar Replay Buffer");
        assert_eq!(MENU_STOP_BUFFER_LABEL, "Parar Replay Buffer");
        assert_eq!(format_save_clip_label("F8"), "Salvar Clipe Agora (F8)");
        assert_eq!(MENU_OPEN_LABEL, "Abrir CLIPAÍ");
        assert_eq!(MENU_QUIT_LABEL, "Sair");
    }

    #[test]
    fn resolve_tray_action_maps_known_and_unknown_ids() {
        assert_eq!(
            resolve_tray_action(MENU_TOGGLE_BUFFER_ID),
            Some(TrayAction::ToggleBuffer)
        );
        assert_eq!(
            resolve_tray_action(MENU_SAVE_CLIP_ID),
            Some(TrayAction::SaveClipNow)
        );
        assert_eq!(
            resolve_tray_action(MENU_OPEN_ID),
            Some(TrayAction::OpenMainWindow)
        );
        assert_eq!(resolve_tray_action(MENU_QUIT_ID), Some(TrayAction::QuitApp));
        assert_eq!(resolve_tray_action("unknown"), None);
    }
}
