pub mod auth;
pub mod capture;
pub mod commands;
pub mod encoder;
pub mod hotkey;
pub mod tray;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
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
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .manage(auth::AuthBridgeState::with_os_keyring())
        .manage(capture::ReplayBufferManager::load_or_default())
        .setup(|app| {
            let initial_status = app.state::<capture::ReplayBufferManager>().status();
            tray::setup_system_tray(app.handle(), &initial_status.config.hotkey)?;
            auth::setup_deep_link(app.handle());

            if let Err(err) =
                hotkey::register_capture_hotkey(app.handle(), &initial_status.config.hotkey)
            {
                app.state::<capture::ReplayBufferManager>()
                    .set_last_error(Some(err));
            }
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
            encoder::get_encoder_info,
            capture::get_recording_status,
            capture::start_replay_buffer,
            capture::stop_replay_buffer,
            capture::update_recording_config,
            capture::save_replay_clip,
            capture::list_local_clips,
            capture::delete_local_clip,
        ])
        .build(tauri::generate_context!())
        .expect("error while building CLIPAÍ Desktop application");

    app.run(|app_handle, event| {
        if let tauri::RunEvent::Exit = event {
            capture::shutdown_replay_buffer(app_handle);
        }
    });
}
