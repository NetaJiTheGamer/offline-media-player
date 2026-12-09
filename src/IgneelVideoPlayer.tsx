import { useState, useRef, useEffect, useCallback } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import {
  Play,
  Pause,
  SkipForward,
  Volume2,
  Volume1,
  VolumeX,
  Settings,
  Maximize,
  Minimize,
  RectangleHorizontal,
  PictureInPicture2,
  RotateCcw,
  RotateCw,
  Check,
  Subtitles,
  ListVideo,
  AudioLines,
  Gauge,
  ChevronRight,
  ChevronLeft,
  FolderOpen,
  Repeat,
  X,
  Maximize2,
} from "lucide-react";

export interface ChapterInfo {
  id: number;
  title: string;
  start: number;
  end: number;
  thumb?: string | null;
}

export interface AudioTrack {
  index: number;
  stream_index: number;
  language: string;
  title: string;
  codec: string;
}

export interface SubtitleTrack {
  id: string;
  label: string;
  language: string;
  source: "embedded" | "external";
  stream_index?: number | null;
  file_path?: string | null;
}

export type AudioChannelMode = "stereo" | "mono" | "left" | "right";

export interface AudioEngineConfig {
  gains: number[]; // 5 bands: 60Hz, 230Hz, 910Hz, 3.6kHz, 14kHz
  channelMode: AudioChannelMode;
}

interface IgneelVideoPlayerProps {
  src: string;
  title: string;
  loadingVideo: boolean;
  hasNext: boolean;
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
}

type SettingsView = "main" | "speed" | "audio" | "subs";

const EQ_FREQS = [60, 230, 910, 3600, 14000];

interface AudioPipeline {
  ctx: AudioContext;
  filters: BiquadFilterNode[];
  splitter: ChannelSplitterNode;
  merger: ChannelMergerNode;
  gainLtoL: GainNode;
  gainRtoL: GainNode;
  gainLtoR: GainNode;
  gainRtoR: GainNode;
}

const audioPipelines = new WeakMap<HTMLMediaElement, AudioPipeline>();

export function applyAudioPipeline(
  el: HTMLMediaElement | null,
  config: AudioEngineConfig
) {
  if (!el) return;
  try {
    let pipe = audioPipelines.get(el);
    if (!pipe) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(el);

      const filters = EQ_FREQS.map((freq, idx) => {
        const f = ctx.createBiquadFilter();
        f.type = idx === 0 ? "lowshelf" : idx === EQ_FREQS.length - 1 ? "highshelf" : "peaking";
        f.frequency.value = freq;
        f.Q.value = 1.0;
        f.gain.value = 0;
        return f;
      });

      let node: AudioNode = source;
      filters.forEach((f) => {
        node.connect(f);
        node = f;
      });

      const splitter = ctx.createChannelSplitter(2);
      const merger = ctx.createChannelMerger(2);
      const gainLtoL = ctx.createGain();
      const gainRtoL = ctx.createGain();
      const gainLtoR = ctx.createGain();
      const gainRtoR = ctx.createGain();

      node.connect(splitter);
      splitter.connect(gainLtoL, 0);
      splitter.connect(gainRtoL, 1);
      splitter.connect(gainLtoR, 0);
      splitter.connect(gainRtoR, 1);

      gainLtoL.connect(merger, 0, 0);
      gainRtoL.connect(merger, 0, 0);
      gainLtoR.connect(merger, 0, 1);
      gainRtoR.connect(merger, 0, 1);

      merger.connect(ctx.destination);

      pipe = { ctx, filters, splitter, merger, gainLtoL, gainRtoL, gainLtoR, gainRtoR };
      audioPipelines.set(el, pipe);
    }

    if (pipe.ctx.state === "suspended") {
      pipe.ctx.resume().catch(() => {});
    }

    pipe.filters.forEach((f, idx) => {
      f.gain.value = config.gains[idx] ?? 0;
    });

    if (config.channelMode === "stereo") {
      pipe.gainLtoL.gain.value = 1;
      pipe.gainRtoL.gain.value = 0;
      pipe.gainLtoR.gain.value = 0;
      pipe.gainRtoR.gain.value = 1;
    } else if (config.channelMode === "mono") {
      pipe.gainLtoL.gain.value = 0.5;
      pipe.gainRtoL.gain.value = 0.5;
      pipe.gainLtoR.gain.value = 0.5;
      pipe.gainRtoR.gain.value = 0.5;
    } else if (config.channelMode === "left") {
      pipe.gainLtoL.gain.value = 0.5;
      pipe.gainRtoL.gain.value = 0.5;
      pipe.gainLtoR.gain.value = 0;
      pipe.gainRtoR.gain.value = 0;
    } else if (config.channelMode === "right") {
      pipe.gainLtoL.gain.value = 0;
      pipe.gainRtoL.gain.value = 0;
      pipe.gainLtoR.gain.value = 0.5;
      pipe.gainRtoR.gain.value = 0.5;
    }
  } catch {
    // Ignore Web Audio errors on unsupported streams
  }
}

