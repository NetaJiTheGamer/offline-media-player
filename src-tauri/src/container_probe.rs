use crate::{AudioTrack, ChapterInfo, SubtitleTrack, VideoMetadata};
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;

const MAX_METADATA_BOX_BYTES: u64 = 16 * 1024 * 1024;

fn read_exact_or_eof(file: &mut File, buf: &mut [u8]) -> bool {
    file.read_exact(buf).is_ok()
}

fn read_be_u16(b: &[u8]) -> u16 {
    u16::from_be_bytes([b[0], b[1]])
}

fn read_be_u32(b: &[u8]) -> u32 {
    u32::from_be_bytes([b[0], b[1], b[2], b[3]])
}

fn read_be_u64(b: &[u8]) -> u64 {
    u64::from_be_bytes([b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7]])
}

fn read_be_uint_slice(b: &[u8]) -> u64 {
    let mut v = 0u64;
    for &byte in b.iter().take(8) {
        v = (v << 8) | (byte as u64);
    }
    v
}

fn read_ebml_id(buf: &[u8], pos: &mut usize) -> Option<u32> {
    if *pos >= buf.len() {
        return None;
    }
    let first = buf[*pos];
    if first == 0 {
        return None;
    }
    let len = first.leading_zeros() as usize + 1;
    if len > 4 || *pos + len > buf.len() {
        return None;
    }
    let mut val = 0u32;
    for i in 0..len {
        val = (val << 8) | (buf[*pos + i] as u32);
    }
    *pos += len;
    Some(val)
}

fn read_ebml_size(buf: &[u8], pos: &mut usize) -> Option<(u64, bool)> {
    if *pos >= buf.len() {
        return None;
    }
    let first = buf[*pos];
    if first == 0 {
        return None;
    }
    let len = first.leading_zeros() as usize + 1;
    if len > 8 || *pos + len > buf.len() {
        return None;
    }
    let mask = if len == 8 { 0u8 } else { (1u8 << (8 - len)) - 1 };
    let mut val = (first & mask) as u64;
    let mut all_ones = (first & mask) == mask;
    for i in 1..len {
        let byte = buf[*pos + i];
        if byte != 0xFF {
            all_ones = false;
        }
        val = (val << 8) | (byte as u64);
    }
    *pos += len;
    Some((val, all_ones))
}

fn read_ebml_id_from_file(file: &mut File) -> Option<(u32, u64)> {
    let mut first_buf = [0u8; 1];
    if !read_exact_or_eof(file, &mut first_buf) {
        return None;
    }
    let first = first_buf[0];
    if first == 0 {
        return None;
    }
    let id_len = first.leading_zeros() as usize + 1;
    if id_len > 4 {
        return None;
    }
    let mut id_bytes = [0u8; 4];
    id_bytes[0] = first;
    if id_len > 1 && !read_exact_or_eof(file, &mut id_bytes[1..id_len]) {
        return None;
    }
    let mut id = 0u32;
    for i in 0..id_len {
        id = (id << 8) | (id_bytes[i] as u32);
    }

    let mut sz_first = [0u8; 1];
    if !read_exact_or_eof(file, &mut sz_first) {
        return None;
    }
    if sz_first[0] == 0 {
        return None;
    }
    let sz_len = sz_first[0].leading_zeros() as usize + 1;
    if sz_len > 8 {
        return None;
    }
    let mask = if sz_len == 8 { 0u8 } else { (1u8 << (8 - sz_len)) - 1 };
    let mut sz = (sz_first[0] & mask) as u64;
    let mut all_ones = (sz_first[0] & mask) == mask;
    if sz_len > 1 {
        let mut rest = [0u8; 7];
        if !read_exact_or_eof(file, &mut rest[..sz_len - 1]) {
            return None;
        }
        for &b in &rest[..sz_len - 1] {
            if b != 0xFF {
                all_ones = false;
            }
            sz = (sz << 8) | (b as u64);
        }
    }
    if all_ones {
        return Some((id, u64::MAX));
    }
    Some((id, sz))
}

fn is_bitmap_sub_codec(codec_lower: &str) -> bool {
    matches!(
        codec_lower,
        "hdmv_pgs_subtitle" | "dvd_subtitle" | "dvb_subtitle" | "s_hdmv/pgs" | "s_vobsub" | "s_dvbsub"
    )
}

