export interface EpisodeKey {
  seriesKey: string;
  season: number;
  episode: number;
  label: string;
}

const naturalCollator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
});

export function compareNaturalNames(a: string, b: string): number {
  const c = naturalCollator.compare(a, b);
  return c !== 0 ? c : a.localeCompare(b);
}

export function getParentDir(filePath: string): string {
  const normalized = filePath.replace(/\//g, "\\").trim();
  const idx = normalized.lastIndexOf("\\");
  return idx > 0 ? normalized.slice(0, idx).toLowerCase() : "";
}

function normalizeSeriesPrefix(raw: string): string {
  return raw
    .replace(/[._-]+/g, " ")
    .replace(/[\[\]()]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function parseEpisodeKey(fileName: string): EpisodeKey | null {
  const dot = fileName.lastIndexOf(".");
  const stem = dot > 0 ? fileName.slice(0, dot) : fileName;

  // S01E02, S1E2, S01.E02, S01 E02, S01-E02, S01x02
  const sxxeyy = stem.match(/(?:^|[\s._\-\[(])s(\d{1,3})\s*[.\-_x]?\s*e(\d{1,4})(?=$|[\s._\-\])])/i);
  if (sxxeyy && sxxeyy.index !== undefined) {
    const season = Number(sxxeyy[1]);
    const episode = Number(sxxeyy[2]);
    return {
      seriesKey: normalizeSeriesPrefix(stem.slice(0, sxxeyy.index)),
      season,
      episode,
      label: `S${String(season).padStart(2, "0")}E${String(episode).padStart(2, "0")}`,
    };
  }

  // 1x02, 02x12
  const nxx = stem.match(/(?:^|[\s._\-\[(])(\d{1,2})x(\d{1,4})(?=$|[\s._\-\])])/i);
  if (nxx && nxx.index !== undefined) {
    const season = Number(nxx[1]);
    const episode = Number(nxx[2]);
    return {
      seriesKey: normalizeSeriesPrefix(stem.slice(0, nxx.index)),
      season,
      episode,
      label: `${season}x${String(episode).padStart(2, "0")}`,
    };
  }

  // Episode 2 / Ep 02 / Ep.02 / Part 1 / Pt. 2 / Chapter 3 / Vol 2 / Disc 1
  const namedNum = stem.match(
    /(?:^|[\s._\-\[(])(episode|ep|part|pt|chapter|chap|vol|disc)\.?\s*(\d{1,4})(?=$|[\s._\-\])])/i
  );
  if (namedNum && namedNum.index !== undefined) {
    const rawKind = namedNum[1].toLowerCase();
    const episode = Number(namedNum[2]);
    const kindLabel =
      rawKind === "episode" || rawKind === "ep"
        ? "Ep"
        : rawKind === "part" || rawKind === "pt"
        ? "Part"
        : rawKind === "chapter" || rawKind === "chap"
        ? "Ch"
        : rawKind === "vol"
        ? "Vol"
        : "Disc";
    return {
      seriesKey: normalizeSeriesPrefix(stem.slice(0, namedNum.index)),
      season: 1,
      episode,
      label: `${kindLabel} ${episode}`,
    };
  }

  // Standalone E02 / E12
  const eOnly = stem.match(/(?:^|[\s._\-\[(])e(\d{1,4})(?=$|[\s._\-\])])/i);
  if (eOnly && eOnly.index !== undefined) {
    const episode = Number(eOnly[1]);
    return {
      seriesKey: normalizeSeriesPrefix(stem.slice(0, eOnly.index)),
      season: 1,
      episode,
      label: `E${String(episode).padStart(2, "0")}`,
    };
  }

  return null;
}

export function sortSequentialEpisodes<T extends { name: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const ka = parseEpisodeKey(a.name);
    const kb = parseEpisodeKey(b.name);
    if (ka && kb) {
      const prefixCmp = compareNaturalNames(ka.seriesKey, kb.seriesKey);
      if (prefixCmp !== 0) return prefixCmp;
      if (ka.season !== kb.season) return ka.season - kb.season;
      if (ka.episode !== kb.episode) return ka.episode - kb.episode;
    }
    return compareNaturalNames(a.name, b.name);
  });
}

export function buildSequentialVideoQueue<T extends { path: string; name: string; folder: string; kind: "video" | "audio" | "other" }>(params: {
  activeVideo: T | null;
  visibleVideos: T[];
  allFiles: T[];
  playlists: { id: string; trackPaths: string[] }[];
  musicFilter: string;
  hasFolderOrFilterScope: boolean;
  sequentialEnabled: boolean;
}): T[] {
  const {
    activeVideo,
    visibleVideos,
    allFiles,
    playlists,
    musicFilter,
    hasFolderOrFilterScope,
    sequentialEnabled,
  } = params;

  if (!activeVideo) {
    return sequentialEnabled ? sortSequentialEpisodes(visibleVideos) : visibleVideos;
  }

  let pool: T[] = [];

  // 1. If playing from an active custom playlist in Playlist view
  if (musicFilter.startsWith("PL:")) {
    const pl = playlists.find((p) => p.id === musicFilter.slice(3));
    if (pl && pl.trackPaths.includes(activeVideo.path)) {
      const byPath = new Map(allFiles.map((f) => [f.path, f]));
      pool = pl.trackPaths.map((p) => byPath.get(p)).filter((f): f is T => Boolean(f));
    }
  }

  // 2. Otherwise check the currently visible video list / folder scope
  if (pool.length === 0 && visibleVideos.some((v) => v.path === activeVideo.path)) {
    if (!hasFolderOrFilterScope) {
      const activeDir = getParentDir(activeVideo.path);
      const sameDir = visibleVideos.filter((v) => getParentDir(v.path) === activeDir);
      pool = sameDir.length >= 2 ? sameDir : visibleVideos;
    } else {
      pool = visibleVideos;
    }
  }

  // 3. Fallback when launched outside current visible list (e.g. playlists, Recent Watch)
  if (pool.length === 0) {
    const matchingPl = playlists.find((p) => p.trackPaths.includes(activeVideo.path));
    if (matchingPl) {
      const byPath = new Map(allFiles.map((f) => [f.path, f]));
      pool = matchingPl.trackPaths.map((p) => byPath.get(p)).filter((f): f is T => Boolean(f));
    }
  }

  if (pool.length === 0) {
    const activeDir = getParentDir(activeVideo.path);
    const sameDir = allFiles.filter((f) => f.kind === "video" && getParentDir(f.path) === activeDir);
    pool = sameDir.some((f) => f.path === activeVideo.path) ? sameDir : [activeVideo];
  }

  return sequentialEnabled ? sortSequentialEpisodes(pool) : pool;
}
