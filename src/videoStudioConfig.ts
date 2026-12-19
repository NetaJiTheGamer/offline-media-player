import { VideoAspectPreset, VideoEnhanceSettings } from "./IgneelVideoPlayer";

export type DebandLevel = "off" | "low" | "medium" | "high";
export type ToneMapMode = "off" | "hdr_sdr" | "night_drc";
export type StudioScopeMode = "global" | "per_video";

export interface ColorWheelValue {
  x: number; // -1..1 (Red-Cyan / Warm-Cool vector)
  y: number; // -1..1 (Green-Magenta vector)
  master: number; // -1..1 offset/gain adjustment
}

export interface CustomCubeLut {
  id: string;
  name: string;
  size: number;
  rTable: number[]; // sampled 0..1 curve points (e.g. 17 points)
  gTable: number[];
  bTable: number[];
}

export interface VideoStudioProfile {
  // LUT
  lutId: string; // "flat" | "teal_orange" | "noir" | "cinema_warm" | "high_contrast" | custom lut id
  lutStrength: number; // 0..100
  // Primary Color Sliders
  exposure: number; // -100..+100 (stops-like gain/brightness)
  contrast: number; // 50..150 (%)
  saturation: number; // 0..200 (%)
  vibrance: number; // -100..+100
  highlights: number; // -100..+100
  shadows: number; // -100..+100
  temperature: number; // -100 (cool)..+100 (warm)
  tint: number; // -100 (green)..+100 (magenta)
  // 3-Way Color Balance
  lift: ColorWheelValue; // Shadows
  gamma: ColorWheelValue; // Midtones
  gain: ColorWheelValue; // Highlights
  // Enhancements
  sharpness: number; // 0..100
  deband: DebandLevel;
  denoise: number; // 0..100
  toneMap: ToneMapMode;
  toneMapStrength: number; // 0..100
  // Geometry extensions synced with player
  autoCropBlackBars: boolean;
}

export interface VideoStudioSavedPreset {
  id: string;
  name: string;
  profile: VideoStudioProfile;
}

export interface BuiltInLutPreset {
  id: string;
  name: string;
  swatchGradient: string;
  tagline: string;
}

export const BUILT_IN_LUTS: BuiltInLutPreset[] = [
  {
    id: "flat",
    name: "Flat / Default",
    swatchGradient: "linear-gradient(135deg, #2b2b2b 0%, #666666 100%)",
    tagline: "Neutral ungraded pass-through",
  },
  {
    id: "teal_orange",
    name: "Crimson & Charcoal",
    swatchGradient: "linear-gradient(135deg, #1f1f1f 0%, #dc2626 100%)",
    tagline: "Deep shadow contrast & vivid crimson warmth",
  },
  {
    id: "noir",
    name: "Noir Silver",
    swatchGradient: "linear-gradient(135deg, #090909 0%, #d4d4d4 100%)",
    tagline: "Crisp monochrome silver-halide contrast",
  },
  {
    id: "cinema_warm",
    name: "Ruby Emulsion",
    swatchGradient: "linear-gradient(135deg, #2b1111 0%, #ef4444 100%)",
    tagline: "Classic dark theater film tone & soft highlight roll-off",
  },
  {
    id: "high_contrast",
    name: "High Contrast",
    swatchGradient: "linear-gradient(135deg, #0a0a0a 0%, #ffffff 100%)",
    tagline: "Punchy deep blacks & crisp highlights",
  },
];

export const DEFAULT_WHEEL: ColorWheelValue = { x: 0, y: 0, master: 0 };

export function createDefaultVideoStudioProfile(): VideoStudioProfile {
  return {
    lutId: "flat",
    lutStrength: 100,
    exposure: 0,
    contrast: 100,
    saturation: 100,
    vibrance: 0,
    highlights: 0,
    shadows: 0,
    temperature: 0,
    tint: 0,
    lift: { ...DEFAULT_WHEEL },
    gamma: { ...DEFAULT_WHEEL },
    gain: { ...DEFAULT_WHEEL },
    sharpness: 0,
    deband: "off",
    denoise: 0,
    toneMap: "off",
    toneMapStrength: 75,
    autoCropBlackBars: false,
  };
}

