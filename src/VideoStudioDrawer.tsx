import React, { useEffect, useRef, useState } from "react";
import {
  Activity,
  BookmarkPlus,
  Columns2,
  Crop,
  FlipHorizontal2,
  FolderOpen,
  Globe,
  Palette,
  RotateCcw,
  RotateCw,
  Save,
  Sparkles,
  Trash2,
  Video,
  X,
} from "lucide-react";
import { VideoAspectPreset } from "./IgneelVideoPlayer";
import {
  BUILT_IN_LUTS,
  ColorWheelValue,
  CustomCubeLut,
  DebandLevel,
  StudioScopeMode,
  ToneMapMode,
  VideoStudioProfile,
  VideoStudioSavedPreset,
  isVideoStudioModified,
  parseCubeLutFile,
} from "./videoStudioConfig";

interface VideoStudioDrawerProps {
  open: boolean;
  inFullscreen?: boolean;
  videoEl: HTMLVideoElement | null;
  mediaTitle: string;
  canUsePerVideoScope: boolean;
  scopeMode: StudioScopeMode;
  onChangeScopeMode: (m: StudioScopeMode) => void;
  profile: VideoStudioProfile;
  onChangeProfile: (patch: Partial<VideoStudioProfile>) => void;
  onResetProfile: () => void;
  splitEnabled: boolean;
  onToggleSplit: () => void;
  customLuts: CustomCubeLut[];
  onAddCustomLut: (lut: CustomCubeLut) => void;
  onDeleteCustomLut: (id: string) => void;
  savedPresets: VideoStudioSavedPreset[];
  onSavePreset: (name: string) => void;
  onApplyPreset: (preset: VideoStudioSavedPreset) => void;
  onDeletePreset: (id: string) => void;
  // Shared live Geometry state from IgneelVideoPlayer
  aspectPreset: VideoAspectPreset;
  onChangeAspectPreset: (a: VideoAspectPreset) => void;
  zoomLevel: number;
  onChangeZoomLevel: (z: number) => void;
  panOffset: { x: number; y: number };
  onResetPan: () => void;
  rotationDeg: number;
  onRotate90: () => void;
  flipHorizontal: boolean;
  onToggleFlip: () => void;
  onResetGeometry: () => void;
  onDetectBlackBarsNow: () => void;
  detectedCropZoom: number | null;
  onClose: () => void;
}

type StudioTab = "grade" | "enhance" | "geometry";

interface StudioSliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue: number;
  formatValue?: (v: number) => string;
  onChange: (v: number) => void;
}

const StudioSliderRow: React.FC<StudioSliderRowProps> = ({
  label,
  value,
  min,
  max,
  step = 1,
  defaultValue,
  formatValue,
  onChange,
}) => (
  <div className="ytp-studio-slider-row">
    <div className="ytp-studio-slider-head">
      <span>{label}</span>
      <button
        type="button"
        className={`ytp-studio-val-btn ${value !== defaultValue ? "modified" : ""}`}
        title="Click to reset this slider"
        onClick={() => onChange(defaultValue)}
      >
        {formatValue ? formatValue(value) : value}
      </button>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onDoubleClick={() => onChange(defaultValue)}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  </div>
);

interface ColorWheelControlProps {
  title: string;
  value: ColorWheelValue;
  onChange: (next: ColorWheelValue) => void;
}

