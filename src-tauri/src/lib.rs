mod container_probe;
mod media_converter;
mod windows_assoc;
mod windows_drives;
mod windows_hotkeys;
mod windows_media_props;
mod windows_state;
mod windows_taskbar;
mod windows_thumbs;
mod windows_tray;
mod windows_watcher;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::hash_map::DefaultHasher;
use std::fs;
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};
use std::process::Command;
use tauri::{AppHandle, Manager};
use walkdir::WalkDir;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

fn run_hidden_command(bin: &Path, args: &[&str]) -> Result<std::process::Output, String> {
    let mut cmd = Command::new(bin);
    cmd.args(args);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd.output().map_err(|e| format!("Failed to run {:?}: {}", bin, e))
}

pub(crate) fn find_binary(app: &AppHandle, name: &str) -> PathBuf {
    let exe_name = if cfg!(target_os = "windows") {
        format!("{}.exe", name)
    } else {
        name.to_string()
    };

    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            let beside_exe = exe_dir.join(&exe_name);
            if beside_exe.exists() {
                return beside_exe;
            }
            let beside_res = exe_dir.join("resources").join(&exe_name);
            if beside_res.exists() {
                return beside_res;
            }
        }
    }

    if let Ok(res_dir) = app.path().resource_dir() {
        let candidate = res_dir.join("resources").join(&exe_name);
        if candidate.exists() {
            return candidate;
        }
        let direct = res_dir.join(&exe_name);
        if direct.exists() {
            return direct;
        }
    }

    // Dev workspace resources folder fallback
    let manifest_res = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("resources")
        .join(&exe_name);
    if manifest_res.exists() {
        return manifest_res;
    }

    // Standard Windows FFmpeg installation locations
    if cfg!(target_os = "windows") {
        let mut dirs: Vec<PathBuf> = vec![
            PathBuf::from(r"C:\ffmpeg\bin"),
            PathBuf::from(r"C:\Program Files\ffmpeg\bin"),
            PathBuf::from(r"C:\Program Files (x86)\ffmpeg\bin"),
            PathBuf::from(r"C:\ProgramData\chocolatey\bin"),
        ];
        if let Ok(local_app) = std::env::var("LOCALAPPDATA") {
            let base = PathBuf::from(&local_app);
            dirs.push(base.join("Microsoft").join("WinGet").join("Links"));
            dirs.push(base.join("Programs").join("ffmpeg").join("bin"));
            let winget_pkgs = base.join("Microsoft").join("WinGet").join("Packages");
            if let Ok(entries) = fs::read_dir(&winget_pkgs) {
                for entry in entries.filter_map(|e| e.ok()) {
                    let pkg_name = entry.file_name().to_string_lossy().to_lowercase();
                    if pkg_name.contains("ffmpeg") {
                        for item in WalkDir::new(entry.path()).max_depth(4).into_iter().filter_map(|e| e.ok()) {
                            if item.file_type().is_file()
                                && item.file_name().to_string_lossy().eq_ignore_ascii_case(&exe_name)
                            {
                                return item.into_path();
                            }
                        }
                    }
                }
            }
        }
        if let Ok(user_prof) = std::env::var("USERPROFILE") {
            dirs.push(PathBuf::from(&user_prof).join("scoop").join("shims"));
            dirs.push(PathBuf::from(&user_prof).join("ffmpeg").join("bin"));
        }
        for dir in dirs {
            let cand = dir.join(&exe_name);
            if cand.exists() && cand.is_file() {
                return cand;
            }
        }
    }

    // Scan PATH explicitly so we return an absolute binary path whenever available
    if let Some(path_var) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&path_var) {
            let cand = dir.join(&exe_name);
            if cand.exists() && cand.is_file() {
                return cand;
            }
        }
    }

    PathBuf::from(exe_name)
}

fn cache_dir(app: &AppHandle, sub: &str) -> PathBuf {
    let base = app
        .path()
        .app_cache_dir()
        .unwrap_or_else(|_| std::env::temp_dir().join("vmp_cache"));
    let dir = base.join(sub);
    let _ = fs::create_dir_all(&dir);
    dir
}

fn hash_key(input: &str) -> String {
    let mut hasher = DefaultHasher::new();
    input.hash(&mut hasher);
    format!("{:x}", hasher.finish())
}

#[derive(Serialize, Clone)]
pub(crate) struct MediaFile {
    path: String,
    name: String,
    folder: String,
    ext: String,
    kind: String,
    size_mb: f64,
    added_at: u64,
}

#[derive(Serialize)]
pub(crate) struct ChapterInfo {
    pub(crate) id: usize,
    pub(crate) title: String,
    pub(crate) start: f64,
    pub(crate) end: f64,
    pub(crate) thumb: Option<String>,
}

#[derive(Serialize)]
pub(crate) struct AudioTrack {
    pub(crate) index: usize,
    pub(crate) stream_index: usize,
    pub(crate) language: String,
    pub(crate) title: String,
    pub(crate) codec: String,
}

#[derive(Serialize)]
pub(crate) struct SubtitleTrack {
    pub(crate) id: String,
    pub(crate) label: String,
    pub(crate) language: String,
    pub(crate) source: String,
    pub(crate) stream_index: Option<usize>,
    pub(crate) file_path: Option<String>,
}

#[derive(Serialize)]
pub(crate) struct VideoMetadata {
    pub(crate) duration: f64,
    pub(crate) video_codec: String,
    pub(crate) chapters: Vec<ChapterInfo>,
    pub(crate) audio_tracks: Vec<AudioTrack>,
    pub(crate) subtitles: Vec<SubtitleTrack>,
}

#[derive(Serialize)]
struct AudioMetadata {
    title: Option<String>,
    artist: Option<String>,
    album: Option<String>,
    album_artist: Option<String>,
    genre: Option<String>,
    year: Option<String>,
    track_number: Option<String>,
    comment: Option<String>,
    cover_path: Option<String>,
    replaygain_track_gain_db: Option<f64>,
    replaygain_album_gain_db: Option<f64>,
    replaygain_track_peak: Option<f64>,
}

fn empty_audio_metadata() -> AudioMetadata {
    AudioMetadata {
        title: None,
        artist: None,
        album: None,
        album_artist: None,
        genre: None,
        year: None,
        track_number: None,
        comment: None,
        cover_path: None,
        replaygain_track_gain_db: None,
        replaygain_album_gain_db: None,
        replaygain_track_peak: None,
    }
}

fn parse_gain_db_tag(raw: Option<String>, is_r128: bool) -> Option<f64> {
    let text = raw?;
    let token = text
        .trim()
        .trim_end_matches(|c: char| !c.is_ascii_digit() && c != '.' && c != '-' && c != '+')
        .trim();
    let val: f64 = token.parse().ok()?;
    if !val.is_finite() {
        return None;
    }
    if is_r128 {
        // R128 Q7.8 integer dB relative to -23 LUFS -> shift +5 dB toward ReplayGain -18 LUFS reference
        Some(((val / 256.0) + 5.0).clamp(-24.0, 24.0))
    } else {
        Some(val.clamp(-24.0, 24.0))
    }
}

pub(crate) const VIDEO_EXTS: &[&str] = &[
    "mp4", "webm", "mkv", "mov", "m4v", "avi", "flv", "wmv", "ts", "m2ts", "3gp", "ogv", "mpg",
    "mpeg", "vob", "rmvb",
];
pub(crate) const AUDIO_EXTS: &[&str] = &["mp3", "wav", "flac", "m4a", "aac", "ogg", "opus", "wma"];

pub(crate) fn build_media_file(path: &Path) -> Option<MediaFile> {
    if !path.is_file() {
        return None;
    }
    let ext = path.extension()?.to_str()?.to_lowercase();
    let kind = if VIDEO_EXTS.contains(&ext.as_str()) {
        "video"
    } else if AUDIO_EXTS.contains(&ext.as_str()) {
        "audio"
    } else {
        return None;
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

    let meta = fs::metadata(path).ok();
    let size_bytes = meta.as_ref().map(|m| m.len()).unwrap_or(0);
    let size_mb = ((size_bytes as f64 / (1024.0 * 1024.0)) * 10.0).round() / 10.0;
    let added_at = meta
        .as_ref()
        .and_then(|m| m.created().or_else(|_| m.modified()).ok())
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);

    Some(MediaFile {
        path: path.to_string_lossy().to_string(),
        name,
        folder,
        ext: ext.to_uppercase(),
        kind: kind.to_string(),
        size_mb,
        added_at,
    })
}

pub(crate) fn build_any_folder_file(path: &Path) -> Option<MediaFile> {
    if let Some(mf) = build_media_file(path) {
        return Some(mf);
    }
    if !path.is_file() {
        return None;
    }
    let file_name = path.file_name()?.to_str()?;
    let lower_name = file_name.to_lowercase();
    if matches!(lower_name.as_str(), "desktop.ini" | "thumbs.db" | ".ds_store")
        || lower_name.starts_with(".vmp_")
    {
        return None;
    }
    let ext = path
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("FILE")
        .to_uppercase();
    let name = path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("File")
        .to_string();
    let folder = path
        .parent()
        .and_then(|p| p.file_name())
        .and_then(|s| s.to_str())
        .unwrap_or("Local")
        .to_string();
    let meta = fs::metadata(path).ok();
    let size_bytes = meta.as_ref().map(|m| m.len()).unwrap_or(0);
    let size_mb = ((size_bytes as f64 / (1024.0 * 1024.0)) * 10.0).round() / 10.0;
    let added_at = meta
        .as_ref()
        .and_then(|m| m.created().or_else(|_| m.modified()).ok())
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);

    Some(MediaFile {
        path: path.to_string_lossy().to_string(),
        name,
        folder,
        ext,
        kind: "other".to_string(),
        size_mb,
        added_at,
    })
}

#[derive(Serialize)]
struct RenamedMediaFileResult {
    old_path: String,
    new_path: String,
    media_file: MediaFile,
}

