use serde::Deserialize;
use tauri::AppHandle;

#[derive(Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum TaskbarPlaybackState {
    Playing,
    Paused,
    None,
}

#[derive(Deserialize, Clone, Debug)]
pub struct TaskbarMediaState {
    pub playback_state: TaskbarPlaybackState,
    pub progress: f64,
    pub has_media: bool,
    pub can_prev: bool,
    pub can_next: bool,
}

#[cfg(target_os = "windows")]
mod win {
    use super::*;
    use std::cell::RefCell;
    use std::ffi::c_void;
    use std::os::windows::ffi::OsStrExt;
    use std::sync::atomic::{AtomicIsize, AtomicU32, Ordering};
    use tauri::{Emitter, Manager};

    const GWLP_WNDPROC: i32 = -4;
    const WM_COMMAND: u32 = 0x0111;
    const WM_DEVICECHANGE: u32 = 0x0219;
    const WM_HOTKEY: u32 = 0x0312;
    const WM_NCDESTROY: u32 = 0x0082;
    const THBN_CLICKED: u16 = 0x1800;
    const DBT_DEVNODES_CHANGED: usize = 0x0007;
    const DBT_DEVICEARRIVAL: usize = 0x8000;
    const DBT_DEVICEREMOVECOMPLETE: usize = 0x8004;

    const BTN_PREV: u32 = 1001;
    const BTN_PLAY_PAUSE: u32 = 1002;
    const BTN_NEXT: u32 = 1003;

    const THB_ICON: u32 = 0x00000002;
    const THB_TOOLTIP: u32 = 0x00000004;
    const THB_FLAGS: u32 = 0x00000008;

    const THBF_ENABLED: u32 = 0x00000000;
    const THBF_DISABLED: u32 = 0x00000001;

    const TBPF_NOPROGRESS: i32 = 0x00000000;
    const TBPF_NORMAL: i32 = 0x00000002;
    const TBPF_PAUSED: i32 = 0x00000008;

    const CLSCTX_INPROC_SERVER: u32 = 0x1;
    const COINIT_APARTMENTTHREADED: u32 = 0x2;
    const BI_RGB: u32 = 0;
    const DIB_RGB_COLORS: u32 = 0;

    static ORIG_WNDPROC: AtomicIsize = AtomicIsize::new(0);
    static TASKBAR_CREATED_MSG: AtomicU32 = AtomicU32::new(0);
    static MAIN_HWND: AtomicIsize = AtomicIsize::new(0);

    thread_local! {
        static TASKBAR_CTX: RefCell<Option<TaskbarContext>> = const { RefCell::new(None) };
        static APP_HANDLE_TLS: RefCell<Option<AppHandle>> = const { RefCell::new(None) };
    }

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct GUID {
        data1: u32,
        data2: u16,
        data3: u16,
        data4: [u8; 8],
    }

    const CLSID_TASKBAR_LIST: GUID = GUID {
        data1: 0x56FDF344,
        data2: 0xFD6D,
        data3: 0x11D0,
        data4: [0x95, 0x8A, 0x00, 0x60, 0x97, 0xC9, 0xA0, 0x90],
    };

    const IID_ITASKBAR_LIST3: GUID = GUID {
        data1: 0xEA1AFB91,
        data2: 0x9E28,
        data3: 0x4B86,
        data4: [0x90, 0xE9, 0x9E, 0x9F, 0x8A, 0x5E, 0xEF, 0xAF],
    };

