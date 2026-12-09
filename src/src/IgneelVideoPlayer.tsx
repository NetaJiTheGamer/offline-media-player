import { useState, useRef, useEffect, useCallback } from "react";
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
} from "lucide-react";

interface IgneelVideoPlayerProps {
  src: string;
  title: string;
  hasNext: boolean;
  onNext: () => void;
  theater: boolean;
  onToggleTheater: () => void;
  pauseSignal: number;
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
  hasNext,
  onNext,
  theater,
  onToggleTheater,
  pauseSignal,
}: IgneelVideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hideTimer = useRef<number | null>(null);

  const [playing, setPlaying] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(0.9);
  const [muted, setMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [loop, setLoop] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverX, setHoverX] = useState(0);

  const [bezel, setBezel] = useState<{
    id: number;
    type: "play" | "pause" | "back" | "fwd";
  } | null>(null);

  const triggerBezel = useCallback((type: "play" | "pause" | "back" | "fwd") => {
    setBezel({ id: Date.now(), type });
  }, []);

  useEffect(() => {
    if (pauseSignal > 0 && videoRef.current) {
      videoRef.current.pause();
      setPlaying(false);
    }
  }, [pauseSignal]);

  useEffect(() => {
    setCurrentTime(0);
    setDuration(0);
    setBuffered(0);
    setPlaying(true);
    setSettingsOpen(false);
  }, [src]);

  useEffect(() => {
    if (!videoRef.current) return;
    videoRef.current.volume = muted ? 0 : volume;
    videoRef.current.playbackRate = playbackRate;
    videoRef.current.loop = loop;
  }, [volume, muted, playbackRate, loop]);

  const wakeControls = useCallback(() => {
    setShowControls(true);
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused && !settingsOpen) {
        setShowControls(false);
      }
    }, 2500);
  }, [settingsOpen]);

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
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
  }, [triggerBezel, wakeControls]);

  const seekBy = useCallback(
    (delta: number) => {
      const v = videoRef.current;
      if (!v) return;
      v.currentTime = Math.max(0, Math.min(v.duration || 0, v.currentTime + delta));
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
      // PiP not supported for this stream
    }
  };

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  useEffect(() => {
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
          seekBy(5);
          break;
        case "arrowleft":
          e.preventDefault();
          seekBy(-5);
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
  }, [togglePlay, toggleFullscreen, onToggleTheater, seekBy, wakeControls]);

  const progressPct = duration > 0 ? (currentTime / duration) * 100 : 0;
  const bufferedPct = duration > 0 ? (buffered / duration) * 100 : 0;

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
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    setHoverX(x);
    setHoverTime((x / rect.width) * (duration || 0));
  };

  const speeds = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

  return (
    <div
      ref={containerRef}
      className={`ytp-container ${showControls || !playing ? "controls-visible" : "controls-hidden"}`}
      onMouseMove={wakeControls}
      onMouseLeave={() => {
        if (playing && !settingsOpen) setShowControls(false);
      }}
    >
      <video
        ref={videoRef}
        key={src}
        src={src}
        autoPlay
        className="ytp-video"
        onClick={togglePlay}
        onDoubleClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const x = e.clientX - rect.left;
          if (x < rect.width * 0.33) seekBy(-10);
          else if (x > rect.width * 0.66) seekBy(10);
          else toggleFullscreen();
        }}
        onPlay={() => setPlaying(true)}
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
          if (videoRef.current) setDuration(videoRef.current.duration);
        }}
        onEnded={() => {
          if (!loop && hasNext) onNext();
        }}
      />

      <div className="ytp-top-gradient">
        <span className="ytp-top-title">{title}</span>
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
              <span>-10s</span>
            </div>
          )}
          {bezel.type === "fwd" && (
            <div className="ytp-seek-badge">
              <RotateCw size={26} />
              <span>+10s</span>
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
            <div className="ytp-hover-time" style={{ left: `${hoverX}px` }}>
              {formatTime(hoverTime)}
            </div>
          )}
          <div className="ytp-progress-track">
            <div className="ytp-progress-buffered" style={{ width: `${bufferedPct}%` }} />
            <div className="ytp-progress-played" style={{ width: `${progressPct}%` }} />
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
            <div className="ytp-settings-anchor">
              <button
                className={`ytp-btn ytp-gear ${settingsOpen ? "open" : ""}`}
                onClick={() => setSettingsOpen((o) => !o)}
                title="Settings"
              >
                <Settings size={19} />
              </button>

              {settingsOpen && (
                <div className="ytp-settings-menu">
                  <div className="ytp-menu-header">Playback Speed</div>
                  <div className="ytp-speed-grid">
                    {speeds.map((s) => (
                      <button
                        key={s}
                        className={`ytp-speed-item ${playbackRate === s ? "active" : ""}`}
                        onClick={() => {
                          setPlaybackRate(s);
                          setSettingsOpen(false);
                        }}
                      >
                        {playbackRate === s && <Check size={13} />}
                        {s === 1 ? "Normal" : `${s}x`}
                      </button>
                    ))}
                  </div>
                  <div className="ytp-menu-divider" />
                  <button
                    className="ytp-menu-toggle"
                    onClick={() => setLoop((l) => !l)}
                  >
                    <span>Loop Video</span>
                    <span className={`ytp-switch ${loop ? "on" : ""}`} />
                  </button>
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
    </div>
  );
}