#[tauri::command]
fn rename_media_file_on_disk(old_path: String, new_name: String) -> Result<RenamedMediaFileResult, String> {
    let orig = Path::new(&old_path);
    if !orig.exists() || !orig.is_file() {
        return Err("File not found on disk.".to_string());
    }
    let trimmed = new_name.trim();
    if trimmed.is_empty()
        || trimmed.contains('\\')
        || trimmed.contains('/')
        || trimmed.contains(':')
        || trimmed.contains('*')
        || trimmed.contains('?')
        || trimmed.contains('"')
        || trimmed.contains('<')
        || trimmed.contains('>')
        || trimmed.contains('|')
    {
        return Err("Invalid filename. Avoid / \\ : * ? \" < > | characters.".to_string());
    }
    let parent = orig
        .parent()
        .ok_or_else(|| "Invalid parent directory.".to_string())?;
    let orig_ext = orig.extension().and_then(|s| s.to_str()).unwrap_or("");
    let final_name = if !orig_ext.is_empty()
        && !trimmed
            .to_lowercase()
            .ends_with(&format!(".{}", orig_ext.to_lowercase()))
    {
        format!("{}.{}", trimmed, orig_ext)
    } else {
        trimmed.to_string()
    };
    let target = parent.join(&final_name);
    if target == orig {
        let mf = build_media_file(orig).ok_or_else(|| "Unsupported media file.".to_string())?;
        return Ok(RenamedMediaFileResult {
            old_path: old_path.clone(),
            new_path: old_path,
            media_file: mf,
        });
    }
    if target.exists() {
        return Err(format!(
            "A file named \"{}\" already exists in this folder.",
            final_name
        ));
    }
    fs::rename(orig, &target)
        .map_err(|e| format!("Could not rename file (it may be in use): {}", e))?;
    let mf = build_media_file(&target)
        .ok_or_else(|| "Renamed file has an unsupported extension.".to_string())?;
    Ok(RenamedMediaFileResult {
        old_path,
        new_path: target.to_string_lossy().to_string(),
        media_file: mf,
    })
}

#[tauri::command]
fn scan_folders(folders: Vec<String>, include_non_playable: Option<bool>) -> Vec<MediaFile> {
    let show_other = include_non_playable.unwrap_or(false);
    let mut results = Vec::new();
    for dir in folders {
        for entry in WalkDir::new(&dir).into_iter().filter_map(|e| e.ok()) {
            let mf = if show_other {
                build_any_folder_file(entry.path())
            } else {
                build_media_file(entry.path())
            };
            if let Some(item) = mf {
                results.push(item);
            }
        }
    }
    results.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    results
}

#[tauri::command]
fn open_with_default_app(path: String) -> Result<(), String> {
    let clean = strip_win_verbatim(&path);
    let target = Path::new(&clean);
    if !target.exists() {
        return Err("File does not exist on disk.".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        Command::new("explorer")
            .arg(&clean)
            .spawn()
            .map_err(|e| format!("Failed to open file: {}", e))?;
        return Ok(());
    }
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        let _ = clean;
        Err("Default external file launch is only available on desktop platforms.".to_string())
    }
    #[cfg(not(any(target_os = "windows", target_os = "android", target_os = "ios")))]
    {
        let opener = if cfg!(target_os = "macos") { "open" } else { "xdg-open" };
        Command::new(opener)
            .arg(&clean)
            .spawn()
            .map_err(|e| format!("Failed to open file: {}", e))?;
        Ok(())
    }
}

#[tauri::command]
fn inspect_dropped_paths(paths: Vec<String>) -> Vec<MediaFile> {
    let mut results = Vec::new();
    for p in paths {
        let path = Path::new(&p);
        if path.is_dir() {
            for entry in WalkDir::new(path).into_iter().filter_map(|e| e.ok()) {
                if let Some(mf) = build_media_file(entry.path()) {
                    results.push(mf);
                }
            }
        } else if let Some(mf) = build_media_file(path) {
            results.push(mf);
        }
    }
    results
}

#[derive(Serialize)]
struct LoadedLyricsFile {
    content: String,
    ext: String,
    file_path: String,
}

const LYRIC_SEARCH_EXTS: &[&str] = &[
    "lrc", "elrc", "srt", "vtt", "ass", "ssa", "sbv", "sub",
    "smi", "sami", "ttml", "dfxp", "xml", "json", "txt", "md", "rtf", "lyrics",
];

fn decode_text_bytes(bytes: &[u8]) -> String {
    if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        return String::from_utf8_lossy(&bytes[3..]).into_owned();
    }
    if bytes.starts_with(&[0xFF, 0xFE]) && bytes.len() >= 2 {
        let units: Vec<u16> = bytes[2..]
            .chunks_exact(2)
            .map(|c| u16::from_le_bytes([c[0], c[1]]))
            .collect();
        return String::from_utf16_lossy(&units);
    }
    if bytes.starts_with(&[0xFE, 0xFF]) && bytes.len() >= 2 {
        let units: Vec<u16> = bytes[2..]
            .chunks_exact(2)
            .map(|c| u16::from_be_bytes([c[0], c[1]]))
            .collect();
        return String::from_utf16_lossy(&units);
    }
    String::from_utf8_lossy(bytes).into_owned()
}

#[tauri::command]
fn read_lyrics_for_track(app: AppHandle, path: String) -> Result<Option<LoadedLyricsFile>, String> {
    let p = Path::new(&path);
    let parent = match p.parent() {
        Some(par) => par,
        None => return Ok(None),
    };
    let stem_lower = match p.file_stem().and_then(|s| s.to_str()) {
        Some(st) => st.to_lowercase(),
        None => return Ok(None),
    };

    // Check sidecar lyrics in the same folder first, then sibling Lyrics/ subfolder
    let search_dirs = [
        parent.to_path_buf(),
        parent.join("Lyrics"),
        parent.join("lyrics"),
    ];

    let mut matched: Vec<(usize, usize, std::path::PathBuf, String)> = Vec::new();
    for (dir_rank, dir) in search_dirs.iter().enumerate() {
        let Ok(entries) = fs::read_dir(dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let ep = entry.path();
            if !ep.is_file() {
                continue;
            }
            let Some(f_stem) = ep.file_stem().and_then(|s| s.to_str()) else {
                continue;
            };
            if f_stem.to_lowercase() != stem_lower {
                continue;
            }
            let Some(f_ext) = ep.extension().and_then(|s| s.to_str()) else {
                continue;
            };
            let ext_lower = f_ext.to_lowercase();
            if let Some(rank) = LYRIC_SEARCH_EXTS.iter().position(|x| *x == ext_lower) {
                matched.push((dir_rank, rank, ep, ext_lower));
            }
        }
    }

    matched.sort_by_key(|(dir_rank, rank, _, _)| (*dir_rank, *rank));
    for (_, _, candidate, ext) in matched {
        if let Ok(bytes) = fs::read(&candidate) {
            return Ok(Some(LoadedLyricsFile {
                content: decode_text_bytes(&bytes),
                ext,
                file_path: candidate.to_string_lossy().into_owned(),
            }));
        }
    }

    // Fall back to embedded lyrics tag inside the audio file when no local sidecar file exists
    let ffprobe = find_binary(&app, "ffprobe");
    if let Ok(out) = run_hidden_command(
        &ffprobe,
        &[
            "-v",
            "quiet",
            "-print_format",
            "json",
            "-show_format",
            "-show_streams",
            &path,
        ],
    ) {
        if out.status.success() {
            if let Ok(json) = serde_json::from_slice::<Value>(&out.stdout) {
                let fmt_tags = &json["format"]["tags"];
                let st_tags = json["streams"]
                    .as_array()
                    .and_then(|arr| arr.iter().find(|s| s["codec_type"].as_str() == Some("audio")))
                    .map(|s| &s["tags"]);
                let keys = ["lyrics", "unsyncedlyrics", "lyrics-eng", "synchronized_lyrics", "unsynced lyrics"];
                let embedded = read_tag_ci(fmt_tags, &keys).or_else(|| st_tags.and_then(|st| read_tag_ci(st, &keys)));
                if let Some(text) = embedded {
                    if !text.trim().is_empty() {
                        return Ok(Some(LoadedLyricsFile {
                            content: text,
                            ext: "lrc".to_string(),
                            file_path: format!("embedded://{}", path),
                        }));
                    }
                }
            }
        }
    }

    Ok(None)
}

#[tauri::command]
fn read_text_file(path: String) -> Result<String, String> {
    let bytes = fs::read(&path).map_err(|e| format!("Failed to read file: {}", e))?;
    Ok(decode_text_bytes(&bytes))
}

#[tauri::command]
fn save_lyrics_file(path: String, content: String) -> Result<String, String> {
    let out = Path::new(&path);
    if let Some(parent) = out.parent() {
        if !parent.exists() {
            fs::create_dir_all(parent).map_err(|e| format!("Failed to create directory: {}", e))?;
        }
    }
    fs::write(out, content.as_bytes()).map_err(|e| format!("Failed to save lyrics file: {}", e))?;
    Ok(out.to_string_lossy().into_owned())
}

fn is_nonempty_file(path: &Path) -> bool {
    fs::metadata(path).map(|m| m.is_file() && m.len() > 0).unwrap_or(false)
}

#[tauri::command]
async fn generate_thumbnail(app: AppHandle, path: String, timestamp: f64) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let clean_path = strip_win_verbatim(&path);
        let thumbs_dir = cache_dir(&app, "thumbs");
        let key = hash_key(&format!("{}_{:.1}", clean_path, timestamp));
        let out_jpg = thumbs_dir.join(format!("{}.jpg", key));
        if is_nonempty_file(&out_jpg) {
            return Ok(strip_win_verbatim(&out_jpg.to_string_lossy()));
        }

        let shell_key = hash_key(&format!("shell_{}", clean_path));
        let out_bmp = thumbs_dir.join(format!("{}.bmp", shell_key));

        let ffmpeg = find_binary(&app, "ffmpeg");
        let ts = format!("{:.2}", timestamp.max(0.0));
        let out_jpg_str = strip_win_verbatim(&out_jpg.to_string_lossy());

        if let Ok(output) = run_hidden_command(
            &ffmpeg,
            &[
                "-y",
                "-ss",
                &ts,
                "-i",
                &clean_path,
                "-frames:v",
                "1",
                "-vf",
                "scale=360:-2",
                "-pix_fmt",
                "yuvj420p",
                "-q:v",
                "6",
                &out_jpg_str,
            ],
        ) {
            if output.status.success() && is_nonempty_file(&out_jpg) {
                return Ok(out_jpg_str);
            }
        }

        if timestamp > 0.5 {
            if let Ok(output) = run_hidden_command(
                &ffmpeg,
                &[
                    "-y",
                    "-ss",
                    "0.25",
                    "-i",
                    &clean_path,
                    "-frames:v",
                    "1",
                    "-vf",
                    "scale=360:-2",
                    "-pix_fmt",
                    "yuvj420p",
                    "-q:v",
                    "6",
                    &out_jpg_str,
                ],
            ) {
                if output.status.success() && is_nonempty_file(&out_jpg) {
                    return Ok(out_jpg_str);
                }
            }
        }

        if is_nonempty_file(&out_bmp) {
            return Ok(strip_win_verbatim(&out_bmp.to_string_lossy()));
        }

        windows_thumbs::extract_windows_thumbnail(Path::new(&clean_path), &out_bmp, 360, 202)?;
        if is_nonempty_file(&out_bmp) {
            Ok(strip_win_verbatim(&out_bmp.to_string_lossy()))
        } else {
            Err("Thumbnail generation failed".to_string())
        }
    })
    .await
    .map_err(|e| format!("Thumbnail task failed: {}", e))?
}

