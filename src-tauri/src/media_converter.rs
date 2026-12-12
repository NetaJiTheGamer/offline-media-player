use crate::{build_media_file, find_binary, MediaFile};
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use tauri::{AppHandle, Emitter, Manager};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[derive(Serialize, Clone)]
pub struct FfmpegStatus {
    pub available: bool,
    pub path: String,
    pub source: String,
}

#[derive(Deserialize)]
pub struct ConvertMediaRequest {
    pub input_path: String,
    pub output_path: String,
    pub mode: String, // "extract_audio" | "convert_video"
    pub target_format: String,
    pub audio_bitrate: String,
    pub video_quality: String,
    pub audio_track_index: Option<usize>,
    pub custom_ffmpeg_path: Option<String>,
    pub duration_sec: Option<f64>,
}

#[derive(Serialize)]
pub struct ConvertMediaResult {
    pub output_path: String,
    pub size_mb: f64,
    pub media_file: Option<MediaFile>,
}

#[derive(Serialize, Clone)]
struct ConvertProgressEvent {
    pct: f64,
    status: String,
}

pub(crate) fn resolve_ffmpeg_binary(app: &AppHandle, custom_path: Option<&str>) -> FfmpegStatus {
    if let Some(cp) = custom_path {
        let trimmed = cp.trim();
        if !trimmed.is_empty() {
            let p = PathBuf::from(trimmed);
            if p.exists() && p.is_file() {
                return FfmpegStatus {
                    available: true,
                    path: p.to_string_lossy().to_string(),
                    source: "custom".to_string(),
                };
            }
        }
    }

    let bundled = find_binary(app, "ffmpeg");
    if bundled.exists() && bundled.is_file() {
        return FfmpegStatus {
            available: true,
            path: bundled.to_string_lossy().to_string(),
            source: "bundled".to_string(),
        };
    }

    let common_candidates = [
        r"C:\ffmpeg\bin\ffmpeg.exe",
        r"C:\Program Files\ffmpeg\bin\ffmpeg.exe",
        r"C:\ProgramData\chocolatey\bin\ffmpeg.exe",
    ];
    for cand in common_candidates {
        let p = Path::new(cand);
        if p.exists() && p.is_file() {
            return FfmpegStatus {
                available: true,
                path: p.to_string_lossy().to_string(),
                source: "system".to_string(),
            };
        }
    }

    // Check PATH via spawning `ffmpeg -version`
    let mut cmd = Command::new(&bundled);
    cmd.arg("-version")
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    if let Ok(status) = cmd.status() {
        if status.success() {
            return FfmpegStatus {
                available: true,
                path: bundled.to_string_lossy().to_string(),
                source: "path".to_string(),
            };
        }
    }

    FfmpegStatus {
        available: false,
        path: String::new(),
        source: "missing".to_string(),
    }
}