export function mergeVideoStudioProfile(raw: Partial<VideoStudioProfile> | null | undefined): VideoStudioProfile {
  const base = createDefaultVideoStudioProfile();
  if (!raw || typeof raw !== "object") return base;
  return {
    ...base,
    ...raw,
    lift: { ...base.lift, ...(raw.lift || {}) },
    gamma: { ...base.gamma, ...(raw.gamma || {}) },
    gain: { ...base.gain, ...(raw.gain || {}) },
  };
}

export function isVideoStudioModified(p: VideoStudioProfile): boolean {
  const d = createDefaultVideoStudioProfile();
  return (
    p.lutId !== d.lutId ||
    p.exposure !== 0 ||
    p.contrast !== 100 ||
    p.saturation !== 100 ||
    p.vibrance !== 0 ||
    p.highlights !== 0 ||
    p.shadows !== 0 ||
    p.temperature !== 0 ||
    p.tint !== 0 ||
    p.lift.x !== 0 ||
    p.lift.y !== 0 ||
    p.lift.master !== 0 ||
    p.gamma.x !== 0 ||
    p.gamma.y !== 0 ||
    p.gamma.master !== 0 ||
    p.gain.x !== 0 ||
    p.gain.y !== 0 ||
    p.gain.master !== 0 ||
    p.sharpness !== 0 ||
    p.deband !== "off" ||
    p.denoise !== 0 ||
    p.toneMap !== "off" ||
    p.autoCropBlackBars
  );
}

/**
 * Maps a 2D color wheel vector `(x, y)` onto RGB tint offsets.
 * x > 0 leans warm/red-yellow; x < 0 leans cool/cyan-blue; y > 0 leans green; y < 0 leans magenta.
 */