fn parse_json_f64(v: &Value) -> Option<f64> {
    v.as_f64()
        .or_else(|| v.as_str().and_then(|s| s.trim().parse::<f64>().ok()))
}

fn strip_win_verbatim(raw: &str) -> String {
    if let Some(unc) = raw.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{}", unc)
    } else if let Some(rest) = raw.strip_prefix(r"\\?\") {
        rest.to_string()
    } else {
        raw.to_string()
    }
}

#[tauri::command]
async fn probe_video(app: AppHandle, path: String) -> Result<VideoMetadata, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let clean_path = strip_win_verbatim(&path);
        let ffprobe = find_binary(&app, "ffprobe");
        let mut duration = 0.0;
        let mut video_codec = String::new();
        let mut chapters = Vec::new();
        let mut audio_tracks = Vec::new();
        let mut subtitles = Vec::new();
        let mut ffprobe_ok = false;

        if let Ok(output) = run_hidden_command(
            &ffprobe,
            &[
                "-v",
                "quiet",
                "-print_format",
                "json",
                "-show_format",
                "-show_streams",
                "-show_chapters",
                &clean_path,
            ],
        ) {
            if output.status.success() {
                if let Ok(json) = serde_json::from_slice::<Value>(&output.stdout) {
                    ffprobe_ok = true;
                    if let Some(d) = parse_json_f64(&json["format"]["duration"]) {
                        duration = d;
                    }

                    if let Some(streams) = json["streams"].as_array() {
                        let mut audio_idx = 0usize;
                        let mut sub_idx = 0usize;

                        for s in streams {
                            let codec_type = s["codec_type"].as_str().unwrap_or("");
                            let stream_index = s["index"].as_u64().unwrap_or(0) as usize;
                            let codec = s["codec_name"].as_str().unwrap_or("unknown").to_string();
                            let lang = s["tags"]["language"]
                                .as_str()
                                .or_else(|| s["tags"]["LANGUAGE"].as_str())
                                .unwrap_or("UND")
                                .to_uppercase();
                            let title = s["tags"]["title"]
                                .as_str()
                                .or_else(|| s["tags"]["TITLE"].as_str())
                                .or_else(|| s["tags"]["handler_name"].as_str())
                                .unwrap_or("")
                                .to_string();

                            if duration <= 0.0 {
                                if let Some(sd) = parse_json_f64(&s["duration"]) {
                                    if sd > duration {
                                        duration = sd;
                                    }
                                }
                            }

                            if codec_type == "video" && video_codec.is_empty() {
                                video_codec = codec;
                            } else if codec_type == "audio" {
                                audio_tracks.push(AudioTrack {
                                    index: audio_idx,
                                    stream_index,
                                    language: lang,
                                    title: if title.is_empty() {
                                        format!("Audio Track {}", audio_idx + 1)
                                    } else {
                                        title
                                    },
                                    codec,
                                });
                                audio_idx += 1;
                            } else if codec_type == "subtitle" {
                                if !["hdmv_pgs_subtitle", "dvd_subtitle", "dvb_subtitle"]
                                    .contains(&codec.to_lowercase().as_str())
                                {
                                    let label = if !title.is_empty() {
                                        format!("{} ({})", title, lang)
                                    } else {
                                        format!("{} Subtitle #{}", lang, sub_idx + 1)
                                    };
                                    subtitles.push(SubtitleTrack {
                                        id: format!("emb_{}", stream_index),
                                        label,
                                        language: lang,
                                        source: "embedded".to_string(),
                                        stream_index: Some(stream_index),
                                        file_path: None,
                                    });
                                    sub_idx += 1;
                                }
                            }
                        }
                    }

                    if let Some(chaps) = json["chapters"].as_array() {
                        for (i, c) in chaps.iter().enumerate() {
                            let start = parse_json_f64(&c["start_time"]).unwrap_or(0.0);
                            let end = parse_json_f64(&c["end_time"]).unwrap_or(duration);
                            let title = c["tags"]["title"]
                                .as_str()
                                .or_else(|| c["tags"]["TITLE"].as_str())
                                .map(|s| s.to_string())
                                .filter(|s| !s.trim().is_empty())
                                .unwrap_or_else(|| format!("Chapter {}", i + 1));

                            chapters.push(ChapterInfo {
                                id: i,
                                title,
                                start,
                                end,
                                thumb: None,
                            });
                        }
                    }
                }
            }
        }

        // Fallback 1: If ffprobe wasn't found / failed, try `ffmpeg -hide_banner -i` stderr parsing
        if !ffprobe_ok {
            let ffmpeg = find_binary(&app, "ffmpeg");
            if let Ok(out) = run_hidden_command(&ffmpeg, &["-hide_banner", "-i", &clean_path]) {
                let stderr = String::from_utf8_lossy(&out.stderr);
                if stderr.contains("Stream #0:") || stderr.contains("Duration:") {
                    let parsed = container_probe::parse_ffmpeg_stderr_probe(&stderr);
                    if duration <= 0.0 {
                        duration = parsed.duration;
                    }
                    if video_codec.is_empty() {
                        video_codec = parsed.video_codec;
                    }
                    if audio_tracks.is_empty() {
                        audio_tracks = parsed.audio_tracks;
                    }
                    if subtitles.is_empty() {
                        subtitles = parsed.subtitles;
                    }
                    if chapters.is_empty() {
                        chapters = parsed.chapters;
                    }
                }
            }
        }

        // Fallback 2: Pure-Rust container probe (MKV/WebM/MP4/MOV/M4V) so embedded audio,
        // subtitles & chapters are still detected even if neither ffprobe nor ffmpeg is installed.
        if audio_tracks.is_empty() || chapters.is_empty() || (ffprobe_ok && subtitles.is_empty() && duration <= 0.0) || !ffprobe_ok {
            if let Some(native) = container_probe::probe_container_fallback(Path::new(&clean_path)) {
                if duration <= 0.0 {
                    duration = native.duration;
                }
                if video_codec.is_empty() {
                    video_codec = native.video_codec;
                }
                if audio_tracks.is_empty() {
                    audio_tracks = native.audio_tracks;
                }
                if subtitles.is_empty() {
                    subtitles = native.subtitles;
                }
                if chapters.is_empty() {
                    chapters = native.chapters;
                }
            }
        }

        let vid_path = Path::new(&clean_path);
        if let (Some(parent), Some(stem)) = (
            vid_path.parent(),
            vid_path.file_stem().and_then(|s| s.to_str()),
        ) {
            let stem_lower = stem.to_lowercase();
            let mut ext_candidates: Vec<(bool, SubtitleTrack)> = Vec::new();
            if let Ok(entries) = fs::read_dir(parent) {
                for entry in entries.filter_map(|e| e.ok()) {
                    let ep = entry.path();
                    if !ep.is_file() {
                        continue;
                    }
                    if let Some((is_exact, ext_low)) = is_matching_external_subtitle(&stem_lower, &ep) {
                        let fname = ep.file_name().and_then(|s| s.to_str()).unwrap_or("");
                        ext_candidates.push((
                            is_exact,
                            SubtitleTrack {
                                id: format!("ext_{}", hash_key(&ep.to_string_lossy())),
                                label: format!("External ({}): {}", ext_low.to_uppercase(), fname),
                                language: ext_low.to_uppercase(),
                                source: "external".to_string(),
                                stream_index: None,
                                file_path: Some(ep.to_string_lossy().to_string()),
                            },
                        ));
                    }
                }
            }
            ext_candidates.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.label.cmp(&b.1.label)));
            for (_, sub) in ext_candidates {
                subtitles.push(sub);
            }
        }

        Ok(VideoMetadata {
            duration,
            video_codec,
            chapters,
            audio_tracks,
            subtitles,
        })
    })
    .await
    .map_err(|e| format!("Video probe task failed: {}", e))?
}

fn read_tag_ci(tags: &Value, keys: &[&str]) -> Option<String> {
    let obj = tags.as_object()?;
    for (k, v) in obj {
        if keys.iter().any(|target| k.eq_ignore_ascii_case(target)) {
            if let Some(s) = v.as_str() {
                let trimmed = s.trim();
                if !trimmed.is_empty() {
                    return Some(trimmed.to_string());
                }
            }
        }
    }
    None
}

fn detect_image_ext(bytes: &[u8]) -> &'static str {
    if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        "jpg"
    } else if bytes.starts_with(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]) {
        "png"
    } else if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        "webp"
    } else if bytes.starts_with(b"BM") {
        "bmp"
    } else {
        "jpg"
    }
}

fn find_cached_cover_by_key(covers_dir: &Path, key: &str) -> Option<String> {
    for ext in ["jpg", "png", "webp", "bmp"] {
        let p = covers_dir.join(format!("{}.{}", key, ext));
        if is_nonempty_file(&p) {
            return Some(strip_win_verbatim(&p.to_string_lossy()));
        }
    }
    None
}

fn save_cover_bytes_to_cache(covers_dir: &Path, key: &str, bytes: &[u8]) -> Option<String> {
    if bytes.len() < 16 {
        return None;
    }
    let ext = detect_image_ext(bytes);
    let out = covers_dir.join(format!("{}.{}", key, ext));
    if fs::write(&out, bytes).is_ok() && is_nonempty_file(&out) {
        Some(strip_win_verbatim(&out.to_string_lossy()))
    } else {
        None
    }
}

fn find_sidecar_cover_image(audio_path: &Path) -> Option<String> {
    let parent = audio_path.parent()?;
    let stem = audio_path.file_stem().and_then(|s| s.to_str()).unwrap_or("");
    let img_exts = ["jpg", "jpeg", "png", "webp", "bmp"];
    if !stem.is_empty() {
        for ext in img_exts {
            let cand = parent.join(format!("{}.{}", stem, ext));
            if is_nonempty_file(&cand) {
                return Some(strip_win_verbatim(&cand.to_string_lossy()));
            }
        }
    }
    for base in ["cover", "folder", "album", "front", "artwork", "albumart", "thumb"] {
        for ext in img_exts {
            let cand = parent.join(format!("{}.{}", base, ext));
            if is_nonempty_file(&cand) {
                return Some(strip_win_verbatim(&cand.to_string_lossy()));
            }
        }
    }
    None
}