    #[repr(C)]
    struct ITaskbarList3Vtbl {
        // IUnknown (0..2)
        query_interface: usize,
        add_ref: usize,
        release: unsafe extern "system" fn(*mut c_void) -> u32,
        // ITaskbarList (3..7)
        hr_init: unsafe extern "system" fn(*mut c_void) -> i32,
        add_tab: usize,
        delete_tab: usize,
        activate_tab: usize,
        set_active_alt: usize,
        // ITaskbarList2 (8)
        mark_fullscreen_window: usize,
        // ITaskbarList3 (9..20)
        set_progress_value: unsafe extern "system" fn(*mut c_void, isize, u64, u64) -> i32,
        set_progress_state: unsafe extern "system" fn(*mut c_void, isize, i32) -> i32,
        register_tab: usize,
        unregister_tab: usize,
        set_tab_order: usize,
        set_tab_active: usize,
        thumb_bar_add_buttons:
            unsafe extern "system" fn(*mut c_void, isize, u32, *const THUMBBUTTON) -> i32,
        thumb_bar_update_buttons:
            unsafe extern "system" fn(*mut c_void, isize, u32, *const THUMBBUTTON) -> i32,
    }

    #[repr(C)]
    struct ITaskbarList3Raw {
        vtbl: *const ITaskbarList3Vtbl,
    }

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct THUMBBUTTON {
        dw_mask: u32,
        i_id: u32,
        i_bitmap: u32,
        h_icon: isize,
        sz_tip: [u16; 260],
        dw_flags: u32,
    }

    #[repr(C)]
    struct BITMAPINFOHEADER {
        bi_size: u32,
        bi_width: i32,
        bi_height: i32,
        bi_planes: u16,
        bi_bit_count: u16,
        bi_compression: u32,
        bi_size_image: u32,
        bi_x_pels_per_meter: i32,
        bi_y_pels_per_meter: i32,
        bi_clr_used: u32,
        bi_clr_important: u32,
    }

    #[repr(C)]
    struct ICONINFO {
        f_icon: i32,
        x_hotspot: u32,
        y_hotspot: u32,
        hbm_mask: isize,
        hbm_color: isize,
    }

    #[link(name = "ole32")]
    extern "system" {
        fn CoInitializeEx(pv_reserved: *const c_void, dw_coinit: u32) -> i32;
        fn CoCreateInstance(
            rclsid: *const GUID,
            p_unk_outer: *const c_void,
            dw_cls_context: u32,
            riid: *const GUID,
            ppv: *mut *mut c_void,
        ) -> i32;
    }

    #[link(name = "user32")]
    extern "system" {
        fn RegisterWindowMessageW(lp_string: *const u16) -> u32;
        fn CallWindowProcW(
            lp_prev_wnd_func: isize,
            hwnd: isize,
            msg: u32,
            wparam: usize,
            lparam: isize,
        ) -> isize;
        #[cfg(target_pointer_width = "64")]
        fn SetWindowLongPtrW(hwnd: isize, n_index: i32, dw_new_long: isize) -> isize;
        #[cfg(target_pointer_width = "32")]
        fn SetWindowLongW(hwnd: isize, n_index: i32, dw_new_long: isize) -> isize;
        fn CreateIconIndirect(p_icon_info: *const ICONINFO) -> isize;
        fn DestroyIcon(h_icon: isize) -> i32;
    }

    #[link(name = "gdi32")]
    extern "system" {
        fn CreateDIBSection(
            hdc: isize,
            pbmi: *const BITMAPINFOHEADER,
            usage: u32,
            ppv_bits: *mut *mut u8,
            h_section: isize,
            offset: u32,
        ) -> isize;
        fn CreateBitmap(
            n_width: i32,
            n_height: i32,
            n_planes: u32,
            n_bit_count: u32,
            lp_bits: *const u8,
        ) -> isize;
        fn DeleteObject(ho: isize) -> i32;
    }

    #[cfg(target_pointer_width = "64")]
    unsafe fn set_wnd_proc(hwnd: isize, proc_ptr: isize) -> isize {
        SetWindowLongPtrW(hwnd, GWLP_WNDPROC, proc_ptr)
    }

    #[cfg(target_pointer_width = "32")]
    unsafe fn set_wnd_proc(hwnd: isize, proc_ptr: isize) -> isize {
        SetWindowLongW(hwnd, GWLP_WNDPROC, proc_ptr)
    }

    fn to_wide_null(s: &str) -> Vec<u16> {
        std::ffi::OsStr::new(s)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    }

