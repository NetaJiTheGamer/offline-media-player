import { useState, useEffect, useRef, useMemo } from "react";
import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  FolderPlus,
  Search,
  Film,
  Music,
  Heart,
  Shuffle,
  Repeat,
  ArrowLeft,
  Folder,
  ListMusic,
  Trash2,
  Upload,
} from "lucide-react";
import IgneelVideoPlayer, {
  ChapterInfo,
  AudioTrack,
  SubtitleTrack,
} from "./IgneelVideoPlayer";
import "./App.css";

interface MediaFile {
  path: string;
  name: string;
  folder: string;
  ext: string;
  kind: "video" | "audio";
  size_mb: number;
}

interface VideoMetadata {
  duration: number;
  video_codec: string;
  chapters: ChapterInfo[];
  audio_tracks: AudioTrack[];
  subtitles: SubtitleTrack[];
}

type Mode = "video" | "music";

const IS_BROWSER_PREVIEW =
  typeof window !== "undefined" && !(window as any).__TAURI_INTERNALS__;

const MOCK_FILES: MediaFile[] = [
  {
    path: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4",
    name: "Big Buck Bunny - 4K HDR Demo",
    folder: "Movies",
    ext: "MKV",
    kind: "video",
    size_mb: 158.4,
  },
  {
    path: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4",
    name: "Elephants Dream - Director Cut",
    folder: "Animations",
    ext: "MP4",
    kind: "video",
    size_mb: 112.0,
  },
  {
    path: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4",
    name: "Sintel - Short Film",
    folder: "Movies",
    ext: "MKV",
    kind: "video",
    size_mb: 240.5,
  },
  {
    path: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3",
    name: "Midnight Horizon (Future Bass Mix)",
    folder: "Electronic",
    ext: "FLAC",
    kind: "audio",
    size_mb: 34.2,
  },
  {
    path: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3",
    name: "Neon Drift - Instrumental",
    folder: "Electronic",
    ext: "MP3",
    kind: "audio",
    size_mb: 9.8,
  },
  {
    path: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-3.mp3",
    name: "Late Night Focus",
    folder: "Lo-Fi",
    ext: "WAV",
    kind: "audio",
    size_mb: 42.1,
  },
];

const MOCK_THUMBS: Record<string, string> = {
  "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4":
    "https://peach.blender.org/wp-content/uploads/title_anouncement.jpg?x11217",
  "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4":
    "https://upload.wikimedia.org/wikipedia/commons/e/e8/Elephants_Dream_s5_both.jpg",
  "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4":
    "https://upload.wikimedia.org/wikipedia/commons/8/8f/Sintel_poster.jpg",
};

const MOCK_META: VideoMetadata = {
  duration: 596,
  video_codec: "h264",
  chapters: [
    { id: 0, title: "Intro & Forest Morning", start: 0, end: 120, thumb: null },
    { id: 1, title: "The Three Rodents", start: 120, end: 290, thumb: null },
    { id: 2, title: "Setting the Traps", start: 290, end: 460, thumb: null },
    { id: 3, title: "Final Showdown", start: 460, end: 596, thumb: null },
  ],
  audio_tracks: [
    { index: 0, stream_index: 1, language: "ENG", title: "English 5.1", codec: "aac" },
    { index: 1, stream_index: 2, language: "JPN", title: "Japanese Stereo", codec: "aac" },
  ],
  subtitles: [
    {
      id: "mock_en",
      label: "English (Embedded)",
      language: "ENG",
      source: "embedded",
      stream_index: 3,
      file_path: null,
    },
    {
      id: "mock_hi",
      label: "Hindi (External .srt)",
      language: "HIN",
      source: "external",
      stream_index: null,
      file_path: null,
    },
  ],
};

