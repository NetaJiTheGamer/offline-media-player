import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import { convertFileSrc } from "@tauri-apps/api/core";
import {
  Play, Pause, SkipBack, SkipForward, Volume2, Volume1, VolumeX, Settings,
  Maximize, Minimize, RectangleHorizontal, PictureInPicture2,
  RotateCcw, RotateCw, Check, Subtitles, ListVideo, AudioLines,
  Gauge, ChevronRight, ChevronLeft, FolderOpen, Repeat, X, Maximize2, GripHorizontal,
  Bookmark, Trash2, Info, Pin, PinOff, Sparkles, Crop, FlipHorizontal2, Camera, Scissors, Clock, StepBack, StepForward, FastForward, Palette, Columns2,
} from "lucide-react";
import {
  DspProfileSettings,
  Spatial8DLayerId,
  Spatial8DLayersConfig,
  createDefaultSpatial8DLayers,
  getActiveEqStages,
  getActiveEnhancementStages,
  normalizeSpatial8DLayers,
} from "./dspConfig";
import {
  CustomCubeLut,
  StudioScopeMode,
  VideoStudioProfile,
  VideoStudioSavedPreset,
  computeSvgStudioParams,
  createDefaultVideoStudioProfile,
  isVideoStudioModified,
  mergeVideoStudioProfile,
} from "./videoStudioConfig";
import { VideoStudioDrawer } from "./VideoStudioDrawer";
import { TransportPreviewItem, TransportPreviewTrigger } from "./TransportPreviewPopover";

export type VideoAspectPreset = "auto" | "16:9" | "21:9" | "2.39:1" | "fit" | "fill";

export interface VideoEnhanceSettings {
  mode: "off" | "auto" | "custom";
  brightness: number;
  contrast: number;
  saturation: number;
  sharpness: number;
  hue: number;
}

export interface SubtitleStyleSettings {
  fontFamily: string;
  fontSize: number;
  textColor: string;
  outlineSize: number;
  bgOpacity: number;
  verticalPos: number;
}

export const DEFAULT_SUBTITLE_STYLE: SubtitleStyleSettings = {
  fontFamily: "\"Segoe UI\", Arial, sans-serif",
  fontSize: 22,
  textColor: "#ffffff",
  outlineSize: 2,
  bgOpacity: 65,
  verticalPos: 10,
};

export interface ChapterInfo { id: number; title: string; start: number; end: number; thumb?: string | null; }
export interface AudioTrack { index: number; stream_index: number; language: string; title: string; codec: string; }
export interface SubtitleTrack { id: string; label: string; language: string; source: "embedded" | "external"; stream_index?: number | null; file_path?: string | null; }
export interface MediaBookmark {
  id: string;
  time: number;
  label: string;
  note?: string;
  createdAt: number;
}
export interface AudioOutputOption {
  deviceId: string;
  label: string;
}
export type AudioChannelMode = "stereo" | "mono" | "left" | "right";
export interface AudioEngineConfig {
  gains: number[];
  channelMode: AudioChannelMode;
  spatial8D?: boolean;
  spatial8DSpeed?: number;
  spatial8DDistance?: number;
  spatial8DLayers?: Spatial8DLayersConfig;
  preampBoost?: number;
  loudnessLinearGain?: number;
  sinkId?: string;
  audioDelayMs?: number;
  dsp?: DspProfileSettings;
  visualizerActive?: boolean;
}
export interface VideoPlayerHandle {
  play: () => void;
  pause: () => void;
  stop: () => void;
  seekTo: (time: number) => void;
  seekBy: (delta: number) => void;
  toggleMute: () => void;
  setVolume?: (volume: number) => void;
  setMuted?: (muted: boolean) => void;
  setPlaybackRate?: (rate: number) => void;
  toggleFullscreen?: () => void;
  getMediaDimensions?: () => { width: number; height: number; duration: number };
  getCurrentTime?: () => number;
  getAnalyser?: () => AnalyserNode | null;
  getVideoElement?: () => HTMLVideoElement | null;
}

interface IgneelVideoPlayerProps {
  src: string;
  title: string;
  loadingVideo: boolean;
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  onPlaybackError: () => void;
  theater: boolean;
  onToggleTheater: () => void;
  pauseSignal: number;
  chapters: ChapterInfo[];
  audioTracks: AudioTrack[];
  selectedAudioIndex: number;
  onSelectAudioTrack: (index: number) => void;
  subtitles: SubtitleTrack[];
  activeSubId: string | null;
  activeSubUrl: string | null;
  onSelectSubtitle: (sub: SubtitleTrack | null) => void;
  onLoadExternalSubtitle: () => void;
  autoPlayNext: boolean;
  onToggleAutoPlay: () => void;
  showChapters: boolean;
  defaultSpeed: number;
  seekStep: number;
  videoFilterCss: string;
  audioConfig: AudioEngineConfig;
  isMiniplayer: boolean;
  onExpandMiniplayer: () => void;
  onCloseMiniplayer: () => void;
  onPlayingStateChange: (playing: boolean) => void;
  onMiniplayerDragStart?: (e: React.MouseEvent) => void;
  playerControlRef?: React.MutableRefObject<VideoPlayerHandle | null>;
  onPositionSync?: (position: number, duration: number, playbackRate: number) => void;
  onProgressTick?: (position: number, duration: number) => void;
  initialResumeTime?: number;
  onVideoEnded?: () => void;
  preservesPitch?: boolean;
  mediaPath?: string;
  bookmarks?: MediaBookmark[];
  onAddBookmark?: (time: number, label: string, note: string) => void;
  onDeleteBookmark?: (id: string) => void;
  videoBoost?: number;
  onChangeVideoBoost?: (boost: number) => void;
  audioOutputs?: AudioOutputOption[];
  selectedSinkId?: string;
  onSelectAudioOutput?: (deviceId: string) => void;
  onOpenMediaInfo?: () => void;
  onEnterCompactMiniplayer?: () => void;
  isCompactWindow?: boolean;
  compactAlwaysOnTop?: boolean;
  onToggleCompactAlwaysOnTop?: () => void;
  fallbackThumb?: string;
  inAppShortcutsEnabled?: boolean;
  disabledShortcuts?: string[];
  videoEnhance?: VideoEnhanceSettings;
  onChangeVideoEnhance?: (patch: Partial<VideoEnhanceSettings>) => void;
  onResetVideoEnhance?: () => void;
  audioDelayMs?: number;
  onChangeAudioDelayMs?: (ms: number) => void;
  secondarySubId?: string | null;
  secondarySubUrl?: string | null;
  onSelectSecondarySubtitle?: (sub: SubtitleTrack | null) => void;
  subtitleStyle?: SubtitleStyleSettings;
  onChangeSubtitleStyle?: (patch: Partial<SubtitleStyleSettings>) => void;
  onResetSubtitleStyle?: () => void;
  onOpenTimestampJump?: () => void;
  onOpenClipTrimmer?: (currentSec: number, durSec: number) => void;
  onCaptureSnapshot?: (bytes: Uint8Array, format: "png" | "jpg", timestampSec: number) => Promise<string | null>;
  introOutroSkipEnabled?: boolean;
  onToggleIntroOutroSkip?: (enabled: boolean) => void;
  introSkipSeconds?: number;
  onChangeIntroSkipSeconds?: (sec: number) => void;
  outroSkipSeconds?: number;
  onChangeOutroSkipSeconds?: (sec: number) => void;
  defaultAspectRatio?: VideoAspectPreset;
  defaultSnapshotFormat?: "png" | "jpg";
  subtitleSyncStepMs?: number;
  enableTimelineHoverPreview?: boolean;
  videoHardwareDecoding?: boolean;
  videoBlurBgEnabled?: boolean;
  videoBlurIntensity?: number;
  videoBlurDarkness?: number;
  videoAmbientGlow?: boolean;
  onToggleVideoBlurBg?: (enabled: boolean) => void;
  onToggleVideoAmbientGlow?: (enabled: boolean) => void;
  windowAlwaysOnTop?: boolean;
  onToggleWindowAlwaysOnTop?: () => void;
  nextVideoTitle?: string;
  nextEpisodeLabel?: string | null;
  prevVideoPreview?: TransportPreviewItem | null;
  nextVideoPreview?: TransportPreviewItem | null;
  onVolumeSync?: (volume: number, muted: boolean) => void;
}

type SettingsView = "main" | "speed" | "audio" | "subs" | "sub_style" | "enhance" | "geometry";
const EQ_FREQS_FALLBACK = [60, 230, 910, 3600, 14000];
const MAX_EQ_FILTER_NODES = 31;

interface AudioPipeline {
  ctx: AudioContext;
  pureBypassGain: GainNode;
  dspOutGain: GainNode;
  filters: BiquadFilterNode[];
  enhBass: BiquadFilterNode;
  enhWarmth: BiquadFilterNode;
  enhClarity: BiquadFilterNode;
  mixBus: GainNode;
  splitter: ChannelSplitterNode;
  merger: ChannelMergerNode;
  gainLtoL: GainNode;
  gainRtoL: GainNode;
  gainLtoR: GainNode;
  gainRtoR: GainNode;
  preampGain: GainNode;
  normGain: GainNode;
  fadeGain: GainNode;
  dynDryGain: GainNode;
  dynWetGain: GainNode;
  limiter: DynamicsCompressorNode;
  softClipper: WaveShaperNode;
  delayNode: DelayNode;
  spatial8DLayers: Record<Spatial8DLayerId, Spatial8DLayerNodeGroup>;
  spatial8DActive: boolean;
  spatial8DSpeedHz: number;
  spatial8DLayerState: Spatial8DLayersConfig;
  mediaEl: HTMLMediaElement;
  orbitPhaseRad: number;
  lastOrbitMs: number;
  spatialDryGain: GainNode;
  spatialWetGain: GainNode;
  roomDelay: DelayNode;
  roomWet: GainNode;
  analyser: AnalyserNode;
  lastSinkId?: string;
}

interface Spatial8DLayerNodeGroup {
  airFilter: BiquadFilterNode;
  eqLow: BiquadFilterNode;
  eqMid: BiquadFilterNode;
  eqHigh: BiquadFilterNode;
  panner: PannerNode;
  mixGain: GainNode;
}

const audioPipelines = new WeakMap<HTMLMediaElement, AudioPipeline>();
const active8DPipelines = new Set<AudioPipeline>();
let orbit8DRafId = 0;
let softClipCurveCache: Float32Array<ArrayBuffer> | null = null;

function setPannerPosition3D(panner: PannerNode, ctx: AudioContext, x: number, y: number, z: number) {
  const now = ctx.currentTime;
  if (panner.positionX && typeof panner.positionX.setValueAtTime === "function") {
    panner.positionX.setValueAtTime(x, now);
    panner.positionY.setValueAtTime(y, now);
    panner.positionZ.setValueAtTime(z, now);
  } else {
    panner.setPosition(x, y, z);
  }
}

const LAYER_PHASE_OFFSET: Record<Spatial8DLayerId, number> = {
  middle: 0,
  top: (Math.PI * 2) / 3,
  down: (Math.PI * 4) / 3,
};

const LAYER_ELEVATION_RATIO: Record<Spatial8DLayerId, number> = {
  top: 0.78,
  middle: 0,
  down: -0.78,
};

function update8DOrbitFrame(nowMs: number) {
  const toRemove: AudioPipeline[] = [];
  active8DPipelines.forEach((pipe) => {
    if (!pipe.spatial8DActive || !pipe.ctx || pipe.ctx.state === "closed") {
      toRemove.push(pipe);
      return;
    }
    const prevMs = pipe.lastOrbitMs || nowMs;
    const dtSec = Math.min(0.1, Math.max(0, (nowMs - prevMs) / 1000));
    pipe.lastOrbitMs = nowMs;
    if (pipe.mediaEl.paused || pipe.mediaEl.ended) {
      return;
    }
    pipe.orbitPhaseRad =
      (pipe.orbitPhaseRad + dtSec * Math.max(0.03, pipe.spatial8DSpeedHz) * Math.PI * 2) %
      (Math.PI * 2);
    const baseAngle = pipe.orbitPhaseRad;
    (["top", "middle", "down"] as Spatial8DLayerId[]).forEach((layerId) => {
      const cfg = pipe.spatial8DLayerState[layerId];
      if (!cfg?.enabled) return;
      const distFactor = Math.max(0, Math.min(3, cfg.distance / 100));
      // 0% -> 0.45m (intimate), 100% -> 4.35m, 300% -> 12.15m (deep wide dome)
      const radius = 0.45 + distFactor * 3.9;
      const angle = baseAngle + LAYER_PHASE_OFFSET[layerId];
      const horizRadius = layerId === "middle" ? radius : radius * 0.72;
      const x = horizRadius * Math.sin(angle);
      const z = -horizRadius * Math.cos(angle);
      const y = radius * LAYER_ELEVATION_RATIO[layerId];
      try {
        setPannerPosition3D(pipe.spatial8DLayers[layerId].panner, pipe.ctx, x, y, z);
      } catch { /* ignore */ }
    });
  });
  toRemove.forEach((p) => active8DPipelines.delete(p));
  if (active8DPipelines.size > 0) {
    orbit8DRafId = requestAnimationFrame(update8DOrbitFrame);
  } else {
    orbit8DRafId = 0;
  }
}

function sync8DRafLoop() {
  if (active8DPipelines.size > 0 && !orbit8DRafId) {
    orbit8DRafId = requestAnimationFrame(update8DOrbitFrame);
  }
}

export function getMediaElementAnalyser(el: HTMLMediaElement | null): AnalyserNode | null {
  if (!el) return null;
  return audioPipelines.get(el)?.analyser ?? null;
}

function getTransparentSoftClipCurve(): Float32Array<ArrayBuffer> {
  if (softClipCurveCache) return softClipCurveCache;
  const n = 4096;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  const knee = 0.95;
  const headroom = 1.0 - knee;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    const absX = Math.abs(x);
    if (absX <= knee) {
      curve[i] = x;
    } else {
      curve[i] = Math.sign(x) * (knee + headroom * Math.tanh((absX - knee) / headroom));
    }
  }
  softClipCurveCache = curve;
  return curve;
}