    fn copy_tip(tip: &str) -> [u16; 260] {
        let mut buf = [0u16; 260];
        for (i, ch) in tip.encode_utf16().take(259).enumerate() {
            buf[i] = ch;
        }
        buf
    }

    #[derive(Clone, Copy)]
    enum GlyphKind {
        Prev,
        Play,
        Pause,
        Next,
    }

    fn point_in_right_triangle(px: f32, py: f32, x0: f32, x1: f32, y_top: f32, y_bot: f32) -> bool {
        if px < x0 || px > x1 {
            return false;
        }
        let t = (px - x0) / (x1 - x0);
        let cy = (y_top + y_bot) * 0.5;
        let half_h = (y_bot - y_top) * 0.5 * (1.0 - t);
        (py - cy).abs() <= half_h
    }

    fn point_in_left_triangle(px: f32, py: f32, x0: f32, x1: f32, y_top: f32, y_bot: f32) -> bool {
        if px < x0 || px > x1 {
            return false;
        }
        let t = (px - x0) / (x1 - x0);
        let cy = (y_top + y_bot) * 0.5;
        let half_h = (y_bot - y_top) * 0.5 * t;
        (py - cy).abs() <= half_h
    }

    fn build_icon(kind: GlyphKind) -> isize {
        const SIZE: i32 = 32;
        let mut pixels = [0u8; (SIZE * SIZE * 4) as usize];

        for y in 0..SIZE {
            for x in 0..SIZE {
                // 4x4 supersampling for crisp anti-aliased white icons on dark/light taskbars
                let mut hits = 0u32;
                for sy in 0..4 {
                    for sx in 0..4 {
                        let px = x as f32 + (sx as f32 + 0.5) * 0.25;
                        let py = y as f32 + (sy as f32 + 0.5) * 0.25;
                        let inside = match kind {
                            GlyphKind::Play => point_in_right_triangle(px, py, 9.0, 24.5, 6.5, 25.5),
                            GlyphKind::Pause => {
                                (py >= 7.0 && py <= 25.0)
                                    && ((px >= 8.5 && px <= 13.5) || (px >= 18.5 && px <= 23.5))
                            }
                            GlyphKind::Prev => {
                                (px >= 7.0 && px <= 10.5 && py >= 7.5 && py <= 24.5)
                                    || point_in_left_triangle(px, py, 11.5, 24.5, 7.5, 24.5)
                            }
                            GlyphKind::Next => {
                                (px >= 21.5 && px <= 25.0 && py >= 7.5 && py <= 24.5)
                                    || point_in_right_triangle(px, py, 7.5, 20.5, 7.5, 24.5)
                            }
                        };
                        if inside {
                            hits += 1;
                        }
                    }
                }
                if hits > 0 {
                    let alpha = ((hits * 255) / 16) as u8;
                    let idx = ((y * SIZE + x) * 4) as usize;
                    // Premultiplied white BGRA
                    pixels[idx] = alpha;
                    pixels[idx + 1] = alpha;
                    pixels[idx + 2] = alpha;
                    pixels[idx + 3] = alpha;
                }
            }
        }

        let bmi = BITMAPINFOHEADER {
            bi_size: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
            bi_width: SIZE,
            bi_height: -SIZE, // top-down
            bi_planes: 1,
            bi_bit_count: 32,
            bi_compression: BI_RGB,
            bi_size_image: 0,
            bi_x_pels_per_meter: 0,
            bi_y_pels_per_meter: 0,
            bi_clr_used: 0,
            bi_clr_important: 0,
        };

        unsafe {
            let mut bits: *mut u8 = std::ptr::null_mut();
            let hbm_color = CreateDIBSection(0, &bmi, DIB_RGB_COLORS, &mut bits, 0, 0);
            if hbm_color == 0 || bits.is_null() {
                if hbm_color != 0 {
                    DeleteObject(hbm_color);
                }
                return 0;
            }
            std::ptr::copy_nonoverlapping(pixels.as_ptr(), bits, pixels.len());

            let mask_bytes = [0u8; (SIZE * SIZE / 8) as usize];
            let hbm_mask = CreateBitmap(SIZE, SIZE, 1, 1, mask_bytes.as_ptr());

            let info = ICONINFO {
                f_icon: 1,
                x_hotspot: 0,
                y_hotspot: 0,
                hbm_mask,
                hbm_color,
            };
            let hicon = CreateIconIndirect(&info);

            DeleteObject(hbm_color);
            if hbm_mask != 0 {
                DeleteObject(hbm_mask);
            }
            hicon
        }
    }

