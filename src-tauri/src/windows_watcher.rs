#[cfg(target_os = "windows")]
use crate::scan_folders;
use crate::{MediaFile, AUDIO_EXTS, VIDEO_EXTS};
use serde::Serialize;
use std::path::Path;
#[cfg(target_os = "windows")]
use std::sync::Arc;
use std::sync::Mutex;
#[cfg(target_os = "windows")]
use std::thread::JoinHandle;
use tauri::{AppHandle, Manager};

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct MediaRename {
    pub from: String,
    pub to: String,
}

#[derive(Serialize, Clone)]
pub struct LibraryWatchUpdate {
    pub files: Vec<MediaFile>,
    pub renames: Vec<MediaRename>,
    pub removed_paths: Vec<String>,
}

pub(crate) fn is_media_path(path: &Path) -> bool {
    let Some(ext) = path.extension().and_then(|e| e.to_str()) else {
        return false;
    };
    let lower = ext.to_ascii_lowercase();
    VIDEO_EXTS.contains(&lower.as_str()) || AUDIO_EXTS.contains(&lower.as_str())
}

pub(crate) fn should_trigger_rescan(action: u32, path: &Path) -> bool {
    if is_media_path(path) {
        return true;
    }
    // Directory creations/deletions/renames (typically have no file extension) can add or remove nested media
    if path.extension().is_none() && matches!(action, 1 | 2 | 4 | 5) {
        if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
            let lower = name.to_ascii_lowercase();
            return !matches!(lower.as_str(), "$recycle.bin" | "system volume information");
        }
    }
    false
}

#[cfg(target_os = "windows")]
mod win {
    use super::*;
    use std::ffi::c_void;
    use std::os::windows::ffi::OsStrExt;
    use std::path::PathBuf;
    use std::sync::atomic::{AtomicU64, Ordering};
    use tauri::Emitter;

    const FILE_LIST_DIRECTORY: u32 = 0x0001;
    const FILE_SHARE_READ: u32 = 0x00000001;
    const FILE_SHARE_WRITE: u32 = 0x00000002;
    const FILE_SHARE_DELETE: u32 = 0x00000004;
    const OPEN_EXISTING: u32 = 3;
    const FILE_FLAG_BACKUP_SEMANTICS: u32 = 0x02000000;
    const FILE_FLAG_OVERLAPPED: u32 = 0x40000000;
    const INVALID_HANDLE_VALUE: isize = -1;

    const FILE_NOTIFY_CHANGE_FILE_NAME: u32 = 0x00000001;
    const FILE_NOTIFY_CHANGE_DIR_NAME: u32 = 0x00000002;
    const FILE_NOTIFY_CHANGE_LAST_WRITE: u32 = 0x00000010;

    const FILE_ACTION_REMOVED: u32 = 0x00000002;
    const FILE_ACTION_RENAMED_OLD_NAME: u32 = 0x00000004;
    const FILE_ACTION_RENAMED_NEW_NAME: u32 = 0x00000005;

    const WAIT_OBJECT_0: u32 = 0;
    const INFINITE: u32 = 0xFFFFFFFF;

    #[repr(C)]
    struct Overlapped {
        internal: usize,
        internal_high: usize,
        offset: u32,
        offset_high: u32,
        h_event: isize,
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn CreateFileW(
            lp_file_name: *const u16,
            dw_desired_access: u32,
            dw_share_mode: u32,
            lp_security_attributes: *const c_void,
            dw_creation_disposition: u32,
            dw_flags_and_attributes: u32,
            h_template_file: isize,
        ) -> isize;
        fn CreateEventW(
            lp_event_attributes: *const c_void,
            b_manual_reset: i32,
            b_initial_state: i32,
            lp_name: *const u16,
        ) -> isize;
        fn SetEvent(h_event: isize) -> i32;
        fn ResetEvent(h_event: isize) -> i32;
        fn ReadDirectoryChangesW(
            h_directory: isize,
            lp_buffer: *mut u8,
            n_buffer_length: u32,
            b_watch_subtree: i32,
            dw_notify_filter: u32,
            lp_bytes_returned: *mut u32,
            lp_overlapped: *mut Overlapped,
            lp_completion_routine: *const c_void,
        ) -> i32;
        fn GetOverlappedResult(
            h_file: isize,
            lp_overlapped: *const Overlapped,
            lp_number_of_bytes_transferred: *mut u32,
            b_wait: i32,
        ) -> i32;
        fn WaitForMultipleObjects(
            n_count: u32,
            lp_handles: *const isize,
            b_wait_all: i32,
            dw_milliseconds: u32,
        ) -> u32;
        fn CancelIoEx(h_file: isize, lp_overlapped: *const Overlapped) -> i32;
        fn CloseHandle(h_object: isize) -> i32;
    }

    fn to_wide_null(s: &str) -> Vec<u16> {
        std::ffi::OsStr::new(s)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    }

