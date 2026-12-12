export interface LyricLine {
  time: number;
  text: string;
}

function parseClockTimestamp(raw: string): number {
  const clean = raw.trim().replace(",", ".");
  const parts = clean.split(":").map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return -1;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts.length === 1 ? parts[0] : -1;
}

function stripTagsAndEntities(text: string): string {
  return text
    .replace(/<[^>]+>/g, " ")
    .replace(/\{[^}]+\}/g, "")
    .replace(/\\N|\\n/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function stripRtfToPlain(raw: string): string {
  let text = raw
    .replace(/\\par\b/g, "\n")
    .replace(/\\line\b/g, "\n")
    .replace(/\{\\fonttbl[\s\S]*?\}/g, "")
    .replace(/\{\\colortbl[\s\S]*?\}/g, "")
    .replace(/\{\\stylesheet[\s\S]*?\}/g, "")
    .replace(/\{\\\*\\[^}]*\}/g, "")
    .replace(/\\'([0-9a-fA-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\[a-zA-Z]+-?\d*\s?/g, "")
    .replace(/[{}]/g, "");
  return text.replace(/\r?\n\s*/g, "\n").trim();
}

function parseAssTime(raw: string): number {
  const m = raw.trim().match(/^(\d+):(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?$/);
  if (!m) return -1;
  const h = Number(m[1]);
  const min = Number(m[2]);
  const s = Number(m[3]);
  const frac = m[4] ? Number(`0.${m[4]}`) : 0;
  return h * 3600 + min * 60 + s + frac;
}

export function formatLrcTimestamp(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "--:--.--";
  const mins = Math.floor(sec / 60);
  const rem = sec - mins * 60;
  const wholeSecs = Math.floor(rem);
  const centis = Math.min(99, Math.round((rem - wholeSecs) * 100));
  return `${String(mins).padStart(2, "0")}:${String(wholeSecs).padStart(2, "0")}.${String(centis).padStart(2, "0")}`;
}

export function parseAnyLyrics(rawInput: string, fileNameOrExt = ""): LyricLine[] {
  const raw = rawInput.replace(/^\uFEFF/, "");
  const ext = fileNameOrExt.includes(".")
    ? fileNameOrExt.split(".").pop()?.toLowerCase() || ""
    : fileNameOrExt.toLowerCase();

  if (!raw.trim()) return [];

  // RTF support
  if (ext === "rtf" || raw.trimStart().startsWith("{\\rtf")) {
    return parseAnyLyrics(stripRtfToPlain(raw), "txt");
  }

  // JSON support (arrays or { lyrics / lines / segments })
  if (ext === "json" || /^[\[{]/.test(raw.trimStart())) {
    try {
      const parsed = JSON.parse(raw);
      const arr = Array.isArray(parsed)
        ? parsed
        : parsed?.lyrics || parsed?.lines || parsed?.segments || parsed?.cues || null;
      if (Array.isArray(arr)) {
        const out: LyricLine[] = [];
        for (const item of arr) {
          if (typeof item === "string") {
            if (item.trim()) out.push({ time: -1, text: item.trim() });
            continue;
          }
          if (!item || typeof item !== "object") continue;
          const text = String(item.words ?? item.text ?? item.line ?? item.content ?? "").trim();
          if (!text) continue;
          let time = -1;
          if (typeof item.startTimeMs === "number") time = item.startTimeMs / 1000;
          else if (typeof item.start_ms === "number") time = item.start_ms / 1000;
          else if (typeof item.ms === "number") time = item.ms / 1000;
          else if (typeof item.seconds === "number") time = item.seconds;
          else if (typeof item.time === "number") time = item.time > 10000 ? item.time / 1000 : item.time;
          else if (typeof item.start === "number") time = item.start;
          else if (typeof item.startTime === "string") time = parseClockTimestamp(item.startTime);
          out.push({ time: Number.isFinite(time) && time >= 0 ? time : -1, text });
        }
        if (out.length > 0) return out;
      }
    } catch {
      // Not valid JSON; continue to other parsers
    }
  }

  // ASS / SSA dialogue events
  if (ext === "ass" || ext === "ssa" || /\nDialogue:\s/i.test(raw) || raw.trimStart().startsWith("[Script Info]")) {
    const out: LyricLine[] = [];
    for (const row of raw.split(/\r?\n/)) {
      if (!row.startsWith("Dialogue:")) continue;
      const body = row.slice("Dialogue:".length).trim();
      const parts = body.split(",");
      if (parts.length < 10) continue;
      const start = parseAssTime(parts[1]);
      const text = stripTagsAndEntities(parts.slice(9).join(","));
      if (text) out.push({ time: start, text });
    }
    if (out.length > 0) return out.sort((a, b) => a.time - b.time);
  }

  // SAMI / TTML / XML timestamps
  if (ext === "smi" || ext === "sami" || ext === "ttml" || ext === "dfxp" || ext === "xml" || /<SYNC\b|<p\b[^>]*begin=/i.test(raw)) {
    const out: LyricLine[] = [];
    const samiMatches = Array.from(raw.matchAll(/<SYNC\s+Start=["']?(\d+)["']?[^>]*>([\s\S]*?)(?=<SYNC\b|$)/gi));
    for (const m of samiMatches) {
      const start = Number(m[1]) / 1000;
      const text = stripTagsAndEntities(m[2]);
      if (text) out.push({ time: start, text });
    }
    if (out.length > 0) return out.sort((a, b) => a.time - b.time);

    const ttmlMatches = Array.from(raw.matchAll(/<p\b[^>]*begin=["']([^"']+)["'][^>]*>([\s\S]*?)<\/p>/gi));
    for (const m of ttmlMatches) {
      const rawT = m[1].trim();
      const start = rawT.endsWith("s") ? parseFloat(rawT) : parseClockTimestamp(rawT);
      const text = stripTagsAndEntities(m[2]);
      if (text) out.push({ time: Number.isFinite(start) ? start : -1, text });
    }
    if (out.length > 0) return out.sort((a, b) => a.time - b.time);
  }

  // SRT / WebVTT / SBV
  if (
    ext === "srt" ||
    ext === "vtt" ||
    ext === "sbv" ||
    /\d{1,2}:\d{2}(?::\d{2})?[.,]\d{2,3}\s*-->/.test(raw) ||
    /^\d+:\d{2}:\d{2}\.\d+,\d+:\d{2}:\d{2}\.\d+/m.test(raw)
  ) {
    const out: LyricLine[] = [];
    const blocks = raw.split(/\r?\n\s*\r?\n/);
    for (const block of blocks) {
      const rows = block.split(/\r?\n/).map((r) => r.trim()).filter(Boolean);
      if (rows.length === 0) continue;
      if (rows[0].startsWith("WEBVTT") || rows[0].startsWith("NOTE")) continue;
      let tsIdx = rows.findIndex((r) => /-->/.test(r));
      let start = -1;
      if (tsIdx >= 0) {
        const left = rows[tsIdx].split("-->")[0].trim().split(/\s+/)[0];
        start = parseClockTimestamp(left);
      } else {
        tsIdx = rows.findIndex((r) => /^\d+:\d{2}:\d{2}[.,]\d+\s*,\s*\d+:\d{2}:\d{2}[.,]\d+/.test(r));
        if (tsIdx >= 0) {
          start = parseClockTimestamp(rows[tsIdx].split(",")[0]);
        }
      }
      if (tsIdx >= 0 && start >= 0) {
        const text = stripTagsAndEntities(rows.slice(tsIdx + 1).join(" "));
        if (text) out.push({ time: start, text });
      }
    }
    if (out.length > 0) return out.sort((a, b) => a.time - b.time);
  }

  // MicroDVD .sub ({startFrame}{endFrame}Text)
  if (ext === "sub" || /^\{\d+\}\{\d+\}/.test(raw.trimStart())) {
    const out: LyricLine[] = [];
    for (const row of raw.split(/\r?\n/)) {
      const m = row.match(/^\{(\d+)\}\{(\d+)\}(.+)$/);
      if (!m) continue;
      const start = Number(m[1]) / 25;
      const text = stripTagsAndEntities(m[3].replace(/\|/g, " "));
      if (text) out.push({ time: start, text });
    }
    if (out.length > 0) return out.sort((a, b) => a.time - b.time);
  }

  // LRC / ELRC / Inline Timestamped TXT / Markdown / Plain Text
  const lrcLines: LyricLine[] = [];
  const plainLines: LyricLine[] = [];
  const lrcRegex = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
  const wordTimingRegex = /<\d{1,3}:\d{2}(?:[.:]\d{1,3})?>/g;
  const metaTagRegex = /^\[(ti|ar|al|au|by|length|offset|re|ve):.*\]$/i;
  let hasTimed = false;

  for (const rawRow of raw.split(/\r?\n/)) {
    const row = rawRow.trim();
    if (!row || metaTagRegex.test(row)) continue;
    const matches = Array.from(row.matchAll(lrcRegex));
    const cleaned = row
      .replace(lrcRegex, "")
      .replace(wordTimingRegex, " ")
      .replace(/\s+/g, " ")
      .trim();

    if (matches.length > 0) {
      hasTimed = true;
      for (const m of matches) {
        const min = parseInt(m[1], 10);
        const sec = parseInt(m[2], 10);
        const ms = m[3] ? parseInt(m[3].padEnd(3, "0").slice(0, 3), 10) : 0;
        lrcLines.push({
          time: min * 60 + sec + ms / 1000,
          text: cleaned || "♪",
        });
      }
      continue;
    }

    // Also detect bare leading timestamps like "01:23 Lyric text" or "1:23:45 Lyric text"
    const bare = row.match(/^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?\s+(.+)$/);
    if (bare) {
      hasTimed = true;
      const hrs = bare[1] ? Number(bare[1]) : 0;
      const mins = Number(bare[2]);
      const secs = Number(bare[3]);
      const ms = bare[4] ? parseInt(bare[4].padEnd(3, "0").slice(0, 3), 10) : 0;
      lrcLines.push({
        time: hrs * 3600 + mins * 60 + secs + ms / 1000,
        text: bare[5].trim(),
      });
      continue;
    }

    if (cleaned) {
      plainLines.push({ time: -1, text: cleaned });
      lrcLines.push({ time: -1, text: cleaned });
    }
  }

  if (hasTimed) {
    const timed = lrcLines.filter((l) => l.time >= 0).sort((a, b) => a.time - b.time);
    const untimed = lrcLines.filter((l) => l.time < 0);
    return timed.length > 0 ? [...timed, ...untimed] : lrcLines;
  }

  return plainLines;
}

export function serializeLyricsToLrc(lines: LyricLine[], title?: string, offsetMs = 0): string {
  const header: string[] = [];
  if (title) header.push(`[ti:${title}]`);
  header.push("[re:VMP Lyrics Sync Studio]");
  const body = lines
    .filter((l) => l.text.trim().length > 0)
    .map((l) => {
      if (l.time < 0) return l.text.trim();
      const shifted = Math.max(0, l.time + offsetMs / 1000);
      return `[${formatLrcTimestamp(shifted)}] ${l.text.trim()}`;
    });
  return [...header, ...body].join("\n");
}