    struct TaskbarContext {
        taskbar: *mut ITaskbarList3Raw,
        hwnd: isize,
        buttons_added: bool,
        icon_prev: isize,
        icon_play: isize,
        icon_pause: isize,
        icon_next: isize,
        last_state: TaskbarMediaState,
    }

    impl TaskbarContext {
        fn new(hwnd: isize) -> Option<Self> {
            unsafe {
                let _ = CoInitializeEx(std::ptr::null(), COINIT_APARTMENTTHREADED);
                let mut ptr: *mut c_void = std::ptr::null_mut();
                let hr = CoCreateInstance(
                    &CLSID_TASKBAR_LIST,
                    std::ptr::null(),
                    CLSCTX_INPROC_SERVER,
                    &IID_ITASKBAR_LIST3,
                    &mut ptr,
                );
                if hr < 0 || ptr.is_null() {
                    return None;
                }
                let taskbar = ptr as *mut ITaskbarList3Raw;
                let init_hr = ((*(*taskbar).vtbl).hr_init)(ptr);
                if init_hr < 0 {
                    ((*(*taskbar).vtbl).release)(ptr);
                    return None;
                }

                Some(Self {
                    taskbar,
                    hwnd,
                    buttons_added: false,
                    icon_prev: build_icon(GlyphKind::Prev),
                    icon_play: build_icon(GlyphKind::Play),
                    icon_pause: build_icon(GlyphKind::Pause),
                    icon_next: build_icon(GlyphKind::Next),
                    last_state: TaskbarMediaState {
                        playback_state: TaskbarPlaybackState::None,
                        progress: 0.0,
                        has_media: false,
                        can_prev: false,
                        can_next: false,
                    },
                })
            }
        }

        fn build_buttons(&self, state: &TaskbarMediaState) -> [THUMBBUTTON; 3] {
            let is_playing = state.playback_state == TaskbarPlaybackState::Playing;
            [
                THUMBBUTTON {
                    dw_mask: THB_ICON | THB_TOOLTIP | THB_FLAGS,
                    i_id: BTN_PREV,
                    i_bitmap: 0,
                    h_icon: self.icon_prev,
                    sz_tip: copy_tip("Previous"),
                    dw_flags: if state.has_media && state.can_prev {
                        THBF_ENABLED
                    } else {
                        THBF_DISABLED
                    },
                },
                THUMBBUTTON {
                    dw_mask: THB_ICON | THB_TOOLTIP | THB_FLAGS,
                    i_id: BTN_PLAY_PAUSE,
                    i_bitmap: 0,
                    h_icon: if is_playing {
                        self.icon_pause
                    } else {
                        self.icon_play
                    },
                    sz_tip: copy_tip(if is_playing { "Pause" } else { "Play" }),
                    dw_flags: if state.has_media {
                        THBF_ENABLED
                    } else {
                        THBF_DISABLED
                    },
                },
                THUMBBUTTON {
                    dw_mask: THB_ICON | THB_TOOLTIP | THB_FLAGS,
                    i_id: BTN_NEXT,
                    i_bitmap: 0,
                    h_icon: self.icon_next,
                    sz_tip: copy_tip("Next"),
                    dw_flags: if state.has_media && state.can_next {
                        THBF_ENABLED
                    } else {
                        THBF_DISABLED
                    },
                },
            ]
        }