function wheelToRgbOffset(w: ColorWheelValue, scale: number): [number, number, number] {
  const r = (w.x * 0.85 - w.y * 0.35 + w.master) * scale;
  const g = (-w.x * 0.15 + w.y * 0.8 + w.master) * scale;
  const b = (-w.x * 0.85 - w.y * 0.35 + w.master) * scale;
  return [r, g, b];
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function sampleCurveTable(table: number[], x: number): number {
  if (!table.length) return x;
  const pos = clamp01(x) * (table.length - 1);
  const i0 = Math.floor(pos);
  const i1 = Math.min(table.length - 1, i0 + 1);
  const frac = pos - i0;
  return lerp(table[i0], table[i1], frac);
}

/**
 * Parses an Adobe/Resolve .cube 3D or 1D LUT file into normalized 17-point RGB transfer tables.
 */
export function parseCubeLutFile(fileName: string, content: string): CustomCubeLut | null {
  const lines = content.split(/\r?\n/);
  let size = 0;
  let is1D = false;
  let title = fileName.replace(/\.cube$/i, "").trim() || "Custom LUT";
  const triplets: [number, number, number][] = [];

  for (const rawLine of lines) {
    const line = rawLine.split("#")[0].trim();
    if (!line) continue;
    if (line.toUpperCase().startsWith("TITLE")) {
      const m = line.match(/TITLE\s+"?([^"]+)"?/i);
      if (m && m[1]) title = m[1].trim();
      continue;
    }
    if (line.toUpperCase().startsWith("LUT_3D_SIZE")) {
      size = parseInt(line.split(/\s+/)[1] || "0", 10);
      continue;
    }
    if (line.toUpperCase().startsWith("LUT_1D_SIZE")) {
      size = parseInt(line.split(/\s+/)[1] || "0", 10);
      is1D = true;
      continue;
    }
    if (/^[+-]?\d*\.?\d+(?:e[+-]?\d+)?\s+[+-]?\d*\.?\d+(?:e[+-]?\d+)?\s+[+-]?\d*\.?\d+(?:e[+-]?\d+)?$/i.test(line)) {
      const parts = line.split(/\s+/).map(Number);
      if (parts.length === 3 && parts.every(Number.isFinite)) {
        triplets.push([clamp01(parts[0]), clamp01(parts[1]), clamp01(parts[2])]);
      }
    }
  }

  if (triplets.length < 2) return null;
  if (!size || size < 2) {
    const cubeRoot = Math.round(Math.cbrt(triplets.length));
    if (cubeRoot * cubeRoot * cubeRoot === triplets.length) size = cubeRoot;
    else {
      is1D = true;
      size = triplets.length;
    }
  }

  const samples = 17;
  const rTable: number[] = [];
  const gTable: number[] = [];
  const bTable: number[] = [];

  if (is1D) {
    for (let s = 0; s < samples; s++) {
      const pos = (s / (samples - 1)) * (triplets.length - 1);
      const i0 = Math.floor(pos);
      const i1 = Math.min(triplets.length - 1, i0 + 1);
      const t = pos - i0;
      rTable.push(Number(lerp(triplets[i0][0], triplets[i1][0], t).toFixed(4)));
      gTable.push(Number(lerp(triplets[i0][1], triplets[i1][1], t).toFixed(4)));
      bTable.push(Number(lerp(triplets[i0][2], triplets[i1][2], t).toFixed(4)));
    }
  } else {
    // 3D LUT diagonal (r=g=b=i) gives authentic neutral-axis channel tone response
    for (let s = 0; s < samples; s++) {
      const idxPos = (s / (samples - 1)) * (size - 1);
      const k0 = Math.floor(idxPos);
      const k1 = Math.min(size - 1, k0 + 1);
      const t = idxPos - k0;
      const flat0 = Math.min(triplets.length - 1, k0 + k0 * size + k0 * size * size);
      const flat1 = Math.min(triplets.length - 1, k1 + k1 * size + k1 * size * size);
      rTable.push(Number(lerp(triplets[flat0][0], triplets[flat1][0], t).toFixed(4)));
      gTable.push(Number(lerp(triplets[flat0][1], triplets[flat1][1], t).toFixed(4)));
      bTable.push(Number(lerp(triplets[flat0][2], triplets[flat1][2], t).toFixed(4)));
    }
  }

  return {
    id: `cube_${Date.now()}`,
    name: title,
    size,
    rTable,
    gTable,
    bTable,
  };
}

export interface ComputedSvgStudioParams {
  active: boolean;
  colorMatrix: string;
  tableR: string;
  tableG: string;
  tableB: string;
  sharpKernel: string | null;
  denoiseStdDev: number;
  debandAlpha: number;
  fallbackCssFilter: string;
}

/**
 * Computes GPU-friendly SVG filter parameters combining LUTs, Exposure, Contrast,
 * Saturation, Vibrance, Temp/Tint, Lift/Gamma/Gain 3-way wheels, Highlights/Shadows,
 * Tone Mapping, Denoise, Deband, Sharpness, and existing `videoEnhance` baseline.
 */
