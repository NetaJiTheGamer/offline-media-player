use crate::{build_media_file, MediaFile};
use serde::Serialize;
use std::collections::{BTreeSet, HashSet};
use std::path::Path;
use tauri::AppHandle;
use walkdir::WalkDir;

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct RemovableDrive {
    pub path: String,
    pub letter: String,
    pub label: String,
    pub drive_type: String,
}

#[derive(Serialize, Clone)]
pub struct FullPcMediaScan {
    pub files: Vec<MediaFile>,
    pub folder_paths: Vec<String>,
}

fn is_ignored_system_dir(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    matches!(
        lower.as_str(),
        "$recycle.bin" | "system volume information" | "$windows.~bt" | "recovery"
    )
}

fn is_ignored_pc_scan_dir(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    if lower.starts_with('.') || lower.starts_with('$') {
        return true;
    }
    matches!(
        lower.as_str(),
        "windows"
            | "program files"
            | "program files (x86)"
            | "programdata"
            | "appdata"
            | "application data"
            | "local settings"
            | "recovery"
            | "perflogs"
            | "boot"
            | "msocache"
            | "system volume information"
            | "node_modules"
            | "target"
            | "__pycache__"
            | "venv"
            | "windowsapps"
            | "wpsystem"
            | "wudownloadcache"
            | "temp"
            | "tmp"
            | "cache"
            | "caches"
            | "steamapps"
            | "epic games"
            | "riot games"
            | "xboxgames"
            | "programw6432"
            | "common files"
    )
}

pub(crate) fn scan_media_on_root(root: &Path) -> Vec<MediaFile> {
    if !root.exists() || !root.is_dir() {
        return Vec::new();
    }
    let mut results = Vec::new();
    let walker = WalkDir::new(root).into_iter().filter_entry(|entry| {
        if entry.depth() > 0 && entry.file_type().is_dir() {
            if let Some(name) = entry.file_name().to_str() {
                return !is_ignored_system_dir(name);
            }
        }
        true
    });

    for entry in walker.filter_map(|e| e.ok()) {
        if let Some(mf) = build_media_file(entry.path()) {
            results.push(mf);
        }
    }
    results.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    results
}

#[cfg(target_os = "windows")]
mod win {
    use super::*;
    use std::ffi::c_void;
    use std::os::windows::ffi::{OsStrExt, OsStringExt};
    use std::sync::atomic::{AtomicU64, Ordering};
    use tauri::Emitter;

    const DRIVE_REMOVABLE: u32 = 2;
    const DRIVE_FIXED: u32 = 3;
    const FILE_SHARE_READ: u32 = 0x00000001;
    const FILE_SHARE_WRITE: u32 = 0x00000002;
    const OPEN_EXISTING: u32 = 3;
    const INVALID_HANDLE_VALUE: isize = -1;
    const IOCTL_STORAGE_QUERY_PROPERTY: u32 = 0x002D1400;
    const BUS_TYPE_USB: u32 = 7;

    static DEVICE_CHANGE_SEQ: AtomicU64 = AtomicU64::new(0);

    #[repr(C)]
    struct StoragePropertyQuery {
        property_id: u32,
        query_type: u32,
        additional_parameters: [u8; 4],
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn GetLogicalDrives() -> u32;
        fn GetDriveTypeW(lp_root_path_name: *const u16) -> u32;
        fn GetVolumeInformationW(
            lp_root_path_name: *const u16,
            lp_volume_name_buffer: *mut u16,
            n_volume_name_size: u32,
            lp_volume_serial_number: *mut u32,
            lp_maximum_component_length: *mut u32,
            lp_file_system_flags: *mut u32,
            lp_file_system_name_buffer: *mut u16,
            n_file_system_name_size: u32,
        ) -> i32;
        fn CreateFileW(
            lp_file_name: *const u16,
            dw_desired_access: u32,
            dw_share_mode: u32,
            lp_security_attributes: *const c_void,
            dw_creation_disposition: u32,
            dw_flags_and_attributes: u32,
            h_template_file: isize,
        ) -> isize;
        fn DeviceIoControl(
            h_device: isize,
            dw_io_control_code: u32,
            lp_in_buffer: *const c_void,
            n_in_buffer_size: u32,
            lp_out_buffer: *mut c_void,
            n_out_buffer_size: u32,
            lp_bytes_returned: *mut u32,
            lp_overlapped: *const c_void,
        ) -> i32;
        fn CloseHandle(h_object: isize) -> i32;
    }

