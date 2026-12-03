pub mod commands;
pub mod tray;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            tray::setup_system_tray(app.handle())?;
            Ok(())
        })
        .on_window_event(tray::handle_window_close_to_tray)
        .invoke_handler(tauri::generate_handler![commands::get_app_info])
        .run(tauri::generate_context!())
        .expect("error while running CLIPAÍ Desktop application");
}
