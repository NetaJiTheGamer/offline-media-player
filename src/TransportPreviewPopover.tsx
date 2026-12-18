import { cloneElement, useCallback, useEffect, useRef, useState } from "react";
import type { FocusEvent, MouseEvent, ReactElement } from "react";
import { createPortal } from "react-dom";
import { Film, Music } from "lucide-react";

export interface TransportPreviewItem {
  title: string;
  subtitle?: string;
  artworkUrl: string | null;
  kind: "video" | "audio";
}

interface TransportPreviewTriggerProps {
  preview: TransportPreviewItem | null | undefined;
  preferredSide?: "top" | "bottom";
  children: ReactElement<{
    onMouseEnter?: (e: MouseEvent) => void;
    onMouseLeave?: (e: MouseEvent) => void;
    onFocus?: (e: FocusEvent) => void;
    onBlur?: (e: FocusEvent) => void;
    onClick?: (e: MouseEvent) => void;
  }>;
}

export function TransportPreviewTrigger({
  preview,
  preferredSide = "top",
  children,
}: TransportPreviewTriggerProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ left: number; top: number; flipped: boolean } | null>(null);
  const triggerElRef = useRef<HTMLElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const openTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  const clearTimers = () => {
    if (openTimerRef.current) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const updatePosition = useCallback(() => {
    const el = triggerElRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cardW = cardRef.current?.offsetWidth || 220;
    const cardH = cardRef.current?.offsetHeight || 38;
    const margin = 8;

    let left = rect.left + rect.width / 2 - cardW / 2;
    left = Math.max(margin, Math.min(window.innerWidth - cardW - margin, left));

    let flipped = false;
    let top: number;
    if (preferredSide === "top") {
      top = rect.top - cardH - 8;
      if (top < margin) {
        top = rect.bottom + 8;
        flipped = true;
      }
    } else {
      top = rect.bottom + 8;
      if (top + cardH > window.innerHeight - margin) {
        top = rect.top - cardH - 8;
        flipped = true;
      }
    }
    top = Math.max(margin, Math.min(window.innerHeight - cardH - margin, top));
    setCoords({ left, top, flipped });
  }, [preferredSide]);

  useEffect(() => {
    if (!open || !preview) return;
    updatePosition();
    const raf = window.requestAnimationFrame(updatePosition);
    const onResize = () => updatePosition();
    window.addEventListener("resize", onResize);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
    };
  }, [open, preview, updatePosition]);

  useEffect(() => {
    if (!preview) {
      clearTimers();
      setOpen(false);
    }
    return () => clearTimers();
  }, [preview]);

  const scheduleOpen = (target: EventTarget | null, immediate = false) => {
    if (!preview) return;
    if (target instanceof HTMLElement) {
      triggerElRef.current = target;
    }
    clearTimers();
    if (immediate) {
      setOpen(true);
      window.requestAnimationFrame(updatePosition);
      return;
    }
    openTimerRef.current = window.setTimeout(() => {
      setOpen(true);
      window.requestAnimationFrame(updatePosition);
    }, 150);
  };

  const scheduleClose = () => {
    clearTimers();
    closeTimerRef.current = window.setTimeout(() => {
      setOpen(false);
    }, 90);
  };

  const enhancedChild = cloneElement(children, {
    onMouseEnter: (e: MouseEvent) => {
      children.props.onMouseEnter?.(e);
      scheduleOpen(e.currentTarget, false);
    },
    onMouseLeave: (e: MouseEvent) => {
      children.props.onMouseLeave?.(e);
      scheduleClose();
    },
    onFocus: (e: FocusEvent) => {
      children.props.onFocus?.(e);
      scheduleOpen(e.currentTarget, true);
    },
    onBlur: (e: FocusEvent) => {
      children.props.onBlur?.(e);
      scheduleClose();
    },
    onClick: (e: MouseEvent) => {
      clearTimers();
      setOpen(false);
      children.props.onClick?.(e);
    },
  });

  return (
    <>
      {enhancedChild}
      {open &&
        preview &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={cardRef}
            className={`tp-preview-popover ${coords?.flipped ? "flipped" : ""}`}
            style={
              coords
                ? { left: `${coords.left}px`, top: `${coords.top}px`, opacity: 1 }
                : { left: "-9999px", top: "-9999px", opacity: 0 }
            }
            onMouseEnter={() => {
              if (closeTimerRef.current) {
                window.clearTimeout(closeTimerRef.current);
                closeTimerRef.current = null;
              }
            }}
            onMouseLeave={scheduleClose}
            role="tooltip"
          >
            <div className="tp-preview-thumb">
              {preview.artworkUrl ? (
                <img src={preview.artworkUrl} alt="" />
              ) : preview.kind === "video" ? (
                <Film size={13} />
              ) : (
                <Music size={13} />
              )}
            </div>
            <div className="tp-preview-text">
              <span className="tp-preview-title">{preview.title}</span>
              {preview.subtitle && (
                <>
                  <span className="tp-preview-dot" aria-hidden="true">•</span>
                  <span className="tp-preview-sub">{preview.subtitle}</span>
                </>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
