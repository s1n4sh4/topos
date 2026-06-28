#[tauri::command]
fn topos_read_text_file(path: String) -> Result<String, String> {
    std::fs::read_to_string(path).map_err(|error| error.to_string())
}

#[tauri::command]
fn topos_write_text_file(path: String, contents: String) -> Result<(), String> {
    std::fs::write(path, contents).map_err(|error| error.to_string())
}

#[tauri::command]
fn tessera_read_text_file(path: String) -> Result<String, String> {
    topos_read_text_file(path)
}

#[tauri::command]
fn tessera_write_text_file(path: String, contents: String) -> Result<(), String> {
    topos_write_text_file(path, contents)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            topos_read_text_file,
            topos_write_text_file,
            tessera_read_text_file,
            tessera_write_text_file
        ])
        .run(tauri::generate_context!())
        .expect("error while running Topos");
}