        fn ensure_buttons_added(&mut self) {
            if self.buttons_added {
                return;
            }
            let buttons = self.build_buttons(&self.last_state);
            let hr = unsafe {
                ((*(*self.taskbar).vtbl).thumb_bar_add_buttons)(
                    self.taskbar as *mut c_void,
                    self.hwnd,
                    buttons.len() as u32,
                    buttons.as_ptr(),
                )
            };
            if hr >= 0 {
                self.buttons_added = true;
            }
        }

        fn apply_state(&mut self, state: TaskbarMediaState) {
            self.last_state = state.clone();
            self.ensure_buttons_added();

            if self.buttons_added {
                let buttons = self.build_buttons(&state);
                unsafe {
                    ((*(*self.taskbar).vtbl).thumb_bar_update_buttons)(
                        self.taskbar as *mut c_void,
                        self.hwnd,
                        buttons.len() as u32,
                        buttons.as_ptr(),
                    );
                }
            }

            unsafe {
                let ptr = self.taskbar as *mut c_void;
                match state.playback_state {
                    TaskbarPlaybackState::None => {
                        ((*(*self.taskbar).vtbl).set_progress_state)(
                            ptr,
                            self.hwnd,
                            TBPF_NOPROGRESS,
                        );
                    }
                    TaskbarPlaybackState::Playing => {
                        let completed = (state.progress.clamp(0.0, 1.0) * 1000.0).round() as u64;
                        ((*(*self.taskbar).vtbl).set_progress_state)(ptr, self.hwnd, TBPF_NORMAL);
                        ((*(*self.taskbar).vtbl).set_progress_value)(
                            ptr,
                            self.hwnd,
                            completed,
                            1000,
                        );
                    }
                    TaskbarPlaybackState::Paused => {
                        let completed = (state.progress.clamp(0.0, 1.0) * 1000.0).round() as u64;
                        ((*(*self.taskbar).vtbl).set_progress_state)(ptr, self.hwnd, TBPF_PAUSED);
                        ((*(*self.taskbar).vtbl).set_progress_value)(
                            ptr,
                            self.hwnd,
                            completed,
                            1000,
                        );
                    }
                }
            }
        }

        fn on_taskbar_created(&mut self) {
            self.buttons_added = false;
            let state = self.last_state.clone();
            self.apply_state(state);
        }
    }

    impl Drop for TaskbarContext {
        fn drop(&mut self) {
            unsafe {
                if !self.taskbar.is_null() {
                    ((*(*self.taskbar).vtbl).release)(self.taskbar as *mut c_void);
                    self.taskbar = std::ptr::null_mut();
                }
                for icon in [
                    self.icon_prev,
                    self.icon_play,
                    self.icon_pause,
                    self.icon_next,
                ] {
                    if icon != 0 {
                        DestroyIcon(icon);
                    }
                }
            }
        }
    }

    unsafe extern "system" fn taskbar_wnd_proc(
        hwnd: isize,
        msg: u32,
        wparam: usize,
        lparam: isize,
    ) -> isize {
        let created_msg = TASKBAR_CREATED_MSG.load(Ordering::Relaxed);
        if created_msg != 0 && msg == created_msg {
            TASKBAR_CTX.with(|cell| {
                let mut borrow = cell.borrow_mut();
                if borrow.is_none() {
                    *borrow = TaskbarContext::new(hwnd);
                }
                if let Some(ctx) = borrow.as_mut() {
                    ctx.on_taskbar_created();
                }
            });
        } else if msg == WM_COMMAND {
            let hi = ((wparam >> 16) & 0xFFFF) as u16;
            let lo = (wparam & 0xFFFF) as u32;
            if hi == THBN_CLICKED {
                let action = match lo {
                    BTN_PREV => Some("prev"),
                    BTN_PLAY_PAUSE => Some("play-pause"),
                    BTN_NEXT => Some("next"),
                    _ => None,
                };
                if let Some(act) = action {
                    APP_HANDLE_TLS.with(|cell| {
                        if let Some(app) = cell.borrow().as_ref() {
                            let _ = app.emit("taskbar-media-action", act);
                        }
                    });
                    return 0;
                }
            }
        } else if msg == WM_HOTKEY {
            let handled = APP_HANDLE_TLS.with(|cell| {
                if let Some(app) = cell.borrow().as_ref() {
                    crate::windows_hotkeys::handle_wm_hotkey(app, wparam as i32)
                } else {
                    false
                }
            });
            if handled {
                return 0;
            }
        } else if msg == WM_DEVICECHANGE
            && (wparam == DBT_DEVICEARRIVAL
                || wparam == DBT_DEVICEREMOVECOMPLETE
                || wparam == DBT_DEVNODES_CHANGED)
        {
            APP_HANDLE_TLS.with(|cell| {
                if let Some(app) = cell.borrow().as_ref() {
                    crate::windows_drives::notify_device_change(app);
                }
            });
        } else if msg == WM_NCDESTROY {
            crate::windows_hotkeys::unregister_all_on_main_thread();
            TASKBAR_CTX.with(|cell| {
                *cell.borrow_mut() = None;
            });
        }

        let orig = ORIG_WNDPROC.load(Ordering::Relaxed);
        if orig != 0 {
            CallWindowProcW(orig, hwnd, msg, wparam, lparam)
        } else {
            0
        }
    }

