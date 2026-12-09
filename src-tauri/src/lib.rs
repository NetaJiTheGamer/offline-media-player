use serde::Serialize;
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

fn find_binary(app: &AppHandle, name: &str) -> PathBuf {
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

    PathBuf::from(exe_name)
}

fn cache_dir(app: &AppHandle, sub: &str) -> PathBuf {
    let base = app
        .path()
        .app_cache_dir()
        .unwrap_or_else(|_| std::env::temp_dir().join("igneel_cache"));
    let dir = base.join(sub);
    let _ = fs::create_dir_all(&dir);
    dir
}

fn hash_key(input: &str) -> String {
    let mut hasher = DefaultHasher::new();
    input.hash(&mut hasher);
    format!("{:x}", hasher.finish())
}

#[derive(Serialize)]
struct MediaFile {
    path: String,
    name: String,
    folder: String,
    ext: String,
    kind: String,
    size_mb: f64,
}

#[derive(Serialize)]
struct ChapterInfo {
    id: usize,
    title: String,
    start: f64,
    end: f64,
    thumb: Option<String>,
}

#[derive(Serialize)]
struct AudioTrack {
    index: usize,
    stream_index: usize,
    language: String,
    title: String,
    codec: String,
}

#[derive(Serialize)]
struct SubtitleTrack {
    id: String,
    label: String,
    language: String,
    source: String,
    stream_index: Option<usize>,
    file_path: Option<String>,
}

#[derive(Serialize)]
struct VideoMetadata {
    duration: f64,
    video_codec: String,
    chapters: Vec<ChapterInfo>,
    audio_tracks: Vec<AudioTrack>,
    subtitles: Vec<SubtitleTrack>,
}

const VIDEO_EXTS: &[&str] = &[
    "mp4", "webm", "mkv", "mov", "m4v", "avi", "flv", "wmv", "ts", "m2ts", "3gp", "ogv", "mpg",
    "mpeg", "vob", "rmvb",
];
const AUDIO_EXTS: &[&str] = &["mp3", "wav", "flac", "m4a", "aac", "ogg", "opus", "wma"];

fn build_media_file(path: &Path) -> Option<MediaFile> {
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

    let size_bytes = fs::metadata(path).map(|m| m.len()).unwrap_or(0);
    let size_mb = ((size_bytes as f64 / (1024.0 * 1024.0)) * 10.0).round() / 10.0;

    Some(MediaFile {
        path: path.to_string_lossy().to_string(),
        name,
        folder,
        ext: ext.to_uppercase(),
        kind: kind.to_string(),
        size_mb,
    })
}

