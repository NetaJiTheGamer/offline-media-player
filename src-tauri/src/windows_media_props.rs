#[derive(Default, Debug, Clone)]
pub struct NativeMediaProps {
    pub container_format: Option<String>,
    pub duration_sec: Option<f64>,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub frame_rate: Option<String>,
    pub video_bitrate_bps: Option<u64>,
    pub video_codec: Option<String>,
    pub audio_bitrate_bps: Option<u64>,
    pub sample_rate_hz: Option<u32>,
    pub channels: Option<u32>,
    pub audio_codec: Option<String>,
}

#[cfg(target_os = "windows")]
mod imp {
    use super::NativeMediaProps;
    use std::ffi::c_void;
    use std::os::windows::ffi::OsStrExt;
    use std::path::Path;

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct Guid {
        data1: u32,
        data2: u16,
        data3: u16,
        data4: [u8; 8],
    }

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct PropertyKey {
        fmtid: Guid,
        pid: u32,
    }

    #[repr(C)]
    struct PropVariant {
        vt: u16,
        reserved1: u16,
        reserved2: u16,
        reserved3: u16,
        data: [u64; 2],
    }

    #[repr(C)]
    struct PropertyStoreVtbl {
        query_interface: unsafe extern "system" fn(*mut c_void, *const Guid, *mut *mut c_void) -> i32,
        add_ref: unsafe extern "system" fn(*mut c_void) -> u32,
        release: unsafe extern "system" fn(*mut c_void) -> u32,
        get_count: unsafe extern "system" fn(*mut c_void, *mut u32) -> i32,
        get_at: unsafe extern "system" fn(*mut c_void, u32, *mut PropertyKey) -> i32,
        get_value: unsafe extern "system" fn(*mut c_void, *const PropertyKey, *mut PropVariant) -> i32,
    }

    #[repr(C)]
    struct PropertyStore {
        lp_vtbl: *const PropertyStoreVtbl,
    }

    // IID_IPropertyStore: 886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99
    const IID_IPROPERTY_STORE: Guid = Guid {
        data1: 0x886d8eeb,
        data2: 0x8cf2,
        data3: 0x4446,
        data4: [0x8d, 0x02, 0xcd, 0xba, 0x1d, 0xbd, 0xcf, 0x99],
    };

    const COINIT_APARTMENTTHREADED: u32 = 0x2;
    const GPS_DEFAULT: u32 = 0x0;

    #[link(name = "ole32")]
    extern "system" {
        fn CoInitializeEx(pv_reserved: *const c_void, dw_co_init: u32) -> i32;
        fn CoUninitialize();
        fn CoTaskMemFree(pv: *mut c_void);
        fn PropVariantClear(pvar: *mut PropVariant) -> i32;
    }

    #[link(name = "shell32")]
    extern "system" {
        fn SHGetPropertyStoreFromParsingName(
            psz_path: *const u16,
            pbc: *const c_void,
            flags: u32,
            riid: *const Guid,
            ppv: *mut *mut c_void,
        ) -> i32;
    }

    #[link(name = "propsys")]
    extern "system" {
        fn PSGetPropertyKeyFromName(psz_name: *const u16, ppropkey: *mut PropertyKey) -> i32;
        fn PropVariantToUInt64(propvar_in: *const PropVariant, pull_ret: *mut u64) -> i32;
        fn PropVariantToStringAlloc(propvar_in: *const PropVariant, ppsz_out: *mut *mut u16) -> i32;
    }

    fn to_wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    unsafe fn read_prop_u64(store: *mut c_void, canonical_name: &str) -> Option<u64> {
        let name_w = to_wide(canonical_name);
        let mut pkey = PropertyKey {
            fmtid: Guid { data1: 0, data2: 0, data3: 0, data4: [0; 8] },
            pid: 0,
        };
        if PSGetPropertyKeyFromName(name_w.as_ptr(), &mut pkey) < 0 {
            return None;
        }
        let mut pv = PropVariant { vt: 0, reserved1: 0, reserved2: 0, reserved3: 0, data: [0, 0] };
        let ps = store as *const PropertyStore;
        if ((*(*ps).lp_vtbl).get_value)(store, &pkey, &mut pv) < 0 || pv.vt == 0 {
            let _ = PropVariantClear(&mut pv);
            return None;
        }
        let mut out_val = 0u64;
        let conv = PropVariantToUInt64(&pv, &mut out_val);
        let _ = PropVariantClear(&mut pv);
        if conv >= 0 { Some(out_val) } else { None }
    }

