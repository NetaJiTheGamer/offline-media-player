import React, { useEffect, useRef } from "react";

export type AudioVisualizerStyle =
  | "spectrum_bars"
  | "mirror_wave"
  | "radial_ring"
  | "oscilloscope"
  | "aurora_ribbon"
  | "particle_field"
  | "dual_vu"
  | "off";

export const AUDIO_VISUALIZER_OPTIONS: {
  id: AudioVisualizerStyle;
  label: string;
  desc: string;
}[] = [
  { id: "spectrum_bars", label: "Spectrum Bars", desc: "Logarithmic EQ columns with falling peak caps" },
  { id: "mirror_wave", label: "Mirrored Wave", desc: "Symmetric center-out glowing frequency bars" },
  { id: "radial_ring", label: "Radial Pulse", desc: "360° circular ring reacting to beats and vocals" },
  { id: "oscilloscope", label: "Oscilloscope", desc: "Real-time analog waveform signal trace" },
  { id: "aurora_ribbon", label: "Aurora Ribbons", desc: "Layered smooth gradient harmonic ribbons" },
  { id: "particle_field", label: "Beat Particles", desc: "Floating glow particles driven by bass & highs" },
  { id: "dual_vu", label: "LED Peak Matrix", desc: "Segmented studio dB LED blocks & peak hold" },
  { id: "off", label: "Off", desc: "Hide real-time music visualizers" },
];

interface AudioVisualizerProps {
  styleId: AudioVisualizerStyle;
  analyserNode: AnalyserNode | null;
  isPlaying: boolean;
  intensity?: number; // 50..200 (%)
  accentRgb?: string; // e.g. "29, 185, 84"
  demoAnimate?: boolean; // gentle demo motion when previewing paused inside Settings
  height?: number;
  className?: string;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  band: number;
}

