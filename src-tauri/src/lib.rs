use serde::Serialize;
use walkdir::WalkDir;

#[derive(Serialize)]
struct MediaFile {
    path: String,
    name: String,
    folder: String,
    ext: String,
    kind: String,
    size_mb: f64,
}

#[tauri::command]
fn scan_folders(folders: Vec<String>) -> Vec<MediaFile> {
    let video_exts = ["mp4", "webm", "mkv", "mov", "m4v", "avi"];
    let audio_exts = ["mp3", "wav", "flac", "m4a", "aac", "ogg", "opus"];
    let mut results = Vec::new();

    for dir in folders {
        for entry in WalkDir::new(&dir).into_iter().filter_map(|e| e.ok()) {
            if !entry.file_type().is_file() {
                continue;
            }
            let path = entry.path();
            let ext = match path.extension().and_then(|e| e.to_str()) {
                Some(e) => e.to_lowercase(),
                None => continue,
            };

            let kind = if video_exts.contains(&ext.as_str()) {
                "video"
            } else if audio_exts.contains(&ext.as_str()) {
                "audio"
            } else {
                continue;
            };

            let name = path
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("Unknown")
                .to_string();

            let folder = path
                .parent()
                .and_then(|p| p.file_name())
                .and_then(|s| s.to_str())
                .unwrap_or("Local")
                .to_string();

            let size_bytes = entry.metadata().map(|m| m.len()).unwrap_or(0);
            let size_mb = ((size_bytes as f64 / (1024.0 * 1024.0)) * 10.0).round() / 10.0;

            results.push(MediaFile {
                path: path.to_string_lossy().to_string(),
                name,
                folder,
                ext: ext.to_uppercase(),
                kind: kind.to_string(),
                size_mb,
            });
        }
    }

    results.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    results
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![scan_folders])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
