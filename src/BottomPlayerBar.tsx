import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import {
  Check,
  Film,
  ListMusic,
  Maximize2,
  Mic2,
  Minimize2,
  Music,
  Pause,
  PictureInPicture2,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Speaker,
  Volume2,
  VolumeX,
} from "lucide-react";
import { TransportPreviewItem, TransportPreviewTrigger } from "./TransportPreviewPopover";

export interface BottomAudioOutputOption {
  deviceId: string;
  label: string;
}

interface BottomPlayerBarProps {
  variant?: "video" | "music";
  hasMedia: boolean;
  mediaKind: "video" | "audio";
  title: string;
  artist?: string;
  subtitle: string;
  artworkUrl: string | null;
  isPlaying: boolean;
  canPrev: boolean;
  canNext: boolean;
  prevPreview?: TransportPreviewItem | null;
  nextPreview?: TransportPreviewItem | null;
  shuffle?: boolean;
  repeat?: boolean;
  repeatMode?: "off" | "all" | "one";
  lyricsOpen?: boolean;
  queueOpen?: boolean;
  audioOutputs?: BottomAudioOutputOption[];
  selectedSinkId?: string;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  isFullscreen: boolean;
  getVideoElement?: () => HTMLVideoElement | null;
  onOpenActiveMedia: () => void;
  onPrev: () => void;
  onTogglePlayPause: () => void;
  onNext: () => void;
  onToggleShuffle?: () => void;
  onToggleRepeat?: () => void;
  onToggleLyrics?: () => void;
  onToggleQueue?: () => void;
  onSelectAudioOutput?: (deviceId: string) => void;
  onSeekStart: () => void;
  onSeekEnd: () => void;
  onSeek: (timeSec: number) => void;
  onToggleMute: () => void;
  onChangeVolume: (vol: number) => void;
  onEnterMiniPlayer: () => void;
  onToggleFullscreen: () => void;
  formatTime: (sec: number) => string;
}

