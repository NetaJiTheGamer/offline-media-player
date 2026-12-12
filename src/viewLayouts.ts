export type ViewLayoutMode =
  | "list"
  | "details"
  | "tiles"
  | "content"
  | "small"
  | "medium"
  | "large"
  | "extra_large";

export const VIEW_LAYOUT_OPTIONS: {
  id: ViewLayoutMode;
  label: string;
  group: "layout" | "grid";
}[] = [
  { id: "list", label: "List", group: "layout" },
  { id: "details", label: "Details", group: "layout" },
  { id: "tiles", label: "Tiles", group: "layout" },
  { id: "content", label: "Content", group: "layout" },
  { id: "small", label: "Small Grid", group: "grid" },
  { id: "medium", label: "Medium Grid", group: "grid" },
  { id: "large", label: "Large Grid", group: "grid" },
  { id: "extra_large", label: "Extra Large Grid", group: "grid" },
];

const VALID_VIEWS = new Set<ViewLayoutMode>([
  "list",
  "details",
  "tiles",
  "content",
  "small",
  "medium",
  "large",
  "extra_large",
]);

export function normalizeViewLayout(
  raw: unknown,
  fallback: ViewLayoutMode
): ViewLayoutMode {
  if (raw === "thumbnail") return "large";
  if (raw === "simple") return "tiles";
  if (typeof raw === "string" && VALID_VIEWS.has(raw as ViewLayoutMode)) {
    return raw as ViewLayoutMode;
  }
  return fallback;
}

export function isCardGridLayout(view: ViewLayoutMode): boolean {
  return (
    view === "small" ||
    view === "medium" ||
    view === "large" ||
    view === "extra_large"
  );
}
