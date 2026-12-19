export type LoudnessNormMode = "off" | "auto" | "track" | "album";

export interface ReplayGainMetadataLike {
  replaygain_track_gain_db?: number | null;
  replaygain_album_gain_db?: number | null;
  replaygain_track_peak?: number | null;
}

export interface AudioAnalysisResult {
  leadingSilenceSec: number;
  effectiveEndSec: number | null;
  measuredGainDb: number;
  peakLinear: number;
  analyzedDuration: number;
  peaks?: number[];
}

export function getFallbackWaveformPeaks(seedKey: string, bars = 64): number[] {
  let h = 2166136261;
  for (let i = 0; i < seedKey.length; i++) {
    h ^= seedKey.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const out: number[] = [];
  for (let i = 0; i < bars; i++) {
    h ^= (i + 1) * 2654435761;
    h = Math.imul(h, 1664525) + 1013904223;
    const norm = ((h >>> 0) % 1000) / 1000;
    const env = 0.35 + 0.45 * Math.sin((i / bars) * Math.PI);
    out.push(+Math.max(0.14, Math.min(0.95, env * (0.45 + norm * 0.7))).toFixed(2));
  }
  return out;
}

const ANALYSIS_CACHE_KEY = "vmp_audio_analysis_v1";
const SILENCE_THRESHOLD = 0.0045; // ~ -47 dBFS
const TARGET_RMS_DBFS = -11.5; // transparent desktop playback loudness reference

const memoryCache = new Map<string, AudioAnalysisResult>();
const pendingAnalyses = new Map<string, Promise<AudioAnalysisResult | null>>();

let storageLoaded = false;
function ensureCacheLoaded() {
  if (storageLoaded || typeof localStorage === "undefined") return;
  storageLoaded = true;
  try {
    const raw = JSON.parse(localStorage.getItem(ANALYSIS_CACHE_KEY) || "{}");
    Object.entries(raw).forEach(([k, v]) => {
      if (v && typeof v === "object") {
        memoryCache.set(k, v as AudioAnalysisResult);
      }
    });
  } catch {
    /* ignore corrupt cache */
  }
}

function persistCache() {
  if (typeof localStorage === "undefined") return;
  try {
    const entries = Array.from(memoryCache.entries()).slice(-200);
    localStorage.setItem(ANALYSIS_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    /* quota ignored */
  }
}

export function getCachedAudioAnalysis(path: string): AudioAnalysisResult | null {
  ensureCacheLoaded();
  return memoryCache.get(path) ?? null;
}

export function analyzePcmBuffer(buffer: AudioBuffer): AudioAnalysisResult {
  const sr = buffer.sampleRate || 44100;
  const totalLen = buffer.length;
  const duration = buffer.duration || totalLen / sr;
  const numCh = Math.min(2, buffer.numberOfChannels || 1);
  const channels = Array.from({ length: numCh }, (_, i) => buffer.getChannelData(i));

  const winSamples = Math.max(128, Math.floor(sr * 0.01)); // 10ms analysis windows
  const numWindows = Math.max(1, Math.floor(totalLen / winSamples));

  let firstActiveWin = -1;
  let lastActiveWin = -1;
  let globalPeak = 0;
  let activeSumSq = 0;
  let activeCount = 0;

  for (let w = 0; w < numWindows; w++) {
    const start = w * winSamples;
    const end = Math.min(totalLen, start + winSamples);
    let winSumSq = 0;
    let samples = 0;
    // Step by 4 samples inside each 10ms window for fast scanning
    for (let i = start; i < end; i += 4) {
      let s = 0;
      for (let ch = 0; ch < numCh; ch++) {
        const val = channels[ch][i];
        const abs = Math.abs(val);
        if (abs > globalPeak) globalPeak = abs;
        s += val * val;
      }
      winSumSq += s / numCh;
      samples++;
    }
    const rms = samples > 0 ? Math.sqrt(winSumSq / samples) : 0;
    if (rms >= SILENCE_THRESHOLD) {
      if (firstActiveWin === -1) firstActiveWin = w;
      lastActiveWin = w;
      if (rms >= 0.012) {
        activeSumSq += winSumSq / Math.max(1, samples);
        activeCount++;
      }
    }
  }

  const winSec = winSamples / sr;
  const rawLeadSec = firstActiveWin > 1 ? Math.max(0, firstActiveWin * winSec - 0.015) : 0;
  const leadingSilenceSec = Math.min(12, Math.max(0, +rawLeadSec.toFixed(3)));

  let effectiveEndSec: number | null = null;
  if (lastActiveWin >= 0) {
    const lastAudibleSec = Math.min(duration, (lastActiveWin + 1) * winSec + 0.045);
    if (duration - lastAudibleSec >= 0.12 && lastAudibleSec > leadingSilenceSec + 0.5) {
      effectiveEndSec = +lastAudibleSec.toFixed(3);
    }
  }

  const meanRms = activeCount > 0 ? Math.sqrt(activeSumSq / activeCount) : 0.1;
  const rmsDb = 20 * Math.log10(Math.max(1e-5, meanRms));
  const rawGainDb = TARGET_RMS_DBFS - rmsDb;
  const measuredGainDb = +Math.max(-4.5, Math.min(9, rawGainDb)).toFixed(2);

  const barCount = 64;
  const rawBars = new Array<number>(barCount).fill(0);
  const bucketSize = Math.max(1, Math.floor(totalLen / barCount));
  let maxBar = 0;
  for (let b = 0; b < barCount; b++) {
    const start = b * bucketSize;
    const end = Math.min(totalLen, start + bucketSize);
    const step = Math.max(1, Math.floor((end - start) / 64));
    let sumSq = 0;
    let count = 0;
    for (let i = start; i < end; i += step) {
      let s = 0;
      for (let ch = 0; ch < numCh; ch++) {
        const v = channels[ch][i];
        s += v * v;
      }
      sumSq += s / numCh;
      count++;
    }
    const val = count > 0 ? Math.sqrt(sumSq / count) : 0;
    rawBars[b] = val;
    if (val > maxBar) maxBar = val;
  }
  const scale = maxBar > 0.001 ? maxBar : 1;
  const peaks = rawBars.map((v) => +Math.max(0.1, Math.min(1, v / scale)).toFixed(2));

  return {
    leadingSilenceSec,
    effectiveEndSec,
    measuredGainDb,
    peakLinear: +Math.max(0.01, globalPeak).toFixed(4),
    analyzedDuration: +duration.toFixed(3),
    peaks,
  };
}

export async function analyzeAudioTrackBoundaries(
  path: string,
  playableUrl: string,
  sizeMb = 0
): Promise<AudioAnalysisResult | null> {
  ensureCacheLoaded();
  const cached = memoryCache.get(path);
  if (cached && cached.peaks && cached.peaks.length > 0) return cached;
  const inflight = pendingAnalyses.get(path);
  if (inflight) return inflight;
  // Skip large files so standalone audio playback never contends on memory or decodeAudioData
  if (sizeMb > 35 || !playableUrl) return null;

  const task = (async () => {
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? window.setTimeout(() => controller.abort(), 8000) : null;
    try {
      const resp = await fetch(playableUrl, controller ? { signal: controller.signal } : undefined);
      if (!resp.ok) return null;
      const buf = await resp.arrayBuffer();
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      try {
        const decoded = await ctx.decodeAudioData(buf);
        const result = analyzePcmBuffer(decoded);
        memoryCache.set(path, result);
        persistCache();
        return result;
      } finally {
        ctx.close().catch(() => {});
      }
    } catch {
      return null;
    } finally {
      if (timer !== null) window.clearTimeout(timer);
      pendingAnalyses.delete(path);
    }
  })();

  pendingAnalyses.set(path, task);
  return task;
}

export function computeLoudnessLinearMultiplier(
  meta: ReplayGainMetadataLike | null | undefined,
  analysis: AudioAnalysisResult | null | undefined,
  mode: LoudnessNormMode
): { multiplier: number; appliedDb: number; label: string } {
  if (mode === "off") {
    return { multiplier: 1, appliedDb: 0, label: "Off" };
  }

  const albumDb = typeof meta?.replaygain_album_gain_db === "number" ? meta.replaygain_album_gain_db : null;
  const trackDb = typeof meta?.replaygain_track_gain_db === "number" ? meta.replaygain_track_gain_db : null;
  const metaPeak = typeof meta?.replaygain_track_peak === "number" ? meta.replaygain_track_peak : null;

  let chosenDb: number | null = null;
  let source = "Normalized";

  if (mode === "album") {
    if (albumDb !== null) {
      chosenDb = albumDb;
      source = "ReplayGain Album";
    } else if (trackDb !== null) {
      chosenDb = trackDb;
      source = "ReplayGain Track";
    }
  } else if (trackDb !== null) {
    chosenDb = trackDb;
    source = "ReplayGain Track";
  } else if (albumDb !== null) {
    chosenDb = albumDb;
    source = "ReplayGain Album";
  }

  if (chosenDb === null && analysis) {
    chosenDb = analysis.measuredGainDb;
    source = "Auto Leveling";
  }

  if (chosenDb === null) {
    return { multiplier: 1, appliedDb: 0, label: "Pending" };
  }

  let linear = Math.pow(10, chosenDb / 20);
  const peak = metaPeak ?? analysis?.peakLinear ?? null;
  if (peak && peak > 0) {
    const maxSafe = 0.98 / peak;
    if (linear > maxSafe) {
      linear = Math.max(0.25, maxSafe);
    }
  }
  linear = Math.max(0.25, Math.min(3.0, +linear.toFixed(4)));
  const finalDb = +(20 * Math.log10(linear)).toFixed(1);
  return { multiplier: linear, appliedDb: finalDb, label: source };
}
