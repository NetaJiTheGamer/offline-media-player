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
  FilePlus,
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
  Settings,
  X,
  Sliders,
  RotateCcw,
  Copy,
  ClipboardPaste,
  Pencil,
  ChevronRight,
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

interface AppFolder {
  id: string;
  name: string;
  videos: MediaFile[];
  subfolders: AppFolder[];
}

interface VideoMetadata {
  duration: number;
  video_codec: string;
  chapters: ChapterInfo[];
  audio_tracks: AudioTrack[];
  subtitles: SubtitleTrack[];
}

type Mode = "video" | "music";
type SettingsTab = "universal" | "video" | "music";

interface AppSettings {
  defaultMode: Mode;
  smoothTransitions: boolean;
  autoPlayNextVideo: boolean;
  autoLoadSubtitles: boolean;
  defaultVideoSpeed: number;
  defaultTheaterMode: boolean;
  showChaptersStrip: boolean;
  seekStepSeconds: number;
  autoPlayNextTrack: boolean;
  showMusicFormatBadge: boolean;
  musicAmbientGlow: boolean;
}

const DEFAULT_SETTINGS: AppSettings = {
  defaultMode: "video",
  smoothTransitions: true,
  autoPlayNextVideo: true,
  autoLoadSubtitles: true,
  defaultVideoSpeed: 1,
  defaultTheaterMode: false,
  showChaptersStrip: true,
  seekStepSeconds: 10,
  autoPlayNextTrack: true,
  showMusicFormatBadge: true,
  musicAmbientGlow: true,
};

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

function matchesSearch(file: MediaFile, query: string): boolean {
  const cleaned = query.trim().toLowerCase();
  if (!cleaned) return true;
  const tokens = cleaned.split(/\s+/).filter(Boolean);
  const haystack = `${file.name} ${file.folder} ${file.ext}`.toLowerCase();
  return tokens.every((t) => haystack.includes(t));
}

