import { useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  Clock,
  FilePlus,
  Film,
  Folder,
  FolderPlus,
  History,
  Image as ImageIcon,
  Music,
  Play,
  RotateCcw,
  Star,
  TrendingUp,
  Upload,
  Video,
  Zap,
} from "lucide-react";
import type { NavDestination, SidebarFolderEntry } from "./SidebarNav";

export type HomeCategoryChip = "all" | "music" | "videos" | "podcasts" | "audiobooks";

export interface HomeMediaItem {
  path: string;
  name: string;
  ext: string;
  size_mb: number;
  folder: string;
  kind: "video" | "audio" | "other";
  added_at?: number;
}

export interface HomeAudioMeta {
  title?: string | null;
  artist?: string | null;
  album?: string | null;
  genre?: string | null;
  cover_path?: string | null;
}

export interface HomePlaylistEntry {
  id: string;
  name: string;
  trackPaths: string[];
  artworkPath?: string | null;
}

interface HomeDashboardProps {
  allFiles: HomeMediaItem[];
  recentWatch: HomeMediaItem[];
  recentMusic: HomeMediaItem[];
  playlists: HomePlaylistEntry[];
  registeredFolders: SidebarFolderEntry[];
  starredIds: string[];
  likedPaths: string[];
  playCounts: Record<string, number>;
  firstSeenAt: Record<string, number>;
  resumePositions: Record<string, { position: number; duration: number; updatedAt: number }>;
  audioMetaMap: Record<string, HomeAudioMeta>;
  thumbnails: Record<string, string>;
  cardMetaMap: Record<string, { duration: number; width: number | null; height: number | null }>;
  activePlayingPath: string | null;
  isCurrentlyPlaying: boolean;
  isBrowserPreview: boolean;
  searchQuery: string;
  getCoverSrc: (coverPath?: string | null, itemPath?: string) => string | null;
  toPlayableSrc: (filePath: string) => string;
  formatTime: (sec: number) => string;
  onPlayVideo: (item: HomeMediaItem, resume?: boolean) => void;
  onPlayAudio: (item: HomeMediaItem, contextLabel?: string, contextItems?: HomeMediaItem[]) => void;
  onOpenPlaylist: (playlistId: string) => void;
  onOpenFolder: (folder: SidebarFolderEntry) => void;
  onNavigateDest: (dest: NavDestination) => void;
  onOpenQueue: () => void;
  onQueueItems: (items: HomeMediaItem[], label: string) => void;
  onAddFolder: () => void;
  onAddFiles: () => void;
}