function formatTime(sec: number): string {
  if (!isFinite(sec) || sec < 0) return "0:00";
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  if (h > 0) {
    return `${h}:${m < 10 ? "0" : ""}${m}:${s < 10 ? "0" : ""}${s}`;
  }
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

export default function IgneelVideoPlayer({
  src,
  title,
  loadingVideo,
  hasNext,
  onNext,
  onPlaybackError,
  theater,
  onToggleTheater,
  pauseSignal,
  chapters,
  audioTracks,
  selectedAudioIndex,
  onSelectAudioTrack,
  subtitles,
  activeSubId,
  activeSubUrl,
  onSelectSubtitle,
  onLoadExternalSubtitle,
  autoPlayNext,
  onToggleAutoPlay,
  showChapters,
  defaultSpeed,
  seekStep,
  videoFilterCss,
  audioConfig,
  isMiniplayer,
  onExpandMiniplayer,
  onCloseMiniplayer,
  onPlayingStateChange,
}: IgneelVideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const hideTimer = useRef<number | null>(null);
  const resumeTimeRef = useRef<number>(0);
  const lastPreviewSeekRef = useRef<number>(0);

  const [playing, setPlaying] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(0.9);
  const [muted, setMuted] = useState(false);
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

  const [seekFlash, setSeekFlash] = useState<{
    id: number;
    fromPct: number;
    toPct: number;
    delta: number;
  } | null>(null);

  const [bezel, setBezel] = useState<{
    id: number;
    type: "play" | "pause" | "back" | "fwd";
  } | null>(null);

  const triggerBezel = useCallback((type: "play" | "pause" | "back" | "fwd") => {
    setBezel({ id: Date.now(), type });
  }, []);

  useEffect(() => {
    onPlayingStateChange(playing);
  }, [playing, onPlayingStateChange]);

  useEffect(() => {
    setPlaybackRate(defaultSpeed);
  }, [defaultSpeed]);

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
    setPreviewReady(false);
  }, [src]);

  useEffect(() => {
    if (!videoRef.current) return;
    videoRef.current.volume = muted ? 0 : volume;
    videoRef.current.playbackRate = playbackRate;
    videoRef.current.loop = loop;
  }, [volume, muted, playbackRate, loop]);

  useEffect(() => {
    applyAudioPipeline(videoRef.current, audioConfig);
  }, [audioConfig, src]);

  const wakeControls = useCallback(() => {
    setShowControls(true);
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused && !settingsOpen && !subsOpen) {
        setShowControls(false);
      }
    }, 2500);
  }, [settingsOpen, subsOpen]);

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    applyAudioPipeline(v, audioConfig);
    if (v.paused) {
      v.play().catch(() => {});
      setPlaying(true);
      triggerBezel("play");
    } else {
      v.pause();
      setPlaying(false);
      triggerBezel("pause");
    }
    wakeControls();
  }, [triggerBezel, wakeControls, audioConfig]);

  const seekTo = useCallback((time: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = Math.max(0, Math.min(v.duration || time, time));
    setCurrentTime(time);
  }, []);

  const seekBy = useCallback(
    (delta: number) => {
      const v = videoRef.current;
      if (!v || !v.duration) return;
      const fromTime = v.currentTime;
      const toTime = Math.max(0, Math.min(v.duration, fromTime + delta));
      v.currentTime = toTime;
      setCurrentTime(toTime);
      setSeekFlash({
        id: Date.now(),
        fromPct: (fromTime / v.duration) * 100,
        toPct: (toTime / v.duration) * 100,
        delta,
      });
      triggerBezel(delta < 0 ? "back" : "fwd");
      wakeControls();
    },
    [triggerBezel, wakeControls]
  );

  const toggleFullscreen = useCallback(() => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  }, []);

  const togglePiP = async () => {
    const v = videoRef.current;
    if (!v) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (v.requestPictureInPicture) {
        await v.requestPictureInPicture();
      }
    } catch {
      // PiP not supported
    }
  };

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  useEffect(() => {
    if (isMiniplayer) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;

      switch (e.key.toLowerCase()) {
        case " ":
        case "k":
          e.preventDefault();
          togglePlay();
          break;
        case "f":
          e.preventDefault();
          toggleFullscreen();
          break;
        case "t":
          e.preventDefault();
          onToggleTheater();
          break;
        case "m":
          e.preventDefault();
          setMuted((m) => !m);
          wakeControls();
          break;
        case "arrowright":
          e.preventDefault();
          seekBy(seekStep);
          break;
        case "arrowleft":
          e.preventDefault();
          seekBy(-seekStep);
          break;
        case "l":
          e.preventDefault();
          seekBy(10);
          break;
        case "j":
          e.preventDefault();
          seekBy(-10);
          break;
        case "arrowup":
          e.preventDefault();
          setMuted(false);
          setVolume((v) => Math.min(1, +(v + 0.1).toFixed(2)));
          wakeControls();
          break;
        case "arrowdown":
          e.preventDefault();
          setVolume((v) => Math.max(0, +(v - 0.1).toFixed(2)));
          wakeControls();
          break;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isMiniplayer, togglePlay, toggleFullscreen, onToggleTheater, seekBy, wakeControls, seekStep]);

  const progressPct = duration > 0 ? (currentTime / duration) * 100 : 0;
  const bufferedPct = duration > 0 ? (buffered / duration) * 100 : 0;

  const activeChapter = chapters.find(
    (c) => currentTime >= c.start && currentTime < c.end
  );
  const hoverChapter =
    hoverTime !== null
      ? chapters.find((c) => hoverTime >= c.start && hoverTime < c.end)
      : null;

  const handleScrub = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    if (videoRef.current && duration > 0) {
      videoRef.current.currentTime = ratio * duration;
      setCurrentTime(ratio * duration);
    }
  };

  const handleProgressHover = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const rawX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const clampedX = Math.max(85, Math.min(rect.width - 85, rawX));
    const targetTime = (rawX / rect.width) * (duration || 0);
    setHoverX(clampedX);
    setHoverTime(targetTime);

    const now = performance.now();
    if (
      previewVideoRef.current &&
      duration > 0 &&
      now - lastPreviewSeekRef.current > 65
    ) {
      lastPreviewSeekRef.current = now;
      try {
        previewVideoRef.current.currentTime = targetTime;
      } catch {
        // Ignore seek errors
      }
    }
  };

  const drawPreviewFrame = () => {
    const pv = previewVideoRef.current;
    const canvas = previewCanvasRef.current;
    if (!pv || !canvas || pv.videoWidth === 0) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(pv, 0, 0, canvas.width, canvas.height);
    setPreviewReady(true);
  };

  const speeds = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

  const currentAudioLabel =
    audioTracks.find((a) => a.index === selectedAudioIndex)?.title ||
    (audioTracks.length > 0 ? audioTracks[0].title : "Default");

  const currentSubLabel =
    subtitles.length === 0
      ? "Load"
      : subtitles.find((s) => s.id === activeSubId)?.label || "Off";

  return (
    <div className={`igneel-player-wrapper ${isMiniplayer ? "is-miniplayer" : ""}`}>
      {!loadingVideo && src && !isMiniplayer && (
        <video
          ref={previewVideoRef}
          src={src}
          muted
          preload="metadata"
          crossOrigin="anonymous"
          className="ytp-hidden-preview-video"
          onSeeked={drawPreviewFrame}
        />
      )}

      <div
        ref={containerRef}
        className={`ytp-container ${showControls || !playing ? "controls-visible" : "controls-hidden"}`}
        onMouseMove={wakeControls}
        onMouseLeave={() => {
          if (playing && !settingsOpen && !subsOpen) setShowControls(false);
        }}
      >
        {loadingVideo ? (
          <div className="ytp-loading-overlay">
            <div className="ytp-spinner" />
            <span>Optimizing video stream...</span>
          </div>
        ) : (
          <video
            ref={videoRef}
            key={src}
            src={src}
            autoPlay
            preload="auto"
            crossOrigin="anonymous"
            className="ytp-video"
            style={{ filter: videoFilterCss }}
            onError={onPlaybackError}
            onClick={() => {
              if (isMiniplayer) {
                togglePlay();
                return;
              }
              setSettingsOpen(false);
              setSubsOpen(false);
              togglePlay();
            }}
            onDoubleClick={(e) => {
              if (isMiniplayer) {
                onExpandMiniplayer();
                return;
              }
              const rect = e.currentTarget.getBoundingClientRect();
              const x = e.clientX - rect.left;
              if (x < rect.width * 0.33) seekBy(-seekStep);
              else if (x > rect.width * 0.66) seekBy(seekStep);
              else toggleFullscreen();
            }}
            onPlay={() => {
              setPlaying(true);
              applyAudioPipeline(videoRef.current, audioConfig);
            }}
            onPause={() => setPlaying(false)}
            onTimeUpdate={() => {
              const v = videoRef.current;
              if (!v) return;
              setCurrentTime(v.currentTime);
              if (v.buffered.length > 0) {
                setBuffered(v.buffered.end(v.buffered.length - 1));
              }
            }}
            onLoadedMetadata={() => {
              const v = videoRef.current;
              if (!v) return;
              setDuration(v.duration);
              v.playbackRate = playbackRate;
              v.volume = muted ? 0 : volume;
              if (resumeTimeRef.current > 0 && resumeTimeRef.current < v.duration) {
                v.currentTime = resumeTimeRef.current;
                resumeTimeRef.current = 0;
              }
            }}
            onEnded={() => {
              if (!loop && autoPlayNext && hasNext) onNext();
            }}
          >
            {activeSubUrl && (
              <track key={activeSubUrl} kind="subtitles" src={activeSubUrl} default />
            )}
          </video>
        )}

        {/* Miniplayer Overlay Controls */}
        {isMiniplayer ? (
          <div className="miniplayer-overlay" onClick={(e) => e.stopPropagation()}>
            <div className="miniplayer-top">
              <span className="miniplayer-title">{title}</span>
              <div className="miniplayer-actions">
                <button
                  className="miniplayer-btn"
                  onClick={onExpandMiniplayer}
                  title="Expand to full player"
                >
                  <Maximize2 size={15} />
                </button>
                <button
                  className="miniplayer-btn"
                  onClick={onCloseMiniplayer}
                  title="Close miniplayer"
                >
                  <X size={16} />
                </button>
              </div>
            </div>
            <div className="miniplayer-bottom">
              <button className="miniplayer-play" onClick={togglePlay}>
                {playing ? <Pause size={18} fill="#fff" /> : <Play size={18} fill="#fff" />}
              </button>
              <div className="miniplayer-bar">
                <div className="miniplayer-bar-fill" style={{ width: `${progressPct}%` }} />
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="ytp-top-gradient">
              <span className="ytp-top-title">{title}</span>
              {activeChapter && (
                <span className="ytp-top-chapter">• {activeChapter.title}</span>
              )}
            </div>

            {bezel && (
              <div
                key={bezel.id}
                className={`ytp-bezel ${bezel.type === "back" ? "left" : bezel.type === "fwd" ? "right" : "center"}`}
              >
                {bezel.type === "play" && <Play size={34} fill="#fff" />}
                {bezel.type === "pause" && <Pause size={34} fill="#fff" />}
                {bezel.type === "back" && (
                  <div className="ytp-seek-badge">
                    <RotateCcw size={26} />
                    <span>-{seekStep}s</span>
                  </div>
                )}
                {bezel.type === "fwd" && (
                  <div className="ytp-seek-badge">
                    <RotateCw size={26} />
                    <span>+{seekStep}s</span>
                  </div>
                )}
              </div>
            )}

            <div className="ytp-chrome" onClick={(e) => e.stopPropagation()}>
              <div
                className="ytp-progress-wrap"
                onClick={handleScrub}
                onMouseMove={handleProgressHover}
                onMouseLeave={() => setHoverTime(null)}
              >
                {hoverTime !== null && (
                  <div className="ytp-hover-preview" style={{ left: `${hoverX}px` }}>
                    <div className="ytp-preview-frame">
                      <canvas
                        ref={previewCanvasRef}
                        width={160}
                        height={90}
                        className={previewReady ? "visible" : "hidden"}
                      />
                      {!previewReady && <div className="ytp-preview-skeleton" />}
                    </div>
                    {hoverChapter && (
                      <div className="ytp-hover-chapter">{hoverChapter.title}</div>
                    )}
                    <div className="ytp-hover-timestamp">{formatTime(hoverTime)}</div>
                  </div>
                )}

                {/* Timeline Seek Amount Badge (+10s / -10s right on timeline) */}
                {seekFlash && (
                  <div
                    key={`lbl_${seekFlash.id}`}
                    className="ytp-timeline-seek-label"
                    style={{ left: `${Math.max(6, Math.min(94, seekFlash.toPct))}%` }}
                  >
                    {seekFlash.delta > 0 ? `+${seekFlash.delta}s` : `${seekFlash.delta}s`}
                  </div>
                )}

                <div className="ytp-progress-track">
                  <div className="ytp-progress-buffered" style={{ width: `${bufferedPct}%` }} />
                  <div className="ytp-progress-played" style={{ width: `${progressPct}%` }} />

                  {seekFlash && (
                    <div
                      key={seekFlash.id}
                      className="ytp-seek-flash"
                      style={{
                        left: `${Math.min(seekFlash.fromPct, seekFlash.toPct)}%`,
                        width: `${Math.max(1.5, Math.abs(seekFlash.toPct - seekFlash.fromPct))}%`,
                      }}
                    />
                  )}

                  {duration > 0 &&
                    chapters.slice(1).map((c) => (
                      <div
                        key={c.id}
                        className="ytp-chapter-tick"
                        style={{ left: `${(c.start / duration) * 100}%` }}
                      />
                    ))}
                  <div className="ytp-progress-thumb" style={{ left: `${progressPct}%` }} />
                </div>
              </div>

              <div className="ytp-controls-row">
                <div className="ytp-pill-group">
                  <button
                    className="ytp-btn ytp-play-btn"
                    onClick={togglePlay}
                    title={playing ? "Pause (k)" : "Play (k)"}
                  >
                    {playing ? <Pause size={20} fill="#fff" /> : <Play size={20} fill="#fff" />}
                  </button>

                  <button
                    className="ytp-btn"
                    onClick={() => seekBy(-seekStep)}
                    title={`Back ${seekStep}s`}
                  >
                    <RotateCcw size={17} />
                  </button>

                  <button
                    className="ytp-btn"
                    onClick={() => seekBy(seekStep)}
                    title={`Forward ${seekStep}s`}
                  >
                    <RotateCw size={17} />
                  </button>

                  {hasNext && (
                    <button className="ytp-btn" onClick={onNext} title="Next video">
                      <SkipForward size={19} fill="#fff" />
                    </button>
                  )}

                  <div className="ytp-volume-group">
                    <button
                      className="ytp-btn"
                      onClick={() => setMuted((m) => !m)}
                      title={muted ? "Unmute (m)" : "Mute (m)"}
                    >
                      {muted || volume === 0 ? (
                        <VolumeX size={20} />
                      ) : volume < 0.5 ? (
                        <Volume1 size={20} />
                      ) : (
                        <Volume2 size={20} />
                      )}
                    </button>
                    <div className="ytp-volume-slider-wrap">
                      <input
                        type="range"
                        className="ytp-volume-slider"
                        min={0}
                        max={1}
                        step={0.02}
                        value={muted ? 0 : volume}
                        onChange={(e) => {
                          setMuted(false);
                          setVolume(Number(e.target.value));
                        }}
                      />
                    </div>
                  </div>

                  <div className="ytp-time-display">
                    <span>{formatTime(currentTime)}</span>
                    <span className="ytp-time-sep">/</span>
                    <span className="ytp-time-dur">{formatTime(duration)}</span>
                  </div>
                </div>

                <div className="ytp-pill-group">
                  <button
                    className="ytp-autoplay-btn"
                    onClick={onToggleAutoPlay}
                    title={autoPlayNext ? "Autoplay is ON" : "Autoplay is OFF"}
                  >
                    <span className={`ytp-autoplay-track ${autoPlayNext ? "on" : ""}`}>
                      <span className="ytp-autoplay-knob">
                        {autoPlayNext ? <Play size={9} fill="#000" /> : <Pause size={9} fill="#000" />}
                      </span>
                    </span>
                  </button>

                  <div className="ytp-settings-anchor">
                    <button
                      className={`ytp-btn ${activeSubId ? "active-icon" : ""}`}
                      onClick={() => {
                        setSubsOpen((o) => !o);
                        setSettingsOpen(false);
                      }}
                      title="Subtitles / CC"
                    >
                      <Subtitles size={19} />
                    </button>

                    {subsOpen && (
                      <div className="ytp-settings-menu">
                        {subtitles.length > 0 && (
                          <>
                            <div className="ytp-menu-title-row">
                              <span>Subtitles / CC</span>
                            </div>
                            <button
                              className={`ytp-option-row ${activeSubId === null ? "active" : ""}`}
                              onClick={() => {
                                onSelectSubtitle(null);
                                setSubsOpen(false);
                              }}
                            >
                              <span className="ytp-check-slot">
                                {activeSubId === null && <Check size={14} />}
                              </span>
                              <span>Off</span>
                            </button>

                            {subtitles.map((sub) => (
                              <button
                                key={sub.id}
                                className={`ytp-option-row ${activeSubId === sub.id ? "active" : ""}`}
                                onClick={() => {
                                  onSelectSubtitle(sub);
                                  setSubsOpen(false);
                                }}
                              >
                                <span className="ytp-check-slot">
                                  {activeSubId === sub.id && <Check size={14} />}
                                </span>
                                <span className="ytp-option-label">{sub.label}</span>
                              </button>
                            ))}
                            <div className="ytp-menu-divider" />
                          </>
                        )}

                        <button
                          className="ytp-load-sub-btn"
                          onClick={() => {
                            setSubsOpen(false);
                            onLoadExternalSubtitle();
                          }}
                        >
                          <FolderOpen size={14} />
                          <span>Load subtitles (.srt / .vtt)</span>
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="ytp-settings-anchor">
                    <button
                      className={`ytp-btn ytp-gear ${settingsOpen ? "open" : ""}`}
                      onClick={() => {
                        setSettingsOpen((o) => !o);
                        setSettingsView("main");
                        setSubsOpen(false);
                      }}
                      title="Settings"
                    >
                      <Settings size={19} />
                    </button>

                    {settingsOpen && (
                      <div className="ytp-settings-menu">
                        {settingsView === "main" && (
                          <>
                            <button
                              className="ytp-menu-nav-row"
                              onClick={() => setSettingsView("speed")}
                            >
                              <span className="ytp-nav-left">
                                <Gauge size={16} /> Playback speed
                              </span>
                              <span className="ytp-nav-right">
                                {playbackRate === 1 ? "Normal" : `${playbackRate}x`}
                                <ChevronRight size={15} />
                              </span>
                            </button>

                            <button
                              className="ytp-menu-nav-row"
                              onClick={() => setSettingsView("audio")}
                            >
                              <span className="ytp-nav-left">
                                <AudioLines size={16} /> Audio track
                              </span>
                              <span className="ytp-nav-right">
                                <span className="ytp-nav-value">{currentAudioLabel}</span>
                                <ChevronRight size={15} />
                              </span>
                            </button>

                            <button
                              className="ytp-menu-nav-row"
                              onClick={() => setSettingsView("subs")}
                            >
                              <span className="ytp-nav-left">
                                <Subtitles size={16} /> Subtitles/CC
                              </span>
                              <span className="ytp-nav-right">
                                <span className="ytp-nav-value">{currentSubLabel}</span>
                                <ChevronRight size={15} />
                              </span>
                            </button>

                            <div className="ytp-menu-divider" />

                            <button
                              className="ytp-menu-toggle"
                              onClick={() => setLoop((l) => !l)}
                            >
                              <span className="ytp-nav-left">
                                <Repeat size={16} /> Loop video
                              </span>
                              <span className={`ytp-switch ${loop ? "on" : ""}`} />
                            </button>
                          </>
                        )}

                        {settingsView === "speed" && (
                          <>
                            <button
                              className="ytp-submenu-back"
                              onClick={() => setSettingsView("main")}
                            >
                              <ChevronLeft size={16} /> Playback speed
                            </button>
                            <div className="ytp-menu-divider" />
                            <div className="ytp-submenu-list">
                              {speeds.map((s) => (
                                <button
                                  key={s}
                                  className={`ytp-option-row ${playbackRate === s ? "active" : ""}`}
                                  onClick={() => {
                                    setPlaybackRate(s);
                                    setSettingsOpen(false);
                                  }}
                                >
                                  <span className="ytp-check-slot">
                                    {playbackRate === s && <Check size={14} />}
                                  </span>
                                  <span>{s === 1 ? "Normal" : `${s}`}</span>
                                </button>
                              ))}
                            </div>
                          </>
                        )}

                        {settingsView === "audio" && (
                          <>
                            <button
                              className="ytp-submenu-back"
                              onClick={() => setSettingsView("main")}
                            >
                              <ChevronLeft size={16} /> Audio track
                            </button>
                            <div className="ytp-menu-divider" />
                            <div className="ytp-submenu-list">
                              {audioTracks.length === 0 ? (
                                <div className="ytp-empty-menu">Default Audio</div>
                              ) : (
                                audioTracks.map((track) => (
                                  <button
                                    key={track.stream_index}
                                    className={`ytp-option-row ${
                                      selectedAudioIndex === track.index ? "active" : ""
                                    }`}
                                    onClick={() => {
                                      if (videoRef.current) {
                                        resumeTimeRef.current = videoRef.current.currentTime;
                                      }
                                      onSelectAudioTrack(track.index);
                                      setSettingsOpen(false);
                                    }}
                                  >
                                    <span className="ytp-check-slot">
                                      {selectedAudioIndex === track.index && <Check size={14} />}
                                    </span>
                                    <span className="ytp-option-label">
                                      {track.title} ({track.language})
                                    </span>
                                  </button>
                                ))
                              )}
                            </div>
                          </>
                        )}

                        {settingsView === "subs" && (
                          <>
                            <button
                              className="ytp-submenu-back"
                              onClick={() => setSettingsView("main")}
                            >
                              <ChevronLeft size={16} /> Subtitles/CC
                            </button>
                            <div className="ytp-menu-divider" />
                            {subtitles.length > 0 && (
                              <>
                                <div className="ytp-submenu-list">
                                  <button
                                    className={`ytp-option-row ${activeSubId === null ? "active" : ""}`}
                                    onClick={() => {
                                      onSelectSubtitle(null);
                                      setSettingsOpen(false);
                                    }}
                                  >
                                    <span className="ytp-check-slot">
                                      {activeSubId === null && <Check size={14} />}
                                    </span>
                                    <span>Off</span>
                                  </button>
                                  {subtitles.map((sub) => (
                                    <button
                                      key={sub.id}
                                      className={`ytp-option-row ${activeSubId === sub.id ? "active" : ""}`}
                                      onClick={() => {
                                        onSelectSubtitle(sub);
                                        setSettingsOpen(false);
                                      }}
                                    >
                                      <span className="ytp-check-slot">
                                        {activeSubId === sub.id && <Check size={14} />}
                                      </span>
                                      <span className="ytp-option-label">{sub.label}</span>
                                    </button>
                                  ))}
                                </div>
                                <div className="ytp-menu-divider" />
                              </>
                            )}
                            <button
                              className="ytp-load-sub-btn"
                              onClick={() => {
                                setSettingsOpen(false);
                                onLoadExternalSubtitle();
                              }}
                            >
                              <FolderOpen size={14} />
                              <span>Load subtitles (.srt / .vtt)</span>
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  <button className="ytp-btn" onClick={togglePiP} title="Miniplayer / PiP">
                    <PictureInPicture2 size={19} />
                  </button>

                  <button
                    className={`ytp-btn ${theater ? "active-icon" : ""}`}
                    onClick={onToggleTheater}
                    title="Theater mode (t)"
                  >
                    <RectangleHorizontal size={20} />
                  </button>

                  <button
                    className="ytp-btn"
                    onClick={toggleFullscreen}
                    title={isFullscreen ? "Exit fullscreen (f)" : "Fullscreen (f)"}
                  >
                    {isFullscreen ? <Minimize size={19} /> : <Maximize size={19} />}
                  </button>
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      {!isMiniplayer && showChapters && chapters.length > 0 && (
        <div className="chapters-section">
          <div className="chapters-header">
            <ListVideo size={16} />
            <span>Chapters ({chapters.length})</span>
          </div>
          <div className="chapters-strip">
            {chapters.map((c) => {
              const isActive = activeChapter?.id === c.id;
              return (
                <div
                  key={c.id}
                  className={`chapter-card ${isActive ? "active" : ""}`}
                  onClick={() => seekTo(c.start)}
                >
                  <div className="chapter-thumb">
                    {c.thumb ? (
                      <img
                        src={c.thumb.startsWith("http") ? c.thumb : convertFileSrc(c.thumb)}
                        alt={c.title}
                      />
                    ) : (
                      <div className="chapter-thumb-fallback">#{c.id + 1}</div>
                    )}
                    <span className="chapter-range">
                      {formatTime(c.start)} → {formatTime(c.end)}
                    </span>
                  </div>
                  <div className="chapter-title">{c.title}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}