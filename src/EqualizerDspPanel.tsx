import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  BookmarkPlus,
  Headphones,
  RotateCcw,
  Save,
  Sliders,
  Sparkles,
  Speaker,
  Trash2,
  Volume2,
  Waves,
  X,
} from "lucide-react";
import { AudioChannelMode, AudioOutputOption } from "./IgneelVideoPlayer";
import {
  AUTO_EQ_PROFILES,
  CustomSavedPreset,
  DSP_BUILT_IN_PRESETS,
  DspProfileSettings,
  EQ_10_FREQS,
  EQ_31_FREQS,
  EqMode,
  ParametricBand,
  ParametricFilterType,
  Spatial8DLayerConfig,
  Spatial8DLayerId,
  Spatial8DLayersConfig,
  computeTotalResponseDbAtFreq,
  createDefaultSpatial8DLayers,
  downsample31To10Gains,
  formatHzLabel,
  interpolate10To31Gains,
} from "./dspConfig";

interface EqualizerDspPanelProps {
  variant: "video" | "music";
  title: string;
  subtitle: string;
  dsp: DspProfileSettings;
  boostPct: number;
  channelMode: AudioChannelMode;
  audioOutputs: AudioOutputOption[];
  selectedSinkId: string;
  analyserNode: AnalyserNode | null;
  isAudioPlaying: boolean;
  spatial8DEnabled?: boolean;
  spatial8DSpeed?: number;
  spatial8DDistance?: number;
  spatial8DLayers?: Spatial8DLayersConfig;
  customPresets: CustomSavedPreset[];
  onChangeDsp: (patch: Partial<DspProfileSettings>) => void;
  onResetDsp: () => void;
  onChangeBoostPct: (pct: number) => void;
  onChangeChannelMode: (mode: AudioChannelMode) => void;
  onSelectSinkId: (id: string) => void;
  onChangeSpatial8D?: (enabled: boolean, speed: number, distance: number) => void;
  onChangeSpatial8DLayers?: (layers: Spatial8DLayersConfig) => void;
  onSaveCustomPreset: (name: string) => void;
  onDeleteCustomPreset: (id: string) => void;
}

const LOG_MIN = Math.log10(20);
const LOG_MAX = Math.log10(20000);
const GRID_FREQS = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];

function freqToNormX(f: number): number {
  return (Math.log10(Math.max(20, Math.min(20000, f))) - LOG_MIN) / (LOG_MAX - LOG_MIN);
}

function normXToFreq(nx: number): number {
  const clamped = Math.max(0, Math.min(1, nx));
  return Math.pow(10, LOG_MIN + clamped * (LOG_MAX - LOG_MIN));
}

function formatDb(val: number): string {
  const rounded = Math.round(val * 10) / 10;
  if (Math.abs(rounded) < 0.05) return "0.0 dB";
  return `${rounded > 0 ? "+" : ""}${rounded.toFixed(1)} dB`;
}

function formatBalanceLabel(bal: number): string {
  const pct = Math.round(bal * 100);
  if (Math.abs(pct) <= 2) return "Center";
  return pct < 0 ? `L ${Math.abs(pct)}%` : `R ${pct}%`;
}

interface VerticalDbFaderProps {
  freqHz: number;
  value: number;
  range: number;
  disabled?: boolean;
  compact?: boolean;
  onChange: (nextVal: number) => void;
  onHoverInfo: (info: { freq: string; db: number } | null) => void;
}

