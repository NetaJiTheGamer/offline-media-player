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
  bgImage?: string;
  bgImageOpacity?: number;
  bgImageBlur?: number;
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
  presetId: "black-white",
  bg: "#000000",
  sidebarBg: "#0d0d0d",
  surface: "#161616",
  surfaceHover: "#242424",
  border: "#2a2a2a",
  text: "#f4f4f4",
  muted: "#a3a3a3",
  videoAccent: "#ffffff",
  musicAccent: "#ffffff",
  uiRadius: 10,
  glassBlur: 12,
  fontScale: 100,
  glowIntensity: 20,
  bgImage: "",
  bgImageOpacity: 32,
  bgImageBlur: 4,
};

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: "black-white",
    name: "Black & White Studio",
    tagline: "Pure black canvas with dark monochrome panels & crisp white accents",
    config: { ...DEFAULT_THEME_CONFIG },
  },
  {
    id: "oled-pure-black",
    name: "OLED Pure Black",
    tagline: "Zero-nit #000000 canvas with deep matte ink cards & white highlights",
    config: {
      ...DEFAULT_THEME_CONFIG,
      presetId: "oled-pure-black",
      bg: "#000000",
      sidebarBg: "#000000",
      surface: "#0d0d0d",
      surfaceHover: "#1a1a1a",
      border: "#242424",
      text: "#f5f5f5",
      muted: "#a3a3a3",
      videoAccent: "#ffffff",
      musicAccent: "#ffffff",
      glowIntensity: 18,
    },
  },
  {
    id: "crimson-noir",
    name: "Crimson & Obsidian",
    tagline: "Deep black studio surfaces lit by bold red accents",
    config: {
      ...DEFAULT_THEME_CONFIG,
      presetId: "crimson-noir",
      bg: "#000000",
      sidebarBg: "#0c0c0c",
      surface: "#151515",
      surfaceHover: "#232323",
      border: "#2b2b2b",
      text: "#f5f5f5",
      muted: "#a3a3a3",
      videoAccent: "#ef4444",
      musicAccent: "#ef4444",
      glowIntensity: 26,
    },
  },
  {
    id: "redline-theater",
    name: "Redline Cinema",
    tagline: "Charcoal workspace with red video controls & crisp white music accents",
    config: {
      ...DEFAULT_THEME_CONFIG,
      presetId: "redline-theater",
      bg: "#080808",
      sidebarBg: "#111111",
      surface: "#181818",
      surfaceHover: "#252525",
      border: "#2e2e2e",
      text: "#f5f5f5",
      muted: "#a6a6a6",
      videoAccent: "#dc2626",
      musicAccent: "#ffffff",
      glowIntensity: 22,
    },
  },
  {
    id: "velvet-ruby",
    name: "Velvet Noir & Ruby",
    tagline: "Dark neutral slate-charcoal with rich ruby red focus highlights",
    config: {
      ...DEFAULT_THEME_CONFIG,
      presetId: "velvet-ruby",
      bg: "#0e0e0e",
      sidebarBg: "#141414",
      surface: "#1c1c1c",
      surfaceHover: "#292929",
      border: "#323232",
      text: "#f2f2f2",
      muted: "#9e9e9e",
      videoAccent: "#b91c1c",
      musicAccent: "#ef4444",
      glowIntensity: 20,
    },
  },
  {
    id: "stealth-monochrome",
    name: "Graphite Monochrome",
    tagline: "Soft charcoal panels with balanced neutral grey & off-white accents",
    config: {
      ...DEFAULT_THEME_CONFIG,
      presetId: "stealth-monochrome",
      bg: "#0a0a0a",
      sidebarBg: "#121212",
      surface: "#1a1a1a",
      surfaceHover: "#262626",
      border: "#303030",
      text: "#f2f2f2",
      muted: "#a3a3a3",
      videoAccent: "#e5e5e5",
      musicAccent: "#d4d4d4",
      glassBlur: 10,
      glowIntensity: 16,
    },
  },
  {
    id: "ash-silver",
    name: "Ash & Silver",
    tagline: "Lifted mid-dark grey studio contrast for reduced eye fatigue",
    config: {
      ...DEFAULT_THEME_CONFIG,
      presetId: "ash-silver",
      bg: "#161616",
      sidebarBg: "#1e1e1e",
      surface: "#262626",
      surfaceHover: "#333333",
      border: "#3c3c3c",
      text: "#f4f4f4",
      muted: "#b0b0b0",
      videoAccent: "#f5f5f5",
      musicAccent: "#e5e5e5",
      glassBlur: 10,
      glowIntensity: 14,
    },
  },
  {
    id: "light-mode",
    name: "Soft Paper Light",
    tagline: "Low-glare matte stone off-white with crisp ink black accents",
    config: {
      ...DEFAULT_THEME_CONFIG,
      presetId: "light-mode",
      bg: "#e3e0da",
      sidebarBg: "#eae7e1",
      surface: "#f1efe9",
      surfaceHover: "#d8d4cc",
      border: "#c4bfb5",
      text: "#161616",
      muted: "#525252",
      videoAccent: "#181818",
      musicAccent: "#181818",
      glassBlur: 10,
      glowIntensity: 10,
    },
  },
  {
    id: "light-crimson",
    name: "Soft Paper & Crimson",
    tagline: "Comfortable warm matte paper with high-contrast red highlights",
    config: {
      ...DEFAULT_THEME_CONFIG,
      presetId: "light-crimson",
      bg: "#e6e3dd",
      sidebarBg: "#eeebe5",
      surface: "#f3f0ea",
      surfaceHover: "#dcd8cf",
      border: "#c7c2b8",
      text: "#161616",
      muted: "#545454",
      videoAccent: "#dc2626",
      musicAccent: "#dc2626",
      glassBlur: 10,
      glowIntensity: 12,
    },
  },
  {
    id: "light-alabaster",
    name: "Cool Alabaster Light",
    tagline: "Soft glare-free neutral light grey with sharp black & red controls",
    config: {
      ...DEFAULT_THEME_CONFIG,
      presetId: "light-alabaster",
      bg: "#dfdfdf",
      sidebarBg: "#e8e8e8",
      surface: "#efefef",
      surfaceHover: "#d3d3d3",
      border: "#bfbfbf",
      text: "#141414",
      muted: "#525252",
      videoAccent: "#dc2626",
      musicAccent: "#141414",
      glassBlur: 10,
      glowIntensity: 10,
    },
  },
];

