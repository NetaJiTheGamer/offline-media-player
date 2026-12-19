export type EqMode = "graphic31" | "graphic10" | "parametric" | "autoeq";
export type ParametricFilterType = "lowshelf" | "peaking" | "highshelf";
export type VocalControlMode = "off" | "boost" | "karaoke";
export type Spatial8DLayerId = "top" | "middle" | "down";

export interface Spatial8DLayerConfig {
  enabled: boolean;
  distance: number; // 0 - 300 (%)
  eqLowDb: number;  // -12 to +12 dB
  eqMidDb: number;  // -12 to +12 dB
  eqHighDb: number; // -12 to +12 dB
}

export type Spatial8DLayersConfig = Record<Spatial8DLayerId, Spatial8DLayerConfig>;

export function createDefaultSpatial8DLayers(middleDistance = 45): Spatial8DLayersConfig {
  return {
    top: { enabled: false, distance: 120, eqLowDb: -2, eqMidDb: 1, eqHighDb: 3 },
    middle: { enabled: true, distance: middleDistance, eqLowDb: 0, eqMidDb: 0, eqHighDb: 0 },
    down: { enabled: false, distance: 105, eqLowDb: 3, eqMidDb: 0, eqHighDb: -3 },
  };
}

export function normalizeSpatial8DLayers(
  raw?: Partial<Record<Spatial8DLayerId, Partial<Spatial8DLayerConfig>>>,
  fallbackMiddleDistance = 45
): Spatial8DLayersConfig {
  const def = createDefaultSpatial8DLayers(fallbackMiddleDistance);
  const clampDist = (v: unknown, d: number) =>
    Math.max(0, Math.min(300, typeof v === "number" && Number.isFinite(v) ? v : d));
  const clampEq = (v: unknown, d: number) =>
    Math.max(-12, Math.min(12, typeof v === "number" && Number.isFinite(v) ? v : d));

  return {
    top: {
      enabled: typeof raw?.top?.enabled === "boolean" ? raw.top.enabled : def.top.enabled,
      distance: clampDist(raw?.top?.distance, def.top.distance),
      eqLowDb: clampEq(raw?.top?.eqLowDb, def.top.eqLowDb),
      eqMidDb: clampEq(raw?.top?.eqMidDb, def.top.eqMidDb),
      eqHighDb: clampEq(raw?.top?.eqHighDb, def.top.eqHighDb),
    },
    middle: {
      enabled: typeof raw?.middle?.enabled === "boolean" ? raw.middle.enabled : def.middle.enabled,
      distance: clampDist(raw?.middle?.distance, def.middle.distance),
      eqLowDb: clampEq(raw?.middle?.eqLowDb, def.middle.eqLowDb),
      eqMidDb: clampEq(raw?.middle?.eqMidDb, def.middle.eqMidDb),
      eqHighDb: clampEq(raw?.middle?.eqHighDb, def.middle.eqHighDb),
    },
    down: {
      enabled: typeof raw?.down?.enabled === "boolean" ? raw.down.enabled : def.down.enabled,
      distance: clampDist(raw?.down?.distance, def.down.distance),
      eqLowDb: clampEq(raw?.down?.eqLowDb, def.down.eqLowDb),
      eqMidDb: clampEq(raw?.down?.eqMidDb, def.down.eqMidDb),
      eqHighDb: clampEq(raw?.down?.eqHighDb, def.down.eqHighDb),
    },
  };
}

export interface ParametricBand {
  id: string;
  dspSchemaVersion?: number;
  enabled: boolean;
  type: ParametricFilterType;
  freq: number; // 20 - 20000 Hz
  gain: number; // -24 - +24 dB
  q: number; // 0.3 - 10
}

