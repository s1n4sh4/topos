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

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::PathBuf;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn topos_text_file_commands_round_trip_utf8_document_text() {
        let path = temp_document_path("topos");
        let contents = r#"{"format":"topos.scene","version":1}"#;

        topos_write_text_file(path_to_string(&path), contents.to_string()).unwrap();

        assert_eq!(
            topos_read_text_file(path_to_string(&path)).unwrap(),
            contents
        );

        fs::remove_file(path).ok();
    }

    #[test]
    fn legacy_tessera_command_aliases_round_trip_document_text() {
        let path = temp_document_path("tessera");
        let contents = r#"{"format":"tessera.scene","version":1}"#;

        tessera_write_text_file(path_to_string(&path), contents.to_string()).unwrap();

        assert_eq!(
            tessera_read_text_file(path_to_string(&path)).unwrap(),
            contents
        );

        fs::remove_file(path).ok();
    }

    #[test]
    fn read_command_reports_missing_file_errors() {
        let path = temp_document_path("topos");

        let error = topos_read_text_file(path_to_string(&path)).unwrap_err();

        assert!(!error.is_empty());
    }

    fn temp_document_path(extension: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("system clock is before UNIX_EPOCH")
            .as_nanos();
        std::env::temp_dir().join(format!(
            "topos-native-file-command-{nanos}.{extension}"
        ))
    }

    fn path_to_string(path: &PathBuf) -> String {
        path.to_string_lossy().into_owned()
    }
}