export function BottomPlayerBar({
  variant = "video",
  hasMedia,
  mediaKind,
  title,
  artist,
  subtitle,
  artworkUrl,
  isPlaying,
  canPrev,
  canNext,
  prevPreview,
  nextPreview,
  shuffle = false,
  repeat = false,
  repeatMode,
  lyricsOpen = false,
  queueOpen = false,
  audioOutputs = [],
  selectedSinkId = "",
  currentTime,
  duration,
  volume,
  muted,
  isFullscreen,
  getVideoElement,
  onOpenActiveMedia,
  onPrev,
  onTogglePlayPause,
  onNext,
  onToggleShuffle,
  onToggleRepeat,
  onToggleLyrics,
  onToggleQueue,
  onSelectAudioOutput,
  onSeekStart,
  onSeekEnd,
  onSeek,
  onToggleMute,
  onChangeVolume,
  onEnterMiniPlayer,
  onToggleFullscreen,
  formatTime,
}: BottomPlayerBarProps) {
  const [outputOpen, setOutputOpen] = useState(false);
  const [liveFrameReady, setLiveFrameReady] = useState(false);
  const liveFrameReadyRef = useRef(false);
  const outputRef = useRef<HTMLDivElement | null>(null);
  const thumbCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    liveFrameReadyRef.current = false;
    setLiveFrameReady(false);
  }, [hasMedia, mediaKind, title]);

  useEffect(() => {
    if (!hasMedia || mediaKind !== "video" || !getVideoElement) return;
    let cancelled = false;
    let rafId = 0;
    let lastDrawMs = 0;

    const paintOnce = () => {
      const vid = getVideoElement();
      const canvas = thumbCanvasRef.current;
      if (!vid || !canvas || vid.videoWidth <= 0 || vid.videoHeight <= 0 || vid.readyState < 2) {
        return false;
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return false;
      const cw = canvas.width;
      const ch = canvas.height;
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, cw, ch);
      const scale = Math.min(cw / vid.videoWidth, ch / vid.videoHeight);
      const dw = vid.videoWidth * scale;
      const dh = vid.videoHeight * scale;
      const dx = (cw - dw) / 2;
      const dy = (ch - dh) / 2;
      try {
        ctx.drawImage(vid, dx, dy, dw, dh);
        if (!liveFrameReadyRef.current) {
          liveFrameReadyRef.current = true;
          setLiveFrameReady(true);
        }
        return true;
      } catch {
        return false;
      }
    };

    const tick = (ts: number) => {
      if (cancelled) return;
      if (!liveFrameReadyRef.current || ts - lastDrawMs >= 38) {
        if (paintOnce()) lastDrawMs = ts;
      }
      if (isPlaying || !liveFrameReadyRef.current) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    paintOnce();
    if (isPlaying || !liveFrameReadyRef.current) {
      rafId = window.requestAnimationFrame(tick);
    }
    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [hasMedia, mediaKind, isPlaying, title, getVideoElement]);

  useEffect(() => {
    if (!hasMedia || mediaKind !== "video" || isPlaying || !getVideoElement) return;
    const vid = getVideoElement();
    const canvas = thumbCanvasRef.current;
    if (!vid || !canvas || vid.videoWidth <= 0 || vid.videoHeight <= 0 || vid.readyState < 2) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const cw = canvas.width;
    const ch = canvas.height;
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, cw, ch);
    const scale = Math.min(cw / vid.videoWidth, ch / vid.videoHeight);
    const dw = vid.videoWidth * scale;
    const dh = vid.videoHeight * scale;
    try {
      ctx.drawImage(vid, (cw - dw) / 2, (ch - dh) / 2, dw, dh);
      if (!liveFrameReadyRef.current) {
        liveFrameReadyRef.current = true;
        setLiveFrameReady(true);
      }
    } catch { /* ignore */ }
  }, [hasMedia, mediaKind, isPlaying, currentTime, getVideoElement]);

  useEffect(() => {
    if (!outputOpen) return;
    const close = (e: MouseEvent) => {
      if (outputRef.current && !outputRef.current.contains(e.target as Node)) {
        setOutputOpen(false);
      }
    };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [outputOpen]);

  const isMusicBar = variant === "music";
  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const safeTime = Math.max(0, Math.min(safeDuration || 0, Number.isFinite(currentTime) ? currentTime : 0));
  const seekPct = safeDuration > 0 ? Math.min(100, Math.max(0, (safeTime / safeDuration) * 100)) : 0;
  const effectiveVol = muted ? 0 : Math.min(1, Math.max(0, volume));
  const volPct = Math.round(effectiveVol * 100);

  return (
    <footer className={`player-bar ${isMusicBar ? "music-bar" : ""} ${!hasMedia ? "idle" : ""}`} aria-label="Bottom playback bar">
      {/* Left: Currently Playing Media */}
      <div className="player-left">
        <button
          type="button"
          className={`bp-media-trigger ${!hasMedia ? "idle" : ""}`}
          disabled={!hasMedia}
          onClick={onOpenActiveMedia}
          title={hasMedia ? `Show ${title}` : "No active media"}
        >
          <div className={`bp-thumb ${isMusicBar || mediaKind === "audio" ? "audio" : "video"}`}>
            {hasMedia && mediaKind === "video" && (
              <canvas
                ref={thumbCanvasRef}
                width={116}
                height={76}
                className={`bp-thumb-canvas ${liveFrameReady ? "visible" : ""}`}
                aria-hidden={!liveFrameReady}
              />
            )}
            {(!hasMedia || mediaKind !== "video" || !liveFrameReady) && (
              artworkUrl ? (
                <img src={artworkUrl} alt="" className="bp-thumb-img" />
              ) : mediaKind === "video" && !isMusicBar ? (
                <Film size={17} />
              ) : (
                <Music size={17} />
              )
            )}
          </div>
          <div className="mini-info">
            <div className="mini-title">{hasMedia ? title : "Nothing Playing"}</div>
            {isMusicBar && hasMedia && artist && (
              <div className="bp-artist">{artist}</div>
            )}
            <div className="mini-sub">
              {hasMedia ? subtitle : "Select any media item to play"}
            </div>
          </div>
        </button>
      </div>

      {/* Center: Playback Transport & Timeline */}
      <div className="player-center">
        <div className="player-controls">
          {isMusicBar && onToggleShuffle && (
            <button
              type="button"
              className={`ctrl-btn ${shuffle ? "active" : ""}`}
              onClick={onToggleShuffle}
              title={shuffle ? "Shuffle: ON" : "Shuffle: OFF"}
              aria-label="Shuffle"
              aria-pressed={shuffle}
            >
              <Shuffle size={16} strokeWidth={1.85} />
            </button>
          )}
          <TransportPreviewTrigger preview={prevPreview} preferredSide="top">
            <button
              type="button"
              className="ctrl-btn"
              disabled={!hasMedia || !canPrev}
              onClick={onPrev}
              aria-label="Previous"
            >
              <SkipBack size={18} strokeWidth={1.85} />
            </button>
          </TransportPreviewTrigger>
          <button
            type="button"
            className="play-circle"
            disabled={!hasMedia}
            onClick={onTogglePlayPause}
            title={isPlaying ? "Pause" : "Play"}
            aria-label={isPlaying ? "Pause" : "Play"}
          >
            {isPlaying ? (
              <Pause size={17} fill="currentColor" strokeWidth={1.8} />
            ) : (
              <Play size={17} fill="currentColor" strokeWidth={1.8} />
            )}
          </button>
          <TransportPreviewTrigger preview={nextPreview} preferredSide="top">
            <button
              type="button"
              className="ctrl-btn"
              disabled={!hasMedia || !canNext}
              onClick={onNext}
              aria-label="Next"
            >
              <SkipForward size={18} strokeWidth={1.85} />
            </button>
          </TransportPreviewTrigger>
          {isMusicBar && onToggleRepeat && (() => {
            const effRepeat = repeatMode ?? (repeat ? "all" : "off");
            return (
              <button
                type="button"
                className={`ctrl-btn ${effRepeat !== "off" ? "active" : ""}`}
                onClick={onToggleRepeat}
                title={
                  effRepeat === "one"
                    ? "Repeat: One"
                    : effRepeat === "all"
                      ? "Repeat: All"
                      : "Repeat: Off"
                }
                aria-label="Repeat"
                aria-pressed={effRepeat !== "off"}
              >
                {effRepeat === "one" ? <Repeat1 size={16} strokeWidth={1.85} /> : <Repeat size={16} strokeWidth={1.85} />}
              </button>
            );
          })()}
        </div>

        <div className="scrubber">
          <span className="scrubber-time">{formatTime(hasMedia ? safeTime : 0)}</span>
          <input
            type="range"
            className="bp-seek-range"
            aria-label="Seek timeline"
            min={0}
            max={safeDuration}
            step={0.1}
            disabled={!hasMedia || safeDuration <= 0}
            value={safeTime}
            style={{ "--range-pct": `${seekPct}%` } as CSSProperties}
            onPointerDown={onSeekStart}
            onPointerUp={onSeekEnd}
            onPointerCancel={onSeekEnd}
            onChange={(e) => onSeek(Number(e.target.value))}
          />
          <span className="scrubber-time">{formatTime(safeDuration)}</span>
        </div>
      </div>

      {/* Right: Lyrics, Queue, Output Device, Volume, Mini-player & Fullscreen */}
      <div className="player-right">
        {isMusicBar && onToggleLyrics && (
          <button
            type="button"
            className={`ctrl-btn ${lyricsOpen ? "active" : ""}`}
            disabled={!hasMedia}
            onClick={onToggleLyrics}
            title="Lyrics & Sync Studio"
            aria-label="Lyrics & Sync Studio"
            aria-pressed={lyricsOpen}
          >
            <Mic2 size={17} />
          </button>
        )}

        {isMusicBar && onToggleQueue && (
          <button
            type="button"
            className={`ctrl-btn ${queueOpen ? "queue-active" : ""}`}
            onClick={onToggleQueue}
            title="Queue"
            aria-label="Queue"
            aria-pressed={queueOpen}
          >
            <ListMusic size={17} />
          </button>
        )}

        {isMusicBar && onSelectAudioOutput && (
          <div className="bp-output-anchor" ref={outputRef}>
            <button
              type="button"
              className={`ctrl-btn ${outputOpen ? "active" : ""}`}
              onClick={() => setOutputOpen((o) => !o)}
              title="Audio output device"
              aria-label="Audio output device"
            >
              <Speaker size={17} />
            </button>
            {outputOpen && (
              <div className="bp-output-popover" role="menu">
                <div className="cmd-dropdown-title">Audio Output Device</div>
                <button
                  type="button"
                  className={`cmd-dropdown-item ${selectedSinkId === "" ? "active" : ""}`}
                  onClick={() => {
                    onSelectAudioOutput("");
                    setOutputOpen(false);
                  }}
                >
                  <span>System Default</span>
                  {selectedSinkId === "" && <Check size={13} />}
                </button>
                {audioOutputs.map((out) => (
                  <button
                    key={out.deviceId}
                    type="button"
                    className={`cmd-dropdown-item ${selectedSinkId === out.deviceId ? "active" : ""}`}
                    onClick={() => {
                      onSelectAudioOutput(out.deviceId);
                      setOutputOpen(false);
                    }}
                  >
                    <span>{out.label}</span>
                    {selectedSinkId === out.deviceId && <Check size={13} />}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="bp-volume-group">
          <button
            type="button"
            className="ctrl-btn"
            onClick={onToggleMute}
            title={muted || effectiveVol === 0 ? "Unmute" : "Mute"}
            aria-label={muted || effectiveVol === 0 ? "Unmute" : "Mute"}
          >
            {muted || effectiveVol === 0 ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
          <input
            type="range"
            className="vol-slider bp-vol-range"
            aria-label="Volume"
            min={0}
            max={1}
            step={0.01}
            value={effectiveVol}
            style={{ "--range-pct": `${volPct}%` } as CSSProperties}
            onChange={(e) => onChangeVolume(Number(e.target.value))}
          />
        </div>

        <button
          type="button"
          className="ctrl-btn"
          disabled={!hasMedia}
          onClick={onEnterMiniPlayer}
          title="Mini-player"
          aria-label="Mini-player"
        >
          <PictureInPicture2 size={17} />
        </button>

        <button
          type="button"
          className="ctrl-btn"
          onClick={onToggleFullscreen}
          title={isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
          aria-label={isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
        >
          {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
        </button>
      </div>
    </footer>
  );
}
