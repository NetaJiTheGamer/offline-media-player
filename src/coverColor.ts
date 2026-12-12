export interface ExtractedCoverColors {
  primaryRgb: string;
  accentRgb: string;
  hex: string;
}

const colorCache = new Map<string, ExtractedCoverColors | null>();

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h / 6, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, h) * 255),
    Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
  ];
}

function toHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`;
}

export async function extractDominantCoverColors(imageUrl: string): Promise<ExtractedCoverColors | null> {
  if (!imageUrl || typeof document === "undefined") return null;
  if (colorCache.has(imageUrl)) {
    return colorCache.get(imageUrl) ?? null;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const size = 28;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) {
          colorCache.set(imageUrl, null);
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        // Quantize colors into hue/saturation/lightness buckets weighting vibrant pixels higher
        const buckets = new Map<string, { rSum: number; gSum: number; bSum: number; weight: number }>();
        let fallbackR = 0;
        let fallbackG = 0;
        let fallbackB = 0;
        let fallbackWeight = 0;

        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3];
          if (a < 160) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const [, s, l] = rgbToHsl(r, g, b);

          fallbackR += r;
          fallbackG += g;
          fallbackB += b;
          fallbackWeight += 1;

          // Skip near-black and near-white extremes when hunting dominant cover hues
          if (l < 0.11 || l > 0.9) continue;

          const qR = Math.round(r / 24);
          const qG = Math.round(g / 24);
          const qB = Math.round(b / 24);
          const key = `${qR}_${qG}_${qB}`;
          const weight = 1 + s * 4.5 + (1 - Math.abs(l - 0.5)) * 0.8;
          const prev = buckets.get(key) ?? { rSum: 0, gSum: 0, bSum: 0, weight: 0 };
          prev.rSum += r * weight;
          prev.gSum += g * weight;
          prev.bSum += b * weight;
          prev.weight += weight;
          buckets.set(key, prev);
        }

        let bestR = 29;
        let bestG = 185;
        let bestB = 84;
        if (buckets.size > 0) {
          let bestBucket: { rSum: number; gSum: number; bSum: number; weight: number } | null = null;
          for (const b of buckets.values()) {
            if (!bestBucket || b.weight > bestBucket.weight) bestBucket = b;
          }
          if (bestBucket && bestBucket.weight > 0) {
            bestR = Math.round(bestBucket.rSum / bestBucket.weight);
            bestG = Math.round(bestBucket.gSum / bestBucket.weight);
            bestB = Math.round(bestBucket.bSum / bestBucket.weight);
          }
        } else if (fallbackWeight > 0) {
          bestR = Math.round(fallbackR / fallbackWeight);
          bestG = Math.round(fallbackG / fallbackWeight);
          bestB = Math.round(fallbackB / fallbackWeight);
        } else {
          colorCache.set(imageUrl, null);
          resolve(null);
          return;
        }

        // Lift dark or washed tones gently so glow reads cleanly on dark surfaces
        const [h, s, l] = rgbToHsl(bestR, bestG, bestB);
        const [pR, pG, pB] = hslToRgb(h, Math.min(0.85, Math.max(0.28, s)), Math.min(0.56, Math.max(0.32, l)));
        const [aR, aG, aB] = hslToRgb((h + 0.06) % 1, Math.min(0.9, Math.max(0.42, s * 1.15)), Math.min(0.66, Math.max(0.46, l + 0.12)));

        const result: ExtractedCoverColors = {
          primaryRgb: `${pR}, ${pG}, ${pB}`,
          accentRgb: `${aR}, ${aG}, ${aB}`,
          hex: toHex(pR, pG, pB),
        };
        colorCache.set(imageUrl, result);
        resolve(result);
      } catch {
        colorCache.set(imageUrl, null);
        resolve(null);
      }
    };
    img.onerror = () => {
      colorCache.set(imageUrl, null);
      resolve(null);
    };
    img.src = imageUrl;
  });
}

export function clearCoverColorCacheForUrl(imageUrl?: string | null) {
  if (!imageUrl) {
    colorCache.clear();
    return;
  }
  for (const key of colorCache.keys()) {
    if (key === imageUrl || key.startsWith(imageUrl.split("?")[0])) {
      colorCache.delete(key);
    }
  }
}