fn probe_mkv_file(path: &Path) -> Option<VideoMetadata> {
    let mut file = File::open(path).ok()?;
    let file_len = file.metadata().ok()?.len();
    let mut magic = [0u8; 4];
    if !read_exact_or_eof(&mut file, &mut magic) || magic != [0x1A, 0x45, 0xDF, 0xA3] {
        return None;
    }
    let _ = file.seek(SeekFrom::Start(0));

    let mut duration = 0.0f64;
    let mut timecode_scale = 1_000_000u64;
    let mut video_codec = String::new();
    let mut audio_tracks = Vec::new();
    let mut subtitles = Vec::new();
    let mut chapters = Vec::new();

    // Top-level scan: EBML header + Segment
    let mut found_segment = false;
    while file.stream_position().unwrap_or(file_len) < file_len {
        let Some((id, size)) = read_ebml_id_from_file(&mut file) else {
            break;
        };
        if id == 0x1853_8067 {
            found_segment = true;
            let seg_end = if size == u64::MAX {
                file_len
            } else {
                file.stream_position().unwrap_or(0).saturating_add(size).min(file_len)
            };
            let mut cluster_seen_count = 0u32;
            while file.stream_position().unwrap_or(seg_end) < seg_end {
                let Some((el_id, el_size)) = read_ebml_id_from_file(&mut file) else {
                    break;
                };
                if el_size == u64::MAX {
                    break;
                }
                let el_start = file.stream_position().unwrap_or(seg_end);
                // Info (0x1549A966), Tracks (0x1654AE6B), Chapters (0x1043A770)
                if matches!(el_id, 0x1549_A966 | 0x1654_AE6B | 0x1043_A770)
                    && el_size <= MAX_METADATA_BOX_BYTES
                {
                    let mut data = vec![0u8; el_size as usize];
                    if file.read_exact(&mut data).is_ok() {
                        match el_id {
                            0x1549_A966 => parse_mkv_info(&data, &mut timecode_scale, &mut duration),
                            0x1654_AE6B => parse_mkv_tracks(
                                &data,
                                &mut video_codec,
                                &mut audio_tracks,
                                &mut subtitles,
                            ),
                            0x1043_A770 => parse_mkv_chapters(&data, &mut chapters),
                            _ => {}
                        }
                    }
                } else {
                    if el_id == 0x1F43_B675 {
                        cluster_seen_count += 1;
                        // Clusters can be huge; once we have Info + Tracks + Chapters stop scanning
                        if !audio_tracks.is_empty() && !chapters.is_empty() && cluster_seen_count > 1 {
                            break;
                        }
                        if cluster_seen_count > 512 {
                            break;
                        }
                    }
                    let next_pos = el_start.saturating_add(el_size);
                    if next_pos > seg_end || file.seek(SeekFrom::Start(next_pos)).is_err() {
                        break;
                    }
                }
            }
            break;
        } else {
            if size == u64::MAX {
                break;
            }
            let cur = file.stream_position().unwrap_or(file_len);
            if file.seek(SeekFrom::Start(cur.saturating_add(size))).is_err() {
                break;
            }
        }
    }

    if !found_segment {
        return None;
    }

    if duration > 0.0 {
        duration = duration * (timecode_scale as f64) / 1_000_000_000.0;
    }
    finalize_chapter_ends(&mut chapters, &mut duration);

    Some(VideoMetadata {
        duration,
        video_codec,
        chapters,
        audio_tracks,
        subtitles,
    })
}

fn parse_mkv_info(buf: &[u8], timecode_scale: &mut u64, raw_duration: &mut f64) {
    let mut pos = 0;
    while pos < buf.len() {
        let Some(id) = read_ebml_id(buf, &mut pos) else {
            break;
        };
        let Some((sz, _)) = read_ebml_size(buf, &mut pos) else {
            break;
        };
        let end = pos.saturating_add(sz as usize);
        if end > buf.len() {
            break;
        }
        let slice = &buf[pos..end];
        if id == 0x2A_D7B1 && !slice.is_empty() {
            let val = read_be_uint_slice(slice);
            if val > 0 {
                *timecode_scale = val;
            }
        } else if id == 0x4489 {
            if slice.len() == 4 {
                *raw_duration = f32::from_be_bytes([slice[0], slice[1], slice[2], slice[3]]) as f64;
            } else if slice.len() == 8 {
                *raw_duration = f64::from_be_bytes([
                    slice[0], slice[1], slice[2], slice[3], slice[4], slice[5], slice[6], slice[7],
                ]);
            }
        }
        pos = end;
    }
}

fn clean_mkv_codec(codec_id: &str) -> String {
    let stripped = codec_id.strip_prefix("V_").or_else(|| codec_id.strip_prefix("A_")).or_else(|| codec_id.strip_prefix("S_")).unwrap_or(codec_id);
    stripped.to_lowercase()
}

fn parse_mkv_tracks(
    buf: &[u8],
    video_codec: &mut String,
    audio_tracks: &mut Vec<AudioTrack>,
    subtitles: &mut Vec<SubtitleTrack>,
) {
    let mut pos = 0;
    let mut stream_counter = 0usize;
    while pos < buf.len() {
        let Some(id) = read_ebml_id(buf, &mut pos) else {
            break;
        };
        let Some((sz, _)) = read_ebml_size(buf, &mut pos) else {
            break;
        };
        let end = pos.saturating_add(sz as usize);
        if end > buf.len() {
            break;
        }
        if id == 0xAE {
            let entry = &buf[pos..end];
            let mut ep = 0;
            let mut track_type = 0u64;
            let mut lang = String::from("UND");
            let mut title = String::new();
            let mut codec_id = String::new();
            while ep < entry.len() {
                let Some(fid) = read_ebml_id(entry, &mut ep) else {
                    break;
                };
                let Some((fsz, _)) = read_ebml_size(entry, &mut ep) else {
                    break;
                };
                let fend = ep.saturating_add(fsz as usize);
                if fend > entry.len() {
                    break;
                }
                let fslice = &entry[ep..fend];
                match fid {
                    0x83 => track_type = read_be_uint_slice(fslice),
                    0x22_B59C | 0x22_B59D => {
                        let s = String::from_utf8_lossy(fslice).trim_matches('\0').trim().to_uppercase();
                        if !s.is_empty() && (lang == "UND" || fid == 0x22_B59D) {
                            lang = s;
                        }
                    }
                    0x536E => {
                        title = String::from_utf8_lossy(fslice).trim_matches('\0').trim().to_string();
                    }
                    0x86 => {
                        codec_id = String::from_utf8_lossy(fslice).trim_matches('\0').trim().to_string();
                    }
                    _ => {}
                }
                ep = fend;
            }

            let clean_codec = clean_mkv_codec(&codec_id);
            if track_type == 1 && video_codec.is_empty() {
                *video_codec = clean_codec;
            } else if track_type == 2 {
                let idx = audio_tracks.len();
                audio_tracks.push(AudioTrack {
                    index: idx,
                    stream_index: stream_counter,
                    language: lang,
                    title: if title.is_empty() {
                        format!("Audio Track {}", idx + 1)
                    } else {
                        title
                    },
                    codec: if clean_codec.is_empty() { "audio".to_string() } else { clean_codec },
                });
            } else if track_type == 17 && !is_bitmap_sub_codec(&codec_id.to_lowercase()) {
                let sub_num = subtitles.len();
                let label = if !title.is_empty() {
                    format!("{} ({})", title, lang)
                } else {
                    format!("{} Subtitle #{}", lang, sub_num + 1)
                };
                subtitles.push(SubtitleTrack {
                    id: format!("emb_{}", stream_counter),
                    label,
                    language: lang,
                    source: "embedded".to_string(),
                    stream_index: Some(stream_counter),
                    file_path: None,
                });
            }
            stream_counter += 1;
        }
        pos = end;
    }
}