    pub fn init(app: &AppHandle) {
        let Some(win) = app.get_webview_window("main") else {
            return;
        };
        let Ok(hwnd_raw) = win.hwnd() else {
            return;
        };
        let hwnd = hwnd_raw.0 as isize;
        if hwnd == 0 {
            return;
        }
        MAIN_HWND.store(hwnd, Ordering::Relaxed);

        let msg_name = to_wide_null("TaskbarButtonCreated");
        let msg_id = unsafe { RegisterWindowMessageW(msg_name.as_ptr()) };
        TASKBAR_CREATED_MSG.store(msg_id, Ordering::Relaxed);

        APP_HANDLE_TLS.with(|cell| {
            *cell.borrow_mut() = Some(app.clone());
        });

        unsafe {
            let prev = set_wnd_proc(hwnd, taskbar_wnd_proc as *const () as usize as isize);
            ORIG_WNDPROC.store(prev, Ordering::Relaxed);
        }

        TASKBAR_CTX.with(|cell| {
            let mut borrow = cell.borrow_mut();
            if borrow.is_none() {
                *borrow = TaskbarContext::new(hwnd);
            }
            if let Some(ctx) = borrow.as_mut() {
                ctx.ensure_buttons_added();
            }
        });
    }

    pub fn update_state(app: &AppHandle, state: TaskbarMediaState) {
        let _ = app.run_on_main_thread(move || {
            let hwnd = MAIN_HWND.load(Ordering::Relaxed);
            if hwnd == 0 {
                return;
            }
            TASKBAR_CTX.with(|cell| {
                let mut borrow = cell.borrow_mut();
                if borrow.is_none() {
                    *borrow = TaskbarContext::new(hwnd);
                }
                if let Some(ctx) = borrow.as_mut() {
                    ctx.apply_state(state);
                }
            });
        });
    }
}

#[cfg(not(target_os = "windows"))]
mod win {
    use super::*;
    pub fn init(_app: &AppHandle) {}
    pub fn update_state(_app: &AppHandle, _state: TaskbarMediaState) {}
}

pub fn init(app: &AppHandle) {
    win::init(app);
}

#[tauri::command]
pub fn update_taskbar_media_state(app: AppHandle, state: TaskbarMediaState) {
    crate::windows_tray::sync_tray_media_state(&app, &state);
    win::update_state(&app, state);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn deserializes_taskbar_media_state() {
        let json = r#"{"playback_state":"playing","progress":0.42,"has_media":true,"can_prev":true,"can_next":false}"#;
        let state: TaskbarMediaState = serde_json::from_str(json).unwrap();
        assert_eq!(state.playback_state, TaskbarPlaybackState::Playing);
        assert!((state.progress - 0.42).abs() < 1e-6);
        assert!(state.has_media);
        assert!(state.can_prev);
        assert!(!state.can_next);
    }
}