pub(crate) fn build_ffmpeg_args(req: &ConvertMediaRequest) -> Result<Vec<String>, String> {
    let fmt = req.target_format.trim().to_lowercase();
    let mut args = vec![
        "-y".to_string(),
        "-i".to_string(),
        req.input_path.clone(),
        "-progress".to_string(),
        "pipe:1".to_string(),
        "-nostats".to_string(),
    ];

    if req.mode == "extract_audio" {
        let a_idx = req.audio_track_index.unwrap_or(0);
        args.push("-vn".to_string());
        args.push("-map".to_string());
        args.push(format!("0:a:{}?", a_idx));
        let br = if req.audio_bitrate.is_empty() {
            "192k".to_string()
        } else {
            req.audio_bitrate.clone()
        };

        match fmt.as_str() {
            "mp3" => {
                args.extend_from_slice(&[
                    "-c:a".to_string(),
                    "libmp3lame".to_string(),
                    "-ac".to_string(),
                    "2".to_string(),
                    "-b:a".to_string(),
                    br,
                ]);
            }
            "m4a" | "aac" => {
                args.extend_from_slice(&[
                    "-c:a".to_string(),
                    "aac".to_string(),
                    "-ac".to_string(),
                    "2".to_string(),
                    "-b:a".to_string(),
                    br,
                    "-movflags".to_string(),
                    "+faststart".to_string(),
                ]);
            }
            "flac" => {
                args.extend_from_slice(&["-c:a".to_string(), "flac".to_string()]);
            }
            "wav" => {
                args.extend_from_slice(&[
                    "-c:a".to_string(),
                    "pcm_s16le".to_string(),
                    "-ac".to_string(),
                    "2".to_string(),
                ]);
            }
            "ogg" => {
                args.extend_from_slice(&[
                    "-c:a".to_string(),
                    "libvorbis".to_string(),
                    "-ac".to_string(),
                    "2".to_string(),
                    "-b:a".to_string(),
                    br,
                ]);
            }
            _ => return Err(format!("Unsupported audio format: {}", fmt)),
        }
    } else if req.mode == "convert_video" {
        let a_idx = req.audio_track_index.unwrap_or(0);
        args.extend_from_slice(&[
            "-map".to_string(),
            "0:v:0?".to_string(),
            "-map".to_string(),
            format!("0:a:{}?", a_idx),
        ]);

        if req.video_quality == "copy_streams" {
            args.extend_from_slice(&["-c".to_string(), "copy".to_string()]);
        } else {
            let (crf, preset) = match req.video_quality.as_str() {
                "high" => ("18", "medium"),
                "compact" => ("27", "fast"),
                _ => ("22", "fast"),
            };

            match fmt.as_str() {
                "mp4" | "mov" => {
                    args.extend_from_slice(&[
                        "-c:v".to_string(),
                        "libx264".to_string(),
                        "-preset".to_string(),
                        preset.to_string(),
                        "-crf".to_string(),
                        crf.to_string(),
                        "-pix_fmt".to_string(),
                        "yuv420p".to_string(),
                        "-c:a".to_string(),
                        "aac".to_string(),
                        "-ac".to_string(),
                        "2".to_string(),
                        "-b:a".to_string(),
                        "192k".to_string(),
                        "-movflags".to_string(),
                        "+faststart".to_string(),
                    ]);
                }
                "mkv" => {
                    args.extend_from_slice(&[
                        "-c:v".to_string(),
                        "libx264".to_string(),
                        "-preset".to_string(),
                        preset.to_string(),
                        "-crf".to_string(),
                        crf.to_string(),
                        "-c:a".to_string(),
                        "aac".to_string(),
                        "-b:a".to_string(),
                        "192k".to_string(),
                    ]);
                }
                "webm" => {
                    args.extend_from_slice(&[
                        "-c:v".to_string(),
                        "libvpx-vp9".to_string(),
                        "-crf".to_string(),
                        "30".to_string(),
                        "-b:v".to_string(),
                        "0".to_string(),
                        "-c:a".to_string(),
                        "libopus".to_string(),
                        "-b:a".to_string(),
                        "160k".to_string(),
                    ]);
                }
                _ => return Err(format!("Unsupported video format: {}", fmt)),
            }
        }
    } else {
        return Err(format!("Unknown conversion mode: {}", req.mode));
    }

    args.push(req.output_path.clone());
    Ok(args)
}

#[tauri::command]
pub async fn check_ffmpeg_status(app: AppHandle, custom_path: Option<String>) -> FfmpegStatus {
    tauri::async_runtime::spawn_blocking(move || resolve_ffmpeg_binary(&app, custom_path.as_deref()))
        .await
        .unwrap_or(FfmpegStatus {
            available: false,
            path: String::new(),
            source: "missing".to_string(),
        })
}

#[tauri::command]
pub async fn convert_media_file(
    app: AppHandle,
    req: ConvertMediaRequest,
) -> Result<ConvertMediaResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let input = Path::new(&req.input_path);
        if !input.exists() || !input.is_file() {
            return Err("Source media file was not found.".to_string());
        }
        if req.input_path.eq_ignore_ascii_case(&req.output_path) {
            return Err("Output path must be different from the source file.".to_string());
        }
        if let Some(parent) = Path::new(&req.output_path).parent() {
            let _ = fs::create_dir_all(parent);
        }

        let ff = resolve_ffmpeg_binary(&app, req.custom_ffmpeg_path.as_deref());
        if !ff.available {
            return Err(
                "FFmpeg was not found. Locate ffmpeg.exe to convert or extract compressed formats (built-in WAV audio extraction works without FFmpeg)."
                    .to_string(),
            );
        }

        let args = build_ffmpeg_args(&req)?;
        run_ffmpeg_with_progress(&app, &ff.path, &args, req.duration_sec)?;

        let out_p = Path::new(&req.output_path);
        let size_bytes = fs::metadata(out_p).map(|m| m.len()).unwrap_or(0);
        let size_mb = ((size_bytes as f64 / (1024.0 * 1024.0)) * 100.0).round() / 100.0;
        let media_file = build_media_file(out_p);

        Ok(ConvertMediaResult {
            output_path: req.output_path,
            size_mb,
            media_file,
        })
    })
    .await
    .map_err(|e| format!("Converter task failed: {}", e))?
}

