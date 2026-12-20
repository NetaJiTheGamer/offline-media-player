#[cfg(target_os = "windows")]
mod imp {
    use std::ffi::c_void;
    use std::fs;
    use std::os::windows::ffi::OsStrExt;
    use std::path::Path;

    #[repr(C)]
    struct Guid {
        data1: u32,
        data2: u16,
        data3: u16,
        data4: [u8; 8],
    }

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct WinSize {
        cx: i32,
        cy: i32,
    }

    #[repr(C)]
    struct Bitmap {
        bm_type: i32,
        bm_width: i32,
        bm_height: i32,
        bm_width_bytes: i32,
        bm_planes: u16,
        bm_bits_pixel: u16,
        bm_bits: *mut c_void,
    }

    #[repr(C)]
    struct BitmapInfoHeader {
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
    struct ShellItemImageFactoryVtbl {
        query_interface: unsafe extern "system" fn(*mut c_void, *const Guid, *mut *mut c_void) -> i32,
        add_ref: unsafe extern "system" fn(*mut c_void) -> u32,
        release: unsafe extern "system" fn(*mut c_void) -> u32,
        get_image: unsafe extern "system" fn(*mut c_void, WinSize, u32, *mut isize) -> i32,
    }

    #[repr(C)]
    struct ShellItemImageFactory {
        lp_vtbl: *const ShellItemImageFactoryVtbl,
    }

    // BCC18B79-BA16-442F-80C4-8A59C30C463B
    const IID_ISHELL_ITEM_IMAGE_FACTORY: Guid = Guid {
        data1: 0xbcc18b79,
        data2: 0xba16,
        data3: 0x442f,
        data4: [0x80, 0xc4, 0x8a, 0x59, 0xc3, 0x0c, 0x46, 0x3b],
    };

    const COINIT_APARTMENTTHREADED: u32 = 0x2;
    const RPC_E_CHANGED_MODE: i32 = 0x80010106u32 as i32;
    const SIIGBF_BIGGERSIZEOK: u32 = 0x01;
    const SIIGBF_THUMBNAILONLY: u32 = 0x08;
    const DIB_RGB_COLORS: u32 = 0;

    #[link(name = "ole32")]
    extern "system" {
        fn CoInitializeEx(pv_reserved: *const c_void, dw_co_init: u32) -> i32;
        fn CoUninitialize();
    }

    #[link(name = "shell32")]
    extern "system" {
        fn SHCreateItemFromParsingName(
            psz_path: *const u16,
            pbc: *const c_void,
            riid: *const Guid,
            ppv: *mut *mut c_void,
        ) -> i32;
    }

    #[link(name = "gdi32")]
    extern "system" {
        fn CreateCompatibleDC(hdc: isize) -> isize;
        fn DeleteDC(hdc: isize) -> i32;
        fn DeleteObject(ho: isize) -> i32;
        fn GetObjectW(h: isize, c: i32, pv: *mut c_void) -> i32;
        fn GetDIBits(
            hdc: isize,
            hbm: isize,
            start: u32,
            c_lines: u32,
            lpv_bits: *mut c_void,
            lpbmi: *mut BitmapInfoHeader,
            usage: u32,
        ) -> i32;
    }