export const MUSIC_ACCENT_SWATCHES = [
  "#ffffff",
  "#e5e5e5",
  "#a3a3a3",
  "#525252",
  "#181818",
  "#ef4444",
  "#dc2626",
  "#b91c1c",
];

export const VIDEO_ACCENT_SWATCHES = [
  "#ffffff",
  "#e5e5e5",
  "#a3a3a3",
  "#525252",
  "#181818",
  "#ef4444",
  "#dc2626",
  "#b91c1c",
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
    return `rgba(18, 18, 18, ${alpha})`;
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

export function getContrastTextHex(bgHex: string): "#121212" | "#ffffff" {
  return isLightHexColor(bgHex) ? "#121212" : "#ffffff";
}

function isAllowedPaletteHex(hex?: string | null): boolean {
  if (!hex) return false;
  const rgb = parseHexRgb(hex);
  if (!rgb) return false;
  const [r, g, b] = rgb;
  const spread = Math.max(r, g, b) - Math.min(r, g, b);
  // Black, white, and any neutral grey/stone shade between them
  if (spread <= 16) return true;
  // Crisp Red shades (dark crimson to bright red)
  if (r >= 95 && r - g >= 35 && r - b >= 35 && Math.abs(g - b) <= 45) return true;
  return false;
}

export function normalizeThemeConfig(raw?: Partial<ThemeConfig> | null): ThemeConfig {
  const matchedPreset = raw?.presetId ? THEME_PRESETS.find((p) => p.id === raw.presetId) : undefined;
  const base = matchedPreset?.config || DEFAULT_THEME_CONFIG;
  const rawMerged = { ...base, ...(raw || {}) };

  // Smoothly upgrade old harsh #f5f5f5/#ffffff light-mode defaults to comfortable soft paper tones
  const isLegacyHarshLight =
    rawMerged.presetId === "light-mode" &&
    raw?.bg?.toLowerCase() === "#f5f5f5" &&
    raw?.surface?.toLowerCase() === "#ffffff";

  const keepBg = isLegacyHarshLight
    ? base.bg
    : isAllowedPaletteHex(rawMerged.bg)
      ? rawMerged.bg
      : base.bg;
  const keepSidebar = isLegacyHarshLight
    ? base.sidebarBg
    : isAllowedPaletteHex(rawMerged.sidebarBg)
      ? rawMerged.sidebarBg
      : base.sidebarBg;
  const keepSurface = isLegacyHarshLight
    ? base.surface
    : isAllowedPaletteHex(rawMerged.surface)
      ? rawMerged.surface
      : base.surface;
  const keepHover = isLegacyHarshLight
    ? base.surfaceHover
    : isAllowedPaletteHex(rawMerged.surfaceHover)
      ? rawMerged.surfaceHover
      : base.surfaceHover;
  const keepBorder = isLegacyHarshLight
    ? base.border
    : isAllowedPaletteHex(rawMerged.border)
      ? rawMerged.border
      : base.border;
  const keepText = isAllowedPaletteHex(rawMerged.text) ? rawMerged.text : base.text;
  const keepMuted = isAllowedPaletteHex(rawMerged.muted) ? rawMerged.muted : base.muted;
  const keepVideoAccent = isAllowedPaletteHex(rawMerged.videoAccent) ? rawMerged.videoAccent : base.videoAccent;
  const keepMusicAccent = isAllowedPaletteHex(rawMerged.musicAccent) ? rawMerged.musicAccent : base.musicAccent;
  const validPreset =
    matchedPreset || rawMerged.presetId === "custom" ? rawMerged.presetId : base.presetId;

  return {
    presetId: validPreset,
    bg: keepBg,
    sidebarBg: keepSidebar,
    surface: keepSurface,
    surfaceHover: keepHover,
    border: keepBorder,
    text: keepText,
    muted: keepMuted,
    videoAccent: keepVideoAccent,
    musicAccent: keepMusicAccent,
    uiRadius:
      typeof raw?.uiRadius === "number" && Number.isFinite(raw.uiRadius)
        ? Math.min(22, Math.max(4, raw.uiRadius))
        : DEFAULT_THEME_CONFIG.uiRadius,
    glassBlur:
      typeof raw?.glassBlur === "number" && Number.isFinite(raw.glassBlur)
        ? Math.min(24, Math.max(0, raw.glassBlur))
        : DEFAULT_THEME_CONFIG.glassBlur,
    fontScale:
      typeof raw?.fontScale === "number" && Number.isFinite(raw.fontScale)
        ? Math.min(115, Math.max(90, raw.fontScale))
        : DEFAULT_THEME_CONFIG.fontScale,
    glowIntensity:
      typeof raw?.glowIntensity === "number" && Number.isFinite(raw.glowIntensity)
        ? Math.min(200, Math.max(0, raw.glowIntensity))
        : DEFAULT_THEME_CONFIG.glowIntensity ?? 20,
    bgImage: typeof raw?.bgImage === "string" ? raw.bgImage : "",
    bgImageOpacity:
      typeof raw?.bgImageOpacity === "number" && Number.isFinite(raw.bgImageOpacity)
        ? Math.min(90, Math.max(5, raw.bgImageOpacity))
        : DEFAULT_THEME_CONFIG.bgImageOpacity ?? 32,
    bgImageBlur:
      typeof raw?.bgImageBlur === "number" && Number.isFinite(raw.bgImageBlur)
        ? Math.min(24, Math.max(0, raw.bgImageBlur))
        : DEFAULT_THEME_CONFIG.bgImageBlur ?? 4,
  };
}

export function applyThemeVariables(rawTheme?: Partial<ThemeConfig> | null): void {
  if (typeof document === "undefined") return;
  const t = normalizeThemeConfig(rawTheme);
  const root = document.documentElement;
  const isLight =
    t.presetId.startsWith("light-") || isLightHexColor(t.bg);
  const videoContrast = getContrastTextHex(t.videoAccent);
  const musicContrast = getContrastTextHex(t.musicAccent);

  // Core theme tokens (strictly Black / Soft White / Grey shades / Red)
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
  root.style.setProperty("--star-gold", isLight ? "#181818" : "#e5e5e5");
  root.style.setProperty("--topbar-bg", t.bg);
  root.style.setProperty("--playerbar-bg", t.bg);
  root.style.setProperty("--ui-radius", `${t.uiRadius}px`);
  root.style.setProperty("--glass-blur", `${t.glassBlur}px`);
  root.style.setProperty("--ui-scale", `${t.fontScale}%`);
  root.style.setProperty("--glow-intensity", `${(t.glowIntensity ?? 20) / 100}`);

  const cleanBgImg = (t.bgImage || "").trim();
  const hasBgImg = cleanBgImg.length > 0;
  root.style.setProperty(
    "--theme-bg-image",
    hasBgImg ? `url("${cleanBgImg.replace(/"/g, '\\"')}")` : "none"
  );
  root.style.setProperty("--theme-bg-opacity", `${((t.bgImageOpacity ?? 32) / 100).toFixed(2)}`);
  root.style.setProperty("--theme-bg-blur", `${t.bgImageBlur ?? 4}px`);
  root.dataset.hasBgImage = hasBgImg ? "true" : "false";

  // Unified semantic design tokens (zero bluish-slate tints — pure neutral stone/black/grey/red)
  root.style.setProperty("--bg-app", hasBgImg ? hexToRgba(t.bg, isLight ? 0.78 : 0.72) : t.bg);
  root.style.setProperty("--bg-sidebar", hasBgImg ? hexToRgba(t.sidebarBg, isLight ? 0.86 : 0.82) : t.sidebarBg);
  root.style.setProperty("--bg-content", hasBgImg ? hexToRgba(t.sidebarBg, isLight ? 0.84 : 0.8) : t.sidebarBg);
  root.style.setProperty("--bg-surface", t.surface);
  root.style.setProperty("--bg-surface-hover", t.surfaceHover);
  root.style.setProperty("--bg-selected", isLight ? "#d2cec5" : "#333333");
  root.style.setProperty("--bg-popover", isLight ? "#f1efe9" : "#222222");
  root.style.setProperty("--bg-elevated", isLight ? "#f1efe9" : "#181818");
  root.style.setProperty("--bg-overlay", isLight ? "rgba(241, 239, 233, 0.96)" : "rgba(24, 24, 24, 0.96)");
  root.style.setProperty("--bg-input", isLight ? "#e8e5df" : "#181818");
  root.style.setProperty("--surface-subtle", isLight ? "rgba(0, 0, 0, 0.045)" : "rgba(255, 255, 255, 0.05)");
  root.style.setProperty("--surface-alt", isLight ? "rgba(0, 0, 0, 0.07)" : "#1f1f1f");
  root.style.setProperty("--text-primary", t.text);
  root.style.setProperty("--text-secondary", isLight ? "#363636" : "#b3b3b3");
  root.style.setProperty("--text-muted", t.muted);
  root.style.setProperty("--icon-disabled", isLight ? "#8a8a8a" : "#555555");
  root.style.setProperty("--border-subtle", t.border);
  root.style.setProperty("--border-strong", isLight ? "rgba(0, 0, 0, 0.24)" : "#3c3c3c");
  root.style.setProperty("--video-accent-soft", hexToRgba(t.videoAccent, isLight ? 0.14 : 0.18));
  root.style.setProperty("--music-accent-soft", hexToRgba(t.musicAccent, isLight ? 0.14 : 0.18));
  root.style.setProperty("--video-accent-contrast", videoContrast);
  root.style.setProperty("--music-accent-contrast", musicContrast);
  root.style.setProperty("--scrollbar-thumb", isLight ? "rgba(0, 0, 0, 0.24)" : "rgba(255, 255, 255, 0.22)");
  root.style.setProperty("--scrollbar-thumb-hover", isLight ? "rgba(0, 0, 0, 0.42)" : "rgba(255, 255, 255, 0.38)");
  root.style.setProperty("--overlay-scrim", isLight ? "rgba(0, 0, 0, 0.38)" : "rgba(0, 0, 0, 0.72)");
  root.style.setProperty("--shadow-elevated", isLight ? "0 14px 36px rgba(0, 0, 0, 0.16)" : "0 16px 40px rgba(0, 0, 0, 0.65)");
  root.style.setProperty("--danger", "#ef4444");
  root.style.setProperty("--danger-soft", "rgba(239, 68, 68, 0.16)");
  root.style.setProperty("--warning", "#ef4444");
  root.style.setProperty("--success", isLight ? "#181818" : "#f5f5f5");
  root.style.setProperty("--info", t.muted);

  root.dataset.themeMode = isLight ? "light" : "dark";
  root.style.colorScheme = isLight ? "light" : "dark";
  root.style.fontSize = `${(16 * t.fontScale) / 100}px`;
}
