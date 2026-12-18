export interface ThemeConfig {
  presetId: string;
  bg: string;
  sidebarBg: string;
  surface: string;
  surfaceHover: string;
  border: string;
  text: string;
  muted: string;
  videoAccent: string;
  musicAccent: string;
  uiRadius: number;
  glassBlur: number;
  fontScale: number;
  glowIntensity?: number;
}

export interface CustomThemePreset {
  id: string;
  name: string;
  config: ThemeConfig;
}

export interface ThemePreset {
  id: string;
  name: string;
  tagline: string;
  config: ThemeConfig;
}

export const DEFAULT_THEME_CONFIG: ThemeConfig = {
  presetId: "midnight",
  bg: "#000000",
  sidebarBg: "#121212",
  surface: "#181818",
  surfaceHover: "#282828",
  border: "#303030",
  text: "#ffffff",
  muted: "#b3b3b3",
  videoAccent: "#1ed760",
  musicAccent: "#1ed760",
  uiRadius: 10,
  glassBlur: 12,
  fontScale: 100,
  glowIntensity: 40,
};

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: "midnight",
    name: "VMP Midnight (Spotify Dark)",
    tagline: "Pure black canvas with dark charcoal panels & green accents",
    config: { ...DEFAULT_THEME_CONFIG },
  },
  {
    id: "obsidian",
    name: "OLED Obsidian",
    tagline: "Pure pitch black with vivid glow",
    config: {
      presetId: "obsidian",
      bg: "#000000",
      sidebarBg: "#070709",
      surface: "#111115",
      surfaceHover: "#1c1c22",
      border: "#24242d",
      text: "#f8fafc",
      muted: "#9ca3af",
      videoAccent: "#ff2a55",
      musicAccent: "#00e676",
      uiRadius: 12,
      glassBlur: 16,
      fontScale: 100,
    },
  },
  {
    id: "aurora",
    name: "Aurora Slate",
    tagline: "Deep oceanic navy & cyan-emerald",
    config: {
      presetId: "aurora",
      bg: "#0b1120",
      sidebarBg: "#0f172a",
      surface: "#162033",
      surfaceHover: "#1e293b",
      border: "#293548",
      text: "#f1f5f9",
      muted: "#94a3b8",
      videoAccent: "#38bdf8",
      musicAccent: "#10b981",
      uiRadius: 14,
      glassBlur: 16,
      fontScale: 100,
    },
  },
  {
    id: "emerald-studio",
    name: "Emerald Studio",
    tagline: "Lush forest greens for music focus",
    config: {
      presetId: "emerald-studio",
      bg: "#09120d",
      sidebarBg: "#0d1812",
      surface: "#13221a",
      surfaceHover: "#1b3024",
      border: "#264030",
      text: "#ecfdf5",
      muted: "#9ab8a6",
      videoAccent: "#fb7185",
      musicAccent: "#22c55e",
      uiRadius: 14,
      glassBlur: 14,
      fontScale: 100,
    },
  },
  {
    id: "crimson-noir",
    name: "Viper Crimson",
    tagline: "Bold theater charcoal & ruby tones",
    config: {
      presetId: "crimson-noir",
      bg: "#120c0f",
      sidebarBg: "#170f13",
      surface: "#21161b",
      surfaceHover: "#2e1f26",
      border: "#3f2832",
      text: "#fdf2f8",
      muted: "#c4a3b0",
      videoAccent: "#ff1f4b",
      musicAccent: "#f43f5e",
      uiRadius: 12,
      glassBlur: 14,
      fontScale: 100,
    },
  },
  {
    id: "violet-synth",
    name: "Synthwave Violet",
    tagline: "Neon dusk purple & cyber teal",
    config: {
      presetId: "violet-synth",
      bg: "#100b1d",
      sidebarBg: "#150f26",
      surface: "#1d1533",
      surfaceHover: "#291e47",
      border: "#392b5e",
      text: "#f5f3ff",
      muted: "#b5a6db",
      videoAccent: "#ec4899",
      musicAccent: "#a855f7",
      uiRadius: 16,
      glassBlur: 18,
      fontScale: 100,
    },
  },
  {
    id: "amber-cinema",
    name: "Amber Lounge",
    tagline: "Warm brass & studio gold warmth",
    config: {
      presetId: "amber-cinema",
      bg: "#12100b",
      sidebarBg: "#17140e",
      surface: "#211d15",
      surfaceHover: "#2d271c",
      border: "#3e3526",
      text: "#fefce8",
      muted: "#c4b698",
      videoAccent: "#f97316",
      musicAccent: "#f59e0b",
      uiRadius: 10,
      glassBlur: 12,
      fontScale: 100,
    },
  },
  {
    id: "nord-frost",
    name: "Nordic Frost",
    tagline: "Crisp arctic slate & frost blue",
    config: {
      presetId: "nord-frost",
      bg: "#151922",
      sidebarBg: "#1a202c",
      surface: "#222938",
      surfaceHover: "#2c3547",
      border: "#3b4559",
      text: "#f1f5f9",
      muted: "#a5b4c7",
      videoAccent: "#60a5fa",
      musicAccent: "#34d399",
      uiRadius: 12,
      glassBlur: 14,
      fontScale: 100,
    },
  },
  {
    id: "viper-neon-green",
    name: "Viper Neon Green",
    tagline: "Radioactive neon lime-green & deep carbon matte",
    config: {
      presetId: "viper-neon-green",
      bg: "#080d0a",
      sidebarBg: "#0b120e",
      surface: "#111c16",
      surfaceHover: "#18281f",
      border: "#20392b",
      text: "#ecfdf5",
      muted: "#86efac",
      videoAccent: "#00ff7f",
      musicAccent: "#10b981",
      uiRadius: 12,
      glassBlur: 14,
      fontScale: 100,
      glowIntensity: 80,
    },
  },
  {
    id: "crimson-red",
    name: "Crimson Red",
    tagline: "Pure cinema crimson & dark theater charcoal",
    config: {
      presetId: "crimson-red",
      bg: "#10080a",
      sidebarBg: "#160b0e",
      surface: "#1f1014",
      surfaceHover: "#2b161b",
      border: "#442029",
      text: "#fff1f2",
      muted: "#fda4af",
      videoAccent: "#ff1744",
      musicAccent: "#ef4444",
      uiRadius: 12,
      glassBlur: 14,
      fontScale: 100,
      glowIntensity: 70,
    },
  },
  {
    id: "cyber-cyan",
    name: "Cyber Cyan",
    tagline: "Electric synth cyan on midnight steel",
    config: {
      presetId: "cyber-cyan",
      bg: "#070f14",
      sidebarBg: "#0a151c",
      surface: "#0f202a",
      surfaceHover: "#162d3a",
      border: "#1f4052",
      text: "#ecfeff",
      muted: "#7dd3fc",
      videoAccent: "#06b6d4",
      musicAccent: "#22d3ee",
      uiRadius: 12,
      glassBlur: 16,
      fontScale: 100,
      glowIntensity: 78,
    },
  },
  {
    id: "electric-purple",
    name: "Electric Purple",
    tagline: "Ultraviolet studio glow & deep indigo",
    config: {
      presetId: "electric-purple",
      bg: "#0c0716",
      sidebarBg: "#110a20",
      surface: "#18102d",
      surfaceHover: "#231740",
      border: "#34225e",
      text: "#f5f3ff",
      muted: "#c4b5fd",
      videoAccent: "#a855f7",
      musicAccent: "#c084fc",
      uiRadius: 14,
      glassBlur: 16,
      fontScale: 100,
      glowIntensity: 82,
    },
  },
  {
    id: "stealth-monochrome",
    name: "Stealth Monochrome",
    tagline: "Minimalist desaturated titanium & studio grey",
    config: {
      presetId: "stealth-monochrome",
      bg: "#0e0e10",
      sidebarBg: "#131316",
      surface: "#1b1b1f",
      surfaceHover: "#26262c",
      border: "#33333b",
      text: "#f4f4f5",
      muted: "#a1a1aa",
      videoAccent: "#e4e4e7",
      musicAccent: "#d4d4d8",
      uiRadius: 10,
      glassBlur: 10,
      fontScale: 100,
      glowIntensity: 25,
    },
  },
  {
    id: "oled-pure-black",
    name: "OLED Pure Black",
    tagline: "True zero-nit #000000 canvas for OLED panels",
    config: {
      presetId: "oled-pure-black",
      bg: "#000000",
      sidebarBg: "#000000",
      surface: "#0a0a0c",
      surfaceHover: "#151519",
      border: "#1f1f26",
      text: "#ffffff",
      muted: "#9ca3af",
      videoAccent: "#ff0033",
      musicAccent: "#1db954",
      uiRadius: 12,
      glassBlur: 12,
      fontScale: 100,
      glowIntensity: 65,
    },
  },
  {
    id: "light-mode",
    name: "Light Mode",
    tagline: "Bright daytime studio palette with crisp contrast",
    config: {
      presetId: "light-mode",
      bg: "#f4f5f7",
      sidebarBg: "#ffffff",
      surface: "#ffffff",
      surfaceHover: "#e9ecf1",
      border: "#d5dbe4",
      text: "#0f172a",
      muted: "#475569",
      videoAccent: "#e11d48",
      musicAccent: "#16a34a",
      uiRadius: 12,
      glassBlur: 12,
      fontScale: 100,
      glowIntensity: 30,
    },
  },
];