fn parse_mkv_chapters(buf: &[u8], chapters: &mut Vec<ChapterInfo>) {
    let mut pos = 0;
    while pos < buf.len() {
        let Some(id) = read_ebml_id(buf, &mut pos) else {
            break;
        };
        let Some((sz, _)) = read_ebml_size(buf, &mut pos) else {
            break;
        };
        let end = pos.saturating_add(sz as usize);
        if end > buf.len() {
            break;
        }
        if id == 0x45B9 {
            parse_mkv_edition(&buf[pos..end], chapters);
            if !chapters.is_empty() {
                break;
            }
        }
        pos = end;
    }
}

fn parse_mkv_edition(buf: &[u8], chapters: &mut Vec<ChapterInfo>) {
    let mut pos = 0;
    while pos < buf.len() {
        let Some(id) = read_ebml_id(buf, &mut pos) else {
            break;
        };
        let Some((sz, _)) = read_ebml_size(buf, &mut pos) else {
            break;
        };
        let end = pos.saturating_add(sz as usize);
        if end > buf.len() {
            break;
        }
        if id == 0xB6 {
            let atom = &buf[pos..end];
            let mut ap = 0;
            let mut start_ns = None;
            let mut end_ns = None;
            let mut title = String::new();
            while ap < atom.len() {
                let Some(aid) = read_ebml_id(atom, &mut ap) else {
                    break;
                };
                let Some((asz, _)) = read_ebml_size(atom, &mut ap) else {
                    break;
                };
                let aend = ap.saturating_add(asz as usize);
                if aend > atom.len() {
                    break;
                }
                let aslice = &atom[ap..aend];
                match aid {
                    0x91 => start_ns = Some(read_be_uint_slice(aslice)),
                    0x92 => end_ns = Some(read_be_uint_slice(aslice)),
                    0x80 => {
                        let mut dp = 0;
                        while dp < aslice.len() {
                            let Some(did) = read_ebml_id(aslice, &mut dp) else {
                                break;
                            };
                            let Some((dsz, _)) = read_ebml_size(aslice, &mut dp) else {
                                break;
                            };
                            let dend = dp.saturating_add(dsz as usize);
                            if dend > aslice.len() {
                                break;
                            }
                            if did == 0x85 && title.is_empty() {
                                title = String::from_utf8_lossy(&aslice[dp..dend])
                                    .trim_matches('\0')
                                    .trim()
                                    .to_string();
                            }
                            dp = dend;
                        }
                    }
                    _ => {}
                }
                ap = aend;
            }
            if let Some(sns) = start_ns {
                let idx = chapters.len();
                let start = (sns as f64) / 1_000_000_000.0;
                let end_s = end_ns.map(|e| (e as f64) / 1_000_000_000.0).unwrap_or(0.0);
                chapters.push(ChapterInfo {
                    id: idx,
                    title: if title.is_empty() {
                        format!("Chapter {}", idx + 1)
                    } else {
                        title
                    },
                    start,
                    end: end_s,
                    thumb: None,
                });
            }
        }
        pos = end;
    }
}

fn read_mp4_box_header(buf: &[u8], pos: usize) -> Option<([u8; 4], usize, usize)> {
    if pos + 8 > buf.len() {
        return None;
    }
    let size32 = read_be_u32(&buf[pos..pos + 4]) as u64;
    let fourcc = [buf[pos + 4], buf[pos + 5], buf[pos + 6], buf[pos + 7]];
    let (total_size, header_len) = if size32 == 1 {
        if pos + 16 > buf.len() {
            return None;
        }
        (read_be_u64(&buf[pos + 8..pos + 16]) as usize, 16)
    } else if size32 == 0 {
        (buf.len() - pos, 8)
    } else {
        (size32 as usize, 8)
    };
    if total_size < header_len || pos + total_size > buf.len() {
        return None;
    }
    Some((fourcc, pos + header_len, pos + total_size))
}