export function applyAudioPipeline(el: HTMLMediaElement | null, config: AudioEngineConfig) {
  if (!el) return;
  try {
    const dsp = config.dsp;
    const eqStages = dsp ? getActiveEqStages(dsp) : [];
    const enhStages = dsp ? getActiveEnhancementStages(dsp) : [];
    const hasNonZeroEq = dsp
      ? eqStages.some((s) => Math.abs(s.gain) > 0.01)
      : config.gains.some((g) => Math.abs(g) > 0.01);
    const hasEnh = enhStages.length > 0;
    const hasDspPreamp = Boolean(dsp?.enabled && Math.abs(dsp.preampDb || 0) > 0.05);
    const hasBalance = Boolean(dsp?.enabled && Math.abs(dsp.balance || 0) > 0.01);
    const hasMatrixFx = Boolean(
      dsp?.enabled &&
      ((dsp.crossfeedEnabled && dsp.crossfeedAmount > 0) ||
        (dsp.spatialEnabled && dsp.spatialAmount > 0) ||
        (dsp.vocalMode !== "off" && dsp.vocalAmount > 0))
    );
    const hasDynamics = Boolean(dsp?.enabled && (dsp.compressorEnabled || dsp.limiterEnabled));
    const hasBoost = Math.abs((config.preampBoost ?? 1) - 1) > 0.01;
    const hasNorm = Math.abs((config.loudnessLinearGain ?? 1) - 1) > 0.01;
    const hasDelay = (config.audioDelayMs ?? 0) > 1;
    const hasChannelMod = config.channelMode !== "stereo";
    const resolved8DLayers = normalizeSpatial8DLayers(
      config.spatial8DLayers,
      config.spatial8DDistance ?? 45
    );
    const activeLayerIds = (["top", "middle", "down"] as Spatial8DLayerId[]).filter(
      (id) => resolved8DLayers[id].enabled
    );
    const has8D = Boolean(config.spatial8D) && activeLayerIds.length > 0;

    const needsDspGraph =
      hasNonZeroEq ||
      hasEnh ||
      hasDspPreamp ||
      hasBalance ||
      hasMatrixFx ||
      hasDynamics ||
      hasBoost ||
      hasNorm ||
      hasDelay ||
      hasChannelMod ||
      has8D;

    let pipe = audioPipelines.get(el);
    // Keep native OS/browser audio output untouched until DSP, boost, 8D, or visualizer is actually needed.
    // Avoids WebAudio/AudioContext stalls on restricted/older audio drivers or devices without an active audio session.
    if (!pipe && !needsDspGraph && !config.visualizerActive) {
      const targetSinkDirect = config.sinkId ?? "";
      const elWithSink = el as unknown as { setSinkId?: (id: string) => Promise<void>; __vmpLastSink?: string };
      if (targetSinkDirect && elWithSink.__vmpLastSink !== targetSinkDirect && typeof elWithSink.setSinkId === "function") {
        elWithSink.__vmpLastSink = targetSinkDirect;
        elWithSink.setSinkId(targetSinkDirect).catch(() => { });
      }
      return;
    }

    if (!pipe) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx({ latencyHint: "playback" });
      const source = ctx.createMediaElementSource(el);
      const filters = Array.from({ length: MAX_EQ_FILTER_NODES }, (_, idx) => {
        const f = ctx.createBiquadFilter();
        f.type = "peaking";
        f.frequency.value = EQ_FREQS_FALLBACK[idx] ?? 1000;
        f.Q.value = 1.4;
        f.gain.value = 0;
        return f;
      });
      const enhBass = ctx.createBiquadFilter();
      enhBass.type = "lowshelf";
      enhBass.frequency.value = 85;
      enhBass.Q.value = 0.7;
      enhBass.gain.value = 0;

      const enhWarmth = ctx.createBiquadFilter();
      enhWarmth.type = "peaking";
      enhWarmth.frequency.value = 210;
      enhWarmth.Q.value = 0.9;
      enhWarmth.gain.value = 0;

      const enhClarity = ctx.createBiquadFilter();
      enhClarity.type = "peaking";
      enhClarity.frequency.value = 4200;
      enhClarity.Q.value = 0.85;
      enhClarity.gain.value = 0;

      let node: AudioNode = source;
      filters.forEach((f) => { node.connect(f); node = f; });
      node.connect(enhBass);
      enhBass.connect(enhWarmth);
      enhWarmth.connect(enhClarity);
      node = enhClarity;

      // Ensure 5.1/7.1 surround center dialogue & mono tracks are properly speaker-mixed before 2ch splitting
      const mixBus = ctx.createGain();
      mixBus.channelCount = 2;
      mixBus.channelCountMode = "explicit";
      mixBus.channelInterpretation = "speakers";

      const splitter = ctx.createChannelSplitter(2);
      const merger = ctx.createChannelMerger(2);
      const gainLtoL = ctx.createGain();
      const gainRtoL = ctx.createGain();
      const gainLtoR = ctx.createGain();
      const gainRtoR = ctx.createGain();

      node.connect(mixBus);
      mixBus.connect(splitter);
      splitter.connect(gainLtoL, 0);
      splitter.connect(gainRtoL, 1);
      splitter.connect(gainLtoR, 0);
      splitter.connect(gainRtoR, 1);

      gainLtoL.connect(merger, 0, 0);
      gainRtoL.connect(merger, 0, 0);
      gainLtoR.connect(merger, 0, 1);
      gainRtoR.connect(merger, 0, 1);

      const preampGain = ctx.createGain();
      preampGain.gain.value = 1;

      const normGain = ctx.createGain();
      normGain.gain.value = 1;

      const fadeGain = ctx.createGain();
      fadeGain.gain.value = 1;

      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -1.5;
      limiter.knee.value = 2;
      limiter.ratio.value = 16;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.08;

      // Zero-latency transparent peak guard: 1:1 linear below 0.95, soft-limits only peaks > 1.0 when boosted
      const softClipper = ctx.createWaveShaper();
      softClipper.curve = getTransparentSoftClipCurve();
      softClipper.oversample = "none";

      // Hardware Audio Delay Offset (0 - 2000ms)
      const delayNode = ctx.createDelay(2.5);
      delayNode.delayTime.value = 0;

      // Multi-Layer 3D HRTF 8D Spatial Layers (Top / Middle / Down)
      const create8DLayer = (layerId: Spatial8DLayerId): Spatial8DLayerNodeGroup => {
        const airFilter = ctx.createBiquadFilter();
        airFilter.type = "lowpass";
        airFilter.frequency.value = 20000;
        airFilter.Q.value = 0.7;

        const eqLow = ctx.createBiquadFilter();
        eqLow.type = "lowshelf";
        eqLow.frequency.value = 140;
        eqLow.gain.value = 0;

        const eqMid = ctx.createBiquadFilter();
        eqMid.type = "peaking";
        eqMid.frequency.value = 1100;
        eqMid.Q.value = 0.9;
        eqMid.gain.value = 0;

        const eqHigh = ctx.createBiquadFilter();
        eqHigh.type = "highshelf";
        eqHigh.frequency.value = 6000;
        eqHigh.gain.value = 0;

        const panner = ctx.createPanner();
        panner.panningModel = "HRTF";
        panner.distanceModel = "inverse";
        panner.refDistance = 1.0;
        panner.maxDistance = 28.0;
        panner.rolloffFactor = 0.42;
        setPannerPosition3D(panner, ctx, 0, LAYER_ELEVATION_RATIO[layerId] * 2, -2);

        const mixGain = ctx.createGain();
        mixGain.gain.value = 0;

        return { airFilter, eqLow, eqMid, eqHigh, panner, mixGain };
      };

      const spatial8DLayers: Record<Spatial8DLayerId, Spatial8DLayerNodeGroup> = {
        top: create8DLayer("top"),
        middle: create8DLayer("middle"),
        down: create8DLayer("down"),
      };

      const roomDelay = ctx.createDelay(0.2);
      roomDelay.delayTime.value = 0.022;

      const roomWet = ctx.createGain();
      roomWet.gain.value = 0;

      const pureBypassGain = ctx.createGain();
      pureBypassGain.gain.value = 1;

      const dspOutGain = ctx.createGain();
      dspOutGain.gain.value = 0;

      const dynDryGain = ctx.createGain();
      dynDryGain.gain.value = 1;

      const dynWetGain = ctx.createGain();
      dynWetGain.gain.value = 0;

      const spatialDryGain = ctx.createGain();
      spatialDryGain.gain.value = 1;

      const spatialWetGain = ctx.createGain();
      spatialWetGain.gain.value = 0;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.78;

      // Path 1: Bit-transparent pass-through directly into fadeGain (zero filters/compression/clipping)
      source.connect(pureBypassGain);
      pureBypassGain.connect(fadeGain);

      // Path 2: Full DSP chain with clean dry bypass around Dynamics & 8D Spatial Layers
      merger.connect(preampGain);
      preampGain.connect(normGain);

      normGain.connect(dynDryGain);
      dynDryGain.connect(delayNode);

      normGain.connect(limiter);
      limiter.connect(softClipper);
      softClipper.connect(dynWetGain);
      dynWetGain.connect(delayNode);

      // Clean non-8D dry branch
      delayNode.connect(spatialDryGain);
      spatialDryGain.connect(dspOutGain);

      // 3 simultaneous 8D elevation branches (Top / Middle / Down)
      (["top", "middle", "down"] as Spatial8DLayerId[]).forEach((layerId) => {
        const layer = spatial8DLayers[layerId];
        delayNode.connect(layer.airFilter);
        layer.airFilter.connect(layer.eqLow);
        layer.eqLow.connect(layer.eqMid);
        layer.eqMid.connect(layer.eqHigh);
        layer.eqHigh.connect(layer.panner);
        layer.panner.connect(layer.mixGain);
        layer.mixGain.connect(spatialWetGain);
        layer.mixGain.connect(roomDelay);
      });

      roomDelay.connect(roomWet);
      roomWet.connect(spatialWetGain);
      spatialWetGain.connect(dspOutGain);

      dspOutGain.connect(fadeGain);
      fadeGain.connect(analyser);
      analyser.connect(ctx.destination);

      pipe = {
        ctx, pureBypassGain, dspOutGain, filters, enhBass, enhWarmth, enhClarity, mixBus, splitter, merger,
        gainLtoL, gainRtoL, gainLtoR, gainRtoR, preampGain, normGain, fadeGain,
        dynDryGain, dynWetGain, limiter, softClipper, delayNode,
        spatial8DLayers,
        spatial8DActive: false,
        spatial8DSpeedHz: 0.18,
        spatial8DLayerState: createDefaultSpatial8DLayers(45),
        mediaEl: el,
        orbitPhaseRad: 0,
        lastOrbitMs: 0,
        spatialDryGain, spatialWetGain, roomDelay, roomWet, analyser,
      };
      audioPipelines.set(el, pipe);
    }

    if (pipe.ctx.state === "suspended") pipe.ctx.resume().catch(() => { });

    pipe.pureBypassGain.gain.value = needsDspGraph ? 0 : 1;
    pipe.dspOutGain.gain.value = needsDspGraph ? 1 : 0;

    if (dsp) {
      pipe.filters.forEach((f, idx) => {
        const st = eqStages[idx];
        if (st) {
          f.type = st.type;
          f.frequency.value = Math.max(20, Math.min(20000, st.freq));
          f.Q.value = Math.max(0.25, Math.min(10, st.q));
          f.gain.value = st.gain;
        } else {
          f.gain.value = 0;
        }
      });

      const findEnh = (freq: number) => enhStages.find((s) => s.freq === freq)?.gain ?? 0;
      pipe.enhBass.gain.value = findEnh(85);
      pipe.enhWarmth.gain.value = findEnh(210);
      pipe.enhClarity.gain.value = findEnh(4200) + findEnh(2600) * 0.85;

      const compMakeup =
        dsp.enabled && dsp.compressorEnabled
          ? 1 + (Math.max(0, Math.min(100, dsp.compressorAmount || 0)) / 100) * 0.45
          : 1;
      const dspPreampLin = dsp.enabled ? Math.pow(10, (dsp.preampDb || 0) / 20) : 1;
      const linearBoost = Math.max(0, Math.min(3.5, (config.preampBoost ?? 1) * dspPreampLin * compMakeup));
      pipe.preampGain.gain.value = linearBoost;

      if (dsp.enabled && dsp.compressorEnabled) {
        pipe.dynDryGain.gain.value = 0;
        pipe.dynWetGain.gain.value = 1;
        const compNorm = Math.max(0, Math.min(1, (dsp.compressorAmount || 0) / 100));
        pipe.limiter.threshold.value = -8 - compNorm * 22;
        pipe.limiter.knee.value = 12;
        pipe.limiter.ratio.value = 2.5 + compNorm * 5.5;
        pipe.limiter.attack.value = 0.006;
        pipe.limiter.release.value = 0.14;
        pipe.softClipper.curve = dsp.limiterEnabled ? getTransparentSoftClipCurve() : null;
      } else if (dsp.enabled && dsp.limiterEnabled) {
        pipe.dynDryGain.gain.value = 0;
        pipe.dynWetGain.gain.value = 1;
        pipe.limiter.threshold.value = -1.5;
        pipe.limiter.knee.value = 2;
        pipe.limiter.ratio.value = 16;
        pipe.limiter.attack.value = 0.002;
        pipe.limiter.release.value = 0.08;
        pipe.softClipper.curve = getTransparentSoftClipCurve();
      } else {
        pipe.dynDryGain.gain.value = 1;
        pipe.dynWetGain.gain.value = 0;
      }
    } else {
      pipe.filters.forEach((f, idx) => {
        if (idx < EQ_FREQS_FALLBACK.length) {
          f.type = idx === 0 ? "lowshelf" : idx === EQ_FREQS_FALLBACK.length - 1 ? "highshelf" : "peaking";
          f.frequency.value = EQ_FREQS_FALLBACK[idx];
          f.Q.value = 1.0;
          f.gain.value = config.gains[idx] ?? 0;
        } else {
          f.gain.value = 0;
        }
      });
      pipe.enhBass.gain.value = 0;
      pipe.enhWarmth.gain.value = 0;
      pipe.enhClarity.gain.value = 0;
      pipe.dynDryGain.gain.value = 1;
      pipe.dynWetGain.gain.value = 0;
      const linearBoost = Math.max(0, Math.min(2.0, config.preampBoost ?? 1));
      pipe.preampGain.gain.value = linearBoost;
    }

    const normLinear = Math.max(0.25, Math.min(3.0, config.loudnessLinearGain ?? 1));
    pipe.normGain.gain.setTargetAtTime(normLinear, pipe.ctx.currentTime, 0.04);
    const delaySec = Math.max(0, Math.min(2.0, (config.audioDelayMs ?? 0) / 1000));
    pipe.delayNode.delayTime.setTargetAtTime(delaySec, pipe.ctx.currentTime, 0.015);

    let ll = 1, rl = 0, lr = 0, rr = 1;
    if (config.channelMode === "mono") {
      ll = 0.5; rl = 0.5; lr = 0.5; rr = 0.5;
    } else if (config.channelMode === "left") {
      ll = 0.5; rl = 0.5; lr = 0; rr = 0;
    } else if (config.channelMode === "right") {
      ll = 0; rl = 0; lr = 0.5; rr = 0.5;
    } else if (dsp?.enabled) {
      if (dsp.crossfeedEnabled && dsp.crossfeedAmount > 0) {
        const cf = (dsp.crossfeedAmount / 100) * 0.36;
        ll = 1 - cf * 0.45;
        rl = cf * 0.45;
        lr = cf * 0.45;
        rr = 1 - cf * 0.45;
      }
      if (dsp.spatialEnabled && dsp.spatialAmount > 0) {
        const sp = (dsp.spatialAmount / 100) * 0.42;
        ll += sp * 0.5;
        rl -= sp * 0.5;
        lr -= sp * 0.5;
        rr += sp * 0.5;
      }
      if (dsp.vocalMode === "karaoke" && dsp.vocalAmount > 0) {
        const k = (Math.max(0, Math.min(100, dsp.vocalAmount)) / 100) * 0.92;
        ll = ll - k * 0.15;
        rl = rl - k;
        lr = lr - k;
        rr = rr - k * 0.15;
      } else if (dsp.vocalMode === "boost" && dsp.vocalAmount > 0) {
        const vBoost = (Math.max(0, Math.min(100, dsp.vocalAmount)) / 100) * 0.25;
        ll += vBoost * 0.4;
        rl += vBoost * 0.4;
        lr += vBoost * 0.4;
        rr += vBoost * 0.4;
      }
    }

    const bal = dsp?.enabled ? Math.max(-1, Math.min(1, dsp.balance || 0)) : 0;
    const leftScale = bal > 0 ? Math.max(0, 1 - bal) : 1;
    const rightScale = bal < 0 ? Math.max(0, 1 + bal) : 1;

    pipe.gainLtoL.gain.value = ll * leftScale;
    pipe.gainRtoL.gain.value = rl * leftScale;
    pipe.gainLtoR.gain.value = lr * rightScale;
    pipe.gainRtoR.gain.value = rr * rightScale;

    pipe.spatial8DLayerState = resolved8DLayers;
    pipe.spatial8DSpeedHz = config.spatial8DSpeed ?? 0.18;
    pipe.spatial8DActive = has8D;

    if (has8D) {
      pipe.spatialDryGain.gain.value = 0;
      pipe.spatialWetGain.gain.value = 1;
      const layerCount = activeLayerIds.length;
      // Compensate multi-layer parallel summing + mild distance inverse falloff so stacking 1/2/3 layers never clips
      const stackScale = 1.25 / Math.sqrt(layerCount);
      let maxDistNorm = 0;

      (["top", "middle", "down"] as Spatial8DLayerId[]).forEach((layerId) => {
        const layerNode = pipe.spatial8DLayers[layerId];
        const cfg = resolved8DLayers[layerId];
        const distNorm = Math.max(0, Math.min(3, cfg.distance / 100));
        if (cfg.enabled) {
          maxDistNorm = Math.max(maxDistNorm, distNorm);
        }
        const farRatio = Math.min(1, distNorm / 3);
        const targetAirHz = Math.max(4800, 20000 - farRatio * 14500);
        layerNode.airFilter.frequency.setTargetAtTime(targetAirHz, pipe.ctx.currentTime, 0.03);
        layerNode.eqLow.gain.setTargetAtTime(cfg.eqLowDb, pipe.ctx.currentTime, 0.03);
        layerNode.eqMid.gain.setTargetAtTime(cfg.eqMidDb, pipe.ctx.currentTime, 0.03);
        layerNode.eqHigh.gain.setTargetAtTime(cfg.eqHighDb, pipe.ctx.currentTime, 0.03);
        layerNode.mixGain.gain.setTargetAtTime(cfg.enabled ? stackScale : 0, pipe.ctx.currentTime, 0.03);
      });

      const roomAmt = Math.min(0.42, maxDistNorm * 0.14);
      pipe.roomDelay.delayTime.setTargetAtTime(0.012 + Math.min(1, maxDistNorm / 3) * 0.036, pipe.ctx.currentTime, 0.03);
      pipe.roomWet.gain.setTargetAtTime(roomAmt, pipe.ctx.currentTime, 0.03);

      active8DPipelines.add(pipe);
      sync8DRafLoop();
    } else {
      pipe.spatialDryGain.gain.value = 1;
      pipe.spatialWetGain.gain.value = 0;
      pipe.roomWet.gain.setTargetAtTime(0, pipe.ctx.currentTime, 0.03);
      (["top", "middle", "down"] as Spatial8DLayerId[]).forEach((layerId) => {
        pipe.spatial8DLayers[layerId].mixGain.gain.setTargetAtTime(0, pipe.ctx.currentTime, 0.03);
      });
      active8DPipelines.delete(pipe);
    }

    const targetSink = config.sinkId ?? "";
    if (pipe.lastSinkId !== targetSink) {
      pipe.lastSinkId = targetSink;
      const ctxWithSink = pipe.ctx as unknown as { setSinkId?: (id: string) => Promise<void> };
      if (typeof ctxWithSink.setSinkId === "function") {
        ctxWithSink.setSinkId(targetSink).catch(() => { });
      } else {
        const elWithSink = el as unknown as { setSinkId?: (id: string) => Promise<void> };
        if (typeof elWithSink.setSinkId === "function") {
          elWithSink.setSinkId(targetSink).catch(() => { });
        }
      }
    }
  } catch { /* ignore */ }
}

export function setMediaFadeGain(
  el: HTMLMediaElement | null,
  targetGain: number,
  rampSec = 0,
  fromGain?: number
) {
  if (!el) return;
  const clampedTarget = Math.max(0, Math.min(1, targetGain));
  const pipe = audioPipelines.get(el);
  if (!pipe) {
    el.volume = clampedTarget;
    return;
  }
  const now = pipe.ctx.currentTime;
  const param = pipe.fadeGain.gain;
  param.cancelScheduledValues(now);
  if (typeof fromGain === "number") {
    param.setValueAtTime(Math.max(0, Math.min(1, fromGain)), now);
  } else {
    param.setValueAtTime(param.value, now);
  }
  if (rampSec > 0.02) {
    param.linearRampToValueAtTime(clampedTarget, now + rampSec);
  } else {
    param.setValueAtTime(clampedTarget, now);
  }
}

export function cancelMediaFade(el: HTMLMediaElement | null, restoreGain = 1) {
  setMediaFadeGain(el, restoreGain, 0, restoreGain);
}

function formatTime(sec: number): string {
  if (!isFinite(sec) || sec < 0) return "0:00";
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  return h > 0 ? `${h}:${m < 10 ? "0" : ""}${m}:${s < 10 ? "0" : ""}${s}` : `${m}:${s < 10 ? "0" : ""}${s}`;
}