export const MUSIC_ACCENT_SWATCHES = [
  "#1db954",
  "#10b981",
  "#06b6d4",
  "#3b82f6",
  "#a855f7",
  "#ec4899",
  "#f59e0b",
  "#f43f5e",
];

export const VIDEO_ACCENT_SWATCHES = [
  "#ff0033",
  "#ef4444",
  "#f97316",
  "#f59e0b",
  "#ec4899",
  "#8b5cf6",
  "#38bdf8",
  "#22c55e",
];

function parseHexRgb(hex: string): [number, number, number] | null {
  const clean = hex.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
        .split("")
        .map((c) => c + c)
        .join("")
      : clean;
  const num = Number.parseInt(full, 16);
  if (!Number.isFinite(num) || full.length !== 6) {
    return null;
  }
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function hexToRgba(hex: string, alpha: number): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) {
    return `rgba(15, 15, 15, ${alpha})`;
  }
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}

export function isLightHexColor(hex: string): boolean {
  const rgb = parseHexRgb(hex);
  if (!rgb) return false;
  const [r, g, b] = rgb;
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  return luma > 148;
}

export function getContrastTextHex(bgHex: string): "#0b0f17" | "#ffffff" {
  return isLightHexColor(bgHex) ? "#0b0f17" : "#ffffff";
}

