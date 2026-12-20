use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, Manager, Window, WindowEvent};
#[cfg(not(any(target_os = "android", target_os = "ios")))]
use tauri::{PhysicalPosition, PhysicalSize};

fn default_true() -> bool {
    true
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct PersistedWindowState {
    pub width: u32,
    pub height: u32,
    pub x: i32,
    pub y: i32,
    pub maximized: bool,
    #[serde(default = "default_true")]
    pub enabled: bool,
}

impl Default for PersistedWindowState {
    fn default() -> Self {
        Self {
            width: 1280,
            height: 800,
            x: 80,
            y: 80,
            maximized: false,
            enabled: true,
        }
    }
}

pub struct WindowStateManager {
    pub state: Mutex<PersistedWindowState>,
    pub has_saved_pos: Mutex<bool>,
    pub compact_mode: AtomicBool,
}

impl Default for WindowStateManager {
    fn default() -> Self {
        Self {
            state: Mutex::new(PersistedWindowState::default()),
            has_saved_pos: Mutex::new(false),
            compact_mode: AtomicBool::new(false),
        }
    }
}

fn state_file_path(app: &AppHandle) -> Option<PathBuf> {
    let dir = app.path().app_data_dir().ok()?;
    let _ = fs::create_dir_all(&dir);
    Some(dir.join("window_state.json"))
}

pub fn save_to_disk(app: &AppHandle) {
    let Some(mgr) = app.try_state::<WindowStateManager>() else {
        return;
    };
    let Some(path) = state_file_path(app) else {
        return;
    };
    let snapshot = mgr.state.lock().unwrap().clone();
    if let Ok(json) = serde_json::to_string_pretty(&snapshot) {
        let _ = fs::write(path, json);
    }
}

pub(crate) fn is_rect_visible_on_screen(
    x: i32,
    y: i32,
    w: u32,
    h: u32,
    monitors: &[(i32, i32, u32, u32)],
) -> bool {
    if w < 300 || h < 200 || x <= -30000 || y <= -30000 {
        return false;
    }
    if monitors.is_empty() {
        return x >= -100 && y >= -50;
    }
    let right = x.saturating_add(w as i32);
    let bottom = y.saturating_add(h as i32);
    monitors.iter().any(|&(mx, my, mw, mh)| {
        let m_right = mx.saturating_add(mw as i32);
        let m_bottom = my.saturating_add(mh as i32);
        // Require at least 80x40px overlap so titlebar stays reachable
        let overlap_x = right.min(m_right) - x.max(mx);
        let overlap_y = bottom.min(m_bottom) - y.max(my);
        overlap_x >= 80 && overlap_y >= 40
    })
}

#[cfg(any(target_os = "android", target_os = "ios"))]
pub fn restore_window_state(_app: &AppHandle) {}

#[cfg(any(target_os = "android", target_os = "ios"))]
pub fn handle_window_event(_window: &Window, _event: &WindowEvent) {}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
pub fn restore_window_state(app: &AppHandle) {
    let Some(win) = app.get_webview_window("main") else {
        return;
    };
    let Some(path) = state_file_path(app) else {
        return;
    };
    let Ok(raw) = fs::read_to_string(path) else {
        return;
    };
    let Ok(saved) = serde_json::from_str::<PersistedWindowState>(&raw) else {
        return;
    };
    if !saved.enabled {
        if let Some(mgr) = app.try_state::<WindowStateManager>() {
            mgr.state.lock().unwrap().enabled = false;
        }
        return;
    }

    let monitors: Vec<(i32, i32, u32, u32)> = win
        .available_monitors()
        .unwrap_or_default()
        .into_iter()
        .map(|m| {
            let pos = m.position();
            let size = m.size();
            (pos.x, pos.y, size.width, size.height)
        })
        .collect();

    if saved.width >= 900 && saved.height >= 600 {
        let _ = win.set_size(PhysicalSize::new(saved.width, saved.height));
    }
    if is_rect_visible_on_screen(saved.x, saved.y, saved.width, saved.height, &monitors) {
        let _ = win.set_position(PhysicalPosition::new(saved.x, saved.y));
    }
    if saved.maximized {
        let _ = win.maximize();
    }

    if let Some(mgr) = app.try_state::<WindowStateManager>() {
        *mgr.state.lock().unwrap() = saved;
        *mgr.has_saved_pos.lock().unwrap() = true;
    }
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
pub fn handle_window_event(window: &Window, event: &WindowEvent) {
    if window.label() != "main" {
        return;
    }
    let app = window.app_handle();
    let Some(mgr) = app.try_state::<WindowStateManager>() else {
        return;
    };

    match event {
        WindowEvent::Resized(size) => {
            if mgr.compact_mode.load(Ordering::Relaxed)
                || size.width == 0
                || size.height == 0
                || window.is_minimized().unwrap_or(false)
            {
                return;
            }
            let maximized = window.is_maximized().unwrap_or(false);
            let mut guard = mgr.state.lock().unwrap();
            guard.maximized = maximized;
            if !maximized && size.width >= 320 && size.height >= 200 {
                guard.width = size.width;
                guard.height = size.height;
                if let Ok(pos) = window.outer_position() {
                    if pos.x > -30000 && pos.y > -30000 {
                        guard.x = pos.x;
                        guard.y = pos.y;
                    }
                }
            }
        }
        WindowEvent::Moved(pos) => {
            if mgr.compact_mode.load(Ordering::Relaxed)
                || pos.x <= -30000
                || pos.y <= -30000
                || window.is_minimized().unwrap_or(false)
                || window.is_maximized().unwrap_or(false)
            {
                return;
            }
            let mut guard = mgr.state.lock().unwrap();
            guard.x = pos.x;
            guard.y = pos.y;
        }
        WindowEvent::CloseRequested { .. } | WindowEvent::Destroyed => {
            save_to_disk(app);
        }
        _ => {}
    }
}

#[tauri::command]
pub fn set_restore_window_state_enabled(app: AppHandle, enabled: bool) {
    if let Some(mgr) = app.try_state::<WindowStateManager>() {
        mgr.state.lock().unwrap().enabled = enabled;
    }
    save_to_disk(&app);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_onscreen_and_offscreen_window_rects() {
        let monitors = vec![(0, 0, 1920, 1080)];
        assert!(is_rect_visible_on_screen(100, 100, 1280, 800, &monitors));
        assert!(!is_rect_visible_on_screen(-32000, -32000, 1280, 800, &monitors));
        assert!(!is_rect_visible_on_screen(3000, 100, 1280, 800, &monitors));
        assert!(!is_rect_visible_on_screen(100, 100, 100, 100, &monitors));
    }
}
