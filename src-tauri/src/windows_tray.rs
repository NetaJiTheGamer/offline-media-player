use crate::windows_taskbar::{TaskbarMediaState, TaskbarPlaybackState};
use std::sync::atomic::{AtomicBool, Ordering};
#[cfg(not(any(target_os = "android", target_os = "ios")))]
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
#[cfg(not(any(target_os = "android", target_os = "ios")))]
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager};
#[cfg(not(any(target_os = "android", target_os = "ios")))]
use tauri::{Emitter, Window, WindowEvent, Wry};

pub struct TrayBehaviorState {
    pub minimize_to_tray: AtomicBool,
    pub close_to_tray: AtomicBool,
    pub quitting: AtomicBool,
}

impl Default for TrayBehaviorState {
    fn default() -> Self {
        Self {
            minimize_to_tray: AtomicBool::new(false),
            close_to_tray: AtomicBool::new(false),
            quitting: AtomicBool::new(false),
        }
    }
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
pub struct TrayMenuState {
    pub play_pause: MenuItem<Wry>,
    pub prev: MenuItem<Wry>,
    pub next: MenuItem<Wry>,
}

#[cfg(windows)]
pub(crate) fn apply_window_corner_preference(win: &tauri::WebviewWindow, rounded: bool) {
    // DWMWA_WINDOW_CORNER_PREFERENCE = 33, DWMWCP_DEFAULT = 0, DWMWCP_ROUND = 2
    // DWMWA_BORDER_COLOR = 34, DWMWA_COLOR_NONE = 0xFFFFFFFE, DWMWA_COLOR_DEFAULT = 0xFFFFFFFF
    const DWMWA_WINDOW_CORNER_PREFERENCE: u32 = 33;
    const DWMWCP_DEFAULT: u32 = 0;
    const DWMWCP_ROUND: u32 = 2;
    const DWMWA_BORDER_COLOR: u32 = 34;
    const DWMWA_COLOR_NONE: u32 = 0xFFFFFFFE;

    #[link(name = "dwmapi")]
    extern "system" {
        fn DwmSetWindowAttribute(
            hwnd: *mut std::ffi::c_void,
            dw_attribute: u32,
            pv_attribute: *const u32,
            cb_attribute: u32,
        ) -> i32;
    }

    if let Ok(hwnd) = win.hwnd() {
        let pref = if rounded { DWMWCP_ROUND } else { DWMWCP_DEFAULT };
        unsafe {
            let _ = DwmSetWindowAttribute(
                hwnd.0,
                DWMWA_WINDOW_CORNER_PREFERENCE,
                &pref as *const u32,
                std::mem::size_of::<u32>() as u32,
            );
            let _ = DwmSetWindowAttribute(
                hwnd.0,
                DWMWA_BORDER_COLOR,
                &DWMWA_COLOR_NONE as *const u32,
                std::mem::size_of::<u32>() as u32,
            );
        }
    }
}

#[cfg(not(windows))]
pub(crate) fn apply_window_corner_preference(_win: &tauri::WebviewWindow, _rounded: bool) {}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
fn show_and_focus_main_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
fn toggle_main_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let is_visible = win.is_visible().unwrap_or(true);
        let is_minimized = win.is_minimized().unwrap_or(false);
        if is_visible && !is_minimized {
            let _ = win.hide();
        } else {
            let _ = win.unminimize();
            let _ = win.show();
            let _ = win.set_focus();
        }
    }
}

#[cfg(target_os = "windows")]
fn apply_display_keep_awake_on_main_thread(keep_awake: bool) {
    const ES_CONTINUOUS: u32 = 0x80000000;
    const ES_SYSTEM_REQUIRED: u32 = 0x00000001;
    const ES_DISPLAY_REQUIRED: u32 = 0x00000002;

    #[link(name = "kernel32")]
    extern "system" {
        fn SetThreadExecutionState(es_flags: u32) -> u32;
    }

    let flags = if keep_awake {
        ES_CONTINUOUS | ES_SYSTEM_REQUIRED | ES_DISPLAY_REQUIRED
    } else {
        ES_CONTINUOUS
    };
    unsafe {
        SetThreadExecutionState(flags);
    }
}

#[cfg(not(target_os = "windows"))]
fn apply_display_keep_awake_on_main_thread(_keep_awake: bool) {}