    pub fn extract_to_bmp(media_path: &Path, out_bmp: &Path, width: i32, height: i32) -> Result<(), String> {
        if !media_path.exists() {
            return Err("Media file does not exist".to_string());
        }

        let wide_path: Vec<u16> = media_path
            .as_os_str()
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();

        let co_hr = unsafe { CoInitializeEx(std::ptr::null(), COINIT_APARTMENTTHREADED) };
        if co_hr == RPC_E_CHANGED_MODE {
            // Tokio blocking threads may already be MTA; run Shell thumbnail COM extraction on a clean STA thread.
            let media_owned = media_path.to_path_buf();
            let out_owned = out_bmp.to_path_buf();
            return std::thread::spawn(move || extract_to_bmp(&media_owned, &out_owned, width, height))
                .join()
                .map_err(|_| "Shell thumbnail worker thread panicked".to_string())?;
        }
        let should_uninit = co_hr == 0 || co_hr == 1;

        let result = (|| -> Result<(), String> {
            let mut raw_factory: *mut c_void = std::ptr::null_mut();
            let hr = unsafe {
                SHCreateItemFromParsingName(
                    wide_path.as_ptr(),
                    std::ptr::null(),
                    &IID_ISHELL_ITEM_IMAGE_FACTORY,
                    &mut raw_factory,
                )
            };
            if hr < 0 || raw_factory.is_null() {
                return Err(format!("SHCreateItemFromParsingName failed (0x{:08x})", hr as u32));
            }

            let factory = raw_factory as *const ShellItemImageFactory;
            let mut hbitmap: isize = 0;

            let mut get_res = unsafe {
                ((*(*factory).lp_vtbl).get_image)(
                    raw_factory,
                    WinSize { cx: width, cy: height },
                    SIIGBF_THUMBNAILONLY | SIIGBF_BIGGERSIZEOK,
                    &mut hbitmap,
                )
            };

            if get_res < 0 || hbitmap == 0 {
                get_res = unsafe {
                    ((*(*factory).lp_vtbl).get_image)(
                        raw_factory,
                        WinSize { cx: width, cy: height },
                        SIIGBF_THUMBNAILONLY,
                        &mut hbitmap,
                    )
                };
            }

            unsafe {
                ((*(*factory).lp_vtbl).release)(raw_factory);
            }

            if get_res < 0 || hbitmap == 0 {
                return Err(format!("IShellItemImageFactory::GetImage failed (0x{:08x})", get_res as u32));
            }

            let bmp_res = save_hbitmap_as_bmp(hbitmap, out_bmp);
            unsafe {
                DeleteObject(hbitmap);
            }
            bmp_res
        })();

        if should_uninit {
            unsafe {
                CoUninitialize();
            }
        }

        result
    }

    fn save_hbitmap_as_bmp(hbitmap: isize, out_bmp: &Path) -> Result<(), String> {
        let mut bm = Bitmap {
            bm_type: 0,
            bm_width: 0,
            bm_height: 0,
            bm_width_bytes: 0,
            bm_planes: 0,
            bm_bits_pixel: 0,
            bm_bits: std::ptr::null_mut(),
        };

        let obj_bytes = unsafe {
            GetObjectW(
                hbitmap,
                std::mem::size_of::<Bitmap>() as i32,
                &mut bm as *mut Bitmap as *mut c_void,
            )
        };
        if obj_bytes == 0 || bm.bm_width <= 0 || bm.bm_height <= 0 {
            return Err("Invalid HBITMAP dimensions".to_string());
        }

        let w = bm.bm_width;
        let h = bm.bm_height;
        let pixel_bytes_len = (w as usize) * (h as usize) * 4;
        let mut pixels = vec![0u8; pixel_bytes_len];

        let mut bmi = BitmapInfoHeader {
            bi_size: std::mem::size_of::<BitmapInfoHeader>() as u32,
            bi_width: w,
            bi_height: h,
            bi_planes: 1,
            bi_bit_count: 32,
            bi_compression: 0,
            bi_size_image: pixel_bytes_len as u32,
            bi_x_pels_per_meter: 0,
            bi_y_pels_per_meter: 0,
            bi_clr_used: 0,
            bi_clr_important: 0,
        };

        let hdc = unsafe { CreateCompatibleDC(0) };
        if hdc == 0 {
            return Err("CreateCompatibleDC failed".to_string());
        }

        let lines = unsafe {
            GetDIBits(
                hdc,
                hbitmap,
                0,
                h as u32,
                pixels.as_mut_ptr() as *mut c_void,
                &mut bmi,
                DIB_RGB_COLORS,
            )
        };
        unsafe {
            DeleteDC(hdc);
        }

        if lines == 0 {
            return Err("GetDIBits failed".to_string());
        }

        let file_bytes = encode_bgr24_bmp_bytes(w, h, &pixels);
        fs::write(out_bmp, file_bytes).map_err(|e| format!("Failed writing thumbnail BMP: {}", e))
    }

