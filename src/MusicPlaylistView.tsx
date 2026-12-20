import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, DragEvent, MouseEvent as ReactMouseEvent } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  Clock,
  Disc,
  Edit3,
  FolderPlus,
  Heart,
  Image as ImageIcon,
  ListFilter,
  ListMusic,
  MoreHorizontal,
  MoreVertical,
  Music,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Search,
  Shuffle,
  Trash2,
  User,
  X,
} from "lucide-react";
import { extractDominantCoverColors, ExtractedCoverColors } from "./coverColor";
import { ExplorerSortField, ExplorerSortState } from "./sortMedia";

export interface PlaylistTrackItem {
  path: string;
  name: string;
  folder: string;
  ext: string;
  kind: "video" | "audio" | "other";
  size_mb: number;
  added_at?: number;
}

export interface PlaylistAudioMeta {
  title: string | null;
  artist: string | null;
  album: string | null;
  cover_path: string | null;
}

export interface MusicPlaylistRecord {
  id: string;
  name: string;
  description?: string;
  coverPath?: string | null;
  addedAtMap?: Record<string, number>;
  createdAt?: number;
  trackPaths: string[];
  folderId?: string | null;
}

interface MusicPlaylistViewProps {
  musicFilter: string;
  playlists: MusicPlaylistRecord[];
  currentPlaylist: MusicPlaylistRecord | null;
  allMusicLibrary: PlaylistTrackItem[];
  tracks: PlaylistTrackItem[];
  audioMetaMap: Record<string, PlaylistAudioMeta>;
  thumbnails: Record<string, string>;
  durationsMap: Record<string, number>;
  firstSeenAt: Record<string, number>;
  playCounts: Record<string, number>;
  activeTrack: PlaylistTrackItem | null;
  isPlaying: boolean;
  shuffle: boolean;
  starredIds: string[];
  likedPaths: string[];
  selectedTrackPaths: string[];
  focusedTrackPath: string | null;
  multiSelectMode: boolean;
  playlistSearchQuery: string;
  musicSort: ExplorerSortState;
  isPlaylistFav: boolean;
  playContextMatches: boolean;
  getCoverSrc: (coverPath: string | null | undefined, mediaPath: string) => string | null;
  toLocalFileSrc: (path: string) => string;
  formatTime: (sec: number) => string;
  onSelectCollection: (filter: string) => void;
  onCreatePlaylist: (initialTrackPaths?: string[]) => void;
  onPlayPlaylistFromStart: () => void;
  onTogglePlayPause: () => void;
  onToggleShuffle: () => void;
  onShufflePlaylist: () => void;
  onTogglePlaylistFav: () => void;
  onSearchQueryChange: (q: string) => void;
  onChangeSort: (next: ExplorerSortState) => void;
  onPlayTrack: (track: PlaylistTrackItem) => void;
  onSelectTrack: (track: PlaylistTrackItem, e: ReactMouseEvent) => void;
  onTrackContextMenu: (track: PlaylistTrackItem, e: ReactMouseEvent) => void;
  onToggleTrackFav: (track: PlaylistTrackItem) => void;
  onRemoveTrackFromPlaylist: (playlistId: string, trackPath: string) => void;
  onAddTracksToPlaylist: (playlistId: string, trackPaths: string[]) => void;
  onAddLocalFiles: () => void;
  onUpdatePlaylistDetails: (
    playlistId: string,
    patch: { name?: string; description?: string; coverPath?: string | null }
  ) => void;
  onPickPlaylistArtwork: () => Promise<string | null>;
  onDeletePlaylist: (playlist: MusicPlaylistRecord) => void;
  onReorderPlaylistTracks: (fromPath: string, toPath: string, pos: "before" | "after") => void;
  onMiddleClickTrack: (track: PlaylistTrackItem) => void;
  showTouchMoreAction?: boolean;
  onTrackMoreActions?: (track: PlaylistTrackItem) => void;
  emptyLibraryHint?: string;
}

const SORT_OPTIONS: { id: ExplorerSortField; label: string }[] = [
  { id: "default", label: "Custom order" },
  { id: "title", label: "Title" },
  { id: "artist", label: "Artist" },
  { id: "album", label: "Album" },
  { id: "date", label: "Date added" },
  { id: "duration", label: "Duration" },
  { id: "play_count", label: "Play count" },
];