export function normalizeThemeConfig(raw?: Partial<ThemeConfig> | null): ThemeConfig {
  const migratedRaw =
    raw &&
    raw.presetId === "midnight" &&
    (raw.bg === "#0f0f0f" || raw.sidebarBg === "#111111")
      ? {
          ...DEFAULT_THEME_CONFIG,
          fontScale: raw.fontScale ?? DEFAULT_THEME_CONFIG.fontScale,
        }
      : raw || {};
  return {
    ...DEFAULT_THEME_CONFIG,
    ...migratedRaw,
    uiRadius:
      typeof migratedRaw?.uiRadius === "number" && Number.isFinite(migratedRaw.uiRadius)
        ? Math.min(22, Math.max(4, migratedRaw.uiRadius))
        : DEFAULT_THEME_CONFIG.uiRadius,
    glassBlur:
      typeof migratedRaw?.glassBlur === "number" && Number.isFinite(migratedRaw.glassBlur)
        ? Math.min(24, Math.max(0, migratedRaw.glassBlur))
        : DEFAULT_THEME_CONFIG.glassBlur,
    fontScale:
      typeof migratedRaw?.fontScale === "number" && Number.isFinite(migratedRaw.fontScale)
        ? Math.min(115, Math.max(90, migratedRaw.fontScale))
        : DEFAULT_THEME_CONFIG.fontScale,
    glowIntensity:
      typeof migratedRaw?.glowIntensity === "number" && Number.isFinite(migratedRaw.glowIntensity)
        ? Math.min(200, Math.max(0, migratedRaw.glowIntensity))
        : DEFAULT_THEME_CONFIG.glowIntensity ?? 40,
  };
}