fn decode_iso639_packed(packed: u16) -> String {
    let c1 = ((packed >> 10) & 0x1F) as u8;
    let c2 = ((packed >> 5) & 0x1F) as u8;
    let c3 = (packed & 0x1F) as u8;
    if c1 == 0 || c2 == 0 || c3 == 0 {
        return "UND".to_string();
    }
    let s: String = [c1 + 0x60, c2 + 0x60, c3 + 0x60]
        .iter()
        .map(|&b| b as char)
        .collect();
    s.to_uppercase()
}

fn probe_mp4_file(path: &Path) -> Option<VideoMetadata> {
    let mut file = File::open(path).ok()?;
    let file_len = file.metadata().ok()?.len();
    let mut moov_buf: Option<Vec<u8>> = None;
    let mut seen_ftyp_or_moov = false;

    while file.stream_position().unwrap_or(file_len) < file_len {
        let box_start = file.stream_position().unwrap_or(file_len);
        let mut hdr = [0u8; 8];
        if !read_exact_or_eof(&mut file, &mut hdr) {
            break;
        }
        let sz32 = read_be_u32(&hdr[0..4]) as u64;
        let fourcc = &hdr[4..8];
        if fourcc == b"ftyp" || fourcc == b"moov" {
            seen_ftyp_or_moov = true;
        }
        let (box_size, hdr_size) = if sz32 == 1 {
            let mut ext = [0u8; 8];
            if !read_exact_or_eof(&mut file, &mut ext) {
                break;
            }
            (read_be_u64(&ext), 16u64)
        } else if sz32 == 0 {
            (file_len.saturating_sub(box_start), 8u64)
        } else {
            (sz32, 8u64)
        };
        if box_size < hdr_size {
            break;
        }
        let payload_len = box_size - hdr_size;
        if fourcc == b"moov" && payload_len <= MAX_METADATA_BOX_BYTES {
            let mut buf = vec![0u8; payload_len as usize];
            if file.read_exact(&mut buf).is_ok() {
                moov_buf = Some(buf);
            }
            break;
        }
        let next = box_start.saturating_add(box_size);
        if next > file_len || file.seek(SeekFrom::Start(next)).is_err() {
            break;
        }
    }

    if !seen_ftyp_or_moov {
        return None;
    }
    let moov = moov_buf?;

    let mut duration = 0.0f64;
    let mut video_codec = String::new();
    let mut audio_tracks = Vec::new();
    let mut subtitles = Vec::new();
    let mut chapters = Vec::new();

    #[derive(Clone)]
    struct Mp4TrackTemp {
        track_id: u32,
        chap_refs: Vec<u32>,
        handler: [u8; 4],
        lang: String,
        title: String,
        codec: String,
        text_samples: Vec<(f64, String)>,
    }
    let mut parsed_traks: Vec<Mp4TrackTemp> = Vec::new();

    let mut pos = 0;
    while let Some((cc, start, end)) = read_mp4_box_header(&moov, pos) {
        if &cc == b"mvhd" && end - start >= 20 {
            let b = &moov[start..end];
            let ver = b[0];
            if ver == 0 && b.len() >= 20 {
                let ts = read_be_u32(&b[12..16]) as f64;
                let dur = read_be_u32(&b[16..20]) as f64;
                if ts > 0.0 {
                    duration = dur / ts;
                }
            } else if ver == 1 && b.len() >= 32 {
                let ts = read_be_u32(&b[20..24]) as f64;
                let dur = read_be_u64(&b[24..32]) as f64;
                if ts > 0.0 {
                    duration = dur / ts;
                }
            }
        } else if &cc == b"udta" {
            parse_mp4_udta_chpl(&moov[start..end], &mut chapters);
        } else if &cc == b"trak" {
            let mut trk = Mp4TrackTemp {
                track_id: 0,
                chap_refs: Vec::new(),
                handler: [0; 4],
                lang: String::from("UND"),
                title: String::new(),
                codec: String::new(),
                text_samples: Vec::new(),
            };
            let mut tp = start;
            let mut stts_entries: Vec<(u32, u32)> = Vec::new();
            let mut stsz_sizes: Vec<u32> = Vec::new();
            let mut chunk_offsets: Vec<u64> = Vec::new();
            let mut stsc_entries: Vec<(u32, u32)> = Vec::new();
            let mut mdia_timescale = 1000u32;

            while let Some((tcc, ts, te)) = read_mp4_box_header(&moov, tp) {
                let tb = &moov[ts..te];
                if &tcc == b"tkhd" && tb.len() >= 20 {
                    let ver = tb[0];
                    trk.track_id = if ver == 1 && tb.len() >= 28 {
                        read_be_u32(&tb[20..24])
                    } else {
                        read_be_u32(&tb[12..16])
                    };
                } else if &tcc == b"tref" {
                    let mut rp = 0;
                    while let Some((rcc, rs, re)) = read_mp4_box_header(tb, rp) {
                        if &rcc == b"chap" {
                            let mut off = rs;
                            while off + 4 <= re {
                                trk.chap_refs.push(read_be_u32(&tb[off..off + 4]));
                                off += 4;
                            }
                        }
                        rp = re;
                    }
                } else if &tcc == b"udta" {
                    let mut up = 0;
                    while let Some((ucc, us, ue)) = read_mp4_box_header(tb, up) {
                        if &ucc == b"name" {
                            let name = String::from_utf8_lossy(&tb[us..ue]).trim().to_string();
                            if !name.is_empty() {
                                trk.title = name;
                            }
                        }
                        up = ue;
                    }
                } else if &tcc == b"mdia" {
                    let mut mp = 0;
                    while let Some((mcc, ms, me)) = read_mp4_box_header(tb, mp) {
                        let mb = &tb[ms..me];
                        if &mcc == b"mdhd" && mb.len() >= 24 {
                            let ver = mb[0];
                            if ver == 0 && mb.len() >= 24 {
                                mdia_timescale = read_be_u32(&mb[12..16]).max(1);
                                trk.lang = decode_iso639_packed(read_be_u16(&mb[20..22]));
                            } else if ver == 1 && mb.len() >= 36 {
                                mdia_timescale = read_be_u32(&mb[20..24]).max(1);
                                trk.lang = decode_iso639_packed(read_be_u16(&mb[32..34]));
                            }
                        } else if &mcc == b"hdlr" && mb.len() >= 12 {
                            trk.handler = [mb[8], mb[9], mb[10], mb[11]];
                            if mb.len() > 24 && trk.title.is_empty() {
                                let raw_name = String::from_utf8_lossy(&mb[24..])
                                    .trim_matches('\0')
                                    .trim()
                                    .to_string();
                                if !raw_name.is_empty()
                                    && !raw_name.eq_ignore_ascii_case("SoundHandler")
                                    && !raw_name.eq_ignore_ascii_case("VideoHandler")
                                    && !raw_name.eq_ignore_ascii_case("SubtitleHandler")
                                {
                                    trk.title = raw_name;
                                }
                            }
                        } else if &mcc == b"minf" {
                            let mut np = 0;
                            while let Some((ncc, ns, ne)) = read_mp4_box_header(mb, np) {
                                if &ncc == b"stbl" {
                                    let sb = &mb[ns..ne];
                                    let mut sp = 0;
                                    while let Some((scc, ss, se)) = read_mp4_box_header(sb, sp) {
                                        let sub = &sb[ss..se];
                                        if &scc == b"stsd" && sub.len() >= 16 {
                                            trk.codec = String::from_utf8_lossy(&sub[12..16])
                                                .trim()
                                                .to_lowercase();
                                        } else if &scc == b"stts" && sub.len() >= 8 {
                                            let count = read_be_u32(&sub[4..8]) as usize;
                                            for i in 0..count.min((sub.len() - 8) / 8) {
                                                let off = 8 + i * 8;
                                                stts_entries.push((
                                                    read_be_u32(&sub[off..off + 4]),
                                                    read_be_u32(&sub[off + 4..off + 8]),
                                                ));
                                            }
                                        } else if &scc == b"stsz" && sub.len() >= 12 {
                                            let sample_size = read_be_u32(&sub[4..8]);
                                            let count = read_be_u32(&sub[8..12]) as usize;
                                            if sample_size > 0 {
                                                stsz_sizes.resize(count.min(512), sample_size);
                                            } else {
                                                for i in 0..count.min((sub.len() - 12) / 4).min(512) {
                                                    let off = 12 + i * 4;
                                                    stsz_sizes.push(read_be_u32(&sub[off..off + 4]));
                                                }
                                            }
                                        } else if &scc == b"stco" && sub.len() >= 8 {
                                            let count = read_be_u32(&sub[4..8]) as usize;
                                            for i in 0..count.min((sub.len() - 8) / 4).min(512) {
                                                let off = 8 + i * 4;
                                                chunk_offsets.push(read_be_u32(&sub[off..off + 4]) as u64);
                                            }
                                        } else if &scc == b"co64" && sub.len() >= 8 {
                                            let count = read_be_u32(&sub[4..8]) as usize;
                                            for i in 0..count.min((sub.len() - 8) / 8).min(512) {
                                                let off = 8 + i * 8;
                                                chunk_offsets.push(read_be_u64(&sub[off..off + 8]));
                                            }
                                        } else if &scc == b"stsc" && sub.len() >= 8 {
                                            let count = read_be_u32(&sub[4..8]) as usize;
                                            for i in 0..count.min((sub.len() - 8) / 12) {
                                                let off = 8 + i * 12;
                                                stsc_entries.push((
                                                    read_be_u32(&sub[off..off + 4]),
                                                    read_be_u32(&sub[off + 4..off + 8]),
                                                ));
                                            }
                                        }
                                        sp = se;
                                    }
                                }
                                np = ne;
                            }
                        }
                        mp = me;
                    }
                }
                tp = te;
            }

            if (&trk.handler == b"text" || &trk.handler == b"sbtl")
                && !stsz_sizes.is_empty()
                && !chunk_offsets.is_empty()
            {
                trk.text_samples = read_qt_chapter_text_samples(
                    &mut file,
                    mdia_timescale,
                    &stts_entries,
                    &stsz_sizes,
                    &chunk_offsets,
                    &stsc_entries,
                );
            }
            parsed_traks.push(trk);
        }
        pos = end;
    }

    let mut chap_track_ids = Vec::new();
    for t in &parsed_traks {
        chap_track_ids.extend_from_slice(&t.chap_refs);
    }

    for (stream_idx, t) in parsed_traks.iter().enumerate() {
        if &t.handler == b"vide" && video_codec.is_empty() {
            video_codec = t.codec.clone();
        } else if &t.handler == b"soun" {
            let idx = audio_tracks.len();
            audio_tracks.push(AudioTrack {
                index: idx,
                stream_index: stream_idx,
                language: t.lang.clone(),
                title: if t.title.is_empty() {
                    format!("Audio Track {}", idx + 1)
                } else {
                    t.title.clone()
                },
                codec: if t.codec.is_empty() { "aac".to_string() } else { t.codec.clone() },
            });
        } else if &t.handler == b"sbtl" || &t.handler == b"subt" || &t.handler == b"text" {
            if chap_track_ids.contains(&t.track_id) {
                if chapters.is_empty() && !t.text_samples.is_empty() {
                    for (i, (start, title)) in t.text_samples.iter().enumerate() {
                        chapters.push(ChapterInfo {
                            id: i,
                            title: title.clone(),
                            start: *start,
                            end: 0.0,
                            thumb: None,
                        });
                    }
                }
                continue;
            }
            let sub_num = subtitles.len();
            let label = if !t.title.is_empty() {
                format!("{} ({})", t.title, t.lang)
            } else {
                format!("{} Subtitle #{}", t.lang, sub_num + 1)
            };
            subtitles.push(SubtitleTrack {
                id: format!("emb_{}", stream_idx),
                label,
                language: t.lang.clone(),
                source: "embedded".to_string(),
                stream_index: Some(stream_idx),
                file_path: None,
            });
        }
    }

    finalize_chapter_ends(&mut chapters, &mut duration);

    Some(VideoMetadata {
        duration,
        video_codec,
        chapters,
        audio_tracks,
        subtitles,
    })
}