    fn to_wide_null(s: &str) -> Vec<u16> {
        std::ffi::OsStr::new(s)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    }

    fn is_usb_bus_drive(letter: char) -> bool {
        let device_path = to_wide_null(&format!(r"\\.\{}:", letter));
        unsafe {
            let handle = CreateFileW(
                device_path.as_ptr(),
                0,
                FILE_SHARE_READ | FILE_SHARE_WRITE,
                std::ptr::null(),
                OPEN_EXISTING,
                0,
                0,
            );
            if handle == INVALID_HANDLE_VALUE || handle == 0 {
                return false;
            }
            let query = StoragePropertyQuery {
                property_id: 0,
                query_type: 0,
                additional_parameters: [0; 4],
            };
            let mut out_buf = [0u8; 512];
            let mut returned: u32 = 0;
            let ok = DeviceIoControl(
                handle,
                IOCTL_STORAGE_QUERY_PROPERTY,
                &query as *const _ as *const c_void,
                std::mem::size_of::<StoragePropertyQuery>() as u32,
                out_buf.as_mut_ptr() as *mut c_void,
                out_buf.len() as u32,
                &mut returned,
                std::ptr::null(),
            );
            CloseHandle(handle);

            if ok == 0 || returned < 32 {
                return false;
            }
            let bus_type = u32::from_le_bytes([out_buf[28], out_buf[29], out_buf[30], out_buf[31]]);
            bus_type == BUS_TYPE_USB
        }
    }