export const AudioVisualizer: React.FC<AudioVisualizerProps> = ({
  styleId,
  analyserNode,
  isPlaying,
  intensity = 100,
  accentRgb,
  demoAnimate = false,
  height = 116,
  className = "",
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const peakHoldRef = useRef<Float32Array>(new Float32Array(64));
  const particlesRef = useRef<Particle[] | null>(null);

  useEffect(() => {
    if (styleId === "off") return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    let rafId = 0;
    const fftLen = analyserNode ? analyserNode.frequencyBinCount : 1024;
    const freqBins = new Uint8Array(new ArrayBuffer(fftLen));
    const timeBins = new Uint8Array(new ArrayBuffer(analyserNode ? analyserNode.fftSize : 2048));

    if (!particlesRef.current) {
      particlesRef.current = Array.from({ length: 42 }, (_, i) => ({
        x: (i * 0.6180339887) % 1,
        y: (i * 0.3819660113) % 1,
        vx: ((i % 2 === 0 ? 1 : -1) * (0.0005 + (i % 5) * 0.00025)),
        vy: -0.0012 - (i % 4) * 0.00045,
        size: 2 + (i % 4) * 1.1,
        band: i % 32,
      }));
    }

    const draw = (nowMs: number) => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(200, Math.floor(rect.width));
      const h = Math.max(64, Math.floor(rect.height));
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);

      const cs = getComputedStyle(document.documentElement);
      const themeSp = cs.getPropertyValue("--sp-green").trim() || "#1db954";
      const mutedCol = cs.getPropertyValue("--muted").trim() || "#aaaaaa";
      const textCol = cs.getPropertyValue("--text-primary").trim() || cs.getPropertyValue("--text").trim() || "#f1f1f1";
      const surfaceAltCol = cs.getPropertyValue("--surface-alt").trim() || "rgba(255, 255, 255, 0.08)";
      const gainScale = Math.max(0.4, Math.min(2.2, intensity / 100));

      const hasLiveSignal = Boolean(analyserNode && isPlaying);
      if (hasLiveSignal && analyserNode) {
        analyserNode.getByteFrequencyData(freqBins);
        analyserNode.getByteTimeDomainData(timeBins);
      }

      // Compute normalized 48 log frequency bands (0..1)
      const bandCount = 48;
      const sampleRate = analyserNode?.context.sampleRate || 48000;
      const nyquist = sampleRate / 2;
      const logMin = Math.log10(35);
      const logMax = Math.log10(16000);
      const bands = new Float32Array(bandCount);

      for (let i = 0; i < bandCount; i++) {
        let v = 0;
        if (hasLiveSignal) {
          const f0 = Math.pow(10, logMin + (i / bandCount) * (logMax - logMin));
          const f1 = Math.pow(10, logMin + ((i + 1) / bandCount) * (logMax - logMin));
          const b0 = Math.max(0, Math.floor((f0 / nyquist) * fftLen));
          const b1 = Math.min(fftLen - 1, Math.max(b0, Math.ceil((f1 / nyquist) * fftLen)));
          let sum = 0;
          for (let b = b0; b <= b1; b++) sum += freqBins[b];
          v = (sum / Math.max(1, b1 - b0 + 1) / 255) * gainScale;
        } else if (demoAnimate) {
          const t = nowMs / 1000;
          const wave1 = Math.sin(t * 2.6 + i * 0.28) * 0.5 + 0.5;
          const wave2 = Math.cos(t * 1.4 - i * 0.14) * 0.5 + 0.5;
          const roll = Math.max(0.25, 1 - i / (bandCount * 1.25));
          v = (0.14 + wave1 * wave2 * 0.62 * roll) * gainScale * 0.85;
        } else {
          v = 0.04;
        }
        bands[i] = Math.max(0.02, Math.min(1, v));
      }

      let bassEnergy = 0;
      for (let i = 0; i < 8; i++) bassEnergy += bands[i];
      bassEnergy /= 8;

      ctx.clearRect(0, 0, w, h);

      const accentFill = (alpha: number) =>
        accentRgb ? `rgba(${accentRgb}, ${alpha})` : themeSp;

      if (styleId === "spectrum_bars") {
        const gap = 3;
        const barW = Math.max(2, (w - gap * (bandCount - 1)) / bandCount);
        const peaks = peakHoldRef.current;

        for (let i = 0; i < bandCount; i++) {
          const val = bands[i];
          if (val > peaks[i]) peaks[i] = val;
          else peaks[i] = Math.max(val, peaks[i] - 0.015);

          const x = i * (barW + gap);
          const bh = Math.max(2, val * (h - 10));
          const y = h - bh;

          const grad = ctx.createLinearGradient(0, h, 0, Math.max(0, y));
          grad.addColorStop(0, accentRgb ? `rgba(${accentRgb}, 0.55)` : themeSp);
          grad.addColorStop(1, accentRgb ? `rgb(${accentRgb})` : themeSp);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.roundRect(x, y, barW, bh, 2);
          ctx.fill();

          const py = h - Math.max(4, peaks[i] * (h - 10)) - 2;
          ctx.fillStyle = textCol;
          ctx.globalAlpha = 0.78;
          ctx.fillRect(x, py, barW, 2);
          ctx.globalAlpha = 1;
        }
      } else if (styleId === "mirror_wave") {
        const gap = 3;
        const barW = Math.max(2, (w - gap * (bandCount - 1)) / bandCount);
        const cy = h / 2;
        for (let i = 0; i < bandCount; i++) {
          const val = bands[i];
          const halfH = Math.max(2, val * (cy - 6));
          const x = i * (barW + gap);
          ctx.fillStyle = accentRgb ? `rgba(${accentRgb}, ${0.45 + val * 0.5})` : themeSp;
          ctx.globalAlpha = accentRgb ? 1 : 0.45 + val * 0.55;
          ctx.beginPath();
          ctx.roundRect(x, cy - halfH, barW, halfH * 2, 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      } else if (styleId === "radial_ring") {
        const cx = w / 2;
        const cy = h / 2;
        const baseR = Math.min(w, h) * (0.24 + bassEnergy * 0.06);
        const maxSpike = Math.min(w, h) * 0.24;

        ctx.beginPath();
        ctx.arc(cx, cy, baseR, 0, Math.PI * 2);
        ctx.strokeStyle = accentFill(0.45);
        ctx.lineWidth = 2;
        ctx.stroke();

        const radialCount = 48;
        for (let i = 0; i < radialCount; i++) {
          const ang = (i / radialCount) * Math.PI * 2 - Math.PI / 2;
          const val = bands[i % bandCount];
          const r0 = baseR + 3;
          const r1 = r0 + val * maxSpike;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
          ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
          ctx.strokeStyle = accentRgb ? `rgb(${accentRgb})` : themeSp;
          ctx.globalAlpha = 0.45 + val * 0.55;
          ctx.lineWidth = 2.4;
          ctx.lineCap = "round";
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      } else if (styleId === "oscilloscope") {
        const cy = h / 2;
        const step = Math.max(1, Math.floor(timeBins.length / 180));
        ctx.beginPath();
        let px = 0;
        const sliceCount = Math.floor(timeBins.length / step);
        for (let i = 0; i < sliceCount; i++) {
          let sample = 0;
          if (hasLiveSignal) {
            sample = ((timeBins[i * step] - 128) / 128) * gainScale;
          } else if (demoAnimate) {
            const t = nowMs / 1000;
            const u = i / sliceCount;
            sample =
              (Math.sin(u * Math.PI * 8 + t * 5.2) * 0.45 +
                Math.sin(u * Math.PI * 19 - t * 3.1) * 0.22) *
              gainScale *
              0.75;
          }
          const y = cy + Math.max(-0.95, Math.min(0.95, sample)) * (cy - 8);
          if (i === 0) ctx.moveTo(0, y);
          else ctx.lineTo(px, y);
          px = ((i + 1) / sliceCount) * w;
        }
        ctx.strokeStyle = accentRgb ? `rgb(${accentRgb})` : themeSp;
        ctx.lineWidth = 2.2;
        ctx.shadowBlur = 10;
        ctx.shadowColor = accentRgb ? `rgb(${accentRgb})` : themeSp;
        ctx.stroke();
        ctx.shadowBlur = 0;
      } else if (styleId === "aurora_ribbon") {
        [0, 1, 2].forEach((layer) => {
          ctx.beginPath();
          ctx.moveTo(0, h);
          const pts = 24;
          for (let i = 0; i <= pts; i++) {
            const bi = Math.min(bandCount - 1, Math.floor((i / pts) * bandCount * 0.8) + layer * 3);
            const val = bands[bi];
            const x = (i / pts) * w;
            const y = h - 6 - val * (h - 14) * (1 - layer * 0.22);
            if (i === 0) ctx.lineTo(x, y);
            else {
              const prevX = ((i - 1) / pts) * w;
              const midX = (prevX + x) / 2;
              ctx.quadraticCurveTo(midX, y, x, y);
            }
          }
          ctx.lineTo(w, h);
          ctx.closePath();
          ctx.fillStyle = accentFill(0.18 + (2 - layer) * 0.14);
          ctx.globalAlpha = accentRgb ? 1 : 0.14 + (2 - layer) * 0.14;
          ctx.fill();
          ctx.strokeStyle = accentRgb ? `rgb(${accentRgb})` : themeSp;
          ctx.globalAlpha = 0.55;
          ctx.lineWidth = 1.4;
          ctx.stroke();
        });
        ctx.globalAlpha = 1;
      } else if (styleId === "particle_field") {
        const particles = particlesRef.current || [];
        particles.forEach((p) => {
          const bVal = bands[p.band % bandCount];
          const speedBoost = hasLiveSignal || demoAnimate ? 0.6 + bVal * 2.4 : 0.15;
          p.x = (p.x + p.vx * speedBoost + 1) % 1;
          p.y = (p.y + p.vy * speedBoost + 1) % 1;

          const px = p.x * w;
          const py = p.y * h;
          const r = p.size * (0.75 + bVal * 1.35);
          ctx.beginPath();
          ctx.arc(px, py, r, 0, Math.PI * 2);
          ctx.fillStyle = accentRgb ? `rgb(${accentRgb})` : themeSp;
          ctx.globalAlpha = 0.25 + bVal * 0.7;
          ctx.fill();
        });
        ctx.globalAlpha = 1;
      } else if (styleId === "dual_vu") {
        const cols = 28;
        const rows = 10;
        const colGap = 4;
        const rowGap = 2;
        const colW = Math.max(3, (w - colGap * (cols - 1)) / cols);
        const segH = Math.max(2, (h - 6 - rowGap * (rows - 1)) / rows);

        for (let c = 0; c < cols; c++) {
          const val = bands[Math.floor((c / cols) * bandCount)];
          const litRows = Math.round(val * rows);
          const x = c * (colW + colGap);
          for (let r = 0; r < rows; r++) {
            const y = h - 3 - (r + 1) * segH - r * rowGap;
            const isLit = r < litRows;
            if (!isLit) {
              ctx.fillStyle = surfaceAltCol;
            } else if (r >= rows - 2) {
              ctx.fillStyle = "#ff3b5c";
            } else if (r >= rows - 4) {
              ctx.fillStyle = "#facc15";
            } else {
              ctx.fillStyle = accentRgb ? `rgb(${accentRgb})` : themeSp;
            }
            ctx.beginPath();
            ctx.roundRect(x, y, colW, segH, 1.5);
            ctx.fill();
          }
        }
      }

      if (!hasLiveSignal && !demoAnimate) {
        ctx.fillStyle = mutedCol;
        ctx.font = '600 10.5px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.textAlign = "right";
        ctx.fillText("Paused", w - 8, h - 6);
      }

      ctx.restore();
      if (hasLiveSignal || demoAnimate) {
        rafId = requestAnimationFrame(draw);
      }
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [styleId, analyserNode, isPlaying, intensity, accentRgb, demoAnimate]);

  if (styleId === "off") return null;

  return (
    <div className={`audio-visualizer-box ${className}`} style={{ height: `${height}px` }}>
      <canvas ref={canvasRef} className="audio-visualizer-canvas" />
    </div>
  );
};