pub fn graceful_exit(app: &AppHandle) {
    if let Some(state) = app.try_state::<TrayBehaviorState>() {
        state.quitting.store(true, Ordering::Relaxed);
    }
    crate::windows_state::save_to_disk(app);
    crate::windows_watcher::stop_all_watchers(app);
    let _ = app.run_on_main_thread(|| {
        crate::windows_hotkeys::unregister_all_on_main_thread();
        apply_display_keep_awake_on_main_thread(false);
    });
    app.exit(0);
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
pub fn init_tray(app: &AppHandle) -> tauri::Result<()> {
    let toggle_window = MenuItem::with_id(
        app,
        "tray_toggle_window",
        "Show / Hide VMP",
        true,
        None::<&str>,
    )?;
    let sep1 = PredefinedMenuItem::separator(app)?;
    let play_pause = MenuItem::with_id(app, "tray_play_pause", "Play", false, None::<&str>)?;
    let prev = MenuItem::with_id(app, "tray_prev", "Previous", false, None::<&str>)?;
    let next = MenuItem::with_id(app, "tray_next", "Next", false, None::<&str>)?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "tray_quit", "Quit VMP", true, None::<&str>)?;

    let menu = Menu::with_items(
        app,
        &[
            &toggle_window,
            &sep1,
            &play_pause,
            &prev,
            &next,
            &sep2,
            &quit,
        ],
    )?;

    app.manage(TrayMenuState {
        play_pause,
        prev,
        next,
    });

    let mut builder = TrayIconBuilder::with_id("vmp-tray")
        .tooltip("VMP - Viper Media Player")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "tray_toggle_window" => toggle_main_window(app),
            "tray_play_pause" => {
                let _ = app.emit("taskbar-media-action", "play-pause");
            }
            "tray_prev" => {
                let _ = app.emit("taskbar-media-action", "prev");
            }
            "tray_next" => {
                let _ = app.emit("taskbar-media-action", "next");
            }
            "tray_quit" => graceful_exit(app),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| match event {
            TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            }
            | TrayIconEvent::DoubleClick {
                button: MouseButton::Left,
                ..
            } => {
                show_and_focus_main_window(tray.app_handle());
            }
            _ => {}
        });

    if let Some(icon) = app.default_window_icon().cloned() {
        builder = builder.icon(icon);
    }

    builder.build(app)?;
    Ok(())
}

#[cfg(any(target_os = "android", target_os = "ios"))]
pub fn init_tray(_app: &AppHandle) -> tauri::Result<()> {
    Ok(())
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
pub fn sync_tray_media_state(app: &AppHandle, state: &TaskbarMediaState) {
    let Some(menu_state) = app.try_state::<TrayMenuState>() else {
        return;
    };
    let is_playing = state.playback_state == TaskbarPlaybackState::Playing;
    let _ = menu_state
        .play_pause
        .set_text(if is_playing { "Pause" } else { "Play" });
    let _ = menu_state.play_pause.set_enabled(state.has_media);
    let _ = menu_state
        .prev
        .set_enabled(state.has_media && state.can_prev);
    let _ = menu_state
        .next
        .set_enabled(state.has_media && state.can_next);
}

#[cfg(any(target_os = "android", target_os = "ios"))]
pub fn sync_tray_media_state(_app: &AppHandle, _state: &TaskbarMediaState) {}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
pub fn handle_window_event(window: &Window, event: &WindowEvent) {
    if window.label() != "main" {
        return;
    }
    let Some(tray_state) = window.try_state::<TrayBehaviorState>() else {
        return;
    };

    match event {
        WindowEvent::CloseRequested { api, .. } => {
            if !tray_state.quitting.load(Ordering::Relaxed)
                && tray_state.close_to_tray.load(Ordering::Relaxed)
            {
                api.prevent_close();
                let _ = window.hide();
            }
        }
        WindowEvent::Resized(_) => {
            if tray_state.minimize_to_tray.load(Ordering::Relaxed)
                && window.is_minimized().unwrap_or(false)
            {
                let _ = window.hide();
            }
        }
        _ => {}
    }
}

#[cfg(any(target_os = "android", target_os = "ios"))]
pub fn handle_window_event(_window: &tauri::Window, _event: &tauri::WindowEvent) {}

#[tauri::command]
pub fn set_tray_behavior(
    state: tauri::State<'_, TrayBehaviorState>,
    minimize_to_tray: bool,
    close_to_tray: bool,
) {
    state
        .minimize_to_tray
        .store(minimize_to_tray, Ordering::Relaxed);
    state.close_to_tray.store(close_to_tray, Ordering::Relaxed);
}

#[tauri::command]
pub fn set_display_keep_awake(app: AppHandle, keep_awake: bool) {
    let _ = app.run_on_main_thread(move || {
        apply_display_keep_awake_on_main_thread(keep_awake);
    });
}

#[tauri::command]
pub fn minimize_main_window(app: AppHandle) {
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.minimize();
    }
    #[cfg(any(target_os = "android", target_os = "ios"))]
    let _ = app;
}