export function applyThemeVariables(rawTheme?: Partial<ThemeConfig> | null): void {
  if (typeof document === "undefined") return;
  const t = normalizeThemeConfig(rawTheme);
  const root = document.documentElement;
  const isLight = t.presetId === "light-mode" || isLightHexColor(t.bg);
  const videoContrast = getContrastTextHex(t.videoAccent);
  const musicContrast = getContrastTextHex(t.musicAccent);

  // Core theme tokens (preserved for compatibility)
  root.style.setProperty("--bg", t.bg);
  root.style.setProperty("--sidebar-bg", t.sidebarBg);
  root.style.setProperty("--panel-bg", t.sidebarBg);
  root.style.setProperty("--surface", t.surface);
  root.style.setProperty("--surface-hover", t.surfaceHover);
  root.style.setProperty("--border", t.border);
  root.style.setProperty("--text", t.text);
  root.style.setProperty("--muted", t.muted);
  root.style.setProperty("--yt-red", t.videoAccent);
  root.style.setProperty("--sp-green", t.musicAccent);
  root.style.setProperty("--topbar-bg", t.bg);
  root.style.setProperty("--playerbar-bg", t.bg);
  root.style.setProperty("--ui-radius", `${t.uiRadius}px`);
  root.style.setProperty("--glass-blur", `${t.glassBlur}px`);
  root.style.setProperty("--ui-scale", `${t.fontScale}%`);
  root.style.setProperty("--glow-intensity", `${(t.glowIntensity ?? 40) / 100}`);

  // Unified semantic design tokens
  root.style.setProperty("--bg-app", t.bg);
  root.style.setProperty("--bg-sidebar", t.sidebarBg);
  root.style.setProperty("--bg-content", t.sidebarBg);
  root.style.setProperty("--bg-surface", t.surface);
  root.style.setProperty("--bg-surface-hover", t.surfaceHover);
  root.style.setProperty("--bg-selected", isLight ? "#e2e8f0" : "#333333");
  root.style.setProperty("--bg-popover", isLight ? "#ffffff" : "#242424");
  root.style.setProperty("--bg-elevated", isLight ? "#ffffff" : "#181818");
  root.style.setProperty("--bg-overlay", isLight ? "rgba(255, 255, 255, 0.96)" : "#242424");
  root.style.setProperty("--bg-input", isLight ? "#ffffff" : "#181818");
  root.style.setProperty("--surface-subtle", isLight ? "rgba(15, 23, 42, 0.04)" : "rgba(255, 255, 255, 0.05)");
  root.style.setProperty("--surface-alt", isLight ? "rgba(15, 23, 42, 0.065)" : "#1f1f1f");
  root.style.setProperty("--text-primary", t.text);
  root.style.setProperty("--text-secondary", isLight ? "#334155" : "#b3b3b3");
  root.style.setProperty("--text-muted", isLight ? "#64748b" : "#7a7a7a");
  root.style.setProperty("--icon-disabled", isLight ? "#94a3b8" : "#535353");
  root.style.setProperty("--border-subtle", t.border);
  root.style.setProperty("--border-strong", isLight ? "rgba(15, 23, 42, 0.22)" : "#3a3a3a");
  root.style.setProperty("--video-accent-soft", hexToRgba(t.videoAccent, isLight ? 0.14 : 0.16));
  root.style.setProperty("--music-accent-soft", hexToRgba(t.musicAccent, isLight ? 0.14 : 0.16));
  root.style.setProperty("--video-accent-contrast", videoContrast);
  root.style.setProperty("--music-accent-contrast", musicContrast);
  root.style.setProperty("--scrollbar-thumb", isLight ? "rgba(15, 23, 42, 0.22)" : "rgba(255, 255, 255, 0.22)");
  root.style.setProperty("--scrollbar-thumb-hover", isLight ? "rgba(15, 23, 42, 0.38)" : "rgba(255, 255, 255, 0.38)");
  root.style.setProperty("--overlay-scrim", isLight ? "rgba(15, 23, 42, 0.44)" : "rgba(0, 0, 0, 0.72)");
  root.style.setProperty("--shadow-elevated", isLight ? "0 14px 36px rgba(15, 23, 42, 0.14)" : "0 16px 40px rgba(0, 0, 0, 0.65)");

  root.dataset.themeMode = isLight ? "light" : "dark";
  root.style.colorScheme = isLight ? "light" : "dark";
  root.style.fontSize = `${(16 * t.fontScale) / 100}px`;
}
