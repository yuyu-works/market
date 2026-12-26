//! Recover straight BGRA from the same cursor drawn over black and white.
//! XOR cannot be represented by a transparent PNG. Give it a contrasting outline.

fn composite(width: usize, dark: &[[u8; 4]], light: &[[u8; 4]], mono: bool) -> Vec<[u8; 4]> {
    let mut pixels = vec![[0; 4]; dark.len()];
    let mut outline = Vec::new();
    for (i, (black, white)) in dark.iter().zip(light).enumerate() {
        let inverted = (0..3).any(|c| black[c] > white[c]);
        let alpha = 255 - white[0].saturating_sub(black[0]);
        if inverted || (mono && alpha > 0) {
            pixels[i] = [0, 0, 0, 255];
            outline.push(i);
        } else if alpha > 0 {
            for c in 0..3 {
                pixels[i][c] =
                    ((black[c] as u32 * 255 + alpha as u32 / 2) / alpha as u32).min(255) as u8;
            }
            pixels[i][3] = alpha;
        }
    }
    let height = pixels.len() / width;
    for index in outline {
        let (x, y) = (index % width, index / width);
        for row in y.saturating_sub(1)..=(y + 1).min(height - 1) {
            for col in x.saturating_sub(1)..=(x + 1).min(width - 1) {
                let pixel = &mut pixels[row * width + col];
                if pixel[3] == 0 {
                    *pixel = [255; 4];
                }
            }
        }
    }
    pixels
}

