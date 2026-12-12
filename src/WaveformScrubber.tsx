import React, { useMemo, useRef, useState } from "react";
import { getFallbackWaveformPeaks } from "./audioAnalyzer";

interface WaveformScrubberProps {
  trackKey: string;
  currentTime: number;
  duration: number;
  peaks?: number[];
  onSeek: (nextTime: number) => void;
  onScrubStart?: () => void;
  onScrubEnd?: () => void;
  formatTime: (sec: number) => string;
}

export const WaveformScrubber: React.FC<WaveformScrubberProps> = ({
  trackKey,
  currentTime,
  duration,
  peaks,
  onSeek,
  onScrubStart,
  onScrubEnd,
  formatTime,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const lastSeekAtRef = useRef(0);
  const [hoverPct, setHoverPct] = useState<number | null>(null);
  const [dragTime, setDragTime] = useState<number | null>(null);

  const bars = useMemo(() => {
    if (peaks && peaks.length >= 16) return peaks;
    return getFallbackWaveformPeaks(trackKey, 64);
  }, [peaks, trackKey]);

  const effectiveTime = dragTime !== null ? dragTime : currentTime;
  const progressPct =
    duration > 0 ? Math.max(0, Math.min(100, (effectiveTime / duration) * 100)) : 0;

  const computeRatioFromClientX = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || duration <= 0) return;
    e.preventDefault();
    e.stopPropagation();

    const targetEl = e.currentTarget;
    try {
      targetEl.setPointerCapture?.(e.pointerId);
    } catch {
      /* ignore if capture unsupported */
    }

    onScrubStart?.();
    const firstRatio = computeRatioFromClientX(e.clientX);
    const firstTime = firstRatio * duration;
    let latestTime = firstTime;
    setDragTime(firstTime);
    setHoverPct(firstRatio * 100);
    lastSeekAtRef.current = performance.now();
    onSeek(firstTime);

    const onMove = (ev: PointerEvent) => {
      const r = computeRatioFromClientX(ev.clientX);
      const t = r * duration;
      latestTime = t;
      setDragTime(t);
      setHoverPct(r * 100);
      const now = performance.now();
      if (now - lastSeekAtRef.current >= 40) {
        lastSeekAtRef.current = now;
        onSeek(t);
      }
    };

    const finishDrag = (ev?: PointerEvent) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", finishDrag);
      window.removeEventListener("pointercancel", finishDrag);
      try {
        if (targetEl.hasPointerCapture?.(e.pointerId)) {
          targetEl.releasePointerCapture(e.pointerId);
        }
      } catch {
        /* ignore */
      }
      if (ev) {
        const finalRatio = computeRatioFromClientX(ev.clientX);
        latestTime = finalRatio * duration;
      }
      onSeek(latestTime);
      setDragTime(null);
      onScrubEnd?.();
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", finishDrag);
    window.addEventListener("pointercancel", finishDrag);
  };

  return (
    <div
      ref={trackRef}
      draggable={false}
      onDragStart={(e) => e.preventDefault()}
      className={`waveform-scrubber ${dragTime !== null ? "dragging" : ""}`}
      role="slider"
      aria-label="Audio waveform seekbar"
      aria-valuemin={0}
      aria-valuemax={Math.round(duration || 0)}
      aria-valuenow={Math.round(effectiveTime || 0)}
      onPointerDown={handlePointerDown}
      onPointerMove={(e) => {
        if (duration <= 0 || dragTime !== null) return;
        setHoverPct(computeRatioFromClientX(e.clientX) * 100);
      }}
      onPointerLeave={() => {
        if (dragTime === null) setHoverPct(null);
      }}
    >
      {hoverPct !== null && duration > 0 && (
        <div className="waveform-hover-tip" style={{ left: `${hoverPct}%` }}>
          {formatTime((hoverPct / 100) * duration)}
        </div>
      )}
      <div className="waveform-bars">
        {bars.map((amp, idx) => {
          const barPct = ((idx + 0.5) / bars.length) * 100;
          const played = barPct <= progressPct;
          const hovered = hoverPct !== null && !played && barPct <= hoverPct;
          return (
            <span
              key={idx}
              className={`waveform-bar ${played ? "played" : hovered ? "hovered" : ""}`}
              style={{ height: `${Math.round(Math.max(14, Math.min(100, amp * 100)))}%` }}
            />
          );
        })}
      </div>
      {duration > 0 && (
        <div className="waveform-playhead" style={{ left: `${progressPct}%` }} />
      )}
    </div>
  );
};