export function HomeDashboard({
  allFiles,
  recentWatch,
  recentMusic,
  starredIds,
  likedPaths,
  playCounts,
  resumePositions,
  audioMetaMap,
  thumbnails,
  cardMetaMap,
  activePlayingPath,
  searchQuery,
  getCoverSrc,
  toPlayableSrc,
  formatTime,
  onPlayVideo,
  onPlayAudio,
  onNavigateDest,
  onAddFolder,
  onAddFiles,
}: HomeDashboardProps) {
  const [launchSeed] = useState(() => Math.floor(Math.random() * 100000));
  const [customBannerArt, setCustomBannerArt] = useState<string | null>(() => {
    try {
      return localStorage.getItem("vmp_home_banner_art");
    } catch {
      return null;
    }
  });
  const [bannerPreviewMode, setBannerPreviewMode] = useState<"video" | "image">(() => {
    try {
      return localStorage.getItem("vmp_home_banner_mode") === "image" ? "image" : "video";
    } catch {
      return "video";
    }
  });
  const [bannerHovered, setBannerHovered] = useState(false);
  const [bannerDotIdx, setBannerDotIdx] = useState(0);
  const bannerFileInputRef = useRef<HTMLInputElement | null>(null);

  const query = searchQuery.trim().toLowerCase();

  const fileByPath = useMemo(() => {
    const map = new Map<string, HomeMediaItem>();
    for (const f of allFiles) map.set(f.path, f);
    return map;
  }, [allFiles]);

  const musicItems = useMemo(() => allFiles.filter((f) => f.kind === "audio"), [allFiles]);
  const videoItems = useMemo(() => allFiles.filter((f) => f.kind === "video"), [allFiles]);

  const rotatedVideos = useMemo(() => {
    if (videoItems.length === 0) return [];
    const filtered = query
      ? videoItems.filter((v) => `${v.name} ${v.folder}`.toLowerCase().includes(query))
      : videoItems;
    const pool = filtered.length > 0 ? filtered : videoItems;
    const offset = launchSeed % pool.length;
    return [...pool.slice(offset), ...pool.slice(0, offset)];
  }, [videoItems, launchSeed, query]);

  const resolveArtUrl = (item: HomeMediaItem | null | undefined): string | null => {
    if (!item) return null;
    if (item.kind === "audio") {
      return getCoverSrc(audioMetaMap[item.path]?.cover_path, item.path);
    }
    return thumbnails[item.path] || null;
  };

  const resolveTitle = (item: HomeMediaItem): string => {
    if (item.kind === "audio") {
      const meta = audioMetaMap[item.path];
      if (meta?.title?.trim()) return meta.title.trim();
    }
    return item.name;
  };

  const resolveDuration = (item: HomeMediaItem): number => {
    const cardDur = cardMetaMap[item.path]?.duration;
    if (cardDur && cardDur > 0) return cardDur;
    const resDur = resumePositions[item.path]?.duration;
    if (resDur && resDur > 0) return resDur;
    return 0;
  };

  const favoritesCount = useMemo(() => {
    const set = new Set<string>(likedPaths);
    for (const id of starredIds) {
      if (fileByPath.has(id)) set.add(id);
    }
    return set.size;
  }, [likedPaths, starredIds, fileByPath]);

  const mostPlayedItems = useMemo(() => {
    return allFiles
      .filter((item) => (playCounts[item.path] || 0) > 0)
      .filter((item) => {
        if (!query) return true;
        const meta = audioMetaMap[item.path];
        return `${item.name} ${item.folder} ${meta?.title || ""} ${meta?.artist || ""}`
          .toLowerCase()
          .includes(query);
      })
      .sort((a, b) => (playCounts[b.path] || 0) - (playCounts[a.path] || 0));
  }, [allFiles, playCounts, query, audioMetaMap]);

  const recentMediaItems = useMemo(() => {
    const merged: HomeMediaItem[] = [];
    const seen = new Set<string>();
    const combined = [...recentWatch, ...recentMusic];
    for (const item of combined) {
      if (seen.has(item.path)) continue;
      seen.add(item.path);
      if (query) {
        const meta = audioMetaMap[item.path];
        const hay = `${item.name} ${item.folder} ${meta?.title || ""} ${meta?.artist || ""}`.toLowerCase();
        if (!hay.includes(query)) continue;
      }
      merged.push(item);
    }
    return merged;
  }, [recentMusic, recentWatch, query, audioMetaMap]);

  const continueWatchingItems = useMemo(() => {
    return videoItems
      .filter((v) => {
        const r = resumePositions[v.path];
        if (!r || r.duration <= 15) return false;
        if (r.position <= 5 || r.position >= r.duration - 5) return false;
        if (query && !`${v.name} ${v.folder}`.toLowerCase().includes(query)) return false;
        return true;
      })
      .sort((a, b) => (resumePositions[b.path]?.updatedAt || 0) - (resumePositions[a.path]?.updatedAt || 0));
  }, [videoItems, resumePositions, query]);

  interface BannerSlide {
    id: string;
    artUrl: string | null;
    videoSrc: string | null;
  }

  const featuredBannerSlides = useMemo<BannerSlide[]>(() => {
    const slides: BannerSlide[] = [];
    const seen = new Set<string>();
    const addSlide = (id: string, artUrl: string | null, videoSrc: string | null) => {
      if (seen.has(id)) return;
      seen.add(id);
      slides.push({ id, artUrl, videoSrc });
    };

    if (customBannerArt) {
      const fallbackVid = rotatedVideos[0] ? toPlayableSrc(rotatedVideos[0].path) : null;
      addSlide("custom-banner", customBannerArt, fallbackVid);
    }

    for (const v of rotatedVideos) {
      addSlide(v.path, resolveArtUrl(v), toPlayableSrc(v.path));
      if (slides.length >= 4) break;
    }

    if (slides.length < 3) {
      for (const item of [...continueWatchingItems, ...recentMediaItems, ...mostPlayedItems, ...musicItems]) {
        const art = resolveArtUrl(item);
        const vidSrc = item.kind === "video" ? toPlayableSrc(item.path) : null;
        if (!art && !vidSrc) continue;
        addSlide(item.path, art, vidSrc);
        if (slides.length >= 4) break;
      }
    }

    return slides;
  }, [
    customBannerArt,
    rotatedVideos,
    continueWatchingItems,
    recentMediaItems,
    mostPlayedItems,
    musicItems,
    audioMetaMap,
    thumbnails,
    toPlayableSrc,
  ]);

  const activeBannerDot =
    featuredBannerSlides.length > 0 ? bannerDotIdx % featuredBannerSlides.length : 0;
  const activeBannerSlide = featuredBannerSlides[activeBannerDot] || null;
  const heroArtUrl = activeBannerSlide?.artUrl || null;
  const heroVideoSrc = bannerPreviewMode === "video" ? (activeBannerSlide?.videoSrc || null) : null;

  useEffect(() => {
    if (bannerHovered || featuredBannerSlides.length <= 1) return;
    const timer = window.setInterval(() => {
      setBannerDotIdx((prev) => (prev + 1) % featuredBannerSlides.length);
    }, 7000);
    return () => window.clearInterval(timer);
  }, [bannerHovered, featuredBannerSlides.length]);

  const toggleBannerPreviewMode = () => {
    setBannerPreviewMode((prev) => {
      const next = prev === "video" ? "image" : "video";
      try {
        localStorage.setItem("vmp_home_banner_mode", next);
      } catch {
        // ignore
      }
      return next;
    });
  };

  const playItem = (item: HomeMediaItem, resumeVideo = true) => {
    if (item.kind === "video") {
      onPlayVideo(item, resumeVideo);
    } else {
      onPlayAudio(item, "Media Hub", musicItems.length > 0 ? musicItems : [item]);
    }
  };

  const handlePlayAnything = () => {
    if (activePlayingPath) {
      const activeItem = fileByPath.get(activePlayingPath);
      if (activeItem) {
        playItem(activeItem, true);
        return;
      }
    }
    if (continueWatchingItems[0]) {
      onPlayVideo(continueWatchingItems[0], true);
      return;
    }
    if (recentMediaItems[0]) {
      playItem(recentMediaItems[0], true);
      return;
    }
    if (mostPlayedItems[0]) {
      playItem(mostPlayedItems[0], true);
      return;
    }
    if (musicItems.length > 0) {
      onPlayAudio(musicItems[0], "My Music", musicItems);
      return;
    }
    if (videoItems.length > 0) {
      onPlayVideo(videoItems[0], true);
      return;
    }
    onAddFolder();
  };

  const handleBrowseLibrary = () => {
    if (allFiles.length === 0) {
      onAddFolder();
      return;
    }
    if (videoItems.length > 0) onNavigateDest("videos");
    else onNavigateDest("music");
  };

  const handleBannerFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        try {
          localStorage.setItem("vmp_home_banner_art", reader.result);
        } catch {
          // ignore quota error
        }
        setCustomBannerArt(reader.result);
        setBannerDotIdx(0);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const clearCustomBanner = () => {
    try {
      localStorage.removeItem("vmp_home_banner_art");
    } catch {
      // ignore
    }
    setCustomBannerArt(null);
  };

  const lastActivityLabel = recentMediaItems[0]
    ? resolveTitle(recentMediaItems[0])
    : "No activity yet";

  const quickShortcuts = [
    {
      id: "music",
      title: "My Music",
      subtitle: `${musicItems.length} ${musicItems.length === 1 ? "song" : "songs"}`,
      tone: "music" as const,
      icon: <Music size={17} strokeWidth={2} />,
      onClick: () => onNavigateDest("music"),
    },
    {
      id: "videos",
      title: "My Videos",
      subtitle: `${videoItems.length} ${videoItems.length === 1 ? "video" : "videos"}`,
      tone: "video" as const,
      icon: <Video size={17} strokeWidth={2} />,
      onClick: () => onNavigateDest("videos"),
    },
    {
      id: "favorites",
      title: "Favorites",
      subtitle: `${favoritesCount} ${favoritesCount === 1 ? "item" : "items"}`,
      tone: "neutral" as const,
      icon: <Star size={17} strokeWidth={2} />,
      onClick: () => onNavigateDest("favorites"),
    },
    {
      id: "most_played",
      title: "Most Played",
      subtitle: mostPlayedItems.length > 0 ? `Top Picks (${mostPlayedItems.length})` : "Top Picks",
      tone: "neutral" as const,
      icon: <BarChart3 size={17} strokeWidth={2} />,
      onClick: () => onNavigateDest("most_played"),
    },
    {
      id: "history",
      title: "Recently Played",
      subtitle: lastActivityLabel,
      tone: "neutral" as const,
      icon: <Clock size={17} strokeWidth={2} />,
      onClick: () => onNavigateDest("history"),
    },
  ];

  const { recentList, mostPlayedList, continueList, featuredVideoList } = useMemo(() => {
    const used = new Set<string>();
    const pickUnusedRotated = (targetList: HomeMediaItem[], targetLen: number) => {
      for (const v of rotatedVideos) {
        if (targetList.length >= targetLen) break;
        if (used.has(v.path) || targetList.some((x) => x.path === v.path)) continue;
        targetList.push(v);
        used.add(v.path);
      }
    };

    const recent: HomeMediaItem[] = [];
    for (const item of recentMediaItems) {
      if (recent.length >= 4) break;
      if (used.has(item.path)) continue;
      recent.push(item);
      used.add(item.path);
    }
    pickUnusedRotated(recent, 4);

    const mostPlayed: HomeMediaItem[] = [];
    for (const item of mostPlayedItems) {
      if (mostPlayed.length >= 4) break;
      if (used.has(item.path)) continue;
      mostPlayed.push(item);
      used.add(item.path);
    }
    pickUnusedRotated(mostPlayed, 4);

    const cont: HomeMediaItem[] = [];
    for (const item of continueWatchingItems) {
      if (cont.length >= 4) break;
      if (used.has(item.path)) continue;
      cont.push(item);
      used.add(item.path);
    }
    pickUnusedRotated(cont, 4);

    const featured: HomeMediaItem[] = [];
    pickUnusedRotated(featured, 8);

    return {
      recentList: recent,
      mostPlayedList: mostPlayed,
      continueList: cont,
      featuredVideoList: featured,
    };
  }, [recentMediaItems, mostPlayedItems, continueWatchingItems, rotatedVideos]);

  const renderMutedVideoThumb = (item: HomeMediaItem, art: string | null, title: string, iconSize = 22) => {
    const isVid = item.kind === "video";
    return (
      <>
        {art ? (
          <img
            src={art}
            alt={title}
            className="home-tile-thumb-img"
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
          />
        ) : (
          <div className={`home-tile-thumb-fallback ${isVid ? "video" : "music"}`}>
            {isVid ? <Film size={iconSize} /> : <Music size={iconSize} />}
          </div>
        )}
        {isVid && (
          <video
            key={`${item.path}-${launchSeed}`}
            src={toPlayableSrc(item.path)}
            poster={art || undefined}
            muted
            autoPlay
            loop
            playsInline
            preload="metadata"
            className="home-tile-video-preview"
            onPlay={(e) => {
              e.currentTarget.muted = true;
              e.currentTarget.volume = 0;
            }}
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
          />
        )}
      </>
    );
  };

  return (
    <div className="home-hub">
      {/* 1. Cinematic Welcome Banner (Strictly Black & White Accents) */}
      <section
        className="home-hero-banner"
        aria-label="Welcome Back Media Hub"
        onMouseEnter={() => setBannerHovered(true)}
        onMouseLeave={() => setBannerHovered(false)}
      >
        {heroArtUrl ? (
          <img src={heroArtUrl} alt="" className="home-hero-art-bg" />
        ) : (
          <div className="home-hero-fallback-bg" aria-hidden="true" />
        )}
        {heroVideoSrc && (
          <video
            key={heroVideoSrc}
            src={heroVideoSrc}
            poster={heroArtUrl || undefined}
            muted
            autoPlay
            loop
            playsInline
            preload="metadata"
            className="home-hero-video-bg"
            onPlay={(e) => {
              e.currentTarget.muted = true;
              e.currentTarget.volume = 0;
            }}
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
          />
        )}
        <div className="home-hero-scrim" aria-hidden="true" />

        {/* Subtle dot featured indicator in upper-right */}
        <div className="home-hero-dots" aria-label="Featured banner switcher">
          {(featuredBannerSlides.length > 0 ? featuredBannerSlides : [null, null, null]).slice(0, 4).map((_, dotIdx) => {
            const available = dotIdx < featuredBannerSlides.length;
            const isActive = dotIdx === activeBannerDot;
            return (
              <button
                key={dotIdx}
                type="button"
                className={`home-hero-dot ${isActive ? "active" : ""}`}
                disabled={!available && dotIdx > 0}
                onClick={() => {
                  if (available) setBannerDotIdx(dotIdx);
                }}
                aria-label={`Featured banner ${dotIdx + 1}`}
              />
            );
          })}
        </div>

        <div className="home-hero-content">
          <span className="home-hero-kicker">WELCOME BACK</span>
          <h1 className="home-hero-title">Your Media Hub</h1>
          <p className="home-hero-desc">
            Enjoy your favourite music and videos, all in one place.
          </p>
          <div className="home-hero-actions">
            <button
              type="button"
              className="home-hero-play-btn"
              onClick={handlePlayAnything}
            >
              <span className="home-hero-play-dot" aria-hidden="true">
                <Play size={11} fill="currentColor" />
              </span>
              <span>Play Anything</span>
            </button>
            <button
              type="button"
              className="home-hero-browse-btn"
              onClick={handleBrowseLibrary}
            >
              <Folder size={15} />
              <span>Browse Library</span>
            </button>
          </div>
        </div>

        <div className="home-hero-art-tools">
          <input
            ref={bannerFileInputRef}
            type="file"
            accept="image/*"
            className="hidden-file-input"
            onChange={handleBannerFileChange}
          />
          <button
            type="button"
            className="home-hero-art-btn"
            aria-pressed={bannerPreviewMode === "video"}
            title={
              bannerPreviewMode === "video"
                ? "Switch banner to Image Preview"
                : "Switch banner to Video Preview"
            }
            onClick={toggleBannerPreviewMode}
          >
            {bannerPreviewMode === "video" ? <Video size={12} /> : <ImageIcon size={12} />}
            <span>{bannerPreviewMode === "video" ? "Video Preview" : "Image Preview"}</span>
          </button>
          <button
            type="button"
            className="home-hero-art-btn icon-only"
            title="Choose custom featured banner image"
            onClick={() => bannerFileInputRef.current?.click()}
          >
            <Upload size={12} />
          </button>
          {customBannerArt && (
            <button
              type="button"
              className="home-hero-art-btn icon-only"
              title="Reset custom banner image"
              onClick={clearCustomBanner}
            >
              <RotateCcw size={12} />
            </button>
          )}
        </div>
      </section>

      {/* 2. Quick Access — Exact Single-Row 5 Tiles */}
      <section className="home-quick-section" aria-label="Quick Access">
        <div className="home-sec-header">
          <h2 className="home-sec-title">
            <Zap size={15} className="home-sec-ico" />
            <span>Quick Access</span>
          </h2>
          <button
            type="button"
            className="home-see-all-btn"
            onClick={handleBrowseLibrary}
          >
            See all
          </button>
        </div>

        <div className="home-quick-tiles-row">
          {quickShortcuts.map((tile) => (
            <button
              key={tile.id}
              type="button"
              className={`home-qa-tile ${tile.tone}`}
              onClick={tile.onClick}
            >
              <div className={`home-qa-icon-box ${tile.tone}`}>{tile.icon}</div>
              <div className="home-qa-meta">
                <span className="home-qa-title">{tile.title}</span>
                <span className="home-qa-sub">{tile.subtitle}</span>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 3. Uniform Wrapping 16:9 Media Sections */}
      <div className="home-sections-stack" aria-label="Media Sections">
        {/* SECTION 1 — Recent Media */}
        <section className="home-uniform-section">
          <div className="home-sec-header">
            <h2 className="home-sec-title">
              <History size={15} className="home-sec-ico" />
              <span>Recent Media</span>
            </h2>
            <button
              type="button"
              className="home-see-all-btn"
              onClick={() => onNavigateDest("history")}
            >
              See all
            </button>
          </div>

          {recentList.length > 0 ? (
            <div className="home-uniform-video-grid">
              {recentList.map((item) => {
                const isVid = item.kind === "video";
                const art = resolveArtUrl(item);
                const title = resolveTitle(item);
                const dur = resolveDuration(item);
                const artist = !isVid ? audioMetaMap[item.path]?.artist?.trim() : "";
                const sub = isVid
                  ? `${item.ext.toUpperCase()}${item.size_mb > 0 ? ` • ${item.size_mb.toFixed(1)} MB` : ""}`
                  : artist || `${item.ext.toUpperCase()}${item.size_mb > 0 ? ` • ${item.size_mb.toFixed(1)} MB` : ""}`;
                const isActive = activePlayingPath === item.path;
                return (
                  <button
                    key={item.path}
                    type="button"
                    className={`home-media-tile ${isVid ? "video" : "music"} ${isActive ? "playing" : ""}`}
                    onClick={() => playItem(item, true)}
                  >
                    <div className="home-tile-thumb">
                      {renderMutedVideoThumb(item, art, title, 22)}
                      {dur > 0 && <span className="home-tile-dur">{formatTime(dur)}</span>}
                    </div>
                    <div className="home-tile-meta">
                      <span className="home-tile-title">{title}</span>
                      <span className="home-tile-sub">{sub}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="home-col-empty">
              <span>No recent playback yet</span>
              {allFiles.length === 0 && (
                <button type="button" className="home-col-empty-btn" onClick={onAddFolder}>
                  <FolderPlus size={13} /> Add Folder
                </button>
              )}
            </div>
          )}
        </section>

        {/* SECTION 2 — Most Played */}
        <section className="home-uniform-section">
          <div className="home-sec-header">
            <h2 className="home-sec-title">
              <TrendingUp size={15} className="home-sec-ico" />
              <span>Most Played</span>
            </h2>
            <button
              type="button"
              className="home-see-all-btn"
              onClick={() => onNavigateDest("most_played")}
            >
              See all
            </button>
          </div>

          {mostPlayedList.length > 0 ? (
            <div className="home-uniform-video-grid">
              {mostPlayedList.map((item) => {
                const isVid = item.kind === "video";
                const art = resolveArtUrl(item);
                const title = resolveTitle(item);
                const dur = resolveDuration(item);
                const plays = playCounts[item.path] || 0;
                const artist = !isVid ? audioMetaMap[item.path]?.artist?.trim() : "";
                const sub = artist
                  ? `${artist} • ${plays} ${plays === 1 ? "play" : "plays"}`
                  : `${plays} ${plays === 1 ? "play" : "plays"} • ${item.ext.toUpperCase()}`;
                const isActive = activePlayingPath === item.path;
                return (
                  <button
                    key={item.path}
                    type="button"
                    className={`home-media-tile ${isVid ? "video" : "music"} ${isActive ? "playing" : ""}`}
                    onClick={() => playItem(item, true)}
                  >
                    <div className="home-tile-thumb">
                      {renderMutedVideoThumb(item, art, title, 22)}
                      {dur > 0 && <span className="home-tile-dur">{formatTime(dur)}</span>}
                    </div>
                    <div className="home-tile-meta">
                      <span className="home-tile-title">{title}</span>
                      <span className="home-tile-sub">
                        {plays > 0
                          ? sub
                          : `${item.ext.toUpperCase()}${item.size_mb > 0 ? ` • ${item.size_mb.toFixed(1)} MB` : ""}`}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="home-col-empty">
              <span>Play music or videos to track top picks</span>
              {allFiles.length === 0 && (
                <button type="button" className="home-col-empty-btn" onClick={onAddFiles}>
                  <FilePlus size={13} /> Open Files
                </button>
              )}
            </div>
          )}
        </section>

        {/* SECTION 3 — Continue Watching */}
        <section className="home-uniform-section">
          <div className="home-sec-header">
            <h2 className="home-sec-title">
              <Play size={15} className="home-sec-ico" />
              <span>Continue Watching</span>
            </h2>
            <button
              type="button"
              className="home-see-all-btn"
              onClick={() => onNavigateDest("videos")}
            >
              See all
            </button>
          </div>

          {continueList.length > 0 ? (
            <div className="home-uniform-video-grid">
              {continueList.map((item) => {
                const res = resumePositions[item.path];
                const pos = res?.position || 0;
                const dur = res?.duration || resolveDuration(item);
                const hasProgress = Boolean(res && res.duration > 15 && res.position > 5 && res.position < res.duration - 5);
                const pct = hasProgress && dur > 0 ? Math.min(99, Math.max(1, Math.round((pos / dur) * 100))) : 0;
                const remaining = dur > pos ? Math.max(0, dur - pos) : 0;
                const thumb = thumbnails[item.path] || null;
                const isActive = activePlayingPath === item.path;
                return (
                  <button
                    key={item.path}
                    type="button"
                    className={`home-media-tile video ${isActive ? "playing" : ""}`}
                    onClick={() => onPlayVideo(item, hasProgress)}
                  >
                    <div className="home-tile-thumb">
                      {renderMutedVideoThumb(item, thumb, item.name, 22)}
                      {dur > 0 && <span className="home-tile-dur">{formatTime(dur)}</span>}
                      {hasProgress && (
                        <div className="home-continue-bar-track">
                          <div className="home-continue-bar-fill" style={{ width: `${pct}%` }} />
                        </div>
                      )}
                    </div>
                    <div className="home-tile-meta">
                      <span className="home-tile-title">{item.name}</span>
                      <span className="home-tile-sub">
                        {hasProgress
                          ? `${pct}% watched${remaining > 0 ? ` • ${formatTime(remaining)} left` : ""}`
                          : `${item.ext.toUpperCase()}${item.size_mb > 0 ? ` • ${item.size_mb.toFixed(1)} MB` : ""}`}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="home-col-empty">
              <span>No partially watched videos</span>
            </div>
          )}
        </section>

        {/* SECTION 4 — Featured Videos (Different videos when more exist) */}
        {featuredVideoList.length > 0 && (
          <section className="home-uniform-section">
            <div className="home-sec-header">
              <h2 className="home-sec-title">
                <Film size={15} className="home-sec-ico" />
                <span>Featured Videos</span>
              </h2>
              <button
                type="button"
                className="home-see-all-btn"
                onClick={() => onNavigateDest("videos")}
              >
                See all
              </button>
            </div>
            <div className="home-uniform-video-grid">
              {featuredVideoList.map((item) => {
                const thumb = thumbnails[item.path] || null;
                const dur = resolveDuration(item);
                const isActive = activePlayingPath === item.path;
                return (
                  <button
                    key={item.path}
                    type="button"
                    className={`home-media-tile video ${isActive ? "playing" : ""}`}
                    onClick={() => onPlayVideo(item, true)}
                  >
                    <div className="home-tile-thumb">
                      {renderMutedVideoThumb(item, thumb, item.name, 22)}
                      {dur > 0 && <span className="home-tile-dur">{formatTime(dur)}</span>}
                    </div>
                    <div className="home-tile-meta">
                      <span className="home-tile-title">{item.name}</span>
                      <span className="home-tile-sub">
                        {item.folder ? `${item.folder} • ` : ""}
                        {item.ext.toUpperCase()}
                        {item.size_mb > 0 ? ` • ${item.size_mb.toFixed(1)} MB` : ""}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
