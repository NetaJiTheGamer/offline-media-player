use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use tauri::AppHandle;

#[derive(Deserialize, Clone, Debug)]
pub struct GlobalHotkeyBinding {
    pub action: String,
    pub shortcut: String,
}

#[derive(Serialize, Clone, Debug)]
pub struct HotkeyRegistrationStatus {
    pub action: String,
    pub shortcut: String,
    pub registered: bool,
    pub error: Option<String>,
}

const MOD_ALT: u32 = 0x0001;
const MOD_CONTROL: u32 = 0x0002;
const MOD_SHIFT: u32 = 0x0004;
const MOD_WIN: u32 = 0x0008;
const MOD_NOREPEAT: u32 = 0x4000;

pub(crate) fn parse_shortcut(shortcut: &str) -> Result<Option<(u32, u32)>, String> {
    let trimmed = shortcut.trim();
    if trimmed.is_empty() {
        return Ok(None);
    }

    let mut modifiers: u32 = 0;
    let mut key_token: Option<&str> = None;

    for part in trimmed.split('+').map(|p| p.trim()).filter(|p| !p.is_empty()) {
        match part.to_ascii_lowercase().as_str() {
            "ctrl" | "control" => modifiers |= MOD_CONTROL,
            "alt" | "option" => modifiers |= MOD_ALT,
            "shift" => modifiers |= MOD_SHIFT,
            "win" | "super" | "meta" | "cmd" => modifiers |= MOD_WIN,
            _ => {
                if key_token.is_some() {
                    return Err(format!("Multiple keys in shortcut '{}'", shortcut));
                }
                key_token = Some(part);
            }
        }
    }

    let key = key_token.ok_or_else(|| format!("Missing key in shortcut '{}'", shortcut))?;
    let vk = parse_virtual_key(key)
        .ok_or_else(|| format!("Unsupported key '{}' in shortcut '{}'", key, shortcut))?;

    let is_function_key = (0x70..=0x87).contains(&vk);
    if modifiers == 0 && !is_function_key {
        return Err("Global shortcut requires a modifier (Ctrl, Alt, Shift, Win) or F1-F24".to_string());
    }

    Ok(Some((modifiers | MOD_NOREPEAT, vk)))
}

fn parse_virtual_key(key: &str) -> Option<u32> {
    let upper = key.trim().to_ascii_uppercase();
    if upper.len() == 1 {
        let ch = upper.as_bytes()[0];
        if ch.is_ascii_uppercase() || ch.is_ascii_digit() {
            return Some(ch as u32);
        }
    }

    if let Some(num_str) = upper.strip_prefix('F') {
        if let Ok(n) = num_str.parse::<u32>() {
            if (1..=24).contains(&n) {
                return Some(0x6F + n);
            }
        }
    }

    if let Some(num_str) = upper.strip_prefix("NUMPAD") {
        if let Ok(n) = num_str.parse::<u32>() {
            if n <= 9 {
                return Some(0x60 + n);
            }
        }
    }

    match upper.as_str() {
        "SPACE" | "SPACEBAR" => Some(0x20),
        "ENTER" | "RETURN" => Some(0x0D),
        "TAB" => Some(0x09),
        "BACKSPACE" => Some(0x08),
        "ESC" | "ESCAPE" => Some(0x1B),
        "LEFT" | "ARROWLEFT" => Some(0x25),
        "UP" | "ARROWUP" => Some(0x26),
        "RIGHT" | "ARROWRIGHT" => Some(0x27),
        "DOWN" | "ARROWDOWN" => Some(0x28),
        "INSERT" => Some(0x2D),
        "DELETE" | "DEL" => Some(0x2E),
        "HOME" => Some(0x24),
        "END" => Some(0x23),
        "PAGEUP" | "PGUP" => Some(0x21),
        "PAGEDOWN" | "PGDN" => Some(0x22),
        "=" | "EQUAL" | "PLUS" => Some(0xBB),
        "-" | "MINUS" => Some(0xBD),
        "[" | "BRACKETLEFT" => Some(0xDB),
        "]" | "BRACKETRIGHT" => Some(0xDD),
        ";" | "SEMICOLON" => Some(0xBA),
        "'" | "QUOTE" => Some(0xDE),
        "," | "COMMA" => Some(0xBC),
        "." | "PERIOD" => Some(0xBE),
        "/" | "SLASH" => Some(0xBF),
        "\\" | "BACKSLASH" => Some(0xDC),
        "`" | "BACKQUOTE" => Some(0xC0),
        _ => None,
    }
}

