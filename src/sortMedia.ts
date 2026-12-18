import { ViewLayoutMode } from "./viewLayouts";

export type ExplorerSortField =
  | "default"
  | "name"
  | "type"
  | "size"
  | "date"
  | "tags"
  | "title"
  | "artist"
  | "album"
  | "duration"
  | "play_count";
export type ExplorerSortDir = "asc" | "desc";

export interface ExplorerSortState {
  field: ExplorerSortField;
  dir: ExplorerSortDir;
}

export const VIEW_DENSITY_ORDER: ViewLayoutMode[] = [
  "list",
  "details",
  "tiles",
  "content",
  "small",
  "medium",
  "large",
  "extra_large",
];

export function stepViewDensity(
  current: ViewLayoutMode,
  deltaY: number
): ViewLayoutMode {
  const idx = VIEW_DENSITY_ORDER.indexOf(current);
  const safeIdx = idx >= 0 ? idx : 4;
  // Scroll up (negative deltaY) zooms in -> larger cards; scroll down zooms out -> denser list rows
  const step = deltaY < 0 ? 1 : -1;
  const nextIdx = Math.max(0, Math.min(VIEW_DENSITY_ORDER.length - 1, safeIdx + step));
  return VIEW_DENSITY_ORDER[nextIdx];
}

export function cycleSortColumn(
  current: ExplorerSortState,
  column: Exclude<ExplorerSortField, "default">
): ExplorerSortState {
  if (current.field !== column) {
    return { field: column, dir: "asc" };
  }
  if (current.dir === "asc") {
    return { field: column, dir: "desc" };
  }
  return { field: "default", dir: "asc" };
}

export interface SortableMediaLike {
  path: string;
  name: string;
  ext: string;
  size_mb: number;
  added_at?: number;
}

export function sortMediaList<T extends SortableMediaLike>(
  items: T[],
  sort: ExplorerSortState,
  opts?: {
    firstSeenAt?: Record<string, number>;
    durations?: Record<string, number>;
    itemTags?: Record<string, string[]>;
    folderNames?: Record<string, string>;
    titles?: Record<string, string>;
    artists?: Record<string, string>;
    albums?: Record<string, string>;
    playCounts?: Record<string, number>;
  }
): T[] {
  if (sort.field === "default" || items.length < 2) return items;
  const factor = sort.dir === "asc" ? 1 : -1;
  const firstSeenAt = opts?.firstSeenAt || {};
  const durations = opts?.durations || {};
  const itemTags = opts?.itemTags || {};
  const titles = opts?.titles || {};
  const artists = opts?.artists || {};
  const albums = opts?.albums || {};
  const playCounts = opts?.playCounts || {};

  return [...items].sort((a, b) => {
    if (sort.field === "name") {
      return (
        a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }) * factor
      );
    }
    if (sort.field === "title") {
      const ta = titles[a.path] || a.name;
      const tb = titles[b.path] || b.name;
      return ta.localeCompare(tb, undefined, { numeric: true, sensitivity: "base" }) * factor;
    }
    if (sort.field === "artist") {
      const aa = artists[a.path] || "";
      const ab = artists[b.path] || "";
      if (aa && !ab) return -1;
      if (!aa && ab) return 1;
      const cmp = aa.localeCompare(ab, undefined, { numeric: true, sensitivity: "base" });
      if (cmp !== 0) return cmp * factor;
      return (titles[a.path] || a.name).localeCompare(titles[b.path] || b.name, undefined, { numeric: true, sensitivity: "base" });
    }
    if (sort.field === "album") {
      const aa = albums[a.path] || "";
      const ab = albums[b.path] || "";
      if (aa && !ab) return -1;
      if (!aa && ab) return 1;
      const cmp = aa.localeCompare(ab, undefined, { numeric: true, sensitivity: "base" });
      if (cmp !== 0) return cmp * factor;
      return (titles[a.path] || a.name).localeCompare(titles[b.path] || b.name, undefined, { numeric: true, sensitivity: "base" });
    }
    if (sort.field === "duration") {
      const da = durations[a.path] || 0;
      const db = durations[b.path] || 0;
      if (da !== db) return (da - db) * factor;
      return (titles[a.path] || a.name).localeCompare(titles[b.path] || b.name, undefined, { numeric: true, sensitivity: "base" });
    }
    if (sort.field === "play_count") {
      const pa = playCounts[a.path] || 0;
      const pb = playCounts[b.path] || 0;
      if (pa !== pb) return (pa - pb) * factor;
      return (titles[a.path] || a.name).localeCompare(titles[b.path] || b.name, undefined, { numeric: true, sensitivity: "base" });
    }
    if (sort.field === "type") {
      const extCmp = a.ext.localeCompare(b.ext, undefined, { sensitivity: "base" });
      if (extCmp !== 0) return extCmp * factor;
      return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
    }
    if (sort.field === "size") {
      const da = durations[a.path];
      const db = durations[b.path];
      if (typeof da === "number" && typeof db === "number" && da !== db) {
        return (da - db) * factor;
      }
      if (a.size_mb !== b.size_mb) return (a.size_mb - b.size_mb) * factor;
      return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
    }
    if (sort.field === "date") {
      const ta = a.added_at || firstSeenAt[a.path] || 0;
      const tb = b.added_at || firstSeenAt[b.path] || 0;
      if (ta !== tb) return (ta - tb) * factor;
      return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
    }
    if (sort.field === "tags") {
      const ta = (itemTags[a.path] || []).join(", ");
      const tb = (itemTags[b.path] || []).join(", ");
      const cmp = ta.localeCompare(tb, undefined, { sensitivity: "base" });
      if (cmp !== 0) return cmp * factor;
      return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
    }
    return 0;
  });
}

export interface SortableFolderLike {
  id: string;
  name: string;
  videos: { length: number };
}

export function sortFolderList<T extends SortableFolderLike>(
  folders: T[],
  sort: ExplorerSortState,
  opts?: {
    itemTags?: Record<string, string[]>;
  }
): T[] {
  if (sort.field === "default" || folders.length < 2) return folders;
  const factor = sort.dir === "asc" ? 1 : -1;
  const itemTags = opts?.itemTags || {};
  return [...folders].sort((a, b) => {
    if (sort.field === "size") {
      if (a.videos.length !== b.videos.length) {
        return (a.videos.length - b.videos.length) * factor;
      }
    }
    if (sort.field === "tags") {
      const ta = (itemTags[a.id] || []).join(", ");
      const tb = (itemTags[b.id] || []).join(", ");
      const cmp = ta.localeCompare(tb, undefined, { sensitivity: "base" });
      if (cmp !== 0) return cmp * factor;
    }
    return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }) * factor;
  });
}