export interface DspProfileSettings {
  dspSchemaVersion?: number;
  enabled: boolean;
  mode: EqMode;
  gainRange: 6 | 12 | 18 | 24;
  presetId: string;
  graphic10Gains: number[]; // length 10
  graphic31Gains: number[]; // length 31
  parametricBands: ParametricBand[]; // length 6
  autoEqProfileId: string;
  autoEqStrength: number; // 0 - 150 (%)
  // Preamp & Balance
  preampDb: number; // -12 to +12 dB
  balance: number; // -1.0 (Full Left) to +1.0 (Full Right)
  limiterEnabled: boolean;
  compressorEnabled: boolean;
  compressorAmount: number; // 0 - 100
  // Enhancements
  bassBoostEnabled: boolean;
  bassBoostAmount: number; // 0 - 100
  clarityEnabled: boolean;
  clarityAmount: number; // 0 - 100
  warmthEnabled: boolean;
  warmthAmount: number; // 0 - 100
  vocalMode: VocalControlMode;
  vocalAmount: number; // 0 - 100
  // Spatial & Crossfeed
  spatialEnabled: boolean;
  spatialAmount: number; // 0 - 100
  crossfeedEnabled: boolean;
  crossfeedAmount: number; // 0 - 100
}

export interface CustomSavedPreset {
  id: string;
  name: string;
  mode: EqMode;
  gainRange: 6 | 12 | 18 | 24;
  graphic10Gains: number[];
  graphic31Gains: number[];
  parametricBands: ParametricBand[];
  autoEqProfileId: string;
  autoEqStrength: number;
  bassBoostEnabled: boolean;
  bassBoostAmount: number;
  clarityEnabled: boolean;
  clarityAmount: number;
  warmthEnabled: boolean;
  warmthAmount: number;
  spatialEnabled: boolean;
  spatialAmount: number;
  crossfeedEnabled: boolean;
  crossfeedAmount: number;
}

export interface AutoEqProfile {
  id: string;
  name: string;
  brand: string;
  target: string;
  notes: string;
  gains10: number[]; // mapped to EQ_10_FREQS
}

export const EQ_10_FREQS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;

export const EQ_31_FREQS = [
  20, 25, 31.5, 40, 50, 63, 80, 100, 125, 160,
  200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600,
  2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500, 16000, 20000,
] as const;

export function formatHzLabel(hz: number, compact = false): string {
  if (hz >= 1000) {
    const k = hz / 1000;
    const rounded = Number.isInteger(k) ? String(k) : k.toFixed(1).replace(/\.0$/, "");
    return compact ? `${rounded}k` : `${rounded}kHz`;
  }
  return compact ? String(hz) : `${hz}Hz`;
}

export const DEFAULT_PARAMETRIC_BANDS: ParametricBand[] = [
  { id: "p1", enabled: true, type: "lowshelf", freq: 65, gain: 0, q: 0.7 },
  { id: "p2", enabled: true, type: "peaking", freq: 220, gain: 0, q: 1.2 },
  { id: "p3", enabled: true, type: "peaking", freq: 850, gain: 0, q: 1.4 },
  { id: "p4", enabled: true, type: "peaking", freq: 2400, gain: 0, q: 1.6 },
  { id: "p5", enabled: true, type: "peaking", freq: 5800, gain: 0, q: 1.5 },
  { id: "p6", enabled: true, type: "highshelf", freq: 11500, gain: 0, q: 0.7 },
];