export default function IgneelVideoPlayer({
  src, title, loadingVideo, hasPrev, hasNext, onPrev, onNext, onPlaybackError,
  theater, onToggleTheater, pauseSignal, chapters, audioTracks,
  selectedAudioIndex, onSelectAudioTrack, subtitles, activeSubId,
  activeSubUrl, onSelectSubtitle, onLoadExternalSubtitle, autoPlayNext,
  onToggleAutoPlay, showChapters, defaultSpeed, seekStep, videoFilterCss,
  audioConfig, isMiniplayer, onExpandMiniplayer, onCloseMiniplayer,
  onPlayingStateChange, onMiniplayerDragStart, playerControlRef, onPositionSync, onProgressTick, initialResumeTime = 0, onVideoEnded,
  preservesPitch = true, mediaPath, bookmarks = [], onAddBookmark, onDeleteBookmark,
  videoBoost = 100, onChangeVideoBoost, audioOutputs = [], selectedSinkId = "", onSelectAudioOutput,
  onOpenMediaInfo, onEnterCompactMiniplayer, isCompactWindow = false, compactAlwaysOnTop = true, onToggleCompactAlwaysOnTop, fallbackThumb,
  inAppShortcutsEnabled = true, disabledShortcuts = [],
  videoEnhance, onChangeVideoEnhance, onResetVideoEnhance,
  audioDelayMs = 0, onChangeAudioDelayMs,
  secondarySubId = null, secondarySubUrl = null, onSelectSecondarySubtitle,
  subtitleStyle = DEFAULT_SUBTITLE_STYLE, onChangeSubtitleStyle, onResetSubtitleStyle,
  onOpenTimestampJump, onOpenClipTrimmer, onCaptureSnapshot,
  introOutroSkipEnabled = true, onToggleIntroOutroSkip,
  introSkipSeconds = 85, onChangeIntroSkipSeconds,
  outroSkipSeconds = 85, onChangeOutroSkipSeconds,
  defaultAspectRatio = "auto",
  defaultSnapshotFormat = "png",
  subtitleSyncStepMs = 100,
  enableTimelineHoverPreview = true,
  videoHardwareDecoding = true,
  videoBlurBgEnabled = true,
  videoAmbientGlow = false,
  onToggleVideoBlurBg,
  onToggleVideoAmbientGlow,
  windowAlwaysOnTop = false,
  onToggleWindowAlwaysOnTop,
  nextVideoTitle, nextEpisodeLabel, prevVideoPreview, nextVideoPreview, onVolumeSync,
}: IgneelVideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const hideTimer = useRef<number | null>(null);
  const resumeTimeRef = useRef<number>(0);
  const lastPreviewSeekRef = useRef<number>(0);
  const pendingPreviewTimeRef = useRef<number | null>(null);

  const [playing, setPlaying] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(() => {
    try {
      const raw = localStorage.getItem("vmp_video_volume");
      if (raw === null) return 0.9;
      const saved = Number(raw);
      return Number.isFinite(saved) && saved >= 0 && saved <= 1 ? saved : 0.9;
    } catch { return 0.9; }
  });
  const [muted, setMuted] = useState(() => {
    try { return localStorage.getItem("vmp_video_muted") === "true"; } catch { return false; }
  });
  const [playbackRate, setPlaybackRate] = useState(defaultSpeed);
  const [loop, setLoop] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsView, setSettingsView] = useState<SettingsView>("main");
  const [subsOpen, setSubsOpen] = useState(false);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverX, setHoverX] = useState(0);
  const [previewReady, setPreviewReady] = useState(false);
  const [previewActivated, setPreviewActivated] = useState(false);
  const [videoCorsDisabled, setVideoCorsDisabled] = useState(false);
  const [videoLoadFailed, setVideoLoadFailed] = useState(false);
  const [seekFlash, setSeekFlash] = useState<{ id: number; fromPct: number; toPct: number; delta: number } | null>(null);
  const [bezel, setBezel] = useState<{ id: number; type: "play" | "pause" | "back" | "fwd" } | null>(null);
  const [statusOsd, setStatusOsd] = useState<{ id: number; text: string } | null>(null);
  const [subtitleOffsetMs, setSubtitleOffsetMs] = useState(0);
  const baseCueTimesRef = useRef<WeakMap<TextTrackCue, { start: number; end: number }>>(new WeakMap());
  const trackRef = useRef<HTMLTrackElement | null>(null);
  const secondaryTrackRef = useRef<HTMLTrackElement | null>(null);
  const [primarySubLines, setPrimarySubLines] = useState<string[]>([]);
  const [secondarySubLines, setSecondarySubLines] = useState<string[]>([]);
  const [bookmarksOpen, setBookmarksOpen] = useState(false);
  const [abLoop, setAbLoop] = useState<{ a: number | null; b: number | null }>({ a: null, b: null });
  const [bmLabel, setBmLabel] = useState("");
  const [bmNote, setBmNote] = useState("");
  const [aspectPreset, setAspectPreset] = useState<VideoAspectPreset>(defaultAspectRatio);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [rotationDeg, setRotationDeg] = useState(0);
  const [flipHorizontal, setFlipHorizontal] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [canvasMenu, setCanvasMenu] = useState<{
    x: number;
    y: number;
    sub: "audio" | "subs" | "speed" | "aspect" | null;
  } | null>(null);

  // Collapsible Video Studio & Color Grading Drawer State (Global + Per-Video + Presets + .cube LUTs + Split Wipe)
  const [studioOpen, setStudioOpen] = useState(false);
  const [studioSplitEnabled, setStudioSplitEnabled] = useState(false);
  const [studioSplitPct, setStudioSplitPct] = useState(50);
  const [studioScopeMode, setStudioScopeMode] = useState<StudioScopeMode>("global");
  const [globalStudioProfile, setGlobalStudioProfile] = useState<VideoStudioProfile>(() => {
    try {
      return mergeVideoStudioProfile(JSON.parse(localStorage.getItem("vmp_video_studio_global") || "null"));
    } catch { return createDefaultVideoStudioProfile(); }
  });
  const [perVideoStudioMap, setPerVideoStudioMap] = useState<Record<string, VideoStudioProfile>>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem("vmp_video_studio_per_video") || "{}");
      return raw && typeof raw === "object" ? raw : {};
    } catch { return {}; }
  });
  const [studioCustomLuts, setStudioCustomLuts] = useState<CustomCubeLut[]>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem("vmp_video_studio_luts") || "[]");
      return Array.isArray(raw) ? raw : [];
    } catch { return []; }
  });
  const [studioSavedPresets, setStudioSavedPresets] = useState<VideoStudioSavedPreset[]>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem("vmp_video_studio_presets") || "[]");
      return Array.isArray(raw) ? raw : [];
    } catch { return []; }
  });
  const [detectedCropZoom, setDetectedCropZoom] = useState<number | null>(null);
  const splitCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const splitDragActiveRef = useRef(false);
  const studioMediaKey = mediaPath || src;
  const hasPerVideoProfile = Boolean(studioMediaKey && perVideoStudioMap[studioMediaKey]);
  const effectiveStudioScope: StudioScopeMode =
    studioScopeMode === "per_video" || hasPerVideoProfile ? "per_video" : "global";
  const activeStudioProfile = useMemo(() => {
    if (effectiveStudioScope === "per_video" && studioMediaKey && perVideoStudioMap[studioMediaKey]) {
      return mergeVideoStudioProfile(perVideoStudioMap[studioMediaKey]);
    }
    return globalStudioProfile;
  }, [effectiveStudioScope, studioMediaKey, perVideoStudioMap, globalStudioProfile]);

  useEffect(() => {
    localStorage.setItem("vmp_video_studio_global", JSON.stringify(globalStudioProfile));
  }, [globalStudioProfile]);
  useEffect(() => {
    localStorage.setItem("vmp_video_studio_per_video", JSON.stringify(perVideoStudioMap));
  }, [perVideoStudioMap]);
  useEffect(() => {
    localStorage.setItem("vmp_video_studio_luts", JSON.stringify(studioCustomLuts));
  }, [studioCustomLuts]);
  useEffect(() => {
    localStorage.setItem("vmp_video_studio_presets", JSON.stringify(studioSavedPresets));
  }, [studioSavedPresets]);

  useEffect(() => {
    if (studioMediaKey && perVideoStudioMap[studioMediaKey]) {
      setStudioScopeMode("per_video");
    } else {
      setStudioScopeMode("global");
    }
  }, [studioMediaKey]);

  const updateActiveStudioProfile = useCallback(
    (patch: Partial<VideoStudioProfile>) => {
      if (effectiveStudioScope === "per_video" && studioMediaKey) {
        setPerVideoStudioMap((prev) => ({
          ...prev,
          [studioMediaKey]: mergeVideoStudioProfile({
            ...(prev[studioMediaKey] || globalStudioProfile),
            ...patch,
          }),
        }));
      } else {
        setGlobalStudioProfile((prev) => ({ ...prev, ...patch }));
      }
      if (onChangeVideoEnhance) {
        const enhPatch: Partial<VideoEnhanceSettings> = {};
        if (patch.contrast !== undefined) enhPatch.contrast = patch.contrast;
        if (patch.saturation !== undefined) enhPatch.saturation = patch.saturation;
        if (patch.sharpness !== undefined) enhPatch.sharpness = patch.sharpness;
        if (Object.keys(enhPatch).length > 0) {
          onChangeVideoEnhance({ mode: "custom", ...enhPatch });
        }
      }
    },
    [effectiveStudioScope, studioMediaKey, globalStudioProfile, onChangeVideoEnhance]
  );

  const resetActiveStudioProfile = useCallback(() => {
    if (effectiveStudioScope === "per_video" && studioMediaKey) {
      setPerVideoStudioMap((prev) => {
        const next = { ...prev };
        delete next[studioMediaKey];
        return next;
      });
    } else {
      setGlobalStudioProfile(createDefaultVideoStudioProfile());
    }
    setDetectedCropZoom(null);
    onResetVideoEnhance?.();
  }, [effectiveStudioScope, studioMediaKey, onResetVideoEnhance]);

  const svgStudioParams = useMemo(
    () => computeSvgStudioParams(activeStudioProfile, videoEnhance, studioCustomLuts),
    [activeStudioProfile, videoEnhance, studioCustomLuts]
  );
  const studioFilterId = "vmp-studio-grade-filter";
  const effectiveVideoFilterCss = useMemo(() => {
    if (!svgStudioParams.active) return videoFilterCss;
    return [svgStudioParams.fallbackCssFilter, `url(#${studioFilterId})`].filter(Boolean).join(" ");
  }, [svgStudioParams, videoFilterCss]);

  const detectBlackBarsNow = useCallback(() => {
    const v = videoRef.current;
    if (!v || v.readyState < 2 || v.videoWidth === 0 || v.videoHeight === 0) return;
    try {
      const c = document.createElement("canvas");
      c.width = 96;
      c.height = 54;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(v, 0, 0, c.width, c.height);
      const img = ctx.getImageData(0, 0, c.width, c.height).data;
      const rowIsBlack = (y: number) => {
        let sum = 0;
        for (let x = 8; x < c.width - 8; x += 2) {
          const i = (y * c.width + x) * 4;
          sum += (img[i] + img[i + 1] + img[i + 2]) / 3;
        }
        return sum / ((c.width - 16) / 2) < 18;
      };
      let topBars = 0;
      while (topBars < 16 && rowIsBlack(topBars)) topBars++;
      let bottomBars = 0;
      while (bottomBars < 16 && rowIsBlack(c.height - 1 - bottomBars)) bottomBars++;
      const cropY = Math.min(topBars, bottomBars);
      if (cropY >= 2) {
        const usableFrac = Math.max(0.62, (c.height - cropY * 2) / c.height);
        setDetectedCropZoom(Number((1 / usableFrac).toFixed(3)));
      } else {
        setDetectedCropZoom(1);
      }
    } catch {
      setDetectedCropZoom(1);
    }
  }, []);

  useEffect(() => {
    if (!activeStudioProfile.autoCropBlackBars) {
      setDetectedCropZoom(null);
      return;
    }
    detectBlackBarsNow();
    const timer = window.setInterval(detectBlackBarsNow, 2500);
    return () => window.clearInterval(timer);
  }, [activeStudioProfile.autoCropBlackBars, detectBlackBarsNow, src]);

  // Real-Time Split-Screen Before (Original ungraded) canvas mirror when Split Wipe is ON
  useEffect(() => {
    if (!studioSplitEnabled || isMiniplayer || loadingVideo) return;
    let rafId = 0;
    const renderSplit = () => {
      rafId = requestAnimationFrame(renderSplit);
      const v = videoRef.current;
      const c = splitCanvasRef.current;
      if (!v || !c || v.readyState < 2 || v.videoWidth === 0) return;
      if (c.width !== v.videoWidth || c.height !== v.videoHeight) {
        c.width = v.videoWidth;
        c.height = v.videoHeight;
      }
      const ctx = c.getContext("2d");
      if (!ctx) return;
      ctx.filter = "none";
      ctx.drawImage(v, 0, 0, c.width, c.height);
    };
    rafId = requestAnimationFrame(renderSplit);
    return () => cancelAnimationFrame(rafId);
  }, [studioSplitEnabled, isMiniplayer, loadingVideo, src]);
  const [introDismissed, setIntroDismissed] = useState(false);
  const [snapshotFormat, setSnapshotFormat] = useState<"png" | "jpg">(defaultSnapshotFormat);
  useEffect(() => { setSnapshotFormat(defaultSnapshotFormat); }, [defaultSnapshotFormat]);
  useEffect(() => { setAspectPreset(defaultAspectRatio); }, [defaultAspectRatio]);
  const [snapFlashId, setSnapFlashId] = useState<number | null>(null);
  const [toolGlow, setToolGlow] = useState<"snapshot" | "precision" | null>(null);
  const [holdSpeedActive, setHoldSpeedActive] = useState(false);
  const toolGlowTimerRef = useRef<number | null>(null);
  const panDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number; moved: boolean } | null>(null);
  const suppressNextClickRef = useRef(false);
  const videoStageRef = useRef<HTMLDivElement | null>(null);
  const progressWrapRef = useRef<HTMLDivElement | null>(null);
  const videoScrubbingRef = useRef(false);
  const lastVideoSeekAtRef = useRef(0);
  const ambientSampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastAmbientSampleAtRef = useRef(0);
  const [bgFrameReady, setBgFrameReady] = useState(false);
  const [ambientRgb, setAmbientRgb] = useState("0, 0, 0");
  const [isTimelineScrubbing, setIsTimelineScrubbing] = useState(false);
  const volumeGroupRef = useRef<HTMLDivElement | null>(null);
  const miniVolRef = useRef<HTMLDivElement | null>(null);
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  const playbackRateRef = useRef(playbackRate);
  playbackRateRef.current = playbackRate;
  const holdSpeedActiveRef = useRef(false);
  const holdSpeedPrevRateRef = useRef(1);
  const holdSpeedTimerRef = useRef<number | null>(null);
  const suppressNextContextMenuRef = useRef(false);

  const triggerToolGlow = useCallback((kind: "snapshot" | "precision", withFlash = false) => {
    const id = Date.now();
    if (withFlash) setSnapFlashId(id);
    setToolGlow(kind);
    if (toolGlowTimerRef.current) window.clearTimeout(toolGlowTimerRef.current);
    toolGlowTimerRef.current = window.setTimeout(() => {
      setToolGlow(null);
      setSnapFlashId((cur) => (cur === id ? null : cur));
    }, 950);
  }, []);

  useEffect(() => () => {
    if (toolGlowTimerRef.current) window.clearTimeout(toolGlowTimerRef.current);
  }, []);

  const triggerBezel = useCallback((type: "play" | "pause" | "back" | "fwd") => {
    setBezel({ id: Date.now(), type });
  }, []);

  useEffect(() => {
    if (!title) return;
    document.title = title;
  }, [title]);

  useEffect(() => { onPlayingStateChange(playing); }, [playing, onPlayingStateChange]);
  useEffect(() => { setPlaybackRate(defaultSpeed); }, [defaultSpeed]);
  useEffect(() => {
    if (pauseSignal > 0 && videoRef.current) {
      videoRef.current.pause();
      setPlaying(false);
    }
  }, [pauseSignal]);

  useEffect(() => {
    setSettingsOpen(false);
    setSettingsView("main");
    setSubsOpen(false);
    setBookmarksOpen(false);
    setToolsOpen(false);
    setCanvasMenu(null);
    setIntroDismissed(false);
    setPreviewReady(false);
    setPreviewActivated(false);
    setVideoCorsDisabled(false);
    setVideoLoadFailed(false);
    setBgFrameReady(false);
    setAmbientRgb("0, 0, 0");
  }, [src]);

  const shouldSampleAmbient = useMemo(
    () => videoAmbientGlow && !isMiniplayer && !isFullscreen && !loadingVideo,
    [videoAmbientGlow, isMiniplayer, isFullscreen, loadingVideo]
  );

  const paintBackdropFrame = useCallback(
    (forceAmbient = false) => {
      const v = videoRef.current;
      if (!v || v.readyState < 2 || v.videoWidth <= 0 || v.videoHeight <= 0) return;

      if (shouldSampleAmbient) {
        const now = performance.now();
        if (forceAmbient || now - lastAmbientSampleAtRef.current >= 450) {
          lastAmbientSampleAtRef.current = now;
          if (!ambientSampleCanvasRef.current) {
            const c = document.createElement("canvas");
            c.width = 16;
            c.height = 9;
            ambientSampleCanvasRef.current = c;
          }
          const sc = ambientSampleCanvasRef.current;
          const sctx = sc.getContext("2d", { willReadFrequently: true });
          if (sctx) {
            sctx.drawImage(v, 0, 0, 16, 9);
            const data = sctx.getImageData(0, 0, 16, 9).data;
            let rSum = 0;
            let gSum = 0;
            let bSum = 0;
            let weightSum = 0;
            for (let i = 0; i < data.length; i += 4) {
              const r = data[i];
              const g = data[i + 1];
              const b = data[i + 2];
              const max = Math.max(r, g, b);
              const min = Math.min(r, g, b);
              if (max < 14 || min > 246) continue;
              const satBoost = 1 + (max - min) / 140;
              rSum += r * satBoost;
              gSum += g * satBoost;
              bSum += b * satBoost;
              weightSum += satBoost;
            }
            if (weightSum > 0) {
              const rAvg = Math.min(205, Math.round(rSum / weightSum));
              const gAvg = Math.min(205, Math.round(gSum / weightSum));
              const bAvg = Math.min(205, Math.round(bSum / weightSum));
              setAmbientRgb(`${rAvg}, ${gAvg}, ${bAvg}`);
              setBgFrameReady((prev) => (prev ? prev : true));
            }
          }
        }
      }
    },
    [shouldSampleAmbient]
  );

  useEffect(() => {
    if (!shouldSampleAmbient) return;
    paintBackdropFrame(true);
    const v = videoRef.current;
    if (!v || !playing || v.paused || v.ended) return;

    let cancelled = false;
    let rafId: number | null = null;
    let vfcId: number | null = null;
    const vExt = v as HTMLVideoElement & {
      requestVideoFrameCallback?: (cb: () => void) => number;
      cancelVideoFrameCallback?: (id: number) => void;
    };

    const tick = () => {
      if (cancelled) return;
      paintBackdropFrame(false);
      if (v.paused || v.ended) return;
      if (typeof vExt.requestVideoFrameCallback === "function") {
        vfcId = vExt.requestVideoFrameCallback(tick);
      } else {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    if (typeof vExt.requestVideoFrameCallback === "function") {
      vfcId = vExt.requestVideoFrameCallback(tick);
    } else {
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      cancelled = true;
      if (vfcId !== null && typeof vExt.cancelVideoFrameCallback === "function") {
        vExt.cancelVideoFrameCallback(vfcId);
      }
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [shouldSampleAmbient, playing, src, paintBackdropFrame]);

  useEffect(() => () => {
    ambientSampleCanvasRef.current = null;
  }, []);

  useEffect(() => {
    setAbLoop({ a: null, b: null });
    setBmLabel("");
    setBmNote("");
    setSubtitleOffsetMs(0);
    setAspectPreset(defaultAspectRatio);
    setZoomLevel(1);
    setPanOffset({ x: 0, y: 0 });
    setRotationDeg(0);
    setFlipHorizontal(false);
  }, [mediaPath ?? src, defaultAspectRatio]);

  const resetGeometry = useCallback(() => {
    setAspectPreset(defaultAspectRatio);
    setZoomLevel(1);
    setPanOffset({ x: 0, y: 0 });
    setRotationDeg(0);
    setFlipHorizontal(false);
  }, [defaultAspectRatio]);

  const startHold2x = useCallback(() => {
    if (holdSpeedActiveRef.current) return;
    holdSpeedPrevRateRef.current = playbackRateRef.current;
    holdSpeedActiveRef.current = true;
    setHoldSpeedActive(true);
    const boosted = playbackRateRef.current >= 2 ? playbackRateRef.current : 2;
    setPlaybackRate(boosted);
    if (videoRef.current) videoRef.current.playbackRate = boosted;
  }, []);

  const stopHold2x = useCallback(() => {
    if (holdSpeedTimerRef.current) {
      window.clearTimeout(holdSpeedTimerRef.current);
      holdSpeedTimerRef.current = null;
    }
    if (!holdSpeedActiveRef.current) return;
    holdSpeedActiveRef.current = false;
    setHoldSpeedActive(false);
    const restore = holdSpeedPrevRateRef.current;
    setPlaybackRate(restore);
    if (videoRef.current) videoRef.current.playbackRate = restore;
  }, []);

  useEffect(() => () => stopHold2x(), [src, stopHold2x]);

  const handleStageMouseDown = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (isMiniplayer || e.button !== 2) return;
      if (holdSpeedTimerRef.current) window.clearTimeout(holdSpeedTimerRef.current);
      suppressNextContextMenuRef.current = false;
      holdSpeedTimerRef.current = window.setTimeout(() => {
        holdSpeedTimerRef.current = null;
        suppressNextContextMenuRef.current = true;
        startHold2x();
      }, 200);
      const onEnd = () => {
        stopHold2x();
        window.removeEventListener("mouseup", onEnd);
        window.removeEventListener("blur", onEnd);
      };
      window.addEventListener("mouseup", onEnd);
      window.addEventListener("blur", onEnd);
    },
    [isMiniplayer, startHold2x, stopHold2x]
  );

  const handleVideoPanStart = useCallback((e: React.MouseEvent<HTMLVideoElement>) => {
    if (isMiniplayer || e.button !== 0 || zoomLevel <= 1.01) return;
    panDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: panOffset.x,
      origY: panOffset.y,
      moved: false,
    };
    const onMove = (ev: MouseEvent) => {
      const drag = panDragRef.current;
      if (!drag) return;
      const dx = ev.clientX - drag.startX;
      const dy = ev.clientY - drag.startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        drag.moved = true;
      }
      const maxPanX = ((containerRef.current?.clientWidth || 800) * (zoomLevel - 1)) / 2 + 40;
      const maxPanY = ((containerRef.current?.clientHeight || 450) * (zoomLevel - 1)) / 2 + 40;
      setPanOffset({
        x: Math.max(-maxPanX, Math.min(maxPanX, drag.origX + dx)),
        y: Math.max(-maxPanY, Math.min(maxPanY, drag.origY + dy)),
      });
    };
    const onUp = () => {
      if (panDragRef.current?.moved) {
        suppressNextClickRef.current = true;
      }
      panDragRef.current = null;
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }, [isMiniplayer, zoomLevel, panOffset]);

  const readTrackCueLines = useCallback((el: HTMLTrackElement | null): string[] => {
    const tr = el?.track;
    if (!tr || !tr.activeCues) return [];
    if (tr.mode !== "hidden") tr.mode = "hidden";
    const lines: string[] = [];
    for (let i = 0; i < tr.activeCues.length; i++) {
      const cueText = (tr.activeCues[i] as VTTCue).text || "";
      const cleaned = cueText.replace(/<[^>]+>/g, "").trim();
      if (cleaned) lines.push(cleaned);
    }
    return lines;
  }, []);

  const refreshSubtitleLines = useCallback(() => {
    setPrimarySubLines(activeSubUrl ? readTrackCueLines(trackRef.current) : []);
    setSecondarySubLines(secondarySubUrl ? readTrackCueLines(secondaryTrackRef.current) : []);
  }, [activeSubUrl, secondarySubUrl, readTrackCueLines]);

  const applySubtitleCueOffset = useCallback((offsetMs: number) => {
    const v = videoRef.current;
    if (!v || !v.textTracks || v.textTracks.length === 0) return;
    const deltaSec = offsetMs / 1000;
    for (let t = 0; t < v.textTracks.length; t++) {
      const track = v.textTracks[t];
      if (track.mode !== "hidden") track.mode = "hidden";
      const cues = track.cues;
      if (!cues) continue;
      for (let i = 0; i < cues.length; i++) {
        const cue = cues[i];
        let base = baseCueTimesRef.current.get(cue);
        if (!base) {
          base = { start: cue.startTime, end: cue.endTime };
          baseCueTimesRef.current.set(cue, base);
        }
        const nextStart = Math.max(0, base.start + deltaSec);
        const nextEnd = Math.max(nextStart + 0.05, base.end + deltaSec);
        cue.startTime = nextStart;
        cue.endTime = nextEnd;
      }
    }
    refreshSubtitleLines();
  }, [refreshSubtitleLines]);

  useEffect(() => {
    applySubtitleCueOffset(subtitleOffsetMs);
  }, [subtitleOffsetMs, activeSubUrl, secondarySubUrl, applySubtitleCueOffset]);

  useEffect(() => {
    const pTrack = trackRef.current?.track;
    const sTrack = secondaryTrackRef.current?.track;
    if (pTrack && pTrack.mode !== "hidden") pTrack.mode = "hidden";
    if (sTrack && sTrack.mode !== "hidden") sTrack.mode = "hidden";
    refreshSubtitleLines();
    const onChange = () => refreshSubtitleLines();
    pTrack?.addEventListener("cuechange", onChange);
    sTrack?.addEventListener("cuechange", onChange);
    return () => {
      pTrack?.removeEventListener("cuechange", onChange);
      sTrack?.removeEventListener("cuechange", onChange);
    };
  }, [activeSubUrl, secondarySubUrl, refreshSubtitleLines]);

  const shiftSubtitleOffset = useCallback((deltaMs: number) => {
    setSubtitleOffsetMs((prev) => {
      const next = Math.max(-10000, Math.min(10000, prev + deltaMs));
      setStatusOsd({ id: Date.now(), text: `Subtitle Offset: ${next > 0 ? `+${next}` : next} ms` });
      return next;
    });
  }, []);

  const shiftAudioDelay = useCallback((deltaMs: number) => {
    if (!onChangeAudioDelayMs) return;
    const next = Math.max(0, Math.min(2000, audioDelayMs + deltaMs));
    onChangeAudioDelayMs(next);
    setStatusOsd({ id: Date.now(), text: `Audio Delay: ${next > 0 ? `+${next}` : next} ms` });
  }, [audioDelayMs, onChangeAudioDelayMs]);

  useEffect(() => {
    try {
      localStorage.setItem("vmp_video_volume", String(volume));
      localStorage.setItem("vmp_video_muted", String(muted));
    } catch { /* ignore */ }
    onVolumeSync?.(volume, muted);
  }, [volume, muted, onVolumeSync]);

  useEffect(() => {
    if (!videoRef.current) return;
    const v = videoRef.current;
    v.volume = muted ? 0 : volume;
    v.playbackRate = playbackRate;
    v.loop = loop;
    const vPitch = v as unknown as { preservesPitch?: boolean; webkitPreservesPitch?: boolean; mozPreservesPitch?: boolean };
    vPitch.preservesPitch = preservesPitch;
    vPitch.webkitPreservesPitch = preservesPitch;
    vPitch.mozPreservesPitch = preservesPitch;
  }, [volume, muted, playbackRate, loop, preservesPitch]);

  useEffect(() => { applyAudioPipeline(videoRef.current, audioConfig); }, [audioConfig, src]);

  const wakeControls = useCallback(() => {
    setShowControls(true);
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused && !settingsOpen && !subsOpen) {
        setShowControls(false);
      }
    }, 2500);
  }, [settingsOpen, subsOpen]);

  const adjustVolumeWheel = useCallback(
    (deltaY: number) => {
      if (deltaY === 0) return;
      const step = deltaY < 0 ? 0.05 : -0.05;
      const next = Math.max(0, Math.min(1, +(volumeRef.current + step).toFixed(2)));
      setMuted(false);
      setVolume(next);
      setStatusOsd({ id: Date.now(), text: `Volume: ${Math.round(next * 100)}%` });
      wakeControls();
    },
    [wakeControls]
  );

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    applyAudioPipeline(v, audioConfig);
    if (v.paused) {
      v.play().catch(() => { });
      setPlaying(true);
      triggerBezel("play");
    } else {
      v.pause();
      setPlaying(false);
      triggerBezel("pause");
    }
    wakeControls();
  }, [triggerBezel, wakeControls, audioConfig]);

  const syncPosition = useCallback(() => {
    const v = videoRef.current;
    if (!v || !onPositionSync) return;
    onPositionSync(v.currentTime || 0, v.duration || 0, v.playbackRate || 1);
  }, [onPositionSync]);

  const seekTo = useCallback((time: number) => {
    const v = videoRef.current;
    if (!v) return;
    const clamped = Math.max(0, Math.min(v.duration || time, time));
    v.currentTime = clamped;
    setCurrentTime(clamped);
    onPositionSync?.(clamped, v.duration || 0, v.playbackRate || 1);
  }, [onPositionSync]);

  const stepFrame = useCallback((direction: -1 | 1) => {
    const v = videoRef.current;
    if (!v) return;
    if (!v.paused) {
      v.pause();
      setPlaying(false);
    }
    const frameDur = 1 / 30;
    const dur = Number.isFinite(v.duration) ? v.duration : currentTime + 1;
    const next = Math.max(0, Math.min(dur, (v.currentTime || 0) + direction * frameDur));
    v.currentTime = next;
    setCurrentTime(next);
    triggerToolGlow("precision");
    setStatusOsd({ id: Date.now(), text: `Frame Step ${direction > 0 ? "+1" : "-1"} (${next.toFixed(3)}s)` });
    onPositionSync?.(next, v.duration || 0, v.playbackRate || 1);
  }, [currentTime, onPositionSync, triggerToolGlow]);

  const captureSnapshot = useCallback(async (fmtOverride?: "png" | "jpg") => {
    const v = videoRef.current;
    if (!v || v.videoWidth <= 0 || v.videoHeight <= 0) {
      setStatusOsd({ id: Date.now(), text: "Snapshot unavailable before video loads" });
      return;
    }
    const fmt = fmtOverride || snapshotFormat;
    const w = v.videoWidth;
    const h = v.videoHeight;
    const canvas = document.createElement("canvas");
    const quarterTurn = rotationDeg === 90 || rotationDeg === 270;
    canvas.width = quarterTurn ? h : w;
    canvas.height = quarterTurn ? w : h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    try {
      ctx.save();
      ctx.filter = effectiveVideoFilterCss && effectiveVideoFilterCss !== "none" ? effectiveVideoFilterCss : "none";
      ctx.translate(canvas.width / 2, canvas.height / 2);
      if (rotationDeg !== 0) ctx.rotate((rotationDeg * Math.PI) / 180);
      if (flipHorizontal) ctx.scale(-1, 1);
      ctx.drawImage(v, -w / 2, -h / 2, w, h);
      ctx.restore();

      const mime = fmt === "jpg" ? "image/jpeg" : "image/png";
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, 0.94));
      if (!blob) return;
      const bytes = new Uint8Array(await blob.arrayBuffer());
      triggerToolGlow("snapshot", true);
      if (onCaptureSnapshot) {
        const savedPath = await onCaptureSnapshot(bytes, fmt, v.currentTime || 0);
        setStatusOsd({
          id: Date.now(),
          text: savedPath ? `Saved ${fmt.toUpperCase()}: ${savedPath.split(/[\\/]/).pop()}` : `Snapshot captured (${fmt.toUpperCase()})`,
        });
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `snapshot_${Math.round(v.currentTime || 0)}s.${fmt}`;
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        setStatusOsd({ id: Date.now(), text: `Downloaded ${fmt.toUpperCase()} Snapshot` });
      }
    } catch {
      setStatusOsd({ id: Date.now(), text: "Snapshot blocked for cross-origin stream" });
    }
  }, [snapshotFormat, rotationDeg, flipHorizontal, effectiveVideoFilterCss, onCaptureSnapshot, triggerToolGlow]);

  const seekBy = useCallback((delta: number) => {
    const v = videoRef.current;
    if (!v || !v.duration) return;
    const fromTime = v.currentTime;
    const toTime = Math.max(0, Math.min(v.duration, fromTime + delta));
    v.currentTime = toTime;
    setCurrentTime(toTime);
    setSeekFlash({ id: Date.now(), fromPct: (fromTime / v.duration) * 100, toPct: (toTime / v.duration) * 100, delta });
    triggerBezel(delta < 0 ? "back" : "fwd");
    wakeControls();
    onPositionSync?.(toTime, v.duration, v.playbackRate || 1);
  }, [triggerBezel, wakeControls, onPositionSync]);

  const isInOutroWindow =
    duration > 120 &&
    currentTime >= Math.max(0, duration - Math.max(60, (outroSkipSeconds || 85) + 25));
  const activeSkipSec = isInOutroWindow
    ? Math.max(5, Math.min(300, outroSkipSeconds || 85))
    : Math.max(5, Math.min(300, introSkipSeconds || 85));

  const skipIntroOutro = useCallback(() => {
    if (!introOutroSkipEnabled) {
      setStatusOsd({ id: Date.now(), text: "Intro / Outro Skip is OFF" });
      return;
    }
    const v = videoRef.current;
    const dur = v?.duration || duration || 0;
    const cur = v?.currentTime || currentTime || 0;
    const inOutro = dur > 120 && cur >= Math.max(0, dur - Math.max(60, (outroSkipSeconds || 85) + 25));
    const jumpSec = inOutro
      ? Math.max(5, Math.min(300, outroSkipSeconds || 85))
      : Math.max(5, Math.min(300, introSkipSeconds || 85));
    seekBy(jumpSec);
    setStatusOsd({
      id: Date.now(),
      text: inOutro ? `Skipped Outro (+${jumpSec}s)` : `Skipped Intro (+${jumpSec}s)`,
    });
  }, [introOutroSkipEnabled, introSkipSeconds, outroSkipSeconds, duration, currentTime, seekBy]);

  const toggleFullscreen = useCallback(() => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) containerRef.current.requestFullscreen().catch(() => { });
    else document.exitFullscreen().catch(() => { });
  }, []);

  useEffect(() => {
    if (!playerControlRef) return;
    playerControlRef.current = {
      play: () => {
        const v = videoRef.current;
        if (!v) return;
        applyAudioPipeline(v, audioConfig);
        v.play().catch(() => { });
        setPlaying(true);
        syncPosition();
      },
      pause: () => {
        const v = videoRef.current;
        if (!v) return;
        v.pause();
        setPlaying(false);
        syncPosition();
      },
      stop: () => {
        const v = videoRef.current;
        if (!v) return;
        v.pause();
        v.currentTime = 0;
        setCurrentTime(0);
        setPlaying(false);
        onPositionSync?.(0, v.duration || 0, v.playbackRate || 1);
      },
      seekTo,
      seekBy,
      toggleMute: () => {
        setMuted((m) => !m);
        wakeControls();
      },
      setVolume: (nextVol: number) => {
        const clamped = Math.max(0, Math.min(1, nextVol));
        setVolume(clamped);
        if (clamped > 0) setMuted(false);
        wakeControls();
      },
      setMuted: (nextMuted: boolean) => {
        setMuted(nextMuted);
        wakeControls();
      },
      setPlaybackRate: (nextRate: number) => {
        const clamped = Math.max(0.25, Math.min(3, nextRate));
        setPlaybackRate(clamped);
        if (videoRef.current) videoRef.current.playbackRate = clamped;
        wakeControls();
      },
      toggleFullscreen: () => {
        toggleFullscreen();
      },
      getMediaDimensions: () => ({
        width: videoRef.current?.videoWidth || 0,
        height: videoRef.current?.videoHeight || 0,
        duration: Number.isFinite(videoRef.current?.duration) ? videoRef.current!.duration : 0,
      }),
      getCurrentTime: () => videoRef.current?.currentTime || 0,
      getAnalyser: () => getMediaElementAnalyser(videoRef.current),
      getVideoElement: () => videoRef.current,
    };
    return () => {
      playerControlRef.current = null;
    };
  }, [playerControlRef, audioConfig, seekTo, seekBy, syncPosition, onPositionSync, wakeControls, toggleFullscreen]);

  const togglePiP = async () => {
    const v = videoRef.current;
    if (!v) return;
    document.title = title;
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else if (v.requestPictureInPicture) await v.requestPictureInPicture();
    } catch { /* PiP not supported */ }
  };

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  useEffect(() => {
    if (isMiniplayer || !inAppShortcutsEnabled) return;
    const disabledSet = new Set(disabledShortcuts);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      switch (e.key.toLowerCase()) {
        case " ":
        case "k":
          if (disabledSet.has("video_play_pause")) return;
          e.preventDefault();
          togglePlay();
          break;
        case "f":
          if (disabledSet.has("video_fullscreen")) return;
          e.preventDefault();
          toggleFullscreen();
          break;
        case "t":
          if (disabledSet.has("video_theater")) return;
          e.preventDefault();
          onToggleTheater();
          break;
        case "m":
          if (disabledSet.has("video_mute")) return;
          e.preventDefault();
          setMuted((m) => !m);
          wakeControls();
          break;
        case "arrowright":
          if (disabledSet.has("video_seek_step")) return;
          e.preventDefault();
          seekBy(seekStep);
          break;
        case "arrowleft":
          if (disabledSet.has("video_seek_step")) return;
          e.preventDefault();
          seekBy(-seekStep);
          break;
        case "l":
          if (disabledSet.has("video_seek_10")) return;
          e.preventDefault();
          seekBy(10);
          break;
        case "j":
          if (disabledSet.has("video_seek_10")) return;
          e.preventDefault();
          seekBy(-10);
          break;
        case "arrowup":
          if (disabledSet.has("video_volume")) return;
          e.preventDefault();
          setMuted(false);
          setVolume((v) => Math.min(1, +(v + 0.1).toFixed(2)));
          wakeControls();
          break;
        case "arrowdown":
          if (disabledSet.has("video_volume")) return;
          e.preventDefault();
          setVolume((v) => Math.max(0, +(v - 0.1).toFixed(2)));
          wakeControls();
          break;
        case "g":
          if (disabledSet.has("video_sub_offset")) return;
          e.preventDefault();
          shiftSubtitleOffset(-(subtitleSyncStepMs || 100));
          wakeControls();
          break;
        case "h":
          if (disabledSet.has("video_sub_offset")) return;
          e.preventDefault();
          shiftSubtitleOffset(subtitleSyncStepMs || 100);
          wakeControls();
          break;
        case "[":
          if (disabledSet.has("video_audio_delay")) return;
          e.preventDefault();
          shiftAudioDelay(-100);
          wakeControls();
          break;
        case "]":
          if (disabledSet.has("video_audio_delay")) return;
          e.preventDefault();
          shiftAudioDelay(100);
          wakeControls();
          break;
        case ",":
          if (disabledSet.has("video_frame_step")) return;
          e.preventDefault();
          stepFrame(-1);
          wakeControls();
          break;
        case ".":
          if (disabledSet.has("video_frame_step")) return;
          e.preventDefault();
          stepFrame(1);
          wakeControls();
          break;
        case "s":
          if (disabledSet.has("video_snapshot")) return;
          e.preventDefault();
          captureSnapshot();
          wakeControls();
          break;
        case "n":
          if (disabledSet.has("video_intro_skip")) return;
          e.preventDefault();
          skipIntroOutro();
          break;
        case "z":
          if (disabledSet.has("video_hold_2x") || e.repeat) return;
          e.preventDefault();
          startHold2x();
          break;
        case "escape":
          if (canvasMenu) {
            setCanvasMenu(null);
          } else if (settingsOpen || subsOpen || bookmarksOpen || toolsOpen) {
            setSettingsOpen(false);
            setSubsOpen(false);
            setBookmarksOpen(false);
            setToolsOpen(false);
          }
          break;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "z") {
        stopHold2x();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", stopHold2x);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", stopHold2x);
    };
  }, [isMiniplayer, inAppShortcutsEnabled, disabledShortcuts, togglePlay, toggleFullscreen, onToggleTheater, seekBy, skipIntroOutro, wakeControls, seekStep, settingsOpen, subsOpen, bookmarksOpen, toolsOpen, shiftSubtitleOffset, shiftAudioDelay, stepFrame, captureSnapshot, startHold2x, stopHold2x]);

  useEffect(() => {
    const progressEl = progressWrapRef.current;
    const volEl = volumeGroupRef.current;
    const miniVolEl = miniVolRef.current;
    const stageEl = videoStageRef.current;

    const onProgressWheel = (e: WheelEvent) => {
      if (e.deltaY === 0) return;
      e.preventDefault();
      e.stopPropagation();
      const step = e.shiftKey ? 10 : 3;
      seekBy(e.deltaY < 0 ? step : -step);
    };
    const onVolumeWheel = (e: WheelEvent) => {
      if (e.deltaY === 0) return;
      e.preventDefault();
      e.stopPropagation();
      adjustVolumeWheel(e.deltaY);
    };
    const onStageWheel = (e: WheelEvent) => {
      if (e.deltaY === 0) return;
      if (e.ctrlKey && !isMiniplayer) {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.12 : -0.12;
        setZoomLevel((z) => {
          const next = Math.max(1, Math.min(3, +(z + delta).toFixed(2)));
          if (next <= 1.01) setPanOffset({ x: 0, y: 0 });
          return next;
        });
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      adjustVolumeWheel(e.deltaY);
    };

    progressEl?.addEventListener("wheel", onProgressWheel, { passive: false });
    volEl?.addEventListener("wheel", onVolumeWheel, { passive: false });
    miniVolEl?.addEventListener("wheel", onVolumeWheel, { passive: false });
    stageEl?.addEventListener("wheel", onStageWheel, { passive: false });
    return () => {
      progressEl?.removeEventListener("wheel", onProgressWheel);
      volEl?.removeEventListener("wheel", onVolumeWheel);
      miniVolEl?.removeEventListener("wheel", onVolumeWheel);
      stageEl?.removeEventListener("wheel", onStageWheel);
    };
  }, [isMiniplayer, loadingVideo, src, seekBy, adjustVolumeWheel]);

  const progressPct = duration > 0 ? (currentTime / duration) * 100 : 0;
  const bufferedPct = duration > 0 ? (buffered / duration) * 100 : 0;
  const activeChapter = chapters.find((c) => currentTime >= c.start && currentTime < c.end);
  const hoverChapter = hoverTime !== null ? chapters.find((c) => hoverTime >= c.start && hoverTime < c.end) : null;

  const applyProgressClientX = (clientX: number, forceSeek: boolean) => {
    const wrap = progressWrapRef.current;
    if (!wrap || duration <= 0) return;
    const rect = wrap.getBoundingClientRect();
    if (rect.width <= 0) return;
    const rawX = Math.max(0, Math.min(rect.width, clientX - rect.left));
    const ratio = rawX / rect.width;
    const targetTime = ratio * duration;

    setCurrentTime(targetTime);
    setHoverX(Math.max(85, Math.min(rect.width - 85, rawX)));
    setHoverTime(targetTime);
    pendingPreviewTimeRef.current = targetTime;

    const now = performance.now();
    const pv = previewVideoRef.current;
    if (pv && pv.readyState >= 1 && !pv.seeking && now - lastPreviewSeekRef.current > 60) {
      lastPreviewSeekRef.current = now;
      try { pv.currentTime = targetTime; } catch { /* ignore */ }
    }

    if (videoRef.current && (forceSeek || now - lastVideoSeekAtRef.current >= 45)) {
      lastVideoSeekAtRef.current = now;
      videoRef.current.currentTime = targetTime;
    }
  };

  const handleProgressPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || duration <= 0) return;
    if ((e.target as HTMLElement).closest(".ytp-bookmark-dot, .ytp-chapter-tick")) return;
    e.preventDefault();
    e.stopPropagation();

    const targetEl = e.currentTarget;
    try { targetEl.setPointerCapture?.(e.pointerId); } catch { /* ignore */ }

    videoScrubbingRef.current = true;
    setIsTimelineScrubbing(true);
    wakeControls();
    applyProgressClientX(e.clientX, true);

    const onMove = (ev: PointerEvent) => {
      applyProgressClientX(ev.clientX, false);
    };

    const finish = (ev?: PointerEvent) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      try {
        if (targetEl.hasPointerCapture?.(e.pointerId)) {
          targetEl.releasePointerCapture(e.pointerId);
        }
      } catch { /* ignore */ }
      if (ev) applyProgressClientX(ev.clientX, true);
      videoScrubbingRef.current = false;
      setIsTimelineScrubbing(false);
      syncPosition();
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
  };

  const handleMiniProgressPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || duration <= 0) return;
    e.preventDefault();
    e.stopPropagation();
    const barEl = e.currentTarget;
    try { barEl.setPointerCapture?.(e.pointerId); } catch { /* ignore */ }

    const scrubMini = (clientX: number, commit: boolean) => {
      const rect = barEl.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const t = ratio * duration;
      setCurrentTime(t);
      const now = performance.now();
      if (commit || now - lastVideoSeekAtRef.current >= 45) {
        lastVideoSeekAtRef.current = now;
        seekTo(t);
      }
    };

    videoScrubbingRef.current = true;
    scrubMini(e.clientX, true);
    const onMove = (ev: PointerEvent) => scrubMini(ev.clientX, false);
    const onUp = (ev?: PointerEvent) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      if (ev) scrubMini(ev.clientX, true);
      videoScrubbingRef.current = false;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  const handleProgressHover = (e: React.MouseEvent<HTMLDivElement>) => {
    if (videoScrubbingRef.current) return;
    if (enableTimelineHoverPreview && !previewActivated) {
      setPreviewActivated(true);
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const rawX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    setHoverX(Math.max(85, Math.min(rect.width - 85, rawX)));
    const targetTime = (rawX / rect.width) * (duration || 0);
    setHoverTime(targetTime);
    pendingPreviewTimeRef.current = targetTime;
    const pv = previewVideoRef.current;
    const now = performance.now();
    if (pv && duration > 0 && pv.readyState >= 1 && !pv.seeking && now - lastPreviewSeekRef.current > 60) {
      lastPreviewSeekRef.current = now;
      try { pv.currentTime = targetTime; } catch { /* ignore */ }
    }
  };

  const drawPreviewFrame = () => {
    const pv = previewVideoRef.current;
    const canvas = previewCanvasRef.current;
    if (!pv || !canvas) return;
    if (pv.videoWidth > 0 && pv.videoHeight > 0) {
      const ctx = canvas.getContext("2d");
      if (ctx) {
        try {
          ctx.drawImage(pv, 0, 0, canvas.width, canvas.height);
          setPreviewReady(true);
        } catch {
          /* CORS/tainted canvas falls back cleanly */
        }
      }
    }
    const pending = pendingPreviewTimeRef.current;
    if (pending !== null && !pv.seeking && Math.abs(pv.currentTime - pending) > 0.35) {
      lastPreviewSeekRef.current = performance.now();
      try { pv.currentTime = pending; } catch { /* ignore */ }
    }
  };

  const lastStageTapRef = useRef<{ time: number; x: number } | null>(null);

  const handleStageTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.changedTouches.length !== 1) return;
    const touch = e.changedTouches[0];
    const rect = e.currentTarget.getBoundingClientRect();
    const now = performance.now();
    const prev = lastStageTapRef.current;
    if (prev && now - prev.time < 300 && Math.abs(touch.clientX - prev.x) < 90 && rect.width > 0) {
      lastStageTapRef.current = null;
      const ratio = (touch.clientX - rect.left) / rect.width;
      if (ratio < 0.38) {
        seekBy(-seekStep);
      } else if (ratio > 0.62) {
        seekBy(seekStep);
      } else {
        togglePlay();
      }
      wakeControls();
    } else {
      lastStageTapRef.current = { time: now, x: touch.clientX };
      wakeControls();
    }
  };

  const speeds = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];
  const abActive = abLoop.a !== null && abLoop.b !== null && abLoop.b > abLoop.a + 0.25;
  const currentAudioLabel = audioTracks.find((a) => a.index === selectedAudioIndex)?.title || (audioTracks[0]?.title ?? "Default");
  const currentSubLabel = subtitles.length === 0 ? "Load" : subtitles.find((s) => s.id === activeSubId)?.label || "Off";

  return (
    <div className={`igneel-player-wrapper ${isMiniplayer ? "is-miniplayer" : ""}`}>
      {videoAmbientGlow && !isMiniplayer && !isFullscreen && !loadingVideo && (
        <div
          className={`ytp-ambient-halo ${shouldSampleAmbient && bgFrameReady ? "active" : ""}`}
          style={{ ["--ytp-ambient-rgb" as string]: ambientRgb }}
          aria-hidden="true"
        />
      )}
      {!loadingVideo && src && !isMiniplayer && enableTimelineHoverPreview && previewActivated && (
        <video
          ref={previewVideoRef}
          src={src}
          muted
          playsInline
          preload="metadata"
          crossOrigin={videoCorsDisabled ? undefined : "anonymous"}
          className="ytp-hidden-preview-video"
          onLoadedData={drawPreviewFrame}
          onSeeked={drawPreviewFrame}
        />
      )}

      <div
        ref={containerRef}
        className={`ytp-container ${isFullscreen ? "is-fullscreen" : ""} ${studioOpen && !isMiniplayer ? "studio-open" : ""} ${showControls || !playing ? "controls-visible" : "controls-hidden"}`}
        onMouseMove={wakeControls}
        onMouseLeave={() => { if (playing && !settingsOpen && !subsOpen && !bookmarksOpen && !toolsOpen && !studioOpen) setShowControls(false); }}
      >
        <div className="ytp-player-viewport">
          {svgStudioParams.active && (
            <svg width="0" height="0" className="ytp-svg-filter-defs" aria-hidden="true">
              <defs>
                <filter id={studioFilterId} colorInterpolationFilters="sRGB">
                  {svgStudioParams.denoiseStdDev > 0 && (
                    <feGaussianBlur in="SourceGraphic" stdDeviation={svgStudioParams.denoiseStdDev} result="denoised" />
                  )}
                  {svgStudioParams.sharpKernel && (
                    <feConvolveMatrix
                      in={svgStudioParams.denoiseStdDev > 0 ? "denoised" : "SourceGraphic"}
                      order="3"
                      kernelMatrix={svgStudioParams.sharpKernel}
                      preserveAlpha="true"
                      result="sharpened"
                    />
                  )}
                  <feColorMatrix
                    in={svgStudioParams.sharpKernel ? "sharpened" : svgStudioParams.denoiseStdDev > 0 ? "denoised" : "SourceGraphic"}
                    type="matrix"
                    values={svgStudioParams.colorMatrix}
                    result="matrixOut"
                  />
                  <feComponentTransfer in="matrixOut" result="graded">
                    <feFuncR type="table" tableValues={svgStudioParams.tableR} />
                    <feFuncG type="table" tableValues={svgStudioParams.tableG} />
                    <feFuncB type="table" tableValues={svgStudioParams.tableB} />
                  </feComponentTransfer>
                  {svgStudioParams.debandAlpha > 0 && (
                    <>
                      <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="1" seed="3" result="noiseRaw" />
                      <feComponentTransfer in="noiseRaw" result="noiseSoft">
                        <feFuncA type="linear" slope={svgStudioParams.debandAlpha} />
                      </feComponentTransfer>
                      <feMerge>
                        <feMergeNode in="graded" />
                        <feMergeNode in="noiseSoft" />
                      </feMerge>
                    </>
                  )}
                </filter>
              </defs>
            </svg>
          )}
          {loadingVideo ? (
            <div className="ytp-loading-overlay">
              <div className="ytp-spinner" />
              <span>Optimizing video stream...</span>
            </div>
          ) : (() => {
            const isQuarterTurn = rotationDeg === 90 || rotationDeg === 270;
            const cw = containerRef.current?.clientWidth || 16;
            const ch = containerRef.current?.clientHeight || 9;
            const vw = videoRef.current?.videoWidth || 16;
            const vh = videoRef.current?.videoHeight || 9;
            const rotateFit = isQuarterTurn
              ? Math.min(cw / Math.max(1, vh), ch / Math.max(1, vw)) / Math.min(cw / Math.max(1, vw), ch / Math.max(1, vh))
              : 1;
            const autoCropScale = activeStudioProfile.autoCropBlackBars && detectedCropZoom ? detectedCropZoom : 1;
            const totalScale = +(zoomLevel * autoCropScale * (Number.isFinite(rotateFit) && rotateFit > 0 ? Math.min(rotateFit, 1.5) : 1)).toFixed(4);
            const rawTransform =
              panOffset.x !== 0 || panOffset.y !== 0 || totalScale !== 1 || rotationDeg !== 0 || flipHorizontal
                ? `translate(${panOffset.x}px, ${panOffset.y}px) scale(${totalScale}) rotate(${rotationDeg}deg) scaleX(${flipHorizontal ? -1 : 1})`
                : undefined;
            const videoTransform = rawTransform
              ? videoHardwareDecoding
                ? `${rawTransform} translateZ(0)`
                : rawTransform
              : undefined;
            const wantsCors =
              !videoCorsDisabled &&
              (shouldSampleAmbient ||
                studioOpen ||
                Boolean(audioConfig?.dsp?.enabled) ||
                Boolean(audioConfig?.spatial8D) ||
                Math.abs((audioConfig?.preampBoost ?? 1) - 1) > 0.01);
            const aspectBoxStyle: React.CSSProperties =
              aspectPreset === "16:9" || aspectPreset === "21:9" || aspectPreset === "2.39:1"
                ? {
                  aspectRatio: aspectPreset === "16:9" ? "16 / 9" : aspectPreset === "21:9" ? "21 / 9" : "2.39 / 1",
                  width: "100%",
                  height: "auto",
                  maxWidth: "100%",
                  maxHeight: "100%",
                  objectFit: "fill",
                }
                : {
                  width: "100%",
                  height: "100%",
                  objectFit: aspectPreset === "fill" ? "cover" : "contain",
                };

            return (
              <div
                ref={videoStageRef}
                className={`ytp-video-stage ${zoomLevel > 1.01 ? "pannable" : ""}`}
                onMouseDown={handleStageMouseDown}
                onTouchEnd={handleStageTouchEnd}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (suppressNextContextMenuRef.current) {
                    suppressNextContextMenuRef.current = false;
                    return;
                  }
                  const vp = containerRef.current?.getBoundingClientRect();
                  const x = vp ? Math.max(8, Math.min(vp.width - 240, e.clientX - vp.left)) : 120;
                  const y = vp ? Math.max(8, Math.min(vp.height - 340, e.clientY - vp.top)) : 60;
                  setSettingsOpen(false);
                  setSubsOpen(false);
                  setBookmarksOpen(false);
                  setToolsOpen(false);
                  setCanvasMenu({ x, y, sub: null });
                }}
              >
                <video
                  ref={videoRef}
                  key={`${src}_${videoCorsDisabled ? "nocors" : "cors"}`}
                  src={src}
                  autoPlay
                  playsInline
                  preload="auto"
                  crossOrigin={wantsCors ? "anonymous" : undefined}
                  className="ytp-video"
                  style={{
                    ...aspectBoxStyle,
                    filter: effectiveVideoFilterCss,
                    transform: videoTransform,
                  }}
                  onMouseDown={handleVideoPanStart}
                  onError={() => {
                    if (wantsCors && !videoCorsDisabled) {
                      setVideoCorsDisabled(true);
                      return;
                    }
                    setVideoLoadFailed(true);
                    onPlaybackError();
                  }}
                  onCanPlay={() => {
                    setVideoLoadFailed(false);
                    const v = videoRef.current;
                    if (v) {
                      paintBackdropFrame(true);
                      if (v.paused && playing) v.play().catch(() => { });
                    }
                  }}
                  onLoadedData={() => {
                    paintBackdropFrame(true);
                  }}
                  onResize={() => {
                    paintBackdropFrame(true);
                  }}
                  onClick={() => {
                    if (suppressNextClickRef.current) {
                      suppressNextClickRef.current = false;
                      return;
                    }
                    if (canvasMenu) {
                      setCanvasMenu(null);
                      return;
                    }
                    if (isMiniplayer) { togglePlay(); return; }
                    setSettingsOpen(false);
                    setSubsOpen(false);
                    setBookmarksOpen(false);
                    setToolsOpen(false);
                    togglePlay();
                  }}
                  onDoubleClick={(e) => {
                    if (isMiniplayer) { onExpandMiniplayer(); return; }
                    const rect = e.currentTarget.getBoundingClientRect();
                    const x = e.clientX - rect.left;
                    if (x < rect.width * 0.33) seekBy(-seekStep);
                    else if (x > rect.width * 0.66) seekBy(seekStep);
                    else toggleFullscreen();
                  }}
                  onPlay={() => { setPlaying(true); applyAudioPipeline(videoRef.current, audioConfig); syncPosition(); paintBackdropFrame(true); }}
                  onPause={() => { setPlaying(false); syncPosition(); }}
                  onSeeked={() => { syncPosition(); refreshSubtitleLines(); paintBackdropFrame(true); }}
                  onDurationChange={() => {
                    const v = videoRef.current;
                    if (!v) return;
                    if (Number.isFinite(v.duration)) setDuration(v.duration);
                    syncPosition();
                  }}
                  onRateChange={syncPosition}
                  onTimeUpdate={() => {
                    const v = videoRef.current;
                    if (!v || videoScrubbingRef.current) return;
                    if (abLoop.a !== null && abLoop.b !== null && abLoop.b > abLoop.a + 0.25 && v.currentTime >= abLoop.b) {
                      v.currentTime = abLoop.a;
                      setCurrentTime(abLoop.a);
                      refreshSubtitleLines();
                      return;
                    }
                    setCurrentTime(v.currentTime);
                    if (v.buffered.length > 0) setBuffered(v.buffered.end(v.buffered.length - 1));
                    refreshSubtitleLines();
                    onProgressTick?.(v.currentTime || 0, v.duration || 0);
                  }}
                  onLoadedMetadata={() => {
                    const v = videoRef.current;
                    if (!v) return;
                    setDuration(v.duration);
                    v.playbackRate = playbackRate;
                    const vPitch = v as unknown as { preservesPitch?: boolean; webkitPreservesPitch?: boolean; mozPreservesPitch?: boolean };
                    vPitch.preservesPitch = preservesPitch;
                    vPitch.webkitPreservesPitch = preservesPitch;
                    vPitch.mozPreservesPitch = preservesPitch;
                    v.volume = muted ? 0 : volume;
                    if (resumeTimeRef.current > 0 && resumeTimeRef.current < v.duration) {
                      v.currentTime = resumeTimeRef.current;
                      resumeTimeRef.current = 0;
                    } else if (initialResumeTime > 0 && initialResumeTime < v.duration - 2) {
                      v.currentTime = initialResumeTime;
                      setCurrentTime(initialResumeTime);
                    }
                    syncPosition();
                    onProgressTick?.(v.currentTime || 0, v.duration || 0);
                    v.play().catch(() => { });
                  }}
                  onEnded={() => {
                    if (!loop) {
                      onVideoEnded?.();
                      if (autoPlayNext && hasNext) onNext();
                    }
                  }}
                >
                  {activeSubUrl && (
                    <track
                      ref={trackRef}
                      key={`p_${activeSubUrl}`}
                      kind="subtitles"
                      src={activeSubUrl}
                      default
                      onLoad={() => applySubtitleCueOffset(subtitleOffsetMs)}
                    />
                  )}
                  {secondarySubUrl && (
                    <track
                      ref={secondaryTrackRef}
                      key={`s_${secondarySubUrl}`}
                      kind="subtitles"
                      src={secondarySubUrl}
                      default
                      onLoad={() => applySubtitleCueOffset(subtitleOffsetMs)}
                    />
                  )}
                </video>
                {videoLoadFailed && !loadingVideo && (
                  <div className="ytp-loading-overlay ytp-error-overlay">
                    <span>Unable to play video stream natively on this device.</span>
                    <button
                      type="button"
                      className="small-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        setVideoLoadFailed(false);
                        setVideoCorsDisabled(true);
                        const v = videoRef.current;
                        if (v) {
                          v.load();
                          v.play().catch(() => { });
                        } else {
                          onPlaybackError();
                        }
                      }}
                    >
                      Retry Playback
                    </button>
                  </div>
                )}
                {studioSplitEnabled && !isMiniplayer && (
                  <>
                    <canvas
                      ref={splitCanvasRef}
                      className="ytp-split-before-canvas"
                      style={{
                        ...aspectBoxStyle,
                        transform: videoTransform,
                        clipPath: `inset(0 ${100 - studioSplitPct}% 0 0)`,
                      }}
                    />
                    <div
                      className="ytp-split-divider"
                      style={{ left: `${studioSplitPct}%` }}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        splitDragActiveRef.current = true;
                        const stageEl = videoStageRef.current;
                        const updatePct = (clientX: number) => {
                          if (!stageEl) return;
                          const r = stageEl.getBoundingClientRect();
                          if (r.width <= 0) return;
                          setStudioSplitPct(Math.max(4, Math.min(96, ((clientX - r.left) / r.width) * 100)));
                        };
                        const onMove = (ev: PointerEvent | MouseEvent) => updatePct(ev.clientX);
                        const onUp = () => {
                          splitDragActiveRef.current = false;
                          window.removeEventListener("mousemove", onMove);
                          window.removeEventListener("mouseup", onUp);
                        };
                        window.addEventListener("mousemove", onMove);
                        window.addEventListener("mouseup", onUp);
                      }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span className="ytp-split-tag before">Before</span>
                      <div className="ytp-split-handle">
                        <Columns2 size={13} />
                      </div>
                      <span className="ytp-split-tag after">After</span>
                    </div>
                  </>
                )}
              </div>
            );
          })()}

          {isMiniplayer ? (
            isCompactWindow ? null : (
              <div className={`miniplayer-overlay ${!playing ? "paused-idle" : ""}`} onClick={(e) => e.stopPropagation()}>
                <div className="miniplayer-top drag-handle" onMouseDown={onMiniplayerDragStart} onDoubleClick={onExpandMiniplayer} title="Drag to move • Double-click to expand">
                  <GripHorizontal size={15} className="drag-grip-icon" />
                  <span className="miniplayer-title">{title}</span>
                  <div className="miniplayer-actions" onMouseDown={(e) => e.stopPropagation()}>
                    <button className="miniplayer-btn" onClick={onExpandMiniplayer} title="Expand to full player">
                      <Maximize2 size={14} />
                    </button>
                    <button className="miniplayer-btn" onClick={onCloseMiniplayer} title="Close popup">
                      <X size={15} />
                    </button>
                  </div>
                </div>
                <div className="miniplayer-bottom-stack">
                  <div
                    className="miniplayer-bar interactive"
                    draggable={false}
                    onDragStart={(e) => e.preventDefault()}
                    onPointerDown={handleMiniProgressPointerDown}
                    title="Drag or click to seek"
                  >
                    <div className="miniplayer-bar-fill" style={{ width: `${progressPct}%` }} />
                  </div>
                  <div className="miniplayer-bottom">
                    <div className="miniplayer-transport">
                      <TransportPreviewTrigger preview={prevVideoPreview} preferredSide="top">
                        <button className="miniplayer-ctrl-btn" disabled={!hasPrev} onClick={onPrev} aria-label="Previous video">
                          <SkipBack size={14} fill="currentColor" />
                        </button>
                      </TransportPreviewTrigger>
                      <button className="miniplayer-play" onClick={togglePlay} title={playing ? "Pause" : "Play"}>
                        {playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
                      </button>
                      <TransportPreviewTrigger preview={nextVideoPreview} preferredSide="top">
                        <button className="miniplayer-ctrl-btn" disabled={!hasNext} onClick={onNext} aria-label="Next video">
                          <SkipForward size={14} fill="currentColor" />
                        </button>
                      </TransportPreviewTrigger>
                    </div>
                    <span className="miniplayer-time">{formatTime(currentTime)}</span>
                    <div className="miniplayer-vol" ref={miniVolRef}>
                      <button className="miniplayer-ctrl-btn" onClick={() => setMuted((m) => !m)} title={muted ? "Unmute" : "Mute"}>
                        {muted || volume === 0 ? <VolumeX size={14} /> : volume < 0.5 ? <Volume1 size={14} /> : <Volume2 size={14} />}
                      </button>
                      <input
                        type="range"
                        className="miniplayer-vol-slider"
                        min={0}
                        max={1}
                        step={0.02}
                        value={muted ? 0 : volume}
                        onChange={(e) => { setMuted(false); setVolume(Number(e.target.value)); }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            )
          ) : (
            <>
              <div className="ytp-top-gradient">
                <span className="ytp-top-title">{title}</span>
                {activeChapter && <span className="ytp-top-chapter">• {activeChapter.title}</span>}
              </div>

              {isFullscreen && (
                <button
                  type="button"
                  className="ytp-fs-exit-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleFullscreen();
                  }}
                  title="Exit Fullscreen"
                  aria-label="Exit Fullscreen"
                >
                  <X size={18} strokeWidth={2.2} />
                </button>
              )}

              {bezel && (
                <div key={bezel.id} className={`ytp-bezel ${bezel.type === "back" ? "left" : bezel.type === "fwd" ? "right" : "center"}`}>
                  {bezel.type === "play" && <Play size={34} fill="currentColor" />}
                  {bezel.type === "pause" && <Pause size={34} fill="currentColor" />}
                  {bezel.type === "back" && <div className="ytp-seek-badge"><RotateCcw size={26} /><span>-{seekStep}s</span></div>}
                  {bezel.type === "fwd" && <div className="ytp-seek-badge"><RotateCw size={26} /><span>+{seekStep}s</span></div>}
                </div>
              )}

              {snapFlashId && <div key={snapFlashId} className="ytp-snap-flash" />}

              {holdSpeedActive && (
                <div className="ytp-hold-speed-pill">
                  <FastForward size={14} />
                  <span>2x Speed</span>
                </div>
              )}

              {statusOsd && (
                <div key={statusOsd.id} className="ytp-status-osd">
                  {statusOsd.text}
                </div>
              )}

              {!isMiniplayer && introOutroSkipEnabled && !introDismissed && duration > Math.min(introSkipSeconds, outroSkipSeconds) + 25 && (() => {
                const inIntroWindow = currentTime >= 0.5 && currentTime <= Math.max(180, introSkipSeconds + 90);
                const outroThreshold = Math.max(75, outroSkipSeconds + 25);
                const inOutroWindow = duration > 150 && currentTime >= duration - outroThreshold;
                if (!inIntroWindow && !inOutroWindow) return null;
                return (
                  <div className="ytp-skip-overlay-pill" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className="ytp-skip-overlay-action"
                      onClick={() => (inOutroWindow && hasNext ? onNext() : skipIntroOutro())}
                      title={
                        inOutroWindow && hasNext
                          ? `Play next: ${nextVideoTitle || "Next episode"}`
                          : inOutroWindow
                            ? `Skip Outro +${outroSkipSeconds}s (N)`
                            : `Skip Intro +${introSkipSeconds}s (N)`
                      }
                    >
                      {inOutroWindow && hasNext ? (
                        <>
                          <SkipForward size={14} fill="currentColor" />
                          <span>Skip Outro • {nextEpisodeLabel ? `Next ${nextEpisodeLabel}` : "Next Episode"}</span>
                        </>
                      ) : inOutroWindow ? (
                        <>
                          <FastForward size={14} />
                          <span>Skip Outro +{outroSkipSeconds}s</span>
                        </>
                      ) : (
                        <>
                          <FastForward size={14} />
                          <span>Skip Intro +{introSkipSeconds}s</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      className="ytp-skip-overlay-dismiss"
                      onClick={() => setIntroDismissed(true)}
                      title="Hide overlay for this video"
                    >
                      <X size={12} />
                    </button>
                  </div>
                );
              })()}

              {(secondarySubLines.length > 0 || primarySubLines.length > 0) && (() => {
                const o = subtitleStyle.outlineSize;
                const outlineShadow = o > 0
                  ? [
                    `-${o}px -${o}px 0 #000`,
                    `${o}px -${o}px 0 #000`,
                    `-${o}px ${o}px 0 #000`,
                    `${o}px ${o}px 0 #000`,
                    `0 -${o}px 0 #000`,
                    `0 ${o}px 0 #000`,
                    `-${o}px 0 0 #000`,
                    `${o}px 0 0 #000`,
                  ].join(", ")
                  : "none";
                const boxBg = `rgba(0, 0, 0, ${(Math.max(0, Math.min(100, subtitleStyle.bgOpacity)) / 100).toFixed(2)})`;
                const baseFontSize = subtitleStyle.fontSize;
                return (
                  <div className="ytp-sub-overlay" style={{ bottom: `${subtitleStyle.verticalPos}%` }}>
                    {secondarySubLines.map((line, idx) => (
                      <div
                        key={`sec_${idx}`}
                        className="ytp-sub-line secondary"
                        style={{
                          fontFamily: subtitleStyle.fontFamily,
                          fontSize: `${Math.max(12, Math.round(baseFontSize * 0.85))}px`,
                          color: "#d4d4d4",
                          textShadow: outlineShadow,
                          backgroundColor: boxBg,
                        }}
                      >
                        {line}
                      </div>
                    ))}
                    {primarySubLines.map((line, idx) => (
                      <div
                        key={`pri_${idx}`}
                        className="ytp-sub-line"
                        style={{
                          fontFamily: subtitleStyle.fontFamily,
                          fontSize: `${baseFontSize}px`,
                          color: subtitleStyle.textColor,
                          textShadow: outlineShadow,
                          backgroundColor: boxBg,
                        }}
                      >
                        {line}
                      </div>
                    ))}
                  </div>
                );
              })()}

              <div className="ytp-chrome" onClick={(e) => e.stopPropagation()}>
                <div
                  className={`ytp-progress-wrap ${isTimelineScrubbing ? "scrubbing" : ""}`}
                  ref={progressWrapRef}
                  draggable={false}
                  onDragStart={(e) => e.preventDefault()}
                  onPointerDown={handleProgressPointerDown}
                  onMouseMove={handleProgressHover}
                  onMouseLeave={() => {
                    if (!videoScrubbingRef.current) setHoverTime(null);
                  }}
                >
                  {hoverTime !== null && (
                    <div className="ytp-hover-preview" style={{ left: `${hoverX}px` }}>
                      {enableTimelineHoverPreview && (
                        <div className="ytp-preview-frame">
                          <canvas ref={previewCanvasRef} width={160} height={90} className={previewReady ? "visible" : "hidden"} />
                          {!previewReady && (fallbackThumb ? <img src={fallbackThumb} alt="" className="ytp-preview-fallback" /> : <div className="ytp-preview-skeleton" />)}
                        </div>
                      )}
                      {hoverChapter && <div className="ytp-hover-chapter">{hoverChapter.title}</div>}
                      <div className="ytp-hover-timestamp">{formatTime(hoverTime)}</div>
                    </div>
                  )}

                  {seekFlash && (
                    <div key={`lbl_${seekFlash.id}`} className="ytp-timeline-seek-label" style={{ left: `${Math.max(6, Math.min(94, seekFlash.toPct))}%` }}>
                      {seekFlash.delta > 0 ? `+${seekFlash.delta}s` : `${seekFlash.delta}s`}
                    </div>
                  )}

                  <div className="ytp-progress-track">
                    <div className="ytp-progress-buffered" style={{ width: `${bufferedPct}%` }} />
                    <div className="ytp-progress-played" style={{ width: `${progressPct}%` }} />
                    {duration > 0 && abLoop.a !== null && abLoop.b !== null && abLoop.b > abLoop.a && (
                      <div
                        className="ytp-ab-range"
                        style={{
                          left: `${(abLoop.a / duration) * 100}%`,
                          width: `${((abLoop.b - abLoop.a) / duration) * 100}%`,
                        }}
                      />
                    )}
                    {duration > 0 && abLoop.a !== null && (
                      <div className="ytp-ab-marker" title={`Loop A: ${formatTime(abLoop.a)}`} style={{ left: `${(abLoop.a / duration) * 100}%` }} />
                    )}
                    {duration > 0 && abLoop.b !== null && (
                      <div className="ytp-ab-marker b" title={`Loop B: ${formatTime(abLoop.b)}`} style={{ left: `${(abLoop.b / duration) * 100}%` }} />
                    )}
                    {duration > 0 && bookmarks.map((bm) => (
                      <button
                        key={bm.id}
                        type="button"
                        className="ytp-bookmark-dot"
                        title={`${bm.label} (${formatTime(bm.time)})`}
                        style={{ left: `${Math.min(100, (bm.time / duration) * 100)}%` }}
                        onClick={(e) => {
                          e.stopPropagation();
                          seekTo(bm.time);
                        }}
                      />
                    ))}
                    {seekFlash && (
                      <div key={seekFlash.id} className="ytp-seek-flash" style={{ left: `${Math.min(seekFlash.fromPct, seekFlash.toPct)}%`, width: `${Math.max(1.5, Math.abs(seekFlash.toPct - seekFlash.fromPct))}%` }} />
                    )}
                    {duration > 0 && chapters.slice(1).map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        className={`ytp-chapter-tick ${activeChapter?.id === c.id ? "active" : ""}`}
                        style={{ left: `${(c.start / duration) * 100}%` }}
                        title={`${c.title} (${formatTime(c.start)})`}
                        onClick={(e) => {
                          e.stopPropagation();
                          seekTo(c.start);
                        }}
                      />
                    ))}
                    <div className="ytp-progress-thumb" style={{ left: `${progressPct}%` }} />
                  </div>
                </div>

                <div className="ytp-controls-row">
                  <div className="ytp-pill-group">
                    {hasPrev && (
                      <TransportPreviewTrigger preview={prevVideoPreview} preferredSide="top">
                        <button className="ytp-btn" onClick={onPrev} aria-label="Previous video">
                          <SkipBack size={19} fill="currentColor" />
                        </button>
                      </TransportPreviewTrigger>
                    )}
                    <button className="ytp-btn ytp-play-btn" onClick={togglePlay} title={playing ? "Pause (k)" : "Play (k)"}>
                      {playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
                    </button>
                    {hasNext && (
                      <TransportPreviewTrigger preview={nextVideoPreview} preferredSide="top">
                        <button
                          className="ytp-btn"
                          onClick={onNext}
                          aria-label="Next video"
                        >
                          <SkipForward size={19} fill="currentColor" />
                        </button>
                      </TransportPreviewTrigger>
                    )}
                    <button className="ytp-btn" onClick={() => seekBy(-seekStep)} title={`Back ${seekStep}s`}><RotateCcw size={17} /></button>
                    <button className="ytp-btn" onClick={() => seekBy(seekStep)} title={`Forward ${seekStep}s`}><RotateCw size={17} /></button>
                    {introOutroSkipEnabled && (
                      <button
                        type="button"
                        className="ytp-skip-pill-btn"
                        onClick={skipIntroOutro}
                        title={`${isInOutroWindow ? `Skip Outro (+${activeSkipSec}s)` : `Skip Intro (+${activeSkipSec}s)`} • Shortcut: N`}
                      >
                        <FastForward size={13} />
                        <span>+{activeSkipSec}s</span>
                      </button>
                    )}

                    <div className="ytp-volume-group" ref={volumeGroupRef}>
                      <button className="ytp-btn" onClick={() => setMuted((m) => !m)} title={muted ? "Unmute (m)" : "Mute (m)"}>
                        {muted || volume === 0 ? <VolumeX size={20} /> : volume < 0.5 ? <Volume1 size={20} /> : <Volume2 size={20} />}
                      </button>
                      <div className="ytp-volume-slider-wrap">
                        <input type="range" className="ytp-volume-slider" min={0} max={1} step={0.02} value={muted ? 0 : volume} onChange={(e) => { setMuted(false); setVolume(Number(e.target.value)); }} />
                      </div>
                    </div>

                    <div
                      className="ytp-time-display clickable"
                      onClick={() => onOpenTimestampJump?.()}
                      title="Click or press Ctrl+T to jump to exact timestamp"
                    >
                      <span>{formatTime(currentTime)}</span>
                      <span className="ytp-time-sep">/</span>
                      <span className="ytp-time-dur">{formatTime(duration)}</span>
                    </div>
                    {!isMiniplayer && activeChapter && (
                      <button
                        type="button"
                        className="ytp-time-chapter-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          const sec = containerRef.current?.parentElement?.querySelector(".chapters-section");
                          sec?.scrollIntoView({ behavior: "smooth", block: "nearest" });
                        }}
                        title={`Chapter: ${activeChapter.title} (Click to view all chapters)`}
                      >
                        <span>• {activeChapter.title}</span>
                        <ChevronRight size={13} />
                      </button>
                    )}
                  </div>

                  <div className="ytp-right-cluster">
                    <div className="ytp-pill-group ytp-precision-pill">
                      <button
                        type="button"
                        className={`ytp-btn ${toolGlow === "snapshot" ? "ytp-snap-glow" : ""}`}
                        onClick={() => captureSnapshot()}
                        title={`One-Click Snapshot (${snapshotFormat.toUpperCase()} • S)`}
                      >
                        <Camera size={17} />
                      </button>

                      <div className="ytp-settings-anchor">
                        <button
                          type="button"
                          className={`ytp-btn ${toolsOpen ? "active-icon" : ""} ${toolGlow === "precision" ? "ytp-precision-glow" : ""}`}
                          onClick={() => {
                            setToolsOpen((o) => {
                              const next = !o;
                              if (next) triggerToolGlow("precision");
                              return next;
                            });
                            setBookmarksOpen(false);
                            setSettingsOpen(false);
                            setSubsOpen(false);
                          }}
                          title="Precision Tools: Frame Step, Jump (Ctrl+T), Snapshot & Trim"
                        >
                          <Scissors size={17} />
                        </button>
                        {toolsOpen && (
                          <div className="ytp-settings-menu ytp-bookmarks-menu">
                            <div className="ytp-menu-title-row"><span>Precision Video Tools</span></div>
                            <div className="ytp-sync-control">
                              <div className="ytp-inline-label"><span>Frame-by-Frame (, / .)</span><strong>{formatTime(currentTime)}</strong></div>
                              <div className="ytp-geom-actions">
                                <button type="button" className="ytp-ab-btn" onClick={() => stepFrame(-1)}>
                                  <StepBack size={13} /> -1 Frame
                                </button>
                                <button type="button" className="ytp-ab-btn" onClick={() => stepFrame(1)}>
                                  +1 Frame <StepForward size={13} />
                                </button>
                              </div>
                            </div>
                            <div className="ytp-menu-divider" />
                            <div className="ytp-sync-control">
                              <div className="ytp-inline-label"><span>Frame Snapshot (S)</span><strong>{snapshotFormat.toUpperCase()}</strong></div>
                              <div className="ytp-geom-actions">
                                <button type="button" className={`ytp-ab-btn ${snapshotFormat === "png" ? "set" : ""}`} onClick={() => { setSnapshotFormat("png"); captureSnapshot("png"); }}>
                                  Capture PNG
                                </button>
                                <button type="button" className={`ytp-ab-btn ${snapshotFormat === "jpg" ? "set" : ""}`} onClick={() => { setSnapshotFormat("jpg"); captureSnapshot("jpg"); }}>
                                  Capture JPG
                                </button>
                              </div>
                            </div>
                            <div className="ytp-menu-divider" />
                            {onOpenTimestampJump && (
                              <button className="ytp-menu-nav-row" onClick={() => { triggerToolGlow("precision"); setToolsOpen(false); onOpenTimestampJump(); }}>
                                <span className="ytp-nav-left"><Clock size={15} /> Jump to Timestamp</span>
                                <span className="ytp-nav-right">Ctrl+T<ChevronRight size={14} /></span>
                              </button>
                            )}
                            {onOpenClipTrimmer && (
                              <button className="ytp-menu-nav-row" onClick={() => { triggerToolGlow("precision"); setToolsOpen(false); onOpenClipTrimmer(currentTime, duration); }}>
                                <span className="ytp-nav-left"><Scissors size={15} /> Trim Video Clip</span>
                                <span className="ytp-nav-right"><ChevronRight size={14} /></span>
                              </button>
                            )}
                            {(onToggleIntroOutroSkip || onChangeIntroSkipSeconds || onChangeOutroSkipSeconds) && (
                              <>
                                <div className="ytp-menu-divider" />
                                <div className="ytp-sync-control">
                                  {onToggleIntroOutroSkip && (
                                    <button
                                      type="button"
                                      className="ytp-menu-toggle compact"
                                      onClick={() => onToggleIntroOutroSkip(!introOutroSkipEnabled)}
                                    >
                                      <span className="ytp-nav-left"><FastForward size={14} /> Intro / Outro Skip (N)</span>
                                      <span className={`ytp-switch ${introOutroSkipEnabled ? "on" : ""}`} />
                                    </button>
                                  )}
                                  {introOutroSkipEnabled && onChangeIntroSkipSeconds && (
                                    <div className="ytp-skip-group">
                                      <div className="ytp-inline-label">
                                        <span>Intro Skip</span>
                                        <input
                                          type="number"
                                          className="ytp-skip-num-input"
                                          min={5}
                                          max={300}
                                          step={5}
                                          value={introSkipSeconds}
                                          onChange={(e) => onChangeIntroSkipSeconds(Math.max(5, Math.min(300, Number(e.target.value) || 85)))}
                                        />
                                      </div>
                                      <div className="ytp-skip-presets">
                                        {[60, 85, 90, 120].map((sec) => (
                                          <button
                                            key={`in_${sec}`}
                                            type="button"
                                            className={introSkipSeconds === sec ? "active" : ""}
                                            onClick={() => onChangeIntroSkipSeconds(sec)}
                                          >
                                            +{sec}s
                                          </button>
                                        ))}
                                      </div>
                                    </div>
                                  )}
                                  {introOutroSkipEnabled && onChangeOutroSkipSeconds && (
                                    <div className="ytp-skip-group">
                                      <div className="ytp-inline-label">
                                        <span>Outro Skip</span>
                                        <input
                                          type="number"
                                          className="ytp-skip-num-input"
                                          min={5}
                                          max={300}
                                          step={5}
                                          value={outroSkipSeconds}
                                          onChange={(e) => onChangeOutroSkipSeconds(Math.max(5, Math.min(300, Number(e.target.value) || 85)))}
                                        />
                                      </div>
                                      <div className="ytp-skip-presets">
                                        {[60, 85, 90, 120].map((sec) => (
                                          <button
                                            key={`out_${sec}`}
                                            type="button"
                                            className={outroSkipSeconds === sec ? "active" : ""}
                                            onClick={() => onChangeOutroSkipSeconds(sec)}
                                          >
                                            +{sec}s
                                          </button>
                                        ))}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="ytp-pill-group">
                      <button className="ytp-autoplay-btn" onClick={onToggleAutoPlay} title={autoPlayNext ? "Autoplay is ON" : "Autoplay is OFF"}>
                        <span className={`ytp-autoplay-track ${autoPlayNext ? "on" : ""}`}>
                          <span className="ytp-autoplay-knob">{autoPlayNext ? <Play size={9} fill="#000" /> : <Pause size={9} fill="#000" />}</span>
                        </span>
                      </button>

                      <div className="ytp-settings-anchor">
                        <button
                          className={`ytp-btn ${abActive || bookmarks.length > 0 ? "active-icon" : ""}`}
                          onClick={() => { setBookmarksOpen((o) => !o); setToolsOpen(false); setSettingsOpen(false); setSubsOpen(false); }}
                          title="A-B Loop & Bookmarks"
                        >
                          <Bookmark size={18} />
                        </button>
                        {bookmarksOpen && (
                          <div className="ytp-settings-menu ytp-bookmarks-menu">
                            <div className="ytp-menu-title-row">
                              <span>A-B Loop</span>
                              {abActive && <span className="ytp-ab-badge">{formatTime(abLoop.a!)} → {formatTime(abLoop.b!)}</span>}
                            </div>
                            <div className="ytp-ab-controls">
                              <button
                                className={`ytp-ab-btn ${abLoop.a !== null ? "set" : ""}`}
                                onClick={() => setAbLoop((prev) => ({ a: currentTime, b: prev.b !== null && prev.b > currentTime ? prev.b : null }))}
                              >
                                Set A {abLoop.a !== null ? `(${formatTime(abLoop.a)})` : ""}
                              </button>
                              <button
                                className={`ytp-ab-btn ${abLoop.b !== null ? "set" : ""}`}
                                onClick={() => setAbLoop((prev) => ({ a: prev.a ?? 0, b: currentTime }))}
                              >
                                Set B {abLoop.b !== null ? `(${formatTime(abLoop.b)})` : ""}
                              </button>
                              {(abLoop.a !== null || abLoop.b !== null) && (
                                <button className="ytp-ab-btn clear" onClick={() => setAbLoop({ a: null, b: null })}>Clear</button>
                              )}
                            </div>
                            <div className="ytp-menu-divider" />
                            <div className="ytp-menu-title-row"><span>Bookmarks ({bookmarks.length})</span></div>
                            {onAddBookmark && (
                              <div className="ytp-bm-form">
                                <input
                                  type="text"
                                  placeholder={`Bookmark at ${formatTime(currentTime)}`}
                                  value={bmLabel}
                                  onChange={(e) => setBmLabel(e.target.value)}
                                />
                                <input
                                  type="text"
                                  placeholder="Optional note..."
                                  value={bmNote}
                                  onChange={(e) => setBmNote(e.target.value)}
                                />
                                <button
                                  className="ytp-load-sub-btn"
                                  onClick={() => {
                                    const lbl = bmLabel.trim() || `Bookmark ${formatTime(currentTime)}`;
                                    onAddBookmark(currentTime, lbl, bmNote.trim());
                                    setBmLabel("");
                                    setBmNote("");
                                  }}
                                >
                                  <Bookmark size={13} /><span>Save at {formatTime(currentTime)}</span>
                                </button>
                              </div>
                            )}
                            {bookmarks.length > 0 && (
                              <div className="ytp-submenu-list">
                                {bookmarks.map((bm) => (
                                  <div key={bm.id} className="ytp-bm-row">
                                    <button className="ytp-bm-jump" onClick={() => { seekTo(bm.time); setBookmarksOpen(false); }}>
                                      <span className="ytp-bm-time">{formatTime(bm.time)}</span>
                                      <span className="ytp-bm-text">
                                        <strong>{bm.label}</strong>
                                        {bm.note && <small>{bm.note}</small>}
                                      </span>
                                    </button>
                                    {onDeleteBookmark && (
                                      <button className="ytp-bm-del" title="Delete bookmark" onClick={() => onDeleteBookmark(bm.id)}>
                                        <Trash2 size={13} />
                                      </button>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="ytp-settings-anchor">
                        <button className={`ytp-btn ${activeSubId ? "active-icon" : ""}`} onClick={() => { setSubsOpen((o) => !o); setSettingsOpen(false); setBookmarksOpen(false); setToolsOpen(false); }} title="Subtitles / CC">
                          <Subtitles size={19} />
                        </button>
                        {subsOpen && (
                          <div className="ytp-settings-menu">
                            {subtitles.length > 0 && (
                              <>
                                <div className="ytp-menu-title-row"><span>Subtitles / CC</span></div>
                                <button className={`ytp-option-row ${activeSubId === null ? "active" : ""}`} onClick={() => { onSelectSubtitle(null); setSubsOpen(false); }}>
                                  <span className="ytp-check-slot">{activeSubId === null && <Check size={14} />}</span><span>Off</span>
                                </button>
                                {subtitles.map((sub) => (
                                  <button key={sub.id} className={`ytp-option-row ${activeSubId === sub.id ? "active" : ""}`} onClick={() => { onSelectSubtitle(sub); setSubsOpen(false); }}>
                                    <span className="ytp-check-slot">{activeSubId === sub.id && <Check size={14} />}</span>
                                    <span className="ytp-option-label">{sub.label}</span>
                                  </button>
                                ))}
                                <div className="ytp-menu-divider" />
                              </>
                            )}
                            <button className="ytp-load-sub-btn" onClick={() => { setSubsOpen(false); onLoadExternalSubtitle(); }}>
                              <FolderOpen size={14} /><span>Load subtitles (.srt / .vtt / .ass)</span>
                            </button>
                            {onSelectSecondarySubtitle && subtitles.length > 0 && (
                              <>
                                <div className="ytp-menu-divider" />
                                <div className="ytp-inline-control">
                                  <div className="ytp-inline-label"><span>Secondary Track (Dual Subtitles)</span></div>
                                  <select
                                    className="ytp-inline-select"
                                    value={secondarySubId || ""}
                                    onChange={(e) => {
                                      const found = subtitles.find((s) => s.id === e.target.value) || null;
                                      onSelectSecondarySubtitle(found);
                                    }}
                                  >
                                    <option value="">Off (Single Subtitle)</option>
                                    {subtitles.map((sub) => (
                                      <option key={sub.id} value={sub.id}>
                                        {sub.label}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </>
                            )}
                            <div className="ytp-menu-divider" />
                            <div className="ytp-sync-control">
                              <div className="ytp-inline-label"><span>Subtitle Offset</span><strong>{subtitleOffsetMs > 0 ? `+${subtitleOffsetMs}` : subtitleOffsetMs} ms</strong></div>
                              <div className="ytp-sync-btns">
                                <button type="button" onClick={() => shiftSubtitleOffset(-100)}>-100ms</button>
                                <button type="button" onClick={() => setSubtitleOffsetMs(0)}>0ms</button>
                                <button type="button" onClick={() => shiftSubtitleOffset(100)}>+100ms</button>
                              </div>
                            </div>
                            {onChangeSubtitleStyle && (
                              <>
                                <div className="ytp-menu-divider" />
                                <button
                                  type="button"
                                  className="ytp-menu-nav-row"
                                  onClick={() => {
                                    setSubsOpen(false);
                                    setSettingsOpen(true);
                                    setSettingsView("sub_style");
                                  }}
                                >
                                  <span className="ytp-nav-left"><Subtitles size={15} /> Customize Subtitle Style</span>
                                  <span className="ytp-nav-right"><ChevronRight size={15} /></span>
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="ytp-settings-anchor">
                        <button className={`ytp-btn ytp-gear ${settingsOpen ? "open" : ""}`} onClick={() => { setSettingsOpen((o) => !o); setSettingsView("main"); setSubsOpen(false); setBookmarksOpen(false); setToolsOpen(false); }} title="Settings">
                          <Settings size={19} />
                        </button>
                        {settingsOpen && (
                          <div className="ytp-settings-menu">
                            {settingsView === "main" && (
                              <>
                                <button className="ytp-menu-nav-row" onClick={() => setSettingsView("speed")}>
                                  <span className="ytp-nav-left"><Gauge size={16} /> Playback speed</span>
                                  <span className="ytp-nav-right">{playbackRate === 1 ? "Normal" : `${playbackRate}x`}<ChevronRight size={15} /></span>
                                </button>
                                <button className="ytp-menu-nav-row" onClick={() => setSettingsView("audio")}>
                                  <span className="ytp-nav-left"><AudioLines size={16} /> Audio track</span>
                                  <span className="ytp-nav-right"><span className="ytp-nav-value">{currentAudioLabel}</span><ChevronRight size={15} /></span>
                                </button>
                                <button className="ytp-menu-nav-row" onClick={() => setSettingsView("subs")}>
                                  <span className="ytp-nav-left"><Subtitles size={16} /> Subtitles/CC</span>
                                  <span className="ytp-nav-right"><span className="ytp-nav-value">{currentSubLabel}</span><ChevronRight size={15} /></span>
                                </button>
                                <button className="ytp-menu-nav-row" onClick={() => setSettingsView("geometry")}>
                                  <span className="ytp-nav-left"><Crop size={16} /> Aspect, zoom &amp; rotate</span>
                                  <span className="ytp-nav-right">
                                    <span className="ytp-nav-value">
                                      {aspectPreset.toUpperCase()}
                                      {zoomLevel > 1 ? ` • ${zoomLevel.toFixed(1)}x` : ""}
                                      {rotationDeg > 0 ? ` • ${rotationDeg}°` : ""}
                                    </span>
                                    <ChevronRight size={15} />
                                  </span>
                                </button>
                                {videoEnhance && onChangeVideoEnhance && (
                                  <button className="ytp-menu-nav-row" onClick={() => setSettingsView("enhance")}>
                                    <span className="ytp-nav-left"><Sparkles size={16} /> Video enhancement</span>
                                    <span className="ytp-nav-right">
                                      <span className="ytp-nav-value">
                                        {studioOpen || isVideoStudioModified(activeStudioProfile)
                                          ? "Studio"
                                          : videoEnhance.mode === "off"
                                            ? "Off"
                                            : videoEnhance.mode === "auto"
                                              ? "Auto"
                                              : "Custom"}
                                      </span>
                                      <ChevronRight size={15} />
                                    </span>
                                  </button>
                                )}
                                <div className="ytp-menu-divider" />
                                <button className="ytp-menu-toggle" onClick={() => setLoop((l) => !l)}>
                                  <span className="ytp-nav-left"><Repeat size={16} /> Loop video</span>
                                  <span className={`ytp-switch ${loop ? "on" : ""}`} />
                                </button>
                                {onOpenMediaInfo && (
                                  <button className="ytp-menu-nav-row" onClick={() => { setSettingsOpen(false); onOpenMediaInfo(); }}>
                                    <span className="ytp-nav-left"><Info size={16} /> Media & Codec Info</span>
                                    <span className="ytp-nav-right"><ChevronRight size={15} /></span>
                                  </button>
                                )}
                              </>
                            )}
                            {settingsView === "speed" && (
                              <>
                                <button className="ytp-submenu-back" onClick={() => setSettingsView("main")}><ChevronLeft size={16} /> Playback speed</button>
                                <div className="ytp-menu-divider" />
                                <div className="ytp-submenu-list">
                                  {speeds.map((s) => (
                                    <button key={s} className={`ytp-option-row ${playbackRate === s ? "active" : ""}`} onClick={() => { setPlaybackRate(s); setSettingsOpen(false); }}>
                                      <span className="ytp-check-slot">{playbackRate === s && <Check size={14} />}</span>
                                      <span>{s === 1 ? "Normal" : `${s}`}</span>
                                    </button>
                                  ))}
                                </div>
                              </>
                            )}
                            {settingsView === "audio" && (
                              <>
                                <button className="ytp-submenu-back" onClick={() => setSettingsView("main")}><ChevronLeft size={16} /> Audio & Output</button>
                                <div className="ytp-menu-divider" />
                                {onChangeVideoBoost && (
                                  <div className="ytp-inline-control">
                                    <div className="ytp-inline-label"><span>Preamp Volume Boost</span><strong>{videoBoost}%</strong></div>
                                    <input type="range" min={100} max={200} step={5} value={videoBoost} onChange={(e) => onChangeVideoBoost(Number(e.target.value))} />
                                  </div>
                                )}
                                {onChangeAudioDelayMs && (
                                  <div className="ytp-sync-control">
                                    <div className="ytp-inline-label"><span>Audio Delay ([ / ])</span><strong>{audioDelayMs > 0 ? `+${audioDelayMs}` : audioDelayMs} ms</strong></div>
                                    <div className="ytp-sync-btns">
                                      <button type="button" onClick={() => shiftAudioDelay(-100)}>-100ms</button>
                                      <button type="button" onClick={() => onChangeAudioDelayMs(0)}>0ms</button>
                                      <button type="button" onClick={() => shiftAudioDelay(100)}>+100ms</button>
                                    </div>
                                  </div>
                                )}
                                {audioOutputs.length > 0 && onSelectAudioOutput && (
                                  <div className="ytp-inline-control">
                                    <div className="ytp-inline-label"><span>Output Device</span></div>
                                    <select className="ytp-inline-select" value={selectedSinkId} onChange={(e) => onSelectAudioOutput(e.target.value)}>
                                      {audioOutputs.map((dev) => (
                                        <option key={dev.deviceId} value={dev.deviceId}>{dev.label}</option>
                                      ))}
                                    </select>
                                  </div>
                                )}
                                <div className="ytp-menu-divider" />
                                <div className="ytp-submenu-list">
                                  {audioTracks.length === 0 ? <div className="ytp-empty-menu">Default Audio</div> : audioTracks.map((track) => (
                                    <button key={track.stream_index} className={`ytp-option-row ${selectedAudioIndex === track.index ? "active" : ""}`} onClick={() => {
                                      if (videoRef.current) resumeTimeRef.current = videoRef.current.currentTime;
                                      onSelectAudioTrack(track.index);
                                      setSettingsOpen(false);
                                    }}>
                                      <span className="ytp-check-slot">{selectedAudioIndex === track.index && <Check size={14} />}</span>
                                      <span className="ytp-option-label">{track.title} ({track.language})</span>
                                    </button>
                                  ))}
                                </div>
                              </>
                            )}
                            {settingsView === "subs" && (
                              <>
                                <button className="ytp-submenu-back" onClick={() => setSettingsView("main")}><ChevronLeft size={16} /> Subtitles/CC</button>
                                <div className="ytp-menu-divider" />
                                {subtitles.length > 0 && (
                                  <>
                                    <div className="ytp-submenu-list">
                                      <button className={`ytp-option-row ${activeSubId === null ? "active" : ""}`} onClick={() => { onSelectSubtitle(null); setSettingsOpen(false); }}>
                                        <span className="ytp-check-slot">{activeSubId === null && <Check size={14} />}</span><span>Off</span>
                                      </button>
                                      {subtitles.map((sub) => (
                                        <button key={sub.id} className={`ytp-option-row ${activeSubId === sub.id ? "active" : ""}`} onClick={() => { onSelectSubtitle(sub); setSettingsOpen(false); }}>
                                          <span className="ytp-check-slot">{activeSubId === sub.id && <Check size={14} />}</span>
                                          <span className="ytp-option-label">{sub.label}</span>
                                        </button>
                                      ))}
                                    </div>
                                    <div className="ytp-menu-divider" />
                                  </>
                                )}
                                <button className="ytp-load-sub-btn" onClick={() => { setSettingsOpen(false); onLoadExternalSubtitle(); }}>
                                  <FolderOpen size={14} /><span>Load subtitles (.srt / .vtt / .ass)</span>
                                </button>
                                {onSelectSecondarySubtitle && subtitles.length > 0 && (
                                  <>
                                    <div className="ytp-menu-divider" />
                                    <div className="ytp-inline-control">
                                      <div className="ytp-inline-label"><span>Secondary Track (Dual)</span></div>
                                      <select
                                        className="ytp-inline-select"
                                        value={secondarySubId || ""}
                                        onChange={(e) => {
                                          const found = subtitles.find((s) => s.id === e.target.value) || null;
                                          onSelectSecondarySubtitle(found);
                                        }}
                                      >
                                        <option value="">Off</option>
                                        {subtitles.map((sub) => (
                                          <option key={sub.id} value={sub.id}>
                                            {sub.label}
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                  </>
                                )}
                                {onChangeSubtitleStyle && (
                                  <>
                                    <div className="ytp-menu-divider" />
                                    <button className="ytp-menu-nav-row" onClick={() => setSettingsView("sub_style")}>
                                      <span className="ytp-nav-left"><Sparkles size={15} /> Subtitle style</span>
                                      <span className="ytp-nav-right">{subtitleStyle.fontSize}px<ChevronRight size={15} /></span>
                                    </button>
                                  </>
                                )}
                                <div className="ytp-menu-divider" />
                                <div className="ytp-sync-control">
                                  <div className="ytp-inline-label"><span>Subtitle Offset (G / H)</span><strong>{subtitleOffsetMs > 0 ? `+${subtitleOffsetMs}` : subtitleOffsetMs} ms</strong></div>
                                  <div className="ytp-sync-btns">
                                    <button type="button" onClick={() => shiftSubtitleOffset(-100)}>-100ms</button>
                                    <button type="button" onClick={() => setSubtitleOffsetMs(0)}>0ms</button>
                                    <button type="button" onClick={() => shiftSubtitleOffset(100)}>+100ms</button>
                                  </div>
                                </div>
                              </>
                            )}
                            {settingsView === "sub_style" && onChangeSubtitleStyle && (
                              <>
                                <div className="ytp-enhance-header">
                                  <button className="ytp-submenu-back" onClick={() => setSettingsView("subs")}><ChevronLeft size={16} /> Subtitle style</button>
                                  {onResetSubtitleStyle && (
                                    <button type="button" className="ytp-enhance-reset" onClick={onResetSubtitleStyle}>Reset</button>
                                  )}
                                </div>
                                <div className="ytp-menu-divider" />
                                <div className="ytp-submenu-list ytp-enhance-sliders">
                                  <div className="ytp-inline-control">
                                    <div className="ytp-inline-label"><span>Font Family</span></div>
                                    <select
                                      className="ytp-inline-select"
                                      value={subtitleStyle.fontFamily}
                                      onChange={(e) => onChangeSubtitleStyle({ fontFamily: e.target.value })}
                                    >
                                      <option value={'"Segoe UI", Arial, sans-serif'}>Segoe UI (Default)</option>
                                      <option value="Arial, Helvetica, sans-serif">Arial</option>
                                      <option value="Georgia, serif">Georgia Serif</option>
                                      <option value={'"Trebuchet MS", sans-serif'}>Trebuchet MS</option>
                                      <option value="Consolas, monospace">Consolas Mono</option>
                                    </select>
                                  </div>
                                  <div className="ytp-inline-control">
                                    <div className="ytp-inline-label"><span>Font Size</span><strong>{subtitleStyle.fontSize}px</strong></div>
                                    <input type="range" min={14} max={44} step={1} value={subtitleStyle.fontSize} onChange={(e) => onChangeSubtitleStyle({ fontSize: Number(e.target.value) })} />
                                  </div>
                                  <div className="ytp-inline-control">
                                    <div className="ytp-inline-label"><span>Text Color</span><strong>{subtitleStyle.textColor.toUpperCase()}</strong></div>
                                    <div className="ytp-color-row">
                                      {["#ffffff", "#e5e5e5", "#a3a3a3", "#ef4444", "#dc2626"].map((hex) => (
                                        <button
                                          type="button"
                                          key={hex}
                                          className={`ytp-color-dot ${subtitleStyle.textColor.toLowerCase() === hex ? "active" : ""}`}
                                          style={{ backgroundColor: hex }}
                                          onClick={() => onChangeSubtitleStyle({ textColor: hex })}
                                        />
                                      ))}
                                      <input
                                        type="color"
                                        className="ytp-color-picker"
                                        value={subtitleStyle.textColor}
                                        onChange={(e) => onChangeSubtitleStyle({ textColor: e.target.value })}
                                      />
                                    </div>
                                  </div>
                                  <div className="ytp-inline-control">
                                    <div className="ytp-inline-label"><span>Outline</span><strong>{subtitleStyle.outlineSize}px</strong></div>
                                    <input type="range" min={0} max={4} step={0.5} value={subtitleStyle.outlineSize} onChange={(e) => onChangeSubtitleStyle({ outlineSize: Number(e.target.value) })} />
                                  </div>
                                  <div className="ytp-inline-control">
                                    <div className="ytp-inline-label"><span>Background Opacity</span><strong>{subtitleStyle.bgOpacity}%</strong></div>
                                    <input type="range" min={0} max={100} step={5} value={subtitleStyle.bgOpacity} onChange={(e) => onChangeSubtitleStyle({ bgOpacity: Number(e.target.value) })} />
                                  </div>
                                  <div className="ytp-inline-control">
                                    <div className="ytp-inline-label"><span>Vertical Position</span><strong>{subtitleStyle.verticalPos}%</strong></div>
                                    <input type="range" min={4} max={85} step={1} value={subtitleStyle.verticalPos} onChange={(e) => onChangeSubtitleStyle({ verticalPos: Number(e.target.value) })} />
                                  </div>
                                </div>
                              </>
                            )}
                            {settingsView === "geometry" && (
                              <>
                                <div className="ytp-enhance-header">
                                  <button className="ytp-submenu-back" onClick={() => setSettingsView("main")}><ChevronLeft size={16} /> Geometry</button>
                                  {(aspectPreset !== "auto" || zoomLevel !== 1 || rotationDeg !== 0 || flipHorizontal || panOffset.x !== 0 || panOffset.y !== 0) && (
                                    <button type="button" className="ytp-enhance-reset" onClick={resetGeometry}>Reset</button>
                                  )}
                                </div>
                                <div className="ytp-menu-divider" />
                                <div className="ytp-submenu-list ytp-enhance-sliders">
                                  <div className="ytp-inline-control">
                                    <div className="ytp-inline-label"><span>Aspect Ratio</span><strong>{aspectPreset.toUpperCase()}</strong></div>
                                    <div className="ytp-geom-chips">
                                      {([
                                        { id: "auto", label: "Auto" },
                                        { id: "16:9", label: "16:9" },
                                        { id: "21:9", label: "21:9" },
                                        { id: "2.39:1", label: "2.39:1" },
                                        { id: "fit", label: "Fit" },
                                        { id: "fill", label: "Fill" },
                                      ] as const).map((item) => (
                                        <button
                                          type="button"
                                          key={item.id}
                                          className={aspectPreset === item.id ? "active" : ""}
                                          onClick={() => setAspectPreset(item.id)}
                                        >
                                          {item.label}
                                        </button>
                                      ))}
                                    </div>
                                  </div>

                                  <div className="ytp-inline-control">
                                    <div className="ytp-inline-label">
                                      <span>Zoom &amp; Pan {zoomLevel > 1.01 ? "(Drag video)" : "(Ctrl+Wheel)"}</span>
                                      <strong>{zoomLevel.toFixed(2)}x</strong>
                                    </div>
                                    <input
                                      type="range"
                                      min={1}
                                      max={3}
                                      step={0.05}
                                      value={zoomLevel}
                                      onChange={(e) => {
                                        const next = Number(e.target.value);
                                        setZoomLevel(next);
                                        if (next <= 1.01) setPanOffset({ x: 0, y: 0 });
                                      }}
                                    />
                                    <div className="ytp-sync-btns">
                                      <button type="button" onClick={() => { setZoomLevel(1); setPanOffset({ x: 0, y: 0 }); }}>1x</button>
                                      <button type="button" onClick={() => setZoomLevel(1.5)}>1.5x</button>
                                      <button type="button" onClick={() => setZoomLevel(2)}>2x</button>
                                    </div>
                                    {(panOffset.x !== 0 || panOffset.y !== 0) && (
                                      <button type="button" className="ytp-ab-btn" style={{ marginTop: 4 }} onClick={() => setPanOffset({ x: 0, y: 0 })}>
                                        Re-center Pan
                                      </button>
                                    )}
                                  </div>

                                  <div className="ytp-inline-control">
                                    <div className="ytp-inline-label"><span>Orientation</span><strong>{rotationDeg}°{flipHorizontal ? " • Mirrored" : ""}</strong></div>
                                    <div className="ytp-geom-actions">
                                      <button
                                        type="button"
                                        className={`ytp-ab-btn ${rotationDeg !== 0 ? "set" : ""}`}
                                        onClick={() => setRotationDeg((r) => (r + 90) % 360)}
                                      >
                                        <RotateCw size={13} /> Rotate 90°
                                      </button>
                                      <button
                                        type="button"
                                        className={`ytp-ab-btn ${flipHorizontal ? "set" : ""}`}
                                        onClick={() => setFlipHorizontal((f) => !f)}
                                      >
                                        <FlipHorizontal2 size={13} /> Flip / Mirror
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              </>
                            )}
                            {settingsView === "enhance" && videoEnhance && onChangeVideoEnhance && (
                              <>
                                <div className="ytp-enhance-header">
                                  <button className="ytp-submenu-back" onClick={() => setSettingsView("main")}><ChevronLeft size={16} /> Video enhancement</button>
                                  {onResetVideoEnhance && videoEnhance.mode !== "off" && (
                                    <button type="button" className="ytp-enhance-reset" onClick={onResetVideoEnhance} title="Reset to Original">
                                      Reset
                                    </button>
                                  )}
                                </div>
                                <div className="ytp-menu-divider" />
                                <div className="ytp-enhance-modes">
                                  {(["off", "auto", "custom"] as const).map((m) => (
                                    <button
                                      type="button"
                                      key={m}
                                      className={videoEnhance.mode === m ? "active" : ""}
                                      onClick={() => onChangeVideoEnhance({ mode: m })}
                                    >
                                      {m === "off" ? "Original" : m === "auto" ? "Auto" : "Custom"}
                                    </button>
                                  ))}
                                </div>
                                {videoEnhance.mode === "custom" && (
                                  <div className="ytp-submenu-list ytp-enhance-sliders">
                                    <div className="ytp-inline-control">
                                      <div className="ytp-inline-label"><span>Brightness</span><strong>{videoEnhance.brightness}%</strong></div>
                                      <input type="range" min={50} max={150} value={videoEnhance.brightness} onChange={(e) => onChangeVideoEnhance({ brightness: Number(e.target.value) })} />
                                    </div>
                                    <div className="ytp-inline-control">
                                      <div className="ytp-inline-label"><span>Contrast</span><strong>{videoEnhance.contrast}%</strong></div>
                                      <input type="range" min={50} max={150} value={videoEnhance.contrast} onChange={(e) => onChangeVideoEnhance({ contrast: Number(e.target.value) })} />
                                    </div>
                                    <div className="ytp-inline-control">
                                      <div className="ytp-inline-label"><span>Saturation</span><strong>{videoEnhance.saturation}%</strong></div>
                                      <input type="range" min={0} max={200} value={videoEnhance.saturation} onChange={(e) => onChangeVideoEnhance({ saturation: Number(e.target.value) })} />
                                    </div>
                                    <div className="ytp-inline-control">
                                      <div className="ytp-inline-label"><span>Sharpness Boost</span><strong>{videoEnhance.sharpness}%</strong></div>
                                      <input type="range" min={0} max={100} value={videoEnhance.sharpness} onChange={(e) => onChangeVideoEnhance({ sharpness: Number(e.target.value) })} />
                                    </div>
                                    <div className="ytp-inline-control">
                                      <div className="ytp-inline-label"><span>Color Tint / Hue</span><strong>{videoEnhance.hue}°</strong></div>
                                      <input type="range" min={-180} max={180} value={videoEnhance.hue} onChange={(e) => onChangeVideoEnhance({ hue: Number(e.target.value) })} />
                                    </div>
                                  </div>
                                )}
                                {(onToggleVideoBlurBg || onToggleVideoAmbientGlow) && (
                                  <>
                                    <div className="ytp-menu-divider" />
                                    {onToggleVideoBlurBg && (
                                      <button type="button" className="ytp-menu-toggle" onClick={() => onToggleVideoBlurBg(!videoBlurBgEnabled)}>
                                        <span className="ytp-nav-left"><Sparkles size={15} /> Blurred background fill</span>
                                        <span className={`ytp-switch ${videoBlurBgEnabled ? "on" : ""}`} />
                                      </button>
                                    )}
                                    {onToggleVideoAmbientGlow && (
                                      <button type="button" className="ytp-menu-toggle" onClick={() => onToggleVideoAmbientGlow(!videoAmbientGlow)}>
                                        <span className="ytp-nav-left"><Palette size={15} /> Ambient glow</span>
                                        <span className={`ytp-switch ${videoAmbientGlow ? "on" : ""}`} />
                                      </button>
                                    )}
                                  </>
                                )}
                                <div className="ytp-menu-divider" />
                                <button
                                  type="button"
                                  className={`ytp-studio-launch-btn ${studioOpen || isVideoStudioModified(activeStudioProfile) ? "active" : ""}`}
                                  onClick={() => {
                                    setStudioOpen((o) => !o);
                                    setSettingsOpen(false);
                                  }}
                                >
                                  <Palette size={16} />
                                  <span className="ytp-studio-launch-text">
                                    <strong>{studioOpen ? "Close Video Studio" : "Video Studio & Color Grading"}</strong>
                                    <small>LUTs, 3-way wheels, scopes &amp; split wipe</small>
                                  </span>
                                  <ChevronRight size={15} />
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>

                      <button
                        className="ytp-btn"
                        onClick={() => (onEnterCompactMiniplayer ? onEnterCompactMiniplayer() : togglePiP())}
                        title="Always-on-Top Mini-Player"
                      >
                        <PictureInPicture2 size={19} />
                      </button>
                      <button className={`ytp-btn ${theater ? "active-icon" : ""}`} onClick={onToggleTheater} title="Theater mode (t)"><RectangleHorizontal size={20} /></button>
                      <button className="ytp-btn" onClick={toggleFullscreen} title={isFullscreen ? "Exit fullscreen (f)" : "Fullscreen (f)"}>
                        {isFullscreen ? <Minimize size={19} /> : <Maximize size={19} />}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {canvasMenu && !loadingVideo && (
          <div
            className="ytp-canvas-ctx-backdrop"
            onClick={(e) => { e.stopPropagation(); setCanvasMenu(null); }}
            onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); setCanvasMenu(null); }}
          >
            <div
              className="context-menu ytp-canvas-ctx-menu"
              style={{ left: `${canvasMenu.x}px`, top: `${canvasMenu.y}px` }}
              onClick={(e) => e.stopPropagation()}
            >
              <button type="button" className="ctx-item" onClick={() => { togglePlay(); setCanvasMenu(null); }}>
                {playing ? <Pause size={14} /> : <Play size={14} />} {playing ? "Pause" : "Play"}
              </button>
              <div className="ctx-divider" />

              <div className="ytp-ctx-subanchor" onMouseEnter={() => setCanvasMenu((m) => (m ? { ...m, sub: "audio" } : m))}>
                <button type="button" className="ctx-item ctx-sub-trigger" onClick={() => setCanvasMenu((m) => (m ? { ...m, sub: m.sub === "audio" ? null : "audio" } : m))}>
                  <AudioLines size={14} /> <span>Audio Track</span> <ChevronRight size={13} className="ctx-sub-chev" />
                </button>
                {canvasMenu.sub === "audio" && (
                  <div className="context-menu ytp-ctx-submenu">
                    {audioTracks.length === 0 ? (
                      <div className="ctx-label">Default Audio Track</div>
                    ) : (
                      audioTracks.map((tr) => (
                        <button
                          key={tr.stream_index}
                          type="button"
                          className="ctx-item"
                          onClick={() => {
                            if (videoRef.current) resumeTimeRef.current = videoRef.current.currentTime;
                            onSelectAudioTrack(tr.index);
                            setCanvasMenu(null);
                          }}
                        >
                          <span className="ytp-check-slot">{selectedAudioIndex === tr.index && <Check size={13} />}</span>
                          {tr.title} ({tr.language})
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              <div className="ytp-ctx-subanchor" onMouseEnter={() => setCanvasMenu((m) => (m ? { ...m, sub: "subs" } : m))}>
                <button type="button" className="ctx-item ctx-sub-trigger" onClick={() => setCanvasMenu((m) => (m ? { ...m, sub: m.sub === "subs" ? null : "subs" } : m))}>
                  <Subtitles size={14} /> <span>Subtitles</span> <ChevronRight size={13} className="ctx-sub-chev" />
                </button>
                {canvasMenu.sub === "subs" && (
                  <div className="context-menu ytp-ctx-submenu">
                    <button type="button" className="ctx-item" onClick={() => { onSelectSubtitle(null); setCanvasMenu(null); }}>
                      <span className="ytp-check-slot">{activeSubId === null && <Check size={13} />}</span> Off
                    </button>
                    {subtitles.map((sub) => (
                      <button key={sub.id} type="button" className="ctx-item" onClick={() => { onSelectSubtitle(sub); setCanvasMenu(null); }}>
                        <span className="ytp-check-slot">{activeSubId === sub.id && <Check size={13} />}</span> {sub.label}
                      </button>
                    ))}
                    <div className="ctx-divider" />
                    <button type="button" className="ctx-item" onClick={() => { onLoadExternalSubtitle(); setCanvasMenu(null); }}>
                      <FolderOpen size={13} /> Load Subtitle File...
                    </button>
                    <div className="ctx-divider" />
                    <div className="ctx-label">Sync Offset ({subtitleOffsetMs > 0 ? `+${subtitleOffsetMs}` : subtitleOffsetMs} ms)</div>
                    <div className="ytp-ctx-offset-row">
                      <button type="button" onClick={() => shiftSubtitleOffset(-(subtitleSyncStepMs || 100))}>-{subtitleSyncStepMs || 100}ms</button>
                      <button type="button" onClick={() => applySubtitleCueOffset(0)}>0ms</button>
                      <button type="button" onClick={() => shiftSubtitleOffset(subtitleSyncStepMs || 100)}>+{subtitleSyncStepMs || 100}ms</button>
                    </div>
                  </div>
                )}
              </div>

              <div className="ytp-ctx-subanchor" onMouseEnter={() => setCanvasMenu((m) => (m ? { ...m, sub: "speed" } : m))}>
                <button type="button" className="ctx-item ctx-sub-trigger" onClick={() => setCanvasMenu((m) => (m ? { ...m, sub: m.sub === "speed" ? null : "speed" } : m))}>
                  <Gauge size={14} /> <span>Speed ({playbackRate}x)</span> <ChevronRight size={13} className="ctx-sub-chev" />
                </button>
                {canvasMenu.sub === "speed" && (
                  <div className="context-menu ytp-ctx-submenu">
                    {speeds.map((s) => (
                      <button key={s} type="button" className="ctx-item" onClick={() => { setPlaybackRate(s); setCanvasMenu(null); }}>
                        <span className="ytp-check-slot">{playbackRate === s && <Check size={13} />}</span> {s === 1 ? "Normal (1x)" : `${s}x`}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="ytp-ctx-subanchor" onMouseEnter={() => setCanvasMenu((m) => (m ? { ...m, sub: "aspect" } : m))}>
                <button type="button" className="ctx-item ctx-sub-trigger" onClick={() => setCanvasMenu((m) => (m ? { ...m, sub: m.sub === "aspect" ? null : "aspect" } : m))}>
                  <Crop size={14} /> <span>Aspect Ratio / Crop</span> <ChevronRight size={13} className="ctx-sub-chev" />
                </button>
                {canvasMenu.sub === "aspect" && (
                  <div className="context-menu ytp-ctx-submenu">
                    {(["auto", "16:9", "21:9", "2.39:1", "fit", "fill"] as VideoAspectPreset[]).map((ap) => (
                      <button key={ap} type="button" className="ctx-item" onClick={() => { setAspectPreset(ap); setCanvasMenu(null); }}>
                        <span className="ytp-check-slot">{aspectPreset === ap && <Check size={13} />}</span> {ap.toUpperCase()}
                      </button>
                    ))}
                    <div className="ctx-divider" />
                    <button
                      type="button"
                      className="ctx-item"
                      onClick={() => {
                        updateActiveStudioProfile({ autoCropBlackBars: !activeStudioProfile.autoCropBlackBars });
                        setCanvasMenu(null);
                      }}
                    >
                      <span className="ytp-check-slot">{activeStudioProfile.autoCropBlackBars && <Check size={13} />}</span> Auto Black-Bar Crop
                    </button>
                  </div>
                )}
              </div>

              <div className="ctx-divider" />
              <button type="button" className="ctx-item" onClick={() => { setRotationDeg((r) => (r + 90) % 360); setCanvasMenu(null); }}>
                <RotateCw size={14} /> Rotate 90° ({(rotationDeg + 90) % 360}°)
              </button>
              <button type="button" className="ctx-item" onClick={() => { setFlipHorizontal((f) => !f); setCanvasMenu(null); }}>
                <FlipHorizontal2 size={14} /> {flipHorizontal ? "Unflip Horizontal" : "Flip Horizontal"}
              </button>
              <div className="ctx-divider" />
              <button type="button" className="ctx-item" onClick={() => { captureSnapshot(); setCanvasMenu(null); }}>
                <Camera size={14} /> Capture Snapshot ({snapshotFormat.toUpperCase()})
              </button>
              <button
                type="button"
                className="ctx-item"
                onClick={() => {
                  if (onEnterCompactMiniplayer) onEnterCompactMiniplayer();
                  else togglePiP();
                  setCanvasMenu(null);
                }}
              >
                <PictureInPicture2 size={14} /> Picture-in-Picture (PiP)
              </button>
              {(isCompactWindow ? onToggleCompactAlwaysOnTop : onToggleWindowAlwaysOnTop) && (
                <button
                  type="button"
                  className="ctx-item"
                  onClick={() => {
                    if (isCompactWindow && onToggleCompactAlwaysOnTop) onToggleCompactAlwaysOnTop();
                    else onToggleWindowAlwaysOnTop?.();
                    setCanvasMenu(null);
                  }}
                >
                  {(isCompactWindow ? compactAlwaysOnTop : windowAlwaysOnTop) ? <PinOff size={14} /> : <Pin size={14} />}
                  {(isCompactWindow ? compactAlwaysOnTop : windowAlwaysOnTop) ? "Disable Always-on-Top" : "Always-on-Top"}
                </button>
              )}
              {onOpenMediaInfo && (
                <button type="button" className="ctx-item" onClick={() => { onOpenMediaInfo(); setCanvasMenu(null); }}>
                  <Info size={14} /> Codec &amp; Media Info
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {!isMiniplayer && !loadingVideo && studioOpen && (() => {
        const portalTarget = isFullscreen && containerRef.current ? containerRef.current : typeof document !== "undefined" ? document.body : null;
        if (!portalTarget) return null;
        return createPortal(
          <VideoStudioDrawer
            open={studioOpen}
            inFullscreen={isFullscreen}
            videoEl={videoRef.current}
            mediaTitle={title}
            canUsePerVideoScope={Boolean(studioMediaKey)}
            scopeMode={effectiveStudioScope}
            onChangeScopeMode={(m) => {
              setStudioScopeMode(m);
              if (m === "per_video" && studioMediaKey && !perVideoStudioMap[studioMediaKey]) {
                setPerVideoStudioMap((prev) => ({
                  ...prev,
                  [studioMediaKey]: { ...globalStudioProfile },
                }));
              }
            }}
            profile={activeStudioProfile}
            onChangeProfile={updateActiveStudioProfile}
            onResetProfile={resetActiveStudioProfile}
            splitEnabled={studioSplitEnabled}
            onToggleSplit={() => setStudioSplitEnabled((s) => !s)}
            customLuts={studioCustomLuts}
            onAddCustomLut={(lut) => setStudioCustomLuts((prev) => [...prev, lut])}
            onDeleteCustomLut={(id) => {
              setStudioCustomLuts((prev) => prev.filter((l) => l.id !== id));
              if (activeStudioProfile.lutId === id) {
                updateActiveStudioProfile({ lutId: "flat" });
              }
            }}
            savedPresets={studioSavedPresets}
            onSavePreset={(name) => {
              const p: VideoStudioSavedPreset = {
                id: `vsp_${Date.now()}`,
                name,
                profile: mergeVideoStudioProfile(activeStudioProfile),
              };
              setStudioSavedPresets((prev) => [...prev, p]);
            }}
            onApplyPreset={(p) => updateActiveStudioProfile(mergeVideoStudioProfile(p.profile))}
            onDeletePreset={(id) => setStudioSavedPresets((prev) => prev.filter((x) => x.id !== id))}
            aspectPreset={aspectPreset}
            onChangeAspectPreset={setAspectPreset}
            zoomLevel={zoomLevel}
            onChangeZoomLevel={setZoomLevel}
            panOffset={panOffset}
            onResetPan={() => setPanOffset({ x: 0, y: 0 })}
            rotationDeg={rotationDeg}
            onRotate90={() => setRotationDeg((r) => (r + 90) % 360)}
            flipHorizontal={flipHorizontal}
            onToggleFlip={() => setFlipHorizontal((f) => !f)}
            onResetGeometry={resetGeometry}
            onDetectBlackBarsNow={detectBlackBarsNow}
            detectedCropZoom={detectedCropZoom}
            onClose={() => setStudioOpen(false)}
          />,
          portalTarget
        );
      })()}

      {!isMiniplayer && showChapters && chapters.length > 0 && (
        <div className="chapters-section">
          <div className="chapters-header"><ListVideo size={16} /><span>Chapters ({chapters.length})</span></div>
          <div className="chapters-strip">
            {chapters.map((c) => (
              <div key={c.id} className={`chapter-card ${activeChapter?.id === c.id ? "active" : ""}`} onClick={() => seekTo(c.start)}>
                <div className="chapter-thumb">
                  {c.thumb ? <img src={c.thumb.startsWith("http") || c.thumb.startsWith("data:") || c.thumb.startsWith("asset:") ? c.thumb : convertFileSrc(c.thumb)} alt={c.title} /> : <div className="chapter-thumb-fallback">#{c.id + 1}</div>}
                  <span className="chapter-range">{formatTime(c.start)} → {formatTime(c.end)}</span>
                </div>
                <div className="chapter-title">{c.title}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}