fn parse_mp4_udta_chpl(udta: &[u8], chapters: &mut Vec<ChapterInfo>) {
    let mut pos = 0;
    while let Some((cc, start, end)) = read_mp4_box_header(udta, pos) {
        if &cc == b"chpl" {
            let b = &udta[start..end];
            if b.len() >= 9 {
                // version(1) + flags(3) + reserved(4) + count(1) on version 1, or count at [4] on version 0
                let (count, mut off) = if b[0] == 1 {
                    (b[8] as usize, 9usize)
                } else {
                    (b[4] as usize, 5usize)
                };
                for i in 0..count {
                    if off + 9 > b.len() {
                        break;
                    }
                    let start_100ns = read_be_u64(&b[off..off + 8]);
                    let title_len = b[off + 8] as usize;
                    off += 9;
                    let avail = title_len.min(b.len().saturating_sub(off));
                    let title = String::from_utf8_lossy(&b[off..off + avail])
                        .trim_matches('\0')
                        .trim()
                        .to_string();
                    off += avail;
                    chapters.push(ChapterInfo {
                        id: i,
                        title: if title.is_empty() {
                            format!("Chapter {}", i + 1)
                        } else {
                            title
                        },
                        start: (start_100ns as f64) / 10_000_000.0,
                        end: 0.0,
                        thumb: None,
                    });
                }
            }
        }
        pos = end;
    }
}