export const AUTO_EQ_PROFILES: AutoEqProfile[] = [
  {
    id: "harman_neutral",
    name: "Harman Target Neutral",
    brand: "Reference",
    target: "Harman OE 2018",
    notes: "Balanced sub-bass weight with smooth upper-mid ear gain",
    gains10: [2.5, 2.0, 0.5, -0.5, 0.0, 0.5, 1.5, 1.0, 0.5, -0.5],
  },
  {
    id: "sony_xm5",
    name: "Sony WH-1000XM5",
    brand: "Sony",
    target: "Harman Over-Ear",
    notes: "Tames mid-bass bloat and restores upper-mid vocal articulation",
    gains10: [-1.5, -3.5, -4.0, -1.5, 1.5, 2.5, 3.0, 2.5, 1.5, 0.5],
  },
  {
    id: "airpods_pro_2",
    name: "Apple AirPods Pro 2",
    brand: "Apple",
    target: "Harman IEM",
    notes: "Refines mid-treble sparkle and balances warm lower midrange",
    gains10: [1.0, 0.5, -1.0, -0.5, 0.5, 0.5, 1.0, -1.0, 1.5, 1.0],
  },
  {
    id: "hd650",
    name: "Sennheiser HD 650 / HD 6XX",
    brand: "Sennheiser",
    target: "Harman Over-Ear",
    notes: "Adds sub-bass extension and opens the classic warm upper treble",
    gains10: [5.5, 4.0, 0.5, -1.0, -0.5, 0.0, 0.5, -1.0, 1.5, 2.0],
  },
  {
    id: "dt770_pro",
    name: "Beyerdynamic DT 770 Pro (80Ω)",
    brand: "Beyerdynamic",
    target: "Studio Neutral",
    notes: "Smooths the 6–8 kHz studio peak while filling lower midrange body",
    gains10: [1.5, 0.5, -0.5, 1.0, 1.5, 0.5, 1.5, -2.5, -4.0, 0.5],
  },
  {
    id: "ath_m50x",
    name: "Audio-Technica ATH-M50x",
    brand: "Audio-Technica",
    target: "Harman Over-Ear",
    notes: "Pulls back upper-bass thump and tames bright hi-hat emphasis",
    gains10: [1.0, -1.5, -2.5, 0.0, 1.5, 1.0, -0.5, -2.0, -1.5, -1.0],
  },
  {
    id: "galaxy_buds2_pro",
    name: "Samsung Galaxy Buds2 Pro",
    brand: "Samsung",
    target: "Harman IEM",
    notes: "De-harshs 4–8 kHz upper presence for relaxed long listening",
    gains10: [0.5, 0.0, -1.0, 0.5, 1.0, 0.5, -1.0, -2.5, -2.0, 0.5],
  },
  {
    id: "shp9500",
    name: "Philips SHP9500",
    brand: "Philips",
    target: "Harman Open-Back",
    notes: "Lifts deep sub-bass extension and softens sibilance around 6 kHz",
    gains10: [6.0, 4.5, 1.5, 0.0, 0.0, -0.5, 0.0, -2.0, -2.5, 0.0],
  },
];

export interface DspBuiltInPreset {
  id: string;
  label: string;
  quickPill?: boolean;
  gains10: number[];
}

