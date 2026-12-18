import { useState, useRef, useEffect } from "react";
import {
  ArrowDown,
  ArrowDownAZ,
  ArrowUp,
  ArrowUpDown,
  Calendar,
  Check,
  ChevronDown,
  FileType2,
  HardDrive,
  Tag,
} from "lucide-react";
import { ExplorerSortField, ExplorerSortState } from "./sortMedia";

export const SORT_FIELD_OPTIONS: {
  id: ExplorerSortField;
  label: string;
}[] = [
    { id: "default", label: "Default" },
    { id: "name", label: "Name" },
    { id: "type", label: "Type / Format" },
    { id: "size", label: "Size / Duration" },
    { id: "date", label: "Date Added" },
    { id: "tags", label: "Tags" },
  ];

export function renderSortFieldIcon(field: ExplorerSortField, size = 13) {
  switch (field) {
    case "name":
      return <ArrowDownAZ size={size} />;
    case "type":
      return <FileType2 size={size} />;
    case "size":
      return <HardDrive size={size} />;
    case "date":
      return <Calendar size={size} />;
    case "tags":
      return <Tag size={size} />;
    default:
      return <ArrowUpDown size={size} />;
  }
}

interface SortPickerMenuProps {
  value: ExplorerSortState;
  onChange: (next: ExplorerSortState) => void;
  title?: string;
  alignRight?: boolean;
}

export function SortPickerMenu({
  value,
  onChange,
  title = "Sort current view",
  alignRight = false,
}: SortPickerMenuProps) {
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

  const currentOpt =
    SORT_FIELD_OPTIONS.find((o) => o.id === value.field) || SORT_FIELD_OPTIONS[0];

  return (
    <div ref={anchorRef} className="layout-picker-anchor sort-picker-anchor">
      <div className="sort-picker-pill">
        <button
          type="button"
          className={`layout-picker-trigger ${open ? "open" : ""}`}
          onClick={() => setOpen((o) => !o)}
          title={title}
        >
          <span className="layout-picker-prefix">Sort</span>
          <span className="layout-picker-current-icon">
            {renderSortFieldIcon(value.field, 13)}
          </span>
          <span className="layout-picker-current-label">{currentOpt.label}</span>
          <ChevronDown size={13} className="layout-picker-caret" />
        </button>
        {value.field !== "default" && (
          <button
            type="button"
            className="sort-dir-btn"
            onClick={(e) => {
              e.stopPropagation();
              onChange({ ...value, dir: value.dir === "asc" ? "desc" : "asc" });
            }}
            title={value.dir === "asc" ? "Ascending (Click to flip)" : "Descending (Click to flip)"}
          >
            {value.dir === "asc" ? <ArrowUp size={12} /> : <ArrowDown size={12} />}
          </button>
        )}
      </div>
      {open && (
        <div className={`layout-picker-menu ${alignRight ? "align-right" : ""}`}>
          {SORT_FIELD_OPTIONS.map((opt) => {
            const active = opt.id === value.field;
            return (
              <button
                key={opt.id}
                type="button"
                className={`layout-picker-item ${active ? "active" : ""}`}
                onClick={() => {
                  onChange({
                    field: opt.id,
                    dir:
                      opt.id === "default"
                        ? "asc"
                        : active
                          ? value.dir === "asc"
                            ? "desc"
                            : "asc"
                          : opt.id === "date" || opt.id === "size"
                            ? "desc"
                            : "asc",
                  });
                  setOpen(false);
                }}
              >
                <span className="layout-picker-item-icon">
                  {renderSortFieldIcon(opt.id, 14)}
                </span>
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