fn decode_id3_text_payload(data: &[u8]) -> Option<String> {
    if data.is_empty() {
        return None;
    }
    let enc = data[0];
    let rest = &data[1..];
    let raw = match enc {
        0 | 3 => String::from_utf8_lossy(rest).into_owned(),
        1 | 2 => {
            let mut slice = rest;
            let mut le = enc == 1;
            if slice.starts_with(&[0xFF, 0xFE]) {
                le = true;
                slice = &slice[2..];
            } else if slice.starts_with(&[0xFE, 0xFF]) {
                le = false;
                slice = &slice[2..];
            }
            let units: Vec<u16> = slice
                .chunks_exact(2)
                .map(|c| if le { u16::from_le_bytes([c[0], c[1]]) } else { u16::from_be_bytes([c[0], c[1]]) })
                .collect();
            String::from_utf16_lossy(&units)
        }
        _ => String::from_utf8_lossy(rest).into_owned(),
    };
    let clean = raw.trim_matches('\0').trim().to_string();
    if clean.is_empty() { None } else { Some(clean) }
}

fn skip_encoded_null_string(data: &[u8], enc: u8, start: usize) -> usize {
    if start >= data.len() {
        return data.len();
    }
    if enc == 1 || enc == 2 {
        let mut i = start;
        while i + 1 < data.len() {
            if data[i] == 0 && data[i + 1] == 0 {
                return i + 2;
            }
            i += 2;
        }
        data.len()
    } else {
        data[start..]
            .iter()
            .position(|&b| b == 0)
            .map(|pos| start + pos + 1)
            .unwrap_or(data.len())
    }
}

fn parse_id3v2_quick(path: &Path) -> (Option<String>, Option<String>, Option<String>, Option<Vec<u8>>) {
    use std::io::Read;
    let Ok(mut f) = fs::File::open(path) else {
        return (None, None, None, None);
    };
    let mut header = [0u8; 10];
    if f.read_exact(&mut header).is_err() || &header[0..3] != b"ID3" {
        return (None, None, None, None);
    }
    let ver = header[3];
    let flags = header[5];
    let tag_size = (((header[6] & 0x7F) as usize) << 21)
        | (((header[7] & 0x7F) as usize) << 14)
        | (((header[8] & 0x7F) as usize) << 7)
        | ((header[9] & 0x7F) as usize);
    let read_len = tag_size.min(12 * 1024 * 1024);
    let mut buf = vec![0u8; read_len];
    if f.read_exact(&mut buf).is_err() {
        return (None, None, None, None);
    }

    let mut pos = 0usize;
    // Skip ID3v2.3/2.4 extended header if present
    if ver >= 3 && (flags & 0x40) != 0 && pos + 4 <= buf.len() {
        let ext_size = if ver == 4 {
            (((buf[pos] & 0x7F) as usize) << 21)
                | (((buf[pos + 1] & 0x7F) as usize) << 14)
                | (((buf[pos + 2] & 0x7F) as usize) << 7)
                | ((buf[pos + 3] & 0x7F) as usize)
        } else {
            u32::from_be_bytes([buf[pos], buf[pos + 1], buf[pos + 2], buf[pos + 3]]) as usize + 4
        };
        pos = pos.saturating_add(ext_size);
    }

    let mut title = None;
    let mut artist = None;
    let mut album = None;
    let mut cover = None;

    if ver == 2 {
        while pos + 6 <= buf.len() {
            let id = &buf[pos..pos + 3];
            if id == [0, 0, 0] {
                break;
            }
            let fsize = ((buf[pos + 3] as usize) << 16) | ((buf[pos + 4] as usize) << 8) | (buf[pos + 5] as usize);
            pos += 6;
            if fsize == 0 || pos + fsize > buf.len() {
                break;
            }
            let payload = &buf[pos..pos + fsize];
            if id == b"TT2" && title.is_none() {
                title = decode_id3_text_payload(payload);
            } else if id == b"TP1" && artist.is_none() {
                artist = decode_id3_text_payload(payload);
            } else if id == b"TAL" && album.is_none() {
                album = decode_id3_text_payload(payload);
            } else if id == b"PIC" && cover.is_none() && payload.len() > 6 {
                let enc = payload[0];
                let img_start = skip_encoded_null_string(payload, enc, 5);
                if img_start < payload.len() {
                    cover = Some(payload[img_start..].to_vec());
                }
            }
            pos += fsize;
        }
    } else {
        while pos + 10 <= buf.len() {
            let id = &buf[pos..pos + 4];
            if id == [0, 0, 0, 0] {
                break;
            }
            let fsize = if ver == 4 {
                (((buf[pos + 4] & 0x7F) as usize) << 21)
                    | (((buf[pos + 5] & 0x7F) as usize) << 14)
                    | (((buf[pos + 6] & 0x7F) as usize) << 7)
                    | ((buf[pos + 7] & 0x7F) as usize)
            } else {
                u32::from_be_bytes([buf[pos + 4], buf[pos + 5], buf[pos + 6], buf[pos + 7]]) as usize
            };
            pos += 10;
            if fsize == 0 || pos + fsize > buf.len() {
                break;
            }
            let payload = &buf[pos..pos + fsize];
            if id == b"TIT2" && title.is_none() {
                title = decode_id3_text_payload(payload);
            } else if id == b"TPE1" && artist.is_none() {
                artist = decode_id3_text_payload(payload);
            } else if id == b"TALB" && album.is_none() {
                album = decode_id3_text_payload(payload);
            } else if id == b"APIC" && cover.is_none() && payload.len() > 4 {
                let enc = payload[0];
                let mime_end = payload[1..]
                    .iter()
                    .position(|&b| b == 0)
                    .map(|p| 1 + p + 1)
                    .unwrap_or(payload.len());
                if mime_end < payload.len() {
                    let img_start = skip_encoded_null_string(payload, enc, mime_end + 1);
                    if img_start < payload.len() {
                        cover = Some(payload[img_start..].to_vec());
                    }
                }
            }
            pos += fsize;
        }
    }

    (title, artist, album, cover)
}

fn parse_flac_picture_quick(path: &Path) -> Option<Vec<u8>> {
    use std::io::Read;
    let mut f = fs::File::open(path).ok()?;
    let mut magic = [0u8; 4];
    f.read_exact(&mut magic).ok()?;
    if &magic != b"fLaC" {
        return None;
    }
    loop {
        let mut blk = [0u8; 4];
        f.read_exact(&mut blk).ok()?;
        let is_last = (blk[0] & 0x80) != 0;
        let btype = blk[0] & 0x7F;
        let blen = ((blk[1] as usize) << 16) | ((blk[2] as usize) << 8) | (blk[3] as usize);
        if blen > 16 * 1024 * 1024 {
            return None;
        }
        let mut data = vec![0u8; blen];
        f.read_exact(&mut data).ok()?;
        if btype == 6 && data.len() >= 32 {
            let mut cur = 4usize; // skip picture type
            let mime_len = u32::from_be_bytes([data[cur], data[cur + 1], data[cur + 2], data[cur + 3]]) as usize;
            cur += 4 + mime_len;
            if cur + 4 <= data.len() {
                let desc_len = u32::from_be_bytes([data[cur], data[cur + 1], data[cur + 2], data[cur + 3]]) as usize;
                cur += 4 + desc_len + 16; // width, height, depth, colors
                if cur + 4 <= data.len() {
                    let pic_len = u32::from_be_bytes([data[cur], data[cur + 1], data[cur + 2], data[cur + 3]]) as usize;
                    cur += 4;
                    if cur + pic_len <= data.len() && pic_len > 16 {
                        return Some(data[cur..cur + pic_len].to_vec());
                    }
                }
            }
        }
        if is_last {
            break;
        }
    }
    None
}

fn find_mp4_covr_bytes(buf: &[u8]) -> Option<Vec<u8>> {
    // Locate "covr" atom -> child "data" atom -> skip 8-byte data atom version/flags/reserved
    for i in 0..buf.len().saturating_sub(24) {
        if &buf[i + 4..i + 8] == b"covr" {
            let covr_size = u32::from_be_bytes([buf[i], buf[i + 1], buf[i + 2], buf[i + 3]]) as usize;
            let covr_end = i.saturating_add(covr_size).min(buf.len());
            let mut inner = i + 8;
            while inner + 16 <= covr_end {
                let child_size = u32::from_be_bytes([buf[inner], buf[inner + 1], buf[inner + 2], buf[inner + 3]]) as usize;
                if child_size < 16 || inner + child_size > covr_end {
                    break;
                }
                if &buf[inner + 4..inner + 8] == b"data" {
                    let img_slice = &buf[inner + 16..inner + child_size];
                    if img_slice.len() > 16 {
                        return Some(img_slice.to_vec());
                    }
                }
                inner += child_size;
            }
        }
    }
    None
}

fn extract_pure_rust_cover(clean_path: &str, covers_dir: &Path, key: &str) -> (Option<String>, Option<String>, Option<String>, Option<String>) {
    let p = Path::new(clean_path);
    let ext = p.extension().and_then(|s| s.to_str()).unwrap_or("").to_lowercase();
    let (mut t, mut a, mut al, mut bytes) = (None, None, None, None);
    if matches!(ext.as_str(), "mp3" | "wav" | "aac") {
        (t, a, al, bytes) = parse_id3v2_quick(p);
    } else if ext == "flac" {
        bytes = parse_flac_picture_quick(p);
    } else if matches!(ext.as_str(), "m4a" | "mp4" | "m4b") {
        if let Ok(mut file) = fs::File::open(p) {
            use std::io::Read;
            let mut head = vec![0u8; 4 * 1024 * 1024];
            if let Ok(n) = file.read(&mut head) {
                bytes = find_mp4_covr_bytes(&head[..n]);
            }
        }
    }
    let cover = bytes.and_then(|b| save_cover_bytes_to_cache(covers_dir, key, &b));
    (t, a, al, cover)
}