function formatTime(sec: number): string {
  if (!isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

export default function App() {
  const [mode, setMode] = useState<Mode>("video");
  const [folders, setFolders] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("media_folders") || "[]");
    } catch {
      return [];
    }
  });
  const [likedPaths, setLikedPaths] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("liked_songs") || "[]");
    } catch {
      return [];
    }
  });
  const [files, setFiles] = useState<MediaFile[]>(() =>
    IS_BROWSER_PREVIEW ? MOCK_FILES : []
  );
  const [thumbnails, setThumbnails] = useState<Record<string, string>>(() =>
    IS_BROWSER_PREVIEW ? MOCK_THUMBS : {}
  );
  const [search, setSearch] = useState("");
  const [scanning, setScanning] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  // Video state
  const [activeVideo, setActiveVideo] = useState<MediaFile | null>(null);
  const [playableVideoUrl, setPlayableVideoUrl] = useState<string>("");
  const [loadingVideo, setLoadingVideo] = useState(false);
  const [videoMeta, setVideoMeta] = useState<VideoMetadata>({
    duration: 0,
    video_codec: "",
    chapters: [],
    audio_tracks: [],
    subtitles: [],
  });
  const [selectedAudioIndex, setSelectedAudioIndex] = useState(0);
  const [activeSubId, setActiveSubId] = useState<string | null>(null);
  const [activeSubUrl, setActiveSubUrl] = useState<string | null>(null);
  const [theaterMode, setTheaterMode] = useState(false);
  const [videoPauseSignal, setVideoPauseSignal] = useState(0);

  // Music state
  const [musicFilter, setMusicFilter] = useState<string>("ALL");
  const [activeTrack, setActiveTrack] = useState<MediaFile | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (IS_BROWSER_PREVIEW) return;
    localStorage.setItem("media_folders", JSON.stringify(folders));
    if (folders.length === 0) {
      setFiles([]);
      return;
    }
    setScanning(true);
    invoke<MediaFile[]>("scan_folders", { folders })
      .then((res) => setFiles(res))
      .catch((err) => console.error("Scan error:", err))
      .finally(() => setScanning(false));
  }, [folders]);

  useEffect(() => {
    localStorage.setItem("liked_songs", JSON.stringify(likedPaths));
  }, [likedPaths]);

  useEffect(() => {
    if (IS_BROWSER_PREVIEW) return;
    let unlisten: (() => void) | undefined;
    getCurrentWebview()
      .onDragDropEvent(async (event) => {
        if (event.payload.type === "over") {
          setIsDragging(true);
        } else if (event.payload.type === "leave") {
          setIsDragging(false);
        } else if (event.payload.type === "drop") {
          setIsDragging(false);
          const paths = event.payload.paths;
          if (!paths || paths.length === 0) return;
          try {
            const dropped = await invoke<MediaFile[]>("inspect_dropped_paths", { paths });
            if (dropped.length === 0) return;
            setFiles((prev) => {
              const map = new Map(prev.map((f) => [f.path, f]));
              dropped.forEach((d) => map.set(d.path, d));
              return Array.from(map.values());
            });
            const firstVideo = dropped.find((d) => d.kind === "video");
            if (firstVideo) {
              setMode("video");
              playVideo(firstVideo);
            } else {
              const firstAudio = dropped.find((d) => d.kind === "audio");
              if (firstAudio) {
                setMode("music");
                playTrack(firstAudio);
              }
            }
          } catch (err) {
            console.error("Drop error:", err);
          }
        }
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});

    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  const videos = useMemo(() => {
    const q = search.trim().toLowerCase();
    return files.filter(
      (f) =>
        f.kind === "video" &&
        (!q || f.name.toLowerCase().includes(q) || f.folder.toLowerCase().includes(q))
    );
  }, [files, search]);

  useEffect(() => {
    if (IS_BROWSER_PREVIEW) return;
    let cancelled = false;
    const loadThumbs = async () => {
      for (const v of videos) {
        if (cancelled || thumbnails[v.path]) continue;
        try {
          const thumbPath = await invoke<string>("generate_thumbnail", {
            path: v.path,
            timestamp: 5.0,
          });
          if (!cancelled) {
            setThumbnails((prev) => ({ ...prev, [v.path]: convertFileSrc(thumbPath) }));
          }
        } catch {
          // Skip if thumbnail fails
        }
      }
    };
    loadThumbs();
    return () => {
      cancelled = true;
    };
  }, [videos]);

  const allSongs = useMemo(() => files.filter((f) => f.kind === "audio"), [files]);

  const musicFolders = useMemo(() => {
    const set = new Set(allSongs.map((s) => s.folder));
    return Array.from(set).sort();
  }, [allSongs]);

  const visibleSongs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allSongs.filter((s) => {
      if (musicFilter === "LIKED" && !likedPaths.includes(s.path)) return false;
      if (musicFilter !== "ALL" && musicFilter !== "LIKED" && s.folder !== musicFilter) {
        return false;
      }
      if (q && !s.name.toLowerCase().includes(q) && !s.folder.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [allSongs, musicFilter, likedPaths, search]);

  const handleAddFolder = async () => {
    if (IS_BROWSER_PREVIEW) {
      alert("Browser Preview Mode: Sample media is already loaded. Folder picker works in the Windows .exe.");
      return;
    }
    const selected = await open({ directory: true, multiple: true });
    if (!selected) return;
    const incoming = Array.isArray(selected) ? selected : [selected];
    setFolders((prev) => Array.from(new Set([...prev, ...incoming])));
  };

  const handleClearFolders = () => {
    setFolders([]);
    setFiles(IS_BROWSER_PREVIEW ? MOCK_FILES : []);
    setActiveVideo(null);
    setActiveTrack(null);
    setIsPlaying(false);
  };

  const toggleLike = (path: string) => {
    setLikedPaths((prev) =>
      prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path]
    );
  };

  const loadSubtitleTrack = async (videoPath: string, sub: SubtitleTrack | null) => {
    if (!sub) {
      setActiveSubId(null);
      setActiveSubUrl(null);
      return;
    }
    if (IS_BROWSER_PREVIEW) {
      setActiveSubId(sub.id);
      return;
    }
    try {
      const vttPath = await invoke<string>("extract_subtitle", {
        videoPath,
        source: sub.source,
        streamIndex: sub.stream_index ?? null,
        filePath: sub.file_path ?? null,
      });
      setActiveSubId(sub.id);
      setActiveSubUrl(convertFileSrc(vttPath));
    } catch (err) {
      console.error("Subtitle load error:", err);
    }
  };

  const playVideo = async (v: MediaFile, audioIndex = 0) => {
    if (audioRef.current) {
      audioRef.current.pause();
      setIsPlaying(false);
    }
    setActiveVideo(v);
    setSelectedAudioIndex(audioIndex);
    setActiveSubId(null);
    setActiveSubUrl(null);

    if (IS_BROWSER_PREVIEW) {
      setVideoMeta(MOCK_META);
      setPlayableVideoUrl(v.path);
      return;
    }

    setLoadingVideo(true);
    try {
      const meta = await invoke<VideoMetadata>("probe_video", { path: v.path });
      setVideoMeta(meta);

      const readyPath = await invoke<string>("prepare_video", {
        path: v.path,
        videoCodec: meta.video_codec,
        audioIndex,
      });
      setPlayableVideoUrl(convertFileSrc(readyPath));

      // Automatically load the first subtitle if available
      if (meta.subtitles.length > 0) {
        loadSubtitleTrack(v.path, meta.subtitles[0]);
      }
    } catch {
      setPlayableVideoUrl(convertFileSrc(v.path));
    } finally {
      setLoadingVideo(false);
    }
  };

  const handleSelectAudioTrack = (index: number) => {
    if (!activeVideo) return;
    playVideo(activeVideo, index);
  };

  const handleSelectSubtitle = (sub: SubtitleTrack | null) => {
    if (!activeVideo) return;
    loadSubtitleTrack(activeVideo.path, sub);
  };

  const handleLoadExternalSubtitle = async () => {
    if (!activeVideo) return;
    if (IS_BROWSER_PREVIEW) {
      alert("Browser Preview Mode: Manual .srt/.vtt picker works in the Windows .exe.");
      return;
    }
    const selected = await open({
      multiple: false,
      filters: [{ name: "Subtitles", extensions: ["srt", "vtt"] }],
    });
    if (!selected || Array.isArray(selected)) return;

    const fileName = selected.split(/[\\/]/).pop() || "Custom Subtitle";
    const newSub: SubtitleTrack = {
      id: `manual_${Date.now()}`,
      label: `Loaded: ${fileName}`,
      language: "EXT",
      source: "external",
      stream_index: null,
      file_path: selected,
    };

    setVideoMeta((prev) => ({
      ...prev,
      subtitles: [...prev.subtitles, newSub],
    }));
    loadSubtitleTrack(activeVideo.path, newSub);
  };

  const playTrack = (track: MediaFile) => {
    setVideoPauseSignal((n) => n + 1);
    setActiveTrack(track);
    setIsPlaying(true);
  };

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !activeTrack) return;
    audio.src = IS_BROWSER_PREVIEW
      ? activeTrack.path
      : convertFileSrc(activeTrack.path);
    audio.volume = muted ? 0 : volume;
    audio.play().catch(() => setIsPlaying(false));
  }, [activeTrack]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = muted ? 0 : volume;
    }
  }, [volume, muted]);

  const togglePlayPause = () => {
    const audio = audioRef.current;
    if (!audio || !activeTrack) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      audio.play().then(() => setIsPlaying(true)).catch(() => {});
    }
  };

  const playNextTrack = () => {
    if (visibleSongs.length === 0) return;
    if (shuffle) {
      const rand = visibleSongs[Math.floor(Math.random() * visibleSongs.length)];
      playTrack(rand);
      return;
    }
    const idx = visibleSongs.findIndex((s) => s.path === activeTrack?.path);
    const next = visibleSongs[(idx + 1) % visibleSongs.length];
    playTrack(next);
  };

  const playPrevTrack = () => {
    if (visibleSongs.length === 0) return;
    if (audioRef.current && audioRef.current.currentTime > 3) {
      audioRef.current.currentTime = 0;
      return;
    }
    const idx = visibleSongs.findIndex((s) => s.path === activeTrack?.path);
    const prev = visibleSongs[(idx - 1 + visibleSongs.length) % visibleSongs.length];
    playTrack(prev);
  };

  const playNextVideo = () => {
    if (!activeVideo || videos.length === 0) return;
    const idx = videos.findIndex((v) => v.path === activeVideo.path);
    if (idx >= 0 && idx + 1 < videos.length) {
      playVideo(videos[idx + 1]);
    }
  };

  return (
    <div className="app-shell">
      {isDragging && (
        <div className="drop-overlay">
          <div className="drop-box">
            <Upload size={48} />
            <h2>Drop Video or Audio Files Here</h2>
            <p>Supports MKV, MP4, AVI, MOV, HEVC, WebM, MP3, FLAC & more</p>
          </div>
        </div>
      )}

      <header className="topbar">
        <div className="brand" onClick={() => setActiveVideo(null)}>
          <div className={`brand-dot ${mode}`}>
            {mode === "video" ? <Film size={16} /> : <Music size={16} />}
          </div>
          <span>Igneel</span>
        </div>

        <div className="mode-toggle">
          <button
            className={`toggle-btn ${mode === "video" ? "active video" : ""}`}
            onClick={() => setMode("video")}
          >
            <Film size={15} /> Video
          </button>
          <button
            className={`toggle-btn ${mode === "music" ? "active music" : ""}`}
            onClick={() => setMode("music")}
          >
            <Music size={15} /> Music
          </button>
        </div>

        <div className="topbar-actions">
          <div className="search-box">
            <Search size={15} className="search-icon" />
            <input
              type="text"
              placeholder={mode === "video" ? "Search videos..." : "Search songs..."}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <button className="add-btn" onClick={handleAddFolder}>
            <FolderPlus size={16} /> Add Folder
          </button>
          {(folders.length > 0 || files.length > 0) && (
            <button
              className="icon-btn"
              title="Clear library"
              onClick={handleClearFolders}
            >
              <Trash2 size={16} />
            </button>
          )}
        </div>
      </header>

      <main className="main-area">
        {files.length === 0 && !scanning ? (
          <div className="empty-state">
            <FolderPlus size={56} className="empty-icon" />
            <h2>Your Offline Media Library is Empty</h2>
            <p>Drag & drop any video/audio file here, or select a folder.</p>
            <button className="primary-cta" onClick={handleAddFolder}>
              <FolderPlus size={18} /> Select Folder
            </button>
          </div>
        ) : scanning ? (
          <div className="empty-state">
            <p>Scanning folders...</p>
          </div>
        ) : mode === "video" ? (
          activeVideo ? (
            <div className={`watch-layout ${theaterMode ? "theater" : ""}`}>
              <div className="watch-primary">
                <button className="back-btn" onClick={() => setActiveVideo(null)}>
                  <ArrowLeft size={16} /> Back to Videos
                </button>
                <div className="video-stage">
                  <IgneelVideoPlayer
                    src={playableVideoUrl}
                    title={activeVideo.name}
                    loadingVideo={loadingVideo}
                    hasNext={videos.length > 1}
                    onNext={playNextVideo}
                    theater={theaterMode}
                    onToggleTheater={() => setTheaterMode((t) => !t)}
                    pauseSignal={videoPauseSignal}
                    chapters={videoMeta.chapters}
                    audioTracks={videoMeta.audio_tracks}
                    selectedAudioIndex={selectedAudioIndex}
                    onSelectAudioTrack={handleSelectAudioTrack}
                    subtitles={videoMeta.subtitles}
                    activeSubId={activeSubId}
                    activeSubUrl={activeSubUrl}
                    onSelectSubtitle={handleSelectSubtitle}
                    onLoadExternalSubtitle={handleLoadExternalSubtitle}
                  />
                </div>
                <h1 className="watch-title">{activeVideo.name}</h1>
                <div className="watch-meta">
                  <span className="channel-badge">{activeVideo.folder}</span>
                  <span>
                    {activeVideo.ext} • {activeVideo.size_mb} MB
                    {videoMeta.subtitles.length > 0 && ` • ${videoMeta.subtitles.length} Subtitles`}
                    {videoMeta.audio_tracks.length > 1 && ` • ${videoMeta.audio_tracks.length} Audio Tracks`}
                  </span>
                </div>
              </div>

              <aside className="up-next">
                <h3>Up Next ({videos.length})</h3>
                <div className="up-next-list">
                  {videos.map((v) => (
                    <div
                      key={v.path}
                      className={`up-next-card ${v.path === activeVideo.path ? "playing" : ""}`}
                      onClick={() => playVideo(v)}
                    >
                      <div className="up-next-thumb">
                        {thumbnails[v.path] ? (
                          <img src={thumbnails[v.path]} alt={v.name} />
                        ) : (
                          <div className="thumb-placeholder">
                            <Film size={20} />
                          </div>
                        )}
                        <span className="ext-tag">{v.ext}</span>
                      </div>
                      <div className="up-next-info">
                        <div className="up-next-name">{v.name}</div>
                        <div className="up-next-sub">
                          {v.folder} • {v.size_mb} MB
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </aside>
            </div>
          ) : (
            <div className="yt-grid-container">
              {videos.length === 0 ? (
                <div className="empty-state">
                  <Film size={44} className="empty-icon" />
                  <p>No video files found. Drag & drop a video or add a folder.</p>
                </div>
              ) : (
                <div className="yt-grid">
                  {videos.map((v) => (
                    <div key={v.path} className="yt-card" onClick={() => playVideo(v)}>
                      <div className="yt-thumb">
                        {thumbnails[v.path] ? (
                          <img src={thumbnails[v.path]} alt={v.name} />
                        ) : (
                          <div className="thumb-placeholder">
                            <Film size={32} />
                          </div>
                        )}
                        <span className="ext-tag">{v.ext}</span>
                      </div>
                      <div className="yt-card-body">
                        <div className="yt-avatar">{v.folder.charAt(0).toUpperCase()}</div>
                        <div className="yt-card-text">
                          <div className="yt-title">{v.name}</div>
                          <div className="yt-sub">{v.folder}</div>
                          <div className="yt-sub">{v.size_mb} MB</div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        ) : (
          <div className="music-layout">
            <aside className="music-sidebar">
              <div className="sidebar-section">
                <div className="sidebar-label">LIBRARY</div>
                <button
                  className={`sidebar-item ${musicFilter === "ALL" ? "active" : ""}`}
                  onClick={() => setMusicFilter("ALL")}
                >
                  <ListMusic size={16} /> All Songs ({allSongs.length})
                </button>
                <button
                  className={`sidebar-item ${musicFilter === "LIKED" ? "active" : ""}`}
                  onClick={() => setMusicFilter("LIKED")}
                >
                  <Heart size={16} /> Liked Songs ({likedPaths.length})
                </button>
              </div>

              <div className="sidebar-section">
                <div className="sidebar-label">FOLDERS</div>
                {musicFolders.map((folder) => (
                  <button
                    key={folder}
                    className={`sidebar-item ${musicFilter === folder ? "active" : ""}`}
                    onClick={() => setMusicFilter(folder)}
                  >
                    <Folder size={16} /> {folder}
                  </button>
                ))}
              </div>
            </aside>

            <section className="music-main">
              <div className="music-hero">
                <div className="hero-art">
                  {musicFilter === "LIKED" ? <Heart size={48} /> : <Music size={48} />}
                </div>
                <div className="hero-info">
                  <span className="hero-type">OFFLINE PLAYLIST</span>
                  <h1>
                    {musicFilter === "ALL"
                      ? "All Local Music"
                      : musicFilter === "LIKED"
                      ? "Liked Songs"
                      : musicFilter}
                  </h1>
                  <p>{visibleSongs.length} tracks</p>
                  {visibleSongs.length > 0 && (
                    <div className="hero-actions">
                      <button
                        className="play-all-btn"
                        onClick={() => playTrack(visibleSongs[0])}
                      >
                        <Play size={18} fill="currentColor" /> Play
                      </button>
                      <button
                        className={`shuffle-pill ${shuffle ? "on" : ""}`}
                        onClick={() => {
                          setShuffle(true);
                          playTrack(
                            visibleSongs[Math.floor(Math.random() * visibleSongs.length)]
                          );
                        }}
                      >
                        <Shuffle size={16} /> Shuffle
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {visibleSongs.length === 0 ? (
                <div className="empty-state">
                  <Music size={44} className="empty-icon" />
                  <p>No audio files found here.</p>
                </div>
              ) : (
                <div className="track-table">
                  <div className="track-row track-header">
                    <span>#</span>
                    <span>TITLE</span>
                    <span>FOLDER</span>
                    <span>FORMAT</span>
                    <span></span>
                  </div>
                  {visibleSongs.map((track, idx) => {
                    const current = activeTrack?.path === track.path;
                    const liked = likedPaths.includes(track.path);
                    return (
                      <div
                        key={track.path}
                        className={`track-row ${current ? "current" : ""}`}
                        onClick={() => playTrack(track)}
                      >
                        <span className="track-num">{current && isPlaying ? "▶" : idx + 1}</span>
                        <span className="track-name">{track.name}</span>
                        <span className="track-folder">{track.folder}</span>
                        <span className="track-ext">{track.ext}</span>
                        <button
                          className={`like-btn ${liked ? "liked" : ""}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleLike(track.path);
                          }}
                        >
                          <Heart size={15} fill={liked ? "currentColor" : "none"} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      <audio
        ref={audioRef}
        onTimeUpdate={() => setCurrentTime(audioRef.current?.currentTime || 0)}
        onLoadedMetadata={() => setDuration(audioRef.current?.duration || 0)}
        onEnded={() => {
          if (repeat && audioRef.current) {
            audioRef.current.currentTime = 0;
            audioRef.current.play();
          } else {
            playNextTrack();
          }
        }}
      />

      {activeTrack && (
        <footer className="player-bar">
          <div className="player-left">
            <div className="mini-art">
              <Music size={18} />
            </div>
            <div className="mini-info">
              <div className="mini-title">{activeTrack.name}</div>
              <div className="mini-sub">{activeTrack.folder}</div>
            </div>
          </div>

          <div className="player-center">
            <div className="player-controls">
              <button
                className={`ctrl-btn ${shuffle ? "active" : ""}`}
                onClick={() => setShuffle((s) => !s)}
              >
                <Shuffle size={16} />
              </button>
              <button className="ctrl-btn" onClick={playPrevTrack}>
                <SkipBack size={18} />
              </button>
              <button className="play-circle" onClick={togglePlayPause}>
                {isPlaying ? <Pause size={18} /> : <Play size={18} fill="currentColor" />}
              </button>
              <button className="ctrl-btn" onClick={playNextTrack}>
                <SkipForward size={18} />
              </button>
              <button
                className={`ctrl-btn ${repeat ? "active" : ""}`}
                onClick={() => setRepeat((r) => !r)}
              >
                <Repeat size={16} />
              </button>
            </div>
            <div className="scrubber">
              <span>{formatTime(currentTime)}</span>
              <input
                type="range"
                min={0}
                max={duration || 0}
                step={0.1}
                value={currentTime}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setCurrentTime(val);
                  if (audioRef.current) audioRef.current.currentTime = val;
                }}
              />
              <span>{formatTime(duration)}</span>
            </div>
          </div>

          <div className="player-right">
            <button className="ctrl-btn" onClick={() => setMuted((m) => !m)}>
              {muted || volume === 0 ? <VolumeX size={18} /> : <Volume2 size={18} />}
            </button>
            <input
              type="range"
              className="vol-slider"
              min={0}
              max={1}
              step={0.01}
              value={muted ? 0 : volume}
              onChange={(e) => {
                setMuted(false);
                setVolume(Number(e.target.value));
              }}
            />
          </div>
        </footer>
      )}
    </div>
  );
}