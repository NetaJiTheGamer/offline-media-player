import { useEffect, useRef, useState } from "react";
import type { CSSProperties, MouseEvent as ReactMouseEvent, ReactNode } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  Captions,
  Check,
  Film,
  Heart,
  ListMusic,
  Maximize2,
  Mic2,
  Music,
  Pause,
  Pin,
  PinOff,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Share,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { extractDominantCoverColors } from "./coverColor";
import { TransportPreviewItem, TransportPreviewTrigger } from "./TransportPreviewPopover";

export type MiniRepeatMode = "off" | "all" | "one";

export interface MiniSubtitleOption {
  id: string;
  label: string;
  language: string;
}

interface MiniPlayerProps {
  mediaKind: "music" | "video";
  title: string;
  subtitle: string;
  artworkUrl: string | null;
  videoStage?: ReactNode;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  canPrev: boolean;
  canNext: boolean;
  prevPreview?: TransportPreviewItem | null;
  nextPreview?: TransportPreviewItem | null;
  shuffle?: boolean;
  repeatMode?: MiniRepeatMode;
  playbackRate?: number;
  subtitles?: MiniSubtitleOption[];
  activeSubId?: string | null;
  isFavorited: boolean;
  alwaysOnTop: boolean;
  isBrowserPreview: boolean;
  playlists?: { id: string; name: string; hasTrack?: boolean }[];
  formatTime: (sec: number) => string;
  onDragWindowStart: () => void;
  onClose: () => void;
  onExpandToMain: () => void;
  onFullscreenVideo?: () => void;
  onTogglePlayPause: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToggleShuffle?: () => void;
  onCycleRepeat?: () => void;
  onSeekStart: () => void;
  onSeekEnd: () => void;
  onSeek: (timeSec: number) => void;
  onToggleMute: () => void;
  onChangeVolume: (vol: number) => void;
  onSelectSubtitle?: (subId: string | null) => void;
  onChangeSpeed?: (rate: number) => void;
  onToggleFavorite: () => void;
  onAddToPlaylist?: (playlistId: string) => void;
  onOpenLyrics?: () => void;
  onToggleAlwaysOnTop: () => void;
}

function SixDotsGrip() {
  return (
    <svg width="16" height="10" viewBox="0 0 16 10" fill="currentColor" aria-hidden="true">
      <circle cx="3" cy="2.5" r="1.15" />
      <circle cx="8" cy="2.5" r="1.15" />
      <circle cx="13" cy="2.5" r="1.15" />
      <circle cx="3" cy="7.5" r="1.15" />
      <circle cx="8" cy="7.5" r="1.15" />
      <circle cx="13" cy="7.5" r="1.15" />
    </svg>
  );
}

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2];