fn run_ffmpeg_with_progress(
    app: &AppHandle,
    ffmpeg_path: &str,
    args: &[String],
    duration_sec: Option<f64>,
) -> Result<(), String> {
    let _ = app.emit(
        "vmp://convert-progress",
        ConvertProgressEvent {
            pct: 2.0,
            status: "Starting FFmpeg...".to_string(),
        },
    );

    let mut cmd = Command::new(ffmpeg_path);
    cmd.args(args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Failed to start FFmpeg: {}", e))?;

    let total_us = duration_sec
        .filter(|&d| d > 0.1)
        .map(|d| d * 1_000_000.0)
        .unwrap_or(0.0);

    if let Some(stdout) = child.stdout.take() {
        let reader = BufReader::new(stdout);
        for line in reader.lines().map_while(Result::ok) {
            if let Some(val) = line.strip_prefix("out_time_us=") {
                if total_us > 0.0 {
                    if let Ok(us) = val.trim().parse::<f64>() {
                        let pct = ((us / total_us) * 100.0).clamp(2.0, 99.0);
                        let _ = app.emit(
                            "vmp://convert-progress",
                            ConvertProgressEvent {
                                pct,
                                status: format!("Processing... {:.0}%", pct),
                            },
                        );
                    }
                }
            }
        }
    }

    let out = child
        .wait_with_output()
        .map_err(|e| format!("FFmpeg interrupted: {}", e))?;

    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr);
        let tail = stderr
            .lines()
            .rev()
            .find(|l| !l.trim().is_empty())
            .unwrap_or("FFmpeg processing failed");
        return Err(tail.to_string());
    }

    let _ = app.emit(
        "vmp://convert-progress",
        ConvertProgressEvent {
            pct: 100.0,
            status: "Completed!".to_string(),
        },
    );
    Ok(())
}

#[derive(Deserialize)]
pub struct TrimClipRequest {
    pub input_path: String,
    pub output_path: String,
    pub start_sec: f64,
    pub end_sec: f64,
    pub fast_copy: bool,
    pub custom_ffmpeg_path: Option<String>,
}

pub(crate) fn build_trim_args(req: &TrimClipRequest) -> Vec<String> {
    let start = format!("{:.3}", req.start_sec.max(0.0));
    let dur = format!("{:.3}", (req.end_sec - req.start_sec).max(0.1));
    let mut args = vec![
        "-y".to_string(),
        "-ss".to_string(),
        start,
        "-i".to_string(),
        req.input_path.clone(),
        "-t".to_string(),
        dur,
        "-progress".to_string(),
        "pipe:1".to_string(),
        "-nostats".to_string(),
    ];

    if req.fast_copy {
        args.extend_from_slice(&["-c".to_string(), "copy".to_string()]);
    } else {
        args.extend_from_slice(&[
            "-c:v".to_string(),
            "libx264".to_string(),
            "-preset".to_string(),
            "fast".to_string(),
            "-crf".to_string(),
            "20".to_string(),
            "-pix_fmt".to_string(),
            "yuv420p".to_string(),
            "-c:a".to_string(),
            "aac".to_string(),
            "-b:a".to_string(),
            "192k".to_string(),
        ]);
    }
    args.extend_from_slice(&[
        "-movflags".to_string(),
        "+faststart".to_string(),
        req.output_path.clone(),
    ]);
    args
}

#[tauri::command]
pub async fn trim_video_clip(
    app: AppHandle,
    req: TrimClipRequest,
) -> Result<ConvertMediaResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let input = Path::new(&req.input_path);
        if !input.exists() || !input.is_file() {
            return Err("Source video file was not found.".to_string());
        }
        if req.end_sec <= req.start_sec {
            return Err("End timestamp must be after start timestamp.".to_string());
        }
        if req.input_path.eq_ignore_ascii_case(&req.output_path) {
            return Err("Output path must be different from the source video.".to_string());
        }
        if let Some(parent) = Path::new(&req.output_path).parent() {
            let _ = fs::create_dir_all(parent);
        }

        let ff = resolve_ffmpeg_binary(&app, req.custom_ffmpeg_path.as_deref());
        if !ff.available {
            return Err("FFmpeg not found for MP4/MKV trim — locate ffmpeg.exe or use built-in WebM trim.".to_string());
        }

        let args = build_trim_args(&req);
        run_ffmpeg_with_progress(
            &app,
            &ff.path,
            &args,
            Some((req.end_sec - req.start_sec).max(0.1)),
        )?;

        let out_p = Path::new(&req.output_path);
        let size_bytes = fs::metadata(out_p).map(|m| m.len()).unwrap_or(0);
        let size_mb = ((size_bytes as f64 / (1024.0 * 1024.0)) * 100.0).round() / 100.0;
        let media_file = build_media_file(out_p);
        Ok(ConvertMediaResult {
            output_path: req.output_path,
            size_mb,
            media_file,
        })
    })
    .await
    .map_err(|e| format!("Trim task failed: {}", e))?
}