function formatCombinedDuration(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  if (s <= 0) return "";
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs} hr ${mins} min`;
  }
  if (mins > 0) {
    return `${mins} min ${secs} sec`;
  }
  return `${secs} sec`;
}

function formatRelativeDateAdded(rawTimestamp?: number): string {
  if (!rawTimestamp || !Number.isFinite(rawTimestamp) || rawTimestamp <= 0) return "—";
  const ms = rawTimestamp < 1e12 ? rawTimestamp * 1000 : rawTimestamp;
  const now = Date.now();
  const diffSec = Math.max(0, Math.floor((now - ms) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} min ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} hr${diffHr === 1 ? "" : "s"} ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return `${diffDays} days ago`;
  const diffWeeks = Math.floor(diffDays / 7);
  if (diffWeeks < 5) return `${diffWeeks} week${diffWeeks === 1 ? "" : "s"} ago`;
  try {
    return new Date(ms).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return "—";
  }
}

export function MusicPlaylistView({
  musicFilter,
  playlists,
  currentPlaylist,
  allMusicLibrary,
  tracks,
  audioMetaMap,
  thumbnails,
  durationsMap,
  firstSeenAt,
  playCounts,
  activeTrack,
  isPlaying,
  shuffle,
  starredIds,
  likedPaths,
  selectedTrackPaths,
  focusedTrackPath,
  multiSelectMode,
  playlistSearchQuery,
  musicSort,
  isPlaylistFav,
  playContextMatches,
  getCoverSrc,
  toLocalFileSrc,
  formatTime,
  onSelectCollection,
  onCreatePlaylist,
  onPlayPlaylistFromStart,
  onTogglePlayPause,
  onToggleShuffle,
  onShufflePlaylist,
  onTogglePlaylistFav,
  onSearchQueryChange,
  onChangeSort,
  onPlayTrack,
  onSelectTrack,
  onTrackContextMenu,
  onToggleTrackFav,
  onRemoveTrackFromPlaylist,
  onAddTracksToPlaylist,
  onAddLocalFiles,
  onUpdatePlaylistDetails,
  onPickPlaylistArtwork,
  onDeletePlaylist,
  onReorderPlaylistTracks,
  onMiddleClickTrack,
  showTouchMoreAction = false,
  onTrackMoreActions,
  emptyLibraryHint = "Import local music folders or audio files from your device to get started.",
}: MusicPlaylistViewProps) {
  const [searchOpen, setSearchOpen] = useState(Boolean(playlistSearchQuery));
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [heroColors, setHeroColors] = useState<ExtractedCoverColors | null>(null);

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addModalQuery, setAddModalQuery] = useState("");
  const [addModalPicked, setAddModalPicked] = useState<string[]>([]);

  const [detailsModalOpen, setDetailsModalOpen] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [draftDesc, setDraftDesc] = useState("");
  const [draftCoverPath, setDraftCoverPath] = useState<string | null>(null);

  const [draggedPath, setDraggedPath] = useState<string | null>(null);
  const [dragOverRow, setDragOverRow] = useState<{ path: string; pos: "before" | "after" } | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const sortMenuRef = useRef<HTMLDivElement | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const switcherRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const closePopovers = (e: MouseEvent) => {
      const target = e.target as Node;
      if (sortMenuRef.current && !sortMenuRef.current.contains(target)) setSortMenuOpen(false);
      if (moreMenuRef.current && !moreMenuRef.current.contains(target)) setMoreMenuOpen(false);
      if (switcherRef.current && !switcherRef.current.contains(target)) setSwitcherOpen(false);
    };
    window.addEventListener("mousedown", closePopovers);
    return () => window.removeEventListener("mousedown", closePopovers);
  }, []);

  const isUserPlaylist = Boolean(currentPlaylist);
  const canReorder =
    musicSort.field === "default" &&
    (isUserPlaylist || musicFilter === "ALL") &&
    !playlistSearchQuery.trim();

  const headerInfo = useMemo(() => {
    if (currentPlaylist) {
      return {
        typeLabel: "LOCAL PLAYLIST",
        title: currentPlaylist.name,
        description: currentPlaylist.description?.trim() || "",
        ownerLabel: "Local Library",
      };
    }
    if (musicFilter === "LIKED") {
      return {
        typeLabel: "FAVORITES",
        title: "Favorite Songs",
        description: "Tracks you starred or liked across your local library.",
        ownerLabel: "Local Library",
      };
    }
    if (musicFilter === "SMART:MOST_PLAYED") {
      return {
        typeLabel: "MOST PLAYED",
        title: "Most Played",
        description: "Automatically ordered by your local play counts.",
        ownerLabel: "Local Library",
      };
    }
    if (musicFilter === "SMART:RECENT_PLAYED") {
      return {
        typeLabel: "RECENTLY PLAYED",
        title: "Recently Played",
        description: "Tracks you listened to most recently.",
        ownerLabel: "Local Library",
      };
    }
    if (musicFilter === "SMART:RECENT_ADDED") {
      return {
        typeLabel: "RECENTLY ADDED",
        title: "Recently Added",
        description: "Newest audio tracks indexed in your local folders.",
        ownerLabel: "Local Library",
      };
    }
    if (musicFilter.startsWith("ARTIST:")) {
      return {
        typeLabel: "ARTIST",
        title: musicFilter.slice(7),
        description: "",
        ownerLabel: "Local Artist Collection",
      };
    }
    if (musicFilter.startsWith("ALBUM:")) {
      return {
        typeLabel: "ALBUM",
        title: musicFilter.slice(6),
        description: "",
        ownerLabel: "Local Album Collection",
      };
    }
    if (musicFilter.startsWith("DIR:")) {
      const folderName = musicFilter.slice(4).split(/[\\/]/).filter(Boolean).pop() || "Folder";
      return {
        typeLabel: "LOCAL FOLDER",
        title: folderName,
        description: musicFilter.slice(4),
        ownerLabel: "Local Library",
      };
    }
    return {
      typeLabel: "LOCAL LIBRARY",
      title: musicFilter === "ALL" || !musicFilter ? "All Local Music" : musicFilter,
      description: "",
      ownerLabel: "Local Library",
    };
  }, [currentPlaylist, musicFilter]);

  // Artwork resolution: custom local artwork -> auto 2x2 collage -> single cover -> fallback icon
  const artworkUrls = useMemo(() => {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const t of tracks) {
      const coverPath = audioMetaMap[t.path]?.cover_path;
      const src = coverPath
        ? getCoverSrc(coverPath, t.path)
        : t.kind === "video"
          ? thumbnails[t.path] || null
          : null;
      if (src && !seen.has(src)) {
        seen.add(src);
        out.push(src);
        if (out.length >= 4) break;
      }
    }
    return out;
  }, [tracks, audioMetaMap, thumbnails, getCoverSrc]);

  const customCoverUrl = currentPlaylist?.coverPath
    ? toLocalFileSrc(currentPlaylist.coverPath)
    : null;
  const heroPrimaryArtworkUrl = customCoverUrl || artworkUrls[0] || null;

  useEffect(() => {
    let cancelled = false;
    if (!heroPrimaryArtworkUrl) {
      setHeroColors(null);
      return;
    }
    extractDominantCoverColors(heroPrimaryArtworkUrl)
      .then((res) => {
        if (!cancelled) setHeroColors(res);
      })
      .catch(() => {
        if (!cancelled) setHeroColors(null);
      });
    return () => {
      cancelled = true;
    };
  }, [heroPrimaryArtworkUrl]);

  const totalDurationSec = useMemo(
    () => tracks.reduce((acc, t) => acc + (durationsMap[t.path] || 0), 0),
    [tracks, durationsMap]
  );
  const formattedTotalDuration = formatCombinedDuration(totalDurationSec);

  const artistList = useMemo(() => {
    const set = new Set<string>();
    allMusicLibrary.forEach((t) => {
      const a = audioMetaMap[t.path]?.artist?.trim();
      if (a) set.add(a);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [allMusicLibrary, audioMetaMap]);

  const albumList = useMemo(() => {
    const set = new Set<string>();
    allMusicLibrary.forEach((t) => {
      const a = audioMetaMap[t.path]?.album?.trim();
      if (a) set.add(a);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [allMusicLibrary, audioMetaMap]);

  const currentSortLabel =
    SORT_OPTIONS.find((o) => o.id === musicSort.field)?.label || "Custom order";

  const isCollectionPlayingNow = useMemo(() => {
    if (!isPlaying || !activeTrack) return false;
    return playContextMatches || tracks.some((t) => t.path === activeTrack.path);
  }, [isPlaying, activeTrack, playContextMatches, tracks]);

  const heroRgb = heroColors ? "38, 38, 38" : "24, 24, 24";
  const heroStyle = {
    "--pl-hero-rgb": heroRgb,
  } as CSSProperties;

  const openDetailsModal = () => {
    if (!currentPlaylist) return;
    setDraftName(currentPlaylist.name);
    setDraftDesc(currentPlaylist.description || "");
    setDraftCoverPath(currentPlaylist.coverPath ?? null);
    setDetailsModalOpen(true);
  };

  const openAddTracksModal = () => {
    setAddModalQuery("");
    setAddModalPicked([]);
    setAddModalOpen(true);
  };

  const existingPathSet = useMemo(
    () => new Set(currentPlaylist?.trackPaths || []),
    [currentPlaylist]
  );

  const filteredAddCandidates = useMemo(() => {
    const q = addModalQuery.trim().toLowerCase();
    return allMusicLibrary.filter((item) => {
      if (!q) return true;
      const meta = audioMetaMap[item.path];
      const hay = `${item.name} ${meta?.title || ""} ${meta?.artist || ""} ${meta?.album || ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [allMusicLibrary, audioMetaMap, addModalQuery]);

  const handleTrackDrop = (e: DragEvent<HTMLDivElement>, targetPath: string) => {
    if (!canReorder || !draggedPath || draggedPath === targetPath) return;
    e.preventDefault();
    const pos = dragOverRow?.path === targetPath ? dragOverRow.pos : "before";
    setDraggedPath(null);
    setDragOverRow(null);
    onReorderPlaylistTracks(draggedPath, targetPath, pos);
  };

  return (
    <div className="music-pl-page" style={heroStyle}>
      {/* 1. Large Playlist Hero / Header */}
      <header className="music-pl-hero">
        <div className="music-pl-backdrop" aria-hidden="true">
          {heroPrimaryArtworkUrl && (
            <img src={heroPrimaryArtworkUrl} alt="" className="music-pl-backdrop-img" />
          )}
          <div className="music-pl-backdrop-wash" />
        </div>

        <div className="music-pl-hero-content">
          <div className="music-pl-cover-box">
            {customCoverUrl ? (
              <img src={customCoverUrl} alt={headerInfo.title} className="music-pl-cover-img" />
            ) : artworkUrls.length >= 4 ? (
              <div className="music-pl-collage" aria-label={headerInfo.title}>
                {artworkUrls.slice(0, 4).map((url, idx) => (
                  <img key={`${url}_${idx}`} src={url} alt="" className="music-pl-collage-tile" />
                ))}
              </div>
            ) : artworkUrls.length >= 1 ? (
              <img src={artworkUrls[0]} alt={headerInfo.title} className="music-pl-cover-img" />
            ) : (
              <div className="music-pl-cover-fallback">
                {musicFilter === "LIKED" ? (
                  <Heart size={64} />
                ) : musicFilter === "SMART:MOST_PLAYED" ? (
                  <Disc size={64} />
                ) : (
                  <Music size={64} />
                )}
              </div>
            )}

            {isUserPlaylist && (
              <button
                type="button"
                className="music-pl-cover-edit"
                title="Choose playlist artwork"
                onClick={async () => {
                  const picked = await onPickPlaylistArtwork();
                  if (picked && currentPlaylist) {
                    onUpdatePlaylistDetails(currentPlaylist.id, { coverPath: picked });
                  }
                }}
              >
                <ImageIcon size={20} />
                <span>Choose photo</span>
              </button>
            )}
          </div>

          <div className="music-pl-info">
            <div className="music-pl-type-wrap" ref={switcherRef}>
              <button
                type="button"
                className="music-pl-type-btn"
                onClick={() => setSwitcherOpen((o) => !o)}
                title="Switch playlist or music collection"
              >
                <span>{headerInfo.typeLabel}</span>
                <ChevronDown size={13} />
              </button>

              {switcherOpen && (
                <div className="music-pl-type-menu" role="menu">
                  <div className="cmd-dropdown-title">Library Collections</div>
                  {[
                    { id: "ALL", label: "All Local Music" },
                    { id: "LIKED", label: "Favorites" },
                    { id: "SMART:MOST_PLAYED", label: "Most Played" },
                    { id: "SMART:RECENT_PLAYED", label: "Recently Played" },
                    { id: "SMART:RECENT_ADDED", label: "Recently Added" },
                  ].map((col) => (
                    <button
                      key={col.id}
                      type="button"
                      className={`cmd-dropdown-item ${musicFilter === col.id ? "active" : ""}`}
                      onClick={() => {
                        onSelectCollection(col.id);
                        setSwitcherOpen(false);
                      }}
                    >
                      <span>{col.label}</span>
                      {musicFilter === col.id && <Check size={13} />}
                    </button>
                  ))}

                  <div className="cmd-dropdown-sep" />
                  <div className="cmd-dropdown-title">Local Playlists</div>
                  {playlists.map((pl) => (
                    <button
                      key={pl.id}
                      type="button"
                      className={`cmd-dropdown-item ${musicFilter === `PL:${pl.id}` ? "active" : ""}`}
                      onClick={() => {
                        onSelectCollection(`PL:${pl.id}`);
                        setSwitcherOpen(false);
                      }}
                    >
                      <span className="truncate-text">{pl.name}</span>
                      {musicFilter === `PL:${pl.id}` && <Check size={13} />}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="cmd-dropdown-item accent-item"
                    onClick={() => {
                      setSwitcherOpen(false);
                      onCreatePlaylist();
                    }}
                  >
                    <span>+ New Playlist</span>
                    <Plus size={13} />
                  </button>

                  {albumList.length > 0 && (
                    <>
                      <div className="cmd-dropdown-sep" />
                      <div className="cmd-dropdown-title">Albums</div>
                      {albumList.slice(0, 12).map((alb) => (
                        <button
                          key={alb}
                          type="button"
                          className={`cmd-dropdown-item ${musicFilter === `ALBUM:${alb}` ? "active" : ""}`}
                          onClick={() => {
                            onSelectCollection(`ALBUM:${alb}`);
                            setSwitcherOpen(false);
                          }}
                        >
                          <span className="truncate-text">
                            <Disc size={12} style={{ marginRight: 6, verticalAlign: "-1px" }} />
                            {alb}
                          </span>
                          {musicFilter === `ALBUM:${alb}` && <Check size={13} />}
                        </button>
                      ))}
                    </>
                  )}

                  {artistList.length > 0 && (
                    <>
                      <div className="cmd-dropdown-sep" />
                      <div className="cmd-dropdown-title">Artists</div>
                      {artistList.slice(0, 12).map((art) => (
                        <button
                          key={art}
                          type="button"
                          className={`cmd-dropdown-item ${musicFilter === `ARTIST:${art}` ? "active" : ""}`}
                          onClick={() => {
                            onSelectCollection(`ARTIST:${art}`);
                            setSwitcherOpen(false);
                          }}
                        >
                          <span className="truncate-text">
                            <User size={12} style={{ marginRight: 6, verticalAlign: "-1px" }} />
                            {art}
                          </span>
                          {musicFilter === `ARTIST:${art}` && <Check size={13} />}
                        </button>
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>

            <h1 className="music-pl-title" title={headerInfo.title}>
              {headerInfo.title}
            </h1>

            {headerInfo.description && (
              <p className="music-pl-desc">{headerInfo.description}</p>
            )}

            <div className="music-pl-meta">
              <span className="music-pl-owner-badge">
                <span className="music-pl-owner-dot">
                  <Music size={11} />
                </span>
                <strong>{headerInfo.ownerLabel}</strong>
              </span>
              <span aria-hidden="true">•</span>
              <span>
                {tracks.length} {tracks.length === 1 ? "song" : "songs"}
                {formattedTotalDuration ? `, ${formattedTotalDuration}` : ""}
              </span>
            </div>
          </div>
        </div>
      </header>

      <div className="music-pl-body">
        {/* 2. Playlist Action Toolbar */}
        <div className="music-pl-toolbar">
          <div className="music-pl-toolbar-left">
            <button
              type="button"
              className="music-pl-play-btn"
              disabled={tracks.length === 0}
              onClick={() => {
                if (isCollectionPlayingNow) {
                  onTogglePlayPause();
                } else {
                  onPlayPlaylistFromStart();
                }
              }}
              title={isCollectionPlayingNow ? "Pause" : "Play playlist"}
              aria-label={isCollectionPlayingNow ? "Pause playlist" : "Play playlist"}
            >
              {isCollectionPlayingNow ? (
                <Pause size={22} fill="currentColor" strokeWidth={1.8} />
              ) : (
                <Play size={22} fill="currentColor" strokeWidth={1.8} />
              )}
            </button>

            <button
              type="button"
              className={`music-pl-icon-btn ${shuffle ? "active" : ""}`}
              onClick={onToggleShuffle}
              title={shuffle ? "Disable Shuffle" : "Enable Shuffle"}
              aria-label="Toggle shuffle"
              aria-pressed={shuffle}
            >
              <Shuffle size={20} strokeWidth={1.85} />
            </button>

            <button
              type="button"
              className={`music-pl-icon-btn ${isPlaylistFav ? "active" : ""}`}
              onClick={onTogglePlaylistFav}
              title={isPlaylistFav ? "Remove collection from Favorites" : "Add collection to Favorites"}
              aria-label="Favorite playlist"
              aria-pressed={isPlaylistFav}
            >
              <Heart size={20} strokeWidth={1.85} fill={isPlaylistFav ? "currentColor" : "none"} />
            </button>

            <div className="music-pl-more-anchor" ref={moreMenuRef}>
              <button
                type="button"
                className="music-pl-icon-btn"
                onClick={() => setMoreMenuOpen((o) => !o)}
                title="More playlist options"
                aria-label="More options"
              >
                <MoreHorizontal size={21} />
              </button>

              {moreMenuOpen && (
                <div className="cmd-dropdown-menu music-pl-more-menu" role="menu">
                  <button
                    type="button"
                    className="cmd-dropdown-item"
                    disabled={tracks.length === 0}
                    onClick={() => {
                      onPlayPlaylistFromStart();
                      setMoreMenuOpen(false);
                    }}
                  >
                    <span>Play playlist</span>
                    <Play size={13} />
                  </button>
                  <button
                    type="button"
                    className="cmd-dropdown-item"
                    disabled={tracks.length === 0}
                    onClick={() => {
                      onShufflePlaylist();
                      setMoreMenuOpen(false);
                    }}
                  >
                    <span>Shuffle playlist</span>
                    <Shuffle size={13} />
                  </button>
                  <div className="cmd-dropdown-sep" />
                  <button
                    type="button"
                    className="cmd-dropdown-item"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      openAddTracksModal();
                    }}
                  >
                    <span>Add tracks</span>
                    <Plus size={13} />
                  </button>
                  <button
                    type="button"
                    className="cmd-dropdown-item"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      onCreatePlaylist();
                    }}
                  >
                    <span>Create new playlist</span>
                    <ListMusic size={13} />
                  </button>
                  {currentPlaylist && (
                    <>
                      <div className="cmd-dropdown-sep" />
                      <button
                        type="button"
                        className="cmd-dropdown-item"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          openDetailsModal();
                        }}
                      >
                        <span>Rename / Edit details</span>
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        className="cmd-dropdown-item"
                        onClick={async () => {
                          setMoreMenuOpen(false);
                          const picked = await onPickPlaylistArtwork();
                          if (picked) {
                            onUpdatePlaylistDetails(currentPlaylist.id, { coverPath: picked });
                          }
                        }}
                      >
                        <span>Change playlist artwork</span>
                        <ImageIcon size={13} />
                      </button>
                      {selectedTrackPaths.length > 0 && (
                        <button
                          type="button"
                          className="cmd-dropdown-item danger-item"
                          onClick={() => {
                            selectedTrackPaths.forEach((tp) =>
                              onRemoveTrackFromPlaylist(currentPlaylist.id, tp)
                            );
                            setMoreMenuOpen(false);
                          }}
                        >
                          <span>Remove selected tracks ({selectedTrackPaths.length})</span>
                          <Trash2 size={13} />
                        </button>
                      )}
                      <div className="cmd-dropdown-sep" />
                      <button
                        type="button"
                        className="cmd-dropdown-item danger-item"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          onDeletePlaylist(currentPlaylist);
                        }}
                      >
                        <span>Delete playlist</span>
                        <Trash2 size={13} />
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="music-pl-toolbar-right">
            {(searchOpen || playlistSearchQuery) && (
              <div className="music-pl-search-wrap">
                <input
                  ref={searchInputRef}
                  type="text"
                  className="music-pl-search-input"
                  placeholder="Search in playlist..."
                  value={playlistSearchQuery}
                  onChange={(e) => onSearchQueryChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      if (playlistSearchQuery) onSearchQueryChange("");
                      else setSearchOpen(false);
                    }
                  }}
                />
                {playlistSearchQuery && (
                  <button
                    type="button"
                    className="music-pl-search-clear"
                    onClick={() => onSearchQueryChange("")}
                    title="Clear playlist search"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              className={`music-pl-icon-btn ${searchOpen || playlistSearchQuery ? "active" : ""}`}
              onClick={() => {
                setSearchOpen((prev) => {
                  const next = !prev;
                  if (next) {
                    window.setTimeout(() => searchInputRef.current?.focus(), 0);
                  } else {
                    onSearchQueryChange("");
                  }
                  return next;
                });
              }}
              title="Search in playlist"
              aria-label="Search in playlist"
            >
              <Search size={17} />
            </button>

            <div className="music-pl-sort-anchor" ref={sortMenuRef}>
              <button
                type="button"
                className="music-pl-sort-btn"
                onClick={() => setSortMenuOpen((o) => !o)}
                title="Sort playlist tracks"
              >
                <span>{currentSortLabel}</span>
                <ListFilter size={16} />
              </button>

              {sortMenuOpen && (
                <div className="cmd-dropdown-menu music-pl-sort-menu" role="menu">
                  <div className="cmd-dropdown-title">Sort by</div>
                  {SORT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`cmd-dropdown-item ${musicSort.field === opt.id ? "active" : ""}`}
                      onClick={() => {
                        const nextDir =
                          musicSort.field === opt.id
                            ? musicSort.dir === "asc"
                              ? "desc"
                              : "asc"
                            : opt.id === "date" || opt.id === "play_count"
                              ? "desc"
                              : "asc";
                        onChangeSort({ field: opt.id, dir: nextDir });
                        setSortMenuOpen(false);
                      }}
                    >
                      <span>{opt.label}</span>
                      {musicSort.field === opt.id &&
                        (opt.id === "default" ? (
                          <Check size={13} />
                        ) : musicSort.dir === "asc" ? (
                          <ArrowUp size={13} />
                        ) : (
                          <ArrowDown size={13} />
                        ))}
                    </button>
                  ))}
                  {musicSort.field !== "default" && (
                    <>
                      <div className="cmd-dropdown-sep" />
                      <button
                        type="button"
                        className="cmd-dropdown-item"
                        onClick={() => {
                          onChangeSort({
                            field: musicSort.field,
                            dir: musicSort.dir === "asc" ? "desc" : "asc",
                          });
                          setSortMenuOpen(false);
                        }}
                      >
                        <span>{musicSort.dir === "asc" ? "Ascending (A-Z / Low-High)" : "Descending (Z-A / High-Low)"}</span>
                        {musicSort.dir === "asc" ? <ArrowUp size={13} /> : <ArrowDown size={13} />}
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 3. Add & Edit Playlist Controls */}
        <div className="music-pl-edit-row">
          <button
            type="button"
            className="music-pl-pill-btn"
            onClick={openAddTracksModal}
            title={
              currentPlaylist
                ? `Add local music tracks to "${currentPlaylist.name}"`
                : "Add local music files or add tracks to a playlist"
            }
          >
            <Plus size={15} />
            <span>Add</span>
          </button>

          <button
            type="button"
            className="music-pl-pill-btn"
            disabled={!isUserPlaylist}
            onClick={openDetailsModal}
            title={
              isUserPlaylist
                ? "Edit playlist name, description, and artwork"
                : "Built-in automatic collection details cannot be edited"
            }
          >
            <Pencil size={14} />
            <span>Name &amp; details</span>
          </button>
        </div>

        {/* 4. Music Track List / Playlist Table */}
        {tracks.length === 0 ? (
          <div className="music-pl-empty">
            <Music size={40} className="empty-icon" />
            <h3>
              {playlistSearchQuery.trim()
                ? "No Matching Tracks"
                : isUserPlaylist
                  ? `"${currentPlaylist?.name}" Has No Tracks Yet`
                  : "No Music in This Collection"}
            </h3>
            <p>
              {playlistSearchQuery.trim()
                ? "Try clearing your playlist search query."
                : isUserPlaylist
                  ? "Click + Add to choose songs from your local library or import audio files."
                  : emptyLibraryHint}
            </p>
            <div className="empty-actions">
              {playlistSearchQuery.trim() ? (
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => onSearchQueryChange("")}
                >
                  Clear Search
                </button>
              ) : (
                <button type="button" className="primary-cta" onClick={openAddTracksModal}>
                  <Plus size={15} /> Add Tracks
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="music-pl-table" role="table" aria-label="Playlist tracks">
            <div className="music-pl-thead" role="row">
              <div className="music-pl-th num" role="columnheader">#</div>
              <div className="music-pl-th title" role="columnheader">Title</div>
              <div className="music-pl-th album" role="columnheader">Album</div>
              <div className="music-pl-th added" role="columnheader">Date added</div>
              <div className="music-pl-th dur" role="columnheader" title="Duration">
                <Clock size={14} />
              </div>
            </div>

            <div className="music-pl-tbody">
              {tracks.map((track, idx) => {
                const meta = audioMetaMap[track.path];
                const title = meta?.title?.trim() || track.name;
                const artist = meta?.artist?.trim() || "";
                const album = meta?.album?.trim() || "—";
                const artSrc = meta?.cover_path
                  ? getCoverSrc(meta.cover_path, track.path)
                  : track.kind === "video"
                    ? thumbnails[track.path] || null
                    : null;
                const dur = durationsMap[track.path] || 0;
                const addedTs =
                  currentPlaylist?.addedAtMap?.[track.path] ||
                  firstSeenAt[track.path] ||
                  track.added_at;
                const dateAddedLabel = formatRelativeDateAdded(addedTs);
                const isActive = activeTrack?.path === track.path;
                const isSelected = selectedTrackPaths.includes(track.path);
                const isFocused = focusedTrackPath === track.path;
                const isFav = starredIds.includes(track.path) || likedPaths.includes(track.path);
                const dropPos = dragOverRow?.path === track.path ? dragOverRow.pos : null;

                return (
                  <div
                    key={track.path}
                    role="row"
                    data-explorer-key={`trk:${track.path}`}
                    className={`music-pl-row ${isActive ? "playing" : ""} ${isSelected ? "selected" : ""} ${isFocused ? "focused" : ""} ${dropPos ? `drop-${dropPos}` : ""}`}
                    draggable={canReorder && !multiSelectMode}
                    onDragStart={(e) => {
                      if (!canReorder) return;
                      setDraggedPath(track.path);
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", track.path);
                    }}
                    onDragOver={(e) => {
                      if (!canReorder || !draggedPath || draggedPath === track.path) return;
                      e.preventDefault();
                      const rect = e.currentTarget.getBoundingClientRect();
                      const pos: "before" | "after" =
                        e.clientY - rect.top > rect.height / 2 ? "after" : "before";
                      setDragOverRow({ path: track.path, pos });
                    }}
                    onDragLeave={() => {
                      if (dragOverRow?.path === track.path) setDragOverRow(null);
                    }}
                    onDrop={(e) => handleTrackDrop(e, track.path)}
                    onDragEnd={() => {
                      setDraggedPath(null);
                      setDragOverRow(null);
                    }}
                    onClick={(e) => {
                      if (multiSelectMode || e.ctrlKey || e.metaKey || e.shiftKey) {
                        onSelectTrack(track, e);
                      } else {
                        onPlayTrack(track);
                      }
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      onTrackContextMenu(track, e);
                    }}
                    onMouseDown={(e) => {
                      if (e.button === 1) {
                        e.preventDefault();
                        e.stopPropagation();
                        onMiddleClickTrack(track);
                      }
                    }}
                  >
                    <div className="music-pl-cell num" role="cell">
                      {isActive && isPlaying ? (
                        <span className="music-pl-eq-bars" aria-label="Playing">
                          <i />
                          <i />
                          <i />
                        </span>
                      ) : (
                        <span className={`music-pl-idx ${isActive ? "active" : ""}`}>
                          {idx + 1}
                        </span>
                      )}
                    </div>

                    <div className="music-pl-cell title" role="cell">
                      <div className="music-pl-row-art">
                        {artSrc ? (
                          <img
                            src={artSrc}
                            alt=""
                            onError={(e) => {
                              e.currentTarget.style.display = "none";
                            }}
                          />
                        ) : (
                          <Music size={15} />
                        )}
                      </div>
                      <div className="music-pl-row-text">
                        <div className="music-pl-row-title" title={title}>
                          {title}
                        </div>
                        {artist && (
                          <div className="music-pl-row-artist" title={artist}>
                            {artist}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="music-pl-cell album" role="cell" title={album !== "—" ? album : undefined}>
                      <span className="music-pl-muted-truncate">{album}</span>
                    </div>

                    <div className="music-pl-cell added" role="cell">
                      <span className="music-pl-muted-truncate">{dateAddedLabel}</span>
                    </div>

                    <div className="music-pl-cell dur" role="cell">
                      <button
                        type="button"
                        className={`music-pl-row-fav ${isFav ? "active" : ""}`}
                        title={isFav ? "Remove from Favorites" : "Add to Favorites"}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleTrackFav(track);
                        }}
                      >
                        <Heart size={13} fill={isFav ? "currentColor" : "none"} />
                      </button>
                      <span className="music-pl-dur-val">
                        {dur > 0 ? formatTime(dur) : "—"}
                      </span>
                      {playCounts[track.path] > 0 && musicSort.field === "play_count" && (
                        <span className="music-pl-playcount">{playCounts[track.path]}×</span>
                      )}
                      {showTouchMoreAction && onTrackMoreActions && (
                        <button
                          type="button"
                          className="music-pl-row-fav mobile-more-action"
                          title="More options"
                          aria-label="More options"
                          onClick={(e) => {
                            e.stopPropagation();
                            onTrackMoreActions(track);
                          }}
                        >
                          <MoreVertical size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Add Tracks Modal */}
      {addModalOpen && (
        <div className="modal-backdrop" onClick={() => setAddModalOpen(false)}>
          <div className="input-modal pl-picker-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title">
                <Plus size={18} />
                <h3>
                  {currentPlaylist
                    ? `Add to "${currentPlaylist.name}"`
                    : "Add Local Music"}
                </h3>
              </div>
              <button className="modal-close" onClick={() => setAddModalOpen(false)}>
                <X size={17} />
              </button>
            </div>

            <div className="pl-picker-body">
              <div className="pl-picker-top">
                <div className="pl-picker-search-wrap">
                  <Search size={14} className="pl-picker-search-ico" />
                  <input
                    type="text"
                    placeholder="Search indexed tracks by title, artist, album..."
                    value={addModalQuery}
                    onChange={(e) => setAddModalQuery(e.target.value)}
                    autoFocus
                  />
                </div>
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => {
                    onAddLocalFiles();
                  }}
                >
                  <FolderPlus size={14} /> Browse PC Files
                </button>
              </div>

              <div className="pl-picker-list">
                {filteredAddCandidates.length === 0 ? (
                  <div className="search-no-results">
                    No matching local tracks found. Use &ldquo;Browse PC Files&rdquo; to import audio files.
                  </div>
                ) : (
                  filteredAddCandidates.map((cand) => {
                    const meta = audioMetaMap[cand.path];
                    const label = meta?.title?.trim() || cand.name;
                    const sub = [meta?.artist?.trim(), meta?.album?.trim()]
                      .filter(Boolean)
                      .join(" • ");
                    const alreadyIn = Boolean(currentPlaylist && existingPathSet.has(cand.path));
                    const checked = addModalPicked.includes(cand.path);
                    const art = meta?.cover_path ? getCoverSrc(meta.cover_path, cand.path) : null;

                    return (
                      <button
                        key={cand.path}
                        type="button"
                        disabled={alreadyIn}
                        className={`pl-picker-row ${checked ? "picked" : ""} ${alreadyIn ? "added" : ""}`}
                        onClick={() => {
                          setAddModalPicked((prev) =>
                            prev.includes(cand.path)
                              ? prev.filter((p) => p !== cand.path)
                              : [...prev, cand.path]
                          );
                        }}
                      >
                        <span className={`pl-picker-check ${checked || alreadyIn ? "on" : ""}`}>
                          {(checked || alreadyIn) && <Check size={12} />}
                        </span>
                        <div className="pl-picker-art">
                          {art ? <img src={art} alt="" /> : <Music size={14} />}
                        </div>
                        <div className="pl-picker-info">
                          <div className="pl-picker-name">{label}</div>
                          {sub && <div className="pl-picker-sub">{sub}</div>}
                        </div>
                        <span className="pl-picker-badge">
                          {alreadyIn
                            ? "Added"
                            : durationsMap[cand.path] > 0
                              ? formatTime(durationsMap[cand.path])
                              : cand.ext}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>

              <div className="input-modal-actions">
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => setAddModalOpen(false)}
                >
                  Cancel
                </button>
                {currentPlaylist ? (
                  <button
                    type="button"
                    className="primary-cta"
                    disabled={addModalPicked.length === 0}
                    onClick={() => {
                      onAddTracksToPlaylist(currentPlaylist.id, addModalPicked);
                      setAddModalOpen(false);
                    }}
                  >
                    Add {addModalPicked.length > 0 ? `(${addModalPicked.length})` : ""} to Playlist
                  </button>
                ) : (
                  <button
                    type="button"
                    className="primary-cta"
                    disabled={addModalPicked.length === 0}
                    onClick={() => {
                      const picked = [...addModalPicked];
                      setAddModalOpen(false);
                      onCreatePlaylist(picked);
                    }}
                  >
                    Create Playlist with {addModalPicked.length || 0} Tracks
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Name & Details Edit Modal */}
      {detailsModalOpen && currentPlaylist && (
        <div className="modal-backdrop" onClick={() => setDetailsModalOpen(false)}>
          <div className="input-modal pl-details-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title">
                <Edit3 size={18} />
                <h3>Edit Playlist Details</h3>
              </div>
              <button className="modal-close" onClick={() => setDetailsModalOpen(false)}>
                <X size={17} />
              </button>
            </div>

            <div className="pl-details-body">
              <div className="pl-details-grid">
                <div className="pl-details-cover-col">
                  <div className="pl-details-cover-preview">
                    {draftCoverPath ? (
                      <img src={toLocalFileSrc(draftCoverPath)} alt="" />
                    ) : artworkUrls[0] ? (
                      <img src={artworkUrls[0]} alt="" />
                    ) : (
                      <Music size={34} />
                    )}
                  </div>
                  <button
                    type="button"
                    className="small-btn"
                    onClick={async () => {
                      const picked = await onPickPlaylistArtwork();
                      if (picked) setDraftCoverPath(picked);
                    }}
                  >
                    <ImageIcon size={13} /> Choose Artwork
                  </button>
                  {draftCoverPath && (
                    <button
                      type="button"
                      className="small-btn"
                      onClick={() => setDraftCoverPath(null)}
                    >
                      <RotateCcw size={13} /> Auto Collage
                    </button>
                  )}
                </div>

                <div className="pl-details-fields">
                  <label className="pl-details-label">
                    <span>Playlist Name</span>
                    <input
                      type="text"
                      value={draftName}
                      placeholder="Enter playlist name..."
                      onChange={(e) => setDraftName(e.target.value)}
                    />
                  </label>
                  <label className="pl-details-label">
                    <span>Description (optional)</span>
                    <textarea
                      rows={4}
                      value={draftDesc}
                      placeholder="Add an optional description for this offline playlist..."
                      onChange={(e) => setDraftDesc(e.target.value)}
                    />
                  </label>
                </div>
              </div>

              <div className="input-modal-actions">
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => setDetailsModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="primary-cta"
                  disabled={!draftName.trim()}
                  onClick={() => {
                    onUpdatePlaylistDetails(currentPlaylist.id, {
                      name: draftName.trim(),
                      description: draftDesc.trim(),
                      coverPath: draftCoverPath,
                    });
                    setDetailsModalOpen(false);
                  }}
                >
                  Save Changes
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