fn probe_audio_metadata_sync(app: &AppHandle, path: String) -> AudioMetadata {
    let clean_path = strip_win_verbatim(&path);
    let covers_dir = cache_dir(app, "covers");
    let cover_key = hash_key(&clean_path);
    let cached_cover = find_cached_cover_by_key(&covers_dir, &cover_key);

    let ffprobe = find_binary(app, "ffprobe");
        let ffprobe_json = run_hidden_command(
            &ffprobe,
            &[
                "-v",
                "quiet",
                "-print_format",
                "json",
                "-show_format",
                "-show_streams",
                &clean_path,
            ],
        )
        .ok()
        .filter(|out| out.status.success())
        .and_then(|out| serde_json::from_slice::<Value>(&out.stdout).ok());

        let mut meta = empty_audio_metadata();
        let mut has_cover_stream = false;

        if let Some(json) = &ffprobe_json {
            let format_tags = &json["format"]["tags"];
            let stream_tags = json["streams"]
                .as_array()
                .and_then(|arr| arr.iter().find(|s| s["codec_type"].as_str() == Some("audio")))
                .map(|s| &s["tags"]);

            let read_audio_tag = |keys: &[&str]| -> Option<String> {
                read_tag_ci(format_tags, keys).or_else(|| stream_tags.and_then(|st| read_tag_ci(st, keys)))
            };

            meta.title = read_audio_tag(&["title"]);
            meta.artist = read_audio_tag(&["artist", "album_artist", "albumartist"]);
            meta.album = read_audio_tag(&["album"]);
            meta.album_artist = read_audio_tag(&["album_artist", "albumartist"]);
            meta.genre = read_audio_tag(&["genre"]);
            meta.year = read_audio_tag(&["date", "year", "tdrc", "tyer"]);
            meta.track_number = read_audio_tag(&["track", "trck", "tracknumber"]);
            meta.comment = read_audio_tag(&["comment", "description"]);
            meta.replaygain_track_gain_db = parse_gain_db_tag(read_audio_tag(&["replaygain_track_gain"]), false)
                .or_else(|| parse_gain_db_tag(read_audio_tag(&["r128_track_gain"]), true));
            meta.replaygain_album_gain_db = parse_gain_db_tag(read_audio_tag(&["replaygain_album_gain"]), false)
                .or_else(|| parse_gain_db_tag(read_audio_tag(&["r128_album_gain"]), true));
            meta.replaygain_track_peak = read_audio_tag(&["replaygain_track_peak", "replaygain_album_peak"])
                .and_then(|s| s.parse::<f64>().ok())
                .filter(|v| v.is_finite() && *v > 0.0 && *v <= 4.0);

            has_cover_stream = json["streams"]
                .as_array()
                .map(|streams| {
                    streams.iter().any(|s| {
                        s["disposition"]["attached_pic"].as_i64() == Some(1)
                            || (s["codec_type"].as_str() == Some("video")
                                && matches!(
                                    s["codec_name"].as_str(),
                                    Some("mjpeg" | "png" | "bmp" | "webp" | "gif")
                                ))
                    })
                })
                .unwrap_or(false);
        }

        let mut cover_path = cached_cover;

        if cover_path.is_none() && has_cover_stream {
            let out_path = covers_dir.join(format!("{}.jpg", cover_key));
            let out_str = strip_win_verbatim(&out_path.to_string_lossy());
            let res = run_hidden_command(
            &find_binary(app, "ffmpeg"),
            &[
                "-y",
                "-i",
                &clean_path,
                "-map",
                "0:v:0",
                "-an",
                "-frames:v",
                "1",
                "-vf",
                "scale='min(320,iw)':-2",
                "-pix_fmt",
                "yuvj420p",
                "-q:v",
                "4",
                &out_str,
            ],
        );
        if matches!(res, Ok(o) if o.status.success()) && is_nonempty_file(&out_path) {
            cover_path = Some(out_str);
        }
    }

    // Pure-Rust ID3/FLAC/M4A fallback (works even without FFmpeg/FFprobe binaries)
    if cover_path.is_none() || meta.title.is_none() || meta.artist.is_none() {
        let (rt_title, rt_artist, rt_album, rt_cover) =
            extract_pure_rust_cover(&clean_path, &covers_dir, &cover_key);
        if meta.title.is_none() { meta.title = rt_title; }
        if meta.artist.is_none() { meta.artist = rt_artist; }
        if meta.album.is_none() { meta.album = rt_album; }
        if cover_path.is_none() { cover_path = rt_cover; }
    }

    // Sidecar artwork in folder (cover.jpg, folder.jpg, <song>.jpg, etc.)
    if cover_path.is_none() {
        cover_path = find_sidecar_cover_image(Path::new(&clean_path));
    }

    // Windows Shell thumbnail fallback (for WMP/Explorer-tagged files)
    if cover_path.is_none() {
        let out_bmp = covers_dir.join(format!("{}.bmp", cover_key));
        if is_nonempty_file(&out_bmp) {
            cover_path = Some(strip_win_verbatim(&out_bmp.to_string_lossy()));
        } else if windows_thumbs::extract_windows_thumbnail(Path::new(&clean_path), &out_bmp, 320, 320).is_ok()
            && is_nonempty_file(&out_bmp)
        {
            cover_path = Some(strip_win_verbatim(&out_bmp.to_string_lossy()));
        }
    }

    meta.cover_path = cover_path;
    meta
}

#[tauri::command]
async fn probe_audio_metadata(app: AppHandle, path: String) -> AudioMetadata {
    tauri::async_runtime::spawn_blocking(move || probe_audio_metadata_sync(&app, path))
        .await
        .unwrap_or_else(|_| empty_audio_metadata())
}

#[derive(Deserialize)]
struct UpdateAudioMetadataRequest {
    paths: Vec<String>,
    apply_title: bool,
    title: String,
    apply_artist: bool,
    artist: String,
    apply_album: bool,
    album: String,
    apply_album_artist: bool,
    album_artist: String,
    apply_genre: bool,
    genre: String,
    apply_year: bool,
    year: String,
    apply_track_number: bool,
    track_number: String,
    apply_comment: bool,
    comment: String,
    cover_action: String, // "keep" | "set" | "remove"
    cover_image_path: Option<String>,
    custom_ffmpeg_path: Option<String>,
}

#[derive(Serialize)]
struct UpdatedTrackMetadataItem {
    path: String,
    metadata: AudioMetadata,
}

#[derive(Serialize)]
struct UpdateAudioMetadataResult {
    updated: Vec<UpdatedTrackMetadataItem>,
    failed: Vec<String>,
    warnings: Vec<String>,
}

#[tauri::command]
fn update_audio_metadata(
    app: AppHandle,
    req: UpdateAudioMetadataRequest,
) -> Result<UpdateAudioMetadataResult, String> {
    if req.paths.is_empty() {
        return Err("No tracks selected.".to_string());
    }

    let ff_status = media_converter::resolve_ffmpeg_binary(&app, req.custom_ffmpeg_path.as_deref());
    if !ff_status.available {
        return Err("FFmpeg was not found. Locate ffmpeg.exe to edit embedded ID3 metadata and cover art.".to_string());
    }
    let ffmpeg = PathBuf::from(&ff_status.path);

    let set_cover_path = if req.cover_action == "set" {
        let raw = req.cover_image_path.as_deref().unwrap_or("").trim();
        if raw.is_empty() || !Path::new(raw).exists() {
            return Err("Selected cover art image file was not found.".to_string());
        }
        Some(raw.to_string())
    } else {
        None
    };

    let mut updated = Vec::new();
    let mut failed = Vec::new();
    let mut warnings = Vec::new();
    let covers_dir = cache_dir(&app, "covers");

    for (idx, track_path_str) in req.paths.iter().enumerate() {
        let orig_path = Path::new(track_path_str);
        if !orig_path.exists() || !orig_path.is_file() {
            failed.push(format!("{}: File not found", track_path_str));
            continue;
        }
        let Some(parent) = orig_path.parent() else {
            failed.push(format!("{}: Invalid parent directory", track_path_str));
            continue;
        };
        let ext = orig_path
            .extension()
            .and_then(|s| s.to_str())
            .unwrap_or("mp3")
            .to_lowercase();
        let tmp_path = parent.join(format!(".vmp_tag_{}_{}.{}", hash_key(track_path_str), idx, ext));
        let bak_path = parent.join(format!(".vmp_bak_{}_{}.{}", hash_key(track_path_str), idx, ext));
        let tmp_str = tmp_path.to_string_lossy().to_string();

        let build_meta_args = |include_cover: &str| -> Vec<String> {
            let mut args = vec!["-y".to_string(), "-i".to_string(), track_path_str.clone()];
            if include_cover == "set" {
                if let Some(cov) = &set_cover_path {
                    args.extend([
                        "-i".to_string(),
                        cov.clone(),
                        "-map".to_string(),
                        "0:a".to_string(),
                        "-map".to_string(),
                        "1:v".to_string(),
                        "-c:a".to_string(),
                        "copy".to_string(),
                        "-c:v".to_string(),
                        "mjpeg".to_string(),
                        "-disposition:v:0".to_string(),
                        "attached_pic".to_string(),
                        "-metadata:s:v".to_string(),
                        "title=Album cover".to_string(),
                        "-metadata:s:v".to_string(),
                        "comment=Cover (front)".to_string(),
                    ]);
                }
            } else if include_cover == "remove" {
                args.extend(["-map".to_string(), "0:a".to_string(), "-c".to_string(), "copy".to_string()]);
            } else {
                args.extend(["-map".to_string(), "0".to_string(), "-c".to_string(), "copy".to_string()]);
            }

            if ext == "mp3" {
                args.extend(["-id3v2_version".to_string(), "3".to_string()]);
            } else if ext == "m4a" || ext == "mp4" || ext == "m4b" {
                args.extend(["-movflags".to_string(), "+faststart".to_string()]);
            }

            let mut push_tag = |apply: bool, key: &str, val: &str| {
                if apply {
                    args.push("-metadata".to_string());
                    args.push(format!("{}={}", key, val.trim()));
                }
            };
            push_tag(req.apply_title, "title", &req.title);
            push_tag(req.apply_artist, "artist", &req.artist);
            push_tag(req.apply_album, "album", &req.album);
            push_tag(req.apply_album_artist, "album_artist", &req.album_artist);
            push_tag(req.apply_genre, "genre", &req.genre);
            push_tag(req.apply_year, "date", &req.year);
            push_tag(req.apply_track_number, "track", &req.track_number);
            push_tag(req.apply_comment, "comment", &req.comment);

            args.push(tmp_str.clone());
            args
        };

        let mut args = build_meta_args(&req.cover_action);
        let mut ref_args: Vec<&str> = args.iter().map(|s| s.as_str()).collect();
        let mut res = run_hidden_command(&ffmpeg, &ref_args);

        let mut succeeded = matches!(&res, Ok(o) if o.status.success() && tmp_path.exists() && fs::metadata(&tmp_path).map(|m| m.len() > 0).unwrap_or(false));
        if !succeeded && req.cover_action == "set" {
            // Some containers (e.g. .wav / .ogg) reject attached video streams via -disposition; retry tags without cover
            let _ = fs::remove_file(&tmp_path);
            args = build_meta_args("remove");
            ref_args = args.iter().map(|s| s.as_str()).collect();
            res = run_hidden_command(&ffmpeg, &ref_args);
            succeeded = matches!(&res, Ok(o) if o.status.success() && tmp_path.exists() && fs::metadata(&tmp_path).map(|m| m.len() > 0).unwrap_or(false));
            if succeeded {
                warnings.push(format!(
                    "{}: Updated text tags, but embedded cover art isn't supported for .{} containers.",
                    orig_path.file_name().and_then(|n| n.to_str()).unwrap_or(track_path_str),
                    ext
                ));
            }
        }

        if !succeeded {
            let _ = fs::remove_file(&tmp_path);
            let err_detail = match res {
                Ok(o) => String::from_utf8_lossy(&o.stderr).lines().last().unwrap_or("FFmpeg returned an error").to_string(),
                Err(e) => e,
            };
            failed.push(format!("{}: {}", orig_path.file_name().and_then(|n| n.to_str()).unwrap_or(track_path_str), err_detail));
            continue;
        }

        // Atomic swap: move original -> backup, temp -> original, delete backup
        let _ = fs::remove_file(&bak_path);
        if let Err(e) = fs::rename(orig_path, &bak_path) {
            let _ = fs::remove_file(&tmp_path);
            failed.push(format!("{}: File may be locked or open ({})", orig_path.file_name().and_then(|n| n.to_str()).unwrap_or(track_path_str), e));
            continue;
        }
        if let Err(e) = fs::rename(&tmp_path, orig_path) {
            let _ = fs::rename(&bak_path, orig_path);
            let _ = fs::remove_file(&tmp_path);
            failed.push(format!("{}: Failed to save updated file ({})", orig_path.file_name().and_then(|n| n.to_str()).unwrap_or(track_path_str), e));
            continue;
        }
        let _ = fs::remove_file(&bak_path);

        // Refresh cover cache immediately using resolved ffmpeg so updated artwork renders even if bundled ffmpeg wasn't present
        let cached_cov = covers_dir.join(format!("{}.jpg", hash_key(track_path_str)));
        let _ = fs::remove_file(&cached_cov);
        if req.cover_action == "set" {
            if let Some(cov_src) = &set_cover_path {
                let cov_out_str = cached_cov.to_string_lossy().to_string();
                let _ = run_hidden_command(
                    &ffmpeg,
                    &["-y", "-i", cov_src, "-vf", "scale=320:-1", "-q:v", "4", &cov_out_str],
                );
            }
        }

        let refreshed = probe_audio_metadata_sync(&app, track_path_str.clone());
        updated.push(UpdatedTrackMetadataItem {
            path: track_path_str.clone(),
            metadata: refreshed,
        });
    }

    Ok(UpdateAudioMetadataResult { updated, failed, warnings })
}