#[tauri::command]
fn scan_folders(folders: Vec<String>) -> Vec<MediaFile> {
    let mut results = Vec::new();
    for dir in folders {
        for entry in WalkDir::new(&dir).into_iter().filter_map(|e| e.ok()) {
            if let Some(mf) = build_media_file(entry.path()) {
                results.push(mf);
            }
        }
    }
    results.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    results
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

#[tauri::command]
fn read_lyrics_for_track(path: String) -> Result<Option<String>, String> {
    let p = Path::new(&path);
    let parent = match p.parent() {
        Some(par) => par,
        None => return Ok(None),
    };
    let stem = match p.file_stem().and_then(|s| s.to_str()) {
        Some(st) => st,
        None => return Ok(None),
    };

    for ext in ["lrc", "LRC", "txt"] {
        let candidate = parent.join(format!("{}.{}", stem, ext));
        if candidate.exists() && candidate.is_file() {
            if let Ok(content) = fs::read_to_string(&candidate) {
                return Ok(Some(content));
            }
        }
    }
    Ok(None)
}

#[tauri::command]
fn read_text_file(path: String) -> Result<String, String> {
    fs::read_to_string(&path).map_err(|e| format!("Failed to read file: {}", e))
}

#[tauri::command]
fn generate_thumbnail(app: AppHandle, path: String, timestamp: f64) -> Result<String, String> {
    let thumbs_dir = cache_dir(&app, "thumbs");
    let key = hash_key(&format!("{}_{:.1}", path, timestamp));
    let out_path = thumbs_dir.join(format!("{}.jpg", key));

    if out_path.exists() {
        return Ok(out_path.to_string_lossy().to_string());
    }

    let ffmpeg = find_binary(&app, "ffmpeg");
    let ts = format!("{:.2}", timestamp.max(0.0));
    let out_str = out_path.to_string_lossy().to_string();

    let output = run_hidden_command(
        &ffmpeg,
        &[
            "-y",
            "-ss",
            &ts,
            "-i",
            &path,
            "-frames:v",
            "1",
            "-vf",
            "scale=360:-1",
            "-q:v",
            "6",
            &out_str,
        ],
    )?;

    if output.status.success() && out_path.exists() {
        Ok(out_str)
    } else {
        Err("Thumbnail generation failed".to_string())
    }
}

#[tauri::command]
fn probe_video(app: AppHandle, path: String) -> Result<VideoMetadata, String> {
    let ffprobe = find_binary(&app, "ffprobe");
    let output = run_hidden_command(
        &ffprobe,
        &[
            "-v",
            "quiet",
            "-print_format",
            "json",
            "-show_format",
            "-show_streams",
            "-show_chapters",
            &path,
        ],
    )?;

    let mut duration = 0.0;
    let mut video_codec = String::new();
    let mut chapters = Vec::new();
    let mut audio_tracks = Vec::new();
    let mut subtitles = Vec::new();

    if output.status.success() {
        if let Ok(json) = serde_json::from_slice::<Value>(&output.stdout) {
            if let Some(d) = json["format"]["duration"]
                .as_str()
                .and_then(|s| s.parse::<f64>().ok())
            {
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
                        .unwrap_or("UND")
                        .to_uppercase();
                    let title = s["tags"]["title"].as_str().unwrap_or("").to_string();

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
                            .contains(&codec.as_str())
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
                    let start = c["start_time"]
                        .as_str()
                        .and_then(|s| s.parse::<f64>().ok())
                        .unwrap_or(0.0);
                    let end = c["end_time"]
                        .as_str()
                        .and_then(|s| s.parse::<f64>().ok())
                        .unwrap_or(duration);
                    let title = c["tags"]["title"]
                        .as_str()
                        .map(|s| s.to_string())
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

    let vid_path = Path::new(&path);
    if let (Some(parent), Some(stem)) = (
        vid_path.parent(),
        vid_path.file_stem().and_then(|s| s.to_str()),
    ) {
        let stem_lower = stem.to_lowercase();
        if let Ok(entries) = fs::read_dir(parent) {
            for entry in entries.filter_map(|e| e.ok()) {
                let ep = entry.path();
                if let Some(ext) = ep.extension().and_then(|e| e.to_str()) {
                    let ext_low = ext.to_lowercase();
                    if ext_low == "srt" || ext_low == "vtt" {
                        let fname = ep.file_name().and_then(|s| s.to_str()).unwrap_or("");
                        if fname.to_lowercase().starts_with(&stem_lower) {
                            subtitles.push(SubtitleTrack {
                                id: format!("ext_{}", hash_key(&ep.to_string_lossy())),
                                label: format!("External: {}", fname),
                                language: "EXT".to_string(),
                                source: "external".to_string(),
                                stream_index: None,
                                file_path: Some(ep.to_string_lossy().to_string()),
                            });
                        }
                    }
                }
            }
        }
    }

    Ok(VideoMetadata {
        duration,
        video_codec,
        chapters,
        audio_tracks,
        subtitles,
    })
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
fn extract_subtitle(
    app: AppHandle,
    video_path: String,
    source: String,
    stream_index: Option<usize>,
    file_path: Option<String>,
) -> Result<String, String> {
    let subs_dir = cache_dir(&app, "subs");

    if source == "external" {
        let fp = file_path.ok_or("Missing external subtitle path")?;
        if fp.to_lowercase().ends_with(".vtt") {
            return Ok(fp);
        }
        let content = fs::read_to_string(&fp).map_err(|e| e.to_string())?;
        let out_path = subs_dir.join(format!("{}.vtt", hash_key(&fp)));
        fs::write(&out_path, srt_to_vtt(&content)).map_err(|e| e.to_string())?;
        return Ok(out_path.to_string_lossy().to_string());
    }

    let idx = stream_index.ok_or("Missing subtitle stream index")?;
    let key = hash_key(&format!("{}_sub_{}", video_path, idx));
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
            &video_path,
            "-map",
            &map_arg,
            "-f",
            "webvtt",
            &out_str,
        ],
    )?;

    if output.status.success() && out_path.exists() {
        Ok(out_str)
    } else {
        Err("Failed to extract subtitle".to_string())
    }
}

#[tauri::command]
fn prepare_video(
    app: AppHandle,
    path: String,
    video_codec: String,
    audio_index: Option<usize>,
) -> Result<String, String> {
    let trans_dir = cache_dir(&app, "playable");
    let a_idx = audio_index.unwrap_or(0);
    let key = hash_key(&format!("{}_a{}", path, a_idx));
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
        &path,
        "-map",
        "0:v:0",
        "-map",
        &audio_map,
        "-c:v",
        v_codec,
    ];
    if v_codec == "libx264" {
        args.extend_from_slice(&["-preset", "ultrafast", "-crf", "24"]);
    }
    args.extend_from_slice(&[
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-movflags",
        "+faststart",
        &out_str,
    ]);

    let output = run_hidden_command(&ffmpeg, &args)?;
    if output.status.success() && out_path.exists() {
        Ok(out_str)
    } else {
        Ok(path)
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            scan_folders,
            inspect_dropped_paths,
            read_lyrics_for_track,
            read_text_file,
            generate_thumbnail,
            probe_video,
            extract_subtitle,
            prepare_video
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}