import { useState, useEffect, useRef, useMemo, useCallback } from "react";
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
  Star,
  Tag,
  Plus,
  Clock,
  LayoutGrid,
  List,
  Sparkles,
  Speaker,
  Mic2,
  ListPlus,
  ListOrdered,
  FileAudio,
} from "lucide-react";
import IgneelVideoPlayer, {
  ChapterInfo,
  AudioTrack,
  SubtitleTrack,
  AudioChannelMode,
  applyAudioPipeline,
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

interface MusicPlaylist {
  id: string;
  name: string;
  trackPaths: string[];
}

interface MusicQueue {
  id: string;
  name: string;
  trackPaths: string[];
}

interface LyricLine {
  time: number;
  text: string;
}

interface VideoMetadata {
  duration: number;
  video_codec: string;
  chapters: ChapterInfo[];
  audio_tracks: AudioTrack[];
  subtitles: SubtitleTrack[];
}

interface InputModalState {
  title: string;
  placeholder: string;
  confirmLabel: string;
  onConfirm: (value: string) => void;
}

interface ConfirmModalState {
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
}

interface ContextMenuState {
  x: number;
  y: number;
  track: MediaFile;
}

type Mode = "video" | "music";
type SettingsTab = "universal" | "video" | "music";
type FolderViewMode = "thumbnail" | "simple";
type VideoEnhanceMode = "off" | "auto" | "custom";
type ShuffleScope = "current" | "all";
type EqPresetName =
  | "flat"
  | "movie"
  | "music"
  | "bass"
  | "vocal"
  | "treble"
  | "night"
  | "custom";

const EQ_PRESETS: Record<Exclude<EqPresetName, "custom">, { label: string; gains: number[] }> = {
  flat: { label: "Flat (Default)", gains: [0, 0, 0, 0, 0] },
  movie: { label: "Movie Mode", gains: [4, 2, 1, 3, 2] },
  music: { label: "Music Mode", gains: [3, 1, 0, 2, 4] },
  bass: { label: "Bass Boost", gains: [7, 4, 0, 0, 1] },
  vocal: { label: "Vocal Clarity", gains: [-2, 1, 5, 3, 1] },
  treble: { label: "Treble Boost", gains: [0, 0, 1, 4, 6] },
  night: { label: "Night Mode (Soft)", gains: [-4, -1, 2, 0, -3] },
};

const EQ_BAND_LABELS = ["60Hz", "230Hz", "910Hz", "3.6kHz", "14kHz"];

interface AppSettings {
  defaultMode: Mode;
  smoothTransitions: boolean;
  defaultFolderView: FolderViewMode;
  autoPauseOnModeSwitch: boolean;
  showMusicBarInVideoMode: boolean;
  showVideoPopupInMusicMode: boolean;
  // Video
  showRecentWatch: boolean;
  autoPlayNextVideo: boolean;
  autoLoadSubtitles: boolean;
  defaultVideoSpeed: number;
  defaultTheaterMode: boolean;
  showChaptersStrip: boolean;
  seekStepSeconds: number;
  videoEnhanceMode: VideoEnhanceMode;
  videoBrightness: number;
  videoContrast: number;
  videoSaturation: number;
  // Music & Shared Audio EQ
  autoPlayNextTrack: boolean;
  showMusicFormatBadge: boolean;
  musicAmbientGlow: boolean;
  shuffleScope: ShuffleScope;
  eqPreset: EqPresetName;
  eqCustomGains: number[];
  audioChannelMode: AudioChannelMode;
}

const DEFAULT_SETTINGS: AppSettings = {
  defaultMode: "video",
  smoothTransitions: true,
  defaultFolderView: "thumbnail",
  autoPauseOnModeSwitch: false,
  showMusicBarInVideoMode: true,
  showVideoPopupInMusicMode: true,
  showRecentWatch: true,
  autoPlayNextVideo: true,
  autoLoadSubtitles: true,
  defaultVideoSpeed: 1,
  defaultTheaterMode: false,
  showChaptersStrip: true,
  seekStepSeconds: 10,
  videoEnhanceMode: "off",
  videoBrightness: 100,
  videoContrast: 100,
  videoSaturation: 100,
  autoPlayNextTrack: true,
  showMusicFormatBadge: true,
  musicAmbientGlow: true,
  shuffleScope: "current",
  eqPreset: "flat",
  eqCustomGains: [0, 0, 0, 0, 0],
  audioChannelMode: "stereo",
};

const IS_BROWSER_PREVIEW =
  typeof window !== "undefined" &&
  !(window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;

const MOCK_FILES: MediaFile[] = [
  {
    path: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4",
    name: "Big Buck Bunny - 4K HDR Demo",
    folder: "Movies",
    ext: "MP4",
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
};

const MOCK_LRC = `[00:00.50] Welcome to Igneel Synced Lyrics
[00:04.00] Drop any .lrc file next to your song
[00:08.50] Or click Load .LRC right inside the player
[00:13.00] Click any lyric line to jump straight to that moment
[00:18.00] Enjoy smooth Spotify-style offline playback`;

const MOCK_META: VideoMetadata = {
  duration: 596,
  video_codec: "h264",
  chapters: [
    {
      id: 0,
      title: "Intro & Forest Morning",
      start: 0,
      end: 120,
      thumb: "https://peach.blender.org/wp-content/uploads/title_anouncement.jpg?x11217",
    },
    {
      id: 1,
      title: "The Three Rodents",
      start: 120,
      end: 290,
      thumb: "https://upload.wikimedia.org/wikipedia/commons/e/e8/Elephants_Dream_s5_both.jpg",
    },
  ],
  audio_tracks: [
    { index: 0, stream_index: 1, language: "ENG", title: "English 5.1", codec: "aac" },
    { index: 1, stream_index: 2, language: "JPN", title: "Japanese Stereo", codec: "aac" },
  ],
  subtitles: [],
};

function parseLrc(raw: string): LyricLine[] {
  const lines: LyricLine[] = [];
  const regex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;
  for (const row of raw.split(/\r?\n/)) {
    const matches = Array.from(row.matchAll(regex));
    const text = row.replace(regex, "").trim();
    if (matches.length === 0) {
      if (text) lines.push({ time: -1, text });
      continue;
    }
    for (const m of matches) {
      const min = parseInt(m[1], 10);
      const sec = parseInt(m[2], 10);
      const ms = m[3] ? parseInt(m[3].padEnd(3, "0"), 10) : 0;
      const time = min * 60 + sec + ms / 1000;
      lines.push({ time, text: text || "♪" });
    }
  }
  return lines.sort((a, b) => a.time - b.time);
}

function formatTime(sec: number): string {
  if (!isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

function matchesSearch(file: MediaFile, query: string, tags: string[] = []): boolean {
  const cleaned = query.trim().toLowerCase();
  if (!cleaned) return false;
  const tokens = cleaned.split(/\s+/).filter(Boolean);
  const haystack = `${file.name} ${file.folder} ${file.ext} ${tags.join(" ")}`.toLowerCase();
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

function removeVideoFromFolderTree(list: AppFolder[], videoPath: string): AppFolder[] {
  return list.map((f) => ({
    ...f,
    videos: f.videos.filter((v) => v.path !== videoPath),
    subfolders: removeVideoFromFolderTree(f.subfolders, videoPath),
  }));
}

function addVideoToFolderById(list: AppFolder[], folderId: string, video: MediaFile): AppFolder[] {
  return list.map((f) => {
    if (f.id === folderId) {
      const exists = f.videos.some((v) => v.path === video.path);
      return exists ? f : { ...f, videos: [...f.videos, video] };
    }
    return { ...f, subfolders: addVideoToFolderById(f.subfolders, folderId, video) };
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

function getFirstFolderThumb(folder: AppFolder, thumbs: Record<string, string>): string | null {
  for (const v of folder.videos) {
    if (thumbs[v.path]) return thumbs[v.path];
  }
  for (const sf of folder.subfolders) {
    const t = getFirstFolderThumb(sf, thumbs);
    if (t) return t;
  }
  return null;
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
  const [folderView, setFolderView] = useState<FolderViewMode>(() => settings.defaultFolderView);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("universal");

  // Custom In-App Modals
  const [inputModal, setInputModal] = useState<InputModalState | null>(null);
  const [inputModalValue, setInputModalValue] = useState("");
  const [confirmModal, setConfirmModal] = useState<ConfirmModalState | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

  const openInputModal = (
    title: string,
    placeholder: string,
    initialValue: string,
    confirmLabel: string,
    onConfirm: (val: string) => void
  ) => {
    setInputModalValue(initialValue);
    setInputModal({ title, placeholder, confirmLabel, onConfirm });
  };

  const submitInputModal = () => {
    if (!inputModal) return;
    const trimmed = inputModalValue.trim();
    if (!trimmed) return;
    inputModal.onConfirm(trimmed);
    setInputModal(null);
    setInputModalValue("");
  };

  // Saved PC Folders & Single Files (all visible in Settings)
  const [folders, setFolders] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("media_folders") || "[]");
    } catch {
      return [];
    }
  });
  const [singleFiles, setSingleFiles] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("igneel_single_files") || "[]");
    } catch {
      return [];
    }
  });

  const [appFolders, setAppFolders] = useState<AppFolder[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("igneel_app_folders") || "[]");
    } catch {
      return [];
    }
  });
  const [currentFolderPath, setCurrentFolderPath] = useState<string[]>([]);
  const [copiedFolder, setCopiedFolder] = useState<AppFolder | null>(null);

  // Playlists & Persistent Multi-Queues
  const [playlists, setPlaylists] = useState<MusicPlaylist[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("igneel_playlists") || "[]");
    } catch {
      return [];
    }
  });
  const [queues, setQueues] = useState<MusicQueue[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("igneel_queues") || "[]");
      return saved.length > 0 ? saved : [{ id: "q_default_1", name: "Queue 1", trackPaths: [] }];
    } catch {
      return [{ id: "q_default_1", name: "Queue 1", trackPaths: [] }];
    }
  });
  const [selectedQueueId, setSelectedQueueId] = useState<string>(() => queues[0]?.id || "q_default_1");
  const [queuePanelOpen, setQueuePanelOpen] = useState(false);
  const [activePlaybackQueueId, setActivePlaybackQueueId] = useState<string | null>(null);
  const [draggedTrack, setDraggedTrack] = useState<MediaFile | null>(null);
  const [dragOverQueue, setDragOverQueue] = useState(false);

  // Lyrics State (Spotify-style synced)
  const [lyricsOpen, setLyricsOpen] = useState(false);
  const [lyricsMap, setLyricsMap] = useState<Record<string, LyricLine[]>>(() => {
    try {
      return JSON.parse(localStorage.getItem("igneel_lyrics_cache") || "{}");
    } catch {
      return {};
    }
  });
  const activeLyricRef = useRef<HTMLDivElement | null>(null);

  const [recentWatch, setRecentWatch] = useState<MediaFile[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("igneel_recent_watch") || "[]");
    } catch {
      return [];
    }
  });
  const [starredIds, setStarredIds] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("igneel_starred") || "[]");
    } catch {
      return [];
    }
  });
  const [customTags, setCustomTags] = useState<string[]>(() => {
    try {
      return JSON.parse(
        localStorage.getItem("igneel_custom_tags") || '["Favorites","4K","Watch Later"]'
      );
    } catch {
      return ["Favorites", "4K", "Watch Later"];
    }
  });
  const [itemTags, setItemTags] = useState<Record<string, string[]>>(() => {
    try {
      return JSON.parse(localStorage.getItem("igneel_item_tags") || "{}");
    } catch {
      return {};
    }
  });
  const [activeTagFilter, setActiveTagFilter] = useState<string | null>(null);
  const [onlyStarred, setOnlyStarred] = useState(false);
  const [tagPickerFor, setTagPickerFor] = useState<{ id: string; name: string } | null>(null);
  const [newTagInput, setNewTagInput] = useState("");

  const [search, setSearch] = useState("");
  const [searchTagFilter, setSearchTagFilter] = useState<string | null>(null);

  const [draggedVideo, setDraggedVideo] = useState<MediaFile | null>(null);
  const [dragOverFolderId, setDragOverFolderId] = useState<string | null>(null);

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
  const [scanning, setScanning] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  // Persistent Video State
  const [activeVideo, setActiveVideo] = useState<MediaFile | null>(null);
  const [videoMiniplayer, setVideoMiniplayer] = useState(false);
  const [videoIsPlaying, setVideoIsPlaying] = useState(false);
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

  const videoFilterCss = useMemo(() => {
    if (settings.videoEnhanceMode === "off") return "none";
    if (settings.videoEnhanceMode === "auto") {
      return "brightness(1.06) contrast(1.1) saturate(1.15)";
    }
    return `brightness(${settings.videoBrightness / 100}) contrast(${settings.videoContrast / 100}) saturate(${settings.videoSaturation / 100})`;
  }, [
    settings.videoEnhanceMode,
    settings.videoBrightness,
    settings.videoContrast,
    settings.videoSaturation,
  ]);

  const audioConfig = useMemo(() => {
    const gains =
      settings.eqPreset === "custom"
        ? settings.eqCustomGains
        : EQ_PRESETS[settings.eqPreset].gains;
    return {
      gains,
      channelMode: settings.audioChannelMode,
    };
  }, [settings.eqPreset, settings.eqCustomGains, settings.audioChannelMode]);

  useEffect(() => {
    applyAudioPipeline(audioRef.current, audioConfig);
  }, [audioConfig, activeTrack]);

  // Persist states
  useEffect(() => { localStorage.setItem("igneel_settings", JSON.stringify(settings)); }, [settings]);
  useEffect(() => { localStorage.setItem("igneel_app_folders", JSON.stringify(appFolders)); }, [appFolders]);
  useEffect(() => { localStorage.setItem("igneel_single_files", JSON.stringify(singleFiles)); }, [singleFiles]);
  useEffect(() => { localStorage.setItem("igneel_playlists", JSON.stringify(playlists)); }, [playlists]);
  useEffect(() => { localStorage.setItem("igneel_queues", JSON.stringify(queues)); }, [queues]);
  useEffect(() => { localStorage.setItem("igneel_lyrics_cache", JSON.stringify(lyricsMap)); }, [lyricsMap]);
  useEffect(() => { localStorage.setItem("igneel_recent_watch", JSON.stringify(recentWatch)); }, [recentWatch]);
  useEffect(() => { localStorage.setItem("igneel_starred", JSON.stringify(starredIds)); }, [starredIds]);
  useEffect(() => { localStorage.setItem("igneel_custom_tags", JSON.stringify(customTags)); }, [customTags]);
  useEffect(() => { localStorage.setItem("igneel_item_tags", JSON.stringify(itemTags)); }, [itemTags]);
  useEffect(() => { localStorage.setItem("liked_songs", JSON.stringify(likedPaths)); }, [likedPaths]);

  useEffect(() => { setTheaterMode(settings.defaultTheaterMode); }, [settings.defaultTheaterMode]);
  useEffect(() => { setFolderView(settings.defaultFolderView); }, [settings.defaultFolderView]);

  // Close right-click menu on outside click
  useEffect(() => {
    const close = () => setContextMenu(null);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, []);

  // Load both saved folders AND saved single files on startup/change
  useEffect(() => {
    if (IS_BROWSER_PREVIEW) return;
    localStorage.setItem("media_folders", JSON.stringify(folders));
    if (folders.length === 0 && singleFiles.length === 0) {
      setFiles([]);
      return;
    }
    setScanning(true);
    Promise.all([
      folders.length > 0 ? invoke<MediaFile[]>("scan_folders", { folders }) : Promise.resolve([]),
      singleFiles.length > 0
        ? invoke<MediaFile[]>("inspect_dropped_paths", { paths: singleFiles })
        : Promise.resolve([]),
    ])
      .then(([folderItems, singleItems]) => {
        const map = new Map<string, MediaFile>();
        folderItems.forEach((f) => map.set(f.path, f));
        singleItems.forEach((f) => map.set(f.path, f));
        setFiles(Array.from(map.values()));
      })
      .catch((err) => console.error("Scan error:", err))
      .finally(() => setScanning(false));
  }, [folders, singleFiles]);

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
            setSingleFiles((prev) => Array.from(new Set([...prev, ...dropped.map((d) => d.path)])));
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

  const toggleStar = (id: string) => {
    setStarredIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleCreateCustomTag = () => {
    const t = newTagInput.trim();
    if (!t) return;
    if (!customTags.includes(t)) {
      setCustomTags((prev) => [...prev, t]);
    }
    if (tagPickerFor) {
      toggleItemTag(tagPickerFor.id, t);
    }
    setNewTagInput("");
  };

  const toggleItemTag = (itemId: string, tag: string) => {
    setItemTags((prev) => {
      const current = prev[itemId] || [];
      const next = current.includes(tag)
        ? current.filter((t) => t !== tag)
        : [...current, tag];
      return { ...prev, [itemId]: next };
    });
  };

  // Safe In-App Removal Only (Never deletes from device)
  const handleRemoveVideoFromApp = (v: MediaFile) => {
    setConfirmModal({
      title: "Remove Video from App",
      message: `Remove "${v.name}" from Igneel? The file will remain safe on your PC.`,
      confirmLabel: "Remove",
      onConfirm: () => {
        setSingleFiles((prev) => prev.filter((p) => p !== v.path));
        setFiles((prev) => prev.filter((f) => f.path !== v.path));
        setAppFolders((prev) => removeVideoFromFolderTree(prev, v.path));
        setRecentWatch((prev) => prev.filter((r) => r.path !== v.path));
        if (activeVideo?.path === v.path) {
          setActiveVideo(null);
          setVideoMiniplayer(false);
        }
      },
    });
  };

  const handleRemoveTrackFromApp = (track: MediaFile) => {
    setConfirmModal({
      title: "Remove Track from App",
      message: `Remove "${track.name}" from Igneel? The file will remain safe on your PC.`,
      confirmLabel: "Remove",
      onConfirm: () => {
        setSingleFiles((prev) => prev.filter((p) => p !== track.path));
        setFiles((prev) => prev.filter((f) => f.path !== track.path));
        setPlaylists((prev) =>
          prev.map((pl) => ({
            ...pl,
            trackPaths: pl.trackPaths.filter((p) => p !== track.path),
          }))
        );
        setQueues((prev) =>
          prev.map((q) => ({
            ...q,
            trackPaths: q.trackPaths.filter((p) => p !== track.path),
          }))
        );
        if (activeTrack?.path === track.path) {
          if (audioRef.current) audioRef.current.pause();
          setActiveTrack(null);
          setIsPlaying(false);
        }
      },
    });
  };

  const handleMoveVideoToFolder = (video: MediaFile, targetFolderId: string) => {
    setAppFolders((prev) => {
      const cleaned = removeVideoFromFolderTree(prev, video.path);
      return addVideoToFolderById(cleaned, targetFolderId, video);
    });
    setDraggedVideo(null);
    setDragOverFolderId(null);
  };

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
    return list.filter((f) => {
      if (onlyStarred && !starredIds.includes(f.id)) return false;
      const fTags = itemTags[f.id] || [];
      if (activeTagFilter && !fTags.includes(activeTagFilter)) return false;
      return true;
    });
  }, [appFolders, currentAppFolder, onlyStarred, starredIds, activeTagFilter, itemTags]);

  const videos = useMemo(() => {
    const sourceVideos = currentAppFolder
      ? currentAppFolder.videos
      : files.filter((f) => f.kind === "video");
    return sourceVideos.filter((f) => {
      if (onlyStarred && !starredIds.includes(f.path)) return false;
      const vTags = itemTags[f.path] || [];
      if (activeTagFilter && !vTags.includes(activeTagFilter)) return false;
      return true;
    });
  }, [files, currentAppFolder, onlyStarred, starredIds, activeTagFilter, itemTags]);

  // Music Library includes all audio files + MP4/M4V/WebM videos (played as audio-only!)
  const allSongs = useMemo(() => {
    return files.filter(
      (f) => f.kind === "audio" || ["MP4", "M4V", "WEBM"].includes(f.ext.toUpperCase())
    );
  }, [files]);

  const songByPath = useMemo(() => {
    const map = new Map<string, MediaFile>();
    allSongs.forEach((s) => map.set(s.path, s));
    return map;
  }, [allSongs]);

  const musicFolders = useMemo(() => {
    const set = new Set(allSongs.map((s) => s.folder));
    return Array.from(set).sort();
  }, [allSongs]);

  const visibleSongs = useMemo(() => {
    if (musicFilter.startsWith("PL:")) {
      const plId = musicFilter.slice(3);
      const pl = playlists.find((p) => p.id === plId);
      if (!pl) return [];
      return pl.trackPaths.map((p) => songByPath.get(p)).filter(Boolean) as MediaFile[];
    }
    return allSongs.filter((s) => {
      if (musicFilter === "LIKED" && !likedPaths.includes(s.path)) return false;
      if (musicFilter !== "ALL" && musicFilter !== "LIKED" && s.folder !== musicFilter) {
        return false;
      }
      return true;
    });
  }, [allSongs, musicFilter, likedPaths, playlists, songByPath]);

  const selectedQueue = useMemo(
    () => queues.find((q) => q.id === selectedQueueId) || queues[0] || null,
    [queues, selectedQueueId]
  );

  // Dynamic Real-Time Search Results
  const searchResults = useMemo(() => {
    if (!search.trim()) return [];
    return files.filter((f) => {
      const fTags = itemTags[f.path] || [];
      if (searchTagFilter && !fTags.includes(searchTagFilter)) return false;
      return matchesSearch(f, search, fTags);
    });
  }, [files, search, searchTagFilter, itemTags]);

  useEffect(() => {
    if (IS_BROWSER_PREVIEW || (activeVideo && !videoMiniplayer)) return;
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
          // Skip
        }
      }
    };
    loadThumbs();
    return () => {
      cancelled = true;
    };
  }, [videos, activeVideo, videoMiniplayer]);

  useEffect(() => {
    if (IS_BROWSER_PREVIEW || !activeVideo || videoMeta.chapters.length === 0) return;
    let cancelled = false;
    const videoPath = activeVideo.path;
    const chaptersSnapshot = videoMeta.chapters;

    const loadChapterThumbs = async () => {
      for (const ch of chaptersSnapshot) {
        if (cancelled) break;
        if (ch.thumb) continue;
        try {
          const thumbPath = await invoke<string>("generate_thumbnail", {
            path: videoPath,
            timestamp: ch.start + 1.0,
          });
          if (!cancelled) {
            setVideoMeta((prev) => ({
              ...prev,
              chapters: prev.chapters.map((c) =>
                c.id === ch.id ? { ...c, thumb: thumbPath } : c
              ),
            }));
          }
        } catch {
          // Skip
        }
      }
    };

    loadChapterThumbs();
    return () => {
      cancelled = true;
    };
  }, [activeVideo?.path, videoMeta.chapters.length]);

  // Auto-load .lrc lyrics when activeTrack changes
  useEffect(() => {
    if (!activeTrack) return;
    if (lyricsMap[activeTrack.path]) return;

    if (IS_BROWSER_PREVIEW) {
      setLyricsMap((prev) => ({ ...prev, [activeTrack.path]: parseLrc(MOCK_LRC) }));
      return;
    }

    invoke<string | null>("read_lyrics_for_track", { path: activeTrack.path })
      .then((raw) => {
        if (raw) {
          setLyricsMap((prev) => ({ ...prev, [activeTrack.path]: parseLrc(raw) }));
        }
      })
      .catch(() => {});
  }, [activeTrack?.path]);

  const activeLyrics = activeTrack ? lyricsMap[activeTrack.path] || [] : [];
  const activeLyricIndex = useMemo(() => {
    if (activeLyrics.length === 0) return -1;
    let idx = -1;
    for (let i = 0; i < activeLyrics.length; i++) {
      if (activeLyrics[i].time >= 0 && currentTime >= activeLyrics[i].time) {
        idx = i;
      }
    }
    return idx;
  }, [activeLyrics, currentTime]);

  useEffect(() => {
    if (lyricsOpen && activeLyricRef.current) {
      activeLyricRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [activeLyricIndex, lyricsOpen]);

  const handleLoadLrcFile = async (track: MediaFile) => {
    if (IS_BROWSER_PREVIEW) {
      setLyricsMap((prev) => ({ ...prev, [track.path]: parseLrc(MOCK_LRC) }));
      setLyricsOpen(true);
      return;
    }
    const selected = await open({
      multiple: false,
      filters: [{ name: "Lyrics", extensions: ["lrc", "txt"] }],
    });
    if (!selected || Array.isArray(selected)) return;
    try {
      const content = await invoke<string>("read_text_file", { path: selected });
      setLyricsMap((prev) => ({ ...prev, [track.path]: parseLrc(content) }));
      setLyricsOpen(true);
    } catch (err) {
      console.error("LRC load error:", err);
    }
  };

  // ================= PLAYLIST & QUEUE ACTIONS =================
  const handleCreatePlaylist = () => {
    openInputModal("Create New Playlist", "Enter playlist name...", "", "Create", (name) => {
      const newPl: MusicPlaylist = {
        id: `pl_${Date.now()}`,
        name,
        trackPaths: [],
      };
      setPlaylists((prev) => [...prev, newPl]);
      setMusicFilter(`PL:${newPl.id}`);
    });
  };

  const handleDeletePlaylist = (plId: string) => {
    setPlaylists((prev) => prev.filter((p) => p.id !== plId));
    if (musicFilter === `PL:${plId}`) setMusicFilter("ALL");
  };

  const addTrackToPlaylist = (plId: string, trackPath: string) => {
    setPlaylists((prev) =>
      prev.map((pl) =>
        pl.id === plId && !pl.trackPaths.includes(trackPath)
          ? { ...pl, trackPaths: [...pl.trackPaths, trackPath] }
          : pl
      )
    );
  };

  const handleCreateQueue = () => {
    const nextNum = queues.length + 1;
    openInputModal(
      "Create New Queue",
      `e.g. Queue ${nextNum}`,
      `Queue ${nextNum}`,
      "Create Queue",
      (name) => {
        const newQ: MusicQueue = {
          id: `q_${Date.now()}`,
          name,
          trackPaths: [],
        };
        setQueues((prev) => [...prev, newQ]);
        setSelectedQueueId(newQ.id);
        setQueuePanelOpen(true);
      }
    );
  };

  const handleDeleteQueue = (qId: string) => {
    setQueues((prev) => {
      const next = prev.filter((q) => q.id !== qId);
      if (selectedQueueId === qId) {
        setSelectedQueueId(next[0]?.id || "");
      }
      if (activePlaybackQueueId === qId) {
        setActivePlaybackQueueId(null);
      }
      return next;
    });
  };

  const addTrackToQueue = (qId: string, trackPath: string) => {
    setQueues((prev) =>
      prev.map((q) =>
        q.id === qId ? { ...q, trackPaths: [...q.trackPaths, trackPath] } : q
      )
    );
  };

  const removeTrackFromQueue = (qId: string, index: number) => {
    setQueues((prev) =>
      prev.map((q) =>
        q.id === qId
          ? { ...q, trackPaths: q.trackPaths.filter((_, i) => i !== index) }
          : q
      )
    );
  };

  const shuffleQueueTracks = (qId: string) => {
    setQueues((prev) =>
      prev.map((q) => {
        if (q.id !== qId) return q;
        const copy = [...q.trackPaths];
        for (let i = copy.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [copy[i], copy[j]] = [copy[j], copy[i]];
        }
        return { ...q, trackPaths: copy };
      })
    );
  };

  const playFromQueue = (q: MusicQueue, startIndex = 0) => {
    const firstPath = q.trackPaths[startIndex];
    if (!firstPath) return;
    const track = songByPath.get(firstPath);
    if (!track) return;
    setActivePlaybackQueueId(q.id);
    playTrack(track, true);
  };

  // ================= FOLDER & FILE PICKERS =================
  const handleCreateFolder = () => {
    openInputModal("Create New Folder", "Enter folder name...", "", "Create", (name) => {
      const newFolder: AppFolder = {
        id: `fld_${Date.now()}`,
        name,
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
    });
  };

  const handleRenameFolder = (folderId: string, currentName: string) => {
    openInputModal("Rename Folder", "Enter new folder name...", currentName, "Save", (nextName) => {
      if (currentFolderPath.length === 0) {
        setAppFolders((prev) =>
          prev.map((f) => (f.id === folderId ? { ...f, name: nextName } : f))
        );
      } else {
        setAppFolders((prev) =>
          updateFolderTree(prev, currentFolderPath, (target) => ({
            ...target,
            subfolders: target.subfolders.map((sf) =>
              sf.id === folderId ? { ...sf, name: nextName } : sf
            ),
          }))
        );
      }
    });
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

  const handleCopyFolder = (folder: AppFolder) => setCopiedFolder(folder);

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

  const handleAddMediaFiles = async (type: "video" | "audio") => {
    if (IS_BROWSER_PREVIEW) {
      alert("Browser Preview Mode: File picker works in the Windows .exe.");
      return;
    }
    const selected = await open({
      multiple: true,
      filters: [
        type === "video"
          ? { name: "Videos", extensions: ["mp4", "mkv", "webm", "mov", "avi", "m4v", "flv", "wmv", "ts"] }
          : { name: "Audio & MP4", extensions: ["mp3", "wav", "flac", "m4a", "aac", "ogg", "opus", "mp4"] },
      ],
    });
    if (!selected) return;
    const paths = Array.isArray(selected) ? selected : [selected];
    const inspected = await invoke<MediaFile[]>("inspect_dropped_paths", { paths });
    if (inspected.length === 0) return;

    setSingleFiles((prev) => Array.from(new Set([...prev, ...inspected.map((i) => i.path)])));
    setFiles((prev) => {
      const map = new Map(prev.map((f) => [f.path, f]));
      inspected.forEach((v) => map.set(v.path, v));
      return Array.from(map.values());
    });

    if (type === "video" && currentFolderPath.length > 0) {
      const onlyVideos = inspected.filter((f) => f.kind === "video");
      setAppFolders((prev) =>
        updateFolderTree(prev, currentFolderPath, (target) => {
          const map = new Map(target.videos.map((v) => [v.path, v]));
          onlyVideos.forEach((v) => map.set(v.path, v));
          return { ...target, videos: Array.from(map.values()) };
        })
      );
    }
  };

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

  const handleRemoveSingleFile = (filePath: string) => {
    setSingleFiles((prev) => prev.filter((p) => p !== filePath));
    setFiles((prev) => prev.filter((f) => f.path !== filePath));
    setAppFolders((prev) => removeVideoFromFolderTree(prev, filePath));
  };

  const handleClearFolders = () => {
    setFolders([]);
    setSingleFiles([]);
    setAppFolders([]);
    setCurrentFolderPath([]);
    setRecentWatch([]);
    setFiles(IS_BROWSER_PREVIEW ? MOCK_FILES : []);
    setActiveVideo(null);
    setVideoMiniplayer(false);
    setActiveTrack(null);
    setIsPlaying(false);
  };

  const handleResetSettings = () => setSettings(DEFAULT_SETTINGS);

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

  // Playing a video automatically pauses music
  const playVideo = async (v: MediaFile, audioIndex = 0) => {
    if (audioRef.current) {
      audioRef.current.pause();
      setIsPlaying(false);
    }

    setRecentWatch((prev) => [v, ...prev.filter((r) => r.path !== v.path)].slice(0, 12));

    setActiveVideo(v);
    setVideoMiniplayer(false);
    setSelectedAudioIndex(audioIndex);
    setActiveSubId(null);
    setActiveSubUrl(null);
    remuxTriedRef.current = "";

    if (IS_BROWSER_PREVIEW) {
      setVideoMeta(MOCK_META);
      setPlayableVideoUrl(v.path);
      return;
    }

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

    setVideoMeta({
      duration: 0,
      video_codec: "",
      chapters: [],
      audio_tracks: [],
      subtitles: [],
    });
    setLoadingVideo(false);
    setPlayableVideoUrl(convertFileSrc(v.path));

    invoke<VideoMetadata>("probe_video", { path: v.path })
      .then((meta) => {
        setVideoMeta(meta);
        if (settings.autoLoadSubtitles && meta.subtitles.length > 0) {
          loadSubtitleTrack(v.path, meta.subtitles[0]);
        }
      })
      .catch(() => {});
  };

  const handleBackFromVideo = () => {
    if (videoIsPlaying) {
      setVideoMiniplayer(true);
    } else {
      setActiveVideo(null);
      setVideoMiniplayer(false);
    }
  };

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

  // Playing music automatically pauses video
  const playTrack = (track: MediaFile, keepQueue = false) => {
    if (!keepQueue) setActivePlaybackQueueId(null);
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
    applyAudioPipeline(audio, audioConfig);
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
    applyAudioPipeline(audio, audioConfig);
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      setVideoPauseSignal((n) => n + 1);
      audio.play().then(() => setIsPlaying(true)).catch(() => {});
    }
  };

  // Next track respects Active Queue, Shuffle Scope (All vs Current), or In-Order Playback
  const playNextTrack = () => {
    if (activePlaybackQueueId) {
      const q = queues.find((item) => item.id === activePlaybackQueueId);
      if (q && q.trackPaths.length > 0) {
        const list = q.trackPaths.map((p) => songByPath.get(p)).filter(Boolean) as MediaFile[];
        if (list.length > 0) {
          if (shuffle) {
            playTrack(list[Math.floor(Math.random() * list.length)], true);
            return;
          }
          const idx = list.findIndex((s) => s.path === activeTrack?.path);
          playTrack(list[(idx + 1) % list.length], true);
          return;
        }
      }
    }

    const pool =
      shuffle && settings.shuffleScope === "all" ? allSongs : visibleSongs;
    if (pool.length === 0) return;

    if (shuffle) {
      const rand = pool[Math.floor(Math.random() * pool.length)];
      playTrack(rand);
      return;
    }
    const idx = pool.findIndex((s) => s.path === activeTrack?.path);
    const next = pool[(idx + 1) % pool.length];
    playTrack(next);
  };

  const playPrevTrack = () => {
    const pool = visibleSongs.length > 0 ? visibleSongs : allSongs;
    if (pool.length === 0) return;
    if (audioRef.current && audioRef.current.currentTime > 3) {
      audioRef.current.currentTime = 0;
      return;
    }
    const idx = pool.findIndex((s) => s.path === activeTrack?.path);
    const prev = pool[(idx - 1 + pool.length) % pool.length];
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
    if (settings.autoPauseOnModeSwitch) {
      if (newMode === "music" && activeVideo) {
        setVideoPauseSignal((n) => n + 1);
      } else if (newMode === "video" && audioRef.current && isPlaying) {
        audioRef.current.pause();
        setIsPlaying(false);
      }
    }
    setMode(newMode);
  };

  const handlePlayingStateChange = useCallback((p: boolean) => {
    setVideoIsPlaying(p);
  }, []);

  const showFullWatchPage = mode === "video" && activeVideo && !videoMiniplayer;
  const showMiniplayer = Boolean(
    activeVideo &&
      ((mode === "video" && videoMiniplayer) ||
        (mode === "music" && settings.showVideoPopupInMusicMode && videoIsPlaying))
  );
  const showBottomMusicBar = Boolean(
    activeTrack && (mode === "music" || settings.showMusicBarInVideoMode)
  );

  const currentPlaylistObj = musicFilter.startsWith("PL:")
    ? playlists.find((p) => p.id === musicFilter.slice(3))
    : null;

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

      <header className="topbar">
        <div className="topbar-left">
          <div
            className="brand"
            onClick={() => {
              if (activeVideo && videoIsPlaying) setVideoMiniplayer(true);
              else setActiveVideo(null);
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
              placeholder="Search videos & music..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button
                className="search-clear"
                onClick={() => {
                  setSearch("");
                  setSearchTagFilter(null);
                }}
                title="Clear search"
              >
                <X size={14} />
              </button>
            )}

            {search.trim().length > 0 && (
              <div className="search-popup">
                <div className="search-popup-tags">
                  <button
                    className={`filter-chip ${searchTagFilter === null ? "active" : ""}`}
                    onClick={() => setSearchTagFilter(null)}
                  >
                    All Tags
                  </button>
                  {customTags.map((t) => (
                    <button
                      key={t}
                      className={`filter-chip ${searchTagFilter === t ? "active" : ""}`}
                      onClick={() => setSearchTagFilter(searchTagFilter === t ? null : t)}
                    >
                      <Tag size={11} /> {t}
                    </button>
                  ))}
                </div>

                <div className="search-popup-list">
                  {searchResults.length === 0 ? (
                    <div className="search-no-results">No results found for "{search}"</div>
                  ) : (
                    searchResults.map((item) => (
                      <div
                        key={item.path}
                        className="search-result-row"
                        onClick={() => {
                          setSearch("");
                          setSearchTagFilter(null);
                          if (item.kind === "video") {
                            setMode("video");
                            playVideo(item);
                          } else {
                            setMode("music");
                            playTrack(item);
                          }
                        }}
                      >
                        <div className={`search-result-badge ${item.kind}`}>
                          {item.kind === "video" ? <Film size={14} /> : <Music size={14} />}
                        </div>
                        <div className="search-result-info">
                          <div className="search-result-name">{item.name}</div>
                          <div className="search-result-sub">
                            {item.kind.toUpperCase()} • {item.folder} • {item.ext}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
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

      <main className={`main-area ${settings.smoothTransitions ? "mode-fade" : ""}`}>
        {scanning ? (
          <div className="empty-state">
            <p>Scanning folders...</p>
          </div>
        ) : (
          <>
            {/* Persistent Video Player Mount */}
            {activeVideo && (
              <div
                className={
                  showFullWatchPage
                    ? `watch-layout ${theaterMode ? "theater" : ""}`
                    : showMiniplayer
                    ? "miniplayer-dock"
                    : "hidden-video-mount"
                }
              >
                <div className={showFullWatchPage ? "watch-primary" : "miniplayer-inner"}>
                  {showFullWatchPage && !theaterMode && (
                    <button className="back-btn" onClick={handleBackFromVideo}>
                      <ArrowLeft size={16} /> Back to Videos
                    </button>
                  )}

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
                      onToggleAutoPlay={() =>
                        updateSetting("autoPlayNextVideo", !settings.autoPlayNextVideo)
                      }
                      showChapters={settings.showChaptersStrip}
                      defaultSpeed={settings.defaultVideoSpeed}
                      seekStep={settings.seekStepSeconds}
                      videoFilterCss={videoFilterCss}
                      audioConfig={audioConfig}
                      isMiniplayer={Boolean(showMiniplayer)}
                      onExpandMiniplayer={() => {
                        setMode("video");
                        setVideoMiniplayer(false);
                      }}
                      onCloseMiniplayer={() => {
                        setActiveVideo(null);
                        setVideoMiniplayer(false);
                      }}
                      onPlayingStateChange={handlePlayingStateChange}
                    />
                  </div>

                  {showFullWatchPage && (
                    <div className="watch-info-block">
                      {theaterMode && (
                        <button className="back-btn" onClick={handleBackFromVideo}>
                          <ArrowLeft size={16} /> Back to Videos
                        </button>
                      )}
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
                  )}
                </div>

                {showFullWatchPage && (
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
                )}
              </div>
            )}

            {/* Video Library */}
            {mode === "video" && !showFullWatchPage && (
              <div className="yt-grid-container">
                {settings.showRecentWatch &&
                  currentFolderPath.length === 0 &&
                  recentWatch.length > 0 && (
                    <div className="recent-section">
                      <div className="recent-header-row">
                        <div className="section-heading">
                          <Clock size={15} />
                          <span>Recently Watched</span>
                        </div>
                        <button
                          className="clear-recent-btn"
                          onClick={() =>
                            setConfirmModal({
                              title: "Clear Recently Watched",
                              message: "Remove all items from your Recently Watched list?",
                              confirmLabel: "Clear Recent",
                              onConfirm: () => setRecentWatch([]),
                            })
                          }
                        >
                          Clear Recent
                        </button>
                      </div>
                      <div className="recent-strip">
                        {recentWatch.map((v) => (
                          <div
                            key={v.path}
                            className="recent-card"
                            onClick={() => playVideo(v)}
                          >
                            <div className="recent-thumb">
                              {thumbnails[v.path] ? (
                                <img src={thumbnails[v.path]} alt={v.name} />
                              ) : (
                                <div className="thumb-placeholder">
                                  <Film size={20} />
                                </div>
                              )}
                              <span className="ext-tag">{v.ext}</span>
                            </div>
                            <div className="recent-name">{v.name}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                <div className="filter-chips-bar">
                  <button
                    className={`filter-chip ${!onlyStarred && !activeTagFilter ? "active" : ""}`}
                    onClick={() => {
                      setOnlyStarred(false);
                      setActiveTagFilter(null);
                    }}
                  >
                    All
                  </button>
                  <button
                    className={`filter-chip star-chip ${onlyStarred ? "active" : ""}`}
                    onClick={() => setOnlyStarred((s) => !s)}
                  >
                    <Star size={13} fill={onlyStarred ? "currentColor" : "none"} /> Starred
                  </button>
                  {customTags.map((t) => (
                    <button
                      key={t}
                      className={`filter-chip ${activeTagFilter === t ? "active" : ""}`}
                      onClick={() => setActiveTagFilter(activeTagFilter === t ? null : t)}
                    >
                      <Tag size={12} /> {t}
                    </button>
                  ))}
                  <button
                    className="filter-chip add-tag-chip"
                    onClick={() =>
                      openInputModal(
                        "Create Keyword Tag",
                        "Enter tag name (e.g. Anime, 4K)...",
                        "",
                        "Create Tag",
                        (name) => {
                          if (!customTags.includes(name)) {
                            setCustomTags((prev) => [...prev, name]);
                          }
                        }
                      )
                    }
                  >
                    <Plus size={13} /> New Tag
                  </button>
                </div>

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
                    <div className="view-switch">
                      <button
                        className={folderView === "thumbnail" ? "active" : ""}
                        onClick={() => setFolderView("thumbnail")}
                        title="Thumbnail Folder & Video View"
                      >
                        <LayoutGrid size={14} />
                      </button>
                      <button
                        className={folderView === "simple" ? "active" : ""}
                        onClick={() => setFolderView("simple")}
                        title="Simple Folder & Video View"
                      >
                        <List size={14} />
                      </button>
                    </div>

                    <button className="toolbar-btn" onClick={handleCreateFolder}>
                      <FolderPlus size={14} /> New Folder
                    </button>
                    <button className="toolbar-btn" onClick={() => handleAddMediaFiles("video")}>
                      <FilePlus size={14} /> Add Video File
                    </button>
                    {copiedFolder && (
                      <button className="toolbar-btn accent" onClick={handlePasteFolder}>
                        <ClipboardPaste size={14} /> Paste "{copiedFolder.name}"
                      </button>
                    )}
                  </div>
                </div>

                {visibleSubfolders.length > 0 && (
                  <div
                    className={
                      folderView === "thumbnail"
                        ? "app-folders-thumb-grid"
                        : "app-folders-grid"
                    }
                  >
                    {visibleSubfolders.map((fld) => {
                      const isStarred = starredIds.includes(fld.id);
                      const fTags = itemTags[fld.id] || [];
                      const previewThumb = getFirstFolderThumb(fld, thumbnails);
                      const isDropTarget = dragOverFolderId === fld.id;

                      if (folderView === "thumbnail") {
                        return (
                          <div
                            key={fld.id}
                            className={`folder-thumb-card ${isDropTarget ? "drop-target" : ""}`}
                            onClick={() => setCurrentFolderPath([...currentFolderPath, fld.id])}
                            onDragOver={(e) => {
                              e.preventDefault();
                              setDragOverFolderId(fld.id);
                            }}
                            onDragLeave={() => setDragOverFolderId(null)}
                            onDrop={(e) => {
                              e.preventDefault();
                              if (draggedVideo) handleMoveVideoToFolder(draggedVideo, fld.id);
                            }}
                          >
                            <div className="folder-thumb-preview">
                              {previewThumb ? (
                                <img src={previewThumb} alt={fld.name} />
                              ) : (
                                <div className="folder-thumb-empty">
                                  <Folder size={34} />
                                </div>
                              )}
                              <span className="folder-count-badge">
                                <Folder size={11} /> {fld.videos.length}
                              </span>
                              <div
                                className="card-hover-actions"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  className={isStarred ? "starred" : ""}
                                  title="Star folder"
                                  onClick={() => toggleStar(fld.id)}
                                >
                                  <Star size={14} fill={isStarred ? "currentColor" : "none"} />
                                </button>
                                <button
                                  title="Tags"
                                  onClick={() => setTagPickerFor({ id: fld.id, name: fld.name })}
                                >
                                  <Tag size={14} />
                                </button>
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
                                  title="Remove folder from app"
                                  className="del"
                                  onClick={() => handleDeleteFolder(fld.id)}
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </div>
                            <div className="folder-thumb-body">
                              <div className="app-folder-name">{fld.name}</div>
                              {fTags.length > 0 && (
                                <div className="item-tags-row">
                                  {fTags.map((t) => (
                                    <span key={t} className="mini-tag">
                                      {t}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={fld.id}
                          className={`app-folder-card ${isDropTarget ? "drop-target" : ""}`}
                          onClick={() => setCurrentFolderPath([...currentFolderPath, fld.id])}
                          onDragOver={(e) => {
                            e.preventDefault();
                            setDragOverFolderId(fld.id);
                          }}
                          onDragLeave={() => setDragOverFolderId(null)}
                          onDrop={(e) => {
                            e.preventDefault();
                            if (draggedVideo) handleMoveVideoToFolder(draggedVideo, fld.id);
                          }}
                        >
                          <div className="app-folder-left">
                            <Folder size={22} className="app-folder-icon" />
                            <div className="app-folder-info">
                              <div className="app-folder-name">{fld.name}</div>
                              <div className="app-folder-meta">
                                {fld.videos.length} videos
                                {fTags.length > 0 ? ` • ${fTags.join(", ")}` : ""}
                              </div>
                            </div>
                          </div>
                          <div
                            className="app-folder-actions"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              className={isStarred ? "starred" : ""}
                              title="Star"
                              onClick={() => toggleStar(fld.id)}
                            >
                              <Star size={13} fill={isStarred ? "currentColor" : "none"} />
                            </button>
                            <button
                              title="Tags"
                              onClick={() => setTagPickerFor({ id: fld.id, name: fld.name })}
                            >
                              <Tag size={13} />
                            </button>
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
                              title="Remove folder from app"
                              className="del"
                              onClick={() => handleDeleteFolder(fld.id)}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {videos.length === 0 && visibleSubfolders.length === 0 ? (
                  <div className="empty-state">
                    <Film size={48} className="empty-icon" />
                    <h2>
                      {currentAppFolder
                        ? `"${currentAppFolder.name}" is Empty`
                        : "No Videos Found"}
                    </h2>
                    <p>
                      {onlyStarred || activeTagFilter
                        ? "Try clearing your star or tag filters."
                        : "Drag & drop videos, create a folder, or add a video file."}
                    </p>
                    <div className="empty-actions">
                      <button className="primary-cta" onClick={() => handleAddMediaFiles("video")}>
                        <FilePlus size={17} /> Add Video File
                      </button>
                      <button className="secondary-btn" onClick={handleAddFolder}>
                        <FolderPlus size={17} /> Add PC Folder
                      </button>
                    </div>
                  </div>
                ) : folderView === "simple" ? (
                  <div className="simple-videos-grid">
                    {videos.map((v) => {
                      const isStarred = starredIds.includes(v.path);
                      const vTags = itemTags[v.path] || [];
                      return (
                        <div
                          key={v.path}
                          className="simple-video-card"
                          draggable
                          onDragStart={() => setDraggedVideo(v)}
                          onDragEnd={() => {
                            setDraggedVideo(null);
                            setDragOverFolderId(null);
                          }}
                          onClick={() => playVideo(v)}
                        >
                          <div className="simple-video-left">
                            <div className="simple-video-thumb">
                              {thumbnails[v.path] ? (
                                <img src={thumbnails[v.path]} alt={v.name} />
                              ) : (
                                <div className="thumb-placeholder">
                                  <Film size={16} />
                                </div>
                              )}
                            </div>
                            <div className="simple-video-info">
                              <div className="simple-video-name">{v.name}</div>
                              <div className="simple-video-meta">
                                {v.folder} • {v.ext} • {v.size_mb} MB
                                {vTags.length > 0 ? ` • ${vTags.join(", ")}` : ""}
                              </div>
                            </div>
                          </div>
                          <div
                            className="app-folder-actions"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              className={isStarred ? "starred" : ""}
                              title="Star video"
                              onClick={() => toggleStar(v.path)}
                            >
                              <Star size={14} fill={isStarred ? "currentColor" : "none"} />
                            </button>
                            <button
                              title="Assign tags"
                              onClick={() => setTagPickerFor({ id: v.path, name: v.name })}
                            >
                              <Tag size={14} />
                            </button>
                            <button
                              className="del"
                              title="Remove from app"
                              onClick={() => handleRemoveVideoFromApp(v)}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="yt-grid">
                    {videos.map((v) => {
                      const isStarred = starredIds.includes(v.path);
                      const vTags = itemTags[v.path] || [];
                      return (
                        <div
                          key={v.path}
                          className="yt-card"
                          draggable
                          onDragStart={() => setDraggedVideo(v)}
                          onDragEnd={() => {
                            setDraggedVideo(null);
                            setDragOverFolderId(null);
                          }}
                          onClick={() => playVideo(v)}
                        >
                          <div className="yt-thumb">
                            {thumbnails[v.path] ? (
                              <img src={thumbnails[v.path]} alt={v.name} />
                            ) : (
                              <div className="thumb-placeholder">
                                <Film size={32} />
                              </div>
                            )}
                            <span className="ext-tag">{v.ext}</span>
                            <div
                              className="card-hover-actions"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                className={isStarred ? "starred" : ""}
                                title="Star video"
                                onClick={() => toggleStar(v.path)}
                              >
                                <Star size={14} fill={isStarred ? "currentColor" : "none"} />
                              </button>
                              <button
                                title="Assign tags"
                                onClick={() => setTagPickerFor({ id: v.path, name: v.name })}
                              >
                                <Tag size={14} />
                              </button>
                              <button
                                className="del"
                                title="Remove from app"
                                onClick={() => handleRemoveVideoFromApp(v)}
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </div>
                          <div className="yt-card-body">
                            <div className="yt-avatar">{v.folder.charAt(0).toUpperCase()}</div>
                            <div className="yt-card-text">
                              <div className="yt-title">{v.name}</div>
                              <div className="yt-sub">
                                {v.folder} • {v.size_mb} MB
                              </div>
                              {vTags.length > 0 && (
                                <div className="item-tags-row">
                                  {vTags.map((t) => (
                                    <span key={t} className="mini-tag">
                                      {t}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ================= MUSIC MODE (WITH PLAYLISTS, SYNCED LYRICS & MULTI-QUEUE) ================= */}
            {mode === "music" && (
              <div className={`music-layout ${queuePanelOpen ? "with-queue" : ""}`}>
                <aside className="music-sidebar">
                  <div className="sidebar-section">
                    <div className="sidebar-label">YOUR LIBRARY</div>
                    <button
                      className={`sidebar-item ${musicFilter === "ALL" ? "active" : ""}`}
                      onClick={() => setMusicFilter("ALL")}
                    >
                      <ListMusic size={16} />
                      <span>All Music & MP4</span>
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
                    <button
                      className="sidebar-item"
                      onClick={() => handleAddMediaFiles("audio")}
                    >
                      <FileAudio size={16} />
                      <span>Add Audio / MP4 File</span>
                    </button>
                  </div>

                  <div className="sidebar-section">
                    <div className="sidebar-label-row">
                      <span>PLAYLISTS</span>
                      <button
                        className="sidebar-add-btn"
                        onClick={handleCreatePlaylist}
                        title="Create Playlist"
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                    {playlists.length === 0 ? (
                      <div className="sidebar-empty-hint">No playlists yet</div>
                    ) : (
                      playlists.map((pl) => (
                        <div key={pl.id} className="sidebar-pl-row">
                          <button
                            className={`sidebar-item ${musicFilter === `PL:${pl.id}` ? "active" : ""}`}
                            onClick={() => setMusicFilter(`PL:${pl.id}`)}
                          >
                            <ListMusic size={15} />
                            <span>{pl.name}</span>
                            <span className="sidebar-count">{pl.trackPaths.length}</span>
                          </button>
                          <button
                            className="sidebar-del-btn"
                            title="Delete playlist"
                            onClick={() => handleDeletePlaylist(pl.id)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      ))
                    )}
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
                  {/* Spotify-Style Synced Lyrics View */}
                  {lyricsOpen && activeTrack ? (
                    <div className="lyrics-view">
                      <div className="lyrics-header">
                        <div className="lyrics-track-meta">
                          <div className="mini-art">
                            <Music size={18} />
                          </div>
                          <div>
                            <h2>{activeTrack.name}</h2>
                            <p>
                              {activeTrack.folder} • {activeTrack.ext} • {activeTrack.size_mb} MB
                            </p>
                          </div>
                        </div>
                        <div className="lyrics-header-actions">
                          <button
                            className="toolbar-btn"
                            onClick={() => handleLoadLrcFile(activeTrack)}
                          >
                            <FolderPlus size={14} /> Load .LRC File
                          </button>
                          <button
                            className="toolbar-btn"
                            onClick={() => setLyricsOpen(false)}
                          >
                            <X size={14} /> Close Lyrics
                          </button>
                        </div>
                      </div>

                      {activeLyrics.length === 0 ? (
                        <div className="empty-state">
                          <Mic2 size={44} className="empty-icon" />
                          <h2>No Lyrics Loaded</h2>
                          <p>
                            Put a matching <code>.lrc</code> file in the same folder, or load one manually.
                          </p>
                          <button
                            className="play-all-btn"
                            onClick={() => handleLoadLrcFile(activeTrack)}
                          >
                            Load .LRC File
                          </button>
                        </div>
                      ) : (
                        <div className="lyrics-scroll">
                          {activeLyrics.map((line, i) => {
                            const isCurrent = i === activeLyricIndex;
                            const isPast = activeLyricIndex > i;
                            return (
                              <div
                                key={`${line.time}_${i}`}
                                ref={isCurrent ? activeLyricRef : null}
                                className={`lyric-line ${
                                  isCurrent ? "current" : isPast ? "past" : ""
                                }`}
                                onClick={() => {
                                  if (line.time >= 0 && audioRef.current) {
                                    audioRef.current.currentTime = line.time;
                                    setCurrentTime(line.time);
                                  }
                                }}
                              >
                                {line.text}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ) : (
                    <>
                      <div
                        className={`music-hero ${settings.musicAmbientGlow ? "ambient-glow" : ""}`}
                      >
                        <div className={`hero-art ${musicFilter === "LIKED" ? "liked-art" : ""}`}>
                          {musicFilter === "LIKED" ? <Heart size={52} /> : <Music size={52} />}
                        </div>
                        <div className="hero-info">
                          <span className="hero-type">
                            {currentPlaylistObj ? "CUSTOM PLAYLIST" : "OFFLINE COLLECTION"}
                          </span>
                          <h1>
                            {musicFilter === "ALL"
                              ? "All Local Music"
                              : musicFilter === "LIKED"
                              ? "Liked Songs"
                              : currentPlaylistObj
                              ? currentPlaylistObj.name
                              : musicFilter}
                          </h1>
                          <p>
                            {visibleSongs.length} {visibleSongs.length === 1 ? "track" : "tracks"} •{" "}
                            {shuffle
                              ? settings.shuffleScope === "all"
                                ? "Shuffle: All Music"
                                : "Shuffle: Current List"
                              : "Order: As Added"}
                          </p>
                          <div className="hero-actions">
                            {visibleSongs.length > 0 && (
                              <>
                                <button
                                  className="play-all-btn"
                                  onClick={() => {
                                    setShuffle(false);
                                    playTrack(visibleSongs[0]);
                                  }}
                                >
                                  <Play size={18} fill="currentColor" /> Play in Order
                                </button>
                                <button
                                  className={`shuffle-pill ${shuffle && settings.shuffleScope === "current" ? "on" : ""}`}
                                  onClick={() => {
                                    setShuffle(true);
                                    updateSetting("shuffleScope", "current");
                                    playTrack(
                                      visibleSongs[Math.floor(Math.random() * visibleSongs.length)]
                                    );
                                  }}
                                >
                                  <Shuffle size={15} /> Shuffle List
                                </button>
                                <button
                                  className={`shuffle-pill ${shuffle && settings.shuffleScope === "all" ? "on" : ""}`}
                                  onClick={() => {
                                    setShuffle(true);
                                    updateSetting("shuffleScope", "all");
                                    if (allSongs.length > 0) {
                                      playTrack(allSongs[Math.floor(Math.random() * allSongs.length)]);
                                    }
                                  }}
                                >
                                  <Shuffle size={15} /> Shuffle All
                                </button>
                              </>
                            )}
                            <button
                              className={`shuffle-pill ${queuePanelOpen ? "on" : ""}`}
                              onClick={() => setQueuePanelOpen((o) => !o)}
                            >
                              <ListOrdered size={15} /> Queues ({queues.length})
                            </button>
                          </div>
                        </div>
                      </div>

                      {visibleSongs.length === 0 ? (
                        <div className="empty-state">
                          <Music size={44} className="empty-icon" />
                          <p>No audio or MP4 files found here.</p>
                        </div>
                      ) : (
                        <div className="track-table">
                          <div className="track-row track-header">
                            <span>#</span>
                            <span>TITLE (Drag to Queue or Right-Click)</span>
                            <span>FOLDER</span>
                            <span>{settings.showMusicFormatBadge ? "FORMAT" : ""}</span>
                            <span>SIZE</span>
                            <span></span>
                          </div>
                          {visibleSongs.map((track, idx) => {
                            const current = activeTrack?.path === track.path;
                            const liked = likedPaths.includes(track.path);
                            return (
                              <div
                                key={track.path}
                                className={`track-row ${current ? "current" : ""}`}
                                draggable
                                onDragStart={() => setDraggedTrack(track)}
                                onDragEnd={() => {
                                  setDraggedTrack(null);
                                  setDragOverQueue(false);
                                }}
                                onClick={() => playTrack(track)}
                                onContextMenu={(e) => {
                                  e.preventDefault();
                                  setContextMenu({
                                    x: Math.min(e.clientX, window.innerWidth - 240),
                                    y: Math.min(e.clientY, window.innerHeight - 320),
                                    track,
                                  });
                                }}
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
                                    {track.kind === "video" ? <Film size={14} /> : <Music size={14} />}
                                  </div>
                                  <span className="track-name">{track.name}</span>
                                </div>
                                <span className="track-folder">{track.folder}</span>
                                <span>
                                  {settings.showMusicFormatBadge && (
                                    <span className="format-pill">
                                      {track.kind === "video" ? `${track.ext} AUDIO` : track.ext}
                                    </span>
                                  )}
                                </span>
                                <span className="track-folder">{track.size_mb} MB</span>
                                <div className="track-row-actions">
                                  <button
                                    className="like-btn"
                                    title="Add to selected queue"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (selectedQueue) {
                                        addTrackToQueue(selectedQueue.id, track.path);
                                        setQueuePanelOpen(true);
                                      }
                                    }}
                                  >
                                    <ListPlus size={15} />
                                  </button>
                                  <button
                                    className={`like-btn ${liked ? "liked" : ""}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      toggleLike(track.path);
                                    }}
                                  >
                                    <Heart size={15} fill={liked ? "currentColor" : "none"} />
                                  </button>
                                  <button
                                    className="like-btn del"
                                    title="Remove from app"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleRemoveTrackFromApp(track);
                                    }}
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </>
                  )}
                </section>

                {/* Right-Side Persistent Multi-Queue Panel */}
                {queuePanelOpen && (
                  <aside
                    className={`queue-panel ${dragOverQueue ? "drop-active" : ""}`}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverQueue(true);
                    }}
                    onDragLeave={() => setDragOverQueue(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOverQueue(false);
                      if (draggedTrack && selectedQueue) {
                        addTrackToQueue(selectedQueue.id, draggedTrack.path);
                      }
                    }}
                  >
                    <div className="queue-panel-header">
                      <h3>Queues</h3>
                      <div className="queue-header-btns">
                        <button
                          className="small-btn"
                          onClick={handleCreateQueue}
                          title="Create New Queue"
                        >
                          <Plus size={13} /> New
                        </button>
                        <button
                          className="modal-close"
                          onClick={() => setQueuePanelOpen(false)}
                        >
                          <X size={16} />
                        </button>
                      </div>
                    </div>

                    {/* Queue Selector Tabs (Queue 1, Queue 2, ...) */}
                    <div className="queue-tabs">
                      {queues.map((q) => (
                        <div
                          key={q.id}
                          className={`queue-tab-chip ${selectedQueue?.id === q.id ? "active" : ""}`}
                          onClick={() => setSelectedQueueId(q.id)}
                        >
                          <span>
                            {q.name} ({q.trackPaths.length})
                          </span>
                          {queues.length > 1 && (
                            <button
                              className="queue-tab-del"
                              title="Remove queue"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteQueue(q.id);
                              }}
                            >
                              <X size={12} />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>

                    {selectedQueue && (
                      <>
                        <div className="queue-controls-row">
                          <button
                            className="queue-play-btn"
                            disabled={selectedQueue.trackPaths.length === 0}
                            onClick={() => playFromQueue(selectedQueue, 0)}
                          >
                            <Play size={13} fill="currentColor" /> Play
                          </button>
                          <button
                            className="small-btn"
                            disabled={selectedQueue.trackPaths.length < 2}
                            onClick={() => shuffleQueueTracks(selectedQueue.id)}
                          >
                            <Shuffle size={13} /> Shuffle
                          </button>
                        </div>

                        <div className="queue-track-list">
                          {selectedQueue.trackPaths.length === 0 ? (
                            <div className="queue-empty-drop">
                              <ListPlus size={28} />
                              <p>Drag & drop songs here or right-click any song to add to {selectedQueue.name}.</p>
                            </div>
                          ) : (
                            selectedQueue.trackPaths.map((tp, idx) => {
                              const tr = songByPath.get(tp);
                              if (!tr) return null;
                              return (
                                <div
                                  key={`${tp}_${idx}`}
                                  className={`queue-track-item ${
                                    activeTrack?.path === tr.path ? "current" : ""
                                  }`}
                                  onClick={() => playFromQueue(selectedQueue, idx)}
                                >
                                  <span className="queue-idx">{idx + 1}</span>
                                  <div className="queue-track-info">
                                    <div className="queue-track-name">{tr.name}</div>
                                    <div className="queue-track-sub">{tr.folder}</div>
                                  </div>
                                  <button
                                    className="queue-item-del"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      removeTrackFromQueue(selectedQueue.id, idx);
                                    }}
                                  >
                                    <X size={13} />
                                  </button>
                                </div>
                              );
                            })
                          )}
                        </div>
                      </>
                    )}
                  </aside>
                )}
              </div>
            )}
          </>
        )}
      </main>

      {/* Right-Click Context Menu for Music Tracks */}
      {contextMenu && (
        <div
          className="context-menu"
          style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            className="ctx-item"
            onClick={() => {
              playTrack(contextMenu.track);
              setContextMenu(null);
            }}
          >
            <Play size={14} /> Play Now
          </button>

          <div className="ctx-divider" />
          <div className="ctx-label">Add to Queue</div>
          {queues.map((q) => (
            <button
              key={q.id}
              className="ctx-item"
              onClick={() => {
                addTrackToQueue(q.id, contextMenu.track.path);
                setSelectedQueueId(q.id);
                setQueuePanelOpen(true);
                setContextMenu(null);
              }}
            >
              <ListPlus size={14} /> {q.name}
            </button>
          ))}

          {playlists.length > 0 && (
            <>
              <div className="ctx-divider" />
              <div className="ctx-label">Add to Playlist</div>
              {playlists.map((pl) => (
                <button
                  key={pl.id}
                  className="ctx-item"
                  onClick={() => {
                    addTrackToPlaylist(pl.id, contextMenu.track.path);
                    setContextMenu(null);
                  }}
                >
                  <ListMusic size={14} /> {pl.name}
                </button>
              ))}
            </>
          )}

          <div className="ctx-divider" />
          <button
            className="ctx-item"
            onClick={() => {
              handleLoadLrcFile(contextMenu.track);
              setContextMenu(null);
            }}
          >
            <Mic2 size={14} /> Load .LRC Lyrics
          </button>
          <button
            className="ctx-item"
            onClick={() => {
              toggleLike(contextMenu.track.path);
              setContextMenu(null);
            }}
          >
            <Heart size={14} />{" "}
            {likedPaths.includes(contextMenu.track.path) ? "Unlike Song" : "Like Song"}
          </button>
          <button
            className="ctx-item danger"
            onClick={() => {
              handleRemoveTrackFromApp(contextMenu.track);
              setContextMenu(null);
            }}
          >
            <Trash2 size={14} /> Remove from App
          </button>
        </div>
      )}

      {/* Custom In-App Confirm Modal */}
      {confirmModal && (
        <div className="modal-backdrop" onClick={() => setConfirmModal(null)}>
          <div className="input-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title">
                <h3>{confirmModal.title}</h3>
              </div>
              <button className="modal-close" onClick={() => setConfirmModal(null)}>
                <X size={17} />
              </button>
            </div>
            <div className="input-modal-body">
              <p className="confirm-message">{confirmModal.message}</p>
              <div className="input-modal-actions">
                <button className="secondary-btn" onClick={() => setConfirmModal(null)}>
                  Cancel
                </button>
                <button
                  className="primary-cta"
                  onClick={() => {
                    confirmModal.onConfirm();
                    setConfirmModal(null);
                  }}
                >
                  {confirmModal.confirmLabel}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Custom In-App Input Modal */}
      {inputModal && (
        <div className="modal-backdrop" onClick={() => setInputModal(null)}>
          <div className="input-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title">
                <Folder size={18} />
                <h3>{inputModal.title}</h3>
              </div>
              <button className="modal-close" onClick={() => setInputModal(null)}>
                <X size={17} />
              </button>
            </div>
            <div className="input-modal-body">
              <input
                type="text"
                autoFocus
                placeholder={inputModal.placeholder}
                value={inputModalValue}
                onChange={(e) => setInputModalValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") submitInputModal();
                  if (e.key === "Escape") setInputModal(null);
                }}
              />
              <div className="input-modal-actions">
                <button className="secondary-btn" onClick={() => setInputModal(null)}>
                  Cancel
                </button>
                <button className="primary-cta" onClick={submitInputModal}>
                  {inputModal.confirmLabel}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tag Picker Modal */}
      {tagPickerFor && (
        <div className="modal-backdrop" onClick={() => setTagPickerFor(null)}>
          <div className="tag-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title">
                <Tag size={17} />
                <h3>Tags for "{tagPickerFor.name}"</h3>
              </div>
              <button className="modal-close" onClick={() => setTagPickerFor(null)}>
                <X size={17} />
              </button>
            </div>
            <div className="tag-modal-body">
              <div className="tag-create-row">
                <input
                  type="text"
                  placeholder="Create new keyword tag..."
                  value={newTagInput}
                  onChange={(e) => setNewTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleCreateCustomTag();
                  }}
                />
                <button className="small-btn" onClick={handleCreateCustomTag}>
                  <Plus size={14} /> Add
                </button>
              </div>
              <div className="tag-picker-grid">
                {customTags.map((t) => {
                  const applied = (itemTags[tagPickerFor.id] || []).includes(t);
                  return (
                    <button
                      key={t}
                      className={`filter-chip ${applied ? "active" : ""}`}
                      onClick={() => toggleItemTag(tagPickerFor.id, t)}
                    >
                      <Tag size={12} /> {t}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Full-Screen Settings */}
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
                            title="Remove folder from app (keeps files on PC)"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="settings-section-title" style={{ marginTop: 8 }}>
                    Added Single Files ({singleFiles.length})
                  </div>
                  {singleFiles.length === 0 ? (
                    <div className="folder-empty-card">
                      <span>No individual video/song files added yet.</span>
                    </div>
                  ) : (
                    <div className="folder-list">
                      {singleFiles.map((fp) => (
                        <div key={fp} className="folder-item">
                          <FileAudio size={16} className="folder-item-icon" />
                          <span className="folder-path" title={fp}>
                            {fp}
                          </span>
                          <button
                            className="folder-remove-btn"
                            onClick={() => handleRemoveSingleFile(fp)}
                            title="Remove file from app (keeps file on PC)"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="settings-divider" />
                  <div className="settings-section-title">Cross-Mode Playback & Controls</div>

                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Show Music Controls in Video Mode</div>
                      <div className="setting-desc">
                        Keep the bottom music player bar visible when switching to Video
                      </div>
                    </div>
                    <CapsuleToggle
                      variant="universal"
                      checked={settings.showMusicBarInVideoMode}
                      onChange={() =>
                        updateSetting("showMusicBarInVideoMode", !settings.showMusicBarInVideoMode)
                      }
                    />
                  </div>

                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Show Video Popup in Music Mode</div>
                      <div className="setting-desc">
                        Show the floating video miniplayer when switching from Video to Music
                      </div>
                    </div>
                    <CapsuleToggle
                      variant="universal"
                      checked={settings.showVideoPopupInMusicMode}
                      onChange={() =>
                        updateSetting(
                          "showVideoPopupInMusicMode",
                          !settings.showVideoPopupInMusicMode
                        )
                      }
                    />
                  </div>

                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Auto-Pause Immediately on Mode Switch</div>
                      <div className="setting-desc">
                        When OFF, media keeps playing until you start playing in the other mode
                      </div>
                    </div>
                    <CapsuleToggle
                      variant="universal"
                      checked={settings.autoPauseOnModeSwitch}
                      onChange={() =>
                        updateSetting("autoPauseOnModeSwitch", !settings.autoPauseOnModeSwitch)
                      }
                    />
                  </div>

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
                      <div className="setting-label">Default Folder & Video View</div>
                      <div className="setting-desc">Choose thumbnail cards or compact simple cards</div>
                    </div>
                    <select
                      className="setting-select"
                      value={settings.defaultFolderView}
                      onChange={(e) =>
                        updateSetting("defaultFolderView", e.target.value as FolderViewMode)
                      }
                    >
                      <option value="thumbnail">Thumbnail Folder & Video</option>
                      <option value="simple">Simple Folder & Video</option>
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
                  <div className="settings-section-title">
                    <Speaker size={13} /> Audio Equalizer & Channel Output (Video + Music)
                  </div>

                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Speaker Channel Output</div>
                      <div className="setting-desc">Stereo, Mono, Left Speaker Only, or Right Speaker Only</div>
                    </div>
                    <select
                      className="setting-select"
                      value={settings.audioChannelMode}
                      onChange={(e) =>
                        updateSetting("audioChannelMode", e.target.value as AudioChannelMode)
                      }
                    >
                      <option value="stereo">Stereo</option>
                      <option value="mono">Mono</option>
                      <option value="left">Left Speaker Only</option>
                      <option value="right">Right Speaker Only</option>
                    </select>
                  </div>

                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Equalizer Preset</div>
                      <div className="setting-desc">Applies live to both Video and Music playback</div>
                    </div>
                    <select
                      className="setting-select"
                      value={settings.eqPreset}
                      onChange={(e) => {
                        const preset = e.target.value as EqPresetName;
                        updateSetting("eqPreset", preset);
                        if (preset !== "custom") {
                          updateSetting("eqCustomGains", [...EQ_PRESETS[preset].gains]);
                        }
                      }}
                    >
                      {Object.entries(EQ_PRESETS).map(([key, val]) => (
                        <option key={key} value={key}>
                          {val.label}
                        </option>
                      ))}
                      <option value="custom">Custom</option>
                    </select>
                  </div>

                  <div className="eq-sliders-card">
                    {EQ_BAND_LABELS.map((label, idx) => {
                      const val =
                        settings.eqPreset === "custom"
                          ? settings.eqCustomGains[idx]
                          : EQ_PRESETS[settings.eqPreset].gains[idx];
                      return (
                        <div key={label} className="eq-band">
                          <span className="eq-val">{val > 0 ? `+${val}` : val}dB</span>
                          <input
                            type="range"
                            min={-12}
                            max={12}
                            step={1}
                            value={val}
                            onChange={(e) => {
                              const next = [...audioConfig.gains];
                              next[idx] = Number(e.target.value);
                              updateSetting("eqPreset", "custom");
                              updateSetting("eqCustomGains", next);
                            }}
                          />
                          <span className="eq-freq">{label}</span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="settings-divider" />
                  <div className="settings-actions-row">
                    <button className="danger-btn" onClick={handleClearFolders}>
                      <Trash2 size={14} /> Clear App Library
                    </button>
                    <button className="secondary-btn" onClick={handleResetSettings}>
                      <RotateCcw size={14} /> Reset Defaults
                    </button>
                  </div>
                </div>
              )}

              {settingsTab === "video" && (
                <div className="settings-group">
                  <div className="settings-section-title">
                    <Sparkles size={13} /> Video Quality Enhancement
                  </div>

                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Enhance Video Quality</div>
                      <div className="setting-desc">Boost clarity, contrast, and color vibrancy live</div>
                    </div>
                    <select
                      className="setting-select"
                      value={settings.videoEnhanceMode}
                      onChange={(e) =>
                        updateSetting("videoEnhanceMode", e.target.value as VideoEnhanceMode)
                      }
                    >
                      <option value="off">Off (Original)</option>
                      <option value="auto">Auto Enhance</option>
                      <option value="custom">Custom Controls</option>
                    </select>
                  </div>

                  {settings.videoEnhanceMode === "custom" && (
                    <div className="enhance-sliders-card">
                      <div className="enhance-slider-row">
                        <span>Brightness ({settings.videoBrightness}%)</span>
                        <input
                          type="range"
                          min={50}
                          max={150}
                          value={settings.videoBrightness}
                          onChange={(e) =>
                            updateSetting("videoBrightness", Number(e.target.value))
                          }
                        />
                      </div>
                      <div className="enhance-slider-row">
                        <span>Contrast ({settings.videoContrast}%)</span>
                        <input
                          type="range"
                          min={50}
                          max={150}
                          value={settings.videoContrast}
                          onChange={(e) =>
                            updateSetting("videoContrast", Number(e.target.value))
                          }
                        />
                      </div>
                      <div className="enhance-slider-row">
                        <span>Saturation ({settings.videoSaturation}%)</span>
                        <input
                          type="range"
                          min={0}
                          max={200}
                          value={settings.videoSaturation}
                          onChange={(e) =>
                            updateSetting("videoSaturation", Number(e.target.value))
                          }
                        />
                      </div>
                    </div>
                  )}

                  <div className="settings-divider" />
                  <div className="settings-section-title">Video Playback & Library</div>

                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Show Recently Watched Section</div>
                      <div className="setting-desc">Display your recent watch strip at the top of Videos</div>
                    </div>
                    <CapsuleToggle
                      variant="video"
                      checked={settings.showRecentWatch}
                      onChange={() =>
                        updateSetting("showRecentWatch", !settings.showRecentWatch)
                      }
                    />
                  </div>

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
                      <div className="setting-label">Default Shuffle Scope</div>
                      <div className="setting-desc">Shuffle only the selected folder/playlist or all music</div>
                    </div>
                    <select
                      className="setting-select"
                      value={settings.shuffleScope}
                      onChange={(e) =>
                        updateSetting("shuffleScope", e.target.value as ShuffleScope)
                      }
                    >
                      <option value="current">Current Folder / Playlist</option>
                      <option value="all">All Folders & Music</option>
                    </select>
                  </div>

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
                      <div className="setting-desc">Display FLAC / MP3 / MP4 AUDIO pills in the tracklist</div>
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
        crossOrigin="anonymous"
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

      {showBottomMusicBar && activeTrack && (
        <footer className="player-bar">
          <div className="player-left">
            <div className="mini-art">
              {activeTrack.kind === "video" ? <Film size={18} /> : <Music size={18} />}
            </div>
            <div className="mini-info">
              <div className="mini-title">{activeTrack.name}</div>
              <div className="mini-sub">
                {activeTrack.folder} • {activeTrack.ext} • {activeTrack.size_mb} MB
              </div>
            </div>
          </div>

          <div className="player-center">
            <div className="player-controls">
              <button
                className={`ctrl-btn ${shuffle ? "active" : ""}`}
                onClick={() => setShuffle((s) => !s)}
                title={shuffle ? "Shuffle ON" : "Shuffle OFF"}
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
                title={repeat ? "Repeat ON" : "Repeat OFF"}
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
            <button
              className={`ctrl-btn ${lyricsOpen ? "active" : ""}`}
              title="Synced Lyrics (.lrc)"
              onClick={() => {
                setMode("music");
                setLyricsOpen((o) => !o);
              }}
            >
              <Mic2 size={18} />
            </button>
            <button
              className={`ctrl-btn ${queuePanelOpen ? "active" : ""}`}
              title="Queues"
              onClick={() => {
                setMode("music");
                setQueuePanelOpen((o) => !o);
              }}
            >
              <ListOrdered size={18} />
            </button>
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