fn is_matching_external_subtitle(video_stem_lower: &str, candidate: &Path) -> Option<(bool, String)> {
    let ext_low = candidate.extension()?.to_str()?.to_lowercase();
    if ext_low != "srt" && ext_low != "vtt" && ext_low != "ass" && ext_low != "ssa" {
        return None;
    }
    let sub_stem = candidate.file_stem()?.to_str()?.to_lowercase();
    if sub_stem == video_stem_lower {
        return Some((true, ext_low));
    }
    for sep in ['.', '_', '-', ' '] {
        if sub_stem.starts_with(&format!("{}{}", video_stem_lower, sep)) {
            return Some((false, ext_low));
        }
    }
    None
}

fn ass_time_to_vtt(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    let (hms, frac) = trimmed.split_once('.')?;
    let mut parts = hms.split(':');
    let h: u32 = parts.next()?.parse().ok()?;
    let m: u32 = parts.next()?.parse().ok()?;
    let s: u32 = parts.next()?.parse().ok()?;
    let frac_digits: String = frac.chars().take(3).collect();
    let ms: u32 = match frac_digits.len() {
        1 => frac_digits.parse::<u32>().ok()? * 100,
        2 => frac_digits.parse::<u32>().ok()? * 10,
        3 => frac_digits.parse::<u32>().ok()?,
        _ => return None,
    };
    Some(format!("{:02}:{:02}:{:02}.{:03}", h, m, s, ms))
}

fn strip_ass_overrides(raw: &str) -> String {
    let mut clean = String::with_capacity(raw.len());
    let mut in_brace = false;
    for ch in raw.chars() {
        if ch == '{' {
            in_brace = true;
            continue;
        }
        if ch == '}' {
            in_brace = false;
            continue;
        }
        if !in_brace {
            clean.push(ch);
        }
    }
    clean
        .replace("\\N", "\n")
        .replace("\\n", "\n")
        .replace("\\h", " ")
        .trim()
        .to_string()
}

fn ass_to_vtt(ass: &str) -> String {
    let mut vtt = String::from("WEBVTT\n\n");
    let mut in_events = false;
    let mut start_idx: usize = 1;
    let mut end_idx: usize = 2;
    let mut text_idx: usize = 9;

    for raw_line in ass.replace("\r\n", "\n").lines() {
        let line = raw_line.trim();
        if line.starts_with('[') && line.ends_with(']') {
            in_events = line.eq_ignore_ascii_case("[Events]");
            continue;
        }
        if !in_events {
            continue;
        }
        if let Some(fmt_rest) = line.strip_prefix("Format:") {
            for (idx, col) in fmt_rest.split(',').enumerate() {
                match col.trim().to_ascii_lowercase().as_str() {
                    "start" => start_idx = idx,
                    "end" => end_idx = idx,
                    "text" => text_idx = idx,
                    _ => {}
                }
            }
            continue;
        }
        if let Some(dlg_rest) = line.strip_prefix("Dialogue:") {
            let fields: Vec<&str> = dlg_rest.splitn(text_idx + 1, ',').collect();
            if fields.len() <= text_idx || fields.len() <= start_idx || fields.len() <= end_idx {
                continue;
            }
            if let (Some(st), Some(en)) = (ass_time_to_vtt(fields[start_idx]), ass_time_to_vtt(fields[end_idx])) {
                let body = strip_ass_overrides(fields[text_idx]);
                if !body.is_empty() {
                    vtt.push_str(&format!("{} --> {}\n{}\n\n", st, en, body));
                }
            }
        }
    }
    vtt
}

fn srt_to_vtt(srt: &str) -> String {
    let mut vtt = String::from("WEBVTT\n\n");
    for line in srt.replace("\r\n", "\n").lines() {
        if line.contains("-->") {
            vtt.push_str(&line.replace(',', "."));
        } else {
            vtt.push_str(line);
        }
        vtt.push('\n');
    }
    vtt
}

#[tauri::command]
async fn extract_subtitle(
    app: AppHandle,
    video_path: String,
    source: String,
    stream_index: Option<usize>,
    file_path: Option<String>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let subs_dir = cache_dir(&app, "subs");

        if source == "external" {
            let fp = file_path.ok_or("Missing external subtitle path")?;
            let clean_fp = strip_win_verbatim(&fp);
            let low = clean_fp.to_lowercase();
            if low.ends_with(".vtt") {
                return Ok(clean_fp);
            }
            let bytes = fs::read(&clean_fp).map_err(|e| format!("Failed to read subtitle file: {}", e))?;
            let content = decode_text_bytes(&bytes);
            let out_path = subs_dir.join(format!("{}.vtt", hash_key(&clean_fp)));
            let converted = if low.ends_with(".ass") || low.ends_with(".ssa") {
                ass_to_vtt(&content)
            } else {
                srt_to_vtt(&content)
            };
            fs::write(&out_path, converted).map_err(|e| e.to_string())?;
            return Ok(out_path.to_string_lossy().to_string());
        }

        let clean_video = strip_win_verbatim(&video_path);
        let idx = stream_index.ok_or("Missing subtitle stream index")?;
        let key = hash_key(&format!("{}_sub_{}", clean_video, idx));
        let out_path = subs_dir.join(format!("{}.vtt", key));

        if out_path.exists() {
            return Ok(out_path.to_string_lossy().to_string());
        }

        let ffmpeg = find_binary(&app, "ffmpeg");
        let map_arg = format!("0:{}", idx);
        let out_str = out_path.to_string_lossy().to_string();

        let output = run_hidden_command(
            &ffmpeg,
            &[
                "-y",
                "-i",
                &clean_video,
                "-map",
                &map_arg,
                "-c:s",
                "webvtt",
                "-f",
                "webvtt",
                &out_str,
            ],
        )?;

        if output.status.success() && out_path.exists() {
            Ok(out_str)
        } else {
            let err_msg = String::from_utf8_lossy(&output.stderr);
            Err(format!("Failed to extract embedded subtitle (ffmpeg): {}", err_msg.lines().last().unwrap_or("unknown error")))
        }
    })
    .await
    .map_err(|e| format!("Subtitle extraction task failed: {}", e))?
}

#[tauri::command]
async fn prepare_video(
    app: AppHandle,
    path: String,
    video_codec: String,
    audio_index: Option<usize>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let clean_path = strip_win_verbatim(&path);
        let trans_dir = cache_dir(&app, "playable");
        let a_idx = audio_index.unwrap_or(0);
        let key = hash_key(&format!("{}_a{}", clean_path, a_idx));
        let out_path = trans_dir.join(format!("{}.mp4", key));

        if out_path.exists() {
            return Ok(out_path.to_string_lossy().to_string());
        }

        let ffmpeg = find_binary(&app, "ffmpeg");
        let out_str = out_path.to_string_lossy().to_string();
        let audio_map = format!("0:a:{}?", a_idx);

        let v_codec = if video_codec == "h264" || video_codec.is_empty() {
            "copy"
        } else {
            "libx264"
        };

        let mut args = vec![
            "-y",
            "-i",
            &clean_path,
            "-map",
            "0:v:0",
            "-map",
            &audio_map,
            "-sn",
            "-c:v",
            v_codec,
        ];
        if v_codec == "libx264" {
            args.extend_from_slice(&["-preset", "ultrafast", "-crf", "24"]);
        }
        args.extend_from_slice(&[
            "-c:a",
            "aac",
            "-ac",
            "2",
            "-b:a",
            "256k",
            "-movflags",
            "+faststart",
            &out_str,
        ]);

        let output = run_hidden_command(&ffmpeg, &args)?;
        if output.status.success() && out_path.exists() {
            Ok(out_str)
        } else {
            Ok(clean_path)
        }
    })
    .await
    .map_err(|e| format!("Prepare video task failed: {}", e))?
}

#[derive(Serialize)]
struct MissingPathsReport {
    missing_files: Vec<String>,
    missing_folders: Vec<String>,
}