const ColorWheelControl: React.FC<ColorWheelControlProps> = ({ title, value, onChange }) => {
  const wheelRef = useRef<HTMLDivElement | null>(null);

  const updateFromPointer = (clientX: number, clientY: number) => {
    const el = wheelRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const r = rect.width / 2 - 5;
    let dx = (clientX - cx) / Math.max(1, r);
    let dy = (cy - clientY) / Math.max(1, r); // positive Y up -> green tint
    const mag = Math.hypot(dx, dy);
    if (mag > 1) {
      dx /= mag;
      dy /= mag;
    }
    onChange({
      ...value,
      x: Number(dx.toFixed(3)),
      y: Number(dy.toFixed(3)),
    });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    updateFromPointer(e.clientX, e.clientY);

    const onMove = (ev: PointerEvent) => updateFromPointer(ev.clientX, ev.clientY);
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const puckLeftPct = 50 + value.x * 42;
  const puckTopPct = 50 - value.y * 42;
  const modified = Math.abs(value.x) > 0.01 || Math.abs(value.y) > 0.01 || Math.abs(value.master) > 0.01;

  return (
    <div className="ytp-studio-wheel-card">
      <div className="ytp-studio-wheel-head">
        <span>{title}</span>
        {modified && (
          <button
            type="button"
            className="ytp-studio-mini-link"
            onClick={() => onChange({ x: 0, y: 0, master: 0 })}
          >
            Reset
          </button>
        )}
      </div>
      <div
        ref={wheelRef}
        className="ytp-studio-wheel-disc"
        onPointerDown={handlePointerDown}
        onDoubleClick={() => onChange({ ...value, x: 0, y: 0 })}
        title="Drag to shift tint • Double-click to center"
      >
        <span className="ytp-studio-wheel-cross h" />
        <span className="ytp-studio-wheel-cross v" />
        <span
          className="ytp-studio-wheel-puck"
          style={{ left: `${puckLeftPct}%`, top: `${puckTopPct}%` }}
        />
      </div>
      <input
        type="range"
        className="ytp-studio-wheel-luma"
        min={-0.6}
        max={0.6}
        step={0.02}
        value={value.master}
        title={`${title} master brightness`}
        onDoubleClick={() => onChange({ ...value, master: 0 })}
        onChange={(e) => onChange({ ...value, master: Number(e.target.value) })}
      />
    </div>
  );
};

export const VideoStudioDrawer: React.FC<VideoStudioDrawerProps> = ({
  open,
  inFullscreen = false,
  videoEl,
  mediaTitle,
  canUsePerVideoScope,
  scopeMode,
  onChangeScopeMode,
  profile,
  onChangeProfile,
  onResetProfile,
  splitEnabled,
  onToggleSplit,
  customLuts,
  onAddCustomLut,
  onDeleteCustomLut,
  savedPresets,
  onSavePreset,
  onApplyPreset,
  onDeletePreset,
  aspectPreset,
  onChangeAspectPreset,
  zoomLevel,
  onChangeZoomLevel,
  panOffset,
  onResetPan,
  rotationDeg,
  onRotate90,
  flipHorizontal,
  onToggleFlip,
  onResetGeometry,
  onDetectBlackBarsNow,
  detectedCropZoom,
  onClose,
}) => {
  const [tab, setTab] = useState<StudioTab>("grade");
  const [saveOpen, setSaveOpen] = useState(false);
  const [presetName, setPresetName] = useState("");
  const [lutError, setLutError] = useState<string | null>(null);
  const [scopeError, setScopeError] = useState(false);

  const scopeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cubeInputRef = useRef<HTMLInputElement | null>(null);

  // Live RGB Histogram & Luminance Waveform scope sampler
  useEffect(() => {
    if (!open) return;
    let rafId = 0;
    let lastDraw = 0;

    if (!sampleCanvasRef.current) {
      const sc = document.createElement("canvas");
      sc.width = 128;
      sc.height = 72;
      sampleCanvasRef.current = sc;
    }

    const renderScopes = (ts: number) => {
      rafId = requestAnimationFrame(renderScopes);
      if (ts - lastDraw < 75) return; // ~13 fps to stay super light on CPU
      lastDraw = ts;

      const out = scopeCanvasRef.current;
      const sampleCanvas = sampleCanvasRef.current;
      if (!out || !sampleCanvas || !videoEl || videoEl.readyState < 2 || videoEl.videoWidth === 0) {
        return;
      }

      const sctx = sampleCanvas.getContext("2d", { willReadFrequently: true });
      const ctx = out.getContext("2d");
      if (!sctx || !ctx) return;

      try {
        sctx.drawImage(videoEl, 0, 0, sampleCanvas.width, sampleCanvas.height);
        const img = sctx.getImageData(0, 0, sampleCanvas.width, sampleCanvas.height);
        if (scopeError) setScopeError(false);

        const w = out.width;
        const h = out.height;
        const data = img.data;
        const sw = sampleCanvas.width;
        const sh = sampleCanvas.height;

        const rBins = new Uint16Array(64);
        const gBins = new Uint16Array(64);
        const bBins = new Uint16Array(64);
        for (let i = 0; i < data.length; i += 4) {
          rBins[data[i] >> 2]++;
          gBins[data[i + 1] >> 2]++;
          bBins[data[i + 2] >> 2]++;
        }

        let maxBin = 1;
        for (let i = 1; i < 63; i++) {
          maxBin = Math.max(maxBin, rBins[i], gBins[i], bBins[i]);
        }

        const cs = getComputedStyle(document.documentElement);
        const scopeBg = cs.getPropertyValue("--bg-app").trim() || cs.getPropertyValue("--panel-bg").trim() || "#0b0b0e";
        const borderCol = cs.getPropertyValue("--border").trim() || "rgba(255,255,255,0.1)";
        const borderStrong = cs.getPropertyValue("--border-strong").trim() || "rgba(255,255,255,0.16)";
        const textCol = cs.getPropertyValue("--text-primary").trim() || cs.getPropertyValue("--text").trim() || "#f1f5f9";
        const mutedCol = cs.getPropertyValue("--text-muted").trim() || cs.getPropertyValue("--muted").trim() || "#a3a3a3";
        const isLightTheme = document.documentElement.dataset.themeMode === "light";

        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = scopeBg;
        ctx.fillRect(0, 0, w, h);

        const halfW = Math.floor(w * 0.5) - 3;
        const wfX0 = Math.floor(w * 0.5) + 3;
        const wfW = w - wfX0;

        // Subtle gridlines on both halves
        ctx.strokeStyle = borderCol;
        ctx.globalAlpha = 0.6;
        ctx.lineWidth = 1;
        [0.25, 0.5, 0.75].forEach((frac) => {
          const gy = Math.round(h * frac) + 0.5;
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.lineTo(halfW, gy);
          ctx.moveTo(wfX0, gy);
          ctx.lineTo(w, gy);
          ctx.stroke();
        });
        ctx.globalAlpha = 1;

        // Divider between Histogram and Waveform
        ctx.fillStyle = borderStrong;
        ctx.fillRect(halfW + 2, 0, 1, h);

        // Draw RGB overlaid histogram on Left
        ctx.save();
        ctx.globalCompositeOperation = isLightTheme ? "source-over" : "screen";
        const drawHistChannel = (bins: Uint16Array, stroke: string, fill: string) => {
          ctx.beginPath();
          ctx.moveTo(0, h);
          for (let i = 0; i < 64; i++) {
            const x = (i / 63) * halfW;
            const norm = Math.min(1, bins[i] / maxBin);
            const y = h - norm * (h - 14);
            ctx.lineTo(x, y);
          }
          ctx.lineTo(halfW, h);
          ctx.closePath();
          ctx.fillStyle = fill;
          ctx.fill();
          ctx.strokeStyle = stroke;
          ctx.lineWidth = 1.25;
          ctx.stroke();
        };
        drawHistChannel(rBins, "#ef4444", "rgba(239,68,68,0.22)");
        drawHistChannel(gBins, "#d4d4d4", "rgba(212,212,212,0.20)");
        drawHistChannel(bBins, "#737373", "rgba(115,115,115,0.24)");
        ctx.restore();

        // Draw Luminance Waveform on Right
        ctx.fillStyle = textCol;
        ctx.globalAlpha = isLightTheme ? 0.34 : 0.24;
        for (let sx = 0; sx < sw; sx += 2) {
          const px = wfX0 + Math.floor((sx / (sw - 1)) * (wfW - 1));
          for (let sy = 0; sy < sh; sy += 2) {
            const idx = (sy * sw + sx) * 4;
            const luma = 0.2126 * data[idx] + 0.7152 * data[idx + 1] + 0.0722 * data[idx + 2];
            const py = h - 4 - Math.round((luma / 255) * (h - 16));
            ctx.fillRect(px, py, 2, 1.5);
          }
        }
        ctx.globalAlpha = 1;

        // Scope headers
        ctx.fillStyle = mutedCol;
        ctx.font = '700 9px "Segoe UI", sans-serif';
        ctx.fillText("RGB HISTOGRAM", 6, 11);
        ctx.fillText("LUMA WAVEFORM", wfX0 + 6, 11);
      } catch {
        setScopeError(true);
      }
    };

    rafId = requestAnimationFrame(renderScopes);
    return () => cancelAnimationFrame(rafId);
  }, [open, videoEl, scopeError]);

  if (!open) return null;

  const handleImportCubeFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setLutError(null);
    try {
      const text = await file.text();
      const parsed = parseCubeLutFile(file.name, text);
      if (!parsed) {
        setLutError("Could not parse .cube LUT table.");
        return;
      }
      onAddCustomLut(parsed);
      onChangeProfile({ lutId: parsed.id, lutStrength: 100 });
    } catch {
      setLutError("Failed to read .cube LUT file.");
    }
  };

  const handleConfirmSavePreset = () => {
    const trimmed = presetName.trim();
    if (!trimmed) return;
    onSavePreset(trimmed);
    setPresetName("");
    setSaveOpen(false);
  };

  const modified = isVideoStudioModified(profile);

  return (
    <aside
      className={`ytp-studio-drawer ${inFullscreen ? "in-fullscreen" : ""}`}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      {/* Top Drawer Header */}
      <div className="ytp-studio-header">
        <div className="ytp-studio-title-wrap">
          <Palette size={15} className="ytp-studio-accent-ico" />
          <div>
            <div className="ytp-studio-title">
              Video Studio {modified && <span className="ytp-studio-dot" title="Active grading applied" />}
            </div>
            <div className="ytp-studio-sub" title={mediaTitle}>
              {scopeMode === "per_video" && canUsePerVideoScope ? "Per-Video Profile" : "Global Grade Profile"}
            </div>
          </div>
        </div>

        <div className="ytp-studio-header-btns">
          <button
            type="button"
            className={`ytp-studio-icon-btn ${splitEnabled ? "active" : ""}`}
            onClick={onToggleSplit}
            title="Toggle Before / After Split-Screen Comparison"
          >
            <Columns2 size={14} />
          </button>
          <button
            type="button"
            className="ytp-studio-icon-btn"
            onClick={() => setSaveOpen((o) => !o)}
            title="Save Grade as Preset"
          >
            <BookmarkPlus size={14} />
          </button>
          <button
            type="button"
            className="ytp-studio-icon-btn"
            onClick={() => {
              onResetProfile();
              onResetGeometry();
            }}
            title="Reset Grade, Enhancements & Geometry"
          >
            <RotateCcw size={14} />
          </button>
          <button
            type="button"
            className="ytp-studio-icon-btn"
            onClick={onClose}
            title="Collapse Video Studio"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      {/* Scope Bar: Global vs Per-Video & Save Input */}
      <div className="ytp-studio-scope-strip">
        <div className="ytp-studio-scope-pills">
          <button
            type="button"
            className={scopeMode === "global" ? "active" : ""}
            onClick={() => onChangeScopeMode("global")}
            title="Apply grade globally across videos"
          >
            <Globe size={11} /> Global
          </button>
          <button
            type="button"
            disabled={!canUsePerVideoScope}
            className={scopeMode === "per_video" ? "active" : ""}
            onClick={() => onChangeScopeMode("per_video")}
            title="Save an independent grade profile just for this video"
          >
            <Video size={11} /> This Video
          </button>
        </div>
        <button
          type="button"
          className={`ytp-studio-split-pill ${splitEnabled ? "active" : ""}`}
          onClick={onToggleSplit}
        >
          <Columns2 size={11} /> {splitEnabled ? "Split ON" : "Before / After"}
        </button>
      </div>

      {saveOpen && (
        <div className="ytp-studio-save-row">
          <input
            type="text"
            autoFocus
            placeholder="Preset name (e.g. Moody Anime)..."
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleConfirmSavePreset();
              if (e.key === "Escape") setSaveOpen(false);
            }}
          />
          <button type="button" className="ytp-studio-save-btn" onClick={handleConfirmSavePreset}>
            <Save size={12} /> Save
          </button>
        </div>
      )}

      {/* Live Video Scopes (Histogram & Waveform) */}
      <div className="ytp-studio-scopes-box">
        <canvas ref={scopeCanvasRef} width={396} height={94} className="ytp-studio-scopes-canvas" />
        {scopeError && (
          <div className="ytp-studio-scope-fallback">
            <Activity size={13} />
            <span>Scopes available for local media files</span>
          </div>
        )}
      </div>

      {/* Drawer Section Tabs */}
      <div className="ytp-studio-tabs">
        <button type="button" className={tab === "grade" ? "active" : ""} onClick={() => setTab("grade")}>
          <Palette size={13} /> Color Grade
        </button>
        <button type="button" className={tab === "enhance" ? "active" : ""} onClick={() => setTab("enhance")}>
          <Sparkles size={13} /> Enhance
        </button>
        <button type="button" className={tab === "geometry" ? "active" : ""} onClick={() => setTab("geometry")}>
          <Crop size={13} /> Geometry
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="ytp-studio-body">
        {tab === "grade" && (
          <>
            {/* Visual LUT Strip */}
            <div className="ytp-studio-section">
              <div className="ytp-studio-sec-head">
                <span>LUTs &amp; Film Looks</span>
                <button
                  type="button"
                  className="ytp-studio-mini-link"
                  onClick={() => cubeInputRef.current?.click()}
                  title="Import Adobe/DaVinci .cube LUT file"
                >
                  <FolderOpen size={11} /> Import .cube
                </button>
                <input
                  ref={cubeInputRef}
                  type="file"
                  accept=".cube,.txt"
                  style={{ display: "none" }}
                  onChange={handleImportCubeFile}
                />
              </div>

              {lutError && <div className="ytp-studio-err">{lutError}</div>}

              <div className="ytp-studio-lut-strip">
                {BUILT_IN_LUTS.map((lut) => (
                  <button
                    key={lut.id}
                    type="button"
                    className={`ytp-studio-lut-card ${profile.lutId === lut.id ? "active" : ""}`}
                    onClick={() => onChangeProfile({ lutId: lut.id })}
                    title={lut.tagline}
                  >
                    <span className="ytp-studio-lut-swatch" style={{ background: lut.swatchGradient }} />
                    <span className="ytp-studio-lut-name">{lut.name}</span>
                  </button>
                ))}
                {customLuts.map((cl) => (
                  <div
                    key={cl.id}
                    className={`ytp-studio-lut-card custom ${profile.lutId === cl.id ? "active" : ""}`}
                  >
                    <button
                      type="button"
                      className="ytp-studio-lut-hit"
                      onClick={() => onChangeProfile({ lutId: cl.id })}
                      title={`${cl.name} (${cl.size}pt .cube LUT)`}
                    >
                      <span
                        className="ytp-studio-lut-swatch"
                        style={{ background: "linear-gradient(135deg, #1f1f1f 0%, #dc2626 100%)" }}
                      />
                      <span className="ytp-studio-lut-name">{cl.name}</span>
                    </button>
                    <button
                      type="button"
                      className="ytp-studio-lut-del"
                      title="Delete custom LUT"
                      onClick={() => onDeleteCustomLut(cl.id)}
                    >
                      <Trash2 size={10} />
                    </button>
                  </div>
                ))}
              </div>

              {profile.lutId !== "flat" && (
                <StudioSliderRow
                  label="LUT Intensity"
                  value={profile.lutStrength}
                  min={0}
                  max={100}
                  defaultValue={100}
                  formatValue={(v) => `${v}%`}
                  onChange={(v) => onChangeProfile({ lutStrength: v })}
                />
              )}

              {savedPresets.length > 0 && (
                <div className="ytp-studio-saved-pills">
                  {savedPresets.map((p) => (
                    <div key={p.id} className="ytp-studio-saved-pill">
                      <button type="button" onClick={() => onApplyPreset(p)}>
                        {p.name}
                      </button>
                      <button
                        type="button"
                        className="del"
                        onClick={() => onDeletePreset(p.id)}
                        title="Delete preset"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 3-Way Color Balance Wheels */}
            <div className="ytp-studio-section">
              <div className="ytp-studio-sec-head">
                <span>3-Way Color Balance</span>
              </div>
              <div className="ytp-studio-wheels-grid">
                <ColorWheelControl
                  title="Lift"
                  value={profile.lift}
                  onChange={(lift) => onChangeProfile({ lift })}
                />
                <ColorWheelControl
                  title="Gamma"
                  value={profile.gamma}
                  onChange={(gamma) => onChangeProfile({ gamma })}
                />
                <ColorWheelControl
                  title="Gain"
                  value={profile.gain}
                  onChange={(gain) => onChangeProfile({ gain })}
                />
              </div>
            </div>

            {/* Primary Grading Sliders */}
            <div className="ytp-studio-section">
              <div className="ytp-studio-sec-head">
                <span>Tone &amp; Color</span>
              </div>
              <StudioSliderRow
                label="Exposure"
                value={profile.exposure}
                min={-100}
                max={100}
                defaultValue={0}
                formatValue={(v) => `${v > 0 ? "+" : ""}${v}`}
                onChange={(exposure) => onChangeProfile({ exposure })}
              />
              <StudioSliderRow
                label="Contrast"
                value={profile.contrast}
                min={50}
                max={150}
                defaultValue={100}
                formatValue={(v) => `${v}%`}
                onChange={(contrast) => onChangeProfile({ contrast })}
              />
              <StudioSliderRow
                label="Saturation"
                value={profile.saturation}
                min={0}
                max={200}
                defaultValue={100}
                formatValue={(v) => `${v}%`}
                onChange={(saturation) => onChangeProfile({ saturation })}
              />
              <StudioSliderRow
                label="Vibrance"
                value={profile.vibrance}
                min={-100}
                max={100}
                defaultValue={0}
                formatValue={(v) => `${v > 0 ? "+" : ""}${v}`}
                onChange={(vibrance) => onChangeProfile({ vibrance })}
              />
              <StudioSliderRow
                label="Highlights"
                value={profile.highlights}
                min={-100}
                max={100}
                defaultValue={0}
                formatValue={(v) => `${v > 0 ? "+" : ""}${v}`}
                onChange={(highlights) => onChangeProfile({ highlights })}
              />
              <StudioSliderRow
                label="Shadows"
                value={profile.shadows}
                min={-100}
                max={100}
                defaultValue={0}
                formatValue={(v) => `${v > 0 ? "+" : ""}${v}`}
                onChange={(shadows) => onChangeProfile({ shadows })}
              />
              <StudioSliderRow
                label="Temperature"
                value={profile.temperature}
                min={-100}
                max={100}
                defaultValue={0}
                formatValue={(v) => (v === 0 ? "0" : v > 0 ? `+${v} Warm` : `${v} Cool`)}
                onChange={(temperature) => onChangeProfile({ temperature })}
              />
              <StudioSliderRow
                label="Tint"
                value={profile.tint}
                min={-100}
                max={100}
                defaultValue={0}
                formatValue={(v) => (v === 0 ? "0" : v > 0 ? `+${v} Grn` : `${v} Mag`)}
                onChange={(tint) => onChangeProfile({ tint })}
              />
            </div>
          </>
        )}

        {tab === "enhance" && (
          <div className="ytp-studio-section">
            <div className="ytp-studio-sec-head">
              <span>Detail &amp; Signal Restoration</span>
            </div>
            <StudioSliderRow
              label="Detail / Sharpness"
              value={profile.sharpness}
              min={0}
              max={100}
              defaultValue={0}
              formatValue={(v) => `${v}%`}
              onChange={(sharpness) => onChangeProfile({ sharpness })}
            />
            <StudioSliderRow
              label="Denoise Filter"
              value={profile.denoise}
              min={0}
              max={100}
              defaultValue={0}
              formatValue={(v) => `${v}%`}
              onChange={(denoise) => onChangeProfile({ denoise })}
            />

            <div className="ytp-studio-segmented-block">
              <div className="ytp-studio-slider-head">
                <span>Deband Filter</span>
                <strong className="ytp-studio-seg-val">{profile.deband.toUpperCase()}</strong>
              </div>
              <div className="ytp-studio-seg-row">
                {(["off", "low", "medium", "high"] as DebandLevel[]).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    className={profile.deband === lvl ? "active" : ""}
                    onClick={() => onChangeProfile({ deband: lvl })}
                  >
                    {lvl === "off" ? "Off" : lvl === "low" ? "Low" : lvl === "medium" ? "Medium" : "High"}
                  </button>
                ))}
              </div>
            </div>

            <div className="ytp-studio-segmented-block">
              <div className="ytp-studio-slider-head">
                <span>Tone Mapping &amp; Dynamic Range</span>
              </div>
              <div className="ytp-studio-seg-row">
                {(
                  [
                    { id: "off", label: "Off" },
                    { id: "hdr_sdr", label: "HDR → SDR" },
                    { id: "night_drc", label: "Night DRC" },
                  ] as { id: ToneMapMode; label: string }[]
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={profile.toneMap === item.id ? "active" : ""}
                    onClick={() => onChangeProfile({ toneMap: item.id })}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              {profile.toneMap !== "off" && (
                <StudioSliderRow
                  label={profile.toneMap === "hdr_sdr" ? "Highlight Roll-Off" : "Shadow Lift"}
                  value={profile.toneMapStrength}
                  min={10}
                  max={100}
                  defaultValue={75}
                  formatValue={(v) => `${v}%`}
                  onChange={(toneMapStrength) => onChangeProfile({ toneMapStrength })}
                />
              )}
            </div>
          </div>
        )}

        {tab === "geometry" && (
          <div className="ytp-studio-section">
            <div className="ytp-studio-segmented-block">
              <div className="ytp-studio-slider-head">
                <span>Aspect Ratio</span>
                <strong className="ytp-studio-seg-val">{aspectPreset.toUpperCase()}</strong>
              </div>
              <div className="ytp-geom-chips">
                {(["auto", "16:9", "21:9", "2.39:1", "fit", "fill"] as VideoAspectPreset[]).map((ap) => (
                  <button
                    key={ap}
                    type="button"
                    className={aspectPreset === ap ? "active" : ""}
                    onClick={() => onChangeAspectPreset(ap)}
                  >
                    {ap === "auto" ? "Auto" : ap === "fit" ? "Fit" : ap === "fill" ? "Fill" : ap}
                  </button>
                ))}
              </div>
            </div>

            <StudioSliderRow
              label={`Zoom & Pan ${zoomLevel > 1.01 ? "(Drag video)" : "(Ctrl+Wheel)"}`}
              value={zoomLevel}
              min={1}
              max={3}
              step={0.05}
              defaultValue={1}
              formatValue={(v) => `${v.toFixed(2)}x`}
              onChange={(z) => {
                onChangeZoomLevel(z);
                if (z <= 1.01) onResetPan();
              }}
            />
            {(panOffset.x !== 0 || panOffset.y !== 0) && (
              <button type="button" className="ytp-ab-btn" onClick={onResetPan}>
                Re-center Pan
              </button>
            )}

            <div className="ytp-studio-segmented-block">
              <div className="ytp-studio-slider-head">
                <span>Orientation</span>
                <strong className="ytp-studio-seg-val">
                  {rotationDeg}°{flipHorizontal ? " • Mirrored" : ""}
                </strong>
              </div>
              <div className="ytp-geom-actions">
                <button
                  type="button"
                  className={`ytp-ab-btn ${rotationDeg !== 0 ? "set" : ""}`}
                  onClick={onRotate90}
                >
                  <RotateCw size={13} /> Rotate 90°
                </button>
                <button
                  type="button"
                  className={`ytp-ab-btn ${flipHorizontal ? "set" : ""}`}
                  onClick={onToggleFlip}
                >
                  <FlipHorizontal2 size={13} /> Flip H
                </button>
              </div>
            </div>

            <div className="ytp-studio-segmented-block">
              <div className="ytp-studio-slider-head">
                <span>Auto Black-Bar Crop</span>
                <button
                  type="button"
                  className={`ytp-studio-split-pill ${profile.autoCropBlackBars ? "active" : ""}`}
                  onClick={() =>
                    onChangeProfile({ autoCropBlackBars: !profile.autoCropBlackBars })
                  }
                >
                  {profile.autoCropBlackBars ? "Active" : "Off"}
                </button>
              </div>
              <div className="ytp-studio-sub">
                Automatically detects letterbox/pillarbox black bars on playback frames and crops cleanly.
                {profile.autoCropBlackBars && detectedCropZoom && detectedCropZoom > 1.01
                  ? ` (Crop zoom: ${detectedCropZoom.toFixed(2)}x)`
                  : ""}
              </div>
              <button type="button" className="ytp-ab-btn" onClick={onDetectBlackBarsNow}>
                <Crop size={13} /> Detect Black Bars Now
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
