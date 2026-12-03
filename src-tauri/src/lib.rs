pub mod auth;
pub mod commands;
pub mod tray;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            tray::restore_main_window(app);
            // When argv has exactly 2 entries ([exe, deep_link_url]), single-instance's
            // `deep-link` feature forwards it to `tauri-plugin-deep-link` automatically.
            if argv.len() > 2 {
                for arg in argv.iter().skip(1) {
                    if arg.starts_with("clipai://") {
                        auth::handle_incoming_deep_link(app, arg);
                    }
                }
            }
        }))
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_opener::init())
        .manage(auth::AuthBridgeState::with_os_keyring())
        .setup(|app| {
            tray::setup_system_tray(app.handle())?;
            auth::setup_deep_link(app.handle());
            Ok(())
        })
        .on_window_event(tray::handle_window_close_to_tray)
        .invoke_handler(tauri::generate_handler![
            commands::get_app_info,
            auth::start_browser_login,
            auth::cancel_browser_login,
            auth::store_refresh_token,
            auth::get_stored_refresh_token,
            auth::clear_stored_refresh_token,
        ])
        .run(tauri::generate_context!())
        .expect("error while running CLIPAÍ Desktop application");
}