    unsafe fn read_prop_string(store: *mut c_void, canonical_name: &str) -> Option<String> {
        let name_w = to_wide(canonical_name);
        let mut pkey = PropertyKey {
            fmtid: Guid { data1: 0, data2: 0, data3: 0, data4: [0; 8] },
            pid: 0,
        };
        if PSGetPropertyKeyFromName(name_w.as_ptr(), &mut pkey) < 0 {
            return None;
        }
        let mut pv = PropVariant { vt: 0, reserved1: 0, reserved2: 0, reserved3: 0, data: [0, 0] };
        let ps = store as *const PropertyStore;
        if ((*(*ps).lp_vtbl).get_value)(store, &pkey, &mut pv) < 0 || pv.vt == 0 {
            let _ = PropVariantClear(&mut pv);
            return None;
        }
        let mut psz_out: *mut u16 = std::ptr::null_mut();
        let conv = PropVariantToStringAlloc(&pv, &mut psz_out);
        let _ = PropVariantClear(&mut pv);
        if conv < 0 || psz_out.is_null() {
            return None;
        }
        let mut len = 0usize;
        while *psz_out.add(len) != 0 {
            len += 1;
        }
        let slice = std::slice::from_raw_parts(psz_out, len);
        let text = String::from_utf16_lossy(slice).trim().to_string();
        CoTaskMemFree(psz_out as *mut c_void);
        if text.is_empty() { None } else { Some(text) }
    }

    pub fn read_native_props(path: &Path) -> NativeMediaProps {
        let mut props = NativeMediaProps::default();
        if !path.exists() {
            return props;
        }

        let wide_path: Vec<u16> = path
            .as_os_str()
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();

        let co_hr = unsafe { CoInitializeEx(std::ptr::null(), COINIT_APARTMENTTHREADED) };
        let should_uninit = co_hr == 0 || co_hr == 1;

        let mut raw_store: *mut c_void = std::ptr::null_mut();
        let hr = unsafe {
            SHGetPropertyStoreFromParsingName(
                wide_path.as_ptr(),
                std::ptr::null(),
                GPS_DEFAULT,
                &IID_IPROPERTY_STORE,
                &mut raw_store,
            )
        };

        if hr >= 0 && !raw_store.is_null() {
            unsafe {
                props.container_format = read_prop_string(raw_store, "System.ItemTypeText");
                props.duration_sec = read_prop_u64(raw_store, "System.Media.Duration")
                    .filter(|&d| d > 0)
                    .map(|d| (d as f64) / 10_000_000.0);
                props.width = read_prop_u64(raw_store, "System.Video.FrameWidth")
                    .filter(|&v| v > 0)
                    .map(|v| v as u32);
                props.height = read_prop_u64(raw_store, "System.Video.FrameHeight")
                    .filter(|&v| v > 0)
                    .map(|v| v as u32);
                props.frame_rate = read_prop_u64(raw_store, "System.Video.FrameRate")
                    .filter(|&r| r > 0)
                    .map(|r| {
                        let fps = (r as f64) / 1000.0;
                        if (fps - fps.round()).abs() < 0.01 {
                            format!("{:.0} fps", fps.round())
                        } else {
                            format!("{:.2} fps", fps)
                        }
                    });
                props.video_bitrate_bps = read_prop_u64(raw_store, "System.Video.EncodingBitrate")
                    .filter(|&v| v > 0);
                props.video_codec = read_prop_string(raw_store, "System.Video.Compression");
                props.audio_bitrate_bps = read_prop_u64(raw_store, "System.Audio.EncodingBitrate")
                    .filter(|&v| v > 0);
                props.sample_rate_hz = read_prop_u64(raw_store, "System.Audio.SampleRate")
                    .filter(|&v| v > 0)
                    .map(|v| v as u32);
                props.channels = read_prop_u64(raw_store, "System.Audio.ChannelCount")
                    .filter(|&v| v > 0)
                    .map(|v| v as u32);
                props.audio_codec = read_prop_string(raw_store, "System.Audio.Compression")
                    .or_else(|| read_prop_string(raw_store, "System.Audio.Format"));

                let ps = raw_store as *const PropertyStore;
                ((*(*ps).lp_vtbl).release)(raw_store);
            }
        }

        if should_uninit {
            unsafe { CoUninitialize(); }
        }

        props
    }
}

pub fn probe_native_media_props(path: &std::path::Path) -> NativeMediaProps {
    #[cfg(target_os = "windows")]
    {
        imp::read_native_props(path)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = path;
        NativeMediaProps::default()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn missing_file_returns_empty_props_without_panic() {
        let props = probe_native_media_props(std::path::Path::new(r"Z:\nonexistent_vmp_media_probe_test.mp4"));
        assert!(props.width.is_none());
        assert!(props.duration_sec.is_none());
    }
}