const VerticalDbFader: React.FC<VerticalDbFaderProps> = ({
  freqHz,
  value,
  range,
  disabled,
  compact,
  onChange,
  onHoverInfo,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const clamped = Math.max(-range, Math.min(range, value));
  const norm = (clamped + range) / (range * 2); // 0 bottom -> 1 top
  const pct = norm * 100;
  const zeroPct = 50;
  const fillBottom = Math.min(pct, zeroPct);
  const fillHeight = Math.abs(pct - zeroPct);
  const freqLabel = formatHzLabel(freqHz, true);

  const computeFromY = (clientY: number) => {
    const el = trackRef.current;
    if (!el) return value;
    const rect = el.getBoundingClientRect();
    if (rect.height <= 0) return value;
    const ratio = 1 - Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    const raw = -range + ratio * (range * 2);
    const snapped = Math.round(raw * 2) / 2;
    return Math.abs(snapped) < 0.26 ? 0 : snapped;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || disabled) return;
    e.preventDefault();
    setDragging(true);
    const first = computeFromY(e.clientY);
    onChange(first);
    onHoverInfo({ freq: formatHzLabel(freqHz, false), db: first });

    const onMove = (ev: PointerEvent) => {
      const next = computeFromY(ev.clientY);
      onChange(next);
      onHoverInfo({ freq: formatHzLabel(freqHz, false), db: next });
    };
    const onUp = () => {
      setDragging(false);
      onHoverInfo(null);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  return (
    <div
      className={`dsp-vfader ${compact ? "compact" : ""} ${dragging ? "dragging" : ""} ${disabled ? "disabled" : ""}`}
      onMouseEnter={() => onHoverInfo({ freq: formatHzLabel(freqHz, false), db: clamped })}
      onMouseLeave={() => {
        if (!dragging) onHoverInfo(null);
      }}
      onWheel={(e) => {
        if (disabled) return;
        e.preventDefault();
        const step = e.deltaY < 0 ? 0.5 : -0.5;
        const next = Math.max(-range, Math.min(range, Math.round((clamped + step) * 2) / 2));
        onChange(next);
        onHoverInfo({ freq: formatHzLabel(freqHz, false), db: next });
      }}
      title={`${formatHzLabel(freqHz, false)}: ${formatDb(clamped)} (double-click to reset)`}
    >
      <span className={`dsp-vfader-db ${Math.abs(clamped) >= 0.1 ? "nonzero" : ""}`}>
        {clamped > 0 ? `+${clamped.toFixed(1)}` : clamped.toFixed(1)}
      </span>
      <div
        ref={trackRef}
        className="dsp-vfader-track"
        onPointerDown={handlePointerDown}
        onDoubleClick={() => {
          if (!disabled) onChange(0);
        }}
      >
        <span className="dsp-vfader-zero" />
        <span
          className="dsp-vfader-fill"
          style={{ bottom: `${fillBottom}%`, height: `${fillHeight}%` }}
        />
        <span className="dsp-vfader-thumb" style={{ bottom: `${pct}%` }} />
      </div>
      <span className="dsp-vfader-freq">{freqLabel}</span>
    </div>
  );
};

const DspMiniSwitch: React.FC<{
  checked: boolean;
  onChange: () => void;
  title?: string;
}> = ({ checked, onChange, title }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    title={title}
    className={`dsp-mini-switch ${checked ? "on" : ""}`}
    onClick={onChange}
  >
    <span className="dsp-mini-switch-knob" />
  </button>
);

interface SpatialHeadVisualizerProps {
  variant: "video" | "music";
  dspEnabled: boolean;
  balance: number;
  channelMode: AudioChannelMode;
  spatialEnabled: boolean;
  spatialAmount: number;
  crossfeedEnabled: boolean;
  crossfeedAmount: number;
  spatial8DEnabled: boolean;
  spatial8DSpeed: number;
  spatial8DDistance: number;
  spatial8DLayers: Spatial8DLayersConfig;
}

const LAYER_PHASE_OFFSETS: Record<Spatial8DLayerId, number> = {
  middle: 0,
  top: (Math.PI * 2) / 3,
  down: (Math.PI * 4) / 3,
};

const LAYER_TAG: Record<Spatial8DLayerId, string> = {
  top: "T",
  middle: "M",
  down: "D",
};

const LAYER_META: { id: Spatial8DLayerId; label: string; badge: string }[] = [
  { id: "top", label: "Top Layer", badge: "Above Head" },
  { id: "middle", label: "Middle Layer", badge: "Ear Level" },
  { id: "down", label: "Down Layer", badge: "Below Head" },
];

const SpatialHeadVisualizer: React.FC<SpatialHeadVisualizerProps> = ({
  variant,
  dspEnabled,
  balance,
  channelMode,
  spatialEnabled,
  spatialAmount,
  crossfeedEnabled,
  crossfeedAmount,
  spatial8DEnabled,
  spatial8DSpeed,
  spatial8DDistance,
  spatial8DLayers,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let rafId = 0;

    const draw = (nowMs: number) => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(240, Math.floor(rect.width));
      const h = Math.max(128, Math.floor(rect.height));
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);

      const cs = getComputedStyle(document.documentElement);
      const accentHex =
        (variant === "video"
          ? cs.getPropertyValue("--yt-red")
          : cs.getPropertyValue("--sp-green")
        ).trim() || "#ffffff";
      const borderCol = cs.getPropertyValue("--border").trim() || "#2a2a2a";
      const mutedCol = cs.getPropertyValue("--muted").trim() || "#aaaaaa";
      const textCol = cs.getPropertyValue("--text").trim() || "#f1f1f1";
      const surfaceAltCol = cs.getPropertyValue("--surface-alt").trim() || "rgba(255, 255, 255, 0.09)";
      const panelCol = cs.getPropertyValue("--panel-bg").trim() || "#121212";

      ctx.clearRect(0, 0, w, h);
      const cx = w / 2;
      const cy = h / 2 + 2;
      const maxR = Math.min(w * 0.44, h * 0.43);
      const minR = 22;

      // Concentric room distance rings (Close 100% -> Far 200% -> Ultra 300%)
      [0.33, 0.66, 1.0].forEach((f) => {
        ctx.beginPath();
        ctx.arc(cx, cy, minR + (maxR - minR) * f, 0, Math.PI * 2);
        ctx.strokeStyle = borderCol;
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.stroke();
      });
      ctx.setLineDash([]);

      const activeLayerIds = (["top", "middle", "down"] as Spatial8DLayerId[]).filter(
        (id) => spatial8DLayers[id]?.enabled
      );
      const hasAny8DLayer = spatial8DEnabled && activeLayerIds.length > 0;

      // Active 8D distance orbit rings highlight (per active layer)
      if (hasAny8DLayer) {
        activeLayerIds.forEach((layerId) => {
          const distNorm = Math.max(0, Math.min(1, (spatial8DLayers[layerId]?.distance ?? spatial8DDistance) / 300));
          const lr = minR + (maxR - minR) * (0.18 + distNorm * 0.82);
          ctx.beginPath();
          ctx.arc(cx, cy, lr, 0, Math.PI * 2);
          ctx.strokeStyle = layerId === "middle" ? accentHex : layerId === "top" ? "#ffffff" : "#a3a3a3";
          ctx.globalAlpha = layerId === "middle" ? 0.35 : 0.24;
          ctx.lineWidth = 1.25;
          if (layerId === "down") ctx.setLineDash([2, 3]);
          ctx.stroke();
          ctx.setLineDash([]);
        });
        ctx.globalAlpha = 1;
      }

      // Compute effective Left / Right ear energy levels
      const effBal = dspEnabled ? Math.max(-1, Math.min(1, balance)) : 0;
      let leftPower = effBal > 0 ? Math.max(0.15, 1 - effBal * 0.85) : 1;
      let rightPower = effBal < 0 ? Math.max(0.15, 1 + effBal * 0.85) : 1;
      if (channelMode === "left") rightPower = 0.08;
      else if (channelMode === "right") leftPower = 0.08;

      // Live primary 8D orb angle
      const baseTheta = hasAny8DLayer
        ? (nowMs / 1000) * Math.max(0.05, spatial8DSpeed) * Math.PI * 2
        : -Math.PI / 2;
      const panShift = hasAny8DLayer ? Math.sin(baseTheta) : 0;
      if (hasAny8DLayer) {
        leftPower *= Math.max(0.25, 1 - Math.max(0, panShift) * 0.65);
        rightPower *= Math.max(0.25, 1 - Math.max(0, -panShift) * 0.65);
      }

      // 3D Spatial Surround stereo dispersion arcs on L & R sides
      const spatialNorm = dspEnabled && spatialEnabled ? spatialAmount / 100 : 0;
      if (spatialNorm > 0.02) {
        [0, 1].forEach((layer) => {
          const arcR = 26 + spatialNorm * 22 + layer * 8;
          ctx.strokeStyle = accentHex;
          ctx.lineWidth = 2;
          ctx.globalAlpha = (0.42 - layer * 0.16) * spatialNorm;
          ctx.beginPath();
          ctx.arc(cx, cy, arcR, Math.PI * 0.68, Math.PI * 1.32);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(cx, cy, arcR, -Math.PI * 0.32, Math.PI * 0.32);
          ctx.stroke();
        });
        ctx.globalAlpha = 1;
      }

      // Headphone Crossfeed acoustic bridge curve behind/through head
      const cfNorm = dspEnabled && crossfeedEnabled && channelMode === "stereo" ? crossfeedAmount / 100 : 0;
      if (cfNorm > 0.02) {
        ctx.beginPath();
        ctx.moveTo(cx - 17, cy);
        ctx.quadraticCurveTo(cx, cy - 28 - cfNorm * 12, cx + 17, cy);
        ctx.strokeStyle = "#d4d4d4";
        ctx.lineWidth = 1.4 + cfNorm * 1.4;
        ctx.globalAlpha = 0.25 + cfNorm * 0.55;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // Ear loudness rings (left ear & right ear)
      const earRadiusL = 7 + leftPower * 8;
      const earRadiusR = 7 + rightPower * 8;
      ctx.fillStyle = accentHex;
      ctx.globalAlpha = 0.22 * leftPower;
      ctx.beginPath();
      ctx.arc(cx - 17, cy, earRadiusL, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.22 * rightPower;
      ctx.beginPath();
      ctx.arc(cx + 17, cy, earRadiusR, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;

      // Center Listener Head Silhouette + Nose cone + Ears
      ctx.fillStyle = surfaceAltCol;
      ctx.strokeStyle = textCol;
      ctx.lineWidth = 1.6;
      // Headband / nose cue
      ctx.beginPath();
      ctx.moveTo(cx - 4, cy - 15);
      ctx.lineTo(cx, cy - 20);
      ctx.lineTo(cx + 4, cy - 15);
      ctx.stroke();
      // Head circle
      ctx.beginPath();
      ctx.arc(cx, cy, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Left & Right ears
      ctx.fillStyle = leftPower > 0.3 ? accentHex : mutedCol;
      ctx.fillRect(cx - 18, cy - 4, 4, 8);
      ctx.fillStyle = rightPower > 0.3 ? accentHex : mutedCol;
      ctx.fillRect(cx + 14, cy - 4, 4, 8);

      // Balance Focal Indicator (shifts visibly L <-> R when dragging balance or channel mode!)
      const balXOffset =
        channelMode === "left"
          ? -maxR * 0.72
          : channelMode === "right"
            ? maxR * 0.72
            : effBal * (maxR * 0.78);

      if (hasAny8DLayer) {
        // Orbiting 8D sound orbs for every active elevation layer (Top / Middle / Down)
        activeLayerIds.forEach((layerId) => {
          const layerCfg = spatial8DLayers[layerId];
          const distNorm = Math.max(0, Math.min(1, (layerCfg?.distance ?? spatial8DDistance) / 300));
          const layerOrbitR = minR + (maxR - minR) * (0.18 + distNorm * 0.82);
          const layerTheta = baseTheta + LAYER_PHASE_OFFSETS[layerId];
          const elevShift = layerId === "top" ? -6 : layerId === "down" ? 6 : 0;
          const orbColor = layerId === "middle" ? accentHex : layerId === "top" ? "#ffffff" : "#a3a3a3";

          for (let t = 6; t >= 0; t--) {
            const lagTheta = layerTheta - t * 0.17;
            const ox = cx + Math.sin(lagTheta) * layerOrbitR + balXOffset * 0.35;
            const oy = cy - Math.cos(lagTheta) * layerOrbitR * 0.8 + elevShift;
            ctx.beginPath();
            ctx.arc(ox, oy, t === 0 ? 7.2 : Math.max(1.8, 4.8 - t * 0.55), 0, Math.PI * 2);
            ctx.fillStyle = orbColor;
            ctx.globalAlpha = t === 0 ? 0.96 : (1 - t / 7) * 0.32;
            ctx.fill();
            if (t === 0) {
              ctx.globalAlpha = 1;
              ctx.font = '700 8px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
              ctx.fillStyle = "#000000";
              ctx.textAlign = "center";
              ctx.fillText(LAYER_TAG[layerId], ox, oy + 2.8);
            }
          }
        });
        ctx.globalAlpha = 1;
      } else {
        // Live Stereo / Balance Focal Dot on front arc
        const fx = cx + balXOffset;
        const fy = cy - minR - (1 - Math.abs(effBal)) * 12;
        ctx.strokeStyle = accentHex;
        ctx.globalAlpha = 0.45;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(cx, cy - 16);
        ctx.lineTo(fx, fy);
        ctx.stroke();
        ctx.globalAlpha = 1;

        ctx.beginPath();
        ctx.arc(fx, fy, 6, 0, Math.PI * 2);
        ctx.fillStyle = accentHex;
        ctx.fill();
        ctx.strokeStyle = panelCol;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      // Corner orientation & status labels
      ctx.font = '700 10px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillStyle = mutedCol;
      ctx.textAlign = "left";
      ctx.fillText("L", 8, cy + 4);
      ctx.textAlign = "right";
      ctx.fillText("R", w - 8, cy + 4);

      ctx.textAlign = "center";
      ctx.fillStyle = mutedCol;
      const modeDesc = hasAny8DLayer
        ? `8D ${activeLayerIds.map((id) => LAYER_TAG[id]).join("+")} • ${Math.round(spatial8DDistance)}%`
        : spatial8DEnabled
          ? "8D Active (Select Layer)"
          : Math.abs(effBal) > 0.02
            ? `Balance ${effBal < 0 ? `L ${Math.round(Math.abs(effBal) * 100)}%` : `R ${Math.round(effBal * 100)}%`}`
            : spatialNorm > 0.02
              ? `Wide Stage ${spatialAmount}%`
              : cfNorm > 0.02
                ? `Crossfeed ${crossfeedAmount}%`
                : channelMode === "mono"
                  ? "Centered Mono"
                  : "Centered Stereo";
      ctx.fillText(modeDesc, cx, h - 6);

      ctx.restore();
      if (hasAny8DLayer) {
        rafId = requestAnimationFrame(draw);
      }
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [
    variant,
    dspEnabled,
    balance,
    channelMode,
    spatialEnabled,
    spatialAmount,
    crossfeedEnabled,
    crossfeedAmount,
    spatial8DEnabled,
    spatial8DSpeed,
    spatial8DDistance,
    spatial8DLayers,
  ]);

  return (
    <div className="dsp-head-vis-box">
      <canvas ref={canvasRef} className="dsp-head-canvas" />
    </div>
  );
};

export const EqualizerDspPanel: React.FC<EqualizerDspPanelProps> = ({
  variant,
  title,
  subtitle,
  dsp,
  boostPct,
  channelMode,
  audioOutputs,
  selectedSinkId,
  analyserNode,
  isAudioPlaying,
  spatial8DEnabled = false,
  spatial8DSpeed = 0.18,
  spatial8DDistance = 45,
  spatial8DLayers,
  customPresets,
  onChangeDsp,
  onResetDsp,
  onChangeBoostPct,
  onChangeChannelMode,
  onSelectSinkId,
  onChangeSpatial8D,
  onChangeSpatial8DLayers,
  onSaveCustomPreset,
  onDeleteCustomPreset,
}) => {
  const effectiveLayers: Spatial8DLayersConfig = useMemo(
    () => spatial8DLayers ?? createDefaultSpatial8DLayers(spatial8DDistance),
    [spatial8DLayers, spatial8DDistance]
  );

  const updateLayerField = <K extends keyof Spatial8DLayerConfig>(
    layerId: Spatial8DLayerId,
    field: K,
    value: Spatial8DLayerConfig[K]
  ) => {
    if (!onChangeSpatial8DLayers) return;
    const next: Spatial8DLayersConfig = {
      ...effectiveLayers,
      [layerId]: {
        ...effectiveLayers[layerId],
        [field]: value,
      },
    };
    onChangeSpatial8DLayers(next);
  };
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hoverBandInfo, setHoverBandInfo] = useState<{ freq: string; db: number } | null>(null);
  const [curveHover, setCurveHover] = useState<{ xPct: number; freqLabel: string; db: number } | null>(null);
  const [autoEqSearch, setAutoEqSearch] = useState("");
  const [savePromptOpen, setSavePromptOpen] = useState(false);
  const [newPresetName, setNewPresetName] = useState("");

  const applyBuiltInPreset = (presetId: string) => {
    const builtIn = DSP_BUILT_IN_PRESETS.find((p) => p.id === presetId);
    if (builtIn) {
      const gains10 = [...builtIn.gains10];
      const gains31 = interpolate10To31Gains(gains10);
      onChangeDsp({
        enabled: true,
        presetId: builtIn.id,
        graphic10Gains: gains10,
        graphic31Gains: gains31,
      });
      return;
    }
    const saved = customPresets.find((p) => p.id === presetId);
    if (saved) {
      onChangeDsp({
        enabled: true,
        presetId: saved.id,
        mode: saved.mode,
        gainRange: saved.gainRange,
        graphic10Gains: [...saved.graphic10Gains],
        graphic31Gains: [...saved.graphic31Gains],
        parametricBands: saved.parametricBands.map((b) => ({ ...b })),
        autoEqProfileId: saved.autoEqProfileId,
        autoEqStrength: saved.autoEqStrength,
        bassBoostEnabled: saved.bassBoostEnabled,
        bassBoostAmount: saved.bassBoostAmount,
        clarityEnabled: saved.clarityEnabled,
        clarityAmount: saved.clarityAmount,
        warmthEnabled: saved.warmthEnabled,
        warmthAmount: saved.warmthAmount,
        spatialEnabled: saved.spatialEnabled,
        spatialAmount: saved.spatialAmount,
        crossfeedEnabled: saved.crossfeedEnabled,
        crossfeedAmount: saved.crossfeedAmount,
      });
    }
  };

  const handleUpdateGraphic10 = (idx: number, nextDb: number) => {
    const next10 = [...dsp.graphic10Gains];
    next10[idx] = nextDb;
    onChangeDsp({
      presetId: "custom",
      graphic10Gains: next10,
      graphic31Gains: interpolate10To31Gains(next10),
    });
  };

  const handleUpdateGraphic31 = (idx: number, nextDb: number) => {
    const next31 = [...dsp.graphic31Gains];
    next31[idx] = nextDb;
    onChangeDsp({
      presetId: "custom",
      graphic31Gains: next31,
      graphic10Gains: downsample31To10Gains(next31),
    });
  };

  const handleUpdateParametric = (idx: number, patch: Partial<ParametricBand>) => {
    const next = dsp.parametricBands.map((b, i) => (i === idx ? { ...b, ...patch } : b));
    onChangeDsp({ presetId: "custom", parametricBands: next });
  };

  const handleFlattenBands = () => {
    if (dsp.mode === "graphic10" || dsp.mode === "graphic31") {
      onChangeDsp({
        presetId: "flat",
        graphic10Gains: Array(10).fill(0),
        graphic31Gains: Array(31).fill(0),
      });
    } else if (dsp.mode === "parametric") {
      onChangeDsp({
        presetId: "custom",
        parametricBands: dsp.parametricBands.map((b) => ({ ...b, gain: 0 })),
      });
    } else {
      onChangeDsp({ autoEqStrength: 100 });
    }
  };

  const handleSubmitSavePreset = () => {
    const trimmed = newPresetName.trim();
    if (!trimmed) return;
    onSaveCustomPreset(trimmed);
    setNewPresetName("");
    setSavePromptOpen(false);
  };

  const filteredAutoEqProfiles = useMemo(() => {
    const q = autoEqSearch.trim().toLowerCase();
    if (!q) return AUTO_EQ_PROFILES;
    return AUTO_EQ_PROFILES.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.target.toLowerCase().includes(q)
    );
  }, [autoEqSearch]);

  const activeAutoEq = useMemo(
    () => AUTO_EQ_PROFILES.find((p) => p.id === dsp.autoEqProfileId) ?? AUTO_EQ_PROFILES[0],
    [dsp.autoEqProfileId]
  );

  // Live Spectrum + Analytical EQ Response Curve Canvas Renderer
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let rafId = 0;
    let bins: Uint8Array<ArrayBuffer> | null = null;
    if (analyserNode) {
      bins = new Uint8Array(new ArrayBuffer(analyserNode.frequencyBinCount));
    }

    const draw = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(300, Math.floor(rect.width));
      const height = Math.max(140, Math.floor(rect.height));

      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);

      const cs = getComputedStyle(document.documentElement);
      const accentHex =
        (variant === "video"
          ? cs.getPropertyValue("--yt-red")
          : cs.getPropertyValue("--sp-green")
        ).trim() || "#ffffff";
      const borderCol = cs.getPropertyValue("--border").trim() || "#2a2a2a";
      const mutedCol = cs.getPropertyValue("--muted").trim() || "#aaaaaa";

      const padL = 38;
      const padR = 14;
      const padT = 14;
      const padB = 22;
      const plotW = width - padL - padR;
      const plotH = height - padT - padB;
      const midY = padT + plotH / 2;
      const range = dsp.gainRange || 12;

      ctx.clearRect(0, 0, width, height);

      // Horizontal dB gridlines
      const dbTicks = [range, range / 2, 0, -range / 2, -range];
      ctx.font = '600 10px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.textBaseline = "middle";
      dbTicks.forEach((dbVal) => {
        const y = padT + ((range - dbVal) / (range * 2)) * plotH;
        ctx.strokeStyle = dbVal === 0 ? mutedCol : borderCol;
        ctx.globalAlpha = dbVal === 0 ? 0.55 : 1;
        ctx.lineWidth = dbVal === 0 ? 1.2 : 0.7;
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(width - padR, y);
        ctx.stroke();
        ctx.globalAlpha = 1;

        ctx.fillStyle = mutedCol;
        ctx.textAlign = "right";
        const label = dbVal === 0 ? "0" : `${dbVal > 0 ? "+" : ""}${Math.round(dbVal)}`;
        ctx.fillText(label, padL - 6, y);
      });

      // Vertical log-frequency gridlines
      ctx.textBaseline = "top";
      GRID_FREQS.forEach((freq) => {
        const x = padL + freqToNormX(freq) * plotW;
        ctx.strokeStyle = borderCol;
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.moveTo(x, padT);
        ctx.lineTo(x, padT + plotH);
        ctx.stroke();

        ctx.fillStyle = mutedCol;
        ctx.textAlign = "center";
        ctx.fillText(formatHzLabel(freq, true), x, padT + plotH + 5);
      });

      // Live FFT spectrum bars (logarithmic mapping across 20 Hz - 20 kHz)
      const specBars = 72;
      const barGap = 2;
      const barW = Math.max(2, plotW / specBars - barGap);
      if (analyserNode && bins && isAudioPlaying) {
        analyserNode.getByteFrequencyData(bins);
      }

      const sampleRate = analyserNode?.context.sampleRate || 48000;
      const fftLen = analyserNode ? analyserNode.frequencyBinCount : 1024;
      const nyquist = sampleRate / 2;

      for (let i = 0; i < specBars; i++) {
        const fStart = normXToFreq(i / specBars);
        const fEnd = normXToFreq((i + 1) / specBars);
        let amp = 0;

        if (analyserNode && bins && isAudioPlaying) {
          const b0 = Math.max(0, Math.floor((fStart / nyquist) * fftLen));
          const b1 = Math.min(bins.length - 1, Math.max(b0, Math.ceil((fEnd / nyquist) * fftLen)));
          let sum = 0;
          for (let b = b0; b <= b1; b++) sum += bins[b];
          amp = sum / Math.max(1, b1 - b0 + 1) / 255;
        } else {
          // Subtle quiescent floor when paused so grid stays crisp
          amp = 0.03;
        }

        const barH = Math.max(2, amp * plotH * 0.88);
        const bx = padL + (i / specBars) * plotW;
        const by = padT + plotH - barH;
        ctx.fillStyle = accentHex;
        ctx.globalAlpha = analyserNode && isAudioPlaying ? 0.24 : 0.1;
        ctx.fillRect(bx, by, barW, barH);
      }
      ctx.globalAlpha = 1;

      // Analytical Composite EQ + Enhancements Response Curve
      const curvePoints = 160;
      ctx.beginPath();
      let firstX = padL;
      for (let i = 0; i <= curvePoints; i++) {
        const nx = i / curvePoints;
        const f = normXToFreq(nx);
        const db = computeTotalResponseDbAtFreq(f, dsp);
        const clampedDb = Math.max(-range * 1.12, Math.min(range * 1.12, db));
        const x = padL + nx * plotW;
        const y = padT + ((range - clampedDb) / (range * 2)) * plotH;
        if (i === 0) {
          firstX = x;
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      }

      // Stroke curve
      ctx.strokeStyle = dsp.enabled ? accentHex : mutedCol;
      ctx.lineWidth = 2.4;
      ctx.lineJoin = "round";
      ctx.stroke();

      // Fill area from 0 dB centerline
      ctx.lineTo(padL + plotW, midY);
      ctx.lineTo(firstX, midY);
      ctx.closePath();
      ctx.fillStyle = dsp.enabled ? accentHex : mutedCol;
      ctx.globalAlpha = dsp.enabled ? 0.14 : 0.06;
      ctx.fill();
      ctx.globalAlpha = 1;

      ctx.restore();
      if (isAudioPlaying && analyserNode) {
        rafId = requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [dsp, variant, analyserNode, isAudioPlaying]);

  const handleCanvasMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const padL = 38;
    const padR = 14;
    const plotW = Math.max(10, rect.width - padL - padR);
    const localX = e.clientX - rect.left - padL;
    const nx = Math.max(0, Math.min(1, localX / plotW));
    const freq = normXToFreq(nx);
    const db = computeTotalResponseDbAtFreq(freq, dsp);
    setCurveHover({
      xPct: ((padL + nx * plotW) / rect.width) * 100,
      freqLabel: formatHzLabel(Math.round(freq), false),
      db,
    });
  };

  const quickPresetIds = DSP_BUILT_IN_PRESETS.filter((p) => p.quickPill);
  const activeSavedPreset = customPresets.find((p) => p.id === dsp.presetId);

  return (
    <div className={`dsp-module ${variant}`}>
      {/* Top Header Bar */}
      <div className="dsp-header-bar">
        <div className="dsp-header-title">
          <div className="dsp-header-icon">
            <Sliders size={16} />
          </div>
          <div>
            <div className="dsp-title-line">
              <span>{title}</span>
              <span className={`dsp-status-pill ${dsp.enabled ? "on" : ""}`}>
                {dsp.enabled ? "DSP Active" : "Bypassed"}
              </span>
            </div>
            <div className="dsp-subtitle">{subtitle}</div>
          </div>
        </div>

        <div className="dsp-header-actions">
          <select
            className="setting-select dsp-preset-select"
            value={dsp.presetId}
            onChange={(e) => {
              const id = e.target.value;
              if (id === "custom") {
                onChangeDsp({ presetId: "custom" });
              } else {
                applyBuiltInPreset(id);
              }
            }}
            title="Select EQ preset"
          >
            {DSP_BUILT_IN_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>{p.label}</option>
            ))}
            {customPresets.length > 0 && (
              <optgroup label="Saved Presets">
                {customPresets.map((cp) => (
                  <option key={cp.id} value={cp.id}>{cp.name}</option>
                ))}
              </optgroup>
            )}
            <option value="custom">Custom Curve</option>
          </select>

          <button
            type="button"
            className="small-btn"
            onClick={() => setSavePromptOpen((o) => !o)}
            title="Save current EQ & DSP settings as a reusable preset"
          >
            <BookmarkPlus size={14} /> Save Preset
          </button>

          {activeSavedPreset && (
            <button
              type="button"
              className="small-btn dsp-del-preset-btn"
              onClick={() => onDeleteCustomPreset(activeSavedPreset.id)}
              title={`Delete saved preset "${activeSavedPreset.name}"`}
            >
              <Trash2 size={14} />
            </button>
          )}

          <button
            type="button"
            className="secondary-btn"
            onClick={onResetDsp}
            title="Reset Equalizer & DSP controls to flat defaults"
          >
            <RotateCcw size={14} /> Reset
          </button>

          <button
            type="button"
            className={`capsule-toggle ${variant} ${dsp.enabled ? "on" : ""}`}
            onClick={() => onChangeDsp({ enabled: !dsp.enabled })}
            title={dsp.enabled ? "Bypass Equalizer & DSP" : "Enable Equalizer & DSP"}
          >
            <span className="capsule-pill" />
            <span className="capsule-text">{dsp.enabled ? "ON" : "OFF"}</span>
          </button>
        </div>
      </div>

      {savePromptOpen && (
        <div className="dsp-save-bar">
          <input
            type="text"
            autoFocus
            placeholder="Enter preset name (e.g. Late Night Movies, Studio IEMs)..."
            value={newPresetName}
            onChange={(e) => setNewPresetName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleSubmitSavePreset();
              if (e.key === "Escape") setSavePromptOpen(false);
            }}
          />
          <button type="button" className="small-btn dsp-save-confirm" onClick={handleSubmitSavePreset}>
            <Save size={13} /> Save
          </button>
          <button type="button" className="secondary-btn" onClick={() => setSavePromptOpen(false)}>
            <X size={13} /> Cancel
          </button>
        </div>
      )}

      {/* Live Spectrum & Response Curve Card */}
      <div className="dsp-card dsp-spectrum-card">
        <div className="dsp-card-top">
          <div className="dsp-mode-tabs" role="tablist">
            {(
              [
                { id: "graphic31", label: "31-Band Graphic EQ" },
                { id: "graphic10", label: "10-Band Graphic EQ" },
                { id: "parametric", label: "Parametric EQ" },
                { id: "autoeq", label: "AutoEQ Headphone Profiles" },
              ] as { id: EqMode; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={dsp.mode === tab.id}
                className={`dsp-mode-tab ${dsp.mode === tab.id ? "active" : ""}`}
                onClick={() => onChangeDsp({ mode: tab.id })}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="dsp-spectrum-meta">
            <Activity size={13} />
            <span>
              {curveHover
                ? `${curveHover.freqLabel} • ${formatDb(curveHover.db)}`
                : isAudioPlaying
                  ? "Live Spectrum • 20 Hz – 20 kHz"
                  : "Response Curve • 20 Hz – 20 kHz"}
            </span>
          </div>
        </div>

        <div className="dsp-canvas-wrap">
          <canvas
            ref={canvasRef}
            className="dsp-spectrum-canvas"
            onMouseMove={handleCanvasMove}
            onMouseLeave={() => setCurveHover(null)}
          />
          {curveHover && (
            <div className="dsp-curve-crosshair" style={{ left: `${curveHover.xPct}%` }} />
          )}
        </div>
      </div>

      {/* Fader Deck Card */}
      <div className="dsp-card dsp-fader-deck-card">
        <div className="dsp-card-top">
          <div className="dsp-card-heading">
            <Waves size={14} />
            <span>
              {dsp.mode === "graphic31"
                ? "31-Band ISO 1/3-Octave Fader Deck"
                : dsp.mode === "graphic10"
                  ? "10-Band Graphic Fader Deck"
                  : dsp.mode === "parametric"
                    ? "6-Band Parametric Filter Bank"
                    : `AutoEQ Profile: ${activeAutoEq.name}`}
            </span>
          </div>

          <div className="dsp-fader-tools">
            {hoverBandInfo && (
              <span className="dsp-hover-readout">
                {hoverBandInfo.freq}: <strong>{formatDb(hoverBandInfo.db)}</strong>
              </span>
            )}
            <label className="dsp-range-picker">
              <span>Range</span>
              <select
                className="setting-select compact"
                value={dsp.gainRange}
                onChange={(e) => onChangeDsp({ gainRange: Number(e.target.value) as 6 | 12 | 18 | 24 })}
              >
                <option value={6}>±6 dB</option>
                <option value={12}>±12 dB</option>
                <option value={18}>±18 dB</option>
                <option value={24}>±24 dB</option>
              </select>
            </label>
            <button type="button" className="mini-reset-btn" onClick={handleFlattenBands}>
              Flatten 0 dB
            </button>
          </div>
        </div>

        {dsp.mode === "graphic31" && (
          <div className="dsp-vfaders-scroll">
            <div className="dsp-vfaders-grid bands-31">
              {EQ_31_FREQS.map((freq, idx) => (
                <VerticalDbFader
                  key={freq}
                  freqHz={freq}
                  value={dsp.graphic31Gains[idx] ?? 0}
                  range={dsp.gainRange}
                  disabled={!dsp.enabled}
                  compact
                  onChange={(v) => handleUpdateGraphic31(idx, v)}
                  onHoverInfo={setHoverBandInfo}
                />
              ))}
            </div>
          </div>
        )}

        {dsp.mode === "graphic10" && (
          <div className="dsp-vfaders-grid bands-10">
            {EQ_10_FREQS.map((freq, idx) => (
              <VerticalDbFader
                key={freq}
                freqHz={freq}
                value={dsp.graphic10Gains[idx] ?? 0}
                range={dsp.gainRange}
                disabled={!dsp.enabled}
                onChange={(v) => handleUpdateGraphic10(idx, v)}
                onHoverInfo={setHoverBandInfo}
              />
            ))}
          </div>
        )}

        {dsp.mode === "parametric" && (
          <div className="dsp-peq-list">
            <div className="dsp-peq-header">
              <span>On</span>
              <span>Filter Type</span>
              <span>Frequency (Hz)</span>
              <span>Gain ({dsp.gainRange > 0 ? `±${dsp.gainRange}` : "±12"} dB)</span>
              <span>Q Factor</span>
            </div>
            {dsp.parametricBands.map((band, idx) => (
              <div key={band.id} className={`dsp-peq-row ${!band.enabled ? "muted" : ""}`}>
                <DspMiniSwitch
                  checked={band.enabled}
                  onChange={() => handleUpdateParametric(idx, { enabled: !band.enabled })}
                  title={`Toggle Band ${idx + 1}`}
                />
                <select
                  className="setting-select compact"
                  value={band.type}
                  disabled={!dsp.enabled || !band.enabled}
                  onChange={(e) =>
                    handleUpdateParametric(idx, { type: e.target.value as ParametricFilterType })
                  }
                >
                  <option value="lowshelf">Low Shelf</option>
                  <option value="peaking">Peaking</option>
                  <option value="highshelf">High Shelf</option>
                </select>
                <div className="dsp-peq-slider-cell">
                  <input
                    type="range"
                    min={20}
                    max={20000}
                    step={band.freq < 500 ? 5 : 25}
                    disabled={!dsp.enabled || !band.enabled}
                    value={band.freq}
                    onChange={(e) => handleUpdateParametric(idx, { freq: Number(e.target.value) })}
                  />
                  <span>{formatHzLabel(band.freq, false)}</span>
                </div>
                <div className="dsp-peq-slider-cell">
                  <input
                    type="range"
                    min={-dsp.gainRange}
                    max={dsp.gainRange}
                    step={0.5}
                    disabled={!dsp.enabled || !band.enabled}
                    value={band.gain}
                    onChange={(e) => handleUpdateParametric(idx, { gain: Number(e.target.value) })}
                  />
                  <strong>{formatDb(band.gain)}</strong>
                </div>
                <div className="dsp-peq-slider-cell">
                  <input
                    type="range"
                    min={0.3}
                    max={10}
                    step={0.1}
                    disabled={!dsp.enabled || !band.enabled}
                    value={band.q}
                    onChange={(e) => handleUpdateParametric(idx, { q: Number(e.target.value) })}
                  />
                  <span>Q {band.q.toFixed(1)}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {dsp.mode === "autoeq" && (
          <div className="dsp-autoeq-wrap">
            <div className="dsp-autoeq-toolbar">
              <input
                type="text"
                className="dsp-autoeq-search"
                placeholder="Search headphone or IEM profile (e.g. Sony, HD 650, AirPods)..."
                value={autoEqSearch}
                onChange={(e) => setAutoEqSearch(e.target.value)}
              />
              <div className="dsp-autoeq-strength">
                <span>Correction Strength: <strong>{dsp.autoEqStrength}%</strong></span>
                <input
                  type="range"
                  min={0}
                  max={150}
                  step={5}
                  disabled={!dsp.enabled}
                  value={dsp.autoEqStrength}
                  onChange={(e) => onChangeDsp({ autoEqStrength: Number(e.target.value) })}
                />
              </div>
            </div>
            <div className="dsp-autoeq-grid">
              {filteredAutoEqProfiles.map((prof) => {
                const selected = prof.id === dsp.autoEqProfileId;
                return (
                  <button
                    key={prof.id}
                    type="button"
                    className={`dsp-autoeq-card ${selected ? "active" : ""}`}
                    onClick={() => onChangeDsp({ enabled: true, autoEqProfileId: prof.id })}
                  >
                    <div className="dsp-autoeq-head">
                      <Headphones size={14} />
                      <strong>{prof.name}</strong>
                      <span className="dsp-autoeq-target">{prof.target}</span>
                    </div>
                    <p>{prof.notes}</p>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Bottom 2x2 Control Cards */}
      <div className="dsp-bottom-grid">
        {/* Card 1: Preamp & Balance */}
        <div className="dsp-card dsp-subcard">
          <div className="dsp-subcard-title">
            <Volume2 size={14} />
            <span>Preamp &amp; Balance</span>
          </div>

          <div className="dsp-control-item">
            <div className="dsp-control-row">
              <span>Preamp Gain</span>
              <div className="dsp-val-reset">
                <strong>{formatDb(dsp.preampDb)}</strong>
                <button
                  type="button"
                  className="mini-reset-btn"
                  onClick={() => onChangeDsp({ preampDb: 0 })}
                >
                  0 dB
                </button>
              </div>
            </div>
            <input
              type="range"
              min={-12}
              max={12}
              step={0.5}
              disabled={!dsp.enabled}
              value={dsp.preampDb}
              onChange={(e) => onChangeDsp({ preampDb: Number(e.target.value) })}
            />
          </div>

          <div className="dsp-control-item">
            <div className="dsp-control-row">
              <span>Volume Boost Overdrive</span>
              <div className="dsp-val-reset">
                <strong>{boostPct}%</strong>
                <button
                  type="button"
                  className="mini-reset-btn"
                  onClick={() => onChangeBoostPct(100)}
                >
                  100%
                </button>
              </div>
            </div>
            <input
              type="range"
              min={100}
              max={200}
              step={5}
              value={boostPct}
              onChange={(e) => onChangeBoostPct(Number(e.target.value))}
            />
          </div>

          <div className="dsp-control-item">
            <div className="dsp-control-row">
              <span>L / R Stereo Balance</span>
              <div className="dsp-val-reset">
                <strong>{formatBalanceLabel(dsp.balance)}</strong>
                <button
                  type="button"
                  className="mini-reset-btn"
                  onClick={() => onChangeDsp({ balance: 0 })}
                >
                  Center
                </button>
              </div>
            </div>
            <input
              type="range"
              min={-1}
              max={1}
              step={0.05}
              disabled={!dsp.enabled}
              value={dsp.balance}
              onChange={(e) => onChangeDsp({ balance: Number(e.target.value) })}
            />
          </div>

          <div className="dsp-toggle-line">
            <div>
              <div className="dsp-toggle-label">Limiter / Clip Protection</div>
              <div className="dsp-toggle-desc">Soft-limits peaks above -1.5 dBFS when boosting gain</div>
            </div>
            <DspMiniSwitch
              checked={dsp.limiterEnabled}
              onChange={() => onChangeDsp({ limiterEnabled: !dsp.limiterEnabled })}
              title="Toggle Limiter"
            />
          </div>

          <div className="dsp-control-item">
            <div className="dsp-control-row">
              <span className="dsp-control-name">Audio Compressor</span>
              <div className="dsp-val-reset">
                <strong>{dsp.compressorEnabled ? `${dsp.compressorAmount}%` : "Off"}</strong>
                <DspMiniSwitch
                  checked={dsp.compressorEnabled}
                  onChange={() => onChangeDsp({ compressorEnabled: !dsp.compressorEnabled })}
                  title="Toggle Dynamic Audio Compressor"
                />
              </div>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              disabled={!dsp.enabled || !dsp.compressorEnabled}
              value={dsp.compressorAmount}
              onChange={(e) => onChangeDsp({ compressorAmount: Number(e.target.value) })}
            />
          </div>
        </div>

        {/* Card 2: Enhancements */}
        <div className="dsp-card dsp-subcard">
          <div className="dsp-subcard-title">
            <Sparkles size={14} />
            <span>Enhancements</span>
          </div>

          <div className="dsp-control-item">
            <div className="dsp-control-row">
              <span className="dsp-control-name">Bass Boost</span>
              <div className="dsp-val-reset">
                <strong>{dsp.bassBoostEnabled ? `${dsp.bassBoostAmount}%` : "Off"}</strong>
                <DspMiniSwitch
                  checked={dsp.bassBoostEnabled}
                  onChange={() => onChangeDsp({ bassBoostEnabled: !dsp.bassBoostEnabled })}
                  title="Toggle Bass Boost"
                />
              </div>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              disabled={!dsp.enabled || !dsp.bassBoostEnabled}
              value={dsp.bassBoostAmount}
              onChange={(e) => onChangeDsp({ bassBoostAmount: Number(e.target.value) })}
            />
          </div>

          <div className="dsp-control-item">
            <div className="dsp-control-row">
              <span className="dsp-control-name">Clarity / Presence</span>
              <div className="dsp-val-reset">
                <strong>{dsp.clarityEnabled ? `${dsp.clarityAmount}%` : "Off"}</strong>
                <DspMiniSwitch
                  checked={dsp.clarityEnabled}
                  onChange={() => onChangeDsp({ clarityEnabled: !dsp.clarityEnabled })}
                  title="Toggle Clarity / Presence"
                />
              </div>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              disabled={!dsp.enabled || !dsp.clarityEnabled}
              value={dsp.clarityAmount}
              onChange={(e) => onChangeDsp({ clarityAmount: Number(e.target.value) })}
            />
          </div>

          <div className="dsp-control-item">
            <div className="dsp-control-row">
              <span className="dsp-control-name">Warmth</span>
              <div className="dsp-val-reset">
                <strong>{dsp.warmthEnabled ? `${dsp.warmthAmount}%` : "Off"}</strong>
                <DspMiniSwitch
                  checked={dsp.warmthEnabled}
                  onChange={() => onChangeDsp({ warmthEnabled: !dsp.warmthEnabled })}
                  title="Toggle Warmth"
                />
              </div>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              disabled={!dsp.enabled || !dsp.warmthEnabled}
              value={dsp.warmthAmount}
              onChange={(e) => onChangeDsp({ warmthAmount: Number(e.target.value) })}
            />
          </div>

          <div className="dsp-control-item">
            <div className="dsp-control-row">
              <span className="dsp-control-name">Vocal Control</span>
              <div className="dsp-val-reset">
                <select
                  className="setting-select compact"
                  disabled={!dsp.enabled}
                  value={dsp.vocalMode}
                  onChange={(e) => onChangeDsp({ vocalMode: e.target.value as "off" | "boost" | "karaoke" })}
                >
                  <option value="off">Off</option>
                  <option value="boost">Vocal Focus</option>
                  <option value="karaoke">Karaoke Cut</option>
                </select>
                <strong>{dsp.vocalMode === "off" ? "Off" : `${dsp.vocalAmount}%`}</strong>
              </div>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              disabled={!dsp.enabled || dsp.vocalMode === "off"}
              value={dsp.vocalAmount}
              onChange={(e) => onChangeDsp({ vocalAmount: Number(e.target.value) })}
            />
          </div>
        </div>

        {/* Card 3: Spatial & Crossfeed */}
        <div className="dsp-card dsp-subcard">
          <div className="dsp-subcard-title">
            <Headphones size={14} />
            <span>Spatial &amp; Crossfeed</span>
          </div>

          <div className="dsp-control-item">
            <div className="dsp-control-row">
              <span className="dsp-control-name">3D Spatial Surround</span>
              <div className="dsp-val-reset">
                <strong>{dsp.spatialEnabled ? `${dsp.spatialAmount}%` : "Off"}</strong>
                <DspMiniSwitch
                  checked={dsp.spatialEnabled}
                  onChange={() => onChangeDsp({ spatialEnabled: !dsp.spatialEnabled })}
                  title="Toggle 3D Spatial Surround"
                />
              </div>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              disabled={!dsp.enabled || !dsp.spatialEnabled}
              value={dsp.spatialAmount}
              onChange={(e) => onChangeDsp({ spatialAmount: Number(e.target.value) })}
            />
          </div>

          <div className="dsp-control-item">
            <div className="dsp-control-row">
              <span className="dsp-control-name">Headphone Crossfeed</span>
              <div className="dsp-val-reset">
                <strong>{dsp.crossfeedEnabled ? `${dsp.crossfeedAmount}%` : "Off"}</strong>
                <DspMiniSwitch
                  checked={dsp.crossfeedEnabled}
                  onChange={() => onChangeDsp({ crossfeedEnabled: !dsp.crossfeedEnabled })}
                  title="Toggle Headphone Crossfeed"
                />
              </div>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              disabled={!dsp.enabled || !dsp.crossfeedEnabled}
              value={dsp.crossfeedAmount}
              onChange={(e) => onChangeDsp({ crossfeedAmount: Number(e.target.value) })}
            />
          </div>

          <SpatialHeadVisualizer
            variant={variant}
            dspEnabled={dsp.enabled}
            balance={dsp.balance}
            channelMode={channelMode}
            spatialEnabled={dsp.spatialEnabled}
            spatialAmount={dsp.spatialAmount}
            crossfeedEnabled={dsp.crossfeedEnabled}
            crossfeedAmount={dsp.crossfeedAmount}
            spatial8DEnabled={spatial8DEnabled}
            spatial8DSpeed={spatial8DSpeed}
            spatial8DDistance={spatial8DDistance}
            spatial8DLayers={effectiveLayers}
          />

          {onChangeSpatial8D && (
            <>
              <div className="dsp-control-item">
                <div className="dsp-control-row">
                  <span className="dsp-control-name">8D Rotating Panning (Speed)</span>
                  <div className="dsp-val-reset">
                    <strong>{spatial8DEnabled ? `${spatial8DSpeed.toFixed(2)} Hz` : "Off"}</strong>
                    <DspMiniSwitch
                      checked={spatial8DEnabled}
                      onChange={() => onChangeSpatial8D(!spatial8DEnabled, spatial8DSpeed, spatial8DDistance)}
                      title="Toggle 8D Rotating Audio"
                    />
                  </div>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={0.6}
                  step={0.01}
                  disabled={!spatial8DEnabled}
                  value={spatial8DSpeed}
                  onChange={(e) => onChangeSpatial8D(spatial8DEnabled, Number(e.target.value), spatial8DDistance)}
                />
              </div>

              <div className="dsp-control-item">
                <div className="dsp-control-row">
                  <span className="dsp-control-name">8D Master Distance</span>
                  <div className="dsp-val-reset">
                    <strong>
                      {spatial8DDistance <= 30
                        ? `Close (${spatial8DDistance}%)`
                        : spatial8DDistance <= 95
                          ? `Mid (${spatial8DDistance}%)`
                          : spatial8DDistance <= 190
                            ? `Far (${spatial8DDistance}%)`
                            : `Ultra Far (${spatial8DDistance}%)`}
                    </strong>
                    <button
                      type="button"
                      className="mini-reset-btn"
                      onClick={() => {
                        onChangeSpatial8D(spatial8DEnabled, spatial8DSpeed, 45);
                        if (onChangeSpatial8DLayers) {
                          onChangeSpatial8DLayers(createDefaultSpatial8DLayers(45));
                        }
                      }}
                    >
                      45%
                    </button>
                  </div>
                </div>
                <input
                  type="range"
                  min={0}
                  max={300}
                  step={1}
                  disabled={!spatial8DEnabled}
                  value={Math.min(300, Math.max(0, spatial8DDistance))}
                  onChange={(e) => {
                    const nextDist = Number(e.target.value);
                    const delta = nextDist - spatial8DDistance;
                    onChangeSpatial8D(spatial8DEnabled, spatial8DSpeed, nextDist);
                    if (onChangeSpatial8DLayers) {
                      onChangeSpatial8DLayers({
                        top: {
                          ...effectiveLayers.top,
                          distance: Math.max(0, Math.min(300, Math.round(effectiveLayers.top.distance + delta))),
                        },
                        middle: {
                          ...effectiveLayers.middle,
                          distance: Math.max(0, Math.min(300, Math.round(effectiveLayers.middle.distance + delta))),
                        },
                        down: {
                          ...effectiveLayers.down,
                          distance: Math.max(0, Math.min(300, Math.round(effectiveLayers.down.distance + delta))),
                        },
                      });
                    }
                  }}
                />
              </div>

              {onChangeSpatial8DLayers && (
                <div className="dsp-8d-layers-wrap">
                  <div className="dsp-control-row">
                    <span className="dsp-control-name">8D Elevation Layers &amp; Per-Layer Distance EQ</span>
                    <span className="dsp-8d-active-pill">
                      {(["top", "middle", "down"] as Spatial8DLayerId[]).filter((id) => effectiveLayers[id].enabled).length}/3 Active
                    </span>
                  </div>

                  <div className="dsp-8d-layer-cards">
                    {LAYER_META.map(({ id, label, badge }) => {
                      const layerCfg = effectiveLayers[id];
                      const layerActive = spatial8DEnabled && layerCfg.enabled;
                      return (
                        <div key={id} className={`dsp-8d-layer-card ${layerCfg.enabled ? "enabled" : ""}`}>
                          <div className="dsp-8d-layer-head">
                            <div className="dsp-8d-layer-title">
                              <span className="dsp-8d-layer-code">{LAYER_TAG[id]}</span>
                              <strong>{label}</strong>
                              <span className="dsp-8d-layer-badge">{badge}</span>
                            </div>
                            <div className="dsp-val-reset">
                              <button
                                type="button"
                                className="mini-reset-btn"
                                title={`Reset ${label} distance & EQ`}
                                onClick={() => {
                                  const def = createDefaultSpatial8DLayers(spatial8DDistance)[id];
                                  onChangeSpatial8DLayers({
                                    ...effectiveLayers,
                                    [id]: { ...def, enabled: layerCfg.enabled },
                                  });
                                }}
                              >
                                Reset
                              </button>
                              <DspMiniSwitch
                                checked={layerCfg.enabled}
                                onChange={() => updateLayerField(id, "enabled", !layerCfg.enabled)}
                                title={`Toggle ${label}`}
                              />
                            </div>
                          </div>

                          {layerCfg.enabled && (
                            <div className="dsp-8d-layer-body">
                              <div className="dsp-8d-mini-slider">
                                <div className="dsp-control-row">
                                  <span className="dsp-8d-mini-label">Layer Distance</span>
                                  <strong>{layerCfg.distance}%</strong>
                                </div>
                                <input
                                  type="range"
                                  min={0}
                                  max={300}
                                  step={1}
                                  disabled={!layerActive}
                                  value={layerCfg.distance}
                                  onChange={(e) => updateLayerField(id, "distance", Number(e.target.value))}
                                />
                              </div>

                              <div className="dsp-8d-eq-grid">
                                <div className="dsp-8d-mini-slider">
                                  <div className="dsp-control-row">
                                    <span className="dsp-8d-mini-label">Dist EQ Bass</span>
                                    <strong>{formatDb(layerCfg.eqLowDb)}</strong>
                                  </div>
                                  <input
                                    type="range"
                                    min={-12}
                                    max={12}
                                    step={0.5}
                                    disabled={!layerActive}
                                    value={layerCfg.eqLowDb}
                                    onChange={(e) => updateLayerField(id, "eqLowDb", Number(e.target.value))}
                                  />
                                </div>

                                <div className="dsp-8d-mini-slider">
                                  <div className="dsp-control-row">
                                    <span className="dsp-8d-mini-label">Dist EQ Mid</span>
                                    <strong>{formatDb(layerCfg.eqMidDb)}</strong>
                                  </div>
                                  <input
                                    type="range"
                                    min={-12}
                                    max={12}
                                    step={0.5}
                                    disabled={!layerActive}
                                    value={layerCfg.eqMidDb}
                                    onChange={(e) => updateLayerField(id, "eqMidDb", Number(e.target.value))}
                                  />
                                </div>

                                <div className="dsp-8d-mini-slider">
                                  <div className="dsp-control-row">
                                    <span className="dsp-8d-mini-label">Dist EQ Treble</span>
                                    <strong>{formatDb(layerCfg.eqHighDb)}</strong>
                                  </div>
                                  <input
                                    type="range"
                                    min={-12}
                                    max={12}
                                    step={0.5}
                                    disabled={!layerActive}
                                    value={layerCfg.eqHighDb}
                                    onChange={(e) => updateLayerField(id, "eqHighDb", Number(e.target.value))}
                                  />
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Card 4: Output & Presets */}
        <div className="dsp-card dsp-subcard">
          <div className="dsp-subcard-title">
            <Speaker size={14} />
            <span>Output &amp; Presets</span>
          </div>

          <div className="dsp-output-select-grid">
            <div className="dsp-control-item">
              <label className="dsp-mini-label">Output Device</label>
              <select
                className="setting-select compact"
                value={selectedSinkId}
                onChange={(e) => onSelectSinkId(e.target.value)}
              >
                <option value="">System Default Output</option>
                {audioOutputs.map((dev) => (
                  <option key={dev.deviceId} value={dev.deviceId}>
                    {dev.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="dsp-control-item">
              <label className="dsp-mini-label">Speaker Channels</label>
              <select
                className="setting-select compact"
                value={channelMode}
                onChange={(e) => onChangeChannelMode(e.target.value as AudioChannelMode)}
              >
                <option value="stereo">Stereo</option>
                <option value="mono">Mono</option>
                <option value="left">Left Only</option>
                <option value="right">Right Only</option>
              </select>
            </div>
          </div>

          <div className="dsp-quick-presets-block">
            <div className="dsp-mini-label">Quick Presets</div>
            <div className="dsp-preset-pills">
              {quickPresetIds.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`dsp-preset-pill ${dsp.presetId === p.id ? "active" : ""}`}
                  onClick={() => applyBuiltInPreset(p.id)}
                >
                  {p.label}
                </button>
              ))}
              {customPresets.map((cp) => (
                <button
                  key={cp.id}
                  type="button"
                  className={`dsp-preset-pill ${dsp.presetId === cp.id ? "active" : ""}`}
                  onClick={() => applyBuiltInPreset(cp.id)}
                >
                  {cp.name}
                </button>
              ))}
              <button
                type="button"
                className={`dsp-preset-pill ${dsp.presetId === "custom" ? "active" : ""}`}
                onClick={() => onChangeDsp({ presetId: "custom" })}
              >
                Custom
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
