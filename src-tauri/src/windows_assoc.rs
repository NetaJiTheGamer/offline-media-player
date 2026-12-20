use crate::{build_media_file, MediaFile, AUDIO_EXTS, VIDEO_EXTS};
use serde::Serialize;
#[cfg(target_os = "windows")]
use std::path::Path;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::AppHandle;
#[cfg(target_os = "windows")]
use tauri::{Emitter, Manager};

pub struct LaunchQueueInner {
    pub files: Vec<MediaFile>,
    pub frontend_ready: bool,
}

pub struct LaunchQueue {
    pub inner: Mutex<LaunchQueueInner>,
}

impl LaunchQueue {
    pub fn new(initial: Vec<MediaFile>) -> Self {
        Self {
            inner: Mutex::new(LaunchQueueInner {
                files: initial,
                frontend_ready: false,
            }),
        }
    }
}

#[derive(Serialize, Clone)]
pub struct FileAssociationStatus {
    pub supported: bool,
    pub registered: bool,
    pub exe_path: String,
    pub video_formats_count: usize,
    pub audio_formats_count: usize,
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let (Some(hi), Some(lo)) = (
                (bytes[i + 1] as char).to_digit(16),
                (bytes[i + 2] as char).to_digit(16),
            ) {
                out.push(((hi << 4) | lo) as u8);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

pub(crate) fn normalize_cli_path(raw: &str) -> Option<PathBuf> {
    let trimmed = raw.trim().trim_matches('"');
    if trimmed.is_empty() {
        return None;
    }
    // Ignore CLI switches (e.g. --inspect, /Embedding)
    if trimmed.starts_with('-') || trimmed.starts_with('/') {
        return None;
    }

    let candidate = if let Some(rest) = trimmed
        .strip_prefix("file:///")
        .or_else(|| trimmed.strip_prefix("FILE:///"))
    {
        let decoded = percent_decode(rest);
        #[cfg(target_os = "windows")]
        let normalized = decoded.replace('/', "\\");
        #[cfg(not(target_os = "windows"))]
        let normalized = format!("/{}", decoded);
        PathBuf::from(normalized)
    } else {
        let p = PathBuf::from(trimmed);
        if p.is_relative() {
            std::env::current_dir()
                .map(|cwd| cwd.join(&p))
                .unwrap_or(p)
        } else {
            p
        }
    };

    let s = candidate.to_string_lossy();
    Some(PathBuf::from(strip_verbatim_prefix(&s)))
}

pub fn extract_launch_files_from_args() -> Vec<MediaFile> {
    std::env::args_os()
        .skip(1)
        .filter_map(|arg| {
            let raw = arg.to_string_lossy();
            let path = normalize_cli_path(&raw)?;
            build_media_file(&path)
        })
        .collect()
}

#[cfg(target_os = "windows")]
mod win {
    use super::*;
    use std::ffi::c_void;
    use std::fs::OpenOptions;
    use std::io::Write;
    use std::os::windows::ffi::OsStrExt;
    use std::sync::OnceLock;
    use winreg::enums::{HKEY_CURRENT_USER, KEY_READ, KEY_WRITE};
    use winreg::RegKey;

    const APP_NAME: &str = "VMP - Viper Media Player";
    const APP_DESC: &str = "VMP - Viper Media Player — offline video and music player supporting MKV, MP4, AVI, FLAC, MP3, and more.";
    const VIDEO_PROG_ID: &str = "VMP.VideoFile";
    const AUDIO_PROG_ID: &str = "VMP.AudioFile";
    const CAPABILITIES_SUBKEY: &str = r"Software\VMP\Capabilities";

    const MUTEX_NAME: &str = r"Local\ComVmpMediaPlayerSingleInstanceMutex";
    const PIPE_NAME: &str = r"\\.\pipe\ComVmpMediaPlayerSingleInstancePipe";

    const ERROR_ALREADY_EXISTS: u32 = 183;
    const ERROR_PIPE_BUSY: u32 = 231;
    const ERROR_PIPE_CONNECTED: u32 = 535;
    const PIPE_ACCESS_INBOUND: u32 = 0x00000001;
    const PIPE_TYPE_BYTE: u32 = 0x00000000;
    const PIPE_READMODE_BYTE: u32 = 0x00000000;
    const PIPE_WAIT: u32 = 0x00000000;
    const INVALID_HANDLE_VALUE: isize = -1;
    const SHCNE_ASSOCCHANGED: i32 = 0x08000000;
    const SHCNF_IDLIST: u32 = 0x0000;
    const SW_SHOWNORMAL: i32 = 1;
    const ASFW_ANY: u32 = u32::MAX;

    static INSTANCE_MUTEX_HANDLE: OnceLock<isize> = OnceLock::new();

    #[link(name = "user32")]
    extern "system" {
        fn AllowSetForegroundWindow(dwProcessId: u32) -> i32;
    }

    #[link(name = "shell32")]
    extern "system" {
        fn SHChangeNotify(
            wEventId: i32,
            uFlags: u32,
            dwItem1: *const c_void,
            dwItem2: *const c_void,
        );
        fn ShellExecuteW(
            hwnd: *const c_void,
            lpOperation: *const u16,
            lpFile: *const u16,
            lpParameters: *const u16,
            lpDirectory: *const u16,
            nShowCmd: i32,
        ) -> isize;
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn CreateMutexW(
            lpMutexAttributes: *const c_void,
            bInitialOwner: i32,
            lpName: *const u16,
        ) -> isize;
        fn GetLastError() -> u32;
        fn CreateNamedPipeW(
            lpName: *const u16,
            dwOpenMode: u32,
            dwPipeMode: u32,
            nMaxInstances: u32,
            nOutBufferSize: u32,
            nInBufferSize: u32,
            nDefaultTimeOut: u32,
            lpSecurityAttributes: *const c_void,
        ) -> isize;
        fn ConnectNamedPipe(hNamedPipe: isize, lpOverlapped: *const c_void) -> i32;
        fn DisconnectNamedPipe(hNamedPipe: isize) -> i32;
        fn WaitNamedPipeW(lpNamedPipeName: *const u16, nTimeOut: u32) -> i32;
        fn ReadFile(
            hFile: isize,
            lpBuffer: *mut u8,
            nNumberOfBytesToRead: u32,
            lpNumberOfBytesRead: *mut u32,
            lpOverlapped: *const c_void,
        ) -> i32;
        fn CloseHandle(hObject: isize) -> i32;
    }

    fn to_wide_null(s: &str) -> Vec<u16> {
        std::ffi::OsStr::new(s)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    }

    fn current_exe_clean() -> Result<String, String> {
        let exe = std::env::current_exe().map_err(|e| format!("Failed to locate executable: {}", e))?;
        let s = exe.to_string_lossy();
        Ok(s.strip_prefix(r"\\?\").unwrap_or(&s).to_string())
    }

    fn write_prog_id(
        classes: &RegKey,
        prog_id: &str,
        friendly_type: &str,
        exe_path: &str,
    ) -> Result<(), String> {
        let icon_val = format!("{},0", exe_path);
        let cmd_val = format!("\"{}\" \"%1\"", exe_path);

        let (key, _) = classes
            .create_subkey(prog_id)
            .map_err(|e| format!("Registry error creating {}: {}", prog_id, e))?;
        key.set_value("", &friendly_type)
            .map_err(|e| e.to_string())?;
        key.set_value("FriendlyTypeName", &friendly_type)
            .map_err(|e| e.to_string())?;

        let (icon_key, _) = key.create_subkey("DefaultIcon").map_err(|e| e.to_string())?;
        icon_key.set_value("", &icon_val).map_err(|e| e.to_string())?;

        let (open_key, _) = key
            .create_subkey(r"shell\open")
            .map_err(|e| e.to_string())?;
        open_key
            .set_value("FriendlyAppName", &APP_NAME)
            .map_err(|e| e.to_string())?;

        let (cmd_key, _) = open_key
            .create_subkey("command")
            .map_err(|e| e.to_string())?;
        cmd_key.set_value("", &cmd_val).map_err(|e| e.to_string())?;

        Ok(())
    }

    pub fn get_status() -> FileAssociationStatus {
        let exe_path = current_exe_clean().unwrap_or_default();
        let expected_cmd = format!("\"{}\" \"%1\"", exe_path);

        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let cmd_matches = hkcu
            .open_subkey_with_flags(
                format!(r"Software\Classes\{}\shell\open\command", VIDEO_PROG_ID),
                KEY_READ,
            )
            .and_then(|k| k.get_value::<String, _>(""))
            .map(|val| !exe_path.is_empty() && val.eq_ignore_ascii_case(&expected_cmd))
            .unwrap_or(false);

        let cap_registered = hkcu
            .open_subkey_with_flags(r"Software\RegisteredApplications", KEY_READ)
            .and_then(|k| k.get_value::<String, _>(APP_NAME))
            .map(|val| val.eq_ignore_ascii_case(CAPABILITIES_SUBKEY))
            .unwrap_or(false);

        FileAssociationStatus {
            supported: true,
            registered: cmd_matches && cap_registered,
            exe_path,
            video_formats_count: VIDEO_EXTS.len(),
            audio_formats_count: AUDIO_EXTS.len(),
        }
    }

    pub fn register_associations() -> Result<FileAssociationStatus, String> {
        let exe_path = current_exe_clean()?;
        let exe_filename = Path::new(&exe_path)
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("VMP - Viper Media Player.exe");

        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let (classes, _) = hkcu
            .create_subkey_with_flags(r"Software\Classes", KEY_WRITE)
            .map_err(|e| format!("Failed to open HKCU\\Software\\Classes: {}", e))?;

        write_prog_id(&classes, VIDEO_PROG_ID, "VMP Video File", &exe_path)?;
        write_prog_id(&classes, AUDIO_PROG_ID, "VMP Audio File", &exe_path)?;

        // Register under HKCU\Software\Classes\Applications\<exe_name> for Windows "Open With"
        let app_subkey = format!(r"Applications\{}", exe_filename);
        let (app_key, _) = classes.create_subkey(&app_subkey).map_err(|e| e.to_string())?;
        app_key
            .set_value("FriendlyAppName", &APP_NAME)
            .map_err(|e| e.to_string())?;
        let (app_icon, _) = app_key
            .create_subkey("DefaultIcon")
            .map_err(|e| e.to_string())?;
        app_icon
            .set_value("", &format!("{},0", exe_path))
            .map_err(|e| e.to_string())?;
        let (app_open, _) = app_key
            .create_subkey(r"shell\open")
            .map_err(|e| e.to_string())?;
        app_open
            .set_value("FriendlyAppName", &APP_NAME)
            .map_err(|e| e.to_string())?;
        let (app_cmd, _) = app_open
            .create_subkey("command")
            .map_err(|e| e.to_string())?;
        app_cmd
            .set_value("", &format!("\"{}\" \"%1\"", exe_path))
            .map_err(|e| e.to_string())?;
        let (supported_types, _) = app_key
            .create_subkey("SupportedTypes")
            .map_err(|e| e.to_string())?;

        // Capabilities & RegisteredApplications for Windows Settings -> Default Apps
        let (cap_key, _) = hkcu
            .create_subkey(CAPABILITIES_SUBKEY)
            .map_err(|e| e.to_string())?;
        cap_key
            .set_value("ApplicationName", &APP_NAME)
            .map_err(|e| e.to_string())?;
        cap_key
            .set_value("ApplicationDescription", &APP_DESC)
            .map_err(|e| e.to_string())?;
        let (cap_assoc, _) = cap_key
            .create_subkey("FileAssociations")
            .map_err(|e| e.to_string())?;

        for (exts, prog_id) in [(VIDEO_EXTS, VIDEO_PROG_ID), (AUDIO_EXTS, AUDIO_PROG_ID)] {
            for ext in exts {
                let dot_ext = format!(".{}", ext);
                let _ = supported_types.set_value(&dot_ext, &"");
                cap_assoc
                    .set_value(&dot_ext, &prog_id)
                    .map_err(|e| e.to_string())?;

                let open_with_path = format!(r"{}\OpenWithProgids", dot_ext);
                let (ow_key, _) = classes
                    .create_subkey(&open_with_path)
                    .map_err(|e| e.to_string())?;
                ow_key.set_value(prog_id, &"").map_err(|e| e.to_string())?;
            }
        }

        let (reg_apps, _) = hkcu
            .create_subkey(r"Software\RegisteredApplications")
            .map_err(|e| e.to_string())?;
        reg_apps
            .set_value(APP_NAME, &CAPABILITIES_SUBKEY)
            .map_err(|e| e.to_string())?;

        unsafe {
            SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, std::ptr::null(), std::ptr::null());
        }

        Ok(get_status())
    }

    pub fn open_default_apps() -> Result<(), String> {
        open_external_target("ms-settings:defaultapps")
    }

    pub fn open_external_target(target: &str) -> Result<(), String> {
        let op = to_wide_null("open");
        let uri = to_wide_null(target);
        let res = unsafe {
            ShellExecuteW(
                std::ptr::null(),
                op.as_ptr(),
                uri.as_ptr(),
                std::ptr::null(),
                std::ptr::null(),
                SW_SHOWNORMAL,
            )
        };
        if res > 32 {
            return Ok(());
        }

        use std::os::windows::process::CommandExt;
        std::process::Command::new("cmd")
            .args(["/C", "start", "", target])
            .creation_flags(0x08000000)
            .spawn()
            .map_err(|e| format!("Failed to open link '{}': {}", target, e))?;
        Ok(())
    }

    pub fn try_forward_to_running_instance(paths: &[String]) -> bool {
        let mutex_w = to_wide_null(MUTEX_NAME);
        let handle = unsafe { CreateMutexW(std::ptr::null(), 0, mutex_w.as_ptr()) };
        if handle == 0 {
            return false;
        }

        let already_exists = unsafe { GetLastError() == ERROR_ALREADY_EXISTS };
        if !already_exists {
            let _ = INSTANCE_MUTEX_HANDLE.set(handle);
            return false;
        }

        unsafe {
            CloseHandle(handle);
        }

        let payload = serde_json::to_vec(paths).unwrap_or_else(|_| b"[]".to_vec());
        let pipe_w = to_wide_null(PIPE_NAME);

        // Allow the running instance to bring its window to the foreground.
        unsafe {
            AllowSetForegroundWindow(ASFW_ANY);
        }

        for _ in 0..15 {
            match OpenOptions::new().write(true).open(PIPE_NAME) {
                Ok(mut pipe) => {
                    let _ = pipe.write_all(&payload);
                    let _ = pipe.flush();
                    return true;
                }
                Err(err) => {
                    if err.raw_os_error() == Some(ERROR_PIPE_BUSY as i32) {
                        unsafe {
                            WaitNamedPipeW(pipe_w.as_ptr(), 500);
                        }
                    } else {
                        std::thread::sleep(std::time::Duration::from_millis(100));
                    }
                }
            }
        }
        true
    }

    pub fn start_single_instance_listener(app_handle: AppHandle) {
        std::thread::spawn(move || {
            let pipe_w = to_wide_null(PIPE_NAME);
            let pipe_handle = unsafe {
                CreateNamedPipeW(
                    pipe_w.as_ptr(),
                    PIPE_ACCESS_INBOUND,
                    PIPE_TYPE_BYTE | PIPE_READMODE_BYTE | PIPE_WAIT,
                    1,
                    0,
                    65536,
                    0,
                    std::ptr::null(),
                )
            };
            if pipe_handle == INVALID_HANDLE_VALUE || pipe_handle == 0 {
                return;
            }

            loop {
                let connected = unsafe { ConnectNamedPipe(pipe_handle, std::ptr::null()) };
                let ok = connected != 0 || unsafe { GetLastError() == ERROR_PIPE_CONNECTED };
                if !ok {
                    std::thread::sleep(std::time::Duration::from_millis(100));
                    continue;
                }

                let mut data = Vec::new();
                let mut buf = [0u8; 4096];
                loop {
                    let mut bytes_read: u32 = 0;
                    let read_ok = unsafe {
                        ReadFile(
                            pipe_handle,
                            buf.as_mut_ptr(),
                            buf.len() as u32,
                            &mut bytes_read,
                            std::ptr::null(),
                        )
                    };
                    if read_ok == 0 || bytes_read == 0 {
                        break;
                    }
                    data.extend_from_slice(&buf[..bytes_read as usize]);
                }

                unsafe {
                    DisconnectNamedPipe(pipe_handle);
                }

                let incoming_paths: Vec<String> =
                    serde_json::from_slice(&data).unwrap_or_default();
                let media_files: Vec<MediaFile> = incoming_paths
                    .iter()
                    .filter_map(|p| normalize_cli_path(p))
                    .filter_map(|path| build_media_file(&path))
                    .collect();

                if let Some(win) = app_handle.get_webview_window("main") {
                    let _ = win.unminimize();
                    let _ = win.show();
                    let _ = win.set_focus();
                }

                if !media_files.is_empty() {
                    let pending_to_emit = {
                        let queue = app_handle.state::<LaunchQueue>();
                        let mut guard = queue.inner.lock().unwrap();
                        if guard.frontend_ready {
                            Some(media_files)
                        } else {
                            guard.files.extend(media_files);
                            None
                        }
                    };
                    if let Some(files) = pending_to_emit {
                        let _ = app_handle.emit("open-external-files", &files);
                    }
                }
            }
        });
    }
}

#[cfg(not(target_os = "windows"))]
mod win {
    use super::*;

    pub fn get_status() -> FileAssociationStatus {
        FileAssociationStatus {
            supported: false,
            registered: false,
            exe_path: String::new(),
            video_formats_count: VIDEO_EXTS.len(),
            audio_formats_count: AUDIO_EXTS.len(),
        }
    }

    pub fn register_associations() -> Result<FileAssociationStatus, String> {
        Err("Windows file association registration is only supported on Windows.".to_string())
    }

    pub fn open_default_apps() -> Result<(), String> {
        Err("Windows Default Apps settings are only available on Windows.".to_string())
    }

    pub fn try_forward_to_running_instance(_paths: &[String]) -> bool {
        false
    }

    pub fn start_single_instance_listener(_app_handle: AppHandle) {}
}

pub use win::{
    start_single_instance_listener, try_forward_to_running_instance,
};

#[tauri::command]
pub fn take_launch_files(state: tauri::State<'_, LaunchQueue>) -> Vec<MediaFile> {
    let mut guard = state.inner.lock().unwrap();
    guard.frontend_ready = true;
    std::mem::take(&mut guard.files)
}

#[tauri::command]
pub fn get_file_association_status() -> FileAssociationStatus {
    win::get_status()
}

#[tauri::command]
pub fn register_windows_file_associations() -> Result<FileAssociationStatus, String> {
    win::register_associations()
}

#[tauri::command]
pub fn open_windows_default_apps() -> Result<(), String> {
    win::open_default_apps()
}

pub(crate) fn is_safe_http_url(url: &str) -> bool {
    let trimmed = url.trim();
    trimmed.starts_with("https://") || trimmed.starts_with("http://")
}

#[tauri::command]
pub fn open_external_url(url: String) -> Result<(), String> {
    let trimmed = url.trim();
    if !is_safe_http_url(trimmed) {
        return Err("Only http/https URLs can be opened externally".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        win::open_external_target(trimmed)
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(trimmed)
            .spawn()
            .map_err(|e| format!("Failed opening URL: {}", e))?;
        Ok(())
    }
    #[cfg(target_os = "linux")]
    {
        std::process::Command::new("xdg-open")
            .arg(trimmed)
            .spawn()
            .map_err(|e| format!("Failed opening URL: {}", e))?;
        Ok(())
    }
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        Err("Use system browser on mobile".to_string())
    }
}

fn strip_verbatim_prefix(raw: &str) -> String {
    if let Some(unc_rest) = raw
        .strip_prefix(r"\\?\UNC\")
        .or_else(|| raw.strip_prefix(r"\\?\unc\"))
    {
        format!(r"\\{}", unc_rest)
    } else if let Some(rest) = raw.strip_prefix(r"\\?\") {
        rest.to_string()
    } else {
        raw.to_string()
    }
}

pub(crate) fn sanitize_explorer_path(raw: &str) -> Option<PathBuf> {
    let base = normalize_cli_path(raw).unwrap_or_else(|| PathBuf::from(raw.trim().trim_matches('"')));
    let raw_str = base.to_string_lossy();
    let trimmed = raw_str.trim();
    if trimmed.is_empty() {
        return None;
    }

    #[cfg(target_os = "windows")]
    let normalized_str = {
        let s = strip_verbatim_prefix(trimmed).replace('/', "\\");
        // Trim trailing separator unless it's a drive root like "C:\"
        let bytes = s.as_bytes();
        if bytes.len() > 3 && s.ends_with('\\') {
            s.trim_end_matches('\\').to_string()
        } else {
            s
        }
    };
    #[cfg(not(target_os = "windows"))]
    let normalized_str = strip_verbatim_prefix(trimmed);

    let candidate = PathBuf::from(&normalized_str);
    if candidate.exists() {
        if let Ok(canon) = std::fs::canonicalize(&candidate) {
            let clean_canon = strip_verbatim_prefix(&canon.to_string_lossy());
            return Some(PathBuf::from(clean_canon));
        }
    }
    Some(candidate)
}

#[cfg(target_os = "windows")]
mod win_shell {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use std::path::Path;

    const COINIT_APARTMENTTHREADED: u32 = 0x2;
    const SW_SHOWNORMAL: i32 = 1;

    #[link(name = "ole32")]
    extern "system" {
        fn CoInitializeEx(pv_reserved: *const core::ffi::c_void, dw_coinit: u32) -> i32;
    }

    #[link(name = "shell32")]
    extern "system" {
        fn ILCreateFromPathW(psz_path: *const u16) -> *mut core::ffi::c_void;
        fn ILFree(pidl: *mut core::ffi::c_void);
        fn SHOpenFolderAndSelectItems(
            pidl_folder: *const core::ffi::c_void,
            cidl: u32,
            apidl: *const *const core::ffi::c_void,
            dw_flags: u32,
        ) -> i32;
        fn ShellExecuteW(
            hwnd: *const core::ffi::c_void,
            lp_operation: *const u16,
            lp_file: *const u16,
            lp_parameters: *const u16,
            lp_directory: *const u16,
            n_show_cmd: i32,
        ) -> isize;
    }

    fn to_wide_null(s: &OsStr) -> Vec<u16> {
        s.encode_wide().chain(std::iter::once(0)).collect()
    }

    pub fn open_directory(dir: &Path) -> Result<(), String> {
        let wide_dir = to_wide_null(dir.as_os_str());
        let wide_open = to_wide_null(OsStr::new("open"));
        unsafe {
            let _ = CoInitializeEx(std::ptr::null(), COINIT_APARTMENTTHREADED);
            let res = ShellExecuteW(
                std::ptr::null(),
                wide_open.as_ptr(),
                wide_dir.as_ptr(),
                std::ptr::null(),
                std::ptr::null(),
                SW_SHOWNORMAL,
            );
            if res > 32 {
                return Ok(());
            }
        }
        std::process::Command::new("explorer.exe")
            .arg(dir)
            .spawn()
            .map_err(|e| format!("Failed opening folder in Explorer: {}", e))?;
        Ok(())
    }

    pub fn select_file(file: &Path) -> Result<(), String> {
        let wide_path = to_wide_null(file.as_os_str());
        unsafe {
            let _ = CoInitializeEx(std::ptr::null(), COINIT_APARTMENTTHREADED);
            let pidl = ILCreateFromPathW(wide_path.as_ptr());
            if !pidl.is_null() {
                let hr = SHOpenFolderAndSelectItems(pidl, 0, std::ptr::null(), 0);
                ILFree(pidl);
                if hr >= 0 {
                    return Ok(());
                }
            }
        }
        // Unquoted /select, arg fallback via CommandExt::raw_arg so spaces/brackets never break Explorer
        use std::os::windows::process::CommandExt;
        let path_str = file.to_string_lossy().replace('"', "");
        std::process::Command::new("explorer.exe")
            .raw_arg(format!("/select,\"{}\"", path_str))
            .spawn()
            .map_err(|e| format!("Failed opening Explorer: {}", e))?;
        Ok(())
    }
}

#[tauri::command]
pub fn reveal_in_explorer(path: String) -> Result<(), String> {
    let clean = sanitize_explorer_path(&path).ok_or_else(|| "Empty path".to_string())?;
    #[cfg(target_os = "windows")]
    {
        if clean.is_dir() {
            return win_shell::open_directory(&clean);
        }
        if clean.exists() {
            return win_shell::select_file(&clean);
        }
        let mut cur = clean.parent();
        while let Some(parent) = cur {
            if parent.exists() {
                return win_shell::open_directory(parent);
            }
            cur = parent.parent();
        }
        Err("Saved file location does not exist".to_string())
    }
    #[cfg(target_os = "macos")]
    {
        if clean.is_dir() {
            std::process::Command::new("open")
                .arg(&clean)
                .spawn()
                .map_err(|e| format!("Failed opening Finder: {}", e))?;
            return Ok(());
        }
        std::process::Command::new("open")
            .arg("-R")
            .arg(&clean)
            .spawn()
            .map_err(|e| format!("Failed revealing in Finder: {}", e))?;
        Ok(())
    }
    #[cfg(target_os = "linux")]
    {
        if clean.is_file() {
            let file_uri = format!("file://{}", clean.to_string_lossy());
            let dbus_ok = std::process::Command::new("dbus-send")
                .args([
                    "--session",
                    "--dest=org.freedesktop.FileManager1",
                    "--type=method_call",
                    "/org/freedesktop/FileManager1",
                    "org.freedesktop.FileManager1.ShowItems",
                    &format!("array:string:{}", file_uri),
                    "string:",
                ])
                .spawn()
                .is_ok();
            if dbus_ok {
                return Ok(());
            }
        }
        let target_dir = if clean.is_dir() {
            clean.as_path()
        } else {
            clean.parent().unwrap_or(clean.as_path())
        };
        std::process::Command::new("xdg-open")
            .arg(target_dir)
            .spawn()
            .map_err(|e| format!("Failed opening file manager: {}", e))?;
        Ok(())
    }
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        let _ = clean;
        Err("File manager reveal is not available on mobile".to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ignores_flags_and_empty_args() {
        assert!(normalize_cli_path("").is_none());
        assert!(normalize_cli_path("   ").is_none());
        assert!(normalize_cli_path("--inspect").is_none());
        assert!(normalize_cli_path("-Embedding").is_none());
        assert!(normalize_cli_path("/prefetch:1").is_none());
    }

    #[test]
    fn normalizes_file_uri_and_quoted_windows_path() {
        let p = normalize_cli_path(r#""C:\Videos\My Movie.mp4""#).unwrap();
        assert_eq!(p, PathBuf::from(r"C:\Videos\My Movie.mp4"));

        let uri = normalize_cli_path("file:///C:/Videos/My%20Movie.mp4").unwrap();
        #[cfg(target_os = "windows")]
        assert_eq!(uri, PathBuf::from(r"C:\Videos\My Movie.mp4"));
        #[cfg(not(target_os = "windows"))]
        assert_eq!(uri, PathBuf::from("/C:/Videos/My Movie.mp4"));
    }

    #[test]
    fn strips_verbatim_prefix() {
        let p = normalize_cli_path(r"\\?\D:\Media\song.flac").unwrap();
        assert_eq!(p, PathBuf::from(r"D:\Media\song.flac"));
    }

    #[test]
    fn sanitizes_explorer_paths_for_slashes_quotes_and_verbatim() {
        #[cfg(target_os = "windows")]
        {
            assert_eq!(
                sanitize_explorer_path(r#""\\?\D:/[02] Work/Media/song.mp3""#).unwrap(),
                PathBuf::from(r"D:\[02] Work\Media\song.mp3")
            );
            assert_eq!(
                sanitize_explorer_path(r"\\?\UNC\server\share\folder\").unwrap(),
                PathBuf::from(r"\\server\share\folder")
            );
        }
        assert!(sanitize_explorer_path("   ").is_none());
    }

    #[test]
    fn validates_external_http_urls_only() {
        assert!(is_safe_http_url("https://devigneel.netlify.app/"));
        assert!(is_safe_http_url("https://www.youtube.com/@DEVIGNEEL"));
        assert!(is_safe_http_url("https://buymeacoffee.com/devigneel"));
        assert!(!is_safe_http_url("javascript:alert(1)"));
        assert!(!is_safe_http_url("file:///C:/Windows/System32/cmd.exe"));
    }

    #[test]
    fn launch_queue_drains_once_and_marks_ready() {
        let sample = MediaFile {
            path: r"C:\Videos\clip.mp4".to_string(),
            name: "clip".to_string(),
            folder: "Videos".to_string(),
            ext: "MP4".to_string(),
            kind: "video".to_string(),
            size_mb: 12.5,
            added_at: 0,
        };
        let queue = LaunchQueue::new(vec![sample]);
        let drained = {
            let mut guard = queue.inner.lock().unwrap();
            assert!(!guard.frontend_ready);
            guard.frontend_ready = true;
            std::mem::take(&mut guard.files)
        };
        assert_eq!(drained.len(), 1);
        assert_eq!(drained[0].path, r"C:\Videos\clip.mp4");
        let guard = queue.inner.lock().unwrap();
        assert!(guard.frontend_ready);
        assert!(guard.files.is_empty());
    }
}