#[tauri::command]
async fn prepare_audio_track(
    app: AppHandle,
    path: String,
    audio_index: usize,
    force_extract: Option<bool>,
    custom_ffmpeg_path: Option<String>,
) -> Result<String, String> {
    if audio_index == 0 && !force_extract.unwrap_or(false) {
        return Ok(path);
    }
    tauri::async_runtime::spawn_blocking(move || {
        let trans_dir = cache_dir(&app, "playable_audio");
        let key = hash_key(&format!("{}_aud_{}", path, audio_index));
        let out_path = trans_dir.join(format!("{}.m4a", key));

        if out_path.exists() {
            return Ok(out_path.to_string_lossy().to_string());
        }

        let ff_status = media_converter::resolve_ffmpeg_binary(&app, custom_ffmpeg_path.as_deref());
        let ffmpeg = if ff_status.available {
            PathBuf::from(&ff_status.path)
        } else {
            find_binary(&app, "ffmpeg")
        };
        let out_str = out_path.to_string_lossy().to_string();
        let audio_map = format!("0:a:{}?", audio_index);

        let output = run_hidden_command(
            &ffmpeg,
            &[
                "-y",
                "-i",
                &path,
                "-vn",
                "-map",
                &audio_map,
                "-c:a",
                "aac",
                "-ac",
                "2",
                "-b:a",
                "256k",
                "-movflags",
                "+faststart",
                &out_str,
            ],
        )?;

        if output.status.success() && out_path.exists() {
            Ok(out_str)
        } else {
            Ok(path)
        }
    })
    .await
    .map_err(|e| format!("Audio track task failed: {}", e))?
}

#[derive(Serialize)]
struct MediaStreamSummary {
    index: usize,
    codec_type: String,
    codec: String,
    language: String,
    title: String,
    details: String,
}

#[derive(Serialize)]
struct MediaCodecInfo {
    file_name: String,
    file_path: String,
    container_format: String,
    duration: f64,
    file_size_bytes: u64,
    overall_bitrate_bps: Option<u64>,
    has_video: bool,
    video_codec: Option<String>,
    video_codec_long: Option<String>,
    video_profile: Option<String>,
    width: Option<u32>,
    height: Option<u32>,
    frame_rate: Option<String>,
    video_bitrate_bps: Option<u64>,
    pixel_format: Option<String>,
    color_space: Option<String>,
    has_audio: bool,
    audio_codec: Option<String>,
    audio_codec_long: Option<String>,
    sample_rate_hz: Option<u32>,
    channels: Option<u32>,
    channel_layout: Option<String>,
    audio_bitrate_bps: Option<u64>,
    bits_per_sample: Option<u32>,
    streams: Vec<MediaStreamSummary>,
}

fn parse_ffprobe_u64(val: &Value) -> Option<u64> {
    if let Some(n) = val.as_u64() {
        Some(n)
    } else if let Some(s) = val.as_str() {
        s.trim().parse::<u64>().ok()
    } else {
        None
    }
}

fn format_ffprobe_fps(rate_str: &str) -> Option<String> {
    let trimmed = rate_str.trim();
    if trimmed.is_empty() || trimmed == "0/0" {
        return None;
    }
    if let Some((num_s, den_s)) = trimmed.split_once('/') {
        let num = num_s.parse::<f64>().ok()?;
        let den = den_s.parse::<f64>().ok()?;
        if den <= 0.0 || num <= 0.0 {
            return None;
        }
        let fps = num / den;
        if (fps - fps.round()).abs() < 0.01 {
            return Some(format!("{:.0} fps", fps.round()));
        }
        return Some(format!("{:.2} fps", fps));
    }
    trimmed.parse::<f64>().ok().filter(|v| *v > 0.0).map(|v| format!("{:.2} fps", v))
}

#[tauri::command]
async fn inspect_media_info(app: AppHandle, path: String) -> Result<MediaCodecInfo, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let p_obj = Path::new(&path);
        let file_meta = fs::metadata(p_obj);
        let file_size_bytes = file_meta.map(|m| m.len()).unwrap_or(0);
        let file_name = p_obj
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or(&path)
            .to_string();
        let ext_lower = p_obj
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_lowercase();

        let ffprobe = find_binary(&app, "ffprobe");
        let json: Value = match run_hidden_command(
            &ffprobe,
            &[
                "-v",
                "quiet",
                "-print_format",
                "json",
                "-show_format",
                "-show_streams",
                &path,
            ],
        ) {
            Ok(output) if output.status.success() => {
                serde_json::from_slice(&output.stdout).unwrap_or(Value::Null)
            }
            _ => Value::Null,
        };

        let mut container_format = json["format"]["format_long_name"]
            .as_str()
            .or_else(|| json["format"]["format_name"].as_str())
            .unwrap_or("")
            .to_string();

        let mut duration = json["format"]["duration"]
            .as_str()
            .and_then(|s| s.parse::<f64>().ok())
            .unwrap_or(0.0);

        let mut overall_bitrate_bps = parse_ffprobe_u64(&json["format"]["bit_rate"]);

        let mut has_video = false;
        let mut video_codec = None;
        let mut video_codec_long = None;
        let mut video_profile = None;
        let mut width = None;
        let mut height = None;
        let mut frame_rate = None;
        let mut video_bitrate_bps = None;
        let mut pixel_format = None;
        let mut color_space = None;

        let mut has_audio = false;
        let mut audio_codec = None;
        let mut audio_codec_long = None;
        let mut sample_rate_hz = None;
        let mut channels = None;
        let mut channel_layout = None;
        let mut audio_bitrate_bps = None;
        let mut bits_per_sample = None;

        let mut streams_summary = Vec::new();

        if let Some(streams) = json["streams"].as_array() {
            for s in streams {
                let codec_type = s["codec_type"].as_str().unwrap_or("unknown").to_string();
                let codec = s["codec_name"].as_str().unwrap_or("unknown").to_string();
                let is_cover = s["disposition"]["attached_pic"].as_i64() == Some(1);
                let index = s["index"].as_u64().unwrap_or(0) as usize;
                let language = s["tags"]["language"]
                    .as_str()
                    .unwrap_or("UND")
                    .to_uppercase();
                let title = s["tags"]["title"].as_str().unwrap_or("").to_string();

                let details = if codec_type == "video" {
                    let w = s["width"].as_u64().map(|v| v as u32);
                    let h = s["height"].as_u64().map(|v| v as u32);
                    let fps = s["avg_frame_rate"]
                        .as_str()
                        .and_then(format_ffprobe_fps)
                        .or_else(|| s["r_frame_rate"].as_str().and_then(format_ffprobe_fps));
                    let br = parse_ffprobe_u64(&s["bit_rate"]);
                    let pix = s["pix_fmt"].as_str().map(|v| v.to_string());
                    let prof = s["profile"].as_str().map(|v| v.to_string());
                    let cspace = s["color_space"].as_str().map(|v| v.to_string());

                    if !has_video && !is_cover {
                        has_video = true;
                        video_codec = Some(codec.clone());
                        video_codec_long = s["codec_long_name"].as_str().map(|v| v.to_string());
                        video_profile = prof.clone();
                        width = w;
                        height = h;
                        frame_rate = fps.clone();
                        video_bitrate_bps = br;
                        pixel_format = pix.clone();
                        color_space = cspace;
                    }
                    let res = match (w, h) {
                        (Some(ww), Some(hh)) => format!("{}x{}", ww, hh),
                        _ => "Unknown res".to_string(),
                    };
                    format!(
                        "{}{}{}",
                        res,
                        fps.as_deref().map(|f| format!(" • {}", f)).unwrap_or_default(),
                        if is_cover { " • Attached Cover" } else { "" }
                    )
                } else if codec_type == "audio" {
                    let sr = s["sample_rate"]
                        .as_str()
                        .and_then(|v| v.parse::<u32>().ok())
                        .or_else(|| s["sample_rate"].as_u64().map(|v| v as u32));
                    let ch = s["channels"].as_u64().map(|v| v as u32);
                    let layout = s["channel_layout"].as_str().map(|v| v.to_string());
                    let br = parse_ffprobe_u64(&s["bit_rate"]);
                    let bps = s["bits_per_raw_sample"]
                        .as_str()
                        .and_then(|v| v.parse::<u32>().ok())
                        .or_else(|| {
                            s["bits_per_sample"]
                                .as_u64()
                                .filter(|&v| v > 0)
                                .map(|v| v as u32)
                        });

                    if !has_audio {
                        has_audio = true;
                        audio_codec = Some(codec.clone());
                        audio_codec_long = s["codec_long_name"].as_str().map(|v| v.to_string());
                        sample_rate_hz = sr;
                        channels = ch;
                        channel_layout = layout.clone();
                        audio_bitrate_bps = br;
                        bits_per_sample = bps;
                    }
                    let sr_str = sr
                        .map(|hz| format!("{:.1} kHz", (hz as f64) / 1000.0))
                        .unwrap_or_default();
                    let ch_str = layout
                        .or_else(|| ch.map(|c| format!("{} ch", c)))
                        .unwrap_or_default();
                    [sr_str, ch_str]
                        .into_iter()
                        .filter(|x| !x.is_empty())
                        .collect::<Vec<_>>()
                        .join(" • ")
                } else {
                    title.clone()
                };

                streams_summary.push(MediaStreamSummary {
                    index,
                    codec_type,
                    codec,
                    language,
                    title,
                    details,
                });
            }
        }

        if json.is_null() || (!has_video && !has_audio) {
            let native = windows_media_props::probe_native_media_props(p_obj);
            if container_format.is_empty() {
                container_format = native
                    .container_format
                    .unwrap_or_else(|| {
                        if ext_lower.is_empty() {
                            "Media File".to_string()
                        } else {
                            format!("{} Container", ext_lower.to_uppercase())
                        }
                    });
            }
            if duration <= 0.0 {
                duration = native.duration_sec.unwrap_or(0.0);
            }
            if !has_video && (native.width.is_some() || native.video_codec.is_some() || VIDEO_EXTS.contains(&ext_lower.as_str())) {
                has_video = true;
            }
            if width.is_none() {
                width = native.width;
            }
            if height.is_none() {
                height = native.height;
            }
            if frame_rate.is_none() {
                frame_rate = native.frame_rate;
            }
            if video_bitrate_bps.is_none() {
                video_bitrate_bps = native.video_bitrate_bps;
            }
            if video_codec.is_none() {
                video_codec = native.video_codec;
            }
            if !has_audio && (native.sample_rate_hz.is_some() || native.channels.is_some() || native.audio_codec.is_some() || AUDIO_EXTS.contains(&ext_lower.as_str())) {
                has_audio = true;
            }
            if sample_rate_hz.is_none() {
                sample_rate_hz = native.sample_rate_hz;
            }
            if channels.is_none() {
                channels = native.channels;
            }
            if channel_layout.is_none() {
                channel_layout = channels.map(|ch| match ch {
                    1 => "mono".to_string(),
                    2 => "stereo".to_string(),
                    6 => "5.1".to_string(),
                    8 => "7.1".to_string(),
                    _ => format!("{} ch", ch),
                });
            }
            if audio_bitrate_bps.is_none() {
                audio_bitrate_bps = native.audio_bitrate_bps;
            }
            if audio_codec.is_none() {
                audio_codec = native.audio_codec.or_else(|| {
                    if AUDIO_EXTS.contains(&ext_lower.as_str()) {
                        Some(ext_lower.clone())
                    } else {
                        None
                    }
                });
            }
        } else if container_format.is_empty() {
            container_format = if ext_lower.is_empty() {
                "Unknown".to_string()
            } else {
                ext_lower.to_uppercase()
            };
        }

        if overall_bitrate_bps.is_none() && duration > 0.0 && file_size_bytes > 0 {
            overall_bitrate_bps = Some(((file_size_bytes as f64 * 8.0) / duration).round() as u64);
        }

        Ok(MediaCodecInfo {
            file_name,
            file_path: path,
            container_format,
            duration,
            file_size_bytes,
            overall_bitrate_bps,
            has_video,
            video_codec,
            video_codec_long,
            video_profile,
            width,
            height,
            frame_rate,
            video_bitrate_bps,
            pixel_format,
            color_space,
            has_audio,
            audio_codec,
            audio_codec_long,
            sample_rate_hz,
            channels,
            channel_layout,
            audio_bitrate_bps,
            bits_per_sample,
            streams: streams_summary,
        })
    })
    .await
    .map_err(|e| format!("Media inspect failed: {}", e))?
}