export function MiniPlayer({
  mediaKind,
  title,
  subtitle,
  artworkUrl,
  videoStage,
  isPlaying,
  currentTime,
  duration,
  volume,
  muted,
  canPrev,
  canNext,
  prevPreview,
  nextPreview,
  shuffle = false,
  repeatMode = "off",
  playbackRate = 1,
  subtitles = [],
  activeSubId = null,
  isFavorited,
  alwaysOnTop,
  isBrowserPreview,
  playlists = [],
  formatTime,
  onDragWindowStart,
  onClose,
  onExpandToMain,
  onFullscreenVideo,
  onTogglePlayPause,
  onPrev,
  onNext,
  onToggleShuffle,
  onCycleRepeat,
  onSeekStart,
  onSeekEnd,
  onSeek,
  onToggleMute,
  onChangeVolume,
  onSelectSubtitle,
  onChangeSpeed,
  onToggleFavorite,
  onAddToPlaylist,
  onOpenLyrics,
  onToggleAlwaysOnTop,
}: MiniPlayerProps) {
  const [tintRgb, setTintRgb] = useState<string>("120, 26, 44");
  const [volOpen, setVolOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [subsOpen, setSubsOpen] = useState(false);
  const [speedOpen, setSpeedOpen] = useState(false);
  const [addMenuOpen, setAddMenuOpen] = useState(false);

  const shellRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (mediaKind !== "music" || !artworkUrl) {
      setTintRgb("36, 36, 36");
      return;
    }
    extractDominantCoverColors(artworkUrl)
      .then((res) => {
        if (!cancelled && res?.primaryRgb) {
          setTintRgb(res.primaryRgb);
        }
      })
      .catch(() => {
        if (!cancelled) setTintRgb("68, 22, 32");
      });
    return () => {
      cancelled = true;
    };
  }, [mediaKind, artworkUrl]);

  useEffect(() => {
    const closeAll = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (!target.closest(".mp-vol-anchor")) setVolOpen(false);
      if (!target.closest(".mp-more-anchor")) setMoreOpen(false);
      if (!target.closest(".mp-subs-anchor")) setSubsOpen(false);
      if (!target.closest(".mp-speed-anchor")) setSpeedOpen(false);
      if (!target.closest(".mp-add-anchor")) setAddMenuOpen(false);
    };
    window.addEventListener("mousedown", closeAll);
    return () => window.removeEventListener("mousedown", closeAll);
  }, []);

  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const safeTime = Math.max(
    0,
    Math.min(safeDuration || 0, Number.isFinite(currentTime) ? currentTime : 0)
  );
  const progressPct =
    safeDuration > 0 ? Math.min(100, Math.max(0, (safeTime / safeDuration) * 100)) : 0;
  const effectiveVol = muted ? 0 : Math.max(0, Math.min(1, volume));
  const volPct = Math.round(effectiveVol * 100);

  const handleStartResize = (e: ReactMouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isBrowserPreview) {
      getCurrentWindow().startResizeDragging("SouthEast").catch(() => { });
    }
  };

  return (
    <div
      ref={shellRef}
      className={`mp-shell ${mediaKind === "video" ? "video-mode" : "music-mode"}`}
      style={{ "--mp-tint-rgb": tintRgb } as CSSProperties}
    >
      {/* Top Minimal Header */}
      <div
        className="mp-topbar"
        onMouseDown={onDragWindowStart}
        onDoubleClick={onExpandToMain}
        title="Drag to move • Double-click to open main player"
      >
        <span className="mp-drag-dots" aria-hidden="true">
          <SixDotsGrip />
        </span>
        <button
          type="button"
          className="mp-close-btn"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
          title="Close mini player (keeps playback running)"
          aria-label="Close mini player"
        >
          <X size={16} strokeWidth={1.9} />
        </button>
      </div>

      {/* Central Artwork / Live Video Area + Overlaid Controls */}
      <div className="mp-stage">
        {mediaKind === "video" ? (
          <div className="mp-video-frame" onClick={onTogglePlayPause}>
            {videoStage}
          </div>
        ) : (
          <div className="mp-music-backdrop" onClick={onTogglePlayPause}>
            <div className="mp-music-art-card">
              {artworkUrl ? (
                <img src={artworkUrl} alt={title} className="mp-music-art-img" />
              ) : (
                <div className="mp-music-art-fallback">
                  <Music size={42} />
                </div>
              )}
            </div>
          </div>
        )}

        {/* Horizontal Playback Controls Overlaid on Lower-Middle Media Area */}
        <div
          className={`mp-controls-overlay ${!isPlaying ? "visible" : ""}`}
          onClick={(e) => e.stopPropagation()}
        >
          {/* 1. Volume */}
          <div
            className="mp-vol-anchor"
            onMouseEnter={() => setVolOpen(true)}
            onMouseLeave={() => setVolOpen(false)}
          >
            <button
              type="button"
              className={`mp-ctrl-btn ${muted || effectiveVol === 0 ? "muted" : ""}`}
              onClick={onToggleMute}
              title={muted || effectiveVol === 0 ? "Unmute" : `Mute (${volPct}%)`}
              aria-label={muted ? "Unmute" : "Mute"}
            >
              {muted || effectiveVol === 0 ? (
                <VolumeX size={17} />
              ) : effectiveVol < 0.5 ? (
                <Volume1 size={17} />
              ) : (
                <Volume2 size={17} />
              )}
            </button>
            {volOpen && (
              <div className="mp-vol-popover">
                <input
                  type="range"
                  className="mp-vol-range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={effectiveVol}
                  aria-label="Mini player volume"
                  style={{ "--mp-pct": `${volPct}%` } as CSSProperties}
                  onChange={(e) => onChangeVolume(Number(e.target.value))}
                />
                <span className="mp-vol-pct">{volPct}%</span>
              </div>
            )}
          </div>

          {mediaKind === "music" ? (
            <>
              {/* 2. Shuffle */}
              <button
                type="button"
                className={`mp-ctrl-btn ${shuffle ? "active" : ""}`}
                onClick={onToggleShuffle}
                title={shuffle ? "Shuffle: On" : "Shuffle: Off"}
                aria-label="Shuffle"
                aria-pressed={shuffle}
              >
                <Shuffle size={16} />
              </button>

              {/* 3. Previous */}
              <TransportPreviewTrigger preview={prevPreview} preferredSide="top">
                <button
                  type="button"
                  className="mp-ctrl-btn"
                  disabled={!canPrev}
                  onClick={onPrev}
                  aria-label="Previous track"
                >
                  <SkipBack size={18} fill="currentColor" />
                </button>
              </TransportPreviewTrigger>

              {/* 4. Larger Central Play / Pause */}
              <button
                type="button"
                className="mp-play-btn"
                onClick={onTogglePlayPause}
                title={isPlaying ? "Pause" : "Play"}
                aria-label={isPlaying ? "Pause" : "Play"}
              >
                {isPlaying ? (
                  <Pause size={19} fill="currentColor" />
                ) : (
                  <Play size={19} fill="currentColor" />
                )}
              </button>

              {/* 5. Next */}
              <TransportPreviewTrigger preview={nextPreview} preferredSide="top">
                <button
                  type="button"
                  className="mp-ctrl-btn"
                  disabled={!canNext}
                  onClick={onNext}
                  aria-label="Next track"
                >
                  <SkipForward size={18} fill="currentColor" />
                </button>
              </TransportPreviewTrigger>

              {/* 6. Repeat (Off -> All -> One) */}
              <button
                type="button"
                className={`mp-ctrl-btn ${repeatMode !== "off" ? "active" : ""}`}
                onClick={onCycleRepeat}
                title={
                  repeatMode === "one"
                    ? "Repeat: One"
                    : repeatMode === "all"
                      ? "Repeat: All"
                      : "Repeat: Off"
                }
                aria-label="Repeat mode"
              >
                {repeatMode === "one" ? <Repeat1 size={17} /> : <Repeat size={16} />}
              </button>
            </>
          ) : (
            <>
              {/* 2. Previous Video */}
              <TransportPreviewTrigger preview={prevPreview} preferredSide="top">
                <button
                  type="button"
                  className="mp-ctrl-btn"
                  disabled={!canPrev}
                  onClick={onPrev}
                  aria-label="Previous video"
                >
                  <SkipBack size={18} fill="currentColor" />
                </button>
              </TransportPreviewTrigger>

              {/* 3. Larger Central Play / Pause */}
              <button
                type="button"
                className="mp-play-btn"
                onClick={onTogglePlayPause}
                title={isPlaying ? "Pause" : "Play"}
                aria-label={isPlaying ? "Pause" : "Play"}
              >
                {isPlaying ? (
                  <Pause size={19} fill="currentColor" />
                ) : (
                  <Play size={19} fill="currentColor" />
                )}
              </button>

              {/* 4. Next Video */}
              <TransportPreviewTrigger preview={nextPreview} preferredSide="top">
                <button
                  type="button"
                  className="mp-ctrl-btn"
                  disabled={!canNext}
                  onClick={onNext}
                  aria-label="Next video"
                >
                  <SkipForward size={18} fill="currentColor" />
                </button>
              </TransportPreviewTrigger>

              {/* 5. Subtitles / Captions */}
              <div className="mp-subs-anchor">
                <button
                  type="button"
                  className={`mp-ctrl-btn ${activeSubId ? "active" : ""}`}
                  disabled={subtitles.length === 0}
                  onClick={() => {
                    if (subtitles.length <= 1 && onSelectSubtitle) {
                      onSelectSubtitle(activeSubId ? null : subtitles[0]?.id || null);
                    } else {
                      setSubsOpen((o) => !o);
                      setSpeedOpen(false);
                      setMoreOpen(false);
                    }
                  }}
                  title={
                    subtitles.length === 0
                      ? "No subtitles available"
                      : activeSubId
                        ? "Subtitles: On"
                        : "Subtitles: Off"
                  }
                  aria-label="Subtitles"
                >
                  <Captions size={17} />
                </button>
                {subsOpen && subtitles.length > 0 && (
                  <div className="mp-menu-popover">
                    <button
                      type="button"
                      className={`mp-menu-item ${!activeSubId ? "active" : ""}`}
                      onClick={() => {
                        onSelectSubtitle?.(null);
                        setSubsOpen(false);
                      }}
                    >
                      <span>Off</span>
                      {!activeSubId && <Check size={12} />}
                    </button>
                    {subtitles.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        className={`mp-menu-item ${activeSubId === s.id ? "active" : ""}`}
                        onClick={() => {
                          onSelectSubtitle?.(s.id);
                          setSubsOpen(false);
                        }}
                      >
                        <span className="truncate-text">{s.label || s.language}</span>
                        {activeSubId === s.id && <Check size={12} />}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* 6. Playback Speed */}
              <div className="mp-speed-anchor">
                <button
                  type="button"
                  className={`mp-ctrl-btn mp-speed-btn ${playbackRate !== 1 ? "active" : ""}`}
                  onClick={() => {
                    setSpeedOpen((o) => !o);
                    setSubsOpen(false);
                    setMoreOpen(false);
                  }}
                  title={`Playback speed: ${playbackRate}x`}
                  aria-label="Playback speed"
                >
                  <span>{playbackRate}x</span>
                </button>
                {speedOpen && (
                  <div className="mp-menu-popover">
                    {SPEED_OPTIONS.map((sp) => (
                      <button
                        key={sp}
                        type="button"
                        className={`mp-menu-item ${playbackRate === sp ? "active" : ""}`}
                        onClick={() => {
                          onChangeSpeed?.(sp);
                          setSpeedOpen(false);
                        }}
                      >
                        <span>{sp}x</span>
                        {playbackRate === sp && <Check size={12} />}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {/* 7. Additional Options / Open in Main Player */}
          <div className="mp-more-anchor">
            <button
              type="button"
              className={`mp-ctrl-btn ${moreOpen ? "active" : ""}`}
              onClick={() => {
                setMoreOpen((o) => !o);
                setSubsOpen(false);
                setSpeedOpen(false);
              }}
              title="Open in main player & options"
              aria-label="Open in main player & options"
            >
              <Share size={16} />
            </button>
            {moreOpen && (
              <div className="mp-menu-popover align-right">
                <button
                  type="button"
                  className="mp-menu-item"
                  onClick={() => {
                    setMoreOpen(false);
                    onExpandToMain();
                  }}
                >
                  <Maximize2 size={13} />
                  <span>Open in Main Player</span>
                </button>
                {mediaKind === "video" && onFullscreenVideo && (
                  <button
                    type="button"
                    className="mp-menu-item"
                    onClick={() => {
                      setMoreOpen(false);
                      onFullscreenVideo();
                    }}
                  >
                    <Film size={13} />
                    <span>Fullscreen Video</span>
                  </button>
                )}
                {mediaKind === "music" && onOpenLyrics && (
                  <button
                    type="button"
                    className="mp-menu-item"
                    onClick={() => {
                      setMoreOpen(false);
                      onOpenLyrics();
                    }}
                  >
                    <Mic2 size={13} />
                    <span>Lyrics View</span>
                  </button>
                )}
                <button
                  type="button"
                  className="mp-menu-item"
                  onClick={() => {
                    setMoreOpen(false);
                    onToggleAlwaysOnTop();
                  }}
                >
                  {alwaysOnTop ? <PinOff size={13} /> : <Pin size={13} />}
                  <span>{alwaysOnTop ? "Always on Top: On" : "Always on Top: Off"}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Timeline Row Below Media Area */}
      <div className="mp-timeline">
        <div className="mp-time-labels">
          <span>{formatTime(safeTime)}</span>
          <span>{formatTime(safeDuration)}</span>
        </div>
        <input
          type="range"
          className="mp-seek-range"
          aria-label="Mini player timeline"
          min={0}
          max={safeDuration}
          step={0.1}
          disabled={safeDuration <= 0}
          value={safeTime}
          style={{ "--mp-pct": `${progressPct}%` } as CSSProperties}
          onPointerDown={onSeekStart}
          onPointerUp={onSeekEnd}
          onPointerCancel={onSeekEnd}
          onChange={(e) => onSeek(Number(e.target.value))}
        />
      </div>

      {/* Track / Video Info & Add (+) Button */}
      <div className="mp-footer">
        <div className="mp-meta">
          <div className="mp-title" title={title}>
            {title || "Nothing Playing"}
          </div>
          {subtitle && (
            <div className="mp-sub" title={subtitle}>
              {subtitle}
            </div>
          )}
        </div>

        <div className="mp-add-anchor">
          <button
            type="button"
            className={`mp-add-btn ${isFavorited ? "added" : ""}`}
            onClick={() => {
              if (mediaKind === "music" && playlists.length > 0) {
                setAddMenuOpen((o) => !o);
              } else {
                onToggleFavorite();
              }
            }}
            onDoubleClick={(e) => {
              e.stopPropagation();
              setAddMenuOpen(false);
              onToggleFavorite();
            }}
            title={
              mediaKind === "music" && playlists.length > 0
                ? isFavorited
                  ? "Favorited • Manage Favorite / Playlists"
                  : "Add to Favorites or Playlist"
                : isFavorited
                  ? "Remove from Favorites"
                  : "Add to Favorites"
            }
            aria-label={isFavorited ? "Favorited" : "Add to Favorites"}
          >
            {isFavorited ? <Check size={14} strokeWidth={2.6} /> : <Plus size={15} strokeWidth={2.2} />}
          </button>

          {addMenuOpen && mediaKind === "music" && (
            <div className="mp-menu-popover align-right mp-add-popover">
              <button
                type="button"
                className="mp-menu-item"
                onClick={() => {
                  onToggleFavorite();
                  setAddMenuOpen(false);
                }}
              >
                <Heart size={13} fill={isFavorited ? "currentColor" : "none"} />
                <span>{isFavorited ? "Remove from Favorites" : "Add to Favorites"}</span>
              </button>
              {playlists.length > 0 && onAddToPlaylist && (
                <>
                  <div className="mp-menu-sep" />
                  {playlists.map((pl) => (
                    <button
                      key={pl.id}
                      type="button"
                      disabled={pl.hasTrack}
                      className={`mp-menu-item ${pl.hasTrack ? "disabled" : ""}`}
                      onClick={() => {
                        if (!pl.hasTrack) onAddToPlaylist(pl.id);
                        setAddMenuOpen(false);
                      }}
                    >
                      <ListMusic size={13} />
                      <span className="truncate-text">{pl.name}</span>
                      {pl.hasTrack && <Check size={12} />}
                    </button>
                  ))}
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bottom-Right Diagonal Resize Grip */}
      <div
        className="mp-resize-grip"
        onMouseDown={handleStartResize}
        title="Drag to resize mini player"
        aria-label="Resize mini player"
      >
        <svg width="11" height="11" viewBox="0 0 11 11" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round">
          <line x1="3.5" y1="9.5" x2="9.5" y2="3.5" />
          <line x1="6.8" y1="9.5" x2="9.5" y2="6.8" />
        </svg>
      </div>
    </div>
  );
}