    struct PendingChanges {
        renames: Vec<MediaRename>,
        removed_paths: Vec<String>,
        seq: AtomicU64,
    }

    impl PendingChanges {
        fn new() -> Self {
            Self {
                renames: Vec::new(),
                removed_paths: Vec::new(),
                seq: AtomicU64::new(0),
            }
        }
    }

    pub struct WatcherInner {
        watched_folders: Vec<String>,
        stop_events: Vec<isize>,
        threads: Vec<JoinHandle<()>>,
        pending: Arc<Mutex<PendingChanges>>,
    }

    impl Default for WatcherInner {
        fn default() -> Self {
            Self {
                watched_folders: Vec::new(),
                stop_events: Vec::new(),
                threads: Vec::new(),
                pending: Arc::new(Mutex::new(PendingChanges::new())),
            }
        }
    }

    impl WatcherInner {
        pub fn stop_all(&mut self) {
            for &ev in &self.stop_events {
                if ev != 0 {
                    unsafe {
                        SetEvent(ev);
                    }
                }
            }
            for handle in self.threads.drain(..) {
                let _ = handle.join();
            }
            for ev in self.stop_events.drain(..) {
                if ev != 0 {
                    unsafe {
                        CloseHandle(ev);
                    }
                }
            }
            self.watched_folders.clear();
        }

        pub fn set_folders(&mut self, app: &AppHandle, folders: Vec<String>) {
            let mut normalized: Vec<String> = folders
                .into_iter()
                .map(|f| f.trim().to_string())
                .filter(|f| !f.is_empty() && Path::new(f).is_dir())
                .collect();
            normalized.sort();
            normalized.dedup();

            if normalized == self.watched_folders {
                return;
            }

            self.stop_all();
            self.watched_folders = normalized.clone();

            if normalized.is_empty() {
                return;
            }

            let all_folders = Arc::new(normalized.clone());
            for dir in normalized {
                let stop_ev = unsafe { CreateEventW(std::ptr::null(), 1, 0, std::ptr::null()) };
                if stop_ev == 0 {
                    continue;
                }
                let app_clone = app.clone();
                let pending_clone = Arc::clone(&self.pending);
                let all_folders_clone = Arc::clone(&all_folders);

                let join = std::thread::spawn(move || {
                    watch_single_directory(dir, stop_ev, app_clone, pending_clone, all_folders_clone);
                });
                self.stop_events.push(stop_ev);
                self.threads.push(join);
            }
        }
    }

    fn schedule_debounced_emit(
        app: AppHandle,
        pending: Arc<Mutex<PendingChanges>>,
        all_folders: Arc<Vec<String>>,
    ) {
        let seq = {
            let guard = pending.lock().unwrap();
            guard.seq.fetch_add(1, Ordering::Relaxed) + 1
        };

        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(380));
            let snapshot = {
                let mut guard = pending.lock().unwrap();
                if guard.seq.load(Ordering::Relaxed) != seq {
                    return;
                }
                let renames = std::mem::take(&mut guard.renames);
                let removed_paths = std::mem::take(&mut guard.removed_paths);
                (renames, removed_paths)
            };