    pub fn enumerate_removable_drives() -> Vec<RemovableDrive> {
        let mask = unsafe { GetLogicalDrives() };
        let sys_drive = std::env::var("SystemDrive")
            .unwrap_or_else(|_| "C:".to_string())
            .to_ascii_uppercase();

        let mut drives = Vec::new();
        for idx in 0..26u32 {
            if (mask & (1 << idx)) == 0 {
                continue;
            }
            let letter_char = (b'A' + idx as u8) as char;
            let letter = format!("{}:", letter_char);
            if letter.eq_ignore_ascii_case(&sys_drive) {
                continue;
            }

            let root = format!(r"{}:\", letter_char);
            let root_w = to_wide_null(&root);
            let dtype = unsafe { GetDriveTypeW(root_w.as_ptr()) };

            let is_external = if dtype == DRIVE_REMOVABLE {
                true
            } else if dtype == DRIVE_FIXED {
                is_usb_bus_drive(letter_char)
            } else {
                false
            };

            if !is_external {
                continue;
            }

            let mut vol_name = [0u16; 261];
            let mut fs_name = [0u16; 64];
            let mounted = unsafe {
                GetVolumeInformationW(
                    root_w.as_ptr(),
                    vol_name.as_mut_ptr(),
                    vol_name.len() as u32,
                    std::ptr::null_mut(),
                    std::ptr::null_mut(),
                    std::ptr::null_mut(),
                    fs_name.as_mut_ptr(),
                    fs_name.len() as u32,
                )
            };
            if mounted == 0 {
                continue;
            }

            let len = vol_name.iter().position(|&c| c == 0).unwrap_or(0);
            let raw_label = std::ffi::OsString::from_wide(&vol_name[..len])
                .to_string_lossy()
                .trim()
                .to_string();

            let label = if raw_label.is_empty() {
                if dtype == DRIVE_REMOVABLE {
                    "Removable Drive".to_string()
                } else {
                    "External USB Drive".to_string()
                }
            } else {
                raw_label
            };

            drives.push(RemovableDrive {
                path: root,
                letter,
                label,
                drive_type: if dtype == DRIVE_REMOVABLE {
                    "removable".to_string()
                } else {
                    "usb".to_string()
                },
            });
        }
        drives
    }

    pub fn enumerate_all_drive_roots() -> Vec<String> {
        let mask = unsafe { GetLogicalDrives() };
        let mut roots = Vec::new();
        for idx in 0..26u32 {
            if (mask & (1 << idx)) == 0 {
                continue;
            }
            let letter_char = (b'A' + idx as u8) as char;
            let root = format!(r"{}:\", letter_char);
            let root_w = to_wide_null(&root);
            let dtype = unsafe { GetDriveTypeW(root_w.as_ptr()) };
            if dtype != DRIVE_FIXED && dtype != DRIVE_REMOVABLE {
                continue;
            }
            let mounted = unsafe {
                GetVolumeInformationW(
                    root_w.as_ptr(),
                    std::ptr::null_mut(),
                    0,
                    std::ptr::null_mut(),
                    std::ptr::null_mut(),
                    std::ptr::null_mut(),
                    std::ptr::null_mut(),
                    0,
                )
            };
            if mounted != 0 {
                roots.push(root);
            }
        }
        roots
    }

    pub fn notify_device_change(app: &AppHandle) {
        let seq = DEVICE_CHANGE_SEQ.fetch_add(1, Ordering::Relaxed) + 1;
        let app_clone = app.clone();
        std::thread::spawn(move || {
            // Brief debounce so Windows finishes mounting or unmounting volume letters
            std::thread::sleep(std::time::Duration::from_millis(280));
            if DEVICE_CHANGE_SEQ.load(Ordering::Relaxed) != seq {
                return;
            }
            let drives = enumerate_removable_drives();
            let _ = app_clone.emit("removable-drives-changed", &drives);
        });
    }
}

#[cfg(not(target_os = "windows"))]
mod win {
    use super::*;

    fn push_existing_dir(roots: &mut Vec<String>, p: std::path::PathBuf) {
        if p.exists() && p.is_dir() {
            let s = p.to_string_lossy().into_owned();
            if !roots.contains(&s) {
                roots.push(s);
            }
        }
    }

    pub fn enumerate_removable_drives() -> Vec<RemovableDrive> {
        Vec::new()
    }
    pub fn enumerate_all_drive_roots() -> Vec<String> {
        let mut roots: Vec<String> = Vec::new();

        #[cfg(target_os = "android")]
        {
            for sub in ["Music", "Movies", "Download", "Downloads", "DCIM", "Podcasts", "Audiobooks", "Videos"] {
                push_existing_dir(&mut roots, std::path::PathBuf::from(format!("/storage/emulated/0/{}", sub)));
            }
            if roots.is_empty() {
                push_existing_dir(&mut roots, std::path::PathBuf::from("/storage/emulated/0"));
            }
        }

        #[cfg(target_os = "ios")]
        {
            if let Ok(home) = std::env::var("HOME") {
                let base = std::path::PathBuf::from(home);
                push_existing_dir(&mut roots, base.join("Documents"));
            }
        }

        #[cfg(not(any(target_os = "android", target_os = "ios")))]
        {
            if let Ok(home) = std::env::var("HOME") {
                let base = std::path::PathBuf::from(&home);
                for sub in ["Videos", "Movies", "Music", "Downloads", "Pictures", "Desktop"] {
                    push_existing_dir(&mut roots, base.join(sub));
                }
                if roots.is_empty() {
                    push_existing_dir(&mut roots, base);
                }
            }
            #[cfg(target_os = "macos")]
            {
                push_existing_dir(&mut roots, std::path::PathBuf::from("/Volumes"));
            }
            #[cfg(target_os = "linux")]
            {
                push_existing_dir(&mut roots, std::path::PathBuf::from("/media"));
                push_existing_dir(&mut roots, std::path::PathBuf::from("/mnt"));
            }
        }

        roots
    }
}

#[cfg(target_os = "windows")]
pub use win::notify_device_change;

#[tauri::command]
pub fn list_removable_drives() -> Vec<RemovableDrive> {
    win::enumerate_removable_drives()
}

#[tauri::command]
pub async fn scan_removable_drive(drive_path: String) -> Vec<MediaFile> {
    tauri::async_runtime::spawn_blocking(move || {
        let drives = win::enumerate_removable_drives();
        let normalized = drive_path.trim().to_ascii_lowercase();
        let is_connected_removable = drives
            .iter()
            .any(|d| normalized.starts_with(&d.path.to_ascii_lowercase()));
        if !is_connected_removable {
            return Vec::new();
        }
        scan_media_on_root(Path::new(&drive_path))
    })
    .await
    .unwrap_or_default()
}

pub(crate) fn scan_pc_roots(roots: &[String]) -> FullPcMediaScan {
    let mut files = Vec::new();
    let mut seen_paths = HashSet::<String>::new();
    let mut folder_set = BTreeSet::<String>::new();

    for root in roots {
        let root_path = Path::new(root);
        if !root_path.exists() || !root_path.is_dir() {
            continue;
        }
        let walker = WalkDir::new(root_path)
            .max_depth(9)
            .follow_links(false)
            .into_iter()
            .filter_entry(|entry| {
                if entry.depth() > 0 && entry.file_type().is_dir() {
                    if let Some(name) = entry.file_name().to_str() {
                        return !is_ignored_pc_scan_dir(name);
                    }
                }
                true
            });

        for entry in walker.flatten() {
            if !entry.file_type().is_file() {
                continue;
            }
            if let Some(media) = build_media_file(entry.path()) {
                let key = media.path.to_ascii_lowercase();
                if seen_paths.insert(key) {
                    if let Some(parent_dir) = entry.path().parent() {
                        let parent_str = parent_dir.to_string_lossy().into_owned();
                        if !parent_str.trim().is_empty() {
                            folder_set.insert(parent_str);
                        }
                    }
                    files.push(media);
                }
            }
        }
    }

    files.sort_by(|a, b| {
        a.folder
            .to_ascii_lowercase()
            .cmp(&b.folder.to_ascii_lowercase())
            .then_with(|| a.name.to_ascii_lowercase().cmp(&b.name.to_ascii_lowercase()))
    });

    FullPcMediaScan {
        files,
        folder_paths: folder_set.into_iter().collect(),
    }
}

#[tauri::command]
pub async fn scan_full_pc_media() -> FullPcMediaScan {
    tauri::async_runtime::spawn_blocking(move || {
        let roots = win::enumerate_all_drive_roots();
        scan_pc_roots(&roots)
    })
    .await
    .unwrap_or(FullPcMediaScan {
        files: Vec::new(),
        folder_paths: Vec::new(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn filters_windows_system_directories() {
        assert!(is_ignored_system_dir("$RECYCLE.BIN"));
        assert!(is_ignored_system_dir("System Volume Information"));
        assert!(!is_ignored_system_dir("Movies"));
        assert!(!is_ignored_system_dir("Music"));
        assert!(is_ignored_pc_scan_dir("Windows"));
        assert!(is_ignored_pc_scan_dir("node_modules"));
        assert!(is_ignored_pc_scan_dir(".git"));
        assert!(!is_ignored_pc_scan_dir("Users"));
        assert!(!is_ignored_pc_scan_dir("Videos"));
    }

    #[test]
    fn scan_nonexistent_root_returns_empty() {
        let missing = Path::new(r"Z:\__nonexistent_vmp_test_drive__");
        assert!(scan_media_on_root(missing).is_empty());
    }

    #[test]
    fn scan_pc_roots_returns_full_parent_folder_paths() {
        let temp_root = std::env::temp_dir().join(format!("vmp_pc_scan_test_{}", std::process::id()));
        let sub_dir = temp_root.join("Movies").join("SciFi");
        let _ = std::fs::remove_dir_all(&temp_root);
        std::fs::create_dir_all(&sub_dir).unwrap();
        let video_file = sub_dir.join("clip.mp4");
        std::fs::write(&video_file, b"dummy").unwrap();

        let res = scan_pc_roots(&[temp_root.to_string_lossy().into_owned()]);
        assert_eq!(res.files.len(), 1);
        assert_eq!(res.folder_paths.len(), 1);
        assert_eq!(
            Path::new(&res.folder_paths[0]),
            sub_dir.as_path(),
            "folder_paths must contain full parent directory path, not leaf folder name"
        );

        let _ = std::fs::remove_dir_all(&temp_root);
    }
}