#[cfg(target_os = "windows")]
pub mod native {
    use super::composite;
    use crate::cursor::CursorImage;
    use std::mem::size_of;
    use std::ptr;
    use std::sync::Arc;
    use windows::Win32::Foundation::POINT;
    use windows::Win32::Graphics::Gdi::{
        CreateCompatibleDC, CreateDIBSection, DeleteDC, DeleteObject, GdiFlush, GetObjectW,
        MonitorFromPoint, SelectObject, BITMAP, BITMAPINFO, BITMAPINFOHEADER, BI_RGB,
        DIB_RGB_COLORS, MONITOR_DEFAULTTONEAREST,
    };
    use windows::Win32::Graphics::Imaging::{
        CLSID_WICImagingFactory, GUID_ContainerFormatPng, GUID_WICPixelFormat32bppBGRA,
        IWICImagingFactory, WICBitmapEncoderNoCache,
    };
    use windows::Win32::System::Com::{
        CoCreateInstance, StructuredStorage::CreateStreamOnHGlobal, CLSCTX_INPROC_SERVER,
        STREAM_SEEK_END, STREAM_SEEK_SET,
    };
    use windows::Win32::UI::HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI};
    use windows::Win32::UI::WindowsAndMessaging::{
        DrawIconEx, GetIconInfo, DI_NORMAL, HCURSOR, ICONINFO,
    };

    pub fn dpi_at(pos: POINT) -> u32 {
        let (mut dpi, mut dpi_y) = (96, 96);
        unsafe {
            let monitor = MonitorFromPoint(pos, MONITOR_DEFAULTTONEAREST);
            let _ = GetDpiForMonitor(monitor, MDT_EFFECTIVE_DPI, &mut dpi, &mut dpi_y);
        }
        dpi
    }

    pub fn image(cursor: HCURSOR, dpi: u32) -> Option<Arc<CursorImage>> {
        let mut icon = ICONINFO::default();
        let mut bitmap = BITMAP::default();
        unsafe {
            GetIconInfo(cursor, &mut icon).ok()?;
            // Only the bitmaps returned by GetIconInfo belong to us.
            let fetched = GetObjectW(
                icon.hbmMask,
                size_of::<BITMAP>() as i32,
                Some(ptr::from_mut(&mut bitmap).cast()),
            );
            let _ = DeleteObject(icon.hbmMask);
            if !icon.hbmColor.is_invalid() {
                let _ = DeleteObject(icon.hbmColor);
            }
            if fetched == 0 {
                return None;
            }
        }
        let mono = icon.hbmColor.is_invalid();
        // The monochrome mask stacks its AND and XOR planes vertically.
        let height = bitmap.bmHeight / if mono { 2 } else { 1 };
        let width = bitmap.bmWidth;
        if width <= 0
            || height <= 0
            || icon.xHotspot >= width as u32
            || icon.yHotspot >= height as u32
        {
            return None;
        }
        let points = |px: i32| (f64::from(px) * 96.0 / f64::from(dpi.max(1))).round() as u32;
        let (w, h) = (points(width), points(height));
        if !(1..=128).contains(&w) || !(1..=128).contains(&h) {
            return None;
        }
        let x = points(icon.xHotspot as i32).min(w - 1) as u8;
        let y = points(icon.yHotspot as i32).min(h - 1) as u8;
        let scale = if dpi > 96 { 2 } else { 1 };
        for factor in (1..=scale).rev() {
            let (pw, ph) = (w * factor, h * factor);
            if let Some(png) = draw(cursor, pw, ph, mono).and_then(|p| encode(pw, ph, &p)) {
                if let Some(image) = CursorImage::from_png(w as u8, h as u8, x, y, &png) {
                    return Some(image);
                }
            }
        }
        None
    }

    fn draw(cursor: HCURSOR, width: u32, height: u32, mono: bool) -> Option<Vec<[u8; 4]>> {
        let (w, h) = (width as i32, height as i32);
        let info = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: w,
                biHeight: -2 * h,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };
        let count = (width * height) as usize;
        unsafe {
            let dc = CreateCompatibleDC(None);
            if dc.is_invalid() {
                return None;
            }
            let mut bits = ptr::null_mut();
            let Ok(dib) = CreateDIBSection(dc, &info, DIB_RGB_COLORS, &mut bits, None, 0) else {
                let _ = DeleteDC(dc);
                return None;
            };
            let old = SelectObject(dc, dib);
            let result = (|| {
                if old.is_invalid() || bits.is_null() {
                    return None;
                }
                let data = bits.cast::<[u8; 4]>();
                ptr::write_bytes(data, 0, count);
                ptr::write_bytes(data.add(count), 255, count);
                DrawIconEx(dc, 0, 0, cursor, w, h, 0, None, DI_NORMAL).ok()?;
                DrawIconEx(dc, 0, h, cursor, w, h, 0, None, DI_NORMAL).ok()?;
                if !GdiFlush().as_bool() {
                    return None;
                }
                let (dark, light) = std::slice::from_raw_parts(data, count * 2).split_at(count);
                Some(composite(width as usize, dark, light, mono))
            })();
            let _ = SelectObject(dc, old);
            let _ = DeleteObject(dib);
            let _ = DeleteDC(dc);
            result
        }
    }

    fn encode(w: u32, h: u32, pixels: &[[u8; 4]]) -> Option<Vec<u8>> {
        unsafe {
            let factory: IWICImagingFactory =
                CoCreateInstance(&CLSID_WICImagingFactory, None, CLSCTX_INPROC_SERVER).ok()?;
            let stream = CreateStreamOnHGlobal(None, true).ok()?;
            let encoder = factory
                .CreateEncoder(&GUID_ContainerFormatPng, ptr::null())
                .ok()?;
            encoder.Initialize(&stream, WICBitmapEncoderNoCache).ok()?;
            let mut frame = None;
            encoder.CreateNewFrame(&mut frame, ptr::null_mut()).ok()?;
            let frame = frame?;
            frame.Initialize(None).ok()?;
            frame.SetSize(w, h).ok()?;
            let mut format = GUID_WICPixelFormat32bppBGRA;
            frame.SetPixelFormat(&mut format).ok()?;
            if format != GUID_WICPixelFormat32bppBGRA {
                return None;
            }
            frame.WritePixels(h, w * 4, pixels.as_flattened()).ok()?;
            frame.Commit().ok()?;
            encoder.Commit().ok()?;
            let mut len = 0;
            stream.Seek(0, STREAM_SEEK_END, Some(&mut len)).ok()?;
            stream.Seek(0, STREAM_SEEK_SET, None).ok()?;
            let mut bytes = vec![0; len as usize];
            let mut read = 0;
            stream
                .Read(bytes.as_mut_ptr().cast(), len as u32, Some(&mut read))
                .ok()
                .ok()?;
            (read as u64 == len).then_some(bytes)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const BLACK: [u8; 4] = [0, 0, 0, 255];
    const WHITE: [u8; 4] = [255; 4];

    #[test]
    fn monochrome_and_xor_cursors_keep_transparency_and_a_white_edge() {
        for (mono, black, white) in [
            (true, BLACK, BLACK),
            (true, WHITE, WHITE),
            (true, WHITE, BLACK),
            (false, WHITE, BLACK),
        ] {
            let mut dark = [BLACK; 25];
            let mut light = [WHITE; 25];
            dark[12] = black;
            light[12] = white;
            let pixels = composite(5, &dark, &light, mono);
            assert_eq!(pixels[12], BLACK);
            assert_eq!(pixels[11], WHITE);
            assert_eq!(pixels[7], WHITE);
            assert_eq!(pixels[0], [0; 4]);
        }
    }

    #[test]
    fn color_cursor_recovers_straight_alpha() {
        let rgba = composite(
            2,
            &[[0, 0, 128, 255], BLACK],
            &[[127, 127, 255, 255], WHITE],
            false,
        );
        assert_eq!(rgba, [[0, 0, 255, 128], [0; 4]]);
    }
}