fn read_qt_chapter_text_samples(
    file: &mut File,
    timescale: u32,
    stts: &[(u32, u32)],
    stsz: &[u32],
    chunks: &[u64],
    stsc: &[(u32, u32)],
) -> Vec<(f64, String)> {
    let mut out = Vec::new();
    let mut times = Vec::with_capacity(stsz.len());
    let mut cur_tick = 0u64;
    for &(cnt, delta) in stts {
        for _ in 0..cnt {
            if times.len() >= stsz.len() {
                break;
            }
            times.push((cur_tick as f64) / (timescale.max(1) as f64));
            cur_tick += delta as u64;
        }
    }

    // Map samples across chunks
    let mut sample_idx = 0usize;
    for (chunk_i, &chunk_off) in chunks.iter().enumerate() {
        let chunk_num = (chunk_i + 1) as u32;
        let samples_in_chunk = stsc
            .iter()
            .rev()
            .find(|(first_c, _)| chunk_num >= *first_c)
            .map(|(_, spc)| *spc as usize)
            .unwrap_or(1);
        let mut cursor = chunk_off;
        for _ in 0..samples_in_chunk {
            if sample_idx >= stsz.len() {
                break;
            }
            let sz = stsz[sample_idx] as usize;
            if sz >= 2 && sz <= 512 && file.seek(SeekFrom::Start(cursor)).is_ok() {
                let mut buf = vec![0u8; sz];
                if file.read_exact(&mut buf).is_ok() {
                    let txt_len = (read_be_u16(&buf[0..2]) as usize).min(sz - 2);
                    let title = String::from_utf8_lossy(&buf[2..2 + txt_len])
                        .trim_matches('\0')
                        .trim()
                        .to_string();
                    let start = times.get(sample_idx).copied().unwrap_or(0.0);
                    out.push((
                        start,
                        if title.is_empty() {
                            format!("Chapter {}", sample_idx + 1)
                        } else {
                            title
                        },
                    ));
                }
            }
            cursor += sz as u64;
            sample_idx += 1;
        }
    }
    out
}

fn finalize_chapter_ends(chapters: &mut Vec<ChapterInfo>, duration: &mut f64) {
    chapters.sort_by(|a, b| a.start.total_cmp(&b.start));
    let len = chapters.len();
    for i in 0..len {
        chapters[i].id = i;
        if chapters[i].end <= chapters[i].start {
            if i + 1 < len {
                chapters[i].end = chapters[i + 1].start;
            } else if *duration > chapters[i].start {
                chapters[i].end = *duration;
            } else {
                chapters[i].end = chapters[i].start;
            }
        }
    }
    if *duration <= 0.0 {
        if let Some(last) = chapters.last() {
            if last.end > 0.0 {
                *duration = last.end;
            }
        }
    }
}