function cloneFolderWithNewIds(folder: AppFolder, suffix = " (Copy)"): AppFolder {
  return {
    id: `fld_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: `${folder.name}${suffix}`,
    videos: [...folder.videos],
    subfolders: folder.subfolders.map((sf) => cloneFolderWithNewIds(sf, "")),
  };
}

function updateFolderTree(
  list: AppFolder[],
  pathIds: string[],
  updater: (target: AppFolder) => AppFolder
): AppFolder[] {
  if (pathIds.length === 0) return list;
  const [head, ...rest] = pathIds;
  return list.map((f) => {
    if (f.id !== head) return f;
    if (rest.length === 0) return updater(f);
    return { ...f, subfolders: updateFolderTree(f.subfolders, rest, updater) };
  });
}

function findFolderByPath(list: AppFolder[], pathIds: string[]): AppFolder | null {
  let currentList = list;
  let found: AppFolder | null = null;
  for (const id of pathIds) {
    found = currentList.find((f) => f.id === id) || null;
    if (!found) return null;
    currentList = found.subfolders;
  }
  return found;
}

function collectBreadcrumbs(list: AppFolder[], pathIds: string[]): { id: string; name: string }[] {
  const crumbs: { id: string; name: string }[] = [];
  let currentList = list;
  for (const id of pathIds) {
    const f = currentList.find((item) => item.id === id);
    if (!f) break;
    crumbs.push({ id: f.id, name: f.name });
    currentList = f.subfolders;
  }
  return crumbs;
}

function CapsuleToggle({
  checked,
  onChange,
  variant = "video",
}: {
  checked: boolean;
  onChange: () => void;
  variant?: "universal" | "video" | "music";
}) {
  return (
    <button
      type="button"
      className={`capsule-toggle ${variant} ${checked ? "on" : "off"}`}
      onClick={onChange}
    >
      <span className="capsule-pill" />
      <span className="capsule-text">{checked ? "ON" : "OFF"}</span>
    </button>
  );
}

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("igneel_settings") || "{}");
      return { ...DEFAULT_SETTINGS, ...saved };
    } catch {
      return DEFAULT_SETTINGS;
    }
  });

  const [mode, setMode] = useState<Mode>(() => settings.defaultMode);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("universal");

  const [folders, setFolders] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("media_folders") || "[]");
    } catch {
      return [];
    }
  });

  // In-app Virtual Folders (Create, Edit, Copy, Paste, Delete)
  const [appFolders, setAppFolders] = useState<AppFolder[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("igneel_app_folders") || "[]");
    } catch {
      return [];
    }
  });
  const [currentFolderPath, setCurrentFolderPath] = useState<string[]>([]);
  const [copiedFolder, setCopiedFolder] = useState<AppFolder | null>(null);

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
  const [theaterMode, setTheaterMode] = useState(settings.defaultTheaterMode);
  const [videoPauseSignal, setVideoPauseSignal] = useState(0);
  const remuxTriedRef = useRef<string>("");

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

  const updateSetting = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
  };

  useEffect(() => {
    localStorage.setItem("igneel_settings", JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
    localStorage.setItem("igneel_app_folders", JSON.stringify(appFolders));
  }, [appFolders]);

  useEffect(() => {
    setTheaterMode(settings.defaultTheaterMode);
  }, [settings.defaultTheaterMode]);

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

  // Native Drag & Drop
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

  // Active folder view
  const currentAppFolder = useMemo(
    () => findFolderByPath(appFolders, currentFolderPath),
    [appFolders, currentFolderPath]
  );
  const breadcrumbs = useMemo(
    () => collectBreadcrumbs(appFolders, currentFolderPath),
    [appFolders, currentFolderPath]
  );

  const visibleSubfolders = useMemo(() => {
    const list = currentAppFolder ? currentAppFolder.subfolders : appFolders;
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter((f) => f.name.toLowerCase().includes(q));
  }, [appFolders, currentAppFolder, search]);

  const videos = useMemo(() => {
    const sourceVideos = currentAppFolder
      ? currentAppFolder.videos
      : files.filter((f) => f.kind === "video");
    return sourceVideos.filter((f) => matchesSearch(f, search));
  }, [files, currentAppFolder, search]);

  // Pause background thumbnail generation while watching a video (zero lag!)
  useEffect(() => {
    if (IS_BROWSER_PREVIEW || activeVideo) return;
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
  }, [videos, activeVideo]);

  const allSongs = useMemo(() => files.filter((f) => f.kind === "audio"), [files]);

  const musicFolders = useMemo(() => {
    const set = new Set(allSongs.map((s) => s.folder));
    return Array.from(set).sort();
  }, [allSongs]);

  const visibleSongs = useMemo(() => {
    return allSongs.filter((s) => {
      if (musicFilter === "LIKED" && !likedPaths.includes(s.path)) return false;
      if (musicFilter !== "ALL" && musicFilter !== "LIKED" && s.folder !== musicFilter) {
        return false;
      }
      return matchesSearch(s, search);
    });
  }, [allSongs, musicFilter, likedPaths, search]);

  // ================= IN-APP FOLDER ACTIONS =================
  const handleCreateFolder = () => {
    const name = window.prompt("Enter new folder name:");
    if (!name || !name.trim()) return;
    const newFolder: AppFolder = {
      id: `fld_${Date.now()}`,
      name: name.trim(),
      videos: [],
      subfolders: [],
    };
    if (currentFolderPath.length === 0) {
      setAppFolders((prev) => [...prev, newFolder]);
    } else {
      setAppFolders((prev) =>
        updateFolderTree(prev, currentFolderPath, (target) => ({
          ...target,
          subfolders: [...target.subfolders, newFolder],
        }))
      );
    }
  };

  const handleRenameFolder = (folderId: string, currentName: string) => {
    const nextName = window.prompt("Rename folder:", currentName);
    if (!nextName || !nextName.trim()) return;
    if (currentFolderPath.length === 0) {
      setAppFolders((prev) =>
        prev.map((f) => (f.id === folderId ? { ...f, name: nextName.trim() } : f))
      );
    } else {
      setAppFolders((prev) =>
        updateFolderTree(prev, currentFolderPath, (target) => ({
          ...target,
          subfolders: target.subfolders.map((sf) =>
            sf.id === folderId ? { ...sf, name: nextName.trim() } : sf
          ),
        }))
      );
    }
  };

  const handleDeleteFolder = (folderId: string) => {
    if (currentFolderPath.length === 0) {
      setAppFolders((prev) => prev.filter((f) => f.id !== folderId));
    } else {
      setAppFolders((prev) =>
        updateFolderTree(prev, currentFolderPath, (target) => ({
          ...target,
          subfolders: target.subfolders.filter((sf) => sf.id !== folderId),
        }))
      );
    }
  };

  const handleCopyFolder = (folder: AppFolder) => {
    setCopiedFolder(folder);
  };

  const handlePasteFolder = () => {
    if (!copiedFolder) return;
    const pasted = cloneFolderWithNewIds(copiedFolder, " (Copy)");
    if (currentFolderPath.length === 0) {
      setAppFolders((prev) => [...prev, pasted]);
    } else {
      setAppFolders((prev) =>
        updateFolderTree(prev, currentFolderPath, (target) => ({
          ...target,
          subfolders: [...target.subfolders, pasted],
        }))
      );
    }
  };

  // Add individual video files (shows video files directly)
  const handleAddVideoFiles = async () => {
    if (IS_BROWSER_PREVIEW) {
      alert("Browser Preview Mode: File picker works in the Windows .exe.");
      return;
    }
    const selected = await open({
      multiple: true,
      filters: [
        {
          name: "Videos",
          extensions: ["mp4", "mkv", "webm", "mov", "avi", "m4v", "flv", "wmv", "ts"],
        },
      ],
    });
    if (!selected) return;
    const paths = Array.isArray(selected) ? selected : [selected];
    const inspected = await invoke<MediaFile[]>("inspect_dropped_paths", { paths });
    const onlyVideos = inspected.filter((f) => f.kind === "video");
    if (onlyVideos.length === 0) return;

    if (currentFolderPath.length === 0) {
      setFiles((prev) => {
        const map = new Map(prev.map((f) => [f.path, f]));
        onlyVideos.forEach((v) => map.set(v.path, v));
        return Array.from(map.values());
      });
    } else {
      setAppFolders((prev) =>
        updateFolderTree(prev, currentFolderPath, (target) => {
          const map = new Map(target.videos.map((v) => [v.path, v]));
          onlyVideos.forEach((v) => map.set(v.path, v));
          return { ...target, videos: Array.from(map.values()) };
        })
      );
    }
  };

  // Add a whole PC folder (shows as a matching folder with its videos inside)
  const handleAddFolder = async () => {
    if (IS_BROWSER_PREVIEW) {
      alert("Browser Preview Mode: Sample media is already loaded. Folder picker works in the Windows .exe.");
      return;
    }
    const selected = await open({ directory: true, multiple: true });
    if (!selected) return;
    const incoming = Array.isArray(selected) ? selected : [selected];

    if (mode === "video") {
      for (const dirPath of incoming) {
        const scanned = await invoke<MediaFile[]>("scan_folders", { folders: [dirPath] });
        const dirVideos = scanned.filter((f) => f.kind === "video");
        const folderName = dirPath.split(/[\\/]/).filter(Boolean).pop() || "Folder";
        const newSub: AppFolder = {
          id: `fld_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: folderName,
          videos: dirVideos,
          subfolders: [],
        };
        if (currentFolderPath.length === 0) {
          setAppFolders((prev) => [...prev, newSub]);
        } else {
          setAppFolders((prev) =>
            updateFolderTree(prev, currentFolderPath, (target) => ({
              ...target,
              subfolders: [...target.subfolders, newSub],
            }))
          );
        }
      }
    }

    setFolders((prev) => Array.from(new Set([...prev, ...incoming])));
  };

  const handleRemoveFolder = (folderPath: string) => {
    setFolders((prev) => prev.filter((f) => f !== folderPath));
  };

  const handleClearFolders = () => {
    setFolders([]);
    setAppFolders([]);
    setCurrentFolderPath([]);
    setFiles(IS_BROWSER_PREVIEW ? MOCK_FILES : []);
    setActiveVideo(null);
    setActiveTrack(null);
    setIsPlaying(false);
  };

  const handleResetSettings = () => {
    setSettings(DEFAULT_SETTINGS);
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

  // INSTANT PLAYBACK: Stream immediately, probe metadata asynchronously in background
  const playVideo = async (v: MediaFile, audioIndex = 0) => {
    if (audioRef.current) {
      audioRef.current.pause();
      setIsPlaying(false);
    }
    setActiveVideo(v);
    setSelectedAudioIndex(audioIndex);
    setActiveSubId(null);
    setActiveSubUrl(null);
    remuxTriedRef.current = "";

    if (IS_BROWSER_PREVIEW) {
      setVideoMeta(MOCK_META);
      setPlayableVideoUrl(v.path);
      return;
    }

    // If switching to secondary audio track, remux via FFmpeg
    if (audioIndex > 0) {
      setLoadingVideo(true);
      try {
        const readyPath = await invoke<string>("prepare_video", {
          path: v.path,
          videoCodec: videoMeta.video_codec,
          audioIndex,
        });
        setPlayableVideoUrl(convertFileSrc(readyPath));
      } catch {
        setPlayableVideoUrl(convertFileSrc(v.path));
      } finally {
        setLoadingVideo(false);
      }
      return;
    }

    // Start playing immediately with ZERO wait!
    setLoadingVideo(false);
    setPlayableVideoUrl(convertFileSrc(v.path));

    // Probe chapters, audio tracks, and subtitles in the background
    invoke<VideoMetadata>("probe_video", { path: v.path })
      .then((meta) => {
        setVideoMeta(meta);
        if (settings.autoLoadSubtitles && meta.subtitles.length > 0) {
          loadSubtitleTrack(v.path, meta.subtitles[0]);
        }
      })
      .catch(() => {});
  };

  // Automatic fallback if native video element cannot decode format (e.g., HEVC/AVI)
  const handleVideoPlaybackError = async () => {
    if (!activeVideo || IS_BROWSER_PREVIEW) return;
    if (remuxTriedRef.current === activeVideo.path) return;
    remuxTriedRef.current = activeVideo.path;
    setLoadingVideo(true);
    try {
      const readyPath = await invoke<string>("prepare_video", {
        path: activeVideo.path,
        videoCodec: videoMeta.video_codec || "unknown",
        audioIndex: selectedAudioIndex,
      });
      setPlayableVideoUrl(convertFileSrc(readyPath));
    } catch {
      // Fallback failed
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

  const switchMode = (newMode: Mode) => {
    if (newMode === mode) return;
    setMode(newMode);
    setSearch("");
  };

  return (
    <div className={`app-shell mode-${mode}`}>
      {isDragging && (
        <div className="drop-overlay">
          <div className="drop-box">
            <Upload size={48} />
            <h2>Drop Video or Audio Files Here</h2>
            <p>Supports MKV, MP4, AVI, MOV, HEVC, WebM, MP3, FLAC & more</p>
          </div>
        </div>
      )}

      {/* Top Bar */}
      <header className="topbar">
        <div className="topbar-left">
          <div
            className="brand"
            onClick={() => {
              setActiveVideo(null);
              setCurrentFolderPath([]);
            }}
          >
            <div className={`brand-dot ${mode}`}>
              {mode === "video" ? <Film size={16} /> : <Music size={16} />}
            </div>
            <span>Igneel</span>
          </div>
        </div>

        <div className="topbar-center">
          <div className="search-box">
            <Search size={16} className="search-icon" />
            <input
              type="text"
              placeholder={
                mode === "video"
                  ? "Search videos, folders, formats..."
                  : "Search songs, folders, formats..."
              }
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button
                className="search-clear"
                onClick={() => setSearch("")}
                title="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        <div className="topbar-right">
          <div className="mode-toggle">
            <button
              className={`toggle-btn ${mode === "video" ? "active video" : ""}`}
              onClick={() => switchMode("video")}
            >
              <Film size={14} /> Video
            </button>
            <button
              className={`toggle-btn ${mode === "music" ? "active music" : ""}`}
              onClick={() => switchMode("music")}
            >
              <Music size={14} /> Music
            </button>
          </div>

          <button className="add-btn" onClick={handleAddFolder}>
            <FolderPlus size={16} /> Add Folder
          </button>

          <button
            className={`settings-gear-btn ${settingsModalOpen ? "active" : ""}`}
            onClick={() => setSettingsModalOpen(true)}
            title="Settings"
          >
            <Settings size={18} />
          </button>
        </div>
      </header>

      {/* Main View */}
      <main
        key={mode}
        className={`main-area ${settings.smoothTransitions ? "mode-fade" : ""}`}
      >
        {scanning ? (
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
                    onPlaybackError={handleVideoPlaybackError}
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
                    autoPlayNext={settings.autoPlayNextVideo}
                    showChapters={settings.showChaptersStrip}
                    defaultSpeed={settings.defaultVideoSpeed}
                    seekStep={settings.seekStepSeconds}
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
              {/* Folder Manager Toolbar & Breadcrumbs */}
              <div className="folder-toolbar">
                <div className="breadcrumbs">
                  <button
                    className={`crumb-btn ${currentFolderPath.length === 0 ? "active" : ""}`}
                    onClick={() => setCurrentFolderPath([])}
                  >
                    Library
                  </button>
                  {breadcrumbs.map((c, idx) => (
                    <span key={c.id} className="crumb-wrap">
                      <ChevronRight size={14} className="crumb-sep" />
                      <button
                        className={`crumb-btn ${
                          idx === breadcrumbs.length - 1 ? "active" : ""
                        }`}
                        onClick={() =>
                          setCurrentFolderPath(currentFolderPath.slice(0, idx + 1))
                        }
                      >
                        {c.name}
                      </button>
                    </span>
                  ))}
                </div>

                <div className="folder-toolbar-actions">
                  <button className="toolbar-btn" onClick={handleCreateFolder}>
                    <FolderPlus size={14} /> New Folder
                  </button>
                  <button className="toolbar-btn" onClick={handleAddVideoFiles}>
                    <FilePlus size={14} /> Add Video File
                  </button>
                  {copiedFolder && (
                    <button className="toolbar-btn accent" onClick={handlePasteFolder}>
                      <ClipboardPaste size={14} /> Paste "{copiedFolder.name}"
                    </button>
                  )}
                </div>
              </div>

              {/* In-App Folders Grid */}
              {visibleSubfolders.length > 0 && (
                <div className="app-folders-grid">
                  {visibleSubfolders.map((fld) => (
                    <div
                      key={fld.id}
                      className="app-folder-card"
                      onClick={() => setCurrentFolderPath([...currentFolderPath, fld.id])}
                    >
                      <div className="app-folder-left">
                        <Folder size={22} className="app-folder-icon" />
                        <div className="app-folder-info">
                          <div className="app-folder-name">{fld.name}</div>
                          <div className="app-folder-meta">
                            {fld.videos.length} videos
                            {fld.subfolders.length > 0
                              ? ` • ${fld.subfolders.length} folders`
                              : ""}
                          </div>
                        </div>
                      </div>
                      <div
                        className="app-folder-actions"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          title="Rename"
                          onClick={() => handleRenameFolder(fld.id, fld.name)}
                        >
                          <Pencil size={13} />
                        </button>
                        <button title="Copy" onClick={() => handleCopyFolder(fld)}>
                          <Copy size={13} />
                        </button>
                        <button
                          title="Delete"
                          className="del"
                          onClick={() => handleDeleteFolder(fld.id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Videos Grid */}
              {videos.length === 0 && visibleSubfolders.length === 0 ? (
                <div className="empty-state">
                  <Film size={48} className="empty-icon" />
                  <h2>
                    {currentAppFolder
                      ? `"${currentAppFolder.name}" is Empty`
                      : "Your Video Library is Empty"}
                  </h2>
                  <p>
                    {search
                      ? `No videos matching "${search}"`
                      : "Drag & drop videos, create a folder, or add a video file."}
                  </p>
                  <div className="empty-actions">
                    <button className="primary-cta" onClick={handleAddVideoFiles}>
                      <FilePlus size={17} /> Add Video File
                    </button>
                    <button className="secondary-btn" onClick={handleAddFolder}>
                      <FolderPlus size={17} /> Add PC Folder
                    </button>
                  </div>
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
          /* ================= MODERNIZED MUSIC UI ================= */
          <div className="music-layout">
            <aside className="music-sidebar">
              <div className="sidebar-section">
                <div className="sidebar-label">YOUR LIBRARY</div>
                <button
                  className={`sidebar-item ${musicFilter === "ALL" ? "active" : ""}`}
                  onClick={() => setMusicFilter("ALL")}
                >
                  <ListMusic size={16} />
                  <span>All Songs</span>
                  <span className="sidebar-count">{allSongs.length}</span>
                </button>
                <button
                  className={`sidebar-item ${musicFilter === "LIKED" ? "active" : ""}`}
                  onClick={() => setMusicFilter("LIKED")}
                >
                  <Heart size={16} />
                  <span>Liked Songs</span>
                  <span className="sidebar-count">{likedPaths.length}</span>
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
                    <Folder size={16} />
                    <span>{folder}</span>
                  </button>
                ))}
              </div>
            </aside>

            <section className="music-main">
              <div
                className={`music-hero ${settings.musicAmbientGlow ? "ambient-glow" : ""}`}
              >
                <div className={`hero-art ${musicFilter === "LIKED" ? "liked-art" : ""}`}>
                  {musicFilter === "LIKED" ? <Heart size={52} /> : <Music size={52} />}
                </div>
                <div className="hero-info">
                  <span className="hero-type">OFFLINE COLLECTION</span>
                  <h1>
                    {musicFilter === "ALL"
                      ? "All Local Music"
                      : musicFilter === "LIKED"
                      ? "Liked Songs"
                      : musicFilter}
                  </h1>
                  <p>
                    {visibleSongs.length} {visibleSongs.length === 1 ? "track" : "tracks"}
                    {search ? ` matching "${search}"` : ""}
                  </p>
                  {visibleSongs.length > 0 && (
                    <div className="hero-actions">
                      <button
                        className="play-all-btn"
                        onClick={() => playTrack(visibleSongs[0])}
                      >
                        <Play size={18} fill="currentColor" /> Play All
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
                  <p>
                    {search
                      ? `No songs matching "${search}"`
                      : "No audio files found here."}
                  </p>
                </div>
              ) : (
                <div className="track-table">
                  <div className="track-row track-header">
                    <span>#</span>
                    <span>TITLE</span>
                    <span>FOLDER</span>
                    <span>{settings.showMusicFormatBadge ? "FORMAT" : ""}</span>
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
                        <span className="track-num-cell">
                          {current && isPlaying ? (
                            <span className="eq-bars">
                              <i />
                              <i />
                              <i />
                            </span>
                          ) : (
                            <>
                              <span className="track-index">{idx + 1}</span>
                              <Play size={14} fill="currentColor" className="track-hover-play" />
                            </>
                          )}
                        </span>
                        <div className="track-title-cell">
                          <div className="track-avatar">
                            <Music size={14} />
                          </div>
                          <span className="track-name">{track.name}</span>
                        </div>
                        <span className="track-folder">{track.folder}</span>
                        <span>
                          {settings.showMusicFormatBadge && (
                            <span className="format-pill">{track.ext}</span>
                          )}
                        </span>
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

      {/* ================= FULL-SCREEN SETTINGS ================= */}
      {settingsModalOpen && (
        <div className="fullscreen-settings">
          <div className="fs-settings-header">
            <div className="modal-title">
              <Sliders size={20} />
              <h2>Igneel Settings</h2>
            </div>

            <div className="settings-tabs">
              <button
                className={`settings-tab ${settingsTab === "universal" ? "active" : ""}`}
                onClick={() => setSettingsTab("universal")}
              >
                <Sliders size={15} /> Universal
              </button>
              <button
                className={`settings-tab ${settingsTab === "video" ? "active video" : ""}`}
                onClick={() => setSettingsTab("video")}
              >
                <Film size={15} /> Video
              </button>
              <button
                className={`settings-tab ${settingsTab === "music" ? "active music" : ""}`}
                onClick={() => setSettingsTab("music")}
              >
                <Music size={15} /> Music
              </button>
            </div>

            <button
              className="fs-close-btn"
              onClick={() => setSettingsModalOpen(false)}
            >
              <X size={18} /> Close
            </button>
          </div>

          <div className="fs-settings-body">
            <div className="fs-settings-inner">
              {settingsTab === "universal" && (
                <div className="settings-group">
                  <div className="settings-section-title">
                    Added PC Folders ({folders.length})
                  </div>
                  {folders.length === 0 ? (
                    <div className="folder-empty-card">
                      <span>No PC folders added yet.</span>
                      <button className="small-btn" onClick={handleAddFolder}>
                        <FolderPlus size={14} /> Add Folder
                      </button>
                    </div>
                  ) : (
                    <div className="folder-list">
                      {folders.map((fp) => (
                        <div key={fp} className="folder-item">
                          <Folder size={16} className="folder-item-icon" />
                          <span className="folder-path" title={fp}>
                            {fp}
                          </span>
                          <button
                            className="folder-remove-btn"
                            onClick={() => handleRemoveFolder(fp)}
                            title="Remove folder"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="settings-divider" />
                  <div className="settings-section-title">General</div>

                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Default Startup Mode</div>
                      <div className="setting-desc">Choose which player opens first</div>
                    </div>
                    <select
                      className="setting-select"
                      value={settings.defaultMode}
                      onChange={(e) =>
                        updateSetting("defaultMode", e.target.value as Mode)
                      }
                    >
                      <option value="video">Video Player</option>
                      <option value="music">Music Player</option>
                    </select>
                  </div>

                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Smooth Mode Transitions</div>
                      <div className="setting-desc">Fade smoothly when switching Video & Music</div>
                    </div>
                    <CapsuleToggle
                      variant="universal"
                      checked={settings.smoothTransitions}
                      onChange={() =>
                        updateSetting("smoothTransitions", !settings.smoothTransitions)
                      }
                    />
                  </div>

                  <div className="settings-divider" />
                  <div className="settings-actions-row">
                    <button className="danger-btn" onClick={handleClearFolders}>
                      <Trash2 size={14} /> Clear All Folders
                    </button>
                    <button className="secondary-btn" onClick={handleResetSettings}>
                      <RotateCcw size={14} /> Reset Defaults
                    </button>
                  </div>
                </div>
              )}

              {settingsTab === "video" && (
                <div className="settings-group">
                  <div className="settings-section-title">Video Playback</div>

                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Auto-Play Next Video</div>
                      <div className="setting-desc">Automatically play the next video in Up Next</div>
                    </div>
                    <CapsuleToggle
                      variant="video"
                      checked={settings.autoPlayNextVideo}
                      onChange={() =>
                        updateSetting("autoPlayNextVideo", !settings.autoPlayNextVideo)
                      }
                    />
                  </div>

                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Auto-Load Subtitles</div>
                      <div className="setting-desc">Automatically enable the first embedded or .srt subtitle</div>
                    </div>
                    <CapsuleToggle
                      variant="video"
                      checked={settings.autoLoadSubtitles}
                      onChange={() =>
                        updateSetting("autoLoadSubtitles", !settings.autoLoadSubtitles)
                      }
                    />
                  </div>

                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Show Chapters Strip</div>
                      <div className="setting-desc">Display chapter preview cards below the video</div>
                    </div>
                    <CapsuleToggle
                      variant="video"
                      checked={settings.showChaptersStrip}
                      onChange={() =>
                        updateSetting("showChaptersStrip", !settings.showChaptersStrip)
                      }
                    />
                  </div>

                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Default Theater Mode</div>
                      <div className="setting-desc">Open videos in wide theater layout by default</div>
                    </div>
                    <CapsuleToggle
                      variant="video"
                      checked={settings.defaultTheaterMode}
                      onChange={() =>
                        updateSetting("defaultTheaterMode", !settings.defaultTheaterMode)
                      }
                    />
                  </div>

                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Default Playback Speed</div>
                      <div className="setting-desc">Starting speed for all videos</div>
                    </div>
                    <select
                      className="setting-select"
                      value={settings.defaultVideoSpeed}
                      onChange={(e) =>
                        updateSetting("defaultVideoSpeed", Number(e.target.value))
                      }
                    >
                      <option value={0.5}>0.5x</option>
                      <option value={0.75}>0.75x</option>
                      <option value={1}>Normal (1x)</option>
                      <option value={1.25}>1.25x</option>
                      <option value={1.5}>1.5x</option>
                      <option value={2}>2x</option>
                    </select>
                  </div>

                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Arrow Key / Double-Click Seek</div>
                      <div className="setting-desc">Seconds skipped when seeking forward or back</div>
                    </div>
                    <select
                      className="setting-select"
                      value={settings.seekStepSeconds}
                      onChange={(e) =>
                        updateSetting("seekStepSeconds", Number(e.target.value))
                      }
                    >
                      <option value={5}>5 seconds</option>
                      <option value={10}>10 seconds</option>
                      <option value={15}>15 seconds</option>
                      <option value={30}>30 seconds</option>
                    </select>
                  </div>
                </div>
              )}

              {settingsTab === "music" && (
                <div className="settings-group">
                  <div className="settings-section-title">Music Playback & Visuals</div>

                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Auto-Play Next Song</div>
                      <div className="setting-desc">Continue playing the next track when one ends</div>
                    </div>
                    <CapsuleToggle
                      variant="music"
                      checked={settings.autoPlayNextTrack}
                      onChange={() =>
                        updateSetting("autoPlayNextTrack", !settings.autoPlayNextTrack)
                      }
                    />
                  </div>

                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Ambient Header Glow</div>
                      <div className="setting-desc">Subtle gradient glow behind the playlist banner</div>
                    </div>
                    <CapsuleToggle
                      variant="music"
                      checked={settings.musicAmbientGlow}
                      onChange={() =>
                        updateSetting("musicAmbientGlow", !settings.musicAmbientGlow)
                      }
                    />
                  </div>

                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Show Audio Format Badges</div>
                      <div className="setting-desc">Display FLAC / MP3 / WAV pills in the tracklist</div>
                    </div>
                    <CapsuleToggle
                      variant="music"
                      checked={settings.showMusicFormatBadge}
                      onChange={() =>
                        updateSetting(
                          "showMusicFormatBadge",
                          !settings.showMusicFormatBadge
                        )
                      }
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <audio
        ref={audioRef}
        onTimeUpdate={() => setCurrentTime(audioRef.current?.currentTime || 0)}
        onLoadedMetadata={() => setDuration(audioRef.current?.duration || 0)}
        onEnded={() => {
          if (repeat && audioRef.current) {
            audioRef.current.currentTime = 0;
            audioRef.current.play();
          } else if (settings.autoPlayNextTrack) {
            playNextTrack();
          } else {
            setIsPlaying(false);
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