#[tauri::command]
async fn check_missing_paths(
    file_paths: Vec<String>,
    folder_paths: Vec<String>,
) -> MissingPathsReport {
    tauri::async_runtime::spawn_blocking(move || {
        let missing_files = file_paths
            .into_iter()
            .filter(|p| {
                let path = Path::new(p);
                !path.exists() || !path.is_file()
            })
            .collect();
        let missing_folders = folder_paths
            .into_iter()
            .filter(|p| {
                let path = Path::new(p);
                !path.exists() || !path.is_dir()
            })
            .collect();
        MissingPathsReport {
            missing_files,
            missing_folders,
        }
    })
    .await
    .unwrap_or(MissingPathsReport {
        missing_files: Vec::new(),
        missing_folders: Vec::new(),
    })
}

#[derive(Serialize)]
struct AppBuildInfo {
    version: String,
    build_id: String,
    build_epoch: u64,
}

#[tauri::command]
fn get_build_info() -> AppBuildInfo {
    AppBuildInfo {
        version: env!("CARGO_PKG_VERSION").to_string(),
        build_id: option_env!("VMP_BUILD_ID").unwrap_or("local").to_string(),
        build_epoch: option_env!("VMP_BUILD_EPOCH")
            .and_then(|v| v.parse::<u64>().ok())
            .unwrap_or(0),
    }
}

pub(crate) fn extract_remote_build_id(notes: Option<&str>) -> Option<&str> {
    let text = notes?;
    let marker = "[build:";
    let start = text.find(marker)? + marker.len();
    let rest = &text[start..];
    let end = rest.find(']')?;
    let id = rest[..end].trim();
    if id.is_empty() {
        None
    } else {
        Some(id)
    }
}

pub(crate) fn should_install_remote_update(
    current_ver: (u64, u64, u64),
    remote_ver: (u64, u64, u64),
    local_build_id: &str,
    local_epoch: u64,
    remote_notes: Option<&str>,
    remote_pub_epoch: Option<u64>,
) -> bool {
    if remote_ver > current_ver {
        return true;
    }
    if remote_ver < current_ver {
        return false;
    }
    // Same version: allow signed hotfix updates pushed without bumping app version
    if let Some(remote_id) = extract_remote_build_id(remote_notes) {
        if !local_build_id.is_empty() && local_build_id != "local" {
            return remote_id != local_build_id;
        }
    }
    if let Some(r_epoch) = remote_pub_epoch {
        if local_epoch > 0 {
            return r_epoch > local_epoch.saturating_add(600);
        }
    }
    false
}

#[derive(Serialize)]
struct PlatformInfo {
    os: String,
    is_mobile: bool,
    is_desktop: bool,
}

#[tauri::command]
fn get_platform_info() -> PlatformInfo {
    let os = std::env::consts::OS.to_string();
    let is_mobile = cfg!(any(target_os = "android", target_os = "ios"));
    PlatformInfo {
        os,
        is_mobile,
        is_desktop: !is_mobile,
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let launch_files = windows_assoc::extract_launch_files_from_args();
    let forward_paths: Vec<String> = launch_files.iter().map(|f| f.path.clone()).collect();
    if windows_assoc::try_forward_to_running_instance(&forward_paths) {
        return;
    }

    let mut builder = tauri::Builder::default()
        .manage(windows_assoc::LaunchQueue::new(launch_files))
        .manage(windows_tray::TrayBehaviorState::default())
        .manage(windows_state::WindowStateManager::default())
        .manage(windows_watcher::FolderWatcherState::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init());

    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        builder = builder.plugin(
            tauri_plugin_updater::Builder::new()
                .default_version_comparator(|current, release| {
                    let cur_t = (current.major, current.minor, current.patch);
                    let rem_t = (release.version.major, release.version.minor, release.version.patch);
                    if cfg!(debug_assertions) && rem_t <= cur_t {
                        return false;
                    }
                    let local_id = option_env!("VMP_BUILD_ID").unwrap_or("local");
                    let local_epoch = option_env!("VMP_BUILD_EPOCH")
                        .and_then(|v| v.parse::<u64>().ok())
                        .unwrap_or(0);
                    let remote_pub_epoch = release
                        .pub_date
                        .as_ref()
                        .and_then(|d| u64::try_from(d.unix_timestamp()).ok());
                    should_install_remote_update(
                        cur_t,
                        rem_t,
                        local_id,
                        local_epoch,
                        release.notes.as_deref(),
                        remote_pub_epoch,
                    )
                })
                .build(),
        );
    }

    builder
        .on_window_event(|window, event| {
            windows_state::handle_window_event(window, event);
            windows_tray::handle_window_event(window, event);
            if matches!(event, tauri::WindowEvent::Destroyed) && window.label() == "main" {
                windows_watcher::stop_all_watchers(window.app_handle());
            }
        })
        .setup(|app| {
            windows_assoc::start_single_instance_listener(app.handle().clone());
            windows_state::restore_window_state(app.handle());
            if let Some(main_win) = app.get_webview_window("main") {
                windows_tray::apply_window_corner_preference(&main_win, true);
            }
            windows_taskbar::init(app.handle());
            let _ = windows_tray::init_tray(app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            scan_folders,
            open_with_default_app,
            inspect_dropped_paths,
            read_lyrics_for_track,
            read_text_file,
            save_lyrics_file,
            generate_thumbnail,
            probe_video,
            probe_audio_metadata,
            update_audio_metadata,
            rename_media_file_on_disk,
            extract_subtitle,
            prepare_video,
            prepare_audio_track,
            check_missing_paths,
            windows_assoc::take_launch_files,
            windows_assoc::get_file_association_status,
            windows_assoc::register_windows_file_associations,
            windows_assoc::open_windows_default_apps,
            windows_assoc::open_external_url,
            windows_assoc::reveal_in_explorer,
            windows_taskbar::update_taskbar_media_state,
            windows_tray::set_tray_behavior,
            windows_tray::set_display_keep_awake,
            windows_tray::minimize_main_window,
            windows_tray::exit_app,
            windows_tray::set_compact_miniplayer,
            windows_tray::set_always_on_top,
            windows_tray::start_window_drag,
            windows_state::set_restore_window_state_enabled,
            inspect_media_info,
            media_converter::check_ffmpeg_status,
            media_converter::convert_media_file,
            media_converter::save_converted_bytes,
            media_converter::trim_video_clip,
            media_converter::save_snapshot_image,
            windows_hotkeys::set_global_hotkeys,
            windows_drives::list_removable_drives,
            windows_drives::scan_removable_drive,
            windows_drives::scan_full_pc_media,
            windows_watcher::watch_library_folders,
            get_build_info,
            get_platform_info
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod subtitle_tests {
    use super::*;

    #[test]
    fn converts_ass_dialogues_to_valid_webvtt() {
        let ass = "[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\nDialogue: 0,0:00:01.50,0:00:04.25,Default,,0,0,0,,{\\an8}Hello,\\Nworld!\n";
        let vtt = ass_to_vtt(ass);
        assert!(vtt.starts_with("WEBVTT"));
        assert!(vtt.contains("00:00:01.500 --> 00:00:04.250"));
        assert!(vtt.contains("Hello,\nworld!"));
        assert!(!vtt.contains("\\an8"));
    }

    #[test]
    fn matches_external_srt_vtt_ass_by_base_filename() {
        assert_eq!(
            is_matching_external_subtitle("movie", Path::new("movie.ass")),
            Some((true, "ass".to_string()))
        );
        assert_eq!(
            is_matching_external_subtitle("movie", Path::new("movie.en.srt")),
            Some((false, "srt".to_string()))
        );
        assert_eq!(
            is_matching_external_subtitle("toy", Path::new("toystory.srt")),
            None
        );
    }

    #[test]
    fn handles_version_bump_and_same_version_hotfix_updates() {
        assert_eq!(
            extract_remote_build_id(Some("Hotfix release. [build:abc123def456]")),
            Some("abc123def456")
        );
        assert!(should_install_remote_update(
            (0, 1, 3),
            (0, 1, 4),
            "abc123def456",
            1000,
            None,
            None
        ));
        assert!(!should_install_remote_update(
            (0, 1, 3),
            (0, 1, 2),
            "abc123def456",
            1000,
            None,
            None
        ));
        // Same-version hotfix with newer remote build id
        assert!(should_install_remote_update(
            (0, 1, 3),
            (0, 1, 3),
            "abc123def456",
            1000,
            Some("Fix audio stall [build:fff999888777]"),
            Some(1200)
        ));
        // Same-version already on exact same build id
        assert!(!should_install_remote_update(
            (0, 1, 3),
            (0, 1, 3),
            "abc123def456",
            1000,
            Some("Release notes [build:abc123def456]"),
            Some(1200)
        ));
    }
}