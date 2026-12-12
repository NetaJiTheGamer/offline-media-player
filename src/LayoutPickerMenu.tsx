import { useState, useRef, useEffect } from "react";
import {
  List,
  Table2,
  LayoutList,
  AlignJustify,
  Grid3x3,
  LayoutGrid,
  Grid2x2,
  Maximize2,
  ChevronDown,
  Check,
} from "lucide-react";
import { ViewLayoutMode, VIEW_LAYOUT_OPTIONS } from "./viewLayouts";

export function renderViewLayoutIcon(mode: ViewLayoutMode, size = 14) {
  switch (mode) {
    case "list":
      return <List size={size} />;
    case "details":
      return <Table2 size={size} />;
    case "tiles":
      return <LayoutList size={size} />;
    case "content":
      return <AlignJustify size={size} />;
    case "small":
      return <Grid3x3 size={size} />;
    case "medium":
      return <LayoutGrid size={size} />;
    case "large":
      return <Grid2x2 size={size} />;
    case "extra_large":
      return <Maximize2 size={size} />;
  }
}

interface LayoutPickerMenuProps {
  label?: string;
  value: ViewLayoutMode;
  onChange: (next: ViewLayoutMode) => void;
  title?: string;
  compact?: boolean;
  alignRight?: boolean;
}

export function LayoutPickerMenu({
  label,
  value,
  onChange,
  title,
  compact = false,
  alignRight = false,
}: LayoutPickerMenuProps) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (anchorRef.current && !anchorRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const currentOpt = VIEW_LAYOUT_OPTIONS.find((o) => o.id === value) || VIEW_LAYOUT_OPTIONS[6];

  return (
    <div ref={anchorRef} className="layout-picker-anchor">
      <button
        type="button"
        className={`layout-picker-trigger ${open ? "open" : ""} ${compact ? "compact" : ""}`}
        onClick={() => setOpen((o) => !o)}
        title={title}
      >
        {label && <span className="layout-picker-prefix">{label}</span>}
        <span className="layout-picker-current-icon">{renderViewLayoutIcon(value, 14)}</span>
        <span className="layout-picker-current-label">{currentOpt.label}</span>
        <ChevronDown size={13} className="layout-picker-caret" />
      </button>
      {open && (
        <div className={`layout-picker-menu ${alignRight ? "align-right" : ""}`}>
          {VIEW_LAYOUT_OPTIONS.map((opt) => {
            const active = opt.id === value;
            return (
              <button
                key={opt.id}
                type="button"
                className={`layout-picker-item ${active ? "active" : ""}`}
                onClick={() => {
                  onChange(opt.id);
                  setOpen(false);
                }}
              >
                <span className="layout-picker-item-icon">{renderViewLayoutIcon(opt.id, 14)}</span>
                <span className="layout-picker-item-label">{opt.label}</span>
                {active && <Check size={13} className="layout-picker-check" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