#[tauri::command]
pub async fn save_snapshot_image(
    app: AppHandle,
    video_path: String,
    timestamp_label: String,
    format: String,
    bytes: Vec<u8>,
    save_dir: Option<String>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let ext = if format.eq_ignore_ascii_case("jpg") || format.eq_ignore_ascii_case("jpeg") {
            "jpg"
        } else {
            "png"
        };
        let raw_stem = Path::new(&video_path)
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("VMP_Frame");
        let clean_stem: String = raw_stem
            .chars()
            .map(|c| if c.is_alphanumeric() || c == '-' || c == '_' || c == ' ' { c } else { '_' })
            .take(48)
            .collect();
        let clean_ts: String = timestamp_label
            .chars()
            .map(|c| if c.is_ascii_alphanumeric() || c == '-' { c } else { '-' })
            .collect();

        let custom_base = save_dir
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(PathBuf::from);

        let base_dir = custom_base.unwrap_or_else(|| {
            app.path()
                .picture_dir()
                .map(|p| p.join("VMP Snapshots"))
                .or_else(|_| {
                    Path::new(&video_path)
                        .parent()
                        .map(|p| p.to_path_buf())
                        .ok_or_else(|| "No snapshot folder".to_string())
                })
                .unwrap_or_else(|_| std::env::temp_dir().join("VMP Snapshots"))
        });

        let _ = fs::create_dir_all(&base_dir);
        let out_path = base_dir.join(format!("{}_{}.{}", clean_stem.trim(), clean_ts, ext));
        fs::write(&out_path, &bytes).map_err(|e| format!("Failed saving snapshot: {}", e))?;
        Ok(out_path.to_string_lossy().to_string())
    })
    .await
    .map_err(|e| format!("Snapshot task failed: {}", e))?
}

#[tauri::command]
pub async fn save_converted_bytes(
    output_path: String,
    bytes: Vec<u8>,
) -> Result<ConvertMediaResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let out_p = Path::new(&output_path);
        if let Some(parent) = out_p.parent() {
            let _ = fs::create_dir_all(parent);
        }
        fs::write(out_p, &bytes).map_err(|e| format!("Failed saving output file: {}", e))?;
        let size_mb = ((bytes.len() as f64 / (1024.0 * 1024.0)) * 100.0).round() / 100.0;
        let media_file = build_media_file(out_p);
        Ok(ConvertMediaResult {
            output_path,
            size_mb,
            media_file,
        })
    })
    .await
    .map_err(|e| format!("Save task failed: {}", e))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_audio_extraction_args_cleanly() {
        let req = ConvertMediaRequest {
            input_path: r"C:\Movies\sample.mkv".to_string(),
            output_path: r"C:\Music\sample.mp3".to_string(),
            mode: "extract_audio".to_string(),
            target_format: "mp3".to_string(),
            audio_bitrate: "320k".to_string(),
            video_quality: "balanced".to_string(),
            audio_track_index: Some(1),
            custom_ffmpeg_path: None,
            duration_sec: Some(120.0),
        };
        let args = build_ffmpeg_args(&req).unwrap();
        assert!(args.contains(&"-vn".to_string()));
        assert!(args.contains(&"0:a:1?".to_string()));
        assert!(args.contains(&"libmp3lame".to_string()));
        assert!(args.contains(&"320k".to_string()));
    }

    #[test]
    fn builds_video_conversion_args_cleanly() {
        let req = ConvertMediaRequest {
            input_path: r"C:\Movies\clip.mkv".to_string(),
            output_path: r"C:\Movies\clip.mp4".to_string(),
            mode: "convert_video".to_string(),
            target_format: "mp4".to_string(),
            audio_bitrate: "192k".to_string(),
            video_quality: "high".to_string(),
            audio_track_index: None,
            custom_ffmpeg_path: None,
            duration_sec: None,
        };
        let args = build_ffmpeg_args(&req).unwrap();
        assert!(args.contains(&"libx264".to_string()));
        assert!(args.contains(&"18".to_string()));
        assert!(args.contains(&"+faststart".to_string()));
    }

    #[test]
    fn builds_clip_trim_args_cleanly() {
        let req = TrimClipRequest {
            input_path: r"C:\Movies\film.mp4".to_string(),
            output_path: r"C:\Movies\film_trim.mp4".to_string(),
            start_sec: 12.5,
            end_sec: 27.5,
            fast_copy: true,
            custom_ffmpeg_path: None,
        };
        let args = build_trim_args(&req);
        assert!(args.contains(&"-ss".to_string()));
        assert!(args.contains(&"12.500".to_string()));
        assert!(args.contains(&"-t".to_string()));
        assert!(args.contains(&"15.000".to_string()));
        assert!(args.contains(&"copy".to_string()));
    }
}
