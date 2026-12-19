import { useEffect, useRef } from "react";

export interface MediaSessionOptions {
  active: boolean;
  title: string;
  artist: string;
  album?: string;
  artworkUrl?: string | null;
  playbackState: "playing" | "paused" | "none";
  duration?: number;
  position?: number;
  playbackRate?: number;
  seekStepSeconds?: number;
  canGoPrev: boolean;
  canGoNext: boolean;
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeekTo: (time: number) => void;
  onSeekBy: (delta: number) => void;
}

function resolveFallbackLogoUrl(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return new URL("/VMP_LOGO.png", window.location.href).href;
  } catch {
    return null;
  }
}

function setHandlerSafe(
  action: MediaSessionAction,
  handler: MediaSessionActionHandler | null,
) {
  if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
  try {
    navigator.mediaSession.setActionHandler(action, handler);
  } catch {
    // Action not supported by the current WebView/browser build
  }
}

export function useMediaSession(options: MediaSessionOptions) {
  const handlersRef = useRef(options);
  handlersRef.current = options;

  const {
    active,
    title,
    artist,
    album,
    artworkUrl,
    playbackState,
    duration,
    position,
    playbackRate,
    canGoPrev,
    canGoNext,
  } = options;

  // Sync MediaMetadata (title, artist, album, thumbnail/artwork)
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;

    try {
      if (!active || !title) {
        navigator.mediaSession.metadata = null;
        return;
      }

      const artwork: MediaImage[] = [];
      if (artworkUrl) {
        artwork.push({ src: artworkUrl });
      }
      const fallbackLogo = resolveFallbackLogoUrl();
      if (fallbackLogo && fallbackLogo !== artworkUrl) {
        artwork.push({ src: fallbackLogo, sizes: "512x512", type: "image/png" });
      }

      navigator.mediaSession.metadata = new MediaMetadata({
        title,
        artist: artist || "VMP - Viper Media Player",
        album: album || "VMP - Viper Media Player",
        artwork,
      });
    } catch {
      // Ignore WebView2 MediaMetadata errors cleanly
    }
  }, [active, title, artist, album, artworkUrl]);

  // Sync playback state (playing / paused / none)
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    try {
      navigator.mediaSession.playbackState = active ? playbackState : "none";
    } catch {
      // Ignore unsupported playbackState updates
    }
  }, [active, playbackState]);

  // Sync timeline position & duration with SMTC
  useEffect(() => {
    if (
      typeof navigator === "undefined" ||
      !("mediaSession" in navigator) ||
      typeof navigator.mediaSession.setPositionState !== "function"
    ) {
      return;
    }
    if (!active) {
      try {
        navigator.mediaSession.setPositionState();
      } catch {
        // Ignore if clearing position state is unsupported
      }
      return;
    }

    const dur = duration ?? 0;
    const rate = playbackRate ?? 1;
    const pos = Math.max(0, Math.min(dur, position ?? 0));
    if (!Number.isFinite(dur) || dur <= 0 || !Number.isFinite(rate) || rate <= 0) {
      return;
    }

    try {
      navigator.mediaSession.setPositionState({
        duration: dur,
        playbackRate: rate,
        position: pos,
      });
    } catch {
      // Ignore invalid position state transients during track switches
    }
  }, [active, playbackState, duration, position, playbackRate]);

  // Register SMTC / hardware media key / Bluetooth AVRCP action handlers
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;

    if (!active) {
      const allActions: MediaSessionAction[] = [
        "play",
        "pause",
        "stop",
        "previoustrack",
        "nexttrack",
        "seekbackward",
        "seekforward",
        "seekto",
      ];
      allActions.forEach((act) => setHandlerSafe(act, null));
      return;
    }

    setHandlerSafe("play", () => handlersRef.current.onPlay());
    setHandlerSafe("pause", () => handlersRef.current.onPause());
    setHandlerSafe("stop", () => handlersRef.current.onStop());
    setHandlerSafe("previoustrack", canGoPrev ? () => handlersRef.current.onPrev() : null);
    setHandlerSafe("nexttrack", canGoNext ? () => handlersRef.current.onNext() : null);
    setHandlerSafe("seekbackward", (details) => {
      const step = details.seekOffset ?? handlersRef.current.seekStepSeconds ?? 10;
      handlersRef.current.onSeekBy(-step);
    });
    setHandlerSafe("seekforward", (details) => {
      const step = details.seekOffset ?? handlersRef.current.seekStepSeconds ?? 10;
      handlersRef.current.onSeekBy(step);
    });
    setHandlerSafe("seekto", (details) => {
      if (typeof details.seekTime === "number" && Number.isFinite(details.seekTime)) {
        handlersRef.current.onSeekTo(details.seekTime);
      }
    });

    return () => {
      const allActions: MediaSessionAction[] = [
        "play",
        "pause",
        "stop",
        "previoustrack",
        "nexttrack",
        "seekbackward",
        "seekforward",
        "seekto",
      ];
      allActions.forEach((act) => setHandlerSafe(act, null));
    };
  }, [active, canGoPrev, canGoNext]);
}