export const DSP_BUILT_IN_PRESETS: DspBuiltInPreset[] = [
  { id: "flat", label: "Flat", quickPill: true, gains10: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { id: "bass", label: "Bass Boost", quickPill: true, gains10: [6.5, 5.5, 4.0, 2.0, 0.5, 0.0, 0.0, 0.5, 1.0, 1.0] },
  { id: "vocal", label: "Vocal", quickPill: true, gains10: [-2.5, -2.0, -0.5, 1.0, 3.0, 4.5, 4.0, 2.5, 1.0, 0.0] },
  { id: "rock", label: "Rock", quickPill: true, gains10: [4.5, 3.5, 2.0, 0.5, -1.5, -1.0, 1.5, 3.5, 4.5, 4.0] },
  { id: "pop", label: "Pop", quickPill: true, gains10: [-1.0, 1.5, 3.5, 4.0, 2.5, 0.0, -1.0, 1.5, 3.0, 3.5] },
  { id: "classical", label: "Classical", quickPill: true, gains10: [3.0, 2.0, 1.0, 0.0, -0.5, 0.0, 0.5, 2.0, 3.5, 4.0] },
  { id: "movie", label: "Cinema", quickPill: false, gains10: [4.5, 3.5, 2.0, 0.5, 1.5, 2.5, 3.0, 2.0, 1.5, 2.5] },
  { id: "night", label: "Night Mode", quickPill: false, gains10: [-4.5, -3.5, -1.5, 0.5, 2.5, 3.0, 2.0, 0.5, -2.0, -4.0] },
];

/**
 * Smoothly interpolates a 10-band gain array (at EQ_10_FREQS) onto the 31 ISO 1/3-octave frequencies
 * using log-frequency cubic/cosine blending so presets translate smoothly between 10-band and 31-band views.
 */
export function interpolate10To31Gains(gains10: number[]): number[] {
  const log10Src = EQ_10_FREQS.map((f) => Math.log10(f));
  return EQ_31_FREQS.map((freq) => {
    const lf = Math.log10(freq);
    if (lf <= log10Src[0]) return Number((gains10[0] ?? 0).toFixed(1));
    if (lf >= log10Src[log10Src.length - 1]) return Number((gains10[gains10.length - 1] ?? 0).toFixed(1));
    for (let i = 0; i < log10Src.length - 1; i++) {
      if (lf >= log10Src[i] && lf <= log10Src[i + 1]) {
        const t = (lf - log10Src[i]) / (log10Src[i + 1] - log10Src[i]);
        const smoothT = (1 - Math.cos(t * Math.PI)) * 0.5;
        const v = (gains10[i] ?? 0) * (1 - smoothT) + (gains10[i + 1] ?? 0) * smoothT;
        return Number(v.toFixed(1));
      }
    }
    return 0;
  });
}

export function downsample31To10Gains(gains31: number[]): number[] {
  // Sample nearest ISO index for each of EQ_10_FREQS: [31.5->idx2, 63->idx5, 125->idx8, 250->idx11, 500->idx14, 1k->idx17, 2k->idx20, 4k->idx23, 8k->idx26, 16k->idx29]
  const indices = [2, 5, 8, 11, 14, 17, 20, 23, 26, 29];
  return indices.map((idx) => Number((gains31[idx] ?? 0).toFixed(1)));
}

export function createDefaultDspProfile(): DspProfileSettings {
  return {
    dspSchemaVersion: 2,
    enabled: true,
    mode: "graphic10",
    gainRange: 12,
    presetId: "flat",
    graphic10Gains: Array(10).fill(0),
    graphic31Gains: Array(31).fill(0),
    parametricBands: DEFAULT_PARAMETRIC_BANDS.map((b) => ({ ...b })),
    autoEqProfileId: AUTO_EQ_PROFILES[0].id,
    autoEqStrength: 100,
    preampDb: 0,
    balance: 0,
    limiterEnabled: false,
    compressorEnabled: false,
    compressorAmount: 45,
    bassBoostEnabled: false,
    bassBoostAmount: 45,
    clarityEnabled: false,
    clarityAmount: 40,
    warmthEnabled: false,
    warmthAmount: 35,
    vocalMode: "off",
    vocalAmount: 70,
    spatialEnabled: false,
    spatialAmount: 45,
    crossfeedEnabled: false,
    crossfeedAmount: 35,
  };
}

export function mergeDspProfile(raw: Partial<DspProfileSettings> | undefined | null): DspProfileSettings {
  const base = createDefaultDspProfile();
  if (!raw || typeof raw !== "object") return base;
  const legacyLimiter = !raw.dspSchemaVersion ? false : raw.limiterEnabled ?? base.limiterEnabled;
  return {
    ...base,
    ...raw,
    dspSchemaVersion: 2,
    limiterEnabled: legacyLimiter,
    gainRange: ([6, 12, 18, 24] as const).includes(raw.gainRange as 6 | 12 | 18 | 24)
      ? (raw.gainRange as 6 | 12 | 18 | 24)
      : 12,
    graphic10Gains:
      Array.isArray(raw.graphic10Gains) && raw.graphic10Gains.length === 10
        ? raw.graphic10Gains.map((v) => (Number.isFinite(v) ? Number(v) : 0))
        : base.graphic10Gains,
    graphic31Gains:
      Array.isArray(raw.graphic31Gains) && raw.graphic31Gains.length === 31
        ? raw.graphic31Gains.map((v) => (Number.isFinite(v) ? Number(v) : 0))
        : base.graphic31Gains,
    parametricBands:
      Array.isArray(raw.parametricBands) && raw.parametricBands.length === 6
        ? raw.parametricBands.map((b, i) => ({
            ...base.parametricBands[i],
            ...b,
          }))
        : base.parametricBands,
  };
}

export interface ActiveFilterDescriptor {
  freq: number;
  gain: number;
  q: number;
  type: ParametricFilterType;
}

/**
 * Returns the exact Biquad filter stages representing the user's current EQ + AutoEQ + Enhancements state.
 * Used identically by both the Web Audio engine and the Response Curve canvas renderer.
 */
export function getActiveEqStages(dsp: DspProfileSettings): ActiveFilterDescriptor[] {
  if (!dsp.enabled) return [];

  if (dsp.mode === "graphic31") {
    return EQ_31_FREQS.map((freq, idx) => ({
      freq,
      gain: dsp.graphic31Gains[idx] ?? 0,
      q: idx === 0 || idx === EQ_31_FREQS.length - 1 ? 0.707 : 4.3,
      type: idx === 0 ? "lowshelf" : idx === EQ_31_FREQS.length - 1 ? "highshelf" : "peaking",
    }));
  }

  if (dsp.mode === "graphic10") {
    return EQ_10_FREQS.map((freq, idx) => ({
      freq,
      gain: dsp.graphic10Gains[idx] ?? 0,
      q: idx === 0 || idx === EQ_10_FREQS.length - 1 ? 0.707 : 1.4,
      type: idx === 0 ? "lowshelf" : idx === EQ_10_FREQS.length - 1 ? "highshelf" : "peaking",
    }));
  }

  if (dsp.mode === "parametric") {
    return dsp.parametricBands
      .filter((b) => b.enabled)
      .map((b) => ({
        freq: Math.max(20, Math.min(20000, b.freq)),
        gain: b.gain,
        q: Math.max(0.3, Math.min(10, b.q)),
        type: b.type,
      }));
  }

  // autoeq
  const profile = AUTO_EQ_PROFILES.find((p) => p.id === dsp.autoEqProfileId) ?? AUTO_EQ_PROFILES[0];
  const scale = Math.max(0, Math.min(1.5, (dsp.autoEqStrength ?? 100) / 100));
  return EQ_10_FREQS.map((freq, idx) => ({
    freq,
    gain: Number(((profile.gains10[idx] ?? 0) * scale).toFixed(2)),
    q: idx === 0 || idx === EQ_10_FREQS.length - 1 ? 0.707 : 1.4,
    type: idx === 0 ? "lowshelf" : idx === EQ_10_FREQS.length - 1 ? "highshelf" : "peaking",
  }));
}

export function getActiveEnhancementStages(dsp: DspProfileSettings): ActiveFilterDescriptor[] {
  if (!dsp.enabled) return [];
  const stages: ActiveFilterDescriptor[] = [];
  if (dsp.bassBoostEnabled && dsp.bassBoostAmount > 0) {
    stages.push({
      freq: 85,
      gain: Number(((dsp.bassBoostAmount / 100) * 8.0).toFixed(2)),
      q: 0.7,
      type: "lowshelf",
    });
  }
  if (dsp.warmthEnabled && dsp.warmthAmount > 0) {
    stages.push({
      freq: 210,
      gain: Number(((dsp.warmthAmount / 100) * 5.0).toFixed(2)),
      q: 0.9,
      type: "peaking",
    });
  }
  if (dsp.clarityEnabled && dsp.clarityAmount > 0) {
    stages.push({
      freq: 4200,
      gain: Number(((dsp.clarityAmount / 100) * 6.5).toFixed(2)),
      q: 0.85,
      type: "peaking",
    });
  }
  if (dsp.vocalMode === "boost" && dsp.vocalAmount > 0) {
    stages.push({
      freq: 2600,
      gain: Number(((dsp.vocalAmount / 100) * 5.5).toFixed(2)),
      q: 0.9,
      type: "peaking",
    });
  }
  return stages;
}

/**
 * Evaluates exact Audio EQ biquad magnitude response at a given frequency `f` (in dB)
 * using Robert Bristow-Johnson biquad transfer coefficients (at Fs = 48000 Hz).
 */
export function computeStageMagnitudeDb(
  f: number,
  stage: ActiveFilterDescriptor,
  sampleRate = 48000
): number {
  const gainDb = stage.gain;
  if (Math.abs(gainDb) < 0.01) return 0;

  const w0 = (2 * Math.PI * Math.min(stage.freq, sampleRate * 0.45)) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const A = Math.pow(10, gainDb / 40);
  const q = Math.max(0.25, stage.q);
  const alpha = sinW0 / (2 * q);

  let b0 = 1, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;
  if (stage.type === "peaking") {
    b0 = 1 + alpha * A;
    b1 = -2 * cosW0;
    b2 = 1 - alpha * A;
    a0 = 1 + alpha / A;
    a1 = -2 * cosW0;
    a2 = 1 - alpha / A;
  } else if (stage.type === "lowshelf") {
    const beta = 2 * Math.sqrt(A) * alpha;
    b0 = A * ((A + 1) - (A - 1) * cosW0 + beta);
    b1 = 2 * A * ((A - 1) - (A + 1) * cosW0);
    b2 = A * ((A + 1) - (A - 1) * cosW0 - beta);
    a0 = (A + 1) + (A - 1) * cosW0 + beta;
    a1 = -2 * ((A - 1) + (A + 1) * cosW0);
    a2 = (A + 1) + (A - 1) * cosW0 - beta;
  } else {
    // highshelf
    const beta = 2 * Math.sqrt(A) * alpha;
    b0 = A * ((A + 1) + (A - 1) * cosW0 + beta);
    b1 = -2 * A * ((A - 1) + (A + 1) * cosW0);
    b2 = A * ((A + 1) + (A - 1) * cosW0 - beta);
    a0 = (A + 1) - (A - 1) * cosW0 + beta;
    a1 = 2 * ((A - 1) - (A + 1) * cosW0);
    a2 = (A + 1) - (A - 1) * cosW0 - beta;
  }

  const w = (2 * Math.PI * f) / sampleRate;
  const cw = Math.cos(w);
  const sw = Math.sin(w);
  const c2w = Math.cos(2 * w);
  const s2w = Math.sin(2 * w);

  const numRe = (b0 + b1 * cw + b2 * c2w) / a0;
  const numIm = (-b1 * sw - b2 * s2w) / a0;
  const denRe = (a0 + a1 * cw + a2 * c2w) / a0;
  const denIm = (-a1 * sw - a2 * s2w) / a0;

  const numMagSq = numRe * numRe + numIm * numIm;
  const denMagSq = Math.max(1e-12, denRe * denRe + denIm * denIm);
  return 10 * Math.log10(Math.max(1e-12, numMagSq / denMagSq));
}

export function computeTotalResponseDbAtFreq(f: number, dsp: DspProfileSettings): number {
  if (!dsp.enabled) return 0;
  const eqStages = getActiveEqStages(dsp);
  const enhStages = getActiveEnhancementStages(dsp);
  let total = dsp.preampDb || 0;
  for (let i = 0; i < eqStages.length; i++) {
    total += computeStageMagnitudeDb(f, eqStages[i]);
  }
  for (let i = 0; i < enhStages.length; i++) {
    total += computeStageMagnitudeDb(f, enhStages[i]);
  }
  return total;
}