#[cfg(target_os = "windows")]
mod win {
    use super::*;
    use std::cell::RefCell;
    use std::sync::mpsc;
    use tauri::{Emitter, Manager};

    const BASE_HOTKEY_ID: i32 = 0x5000;
    const ERROR_HOTKEY_ALREADY_REGISTERED: u32 = 1409;

    #[link(name = "user32")]
    extern "system" {
        fn RegisterHotKey(h_wnd: isize, id: i32, fs_modifiers: u32, vk: u32) -> i32;
        fn UnregisterHotKey(h_wnd: isize, id: i32) -> i32;
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn GetLastError() -> u32;
    }

    thread_local! {
        static REGISTERED_HOTKEYS: RefCell<HashMap<i32, String>> = RefCell::new(HashMap::new());
        static HOTKEY_HWND: RefCell<isize> = const { RefCell::new(0) };
    }

    pub fn unregister_all_on_main_thread() {
        HOTKEY_HWND.with(|hwnd_cell| {
            let hwnd = *hwnd_cell.borrow();
            if hwnd == 0 {
                return;
            }
            REGISTERED_HOTKEYS.with(|map_cell| {
                let mut map = map_cell.borrow_mut();
                for id in map.keys() {
                    unsafe {
                        UnregisterHotKey(hwnd, *id);
                    }
                }
                map.clear();
            });
        });
    }

    pub fn handle_wm_hotkey(app: &AppHandle, id: i32) -> bool {
        let action = REGISTERED_HOTKEYS.with(|map_cell| map_cell.borrow().get(&id).cloned());
        if let Some(act) = action {
            let _ = app.emit("global-hotkey-action", act);
            true
        } else {
            false
        }
    }