            let files = scan_folders((*all_folders).clone(), None);
            let payload = LibraryWatchUpdate {
                files,
                renames: snapshot.0,
                removed_paths: snapshot.1,
            };
            let _ = app.emit("library-folders-changed", &payload);
        });
    }

    fn watch_single_directory(
        dir: String,
        stop_ev: isize,
        app: AppHandle,
        pending: Arc<Mutex<PendingChanges>>,
        all_folders: Arc<Vec<String>>,
    ) {
        let dir_w = to_wide_null(&dir);
        let dir_handle = unsafe {
            CreateFileW(
                dir_w.as_ptr(),
                FILE_LIST_DIRECTORY,
                FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
                std::ptr::null(),
                OPEN_EXISTING,
                FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OVERLAPPED,
                0,
            )
        };
        if dir_handle == INVALID_HANDLE_VALUE || dir_handle == 0 {
            return;
        }

        let io_ev = unsafe { CreateEventW(std::ptr::null(), 1, 0, std::ptr::null()) };
        if io_ev == 0 {
            unsafe {
                CloseHandle(dir_handle);
            }
            return;
        }

        let mut buf = vec![0u8; 64 * 1024];
        let base_path = PathBuf::from(&dir);

        loop {
            unsafe {
                ResetEvent(io_ev);
            }
            let mut overlapped = Overlapped {
                internal: 0,
                internal_high: 0,
                offset: 0,
                offset_high: 0,
                h_event: io_ev,
            };
            let mut dummy_bytes: u32 = 0;
            let started = unsafe {
                ReadDirectoryChangesW(
                    dir_handle,
                    buf.as_mut_ptr(),
                    buf.len() as u32,
                    1,
                    FILE_NOTIFY_CHANGE_FILE_NAME
                        | FILE_NOTIFY_CHANGE_DIR_NAME
                        | FILE_NOTIFY_CHANGE_LAST_WRITE,
                    &mut dummy_bytes,
                    &mut overlapped,
                    std::ptr::null(),
                )
            };
            if started == 0 {
                break;
            }

            let handles = [stop_ev, io_ev];
            let wait = unsafe { WaitForMultipleObjects(2, handles.as_ptr(), 0, INFINITE) };
            if wait == WAIT_OBJECT_0 {
                unsafe {
                    CancelIoEx(dir_handle, &overlapped);
                }
                break;
            }
            if wait != WAIT_OBJECT_0 + 1 {
                break;
            }

            let mut bytes_returned: u32 = 0;
            let res_ok = unsafe {
                GetOverlappedResult(dir_handle, &overlapped, &mut bytes_returned, 0)
            };
            if res_ok == 0 || bytes_returned == 0 {
                continue;
            }

            let total = (bytes_returned as usize).min(buf.len());
            let mut offset = 0usize;
            let mut old_rename: Option<PathBuf> = None;
            let mut relevant_change = false;
            let mut batch_renames = Vec::new();
            let mut batch_removed = Vec::new();

            loop {
                if offset + 12 > total {
                    break;
                }
                let next_off =
                    u32::from_le_bytes(buf[offset..offset + 4].try_into().unwrap()) as usize;
                let action = u32::from_le_bytes(buf[offset + 4..offset + 8].try_into().unwrap());
                let name_len =
                    u32::from_le_bytes(buf[offset + 8..offset + 12].try_into().unwrap()) as usize;

                if offset + 12 + name_len <= total {
                    let wide: Vec<u16> = buf[offset + 12..offset + 12 + name_len]
                        .chunks_exact(2)
                        .map(|c| u16::from_le_bytes([c[0], c[1]]))
                        .collect();
                    let rel = String::from_utf16_lossy(&wide);
                    let full_path = base_path.join(&rel);

                    if should_trigger_rescan(action, &full_path) {
                        relevant_change = true;
                    }

                    match action {
                        FILE_ACTION_RENAMED_OLD_NAME => {
                            old_rename = Some(full_path);
                        }
                        FILE_ACTION_RENAMED_NEW_NAME => {
                            if let Some(old_p) = old_rename.take() {
                                if is_media_path(&old_p) && is_media_path(&full_path) {
                                    batch_renames.push(MediaRename {
                                        from: old_p.to_string_lossy().to_string(),
                                        to: full_path.to_string_lossy().to_string(),
                                    });
                                } else if is_media_path(&old_p) {
                                    batch_removed.push(old_p.to_string_lossy().to_string());
                                }
                            }
                        }
                        FILE_ACTION_REMOVED => {
                            if is_media_path(&full_path) || full_path.extension().is_none() {
                                batch_removed.push(full_path.to_string_lossy().to_string());
                            }
                        }
                        _ => {}
                    }
                }

                if next_off == 0 || offset + next_off <= offset {
                    break;
                }
                offset += next_off;
            }

            if relevant_change || !batch_renames.is_empty() || !batch_removed.is_empty() {
                {
                    let mut guard = pending.lock().unwrap();
                    guard.renames.extend(batch_renames);
                    guard.removed_paths.extend(batch_removed);
                }
                schedule_debounced_emit(
                    app.clone(),
                    Arc::clone(&pending),
                    Arc::clone(&all_folders),
                );
            }
        }

        unsafe {
            CloseHandle(io_ev);
            CloseHandle(dir_handle);
        }
    }
}

#[cfg(not(target_os = "windows"))]
mod win {
    use super::*;

    #[derive(Default)]
    pub struct WatcherInner;

    impl WatcherInner {
        pub fn stop_all(&mut self) {}
        pub fn set_folders(&mut self, _app: &AppHandle, _folders: Vec<String>) {}
    }
}

#[derive(Default)]
pub struct FolderWatcherState {
    inner: Mutex<win::WatcherInner>,
}

pub fn stop_all_watchers(app: &AppHandle) {
    if let Some(state) = app.try_state::<FolderWatcherState>() {
        state.inner.lock().unwrap().stop_all();
    }
}

#[tauri::command]
pub fn watch_library_folders(app: AppHandle, folders: Vec<String>) {
    if let Some(state) = app.try_state::<FolderWatcherState>() {
        state.inner.lock().unwrap().set_folders(&app, folders);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recognizes_media_and_directory_changes_for_rescan() {
        assert!(should_trigger_rescan(1, Path::new(r"D:\Movies\clip.mkv")));
        assert!(should_trigger_rescan(2, Path::new(r"D:\Music\track.flac")));
        assert!(should_trigger_rescan(4, Path::new(r"D:\Movies\Season1")));
        assert!(!should_trigger_rescan(1, Path::new(r"D:\Movies\notes.txt")));
        assert!(!should_trigger_rescan(2, Path::new(r"D:\$RECYCLE.BIN")));
    }
}