pub(crate) fn probe_container_fallback(path: &Path) -> Option<VideoMetadata> {
    if let Some(m) = probe_mkv_file(path) {
        return Some(m);
    }
    probe_mp4_file(path)
}

/// Parses `ffmpeg -hide_banner -i <file>` stderr as a universal fallback when `ffprobe` is missing.
pub(crate) fn parse_ffmpeg_stderr_probe(stderr: &str) -> VideoMetadata {
    let mut duration = 0.0f64;
    let mut video_codec = String::new();
    let mut audio_tracks = Vec::new();
    let mut subtitles = Vec::new();
    let mut chapters: Vec<ChapterInfo> = Vec::new();

    #[derive(PartialEq)]
    enum Section {
        None,
        Chapter,
        StreamAudio(usize),
        StreamSub(usize),
    }
    let mut section = Section::None;
    let mut in_meta = false;
    let mut meta_title = String::new();

    for line in stderr.lines() {
        let trimmed = line.trim();
        if let Some(rest) = trimmed.strip_prefix("Duration:") {
            let time_part = rest.split(',').next().unwrap_or("").trim();
            let parts: Vec<&str> = time_part.split(':').collect();
            if parts.len() == 3 {
                let h = parts[0].parse::<f64>().unwrap_or(0.0);
                let m = parts[1].parse::<f64>().unwrap_or(0.0);
                let s = parts[2].parse::<f64>().unwrap_or(0.0);
                duration = h * 3600.0 + m * 60.0 + s;
            }
            section = Section::None;
            in_meta = false;
            continue;
        }

        if let Some(rest) = trimmed.strip_prefix("Chapter #") {
            in_meta = false;
            meta_title.clear();
            let start = rest
                .split("start ")
                .nth(1)
                .and_then(|s| s.split(',').next())
                .and_then(|s| s.trim().parse::<f64>().ok())
                .unwrap_or(0.0);
            let end = rest
                .split("end ")
                .nth(1)
                .and_then(|s| s.split_whitespace().next())
                .and_then(|s| s.trim().parse::<f64>().ok())
                .unwrap_or(0.0);
            let idx = chapters.len();
            chapters.push(ChapterInfo {
                id: idx,
                title: format!("Chapter {}", idx + 1),
                start,
                end,
                thumb: None,
            });
            section = Section::Chapter;
            continue;
        }

        if let Some(rest) = trimmed.strip_prefix("Stream #0:") {
            section = Section::None;
            in_meta = false;
            meta_title.clear();

            let header = rest.split_once(": ");
            let Some((id_lang, after_colon)) = header else {
                continue;
            };
            let stream_idx = id_lang
                .split(|c: char| !c.is_ascii_digit())
                .next()
                .and_then(|d| d.parse::<usize>().ok())
                .unwrap_or(0);
            let lang = id_lang
                .split('(')
                .nth(1)
                .and_then(|s| s.split(')').next())
                .unwrap_or("UND")
                .to_uppercase();

            if let Some(vid_rest) = after_colon.strip_prefix("Video:") {
                if video_codec.is_empty() {
                    video_codec = vid_rest
                        .split(|c: char| c == ' ' || c == ',')
                        .find(|w| !w.is_empty())
                        .unwrap_or("")
                        .to_lowercase();
                }
            } else if let Some(aud_rest) = after_colon.strip_prefix("Audio:") {
                let codec = aud_rest
                    .split(|c: char| c == ' ' || c == ',')
                    .find(|w| !w.is_empty())
                    .unwrap_or("audio")
                    .to_lowercase();
                let idx = audio_tracks.len();
                audio_tracks.push(AudioTrack {
                    index: idx,
                    stream_index: stream_idx,
                    language: lang,
                    title: format!("Audio Track {}", idx + 1),
                    codec,
                });
                section = Section::StreamAudio(idx);
            } else if let Some(sub_rest) = after_colon.strip_prefix("Subtitle:") {
                let codec = sub_rest
                    .split(|c: char| c == ' ' || c == ',')
                    .find(|w| !w.is_empty())
                    .unwrap_or("sub")
                    .to_lowercase();
                if !is_bitmap_sub_codec(&codec) {
                    let sub_num = subtitles.len();
                    subtitles.push(SubtitleTrack {
                        id: format!("emb_{}", stream_idx),
                        label: format!("{} Subtitle #{}", lang, sub_num + 1),
                        language: lang,
                        source: "embedded".to_string(),
                        stream_index: Some(stream_idx),
                        file_path: None,
                    });
                    section = Section::StreamSub(sub_num);
                }
            }
            continue;
        }

        if trimmed == "Metadata:" {
            in_meta = true;
            continue;
        }
        if in_meta {
            if let Some((k, v)) = trimmed.split_once(':') {
                if k.trim().eq_ignore_ascii_case("title") {
                    let val = v.trim().to_string();
                    if !val.is_empty() {
                        match section {
                            Section::Chapter => {
                                if let Some(c) = chapters.last_mut() {
                                    c.title = val;
                                }
                            }
                            Section::StreamAudio(i) => {
                                if let Some(a) = audio_tracks.get_mut(i) {
                                    a.title = val;
                                }
                            }
                            Section::StreamSub(i) => {
                                if let Some(s) = subtitles.get_mut(i) {
                                    s.label = format!("{} ({})", val, s.language);
                                }
                            }
                            Section::None => {}
                        }
                    }
                }
            }
        }
    }

    finalize_chapter_ends(&mut chapters, &mut duration);

    VideoMetadata {
        duration,
        video_codec,
        chapters,
        audio_tracks,
        subtitles,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn parses_ffmpeg_stderr_tracks_and_chapters() {
        let sample = "\
Input #0, matroska,webm, from 'movie.mkv':
  Duration: 00:24:10.50, start: 0.000000, bitrate: 3400 kb/s
  Chapters:
    Chapter #0:0: start 0.000000, end 90.000000
      Metadata:
        title           : Cold Open
    Chapter #0:1: start 90.000000, end 180.000000
      Metadata:
        title           : Opening Theme
  Stream #0:0(jpn): Video: hevc (Main 10), yuv420p10le
  Stream #0:1(jpn): Audio: aac (LC), 48000 Hz, stereo
    Metadata:
      title           : Japanese Original
  Stream #0:2(eng): Audio: ac3, 48000 Hz, 5.1(side)
    Metadata:
      title           : English Dub
  Stream #0:3(eng): Subtitle: ass (default)
    Metadata:
      title           : Full Subtitles
";
        let meta = parse_ffmpeg_stderr_probe(sample);
        assert!((meta.duration - 1450.5).abs() < 0.01);
        assert_eq!(meta.video_codec, "hevc");
        assert_eq!(meta.chapters.len(), 2);
        assert_eq!(meta.chapters[0].title, "Cold Open");
        assert_eq!(meta.chapters[1].title, "Opening Theme");
        assert_eq!(meta.audio_tracks.len(), 2);
        assert_eq!(meta.audio_tracks[1].title, "English Dub");
        assert_eq!(meta.subtitles.len(), 1);
        assert_eq!(meta.subtitles[0].label, "Full Subtitles (ENG)");
    }

    #[test]
    fn parses_ebml_chapters_and_tracks_from_synthetic_mkv() {
        fn ebml_vint_size(len: usize) -> Vec<u8> {
            if len < 127 {
                vec![0x80 | (len as u8)]
            } else {
                let hi = ((len >> 8) as u8) | 0x40;
                let lo = (len & 0xFF) as u8;
                vec![hi, lo]
            }
        }
        fn wrap(id: &[u8], body: &[u8]) -> Vec<u8> {
            let mut out = id.to_vec();
            out.extend_from_slice(&ebml_vint_size(body.len()));
            out.extend_from_slice(body);
            out
        }

        // Info: TimecodeScale 1_000_000 + Duration 120000.0 ms
        let mut info_body = wrap(&[0x2A, 0xD7, 0xB1], &1_000_000u32.to_be_bytes());
        info_body.extend_from_slice(&wrap(&[0x44, 0x89], &120_000.0f64.to_be_bytes()));
        let info = wrap(&[0x15, 0x49, 0xA9, 0x66], &info_body);

        // Tracks: 1 audio + 1 sub
        let mut aud = wrap(&[0x83], &[2u8]);
        aud.extend_from_slice(&wrap(&[0x22, 0xB5, 0x9C], b"eng"));
        aud.extend_from_slice(&wrap(&[0x53, 0x6E], b"Stereo Mix"));
        aud.extend_from_slice(&wrap(&[0x86], b"A_AAC"));
        let mut sub = wrap(&[0x83], &[17u8]);
        sub.extend_from_slice(&wrap(&[0x22, 0xB5, 0x9C], b"spa"));
        sub.extend_from_slice(&wrap(&[0x86], b"S_TEXT/UTF8"));
        let mut tracks_body = wrap(&[0xAE], &aud);
        tracks_body.extend_from_slice(&wrap(&[0xAE], &sub));
        let tracks = wrap(&[0x16, 0x54, 0xAE, 0x6B], &tracks_body);

        // Chapters: 1 chapter at 10s
        let disp = wrap(&[0x80], &wrap(&[0x85], b"Intro"));
        let mut atom = wrap(&[0x91], &(10_000_000_000u64).to_be_bytes());
        atom.extend_from_slice(&disp);
        let chap = wrap(&[0x10, 0x43, 0xA7, 0x70], &wrap(&[0x45, 0xB9], &wrap(&[0xB6], &atom)));

        let mut seg_body = info;
        seg_body.extend_from_slice(&tracks);
        seg_body.extend_from_slice(&chap);
        let seg = wrap(&[0x18, 0x53, 0x80, 0x67], &seg_body);
        let mut mkv = wrap(&[0x1A, 0x45, 0xDF, 0xA3], &[]);
        mkv.extend_from_slice(&seg);

        let tmp = std::env::temp_dir().join("vmp_test_probe_mkv.mkv");
        fs::write(&tmp, &mkv).unwrap();
        let meta = probe_mkv_file(&tmp).expect("mkv should parse");
        let _ = fs::remove_file(&tmp);

        assert!((meta.duration - 120.0).abs() < 0.01);
        assert_eq!(meta.audio_tracks.len(), 1);
        assert_eq!(meta.audio_tracks[0].title, "Stereo Mix");
        assert_eq!(meta.subtitles.len(), 1);
        assert_eq!(meta.subtitles[0].language, "SPA");
        assert_eq!(meta.chapters.len(), 1);
        assert_eq!(meta.chapters[0].title, "Intro");
        assert!((meta.chapters[0].start - 10.0).abs() < 0.01);
        assert!((meta.chapters[0].end - 120.0).abs() < 0.01);
    }
}
