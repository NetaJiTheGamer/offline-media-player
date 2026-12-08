import { useState, useEffect, useRef, useMemo } from "react";
import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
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
} from "lucide-react";
import "./App.css";

interface MediaFile {
  path: string;
  name: string;
  folder: string;
  ext: string;
  kind: "video" | "audio";
  size_mb: number;
}

type Mode = "video" | "music";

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
  const [files, setFiles] = useState<MediaFile[]>([]);
  const [search, setSearch] = useState("");
  const [scanning, setScanning] = useState(false);

  // Video state
  const [activeVideo, setActiveVideo] = useState<MediaFile | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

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

  const videos = useMemo(() => {
    const q = search.trim().toLowerCase();
    return files.filter(
      (f) =>
        f.kind === "video" &&
        (!q || f.name.toLowerCase().includes(q) || f.folder.toLowerCase().includes(q))
    );
  }, [files, search]);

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
    const selected = await open({ directory: true, multiple: true });
    if (!selected) return;
    const incoming = Array.isArray(selected) ? selected : [selected];
    setFolders((prev) => Array.from(new Set([...prev, ...incoming])));
  };

  const handleClearFolders = () => {
    setFolders([]);
    setActiveVideo(null);
    setActiveTrack(null);
    setIsPlaying(false);
  };

  const toggleLike = (path: string) => {
    setLikedPaths((prev) =>
      prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path]
    );
  };

  // Start a video (pauses music automatically)
  const playVideo = (v: MediaFile) => {
    if (audioRef.current) {
      audioRef.current.pause();
      setIsPlaying(false);
    }
    setActiveVideo(v);
  };

  // Start a song (pauses video automatically)
  const playTrack = (track: MediaFile) => {
    if (videoRef.current) {
      videoRef.current.pause();
    }
    setActiveTrack(track);
    setIsPlaying(true);
  };

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !activeTrack) return;
    audio.src = convertFileSrc(activeTrack.path);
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
      {/* Persistent Top Bar */}
      <header className="topbar">
        <div className="brand" onClick={() => setActiveVideo(null)}>
          <div className={`brand-dot ${mode}`}>
            {mode === "video" ? <Film size={16} /> : <Music size={16} />}
          </div>
          <span>OfflineHub</span>
        </div>

        {/* Center Video / Music Toggle */}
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

        {/* Search + Add Folder */}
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
          {folders.length > 0 && (
            <button
              className="icon-btn"
              title="Clear all folders"
              onClick={handleClearFolders}
            >
              <Trash2 size={16} />
            </button>
          )}
        </div>
      </header>

      {/* Main Content Area */}
      <main className="main-area">
        {folders.length === 0 ? (
          <div className="empty-state">
            <FolderPlus size={56} className="empty-icon" />
            <h2>Your Offline Media Library is Empty</h2>
            <p>Select your local Videos or Music folder to load your library instantly.</p>
            <button className="primary-cta" onClick={handleAddFolder}>
              <FolderPlus size={18} /> Select Folder
            </button>
          </div>
        ) : scanning ? (
          <div className="empty-state">
            <p>Scanning folders...</p>
          </div>
        ) : mode === "video" ? (
          /* ================= VIDEO MODE (YOUTUBE UI) ================= */
          activeVideo ? (
            <div className="watch-layout">
              <div className="watch-primary">
                <button className="back-btn" onClick={() => setActiveVideo(null)}>
                  <ArrowLeft size={16} /> Back to Videos
                </button>
                <div className="video-stage">
                  <video
                    ref={videoRef}
                    key={activeVideo.path}
                    src={convertFileSrc(activeVideo.path)}
                    controls
                    autoPlay
                    onEnded={playNextVideo}
                  />
                </div>
                <h1 className="watch-title">{activeVideo.name}</h1>
                <div className="watch-meta">
                  <span className="channel-badge">{activeVideo.folder}</span>
                  <span>
                    {activeVideo.ext} • {activeVideo.size_mb} MB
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
                        <video src={convertFileSrc(v.path)} preload="metadata" muted />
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
                  <p>No video files found in your selected folders.</p>
                </div>
              ) : (
                <div className="yt-grid">
                  {videos.map((v) => (
                    <div key={v.path} className="yt-card" onClick={() => playVideo(v)}>
                      <div className="yt-thumb">
                        <video src={convertFileSrc(v.path)} preload="metadata" muted />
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
          /* ================= MUSIC MODE (SPOTIFY + YT DARK UI) ================= */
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

      {/* Hidden Audio Element + Persistent Spotify-Style Bottom Player */}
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