export function computeSvgStudioParams(
  studio: VideoStudioProfile,
  baseEnhance: VideoEnhanceSettings | undefined,
  customLuts: CustomCubeLut[]
): ComputedSvgStudioParams {
  const lutAmt = clamp01((studio.lutStrength ?? 100) / 100);
  const autoOn = baseEnhance?.mode === "auto";
  const customEnhance = baseEnhance?.mode === "custom" ? baseEnhance : null;

  // Exposure + base brightness
  const baseBrightMul = autoOn ? 1.06 : customEnhance ? customEnhance.brightness / 100 : 1;
  const exposureGain = Math.pow(2, studio.exposure / 65) * baseBrightMul;

  // Contrast
  const baseContrast = autoOn ? 1.12 : customEnhance ? customEnhance.contrast / 100 : 1;
  const contrastFactor = baseContrast * (studio.contrast / 100);

  // Saturation + Vibrance + Noir LUT
  const baseSat = autoOn ? 1.16 : customEnhance ? customEnhance.saturation / 100 : 1;
  let totalSat = baseSat * (studio.saturation / 100) * (1 + studio.vibrance / 220);
  if (studio.lutId === "noir") {
    totalSat = lerp(totalSat, 0, lutAmt);
  } else if (studio.lutId === "teal_orange") {
    totalSat *= lerp(1, 1.16, lutAmt);
  } else if (studio.lutId === "high_contrast") {
    totalSat *= lerp(1, 1.12, lutAmt);
  }
  totalSat = Math.max(0, Math.min(2.6, totalSat));

  // Color Matrix: luminance weights (Rec.709) * saturation * exposure * temperature/tint * gamma/gain multipliers
  const lr = 0.2126, lg = 0.7152, lb = 0.0722;
  const sInv = 1 - totalSat;
  let mRR = lr * sInv + totalSat;
  let mRG = lg * sInv;
  let mRB = lb * sInv;
  let mGR = lr * sInv;
  let mGG = lg * sInv + totalSat;
  let mGB = lb * sInv;
  let mBR = lr * sInv;
  let mBG = lg * sInv;
  let mBB = lb * sInv + totalSat;

  // Temperature (R vs B) and Tint (G vs R/B)
  const tempNorm = studio.temperature / 100;
  const tintNorm = studio.tint / 100;
  const lutTemp =
    studio.lutId === "cinema_warm" ? 0.22 * lutAmt : studio.lutId === "teal_orange" ? 0.08 * lutAmt : 0;
  const gainMulR = exposureGain * (1 + (tempNorm + lutTemp) * 0.24 + tintNorm * 0.08);
  const gainMulG = exposureGain * (1 - tintNorm * 0.18);
  const gainMulB = exposureGain * (1 - (tempNorm + lutTemp) * 0.24 + tintNorm * 0.08);

  mRR *= gainMulR; mRG *= gainMulR; mRB *= gainMulR;
  mGR *= gainMulG; mGG *= gainMulG; mGB *= gainMulG;
  mBR *= gainMulB; mBG *= gainMulB; mBB *= gainMulB;

  const matrixVals = [
    mRR, mRG, mRB, 0, 0,
    mGR, mGG, mGB, 0, 0,
    mBR, mBG, mBB, 0, 0,
    0,   0,   0,   1, 0,
  ].map((n) => n.toFixed(4));

  // Build 17-sample RGB tone transfer tables for Lift/Gamma/Gain, Contrast, Shadows/Highlights, LUTs, Tone Mapping
  const liftRgb = wheelToRgbOffset(studio.lift, 0.22);
  const gammaRgb = wheelToRgbOffset(studio.gamma, 0.42);
  const gainRgb = wheelToRgbOffset(studio.gain, 0.35);
  const customLut = customLuts.find((l) => l.id === studio.lutId) || null;
  const lutContrast =
    studio.lutId === "high_contrast"
      ? lerp(1, 1.24, lutAmt)
      : studio.lutId === "noir"
      ? lerp(1, 1.22, lutAmt)
      : studio.lutId === "cinema_warm"
      ? lerp(1, 1.08, lutAmt)
      : 1;
  const effContrast = contrastFactor * lutContrast;

  const tableSize = 17;
  const rOut: number[] = [];
  const gOut: number[] = [];
  const bOut: number[] = [];
  const tmAmt = clamp01((studio.toneMapStrength ?? 75) / 100);

  for (let i = 0; i < tableSize; i++) {
    const x = i / (tableSize - 1);

    // Shadows & Highlights recovery curve
    const shadowWeight = Math.pow(1 - x, 2.2);
    const highWeight = Math.pow(x, 2.2);
    let tone = x + (studio.shadows / 100) * 0.28 * shadowWeight + (studio.highlights / 100) * 0.28 * highWeight;

    // Contrast around 0.5 midpoint
    tone = 0.5 + (tone - 0.5) * effContrast;

    // HDR -> SDR Reinhard shoulder OR Night Mode DRC lift
    if (studio.toneMap === "hdr_sdr") {
      const reinhard = (tone * 1.35) / (1 + tone * 0.55);
      tone = lerp(tone, reinhard, tmAmt);
    } else if (studio.toneMap === "night_drc") {
      const lifted = Math.pow(clamp01(tone), 0.72) * 0.92 + 0.04;
      tone = lerp(tone, lifted, tmAmt);
    }

    // Apply 3-Way Wheels & Built-in/Custom LUTs per channel
    const applyChannel = (ch: 0 | 1 | 2): number => {
      let c = clamp01(tone);
      // Lift (strongest at x=0)
      c = c + liftRgb[ch] * (1 - c);
      // Gain (strongest at x=1)
      c = c * (1 + gainRgb[ch]);
      // Gamma power curve
      const gExp = Math.max(0.45, Math.min(2.2, 1 - gammaRgb[ch]));
      c = Math.pow(clamp01(c), gExp);

      if (studio.lutId === "teal_orange") {
        // Teal shadows (boost B/G, pull R in shadows) & orange highlights (boost R, warm mid, pull B in highs)
        const shadowMask = Math.pow(1 - x, 1.5);
        const hiMask = Math.pow(x, 1.3);
        const delta =
          ch === 0
            ? (-0.1 * shadowMask + 0.12 * hiMask) * lutAmt
            : ch === 1
            ? (0.04 * shadowMask + 0.02 * hiMask) * lutAmt
            : (0.13 * shadowMask - 0.14 * hiMask) * lutAmt;
        c += delta;
      } else if (studio.lutId === "cinema_warm") {
        const delta =
          ch === 0 ? 0.06 * x * lutAmt : ch === 1 ? 0.02 * x * lutAmt : -0.07 * x * lutAmt;
        c += delta;
      } else if (customLut) {
        const lutTbl = ch === 0 ? customLut.rTable : ch === 1 ? customLut.gTable : customLut.bTable;
        c = lerp(c, sampleCurveTable(lutTbl, c), lutAmt);
      }

      return Number(clamp01(c).toFixed(4));
    };

    rOut.push(applyChannel(0));
    gOut.push(applyChannel(1));
    bOut.push(applyChannel(2));
  }

  // Sharpness unsharp kernel (reuses customEnhance.sharpness cleanly if set)
  const totalSharp = Math.max(studio.sharpness || 0, customEnhance?.sharpness || 0);
  const k = (totalSharp / 100) * 0.75;
  const sharpKernel =
    totalSharp > 1
      ? `0 ${(-k).toFixed(3)} 0 ${(-k).toFixed(3)} ${(1 + 4 * k).toFixed(3)} ${(-k).toFixed(3)} 0 ${(-k).toFixed(3)} 0`
      : null;

  // Denoise soft blur radius (subtle)
  const denoiseStdDev = studio.denoise > 0 ? Number(((studio.denoise / 100) * 0.95).toFixed(3)) : 0;

  // Deband dither micro-grain alpha
  const debandAlpha =
    studio.deband === "high"
      ? 0.032
      : studio.deband === "medium"
      ? 0.02
      : studio.deband === "low"
      ? 0.011
      : 0;

  const hueRot = customEnhance?.hue || 0;
  const fallbackCssFilter = hueRot !== 0 ? `hue-rotate(${hueRot}deg)` : "";
  const active =
    isVideoStudioModified(studio) || Boolean(autoOn || (customEnhance && (customEnhance.brightness !== 100 || customEnhance.contrast !== 100 || customEnhance.saturation !== 100 || customEnhance.sharpness !== 0 || customEnhance.hue !== 0)));

  return {
    active,
    colorMatrix: matrixVals.join(" "),
    tableR: rOut.join(" "),
    tableG: gOut.join(" "),
    tableB: bOut.join(" "),
    sharpKernel,
    denoiseStdDev,
    debandAlpha,
    fallbackCssFilter,
  };
}

export type ExtendedAspectPreset = VideoAspectPreset | "2.39:1";