    pub(crate) fn encode_bgr24_bmp_bytes(width: i32, height: i32, bgra_pixels: &[u8]) -> Vec<u8> {
        let w = width.max(1) as usize;
        let h = height.max(1) as usize;
        let row_stride = (w * 3 + 3) & !3;
        let data_size = (row_stride * h) as u32;
        let file_size = 54u32.saturating_add(data_size);
        let mut out = Vec::with_capacity(file_size as usize);

        // BITMAPFILEHEADER (14 bytes)
        out.extend_from_slice(b"BM");
        out.extend_from_slice(&file_size.to_le_bytes());
        out.extend_from_slice(&0u16.to_le_bytes());
        out.extend_from_slice(&0u16.to_le_bytes());
        out.extend_from_slice(&54u32.to_le_bytes());

        // BITMAPINFOHEADER (40 bytes) — 24-bit BGR avoids WebView2 32-bit BMP alpha=0 transparency bugs
        out.extend_from_slice(&40u32.to_le_bytes());
        out.extend_from_slice(&width.to_le_bytes());
        out.extend_from_slice(&height.to_le_bytes());
        out.extend_from_slice(&1u16.to_le_bytes());
        out.extend_from_slice(&24u16.to_le_bytes());
        out.extend_from_slice(&0u32.to_le_bytes());
        out.extend_from_slice(&data_size.to_le_bytes());
        out.extend_from_slice(&0i32.to_le_bytes());
        out.extend_from_slice(&0i32.to_le_bytes());
        out.extend_from_slice(&0u32.to_le_bytes());
        out.extend_from_slice(&0u32.to_le_bytes());

        let pad = row_stride - w * 3;
        for row in 0..h {
            let row_start = row * w * 4;
            for col in 0..w {
                let idx = row_start + col * 4;
                if idx + 2 < bgra_pixels.len() {
                    out.push(bgra_pixels[idx]);
                    out.push(bgra_pixels[idx + 1]);
                    out.push(bgra_pixels[idx + 2]);
                } else {
                    out.extend_from_slice(&[0, 0, 0]);
                }
            }
            for _ in 0..pad {
                out.push(0);
            }
        }
        out
    }

    #[cfg(test)]
    pub(crate) fn encode_bmp_bytes(width: i32, height: i32, bgra_pixels: &[u8]) -> Vec<u8> {
        let data_size = bgra_pixels.len() as u32;
        let file_size = 54u32.saturating_add(data_size);
        let mut out = Vec::with_capacity(file_size as usize);

        // BITMAPFILEHEADER (14 bytes)
        out.extend_from_slice(b"BM");
        out.extend_from_slice(&file_size.to_le_bytes());
        out.extend_from_slice(&0u16.to_le_bytes());
        out.extend_from_slice(&0u16.to_le_bytes());
        out.extend_from_slice(&54u32.to_le_bytes());

        // BITMAPINFOHEADER (40 bytes)
        out.extend_from_slice(&40u32.to_le_bytes());
        out.extend_from_slice(&width.to_le_bytes());
        out.extend_from_slice(&height.to_le_bytes());
        out.extend_from_slice(&1u16.to_le_bytes());
        out.extend_from_slice(&32u16.to_le_bytes());
        out.extend_from_slice(&0u32.to_le_bytes());
        out.extend_from_slice(&data_size.to_le_bytes());
        out.extend_from_slice(&0i32.to_le_bytes());
        out.extend_from_slice(&0i32.to_le_bytes());
        out.extend_from_slice(&0u32.to_le_bytes());
        out.extend_from_slice(&0u32.to_le_bytes());

        out.extend_from_slice(bgra_pixels);
        out
    }
}

pub fn extract_windows_thumbnail(media_path: &std::path::Path, out_bmp: &std::path::Path, width: i32, height: i32) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        imp::extract_to_bmp(media_path, out_bmp, width, height)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (media_path, out_bmp, width, height);
        Err("Windows Shell thumbnail extraction is only supported on Windows".to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(target_os = "windows")]
    #[test]
    fn encodes_valid_bmp_header() {
        let pixels = vec![0xFFu8; 2 * 2 * 4];
        let bmp = imp::encode_bmp_bytes(2, 2, &pixels);
        assert_eq!(&bmp[0..2], b"BM");
        assert_eq!(bmp.len(), 54 + 16);
        assert_eq!(u32::from_le_bytes([bmp[10], bmp[11], bmp[12], bmp[13]]), 54);

        let bmp24 = imp::encode_bgr24_bmp_bytes(3, 2, &vec![0xAAu8; 3 * 2 * 4]);
        assert_eq!(&bmp24[0..2], b"BM");
        // row width 3 * 3 = 9 bytes padded to 12 bytes * 2 rows = 24 bytes
        assert_eq!(bmp24.len(), 54 + 24);
    }

    #[test]
    fn rejects_nonexistent_media_file() {
        let res = extract_windows_thumbnail(
            std::path::Path::new(r"Z:\definitely_missing_vmp_test_file.mp4"),
            std::path::Path::new("unused.bmp"),
            360,
            202,
        );
        assert!(res.is_err());
    }
}