#[tauri::command]
pub fn exit_app(app: AppHandle) {
    graceful_exit(&app);
}

#[tauri::command]
pub fn set_always_on_top(app: AppHandle, always_on_top: bool) -> Result<(), String> {
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        let win = app
            .get_webview_window("main")
            .ok_or_else(|| "Main window not found".to_string())?;
        return win.set_always_on_top(always_on_top).map_err(|e| e.to_string());
    }
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        let _ = (app, always_on_top);
        Ok(())
    }
}

#[tauri::command]
pub fn start_window_drag(app: AppHandle) {
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.start_dragging();
    }
    #[cfg(any(target_os = "android", target_os = "ios"))]
    let _ = app;
}

#[tauri::command]
pub fn set_compact_miniplayer(
    app: AppHandle,
    enabled: bool,
    _media_kind: String,
    always_on_top: bool,
) -> Result<bool, String> {
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        let _ = (app, enabled, always_on_top);
        return Ok(enabled);
    }
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
    let win = app
        .get_webview_window("main")
        .ok_or_else(|| "Main window not found".to_string())?;

    let mgr = app.try_state::<crate::windows_state::WindowStateManager>();

    if enabled {
        // Snapshot current normal bounds before entering compact mode
        if let Some(ref state_mgr) = mgr {
            if !state_mgr.compact_mode.load(Ordering::Relaxed) {
                let maximized = win.is_maximized().unwrap_or(false);
                let mut guard = state_mgr.state.lock().unwrap();
                guard.maximized = maximized;
                if !maximized {
                    if let Ok(sz) = win.inner_size() {
                        if sz.width >= 320 && sz.height >= 200 {
                            guard.width = sz.width;
                            guard.height = sz.height;
                        }
                    }
                    if let Ok(pos) = win.outer_position() {
                        if pos.x > -30000 && pos.y > -30000 {
                            guard.x = pos.x;
                            guard.y = pos.y;
                        }
                    }
                }
            }
            state_mgr.compact_mode.store(true, Ordering::Relaxed);
        }

        let _ = win.unminimize();
        if win.is_maximized().unwrap_or(false) {
            let _ = win.unmaximize();
        }
        let _ = win.set_decorations(false);
        apply_window_corner_preference(&win, true);
        let (target_w, target_h) = (306.0, 306.0);
        let _ = win.set_min_size(Some(tauri::LogicalSize::new(260.0, 260.0)));
        let _ = win.set_size(tauri::LogicalSize::new(target_w, target_h));
        let _ = win.set_always_on_top(always_on_top);
        let _ = win.show();
        let _ = win.set_focus();

        // Position neatly near bottom-right of current monitor work area
        if let Ok(Some(monitor)) = win.current_monitor() {
            let scale = monitor.scale_factor();
            let wa = monitor.work_area();
            let phys_w = (target_w * scale).round() as i32;
            let phys_h = (target_h * scale).round() as i32;
            let margin = (22.0 * scale).round() as i32;
            let target_x = wa.position.x + (wa.size.width as i32) - phys_w - margin;
            let target_y = wa.position.y + (wa.size.height as i32) - phys_h - margin;
            let _ = win.set_position(tauri::PhysicalPosition::new(target_x, target_y));
        }

        Ok(true)
    } else {
        let _ = win.set_always_on_top(false);
        let _ = win.set_decorations(false);
        apply_window_corner_preference(&win, true);
        let _ = win.set_min_size(Some(tauri::LogicalSize::new(900.0, 600.0)));

        if let Some(ref state_mgr) = mgr {
            let saved = state_mgr.state.lock().unwrap().clone();
            let restore_w = saved.width.max(900);
            let restore_h = saved.height.max(600);
            let _ = win.set_size(tauri::PhysicalSize::new(restore_w, restore_h));
            if saved.x > -30000 && saved.y > -30000 {
                let _ = win.set_position(tauri::PhysicalPosition::new(saved.x, saved.y));
            }
            if saved.maximized {
                let _ = win.maximize();
            }
            state_mgr.compact_mode.store(false, Ordering::Relaxed);
        } else {
            let _ = win.set_size(tauri::LogicalSize::new(1280.0, 800.0));
        }

        let _ = win.show();
        let _ = win.set_focus();
        Ok(false)
    }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tray_behavior_defaults_are_safe() {
        let state = TrayBehaviorState::default();
        assert!(!state.minimize_to_tray.load(Ordering::Relaxed));
        assert!(!state.close_to_tray.load(Ordering::Relaxed));
        assert!(!state.quitting.load(Ordering::Relaxed));
    }
}