    pub fn apply_bindings(
        app: &AppHandle,
        enabled: bool,
        bindings: Vec<GlobalHotkeyBinding>,
    ) -> Result<Vec<HotkeyRegistrationStatus>, String> {
        let (tx, rx) = mpsc::channel();
        let app_clone = app.clone();

        app.run_on_main_thread(move || {
            let Some(win) = app_clone.get_webview_window("main") else {
                let _ = tx.send(Err("Main window not found".to_string()));
                return;
            };
            let Ok(hwnd_raw) = win.hwnd() else {
                let _ = tx.send(Err("Failed to acquire window handle".to_string()));
                return;
            };
            let hwnd = hwnd_raw.0 as isize;
            if hwnd == 0 {
                let _ = tx.send(Err("Invalid window handle".to_string()));
                return;
            }

            unregister_all_on_main_thread();
            HOTKEY_HWND.with(|cell| *cell.borrow_mut() = hwnd);

            if !enabled {
                let statuses = bindings
                    .into_iter()
                    .map(|b| HotkeyRegistrationStatus {
                        action: b.action,
                        shortcut: b.shortcut,
                        registered: false,
                        error: None,
                    })
                    .collect();
                let _ = tx.send(Ok(statuses));
                return;
            }

            let mut statuses = Vec::with_capacity(bindings.len());
            REGISTERED_HOTKEYS.with(|map_cell| {
                let mut map = map_cell.borrow_mut();
                for (idx, binding) in bindings.into_iter().enumerate() {
                    let id = BASE_HOTKEY_ID + idx as i32;
                    match parse_shortcut(&binding.shortcut) {
                        Ok(None) => {
                            statuses.push(HotkeyRegistrationStatus {
                                action: binding.action,
                                shortcut: binding.shortcut,
                                registered: false,
                                error: None,
                            });
                        }
                        Ok(Some((mods, vk))) => {
                            let ok = unsafe { RegisterHotKey(hwnd, id, mods, vk) } != 0;
                            if ok {
                                map.insert(id, binding.action.clone());
                                statuses.push(HotkeyRegistrationStatus {
                                    action: binding.action,
                                    shortcut: binding.shortcut,
                                    registered: true,
                                    error: None,
                                });
                            } else {
                                let err_code = unsafe { GetLastError() };
                                let msg = if err_code == ERROR_HOTKEY_ALREADY_REGISTERED {
                                    "Already in use by another app".to_string()
                                } else {
                                    format!("Failed to register (error {})", err_code)
                                };
                                statuses.push(HotkeyRegistrationStatus {
                                    action: binding.action,
                                    shortcut: binding.shortcut,
                                    registered: false,
                                    error: Some(msg),
                                });
                            }
                        }
                        Err(e) => {
                            statuses.push(HotkeyRegistrationStatus {
                                action: binding.action,
                                shortcut: binding.shortcut,
                                registered: false,
                                error: Some(e),
                            });
                        }
                    }
                }
            });

            let _ = tx.send(Ok(statuses));
        })
        .map_err(|e| format!("Failed to schedule hotkey registration: {}", e))?;

        rx.recv()
            .map_err(|_| "Hotkey registration channel closed".to_string())?
    }
}

#[cfg(not(target_os = "windows"))]
mod win {
    use super::*;

    pub fn unregister_all_on_main_thread() {}
    pub fn handle_wm_hotkey(_app: &AppHandle, _id: i32) -> bool {
        false
    }
    pub fn apply_bindings(
        _app: &AppHandle,
        _enabled: bool,
        bindings: Vec<GlobalHotkeyBinding>,
    ) -> Result<Vec<HotkeyRegistrationStatus>, String> {
        Ok(bindings
            .into_iter()
            .map(|b| HotkeyRegistrationStatus {
                action: b.action,
                shortcut: b.shortcut,
                registered: false,
                error: Some("Global hotkeys are only supported on Windows".to_string()),
            })
            .collect())
    }
}

pub use win::{handle_wm_hotkey, unregister_all_on_main_thread};

#[tauri::command]
pub fn set_global_hotkeys(
    app: AppHandle,
    enabled: bool,
    bindings: Vec<GlobalHotkeyBinding>,
) -> Result<Vec<HotkeyRegistrationStatus>, String> {
    win::apply_bindings(&app, enabled, bindings)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_valid_hotkey_combinations() {
        let (mods, vk) = parse_shortcut("Ctrl+Alt+Space").unwrap().unwrap();
        assert_eq!(mods, MOD_CONTROL | MOD_ALT | MOD_NOREPEAT);
        assert_eq!(vk, 0x20);

        let (mods2, vk2) = parse_shortcut("Ctrl+Shift+Right").unwrap().unwrap();
        assert_eq!(mods2, MOD_CONTROL | MOD_SHIFT | MOD_NOREPEAT);
        assert_eq!(vk2, 0x27);

        let (mods3, vk3) = parse_shortcut("F10").unwrap().unwrap();
        assert_eq!(mods3, MOD_NOREPEAT);
        assert_eq!(vk3, 0x79);
    }

    #[test]
    fn rejects_unmodified_non_function_keys() {
        assert!(parse_shortcut("").unwrap().is_none());
        assert!(parse_shortcut("Space").is_err());
        assert!(parse_shortcut("A").is_err());
        assert!(parse_shortcut("Ctrl+Alt").is_err());
    }
}
