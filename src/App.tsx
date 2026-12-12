import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getVersion } from "@tauri-apps/api/app";
import { open, save } from "@tauri-apps/plugin-dialog";
import { check, Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import {
  Play, Pause, SkipBack, SkipForward, Volume2, VolumeX, FolderPlus,
  FilePlus, Search, Film, Music, Heart, Shuffle, Repeat, ArrowLeft, ArrowRight, ArrowUp, ArrowDown, ArrowUpDown,
  Folder, ListMusic, Trash2, Upload, Settings, X, Sliders, RotateCcw,
  Copy, ClipboardPaste, Pencil, ChevronRight, ChevronDown, Star, Tag, Plus, Clock,
  Speaker, Mic2, ListPlus, ListOrdered,
  FileAudio, GripHorizontal, MinusCircle, ExternalLink, CheckCircle2, Keyboard, HardDrive, RefreshCw, EyeOff, Flame, History, Timer, Bookmark, Gauge, Wrench, Info, PictureInPicture2, Pin, PinOff, Maximize2, Cpu, Globe, Coffee, Video, Link2, ArrowLeftRight, Scissors, FileText, Edit3, Save, RotateCw, LayoutGrid, PanelLeftClose, PanelLeftOpen, FolderInput, User, Disc, PanelRight, Palette, CheckSquare, Square, Image as ImageIcon, Check, FolderOpen, Layers,
} from "lucide-react";
import {
  extractDominantCoverColors,
  clearCoverColorCacheForUrl,
  ExtractedCoverColors,
} from "./coverColor";
import {
  ThemeConfig,
  CustomThemePreset,
  DEFAULT_THEME_CONFIG,
  THEME_PRESETS,
  MUSIC_ACCENT_SWATCHES,
  VIDEO_ACCENT_SWATCHES,
  applyThemeVariables,
} from "./themes";
import pkg from "../package.json";
import IgneelVideoPlayer, {
  ChapterInfo, AudioTrack, SubtitleTrack, AudioChannelMode, VideoPlayerHandle, applyAudioPipeline, getMediaElementAnalyser, setMediaFadeGain, cancelMediaFade, MediaBookmark, AudioOutputOption, VideoEnhanceSettings, SubtitleStyleSettings, DEFAULT_SUBTITLE_STYLE, VideoAspectPreset,
} from "./IgneelVideoPlayer";
import {
  DspProfileSettings,
  CustomSavedPreset,
  createDefaultDspProfile,
  mergeDspProfile,
} from "./dspConfig";
import { EqualizerDspPanel } from "./EqualizerDspPanel";
import { useMediaSession } from "./useMediaSession";
import { buildSequentialVideoQueue, parseEpisodeKey } from "./episodeOrder";
import { ViewLayoutMode, normalizeViewLayout, isCardGridLayout, VIEW_LAYOUT_OPTIONS } from "./viewLayouts";
import {
  ExplorerSortField,
  ExplorerSortState,
  cycleSortColumn,
  sortMediaList,
  sortFolderList,
  stepViewDensity,
} from "./sortMedia";
import { LayoutPickerMenu } from "./LayoutPickerMenu";
import { SortPickerMenu } from "./SortPickerMenu";
import { WaveformScrubber } from "./WaveformScrubber";
import { BatchRenameModal } from "./BatchRenameModal";
import {
  AudioVisualizer,
  AudioVisualizerStyle,
  AUDIO_VISUALIZER_OPTIONS,
} from "./AudioVisualizer";
import {
  collectDiskDirCrumbs,
  getParentDiskDir,
  isPathInsideDir,
  normalizeFsPath,
} from "./folderTreeUtils";
import { LyricLine, parseAnyLyrics, serializeLyricsToLrc, formatLrcTimestamp } from "./lyricsUtils";
import { buildShuffleCycle } from "./shuffleQueue";
import {
  LoudnessNormMode,
  AudioAnalysisResult,
  analyzeAudioTrackBoundaries,
  computeLoudnessLinearMultiplier,
  getCachedAudioAnalysis,
} from "./audioAnalyzer";
import "./App.css";

interface MediaFile { path: string; name: string; folder: string; ext: string; kind: "video" | "audio"; size_mb: number; added_at?: number; }
interface AppFolder { id: string; name: string; videos: MediaFile[]; subfolders: AppFolder[]; sourceDir?: string; }
interface MediaStats {
  firstSeenAt: Record<string, number>;
  playCounts: Record<string, number>;
  watchedPaths: string[];
}
interface ResumeEntry {
  position: number;
  duration: number;
  updatedAt: number;
}
interface LibraryWatchUpdate {
  files: MediaFile[];
  renames: { from: string; to: string }[];
  removed_paths: string[];
}
interface MusicPlaylist { id: string; name: string; trackPaths: string[]; folderId?: string | null; }
interface PlaylistFolder { id: string; name: string; expanded?: boolean; }
interface MusicQueue { id: string; name: string; trackPaths: string[]; }
interface VideoMetadata { duration: number; video_codec: string; chapters: ChapterInfo[]; audio_tracks: AudioTrack[]; subtitles: SubtitleTrack[]; }
interface InputModalState { title: string; placeholder: string; confirmLabel: string; onConfirm: (value: string) => void; }
interface ConfirmModalState { title: string; message: string; confirmLabel: string; onConfirm: () => void; }
interface ContextMenuState { x: number; y: number; track: MediaFile; }
interface AudioMetadata {
  title: string | null;
  artist: string | null;
  album: string | null;
  album_artist?: string | null;
  genre?: string | null;
  year?: string | null;
  track_number?: string | null;
  comment?: string | null;
  cover_path: string | null;
  replaygain_track_gain_db?: number | null;
  replaygain_album_gain_db?: number | null;
  replaygain_track_peak?: number | null;
}
interface MetadataEditorState {
  tracks: MediaFile[];
  loading: boolean;
  saving: boolean;
  error: string | null;
  successMsg: string | null;
  applyTitle: boolean;
  title: string;
  applyArtist: boolean;
  artist: string;
  applyAlbum: boolean;
  album: string;
  applyAlbumArtist: boolean;
  albumArtist: string;
  applyGenre: boolean;
  genre: string;
  applyYear: boolean;
  year: string;
  applyTrackNumber: boolean;
  trackNumber: string;
  applyComment: boolean;
  comment: string;
  coverAction: "keep" | "set" | "remove";
  coverImagePath: string | null;
  previewCoverUrl: string | null;
  mixedFields: Record<string, boolean>;
}
interface MediaStreamSummary {
  index: number;
  codec_type: string;
  codec: string;
  language: string;
  title: string;
  details: string;
}
interface MediaCodecInfo {
  file_name: string;
  file_path: string;
  container_format: string;
  duration: number;
  file_size_bytes: number;
  overall_bitrate_bps: number | null;
  has_video: boolean;
  video_codec: string | null;
  video_codec_long: string | null;
  video_profile: string | null;
  width: number | null;
  height: number | null;
  frame_rate: string | null;
  video_bitrate_bps: number | null;
  pixel_format: string | null;
  color_space: string | null;
  has_audio: boolean;
  audio_codec: string | null;
  audio_codec_long: string | null;
  sample_rate_hz: number | null;
  channels: number | null;
  channel_layout: string | null;
  audio_bitrate_bps: number | null;
  bits_per_sample: number | null;
  streams: MediaStreamSummary[];
}
interface FileAssociationStatus {
  supported: boolean;
  registered: boolean;
  exe_path: string;
  video_formats_count: number;
  audio_formats_count: number;
}
interface RemovableDrive {
  path: string;
  letter: string;
  label: string;
  drive_type: string;
}

interface HotkeyRegistrationStatus {
  action: GlobalHotkeyAction;
  shortcut: string;
  registered: boolean;
  error?: string | null;
}
interface PersistedUiState {
  mode?: Mode;
  folderView?: FolderViewMode;
  videoRecentOpen?: boolean;
  theaterMode?: boolean;
  volume?: number;
  muted?: boolean;
  shuffle?: boolean;
  repeat?: boolean;
  musicFilter?: string;
  queuePanelOpen?: boolean;
  nowPlayingPanelOpen?: boolean;
  selectedQueueId?: string;
  videoPopupPos?: { x: number; y: number };
  musicPopupPos?: { x: number; y: number };
  musicSidebarWidth?: number;
  musicSidebarCollapsed?: boolean;
  sidebarCategoryChip?: SidebarCategoryChip;
}
type SidebarCategoryChip = "all" | "playlists" | "artists" | "albums" | "folders" | "collections";
type Mode = "video" | "music";
type ModeSwitchBehavior =
  | "keep_playing_with_popup"
  | "keep_playing_no_popup"
  | "stop_no_popup"
  | "stop_with_popup";
type SettingsTab = "universal" | "theme" | "video" | "music" | "controls" | "about";
type KeybindCategory = "Playback" | "Audio" | "Window & View" | "Navigation";
type FolderViewMode = ViewLayoutMode;
type VideoEnhanceMode = "off" | "auto" | "custom";
interface WorkspaceTab {
  id: string;
  mode: Mode;
  folderPath: string[];
  diskDirPath: string | null;
  musicFilter: string;
  smartVideoFilter: "recent_added" | "most_played" | "unwatched" | null;
}

interface LibraryUndoSnapshot {
  label: string;
  playlists: MusicPlaylist[];
  trackOrder: string[];
  queues: MusicQueue[];
  manualVideoQueue: MediaFile[];
}
type SearchCategoryFilter = "all" | "action" | "video" | "audio" | "folder" | "playlist";
type PaletteItemKind = "action" | "song" | "video" | "folder" | "playlist";
interface UnifiedPaletteItem {
  id: string;
  kind: PaletteItemKind;
  title: string;
  subtitle: string;
  keywords?: string;
  tags?: string[];
  shortcut?: string;
  badge?: string;
  onTrigger: () => void;
  onQueue?: () => void;
}
type GlobalHotkeyAction = "playPause" | "next" | "prev" | "mute" | "miniplayer";
type GlobalHotkeysMap = Record<GlobalHotkeyAction, string>;

const DEFAULT_GLOBAL_HOTKEYS: GlobalHotkeysMap = {
  playPause: "Ctrl+Alt+Space",
  next: "Ctrl+Alt+Right",
  prev: "Ctrl+Alt+Left",
  mute: "Ctrl+Alt+M",
  miniplayer: "Ctrl+Alt+N",
};

const GLOBAL_HOTKEY_META: { action: GlobalHotkeyAction; label: string; desc: string }[] = [
  { action: "playPause", label: "Play / Pause", desc: "Toggle playback for the active video or song" },
  { action: "next", label: "Next Track / Video", desc: "Skip to the next item in queue, playlist, or folder" },
  { action: "prev", label: "Previous Track / Video", desc: "Go back to the previous item" },
  { action: "mute", label: "Mute / Unmute", desc: "Toggle audio mute for active playback" },
  { action: "miniplayer", label: "Toggle Mini-Player", desc: "Switch between full player and floating mini-player" },
];

interface KeybindCatalogEntry {
  id: string;
  category: KeybindCategory;
  label: string;
  desc: string;
  scope: "Video Player" | "Music Library" | "App-Wide" | "Hardware / SMTC" | "Global OS";
  keys?: string[];
  globalAction?: GlobalHotkeyAction;
  toggleable?: boolean;
  alwaysEnabled?: boolean;
}

const KEYBIND_CATEGORIES: KeybindCategory[] = ["Playback", "Audio", "Window & View", "Navigation"];

const GLOBAL_HOTKEY_CATEGORY: Record<GlobalHotkeyAction, KeybindCategory> = {
  playPause: "Playback",
  next: "Playback",
  prev: "Playback",
  mute: "Audio",
  miniplayer: "Window & View",
};

const IN_APP_KEYBINDS: KeybindCatalogEntry[] = [
  { id: "video_play_pause", category: "Playback", label: "Play / Pause Video", desc: "Toggle playback while watching a video", scope: "Video Player", keys: ["Space", "K"], toggleable: true },
  { id: "video_seek_step", category: "Playback", label: "Seek Forward / Backward (Step)", desc: "Skip forward or back by your configured seek step seconds", scope: "Video Player", keys: ["←", "→"], toggleable: true },
  { id: "video_seek_10", category: "Playback", label: "Seek Forward / Backward (10s)", desc: "Quick 10-second jump back (J) or forward (L)", scope: "Video Player", keys: ["J", "L"], toggleable: true },
  { id: "video_frame_step", category: "Playback", label: "Frame-by-Frame Step (-1 / +1 Frame)", desc: "Pause playback and step backward (,) or forward (.) by 1 frame", scope: "Video Player", keys: [",", "."], toggleable: true },
  { id: "video_intro_skip", category: "Playback", label: "Skip Intro / Outro", desc: "Jump forward by your configured Intro/Outro skip interval (default +85s)", scope: "Video Player", keys: ["N"], toggleable: true },
  { id: "video_snapshot", category: "Playback", label: "Capture Video Frame Snapshot", desc: "Save current video frame (with active color & geometry filters) as PNG/JPG", scope: "Video Player", keys: ["S"], toggleable: true },
  { id: "video_sub_offset", category: "Playback", label: "Shift Subtitle Timing (-100ms / +100ms)", desc: "Adjust subtitle sync offset live by 100ms steps", scope: "Video Player", keys: ["G", "H"], toggleable: true },
  { id: "video_hold_2x", category: "Playback", label: "Hold-to-2x Speed", desc: "Hold right mouse button on video or hold Z to temporarily play at 2x speed", scope: "Video Player", keys: ["Hold RMB", "Z"], toggleable: true },
  { id: "hw_media_keys", category: "Playback", label: "Hardware Media & Headset Controls", desc: "Keyboard media keys and Bluetooth Play/Pause/Next/Prev/Stop via Windows SMTC", scope: "Hardware / SMTC", keys: ["MediaPlayPause", "Next", "Prev", "Stop"], alwaysEnabled: true },
  { id: "video_volume", category: "Audio", label: "Volume Up / Down", desc: "Adjust video volume in 10% increments", scope: "Video Player", keys: ["↑", "↓"], toggleable: true },
  { id: "video_mute", category: "Audio", label: "Mute / Unmute Video", desc: "Toggle video audio mute", scope: "Video Player", keys: ["M"], toggleable: true },
  { id: "video_audio_delay", category: "Audio", label: "Shift Audio Delay (-100ms / +100ms)", desc: "Adjust live WebAudio output delay from 0ms to +2000ms", scope: "Video Player", keys: ["[", "]"], toggleable: true },
  { id: "video_fullscreen", category: "Window & View", label: "Toggle Fullscreen", desc: "Enter or exit fullscreen video playback", scope: "Video Player", keys: ["F"], toggleable: true },
  { id: "video_theater", category: "Window & View", label: "Toggle Theater Mode", desc: "Expand video stage across full window width", scope: "Video Player", keys: ["T"], toggleable: true },
  { id: "app_jump_timestamp", category: "Navigation", label: "Jump to Exact Timestamp", desc: "Open the HH:MM:SS timestamp jump modal while a video is open", scope: "Video Player", keys: ["Ctrl", "T"], toggleable: true },
  { id: "app_playlist_search", category: "Navigation", label: "Find / Filter Items in Current View", desc: "Search and filter items inside the active Video folder, Playlist, or Music view", scope: "App-Wide", keys: ["Ctrl", "F"], toggleable: true },
  { id: "app_explorer_new", category: "Navigation", label: "Create New Folder / Playlist", desc: "Create a new folder in Video library or a new playlist in Music library", scope: "App-Wide", keys: ["Ctrl", "Shift", "N"], toggleable: true },
  { id: "app_explorer_rename", category: "Navigation", label: "Inline Rename Selected / Focused Item", desc: "Rename focused folder, playlist, or media file inline", scope: "App-Wide", keys: ["F2"], toggleable: true },
  { id: "app_explorer_props", category: "Navigation", label: "Open Item / Multi-Selection Properties", desc: "Inspect file codec properties or multi-selection summary", scope: "App-Wide", keys: ["Alt", "Enter"], toggleable: true },
  { id: "app_explorer_delete", category: "Navigation", label: "Remove Selected / Focused Items", desc: "Remove selected or focused files/folders from library with confirmation", scope: "App-Wide", keys: ["Del", "Backspace"], toggleable: true },
  { id: "app_explorer_nav", category: "Navigation", label: "Back / Forward / Up Navigation", desc: "Navigate library & folder history (Alt+Left / Alt+Right / Alt+Up)", scope: "App-Wide", keys: ["Alt", "←", "→", "↑"], toggleable: true },
  { id: "app_explorer_select_all", category: "Navigation", label: "Select All in View / Zoom View", desc: "Select all visible items (Ctrl+A) or switch density with Ctrl+Scroll Wheel", scope: "App-Wide", keys: ["Ctrl", "A"], alwaysEnabled: true },
  { id: "app_command_palette", category: "Navigation", label: "Focus Search & Command Bar", desc: "Focus the unified topbar search to jump to any song, video, folder, playlist, or player action", scope: "App-Wide", keys: ["Ctrl", "K"], toggleable: true },
  { id: "app_workspace_tabs", category: "Navigation", label: "New / Close Workspace Tab", desc: "Open a new folder/playlist tab (Ctrl+T) or close the active tab (Ctrl+W)", scope: "App-Wide", keys: ["Ctrl+T", "Ctrl+W"], toggleable: true },
  { id: "app_undo", category: "Navigation", label: "Undo Playlist / Queue Action", desc: "Revert the last playlist reorder, add/remove, or queue edit", scope: "App-Wide", keys: ["Ctrl", "Z"], toggleable: true },
  { id: "app_type_ahead", category: "Navigation", label: "File Explorer Type-Ahead Jump", desc: "Type letters while browsing folders or playlists to jump directly to matching items", scope: "App-Wide", keys: ["A–Z"], alwaysEnabled: true },
  { id: "app_stream_url", category: "Navigation", label: "Open Network / Stream URL", desc: "Open the network stream modal for remote or LAN media URLs", scope: "App-Wide", keys: ["Ctrl", "N"], toggleable: true },
  { id: "app_confirm_enter", category: "Navigation", label: "Confirm Input / Submit Dialog", desc: "Submit active prompt modals, stream URL dialog, or tag input", scope: "App-Wide", keys: ["Enter"], alwaysEnabled: true },
  { id: "app_escape", category: "Navigation", label: "Close Overlay / Menus / Cancel Capture", desc: "Close open dialogs, player popups, or cancel hotkey recording", scope: "App-Wide", keys: ["Esc"], toggleable: true },
];

function loadPersistedUiState(): PersistedUiState {
  try {
    return JSON.parse(localStorage.getItem("vmp_ui_state") || "{}");
  } catch {
    return {};
  }
}

function formatHotkeyFromEvent(e: React.KeyboardEvent): string | null {
  const modifierKeys = ["Control", "Alt", "Shift", "Meta"];
  if (modifierKeys.includes(e.key)) return null;

  const mods: string[] = [];
  if (e.ctrlKey) mods.push("Ctrl");
  if (e.altKey) mods.push("Alt");
  if (e.shiftKey) mods.push("Shift");
  if (e.metaKey) mods.push("Win");

  let keyName = "";
  if (e.code === "Space" || e.key === " ") keyName = "Space";
  else if (e.key.startsWith("Arrow")) keyName = e.key.slice(5);
  else if (/^F([1-9]|1[0-9]|2[0-4])$/i.test(e.key)) keyName = e.key.toUpperCase();
  else if (/^[a-z0-9]$/i.test(e.key)) keyName = e.key.toUpperCase();
  else if (["Enter", "Tab", "Backspace", "Insert", "Delete", "Home", "End", "PageUp", "PageDown"].includes(e.key)) {
    keyName = e.key;
  } else if (["=", "-", "[", "]", ";", "'", ",", ".", "/", "\\", "`"].includes(e.key)) {
    keyName = e.key;
  } else {
    return null;
  }

  const isFunctionKey = /^F([1-9]|1[0-9]|2[0-4])$/.test(keyName);
  if (mods.length === 0 && !isFunctionKey) return null;
  return [...mods, keyName].join("+");
}

interface AppSettings {
  // Universal
  defaultMode: Mode;
  smoothTransitions: boolean;
  defaultFolderView: FolderViewMode;
  defaultVideoView: ViewLayoutMode;
  defaultMusicView: ViewLayoutMode;
  autoPauseOnModeSwitch: boolean;
  showMusicBarInVideoMode: boolean;
  showVideoPopupInMusicMode: boolean;
  modeSwitchBehavior: ModeSwitchBehavior;
  minimizeToTray: boolean;
  closeToTray: boolean;
  globalHotkeysEnabled: boolean;
  globalHotkeys: GlobalHotkeysMap;
  inAppShortcutsEnabled: boolean;
  disabledShortcuts: string[];
  preservesPitch: boolean;
  audioOutputDeviceId: string;
  saveToastSeconds: number;
  snapshotSaveDir: string;
  mediaOutputDir: string;
  watchLibraryFolders: boolean;
  restoreWindowState: boolean;
  taskbarIntegration: boolean;
  theme: ThemeConfig;
  // Video (with dedicated Video EQ & Channels + Advanced Enhancements)
  showRecentWatch: boolean;
  autoPlayNextVideo: boolean;
  sequentialEpisodeOrder: boolean;
  autoLoadSubtitles: boolean;
  preferredSubtitleLang: string;
  subtitleSyncStepMs: number;
  videoHardwareDecoding: boolean;
  preventDisplaySleep: boolean;
  resumeBehavior: "always" | "off";
  resumeThresholdSeconds: number;
  defaultAspectRatio: VideoAspectPreset;
  enableTimelineHoverPreview: boolean;
  enableCardHoverPreview: boolean;
  defaultSnapshotFormat: "png" | "jpg";
  defaultVideoSpeed: number;
  videoBoost: number;
  defaultTheaterMode: boolean;
  showChaptersStrip: boolean;
  seekStepSeconds: number;
  introOutroSkipEnabled: boolean;
  introSkipSeconds: number;
  outroSkipSeconds: number;
  videoEnhanceMode: VideoEnhanceMode;
  videoBrightness: number;
  videoContrast: number;
  videoSaturation: number;
  videoSharpness: number;
  videoHue: number;
  subtitleStyle: SubtitleStyleSettings;
  videoDsp: DspProfileSettings;
  videoChannelMode: AudioChannelMode;
  video8DEnabled: boolean;
  video8DSpeed: number;
  video8DDistance: number;
  // Music (all music settings + dedicated Music DSP & 8D Spatial Audio)
  autoPlayNextTrack: boolean;
  musicGaplessPlayback: boolean;
  musicCrossfadeSeconds: number;
  musicSilenceTrimming: boolean;
  musicLoudnessNorm: LoudnessNormMode;
  showMusicFormatBadge: boolean;
  musicAmbientGlow: boolean;
  musicSpeed: number;
  musicBoost: number;
  musicDsp: DspProfileSettings;
  musicChannelMode: AudioChannelMode;
  music8DEnabled: boolean;
  music8DSpeed: number;
  music8DDistance: number;
  musicVisualizerStyle: AudioVisualizerStyle;
  musicVisualizerIntensity: number;
  musicVisualizerInNowPlaying: boolean;
  musicVisualizerInLyrics: boolean;
  autoLoadLyrics: boolean;
  lyricsFontSize: number;
  playVideosAsAudioOnly: boolean;
  audioPurityMigrated?: boolean;
}

const DEFAULT_SETTINGS: AppSettings = {
  defaultMode: "video",
  smoothTransitions: true,
  defaultFolderView: "large",
  defaultVideoView: "large",
  defaultMusicView: "details",
  autoPauseOnModeSwitch: false,
  showMusicBarInVideoMode: true,
  showVideoPopupInMusicMode: true,
  modeSwitchBehavior: "keep_playing_with_popup",
  minimizeToTray: false,
  closeToTray: false,
  globalHotkeysEnabled: true,
  globalHotkeys: { ...DEFAULT_GLOBAL_HOTKEYS },
  inAppShortcutsEnabled: true,
  disabledShortcuts: [],
  preservesPitch: true,
  audioOutputDeviceId: "",
  saveToastSeconds: 5,
  snapshotSaveDir: "",
  mediaOutputDir: "",
  watchLibraryFolders: true,
  restoreWindowState: true,
  taskbarIntegration: true,
  theme: { ...DEFAULT_THEME_CONFIG },
  showRecentWatch: true,
  autoPlayNextVideo: true,
  sequentialEpisodeOrder: true,
  autoLoadSubtitles: true,
  preferredSubtitleLang: "auto",
  subtitleSyncStepMs: 100,
  videoHardwareDecoding: true,
  preventDisplaySleep: true,
  resumeBehavior: "always",
  resumeThresholdSeconds: 10,
  defaultAspectRatio: "auto",
  enableTimelineHoverPreview: true,
  enableCardHoverPreview: true,
  defaultSnapshotFormat: "png",
  defaultVideoSpeed: 1,
  videoBoost: 100,
  defaultTheaterMode: false,
  showChaptersStrip: true,
  seekStepSeconds: 10,
  introOutroSkipEnabled: true,
  introSkipSeconds: 85,
  outroSkipSeconds: 85,
  videoEnhanceMode: "off",
  videoBrightness: 100,
  videoContrast: 100,
  videoSaturation: 100,
  videoSharpness: 0,
  videoHue: 0,
  subtitleStyle: { ...DEFAULT_SUBTITLE_STYLE },
  videoDsp: createDefaultDspProfile(),
  videoChannelMode: "stereo",
  video8DEnabled: false,
  video8DSpeed: 0.18,
  video8DDistance: 45,
  autoPlayNextTrack: true,
  musicGaplessPlayback: true,
  musicCrossfadeSeconds: 0,
  musicSilenceTrimming: true,
  musicLoudnessNorm: "off",
  showMusicFormatBadge: true,
  musicAmbientGlow: true,
  musicSpeed: 1,
  musicBoost: 100,
  musicDsp: createDefaultDspProfile(),
  musicChannelMode: "stereo",
  music8DEnabled: false,
  music8DSpeed: 0.18,
  music8DDistance: 45,
  musicVisualizerStyle: "spectrum_bars",
  musicVisualizerIntensity: 100,
  musicVisualizerInNowPlaying: true,
  musicVisualizerInLyrics: true,
  autoLoadLyrics: true,
  lyricsFontSize: 26,
  playVideosAsAudioOnly: true,
  audioPurityMigrated: true,
};

const IS_BROWSER_PREVIEW =
  typeof window !== "undefined" &&
  !(window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;

let initialLaunchPromise: Promise<MediaFile[]> | null = null;
let initialLaunchConsumed = false;

const MOCK_FILES: MediaFile[] = [
  { path: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4", name: "Big Buck Bunny - 4K HDR Demo", folder: "Movies", ext: "MP4", kind: "video", size_mb: 158.4 },
  { path: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4", name: "Elephants Dream - Director Cut", folder: "Animations", ext: "MP4", kind: "video", size_mb: 112.0 },
  { path: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3", name: "Midnight Horizon (Future Bass Mix)", folder: "Electronic", ext: "FLAC", kind: "audio", size_mb: 34.2 },
  { path: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3", name: "Neon Drift - Instrumental", folder: "Electronic", ext: "MP3", kind: "audio", size_mb: 9.8 },
  { path: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-3.mp3", name: "Late Night Focus", folder: "Lo-Fi", ext: "WAV", kind: "audio", size_mb: 42.1 },
];

const MOCK_THUMBS: Record<string, string> = {
  "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4": "https://peach.blender.org/wp-content/uploads/title_anouncement.jpg?x11217",
  "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4": "https://upload.wikimedia.org/wikipedia/commons/e/e8/Elephants_Dream_s5_both.jpg",
};

const MOCK_LRC = `[00:00.50] Welcome to VMP Synced Lyrics
[00:04.00] Drop any .lrc file next to your song
[00:08.50] Or click Load .LRC right inside the player
[00:13.00] Click any lyric line to jump straight to that moment`;

const MOCK_META: VideoMetadata = {
  duration: 596,
  video_codec: "h264",
  chapters: [
    { id: 0, title: "Intro & Forest Morning", start: 0, end: 120, thumb: "https://peach.blender.org/wp-content/uploads/title_anouncement.jpg?x11217" },
    { id: 1, title: "The Three Rodents", start: 120, end: 290, thumb: "https://upload.wikimedia.org/wikipedia/commons/e/e8/Elephants_Dream_s5_both.jpg" },
  ],
  audio_tracks: [
    { index: 0, stream_index: 1, language: "ENG", title: "English 5.1", codec: "aac" },
    { index: 1, stream_index: 2, language: "JPN", title: "Japanese Stereo", codec: "aac" },
  ],
  subtitles: [],
};

function reorderArray<T>(list: T[], fromIdx: number, toIdx: number, pos: "before" | "after"): T[] {
  if (fromIdx < 0 || toIdx < 0 || fromIdx >= list.length || toIdx >= list.length) return list;
  let insertIdx = pos === "after" ? toIdx + 1 : toIdx;
  if (fromIdx === insertIdx || fromIdx + 1 === insertIdx) return list;
  const next = [...list];
  const [moved] = next.splice(fromIdx, 1);
  if (fromIdx < insertIdx) insertIdx -= 1;
  next.splice(insertIdx, 0, moved);
  return next;
}

function isInternalDragEvent(e: React.DragEvent): boolean {
  const types = Array.from(e.dataTransfer?.types || []);
  if (types.includes("Files")) return false;
  return types.includes("application/x-vmp-internal") || types.length === 0;
}

function getDropPosition(e: React.DragEvent<HTMLElement>): "before" | "after" {
  const rect = e.currentTarget.getBoundingClientRect();
  return e.clientY < rect.top + rect.height / 2 ? "before" : "after";
}

function formatTime(sec: number): string {
  if (!isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

const COLOR_LABELS: { id: string; label: string; hex: string }[] = [
  { id: "red", label: "Red", hex: "#ef4444" },
  { id: "orange", label: "Orange", hex: "#f97316" },
  { id: "yellow", label: "Yellow", hex: "#eab308" },
  { id: "green", label: "Green", hex: "#22c55e" },
  { id: "blue", label: "Blue", hex: "#3b82f6" },
  { id: "purple", label: "Purple", hex: "#a855f7" },
  { id: "pink", label: "Pink", hex: "#ec4899" },
];

function cloneFolderWithNewIds(folder: AppFolder, suffix = " (Copy)"): AppFolder {
  return {
    id: `fld_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: `${folder.name}${suffix}`,
    videos: [...folder.videos],
    subfolders: folder.subfolders.map((sf) => cloneFolderWithNewIds(sf, "")),
  };
}

function updateFolderTree(list: AppFolder[], pathIds: string[], updater: (target: AppFolder) => AppFolder): AppFolder[] {
  if (pathIds.length === 0) return list;
  const [head, ...rest] = pathIds;
  return list.map((f) => (f.id !== head ? f : rest.length === 0 ? updater(f) : { ...f, subfolders: updateFolderTree(f.subfolders, rest, updater) }));
}

function removeVideoFromFolderTree(list: AppFolder[], videoPath: string): AppFolder[] {
  return list.map((f) => ({ ...f, videos: f.videos.filter((v) => v.path !== videoPath), subfolders: removeVideoFromFolderTree(f.subfolders, videoPath) }));
}

function syncFolderTreeWithWatch(
  list: AppFolder[],
  folderFiles: MediaFile[],
  renameMap: Map<string, MediaFile>,
  removedSet: Set<string>,
  watchedDirs: string[]
): AppFolder[] {
  const folderVideos = folderFiles.filter((f) => f.kind === "video");
  const watchedNorm = watchedDirs.map((d) => d.toLowerCase());
  const activeVideoPaths = new Set(folderVideos.map((v) => v.path.toLowerCase()));

  const walk = (nodes: AppFolder[]): AppFolder[] =>
    nodes.map((node) => {
      const updatedVideos: MediaFile[] = [];
      const seen = new Set<string>();

      for (const v of node.videos) {
        const renamed = renameMap.get(v.path.toLowerCase());
        if (renamed) {
          if (!seen.has(renamed.path.toLowerCase())) {
            seen.add(renamed.path.toLowerCase());
            updatedVideos.push(renamed);
          }
          continue;
        }
        const vLow = v.path.toLowerCase();
        if (removedSet.has(vLow)) continue;
        // Remove videos that belonged to a watched PC folder if deleted on disk
        if (watchedNorm.some((wd) => vLow.startsWith(wd)) && !activeVideoPaths.has(vLow)) continue;
        if (!seen.has(vLow)) {
          seen.add(vLow);
          updatedVideos.push(v);
        }
      }

      if (node.sourceDir) {
        const srcLow = node.sourceDir.toLowerCase();
        for (const fv of folderVideos) {
          const fvLow = fv.path.toLowerCase();
          if (fvLow.startsWith(srcLow) && !seen.has(fvLow)) {
            seen.add(fvLow);
            updatedVideos.push(fv);
          }
        }
      }

      return { ...node, videos: updatedVideos, subfolders: walk(node.subfolders) };
    });

  return walk(list);
}

function addVideoToFolderById(list: AppFolder[], folderId: string, video: MediaFile): AppFolder[] {
  return list.map((f) => {
    if (f.id === folderId) return f.videos.some((v) => v.path === video.path) ? f : { ...f, videos: [...f.videos, video] };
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

function collectFolderVideos(list: AppFolder[]): MediaFile[] {
  const out: MediaFile[] = [];
  for (const fld of list) {
    out.push(...fld.videos);
    if (fld.subfolders.length > 0) out.push(...collectFolderVideos(fld.subfolders));
  }
  return out;
}

function getFirstFolderThumb(folder: AppFolder, thumbs: Record<string, string>): string | null {
  for (const v of folder.videos) if (thumbs[v.path]) return thumbs[v.path];
  for (const sf of folder.subfolders) { const t = getFirstFolderThumb(sf, thumbs); if (t) return t; }
  return null;
}

function CapsuleToggle({ checked, onChange, variant = "video" }: { checked: boolean; onChange: () => void; variant?: "universal" | "video" | "music"; }) {
  return (
    <button type="button" className={`capsule-toggle ${variant} ${checked ? "on" : "off"}`} onClick={onChange}>
      <span className="capsule-pill" />
      <span className="capsule-text">{checked ? "ON" : "OFF"}</span>
    </button>
  );
}

export default function App() {
  const [initialUiState] = useState<PersistedUiState>(() => loadPersistedUiState());
  const [settings, setSettings] = useState<AppSettings>(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem("igneel_settings") || "{}");
      const resolvedBehavior: ModeSwitchBehavior = parsed.modeSwitchBehavior
        ? parsed.modeSwitchBehavior
        : parsed.autoPauseOnModeSwitch
        ? (parsed.showMusicBarInVideoMode === false && parsed.showVideoPopupInMusicMode === false ? "stop_no_popup" : "stop_with_popup")
        : parsed.showMusicBarInVideoMode === false && parsed.showVideoPopupInMusicMode === false
        ? "keep_playing_no_popup"
        : "keep_playing_with_popup";
      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        modeSwitchBehavior: resolvedBehavior,
        musicLoudnessNorm: !parsed.audioPurityMigrated ? "off" : (parsed.musicLoudnessNorm ?? "off"),
        audioPurityMigrated: true,
        defaultFolderView: normalizeViewLayout(parsed.defaultFolderView, "large"),
        defaultVideoView: normalizeViewLayout(parsed.defaultVideoView ?? parsed.defaultFolderView, "large"),
        defaultMusicView: normalizeViewLayout(parsed.defaultMusicView, "details"),
        globalHotkeys: { ...DEFAULT_GLOBAL_HOTKEYS, ...(parsed.globalHotkeys || {}) },
        subtitleStyle: { ...DEFAULT_SUBTITLE_STYLE, ...(parsed.subtitleStyle || {}) },
        theme: { ...DEFAULT_THEME_CONFIG, ...(parsed.theme || {}) },
        videoDsp: mergeDspProfile(parsed.videoDsp),
        musicDsp: mergeDspProfile(parsed.musicDsp),
      };
    } catch { return DEFAULT_SETTINGS; }
  });
  const [customDspPresets, setCustomDspPresets] = useState<CustomSavedPreset[]>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem("vmp_custom_dsp_presets") || "[]");
      return Array.isArray(raw) ? raw : [];
    } catch { return []; }
  });
  useEffect(() => {
    localStorage.setItem("vmp_custom_dsp_presets", JSON.stringify(customDspPresets));
  }, [customDspPresets]);

  const [mode, setMode] = useState<Mode>(() => initialUiState.mode ?? settings.defaultMode);
  const [folderViewByScope, setFolderViewByScope] = useState<Record<string, ViewLayoutMode>>(() => {
    try { return JSON.parse(localStorage.getItem("vmp_folder_views") || "{}"); } catch { return {}; }
  });
  const [videoViewByScope, setVideoViewByScope] = useState<Record<string, ViewLayoutMode>>(() => {
    try { return JSON.parse(localStorage.getItem("vmp_video_views") || "{}"); } catch { return {}; }
  });
  const [musicViewByScope, setMusicViewByScope] = useState<Record<string, ViewLayoutMode>>(() => {
    try { return JSON.parse(localStorage.getItem("vmp_music_views") || "{}"); } catch { return {}; }
  });
  const [videoRecentOpen, setVideoRecentOpen] = useState<boolean>(() => initialUiState.videoRecentOpen ?? true);
  const [musicOnlyStarred, setMusicOnlyStarred] = useState(false);
  const [musicTagFilter, setMusicTagFilter] = useState<string | null>(null);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("universal");
  const [assocStatus, setAssocStatus] = useState<FileAssociationStatus | null>(null);
  const [assocBusy, setAssocBusy] = useState(false);
  const [assocFeedback, setAssocFeedback] = useState<string | null>(null);
  const [recordingHotkey, setRecordingHotkey] = useState<GlobalHotkeyAction | null>(null);
  const [hotkeyStatuses, setHotkeyStatuses] = useState<Record<string, HotkeyRegistrationStatus>>({});

  const [inputModal, setInputModal] = useState<InputModalState | null>(null);
  const [inputModalValue, setInputModalValue] = useState("");
  const [confirmModal, setConfirmModal] = useState<ConfirmModalState | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

  const openInputModal = (title: string, placeholder: string, initialValue: string, confirmLabel: string, onConfirm: (val: string) => void) => {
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

  const [folders, setFolders] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem("media_folders") || "[]"); } catch { return []; } });
  const [singleFiles, setSingleFiles] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem("igneel_single_files") || "[]"); } catch { return []; } });
  const [appFolders, setAppFolders] = useState<AppFolder[]>(() => { try { return JSON.parse(localStorage.getItem("igneel_app_folders") || "[]"); } catch { return []; } });
  const [currentFolderPath, setCurrentFolderPath] = useState<string[]>([]);
  const [copiedFolder, setCopiedFolder] = useState<AppFolder | null>(null);

  // Music Folder Renaming & Hiding
  const [musicFolderAliases, setMusicFolderAliases] = useState<Record<string, string>>(() => {
    try { return JSON.parse(localStorage.getItem("igneel_music_folder_aliases") || "{}"); } catch { return {}; }
  });
  const [hiddenMusicFolders, setHiddenMusicFolders] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem("igneel_hidden_music_folders") || "[]"); } catch { return []; }
  });

  const [playlists, setPlaylists] = useState<MusicPlaylist[]>(() => { try { return JSON.parse(localStorage.getItem("igneel_playlists") || "[]"); } catch { return []; } });
  const [playlistFolders, setPlaylistFolders] = useState<PlaylistFolder[]>(() => { try { return JSON.parse(localStorage.getItem("vmp_playlist_folders") || "[]"); } catch { return []; } });
  const [pinnedMusicItems, setPinnedMusicItems] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem("vmp_pinned_music_items") || "[]"); } catch { return []; } });
  const [musicSidebarWidth, setMusicSidebarWidth] = useState<number>(() => {
    const saved = initialUiState.musicSidebarWidth;
    return typeof saved === "number" && Number.isFinite(saved) ? Math.min(440, Math.max(195, saved)) : 265;
  });
  const [musicSidebarCollapsed, setMusicSidebarCollapsed] = useState<boolean>(() => initialUiState.musicSidebarCollapsed ?? false);
  const [isResizingSidebar, setIsResizingSidebar] = useState(false);
  const sidebarDragRef = useRef<{ startX: number; startWidth: number } | null>(null);
  const [draggedPlaylistId, setDraggedPlaylistId] = useState<string | null>(null);
  const [dragOverPlFolderId, setDragOverPlFolderId] = useState<string | null>(null);
  const [movePlModal, setMovePlModal] = useState<MusicPlaylist | null>(null);
  const [queues, setQueues] = useState<MusicQueue[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("igneel_queues") || "[]");
      return saved.length > 0 ? saved : [{ id: "q_default_1", name: "Queue 1", trackPaths: [] }];
    } catch { return [{ id: "q_default_1", name: "Queue 1", trackPaths: [] }]; }
  });
  const [selectedQueueId, setSelectedQueueId] = useState<string>(() => initialUiState.selectedQueueId || queues[0]?.id || "q_default_1");
  const [queuePanelOpen, setQueuePanelOpen] = useState(() => initialUiState.queuePanelOpen ?? false);
  const [nowPlayingPanelOpen, setNowPlayingPanelOpen] = useState(() => initialUiState.nowPlayingPanelOpen ?? false);
  const [sidebarCategoryChip, setSidebarCategoryChip] = useState<SidebarCategoryChip>(() => initialUiState.sidebarCategoryChip || "all");
  const [collapsedSidebarSections, setCollapsedSidebarSections] = useState<Record<string, boolean>>(() => {
    try { return JSON.parse(localStorage.getItem("vmp_music_sidebar_sections") || "{}"); } catch { return {}; }
  });
  const DEFAULT_SIDEBAR_SECTION_ORDER = [
    "library",
    "playlists",
    "folder:mixed",
    "folder:music",
    "folder:video",
    "fileTypes",
    "smart",
    "artists",
    "albums",
    "usb",
  ];
  const [sidebarSectionOrder, setSidebarSectionOrder] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("vmp_music_sidebar_order") || "null");
      if (Array.isArray(saved) && saved.length > 0) {
        const cleaned = saved.filter((k): k is string => typeof k === "string" && k !== "diskTree");
        const missing = DEFAULT_SIDEBAR_SECTION_ORDER.filter((k) => !cleaned.includes(k));
        return [...cleaned, ...missing];
      }
    } catch {}
    return DEFAULT_SIDEBAR_SECTION_ORDER;
  });
  const [draggedSidebarSection, setDraggedSidebarSection] = useState<string | null>(null);
  const [dragOverSidebarSection, setDragOverSidebarSection] = useState<{ key: string; pos: "before" | "after" } | null>(null);
  const [playlistSearchOpen, setPlaylistSearchOpen] = useState(false);
  const [playlistSearchQuery, setPlaylistSearchQuery] = useState("");
  const [lyricsSourceMap, setLyricsSourceMap] = useState<Record<string, string>>({});
  const [coverBustMap, setCoverBustMap] = useState<Record<string, number>>({});
  const [coverColors, setCoverColors] = useState<ExtractedCoverColors | null>(null);
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [selectedTrackPaths, setSelectedTrackPaths] = useState<string[]>([]);
  const [videoMultiSelectMode, setVideoMultiSelectMode] = useState(false);
  const [selectedVideoKeys, setSelectedVideoKeys] = useState<string[]>([]);
  const lastSelectedMusicPathRef = useRef<string | null>(null);
  const lastSelectedVideoKeyRef = useRef<string | null>(null);
  const [focusedMusicTrack, setFocusedMusicTrack] = useState<MediaFile | null>(null);
  const [focusedVideoTarget, setFocusedVideoTarget] = useState<{ kind: "video"; video: MediaFile } | { kind: "folder"; folder: AppFolder } | null>(null);
  const [videoContextMenu, setVideoContextMenu] = useState<{ x: number; y: number; target: { kind: "video"; video: MediaFile } | { kind: "folder"; folder: AppFolder } } | null>(null);
  const [workspaceContextMenu, setWorkspaceContextMenu] = useState<{ x: number; y: number; zone: "workspace" | "topbar" | "miniplayer" } | null>(null);
  const [windowAlwaysOnTop, setWindowAlwaysOnTop] = useState(false);
  const [customThemePresets, setCustomThemePresets] = useState<CustomThemePreset[]>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem("vmp_custom_theme_presets") || "[]");
      return Array.isArray(raw) ? raw : [];
    } catch { return []; }
  });
  const [newCustomThemeName, setNewCustomThemeName] = useState("");
  const [renamingThemeId, setRenamingThemeId] = useState<string | null>(null);
  const [renamingThemeDraft, setRenamingThemeDraft] = useState("");
  const [inlineRename, setInlineRename] = useState<{ key: string; kind: "appFolder" | "playlist" | "musicFolder" | "mediaFile"; value: string; original: string; mediaItem?: MediaFile; folderId?: string } | null>(null);
  const [batchPropsModal, setBatchPropsModal] = useState<{ title: string; subtitle: string; items: MediaFile[]; folderSummary?: { count: number; totalSizeMb: number; tags: string[]; starred: boolean; revealPath?: string | null } } | null>(null);
  const [videoNavHistory, setVideoNavHistory] = useState<string[][]>([[]]);
  const [videoNavIndex, setVideoNavIndex] = useState(0);
  const [musicNavHistory, setMusicNavHistory] = useState<string[]>(() => [initialUiState.musicFilter || "ALL"]);
  const [musicNavIndex, setMusicNavIndex] = useState(0);
  const [videoSearchOpen, setVideoSearchOpen] = useState(false);
  const [videoSearchQuery, setVideoSearchQuery] = useState("");
  const videoSearchInputRef = useRef<HTMLInputElement | null>(null);
  const [videoSort, setVideoSort] = useState<ExplorerSortState>({ field: "default", dir: "asc" });
  const [musicSort, setMusicSort] = useState<ExplorerSortState>({ field: "default", dir: "asc" });
  const [densityZoomOsd, setDensityZoomOsd] = useState<{ id: number; text: string } | null>(null);
  const [topSearchOpen, setTopSearchOpen] = useState(false);
  const [topSearchActiveIdx, setTopSearchActiveIdx] = useState(0);
  const topSearchBoxRef = useRef<HTMLDivElement | null>(null);
  const topSearchInputRef = useRef<HTMLInputElement | null>(null);
  const topSearchListRef = useRef<HTMLDivElement | null>(null);
  const [hoveredPreviewPath, setHoveredPreviewPath] = useState<string | null>(null);
  const [hoverPreviewFailed, setHoverPreviewFailed] = useState(false);
  const hoverPreviewTimerRef = useRef<number | null>(null);
  const musicVolGroupRef = useRef<HTMLDivElement | null>(null);
  const compactVolGroupRef = useRef<HTMLDivElement | null>(null);
  const musicVolumeRef = useRef(0.85);
  const [manualVideoQueue, setManualVideoQueue] = useState<MediaFile[]>([]);
  const [activeDiskDirPath, setActiveDiskDirPath] = useState<string | null>(null);
  const [workspaceTabs, setWorkspaceTabs] = useState<WorkspaceTab[]>(() => [
    {
      id: "tab_main",
      mode: initialUiState.mode ?? DEFAULT_SETTINGS.defaultMode,
      folderPath: [],
      diskDirPath: null,
      musicFilter: initialUiState.musicFilter || "ALL",
      smartVideoFilter: null,
    },
  ]);
  const [activeWorkspaceTabId, setActiveWorkspaceTabId] = useState("tab_main");
  const [dragOverTabId, setDragOverTabId] = useState<string | null>(null);
  const switchingTabRef = useRef(false);
  const undoStackRef = useRef<LibraryUndoSnapshot[]>([]);
  const [undoCount, setUndoCount] = useState(0);
  const [queueToast, setQueueToast] = useState<{ id: number; title: string; subtitle: string } | null>(null);
  const [typeAheadHud, setTypeAheadHud] = useState<{ query: string; match: string | null } | null>(null);
  const typeAheadBufRef = useRef("");
  const typeAheadTimerRef = useRef<number | null>(null);
  const videoGridRef = useRef<HTMLDivElement | null>(null);
  const musicMainRef = useRef<HTMLElement | null>(null);
  const [metaEditorModal, setMetaEditorModal] = useState<MetadataEditorState | null>(null);
  const [saveToast, setSaveToast] = useState<{
    id: number;
    title: string;
    path: string;
    totalSec: number;
    remainingMs: number;
    paused: boolean;
  } | null>(null);
  const audioSrcCacheRef = useRef<Record<string, string>>({});
  const playlistSearchInputRef = useRef<HTMLInputElement | null>(null);
  const sidebarChipsRef = useRef<HTMLDivElement | null>(null);
  const probedMetaPathsRef = useRef<Set<string>>(new Set());
  const activePanelLyricRef = useRef<HTMLButtonElement | null>(null);
  const [activePlaybackQueueId, setActivePlaybackQueueId] = useState<string | null>(null);
  const [draggedTrack, setDraggedTrack] = useState<MediaFile | null>(null);
  const [dragOverQueue, setDragOverQueue] = useState(false);
  const [dragOverQueueTabId, setDragOverQueueTabId] = useState<string | null>(null);
  const [dragOverPlaylistId, setDragOverPlaylistId] = useState<string | null>(null);

  const [dropActionModal, setDropActionModal] = useState<{ video: MediaFile; targetFolderId: string; targetFolderName: string } | null>(null);
  const [playlistDropModal, setPlaylistDropModal] = useState<{
    item: MediaFile;
    sourcePlaylistId: string;
    sourcePlaylistName: string;
    targetPlaylistId: string;
    targetPlaylistName: string;
  } | null>(null);

  const [trackOrder, setTrackOrder] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem("igneel_track_order") || "[]"); } catch { return []; } });
  const [dragOverTrack, setDragOverTrack] = useState<{ path: string; pos: "before" | "after" } | null>(null);
  const [draggedQueueIdx, setDraggedQueueIdx] = useState<number | null>(null);
  const [dragOverQueueItem, setDragOverQueueItem] = useState<{ idx: number; pos: "before" | "after" } | null>(null);
  const internalDragActiveRef = useRef(false);

  // Popup visibility & draggable positions
  const [musicPopupDismissed, setMusicPopupDismissed] = useState(false);
  const [videoPopupDismissed, setVideoPopupDismissed] = useState(false);
  const [videoPopupPos, setVideoPopupPos] = useState(() => initialUiState.videoPopupPos ?? { x: 24, y: 94 });
  const [musicPopupPos, setMusicPopupPos] = useState(() => initialUiState.musicPopupPos ?? { x: 24, y: 24 });

  const [lyricsOpen, setLyricsOpen] = useState(false);
  const [lyricsMap, setLyricsMap] = useState<Record<string, LyricLine[]>>(() => { try { return JSON.parse(localStorage.getItem("igneel_lyrics_cache") || "{}"); } catch { return {}; } });
  const [lyricsOffsetMs, setLyricsOffsetMs] = useState(0);
  const [lyricsTab, setLyricsTab] = useState<"view" | "studio">("view");
  const [lyricsStudioMode, setLyricsStudioMode] = useState<"write" | "sync">("sync");
  const [lyricsDraftText, setLyricsDraftText] = useState("");
  const [studioLines, setStudioLines] = useState<LyricLine[]>([]);
  const [studioCursorIdx, setStudioCursorIdx] = useState(0);
  const [lyricsSaveMsg, setLyricsSaveMsg] = useState<string | null>(null);
  const activeLyricRef = useRef<HTMLDivElement | null>(null);

  const [recentWatch, setRecentWatch] = useState<MediaFile[]>(() => { try { return JSON.parse(localStorage.getItem("igneel_recent_watch") || "[]"); } catch { return []; } });
  const [recentMusic, setRecentMusic] = useState<MediaFile[]>(() => { try { return JSON.parse(localStorage.getItem("vmp_recent_music") || "[]"); } catch { return []; } });
  const [resumePositions, setResumePositions] = useState<Record<string, ResumeEntry>>(() => {
    try { return JSON.parse(localStorage.getItem("vmp_resume_positions") || "{}"); } catch { return {}; }
  });
  const [videoStartResumeTime, setVideoStartResumeTime] = useState(0);
  const pendingAudioResumeRef = useRef(0);
  const activeVideoLivePosRef = useRef<{ path: string; position: number; duration: number } | null>(null);
  const lastResumeWriteAtRef = useRef<Record<string, number>>({});
  const [mediaStats, setMediaStats] = useState<MediaStats>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem("vmp_media_stats") || "{}");
      const fallbackWatched = (() => {
        try {
          const rw: MediaFile[] = JSON.parse(localStorage.getItem("igneel_recent_watch") || "[]");
          return rw.map((r) => r.path);
        } catch { return []; }
      })();
      return {
        firstSeenAt: raw.firstSeenAt || {},
        playCounts: raw.playCounts || {},
        watchedPaths: Array.isArray(raw.watchedPaths) ? raw.watchedPaths : fallbackWatched,
      };
    } catch {
      return { firstSeenAt: {}, playCounts: {}, watchedPaths: [] };
    }
  });
  const [smartVideoFilter, setSmartVideoFilter] = useState<"recent_added" | "most_played" | "unwatched" | null>(null);
  const [starredIds, setStarredIds] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem("igneel_starred") || "[]"); } catch { return []; } });
  const [customTags, setCustomTags] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem("igneel_custom_tags") || '["Favorites","4K","Watch Later"]'); } catch { return ["Favorites", "4K", "Watch Later"]; } });
  const [itemTags, setItemTags] = useState<Record<string, string[]>>(() => { try { return JSON.parse(localStorage.getItem("igneel_item_tags") || "{}"); } catch { return {}; } });
  const [itemRatings, setItemRatings] = useState<Record<string, number>>(() => {
    try { return JSON.parse(localStorage.getItem("vmp_item_ratings") || "{}"); } catch { return {}; }
  });
  const [itemColors, setItemColors] = useState<Record<string, string>>(() => {
    try { return JSON.parse(localStorage.getItem("vmp_item_colors") || "{}"); } catch { return {}; }
  });
  const [activeTagFilter, setActiveTagFilter] = useState<string | null>(null);
  const [colorFilter, setColorFilter] = useState<string | null>(null);
  const [minStarFilter, setMinStarFilter] = useState<number>(0);
  const [musicColorFilter, setMusicColorFilter] = useState<string | null>(null);
  const [musicMinStarFilter, setMusicMinStarFilter] = useState<number>(0);
  const [batchRenameItems, setBatchRenameItems] = useState<MediaFile[] | null>(null);
  const [batchRenameBusy, setBatchRenameBusy] = useState(false);
  const [onlyStarred, setOnlyStarred] = useState(false);
  const [tagPickerFor, setTagPickerFor] = useState<{ id: string; name: string } | null>(null);
  const [newTagInput, setNewTagInput] = useState("");

  // Search bar state (with Video/Music Category filter + Tag filter)
  const [search, setSearch] = useState("");
  const [searchCategoryFilter, setSearchCategoryFilter] = useState<SearchCategoryFilter>("all");
  const [searchTagFilter, setSearchTagFilter] = useState<string | null>(null);

  const [draggedVideo, setDraggedVideo] = useState<MediaFile | null>(null);
  const [dragOverFolderId, setDragOverFolderId] = useState<string | null>(null);

  const [likedPaths, setLikedPaths] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem("liked_songs") || "[]"); } catch { return []; } });
  const [files, setFiles] = useState<MediaFile[]>(() => (IS_BROWSER_PREVIEW ? MOCK_FILES : []));
  const [thumbnails, setThumbnails] = useState<Record<string, string>>(() => (IS_BROWSER_PREVIEW ? MOCK_THUMBS : {}));
  const [scanning, setScanning] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const [activeVideo, setActiveVideo] = useState<MediaFile | null>(null);
  const [videoMiniplayer, setVideoMiniplayer] = useState(false);
  const [videoIsPlaying, setVideoIsPlaying] = useState(false);
  const [playableVideoUrl, setPlayableVideoUrl] = useState<string>("");
  const [loadingVideo, setLoadingVideo] = useState(false);
  const [videoMeta, setVideoMeta] = useState<VideoMetadata>({ duration: 0, video_codec: "", chapters: [], audio_tracks: [], subtitles: [] });
  const [selectedAudioIndex, setSelectedAudioIndex] = useState(0);
  const [videoAudioDelayMs, setVideoAudioDelayMs] = useState(0);
  const [activeSubId, setActiveSubId] = useState<string | null>(null);
  const [activeSubUrl, setActiveSubUrl] = useState<string | null>(null);
  const [secondarySubId, setSecondarySubId] = useState<string | null>(null);
  const [secondarySubUrl, setSecondarySubUrl] = useState<string | null>(null);
  const [theaterMode, setTheaterMode] = useState(() => initialUiState.theaterMode ?? settings.defaultTheaterMode);
  const [videoPauseSignal, setVideoPauseSignal] = useState(0);
  const remuxTriedRef = useRef<string>("");
  const videoControlRef = useRef<VideoPlayerHandle | null>(null);
  const [videoPosState, setVideoPosState] = useState({ position: 0, duration: 0, playbackRate: 1 });
  const [activeMediaKind, setActiveMediaKind] = useState<"video" | "music" | null>(null);
  const [audioMetaMap, setAudioMetaMap] = useState<Record<string, AudioMetadata>>({});
  const [musicPosSyncTick, setMusicPosSyncTick] = useState(0);
  const videoProgressRef = useRef(0);
  const lastTaskbarKeyRef = useRef("");

  const [musicFilter, setMusicFilter] = useState<string>(() =>
    initialUiState.musicFilter && !initialUiState.musicFilter.startsWith("USB:")
      ? initialUiState.musicFilter
      : "ALL"
  );
  const [removableDrives, setRemovableDrives] = useState<RemovableDrive[]>([]);
  const [activeUsbDrive, setActiveUsbDrive] = useState<RemovableDrive | null>(null);
  const [usbMediaFiles, setUsbMediaFiles] = useState<MediaFile[]>([]);
  const [usbScanning, setUsbScanning] = useState(false);
  const [usbNotice, setUsbNotice] = useState<RemovableDrive | null>(null);
  const prevDrivesRef = useRef<RemovableDrive[]>([]);
  const [activeTrack, setActiveTrack] = useState<MediaFile | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(() => (typeof initialUiState.volume === "number" ? initialUiState.volume : 0.85));
  const [muted, setMuted] = useState(() => initialUiState.muted ?? false);
  const [shuffle, setShuffle] = useState(() => initialUiState.shuffle ?? false);
  const [repeat, setRepeat] = useState(() => initialUiState.repeat ?? false);
  const [playContextLabel, setPlayContextLabel] = useState<string>("All Music & Videos");
  const [playContextPaths, setPlayContextPaths] = useState<string[]>([]);
  const [shuffleQueue, setShuffleQueue] = useState<string[]>([]);
  const [shuffleHistory, setShuffleHistory] = useState<string[]>([]);
  const deckARef = useRef<HTMLAudioElement | null>(null);
  const deckBRef = useRef<HTMLAudioElement | null>(null);
  const activeDeckRef = useRef<"A" | "B">("A");
  const [activeDeck, setActiveDeck] = useState<"A" | "B">("A");
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const isMusicScrubbingRef = useRef(false);
  const transitioningRef = useRef(false);
  const transitionTimerRef = useRef<number | null>(null);
  const preloadedStandbyPathRef = useRef<string>("");
  const skipNextSrcAssignPathRef = useRef<string>("");
  const trimmedStartAppliedForPathRef = useRef<string>("");
  const [audioAnalysisMap, setAudioAnalysisMap] = useState<Record<string, AudioAnalysisResult>>({});

  const [bookmarksMap, setBookmarksMap] = useState<Record<string, MediaBookmark[]>>(() => {
    try { return JSON.parse(localStorage.getItem("vmp_bookmarks") || "{}"); } catch { return {}; }
  });
  const [audioOutputs, setAudioOutputs] = useState<AudioOutputOption[]>([]);
  const [musicAbLoop, setMusicAbLoop] = useState<{ a: number | null; b: number | null }>({ a: null, b: null });
  const [musicSpeedOpen, setMusicSpeedOpen] = useState(false);
  const [musicLoopBmOpen, setMusicLoopBmOpen] = useState(false);
  const [musicAudioPanelOpen, setMusicAudioPanelOpen] = useState(false);
  const [musicBmLabel, setMusicBmLabel] = useState("");
  const [musicBmNote, setMusicBmNote] = useState("");
  const [trackAudioTracks, setTrackAudioTracks] = useState<AudioTrack[]>([]);
  const [selectedMusicAudioIndex, setSelectedMusicAudioIndex] = useState(0);
  const [loadingMusicAudio, setLoadingMusicAudio] = useState(false);

  const [sleepMode, setSleepMode] = useState<"off" | "countdown" | "end_of_item">("off");
  const [sleepAction, setSleepAction] = useState<"pause" | "minimize" | "close">("pause");
  const [sleepRemainingSec, setSleepRemainingSec] = useState(0);
  const [sleepPopoverOpen, setSleepPopoverOpen] = useState(false);
  const [customSleepMin, setCustomSleepMin] = useState("25");
  const [cleanupBusy, setCleanupBusy] = useState(false);
  const [cleanupSummary, setCleanupSummary] = useState<string | null>(null);
  const [compactMiniPlayer, setCompactMiniPlayer] = useState(false);
  const [compactAlwaysOnTop, setCompactAlwaysOnTop] = useState(true);
  const [mediaInfoModal, setMediaInfoModal] = useState<{ item: MediaFile; loading: boolean; info: MediaCodecInfo | null; error?: string } | null>(null);
  const [appVersion, setAppVersion] = useState<string>(pkg.version);
  const [availableUpdate, setAvailableUpdate] = useState<Update | null>(null);
  const [updateChecking, setUpdateChecking] = useState(false);
  const [updateInstalling, setUpdateInstalling] = useState(false);
  const [updateProgressPct, setUpdateProgressPct] = useState<number | null>(null);
  const [updateBytes, setUpdateBytes] = useState<{ downloaded: number; total: number }>({ downloaded: 0, total: 0 });
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);
  const [updateDialogOpen, setUpdateDialogOpen] = useState(false);
  const [updateStatusKind, setUpdateStatusKind] = useState<"checking" | "up_to_date" | "available" | "error" | null>(null);
  const [updateCheckMessage, setUpdateCheckMessage] = useState<string | null>(null);
  const [updateErrorMessage, setUpdateErrorMessage] = useState<string | null>(null);

  // Direct Network / Stream URL (Ctrl+N)
  const [streamModalOpen, setStreamModalOpen] = useState(false);
  const [streamUrlInput, setStreamUrlInput] = useState("");
  const [streamTitleInput, setStreamTitleInput] = useState("");
  const [streamKindPref, setStreamKindPref] = useState<"auto" | "video" | "audio">("auto");
  const [streamError, setStreamError] = useState<string | null>(null);
  const [recentStreams, setRecentStreams] = useState<{ url: string; title: string; kind: "video" | "audio" }[]>(() => {
    try { return JSON.parse(localStorage.getItem("vmp_recent_streams") || "[]"); } catch { return []; }
  });

  // Media Converter & Audio Extractor
  const [converterOpen, setConverterOpen] = useState(false);
  const [convInputPath, setConvInputPath] = useState("");
  const [convOutputPath, setConvOutputPath] = useState("");
  const [convMode, setConvMode] = useState<"extract_audio" | "convert_video">("extract_audio");
  const [convTargetFormat, setConvTargetFormat] = useState("wav");
  const [convAudioBitrate, setConvAudioBitrate] = useState("192k");
  const [convVideoQuality, setConvVideoQuality] = useState("balanced");
  const [convAudioTrackIndex, setConvAudioTrackIndex] = useState(0);
  const [convAudioTracks, setConvAudioTracks] = useState<AudioTrack[]>([]);
  const [customFfmpegPath, setCustomFfmpegPath] = useState(() => localStorage.getItem("vmp_custom_ffmpeg") || "");
  const [ffmpegStatus, setFfmpegStatus] = useState<{ available: boolean; path: string; source: string } | null>(null);
  const [convRunning, setConvRunning] = useState(false);
  const [convProgressPct, setConvProgressPct] = useState(0);
  const [convProgressMsg, setConvProgressMsg] = useState("");
  const [convError, setConvError] = useState<string | null>(null);
  const [convResult, setConvResult] = useState<{ output_path: string; size_mb: number; media_file: MediaFile | null } | null>(null);

  // Precision Video Tools: Timestamp Jump (Ctrl+T), Frame Snapshot & Clip Trimmer
  const [jumpModalOpen, setJumpModalOpen] = useState(false);
  const [jumpInput, setJumpInput] = useState("00:00:00");
  const [jumpError, setJumpError] = useState<string | null>(null);
  const [trimModalOpen, setTrimModalOpen] = useState(false);
  const [trimStartSec, setTrimStartSec] = useState(0);
  const [trimEndSec, setTrimEndSec] = useState(10);
  const [trimOutputPath, setTrimOutputPath] = useState("");
  const [trimFastCopy, setTrimFastCopy] = useState(true);
  const [trimRunning, setTrimRunning] = useState(false);
  const [trimProgressPct, setTrimProgressPct] = useState(0);
  const [trimProgressMsg, setTrimProgressMsg] = useState("");
  const [trimError, setTrimError] = useState<string | null>(null);
  const [trimResult, setTrimResult] = useState<{ output_path: string; size_mb: number; media_file: MediaFile | null } | null>(null);

  const isRemoteMediaUrl = useCallback((p: string) => /^(https?:|rtsp:|mms:|blob:)/i.test(p.trim()), []);
  const toPlayableSrc = useCallback(
    (p: string) => (IS_BROWSER_PREVIEW || isRemoteMediaUrl(p) ? p : convertFileSrc(p)),
    [isRemoteMediaUrl]
  );

  const formatHmsFull = (sec: number) => {
    const s = Math.max(0, Math.floor(sec || 0));
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  };

  const parseHmsTimestamp = (raw: string): number | null => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (/^\d+(\.\d+)?$/.test(trimmed)) {
      const n = Number(trimmed);
      return Number.isFinite(n) && n >= 0 ? n : null;
    }
    const parts = trimmed.split(":").map((p) => p.trim());
    if (parts.length < 2 || parts.length > 3) return null;
    const nums = parts.map((p) => Number(p));
    if (nums.some((n) => !Number.isFinite(n) || n < 0)) return null;
    if (parts.length === 2) {
      if (nums[1] >= 60) return null;
      return nums[0] * 60 + nums[1];
    }
    if (nums[1] >= 60 || nums[2] >= 60) return null;
    return nums[0] * 3600 + nums[1] * 60 + nums[2];
  };

  const openTimestampJump = useCallback(() => {
    if (!activeVideo) return;
    const cur = videoControlRef.current?.getCurrentTime?.() ?? videoPosState.position ?? 0;
    setJumpInput(formatHmsFull(cur));
    setJumpError(null);
    setJumpModalOpen(true);
  }, [activeVideo, videoPosState.position]);

  useEffect(() => {
    localStorage.setItem("vmp_recent_streams", JSON.stringify(recentStreams));
  }, [recentStreams]);

  useEffect(() => {
    localStorage.setItem("vmp_custom_ffmpeg", customFfmpegPath);
  }, [customFfmpegPath]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (recordingHotkey) return;
      const disabledSet = new Set(settings.disabledShortcuts || []);
      if (
        (e.ctrlKey || e.metaKey) &&
        !e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === "k" &&
        settings.inAppShortcutsEnabled &&
        !disabledSet.has("app_command_palette")
      ) {
        e.preventDefault();
        setTopSearchOpen(true);
        window.setTimeout(() => {
          topSearchInputRef.current?.focus();
          topSearchInputRef.current?.select();
        }, 0);
        return;
      }
      if (
        (e.ctrlKey || e.metaKey) &&
        !e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === "n" &&
        settings.inAppShortcutsEnabled &&
        !disabledSet.has("app_stream_url")
      ) {
        e.preventDefault();
        setStreamError(null);
        setStreamModalOpen(true);
        return;
      }
      if (
        (e.ctrlKey || e.metaKey) &&
        !e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === "t" &&
        settings.inAppShortcutsEnabled
      ) {
        if (mode === "video" && activeVideo && !videoMiniplayer) {
          if (!disabledSet.has("app_jump_timestamp")) {
            e.preventDefault();
            openTimestampJump();
            return;
          }
        } else if (!disabledSet.has("app_workspace_tabs")) {
          e.preventDefault();
          explorerHandlersRef.current.newTab();
          return;
        }
      }
      if (
        (e.ctrlKey || e.metaKey) &&
        !e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === "w" &&
        !(mode === "video" && activeVideo && !videoMiniplayer) &&
        settings.inAppShortcutsEnabled &&
        !disabledSet.has("app_workspace_tabs")
      ) {
        e.preventDefault();
        explorerHandlersRef.current.closeActiveTab();
        return;
      }
      if (
        (e.ctrlKey || e.metaKey) &&
        e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === "n" &&
        settings.inAppShortcutsEnabled &&
        !disabledSet.has("app_explorer_new")
      ) {
        e.preventDefault();
        if (mode === "video") handleCreateFolderRef.current();
        else createPlaylistRef.current();
        return;
      }
      if (
        (e.ctrlKey || e.metaKey) &&
        !e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === "f" &&
        (mode === "music" || (mode === "video" && !activeVideo)) &&
        settings.inAppShortcutsEnabled &&
        !disabledSet.has("app_playlist_search")
      ) {
        e.preventDefault();
        if (mode === "music") {
          setPlaylistSearchOpen(true);
          window.setTimeout(() => {
            playlistSearchInputRef.current?.focus();
            playlistSearchInputRef.current?.select();
          }, 0);
        } else {
          setVideoSearchOpen(true);
          window.setTimeout(() => {
            videoSearchInputRef.current?.focus();
            videoSearchInputRef.current?.select();
          }, 0);
        }
        return;
      }
      const targetEl = e.target as HTMLElement | null;
      const typingInInput =
        Boolean(targetEl) &&
        (targetEl!.tagName === "INPUT" ||
          targetEl!.tagName === "TEXTAREA" ||
          targetEl!.tagName === "SELECT" ||
          targetEl!.isContentEditable);

      if (!typingInInput && settings.inAppShortcutsEnabled) {
        const noModalOpen = !topSearchOpen && !confirmModal && !metaEditorModal && !tagPickerFor && !mediaInfoModal && !batchPropsModal && !batchRenameItems && !jumpModalOpen && !trimModalOpen && !streamModalOpen && !converterOpen && !settingsModalOpen && !inputModal;
        const inExplorerSurface = noModalOpen && (mode === "video" ? !activeVideo || videoMiniplayer : !lyricsOpen);

        if (e.altKey && !e.ctrlKey && !e.shiftKey && (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "ArrowUp") && !disabledSet.has("app_explorer_nav")) {
          if (mode === "video" && (!activeVideo || videoMiniplayer)) {
            e.preventDefault();
            if (e.key === "ArrowLeft") explorerHandlersRef.current.videoBack();
            else if (e.key === "ArrowRight") explorerHandlersRef.current.videoForward();
            else explorerHandlersRef.current.videoUp();
            return;
          }
          if (mode === "music") {
            e.preventDefault();
            if (e.key === "ArrowLeft") explorerHandlersRef.current.musicBack();
            else if (e.key === "ArrowRight") explorerHandlersRef.current.musicForward();
            else explorerHandlersRef.current.musicUp();
            return;
          }
        }

        if (inExplorerSurface && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "z" && !inlineRename && !disabledSet.has("app_undo")) {
          e.preventDefault();
          explorerHandlersRef.current.undo();
          return;
        }
        if (inExplorerSurface && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "a") {
          e.preventDefault();
          explorerHandlersRef.current.selectAll();
          return;
        }
        if (inExplorerSurface && e.key === "F2" && !disabledSet.has("app_explorer_rename")) {
          e.preventDefault();
          explorerHandlersRef.current.renameFocused();
          return;
        }
        if (inExplorerSurface && e.altKey && e.key === "Enter" && !disabledSet.has("app_explorer_props")) {
          e.preventDefault();
          explorerHandlersRef.current.openProperties();
          return;
        }
        if (inExplorerSurface && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && e.key === "Enter" && !inlineRename) {
          if (explorerHandlersRef.current.activateFocused()) {
            e.preventDefault();
            return;
          }
        }
        if (inExplorerSurface && (e.key === "Delete" || e.key === "Backspace") && !disabledSet.has("app_explorer_delete")) {
          e.preventDefault();
          explorerHandlersRef.current.deleteSelectedOrFocused(e.key === "Backspace");
          return;
        }
        if (
          inExplorerSurface &&
          !inlineRename &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.altKey &&
          e.key.length === 1 &&
          !(e.key === " " && typeAheadBufRef.current === "")
        ) {
          e.preventDefault();
          explorerHandlersRef.current.typeAheadJump(e.key);
          return;
        }
      }
      if (e.key === "Escape" && settings.inAppShortcutsEnabled && !disabledSet.has("app_escape")) {
        if (topSearchOpen) {
          setTopSearchOpen(false);
          topSearchInputRef.current?.blur();
          return;
        }
        if (inlineRename) { setInlineRename(null); return; }
        if (batchRenameItems && !batchRenameBusy) { setBatchRenameItems(null); return; }
        if (batchPropsModal) { setBatchPropsModal(null); return; }
        if (workspaceContextMenu) { setWorkspaceContextMenu(null); return; }
        if (videoContextMenu) { setVideoContextMenu(null); return; }
        if (confirmModal) { setConfirmModal(null); return; }
        if (metaEditorModal && !metaEditorModal.saving) { setMetaEditorModal(null); return; }
        if (tagPickerFor) { setTagPickerFor(null); return; }
        if (updateDialogOpen && !updateInstalling) { setUpdateDialogOpen(false); return; }
        if (mediaInfoModal) { setMediaInfoModal(null); return; }
        if (jumpModalOpen) { setJumpModalOpen(false); return; }
        if (trimModalOpen && !trimRunning) { setTrimModalOpen(false); return; }
        if (streamModalOpen) { setStreamModalOpen(false); return; }
        if (converterOpen && !convRunning) { setConverterOpen(false); return; }
        if (settingsModalOpen) { setSettingsModalOpen(false); return; }
        if (mode === "video" && videoSearchOpen) { setVideoSearchOpen(false); setVideoSearchQuery(""); return; }
        if (playlistSearchOpen) { setPlaylistSearchOpen(false); setPlaylistSearchQuery(""); }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [recordingHotkey, mode, settings.inAppShortcutsEnabled, settings.disabledShortcuts, activeVideo, videoMiniplayer, lyricsOpen, openTimestampJump, topSearchOpen, confirmModal, metaEditorModal, tagPickerFor, mediaInfoModal, batchPropsModal, batchRenameItems, batchRenameBusy, jumpModalOpen, trimModalOpen, trimRunning, streamModalOpen, converterOpen, convRunning, settingsModalOpen, playlistSearchOpen, videoSearchOpen, inlineRename, videoContextMenu, inputModal]);

  useEffect(() => {
    if ((!converterOpen && !trimModalOpen && !metaEditorModal) || IS_BROWSER_PREVIEW) return;
    invoke<{ available: boolean; path: string; source: string }>("check_ffmpeg_status", {
      customPath: customFfmpegPath || null,
    })
      .then((res) => {
        setFfmpegStatus(res);
        if (res.available && convTargetFormat === "wav" && convMode === "extract_audio") {
          setConvTargetFormat("mp3");
        }
      })
      .catch(() => setFfmpegStatus({ available: false, path: "", source: "missing" }));
  }, [converterOpen, trimModalOpen, customFfmpegPath]);

  useEffect(() => {
    if (IS_BROWSER_PREVIEW) return;
    let active = true;
    let unlisten: (() => void) | null = null;
    listen<{ pct: number; status: string }>("vmp://convert-progress", (ev) => {
      if (!active) return;
      setConvProgressPct(ev.payload.pct);
      setConvProgressMsg(ev.payload.status);
      setTrimProgressPct(ev.payload.pct);
      setTrimProgressMsg(ev.payload.status);
    })
      .then((fn) => { unlisten = fn; })
      .catch(() => {});
    return () => {
      active = false;
      if (unlisten) unlisten();
    };
  }, []);

  const showSaveToast = useCallback((title: string, savedPath: string) => {
    if (!savedPath) return;
    const totalSec = Math.max(2, Math.min(15, Number(settings.saveToastSeconds) || 5));
    setSaveToast({
      id: Date.now(),
      title,
      path: savedPath,
      totalSec,
      remainingMs: totalSec * 1000,
      paused: false,
    });
  }, [settings.saveToastSeconds]);

  const handleRevealSavedPath = async (savedPath: string) => {
    if (IS_BROWSER_PREVIEW) return;
    try {
      await invoke("reveal_in_explorer", { path: savedPath });
    } catch { /* ignore */ }
  };

  useEffect(() => {
    if (!saveToast || saveToast.paused) return;
    const interval = window.setInterval(() => {
      setSaveToast((prev) => {
        if (!prev || prev.paused) return prev;
        const nextMs = prev.remainingMs - 50;
        if (nextMs <= 0) return null;
        return { ...prev, remainingMs: nextMs };
      });
    }, 50);
    return () => window.clearInterval(interval);
  }, [saveToast?.id, saveToast?.paused]);

  const suggestConvertedPath = (inputPath: string, modeType: "extract_audio" | "convert_video", fmt: string) => {
    if (!inputPath) return "";
    const normalized = inputPath.trim();
    const lastSep = Math.max(normalized.lastIndexOf("\\"), normalized.lastIndexOf("/"));
    const srcDir = lastSep >= 0 ? normalized.slice(0, lastSep + 1) : "";
    const customDir = settings.mediaOutputDir.trim().replace(/[\\/]+$/, "");
    const dir = customDir ? `${customDir}\\` : srcDir;
    const fileName = lastSep >= 0 ? normalized.slice(lastSep + 1) : normalized;
    const dot = fileName.lastIndexOf(".");
    const stem = dot > 0 ? fileName.slice(0, dot) : fileName;
    const suffix = modeType === "extract_audio" ? "_audio" : "_converted";
    return `${dir}${stem}${suffix}.${fmt}`;
  };

  const openConverterTool = (presetPath?: string, presetMode: "extract_audio" | "convert_video" = "extract_audio") => {
    const chosen = presetPath && !isRemoteMediaUrl(presetPath) ? presetPath : "";
    const fmt = presetMode === "extract_audio" ? (ffmpegStatus?.available ? "mp3" : "wav") : "mp4";
    setConvMode(presetMode);
    setConvTargetFormat(fmt);
    setConvInputPath(chosen);
    setConvOutputPath(chosen ? suggestConvertedPath(chosen, presetMode, fmt) : "");
    setConvAudioTrackIndex(0);
    setConvAudioTracks([]);
    setConvError(null);
    setConvResult(null);
    setConvProgressPct(0);
    setConvProgressMsg("");
    setConverterOpen(true);
    if (chosen && !IS_BROWSER_PREVIEW) {
      invoke<VideoMetadata>("probe_video", { path: chosen })
        .then((m) => setConvAudioTracks(m.audio_tracks || []))
        .catch(() => {});
    }
  };

  const handleOpenMediaFileForConverter = async () => {
    if (IS_BROWSER_PREVIEW) { alert("Browser Preview Mode: File picker works in the Windows desktop app."); return; }
    const selected = await open({
      multiple: false,
      filters: [{ name: "Media Files", extensions: ["mp4", "mkv", "mov", "webm", "avi", "m4v", "wmv", "flv", "ts", "mp3", "wav", "flac", "m4a", "ogg"] }],
    });
    if (!selected || Array.isArray(selected)) return;
    setConvInputPath(selected);
    setConvOutputPath(suggestConvertedPath(selected, convMode, convTargetFormat));
    setConvError(null);
    setConvResult(null);
    setConvAudioTracks([]);
    setConvAudioTrackIndex(0);
    invoke<VideoMetadata>("probe_video", { path: selected })
      .then((m) => setConvAudioTracks(m.audio_tracks || []))
      .catch(() => {});
  };

  const handlePickConverterOutput = async () => {
    if (IS_BROWSER_PREVIEW) return;
    const selected = await save({
      defaultPath: convOutputPath || suggestConvertedPath(convInputPath || "output", convMode, convTargetFormat),
      filters: [{ name: convTargetFormat.toUpperCase(), extensions: [convTargetFormat] }],
    });
    if (selected) setConvOutputPath(selected);
  };

  const handleBrowseCustomFfmpeg = async () => {
    if (IS_BROWSER_PREVIEW) return;
    const selected = await open({
      multiple: false,
      filters: [{ name: "FFmpeg Executable", extensions: ["exe"] }],
    });
    if (selected && !Array.isArray(selected)) {
      setCustomFfmpegPath(selected);
    }
  };

  const extractAudioToWavOffline = async (inputPath: string, outputPath: string) => {
    setConvProgressPct(15);
    setConvProgressMsg("Decoding audio track...");
    const resp = await fetch(toPlayableSrc(inputPath));
    if (!resp.ok) throw new Error(`Unable to read media file (${resp.status})`);
    const arrayBuf = await resp.arrayBuffer();
    setConvProgressPct(45);
    setConvProgressMsg("Rendering uncompressed PCM WAV...");
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    try {
      const decoded = await ctx.decodeAudioData(arrayBuf);
      const numChannels = Math.min(2, decoded.numberOfChannels || 1);
      const sampleRate = decoded.sampleRate || 44100;
      const length = decoded.length;
      const dataSize = length * numChannels * 2;
      const wavBuf = new ArrayBuffer(44 + dataSize);
      const view = new DataView(wavBuf);

      const writeStr = (off: number, str: string) => {
        for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
      };
      writeStr(0, "RIFF");
      view.setUint32(4, 36 + dataSize, true);
      writeStr(8, "WAVE");
      writeStr(12, "fmt ");
      view.setUint32(16, 16, true);
      view.setUint16(20, 1, true);
      view.setUint16(22, numChannels, true);
      view.setUint32(24, sampleRate, true);
      view.setUint32(28, sampleRate * numChannels * 2, true);
      view.setUint16(32, numChannels * 2, true);
      view.setUint16(34, 16, true);
      writeStr(36, "data");
      view.setUint32(40, dataSize, true);

      const chData = Array.from({ length: numChannels }, (_, idx) => decoded.getChannelData(idx));
      let offset = 44;
      for (let i = 0; i < length; i++) {
        for (let ch = 0; ch < numChannels; ch++) {
          const sample = Math.max(-1, Math.min(1, chData[ch][i]));
          view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
          offset += 2;
        }
      }

      setConvProgressPct(80);
      setConvProgressMsg("Writing output WAV file...");
      const res = await invoke<{ output_path: string; size_mb: number; media_file: MediaFile | null }>("save_converted_bytes", {
        outputPath,
        bytes: Array.from(new Uint8Array(wavBuf)),
      });
      setConvProgressPct(100);
      setConvProgressMsg("Completed!");
      return res;
    } finally {
      ctx.close().catch(() => {});
    }
  };

  const handleRunConversion = async () => {
    if (!convInputPath.trim()) { setConvError("Please choose a source media file first."); return; }
    const outPath = convOutputPath.trim() || suggestConvertedPath(convInputPath, convMode, convTargetFormat);
    if (!outPath) { setConvError("Please enter or choose an output file path."); return; }
    if (IS_BROWSER_PREVIEW) { setConvError("Conversion writes files on disk and runs in the Windows desktop app."); return; }

    setConvRunning(true);
    setConvError(null);
    setConvResult(null);
    setConvProgressPct(5);
    setConvProgressMsg("Preparing...");
    try {
      let res: { output_path: string; size_mb: number; media_file: MediaFile | null };
      if (!ffmpegStatus?.available && convMode === "extract_audio" && convTargetFormat === "wav") {
        res = await extractAudioToWavOffline(convInputPath, outPath);
      } else {
        const durGuess =
          convInputPath === activeVideo?.path
            ? videoPosState.duration
            : convInputPath === activeTrack?.path
            ? duration
            : undefined;
        res = await invoke<{ output_path: string; size_mb: number; media_file: MediaFile | null }>("convert_media_file", {
          req: {
            input_path: convInputPath,
            output_path: outPath,
            mode: convMode,
            target_format: convTargetFormat,
            audio_bitrate: convAudioBitrate,
            video_quality: convVideoQuality,
            audio_track_index: convAudioTrackIndex,
            custom_ffmpeg_path: customFfmpegPath || null,
            duration_sec: durGuess && durGuess > 0 ? durGuess : null,
          },
        });
      }
      setConvResult(res);
      showSaveToast(convMode === "extract_audio" ? "Extracted Audio Saved" : "Converted Media Saved", res.output_path);
    } catch (err) {
      setConvError(String(err));
    } finally {
      setConvRunning(false);
    }
  };

  const handleSubmitTimestampJump = () => {
    const parsed = parseHmsTimestamp(jumpInput);
    if (parsed === null) {
      setJumpError("Enter HH:MM:SS, MM:SS, or seconds (e.g. 00:12:45 or 95)");
      return;
    }
    const dur = videoPosState.duration || 0;
    if (dur > 0 && parsed > dur) {
      setJumpError(`Timestamp exceeds duration (${formatHmsFull(dur)})`);
      return;
    }
    videoControlRef.current?.seekTo(parsed);
    setJumpModalOpen(false);
  };

  const handleCaptureSnapshot = async (bytes: Uint8Array, format: "png" | "jpg", timestampSec: number): Promise<string | null> => {
    const tsLabel = formatHmsFull(timestampSec).replace(/:/g, "-");
    if (IS_BROWSER_PREVIEW) {
      const mime = format === "jpg" ? "image/jpeg" : "image/png";
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const blob = new Blob([copy.buffer], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `VMP_${tsLabel}.${format}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showSaveToast("Snapshot Saved", a.download);
      return a.download;
    }
    const saved = await invoke<string>("save_snapshot_image", {
      videoPath: activeVideo?.path || "stream",
      timestampLabel: tsLabel,
      format,
      bytes: Array.from(bytes),
      saveDir: settings.snapshotSaveDir.trim() || null,
    });
    showSaveToast("Snapshot Saved", saved);
    return saved;
  };

  const suggestTrimPath = (inputPath: string, hasFfmpeg: boolean) => {
    if (!inputPath) return "";
    const normalized = inputPath.trim();
    const lastSep = Math.max(normalized.lastIndexOf("\\"), normalized.lastIndexOf("/"));
    const srcDir = lastSep >= 0 ? normalized.slice(0, lastSep + 1) : "";
    const customDir = settings.mediaOutputDir.trim().replace(/[\\/]+$/, "");
    const dir = customDir ? `${customDir}\\` : srcDir;
    const fileName = lastSep >= 0 ? normalized.slice(lastSep + 1) : normalized;
    const dot = fileName.lastIndexOf(".");
    const stem = dot > 0 ? fileName.slice(0, dot) : fileName;
    const origExt = dot > 0 ? fileName.slice(dot + 1).toLowerCase() : "mp4";
    const ext = hasFfmpeg ? origExt : "webm";
    return `${dir}${stem}_clip.${ext}`;
  };

  const openClipTrimmer = (curSec: number, durSec: number) => {
    if (!activeVideo) return;
    const start = Math.max(0, Math.floor(curSec));
    const end = durSec > start + 1 ? Math.min(+durSec.toFixed(1), start + 30) : Math.max(start + 5, durSec || 10);
    setTrimStartSec(start);
    setTrimEndSec(end);
    setTrimOutputPath(isRemoteMediaUrl(activeVideo.path) ? "" : suggestTrimPath(activeVideo.path, Boolean(ffmpegStatus?.available)));
    setTrimError(null);
    setTrimResult(null);
    setTrimProgressPct(0);
    setTrimProgressMsg("");
    setTrimModalOpen(true);
  };

  const handlePickTrimOutput = async () => {
    if (IS_BROWSER_PREVIEW || !activeVideo) return;
    const selected = await save({
      defaultPath: trimOutputPath || suggestTrimPath(activeVideo.path, Boolean(ffmpegStatus?.available)),
      filters: [{ name: "Video Clip", extensions: ffmpegStatus?.available ? ["mp4", "mkv", "mov", "webm"] : ["webm"] }],
    });
    if (selected) setTrimOutputPath(selected);
  };

  const trimVideoOfflineWebm = async (inputPath: string, outputPath: string, startSec: number, endSec: number) => {
    const mime = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"].find((m) =>
      typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)
    ) || "video/webm";
    const vid = document.createElement("video");
    vid.crossOrigin = "anonymous";
    vid.preload = "auto";
    vid.muted = true;
    vid.src = toPlayableSrc(inputPath);

    await new Promise<void>((resolve, reject) => {
      const onLoaded = () => { cleanup(); resolve(); };
      const onErr = () => { cleanup(); reject(new Error("Failed to load video for built-in clip trim")); };
      const cleanup = () => {
        vid.removeEventListener("loadedmetadata", onLoaded);
        vid.removeEventListener("error", onErr);
      };
      vid.addEventListener("loadedmetadata", onLoaded);
      vid.addEventListener("error", onErr);
    });

    vid.currentTime = startSec;
    await new Promise<void>((resolve) => {
      const onSeeked = () => { vid.removeEventListener("seeked", onSeeked); resolve(); };
      vid.addEventListener("seeked", onSeeked);
    });

    const captureFn =
      (vid as HTMLVideoElement & { captureStream?: () => MediaStream; mozCaptureStream?: () => MediaStream }).captureStream ||
      (vid as HTMLVideoElement & { mozCaptureStream?: () => MediaStream }).mozCaptureStream;
    if (!captureFn) throw new Error("Built-in captureStream is unsupported here — locate ffmpeg.exe for clip trimming.");
    const stream = captureFn.call(vid);
    const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4_500_000 });
    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (ev) => { if (ev.data.size > 0) chunks.push(ev.data); };

    const totalDur = Math.max(0.25, endSec - startSec);
    setTrimProgressPct(5);
    setTrimProgressMsg("Recording clip segment (real-time WebM)...");

    const stopped = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
    });

    recorder.start(250);
    await vid.play();

    await new Promise<void>((resolve) => {
      const tick = () => {
        const cur = vid.currentTime;
        const pct = Math.max(5, Math.min(92, Math.round(((cur - startSec) / totalDur) * 90)));
        setTrimProgressPct(pct);
        if (cur >= endSec || vid.ended) {
          vid.pause();
          resolve();
          return;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });

    recorder.stop();
    await stopped;
    stream.getTracks().forEach((t) => t.stop());

    setTrimProgressPct(95);
    setTrimProgressMsg("Writing output clip...");
    const buf = await new Blob(chunks, { type: mime }).arrayBuffer();
    const res = await invoke<{ output_path: string; size_mb: number; media_file: MediaFile | null }>("save_converted_bytes", {
      outputPath,
      bytes: Array.from(new Uint8Array(buf)),
    });
    setTrimProgressPct(100);
    setTrimProgressMsg("Clip saved!");
    return res;
  };

  const handleRunClipTrim = async () => {
    if (!activeVideo) return;
    if (isRemoteMediaUrl(activeVideo.path)) {
      setTrimError("Clip trimming only works on local video files.");
      return;
    }
    if (IS_BROWSER_PREVIEW) {
      setTrimError("Clip trimming writes files on disk and runs in the Windows desktop app.");
      return;
    }
    if (!Number.isFinite(trimStartSec) || !Number.isFinite(trimEndSec) || trimEndSec <= trimStartSec + 0.1) {
      setTrimError("End timestamp must be greater than Start timestamp by at least 0.1 seconds.");
      return;
    }
    let outPath = trimOutputPath.trim() || suggestTrimPath(activeVideo.path, Boolean(ffmpegStatus?.available));
    if (!ffmpegStatus?.available && !outPath.toLowerCase().endsWith(".webm")) {
      outPath = outPath.replace(/\.[^.]+$/, "") + ".webm";
      setTrimOutputPath(outPath);
    }

    setTrimRunning(true);
    setTrimError(null);
    setTrimResult(null);
    setTrimProgressPct(5);
    setTrimProgressMsg("Preparing clip trim...");
    try {
      const res = ffmpegStatus?.available
        ? await invoke<{ output_path: string; size_mb: number; media_file: MediaFile | null }>("trim_video_clip", {
            req: {
              input_path: activeVideo.path,
              output_path: outPath,
              start_sec: trimStartSec,
              end_sec: trimEndSec,
              fast_copy: trimFastCopy,
              custom_ffmpeg_path: customFfmpegPath || null,
            },
          })
        : await trimVideoOfflineWebm(activeVideo.path, outPath, trimStartSec, trimEndSec);
      setTrimResult(res);
      showSaveToast("Video Clip Saved", res.output_path);
    } catch (err) {
      setTrimError(String(err));
    } finally {
      setTrimRunning(false);
    }
  };

  const handlePlayStreamUrl = (overrideUrl?: string, overrideKind?: "video" | "audio", overrideTitle?: string) => {
    const raw = (overrideUrl ?? streamUrlInput).trim();
    if (!/^https?:\/\/\S+|^rtsp:\/\/\S+|^mms:\/\/\S+/i.test(raw)) {
      setStreamError("Enter a valid network stream URL starting with http://, https://, rtsp://, or mms://");
      return;
    }

    let guessedExt = "STREAM";
    let inferredKind: "video" | "audio" = "video";
    try {
      const parsed = new URL(raw);
      const pathPart = parsed.pathname.toLowerCase();
      const m = pathPart.match(/\.([a-z0-9]{2,5})$/);
      if (m) {
        guessedExt = m[1].toUpperCase();
        if (["mp3", "aac", "ogg", "opus", "flac", "wav", "m4a", "wma"].includes(m[1])) {
          inferredKind = "audio";
        }
      }
    } catch { /* ignore */ }

    const resolvedKind: "video" | "audio" =
      overrideKind || (streamKindPref === "auto" ? inferredKind : streamKindPref);
    const derivedName =
      (overrideTitle ?? streamTitleInput).trim() ||
      (() => {
        try {
          const u = new URL(raw);
          const seg = u.pathname.split("/").filter(Boolean).pop();
          return seg ? decodeURIComponent(seg) : u.host;
        } catch {
          return raw;
        }
      })();

    const streamItem: MediaFile = {
      path: raw,
      name: derivedName,
      folder: "Network Stream",
      ext: guessedExt,
      kind: resolvedKind,
      size_mb: 0,
    };

    setRecentStreams((prev) => [
      { url: raw, title: derivedName, kind: resolvedKind },
      ...prev.filter((r) => r.url !== raw),
    ].slice(0, 8));

    setStreamError(null);
    setStreamModalOpen(false);
    setStreamUrlInput("");
    setStreamTitleInput("");

    if (resolvedKind === "video") {
      setMode("video");
      playVideo(streamItem, 0, true);
    } else {
      setMode("music");
      playTrack(streamItem);
    }
  };

  const openExternalLink = useCallback(async (url: string) => {
    if (IS_BROWSER_PREVIEW) {
      window.open(url, "_blank", "noopener,noreferrer");
      return;
    }
    try {
      await invoke("open_external_url", { url });
    } catch {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  }, []);

  const checkForUpdates = useCallback(async (silent: boolean) => {
    if (IS_BROWSER_PREVIEW) {
      if (!silent) {
        setUpdateErrorMessage(null);
        setUpdateStatusKind("up_to_date");
        setUpdateCheckMessage(`Preview mode (v${appVersion}). App is up to date (live updater runs in Windows build).`);
      }
      return;
    }
    if (updateChecking || updateInstalling) return;
    setUpdateChecking(true);
    if (!silent) {
      setUpdateErrorMessage(null);
      setUpdateStatusKind("checking");
      setUpdateCheckMessage("Checking for updates...");
    }
    try {
      const update = await check({ timeout: 15000 });
      if (update) {
        setAvailableUpdate((prev) => {
          if (prev && prev.rid !== update.rid) prev.close().catch(() => {});
          return update;
        });
        setUpdateBannerDismissed(false);
        setUpdateDialogOpen(true);
        setUpdateErrorMessage(null);
        setUpdateStatusKind("available");
        setUpdateCheckMessage(`Update v${update.version} is available (installed: v${update.currentVersion || appVersion}).`);
      } else {
        setAvailableUpdate((prev) => {
          if (prev) prev.close().catch(() => {});
          return null;
        });
        setUpdateDialogOpen(false);
        if (!silent) {
          setUpdateErrorMessage(null);
          setUpdateStatusKind("up_to_date");
          setUpdateCheckMessage(`You're up to date — running the latest version (v${appVersion}).`);
        }
      }
    } catch (err) {
      if (!silent) {
        setUpdateCheckMessage(null);
        setUpdateStatusKind("error");
        setUpdateErrorMessage(`Unable to check for updates: ${err instanceof Error ? err.message : String(err)}`);
      }
    } finally {
      setUpdateChecking(false);
    }
  }, [appVersion, updateChecking, updateInstalling]);

  const handleCheckForUpdates = useCallback(() => {
    void checkForUpdates(false);
  }, [checkForUpdates]);

  const handleInstallUpdate = useCallback(async () => {
    if (!availableUpdate || updateInstalling) return;
    setUpdateInstalling(true);
    setUpdateErrorMessage(null);
    setUpdateProgressPct(0);
    setUpdateBytes({ downloaded: 0, total: 0 });
    setUpdateCheckMessage(`Downloading update v${availableUpdate.version}...`);

    let totalLen = 0;
    let downloadedLen = 0;
    try {
      await availableUpdate.downloadAndInstall((event) => {
        if (event.event === "Started") {
          totalLen = event.data.contentLength || 0;
          downloadedLen = 0;
          setUpdateBytes({ downloaded: 0, total: totalLen });
          setUpdateProgressPct(0);
        } else if (event.event === "Progress") {
          downloadedLen += event.data.chunkLength || 0;
          setUpdateBytes({ downloaded: downloadedLen, total: totalLen });
          if (totalLen > 0) {
            setUpdateProgressPct(Math.min(99, Math.round((downloadedLen / totalLen) * 100)));
          }
        } else if (event.event === "Finished") {
          setUpdateProgressPct(100);
          setUpdateCheckMessage(`Installing v${availableUpdate.version} & restarting...`);
        }
      });
      await relaunch();
    } catch (err) {
      setUpdateInstalling(false);
      setUpdateProgressPct(null);
      setUpdateStatusKind("error");
      setUpdateErrorMessage(`Update install failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }, [availableUpdate, updateInstalling]);

  useEffect(() => {
    if (IS_BROWSER_PREVIEW) return;
    let alive = true;
    getVersion()
      .then((ver) => {
        if (alive && ver) setAppVersion(ver);
      })
      .catch(() => {});
    const timer = window.setTimeout(() => {
      if (alive) void checkForUpdates(true);
    }, 2500);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, []);

  const CREATOR_LINKS = [
    { label: "Website", sub: "devigneel.netlify.app", url: "https://devigneel.netlify.app/", icon: Globe, support: false },
    { label: "YouTube", sub: "@DEVIGNEEL", url: "https://www.youtube.com/@DEVIGNEEL", icon: Video, support: false },
    { label: "Donate / Support", sub: "buymeacoffee.com/devigneel", url: "https://buymeacoffee.com/devigneel", icon: Coffee, support: true },
  ];

  const renderCreatorLinksSection = () => (
    <>
      <div className="settings-section-title">Creator & Links</div>
      <div className="creator-links-grid">
        {CREATOR_LINKS.map((item) => {
          const IconComp = item.icon;
          return (
            <button
              key={item.url}
              type="button"
              className={`creator-link-card ${item.support ? "support" : ""}`}
              onClick={() => openExternalLink(item.url)}
            >
              <IconComp size={16} />
              <div className="creator-link-text">
                <strong>{item.label}</strong>
                <span>{item.sub}</span>
              </div>
              <ExternalLink size={14} className="creator-link-ext" />
            </button>
          );
        })}
      </div>
    </>
  );

  const updateSetting = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
  };

  const formatBitrate = (bps?: number | null) => {
    if (!bps || bps <= 0) return "N/A";
    if (bps >= 1_000_000) return `${(bps / 1_000_000).toFixed(2)} Mbps`;
    return `${Math.round(bps / 1000)} kbps`;
  };

  const formatFileBytes = (bytes: number) => {
    if (!bytes || bytes <= 0) return "N/A";
    if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const setCompactMiniPlayerMode = useCallback(
    async (enabled: boolean, preferredKind?: "video" | "music") => {
      if (enabled) {
        setSettingsModalOpen(false);
        setMediaInfoModal(null);
      }
      const targetKind: "video" | "music" =
        preferredKind ||
        (activeVideo && (activeMediaKind === "video" || mode === "video" || !activeTrack) ? "video" : "music");
      setCompactMiniPlayer(enabled);
      if (!IS_BROWSER_PREVIEW) {
        try {
          await invoke<boolean>("set_compact_miniplayer", {
            enabled,
            mediaKind: targetKind,
            alwaysOnTop: compactAlwaysOnTop,
          });
        } catch {
          /* ignore */
        }
      }
    },
    [activeVideo, activeTrack, activeMediaKind, mode, compactAlwaysOnTop]
  );

  const toggleCompactAlwaysOnTop = useCallback(async () => {
    const next = !compactAlwaysOnTop;
    setCompactAlwaysOnTop(next);
    if (!IS_BROWSER_PREVIEW && compactMiniPlayer) {
      try {
        await invoke("set_always_on_top", { alwaysOnTop: next });
      } catch {
        /* ignore */
      }
    }
  }, [compactAlwaysOnTop, compactMiniPlayer]);

  const openMediaInfoInspector = useCallback(
    async (item: MediaFile) => {
      if (compactMiniPlayer) {
        await setCompactMiniPlayerMode(false);
      }
      setMediaInfoModal({ item, loading: true, info: null });
      if (IS_BROWSER_PREVIEW) {
        setMediaInfoModal({
          item,
          loading: false,
          info: {
            file_name: item.name,
            file_path: item.path,
            container_format: item.ext,
            duration: item.kind === "video" ? videoPosState.duration : duration,
            file_size_bytes: Math.round(item.size_mb * 1024 * 1024),
            overall_bitrate_bps: item.kind === "video" ? 4_200_000 : 320_000,
            has_video: item.kind === "video",
            video_codec: item.kind === "video" ? "h264" : null,
            video_codec_long: item.kind === "video" ? "H.264 / AVC" : null,
            video_profile: item.kind === "video" ? "High" : null,
            width: item.kind === "video" ? 1920 : null,
            height: item.kind === "video" ? 1080 : null,
            frame_rate: item.kind === "video" ? "24 fps" : null,
            video_bitrate_bps: item.kind === "video" ? 3_800_000 : null,
            pixel_format: item.kind === "video" ? "yuv420p" : null,
            color_space: item.kind === "video" ? "bt709" : null,
            has_audio: true,
            audio_codec: item.kind === "video" ? "aac" : item.ext.toLowerCase(),
            audio_codec_long: item.kind === "video" ? "AAC (Advanced Audio Coding)" : item.ext,
            sample_rate_hz: 48000,
            channels: 2,
            channel_layout: "stereo",
            audio_bitrate_bps: item.kind === "video" ? 192_000 : 320_000,
            bits_per_sample: null,
            streams: [],
          },
        });
        return;
      }
      try {
        const info = await invoke<MediaCodecInfo>("inspect_media_info", { path: item.path });
        const enriched = { ...info };
        if (activeVideo && item.path === activeVideo.path) {
          const live = videoControlRef.current?.getMediaDimensions?.();
          if (live) {
            if ((!enriched.width || !enriched.height) && live.width > 0 && live.height > 0) {
              enriched.width = live.width;
              enriched.height = live.height;
              enriched.has_video = true;
            }
            if (enriched.duration <= 0 && live.duration > 0) {
              enriched.duration = live.duration;
            }
          }
        } else if (activeTrack && item.path === activeTrack.path && audioRef.current) {
          const liveDur = Number.isFinite(audioRef.current.duration) ? audioRef.current.duration : 0;
          if (enriched.duration <= 0 && liveDur > 0) {
            enriched.duration = liveDur;
          }
        }
        if (!enriched.overall_bitrate_bps && enriched.duration > 0 && enriched.file_size_bytes > 0) {
          enriched.overall_bitrate_bps = Math.round((enriched.file_size_bytes * 8) / enriched.duration);
        }
        setMediaInfoModal({ item, loading: false, info: enriched });
      } catch (err) {
        setMediaInfoModal({ item, loading: false, info: null, error: String(err) });
      }
    },
    [compactMiniPlayer, setCompactMiniPlayerMode, videoPosState.duration, duration, activeVideo, activeTrack]
  );

  const startPopupDrag = (
    e: React.MouseEvent,
    currentPos: { x: number; y: number },
    setter: React.Dispatch<React.SetStateAction<{ x: number; y: number }>>
  ) => {
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const initRight = currentPos.x;
    const initBottom = currentPos.y;
    const onMove = (ev: MouseEvent) => {
      setter({
        x: Math.max(10, Math.min(window.innerWidth - 360, initRight - (ev.clientX - startX))),
        y: Math.max(10, Math.min(window.innerHeight - 140, initBottom - (ev.clientY - startY))),
      });
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  // Advanced Video CSS Filter (Brightness, Contrast, Saturation, Sharpness, Hue)
  const videoFilterCss = useMemo(() => {
    if (settings.videoEnhanceMode === "off") return "none";
    if (settings.videoEnhanceMode === "auto") return "brightness(1.06) contrast(1.12) saturate(1.16)";
    const sharpContrast = settings.videoContrast + settings.videoSharpness * 0.25;
    return `brightness(${settings.videoBrightness / 100}) contrast(${sharpContrast / 100}) saturate(${settings.videoSaturation / 100}) hue-rotate(${settings.videoHue}deg)`;
  }, [
    settings.videoEnhanceMode,
    settings.videoBrightness,
    settings.videoContrast,
    settings.videoSaturation,
    settings.videoSharpness,
    settings.videoHue,
  ]);

  // Separate Video & Music Audio Engine Configs
  const videoAudioConfig = useMemo(() => ({
    gains: settings.videoDsp.graphic10Gains,
    channelMode: settings.videoChannelMode,
    spatial8D: settings.video8DEnabled,
    spatial8DSpeed: settings.video8DSpeed,
    spatial8DDistance: settings.video8DDistance,
    preampBoost: settings.videoBoost / 100,
    sinkId: settings.audioOutputDeviceId,
    audioDelayMs: videoAudioDelayMs,
    dsp: settings.videoDsp,
  }), [
    settings.videoDsp,
    settings.videoChannelMode,
    settings.video8DEnabled,
    settings.video8DSpeed,
    settings.video8DDistance,
    settings.videoBoost,
    settings.audioOutputDeviceId,
    videoAudioDelayMs,
  ]);

  const activeTrackLoudness = useMemo(
    () =>
      computeLoudnessLinearMultiplier(
        activeTrack ? audioMetaMap[activeTrack.path] : null,
        activeTrack ? audioAnalysisMap[activeTrack.path] ?? getCachedAudioAnalysis(activeTrack.path) : null,
        settings.musicLoudnessNorm
      ),
    [activeTrack, audioMetaMap, audioAnalysisMap, settings.musicLoudnessNorm]
  );

  const musicAudioConfig = useMemo(() => ({
    gains: settings.musicDsp.graphic10Gains,
    channelMode: settings.musicChannelMode,
    spatial8D: settings.music8DEnabled,
    spatial8DSpeed: settings.music8DSpeed,
    spatial8DDistance: settings.music8DDistance,
    preampBoost: settings.musicBoost / 100,
    loudnessLinearGain: activeTrackLoudness.multiplier,
    sinkId: settings.audioOutputDeviceId,
    dsp: settings.musicDsp,
  }), [
    settings.musicDsp,
    settings.musicChannelMode,
    settings.music8DEnabled,
    settings.music8DSpeed,
    settings.music8DDistance,
    settings.musicBoost,
    activeTrackLoudness.multiplier,
    settings.audioOutputDeviceId,
  ]);

  const saveCustomDspPreset = useCallback((name: string, scope: "video" | "music") => {
    const src = scope === "video" ? settings.videoDsp : settings.musicDsp;
    const id = `user_${Date.now()}`;
    const preset: CustomSavedPreset = {
      id,
      name,
      mode: src.mode,
      gainRange: src.gainRange,
      graphic10Gains: [...src.graphic10Gains],
      graphic31Gains: [...src.graphic31Gains],
      parametricBands: src.parametricBands.map((b) => ({ ...b })),
      autoEqProfileId: src.autoEqProfileId,
      autoEqStrength: src.autoEqStrength,
      bassBoostEnabled: src.bassBoostEnabled,
      bassBoostAmount: src.bassBoostAmount,
      clarityEnabled: src.clarityEnabled,
      clarityAmount: src.clarityAmount,
      warmthEnabled: src.warmthEnabled,
      warmthAmount: src.warmthAmount,
      spatialEnabled: src.spatialEnabled,
      spatialAmount: src.spatialAmount,
      crossfeedEnabled: src.crossfeedEnabled,
      crossfeedAmount: src.crossfeedAmount,
    };
    setCustomDspPresets((prev) => [...prev, preset]);
    updateSetting(scope === "video" ? "videoDsp" : "musicDsp", { ...src, presetId: id });
  }, [settings.videoDsp, settings.musicDsp]);

  const deleteCustomDspPreset = useCallback((id: string) => {
    setCustomDspPresets((prev) => prev.filter((p) => p.id !== id));
    if (settings.videoDsp.presetId === id) {
      updateSetting("videoDsp", { ...settings.videoDsp, presetId: "custom" });
    }
    if (settings.musicDsp.presetId === id) {
      updateSetting("musicDsp", { ...settings.musicDsp, presetId: "custom" });
    }
  }, [settings.videoDsp, settings.musicDsp]);

  useEffect(() => { localStorage.setItem("vmp_bookmarks", JSON.stringify(bookmarksMap)); }, [bookmarksMap]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) return;
    const refreshDevices = async () => {
      try {
        const list = await navigator.mediaDevices.enumerateDevices();
        const outs = list
          .filter((d) => d.kind === "audiooutput")
          .map((d, idx) => ({
            deviceId: d.deviceId,
            label: d.label || (d.deviceId === "default" ? "System Default Output" : `Audio Output ${idx + 1}`),
          }));
        setAudioOutputs(outs);
      } catch {
        setAudioOutputs([]);
      }
    };
    refreshDevices();
    navigator.mediaDevices.addEventListener?.("devicechange", refreshDevices);
    return () => navigator.mediaDevices.removeEventListener?.("devicechange", refreshDevices);
  }, []);

  const addBookmarkForPath = useCallback((mediaPath: string, time: number, label: string, note: string) => {
    const cleanLabel = label.trim() || `Bookmark at ${formatTime(time)}`;
    const entry: MediaBookmark = {
      id: `bm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      time,
      label: cleanLabel,
      note: note.trim() || undefined,
      createdAt: Date.now(),
    };
    setBookmarksMap((prev) => ({
      ...prev,
      [mediaPath]: [...(prev[mediaPath] || []), entry].sort((a, b) => a.time - b.time),
    }));
  }, []);

  const deleteBookmarkForPath = useCallback((mediaPath: string, bookmarkId: string) => {
    setBookmarksMap((prev) => {
      const filtered = (prev[mediaPath] || []).filter((b) => b.id !== bookmarkId);
      const next = { ...prev };
      if (filtered.length === 0) delete next[mediaPath];
      else next[mediaPath] = filtered;
      return next;
    });
  }, []);

  const executeSleepActionRef = useRef<() => void>(() => {});
  executeSleepActionRef.current = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      setIsPlaying(false);
    }
    setVideoPauseSignal((n) => n + 1);
    setSleepMode("off");
    setSleepRemainingSec(0);
    if (!IS_BROWSER_PREVIEW) {
      if (sleepAction === "minimize") invoke("minimize_main_window").catch(() => {});
      else if (sleepAction === "close") invoke("exit_app").catch(() => {});
    }
  };

  useEffect(() => {
    if (sleepMode !== "countdown") return;
    const timer = window.setInterval(() => {
      setSleepRemainingSec((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          window.setTimeout(() => executeSleepActionRef.current(), 0);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [sleepMode]);

  useEffect(() => { applyAudioPipeline(audioRef.current, musicAudioConfig); }, [musicAudioConfig, activeTrack]);
  useEffect(() => { localStorage.setItem("igneel_settings", JSON.stringify(settings)); }, [settings]);
  useEffect(() => { applyThemeVariables(settings.theme); }, [settings.theme]);
  useEffect(() => {
    const el = sidebarChipsRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth) return;
      const rawDelta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (rawDelta === 0) return;
      const step =
        e.deltaMode === 1
          ? rawDelta * 38
          : e.deltaMode === 2
          ? rawDelta * Math.max(120, el.clientWidth * 0.8)
          : rawDelta;
      e.preventDefault();
      el.scrollLeft += step;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [mode, musicSidebarCollapsed, compactMiniPlayer, musicSidebarWidth]);
  useEffect(() => { localStorage.setItem("igneel_app_folders", JSON.stringify(appFolders)); }, [appFolders]);
  useEffect(() => { localStorage.setItem("igneel_single_files", JSON.stringify(singleFiles)); }, [singleFiles]);
  useEffect(() => { localStorage.setItem("igneel_music_folder_aliases", JSON.stringify(musicFolderAliases)); }, [musicFolderAliases]);
  useEffect(() => { localStorage.setItem("igneel_hidden_music_folders", JSON.stringify(hiddenMusicFolders)); }, [hiddenMusicFolders]);
  useEffect(() => { localStorage.setItem("igneel_playlists", JSON.stringify(playlists)); }, [playlists]);
  useEffect(() => { localStorage.setItem("vmp_playlist_folders", JSON.stringify(playlistFolders)); }, [playlistFolders]);
  useEffect(() => { localStorage.setItem("vmp_pinned_music_items", JSON.stringify(pinnedMusicItems)); }, [pinnedMusicItems]);
  useEffect(() => { localStorage.setItem("vmp_music_sidebar_sections", JSON.stringify(collapsedSidebarSections)); }, [collapsedSidebarSections]);
  useEffect(() => { localStorage.setItem("vmp_music_sidebar_order", JSON.stringify(sidebarSectionOrder)); }, [sidebarSectionOrder]);
  useEffect(() => {
    if (queuePanelOpen && nowPlayingPanelOpen) setNowPlayingPanelOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queuePanelOpen]);
  useEffect(() => {
    setPlaylistSearchQuery("");
    setSelectedTrackPaths([]);
    setMultiSelectMode(false);
    setFocusedMusicTrack(null);
  }, [musicFilter]);
  useEffect(() => {
    setVideoSearchQuery("");
    setSelectedVideoKeys([]);
    setVideoMultiSelectMode(false);
    setFocusedVideoTarget(null);
  }, [currentFolderPath, activeUsbDrive]);
  useEffect(() => {
    if (!isResizingSidebar) return;
    const onMove = (e: MouseEvent) => {
      if (!sidebarDragRef.current) return;
      const raw = sidebarDragRef.current.startWidth + (e.clientX - sidebarDragRef.current.startX);
      if (raw < 125) {
        setMusicSidebarCollapsed(true);
      } else {
        setMusicSidebarCollapsed(false);
        setMusicSidebarWidth(Math.min(440, Math.max(195, raw)));
      }
    };
    const onUp = () => {
      setIsResizingSidebar(false);
      sidebarDragRef.current = null;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
  }, [isResizingSidebar]);
  useEffect(() => { localStorage.setItem("igneel_queues", JSON.stringify(queues)); }, [queues]);
  useEffect(() => { localStorage.setItem("igneel_track_order", JSON.stringify(trackOrder)); }, [trackOrder]);
  useEffect(() => { localStorage.setItem("igneel_lyrics_cache", JSON.stringify(lyricsMap)); }, [lyricsMap]);
  useEffect(() => { localStorage.setItem("igneel_recent_watch", JSON.stringify(recentWatch)); }, [recentWatch]);
  useEffect(() => { localStorage.setItem("vmp_recent_music", JSON.stringify(recentMusic)); }, [recentMusic]);
  useEffect(() => { localStorage.setItem("vmp_resume_positions", JSON.stringify(resumePositions)); }, [resumePositions]);
  useEffect(() => { localStorage.setItem("vmp_media_stats", JSON.stringify(mediaStats)); }, [mediaStats]);
  useEffect(() => { localStorage.setItem("igneel_starred", JSON.stringify(starredIds)); }, [starredIds]);
  useEffect(() => { localStorage.setItem("igneel_custom_tags", JSON.stringify(customTags)); }, [customTags]);
  useEffect(() => { localStorage.setItem("igneel_item_tags", JSON.stringify(itemTags)); }, [itemTags]);
  useEffect(() => { localStorage.setItem("vmp_item_ratings", JSON.stringify(itemRatings)); }, [itemRatings]);
  useEffect(() => { localStorage.setItem("vmp_item_colors", JSON.stringify(itemColors)); }, [itemColors]);
  useEffect(() => { localStorage.setItem("liked_songs", JSON.stringify(likedPaths)); }, [likedPaths]);
  const skipInitialDefaultSyncRef = useRef(true);
  useEffect(() => {
    if (skipInitialDefaultSyncRef.current) {
      skipInitialDefaultSyncRef.current = false;
      return;
    }
    setTheaterMode(settings.defaultTheaterMode);
  }, [settings.defaultTheaterMode]);
  useEffect(() => {
    localStorage.setItem("vmp_folder_views", JSON.stringify(folderViewByScope));
  }, [folderViewByScope]);
  useEffect(() => {
    localStorage.setItem("vmp_video_views", JSON.stringify(videoViewByScope));
  }, [videoViewByScope]);
  useEffect(() => {
    localStorage.setItem("vmp_music_views", JSON.stringify(musicViewByScope));
  }, [musicViewByScope]);

  useEffect(() => {
    const uiState: PersistedUiState = {
      mode,
      videoRecentOpen,
      theaterMode,
      volume,
      muted,
      shuffle,
      repeat,
      musicFilter: musicFilter.startsWith("USB:") ? "ALL" : musicFilter,
      queuePanelOpen,
      nowPlayingPanelOpen,
      selectedQueueId,
      videoPopupPos,
      musicPopupPos,
      musicSidebarWidth,
      musicSidebarCollapsed,
      sidebarCategoryChip,
    };
    localStorage.setItem("vmp_ui_state", JSON.stringify(uiState));
  }, [
    mode,
    videoRecentOpen,
    theaterMode,
    volume,
    muted,
    shuffle,
    repeat,
    musicFilter,
    queuePanelOpen,
    nowPlayingPanelOpen,
    selectedQueueId,
    videoPopupPos,
    musicPopupPos,
    musicSidebarWidth,
    musicSidebarCollapsed,
    sidebarCategoryChip,
  ]);

  useEffect(() => {
    localStorage.setItem("vmp_custom_theme_presets", JSON.stringify(customThemePresets));
  }, [customThemePresets]);

  const toggleWindowAlwaysOnTop = useCallback(async () => {
    const next = !windowAlwaysOnTop;
    setWindowAlwaysOnTop(next);
    if (!IS_BROWSER_PREVIEW) {
      try {
        await invoke("set_always_on_top", { alwaysOnTop: next });
      } catch { /* ignore */ }
    }
  }, [windowAlwaysOnTop]);

  const handleOpenPlayOnceFiles = useCallback(async () => {
    if (IS_BROWSER_PREVIEW) {
      alert("Browser Preview Mode: File picker works in the Windows .exe.");
      return;
    }
    const selected = await open({
      multiple: true,
      filters: [
        {
          name: "Media Files",
          extensions: [
            "mp4", "mkv", "avi", "mov", "webm", "wmv", "m4v", "ts", "mts", "flv", "3gp", "ogv",
            "mp3", "flac", "wav", "m4a", "aac", "ogg", "opus", "wma", "aiff",
          ],
        },
      ],
    });
    if (!selected) return;
    const paths = Array.isArray(selected) ? selected : [selected];
    try {
      const inspected = await invoke<MediaFile[]>("inspect_dropped_paths", { paths });
      if (inspected.length === 0) return;
      const firstVideo = inspected.find((f) => f.kind === "video");
      if (firstVideo) {
        const extraVideos = inspected.filter((f) => f.kind === "video" && f.path !== firstVideo.path);
        if (extraVideos.length > 0) {
          setManualVideoQueue((prev) => [...prev, ...extraVideos]);
        }
        setMode("video");
        playVideo(firstVideo, 0, true);
        return;
      }
      const firstAudio = inspected.find((f) => f.kind === "audio");
      if (firstAudio) {
        setMode("music");
        playTrack(firstAudio, { fromQueue: true });
      }
    } catch (err) {
      console.error("Open File(s) error:", err);
    }
  }, []);

  const handleOpenPlayOnceFolder = useCallback(async () => {
    if (IS_BROWSER_PREVIEW) {
      alert("Browser Preview Mode: Folder picker works in the Windows .exe.");
      return;
    }
    const selected = await open({ directory: true, multiple: false });
    if (!selected || Array.isArray(selected)) return;
    try {
      const inspected = await invoke<MediaFile[]>("inspect_dropped_paths", { paths: [selected] });
      if (inspected.length === 0) return;
      const firstVideo = inspected.find((f) => f.kind === "video");
      if (firstVideo) {
        const extraVideos = inspected.filter((f) => f.kind === "video" && f.path !== firstVideo.path);
        if (extraVideos.length > 0) {
          setManualVideoQueue((prev) => [...prev, ...extraVideos]);
        }
        setMode("video");
        playVideo(firstVideo, 0, true);
        return;
      }
      const firstAudio = inspected.find((f) => f.kind === "audio");
      if (firstAudio) {
        setMode("music");
        playTrack(firstAudio, { fromQueue: true });
      }
    } catch (err) {
      console.error("Open Folder (Play Once) error:", err);
    }
  }, []);

  const openWorkspaceContextMenu = useCallback(
    (e: React.MouseEvent, zone: "workspace" | "topbar" | "miniplayer") => {
      if (e.defaultPrevented) return;
      const el = e.target as HTMLElement | null;
      if (
        zone === "workspace" &&
        el?.closest(".ytp-video-stage, .video-card, .folder-card, .explorer-row, .track-row, .sidebar-item, .playlist-row, .context-menu, .ytp-canvas-ctx-menu, .modal-backdrop, input, textarea, select")
      ) {
        return;
      }
      if (
        zone === "topbar" &&
        el?.closest("input, textarea, select, .context-menu")
      ) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      setContextMenu(null);
      setVideoContextMenu(null);
      const menuW = 235;
      const menuH = 240;
      const x = Math.min(e.clientX, Math.max(8, window.innerWidth - menuW - 8));
      const y = Math.min(e.clientY, Math.max(8, window.innerHeight - menuH - 8));
      setWorkspaceContextMenu({ x, y, zone });
    },
    []
  );

  useEffect(() => {
    const close = () => {
      setContextMenu(null);
      setVideoContextMenu(null);
      setWorkspaceContextMenu(null);
    };
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, []);

  useEffect(() => {
    if (IS_BROWSER_PREVIEW) return;
    localStorage.setItem("media_folders", JSON.stringify(folders));
    if (folders.length === 0 && singleFiles.length === 0) { setFiles([]); return; }
    setScanning(true);
    Promise.all([
      folders.length > 0 ? invoke<MediaFile[]>("scan_folders", { folders }) : Promise.resolve([]),
      singleFiles.length > 0 ? invoke<MediaFile[]>("inspect_dropped_paths", { paths: singleFiles }) : Promise.resolve([]),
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

  useEffect(() => {
    if (files.length === 0) return;
    setMediaStats((prev) => {
      let changed = false;
      const nextFirstSeen = { ...prev.firstSeenAt };
      const now = Date.now();
      for (const f of files) {
        if (!nextFirstSeen[f.path]) {
          nextFirstSeen[f.path] = f.added_at && f.added_at > 0 ? f.added_at : now;
          changed = true;
        }
      }
      return changed ? { ...prev, firstSeenAt: nextFirstSeen } : prev;
    });
  }, [files]);

  const applyWatchUpdateRef = useRef<(update: LibraryWatchUpdate) => void>(() => {});
  applyWatchUpdateRef.current = (update: LibraryWatchUpdate) => {
    const incomingMap = new Map<string, MediaFile>();
    update.files.forEach((f) => incomingMap.set(f.path.toLowerCase(), f));

    const renameMap = new Map<string, MediaFile>();
    const renamePathMap = new Map<string, string>();
    for (const r of update.renames) {
      const target = incomingMap.get(r.to.toLowerCase());
      if (target) {
        renameMap.set(r.from.toLowerCase(), target);
        renamePathMap.set(r.from.toLowerCase(), target.path);
      }
    }

    const removedSet = new Set(update.removed_paths.map((p) => p.toLowerCase()));
    const isRemoved = (p: string) => {
      const low = p.toLowerCase();
      if (removedSet.has(low)) return true;
      return folders.some((wd) => low.startsWith(wd.toLowerCase())) && !incomingMap.has(low);
    };

    const remapPath = (p: string): string | null => {
      const renamed = renamePathMap.get(p.toLowerCase());
      if (renamed) return renamed;
      return isRemoved(p) ? null : p;
    };

    // Rebuild files cleanly from watched folder scan + surviving singleFiles
    const validSinglePaths = singleFiles
      .map(remapPath)
      .filter((p): p is string => Boolean(p));

    if (validSinglePaths.length !== singleFiles.length || renamePathMap.size > 0) {
      setSingleFiles(Array.from(new Set(validSinglePaths)));
    }

    Promise.resolve(
      validSinglePaths.length > 0
        ? invoke<MediaFile[]>("inspect_dropped_paths", { paths: validSinglePaths }).catch(() => [])
        : []
    ).then((singleItems) => {
      const merged = new Map<string, MediaFile>();
      update.files.forEach((f) => merged.set(f.path, f));
      singleItems.forEach((f) => merged.set(f.path, f));
      setFiles(Array.from(merged.values()));
    });

    setAppFolders((prev) => syncFolderTreeWithWatch(prev, update.files, renameMap, removedSet, folders));
    setPlaylists((prev) =>
      prev.map((pl) => ({
        ...pl,
        trackPaths: Array.from(
          new Set(pl.trackPaths.map(remapPath).filter((p): p is string => Boolean(p)))
        ),
      }))
    );
    setQueues((prev) =>
      prev.map((q) => ({
        ...q,
        trackPaths: q.trackPaths.map(remapPath).filter((p): p is string => Boolean(p)),
      }))
    );
    setLikedPaths((prev) =>
      Array.from(new Set(prev.map(remapPath).filter((p): p is string => Boolean(p))))
    );
    setStarredIds((prev) =>
      Array.from(new Set(prev.map((id) => remapPath(id) ?? id).filter((id) => !isRemoved(id))))
    );
    setRecentWatch((prev) =>
      prev
        .map((item) => {
          const renamed = renameMap.get(item.path.toLowerCase());
          if (renamed) return renamed;
          return isRemoved(item.path) ? null : item;
        })
        .filter((x): x is MediaFile => Boolean(x))
    );
    setRecentMusic((prev) =>
      prev
        .map((item) => {
          const renamed = renameMap.get(item.path.toLowerCase());
          if (renamed) return renamed;
          return isRemoved(item.path) ? null : item;
        })
        .filter((x): x is MediaFile => Boolean(x))
    );
    setResumePositions((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const key of Object.keys(next)) {
        const mapped = remapPath(key);
        if (mapped === null) {
          delete next[key];
          changed = true;
        } else if (mapped !== key) {
          next[mapped] = next[key];
          delete next[key];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    setBookmarksMap((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const key of Object.keys(next)) {
        const mapped = remapPath(key);
        if (mapped === null) {
          delete next[key];
          changed = true;
        } else if (mapped !== key) {
          next[mapped] = next[key];
          delete next[key];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    setMediaStats((prev) => {
      const nextFirst = { ...prev.firstSeenAt };
      const nextCounts = { ...prev.playCounts };
      for (const [oldLow, newPath] of renamePathMap.entries()) {
        for (const key of Object.keys(nextFirst)) {
          if (key.toLowerCase() === oldLow) {
            nextFirst[newPath] = nextFirst[key];
            delete nextFirst[key];
          }
        }
        for (const key of Object.keys(nextCounts)) {
          if (key.toLowerCase() === oldLow) {
            nextCounts[newPath] = nextCounts[key];
            delete nextCounts[key];
          }
        }
      }
      const nextWatched = Array.from(
        new Set(prev.watchedPaths.map(remapPath).filter((p): p is string => Boolean(p)))
      );
      return { firstSeenAt: nextFirst, playCounts: nextCounts, watchedPaths: nextWatched };
    });

    if (activeVideo) {
      const renamedVid = renameMap.get(activeVideo.path.toLowerCase());
      if (renamedVid) setActiveVideo(renamedVid);
      else if (isRemoved(activeVideo.path)) {
        setActiveVideo(null);
        setVideoMiniplayer(false);
      }
    }
    if (activeTrack) {
      const renamedTr = renameMap.get(activeTrack.path.toLowerCase());
      if (renamedTr) setActiveTrack(renamedTr);
      else if (isRemoved(activeTrack.path)) {
        if (audioRef.current) audioRef.current.pause();
        setActiveTrack(null);
        setIsPlaying(false);
      }
    }
  };

  useEffect(() => {
    if (IS_BROWSER_PREVIEW) return;
    invoke("watch_library_folders", { folders: settings.watchLibraryFolders ? folders : [] }).catch(() => {});
  }, [folders, settings.watchLibraryFolders]);

  useEffect(() => {
    if (IS_BROWSER_PREVIEW) return;
    invoke("set_restore_window_state_enabled", { enabled: settings.restoreWindowState }).catch(() => {});
  }, [settings.restoreWindowState]);

  useEffect(() => {
    if (IS_BROWSER_PREVIEW) return;
    let active = true;
    let unlisten: (() => void) | undefined;
    listen<LibraryWatchUpdate>("library-folders-changed", (event) => {
      if (active && event.payload) {
        applyWatchUpdateRef.current(event.payload);
      }
    })
      .then((fn) => { unlisten = fn; })
      .catch(() => {});
    return () => {
      active = false;
      if (unlisten) unlisten();
    };
  }, []);

  useEffect(() => {
    if (IS_BROWSER_PREVIEW) return;
    let unlisten: (() => void) | undefined;
    getCurrentWebview().onDragDropEvent(async (event) => {
      if (internalDragActiveRef.current) return;
      if (event.payload.type === "over") setIsDragging(true);
      else if (event.payload.type === "leave") setIsDragging(false);
      else if (event.payload.type === "drop") {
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
          if (firstVideo) { setMode("video"); playVideo(firstVideo); }
          else { const firstAudio = dropped.find((d) => d.kind === "audio"); if (firstAudio) { setMode("music"); playTrack(firstAudio); } }
        } catch (err) { console.error("Drop error:", err); }
      }
    }).then((fn) => { unlisten = fn; }).catch(() => {});
    return () => { if (unlisten) unlisten(); };
  }, []);

  const toggleStar = (id: string) => setStarredIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const handleCreateCustomTag = () => {
    const t = newTagInput.trim();
    if (!t) return;
    if (!customTags.includes(t)) setCustomTags((prev) => [...prev, t]);
    if (tagPickerFor) toggleItemTag(tagPickerFor.id, t);
    setNewTagInput("");
  };
  const toggleItemTag = (itemId: string, tag: string) => {
    setItemTags((prev) => {
      const current = prev[itemId] || [];
      return { ...prev, [itemId]: current.includes(tag) ? current.filter((t) => t !== tag) : [...current, tag] };
    });
  };

  const handleRunLibraryCleanup = async () => {
    if (cleanupBusy) return;
    setCleanupBusy(true);
    setCleanupSummary(null);
    try {
      const candidateSet = new Set<string>();
      files.forEach((f) => candidateSet.add(f.path));
      singleFiles.forEach((p) => candidateSet.add(p));
      playlists.forEach((pl) => pl.trackPaths.forEach((p) => candidateSet.add(p)));
      queues.forEach((q) => q.trackPaths.forEach((p) => candidateSet.add(p)));
      likedPaths.forEach((p) => candidateSet.add(p));
      recentWatch.forEach((r) => candidateSet.add(r.path));
      recentMusic.forEach((r) => candidateSet.add(r.path));
      Object.keys(resumePositions).forEach((p) => candidateSet.add(p));
      Object.keys(bookmarksMap).forEach((p) => candidateSet.add(p));

      const report = IS_BROWSER_PREVIEW
        ? { missing_files: [] as string[], missing_folders: [] as string[] }
        : await invoke<{ missing_files: string[]; missing_folders: string[] }>("check_missing_paths", {
            filePaths: Array.from(candidateSet),
            folderPaths: folders,
          });

      const missingFiles = new Set(report.missing_files.map((p) => p.toLowerCase()));
      const missingFolders = new Set(report.missing_folders.map((p) => p.toLowerCase()));

      let removedDuplicates = 0;
      let removedMissingFiles = 0;
      let removedMissingFolders = 0;

      const dedupePaths = (arr: string[], missingSet: Set<string>, onDup: () => void, onMiss: () => void) => {
        const seen = new Set<string>();
        const out: string[] = [];
        for (const p of arr) {
          const low = p.toLowerCase();
          if (missingSet.has(low)) {
            onMiss();
            continue;
          }
          if (seen.has(low)) {
            onDup();
            continue;
          }
          seen.add(low);
          out.push(p);
        }
        return out;
      };

      const nextFolders = dedupePaths(folders, missingFolders, () => { removedDuplicates += 1; }, () => { removedMissingFolders += 1; });
      const nextSingleFiles = dedupePaths(singleFiles, missingFiles, () => { removedDuplicates += 1; }, () => { removedMissingFiles += 1; });

      const seenFiles = new Set<string>();
      const nextFiles: MediaFile[] = [];
      for (const f of files) {
        const low = f.path.toLowerCase();
        if (missingFiles.has(low)) { removedMissingFiles += 1; continue; }
        if (seenFiles.has(low)) { removedDuplicates += 1; continue; }
        seenFiles.add(low);
        nextFiles.push(f);
      }

      const pruneFolderTree = (tree: AppFolder[]): AppFolder[] =>
        tree.map((fld) => {
          const vSeen = new Set<string>();
          const vids: MediaFile[] = [];
          for (const v of fld.videos) {
            const low = v.path.toLowerCase();
            if (missingFiles.has(low)) { removedMissingFiles += 1; continue; }
            if (vSeen.has(low)) { removedDuplicates += 1; continue; }
            vSeen.add(low);
            vids.push(v);
          }
          return { ...fld, videos: vids, subfolders: pruneFolderTree(fld.subfolders) };
        });

      const dedupeMediaItems = (arr: MediaFile[]) => {
        const seen = new Set<string>();
        const out: MediaFile[] = [];
        for (const item of arr) {
          const low = item.path.toLowerCase();
          if (missingFiles.has(low)) { removedMissingFiles += 1; continue; }
          if (seen.has(low)) { removedDuplicates += 1; continue; }
          seen.add(low);
          out.push(item);
        }
        return out;
      };

      setFolders(nextFolders);
      setSingleFiles(nextSingleFiles);
      setFiles(nextFiles);
      setAppFolders((prev) => pruneFolderTree(prev));
      setPlaylists((prev) =>
        prev.map((pl) => ({
          ...pl,
          trackPaths: dedupePaths(pl.trackPaths, missingFiles, () => { removedDuplicates += 1; }, () => { removedMissingFiles += 1; }),
        }))
      );
      setQueues((prev) =>
        prev.map((q) => ({
          ...q,
          trackPaths: dedupePaths(q.trackPaths, missingFiles, () => { removedDuplicates += 1; }, () => { removedMissingFiles += 1; }),
        }))
      );
      setLikedPaths((prev) => dedupePaths(prev, missingFiles, () => { removedDuplicates += 1; }, () => { removedMissingFiles += 1; }));
      setRecentWatch((prev) => dedupeMediaItems(prev));
      setRecentMusic((prev) => dedupeMediaItems(prev));
      setResumePositions((prev) => {
        const next = { ...prev };
        for (const key of Object.keys(next)) {
          if (missingFiles.has(key.toLowerCase())) {
            delete next[key];
            removedMissingFiles += 1;
          }
        }
        return next;
      });
      setBookmarksMap((prev) => {
        const next = { ...prev };
        for (const key of Object.keys(next)) {
          if (missingFiles.has(key.toLowerCase())) {
            delete next[key];
            removedMissingFiles += 1;
          }
        }
        return next;
      });

      const total = removedMissingFiles + removedMissingFolders + removedDuplicates;
      if (total === 0) {
        setCleanupSummary("Library is already clean — no duplicate entries or missing paths found.");
      } else {
        setCleanupSummary(
          `Cleaned ${removedMissingFiles} broken path entry(s), ${removedMissingFolders} missing folder(s), and ${removedDuplicates} duplicate entry(s). Your PC files were not touched.`
        );
      }
    } catch (err) {
      setCleanupSummary(`Cleanup failed: ${String(err)}`);
    } finally {
      setCleanupBusy(false);
    }
  };

  // Confirmation Popups for All Removals
  const handleRemoveVideoFromApp = (v: MediaFile) => {
    setConfirmModal({
      title: "Remove Video from App",
      message: `Remove "${v.name}" from VMP? The file will remain safe on your PC.`,
      confirmLabel: "Remove",
      onConfirm: () => {
        setSingleFiles((prev) => prev.filter((p) => p !== v.path));
        setFiles((prev) => prev.filter((f) => f.path !== v.path));
        setAppFolders((prev) => removeVideoFromFolderTree(prev, v.path));
        setRecentWatch((prev) => prev.filter((r) => r.path !== v.path));
        if (activeVideo?.path === v.path) { setActiveVideo(null); setVideoMiniplayer(false); }
      },
    });
  };

  const handleRemoveTrackFromApp = (track: MediaFile) => {
    setConfirmModal({
      title: "Remove Song from App",
      message: `Remove "${track.name}" from VMP? The file will remain safe on your PC.`,
      confirmLabel: "Remove",
      onConfirm: () => {
        setSingleFiles((prev) => prev.filter((p) => p !== track.path));
        setFiles((prev) => prev.filter((f) => f.path !== track.path));
        setPlaylists((prev) => prev.map((pl) => ({ ...pl, trackPaths: pl.trackPaths.filter((p) => p !== track.path) })));
        setQueues((prev) => prev.map((q) => ({ ...q, trackPaths: q.trackPaths.filter((p) => p !== track.path) })));
        if (activeTrack?.path === track.path) { if (audioRef.current) audioRef.current.pause(); setActiveTrack(null); setIsPlaying(false); }
      },
    });
  };

  const handleDeleteFolder = (folderId: string, folderName: string) => {
    setConfirmModal({
      title: "Remove Folder from App",
      message: `Remove folder "${folderName}" from VMP? Your files on PC will not be deleted.`,
      confirmLabel: "Remove Folder",
      onConfirm: () => {
        if (currentFolderPath.length === 0) setAppFolders((prev) => prev.filter((f) => f.id !== folderId));
        else setAppFolders((prev) => updateFolderTree(prev, currentFolderPath, (t) => ({ ...t, subfolders: t.subfolders.filter((sf) => sf.id !== folderId) })));
      },
    });
  };

  const handleRemoveFolder = (folderPath: string) => {
    setConfirmModal({
      title: "Remove PC Folder",
      message: `Remove "${folderPath}" from VMP? Files on your PC will remain safe.`,
      confirmLabel: "Remove",
      onConfirm: () => setFolders((prev) => prev.filter((f) => f !== folderPath)),
    });
  };

  const handleRemoveSingleFile = (filePath: string) => {
    setConfirmModal({
      title: "Remove File from App",
      message: `Remove "${filePath.split(/[\\/]/).pop() || filePath}" from VMP?`,
      confirmLabel: "Remove",
      onConfirm: () => {
        setSingleFiles((prev) => prev.filter((p) => p !== filePath));
        setFiles((prev) => prev.filter((f) => f.path !== filePath));
        setAppFolders((prev) => removeVideoFromFolderTree(prev, filePath));
      },
    });
  };

  const handleDropVideoOnFolder = (video: MediaFile, folder: AppFolder) => {
    setDraggedVideo(null);
    setDragOverFolderId(null);
    setDropActionModal({ video, targetFolderId: folder.id, targetFolderName: folder.name });
  };

  const executeVideoFolderDrop = (action: "move" | "copy") => {
    if (!dropActionModal) return;
    const { video, targetFolderId } = dropActionModal;
    setAppFolders((prev) => {
      const base = action === "move" ? removeVideoFromFolderTree(prev, video.path) : prev;
      return addVideoToFolderById(base, targetFolderId, video);
    });
    setDropActionModal(null);
  };

  const currentAppFolder = useMemo(() => findFolderByPath(appFolders, currentFolderPath), [appFolders, currentFolderPath]);
  const breadcrumbs = useMemo(() => collectBreadcrumbs(appFolders, currentFolderPath), [appFolders, currentFolderPath]);

  const visibleSubfolders = useMemo(() => {
    if (activeUsbDrive || activeDiskDirPath || smartVideoFilter) return [];
    const list = currentAppFolder ? currentAppFolder.subfolders : appFolders;
    const vq = videoSearchQuery.trim().toLowerCase();
    const filtered = list.filter((f) => {
      if (onlyStarred && !starredIds.includes(f.id)) return false;
      const fTags = itemTags[f.id] || [];
      if (activeTagFilter && !fTags.includes(activeTagFilter)) return false;
      if (colorFilter && itemColors[f.id] !== colorFilter) return false;
      if (minStarFilter > 0 && (itemRatings[f.id] || 0) < minStarFilter) return false;
      if (vq) {
        const hay = `${f.name} ${fTags.join(" ")}`.toLowerCase();
        if (!hay.includes(vq)) return false;
      }
      return true;
    });
    return sortFolderList(filtered, videoSort, { itemTags });
  }, [activeUsbDrive, activeDiskDirPath, smartVideoFilter, appFolders, currentAppFolder, onlyStarred, starredIds, activeTagFilter, colorFilter, minStarFilter, itemTags, itemColors, itemRatings, videoSearchQuery, videoSort]);

  const videos = useMemo(() => {
    const useLibraryPool = Boolean(smartVideoFilter);
    const sourceVideos = activeUsbDrive
      ? usbMediaFiles.filter((f) => f.kind === "video")
      : activeDiskDirPath && !useLibraryPool
      ? files.filter((f) => f.kind === "video" && isPathInsideDir(f.path, activeDiskDirPath))
      : currentAppFolder && !useLibraryPool
      ? currentAppFolder.videos
      : files.filter((f) => f.kind === "video");

    const watchedSet = new Set(mediaStats.watchedPaths);
    const vq = videoSearchQuery.trim().toLowerCase();
    const filtered = sourceVideos.filter((f) => {
      if (onlyStarred && !starredIds.includes(f.path) && !likedPaths.includes(f.path)) return false;
      const vTags = itemTags[f.path] || [];
      if (activeTagFilter && !vTags.includes(activeTagFilter)) return false;
      if (colorFilter && itemColors[f.path] !== colorFilter) return false;
      if (minStarFilter > 0 && (itemRatings[f.path] || 0) < minStarFilter) return false;
      if (smartVideoFilter === "most_played" && !(mediaStats.playCounts[f.path] > 0)) return false;
      if (smartVideoFilter === "unwatched" && watchedSet.has(f.path)) return false;
      if (vq) {
        const hay = `${f.name} ${f.folder} ${f.ext} ${vTags.join(" ")}`.toLowerCase();
        if (!hay.includes(vq)) return false;
      }
      return true;
    });

    if (videoSort.field !== "default") {
      return sortMediaList(filtered, videoSort, {
        firstSeenAt: mediaStats.firstSeenAt,
        itemTags,
      });
    }
    if (smartVideoFilter === "recent_added") {
      return [...filtered]
        .sort((a, b) => (mediaStats.firstSeenAt[b.path] || b.added_at || 0) - (mediaStats.firstSeenAt[a.path] || a.added_at || 0))
        .slice(0, 40);
    }
    if (smartVideoFilter === "most_played") {
      return [...filtered].sort(
        (a, b) => (mediaStats.playCounts[b.path] || 0) - (mediaStats.playCounts[a.path] || 0)
      );
    }
    return filtered;
  }, [activeUsbDrive, activeDiskDirPath, usbMediaFiles, files, currentAppFolder, onlyStarred, starredIds, likedPaths, activeTagFilter, colorFilter, minStarFilter, itemTags, itemColors, itemRatings, smartVideoFilter, mediaStats, videoSearchQuery, videoSort]);

  const fileByPath = useMemo(() => {
    const map = new Map<string, MediaFile>();
    files.forEach((f) => map.set(f.path, f));
    return map;
  }, [files]);
  const allSongs = useMemo(
    () => (settings.playVideosAsAudioOnly ? files : files.filter((f) => f.kind === "audio")),
    [files, settings.playVideosAsAudioOnly]
  );
  const audioOnlyItems = useMemo(() => files.filter((f) => f.kind === "audio"), [files]);
  const videoOnlyItems = useMemo(() => files.filter((f) => f.kind === "video"), [files]);
  const songByPath = useMemo(() => { const map = new Map<string, MediaFile>(); allSongs.forEach((s) => map.set(s.path, s)); return map; }, [allSongs]);
  const musicFolders = useMemo(() => {
    const names = new Set<string>(allSongs.map((s) => s.folder));
    folders.forEach((dirPath) => {
      const leaf = dirPath.split(/[\\/]/).filter(Boolean).pop();
      if (leaf) names.add(leaf);
    });
    return Array.from(names).filter((f) => !hiddenMusicFolders.includes(f)).sort();
  }, [allSongs, folders, hiddenMusicFolders]);

  const musicFolderStats = useMemo(() => {
    const map = new Map<string, { name: string; audioCount: number; videoCount: number; totalCount: number; exts: string[]; category: "music" | "video" | "mixed" | "empty" }>();
    musicFolders.forEach((name) => {
      map.set(name, { name, audioCount: 0, videoCount: 0, totalCount: 0, exts: [], category: "empty" });
    });
    allSongs.forEach((item) => {
      if (hiddenMusicFolders.includes(item.folder)) return;
      const entry = map.get(item.folder) ?? { name: item.folder, audioCount: 0, videoCount: 0, totalCount: 0, exts: [], category: "empty" as const };
      if (item.kind === "audio") entry.audioCount += 1;
      else entry.videoCount += 1;
      entry.totalCount += 1;
      const upExt = item.ext.toUpperCase();
      if (!entry.exts.includes(upExt)) entry.exts.push(upExt);
      entry.category =
        entry.audioCount > 0 && entry.videoCount > 0
          ? "mixed"
          : entry.audioCount > 0
          ? "music"
          : entry.videoCount > 0
          ? "video"
          : "empty";
      map.set(item.folder, entry);
    });
    const list = Array.from(map.values());
    return {
      byName: map,
      musicOnly: list.filter((f) => f.category === "music"),
      videoOnly: list.filter((f) => f.category === "video"),
      mixed: list.filter((f) => f.category === "mixed" || f.category === "empty"),
    };
  }, [musicFolders, allSongs, hiddenMusicFolders]);

  const musicFileTypeStats = useMemo(() => {
    const map = new Map<string, { ext: string; count: number; folders: Set<string>; kind: "audio" | "video" }>();
    allSongs.forEach((item) => {
      const ext = item.ext.toUpperCase();
      const prev = map.get(ext) ?? { ext, count: 0, folders: new Set<string>(), kind: item.kind };
      prev.count += 1;
      prev.folders.add(item.folder);
      map.set(ext, prev);
    });
    return Array.from(map.values())
      .map((entry) => ({ ext: entry.ext, count: entry.count, folderCount: entry.folders.size, kind: entry.kind }))
      .sort((a, b) => b.count - a.count || a.ext.localeCompare(b.ext));
  }, [allSongs]);

  const musicArtists = useMemo(() => {
    const map = new Map<string, { name: string; count: number; coverPath: string | null }>();
    allSongs.forEach((s) => {
      const meta = audioMetaMap[s.path];
      const rawArtist = meta?.artist?.trim();
      if (!rawArtist) return;
      const existing = map.get(rawArtist) ?? { name: rawArtist, count: 0, coverPath: meta?.cover_path || null };
      existing.count += 1;
      if (!existing.coverPath && meta?.cover_path) existing.coverPath = meta.cover_path;
      map.set(rawArtist, existing);
    });
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [allSongs, audioMetaMap]);

  const musicAlbums = useMemo(() => {
    const map = new Map<string, { name: string; artist: string | null; count: number; coverPath: string | null }>();
    allSongs.forEach((s) => {
      const meta = audioMetaMap[s.path];
      const rawAlbum = meta?.album?.trim();
      if (!rawAlbum) return;
      const existing = map.get(rawAlbum) ?? { name: rawAlbum, artist: meta?.artist?.trim() || null, count: 0, coverPath: meta?.cover_path || null };
      existing.count += 1;
      if (!existing.coverPath && meta?.cover_path) existing.coverPath = meta.cover_path;
      if (!existing.artist && meta?.artist?.trim()) existing.artist = meta.artist.trim();
      map.set(rawAlbum, existing);
    });
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [allSongs, audioMetaMap]);

  useEffect(() => {
    if (IS_BROWSER_PREVIEW || mode !== "music") return;
    if (sidebarCategoryChip !== "artists" && sidebarCategoryChip !== "albums") return;
    const candidates = audioOnlyItems
      .filter((item) => !isRemoteMediaUrl(item.path) && !audioMetaMap[item.path] && !probedMetaPathsRef.current.has(item.path))
      .slice(0, 40);
    if (candidates.length === 0) return;
    let cancelled = false;
    (async () => {
      for (let i = 0; i < candidates.length && !cancelled; i += 3) {
        const batch = candidates.slice(i, i + 3);
        batch.forEach((b) => probedMetaPathsRef.current.add(b.path));
        const results = await Promise.all(
          batch.map((item) =>
            invoke<AudioMetadata>("probe_audio_metadata", { path: item.path })
              .then((meta) => ({ path: item.path, meta }))
              .catch(() => null)
          )
        );
        if (cancelled) return;
        setAudioMetaMap((prev) => {
          const next = { ...prev };
          let changed = false;
          for (const res of results) {
            if (res && !next[res.path]) {
              next[res.path] = res.meta;
              changed = true;
            }
          }
          return changed ? next : prev;
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mode, sidebarCategoryChip, audioOnlyItems, audioMetaMap, isRemoteMediaUrl]);

  const visibleSongs = useMemo(() => {
    let baseSongs: MediaFile[];
    if (musicFilter.startsWith("USB:")) {
      baseSongs = usbMediaFiles;
    } else if (musicFilter.startsWith("DIR:")) {
      const targetDir = musicFilter.slice(4);
      baseSongs = allSongs.filter((s) => isPathInsideDir(s.path, targetDir));
    } else if (musicFilter === "TYPE:AUDIO") {
      baseSongs = audioOnlyItems;
    } else if (musicFilter === "TYPE:VIDEO") {
      baseSongs = videoOnlyItems;
    } else if (musicFilter.startsWith("EXT:")) {
      const targetExt = musicFilter.slice(4).toUpperCase();
      baseSongs = allSongs.filter((s) => s.ext.toUpperCase() === targetExt);
    } else if (musicFilter.startsWith("ARTIST:")) {
      const targetArtist = musicFilter.slice(7);
      baseSongs = allSongs.filter((s) => audioMetaMap[s.path]?.artist?.trim() === targetArtist);
    } else if (musicFilter.startsWith("ALBUM:")) {
      const targetAlbum = musicFilter.slice(6);
      baseSongs = allSongs.filter((s) => audioMetaMap[s.path]?.album?.trim() === targetAlbum);
    } else if (musicFilter === "SMART:RECENT_PLAYED") {
      baseSongs = recentMusic;
    } else if (musicFilter === "SMART:RECENT_ADDED") {
      baseSongs = [...allSongs]
        .sort((a, b) => (mediaStats.firstSeenAt[b.path] || b.added_at || 0) - (mediaStats.firstSeenAt[a.path] || a.added_at || 0))
        .slice(0, 50);
    } else if (musicFilter === "SMART:MOST_PLAYED") {
      baseSongs = allSongs
        .filter((s) => (mediaStats.playCounts[s.path] || 0) > 0)
        .sort((a, b) => (mediaStats.playCounts[b.path] || 0) - (mediaStats.playCounts[a.path] || 0));
    } else if (musicFilter.startsWith("PL:")) {
      const pl = playlists.find((p) => p.id === musicFilter.slice(3));
      baseSongs = pl ? (pl.trackPaths.map((p) => fileByPath.get(p)).filter(Boolean) as MediaFile[]) : [];
    } else {
      const filtered = allSongs.filter((s) => {
        if (musicFilter === "LIKED" && !likedPaths.includes(s.path) && !starredIds.includes(s.path)) return false;
        if (musicFilter !== "ALL" && musicFilter !== "LIKED" && s.folder !== musicFilter) return false;
        return true;
      });
      if (trackOrder.length === 0) {
        baseSongs = filtered;
      } else {
        baseSongs = [...filtered].sort((a, b) => {
          const ia = trackOrder.indexOf(a.path);
          const ib = trackOrder.indexOf(b.path);
          if (ia === -1 && ib === -1) return 0;
          if (ia === -1) return 1;
          if (ib === -1) return -1;
          return ia - ib;
        });
      }
    }

    const q = playlistSearchQuery.trim().toLowerCase();
    const filteredSongs = !musicOnlyStarred && !musicTagFilter && !musicColorFilter && musicMinStarFilter === 0 && !q
      ? baseSongs
      : baseSongs.filter((s) => {
          const folderId = `musicFolder:${s.folder}`;
          if (musicOnlyStarred && !starredIds.includes(s.path) && !starredIds.includes(folderId) && !likedPaths.includes(s.path)) {
            return false;
          }
          if (musicTagFilter) {
            const sTags = itemTags[s.path] || [];
            const fTags = itemTags[folderId] || [];
            if (!sTags.includes(musicTagFilter) && !fTags.includes(musicTagFilter)) return false;
          }
          if (musicColorFilter && itemColors[s.path] !== musicColorFilter && itemColors[folderId] !== musicColorFilter) {
            return false;
          }
          if (musicMinStarFilter > 0 && Math.max(itemRatings[s.path] || 0, itemRatings[folderId] || 0) < musicMinStarFilter) {
            return false;
          }
          if (q) {
            const meta = audioMetaMap[s.path];
            const sTags = itemTags[s.path] || [];
            const haystack = [
              s.name,
              s.folder,
              musicFolderAliases[s.folder] || "",
              s.ext,
              meta?.title || "",
              meta?.artist || "",
              meta?.album || "",
              ...sTags,
            ]
              .join(" ")
              .toLowerCase();
            if (!haystack.includes(q)) return false;
          }
          return true;
        });

    if (musicSort.field === "default") return filteredSongs;
    const durations: Record<string, number> = {};
    for (const [p, r] of Object.entries(resumePositions)) durations[p] = r.duration;
    return sortMediaList(filteredSongs, musicSort, {
      firstSeenAt: mediaStats.firstSeenAt,
      durations,
      folderNames: musicFolderAliases,
      itemTags,
    });
  }, [usbMediaFiles, allSongs, audioOnlyItems, videoOnlyItems, musicFilter, likedPaths, starredIds, itemTags, itemColors, itemRatings, musicOnlyStarred, musicTagFilter, musicColorFilter, musicMinStarFilter, playlistSearchQuery, playlists, fileByPath, trackOrder, mediaStats, recentMusic, audioMetaMap, musicFolderAliases, musicSort, resumePositions]);

  const videoScopeKey = activeUsbDrive
    ? `usb:${activeUsbDrive.path}`
    : activeDiskDirPath
    ? `disk:${normalizeFsPath(activeDiskDirPath).toLowerCase()}`
    : currentAppFolder
    ? `folder:${currentAppFolder.id}`
    : "root";
  const currentFolderView = normalizeViewLayout(folderViewByScope[videoScopeKey], settings.defaultFolderView);
  const currentVideoView = normalizeViewLayout(videoViewByScope[videoScopeKey], settings.defaultVideoView);
  const setScopedFolderView = (view: ViewLayoutMode) => setFolderViewByScope((prev) => ({ ...prev, [videoScopeKey]: view }));
  const setScopedVideoView = (view: ViewLayoutMode) => setVideoViewByScope((prev) => ({ ...prev, [videoScopeKey]: view }));

  const musicScopeKey = musicFilter || "ALL";
  const currentMusicView = normalizeViewLayout(musicViewByScope[musicScopeKey], settings.defaultMusicView);
  const setScopedMusicView = (view: ViewLayoutMode) => setMusicViewByScope((prev) => ({ ...prev, [musicScopeKey]: view }));

  // ================= WINDOWS EXPLORER NAVIGATION, DENSITY ZOOM & ITEM ACTIONS =================
  const handleCreateFolderRef = useRef<() => void>(() => {});
  const createPlaylistRef = useRef<() => void>(() => {});
  const explorerHandlersRef = useRef({
    videoBack: () => {},
    videoForward: () => {},
    videoUp: () => {},
    musicBack: () => {},
    musicForward: () => {},
    musicUp: () => {},
    selectAll: () => {},
    renameFocused: () => {},
    openProperties: () => {},
    deleteSelectedOrFocused: (_isBackspace?: boolean) => {},
    activateFocused: () => false as boolean,
    typeAheadJump: (_ch: string) => {},
    undo: () => {},
    newTab: () => {},
    closeActiveTab: () => {},
  });

  const showQueueToast = useCallback((title: string, subtitle: string) => {
    const id = Date.now();
    setQueueToast({ id, title, subtitle });
    window.setTimeout(() => {
      setQueueToast((curr) => (curr && curr.id === id ? null : curr));
    }, 2400);
  }, []);

  const playlistsUndoRef = useRef(playlists);
  playlistsUndoRef.current = playlists;
  const trackOrderUndoRef = useRef(trackOrder);
  trackOrderUndoRef.current = trackOrder;
  const queuesUndoRef = useRef(queues);
  queuesUndoRef.current = queues;
  const manualVideoQueueUndoRef = useRef(manualVideoQueue);
  manualVideoQueueUndoRef.current = manualVideoQueue;

  const pushUndoSnapshot = useCallback((label: string) => {
    const snap: LibraryUndoSnapshot = {
      label,
      playlists: playlistsUndoRef.current.map((pl) => ({ ...pl, trackPaths: [...pl.trackPaths] })),
      trackOrder: [...trackOrderUndoRef.current],
      queues: queuesUndoRef.current.map((q) => ({ ...q, trackPaths: [...q.trackPaths] })),
      manualVideoQueue: [...manualVideoQueueUndoRef.current],
    };
    undoStackRef.current = [...undoStackRef.current.slice(-39), snap];
    setUndoCount(undoStackRef.current.length);
  }, []);

  const performUndo = useCallback(() => {
    if (undoStackRef.current.length === 0) {
      showQueueToast("Nothing to Undo", "No recent playlist or queue actions");
      return;
    }
    const nextStack = [...undoStackRef.current];
    const snap = nextStack.pop()!;
    undoStackRef.current = nextStack;
    setUndoCount(nextStack.length);
    setPlaylists(snap.playlists);
    setTrackOrder(snap.trackOrder);
    setQueues(snap.queues);
    setManualVideoQueue(snap.manualVideoQueue);
    showQueueToast("Undone (Ctrl+Z)", snap.label);
  }, [showQueueToast]);

  const openWorkspaceTab = useCallback(
    (seed?: Partial<Omit<WorkspaceTab, "id">>) => {
      const newTab: WorkspaceTab = {
        id: `tab_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        mode: seed?.mode ?? mode,
        folderPath: seed?.folderPath ?? [],
        diskDirPath: seed?.diskDirPath ?? null,
        musicFilter: seed?.musicFilter ?? "ALL",
        smartVideoFilter: seed?.smartVideoFilter ?? null,
      };
      switchingTabRef.current = true;
      setWorkspaceTabs((prev) => [...prev, newTab]);
      setActiveWorkspaceTabId(newTab.id);
      setMode(newTab.mode);
      if (newTab.mode === "video") {
        setActiveVideo(null);
        setVideoMiniplayer(false);
        setActiveUsbDrive(null);
        setCurrentFolderPath(newTab.folderPath);
        setActiveDiskDirPath(newTab.diskDirPath);
        setSmartVideoFilter(newTab.smartVideoFilter);
      } else {
        if (activeUsbDrive && !newTab.musicFilter.startsWith("USB:")) setActiveUsbDrive(null);
        setMusicFilter(newTab.musicFilter);
      }
      window.setTimeout(() => { switchingTabRef.current = false; }, 0);
    },
    [mode, activeUsbDrive]
  );

  const switchToWorkspaceTab = useCallback(
    (tab: WorkspaceTab) => {
      switchingTabRef.current = true;
      setActiveWorkspaceTabId(tab.id);
      setMode(tab.mode);
      if (tab.mode === "video") {
        setActiveVideo(null);
        setVideoMiniplayer(false);
        setActiveUsbDrive(null);
        setCurrentFolderPath(tab.folderPath);
        setActiveDiskDirPath(tab.diskDirPath);
        setSmartVideoFilter(tab.smartVideoFilter);
      } else {
        if (activeUsbDrive && !tab.musicFilter.startsWith("USB:")) setActiveUsbDrive(null);
        setMusicFilter(tab.musicFilter);
      }
      window.setTimeout(() => { switchingTabRef.current = false; }, 0);
    },
    [activeUsbDrive]
  );

  const closeWorkspaceTab = useCallback(
    (tabId: string) => {
      setWorkspaceTabs((prev) => {
        if (prev.length <= 1) return prev;
        const idx = prev.findIndex((t) => t.id === tabId);
        const next = prev.filter((t) => t.id !== tabId);
        if (tabId === activeWorkspaceTabId) {
          const fallback = next[Math.min(idx, next.length - 1)] || next[0];
          if (fallback) {
            window.setTimeout(() => switchToWorkspaceTab(fallback), 0);
          }
        }
        return next;
      });
    },
    [activeWorkspaceTabId, switchToWorkspaceTab]
  );

  useEffect(() => {
    if (switchingTabRef.current) return;
    setWorkspaceTabs((prev) =>
      prev.map((tab) =>
        tab.id === activeWorkspaceTabId
          ? {
              ...tab,
              mode,
              folderPath: currentFolderPath,
              diskDirPath: activeDiskDirPath,
              musicFilter,
              smartVideoFilter,
            }
          : tab
      )
    );
  }, [activeWorkspaceTabId, mode, currentFolderPath, activeDiskDirPath, musicFilter, smartVideoFilter]);

  const getWorkspaceTabLabel = useCallback(
    (tab: WorkspaceTab) => {
      if (tab.mode === "video") {
        if (tab.diskDirPath) {
          return tab.diskDirPath.split(/[\\/]/).filter(Boolean).pop() || "Folder";
        }
        if (tab.smartVideoFilter === "recent_added") return "Recent Added";
        if (tab.smartVideoFilter === "most_played") return "Most Played";
        if (tab.smartVideoFilter === "unwatched") return "Unwatched";
        if (tab.folderPath.length > 0) {
          return findFolderByPath(appFolders, tab.folderPath)?.name || "Video Folder";
        }
        return "Video Library";
      }
      if (tab.musicFilter === "ALL") return "All Music";
      if (tab.musicFilter === "TYPE:AUDIO") return "Music Only";
      if (tab.musicFilter === "TYPE:VIDEO") return "Videos (Audio)";
      if (tab.musicFilter === "LIKED") return "Favorites";
      if (tab.musicFilter.startsWith("PL:")) {
        return playlists.find((p) => p.id === tab.musicFilter.slice(3))?.name || "Playlist";
      }
      if (tab.musicFilter.startsWith("DIR:")) {
        return tab.musicFilter.slice(4).split(/[\\/]/).filter(Boolean).pop() || "Folder";
      }
      if (tab.musicFilter === "SMART:RECENT_PLAYED") return "Recent Played";
      if (tab.musicFilter === "SMART:RECENT_ADDED") return "Recent Added";
      if (tab.musicFilter === "SMART:MOST_PLAYED") return "Most Played";
      if (tab.musicFilter.startsWith("ARTIST:")) return tab.musicFilter.slice(7);
      if (tab.musicFilter.startsWith("ALBUM:")) return tab.musicFilter.slice(6);
      if (tab.musicFilter.startsWith("EXT:")) return `.${tab.musicFilter.slice(4)}`;
      if (tab.musicFilter.startsWith("USB:")) return "USB Drive";
      return musicFolderAliases[tab.musicFilter] || tab.musicFilter;
    },
    [appFolders, playlists, musicFolderAliases]
  );

  const collectAppFolderVideos = useCallback((folder: AppFolder): MediaFile[] => {
    const out: MediaFile[] = [...folder.videos];
    for (const sub of folder.subfolders) {
      out.push(...collectAppFolderVideos(sub));
    }
    return out;
  }, []);

  const enqueueViaMiddleClick = useCallback(
    (items: MediaFile[], sourceLabel?: string, targetMode?: "video" | "music") => {
      if (items.length === 0) {
        showQueueToast("Queue Skipped", sourceLabel ? `"${sourceLabel}" has no media items` : "No items to queue");
        return;
      }
      const destMode = targetMode ?? mode;
      if (destMode === "music") {
        pushUndoSnapshot("Add to queue");
        const activeQ =
          (activePlaybackQueueId ? queues.find((q) => q.id === activePlaybackQueueId) : null) ||
          queues.find((q) => q.id === selectedQueueId) ||
          queues[0] ||
          null;
        const addPaths = items.map((i) => i.path);
        if (activeQ) {
          setQueues((prev) =>
            prev.map((q) => (q.id === activeQ.id ? { ...q, trackPaths: [...q.trackPaths, ...addPaths] } : q))
          );
          showQueueToast(
            `Added to ${activeQ.name}`,
            items.length === 1 ? items[0].name : `+${items.length} items${sourceLabel ? ` from ${sourceLabel}` : ""}`
          );
        } else {
          const newQ: MusicQueue = { id: `q_${Date.now()}`, name: "Up Next Queue", trackPaths: addPaths };
          setQueues([newQ]);
          setSelectedQueueId(newQ.id);
          showQueueToast(
            `Added to ${newQ.name}`,
            items.length === 1 ? items[0].name : `+${items.length} items`
          );
        }
        return;
      }

      pushUndoSnapshot("Add to video queue");
      setManualVideoQueue((prev) => [...prev, ...items]);
      showQueueToast(
        "Added to Up Next Queue",
        items.length === 1 ? items[0].name : `+${items.length} videos${sourceLabel ? ` from ${sourceLabel}` : ""}`
      );
    },
    [mode, activePlaybackQueueId, queues, selectedQueueId, showQueueToast, pushUndoSnapshot]
  );

  const getMiddleClickProps = useCallback(
    (onMiddleClick: () => void) => ({
      onMouseDown: (e: React.MouseEvent) => {
        if (e.button === 1) e.preventDefault();
      },
      onAuxClick: (e: React.MouseEvent) => {
        if (e.button === 1) {
          e.preventDefault();
          e.stopPropagation();
          onMiddleClick();
        }
      },
    }),
    []
  );

  const videoNavPopRef = useRef(false);
  const musicNavPopRef = useRef(false);

  const navigateVideoFolder = useCallback((nextPath: string[]) => {
    if (activeUsbDrive) setActiveUsbDrive(null);
    if (activeDiskDirPath) setActiveDiskDirPath(null);
    if (smartVideoFilter) setSmartVideoFilter(null);
    setCurrentFolderPath(nextPath);
  }, [activeUsbDrive, activeDiskDirPath, smartVideoFilter]);

  useEffect(() => {
    if (videoNavPopRef.current) {
      videoNavPopRef.current = false;
      return;
    }
    setVideoNavHistory((prev) => {
      const base = prev.slice(0, videoNavIndex + 1);
      const last = base[base.length - 1];
      if (last && last.length === currentFolderPath.length && last.every((id, idx) => id === currentFolderPath[idx])) {
        return prev;
      }
      const next = [...base, currentFolderPath].slice(-40);
      setVideoNavIndex(next.length - 1);
      return next;
    });
  }, [currentFolderPath]);

  const canVideoBack = videoNavIndex > 0;
  const canVideoForward = videoNavIndex < videoNavHistory.length - 1;
  const canVideoUp = Boolean(activeUsbDrive || activeDiskDirPath || smartVideoFilter || currentFolderPath.length > 0);

  const handleVideoBack = () => {
    if (videoNavIndex <= 0) return;
    const nextIdx = videoNavIndex - 1;
    videoNavPopRef.current = true;
    setVideoNavIndex(nextIdx);
    setActiveUsbDrive(null);
    setActiveDiskDirPath(null);
    setSmartVideoFilter(null);
    setCurrentFolderPath(videoNavHistory[nextIdx] || []);
  };
  const handleVideoForward = () => {
    if (videoNavIndex >= videoNavHistory.length - 1) return;
    const nextIdx = videoNavIndex + 1;
    videoNavPopRef.current = true;
    setVideoNavIndex(nextIdx);
    setActiveUsbDrive(null);
    setActiveDiskDirPath(null);
    setSmartVideoFilter(null);
    setCurrentFolderPath(videoNavHistory[nextIdx] || []);
  };
  const handleVideoUp = () => {
    if (activeUsbDrive) {
      setActiveUsbDrive(null);
      setCurrentFolderPath([]);
      return;
    }
    if (activeDiskDirPath) {
      const parent = getParentDiskDir(activeDiskDirPath, folders);
      setActiveDiskDirPath(parent);
      return;
    }
    if (smartVideoFilter) {
      setSmartVideoFilter(null);
      return;
    }
    if (currentFolderPath.length > 0) {
      navigateVideoFolder(currentFolderPath.slice(0, -1));
    }
  };

  const navigateMusicFilter = useCallback((nextFilter: string, clearUsb = true) => {
    if (clearUsb && activeUsbDrive && !nextFilter.startsWith("USB:")) {
      setActiveUsbDrive(null);
    }
    setMusicFilter(nextFilter);
  }, [activeUsbDrive]);

  useEffect(() => {
    if (musicNavPopRef.current) {
      musicNavPopRef.current = false;
      return;
    }
    setMusicNavHistory((prev) => {
      const base = prev.slice(0, musicNavIndex + 1);
      if (base[base.length - 1] === musicFilter) return prev;
      const next = [...base, musicFilter].slice(-40);
      setMusicNavIndex(next.length - 1);
      return next;
    });
  }, [musicFilter]);

  const canMusicBack = musicNavIndex > 0;
  const canMusicForward = musicNavIndex < musicNavHistory.length - 1;
  const canMusicUp = musicFilter !== "ALL";

  const handleMusicBack = () => {
    if (musicNavIndex <= 0) return;
    const nextIdx = musicNavIndex - 1;
    const target = musicNavHistory[nextIdx] || "ALL";
    musicNavPopRef.current = true;
    setMusicNavIndex(nextIdx);
    if (!target.startsWith("USB:") && activeUsbDrive) setActiveUsbDrive(null);
    setMusicFilter(target);
  };
  const handleMusicForward = () => {
    if (musicNavIndex >= musicNavHistory.length - 1) return;
    const nextIdx = musicNavIndex + 1;
    const target = musicNavHistory[nextIdx] || "ALL";
    musicNavPopRef.current = true;
    setMusicNavIndex(nextIdx);
    if (!target.startsWith("USB:") && activeUsbDrive) setActiveUsbDrive(null);
    setMusicFilter(target);
  };
  const handleMusicUp = () => {
    if (musicFilter.startsWith("DIR:")) {
      const parent = getParentDiskDir(musicFilter.slice(4), folders);
      navigateMusicFilter(parent ? `DIR:${parent}` : "ALL");
      return;
    }
    if (musicFilter !== "ALL") navigateMusicFilter("ALL");
  };

  const showDensityZoomOsd = useCallback((label: string) => {
    const id = Date.now();
    setDensityZoomOsd({ id, text: `View: ${label}` });
    window.setTimeout(() => {
      setDensityZoomOsd((curr) => (curr && curr.id === id ? null : curr));
    }, 1100);
  }, []);

  useEffect(() => {
    const el = videoGridRef.current;
    if (!el || mode !== "video" || (activeVideo && !videoMiniplayer) || compactMiniPlayer) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey || e.deltaY === 0) return;
      e.preventDefault();
      const nextVid = stepViewDensity(currentVideoView, e.deltaY);
      if (nextVid !== currentVideoView) {
        setScopedVideoView(nextVid);
      }
      if (currentAppFolder === null && visibleSubfolders.length > 0 && videos.length === 0) {
        const nextFld = stepViewDensity(currentFolderView, e.deltaY);
        if (nextFld !== currentFolderView) setScopedFolderView(nextFld);
      }
      const meta = VIEW_LAYOUT_OPTIONS.find((o) => o.id === nextVid);
      showDensityZoomOsd(meta?.label || nextVid);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [mode, activeVideo, videoMiniplayer, compactMiniPlayer, currentVideoView, currentFolderView, currentAppFolder, visibleSubfolders.length, videos.length, videoScopeKey, showDensityZoomOsd]);

  useEffect(() => {
    const el = musicMainRef.current;
    if (!el || mode !== "music" || compactMiniPlayer) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey || e.deltaY === 0) return;
      e.preventDefault();
      const nextView = stepViewDensity(currentMusicView, e.deltaY);
      if (nextView !== currentMusicView) {
        setScopedMusicView(nextView);
      }
      const meta = VIEW_LAYOUT_OPTIONS.find((o) => o.id === nextView);
      showDensityZoomOsd(meta?.label || nextView);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [mode, compactMiniPlayer, currentMusicView, musicScopeKey, showDensityZoomOsd]);

  const openInExplorerForPath = useCallback(async (targetPath: string) => {
    if (!targetPath) return;
    if (IS_BROWSER_PREVIEW) {
      showSaveToast("Open in File Explorer (Preview)", targetPath);
      return;
    }
    try {
      await invoke("reveal_in_explorer", { path: targetPath });
    } catch (err) {
      alert(`Could not open in File Explorer:\n${String(err)}`);
    }
  }, [showSaveToast]);

  const applySingleMediaRename = useCallback((oldPath: string, renamed: MediaFile) => {
    const oldLow = oldPath.toLowerCase();
    const mapStr = (p: string) => (p.toLowerCase() === oldLow ? renamed.path : p);
    const remapObj = <T,>(obj: Record<string, T>) => {
      const next = { ...obj };
      for (const k of Object.keys(next)) {
        if (k.toLowerCase() === oldLow && k !== renamed.path) {
          next[renamed.path] = next[k];
          delete next[k];
        }
      }
      return next;
    };
    const updateTree = (list: AppFolder[]): AppFolder[] =>
      list.map((f) => ({
        ...f,
        videos: f.videos.map((v) => (v.path.toLowerCase() === oldLow ? renamed : v)),
        subfolders: updateTree(f.subfolders),
      }));

    setFiles((prev) => prev.map((f) => (f.path.toLowerCase() === oldLow ? renamed : f)));
    setSingleFiles((prev) => Array.from(new Set(prev.map(mapStr))));
    setAppFolders((prev) => updateTree(prev));
    setPlaylists((prev) => prev.map((pl) => ({ ...pl, trackPaths: Array.from(new Set(pl.trackPaths.map(mapStr))) })));
    setQueues((prev) => prev.map((q) => ({ ...q, trackPaths: q.trackPaths.map(mapStr) })));
    setTrackOrder((prev) => prev.map(mapStr));
    setLikedPaths((prev) => Array.from(new Set(prev.map(mapStr))));
    setStarredIds((prev) => Array.from(new Set(prev.map(mapStr))));
    setItemTags(remapObj);
    setItemRatings(remapObj);
    setItemColors(remapObj);
    setRecentWatch((prev) => prev.map((r) => (r.path.toLowerCase() === oldLow ? renamed : r)));
    setRecentMusic((prev) => prev.map((r) => (r.path.toLowerCase() === oldLow ? renamed : r)));
    setResumePositions(remapObj);
    setBookmarksMap(remapObj);
    setAudioMetaMap(remapObj);
    setLyricsMap(remapObj);
    setThumbnails(remapObj);
    setSelectedTrackPaths((prev) => prev.map(mapStr));
    setSelectedVideoKeys((prev) => prev.map((k) => (k === `vid:${oldPath}` ? `vid:${renamed.path}` : k)));
    setMediaStats((prev) => ({
      firstSeenAt: remapObj(prev.firstSeenAt),
      playCounts: remapObj(prev.playCounts),
      watchedPaths: Array.from(new Set(prev.watchedPaths.map(mapStr))),
    }));
    if (activeTrack && activeTrack.path.toLowerCase() === oldLow) {
      setActiveTrack(renamed);
    }
    if (activeVideo && activeVideo.path.toLowerCase() === oldLow) {
      setActiveVideo(renamed);
    }
  }, [activeTrack, activeVideo]);

  const handleSetItemRating = useCallback((id: string, rating: number) => {
    setItemRatings((prev) => {
      const next = { ...prev };
      if (rating <= 0 || prev[id] === rating) delete next[id];
      else next[id] = rating;
      return next;
    });
  }, []);

  const handleSetItemColor = useCallback((id: string, colorId: string | null) => {
    setItemColors((prev) => {
      const next = { ...prev };
      if (!colorId || prev[id] === colorId) delete next[id];
      else next[id] = colorId;
      return next;
    });
  }, []);

  const renderItemMarks = (id: string) => {
    const cId = itemColors[id];
    const colorObj = cId ? COLOR_LABELS.find((c) => c.id === cId) : null;
    const rating = itemRatings[id] || 0;
    if (!colorObj && rating <= 0) return null;
    return (
      <span className="item-marks-wrap">
        {colorObj && (
          <span
            className="item-color-dot"
            style={{ background: colorObj.hex }}
            title={`Color Label: ${colorObj.label}`}
          />
        )}
        {rating > 0 && (
          <span className="item-rating-pill" title={`Rated ${rating} / 5 stars`}>
            ★ {rating}
          </span>
        )}
      </span>
    );
  };

  const renderQuickRatingColorControls = (id: string, compact = false) => {
    const rating = itemRatings[id] || 0;
    const activeColor = itemColors[id] || null;
    return (
      <div className={`ctx-quick-meta-row ${compact ? "compact" : ""}`} onClick={(e) => e.stopPropagation()}>
        <div className="ctx-star-row" title="Star rating (click active star to clear)">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              className={`ctx-star-btn ${rating >= n ? "filled" : ""}`}
              title={`Rate ${n} star${n > 1 ? "s" : ""}`}
              onClick={() => handleSetItemRating(id, rating === n ? 0 : n)}
            >
              ★
            </button>
          ))}
        </div>
        <div className="ctx-color-dots" title="Color label">
          {COLOR_LABELS.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`ctx-color-dot ${activeColor === c.id ? "active" : ""}`}
              style={{ background: c.hex }}
              title={activeColor === c.id ? `Clear ${c.label}` : c.label}
              onClick={() => handleSetItemColor(id, c.id)}
            />
          ))}
          {activeColor && (
            <button
              type="button"
              className="ctx-color-clear"
              title="Clear color label"
              onClick={() => handleSetItemColor(id, null)}
            >
              ×
            </button>
          )}
        </div>
      </div>
    );
  };

  const renderFilterMarksControls = (
    activeColor: string | null,
    onChangeColor: (val: string | null) => void,
    minStars: number,
    onChangeStars: (val: number) => void
  ) => (
    <div className="filter-marks-group">
      <select
        className={`rating-filter-select ${minStars > 0 ? "active" : ""}`}
        value={minStars}
        onChange={(e) => onChangeStars(Number(e.target.value))}
        title="Filter by minimum star rating"
      >
        <option value={0}>All Ratings</option>
        <option value={5}>★ 5 Only</option>
        <option value={4}>★ 4+ Stars</option>
        <option value={3}>★ 3+ Stars</option>
        <option value={2}>★ 2+ Stars</option>
        <option value={1}>★ 1+ Stars</option>
      </select>
      <div className="color-filter-dots" title="Filter by color label">
        {COLOR_LABELS.map((c) => (
          <button
            key={c.id}
            type="button"
            className={`color-dot-chip ${activeColor === c.id ? "active" : ""}`}
            style={{ background: c.hex }}
            title={`Filter: ${c.label}`}
            onClick={() => onChangeColor(activeColor === c.id ? null : c.id)}
          />
        ))}
      </div>
    </div>
  );

  const handleApplyBatchRename = useCallback(
    async (renames: { item: MediaFile; nextName: string }[]) => {
      if (renames.length === 0) {
        setBatchRenameItems(null);
        return;
      }
      setBatchRenameBusy(true);
      let okCount = 0;
      const errs: string[] = [];
      for (const entry of renames) {
        const { item, nextName } = entry;
        if (IS_BROWSER_PREVIEW) {
          const idx = item.path.lastIndexOf(item.name);
          const newPath = idx >= 0 ? `${item.path.slice(0, idx)}${nextName}${item.path.slice(idx + item.name.length)}` : `${item.path}_${nextName}`;
          applySingleMediaRename(item.path, { ...item, name: nextName, path: newPath });
          okCount++;
          continue;
        }
        const wasActiveTrack = activeTrack?.path === item.path;
        const resumeAt = wasActiveTrack && audioRef.current ? audioRef.current.currentTime : 0;
        const wasPlaying = wasActiveTrack && isPlaying;
        if (wasActiveTrack && audioRef.current) {
          audioRef.current.pause();
          audioRef.current.removeAttribute("src");
          audioRef.current.load();
        }
        try {
          const res = await invoke<{ old_path: string; new_path: string; media_file: MediaFile }>(
            "rename_media_file_on_disk",
            { oldPath: item.path, newName: nextName }
          );
          applySingleMediaRename(res.old_path, res.media_file);
          okCount++;
          if (wasActiveTrack && audioRef.current) {
            audioRef.current.src = convertFileSrc(res.new_path);
            audioRef.current.currentTime = resumeAt;
            if (wasPlaying) audioRef.current.play().catch(() => {});
          }
        } catch (err) {
          errs.push(`${item.name}: ${String(err)}`);
          if (wasActiveTrack && audioRef.current) {
            audioRef.current.src = convertFileSrc(item.path);
            audioRef.current.currentTime = resumeAt;
            if (wasPlaying) audioRef.current.play().catch(() => {});
          }
        }
      }
      setBatchRenameBusy(false);
      setBatchRenameItems(null);
      if (okCount > 0) {
        showQueueToast("Batch Renamed", `${okCount} file${okCount === 1 ? "" : "s"} renamed on disk`);
      }
      if (errs.length > 0) {
        alert(`Some files could not be renamed:\n${errs.join("\n")}`);
      }
    },
    [activeTrack, isPlaying, applySingleMediaRename, showQueueToast]
  );

  const commitInlineRename = useCallback(async () => {
    const req = inlineRename;
    if (!req) return;
    setInlineRename(null);
    const trimmed = req.value.trim();
    if (!trimmed || trimmed === req.original) return;

    if (req.kind === "appFolder" && req.folderId) {
      const fId = req.folderId;
      setAppFolders((prev) => {
        const renameTree = (list: AppFolder[]): AppFolder[] =>
          list.map((f) => ({
            ...f,
            name: f.id === fId ? trimmed : f.name,
            subfolders: renameTree(f.subfolders),
          }));
        return renameTree(prev);
      });
      return;
    }
    if (req.kind === "playlist" && req.folderId) {
      const plId = req.folderId;
      setPlaylists((prev) => prev.map((p) => (p.id === plId ? { ...p, name: trimmed } : p)));
      return;
    }
    if (req.kind === "musicFolder" && req.folderId) {
      const fName = req.folderId;
      setMusicFolderAliases((prev) => ({ ...prev, [fName]: trimmed }));
      return;
    }
    if (req.kind === "mediaFile" && req.mediaItem) {
      const item = req.mediaItem;
      if (IS_BROWSER_PREVIEW) {
        const idx = item.path.lastIndexOf(item.name);
        const newPath = idx >= 0 ? `${item.path.slice(0, idx)}${trimmed}${item.path.slice(idx + item.name.length)}` : `${item.path}_${trimmed}`;
        applySingleMediaRename(item.path, { ...item, name: trimmed, path: newPath });
        return;
      }
      const wasActiveTrack = activeTrack?.path === item.path;
      const resumeAt = wasActiveTrack && audioRef.current ? audioRef.current.currentTime : 0;
      const wasPlaying = wasActiveTrack && isPlaying;
      if (wasActiveTrack && audioRef.current) {
        audioRef.current.pause();
        audioRef.current.removeAttribute("src");
        audioRef.current.load();
      }
      try {
        const res = await invoke<{ old_path: string; new_path: string; media_file: MediaFile }>("rename_media_file_on_disk", {
          oldPath: item.path,
          newName: trimmed,
        });
        applySingleMediaRename(res.old_path, res.media_file);
        showSaveToast("Renamed File", res.new_path);
        if (wasActiveTrack && audioRef.current) {
          audioRef.current.src = convertFileSrc(res.new_path);
          audioRef.current.currentTime = resumeAt;
          if (wasPlaying) audioRef.current.play().catch(() => {});
        }
      } catch (err) {
        alert(`Rename failed:\n${String(err)}`);
        if (wasActiveTrack && audioRef.current) {
          audioRef.current.src = convertFileSrc(item.path);
          audioRef.current.currentTime = resumeAt;
          if (wasPlaying) audioRef.current.play().catch(() => {});
        }
      }
    }
  }, [inlineRename, applySingleMediaRename, activeTrack, isPlaying, showSaveToast]);

  const toggleVideoKeySelection = (key: string, e?: React.MouseEvent) => {
    const visibleKeys = [
      ...visibleSubfolders.map((f) => `fld:${f.id}`),
      ...videos.map((v) => `vid:${v.path}`),
    ];
    if (e?.shiftKey && lastSelectedVideoKeyRef.current) {
      const a = visibleKeys.indexOf(lastSelectedVideoKeyRef.current);
      const b = visibleKeys.indexOf(key);
      if (a !== -1 && b !== -1) {
        const [lo, hi] = a <= b ? [a, b] : [b, a];
        const range = visibleKeys.slice(lo, hi + 1);
        setSelectedVideoKeys((prev) => Array.from(new Set([...prev, ...range])));
        setVideoMultiSelectMode(true);
        lastSelectedVideoKeyRef.current = key;
        return;
      }
    }
    lastSelectedVideoKeyRef.current = key;
    setSelectedVideoKeys((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const openExplorerProperties = useCallback(() => {
    if (mode === "video") {
      if (selectedVideoKeys.length > 0) {
        const fldCount = selectedVideoKeys.filter((k) => k.startsWith("fld:")).length;
        const vidPaths = new Set(selectedVideoKeys.filter((k) => k.startsWith("vid:")).map((k) => k.slice(4)));
        const items = videos.filter((v) => vidPaths.has(v.path));
        if (items.length === 1 && fldCount === 0) {
          openMediaInfoInspector(items[0]);
          return;
        }
        const totalSizeMb = items.reduce((s, it) => s + it.size_mb, 0);
        const firstPath = items[0]?.path || null;
        setBatchPropsModal({
          title: `${selectedVideoKeys.length} Selected Item${selectedVideoKeys.length === 1 ? "" : "s"}`,
          subtitle: `${items.length} video file${items.length === 1 ? "" : "s"}${fldCount > 0 ? `, ${fldCount} folder${fldCount === 1 ? "" : "s"}` : ""}`,
          items,
          folderSummary: {
            count: selectedVideoKeys.length,
            totalSizeMb,
            tags: [],
            starred: false,
            revealPath: firstPath,
          },
        });
        return;
      }
      if (focusedVideoTarget?.kind === "video") {
        openMediaInfoInspector(focusedVideoTarget.video);
        return;
      }
      if (focusedVideoTarget?.kind === "folder") {
        const fld = focusedVideoTarget.folder;
        const totalSizeMb = fld.videos.reduce((s, v) => s + v.size_mb, 0);
        setBatchPropsModal({
          title: fld.name,
          subtitle: `Virtual Video Folder`,
          items: fld.videos,
          folderSummary: {
            count: fld.videos.length + fld.subfolders.length,
            totalSizeMb,
            tags: itemTags[fld.id] || [],
            starred: starredIds.includes(fld.id),
            revealPath: fld.videos[0]?.path || null,
          },
        });
        return;
      }
      if (currentAppFolder) {
        const totalSizeMb = currentAppFolder.videos.reduce((s, v) => s + v.size_mb, 0);
        setBatchPropsModal({
          title: currentAppFolder.name,
          subtitle: `Current Folder Properties`,
          items: currentAppFolder.videos,
          folderSummary: {
            count: currentAppFolder.videos.length + currentAppFolder.subfolders.length,
            totalSizeMb,
            tags: itemTags[currentAppFolder.id] || [],
            starred: starredIds.includes(currentAppFolder.id),
            revealPath: currentAppFolder.videos[0]?.path || folders[0] || null,
          },
        });
      }
      return;
    }

    if (mode === "music") {
      if (selectedTrackPaths.length > 0) {
        const picked = visibleSongs.filter((s) => selectedTrackPaths.includes(s.path));
        if (picked.length === 1) {
          openMediaInfoInspector(picked[0]);
          return;
        }
        if (picked.length > 1) {
          const totalSizeMb = picked.reduce((s, it) => s + it.size_mb, 0);
          setBatchPropsModal({
            title: `${picked.length} Selected Tracks`,
            subtitle: getCurrentMusicSourceLabel(),
            items: picked,
            folderSummary: {
              count: picked.length,
              totalSizeMb,
              tags: [],
              starred: false,
              revealPath: picked[0]?.path || null,
            },
          });
          return;
        }
      }
      if (focusedMusicTrack) {
        openMediaInfoInspector(focusedMusicTrack);
        return;
      }
      if (activeTrack) {
        openMediaInfoInspector(activeTrack);
      }
    }
  }, [
    mode, selectedVideoKeys, videos, focusedVideoTarget, currentAppFolder, itemTags, starredIds, folders,
    selectedTrackPaths, visibleSongs, focusedMusicTrack, activeTrack, openMediaInfoInspector,
  ]);


  const clearAllDragStates = useCallback(() => {
    internalDragActiveRef.current = false;
    setDraggedTrack(null);
    setDraggedVideo(null);
    setDragOverTrack(null);
    setDraggedQueueIdx(null);
    setDragOverQueueItem(null);
    setDragOverQueue(false);
    setDragOverQueueTabId(null);
    setDragOverPlaylistId(null);
    setDragOverFolderId(null);
    setDraggedPlaylistId(null);
    setDragOverPlFolderId(null);
    setDraggedSidebarSection(null);
    setDragOverSidebarSection(null);
  }, []);

  const reorderSidebarSections = (fromKey: string, toKey: string, pos: "before" | "after") => {
    if (fromKey === toKey) return;
    setSidebarSectionOrder((prev) => {
      const next = prev.filter((k) => k !== fromKey);
      const targetIdx = next.indexOf(toKey);
      if (targetIdx === -1) return prev;
      next.splice(pos === "after" ? targetIdx + 1 : targetIdx, 0, fromKey);
      return next;
    });
  };

  const handleReorderTracks = (fromPath: string, toPath: string, pos: "before" | "after" = "before") => {
    if (fromPath === toPath || musicFilter.startsWith("USB:")) return;
    pushUndoSnapshot("Reorder tracks");
    if (musicFilter.startsWith("PL:")) {
      const plId = musicFilter.slice(3);
      setPlaylists((prev) => prev.map((pl) => {
        if (pl.id !== plId) return pl;
        const fromIdx = pl.trackPaths.indexOf(fromPath);
        const toIdx = pl.trackPaths.indexOf(toPath);
        return { ...pl, trackPaths: reorderArray(pl.trackPaths, fromIdx, toIdx, pos) };
      }));
      return;
    }
    const baseOrder = visibleSongs.map((s) => s.path);
    const fromIdx = baseOrder.indexOf(fromPath);
    const toIdx = baseOrder.indexOf(toPath);
    setTrackOrder(reorderArray(baseOrder, fromIdx, toIdx, pos));
  };

  const handleReorderQueue = (qId: string, fromIdx: number, toIdx: number, pos: "before" | "after" = "before") => {
    pushUndoSnapshot("Reorder queue");
    setQueues((prev) => prev.map((q) => {
      if (q.id !== qId) return q;
      return { ...q, trackPaths: reorderArray(q.trackPaths, fromIdx, toIdx, pos) };
    }));
  };

  const insertTrackToQueueAt = (qId: string, trackPath: string, toIdx: number, pos: "before" | "after") => {
    pushUndoSnapshot("Insert track into queue");
    setQueues((prev) => prev.map((q) => {
      if (q.id !== qId) return q;
      const list = [...q.trackPaths];
      const insertIdx = Math.max(0, Math.min(list.length, pos === "after" ? toIdx + 1 : toIdx));
      list.splice(insertIdx, 0, trackPath);
      return { ...q, trackPaths: list };
    }));
  };

  const handleDropItemOnPlaylist = (item: MediaFile, targetPlaylist: MusicPlaylist) => {
    if (currentPlaylistObj && currentPlaylistObj.id !== targetPlaylist.id && currentPlaylistObj.trackPaths.includes(item.path)) {
      setPlaylistDropModal({
        item,
        sourcePlaylistId: currentPlaylistObj.id,
        sourcePlaylistName: currentPlaylistObj.name,
        targetPlaylistId: targetPlaylist.id,
        targetPlaylistName: targetPlaylist.name,
      });
      return;
    }
    addTrackToPlaylist(targetPlaylist.id, item.path);
  };

  const executePlaylistDrop = (action: "move" | "copy") => {
    if (!playlistDropModal) return;
    const { item, sourcePlaylistId, targetPlaylistId } = playlistDropModal;
    pushUndoSnapshot(action === "move" ? "Move track between playlists" : "Copy track to playlist");
    setPlaylists((prev) =>
      prev.map((pl) => {
        if (pl.id === targetPlaylistId && !pl.trackPaths.includes(item.path)) {
          return { ...pl, trackPaths: [...pl.trackPaths, item.path] };
        }
        if (action === "move" && pl.id === sourcePlaylistId) {
          return { ...pl, trackPaths: pl.trackPaths.filter((p) => p !== item.path) };
        }
        return pl;
      })
    );
    setPlaylistDropModal(null);
  };

  const selectedQueue = useMemo(() => queues.find((q) => q.id === selectedQueueId) || queues[0] || null, [queues, selectedQueueId]);

  musicVolumeRef.current = volume;

  const startVideoHoverPreview = useCallback((v: MediaFile) => {
    if (IS_BROWSER_PREVIEW || !settings.enableCardHoverPreview) return;
    if (hoverPreviewTimerRef.current) window.clearTimeout(hoverPreviewTimerRef.current);
    hoverPreviewTimerRef.current = window.setTimeout(() => {
      hoverPreviewTimerRef.current = null;
      setHoverPreviewFailed(false);
      setHoveredPreviewPath(v.path);
    }, 800);
  }, [settings.enableCardHoverPreview]);

  const stopVideoHoverPreview = useCallback((vPath?: string) => {
    if (hoverPreviewTimerRef.current) {
      window.clearTimeout(hoverPreviewTimerRef.current);
      hoverPreviewTimerRef.current = null;
    }
    setHoveredPreviewPath((cur) => (!vPath || cur === vPath ? null : cur));
  }, []);

  useEffect(() => {
    if (mode !== "video" || activeVideo || compactMiniPlayer) {
      stopVideoHoverPreview();
    }
  }, [mode, activeVideo, compactMiniPlayer, stopVideoHoverPreview]);

  useEffect(() => () => {
    if (hoverPreviewTimerRef.current) window.clearTimeout(hoverPreviewTimerRef.current);
  }, []);

  const renderVideoPreviewOverlay = (v: MediaFile) => {
    if (IS_BROWSER_PREVIEW || hoveredPreviewPath !== v.path || hoverPreviewFailed) return null;
    const previewSrc = isRemoteMediaUrl(v.path) ? v.path : convertFileSrc(v.path);
    return (
      <video
        key={`hov_${v.path}`}
        className="yt-hover-preview-video"
        src={previewSrc}
        muted
        autoPlay
        loop
        playsInline
        preload="auto"
        onLoadedMetadata={(e) => {
          const el = e.currentTarget;
          if (el.duration > 10) {
            try { el.currentTime = Math.min(5, el.duration * 0.1); } catch { /* ignore */ }
          }
        }}
        onError={() => setHoverPreviewFailed(true)}
      />
    );
  };

  useEffect(() => {
    const onVolWheel = (e: WheelEvent) => {
      if (e.deltaY === 0) return;
      e.preventDefault();
      e.stopPropagation();
      const step = e.deltaY < 0 ? 0.05 : -0.05;
      const next = Math.max(0, Math.min(1, +(musicVolumeRef.current + step).toFixed(2)));
      setMuted(false);
      setVolume(next);
    };
    const mEl = musicVolGroupRef.current;
    const cEl = compactVolGroupRef.current;
    mEl?.addEventListener("wheel", onVolWheel, { passive: false });
    cEl?.addEventListener("wheel", onVolWheel, { passive: false });
    return () => {
      mEl?.removeEventListener("wheel", onVolWheel);
      cEl?.removeEventListener("wheel", onVolWheel);
    };
  }, [compactMiniPlayer, activeTrack, mode]);

  useEffect(() => {
    if (!topSearchOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (topSearchBoxRef.current && !topSearchBoxRef.current.contains(e.target as Node)) {
        setTopSearchOpen(false);
      }
    };
    window.addEventListener("mousedown", onOutside);
    return () => window.removeEventListener("mousedown", onOutside);
  }, [topSearchOpen]);

  const thumbnailsRef = useRef<Record<string, string>>(thumbnails);
  thumbnailsRef.current = thumbnails;
  const failedThumbsRef = useRef<Set<string>>(new Set());

  const captureVideoFrameDataUrl = useCallback((videoSrc: string, seekSec = 5.0): Promise<string | null> => {
    return new Promise((resolve) => {
      if (typeof document === "undefined") { resolve(null); return; }
      const vid = document.createElement("video");
      vid.muted = true;
      vid.playsInline = true;
      vid.preload = "auto";
      vid.crossOrigin = "anonymous";
      vid.style.position = "fixed";
      vid.style.left = "-9999px";
      vid.style.top = "-9999px";
      vid.style.width = "320px";
      vid.style.height = "180px";
      vid.style.opacity = "0.001";
      vid.style.pointerEvents = "none";

      let settled = false;
      const cleanup = (result: string | null) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        vid.onloadeddata = null;
        vid.onseeked = null;
        vid.onerror = null;
        vid.removeAttribute("src");
        vid.load();
        vid.remove();
        resolve(result);
      };

      const timer = window.setTimeout(() => cleanup(null), 5500);

      const grabFrame = () => {
        try {
          if (vid.videoWidth <= 0 || vid.videoHeight <= 0) { cleanup(null); return; }
          const w = 360;
          const h = Math.max(120, Math.round((vid.videoHeight / vid.videoWidth) * w));
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          if (!ctx) { cleanup(null); return; }
          ctx.drawImage(vid, 0, 0, w, h);
          cleanup(canvas.toDataURL("image/jpeg", 0.78));
        } catch {
          cleanup(null);
        }
      };

      vid.onloadeddata = () => {
        const dur = Number.isFinite(vid.duration) ? vid.duration : 0;
        const target = dur > 0 ? Math.min(seekSec, Math.max(0.2, dur * 0.25)) : 0;
        if (target > 0.25) {
          vid.onseeked = grabFrame;
          try { vid.currentTime = target; } catch { grabFrame(); }
        } else {
          grabFrame();
        }
      };
      vid.onerror = () => cleanup(null);

      document.body.appendChild(vid);
      vid.src = videoSrc;
    });
  }, []);

  const resolveVideoThumb = useCallback(async (videoPath: string, ts = 5.0): Promise<string | null> => {
    if (!IS_BROWSER_PREVIEW) {
      try {
        const thumbPath = await invoke<string>("generate_thumbnail", { path: videoPath, timestamp: ts });
        return convertFileSrc(thumbPath);
      } catch {
        /* fallback to offscreen HTML5 frame capture */
      }
    }
    const mediaUrl = IS_BROWSER_PREVIEW ? videoPath : convertFileSrc(videoPath);
    return captureVideoFrameDataUrl(mediaUrl, ts);
  }, [captureVideoFrameDataUrl]);

  useEffect(() => {
    if (activeVideo && !videoMiniplayer) return;
    let cancelled = false;

    const candidateMap = new Map<string, MediaFile>();
    const addCandidate = (v: MediaFile) => {
      if (v.kind === "video" && !candidateMap.has(v.path)) candidateMap.set(v.path, v);
    };

    videos.forEach(addCandidate);
    visibleSubfolders.forEach((fld) => collectFolderVideos([fld]).slice(0, 2).forEach(addCandidate));
    recentWatch.forEach(addCandidate);
    collectFolderVideos(appFolders).forEach(addCandidate);
    files.forEach(addCandidate);
    usbMediaFiles.forEach(addCandidate);

    const queue = Array.from(candidateMap.values());
    (async () => {
      for (const v of queue) {
        if (cancelled) break;
        if (thumbnailsRef.current[v.path] || failedThumbsRef.current.has(v.path)) continue;

        const resolvedUrl = await resolveVideoThumb(v.path, 5.0);
        if (cancelled) break;
        if (resolvedUrl) {
          setThumbnails((prev) => (prev[v.path] ? prev : { ...prev, [v.path]: resolvedUrl }));
        } else {
          failedThumbsRef.current.add(v.path);
        }
      }
    })();

    return () => { cancelled = true; };
  }, [videos, visibleSubfolders, appFolders, files, usbMediaFiles, recentWatch, activeVideo, videoMiniplayer, resolveVideoThumb]);

  useEffect(() => {
    if (IS_BROWSER_PREVIEW || !activeVideo || videoMeta.chapters.length === 0) return;
    let cancelled = false;
    const videoPath = activeVideo.path;
    const chaptersSnapshot = videoMeta.chapters;
    (async () => {
      for (const ch of chaptersSnapshot) {
        if (cancelled || ch.thumb) continue;
        const resolved = await resolveVideoThumb(videoPath, ch.start + 1.0);
        if (!cancelled && resolved) {
          setVideoMeta((prev) => ({ ...prev, chapters: prev.chapters.map((c) => (c.id === ch.id ? { ...c, thumb: resolved } : c)) }));
        }
      }
    })();
    return () => { cancelled = true; };
  }, [activeVideo?.path, videoMeta.chapters.length, resolveVideoThumb]);

  useEffect(() => {
    localStorage.setItem("igneel_lyrics_cache", JSON.stringify(lyricsMap));
  }, [lyricsMap]);

  useEffect(() => {
    setLyricsOffsetMs(0);
    setLyricsSaveMsg(null);
    if (!activeTrack) return;
    if (lyricsMap[activeTrack.path] && lyricsMap[activeTrack.path].length > 0) {
      setStudioLines(lyricsMap[activeTrack.path]);
      setLyricsDraftText(lyricsMap[activeTrack.path].map((l) => l.text).join("\n"));
      setStudioCursorIdx(0);
      return;
    }
    if (IS_BROWSER_PREVIEW) {
      const parsed = parseAnyLyrics(MOCK_LRC, "lrc");
      setLyricsMap((prev) => ({ ...prev, [activeTrack.path]: parsed }));
      setLyricsSourceMap((prev) => ({ ...prev, [activeTrack.path]: "Demo.lrc" }));
      setStudioLines(parsed);
      setLyricsDraftText(parsed.map((l) => l.text).join("\n"));
      return;
    }
    if (!settings.autoLoadLyrics) {
      setStudioLines([]);
      setLyricsDraftText("");
      setStudioCursorIdx(0);
      return;
    }
    invoke<{ content: string; ext: string; file_path: string } | null>("read_lyrics_for_track", { path: activeTrack.path })
      .then((res) => {
        if (res && res.content) {
          const parsed = parseAnyLyrics(res.content, res.ext || res.file_path);
          const fname = res.file_path.startsWith("embedded://")
            ? "Embedded Lyrics Tag"
            : res.file_path.split(/[\\/]/).pop() || "Auto-loaded lyrics";
          setLyricsMap((prev) => ({ ...prev, [activeTrack.path]: parsed }));
          setLyricsSourceMap((prev) => ({ ...prev, [activeTrack.path]: fname }));
          setStudioLines(parsed);
          setLyricsDraftText(parsed.map((l) => l.text).join("\n"));
          setStudioCursorIdx(0);
        } else {
          setStudioLines([]);
          setLyricsDraftText("");
          setStudioCursorIdx(0);
        }
      })
      .catch(() => {});
  }, [activeTrack?.path]);

  const activeLyrics = activeTrack ? lyricsMap[activeTrack.path] || [] : [];
  const activeLyricIndex = useMemo(() => {
    const t = currentTime - lyricsOffsetMs / 1000;
    let idx = -1;
    for (let i = 0; i < activeLyrics.length; i++) {
      if (activeLyrics[i].time >= 0 && t >= activeLyrics[i].time) idx = i;
    }
    return idx;
  }, [activeLyrics, currentTime, lyricsOffsetMs]);

  useEffect(() => {
    if (lyricsOpen && lyricsTab === "view" && activeLyricRef.current) {
      activeLyricRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    if (nowPlayingPanelOpen && activePanelLyricRef.current) {
      activePanelLyricRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [activeLyricIndex, lyricsOpen, lyricsTab, nowPlayingPanelOpen]);

  const handleLoadLrcFile = async (track: MediaFile) => {
    if (IS_BROWSER_PREVIEW) {
      const parsed = parseAnyLyrics(MOCK_LRC, "lrc");
      setLyricsMap((prev) => ({ ...prev, [track.path]: parsed }));
      setStudioLines(parsed);
      setLyricsDraftText(parsed.map((l) => l.text).join("\n"));
      setLyricsOffsetMs(0);
      setLyricsOpen(true);
      return;
    }
    const selected = await open({
      multiple: false,
      filters: [
        { name: "All Lyrics & Text Files", extensions: ["lrc", "elrc", "txt", "srt", "vtt", "ass", "ssa", "sbv", "sub", "smi", "sami", "ttml", "dfxp", "xml", "json", "md", "rtf", "lyrics"] },
        { name: "All Files", extensions: ["*"] },
      ],
    });
    if (!selected || Array.isArray(selected)) return;
    try {
      const content = await invoke<string>("read_text_file", { path: selected });
      const parsed = parseAnyLyrics(content, selected);
      setLyricsMap((prev) => ({ ...prev, [track.path]: parsed }));
      setStudioLines(parsed);
      setLyricsDraftText(parsed.map((l) => l.text).join("\n"));
      setStudioCursorIdx(0);
      setLyricsOffsetMs(0);
      setLyricsOpen(true);
    } catch (err) {
      setLyricsSaveMsg(`Failed to load file: ${String(err)}`);
    }
  };

  const openLyricsStudio = (startFresh = false) => {
    if (!activeTrack) return;
    if (startFresh) {
      setStudioLines([{ time: -1, text: "" }]);
      setLyricsDraftText("");
      setLyricsStudioMode("write");
    } else {
      const base = lyricsMap[activeTrack.path] || [];
      setStudioLines(base.length > 0 ? base : [{ time: -1, text: "" }]);
      setLyricsDraftText(base.map((l) => l.text).join("\n"));
      setLyricsStudioMode(base.length > 0 ? "sync" : "write");
    }
    setStudioCursorIdx(0);
    setLyricsSaveMsg(null);
    setLyricsTab("studio");
    setLyricsOpen(true);
  };

  const handleBuildStudioLinesFromDraft = () => {
    const raw = lyricsDraftText.trim();
    if (!raw) {
      setStudioLines([{ time: -1, text: "" }]);
      setStudioCursorIdx(0);
      setLyricsStudioMode("sync");
      return;
    }
    const parsed = parseAnyLyrics(raw, "txt");
    setStudioLines(parsed);
    setStudioCursorIdx(0);
    setLyricsStudioMode("sync");
  };

  const handleStampStudioLine = useCallback(
    (targetIdx?: number) => {
      const idx = targetIdx ?? studioCursorIdx;
      const t = audioRef.current?.currentTime ?? currentTime;
      setStudioLines((prev) =>
        prev.map((line, i) => (i === idx ? { ...line, time: Math.max(0, +t.toFixed(2)) } : line))
      );
      if (targetIdx === undefined) {
        setStudioCursorIdx((prevIdx) => Math.min(Math.max(0, studioLines.length - 1), prevIdx + 1));
      }
    },
    [studioCursorIdx, currentTime, studioLines.length]
  );

  useEffect(() => {
    if (!lyricsOpen || lyricsTab !== "studio" || lyricsStudioMode !== "sync") return;
    const onStudioKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.code === "Space") {
        e.preventDefault();
        handleStampStudioLine();
      }
    };
    window.addEventListener("keydown", onStudioKey);
    return () => window.removeEventListener("keydown", onStudioKey);
  }, [lyricsOpen, lyricsTab, lyricsStudioMode, handleStampStudioLine]);

  const applyStudioLyricsToPlayer = () => {
    if (!activeTrack) return;
    const cleaned = studioLines
      .filter((l) => l.text.trim().length > 0)
      .sort((a, b) => {
        if (a.time < 0 && b.time < 0) return 0;
        if (a.time < 0) return 1;
        if (b.time < 0) return -1;
        return a.time - b.time;
      });
    setLyricsMap((prev) => ({ ...prev, [activeTrack.path]: cleaned }));
    setLyricsOffsetMs(0);
    setLyricsSaveMsg("Applied synced lyrics to player!");
  };

  const saveStudioLyricsToDisk = async (asDialog = false, overrideLines?: LyricLine[], overrideOffsetMs = 0) => {
    if (!activeTrack) return;
    const source = (overrideLines ?? studioLines).filter((l) => l.text.trim().length > 0);
    if (source.length === 0) {
      setLyricsSaveMsg("Add at least one lyric line before saving.");
      return;
    }
    const lrcContent = serializeLyricsToLrc(source, activeTrack.name, overrideOffsetMs);
    if (IS_BROWSER_PREVIEW) {
      const blob = new Blob([lrcContent], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${activeTrack.name.replace(/\.[^.]+$/, "")}.lrc`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setLyricsMap((prev) => ({ ...prev, [activeTrack.path]: source }));
      setLyricsSaveMsg(`Downloaded ${a.download}`);
      return;
    }
    const defaultLrc = activeTrack.path.replace(/\.[^.]+$/, ".lrc");
    const targetPath = asDialog
      ? await save({
          defaultPath: defaultLrc,
          filters: [
            { name: "Synced Lyrics (.lrc)", extensions: ["lrc"] },
            { name: "Text File (.txt)", extensions: ["txt"] },
          ],
        })
      : defaultLrc;
    if (!targetPath) return;
    try {
      const saved = await invoke<string>("save_lyrics_file", { path: targetPath, content: lrcContent });
      const updated = source.map((l) =>
        l.time >= 0 ? { ...l, time: Math.max(0, +(l.time + overrideOffsetMs / 1000).toFixed(2)) } : l
      );
      setLyricsMap((prev) => ({ ...prev, [activeTrack.path]: updated }));
      if (overrideOffsetMs !== 0) setLyricsOffsetMs(0);
      setLyricsSaveMsg(`Saved: ${saved}`);
      showSaveToast("Lyrics Saved", saved);
    } catch (err) {
      setLyricsSaveMsg(`Save error: ${String(err)}`);
    }
  };

  // ================= PLAYLIST & MUSIC FOLDER EDITING =================
  const createPlaylistInFolder = (targetFolderId?: string | null) => openInputModal("Create New Playlist", "Enter playlist name...", "", "Create", (name) => {
    const newPl: MusicPlaylist = { id: `pl_${Date.now()}`, name, trackPaths: [], folderId: targetFolderId ?? null };
    setPlaylists((prev) => [...prev, newPl]);
    if (targetFolderId) {
      setPlaylistFolders((prev) => prev.map((f) => (f.id === targetFolderId ? { ...f, expanded: true } : f)));
    }
    setMusicFilter(`PL:${newPl.id}`);
  });
  const handleRenamePlaylist = (plId: string, currentName: string) => openInputModal("Rename Playlist", "Enter new playlist name...", currentName, "Save", (nextName) => {
    setPlaylists((prev) => prev.map((p) => (p.id === plId ? { ...p, name: nextName } : p)));
  });
  const handleDeletePlaylist = (plId: string, plName: string) => {
    setConfirmModal({
      title: "Delete Playlist",
      message: `Delete playlist "${plName}"? Your music files on PC will remain safe.`,
      confirmLabel: "Delete",
      onConfirm: () => {
        setPlaylists((prev) => prev.filter((p) => p.id !== plId));
        setPinnedMusicItems((prev) => prev.filter((id) => id !== `PL:${plId}`));
        if (musicFilter === `PL:${plId}`) setMusicFilter("ALL");
      },
    });
  };
  const handleCreatePlaylistFolder = () => openInputModal("Create Playlist Folder", "Enter folder name...", "", "Create", (name) => {
    const folder: PlaylistFolder = { id: `plf_${Date.now()}`, name, expanded: true };
    setPlaylistFolders((prev) => [...prev, folder]);
  });
  const handleRenamePlaylistFolder = (folderId: string, currentName: string) => openInputModal("Rename Playlist Folder", "Enter folder name...", currentName, "Save", (nextName) => {
    setPlaylistFolders((prev) => prev.map((f) => (f.id === folderId ? { ...f, name: nextName } : f)));
  });
  const handleDeletePlaylistFolder = (folderId: string, folderName: string) => {
    setConfirmModal({
      title: "Delete Playlist Folder",
      message: `Delete folder "${folderName}"? Playlists inside will move back to root Playlists safely.`,
      confirmLabel: "Delete Folder",
      onConfirm: () => {
        setPlaylistFolders((prev) => prev.filter((f) => f.id !== folderId));
        setPlaylists((prev) => prev.map((p) => (p.folderId === folderId ? { ...p, folderId: null } : p)));
      },
    });
  };
  const togglePlaylistFolderExpanded = (folderId: string) => {
    setPlaylistFolders((prev) => prev.map((f) => (f.id === folderId ? { ...f, expanded: f.expanded === false } : f)));
  };
  const assignPlaylistToFolder = (plId: string, folderId: string | null) => {
    setPlaylists((prev) => prev.map((p) => (p.id === plId ? { ...p, folderId } : p)));
    if (folderId) {
      setPlaylistFolders((prev) => prev.map((f) => (f.id === folderId ? { ...f, expanded: true } : f)));
    }
  };
  const toggleSidebarSection = (sectionKey: string) => {
    setCollapsedSidebarSections((prev) => ({ ...prev, [sectionKey]: !prev[sectionKey] }));
  };
  const toggleNowPlayingPanel = () => {
    setNowPlayingPanelOpen((prev) => {
      const next = !prev;
      if (next) setQueuePanelOpen(false);
      return next;
    });
  };
  const toggleQueuePanel = () => {
    setQueuePanelOpen((prev) => {
      const next = !prev;
      if (next) setNowPlayingPanelOpen(false);
      return next;
    });
  };
  const togglePinMusicItem = (pinId: string) => {
    setPinnedMusicItems((prev) => (prev.includes(pinId) ? prev.filter((x) => x !== pinId) : [...prev, pinId]));
  };
  const addTrackToPlaylist = (plId: string, trackPath: string) => {
    pushUndoSnapshot("Add track to playlist");
    setPlaylists((prev) => prev.map((pl) => (pl.id === plId && !pl.trackPaths.includes(trackPath) ? { ...pl, trackPaths: [...pl.trackPaths, trackPath] } : pl)));
  };
  const removeTrackFromPlaylist = (plId: string, trackPath: string) => {
    pushUndoSnapshot("Remove track from playlist");
    setPlaylists((prev) => prev.map((pl) => (pl.id === plId ? { ...pl, trackPaths: pl.trackPaths.filter((p) => p !== trackPath) } : pl)));
  };

  const handleRenameMusicFolder = (folderName: string) => {
    const currentDisplay = musicFolderAliases[folderName] || folderName;
    openInputModal("Rename Music Folder", "Enter folder display name...", currentDisplay, "Save", (nextName) => {
      setMusicFolderAliases((prev) => ({ ...prev, [folderName]: nextName }));
    });
  };
  const handleRemoveMusicFolder = (folderName: string) => {
    const display = musicFolderAliases[folderName] || folderName;
    setConfirmModal({
      title: "Remove Music Folder",
      message: `Remove folder "${display}" from Music sidebar? Your files remain on PC.`,
      confirmLabel: "Remove",
      onConfirm: () => {
        setHiddenMusicFolders((prev) => Array.from(new Set([...prev, folderName])));
        setPinnedMusicItems((prev) => prev.filter((id) => id !== `FLD:${folderName}`));
        if (musicFilter === folderName) setMusicFilter("ALL");
      },
    });
  };

  // ================= QUEUE ACTIONS =================
  const handleCreateQueue = () => {
    const nextNum = queues.length + 1;
    openInputModal("Create New Queue", `e.g. Queue ${nextNum}`, `Queue ${nextNum}`, "Create Queue", (name) => {
      const newQ: MusicQueue = { id: `q_${Date.now()}`, name, trackPaths: [] };
      setQueues((prev) => [...prev, newQ]);
      setSelectedQueueId(newQ.id);
      setQueuePanelOpen(true);
    });
  };
  const handleDeleteQueue = (qId: string, qName: string) => {
    setConfirmModal({
      title: "Remove Queue",
      message: `Remove "${qName}"?`,
      confirmLabel: "Remove",
      onConfirm: () => {
        setQueues((prev) => {
          const next = prev.filter((q) => q.id !== qId);
          if (selectedQueueId === qId) setSelectedQueueId(next[0]?.id || "");
          if (activePlaybackQueueId === qId) setActivePlaybackQueueId(null);
          return next;
        });
      },
    });
  };
  const addTrackToQueue = (qId: string, trackPath: string) => {
    pushUndoSnapshot("Add track to queue");
    setQueues((prev) => prev.map((q) => (q.id === qId ? { ...q, trackPaths: [...q.trackPaths, trackPath] } : q)));
  };
  const removeTrackFromQueue = (qId: string, index: number) => {
    pushUndoSnapshot("Remove track from queue");
    setQueues((prev) => prev.map((q) => (q.id === qId ? { ...q, trackPaths: q.trackPaths.filter((_, i) => i !== index) } : q)));
  };
  const clearQueueTracks = (qId: string) => {
    pushUndoSnapshot("Clear queue");
    setQueues((prev) => prev.map((q) => (q.id === qId ? { ...q, trackPaths: [] } : q)));
    if (activePlaybackQueueId === qId) setActivePlaybackQueueId(null);
  };
  const shuffleQueueTracks = (qId: string) => {
    pushUndoSnapshot("Shuffle queue");
    setQueues((prev) => prev.map((q) => {
      if (q.id !== qId) return q;
      const copy = [...q.trackPaths];
      for (let i = copy.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [copy[i], copy[j]] = [copy[j], copy[i]]; }
      return { ...q, trackPaths: copy };
    }));
  };
  const playFromQueue = (q: MusicQueue, startIndex = 0) => {
    const track = songByPath.get(q.trackPaths[startIndex] || "");
    if (!track) return;
    pushUndoSnapshot("Play from queue");
    // Consume this item and any prior items from Next in Queue just like Spotify
    setQueues((prev) =>
      prev.map((item) =>
        item.id === q.id ? { ...item, trackPaths: item.trackPaths.slice(startIndex + 1) } : item
      )
    );
    setActivePlaybackQueueId(null);
    playTrack(track, { fromQueue: true });
  };

  // ================= VIDEO FOLDER & FILE PICKERS =================
  const handleCreateFolder = () => openInputModal("Create New Folder", "Enter folder name...", "", "Create", (name) => {
    const newFolder: AppFolder = { id: `fld_${Date.now()}`, name, videos: [], subfolders: [] };
    if (currentFolderPath.length === 0) setAppFolders((prev) => [...prev, newFolder]);
    else setAppFolders((prev) => updateFolderTree(prev, currentFolderPath, (t) => ({ ...t, subfolders: [...t.subfolders, newFolder] })));
  });
  const handleCopyFolder = (folder: AppFolder) => setCopiedFolder(folder);
  const handlePasteFolder = () => {
    if (!copiedFolder) return;
    const pasted = cloneFolderWithNewIds(copiedFolder, " (Copy)");
    if (currentFolderPath.length === 0) setAppFolders((prev) => [...prev, pasted]);
    else setAppFolders((prev) => updateFolderTree(prev, currentFolderPath, (t) => ({ ...t, subfolders: [...t.subfolders, pasted] })));
  };

  const handleAddMediaFiles = async (type: "video" | "audio") => {
    if (IS_BROWSER_PREVIEW) { alert("Browser Preview Mode: File picker works in the Windows .exe."); return; }
    const selected = await open({
      multiple: true,
      filters: [type === "video" ? { name: "Videos", extensions: ["mp4", "mkv", "webm", "mov", "avi", "m4v", "flv", "wmv", "ts"] } : { name: "Audio & MP4", extensions: ["mp3", "wav", "flac", "m4a", "aac", "ogg", "opus", "mp4"] }],
    });
    if (!selected) return;
    const paths = Array.isArray(selected) ? selected : [selected];
    const inspected = await invoke<MediaFile[]>("inspect_dropped_paths", { paths });
    if (inspected.length === 0) return;
    setSingleFiles((prev) => Array.from(new Set([...prev, ...inspected.map((i) => i.path)])));
    setFiles((prev) => { const map = new Map(prev.map((f) => [f.path, f])); inspected.forEach((v) => map.set(v.path, v)); return Array.from(map.values()); });
    if (type === "video" && currentFolderPath.length > 0) {
      const onlyVideos = inspected.filter((f) => f.kind === "video");
      setAppFolders((prev) => updateFolderTree(prev, currentFolderPath, (t) => {
        const map = new Map(t.videos.map((v) => [v.path, v]));
        onlyVideos.forEach((v) => map.set(v.path, v));
        return { ...t, videos: Array.from(map.values()) };
      }));
    }
  };

  const handleAddFolder = async () => {
    if (IS_BROWSER_PREVIEW) { alert("Browser Preview Mode: Sample media is already loaded. Folder picker works in the Windows .exe."); return; }
    const selected = await open({ directory: true, multiple: true });
    if (!selected) return;
    const incoming = Array.isArray(selected) ? selected : [selected];
    if (mode === "video") {
      for (const dirPath of incoming) {
        const scanned = await invoke<MediaFile[]>("scan_folders", { folders: [dirPath] });
        const dirVideos = scanned.filter((f) => f.kind === "video");
        const folderName = dirPath.split(/[\\/]/).filter(Boolean).pop() || "Folder";
        const newSub: AppFolder = { id: `fld_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, name: folderName, videos: dirVideos, subfolders: [], sourceDir: dirPath };
        if (currentFolderPath.length === 0) setAppFolders((prev) => [...prev, newSub]);
        else setAppFolders((prev) => updateFolderTree(prev, currentFolderPath, (t) => ({ ...t, subfolders: [...t.subfolders, newSub] })));
      }
    }
    setFolders((prev) => Array.from(new Set([...prev, ...incoming])));
  };

  const handleClearFolders = () => {
    setConfirmModal({
      title: "Clear App Library",
      message: "Remove all folders and files from VMP? Your PC files will not be deleted.",
      confirmLabel: "Clear Library",
      onConfirm: () => {
        setFolders([]); setSingleFiles([]); setAppFolders([]); setCurrentFolderPath([]); setRecentWatch([]);
        setFiles(IS_BROWSER_PREVIEW ? MOCK_FILES : []);
        setActiveVideo(null); setVideoMiniplayer(false); setActiveTrack(null); setIsPlaying(false);
      },
    });
  };
  const handleResetSettings = () => setSettings(DEFAULT_SETTINGS);
  const toggleLike = (path: string) => setLikedPaths((prev) => (prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path]));

  const handleRegisterFileAssociations = async () => {
    if (IS_BROWSER_PREVIEW) {
      setAssocFeedback("Browser Preview Mode: Windows registry registration runs in the Windows .exe.");
      return;
    }
    setAssocBusy(true);
    setAssocFeedback(null);
    try {
      const status = await invoke<FileAssociationStatus>("register_windows_file_associations");
      setAssocStatus(status);
      setAssocFeedback(
        `Registered ${status.video_formats_count} video and ${status.audio_formats_count} audio formats for Windows "Open With" and Default Apps.`
      );
    } catch (err) {
      setAssocFeedback(`Failed to register extensions: ${String(err)}`);
    } finally {
      setAssocBusy(false);
    }
  };

  const handleOpenDefaultApps = async () => {
    if (IS_BROWSER_PREVIEW) {
      setAssocFeedback("Browser Preview Mode: Opens Windows Default Apps settings in the Windows .exe.");
      return;
    }
    setAssocFeedback(null);
    try {
      await invoke("open_windows_default_apps");
    } catch (err) {
      setAssocFeedback(`Failed to open Windows Default Apps settings: ${String(err)}`);
    }
  };

  const loadSubtitleTrack = async (videoPath: string, sub: SubtitleTrack | null, slot: "primary" | "secondary" = "primary") => {
    if (!sub) {
      if (slot === "primary") { setActiveSubId(null); setActiveSubUrl(null); }
      else { setSecondarySubId(null); setSecondarySubUrl(null); }
      return;
    }
    if (IS_BROWSER_PREVIEW) {
      if (slot === "primary") setActiveSubId(sub.id);
      else setSecondarySubId(sub.id);
      return;
    }
    try {
      const vttPath = await invoke<string>("extract_subtitle", { videoPath, source: sub.source, streamIndex: sub.stream_index ?? null, filePath: sub.file_path ?? null });
      if (slot === "primary") { setActiveSubId(sub.id); setActiveSubUrl(convertFileSrc(vttPath)); }
      else { setSecondarySubId(sub.id); setSecondarySubUrl(convertFileSrc(vttPath)); }
    } catch (err) { console.error("Subtitle load error:", err); }
  };

  const saveResumePosition = useCallback((path: string, position: number, duration: number, immediate = false) => {
    if (!path || !Number.isFinite(duration) || duration < 10 || !Number.isFinite(position)) return;
    if (position >= duration - 3) {
      setResumePositions((prev) => {
        if (!prev[path]) return prev;
        const next = { ...prev };
        delete next[path];
        return next;
      });
      return;
    }
    if (position < 3) return;
    const now = Date.now();
    if (!immediate && now - (lastResumeWriteAtRef.current[path] || 0) < 2000) return;
    lastResumeWriteAtRef.current[path] = now;
    setResumePositions((prev) => {
      const next: Record<string, ResumeEntry> = {
        ...prev,
        [path]: { position, duration, updatedAt: now },
      };
      const keys = Object.keys(next);
      if (keys.length > 200) {
        keys
          .sort((a, b) => next[a].updatedAt - next[b].updatedAt)
          .slice(0, keys.length - 200)
          .forEach((k) => { delete next[k]; });
      }
      return next;
    });
  }, []);

  const clearResumePosition = useCallback((path: string) => {
    setResumePositions((prev) => {
      if (!prev[path]) return prev;
      const next = { ...prev };
      delete next[path];
      return next;
    });
  }, []);

  // Playing a video immediately stops music
  const playVideo = async (v: MediaFile, audioIndex = 0, skipRecent = false, forceFromStart = false) => {
    cancelActiveTransition();
    if (audioRef.current) { audioRef.current.pause(); setIsPlaying(false); }
    if (!skipRecent) {
      setRecentWatch((prev) => [v, ...prev.filter((r) => r.path !== v.path)].slice(0, 12));
      if (audioIndex === 0) {
        setMediaStats((prev) => ({
          ...prev,
          playCounts: { ...prev.playCounts, [v.path]: (prev.playCounts[v.path] || 0) + 1 },
          watchedPaths: prev.watchedPaths.includes(v.path) ? prev.watchedPaths : [...prev.watchedPaths, v.path],
        }));
      }
    }
    const resumeEntry = resumePositions[v.path];
    const allowResume =
      !forceFromStart &&
      audioIndex === 0 &&
      settings.resumeBehavior !== "off" &&
      Boolean(resumeEntry) &&
      (!resumeEntry.duration || resumeEntry.duration >= settings.resumeThresholdSeconds);
    const savedResume = allowResume ? resumeEntry.position || 0 : 0;
    setVideoStartResumeTime(savedResume);
    activeVideoLivePosRef.current = { path: v.path, position: savedResume, duration: 0 };
    setActiveMediaKind("video");
    videoProgressRef.current = 0;
    setVideoPosState({ position: 0, duration: 0, playbackRate: settings.defaultVideoSpeed });
    setActiveVideo(v);
    setVideoMiniplayer(false);
    setVideoPopupDismissed(false);
    setSelectedAudioIndex(audioIndex);
    setVideoAudioDelayMs(0);
    setActiveSubId(null); setActiveSubUrl(null);
    setSecondarySubId(null); setSecondarySubUrl(null);
    remuxTriedRef.current = "";

    if (!isRemoteMediaUrl(v.path) && !thumbnails[v.path]) {
      resolveVideoThumb(v.path, 5.0).then((thumbUrl) => {
        if (thumbUrl) setThumbnails((prev) => (prev[v.path] ? prev : { ...prev, [v.path]: thumbUrl }));
      }).catch(() => {});
    }

    if (IS_BROWSER_PREVIEW || isRemoteMediaUrl(v.path)) {
      setVideoMeta(IS_BROWSER_PREVIEW ? MOCK_META : { duration: 0, video_codec: "", chapters: [], audio_tracks: [], subtitles: [] });
      setLoadingVideo(false);
      setPlayableVideoUrl(toPlayableSrc(v.path));
      return;
    }
    if (audioIndex > 0) {
      setLoadingVideo(true);
      try { setPlayableVideoUrl(convertFileSrc(await invoke<string>("prepare_video", { path: v.path, videoCodec: videoMeta.video_codec, audioIndex }))); }
      catch { setPlayableVideoUrl(toPlayableSrc(v.path)); }
      finally { setLoadingVideo(false); }
      return;
    }

    setVideoMeta({ duration: 0, video_codec: "", chapters: [], audio_tracks: [], subtitles: [] });
    setLoadingVideo(false);
    setPlayableVideoUrl(toPlayableSrc(v.path));
    invoke<VideoMetadata>("probe_video", { path: v.path }).then((meta) => {
      setVideoMeta(meta);
      if (settings.autoLoadSubtitles && meta.subtitles.length > 0) {
        const pref = (settings.preferredSubtitleLang || "auto").trim().toLowerCase();
        const chosen =
          pref && pref !== "auto"
            ? meta.subtitles.find(
                (s) =>
                  s.language.toLowerCase().includes(pref) ||
                  s.label.toLowerCase().includes(pref)
              ) || meta.subtitles[0]
            : meta.subtitles[0];
        loadSubtitleTrack(v.path, chosen);
      }
    }).catch(() => {});
  };

  const handleBackFromVideo = () => {
    if (videoIsPlaying) setVideoMiniplayer(true);
    else { setActiveVideo(null); setVideoMiniplayer(false); }
  };

  const handleVideoPlaybackError = async () => {
    if (!activeVideo || IS_BROWSER_PREVIEW || remuxTriedRef.current === activeVideo.path) return;
    remuxTriedRef.current = activeVideo.path;
    setLoadingVideo(true);
    try { setPlayableVideoUrl(convertFileSrc(await invoke<string>("prepare_video", { path: activeVideo.path, videoCodec: videoMeta.video_codec || "unknown", audioIndex: selectedAudioIndex }))); }
    catch { /* fallback failed */ }
    finally { setLoadingVideo(false); }
  };

  const handleSelectAudioTrack = (index: number) => { if (activeVideo) playVideo(activeVideo, index); };
  const handleSelectSubtitle = (sub: SubtitleTrack | null) => { if (activeVideo) loadSubtitleTrack(activeVideo.path, sub, "primary"); };
  const handleSelectSecondarySubtitle = (sub: SubtitleTrack | null) => { if (activeVideo) loadSubtitleTrack(activeVideo.path, sub, "secondary"); };
  const handleLoadExternalSubtitle = async () => {
    if (!activeVideo) return;
    if (IS_BROWSER_PREVIEW) { alert("Browser Preview Mode: Manual .srt/.vtt/.ass picker works in the Windows .exe."); return; }
    const selected = await open({ multiple: false, filters: [{ name: "Subtitles", extensions: ["srt", "vtt", "ass"] }] });
    if (!selected || Array.isArray(selected)) return;
    const newSub: SubtitleTrack = { id: `manual_${Date.now()}`, label: `Loaded: ${selected.split(/[\\/]/).pop() || "Custom Subtitle"}`, language: "EXT", source: "external", stream_index: null, file_path: selected };
    setVideoMeta((prev) => ({ ...prev, subtitles: [...prev.subtitles, newSub] }));
    loadSubtitleTrack(activeVideo.path, newSub);
  };

  const getCurrentMusicSourceLabel = useCallback(() => {
    if (musicFilter.startsWith("USB:")) return `${activeUsbDrive?.label || "USB Drive"} (${activeUsbDrive?.letter || ""})`;
    if (musicFilter.startsWith("DIR:")) {
      const dir = musicFilter.slice(4);
      return dir.split(/[\\/]/).filter(Boolean).pop() || dir;
    }
    if (musicFilter === "TYPE:AUDIO") return "Music Only";
    if (musicFilter === "TYPE:VIDEO") return "Videos Only";
    if (musicFilter.startsWith("EXT:")) return `.${musicFilter.slice(4)} Files`;
    if (musicFilter.startsWith("ARTIST:")) return musicFilter.slice(7);
    if (musicFilter.startsWith("ALBUM:")) return musicFilter.slice(6);
    if (musicFilter === "SMART:RECENT_PLAYED") return "Recently Played";
    if (musicFilter === "SMART:RECENT_ADDED") return "Recently Added";
    if (musicFilter === "SMART:MOST_PLAYED") return "Most Played";
    if (musicFilter === "ALL") return "All Music & Videos";
    if (musicFilter === "LIKED") return "Favorites / Liked";
    if (musicFilter.startsWith("PL:")) {
      const pl = playlists.find((p) => p.id === musicFilter.slice(3));
      if (pl) return pl.name;
    }
    return musicFolderAliases[musicFilter] || musicFilter;
  }, [musicFilter, activeUsbDrive, playlists, musicFolderAliases]);

  const startInlineRename = useCallback(
    (opts: { key: string; kind: "appFolder" | "playlist" | "musicFolder" | "mediaFile"; value: string; mediaItem?: MediaFile; folderId?: string }) => {
      setInlineRename({
        key: opts.key,
        kind: opts.kind,
        value: opts.value,
        original: opts.value,
        mediaItem: opts.mediaItem,
        folderId: opts.folderId,
      });
    },
    []
  );

  const renderInlineRenameInput = (className = "inline-rename-input") => {
    if (!inlineRename) return null;
    return (
      <input
        type="text"
        className={className}
        value={inlineRename.value}
        autoFocus
        onFocus={(e) => e.currentTarget.select()}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
        onChange={(e) =>
          setInlineRename((prev) => (prev ? { ...prev, value: e.target.value } : null))
        }
        onBlur={() => { void commitInlineRename(); }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") {
            e.preventDefault();
            void commitInlineRename();
          } else if (e.key === "Escape") {
            e.preventDefault();
            setInlineRename(null);
          }
        }}
      />
    );
  };

  const renderSortableCol = (
    label: string,
    field: Exclude<ExplorerSortField, "default">,
    sortState: ExplorerSortState,
    setSortState: React.Dispatch<React.SetStateAction<ExplorerSortState>>
  ) => {
    const active = sortState.field === field;
    return (
      <button
        type="button"
        className={`sort-header-btn ${active ? "active" : ""}`}
        onClick={() => setSortState((prev) => cycleSortColumn(prev, field))}
        title={`Sort by ${label}`}
      >
        <span>{label}</span>
        {active ? (
          sortState.dir === "asc" ? <ArrowUp size={11} /> : <ArrowDown size={11} />
        ) : (
          <ArrowUpDown size={10} className="sort-idle-ico" />
        )}
      </button>
    );
  };

  handleCreateFolderRef.current = handleCreateFolder;
  createPlaylistRef.current = () => createPlaylistInFolder(null);

  const confirmDeleteTargets = (isBackspace = false) => {
    if (mode === "video") {
      let targetFolders: AppFolder[] = [];
      let targetVideos: MediaFile[] = [];
      if (selectedVideoKeys.length > 0) {
        const fldIds = new Set(selectedVideoKeys.filter((k) => k.startsWith("fld:")).map((k) => k.slice(4)));
        const vidPaths = new Set(selectedVideoKeys.filter((k) => k.startsWith("vid:")).map((k) => k.slice(4)));
        targetFolders = visibleSubfolders.filter((f) => fldIds.has(f.id));
        targetVideos = videos.filter((v) => vidPaths.has(v.path));
      } else if (focusedVideoTarget) {
        if (focusedVideoTarget.kind === "folder") targetFolders = [focusedVideoTarget.folder];
        else targetVideos = [focusedVideoTarget.video];
      }

      if (targetFolders.length === 0 && targetVideos.length === 0) {
        if (isBackspace) handleVideoUp();
        return;
      }
      if (targetFolders.length === 1 && targetVideos.length === 0) {
        handleDeleteFolder(targetFolders[0].id, targetFolders[0].name);
        setSelectedVideoKeys([]);
        setFocusedVideoTarget(null);
        return;
      }
      if (targetVideos.length === 1 && targetFolders.length === 0) {
        handleRemoveVideoFromApp(targetVideos[0]);
        setSelectedVideoKeys([]);
        setFocusedVideoTarget(null);
        return;
      }
      const totalCount = targetFolders.length + targetVideos.length;
      setConfirmModal({
        title: `Remove ${totalCount} Selected Item${totalCount === 1 ? "" : "s"}`,
        message: `Remove ${targetVideos.length} video${targetVideos.length === 1 ? "" : "s"} and ${targetFolders.length} folder${targetFolders.length === 1 ? "" : "s"} from VMP? Files on your PC will remain safe.`,
        confirmLabel: "Remove Selected",
        onConfirm: () => {
          const rmFolderIds = new Set(targetFolders.map((f) => f.id));
          const rmVidPaths = new Set(targetVideos.map((v) => v.path));
          const stripFolders = (list: AppFolder[]): AppFolder[] =>
            list
              .filter((f) => !rmFolderIds.has(f.id))
              .map((f) => ({
                ...f,
                videos: f.videos.filter((v) => !rmVidPaths.has(v.path)),
                subfolders: stripFolders(f.subfolders),
              }));
          setAppFolders((prev) => stripFolders(prev));
          if (rmVidPaths.size > 0) {
            setSingleFiles((prev) => prev.filter((p) => !rmVidPaths.has(p)));
            setFiles((prev) => prev.filter((f) => !rmVidPaths.has(f.path)));
            setRecentWatch((prev) => prev.filter((r) => !rmVidPaths.has(r.path)));
            if (activeVideo && rmVidPaths.has(activeVideo.path)) {
              setActiveVideo(null);
              setVideoMiniplayer(false);
            }
          }
          setSelectedVideoKeys([]);
          setVideoMultiSelectMode(false);
          setFocusedVideoTarget(null);
        },
      });
      return;
    }

    if (mode === "music") {
      const targetTracks =
        selectedTrackPaths.length > 0
          ? visibleSongs.filter((s) => selectedTrackPaths.includes(s.path))
          : focusedMusicTrack
          ? [focusedMusicTrack]
          : [];
      if (targetTracks.length === 0) {
        if (isBackspace) handleMusicUp();
        return;
      }
      if (musicFilter.startsWith("PL:") && currentPlaylistObj) {
        const pl = currentPlaylistObj;
        const rmSet = new Set(targetTracks.map((t) => t.path));
        setConfirmModal({
          title: `Remove from "${pl.name}"`,
          message: `Remove ${targetTracks.length} track${targetTracks.length === 1 ? "" : "s"} from playlist "${pl.name}"?`,
          confirmLabel: "Remove",
          onConfirm: () => {
            pushUndoSnapshot(`Remove from ${pl.name}`);
            setPlaylists((prev) =>
              prev.map((p) =>
                p.id === pl.id ? { ...p, trackPaths: p.trackPaths.filter((pPath) => !rmSet.has(pPath)) } : p
              )
            );
            setSelectedTrackPaths([]);
            setFocusedMusicTrack(null);
          },
        });
        return;
      }
      if (targetTracks.length === 1) {
        handleRemoveTrackFromApp(targetTracks[0]);
        setSelectedTrackPaths([]);
        setFocusedMusicTrack(null);
        return;
      }
      const rmSet = new Set(targetTracks.map((t) => t.path));
      setConfirmModal({
        title: `Remove ${targetTracks.length} Songs from App`,
        message: `Remove ${targetTracks.length} selected items from VMP? Your files on PC will remain safe.`,
        confirmLabel: "Remove All",
        onConfirm: () => {
          setSingleFiles((prev) => prev.filter((p) => !rmSet.has(p)));
          setFiles((prev) => prev.filter((f) => !rmSet.has(f.path)));
          setPlaylists((prev) => prev.map((pl) => ({ ...pl, trackPaths: pl.trackPaths.filter((p) => !rmSet.has(p)) })));
          setQueues((prev) => prev.map((q) => ({ ...q, trackPaths: q.trackPaths.filter((p) => !rmSet.has(p)) })));
          setRecentMusic((prev) => prev.filter((r) => !rmSet.has(r.path)));
          if (activeTrack && rmSet.has(activeTrack.path)) {
            if (audioRef.current) audioRef.current.pause();
            setActiveTrack(null);
            setIsPlaying(false);
          }
          setSelectedTrackPaths([]);
          setMultiSelectMode(false);
          setFocusedMusicTrack(null);
        },
      });
    }
  };

  explorerHandlersRef.current = {
    videoBack: handleVideoBack,
    videoForward: handleVideoForward,
    videoUp: handleVideoUp,
    musicBack: handleMusicBack,
    musicForward: handleMusicForward,
    musicUp: handleMusicUp,
    selectAll: () => {
      if (mode === "video") {
        const keys = [
          ...visibleSubfolders.map((f) => `fld:${f.id}`),
          ...videos.map((v) => `vid:${v.path}`),
        ];
        setSelectedVideoKeys(keys);
        if (keys.length > 0) setVideoMultiSelectMode(true);
      } else if (mode === "music") {
        setSelectedTrackPaths(visibleSongs.map((s) => s.path));
        if (visibleSongs.length > 0) setMultiSelectMode(true);
      }
    },
    renameFocused: () => {
      if (mode === "video") {
        if (selectedVideoKeys.length > 1) {
          const vidPaths = selectedVideoKeys.filter((k) => k.startsWith("vid:")).map((k) => k.slice(4));
          const pickedVideos = videos.filter((v) => vidPaths.includes(v.path));
          if (pickedVideos.length > 1) {
            setBatchRenameItems(pickedVideos);
            return;
          }
        }
        if (selectedVideoKeys.length === 1) {
          const onlyKey = selectedVideoKeys[0];
          if (onlyKey.startsWith("fld:")) {
            const fld = visibleSubfolders.find((f) => f.id === onlyKey.slice(4));
            if (fld) {
              startInlineRename({ key: onlyKey, kind: "appFolder", value: fld.name, folderId: fld.id });
              return;
            }
          } else if (onlyKey.startsWith("vid:")) {
            const vid = videos.find((v) => v.path === onlyKey.slice(4));
            if (vid) {
              startInlineRename({ key: onlyKey, kind: "mediaFile", value: vid.name, mediaItem: vid });
              return;
            }
          }
        }
        if (focusedVideoTarget?.kind === "folder") {
          startInlineRename({
            key: `fld:${focusedVideoTarget.folder.id}`,
            kind: "appFolder",
            value: focusedVideoTarget.folder.name,
            folderId: focusedVideoTarget.folder.id,
          });
          return;
        }
        if (focusedVideoTarget?.kind === "video") {
          startInlineRename({
            key: `vid:${focusedVideoTarget.video.path}`,
            kind: "mediaFile",
            value: focusedVideoTarget.video.name,
            mediaItem: focusedVideoTarget.video,
          });
        }
        return;
      }

      if (mode === "music") {
        if (selectedTrackPaths.length > 1) {
          const pickedTracks = visibleSongs.filter((s) => selectedTrackPaths.includes(s.path));
          if (pickedTracks.length > 1) {
            setBatchRenameItems(pickedTracks);
            return;
          }
        }
        if (selectedTrackPaths.length === 1) {
          const tr = visibleSongs.find((s) => s.path === selectedTrackPaths[0]) || fileByPath.get(selectedTrackPaths[0]);
          if (tr) {
            startInlineRename({ key: `trk:${tr.path}`, kind: "mediaFile", value: tr.name, mediaItem: tr });
            return;
          }
        }
        if (focusedMusicTrack) {
          startInlineRename({
            key: `trk:${focusedMusicTrack.path}`,
            kind: "mediaFile",
            value: focusedMusicTrack.name,
            mediaItem: focusedMusicTrack,
          });
          return;
        }
        if (musicFilter.startsWith("PL:") && currentPlaylistObj) {
          startInlineRename({
            key: `pl:${currentPlaylistObj.id}`,
            kind: "playlist",
            value: currentPlaylistObj.name,
            folderId: currentPlaylistObj.id,
          });
        }
      }
    },
    openProperties: openExplorerProperties,
    deleteSelectedOrFocused: confirmDeleteTargets,
    activateFocused: () => {
      if (mode === "video") {
        if (focusedVideoTarget?.kind === "folder") {
          navigateVideoFolder([...currentFolderPath, focusedVideoTarget.folder.id]);
          return true;
        }
        if (focusedVideoTarget?.kind === "video") {
          playVideo(focusedVideoTarget.video, 0, Boolean(activeUsbDrive));
          return true;
        }
        return false;
      }
      if (mode === "music" && focusedMusicTrack) {
        playTrack(focusedMusicTrack);
        return true;
      }
      return false;
    },
    typeAheadJump: (rawChar: string) => {
      const ch = rawChar.toLowerCase();
      if (typeAheadTimerRef.current) window.clearTimeout(typeAheadTimerRef.current);
      typeAheadTimerRef.current = window.setTimeout(() => {
        typeAheadBufRef.current = "";
        setTypeAheadHud(null);
      }, 950);

      let nextQuery = `${typeAheadBufRef.current}${ch}`;
      const scrollKeyIntoView = (k: string) => {
        window.requestAnimationFrame(() => {
          const allEls = document.querySelectorAll<HTMLElement>("[data-explorer-key]");
          for (let i = 0; i < allEls.length; i++) {
            if (allEls[i].dataset.explorerKey === k) {
              allEls[i].scrollIntoView({ block: "nearest", behavior: "smooth" });
              break;
            }
          }
        });
      };

      if (mode === "video") {
        const candidates = [
          ...visibleSubfolders.map((f) => ({ kind: "folder" as const, key: `fld:${f.id}`, label: f.name, folder: f })),
          ...videos.map((v) => ({ kind: "video" as const, key: `vid:${v.path}`, label: v.name, video: v })),
        ];
        if (candidates.length === 0) return;
        const currKey =
          focusedVideoTarget?.kind === "folder"
            ? `fld:${focusedVideoTarget.folder.id}`
            : focusedVideoTarget?.kind === "video"
            ? `vid:${focusedVideoTarget.video.path}`
            : "";

        let matched: (typeof candidates)[number] | undefined;
        if (nextQuery.length >= 2 && new Set(nextQuery.split("")).size === 1) {
          const sameMatches = candidates.filter((c) => c.label.toLowerCase().startsWith(ch));
          if (sameMatches.length > 0) {
            const curIdx = sameMatches.findIndex((c) => c.key === currKey);
            matched = sameMatches[(curIdx + 1) % sameMatches.length];
            typeAheadBufRef.current = nextQuery;
          }
        } else {
          matched = candidates.find((c) => c.label.toLowerCase().startsWith(nextQuery));
          if (!matched && nextQuery.length > 1) {
            matched = candidates.find((c) => c.label.toLowerCase().startsWith(ch));
            if (matched) nextQuery = ch;
          }
          typeAheadBufRef.current = nextQuery;
        }

        if (matched) {
          if (matched.kind === "folder") {
            setFocusedVideoTarget({ kind: "folder", folder: matched.folder });
          } else {
            setFocusedVideoTarget({ kind: "video", video: matched.video });
          }
          if (videoMultiSelectMode) setSelectedVideoKeys([matched.key]);
          scrollKeyIntoView(matched.key);
          setTypeAheadHud({ query: typeAheadBufRef.current, match: matched.label });
        } else {
          typeAheadBufRef.current = nextQuery;
          setTypeAheadHud({ query: nextQuery, match: null });
        }
        return;
      }

      if (mode === "music") {
        if (visibleSongs.length === 0) return;
        const currKey = focusedMusicTrack ? `trk:${focusedMusicTrack.path}` : "";
        let matched: MediaFile | undefined;
        if (nextQuery.length >= 2 && new Set(nextQuery.split("")).size === 1) {
          const sameMatches = visibleSongs.filter((s) => s.name.toLowerCase().startsWith(ch));
          if (sameMatches.length > 0) {
            const curIdx = sameMatches.findIndex((s) => `trk:${s.path}` === currKey);
            matched = sameMatches[(curIdx + 1) % sameMatches.length];
            typeAheadBufRef.current = nextQuery;
          }
        } else {
          matched = visibleSongs.find((s) => s.name.toLowerCase().startsWith(nextQuery));
          if (!matched && nextQuery.length > 1) {
            matched = visibleSongs.find((s) => s.name.toLowerCase().startsWith(ch));
            if (matched) nextQuery = ch;
          }
          typeAheadBufRef.current = nextQuery;
        }

        if (matched) {
          const key = `trk:${matched.path}`;
          setFocusedMusicTrack(matched);
          if (multiSelectMode) setSelectedTrackPaths([matched.path]);
          scrollKeyIntoView(key);
          setTypeAheadHud({ query: typeAheadBufRef.current, match: matched.name });
        } else {
          typeAheadBufRef.current = nextQuery;
          setTypeAheadHud({ query: nextQuery, match: null });
        }
      }
    },
    undo: performUndo,
    newTab: () => openWorkspaceTab(),
    closeActiveTab: () => closeWorkspaceTab(activeWorkspaceTabId),
  };

  const ensureTrackAnalysis = useCallback(
    (track: MediaFile | null | undefined) => {
      if (!track || IS_BROWSER_PREVIEW || isRemoteMediaUrl(track.path)) return;
      if (audioAnalysisMap[track.path]?.peaks?.length) return;
      const cached = getCachedAudioAnalysis(track.path);
      if (cached && cached.peaks && cached.peaks.length > 0) {
        setAudioAnalysisMap((prev) => (prev[track.path] ? prev : { ...prev, [track.path]: cached }));
        return;
      }
      analyzeAudioTrackBoundaries(track.path, toPlayableSrc(track.path), track.size_mb)
        .then((res) => {
          if (res) {
            setAudioAnalysisMap((prev) => (prev[track.path] ? prev : { ...prev, [track.path]: res }));
          }
        })
        .catch(() => {});
    },
    [audioAnalysisMap, isRemoteMediaUrl, toPlayableSrc]
  );

  const cancelActiveTransition = useCallback(() => {
    if (transitionTimerRef.current) {
      window.clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = null;
    }
    const outgoingEl = activeDeckRef.current === "A" ? deckBRef.current : deckARef.current;
    const activeEl = activeDeckRef.current === "A" ? deckARef.current : deckBRef.current;
    if (outgoingEl) {
      cancelMediaFade(outgoingEl, 1);
      outgoingEl.pause();
      outgoingEl.currentTime = 0;
    }
    if (activeEl) {
      cancelMediaFade(activeEl, 1);
    }
    transitioningRef.current = false;
  }, []);

  // Playing music immediately stops video & re-enables music popup for next switch
  const playTrack = (
    track: MediaFile,
    keepQueueOrOpts:
      | boolean
      | {
          fromQueue?: boolean;
          preserveShuffleState?: boolean;
          skipSrcReload?: boolean;
          overrideContext?: { label: string; paths: string[] };
          overrideShuffleQueue?: string[];
        } = false
  ) => {
    const opts = typeof keepQueueOrOpts === "boolean" ? { fromQueue: keepQueueOrOpts } : keepQueueOrOpts;
    if (!opts.skipSrcReload) {
      cancelActiveTransition();
    } else {
      skipNextSrcAssignPathRef.current = track.path;
    }
    trimmedStartAppliedForPathRef.current = "";
    ensureTrackAnalysis(track);
    if (!opts.fromQueue) {
      setActivePlaybackQueueId(null);
      const nextContext =
        opts.overrideContext ??
        (visibleSongs.some((s) => s.path === track.path)
          ? { label: getCurrentMusicSourceLabel(), paths: visibleSongs.map((s) => s.path) }
          : playContextPaths.includes(track.path)
          ? null
          : { label: getCurrentMusicSourceLabel(), paths: visibleSongs.length > 0 ? visibleSongs.map((s) => s.path) : allSongs.map((s) => s.path) });

      if (nextContext) {
        setPlayContextLabel(nextContext.label);
        setPlayContextPaths(nextContext.paths);
        if (shuffle && !opts.overrideShuffleQueue) {
          setShuffleQueue((prev) => {
            const ctxSet = new Set(nextContext.paths);
            const stillValid = prev.filter((p) => ctxSet.has(p) && p !== track.path);
            if (stillValid.length > 0) return stillValid;
            return buildShuffleCycle(nextContext.paths, track.path);
          });
        }
      } else if (shuffle && !opts.overrideShuffleQueue) {
        setShuffleQueue((prev) => prev.filter((p) => p !== track.path));
      }
    }
    if (opts.overrideShuffleQueue) {
      setShuffleQueue(opts.overrideShuffleQueue);
    }
    if (!opts.preserveShuffleState && activeTrack && activeTrack.path !== track.path) {
      setShuffleHistory((prev) => [...prev.slice(-49), activeTrack.path]);
    }
    setVideoPauseSignal((n) => n + 1);
    pendingAudioResumeRef.current = resumePositions[track.path]?.position || 0;
    setMusicAbLoop({ a: null, b: null });
    setSelectedMusicAudioIndex(0);
    setTrackAudioTracks([]);
    setActiveMediaKind("music");
    setActiveTrack(track);
    setMusicPopupDismissed(false);
    setIsPlaying(true);
    document.title = track.name;
    const isTempUsb = Boolean(activeUsbDrive && track.path.toLowerCase().startsWith(activeUsbDrive.path.toLowerCase()));
    const isRemote = isRemoteMediaUrl(track.path);
    if (!isTempUsb && !isRemote) {
      setRecentMusic((prev) => [track, ...prev.filter((r) => r.path !== track.path)].slice(0, 25));
      setMediaStats((prev) => ({
        ...prev,
        playCounts: { ...prev.playCounts, [track.path]: (prev.playCounts[track.path] || 0) + 1 },
      }));
    }
    if (!IS_BROWSER_PREVIEW && !isRemote && !audioMetaMap[track.path]) {
      invoke<AudioMetadata>("probe_audio_metadata", { path: track.path })
        .then((meta) => setAudioMetaMap((prev) => ({ ...prev, [track.path]: meta })))
        .catch(() => {});
    }
    if (!IS_BROWSER_PREVIEW && !isRemote) {
      invoke<VideoMetadata>("probe_video", { path: track.path })
        .then((meta) => {
          if (meta.audio_tracks && meta.audio_tracks.length > 1) {
            setTrackAudioTracks(meta.audio_tracks);
          }
        })
        .catch(() => {});
    }
  };

  const handleSelectMusicAudioTrack = async (audioIndex: number) => {
    const aud = audioRef.current;
    if (!activeTrack || !aud) return;
    const wasPlaying = !aud.paused;
    const keepPos = aud.currentTime || 0;
    setSelectedMusicAudioIndex(audioIndex);
    if (audioIndex === 0 || IS_BROWSER_PREVIEW || isRemoteMediaUrl(activeTrack.path)) {
      pendingAudioResumeRef.current = keepPos;
      aud.src = toPlayableSrc(activeTrack.path);
      aud.volume = muted ? 0 : volume;
      applyAudioPipeline(aud, musicAudioConfig);
      if (wasPlaying) aud.play().catch(() => setIsPlaying(false));
      return;
    }
    setLoadingMusicAudio(true);
    try {
      const extracted = await invoke<string>("prepare_audio_track", {
        path: activeTrack.path,
        audioIndex,
      });
      pendingAudioResumeRef.current = keepPos;
      aud.src = convertFileSrc(extracted);
      aud.volume = muted ? 0 : volume;
      applyAudioPipeline(aud, musicAudioConfig);
      if (wasPlaying) aud.play().catch(() => setIsPlaying(false));
    } catch {
      /* fallback stays on current track */
    } finally {
      setLoadingMusicAudio(false);
    }
  };

  useEffect(() => {
    audioRef.current = activeDeck === "A" ? deckARef.current : deckBRef.current;
  }, [activeDeck]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !activeTrack) return;
    if (skipNextSrcAssignPathRef.current === activeTrack.path) {
      skipNextSrcAssignPathRef.current = "";
      applyAudioPipeline(audio, musicAudioConfig);
      return;
    }
    cancelActiveTransition();
    preloadedStandbyPathRef.current = "";
    let cancelled = false;
    const NATIVE_AUDIO_EXTS = new Set(["MP3", "WAV", "FLAC", "M4A", "AAC", "OGG", "OPUS", "MP4", "M4V", "WEBM"]);
    const extUp = activeTrack.ext.toUpperCase();
    const applySourceAndPlay = (srcUrl: string) => {
      if (cancelled) return;
      audio.src = srcUrl;
      audio.volume = muted ? 0 : volume;
      audio.playbackRate = settings.musicSpeed;
      const pitchAud = audio as HTMLAudioElement & { preservesPitch?: boolean; webkitPreservesPitch?: boolean; mozPreservesPitch?: boolean };
      if ("preservesPitch" in pitchAud) pitchAud.preservesPitch = settings.preservesPitch;
      if ("webkitPreservesPitch" in pitchAud) pitchAud.webkitPreservesPitch = settings.preservesPitch;
      if ("mozPreservesPitch" in pitchAud) pitchAud.mozPreservesPitch = settings.preservesPitch;
      cancelMediaFade(audio, 1);
      applyAudioPipeline(audio, musicAudioConfig);
      audio.play().catch(() => setIsPlaying(false));
    };

    if (IS_BROWSER_PREVIEW || isRemoteMediaUrl(activeTrack.path) || NATIVE_AUDIO_EXTS.has(extUp)) {
      applySourceAndPlay(toPlayableSrc(activeTrack.path));
    } else if (audioSrcCacheRef.current[activeTrack.path]) {
      applySourceAndPlay(audioSrcCacheRef.current[activeTrack.path]);
    } else {
      invoke<string>("prepare_audio_track", {
        path: activeTrack.path,
        audioIndex: 0,
        forceExtract: true,
        customFfmpegPath: customFfmpegPath || null,
      })
        .then((extractedPath) => {
          const url = convertFileSrc(extractedPath);
          audioSrcCacheRef.current[activeTrack.path] = url;
          applySourceAndPlay(url);
        })
        .catch(() => {
          applySourceAndPlay(toPlayableSrc(activeTrack.path));
        });
    }
    return () => {
      cancelled = true;
    };
  }, [activeTrack]);

  useEffect(() => {
    const aud = audioRef.current as (HTMLAudioElement & { preservesPitch?: boolean; webkitPreservesPitch?: boolean; mozPreservesPitch?: boolean }) | null;
    if (!aud) return;
    aud.playbackRate = settings.musicSpeed;
    if ("preservesPitch" in aud) aud.preservesPitch = settings.preservesPitch;
    if ("webkitPreservesPitch" in aud) aud.webkitPreservesPitch = settings.preservesPitch;
    if ("mozPreservesPitch" in aud) aud.mozPreservesPitch = settings.preservesPitch;
  }, [settings.musicSpeed, settings.preservesPitch]);

  useEffect(() => {
    if (deckARef.current) deckARef.current.volume = muted ? 0 : volume;
    if (deckBRef.current) deckBRef.current.volume = muted ? 0 : volume;
  }, [volume, muted]);

  const openExternalFilesRef = useRef<(items: MediaFile[]) => void>(() => {});
  openExternalFilesRef.current = (items: MediaFile[]) => {
    if (!items || items.length === 0) return;
    // Play directly without adding the file or its parent directory to VMP's library
    const firstVideo = items.find((d) => d.kind === "video");
    if (firstVideo) {
      setMode("video");
      playVideo(firstVideo, 0, true);
      return;
    }
    const firstAudio = items.find((d) => d.kind === "audio");
    if (firstAudio) {
      setMode("music");
      playTrack(firstAudio);
    }
  };

  const openUsbDrive = useCallback(async (drive: RemovableDrive, targetMode?: Mode) => {
    if (targetMode) setMode(targetMode);
    setActiveUsbDrive(drive);
    setUsbNotice(null);
    if (targetMode === "music" || (!targetMode && mode === "music")) {
      setMusicFilter(`USB:${drive.path}`);
    }
    if (IS_BROWSER_PREVIEW) return;
    setUsbScanning(true);
    try {
      const scanned = await invoke<MediaFile[]>("scan_removable_drive", { drivePath: drive.path });
      setUsbMediaFiles(scanned);
    } catch {
      setUsbMediaFiles([]);
    } finally {
      setUsbScanning(false);
    }
  }, [mode]);

  const closeUsbDrive = useCallback(() => {
    setActiveUsbDrive(null);
    setUsbMediaFiles([]);
    if (musicFilter.startsWith("USB:")) setMusicFilter("ALL");
  }, [musicFilter]);

  const refreshRemovableDrives = useCallback(async () => {
    if (IS_BROWSER_PREVIEW) return;
    try {
      const next = await invoke<RemovableDrive[]>("list_removable_drives");
      prevDrivesRef.current = next;
      setRemovableDrives(next);
    } catch { /* ignore */ }
  }, []);

  const handleDrivesUpdateRef = useRef<(next: RemovableDrive[]) => void>(() => {});
  handleDrivesUpdateRef.current = (nextDrives: RemovableDrive[]) => {
    const prev = prevDrivesRef.current;
    const prevPaths = new Set(prev.map((d) => d.path.toLowerCase()));
    const nextPaths = new Set(nextDrives.map((d) => d.path.toLowerCase()));

    const added = nextDrives.find((d) => !prevPaths.has(d.path.toLowerCase()));
    if (added) {
      setUsbNotice(added);
    }

    const removed = prev.filter((d) => !nextPaths.has(d.path.toLowerCase()));
    if (removed.length > 0) {
      const removedPrefixes = removed.map((d) => d.path.toLowerCase());
      if (activeUsbDrive && removedPrefixes.includes(activeUsbDrive.path.toLowerCase())) {
        setActiveUsbDrive(null);
        setUsbMediaFiles([]);
        if (musicFilter.startsWith("USB:")) setMusicFilter("ALL");
      }
      if (usbNotice && removedPrefixes.includes(usbNotice.path.toLowerCase())) {
        setUsbNotice(null);
      }
      if (activeVideo && removedPrefixes.some((p) => activeVideo.path.toLowerCase().startsWith(p))) {
        setActiveVideo(null);
        setVideoMiniplayer(false);
      }
      if (activeTrack && removedPrefixes.some((p) => activeTrack.path.toLowerCase().startsWith(p))) {
        if (audioRef.current) audioRef.current.pause();
        setActiveTrack(null);
        setIsPlaying(false);
      }
    }

    prevDrivesRef.current = nextDrives;
    setRemovableDrives(nextDrives);
  };

  useEffect(() => {
    if (IS_BROWSER_PREVIEW) return;
    let active = true;
    let unlisten: (() => void) | undefined;

    invoke<RemovableDrive[]>("list_removable_drives")
      .then((initial) => {
        if (!active) return;
        prevDrivesRef.current = initial;
        setRemovableDrives(initial);
      })
      .catch(() => {});

    listen<RemovableDrive[]>("removable-drives-changed", (event) => {
      if (active && Array.isArray(event.payload)) {
        handleDrivesUpdateRef.current(event.payload);
      }
    })
      .then((fn) => { unlisten = fn; })
      .catch(() => {});

    return () => {
      active = false;
      if (unlisten) unlisten();
    };
  }, []);

  useEffect(() => {
    if (IS_BROWSER_PREVIEW) return;
    let active = true;
    let unlisten: (() => void) | undefined;

    if (!initialLaunchPromise) {
      initialLaunchPromise = invoke<MediaFile[]>("take_launch_files").catch(() => []);
    }
    initialLaunchPromise.then((items) => {
      if (initialLaunchConsumed) return;
      initialLaunchConsumed = true;
      if (items && items.length > 0) {
        openExternalFilesRef.current(items);
      }
    });

    listen<MediaFile[]>("open-external-files", (event) => {
      if (active && event.payload && event.payload.length > 0) {
        openExternalFilesRef.current(event.payload);
      }
    })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});

    return () => {
      active = false;
      if (unlisten) unlisten();
    };
  }, []);

  useEffect(() => {
    if (!settingsModalOpen) return;
    setAssocFeedback(null);
    if (IS_BROWSER_PREVIEW) {
      setAssocStatus({
        supported: true,
        registered: false,
        exe_path: "Browser Preview",
        video_formats_count: 16,
        audio_formats_count: 8,
      });
      return;
    }
    invoke<FileAssociationStatus>("get_file_association_status")
      .then((status) => setAssocStatus(status))
      .catch(() => {});
  }, [settingsModalOpen]);

  const togglePlayPause = () => {
    const audio = audioRef.current;
    if (!audio || !activeTrack) return;
    applyAudioPipeline(audio, musicAudioConfig);
    if (isPlaying) { cancelActiveTransition(); audio.pause(); setIsPlaying(false); }
    else {
      setVideoPauseSignal((n) => n + 1);
      setActiveMediaKind("music");
      setMusicPopupDismissed(false);
      audio.play().then(() => setIsPlaying(true)).catch(() => {});
    }
  };

  const resolveMusicContext = useCallback(() => {
    const rawPaths =
      playContextPaths.length > 0
        ? playContextPaths
        : visibleSongs.length > 0
        ? visibleSongs.map((s) => s.path)
        : allSongs.map((s) => s.path);
    const validPaths = rawPaths.filter((p) => songByPath.has(p) || fileByPath.has(p));
    const fallbackPaths = validPaths.length > 0 ? validPaths : (visibleSongs.length > 0 ? visibleSongs : allSongs).map((s) => s.path);
    return {
      label: playContextPaths.length > 0 ? playContextLabel : getCurrentMusicSourceLabel(),
      paths: fallbackPaths,
    };
  }, [playContextPaths, playContextLabel, visibleSongs, allSongs, songByPath, fileByPath, getCurrentMusicSourceLabel]);

  const handleToggleShuffle = () => {
    const next = !shuffle;
    setShuffle(next);
    if (next) {
      const ctx = resolveMusicContext();
      if (playContextPaths.length === 0) {
        setPlayContextLabel(ctx.label);
        setPlayContextPaths(ctx.paths);
      }
      setShuffleQueue(buildShuffleCycle(ctx.paths, activeTrack?.path));
    } else {
      setShuffleQueue([]);
    }
  };

  const handleShuffleAllLibrary = () => {
    if (allSongs.length === 0) return;
    const allPaths = allSongs.map((s) => s.path);
    const cycle = buildShuffleCycle(allPaths, activeTrack?.path);
    const firstPath = cycle[0] || allPaths[0];
    const firstTrack = songByPath.get(firstPath);
    if (!firstTrack) return;
    setShuffle(true);
    setPlayContextLabel("All Music & Videos");
    setPlayContextPaths(allPaths);
    playTrack(firstTrack, {
      overrideContext: { label: "All Music & Videos", paths: allPaths },
      overrideShuffleQueue: cycle.slice(1),
    });
  };

  const peekNextAutoTrack = useCallback((): MediaFile | null => {
    if (!activeTrack) return null;
    const priorityQ =
      (activePlaybackQueueId ? queues.find((q) => q.id === activePlaybackQueueId) : null) ||
      selectedQueue ||
      queues.find((q) => q.trackPaths.length > 0) ||
      null;
    if (priorityQ && priorityQ.trackPaths.length > 0) {
      const nextIdx = priorityQ.trackPaths.findIndex((p) => Boolean(songByPath.get(p) || fileByPath.get(p)));
      if (nextIdx >= 0) {
        return (songByPath.get(priorityQ.trackPaths[nextIdx]) || fileByPath.get(priorityQ.trackPaths[nextIdx])) ?? null;
      }
    }
    const { paths } = resolveMusicContext();
    if (paths.length === 0) return null;
    if (shuffle) {
      const pathSet = new Set(paths);
      const remaining = shuffleQueue.filter((p) => pathSet.has(p) && p !== activeTrack.path);
      const candPath = remaining[0];
      if (candPath) return (songByPath.get(candPath) || fileByPath.get(candPath)) ?? null;
      const alt = paths.find((p) => p !== activeTrack.path) ?? paths[0];
      return (songByPath.get(alt) || fileByPath.get(alt)) ?? null;
    }
    const curIdx = paths.findIndex((p) => p === activeTrack.path);
    const nextPath = paths[(curIdx + 1) % paths.length];
    return (songByPath.get(nextPath) || fileByPath.get(nextPath)) ?? null;
  }, [activeTrack, activePlaybackQueueId, queues, selectedQueue, songByPath, fileByPath, resolveMusicContext, shuffle, shuffleQueue]);

  useEffect(() => {
    if (
      !activeTrack ||
      IS_BROWSER_PREVIEW ||
      !settings.autoPlayNextTrack ||
      repeat ||
      sleepMode === "end_of_item" ||
      transitioningRef.current
    ) {
      return;
    }
    const nextTrack = peekNextAutoTrack();
    if (!nextTrack || nextTrack.path === activeTrack.path) return;
    ensureTrackAnalysis(nextTrack);
    if (!isRemoteMediaUrl(nextTrack.path) && !audioMetaMap[nextTrack.path]) {
      invoke<AudioMetadata>("probe_audio_metadata", { path: nextTrack.path })
        .then((meta) => setAudioMetaMap((prev) => ({ ...prev, [nextTrack.path]: meta })))
        .catch(() => {});
    }
    if (preloadedStandbyPathRef.current === nextTrack.path) return;
    const standbyEl = activeDeckRef.current === "A" ? deckBRef.current : deckARef.current;
    if (!standbyEl) return;
    standbyEl.src = toPlayableSrc(nextTrack.path);
    standbyEl.preload = "auto";
    standbyEl.load();
    preloadedStandbyPathRef.current = nextTrack.path;
  }, [activeTrack, settings.autoPlayNextTrack, repeat, sleepMode, peekNextAutoTrack, ensureTrackAnalysis, isRemoteMediaUrl, audioMetaMap, toPlayableSrc]);

  const beginSmoothTrackTransition = useCallback(
    (fadeSec: number) => {
      if (transitioningRef.current || !activeTrack) return;
      const nextTrack = peekNextAutoTrack();
      if (!nextTrack) return;

      const outDeck = activeDeckRef.current;
      const inDeck: "A" | "B" = outDeck === "A" ? "B" : "A";
      const outEl = outDeck === "A" ? deckARef.current : deckBRef.current;
      const inEl = inDeck === "A" ? deckARef.current : deckBRef.current;
      if (!outEl || !inEl) return;

      transitioningRef.current = true;
      preloadedStandbyPathRef.current = "";

      const targetSrc = toPlayableSrc(nextTrack.path);
      if (inEl.src !== targetSrc) {
        inEl.src = targetSrc;
      }

      const nextAnalysis = audioAnalysisMap[nextTrack.path] ?? getCachedAudioAnalysis(nextTrack.path);
      const startOffset =
        settings.musicSilenceTrimming && nextAnalysis && nextAnalysis.leadingSilenceSec > 0.05
          ? nextAnalysis.leadingSilenceSec
          : 0;
      if (startOffset > 0 && (!Number.isFinite(inEl.duration) || startOffset < inEl.duration - 1.5)) {
        try { inEl.currentTime = startOffset; } catch { /* wait metadata */ }
      }

      const nextLoudness = computeLoudnessLinearMultiplier(
        audioMetaMap[nextTrack.path],
        nextAnalysis,
        settings.musicLoudnessNorm
      );
      inEl.volume = muted ? 0 : volume;
      inEl.playbackRate = settings.musicSpeed;
      const pitchIn = inEl as HTMLAudioElement & { preservesPitch?: boolean; webkitPreservesPitch?: boolean; mozPreservesPitch?: boolean };
      if ("preservesPitch" in pitchIn) pitchIn.preservesPitch = settings.preservesPitch;
      if ("webkitPreservesPitch" in pitchIn) pitchIn.webkitPreservesPitch = settings.preservesPitch;
      if ("mozPreservesPitch" in pitchIn) pitchIn.mozPreservesPitch = settings.preservesPitch;

      applyAudioPipeline(inEl, { ...musicAudioConfig, loudnessLinearGain: nextLoudness.multiplier });
      if (fadeSec > 0.05) {
        setMediaFadeGain(inEl, 0.001, 0, 0.001);
      } else {
        cancelMediaFade(inEl, 1);
      }

      const commitQueueAndShuffleState = () => {
        const priorityQ =
          (activePlaybackQueueId ? queues.find((q) => q.id === activePlaybackQueueId) : null) ||
          selectedQueue ||
          queues.find((q) => q.trackPaths.length > 0) ||
          null;
        if (priorityQ && priorityQ.trackPaths.length > 0) {
          const idx = priorityQ.trackPaths.findIndex((p) => p === nextTrack.path);
          if (idx >= 0) {
            setQueues((prev) =>
              prev.map((item) =>
                item.id === priorityQ.id ? { ...item, trackPaths: item.trackPaths.slice(idx + 1) } : item
              )
            );
            setActivePlaybackQueueId(null);
            playTrack(nextTrack, { fromQueue: true, skipSrcReload: true });
            return;
          }
        }
        const { paths } = resolveMusicContext();
        let nextShuffleOverride: string[] | undefined;
        if (shuffle && paths.length > 0) {
          const pathSet = new Set(paths);
          const remaining = shuffleQueue.filter((p) => pathSet.has(p) && p !== activeTrack.path && p !== nextTrack.path);
          nextShuffleOverride = remaining.length > 0 ? remaining : buildShuffleCycle(paths, nextTrack.path);
        }
        playTrack(nextTrack, { fromQueue: true, skipSrcReload: true, overrideShuffleQueue: nextShuffleOverride });
      };

      inEl
        .play()
        .then(() => {
          activeDeckRef.current = inDeck;
          audioRef.current = inEl;
          setActiveDeck(inDeck);
          commitQueueAndShuffleState();
          if (startOffset > 0) {
            trimmedStartAppliedForPathRef.current = nextTrack.path;
          }
          if (fadeSec > 0.05) {
            setMediaFadeGain(inEl, 1, fadeSec, 0.001);
            setMediaFadeGain(outEl, 0, fadeSec, 1);
            if (transitionTimerRef.current) window.clearTimeout(transitionTimerRef.current);
            transitionTimerRef.current = window.setTimeout(() => {
              outEl.pause();
              outEl.currentTime = 0;
              cancelMediaFade(outEl, 1);
              transitioningRef.current = false;
              transitionTimerRef.current = null;
            }, Math.round(fadeSec * 1000) + 60);
          } else {
            outEl.pause();
            outEl.currentTime = 0;
            cancelMediaFade(outEl, 1);
            transitioningRef.current = false;
          }
        })
        .catch(() => {
          transitioningRef.current = false;
        });
    },
    [
      activeTrack,
      peekNextAutoTrack,
      toPlayableSrc,
      audioAnalysisMap,
      settings.musicSilenceTrimming,
      settings.musicLoudnessNorm,
      settings.musicSpeed,
      settings.preservesPitch,
      audioMetaMap,
      muted,
      volume,
      musicAudioConfig,
      activePlaybackQueueId,
      queues,
      selectedQueue,
      resolveMusicContext,
      shuffle,
      shuffleQueue,
    ]
  );

  const playNextTrack = () => {
    // 1. Always play manually queued items ("Next in Queue") first
    const priorityQ =
      (activePlaybackQueueId ? queues.find((q) => q.id === activePlaybackQueueId) : null) ||
      selectedQueue ||
      queues.find((q) => q.trackPaths.length > 0) ||
      null;
    if (priorityQ && priorityQ.trackPaths.length > 0) {
      const nextIdx = priorityQ.trackPaths.findIndex((p) => Boolean(songByPath.get(p) || fileByPath.get(p)));
      if (nextIdx >= 0) {
        const nextTrack = (songByPath.get(priorityQ.trackPaths[nextIdx]) || fileByPath.get(priorityQ.trackPaths[nextIdx]))!;
        setQueues((prev) =>
          prev.map((item) =>
            item.id === priorityQ.id ? { ...item, trackPaths: item.trackPaths.slice(nextIdx + 1) } : item
          )
        );
        setActivePlaybackQueueId(null);
        playTrack(nextTrack, { fromQueue: true });
        return;
      }
    }

    // 2. Otherwise advance through the active playback context (non-repeating shuffle or sequential)
    const { paths } = resolveMusicContext();
    if (paths.length === 0) return;

    if (shuffle) {
      const pathSet = new Set(paths);
      const remaining = shuffleQueue.filter((p) => pathSet.has(p) && p !== activeTrack?.path);
      if (remaining.length > 0) {
        const nextPath = remaining[0];
        const nextTrack = songByPath.get(nextPath) || fileByPath.get(nextPath);
        if (nextTrack) {
          playTrack(nextTrack, { fromQueue: true, overrideShuffleQueue: remaining.slice(1) });
          return;
        }
      }
      // Every track in the pool has been played once -> start a fresh non-repeating cycle
      const freshCycle = buildShuffleCycle(paths, activeTrack?.path);
      const nextPath = freshCycle[0];
      const nextTrack = (nextPath ? songByPath.get(nextPath) || fileByPath.get(nextPath) : null) ?? allSongs[0];
      if (nextTrack) {
        playTrack(nextTrack, { fromQueue: true, overrideShuffleQueue: freshCycle.slice(1) });
      }
      return;
    }

    const curIdx = activeTrack ? paths.findIndex((p) => p === activeTrack.path) : -1;
    const nextPath = paths[(curIdx + 1) % paths.length];
    const nextTrack = songByPath.get(nextPath) || fileByPath.get(nextPath);
    if (nextTrack) playTrack(nextTrack, { fromQueue: true });
  };

  const playPrevTrack = () => {
    const { paths } = resolveMusicContext();
    if (paths.length === 0) return;
    if (audioRef.current && audioRef.current.currentTime > 3) {
      audioRef.current.currentTime = 0;
      return;
    }
    if (shuffle && shuffleHistory.length > 0) {
      const prevPath = shuffleHistory[shuffleHistory.length - 1];
      const prevTrack = songByPath.get(prevPath) || fileByPath.get(prevPath);
      if (prevTrack) {
        setShuffleHistory((prev) => prev.slice(0, -1));
        if (activeTrack) {
          setShuffleQueue((prev) => [activeTrack.path, ...prev.filter((p) => p !== activeTrack.path)]);
        }
        playTrack(prevTrack, { fromQueue: true, preserveShuffleState: true });
        return;
      }
    }
    const curIdx = activeTrack ? paths.findIndex((p) => p === activeTrack.path) : 0;
    const prevPath = paths[(curIdx - 1 + paths.length) % paths.length];
    const prevTrack = songByPath.get(prevPath) || fileByPath.get(prevPath);
    if (prevTrack) playTrack(prevTrack, { fromQueue: true, preserveShuffleState: true });
  };

  const upNextVideos = useMemo(
    () =>
      buildSequentialVideoQueue({
        activeVideo,
        visibleVideos: videos,
        allFiles: files,
        playlists,
        musicFilter,
        hasFolderOrFilterScope: Boolean(currentAppFolder || smartVideoFilter || activeUsbDrive),
        sequentialEnabled: settings.sequentialEpisodeOrder,
      }),
    [activeVideo, videos, files, playlists, musicFilter, currentAppFolder, smartVideoFilter, activeUsbDrive, settings.sequentialEpisodeOrder]
  );

  const activeVideoIndex = activeVideo ? upNextVideos.findIndex((v) => v.path === activeVideo.path) : -1;
  const sequentialNextUpVideo = activeVideoIndex >= 0 && activeVideoIndex + 1 < upNextVideos.length ? upNextVideos[activeVideoIndex + 1] : null;
  const nextUpVideo = manualVideoQueue[0] ?? sequentialNextUpVideo;
  const nextUpEpisode = nextUpVideo ? parseEpisodeKey(nextUpVideo.name) : null;
  const playPrevVideo = () => {
    if (activeVideoIndex > 0) playVideo(upNextVideos[activeVideoIndex - 1]);
  };
  const playNextVideo = () => {
    if (manualVideoQueue.length > 0) {
      const [nextQueued, ...rest] = manualVideoQueue;
      setManualVideoQueue(rest);
      playVideo(nextQueued);
      return;
    }
    if (sequentialNextUpVideo) playVideo(sequentialNextUpVideo);
  };

  const popupsAllowed =
    settings.modeSwitchBehavior === "keep_playing_with_popup" ||
    settings.modeSwitchBehavior === "stop_with_popup";
  const stopOnModeSwitch =
    settings.modeSwitchBehavior === "stop_no_popup" ||
    settings.modeSwitchBehavior === "stop_with_popup";

  const selectModeSwitchBehavior = (nextBehavior: ModeSwitchBehavior) => {
    const allowPop = nextBehavior === "keep_playing_with_popup" || nextBehavior === "stop_with_popup";
    const stopPlay = nextBehavior === "stop_no_popup" || nextBehavior === "stop_with_popup";
    setSettings((prev) => ({
      ...prev,
      modeSwitchBehavior: nextBehavior,
      autoPauseOnModeSwitch: stopPlay,
      showMusicBarInVideoMode: allowPop,
      showVideoPopupInMusicMode: allowPop,
    }));
  };

  const toggleModeSwitchPopups = () => {
    const nextBehavior: ModeSwitchBehavior =
      settings.modeSwitchBehavior === "keep_playing_with_popup"
        ? "keep_playing_no_popup"
        : settings.modeSwitchBehavior === "stop_with_popup"
        ? "stop_no_popup"
        : settings.modeSwitchBehavior === "keep_playing_no_popup"
        ? "keep_playing_with_popup"
        : "stop_with_popup";
    selectModeSwitchBehavior(nextBehavior);
  };

  const switchMode = (newMode: Mode) => {
    if (newMode === mode) return;
    if (stopOnModeSwitch) {
      if (newMode === "music" && activeVideo) setVideoPauseSignal((n) => n + 1);
      else if (newMode === "video" && audioRef.current && isPlaying) {
        cancelActiveTransition();
        audioRef.current.pause();
        setIsPlaying(false);
      }
    }
    if (popupsAllowed) {
      if (newMode === "music") setVideoPopupDismissed(false);
      if (newMode === "video") setMusicPopupDismissed(false);
    }
    setMode(newMode);
  };

  const commandPaletteItems = useMemo<UnifiedPaletteItem[]>(() => {
    const items: UnifiedPaletteItem[] = [];
    const speeds = [0.5, 0.75, 1, 1.25, 1.5, 2];

    items.push(
      {
        id: "act:play_pause",
        kind: "action",
        title: "Play / Pause Active Media",
        subtitle: activeVideo && (mode === "video" || activeMediaKind === "video")
          ? `Video: ${activeVideo.name}`
          : activeTrack
          ? `Track: ${activeTrack.name}`
          : "Toggle playback",
        keywords: "play pause toggle playback transport",
        shortcut: "Space",
        onTrigger: () => {
          if (activeVideo && (mode === "video" || activeMediaKind === "video")) {
            if (videoIsPlaying) videoControlRef.current?.pause();
            else videoControlRef.current?.play();
          } else if (activeTrack) {
            togglePlayPause();
          }
        },
      },
      {
        id: "act:next",
        kind: "action",
        title: "Next Track / Video",
        subtitle: "Skip to the next item in queue or sequence",
        keywords: "next skip forward track episode",
        onTrigger: () => {
          if (mode === "video" && activeVideo) playNextVideo();
          else playNextTrack();
        },
      },
      {
        id: "act:prev",
        kind: "action",
        title: "Previous Track / Video",
        subtitle: "Return to the previous track or episode",
        keywords: "prev previous back skip",
        onTrigger: () => {
          if (mode === "video" && activeVideo) playPrevVideo();
          else playPrevTrack();
        },
      },
      {
        id: "act:pip",
        kind: "action",
        title: compactMiniPlayer ? "Exit Floating Mini-Player (PiP)" : "Toggle Floating Mini-Player (PiP)",
        subtitle: "Always-on-top compact floating window",
        keywords: "pip picture in picture mini player float window top",
        onTrigger: () => { void setCompactMiniPlayerMode(!compactMiniPlayer); },
      },
      {
        id: "act:switch_mode",
        kind: "action",
        title: mode === "video" ? "Switch to Music Mode" : "Switch to Video Mode",
        subtitle: `Currently in ${mode === "video" ? "Video" : "Music"} mode`,
        keywords: "mode video music switch toggle",
        onTrigger: () => switchMode(mode === "video" ? "music" : "video"),
      },
      {
        id: "act:video_mode",
        kind: "action",
        title: "Open Video Library",
        subtitle: "Switch directly to Video mode",
        keywords: "video mode library home",
        onTrigger: () => switchMode("video"),
      },
      {
        id: "act:music_mode",
        kind: "action",
        title: "Open Music Library",
        subtitle: "Switch directly to Music mode",
        keywords: "music mode library audio home",
        onTrigger: () => switchMode("music"),
      },
      {
        id: "act:mute",
        kind: "action",
        title: muted ? "Unmute Audio" : "Mute Audio",
        subtitle: `Current volume: ${Math.round(volume * 100)}%`,
        keywords: "mute unmute sound volume audio",
        shortcut: "M",
        onTrigger: () => {
          if (mode === "video" && activeVideo) videoControlRef.current?.toggleMute();
          else setMuted((m) => !m);
        },
      },
      {
        id: "act:shuffle",
        kind: "action",
        title: shuffle ? "Disable Shuffle" : "Enable Shuffle",
        subtitle: "Toggle non-repeating library shuffle",
        keywords: "shuffle random mix",
        onTrigger: () => setShuffle((s) => !s),
      },
      {
        id: "act:repeat",
        kind: "action",
        title: repeat ? "Disable Repeat" : "Enable Repeat",
        subtitle: "Toggle music repeat loop",
        keywords: "repeat loop",
        onTrigger: () => setRepeat((r) => !r),
      },
      {
        id: "act:theater",
        kind: "action",
        title: theaterMode ? "Exit Theater Mode" : "Toggle Theater Mode",
        subtitle: "Expand or restore video stage width",
        keywords: "theater widescreen video view",
        shortcut: "T",
        onTrigger: () => setTheaterMode((t) => !t),
      },
      {
        id: "act:queue_panel",
        kind: "action",
        title: queuePanelOpen ? "Hide Queue Panel" : "Open Queue Panel",
        subtitle: "View Next in Queue & Upcoming tracks",
        keywords: "queue up next music panel",
        onTrigger: () => {
          switchMode("music");
          toggleQueuePanel();
        },
      },
      {
        id: "act:now_playing",
        kind: "action",
        title: nowPlayingPanelOpen ? "Hide Now Playing Panel" : "Open Now Playing Panel",
        subtitle: "Show cover art, track details, and lyrics panel",
        keywords: "now playing panel cover lyrics",
        onTrigger: () => {
          switchMode("music");
          toggleNowPlayingPanel();
        },
      },
      {
        id: "act:settings",
        kind: "action",
        title: "Open Settings",
        subtitle: "Universal settings & preferences",
        keywords: "settings preferences config options",
        onTrigger: () => {
          setSettingsTab("universal");
          setSettingsModalOpen(true);
        },
      },
      {
        id: "act:keybinds",
        kind: "action",
        title: "Open Controls & Keybinds",
        subtitle: "View or toggle keyboard shortcuts & global hotkeys",
        keywords: "keybinds shortcuts hotkeys controls settings",
        onTrigger: () => {
          setSettingsTab("controls");
          setSettingsModalOpen(true);
        },
      },
      {
        id: "act:theme",
        kind: "action",
        title: "Open Theme & Appearance Settings",
        subtitle: "Customize app colors, presets, and glow",
        keywords: "theme color accent dark preset",
        onTrigger: () => {
          setSettingsTab("theme");
          setSettingsModalOpen(true);
        },
      },
      {
        id: "act:stream_url",
        kind: "action",
        title: "Open Network / Stream URL",
        subtitle: "Play remote HTTP or local network media stream",
        keywords: "stream url network http play",
        shortcut: "Ctrl+N",
        onTrigger: () => {
          setStreamError(null);
          setStreamModalOpen(true);
        },
      },
      {
        id: "act:converter",
        kind: "action",
        title: "Open Media Converter & Audio Extractor",
        subtitle: "Convert video format or rip audio tracks",
        keywords: "convert extract audio mp3 mp4 ffmpeg",
        onTrigger: () => openConverterTool(activeVideo?.path || activeTrack?.path),
      },
      {
        id: "act:find",
        kind: "action",
        title: "Find / Filter in Current View",
        subtitle: "Filter items in active folder or playlist",
        keywords: "find filter search current folder playlist",
        shortcut: "Ctrl+F",
        onTrigger: () => {
          if (mode === "music") {
            setPlaylistSearchOpen(true);
            window.setTimeout(() => playlistSearchInputRef.current?.focus(), 0);
          } else {
            setVideoSearchOpen(true);
            window.setTimeout(() => videoSearchInputRef.current?.focus(), 0);
          }
        },
      },
      {
        id: "act:new_folder_pl",
        kind: "action",
        title: mode === "video" ? "Create New Video Folder" : "Create New Playlist",
        subtitle: "Create a folder or playlist in the active library",
        keywords: "create new folder playlist",
        shortcut: "Ctrl+Shift+N",
        onTrigger: () => {
          if (mode === "video") handleCreateFolderRef.current();
          else createPlaylistRef.current();
        },
      }
    );

    if (activeTrack) {
      items.push({
        id: "act:lyrics",
        kind: "action",
        title: lyricsOpen ? "Close Lyrics View" : "Open Lyrics & Sync Studio",
        subtitle: `Lyrics for ${activeTrack.name}`,
        keywords: "lyrics lrc sync studio",
        onTrigger: () => {
          switchMode("music");
          if (lyricsOpen) setLyricsOpen(false);
          else openLyricsStudio(false);
        },
      });
    }

    for (const sp of speeds) {
      items.push({
        id: `act:speed:${sp}`,
        kind: "action",
        title: `Set Playback Speed: ${sp === 1 ? "1.0x (Normal)" : `${sp}x`}`,
        subtitle: "Applies to both Video and Music playback speed",
        keywords: `speed rate playback ${sp}x tempo`,
        onTrigger: () => {
          updateSetting("defaultVideoSpeed", sp);
          updateSetting("musicSpeed", sp);
          if (audioRef.current) audioRef.current.playbackRate = sp;
        },
      });
    }

    const walkAppFolders = (list: AppFolder[], ancestorIds: string[], ancestorNames: string[]) => {
      for (const fld of list) {
        const pathIds = [...ancestorIds, fld.id];
        const pathNames = [...ancestorNames, fld.name];
        const folderVideos = collectAppFolderVideos(fld);
        items.push({
          id: `fld:${fld.id}`,
          kind: "folder",
          title: fld.name,
          subtitle: `Video Folder • ${pathNames.join(" / ")} • ${fld.videos.length} videos`,
          keywords: (itemTags[fld.id] || []).join(" "),
          tags: itemTags[fld.id] || [],
          onTrigger: () => {
            setMode("video");
            setActiveVideo(null);
            setVideoMiniplayer(false);
            navigateVideoFolder(pathIds);
          },
          onQueue: folderVideos.length > 0
            ? () => enqueueViaMiddleClick(folderVideos, fld.name, "video")
            : undefined,
        });
        if (fld.subfolders.length > 0) {
          walkAppFolders(fld.subfolders, pathIds, pathNames);
        }
      }
    };
    walkAppFolders(appFolders, [], []);

    for (const folder of musicFolders) {
      const display = musicFolderAliases[folder] || folder;
      const folderItems = allSongs.filter((s) => s.folder === folder);
      items.push({
        id: `mfld:${folder}`,
        kind: "folder",
        title: display,
        subtitle: `Music Folder • ${folderItems.length} tracks`,
        keywords: `${folder} ${(itemTags[`musicFolder:${folder}`] || []).join(" ")}`,
        tags: itemTags[`musicFolder:${folder}`] || [],
        onTrigger: () => {
          setMode("music");
          closeUsbDrive();
          setMusicFilter(folder);
        },
        onQueue: folderItems.length > 0
          ? () => enqueueViaMiddleClick(folderItems, display, "music")
          : undefined,
      });
    }

    for (const pl of playlists) {
      const plTracks = pl.trackPaths
        .map((p) => fileByPath.get(p))
        .filter((x): x is MediaFile => Boolean(x));
      items.push({
        id: `pl:${pl.id}`,
        kind: "playlist",
        title: pl.name,
        subtitle: `Playlist • ${pl.trackPaths.length} track${pl.trackPaths.length === 1 ? "" : "s"}`,
        keywords: (itemTags[pl.id] || []).join(" "),
        tags: itemTags[pl.id] || [],
        onTrigger: () => {
          setMode("music");
          closeUsbDrive();
          setMusicFilter(`PL:${pl.id}`);
        },
        onQueue: plTracks.length > 0
          ? () => enqueueViaMiddleClick(plTracks, pl.name, "music")
          : undefined,
      });
    }

    for (const f of files) {
      const meta = audioMetaMap[f.path];
      const fTagsList = itemTags[f.path] || [];
      const tags = fTagsList.join(" ");
      if (f.kind === "video") {
        items.push({
          id: `media:v:${f.path}`,
          kind: "video",
          title: f.name,
          subtitle: `${f.folder} • ${f.ext} • ${f.size_mb} MB`,
          keywords: `${tags} ${f.folder} ${f.ext}`,
          tags: fTagsList,
          badge: f.ext,
          onTrigger: () => {
            setMode("video");
            playVideo(f);
          },
          onQueue: () => enqueueViaMiddleClick([f], undefined, mode),
        });
      } else {
        const artistAlbum = [meta?.artist, meta?.album].filter(Boolean).join(" • ");
        items.push({
          id: `media:a:${f.path}`,
          kind: "song",
          title: f.name,
          subtitle: artistAlbum ? `${artistAlbum} • ${f.ext}` : `${musicFolderAliases[f.folder] || f.folder} • ${f.ext} • ${f.size_mb} MB`,
          keywords: `${tags} ${meta?.artist || ""} ${meta?.album || ""} ${meta?.title || ""} ${f.folder}`,
          tags: fTagsList,
          badge: f.ext,
          onTrigger: () => {
            setMode("music");
            playTrack(f);
          },
          onQueue: () => enqueueViaMiddleClick([f], undefined, "music"),
        });
      }
    }

    return items;
  }, [
    activeVideo, activeTrack, activeMediaKind, mode, videoIsPlaying, compactMiniPlayer,
    muted, volume, shuffle, repeat, theaterMode, queuePanelOpen, nowPlayingPanelOpen, lyricsOpen,
    appFolders, musicFolders, musicFolderAliases, allSongs, playlists, files, fileByPath,
    audioMetaMap, itemTags, enqueueViaMiddleClick, collectAppFolderVideos,
  ]);

  const { visible: unifiedSearchResults, totalMatches: unifiedSearchTotal } = useMemo(() => {
    const q = search.trim().toLowerCase();
    const tokens = q.split(/\s+/).filter(Boolean);
    const matchesCat = (it: UnifiedPaletteItem) => {
      if (searchCategoryFilter === "all") return true;
      if (searchCategoryFilter === "action") return it.kind === "action";
      if (searchCategoryFilter === "video") return it.kind === "video";
      if (searchCategoryFilter === "audio") return it.kind === "song";
      if (searchCategoryFilter === "folder") return it.kind === "folder";
      if (searchCategoryFilter === "playlist") return it.kind === "playlist";
      return true;
    };
    const scoped = commandPaletteItems.filter((it) => {
      if (!matchesCat(it)) return false;
      if (searchTagFilter) {
        return Boolean(it.tags?.includes(searchTagFilter));
      }
      return true;
    });
    if (tokens.length === 0) {
      return { visible: scoped.slice(0, 40), totalMatches: scoped.length };
    }
    const scored: { item: UnifiedPaletteItem; score: number }[] = [];
    for (const item of scoped) {
      const titleLow = item.title.toLowerCase();
      const hay = `${titleLow} ${item.subtitle.toLowerCase()} ${(item.keywords || "").toLowerCase()} ${item.kind}`;
      if (!tokens.every((t) => hay.includes(t))) continue;
      let score = 1;
      if (titleLow.startsWith(q)) score = 40;
      else if (titleLow.includes(q)) score = 25;
      else if (tokens.every((t) => titleLow.includes(t))) score = 15;
      if (item.kind === "action") score += 2;
      scored.push({ item, score });
    }
    scored.sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title));
    return {
      visible: scored.slice(0, 50).map((s) => s.item),
      totalMatches: scored.length,
    };
  }, [commandPaletteItems, search, searchCategoryFilter, searchTagFilter]);

  useEffect(() => {
    setTopSearchActiveIdx(0);
  }, [search, searchCategoryFilter, searchTagFilter, topSearchOpen]);

  useEffect(() => {
    if (!topSearchOpen && !search.trim()) return;
    const container = topSearchListRef.current;
    if (!container) return;
    const row = container.querySelector<HTMLElement>(`[data-topsearch-idx="${topSearchActiveIdx}"]`);
    row?.scrollIntoView({ block: "nearest" });
  }, [topSearchActiveIdx, topSearchOpen, search, unifiedSearchResults]);

  // Auto-stop music if user hits Play on video inside Video Mode
  const handlePlayingStateChange = useCallback((vPlaying: boolean) => {
    setVideoIsPlaying(vPlaying);
    if (vPlaying) {
      setActiveMediaKind("video");
      if (audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
        setIsPlaying(false);
      }
    }
  }, []);

  const handleVideoPositionSync = useCallback((position: number, duration: number, playbackRate: number) => {
    videoProgressRef.current = duration > 0 ? position / duration : 0;
    setVideoPosState({ position, duration, playbackRate });
    if (activeVideo) {
      activeVideoLivePosRef.current = { path: activeVideo.path, position, duration };
      saveResumePosition(activeVideo.path, position, duration, true);
    }
  }, [activeVideo, saveResumePosition]);

  const smtcKind: "video" | "music" | null =
    activeMediaKind === "video" && activeVideo
      ? "video"
      : activeMediaKind === "music" && activeTrack
      ? "music"
      : activeVideo
      ? "video"
      : activeTrack
      ? "music"
      : null;

  const getCoverSrc = useCallback((coverPath?: string | null, trackPath?: string) => {
    if (!coverPath) return null;
    const base = convertFileSrc(coverPath);
    const ver = trackPath ? coverBustMap[trackPath] : undefined;
    return ver ? `${base}${base.includes("?") ? "&" : "?"}v=${ver}` : base;
  }, [coverBustMap]);

  const activeTrackMeta = activeTrack ? audioMetaMap[activeTrack.path] : undefined;
  const smtcMusicArtwork = activeTrack
    ? activeTrackMeta?.cover_path
      ? getCoverSrc(activeTrackMeta.cover_path, activeTrack.path)
      : activeTrack.kind === "video"
      ? thumbnails[activeTrack.path] || null
      : null
    : null;

  useEffect(() => {
    let cancelled = false;
    if (!settings.musicAmbientGlow || !smtcMusicArtwork) {
      setCoverColors(null);
      return;
    }
    extractDominantCoverColors(smtcMusicArtwork).then((extracted) => {
      if (!cancelled) setCoverColors(extracted);
    });
    return () => {
      cancelled = true;
    };
  }, [smtcMusicArtwork, settings.musicAmbientGlow]);

  const toggleTrackSelection = (path: string, e?: React.MouseEvent) => {
    if (e?.shiftKey && lastSelectedMusicPathRef.current) {
      const visiblePaths = visibleSongs.map((s) => s.path);
      const a = visiblePaths.indexOf(lastSelectedMusicPathRef.current);
      const b = visiblePaths.indexOf(path);
      if (a !== -1 && b !== -1) {
        const [lo, hi] = a <= b ? [a, b] : [b, a];
        const range = visiblePaths.slice(lo, hi + 1);
        setSelectedTrackPaths((prev) => Array.from(new Set([...prev, ...range])));
        setMultiSelectMode(true);
        lastSelectedMusicPathRef.current = path;
        return;
      }
    }
    lastSelectedMusicPathRef.current = path;
    setSelectedTrackPaths((prev) => (prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path]));
  };

  const openMetadataEditor = async (tracksInput: MediaFile[]) => {
    const localTracks = tracksInput.filter((t) => !isRemoteMediaUrl(t.path));
    if (localTracks.length === 0) {
      alert("Only local files can have their ID3 tags and cover art edited.");
      return;
    }
    const isSingle = localTracks.length === 1;
    setMetaEditorModal({
      tracks: localTracks,
      loading: !IS_BROWSER_PREVIEW,
      saving: false,
      error: null,
      successMsg: null,
      applyTitle: isSingle,
      title: "",
      applyArtist: isSingle,
      artist: "",
      applyAlbum: isSingle,
      album: "",
      applyAlbumArtist: isSingle,
      albumArtist: "",
      applyGenre: isSingle,
      genre: "",
      applyYear: isSingle,
      year: "",
      applyTrackNumber: isSingle,
      trackNumber: "",
      applyComment: isSingle,
      comment: "",
      coverAction: "keep",
      coverImagePath: null,
      previewCoverUrl: null,
      mixedFields: {},
    });

    if (IS_BROWSER_PREVIEW) {
      setMetaEditorModal((prev) =>
        prev
          ? {
              ...prev,
              loading: false,
              title: isSingle ? localTracks[0].name : "",
            }
          : null
      );
      return;
    }

    const metaList: AudioMetadata[] = [];
    const sample = localTracks.slice(0, 15);
    for (const tr of sample) {
      if (audioMetaMap[tr.path]) {
        metaList.push(audioMetaMap[tr.path]);
      } else {
        try {
          const m = await invoke<AudioMetadata>("probe_audio_metadata", { path: tr.path });
          setAudioMetaMap((prev) => ({ ...prev, [tr.path]: m }));
          metaList.push(m);
        } catch {
          metaList.push({ title: null, artist: null, album: null, cover_path: null });
        }
      }
    }

    const resolveCommon = (getter: (m: AudioMetadata) => string | null | undefined) => {
      const vals = metaList.map((m) => (getter(m) || "").trim());
      const first = vals[0] ?? "";
      const allSame = vals.every((v) => v === first);
      return { value: allSame ? first : "", mixed: !allSame };
    };

    const tRes = resolveCommon((m) => m.title);
    const aRes = resolveCommon((m) => m.artist);
    const alRes = resolveCommon((m) => m.album);
    const aaRes = resolveCommon((m) => m.album_artist);
    const gRes = resolveCommon((m) => m.genre);
    const yRes = resolveCommon((m) => m.year);
    const trkRes = resolveCommon((m) => m.track_number);
    const cRes = resolveCommon((m) => m.comment);
    const firstCover = metaList.find((m) => Boolean(m.cover_path))?.cover_path || null;
    const firstCoverTrack = sample[metaList.findIndex((m) => Boolean(m.cover_path))]?.path;

    setMetaEditorModal((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        loading: false,
        title: isSingle ? tRes.value || localTracks[0].name : tRes.value,
        applyTitle: isSingle,
        artist: aRes.value,
        applyArtist: isSingle || !aRes.mixed,
        album: alRes.value,
        applyAlbum: isSingle || !alRes.mixed,
        albumArtist: aaRes.value,
        applyAlbumArtist: isSingle || !aaRes.mixed,
        genre: gRes.value,
        applyGenre: isSingle || !gRes.mixed,
        year: yRes.value,
        applyYear: isSingle || !yRes.mixed,
        trackNumber: trkRes.value,
        applyTrackNumber: isSingle,
        comment: cRes.value,
        applyComment: isSingle || !cRes.mixed,
        previewCoverUrl: getCoverSrc(firstCover, firstCoverTrack),
        mixedFields: {
          title: tRes.mixed,
          artist: aRes.mixed,
          album: alRes.mixed,
          albumArtist: aaRes.mixed,
          genre: gRes.mixed,
          year: yRes.mixed,
          trackNumber: trkRes.mixed,
          comment: cRes.mixed,
        },
      };
    });
  };

  const handleChooseEditorCover = async () => {
    if (IS_BROWSER_PREVIEW) return;
    const picked = await open({
      multiple: false,
      filters: [{ name: "Cover Art Images", extensions: ["jpg", "jpeg", "png", "webp", "bmp"] }],
    });
    if (!picked || Array.isArray(picked)) return;
    setMetaEditorModal((prev) =>
      prev
        ? {
            ...prev,
            coverAction: "set",
            coverImagePath: picked,
            previewCoverUrl: convertFileSrc(picked),
            error: null,
          }
        : null
    );
  };

  const handleSaveMetadataEditor = async () => {
    if (!metaEditorModal) return;
    if (IS_BROWSER_PREVIEW) {
      setMetaEditorModal((prev) => (prev ? { ...prev, successMsg: "Tags saved (preview mode)." } : null));
      return;
    }

    const targetPaths = metaEditorModal.tracks.map((t) => t.path);
    const activeIsTarget = Boolean(activeTrack && targetPaths.includes(activeTrack.path));
    const aud = audioRef.current;
    let resumeAfter: { srcPath: string; pos: number; wasPlaying: boolean } | null = null;
    if (activeIsTarget && aud && activeTrack) {
      resumeAfter = {
        srcPath: activeTrack.path,
        pos: aud.currentTime || 0,
        wasPlaying: !aud.paused,
      };
      aud.pause();
      aud.removeAttribute("src");
      aud.load();
    }

    setMetaEditorModal((prev) => (prev ? { ...prev, saving: true, error: null, successMsg: null } : null));
    try {
      const res = await invoke<{
        updated: { path: string; metadata: AudioMetadata }[];
        failed: string[];
        warnings: string[];
      }>("update_audio_metadata", {
        req: {
          paths: targetPaths,
          apply_title: metaEditorModal.applyTitle,
          title: metaEditorModal.title,
          apply_artist: metaEditorModal.applyArtist,
          artist: metaEditorModal.artist,
          apply_album: metaEditorModal.applyAlbum,
          album: metaEditorModal.album,
          apply_album_artist: metaEditorModal.applyAlbumArtist,
          album_artist: metaEditorModal.albumArtist,
          apply_genre: metaEditorModal.applyGenre,
          genre: metaEditorModal.genre,
          apply_year: metaEditorModal.applyYear,
          year: metaEditorModal.year,
          apply_track_number: metaEditorModal.applyTrackNumber,
          track_number: metaEditorModal.trackNumber,
          apply_comment: metaEditorModal.applyComment,
          comment: metaEditorModal.comment,
          cover_action: metaEditorModal.coverAction,
          cover_image_path: metaEditorModal.coverImagePath,
          custom_ffmpeg_path: customFfmpegPath || null,
        },
      });

      const nowTs = Date.now();
      setAudioMetaMap((prev) => {
        const next = { ...prev };
        for (const item of res.updated) {
          if (next[item.path]?.cover_path) {
            clearCoverColorCacheForUrl(convertFileSrc(next[item.path].cover_path!));
          }
          next[item.path] = item.metadata;
        }
        return next;
      });
      setCoverBustMap((prev) => {
        const next = { ...prev };
        for (const item of res.updated) next[item.path] = nowTs;
        return next;
      });

      if (resumeAfter && aud) {
        pendingAudioResumeRef.current = resumeAfter.pos;
        aud.src = toPlayableSrc(resumeAfter.srcPath);
        aud.load();
        if (resumeAfter.wasPlaying) aud.play().catch(() => {});
      }

      const msgParts = [`Updated ${res.updated.length}/${targetPaths.length} track${targetPaths.length === 1 ? "" : "s"}.`];
      if (res.warnings.length > 0) msgParts.push(res.warnings[0]);
      setMetaEditorModal((prev) =>
        prev
          ? {
              ...prev,
              saving: false,
              coverAction: "keep",
              coverImagePath: null,
              error: res.failed.length > 0 ? res.failed.join(" | ") : null,
              successMsg: res.updated.length > 0 ? msgParts.join(" ") : null,
            }
          : null
      );
    } catch (err) {
      if (resumeAfter && aud) {
        pendingAudioResumeRef.current = resumeAfter.pos;
        aud.src = toPlayableSrc(resumeAfter.srcPath);
        aud.load();
        if (resumeAfter.wasPlaying) aud.play().catch(() => {});
      }
      setMetaEditorModal((prev) => (prev ? { ...prev, saving: false, error: String(err) } : null));
    }
  };
  const canNavigateMusic = visibleSongs.length > 0 || allSongs.length > 0 || activePlaybackQueueId !== null;
  const canPrevVideo = activeVideoIndex > 0;
  const canNextVideo = Boolean(nextUpVideo);
  const musicSyncPosition = useMemo(
    () => audioRef.current?.currentTime ?? currentTime,
    // Sync position to SMTC on track/state/seek/metadata transitions rather than every frame
    [musicPosSyncTick, isPlaying, duration, activeTrack?.path]
  );

  const pushTaskbarMediaState = useCallback(
    (
      playbackState: "playing" | "paused" | "none",
      progress: number,
      hasMedia: boolean,
      canPrev: boolean,
      canNext: boolean
    ) => {
      if (IS_BROWSER_PREVIEW) return;
      if (!settings.taskbarIntegration) {
        if (lastTaskbarKeyRef.current !== "disabled") {
          lastTaskbarKeyRef.current = "disabled";
          invoke("update_taskbar_media_state", {
            state: {
              playback_state: "none",
              progress: 0,
              has_media: false,
              can_prev: false,
              can_next: false,
            },
          }).catch(() => {});
        }
        return;
      }
      const clamped = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
      const permille = Math.round(clamped * 1000);
      const key = `${playbackState}|${hasMedia}|${canPrev}|${canNext}|${permille}`;
      if (lastTaskbarKeyRef.current === key) return;
      lastTaskbarKeyRef.current = key;
      invoke("update_taskbar_media_state", {
        state: {
          playback_state: playbackState,
          progress: permille / 1000,
          has_media: hasMedia,
          can_prev: canPrev,
          can_next: canNext,
        },
      }).catch(() => {});
    },
    [settings.taskbarIntegration]
  );

  useEffect(() => {
    if (!settings.taskbarIntegration) {
      pushTaskbarMediaState("none", 0, false, false, false);
    }
  }, [settings.taskbarIntegration, pushTaskbarMediaState]);

  const handleVideoProgressTick = useCallback(
    (pos: number, dur: number) => {
      const ratio = dur > 0 ? pos / dur : 0;
      videoProgressRef.current = ratio;
      if (activeVideo) {
        activeVideoLivePosRef.current = { path: activeVideo.path, position: pos, duration: dur };
        saveResumePosition(activeVideo.path, pos, dur, false);
      }
      if (smtcKind === "video") {
        pushTaskbarMediaState(
          videoIsPlaying ? "playing" : "paused",
          ratio,
          true,
          canPrevVideo,
          canNextVideo
        );
      }
    },
    [activeVideo, saveResumePosition, smtcKind, videoIsPlaying, canPrevVideo, canNextVideo, pushTaskbarMediaState]
  );

  useEffect(() => {
    const flushResumeOnUnload = () => {
      try {
        const currentMap: Record<string, ResumeEntry> = JSON.parse(
          localStorage.getItem("vmp_resume_positions") || "{}"
        );
        const now = Date.now();
        const vid = activeVideoLivePosRef.current;
        if (vid && vid.duration >= 10 && vid.position >= 3 && vid.position < vid.duration - 3) {
          currentMap[vid.path] = { position: vid.position, duration: vid.duration, updatedAt: now };
        }
        const aud = audioRef.current;
        if (activeTrack && aud && Number.isFinite(aud.duration) && aud.duration >= 10 && aud.currentTime >= 3 && aud.currentTime < aud.duration - 3) {
          currentMap[activeTrack.path] = { position: aud.currentTime, duration: aud.duration, updatedAt: now };
        }
        localStorage.setItem("vmp_resume_positions", JSON.stringify(currentMap));
      } catch { /* ignore */ }
    };
    window.addEventListener("beforeunload", flushResumeOnUnload);
    return () => window.removeEventListener("beforeunload", flushResumeOnUnload);
  }, [activeTrack]);

  useEffect(() => {
    if (smtcKind === "video") {
      pushTaskbarMediaState(
        videoIsPlaying ? "playing" : "paused",
        videoProgressRef.current,
        true,
        canPrevVideo,
        canNextVideo
      );
    } else if (smtcKind === "music") {
      pushTaskbarMediaState(
        isPlaying ? "playing" : "paused",
        duration > 0 ? currentTime / duration : 0,
        true,
        canNavigateMusic,
        canNavigateMusic
      );
    } else {
      pushTaskbarMediaState("none", 0, false, false, false);
    }
  }, [
    smtcKind,
    videoIsPlaying,
    isPlaying,
    canPrevVideo,
    canNextVideo,
    canNavigateMusic,
    currentTime,
    duration,
    pushTaskbarMediaState,
  ]);

  const taskbarActionRef = useRef<(action: "prev" | "play-pause" | "next") => void>(() => {});
  taskbarActionRef.current = (action) => {
    if (action === "play-pause") {
      if (smtcKind === "video") {
        if (videoIsPlaying) {
          videoControlRef.current?.pause();
        } else {
          if (audioRef.current && !audioRef.current.paused) {
            audioRef.current.pause();
            setIsPlaying(false);
          }
          setActiveMediaKind("video");
          videoControlRef.current?.play();
        }
      } else if (smtcKind === "music") {
        togglePlayPause();
      }
    } else if (action === "prev") {
      if (smtcKind === "video" && canPrevVideo) playPrevVideo();
      else if (smtcKind === "music") playPrevTrack();
    } else if (action === "next") {
      if (smtcKind === "video" && canNextVideo) playNextVideo();
      else if (smtcKind === "music") playNextTrack();
    }
  };

  useEffect(() => {
    if (IS_BROWSER_PREVIEW) return;
    invoke("set_tray_behavior", {
      minimizeToTray: settings.minimizeToTray,
      closeToTray: settings.closeToTray,
    }).catch(() => {});
  }, [settings.minimizeToTray, settings.closeToTray]);

  const keepDisplayAwake = Boolean(activeVideo && videoIsPlaying && settings.preventDisplaySleep);
  useEffect(() => {
    if (IS_BROWSER_PREVIEW) return;
    invoke("set_display_keep_awake", { keepAwake: keepDisplayAwake }).catch(() => {});
  }, [keepDisplayAwake]);

  useEffect(() => {
    if (IS_BROWSER_PREVIEW) return;
    let active = true;
    let unlisten: (() => void) | undefined;
    listen<"prev" | "play-pause" | "next">("taskbar-media-action", (event) => {
      if (active) taskbarActionRef.current(event.payload);
    })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});
    return () => {
      active = false;
      if (unlisten) unlisten();
    };
  }, []);

  const globalHotkeyActionRef = useRef<(action: GlobalHotkeyAction) => void>(() => {});
  globalHotkeyActionRef.current = (action) => {
    if (action === "playPause") {
      taskbarActionRef.current("play-pause");
    } else if (action === "next") {
      taskbarActionRef.current("next");
    } else if (action === "prev") {
      taskbarActionRef.current("prev");
    } else if (action === "mute") {
      if (smtcKind === "video") {
        videoControlRef.current?.toggleMute();
      } else {
        setMuted((m) => !m);
      }
    } else if (action === "miniplayer") {
      setCompactMiniPlayerMode(!compactMiniPlayer);
    }
  };

  useEffect(() => {
    if (IS_BROWSER_PREVIEW) return;
    let active = true;
    let unlisten: (() => void) | undefined;
    listen<GlobalHotkeyAction>("global-hotkey-action", (event) => {
      if (active) globalHotkeyActionRef.current(event.payload);
    })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});
    return () => {
      active = false;
      if (unlisten) unlisten();
    };
  }, []);

  useEffect(() => {
    if (IS_BROWSER_PREVIEW) return;
    const bindings = GLOBAL_HOTKEY_META.map((m) => ({
      action: m.action,
      shortcut: settings.globalHotkeys[m.action] || "",
    }));
    // Temporarily unregister while recording a new combo so existing bindings don't intercept key capture
    invoke<HotkeyRegistrationStatus[]>("set_global_hotkeys", {
      enabled: settings.globalHotkeysEnabled && recordingHotkey === null,
      bindings,
    })
      .then((list) => {
        const next: Record<string, HotkeyRegistrationStatus> = {};
        list.forEach((item) => { next[item.action] = item; });
        setHotkeyStatuses(next);
      })
      .catch(() => {});
  }, [settings.globalHotkeysEnabled, settings.globalHotkeys, recordingHotkey]);

  useMediaSession({
    active: smtcKind !== null,
    title:
      smtcKind === "video"
        ? activeVideo?.name || ""
        : activeTrackMeta?.title || activeTrack?.name || "",
    artist:
      smtcKind === "video"
        ? activeVideo?.folder && activeVideo.folder !== "Local"
          ? activeVideo.folder
          : "VMP - Viper Media Player"
        : activeTrackMeta?.artist ||
          (activeTrack ? musicFolderAliases[activeTrack.folder] || activeTrack.folder : ""),
    album:
      smtcKind === "video"
        ? "VMP Video"
        : activeTrackMeta?.album || "VMP Music",
    artworkUrl: smtcKind === "video" ? (activeVideo ? thumbnails[activeVideo.path] || null : null) : smtcMusicArtwork,
    playbackState:
      smtcKind === "video"
        ? videoIsPlaying
          ? "playing"
          : "paused"
        : smtcKind === "music"
        ? isPlaying
          ? "playing"
          : "paused"
        : "none",
    duration: smtcKind === "video" ? videoPosState.duration || videoMeta.duration : duration,
    position: smtcKind === "video" ? videoPosState.position : musicSyncPosition,
    playbackRate: smtcKind === "video" ? videoPosState.playbackRate : settings.musicSpeed,
    seekStepSeconds: settings.seekStepSeconds,
    canGoPrev: smtcKind === "video" ? activeVideoIndex > 0 : canNavigateMusic,
    canGoNext:
      smtcKind === "video"
        ? Boolean(nextUpVideo)
        : canNavigateMusic,
    onPlay: () => {
      if (smtcKind === "video") {
        if (audioRef.current && !audioRef.current.paused) {
          audioRef.current.pause();
          setIsPlaying(false);
        }
        setActiveMediaKind("video");
        videoControlRef.current?.play();
      } else if (smtcKind === "music" && audioRef.current && activeTrack) {
        setVideoPauseSignal((n) => n + 1);
        setActiveMediaKind("music");
        applyAudioPipeline(audioRef.current, musicAudioConfig);
        audioRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
      }
    },
    onPause: () => {
      if (smtcKind === "video") {
        videoControlRef.current?.pause();
      } else if (smtcKind === "music" && audioRef.current) {
        audioRef.current.pause();
        setIsPlaying(false);
      }
    },
    onStop: () => {
      if (smtcKind === "video") {
        videoControlRef.current?.stop();
      } else if (smtcKind === "music") {
        if (audioRef.current) {
          audioRef.current.pause();
          audioRef.current.currentTime = 0;
        }
        setCurrentTime(0);
        setIsPlaying(false);
        setMusicPosSyncTick((n) => n + 1);
      }
    },
    onPrev: () => {
      if (smtcKind === "video") playPrevVideo();
      else if (smtcKind === "music") playPrevTrack();
    },
    onNext: () => {
      if (smtcKind === "video") playNextVideo();
      else if (smtcKind === "music") playNextTrack();
    },
    onSeekTo: (time) => {
      if (smtcKind === "video") {
        videoControlRef.current?.seekTo(time);
      } else if (smtcKind === "music" && audioRef.current) {
        const dur = audioRef.current.duration || time;
        const clamped = Math.max(0, Math.min(dur, time));
        audioRef.current.currentTime = clamped;
        setCurrentTime(clamped);
        setMusicPosSyncTick((n) => n + 1);
      }
    },
    onSeekBy: (delta) => {
      if (smtcKind === "video") {
        videoControlRef.current?.seekBy(delta);
      } else if (smtcKind === "music" && audioRef.current) {
        const dur = audioRef.current.duration || 0;
        const next = Math.max(0, Math.min(dur, audioRef.current.currentTime + delta));
        audioRef.current.currentTime = next;
        setCurrentTime(next);
        setMusicPosSyncTick((n) => n + 1);
      }
    },
  });

  const compactShowsVideo = Boolean(
    compactMiniPlayer &&
      activeVideo &&
      (activeMediaKind === "video" || mode === "video" || !activeTrack)
  );
  const compactShowsMusic = Boolean(compactMiniPlayer && !compactShowsVideo);

  const showFullWatchPage = !compactMiniPlayer && mode === "video" && activeVideo && !videoMiniplayer;

  // Mode-switch popups: appear on switch (even after closing & re-switching), stay open when paused inside popup
  const showMiniplayer = Boolean(
    !compactMiniPlayer &&
      activeVideo &&
      !videoPopupDismissed &&
      ((mode === "video" && videoMiniplayer) ||
        (mode === "music" && popupsAllowed && !isPlaying && activeMediaKind === "video"))
  );
  const showFloatingMusicPopup = Boolean(
    !compactMiniPlayer &&
      activeTrack &&
      mode === "video" &&
      popupsAllowed &&
      !musicPopupDismissed &&
      !videoIsPlaying &&
      activeMediaKind === "music"
  );
  const showBottomMusicBar = Boolean(!compactMiniPlayer && activeTrack && mode === "music");
  const currentPlaylistObj = musicFilter.startsWith("PL:") ? playlists.find((p) => p.id === musicFilter.slice(3)) : null;

  return (
    <div className={`app-shell mode-${mode} ${compactMiniPlayer ? "compact-mini-shell" : ""}`}>
      {isDragging && (
        <div className="drop-overlay">
          <div className="drop-box">
            <Upload size={48} />
            <h2>Drop Video or Audio Files Here</h2>
            <p>Supports MKV, MP4, AVI, MOV, HEVC, WebM, MP3, FLAC & more</p>
          </div>
        </div>
      )}

      {!compactMiniPlayer && (
      <header className="topbar" onContextMenu={(e) => openWorkspaceContextMenu(e, "topbar")}>
        <div className="topbar-left">
          <div className="brand" title="VMP - Viper Media Player" onClick={() => { if (activeVideo && videoIsPlaying) setVideoMiniplayer(true); else setActiveVideo(null); setCurrentFolderPath([]); }}>
            <img src="/VMP_LOGO.png" alt="VMP Logo" className={`brand-logo ${mode}`} />
            <span>VMP</span>
          </div>
        </div>

        <div className="topbar-center">
          <div className="search-box" ref={topSearchBoxRef}>
            <Search size={16} className="search-icon" />
            <input
              ref={topSearchInputRef}
              type="text"
              placeholder="[Ctrl+K] Search video & music..."
              value={search}
              onFocus={() => setTopSearchOpen(true)}
              onChange={(e) => {
                setSearch(e.target.value);
                setTopSearchOpen(true);
              }}
              onKeyDown={(e) => {
                const cats: SearchCategoryFilter[] = ["all", "action", "video", "audio", "folder", "playlist"];
                if (e.key === "Escape") {
                  e.preventDefault();
                  if (search) {
                    setSearch("");
                  } else {
                    setTopSearchOpen(false);
                    topSearchInputRef.current?.blur();
                  }
                  return;
                }
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setTopSearchOpen(true);
                  if (unifiedSearchResults.length > 0) {
                    setTopSearchActiveIdx((prev) => (prev + 1) % unifiedSearchResults.length);
                  }
                  return;
                }
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setTopSearchOpen(true);
                  if (unifiedSearchResults.length > 0) {
                    setTopSearchActiveIdx((prev) => (prev - 1 + unifiedSearchResults.length) % unifiedSearchResults.length);
                  }
                  return;
                }
                if (e.key === "Tab") {
                  e.preventDefault();
                  const curIdx = cats.indexOf(searchCategoryFilter);
                  const nextIdx = (curIdx + (e.shiftKey ? -1 : 1) + cats.length) % cats.length;
                  setSearchCategoryFilter(cats[nextIdx]);
                  return;
                }
                if (e.key === "Enter") {
                  const picked = unifiedSearchResults[topSearchActiveIdx];
                  if (!picked) return;
                  e.preventDefault();
                  if (e.shiftKey && picked.onQueue) {
                    picked.onQueue();
                  } else {
                    setSearch("");
                    setSearchTagFilter(null);
                    setTopSearchOpen(false);
                    topSearchInputRef.current?.blur();
                    picked.onTrigger();
                  }
                }
              }}
            />
            {(search || topSearchOpen) && (
              <button
                type="button"
                className="search-clear"
                onClick={() => {
                  if (search) {
                    setSearch("");
                    topSearchInputRef.current?.focus();
                  } else {
                    setSearchTagFilter(null);
                    setTopSearchOpen(false);
                  }
                }}
                title={search ? "Clear search" : "Close search dropdown"}
              >
                <X size={14} />
              </button>
            )}
            {(topSearchOpen || search.trim().length > 0) && (
              <div className="search-popup unified-search-popup">
                <div className="search-popup-tags">
                  <button className={`filter-chip ${searchCategoryFilter === "all" ? "active" : ""}`} onClick={() => setSearchCategoryFilter("all")}>All ({unifiedSearchTotal})</button>
                  <button className={`filter-chip ${searchCategoryFilter === "action" ? "active" : ""}`} onClick={() => setSearchCategoryFilter("action")}><Sliders size={11} /> Actions</button>
                  <button className={`filter-chip ${searchCategoryFilter === "video" ? "active" : ""}`} onClick={() => setSearchCategoryFilter("video")}><Film size={11} /> Videos</button>
                  <button className={`filter-chip ${searchCategoryFilter === "audio" ? "active" : ""}`} onClick={() => setSearchCategoryFilter("audio")}><Music size={11} /> Music</button>
                  <button className={`filter-chip ${searchCategoryFilter === "folder" ? "active" : ""}`} onClick={() => setSearchCategoryFilter("folder")}><Folder size={11} /> Folders</button>
                  <button className={`filter-chip ${searchCategoryFilter === "playlist" ? "active" : ""}`} onClick={() => setSearchCategoryFilter("playlist")}><ListMusic size={11} /> Playlists</button>
                  <span className="search-chip-sep" />
                  <button className={`filter-chip ${searchTagFilter === null ? "active" : ""}`} onClick={() => setSearchTagFilter(null)}>All Tags</button>
                  {customTags.map((t) => (
                    <button key={t} className={`filter-chip ${searchTagFilter === t ? "active" : ""}`} onClick={() => setSearchTagFilter(searchTagFilter === t ? null : t)}><Tag size={11} /> {t}</button>
                  ))}
                </div>
                <div className="search-popup-list" ref={topSearchListRef}>
                  {unifiedSearchResults.length === 0 ? (
                    <div className="search-no-results">No matching results for &ldquo;{search}&rdquo;</div>
                  ) : unifiedSearchResults.map((item, idx) => {
                    const active = idx === topSearchActiveIdx;
                    return (
                      <div
                        key={item.id}
                        data-topsearch-idx={idx}
                        className={`search-result-row ${active ? "active" : ""}`}
                        onMouseEnter={() => setTopSearchActiveIdx(idx)}
                        onClick={() => {
                          setSearch("");
                          setSearchTagFilter(null);
                          setTopSearchOpen(false);
                          item.onTrigger();
                        }}
                      >
                        <div className={`search-result-badge ${item.kind}`}>
                          {item.kind === "video" ? <Film size={14} /> : item.kind === "song" ? <Music size={14} /> : item.kind === "folder" ? <Folder size={14} /> : item.kind === "playlist" ? <ListMusic size={14} /> : <Sliders size={14} />}
                        </div>
                        <div className="search-result-info">
                          <div className="search-result-name">{item.title}</div>
                          <div className="search-result-sub">{item.subtitle}</div>
                        </div>
                        <div className="search-result-right">
                          {item.onQueue && (
                            <button
                              type="button"
                              className="cmd-palette-queue-btn"
                              title="Add to Queue (Shift+Enter)"
                              onClick={(e) => {
                                e.stopPropagation();
                                item.onQueue?.();
                              }}
                            >
                              <ListPlus size={13} />
                            </button>
                          )}
                          {item.shortcut && <span className="cmd-palette-shortcut">{item.shortcut}</span>}
                          <span className="cmd-palette-kind-badge">{item.badge || item.kind}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="cmd-palette-footer">
                  <span>↑↓ Navigate</span>
                  <span>Enter Trigger / Play</span>
                  <span>Shift+Enter Add to Queue</span>
                  <span>Tab Category</span>
                  <span>Esc Close</span>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="topbar-right">
          <div className="sleep-timer-anchor">
            <button
              type="button"
              className={`sleep-pill ${sleepMode !== "off" ? "active" : ""}`}
              onClick={() => setSleepPopoverOpen((o) => !o)}
              title="Sleep Timer"
            >
              <Timer size={15} />
              {sleepMode === "countdown" && <span>{formatTime(sleepRemainingSec)}</span>}
              {sleepMode === "end_of_item" && <span>End</span>}
            </button>
            {sleepPopoverOpen && (
              <div className="sleep-popover" onClick={(e) => e.stopPropagation()}>
                <div className="sleep-popover-header">
                  <span>Sleep Timer</span>
                  <button type="button" onClick={() => setSleepPopoverOpen(false)}><X size={14} /></button>
                </div>
                <div className="sleep-action-row">
                  <label>When finished:</label>
                  <select value={sleepAction} onChange={(e) => setSleepAction(e.target.value as "pause" | "minimize" | "close")}>
                    <option value="pause">Pause Playback</option>
                    <option value="minimize">Minimize VMP</option>
                    <option value="close">Close VMP</option>
                  </select>
                </div>
                <div className="sleep-presets-grid">
                  <button type="button" className={sleepMode === "off" ? "active" : ""} onClick={() => { setSleepMode("off"); setSleepRemainingSec(0); setSleepPopoverOpen(false); }}>Off</button>
                  <button type="button" className={sleepMode === "end_of_item" ? "active" : ""} onClick={() => { setSleepMode("end_of_item"); setSleepRemainingSec(0); setSleepPopoverOpen(false); }}>End of Item</button>
                  {[15, 30, 45, 60].map((min) => (
                    <button
                      type="button"
                      key={min}
                      className={sleepMode === "countdown" && Math.ceil(sleepRemainingSec / 60) === min ? "active" : ""}
                      onClick={() => { setSleepMode("countdown"); setSleepRemainingSec(min * 60); setSleepPopoverOpen(false); }}
                    >
                      {min}m
                    </button>
                  ))}
                </div>
                <div className="sleep-custom-row">
                  <input
                    type="number"
                    min={1}
                    max={480}
                    value={customSleepMin}
                    onChange={(e) => setCustomSleepMin(e.target.value)}
                    placeholder="Min"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const mins = Math.max(1, Math.min(480, Number(customSleepMin) || 15));
                      setSleepMode("countdown");
                      setSleepRemainingSec(Math.round(mins * 60));
                      setSleepPopoverOpen(false);
                    }}
                  >
                    Set Custom
                  </button>
                </div>
              </div>
            )}
          </div>
          <button
            type="button"
            className="sleep-pill"
            onClick={() => { setStreamError(null); setStreamModalOpen(true); }}
            title="Open Network Stream URL (Ctrl+N)"
          >
            <Link2 size={15} />
          </button>
          <button
            type="button"
            className="sleep-pill"
            onClick={() => openConverterTool(activeVideo?.path || activeTrack?.path)}
            title="Media Converter & Audio Extractor"
          >
            <ArrowLeftRight size={15} />
          </button>
          <button
            type="button"
            className="sleep-pill"
            onClick={() => setCompactMiniPlayerMode(true)}
            title="Always-on-Top Compact Mini-Player"
          >
            <PictureInPicture2 size={15} />
          </button>
          <button
            type="button"
            className={`sleep-pill popup-feature-pill ${popupsAllowed ? "active" : ""}`}
            onClick={toggleModeSwitchPopups}
            title={
              popupsAllowed
                ? "Mode-Switch Popups: ON (Click to turn OFF popups when switching Video/Music)"
                : "Mode-Switch Popups: OFF (Click to turn ON popups when switching Video/Music)"
            }
          >
            <Layers size={14} />
            <span>{popupsAllowed ? "Popups On" : "Popups Off"}</span>
          </button>
          <div className="mode-toggle">
            <button
              className={`toggle-btn ${mode === "video" ? "active video" : ""}`}
              onClick={() => switchMode("video")}
              title="Video Mode"
            >
              <Film size={15} />
              <span className="toggle-label">Video</span>
            </button>
            <button
              className={`toggle-btn ${mode === "music" ? "active music" : ""}`}
              onClick={() => switchMode("music")}
              title="Music Mode"
            >
              <Music size={15} />
              <span className="toggle-label">Music</span>
            </button>
          </div>
          <button
            className={`settings-gear-btn ${settingsModalOpen ? "active" : ""}`}
            onClick={() => setSettingsModalOpen(true)}
            title={availableUpdate ? `Settings • Update v${availableUpdate.version} available` : "Settings"}
          >
            <Settings size={18} />
            {availableUpdate && <span className="update-yellow-dot" aria-label="Update available" />}
          </button>
        </div>
      </header>
      )}

      <main
        className={`main-area ${settings.smoothTransitions ? "mode-fade" : ""} ${compactMiniPlayer ? "compact-main" : ""}`}
        onContextMenu={(e) => openWorkspaceContextMenu(e, "workspace")}
      >
        {!compactMiniPlayer && !showFullWatchPage && !scanning && (
          <div className="workspace-tabs-bar" role="tablist" aria-label="Workspace tabs">
            <div className="explorer-nav-btns workspace-nav-btns">
              <button
                type="button"
                className="nav-history-btn"
                disabled={mode === "video" ? !canVideoBack : !canMusicBack}
                onClick={mode === "video" ? handleVideoBack : handleMusicBack}
                title="Back (Alt+Left)"
              >
                <ArrowLeft size={14} />
              </button>
              <button
                type="button"
                className="nav-history-btn"
                disabled={mode === "video" ? !canVideoForward : !canMusicForward}
                onClick={mode === "video" ? handleVideoForward : handleMusicForward}
                title="Forward (Alt+Right)"
              >
                <ArrowRight size={14} />
              </button>
              <button
                type="button"
                className="nav-history-btn"
                disabled={mode === "video" ? !canVideoUp : !canMusicUp}
                onClick={mode === "video" ? handleVideoUp : handleMusicUp}
                title={mode === "video" ? "Up one level (Alt+Up)" : "Up to All Media (Alt+Up)"}
              >
                <ArrowUp size={14} />
              </button>
            </div>
            <div className="workspace-tabs-scroll">
              {workspaceTabs.map((tab) => {
                const isActive = tab.id === activeWorkspaceTabId;
                const isDropTarget = dragOverTabId === tab.id;
                const label = getWorkspaceTabLabel(tab);
                const canDropHere =
                  (tab.mode === "video" && tab.folderPath.length > 0 && Boolean(draggedVideo)) ||
                  (tab.mode === "music" && tab.musicFilter.startsWith("PL:") && Boolean(draggedTrack || draggedVideo));
                return (
                  <div
                    key={tab.id}
                    role="tab"
                    aria-selected={isActive}
                    className={`workspace-tab ${isActive ? "active" : ""} ${isDropTarget ? "drop-active" : ""}`}
                    onClick={() => switchToWorkspaceTab(tab)}
                    onMouseDown={(e) => {
                      if (e.button === 1 && workspaceTabs.length > 1) {
                        e.preventDefault();
                      }
                    }}
                    onAuxClick={(e) => {
                      if (e.button === 1 && workspaceTabs.length > 1) {
                        e.preventDefault();
                        e.stopPropagation();
                        closeWorkspaceTab(tab.id);
                      }
                    }}
                    onDragOver={(e) => {
                      if (!isInternalDragEvent(e) || !canDropHere) return;
                      e.preventDefault();
                      setDragOverTabId(tab.id);
                    }}
                    onDragLeave={() => setDragOverTabId((cur) => (cur === tab.id ? null : cur))}
                    onDrop={(e) => {
                      if (!isInternalDragEvent(e) || !canDropHere) return;
                      e.preventDefault();
                      setDragOverTabId(null);
                      const vid = draggedVideo;
                      const trk = draggedTrack;
                      clearAllDragStates();
                      if (tab.mode === "video" && tab.folderPath.length > 0 && vid) {
                        const targetFld = findFolderByPath(appFolders, tab.folderPath);
                        if (targetFld) handleDropVideoOnFolder(vid, targetFld);
                      } else if (tab.mode === "music" && tab.musicFilter.startsWith("PL:") && (trk || vid)) {
                        const targetPl = playlists.find((p) => p.id === tab.musicFilter.slice(3));
                        if (targetPl) handleDropItemOnPlaylist((trk || vid)!, targetPl);
                      }
                    }}
                    title={`${label}${tab.mode === "video" ? " (Video)" : " (Music)"}${workspaceTabs.length > 1 ? " • Middle-click to close" : ""}`}
                  >
                    {tab.mode === "video" ? <Film size={13} className="workspace-tab-ico video" /> : <Music size={13} className="workspace-tab-ico music" />}
                    <span className="workspace-tab-label">{label}</span>
                    {workspaceTabs.length > 1 && (
                      <button
                        type="button"
                        className="workspace-tab-close"
                        title="Close Tab (Ctrl+W)"
                        onClick={(e) => {
                          e.stopPropagation();
                          closeWorkspaceTab(tab.id);
                        }}
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                );
              })}
              <button
                type="button"
                className="workspace-tab-add"
                onClick={() => openWorkspaceTab()}
                title="New Workspace Tab (Ctrl+T)"
              >
                <Plus size={14} />
              </button>
            </div>
            {undoCount > 0 && (
              <button
                type="button"
                className="workspace-undo-btn"
                onClick={performUndo}
                title="Undo last playlist or queue change (Ctrl+Z)"
              >
                <RotateCcw size={13} />
                <span>Undo ({undoCount})</span>
              </button>
            )}
          </div>
        )}
        {scanning ? <div className="empty-state"><p>Scanning folders...</p></div> : (
          <>
            {activeVideo && (
              <div
                className={compactShowsVideo ? "compact-video-dock" : showFullWatchPage ? `watch-layout ${theaterMode ? "theater" : ""}` : showMiniplayer ? "miniplayer-dock" : "hidden-video-mount"}
                style={!compactShowsVideo && showMiniplayer ? { right: `${videoPopupPos.x}px`, bottom: `${videoPopupPos.y}px` } : undefined}
              >
                <div className={showFullWatchPage ? "watch-primary" : "miniplayer-inner"}>
                  {showFullWatchPage && !theaterMode && <button className="back-btn" onClick={handleBackFromVideo}><ArrowLeft size={16} /> Back to Videos</button>}
                  <div className="video-stage">
                    <IgneelVideoPlayer
                      src={playableVideoUrl} title={activeVideo.name} loadingVideo={loadingVideo}
                      hasPrev={activeVideoIndex > 0} hasNext={Boolean(nextUpVideo)}
                      nextVideoTitle={nextUpVideo?.name}
                      nextEpisodeLabel={nextUpEpisode?.label ?? null}
                      onPrev={playPrevVideo} onNext={playNextVideo} onPlaybackError={handleVideoPlaybackError} theater={theaterMode}
                      onToggleTheater={() => setTheaterMode((t) => !t)} pauseSignal={videoPauseSignal} chapters={videoMeta.chapters}
                      audioTracks={videoMeta.audio_tracks} selectedAudioIndex={selectedAudioIndex} onSelectAudioTrack={handleSelectAudioTrack}
                      subtitles={videoMeta.subtitles} activeSubId={activeSubId} activeSubUrl={activeSubUrl} onSelectSubtitle={handleSelectSubtitle}
                      secondarySubId={secondarySubId} secondarySubUrl={secondarySubUrl} onSelectSecondarySubtitle={handleSelectSecondarySubtitle}
                      subtitleStyle={settings.subtitleStyle}
                      onChangeSubtitleStyle={(patch: Partial<SubtitleStyleSettings>) =>
                        setSettings((prev) => ({
                          ...prev,
                          subtitleStyle: { ...prev.subtitleStyle, ...patch },
                        }))
                      }
                      onResetSubtitleStyle={() =>
                        setSettings((prev) => ({ ...prev, subtitleStyle: { ...DEFAULT_SUBTITLE_STYLE } }))
                      }
                      onLoadExternalSubtitle={handleLoadExternalSubtitle} autoPlayNext={settings.autoPlayNextVideo && sleepMode !== "end_of_item"}
                      onToggleAutoPlay={() => updateSetting("autoPlayNextVideo", !settings.autoPlayNextVideo)}
                      showChapters={settings.showChaptersStrip} defaultSpeed={settings.defaultVideoSpeed} preservesPitch={settings.preservesPitch}
                      seekStep={settings.seekStepSeconds}
                      defaultAspectRatio={settings.defaultAspectRatio}
                      defaultSnapshotFormat={settings.defaultSnapshotFormat}
                      subtitleSyncStepMs={settings.subtitleSyncStepMs}
                      enableTimelineHoverPreview={settings.enableTimelineHoverPreview}
                      videoHardwareDecoding={settings.videoHardwareDecoding}
                      windowAlwaysOnTop={windowAlwaysOnTop}
                      onToggleWindowAlwaysOnTop={toggleWindowAlwaysOnTop}
                      introOutroSkipEnabled={settings.introOutroSkipEnabled}
                      onToggleIntroOutroSkip={(en) => updateSetting("introOutroSkipEnabled", en)}
                      introSkipSeconds={settings.introSkipSeconds}
                      onChangeIntroSkipSeconds={(sec) => updateSetting("introSkipSeconds", Math.max(5, Math.min(300, Math.round(sec) || 85)))}
                      outroSkipSeconds={settings.outroSkipSeconds}
                      onChangeOutroSkipSeconds={(sec) => updateSetting("outroSkipSeconds", Math.max(5, Math.min(300, Math.round(sec) || 85)))}
                      videoFilterCss={videoFilterCss} audioConfig={videoAudioConfig}
                      fallbackThumb={activeVideo ? thumbnails[activeVideo.path] : undefined}
                      isMiniplayer={Boolean(compactShowsVideo || showMiniplayer)}
                      isCompactWindow={compactShowsVideo}
                      compactAlwaysOnTop={compactAlwaysOnTop}
                      onToggleCompactAlwaysOnTop={toggleCompactAlwaysOnTop}
                      onOpenMediaInfo={() => openMediaInfoInspector(activeVideo)}
                      onOpenTimestampJump={openTimestampJump}
                      onOpenClipTrimmer={openClipTrimmer}
                      onCaptureSnapshot={handleCaptureSnapshot}
                      onEnterCompactMiniplayer={() => setCompactMiniPlayerMode(true, "video")}
                      onExpandMiniplayer={() => {
                        if (compactShowsVideo) {
                          setCompactMiniPlayerMode(false);
                        } else {
                          setMode("video");
                          setVideoMiniplayer(false);
                        }
                      }}
                      onCloseMiniplayer={() => {
                        if (compactShowsVideo) {
                          setCompactMiniPlayerMode(false);
                          return;
                        }
                        setVideoPopupDismissed(true);
                        setVideoPauseSignal((n) => n + 1);
                        if (mode === "video") { setActiveVideo(null); setVideoMiniplayer(false); }
                      }}
                      onPlayingStateChange={handlePlayingStateChange}
                      onMiniplayerDragStart={(e) => {
                        if (compactShowsVideo) {
                          if (!IS_BROWSER_PREVIEW) invoke("start_window_drag").catch(() => {});
                        } else {
                          startPopupDrag(e, videoPopupPos, setVideoPopupPos);
                        }
                      }}
                      playerControlRef={videoControlRef}
                      onPositionSync={handleVideoPositionSync}
                      onProgressTick={handleVideoProgressTick}
                      initialResumeTime={videoStartResumeTime}
                      mediaPath={activeVideo.path}
                      bookmarks={bookmarksMap[activeVideo.path] || []}
                      onAddBookmark={(t, lbl, note) => addBookmarkForPath(activeVideo.path, t, lbl, note)}
                      onDeleteBookmark={(bmId) => deleteBookmarkForPath(activeVideo.path, bmId)}
                      videoBoost={settings.videoBoost}
                      onChangeVideoBoost={(b) => updateSetting("videoBoost", b)}
                      audioOutputs={audioOutputs}
                      selectedSinkId={settings.audioOutputDeviceId}
                      onSelectAudioOutput={(id) => updateSetting("audioOutputDeviceId", id)}
                      onVideoEnded={() => {
                        if (activeVideo) clearResumePosition(activeVideo.path);
                        if (sleepMode === "end_of_item") executeSleepActionRef.current();
                      }}
                      inAppShortcutsEnabled={settings.inAppShortcutsEnabled}
                      disabledShortcuts={settings.disabledShortcuts}
                      audioDelayMs={videoAudioDelayMs}
                      onChangeAudioDelayMs={setVideoAudioDelayMs}
                      videoEnhance={{
                        mode: settings.videoEnhanceMode,
                        brightness: settings.videoBrightness,
                        contrast: settings.videoContrast,
                        saturation: settings.videoSaturation,
                        sharpness: settings.videoSharpness,
                        hue: settings.videoHue,
                      }}
                      onChangeVideoEnhance={(patch: Partial<VideoEnhanceSettings>) => {
                        setSettings((prev) => ({
                          ...prev,
                          ...(patch.mode !== undefined ? { videoEnhanceMode: patch.mode } : {}),
                          ...(patch.brightness !== undefined ? { videoBrightness: patch.brightness } : {}),
                          ...(patch.contrast !== undefined ? { videoContrast: patch.contrast } : {}),
                          ...(patch.saturation !== undefined ? { videoSaturation: patch.saturation } : {}),
                          ...(patch.sharpness !== undefined ? { videoSharpness: patch.sharpness } : {}),
                          ...(patch.hue !== undefined ? { videoHue: patch.hue } : {}),
                        }));
                      }}
                      onResetVideoEnhance={() => {
                        setSettings((prev) => ({
                          ...prev,
                          videoEnhanceMode: "off",
                          videoBrightness: 100,
                          videoContrast: 100,
                          videoSaturation: 100,
                          videoSharpness: 0,
                          videoHue: 0,
                        }));
                      }}
                    />
                  </div>
                  {showFullWatchPage && (
                    <div className="watch-info-block">
                      {theaterMode && <button className="back-btn" onClick={handleBackFromVideo}><ArrowLeft size={16} /> Back to Videos</button>}
                      <h1 className="watch-title">{activeVideo.name}</h1>
                      <div className="watch-meta">
                        <span className="channel-badge">{activeVideo.folder}</span>
                        <span>{activeVideo.ext} • {activeVideo.size_mb} MB{videoMeta.subtitles.length > 0 && ` • ${videoMeta.subtitles.length} Subtitles`}{videoMeta.audio_tracks.length > 1 && ` • ${videoMeta.audio_tracks.length} Audio Tracks`}</span>
                        <button type="button" className="codec-info-pill" onClick={() => openMediaInfoInspector(activeVideo)}>
                          <Info size={13} /> Media & Codec Info
                        </button>
                      </div>
                    </div>
                  )}
                </div>
                {showFullWatchPage && (
                  <aside className="up-next">
                    {manualVideoQueue.length > 0 && (
                      <div className="video-manual-queue-box">
                        <div className="video-manual-queue-head">
                          <span>Queued Videos ({manualVideoQueue.length})</span>
                          <button type="button" className="clear-recent-btn" onClick={() => setManualVideoQueue([])}>Clear</button>
                        </div>
                        <div className="up-next-list queued-strip">
                          {manualVideoQueue.map((qv, qIdx) => (
                            <div
                              key={`${qv.path}_${qIdx}`}
                              className="up-next-card next-ep"
                              onClick={() => {
                                setManualVideoQueue((prev) => prev.filter((_, idx) => idx !== qIdx));
                                playVideo(qv);
                              }}
                            >
                              <div className="up-next-thumb">{thumbnails[qv.path] ? <img src={thumbnails[qv.path]} alt={qv.name} /> : <div className="thumb-placeholder"><Film size={20} /></div>}<span className="ext-tag">{qv.ext}</span></div>
                              <div className="up-next-info">
                                <div className="up-next-name">{qv.name}</div>
                                <div className="up-next-sub">
                                  <span className="up-next-ep-badge next">QUEUED</span>
                                  <span>{qv.folder} • {qv.size_mb} MB</span>
                                </div>
                              </div>
                              <button
                                type="button"
                                className="modal-close"
                                title="Remove from queue"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setManualVideoQueue((prev) => prev.filter((_, idx) => idx !== qIdx));
                                }}
                              >
                                <X size={13} />
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    <h3>
                      <span>Up Next ({upNextVideos.length})</span>
                      {settings.sequentialEpisodeOrder && <span className="up-next-seq-tag">Sequential</span>}
                    </h3>
                    <div className="up-next-list">
                      {upNextVideos.map((v) => {
                        const epKey = parseEpisodeKey(v.name);
                        const isNextUp = nextUpVideo?.path === v.path;
                        return (
                          <div
                            key={v.path}
                            className={`up-next-card ${v.path === activeVideo.path ? "playing" : ""} ${isNextUp ? "next-ep" : ""}`}
                            onClick={() => playVideo(v)}
                            {...getMiddleClickProps(() => enqueueViaMiddleClick([v], undefined, "video"))}
                          >
                            <div className="up-next-thumb">{thumbnails[v.path] ? <img src={thumbnails[v.path]} alt={v.name} /> : <div className="thumb-placeholder"><Film size={20} /></div>}<span className="ext-tag">{v.ext}</span></div>
                            <div className="up-next-info">
                              <div className="up-next-name">{v.name}</div>
                              <div className="up-next-sub">
                                {epKey && <span className="up-next-ep-badge">{epKey.label}</span>}
                                {isNextUp && <span className="up-next-ep-badge next">NEXT</span>}
                                <span>{v.folder} • {v.size_mb} MB</span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </aside>
                )}
              </div>
            )}

            {compactShowsMusic && (
              <div className="compact-music-window" onContextMenu={(e) => openWorkspaceContextMenu(e, "miniplayer")}>
                <div
                  className="compact-music-topbar"
                  onMouseDown={() => { if (!IS_BROWSER_PREVIEW) invoke("start_window_drag").catch(() => {}); }}
                  title="Drag floating mini-player"
                >
                  <GripHorizontal size={14} className="drag-grip-icon" />
                  <div className="compact-music-title-wrap">
                    <div className="compact-music-title">{activeTrack ? activeTrack.name : "VMP Compact Mini-Player"}</div>
                    <div className="compact-music-sub">
                      {activeTrack
                        ? `${activeTrackMeta?.artist || musicFolderAliases[activeTrack.folder] || activeTrack.folder} • ${activeTrack.ext}`
                        : "Select a video or track to play"}
                    </div>
                  </div>
                  <div className="compact-music-actions" onMouseDown={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className={`miniplayer-btn ${compactAlwaysOnTop ? "pinned" : ""}`}
                      onClick={toggleCompactAlwaysOnTop}
                      title={compactAlwaysOnTop ? "Always on top: ON" : "Always on top: OFF"}
                    >
                      {compactAlwaysOnTop ? <Pin size={13} /> : <PinOff size={13} />}
                    </button>
                    {activeTrack && (
                      <button
                        type="button"
                        className="miniplayer-btn"
                        onClick={() => openMediaInfoInspector(activeTrack)}
                        title="Media & Codec Info"
                      >
                        <Info size={13} />
                      </button>
                    )}
                    <button
                      type="button"
                      className="miniplayer-btn"
                      onClick={() => setCompactMiniPlayerMode(false)}
                      title="Expand VMP"
                    >
                      <Maximize2 size={13} />
                    </button>
                    <button
                      type="button"
                      className="miniplayer-btn"
                      onClick={() => setCompactMiniPlayerMode(false)}
                      title="Exit Mini-Player"
                    >
                      <X size={14} />
                    </button>
                  </div>
                </div>

                <div className="compact-music-scrub">
                  <span>{formatTime(currentTime)}</span>
                  <input
                    type="range"
                    min={0}
                    max={duration || 0}
                    step={0.1}
                    value={currentTime}
                    disabled={!activeTrack}
                    onPointerDown={() => { isMusicScrubbingRef.current = true; }}
                    onPointerUp={() => { isMusicScrubbingRef.current = false; }}
                    onPointerCancel={() => { isMusicScrubbingRef.current = false; }}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setCurrentTime(val);
                      if (audioRef.current) audioRef.current.currentTime = val;
                    }}
                  />
                  <span>{formatTime(duration)}</span>
                </div>

                <div className="compact-music-controls">
                  <div className="compact-transport-group">
                    <button type="button" className="ctrl-btn" disabled={!activeTrack} onClick={playPrevTrack} title="Previous">
                      <SkipBack size={16} />
                    </button>
                    <button type="button" className="play-circle small" disabled={!activeTrack} onClick={togglePlayPause} title={isPlaying ? "Pause" : "Play"}>
                      {isPlaying ? <Pause size={16} fill="#000" /> : <Play size={16} fill="#000" />}
                    </button>
                    <button type="button" className="ctrl-btn" disabled={!activeTrack} onClick={playNextTrack} title="Next">
                      <SkipForward size={16} />
                    </button>
                  </div>
                  <div className="compact-volume-group" ref={compactVolGroupRef}>
                    <button type="button" className="ctrl-btn" onClick={() => setMuted((m) => !m)} title={muted ? "Unmute" : "Mute"}>
                      {muted || volume === 0 ? <VolumeX size={15} /> : <Volume2 size={15} />}
                    </button>
                    <input
                      type="range"
                      className="vol-slider compact"
                      min={0}
                      max={1}
                      step={0.01}
                      value={muted ? 0 : volume}
                      onChange={(e) => { setMuted(false); setVolume(Number(e.target.value)); }}
                    />
                  </div>
                </div>
              </div>
            )}

            {!compactMiniPlayer && mode === "video" && !showFullWatchPage && (
              <div className="video-library-shell">
                <aside className={`video-recent-sidebar ${videoRecentOpen ? "open" : "collapsed"}`}>
                  <div className="sidebar-lib-header">
                    <button
                      type="button"
                      className="sidebar-collapse-btn"
                      onClick={() => setVideoRecentOpen((o) => !o)}
                      title={videoRecentOpen ? "Collapse Library & History sidebar" : "Expand Library & History sidebar"}
                    >
                      {videoRecentOpen ? <PanelLeftClose size={17} /> : <PanelLeftOpen size={17} />}
                      {videoRecentOpen && <span>Library &amp; History</span>}
                    </button>
                    {videoRecentOpen && (
                      <div className="sidebar-lib-header-actions">
                        <button type="button" className="sidebar-add-btn" onClick={() => handleAddMediaFiles("video")} title="Add Video File"><FilePlus size={13} /></button>
                        <button type="button" className="sidebar-add-btn" onClick={handleAddFolder} title="Add Folder"><FolderPlus size={13} /></button>
                      </div>
                    )}
                  </div>

                  {!videoRecentOpen ? (
                    <div className="video-collapsed-rail">
                      <button
                        type="button"
                        className={`sidebar-item ${currentFolderPath.length === 0 && !smartVideoFilter && !onlyStarred && !activeUsbDrive ? "active" : ""}`}
                        onClick={() => { setOnlyStarred(false); navigateVideoFolder([]); }}
                        title="All Videos"
                      >
                        <Film size={16} />
                      </button>
                      <button
                        type="button"
                        className={`sidebar-item ${onlyStarred ? "active" : ""}`}
                        onClick={() => { setSmartVideoFilter(null); setOnlyStarred((s) => !s); }}
                        title="Starred / Favorites"
                      >
                        <Star size={16} />
                      </button>
                      <button
                        type="button"
                        className={`sidebar-item ${smartVideoFilter === "recent_added" ? "active" : ""}`}
                        onClick={() => setSmartVideoFilter((cur) => (cur === "recent_added" ? null : "recent_added"))}
                        title="Recently Added"
                      >
                        <Clock size={16} />
                      </button>
                      <button
                        type="button"
                        className={`sidebar-item ${smartVideoFilter === "most_played" ? "active" : ""}`}
                        onClick={() => setSmartVideoFilter((cur) => (cur === "most_played" ? null : "most_played"))}
                        title="Most Played"
                      >
                        <Flame size={16} />
                      </button>
                      <button
                        type="button"
                        className={`sidebar-item ${smartVideoFilter === "unwatched" ? "active" : ""}`}
                        onClick={() => setSmartVideoFilter((cur) => (cur === "unwatched" ? null : "unwatched"))}
                        title="Unwatched Videos"
                      >
                        <EyeOff size={16} />
                      </button>
                      <button
                        type="button"
                        className="sidebar-item"
                        onClick={() => setVideoRecentOpen(true)}
                        title={`Recently Watched History (${recentWatch.length})`}
                      >
                        <History size={16} />
                      </button>
                    </div>
                  ) : (
                    <div className="video-recent-sidebar-list">
                      <div className="sidebar-section video-lib-section">
                        <div className="sidebar-label">YOUR LIBRARY</div>
                        <button
                          type="button"
                          className={`sidebar-item ${currentFolderPath.length === 0 && !smartVideoFilter && !onlyStarred && !activeUsbDrive ? "active" : ""}`}
                          onClick={() => { setOnlyStarred(false); navigateVideoFolder([]); }}
                        >
                          <Film size={16} />
                          <span>All Videos</span>
                          <span className="sidebar-count">{videoOnlyItems.length}</span>
                        </button>
                        <button
                          type="button"
                          className={`sidebar-item ${onlyStarred ? "active" : ""}`}
                          onClick={() => { setSmartVideoFilter(null); setOnlyStarred((s) => !s); }}
                        >
                          <Star size={16} />
                          <span>Starred / Favorites</span>
                          <span className="sidebar-count">{starredIds.length}</span>
                        </button>
                        <button
                          type="button"
                          className={`sidebar-item ${smartVideoFilter === "recent_added" ? "active" : ""}`}
                          onClick={() => setSmartVideoFilter((cur) => (cur === "recent_added" ? null : "recent_added"))}
                        >
                          <Clock size={16} />
                          <span>Recently Added</span>
                        </button>
                        <button
                          type="button"
                          className={`sidebar-item ${smartVideoFilter === "most_played" ? "active" : ""}`}
                          onClick={() => setSmartVideoFilter((cur) => (cur === "most_played" ? null : "most_played"))}
                        >
                          <Flame size={16} />
                          <span>Most Played</span>
                        </button>
                        <button
                          type="button"
                          className={`sidebar-item ${smartVideoFilter === "unwatched" ? "active" : ""}`}
                          onClick={() => setSmartVideoFilter((cur) => (cur === "unwatched" ? null : "unwatched"))}
                        >
                          <EyeOff size={16} />
                          <span>Unwatched Videos</span>
                        </button>
                        <button type="button" className="sidebar-item" onClick={() => handleAddMediaFiles("video")}>
                          <FilePlus size={16} />
                          <span>Add Video File</span>
                        </button>
                        <button type="button" className="sidebar-item" onClick={handleAddFolder}>
                          <FolderPlus size={16} />
                          <span>Add Folder</span>
                        </button>
                      </div>

                      <div className="sidebar-section video-history-section">
                        <div className="sidebar-label-row">
                          <span className="video-history-label"><History size={13} /> HISTORY ({recentWatch.length})</span>
                          {recentWatch.length > 0 && (
                            <button
                              type="button"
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
                              Clear
                            </button>
                          )}
                        </div>
                        {!settings.showRecentWatch ? (
                          <div className="sidebar-empty-hint">Recently Watched is disabled in Video Settings.</div>
                        ) : recentWatch.length === 0 ? (
                          <div className="sidebar-empty-hint">No recently watched videos yet.</div>
                        ) : (
                          <div className="video-history-cards">
                            {recentWatch.map((v) => {
                              const res = resumePositions[v.path];
                              const resPct = res && res.duration > 0 ? Math.min(100, (res.position / res.duration) * 100) : 0;
                              const isStarred = starredIds.includes(v.path);
                              return (
                                <div
                                  key={v.path}
                                  className="recent-card sidebar-recent-card"
                                  onClick={() => playVideo(v)}
                                  onMouseEnter={() => startVideoHoverPreview(v)}
                                  onMouseLeave={() => stopVideoHoverPreview(v.path)}
                                  {...getMiddleClickProps(() => enqueueViaMiddleClick([v], undefined, "video"))}
                                >
                                  <div className="recent-thumb">
                                    {thumbnails[v.path] ? <img src={thumbnails[v.path]} alt={v.name} /> : <div className="thumb-placeholder"><Film size={18} /></div>}
                                    {renderVideoPreviewOverlay(v)}
                                    <span className="ext-tag">{v.ext}</span>
                                    <div className="card-hover-actions" onClick={(e) => e.stopPropagation()}>
                                      <button className={isStarred ? "starred" : ""} title="Star video" onClick={() => toggleStar(v.path)}><Star size={12} fill={isStarred ? "currentColor" : "none"} /></button>
                                      <button title="Assign tags" onClick={() => setTagPickerFor({ id: v.path, name: v.name })}><Tag size={12} /></button>
                                    </div>
                                    {resPct > 0 && (
                                      <>
                                        <span className="resume-pill">{formatTime(res.position)}</span>
                                        <div className="thumb-resume-bar"><div className="thumb-resume-fill" style={{ width: `${resPct}%` }} /></div>
                                      </>
                                    )}
                                  </div>
                                  <div className="recent-name" title={v.name}>{v.name}</div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </aside>

                <div className="yt-grid-container" ref={videoGridRef}>

                <div className="folder-toolbar">
                  <div className="breadcrumbs-nav-group">
                    <div className="breadcrumbs">
                      <button
                        className={`crumb-btn ${currentFolderPath.length === 0 && !activeDiskDirPath && !activeUsbDrive && !smartVideoFilter ? "active" : ""}`}
                        onClick={() => navigateVideoFolder([])}
                      >
                        Library
                      </button>
                      {!activeUsbDrive && !activeDiskDirPath && breadcrumbs.map((c, idx) => (
                        <span key={c.id} className="crumb-wrap">
                          <ChevronRight size={14} className="crumb-sep" />
                          <button
                            className={`crumb-btn ${idx === breadcrumbs.length - 1 && !smartVideoFilter ? "active" : ""}`}
                            onClick={() => navigateVideoFolder(currentFolderPath.slice(0, idx + 1))}
                          >
                            {c.name}
                          </button>
                        </span>
                      ))}
                      {!activeUsbDrive && activeDiskDirPath && collectDiskDirCrumbs(activeDiskDirPath, folders).map((c, idx, arr) => (
                        <span key={c.path} className="crumb-wrap">
                          <ChevronRight size={14} className="crumb-sep" />
                          <button
                            className={`crumb-btn ${idx === arr.length - 1 && !smartVideoFilter ? "active" : ""}`}
                            onClick={() => { setSmartVideoFilter(null); setActiveDiskDirPath(c.path); }}
                          >
                            {c.name}
                          </button>
                        </span>
                      ))}
                      {!activeUsbDrive && smartVideoFilter && (
                        <span className="crumb-wrap">
                          <ChevronRight size={14} className="crumb-sep" />
                          <button className="crumb-btn active" onClick={() => setSmartVideoFilter(null)}>
                            {smartVideoFilter === "recent_added" ? "Recently Added" : smartVideoFilter === "most_played" ? "Most Played" : "Unwatched"}
                          </button>
                        </span>
                      )}
                      {activeUsbDrive && (
                        <span className="crumb-wrap"><ChevronRight size={14} className="crumb-sep" /><button className="crumb-btn active"><HardDrive size={12} /> {activeUsbDrive.label} ({activeUsbDrive.letter})</button></span>
                      )}
                    </div>
                  </div>
                  <div className="folder-toolbar-actions">
                    <div
                      className="scoped-views-bar"
                      title={
                        currentAppFolder
                          ? `View options saved separately inside "${currentAppFolder.name}" (Ctrl + Scroll Wheel to zoom view density)`
                          : activeUsbDrive
                          ? `View options saved separately for "${activeUsbDrive.label} (${activeUsbDrive.letter})" (Ctrl + Scroll Wheel to zoom)`
                          : "View options for Library Root (Ctrl + Scroll Wheel to zoom view density)"
                      }
                    >
                      {currentAppFolder && (
                        <span className="inside-scope-pill">
                          <Folder size={12} /> Inside: {currentAppFolder.name}
                        </span>
                      )}
                      {(currentFolderPath.length === 0 || visibleSubfolders.length > 0) && (
                        <LayoutPickerMenu
                          label={currentAppFolder ? "Subfolders" : "Folders"}
                          value={currentFolderView}
                          onChange={setScopedFolderView}
                          title={
                            currentAppFolder
                              ? `Change subfolder layout inside "${currentAppFolder.name}"`
                              : "Change folder layout at Library Root (outside folders)"
                          }
                        />
                      )}
                      <LayoutPickerMenu
                        label={currentAppFolder ? "Videos Inside" : "Videos"}
                        value={currentVideoView}
                        onChange={setScopedVideoView}
                        title={
                          currentAppFolder
                            ? `Change video layout inside "${currentAppFolder.name}"`
                            : "Change video layout at Library Root"
                        }
                      />
                    </div>
                    <SortPickerMenu
                      value={videoSort}
                      onChange={setVideoSort}
                      title="Sort current video & folder view"
                    />
                    <button
                      type="button"
                      className={`toolbar-btn ${videoSearchOpen || videoSearchQuery ? "active" : ""}`}
                      onClick={() => {
                        if (videoSearchOpen) {
                          setVideoSearchOpen(false);
                          setVideoSearchQuery("");
                        } else {
                          setVideoSearchOpen(true);
                          window.setTimeout(() => videoSearchInputRef.current?.focus(), 0);
                        }
                      }}
                      title="Filter folders & videos in current view (Ctrl+F)"
                    >
                      <Search size={14} /> Find
                    </button>
                    <button
                      type="button"
                      className={`toolbar-btn ${videoMultiSelectMode || selectedVideoKeys.length > 0 ? "active" : ""}`}
                      onClick={() => {
                        setVideoMultiSelectMode((m) => {
                          const next = !m;
                          if (!next) setSelectedVideoKeys([]);
                          return next;
                        });
                      }}
                      title="Toggle Multi-Select (or Ctrl+Click / Shift+Click / Ctrl+A)"
                    >
                      <CheckSquare size={14} /> Select{selectedVideoKeys.length > 0 ? ` (${selectedVideoKeys.length})` : ""}
                    </button>
                    {activeUsbDrive ? (
                      <button className="toolbar-btn accent" onClick={closeUsbDrive}><ArrowLeft size={14} /> Back to Library</button>
                    ) : (
                      <>
                        <button className="toolbar-btn" onClick={handleCreateFolder} title="Create Folder (Ctrl+Shift+N)"><FolderPlus size={14} /> New Folder</button>
                        <button className="toolbar-btn" onClick={handleAddFolder}><FolderPlus size={14} /> Add Folder</button>
                        <button className="toolbar-btn" onClick={() => handleAddMediaFiles("video")}><FilePlus size={14} /> Add Video File</button>
                        {copiedFolder && <button className="toolbar-btn accent" onClick={handlePasteFolder}><ClipboardPaste size={14} /> Paste "{copiedFolder.name}"</button>}
                      </>
                    )}
                  </div>
                </div>

                {videoSearchOpen && (
                  <div className="playlist-search-bar video-view-search">
                    <Search size={14} />
                    <input
                      ref={videoSearchInputRef}
                      type="text"
                      value={videoSearchQuery}
                      onChange={(e) => setVideoSearchQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") {
                          setVideoSearchOpen(false);
                          setVideoSearchQuery("");
                        }
                      }}
                      placeholder="Filter current folder by video name, subfolder, format, or tag..."
                    />
                    <span className="playlist-search-count">
                      {visibleSubfolders.length + videos.length} shown
                    </span>
                    <button
                      type="button"
                      className="playlist-search-close"
                      title="Close filter (Esc)"
                      onClick={() => {
                        setVideoSearchOpen(false);
                        setVideoSearchQuery("");
                      }}
                    >
                      <X size={14} />
                    </button>
                  </div>
                )}

                {(videoMultiSelectMode || selectedVideoKeys.length > 0) && (visibleSubfolders.length > 0 || videos.length > 0) && (
                  <div className="batch-select-bar">
                    <span>
                      {selectedVideoKeys.length} of {visibleSubfolders.length + videos.length} selected
                    </span>
                    <div className="batch-select-actions">
                      <button
                        type="button"
                        className="batch-btn"
                        onClick={() =>
                          setSelectedVideoKeys([
                            ...visibleSubfolders.map((f) => `fld:${f.id}`),
                            ...videos.map((v) => `vid:${v.path}`),
                          ])
                        }
                      >
                        Select All
                      </button>
                      <button
                        type="button"
                        className="batch-btn"
                        disabled={selectedVideoKeys.length === 0}
                        onClick={() => setSelectedVideoKeys([])}
                      >
                        Clear
                      </button>
                      <button
                        type="button"
                        className="batch-btn"
                        disabled={selectedVideoKeys.length === 0}
                        onClick={() => explorerHandlersRef.current.renameFocused()}
                      >
                        <Pencil size={13} /> {selectedVideoKeys.length > 1 ? "Batch Rename (F2)" : "Rename (F2)"}
                      </button>
                      <button
                        type="button"
                        className="batch-btn"
                        disabled={selectedVideoKeys.length === 0}
                        onClick={openExplorerProperties}
                      >
                        <Info size={13} /> Properties (Alt+Enter)
                      </button>
                      {(() => {
                        const firstVidKey = selectedVideoKeys.find((k) => k.startsWith("vid:"));
                        return (
                          <button
                            type="button"
                            className="batch-btn"
                            disabled={!firstVidKey}
                            onClick={() => firstVidKey && openInExplorerForPath(firstVidKey.slice(4))}
                          >
                            <FolderOpen size={13} /> Open in Explorer
                          </button>
                        );
                      })()}
                      <button
                        type="button"
                        className="batch-btn accent"
                        disabled={selectedVideoKeys.length === 0}
                        onClick={() => confirmDeleteTargets(false)}
                      >
                        <Trash2 size={13} /> Remove ({selectedVideoKeys.length})
                      </button>
                    </div>
                  </div>
                )}

                {usbNotice && (
                  <div className="usb-notice-banner">
                    <div className="usb-notice-left">
                      <HardDrive size={16} />
                      <span>External drive detected: <strong>{usbNotice.label} ({usbNotice.letter})</strong> — browse temporarily without saving to your library.</span>
                    </div>
                    <div className="usb-notice-actions">
                      <button className="small-btn" onClick={() => openUsbDrive(usbNotice, "video")}>Browse Videos</button>
                      <button className="small-btn" onClick={() => openUsbDrive(usbNotice, "music")}>Browse Music</button>
                      <button className="modal-close" onClick={() => setUsbNotice(null)} title="Dismiss"><X size={14} /></button>
                    </div>
                  </div>
                )}

                {removableDrives.length > 0 && (
                  <div className="usb-drives-strip">
                    <span className="usb-strip-label"><HardDrive size={13} /> Removable Drives:</span>
                    {removableDrives.map((d) => {
                      const active = activeUsbDrive?.path === d.path;
                      return (
                        <button
                          key={d.path}
                          className={`usb-drive-chip ${active ? "active" : ""}`}
                          onClick={() => (active ? closeUsbDrive() : openUsbDrive(d))}
                          title={`Browse ${d.path} temporarily (not saved to library)`}
                        >
                          <HardDrive size={13} />
                          <span>{d.label} ({d.letter})</span>
                        </button>
                      );
                    })}
                    <button className="usb-refresh-btn" onClick={refreshRemovableDrives} title="Refresh drives"><RefreshCw size={13} /></button>
                  </div>
                )}

                {activeUsbDrive && (
                  <div className="usb-temp-banner">
                    <span><HardDrive size={14} /> Viewing temporary USB drive <strong>{activeUsbDrive.label} ({activeUsbDrive.letter})</strong> — not saved to library folders.</span>
                    <button className="small-btn" onClick={() => openUsbDrive(activeUsbDrive)}>Rescan Drive</button>
                  </div>
                )}

                <div className="filter-chips-bar video-tags-bar">
                  <button className={`filter-chip ${!onlyStarred && !activeTagFilter && !smartVideoFilter && !colorFilter && minStarFilter === 0 ? "active" : ""}`} onClick={() => { setOnlyStarred(false); setActiveTagFilter(null); setSmartVideoFilter(null); setColorFilter(null); setMinStarFilter(0); }}>All</button>
                  <button className={`filter-chip star-chip ${onlyStarred ? "active" : ""}`} onClick={() => setOnlyStarred((s) => !s)}><Star size={13} fill={onlyStarred ? "currentColor" : "none"} /> Favorites</button>
                  <button className={`filter-chip ${smartVideoFilter === "recent_added" ? "active" : ""}`} onClick={() => setSmartVideoFilter((f) => (f === "recent_added" ? null : "recent_added"))}><Clock size={12} /> Recently Added</button>
                  <button className={`filter-chip ${smartVideoFilter === "most_played" ? "active" : ""}`} onClick={() => setSmartVideoFilter((f) => (f === "most_played" ? null : "most_played"))}><Flame size={12} /> Most Played</button>
                  <button className={`filter-chip ${smartVideoFilter === "unwatched" ? "active" : ""}`} onClick={() => setSmartVideoFilter((f) => (f === "unwatched" ? null : "unwatched"))}><EyeOff size={12} /> Unwatched</button>
                  {customTags.map((t) => <button key={t} className={`filter-chip ${activeTagFilter === t ? "active" : ""}`} onClick={() => setActiveTagFilter(activeTagFilter === t ? null : t)}><Tag size={12} /> {t}</button>)}
                  {renderFilterMarksControls(colorFilter, setColorFilter, minStarFilter, setMinStarFilter)}
                  <button className="filter-chip add-tag-chip" onClick={() => openInputModal("Create Keyword Tag", "Enter tag name (e.g. Anime, 4K)...", "", "Create Tag", (name) => { if (!customTags.includes(name)) setCustomTags((prev) => [...prev, name]); })}><Plus size={13} /> New Tag</button>
                </div>

                {visibleSubfolders.length > 0 && (
                  <div
                    className={
                      currentFolderView === "details"
                        ? "details-table"
                        : currentFolderView === "list"
                        ? "folders-list-grid"
                        : currentFolderView === "content"
                        ? "folders-content-list"
                        : isCardGridLayout(currentFolderView)
                        ? `app-folders-thumb-grid grid-${currentFolderView}`
                        : "app-folders-grid"
                    }
                  >
                    {currentFolderView === "details" && (
                      <div className="details-row details-header folder-details">
                        {renderSortableCol("FOLDER NAME", "name", videoSort, setVideoSort)}
                        {renderSortableCol("VIDEOS", "size", videoSort, setVideoSort)}
                        {renderSortableCol("TAGS", "tags", videoSort, setVideoSort)}
                        <span>ACTIONS</span>
                      </div>
                    )}
                    {visibleSubfolders.map((fld) => {
                      const isStarred = starredIds.includes(fld.id);
                      const fTags = itemTags[fld.id] || [];
                      const previewThumb = getFirstFolderThumb(fld, thumbnails);
                      const isDropTarget = dragOverFolderId === fld.id;
                      const fldKey = `fld:${fld.id}`;
                      const isSelected = selectedVideoKeys.includes(fldKey);
                      const isFocused = focusedVideoTarget?.kind === "folder" && focusedVideoTarget.folder.id === fld.id;
                      const isRenaming = inlineRename?.key === fldKey;
                      const dropProps = {
                        "data-explorer-key": fldKey,
                        onClick: (e: React.MouseEvent) => {
                          if (isRenaming) return;
                          setFocusedVideoTarget({ kind: "folder", folder: fld });
                          if (e.ctrlKey || e.metaKey || e.shiftKey || videoMultiSelectMode) {
                            e.stopPropagation();
                            toggleVideoKeySelection(fldKey, e);
                            return;
                          }
                          navigateVideoFolder([...currentFolderPath, fld.id]);
                        },
                        ...getMiddleClickProps(() =>
                          enqueueViaMiddleClick(collectAppFolderVideos(fld), fld.name, "video")
                        ),
                        onContextMenu: (e: React.MouseEvent) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setFocusedVideoTarget({ kind: "folder", folder: fld });
                          setVideoContextMenu({
                            x: Math.min(e.clientX, window.innerWidth - 235),
                            y: Math.min(e.clientY, window.innerHeight - 290),
                            target: { kind: "folder", folder: fld },
                          });
                        },
                        onDragOver: (e: React.DragEvent) => { e.preventDefault(); setDragOverFolderId(fld.id); },
                        onDragLeave: () => setDragOverFolderId(null),
                        onDrop: (e: React.DragEvent) => { e.preventDefault(); if (draggedVideo) handleDropVideoOnFolder(draggedVideo, fld); },
                      };
                      const actionButtons = (
                        <div className="app-folder-actions" onClick={(e) => e.stopPropagation()}>
                          {(videoMultiSelectMode || selectedVideoKeys.length > 0) && (
                            <button
                              type="button"
                              className={isSelected ? "starred" : ""}
                              title={isSelected ? "Deselect folder" : "Select folder"}
                              onClick={(e) => toggleVideoKeySelection(fldKey, e)}
                            >
                              {isSelected ? <CheckSquare size={14} /> : <Square size={14} />}
                            </button>
                          )}
                          <button className={isStarred ? "starred" : ""} title="Star folder" onClick={() => toggleStar(fld.id)}><Star size={14} fill={isStarred ? "currentColor" : "none"} /></button>
                          <button title="Tags" onClick={() => setTagPickerFor({ id: fld.id, name: fld.name })}><Tag size={14} /></button>
                          <button title="Rename (F2)" onClick={() => startInlineRename({ key: fldKey, kind: "appFolder", value: fld.name, folderId: fld.id })}><Pencil size={13} /></button>
                          <button title="Copy" onClick={() => handleCopyFolder(fld)}><Copy size={13} /></button>
                          <button title="Remove folder from app" className="del" onClick={() => handleDeleteFolder(fld.id, fld.name)}><Trash2 size={13} /></button>
                        </div>
                      );

                      if (currentFolderView === "details") {
                        return (
                          <div key={fld.id} className={`details-row folder-details ${isDropTarget ? "drop-target" : ""} ${isSelected ? "selected-card" : ""} ${isFocused ? "focused-card" : ""}`} {...dropProps}>
                            <div className="details-name-cell">
                              <Folder size={17} className="app-folder-icon" />
                              {isRenaming ? renderInlineRenameInput() : <span className="app-folder-name">{fld.name}</span>}
                              {isStarred && <Star size={12} className="inline-star-badge" fill="currentColor" />}
                              {renderItemMarks(fld.id)}
                            </div>
                            <span className="details-muted">{fld.videos.length} videos</span>
                            <div className="details-tags-cell">
                              {fTags.length > 0 ? fTags.map((t) => <span key={t} className="mini-tag">{t}</span>) : <span className="details-muted">—</span>}
                            </div>
                            {actionButtons}
                          </div>
                        );
                      }

                      if (currentFolderView === "content") {
                        return (
                          <div key={fld.id} className={`folder-content-card ${isDropTarget ? "drop-target" : ""} ${isSelected ? "selected-card" : ""} ${isFocused ? "focused-card" : ""}`} {...dropProps}>
                            <div className="content-thumb-box">
                              {previewThumb ? <img src={previewThumb} alt={fld.name} /> : <div className="folder-thumb-empty"><Folder size={24} /></div>}
                            </div>
                            <div className="content-card-info">
                              <div className="app-folder-name">
                                {isRenaming ? renderInlineRenameInput() : fld.name} {isStarred && <Star size={12} className="inline-star-badge" fill="currentColor" />}
                                {renderItemMarks(fld.id)}
                              </div>
                              <div className="app-folder-meta">{fld.videos.length} {fld.videos.length === 1 ? "video" : "videos"} • Folder</div>
                              {fTags.length > 0 && <div className="item-tags-row">{fTags.map((t) => <span key={t} className="mini-tag">{t}</span>)}</div>}
                            </div>
                            {actionButtons}
                          </div>
                        );
                      }

                      if (isCardGridLayout(currentFolderView)) {
                        return (
                          <div key={fld.id} className={`folder-thumb-card ${isDropTarget ? "drop-target" : ""} ${isSelected ? "selected-card" : ""} ${isFocused ? "focused-card" : ""}`} {...dropProps}>
                            <div className="folder-thumb-preview">
                              {previewThumb ? <img src={previewThumb} alt={fld.name} /> : <div className="folder-thumb-empty"><Folder size={34} /></div>}
                              <span className="folder-count-badge"><Folder size={11} /> {fld.videos.length}</span>
                              <div className="card-hover-actions" onClick={(e) => e.stopPropagation()}>
                                {(videoMultiSelectMode || selectedVideoKeys.length > 0) && (
                                  <button type="button" className={isSelected ? "starred" : ""} title="Select" onClick={(e) => toggleVideoKeySelection(fldKey, e)}>
                                    {isSelected ? <CheckSquare size={14} /> : <Square size={14} />}
                                  </button>
                                )}
                                <button className={isStarred ? "starred" : ""} title="Star folder" onClick={() => toggleStar(fld.id)}><Star size={14} fill={isStarred ? "currentColor" : "none"} /></button>
                                <button title="Tags" onClick={() => setTagPickerFor({ id: fld.id, name: fld.name })}><Tag size={14} /></button>
                                <button title="Rename (F2)" onClick={() => startInlineRename({ key: fldKey, kind: "appFolder", value: fld.name, folderId: fld.id })}><Pencil size={13} /></button>
                                <button title="Copy" onClick={() => handleCopyFolder(fld)}><Copy size={13} /></button>
                                <button title="Remove folder from app" className="del" onClick={() => handleDeleteFolder(fld.id, fld.name)}><Trash2 size={13} /></button>
                              </div>
                            </div>
                            <div className="folder-thumb-body">
                              <div className="app-folder-name">
                                {isRenaming ? renderInlineRenameInput() : fld.name} {isStarred && <Star size={11} className="inline-star-badge" fill="currentColor" />}
                                {renderItemMarks(fld.id)}
                              </div>
                              {fTags.length > 0 && <div className="item-tags-row">{fTags.map((t) => <span key={t} className="mini-tag">{t}</span>)}</div>}
                            </div>
                          </div>
                        );
                      }

                      return (
                        <div key={fld.id} className={`app-folder-card ${currentFolderView === "list" ? "compact-list" : ""} ${isDropTarget ? "drop-target" : ""} ${isSelected ? "selected-card" : ""} ${isFocused ? "focused-card" : ""}`} {...dropProps}>
                          <div className="app-folder-left">
                            <Folder size={currentFolderView === "list" ? 17 : 22} className="app-folder-icon" />
                            <div className="app-folder-info">
                              <div className="app-folder-name">
                                {isRenaming ? renderInlineRenameInput() : fld.name} {isStarred && <Star size={11} className="inline-star-badge" fill="currentColor" />}
                                {renderItemMarks(fld.id)}
                              </div>
                              {currentFolderView !== "list" && (
                                <div className="app-folder-meta">{fld.videos.length} videos{fTags.length > 0 ? ` • ${fTags.join(", ")}` : ""}</div>
                              )}
                            </div>
                          </div>
                          {actionButtons}
                        </div>
                      );
                    })}
                  </div>
                )}

                {activeUsbDrive && usbScanning ? (
                  <div className="empty-state"><p>Scanning {activeUsbDrive.label} ({activeUsbDrive.letter})...</p></div>
                ) : videos.length === 0 && visibleSubfolders.length === 0 ? (
                  <div className="empty-state">
                    <Film size={48} className="empty-icon" />
                    <h2>{activeUsbDrive ? `No Videos on "${activeUsbDrive.label} (${activeUsbDrive.letter})"` : currentAppFolder ? `"${currentAppFolder.name}" is Empty` : "No Videos Found"}</h2>
                    <p>{activeUsbDrive ? "This drive has no supported video files, or switch to Music mode to browse audio." : onlyStarred || activeTagFilter ? "Try clearing your star or tag filters." : "Drag & drop videos, create a folder, or add a video file."}</p>
                    <div className="empty-actions">
                      {activeUsbDrive ? (
                        <button className="secondary-btn" onClick={closeUsbDrive}><ArrowLeft size={17} /> Back to Library</button>
                      ) : (
                        <>
                          <button className="primary-cta" onClick={() => handleAddMediaFiles("video")}><FilePlus size={17} /> Add Video File</button>
                          <button className="secondary-btn" onClick={handleAddFolder}><FolderPlus size={17} /> Add PC Folder</button>
                        </>
                      )}
                    </div>
                  </div>
                ) : (
                  <div
                    className={
                      currentVideoView === "details"
                        ? "details-table"
                        : currentVideoView === "list"
                        ? "videos-list-grid"
                        : currentVideoView === "content"
                        ? "videos-content-list"
                        : currentVideoView === "tiles"
                        ? "simple-videos-grid"
                        : `yt-grid grid-${currentVideoView}`
                    }
                  >
                    {currentVideoView === "details" && (
                      <div className="details-row details-header video-details">
                        {renderSortableCol("NAME", "name", videoSort, setVideoSort)}
                        <span>FOLDER</span>
                        {renderSortableCol("TYPE", "type", videoSort, setVideoSort)}
                        {renderSortableCol("SIZE", "size", videoSort, setVideoSort)}
                        {renderSortableCol("DATE", "date", videoSort, setVideoSort)}
                        {renderSortableCol("TAGS", "tags", videoSort, setVideoSort)}
                        <span>ACTIONS</span>
                      </div>
                    )}
                    {videos.map((v) => {
                      const isStarred = starredIds.includes(v.path);
                      const vTags = itemTags[v.path] || [];
                      const vidKey = `vid:${v.path}`;
                      const isSelected = selectedVideoKeys.includes(vidKey);
                      const isFocused = focusedVideoTarget?.kind === "video" && focusedVideoTarget.video.path === v.path;
                      const isRenaming = inlineRename?.key === vidKey;
                      const addedTs = mediaStats.firstSeenAt[v.path] || v.added_at || 0;
                      const dateLabel = addedTs ? new Date(addedTs * 1000).toLocaleDateString() : "—";
                      const itemDragProps = {
                        "data-explorer-key": vidKey,
                        draggable: !activeUsbDrive && !isRenaming,
                        onDragStart: (e: React.DragEvent) => {
                          if (activeUsbDrive || isRenaming) return;
                          internalDragActiveRef.current = true;
                          e.dataTransfer.setData("application/x-vmp-internal", "1");
                          e.dataTransfer.setData("text/plain", v.path);
                          e.dataTransfer.effectAllowed = "copyMove";
                          setDraggedVideo(v);
                        },
                        onDragEnd: clearAllDragStates,
                        onClick: (e: React.MouseEvent) => {
                          if (isRenaming) return;
                          setFocusedVideoTarget({ kind: "video", video: v });
                          if (e.ctrlKey || e.metaKey || e.shiftKey || videoMultiSelectMode) {
                            e.stopPropagation();
                            toggleVideoKeySelection(vidKey, e);
                            return;
                          }
                          playVideo(v, 0, Boolean(activeUsbDrive));
                        },
                        ...getMiddleClickProps(() => enqueueViaMiddleClick([v], undefined, "video")),
                        onContextMenu: (e: React.MouseEvent) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setFocusedVideoTarget({ kind: "video", video: v });
                          setVideoContextMenu({
                            x: Math.min(e.clientX, window.innerWidth - 235),
                            y: Math.min(e.clientY, window.innerHeight - 340),
                            target: { kind: "video", video: v },
                          });
                        },
                      };
                      const rowActions = (
                        <div className="app-folder-actions" onClick={(e) => e.stopPropagation()}>
                          {(videoMultiSelectMode || selectedVideoKeys.length > 0) && (
                            <button
                              type="button"
                              className={isSelected ? "starred" : ""}
                              title={isSelected ? "Deselect" : "Select"}
                              onClick={(e) => toggleVideoKeySelection(vidKey, e)}
                            >
                              {isSelected ? <CheckSquare size={14} /> : <Square size={14} />}
                            </button>
                          )}
                          <button title="Open in File Explorer" onClick={() => openInExplorerForPath(v.path)}><FolderOpen size={14} /></button>
                          {!activeUsbDrive && (
                            <>
                              <button className={isStarred ? "starred" : ""} title="Star video" onClick={() => toggleStar(v.path)}><Star size={14} fill={isStarred ? "currentColor" : "none"} /></button>
                              <button title="Assign tags" onClick={() => setTagPickerFor({ id: v.path, name: v.name })}><Tag size={14} /></button>
                              <button title="Convert / Extract Audio" onClick={() => openConverterTool(v.path, "extract_audio")}><ArrowLeftRight size={14} /></button>
                              <button className="del" title="Remove from app" onClick={() => handleRemoveVideoFromApp(v)}><Trash2 size={14} /></button>
                            </>
                          )}
                        </div>
                      );

                      if (currentVideoView === "details") {
                        return (
                          <div key={v.path} className={`details-row video-details ${draggedVideo?.path === v.path ? "dragging" : ""} ${isSelected ? "selected-card" : ""} ${isFocused ? "focused-card" : ""}`} {...itemDragProps}>
                            <div className="details-name-cell">
                              <div className="details-mini-thumb">{thumbnails[v.path] ? <img src={thumbnails[v.path]} alt={v.name} /> : <Film size={14} />}</div>
                              {isRenaming ? renderInlineRenameInput() : <span className="simple-video-name">{v.name}</span>}
                              {isStarred && <Star size={12} className="inline-star-badge" fill="currentColor" />}
                              {renderItemMarks(v.path)}
                            </div>
                            <span className="details-muted">{v.folder}</span>
                            <span><span className="format-pill">{v.ext}</span></span>
                            <span className="details-muted">{v.size_mb} MB</span>
                            <span className="details-muted">{dateLabel}</span>
                            <div className="details-tags-cell">
                              {vTags.length > 0 ? vTags.map((t) => <span key={t} className="mini-tag">{t}</span>) : <span className="details-muted">—</span>}
                            </div>
                            {rowActions}
                          </div>
                        );
                      }

                      if (currentVideoView === "list") {
                        return (
                          <div key={v.path} className={`simple-video-card compact-list ${draggedVideo?.path === v.path ? "dragging" : ""} ${isSelected ? "selected-card" : ""} ${isFocused ? "focused-card" : ""}`} {...itemDragProps}>
                            <div className="simple-video-left">
                              <Film size={15} className="app-folder-icon" />
                              {isRenaming ? renderInlineRenameInput() : <span className="simple-video-name">{v.name}</span>}
                              <span className="format-pill">{v.ext}</span>
                              {isStarred && <Star size={11} className="inline-star-badge" fill="currentColor" />}
                              {renderItemMarks(v.path)}
                            </div>
                            {rowActions}
                          </div>
                        );
                      }

                      if (currentVideoView === "content") {
                        return (
                          <div
                            key={v.path}
                            className={`video-content-card ${draggedVideo?.path === v.path ? "dragging" : ""} ${isSelected ? "selected-card" : ""} ${isFocused ? "focused-card" : ""}`}
                            onMouseEnter={() => startVideoHoverPreview(v)}
                            onMouseLeave={() => stopVideoHoverPreview(v.path)}
                            {...itemDragProps}
                          >
                            <div className="content-thumb-box video">
                              {thumbnails[v.path] ? <img src={thumbnails[v.path]} alt={v.name} /> : <div className="thumb-placeholder"><Film size={22} /></div>}
                              {renderVideoPreviewOverlay(v)}
                              <span className="ext-tag">{v.ext}</span>
                            </div>
                            <div className="content-card-info">
                              <div className="simple-video-name">
                                {isRenaming ? renderInlineRenameInput() : v.name} {isStarred && <Star size={12} className="inline-star-badge" fill="currentColor" />}
                                {renderItemMarks(v.path)}
                              </div>
                              <div className="simple-video-meta">{v.folder} • {v.size_mb} MB{resumePositions[v.path] ? ` • Resume ${formatTime(resumePositions[v.path].position)}` : ""}{mediaStats.playCounts[v.path] ? ` • ${mediaStats.playCounts[v.path]} plays` : ""}</div>
                              {vTags.length > 0 && <div className="item-tags-row">{vTags.map((t) => <span key={t} className="mini-tag">{t}</span>)}</div>}
                            </div>
                            {rowActions}
                          </div>
                        );
                      }

                      if (currentVideoView === "tiles") {
                        return (
                          <div
                            key={v.path}
                            className={`simple-video-card ${draggedVideo?.path === v.path ? "dragging" : ""} ${isSelected ? "selected-card" : ""} ${isFocused ? "focused-card" : ""}`}
                            onMouseEnter={() => startVideoHoverPreview(v)}
                            onMouseLeave={() => stopVideoHoverPreview(v.path)}
                            {...itemDragProps}
                          >
                            <div className="simple-video-left">
                              <div className="simple-video-thumb">
                                {thumbnails[v.path] ? <img src={thumbnails[v.path]} alt={v.name} /> : <div className="thumb-placeholder"><Film size={16} /></div>}
                                {renderVideoPreviewOverlay(v)}
                              </div>
                              <div className="simple-video-info">
                                <div className="simple-video-name">
                                  {isRenaming ? renderInlineRenameInput() : v.name} {isStarred && <Star size={11} className="inline-star-badge" fill="currentColor" />}
                                  {renderItemMarks(v.path)}
                                </div>
                                <div className="simple-video-meta">{v.folder} • {v.ext} • {v.size_mb} MB{resumePositions[v.path] ? ` • Resume ${formatTime(resumePositions[v.path].position)}` : ""}{mediaStats.playCounts[v.path] ? ` • ${mediaStats.playCounts[v.path]} plays` : ""}</div>
                                {vTags.length > 0 && <div className="item-tags-row">{vTags.map((t) => <span key={t} className="mini-tag">{t}</span>)}</div>}
                              </div>
                            </div>
                            {rowActions}
                          </div>
                        );
                      }

                      return (
                        <div
                          key={v.path}
                          className={`yt-card ${draggedVideo?.path === v.path ? "dragging" : ""} ${isSelected ? "selected-card" : ""} ${isFocused ? "focused-card" : ""}`}
                          onMouseEnter={() => startVideoHoverPreview(v)}
                          onMouseLeave={() => stopVideoHoverPreview(v.path)}
                          {...itemDragProps}
                        >
                          <div className="yt-thumb">
                            {thumbnails[v.path] ? <img src={thumbnails[v.path]} alt={v.name} /> : <div className="thumb-placeholder"><Film size={32} /></div>}
                            {renderVideoPreviewOverlay(v)}
                            <span className="ext-tag">{v.ext}</span>
                            {resumePositions[v.path] && resumePositions[v.path].duration > 0 && (
                              <>
                                <span className="resume-pill">Resume {formatTime(resumePositions[v.path].position)}</span>
                                <div className="thumb-resume-bar">
                                  <div
                                    className="thumb-resume-fill"
                                    style={{ width: `${Math.min(100, (resumePositions[v.path].position / resumePositions[v.path].duration) * 100)}%` }}
                                  />
                                </div>
                              </>
                            )}
                            <div className="card-hover-actions" onClick={(e) => e.stopPropagation()}>
                              {(videoMultiSelectMode || selectedVideoKeys.length > 0) && (
                                <button type="button" className={isSelected ? "starred" : ""} title="Select" onClick={(e) => toggleVideoKeySelection(vidKey, e)}>
                                  {isSelected ? <CheckSquare size={14} /> : <Square size={14} />}
                                </button>
                              )}
                              <button title="Open in File Explorer" onClick={() => openInExplorerForPath(v.path)}><FolderOpen size={14} /></button>
                              {!activeUsbDrive && (
                                <>
                                  <button className={isStarred ? "starred" : ""} title="Star video" onClick={() => toggleStar(v.path)}><Star size={14} fill={isStarred ? "currentColor" : "none"} /></button>
                                  <button title="Assign tags" onClick={() => setTagPickerFor({ id: v.path, name: v.name })}><Tag size={14} /></button>
                                  <button title="Convert / Extract Audio" onClick={() => openConverterTool(v.path, "extract_audio")}><ArrowLeftRight size={14} /></button>
                                  <button className="del" title="Remove from app" onClick={() => handleRemoveVideoFromApp(v)}><Trash2 size={14} /></button>
                                </>
                              )}
                            </div>
                          </div>
                          <div className="yt-card-body">
                            <div className="yt-avatar">{v.folder.charAt(0).toUpperCase()}</div>
                            <div className="yt-card-text">
                              <div className="yt-title">
                                {isRenaming ? renderInlineRenameInput() : v.name} {isStarred && <Star size={11} className="inline-star-badge" fill="currentColor" />}
                                {renderItemMarks(v.path)}
                              </div>
                              <div className="yt-sub">{v.folder} • {v.size_mb} MB{mediaStats.playCounts[v.path] ? ` • ${mediaStats.playCounts[v.path]} plays` : ""}</div>
                              {vTags.length > 0 && <div className="item-tags-row">{vTags.map((t) => <span key={t} className="mini-tag">{t}</span>)}</div>}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
                </div>
              </div>
            )}

            {!compactMiniPlayer && mode === "music" && (() => {
              const effectiveSidebarW = musicSidebarCollapsed ? 70 : musicSidebarWidth;
              const folderIdsSet = new Set(playlistFolders.map((f) => f.id));
              const ungroupedPlaylists = playlists.filter((p) => !p.folderId || !folderIdsSet.has(p.folderId));
              const pinnedEntries = pinnedMusicItems
                .map((pinId) => {
                  if (pinId.startsWith("PL:")) {
                    const pl = playlists.find((p) => p.id === pinId.slice(3));
                    return pl ? { type: "playlist" as const, pinId, pl } : null;
                  }
                  if (pinId.startsWith("FLD:")) {
                    const fldName = pinId.slice(4);
                    const info = musicFolderStats.byName.get(fldName);
                    return info ? { type: "folder" as const, pinId, info } : null;
                  }
                  return null;
                })
                .filter((x): x is NonNullable<typeof x> => Boolean(x));

              const renderPlaylistRow = (pl: MusicPlaylist, nested = false) => {
                const plStarred = starredIds.includes(pl.id);
                const plPinned = pinnedMusicItems.includes(`PL:${pl.id}`);
                const plTags = itemTags[pl.id] || [];
                return (
                  <div
                    key={pl.id}
                    className={`sidebar-pl-row ${nested ? "nested" : ""} ${draggedPlaylistId === pl.id ? "dragging-pl" : ""}`}
                    draggable
                    onDragStart={(e) => {
                      internalDragActiveRef.current = true;
                      setDraggedPlaylistId(pl.id);
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/vmp-playlist", pl.id);
                    }}
                    onDragEnd={clearAllDragStates}
                  >
                    <button
                      className={`sidebar-item ${musicFilter === `PL:${pl.id}` ? "active" : ""} ${dragOverPlaylistId === pl.id ? "drag-over" : ""}`}
                      onClick={() => { closeUsbDrive(); setMusicFilter(`PL:${pl.id}`); }}
                      {...getMiddleClickProps(() => {
                        const plTracks = pl.trackPaths.map((p) => fileByPath.get(p)).filter((x): x is MediaFile => Boolean(x));
                        enqueueViaMiddleClick(plTracks, pl.name, "music");
                      })}
                      title={`${pl.name} (${pl.trackPaths.length} tracks)`}
                      onDragOver={(e) => {
                        if (!isInternalDragEvent(e) || (!draggedTrack && !draggedVideo)) return;
                        e.preventDefault();
                        setDragOverPlaylistId(pl.id);
                      }}
                      onDragLeave={() => setDragOverPlaylistId(null)}
                      onDrop={(e) => {
                        if (!isInternalDragEvent(e)) return;
                        e.preventDefault();
                        const item = draggedTrack || draggedVideo;
                        clearAllDragStates();
                        if (item) handleDropItemOnPlaylist(item, pl);
                      }}
                    >
                      <ListMusic size={15} />
                      {inlineRename?.key === `pl:${pl.id}` ? renderInlineRenameInput() : <span>{pl.name}</span>}
                      {plTags.length > 0 && <span className="sidebar-tag-dot" title={plTags.join(", ")}>#{plTags.length}</span>}
                      <span className="sidebar-count">{pl.trackPaths.length}</span>
                    </button>
                    <div className="sidebar-pl-actions">
                      <button className={`sidebar-del-btn ${plPinned ? "pinned" : ""}`} title={plPinned ? "Unpin from top" : "Pin to top"} onClick={() => togglePinMusicItem(`PL:${pl.id}`)}>{plPinned ? <PinOff size={12} /> : <Pin size={12} />}</button>
                      <button className="sidebar-del-btn" title="Move playlist to folder" onClick={() => setMovePlModal(pl)}><FolderInput size={12} /></button>
                      <button className={`sidebar-del-btn ${plStarred ? "starred" : ""}`} title="Star playlist" onClick={() => toggleStar(pl.id)}><Star size={12} fill={plStarred ? "currentColor" : "none"} /></button>
                      <button className="sidebar-del-btn" title="Tag playlist" onClick={() => setTagPickerFor({ id: pl.id, name: pl.name })}><Tag size={12} /></button>
                      <button className="sidebar-del-btn" title="Rename playlist (F2)" onClick={() => (!musicSidebarCollapsed ? startInlineRename({ key: `pl:${pl.id}`, kind: "playlist", value: pl.name, folderId: pl.id }) : handleRenamePlaylist(pl.id, pl.name))}><Pencil size={12} /></button>
                      <button className="sidebar-del-btn" title="Delete playlist" onClick={() => handleDeletePlaylist(pl.id, pl.name)}><Trash2 size={12} /></button>
                    </div>
                  </div>
                );
              };

              const isSectionOpen = (key: string) => musicSidebarCollapsed || !collapsedSidebarSections[key];
              const showGroup = (chips: SidebarCategoryChip[]) => sidebarCategoryChip === "all" || chips.includes(sidebarCategoryChip);
              const renderSectionDropdown = (key: string, label: string, rightActions?: React.ReactNode, draggableSection = false) => (
                <div
                  className="sidebar-label-row sidebar-dropdown-toggle"
                  role="button"
                  tabIndex={0}
                  draggable={draggableSection && !musicSidebarCollapsed}
                  onDragStart={(e) => {
                    if (!draggableSection || musicSidebarCollapsed) return;
                    e.stopPropagation();
                    internalDragActiveRef.current = true;
                    setDraggedSidebarSection(key);
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/vmp-sidebar-section", key);
                  }}
                  onDragEnd={clearAllDragStates}
                  onClick={() => toggleSidebarSection(key)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      toggleSidebarSection(key);
                    }
                  }}
                  title={draggableSection ? `${collapsedSidebarSections[key] ? "Show" : "Hide"} ${label} • Drag to reorder section` : (collapsedSidebarSections[key] ? `Show ${label}` : `Hide ${label}`)}
                >
                  <span className="sidebar-dropdown-title">
                    {draggableSection && !musicSidebarCollapsed && <GripHorizontal size={11} className="sidebar-section-grip" />}
                    {collapsedSidebarSections[key] ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                    <span>{label}</span>
                  </span>
                  {rightActions && (
                    <div className="sidebar-label-actions" onClick={(e) => e.stopPropagation()}>
                      {rightActions}
                    </div>
                  )}
                </div>
              );

              const wrapDraggableSection = (key: string, body: React.ReactNode) => {
                const isDragged = draggedSidebarSection === key;
                const dropPos = dragOverSidebarSection?.key === key ? dragOverSidebarSection.pos : null;
                return (
                  <div
                    key={key}
                    className={`sidebar-section ${isDragged ? "section-dragging" : ""} ${dropPos === "before" ? "section-drop-before" : dropPos === "after" ? "section-drop-after" : ""}`}
                    onDragOver={(e) => {
                      if (!isInternalDragEvent(e) || !draggedSidebarSection || draggedSidebarSection === key) return;
                      e.preventDefault();
                      setDragOverSidebarSection({ key, pos: getDropPosition(e) });
                    }}
                    onDragLeave={() => setDragOverSidebarSection((cur) => (cur?.key === key ? null : cur))}
                    onDrop={(e) => {
                      if (!isInternalDragEvent(e) || !draggedSidebarSection) return;
                      e.preventDefault();
                      const fromKey = draggedSidebarSection;
                      const pos = getDropPosition(e);
                      clearAllDragStates();
                      reorderSidebarSections(fromKey, key, pos);
                    }}
                  >
                    {body}
                  </div>
                );
              };

              const renderSidebarSection = (sectionKey: string) => {
                if (sectionKey === "library" && showGroup(["collections"])) {
                  return wrapDraggableSection(
                    "library",
                    <>
                      {renderSectionDropdown("library", "YOUR LIBRARY", undefined, true)}
                      {isSectionOpen("library") && (
                        <>
                          <button className={`sidebar-item ${musicFilter === "ALL" ? "active" : ""}`} onClick={() => { closeUsbDrive(); setMusicFilter("ALL"); }} title="All Media (Music + Videos)"><ListMusic size={16} /><span>All Media (Music + Videos)</span><span className="sidebar-count">{allSongs.length}</span></button>
                          <button className={`sidebar-item ${musicFilter === "TYPE:AUDIO" ? "active" : ""}`} onClick={() => { closeUsbDrive(); setMusicFilter("TYPE:AUDIO"); }} title="Music Only"><Music size={16} /><span>Music Only</span><span className="sidebar-count">{audioOnlyItems.length}</span></button>
                          <button className={`sidebar-item ${musicFilter === "TYPE:VIDEO" ? "active" : ""}`} onClick={() => { closeUsbDrive(); setMusicFilter("TYPE:VIDEO"); }} title="Videos Only"><Film size={16} /><span>Videos Only</span><span className="sidebar-count">{videoOnlyItems.length}</span></button>
                          <button className={`sidebar-item ${musicFilter === "LIKED" ? "active" : ""}`} onClick={() => { closeUsbDrive(); setMusicFilter("LIKED"); }} title="Favorites / Liked"><Heart size={16} /><span>Favorites / Liked</span><span className="sidebar-count">{likedPaths.length}</span></button>
                          <button className="sidebar-item" onClick={() => handleAddMediaFiles("audio")} title="Add Music File"><FileAudio size={16} /><span>Add Music File</span></button>
                          <button className="sidebar-item" onClick={() => handleAddMediaFiles("video")} title="Add Video File"><FilePlus size={16} /><span>Add Video File</span></button>
                          <button className="sidebar-item" onClick={handleAddFolder} title="Add Folder"><FolderPlus size={16} /><span>Add Folder</span></button>
                        </>
                      )}
                    </>
                  );
                }

                if (sectionKey === "playlists" && showGroup(["playlists"])) {
                  return wrapDraggableSection(
                    "playlists",
                    <>
                      {renderSectionDropdown(
                        "playlists",
                        "PLAYLISTS",
                        <>
                          <button className="sidebar-add-btn" onClick={handleCreatePlaylistFolder} title="New Playlist Folder"><FolderPlus size={13} /></button>
                          <button className="sidebar-add-btn" onClick={() => createPlaylistInFolder(null)} title="Create Playlist"><Plus size={14} /></button>
                        </>,
                        true
                      )}
                      {isSectionOpen("playlists") && (
                        <>
                          {playlistFolders.map((folder) => {
                            const folderPlaylists = playlists.filter((p) => p.folderId === folder.id);
                            const isExpanded = folder.expanded !== false;
                            return (
                              <div
                                key={folder.id}
                                className={`playlist-folder-block ${dragOverPlFolderId === folder.id ? "drag-over" : ""}`}
                                onDragOver={(e) => {
                                  if (!isInternalDragEvent(e) || !draggedPlaylistId) return;
                                  e.preventDefault();
                                  setDragOverPlFolderId(folder.id);
                                }}
                                onDragLeave={() => setDragOverPlFolderId((cur) => (cur === folder.id ? null : cur))}
                                onDrop={(e) => {
                                  if (!isInternalDragEvent(e) || !draggedPlaylistId) return;
                                  e.preventDefault();
                                  const plId = draggedPlaylistId;
                                  clearAllDragStates();
                                  assignPlaylistToFolder(plId, folder.id);
                                }}
                              >
                                <div className="sidebar-pl-row playlist-folder-header">
                                  <button
                                    className="sidebar-item folder-toggle-item"
                                    onClick={() => togglePlaylistFolderExpanded(folder.id)}
                                    title={`${folder.name} (${folderPlaylists.length} ${folderPlaylists.length === 1 ? "playlist" : "playlists"})`}
                                  >
                                    {!musicSidebarCollapsed && (isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />)}
                                    <Folder size={15} />
                                    <span>{folder.name}</span>
                                    <span className="sidebar-count">{folderPlaylists.length}</span>
                                  </button>
                                  <div className="sidebar-pl-actions">
                                    <button className="sidebar-del-btn" title="New playlist in folder" onClick={() => createPlaylistInFolder(folder.id)}><Plus size={12} /></button>
                                    <button className="sidebar-del-btn" title="Rename folder" onClick={() => handleRenamePlaylistFolder(folder.id, folder.name)}><Pencil size={12} /></button>
                                    <button className="sidebar-del-btn" title="Delete folder" onClick={() => handleDeletePlaylistFolder(folder.id, folder.name)}><Trash2 size={12} /></button>
                                  </div>
                                </div>
                                {isExpanded && !musicSidebarCollapsed && (
                                  <div className="playlist-folder-children">
                                    {folderPlaylists.length === 0 ? (
                                      <div className="sidebar-empty-hint">Drag a playlist here or click +</div>
                                    ) : (
                                      folderPlaylists.map((pl) => renderPlaylistRow(pl, true))
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}

                          <div
                            className={`playlist-root-drop ${dragOverPlFolderId === "UNGROUPED" ? "drag-over" : ""}`}
                            onDragOver={(e) => {
                              if (!isInternalDragEvent(e) || !draggedPlaylistId) return;
                              e.preventDefault();
                              setDragOverPlFolderId("UNGROUPED");
                            }}
                            onDragLeave={() => setDragOverPlFolderId((cur) => (cur === "UNGROUPED" ? null : cur))}
                            onDrop={(e) => {
                              if (!isInternalDragEvent(e) || !draggedPlaylistId) return;
                              e.preventDefault();
                              const plId = draggedPlaylistId;
                              clearAllDragStates();
                              assignPlaylistToFolder(plId, null);
                            }}
                          >
                            {playlists.length === 0 && playlistFolders.length === 0 ? (
                              <div className="sidebar-empty-hint">No playlists yet</div>
                            ) : (
                              ungroupedPlaylists.map((pl) => renderPlaylistRow(pl, false))
                            )}
                          </div>
                        </>
                      )}
                    </>
                  );
                }

                if (sectionKey === "folder:mixed" || sectionKey === "folder:music" || sectionKey === "folder:video") {
                  const grp =
                    sectionKey === "folder:music"
                      ? { key: "folder:music", title: "MUSIC ONLY FOLDERS", items: musicFolderStats.musicOnly, chips: ["folders", "albums"] as SidebarCategoryChip[] }
                      : sectionKey === "folder:video"
                      ? { key: "folder:video", title: "VIDEO ONLY FOLDERS", items: musicFolderStats.videoOnly, chips: ["folders"] as SidebarCategoryChip[] }
                      : { key: "folder:mixed", title: "MIXED & OTHER FOLDERS", items: musicFolderStats.mixed, chips: ["folders", "albums"] as SidebarCategoryChip[] };
                  if (grp.items.length === 0 || !showGroup(grp.chips)) return null;
                  return wrapDraggableSection(
                    grp.key,
                    <>
                      {renderSectionDropdown(grp.key, grp.title, undefined, true)}
                      {isSectionOpen(grp.key) && grp.items.map((info) => {
                        const folder = info.name;
                        const display = musicFolderAliases[folder] || folder;
                        const mFolderId = `musicFolder:${folder}`;
                        const mfPinned = pinnedMusicItems.includes(`FLD:${folder}`);
                        const mfStarred = starredIds.includes(mFolderId);
                        const mfTags = itemTags[mFolderId] || [];
                        return (
                          <div key={folder} className="sidebar-pl-row">
                            <button
                              className={`sidebar-item ${musicFilter === folder ? "active" : ""}`}
                              onClick={() => { closeUsbDrive(); setMusicFilter(folder); }}
                              {...getMiddleClickProps(() => {
                                const fldTracks = allSongs.filter((s) => s.folder === folder);
                                enqueueViaMiddleClick(fldTracks, display, "music");
                              })}
                              title={`${display} • ${info.audioCount} audio, ${info.videoCount} video${info.exts.length ? ` (${info.exts.join(", ")})` : ""}`}
                            >
                              {info.category === "video" ? <Film size={15} /> : info.category === "music" ? <Music size={15} /> : <Folder size={15} />}
                              <span>{display}</span>
                              {info.exts.length > 0 && <span className="sidebar-ext-chip">{info.exts[0]}</span>}
                              {mfTags.length > 0 && <span className="sidebar-tag-dot" title={mfTags.join(", ")}>#{mfTags.length}</span>}
                              <span className="sidebar-count">{info.totalCount}</span>
                            </button>
                            <div className="sidebar-pl-actions">
                              <button className={`sidebar-del-btn ${mfPinned ? "pinned" : ""}`} title={mfPinned ? "Unpin from top" : "Pin to top"} onClick={() => togglePinMusicItem(`FLD:${folder}`)}>{mfPinned ? <PinOff size={12} /> : <Pin size={12} />}</button>
                              <button className={`sidebar-del-btn ${mfStarred ? "starred" : ""}`} title="Star folder" onClick={() => toggleStar(mFolderId)}><Star size={12} fill={mfStarred ? "currentColor" : "none"} /></button>
                              <button className="sidebar-del-btn" title="Tag folder" onClick={() => setTagPickerFor({ id: mFolderId, name: display })}><Tag size={12} /></button>
                              <button className="sidebar-del-btn" title="Rename folder" onClick={() => handleRenameMusicFolder(folder)}><Pencil size={12} /></button>
                              <button className="sidebar-del-btn" title="Remove folder" onClick={() => handleRemoveMusicFolder(folder)}><Trash2 size={12} /></button>
                            </div>
                          </div>
                        );
                      })}
                    </>
                  );
                }

                if (sectionKey === "fileTypes" && musicFileTypeStats.length > 0 && showGroup(["collections", "folders"])) {
                  return wrapDraggableSection(
                    "fileTypes",
                    <>
                      {renderSectionDropdown("fileTypes", "BY FILE TYPE (FOLDERS & MEDIA)", undefined, true)}
                      {isSectionOpen("fileTypes") && musicFileTypeStats.map((ft) => (
                        <button
                          key={ft.ext}
                          className={`sidebar-item ${musicFilter === `EXT:${ft.ext}` ? "active" : ""}`}
                          onClick={() => { closeUsbDrive(); setMusicFilter(`EXT:${ft.ext}`); }}
                          title={`${ft.count} .${ft.ext} files across ${ft.folderCount} folders`}
                        >
                          {ft.kind === "video" ? <Film size={14} /> : <FileAudio size={14} />}
                          <span>.{ft.ext} ({ft.folderCount} {ft.folderCount === 1 ? "folder" : "folders"})</span>
                          <span className="sidebar-count">{ft.count}</span>
                        </button>
                      ))}
                    </>
                  );
                }

                if (sectionKey === "smart" && showGroup(["collections"])) {
                  return wrapDraggableSection(
                    "smart",
                    <>
                      {renderSectionDropdown("smart", "SMART COLLECTIONS", undefined, true)}
                      {isSectionOpen("smart") && (
                        <>
                          <button className={`sidebar-item ${musicFilter === "SMART:RECENT_PLAYED" ? "active" : ""}`} onClick={() => { closeUsbDrive(); setMusicFilter("SMART:RECENT_PLAYED"); }} title="Recently Played"><History size={15} /><span>Recently Played</span><span className="sidebar-count">{recentMusic.length}</span></button>
                          <button className={`sidebar-item ${musicFilter === "SMART:RECENT_ADDED" ? "active" : ""}`} onClick={() => { closeUsbDrive(); setMusicFilter("SMART:RECENT_ADDED"); }} title="Recently Added"><Clock size={15} /><span>Recently Added</span><span className="sidebar-count">{Math.min(50, allSongs.length)}</span></button>
                          <button className={`sidebar-item ${musicFilter === "SMART:MOST_PLAYED" ? "active" : ""}`} onClick={() => { closeUsbDrive(); setMusicFilter("SMART:MOST_PLAYED"); }} title="Most Played"><Flame size={15} /><span>Most Played</span><span className="sidebar-count">{allSongs.filter((s) => (mediaStats.playCounts[s.path] || 0) > 0).length}</span></button>
                        </>
                      )}
                    </>
                  );
                }

                if (sectionKey === "artists" && sidebarCategoryChip === "artists") {
                  return wrapDraggableSection(
                    "artists",
                    <>
                      {renderSectionDropdown("artists", `ARTISTS (${musicArtists.length})`, undefined, true)}
                      {isSectionOpen("artists") && (
                        musicArtists.length === 0 ? (
                          <div className="sidebar-empty-hint">No Artist ID3 tags indexed yet — play or browse audio tracks to populate artists.</div>
                        ) : (
                          musicArtists.map((art) => (
                            <button
                              key={art.name}
                              className={`sidebar-item ${musicFilter === `ARTIST:${art.name}` ? "active" : ""}`}
                              onClick={() => { closeUsbDrive(); setMusicFilter(`ARTIST:${art.name}`); }}
                              title={`${art.name} (${art.count} tracks)`}
                            >
                              <User size={15} />
                              <span>{art.name}</span>
                              <span className="sidebar-count">{art.count}</span>
                            </button>
                          ))
                        )
                      )}
                    </>
                  );
                }

                if (sectionKey === "albums" && sidebarCategoryChip === "albums") {
                  return wrapDraggableSection(
                    "albums",
                    <>
                      {renderSectionDropdown("albums", `ALBUMS (${musicAlbums.length})`, undefined, true)}
                      {isSectionOpen("albums") && (
                        musicAlbums.length === 0 ? (
                          <div className="sidebar-empty-hint">No Album tags found yet — folder albums are listed below.</div>
                        ) : (
                          musicAlbums.map((alb) => (
                            <button
                              key={alb.name}
                              className={`sidebar-item ${musicFilter === `ALBUM:${alb.name}` ? "active" : ""}`}
                              onClick={() => { closeUsbDrive(); setMusicFilter(`ALBUM:${alb.name}`); }}
                              title={alb.artist ? `${alb.name} — ${alb.artist} (${alb.count} tracks)` : `${alb.name} (${alb.count} tracks)`}
                            >
                              <Disc size={15} />
                              <span>{alb.name}</span>
                              <span className="sidebar-count">{alb.count}</span>
                            </button>
                          ))
                        )
                      )}
                    </>
                  );
                }

                if (sectionKey === "usb" && removableDrives.length > 0 && showGroup(["folders"])) {
                  return wrapDraggableSection(
                    "usb",
                    <>
                      {renderSectionDropdown(
                        "usb",
                        "USB DRIVES (TEMP)",
                        <button className="sidebar-add-btn" onClick={refreshRemovableDrives} title="Refresh Drives"><RefreshCw size={12} /></button>,
                        true
                      )}
                      {isSectionOpen("usb") && removableDrives.map((drive) => (
                        <div key={drive.path} className="sidebar-pl-row">
                          <button
                            className={`sidebar-item ${musicFilter === `USB:${drive.path}` ? "active" : ""}`}
                            onClick={() => openUsbDrive(drive, "music")}
                            title={`Browse ${drive.path} temporarily without adding to library`}
                          >
                            <HardDrive size={15} /><span>{drive.label} ({drive.letter})</span>
                          </button>
                        </div>
                      ))}
                    </>
                  );
                }

                return null;
              };

              return (
              <div
                className={`music-layout ${queuePanelOpen || nowPlayingPanelOpen ? "with-queue" : ""} ${isResizingSidebar ? "resizing" : ""} ${settings.musicAmbientGlow && coverColors && activeTrack ? "has-cover-glow" : ""}`}
                style={{
                  "--music-sidebar-w": `${effectiveSidebarW}px`,
                  ...(settings.musicAmbientGlow && coverColors && activeTrack
                    ? {
                        "--cover-glow-rgb": coverColors.primaryRgb,
                        "--cover-accent-rgb": coverColors.accentRgb,
                      }
                    : {}),
                } as React.CSSProperties}
              >
                <aside className={`music-sidebar ${musicSidebarCollapsed ? "collapsed" : ""} ${isResizingSidebar ? "resizing" : ""}`}>
                  <div className="sidebar-lib-header">
                    <button
                      type="button"
                      className="sidebar-collapse-btn"
                      onClick={() => setMusicSidebarCollapsed((c) => !c)}
                      title={musicSidebarCollapsed ? "Expand Your Library sidebar" : "Collapse Your Library sidebar"}
                    >
                      {musicSidebarCollapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
                      {!musicSidebarCollapsed && <span>Your Library</span>}
                    </button>
                    {!musicSidebarCollapsed && (
                      <div className="sidebar-lib-header-actions">
                        <button type="button" className="sidebar-add-btn" onClick={() => createPlaylistInFolder(null)} title="Create Playlist"><Plus size={14} /></button>
                        <button type="button" className="sidebar-add-btn" onClick={handleCreatePlaylistFolder} title="Create Playlist Folder"><FolderPlus size={13} /></button>
                      </div>
                    )}
                  </div>

                  {!musicSidebarCollapsed && (
                    <div ref={sidebarChipsRef} className="sidebar-filter-chips" role="tablist" aria-label="Library category filters">
                      {([
                        { id: "all", label: "All" },
                        { id: "playlists", label: "Playlists" },
                        { id: "artists", label: "Artists" },
                        { id: "albums", label: "Albums" },
                        { id: "folders", label: "Folders" },
                        { id: "collections", label: "Collections" },
                      ] as { id: SidebarCategoryChip; label: string }[]).map((chip) => (
                        <button
                          key={chip.id}
                          type="button"
                          role="tab"
                          aria-selected={sidebarCategoryChip === chip.id}
                          className={`sidebar-cat-chip ${sidebarCategoryChip === chip.id ? "active" : ""}`}
                          onClick={() => setSidebarCategoryChip((cur) => (cur === chip.id && chip.id !== "all" ? "all" : chip.id))}
                        >
                          {chip.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {pinnedEntries.length > 0 && showGroup(["playlists", "albums", "folders"]) && (
                    <div className="sidebar-section">
                      {renderSectionDropdown("pinned", "PINNED")}
                      {isSectionOpen("pinned") && pinnedEntries.map((entry) => {
                        if (entry.type === "playlist") {
                          const pl = entry.pl;
                          return (
                            <div key={entry.pinId} className="sidebar-pl-row">
                              <button
                                className={`sidebar-pinned-row ${musicFilter === `PL:${pl.id}` ? "active" : ""} ${dragOverPlaylistId === pl.id ? "drag-over" : ""}`}
                                onClick={() => { closeUsbDrive(); setMusicFilter(`PL:${pl.id}`); }}
                                title={`${pl.name} • Pinned Playlist (${pl.trackPaths.length} tracks)`}
                                onDragOver={(e) => {
                                  if (!isInternalDragEvent(e) || (!draggedTrack && !draggedVideo)) return;
                                  e.preventDefault();
                                  setDragOverPlaylistId(pl.id);
                                }}
                                onDragLeave={() => setDragOverPlaylistId(null)}
                                onDrop={(e) => {
                                  if (!isInternalDragEvent(e)) return;
                                  e.preventDefault();
                                  const item = draggedTrack || draggedVideo;
                                  clearAllDragStates();
                                  if (item) handleDropItemOnPlaylist(item, pl);
                                }}
                              >
                                <span className="pinned-art-tile playlist"><ListMusic size={15} /></span>
                                <span className="pinned-meta">
                                  <strong>{pl.name}</strong>
                                  <small><Pin size={10} /> Playlist • {pl.trackPaths.length}</small>
                                </span>
                              </button>
                              <div className="sidebar-pl-actions">
                                <button className="sidebar-del-btn pinned" title="Unpin from top" onClick={() => togglePinMusicItem(entry.pinId)}><PinOff size={12} /></button>
                              </div>
                            </div>
                          );
                        }
                        const info = entry.info;
                        const display = musicFolderAliases[info.name] || info.name;
                        return (
                          <div key={entry.pinId} className="sidebar-pl-row">
                            <button
                              className={`sidebar-pinned-row ${musicFilter === info.name ? "active" : ""}`}
                              onClick={() => { closeUsbDrive(); setMusicFilter(info.name); }}
                              title={`${display} • Pinned Folder (${info.totalCount} items)`}
                            >
                              <span className={`pinned-art-tile ${info.category}`}>
                                {info.category === "video" ? <Film size={15} /> : info.category === "music" ? <Music size={15} /> : <Folder size={15} />}
                              </span>
                              <span className="pinned-meta">
                                <strong>{display}</strong>
                                <small><Pin size={10} /> Album / Folder • {info.totalCount}</small>
                              </span>
                            </button>
                            <div className="sidebar-pl-actions">
                              <button className="sidebar-del-btn pinned" title="Unpin from top" onClick={() => togglePinMusicItem(entry.pinId)}><PinOff size={12} /></button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {sidebarSectionOrder.map((secKey) => renderSidebarSection(secKey))}

                  <div
                    className={`sidebar-resize-handle ${isResizingSidebar ? "active" : ""}`}
                    title="Drag to resize sidebar • Double-click to collapse/expand"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      sidebarDragRef.current = {
                        startX: e.clientX,
                        startWidth: musicSidebarCollapsed ? 140 : musicSidebarWidth,
                      };
                      setIsResizingSidebar(true);
                    }}
                    onDoubleClick={() => setMusicSidebarCollapsed((c) => !c)}
                  />
                </aside>

                <section className="music-main" ref={musicMainRef}>
                  {lyricsOpen && activeTrack ? (
                    <div className="lyrics-view" style={{ ["--lyrics-font-size" as string]: `${settings.lyricsFontSize}px` }}>
                      <div className="lyrics-header">
                        <div className="lyrics-track-meta">
                          <div className="mini-art">
                            {smtcMusicArtwork ? <img src={smtcMusicArtwork} alt="" className="mini-art-img" /> : <Music size={18} />}
                          </div>
                          <div>
                            <h2>{activeTrack.name}</h2>
                            <p>
                              {musicFolderAliases[activeTrack.folder] || activeTrack.folder} • {activeTrack.ext} • {activeTrack.size_mb} MB
                              {lyricsSourceMap[activeTrack.path] ? ` • Lyrics: ${lyricsSourceMap[activeTrack.path]}` : ""}
                            </p>
                          </div>
                        </div>
                        <div className="lyrics-header-actions">
                          <div className="lyrics-tab-switch">
                            <button
                              type="button"
                              className={lyricsTab === "view" ? "active" : ""}
                              onClick={() => setLyricsTab("view")}
                            >
                              <FileText size={13} /> Lyrics View
                            </button>
                            <button
                              type="button"
                              className={lyricsTab === "studio" ? "active" : ""}
                              onClick={() => openLyricsStudio(false)}
                            >
                              <Edit3 size={13} /> Sync &amp; Create Studio
                            </button>
                          </div>
                          <button className="toolbar-btn" onClick={() => handleLoadLrcFile(activeTrack)}><FolderPlus size={14} /> Load Any File</button>
                          <button className="toolbar-btn" onClick={() => openLyricsStudio(true)}><Plus size={14} /> New Lyrics</button>
                          <button className="toolbar-btn" onClick={() => setLyricsOpen(false)}><X size={14} /> Close</button>
                        </div>
                      </div>

                      {settings.musicVisualizerStyle !== "off" && settings.musicVisualizerInLyrics && (
                        <div className="lyrics-visualizer-strip">
                          <AudioVisualizer
                            styleId={settings.musicVisualizerStyle}
                            analyserNode={getMediaElementAnalyser(audioRef.current)}
                            isPlaying={isPlaying}
                            intensity={settings.musicVisualizerIntensity}
                            accentRgb={coverColors?.primaryRgb}
                            height={108}
                          />
                        </div>
                      )}

                      {lyricsTab === "view" ? (
                        <>
                          {activeLyrics.length > 0 && (
                            <div className="lyrics-offset-bar">
                              <span className="lyrics-offset-label">
                                Sync Timing Offset: <strong>{lyricsOffsetMs > 0 ? `+${lyricsOffsetMs}` : lyricsOffsetMs} ms</strong>
                              </span>
                              <div className="lyrics-offset-btns">
                                <button type="button" onClick={() => setLyricsOffsetMs((o) => o - 500)}>-500ms</button>
                                <button type="button" onClick={() => setLyricsOffsetMs((o) => o - 100)}>-100ms</button>
                                <button type="button" onClick={() => setLyricsOffsetMs(0)}>0ms</button>
                                <button type="button" onClick={() => setLyricsOffsetMs((o) => o + 100)}>+100ms</button>
                                <button type="button" onClick={() => setLyricsOffsetMs((o) => o + 500)}>+500ms</button>
                                {lyricsOffsetMs !== 0 && (
                                  <button
                                    type="button"
                                    className="save-offset-btn"
                                    onClick={() => saveStudioLyricsToDisk(false, activeLyrics, lyricsOffsetMs)}
                                  >
                                    <Save size={12} /> Save Offset .LRC
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                          {lyricsSaveMsg && <div className="lyrics-status-banner">{lyricsSaveMsg}</div>}
                          {activeLyrics.length === 0 ? (
                            <div className="empty-state">
                              <Mic2 size={44} className="empty-icon" />
                              <h2>No Lyrics Loaded</h2>
                              <p>Put any matching lyrics or text file (<code>.lrc</code>, <code>.srt</code>, <code>.vtt</code>, <code>.ass</code>, <code>.txt</code>, <code>.json</code>, etc.) in the same folder, load one manually, or create &amp; sync your own.</p>
                              <div className="empty-actions">
                                <button className="play-all-btn" onClick={() => handleLoadLrcFile(activeTrack)}>Load Lyrics / Any File</button>
                                <button className="secondary-btn" onClick={() => openLyricsStudio(true)}><Edit3 size={14} /> Create &amp; Sync Lyrics</button>
                              </div>
                            </div>
                          ) : (
                            <div className="lyrics-scroll">
                              {activeLyrics.every((l) => l.time < 0) && (
                                <div className="lyrics-untimed-banner">
                                  <span>Plain text / unsynced lyrics loaded.</span>
                                  <button type="button" className="small-btn" onClick={() => openLyricsStudio(false)}>
                                    <Clock size={12} /> Sync These Lyrics Now
                                  </button>
                                </div>
                              )}
                              {activeLyrics.map((line, i) => (
                                <div
                                  key={`${line.time}_${i}`}
                                  ref={i === activeLyricIndex ? activeLyricRef : null}
                                  className={`lyric-line ${i === activeLyricIndex ? "current" : activeLyricIndex > i ? "past" : ""}`}
                                  onClick={() => {
                                    if (line.time >= 0 && audioRef.current) {
                                      audioRef.current.currentTime = Math.max(0, line.time + lyricsOffsetMs / 1000);
                                      setCurrentTime(audioRef.current.currentTime);
                                    }
                                  }}
                                >
                                  {line.time >= 0 && <span className="lyric-time-chip">[{formatLrcTimestamp(line.time + lyricsOffsetMs / 1000)}]</span>}
                                  <span>{line.text}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </>
                      ) : (
                        <div className="lyrics-studio-body">
                          <div className="lyrics-studio-topbar">
                            <div className="lyrics-mode-pills">
                              <button
                                type="button"
                                className={lyricsStudioMode === "write" ? "active" : ""}
                                onClick={() => {
                                  if (studioLines.length > 0 && studioLines.some((l) => l.text.trim())) {
                                    setLyricsDraftText(studioLines.map((l) => l.text).join("\n"));
                                  }
                                  setLyricsStudioMode("write");
                                }}
                              >
                                <FileText size={13} /> 1. Write / Paste Text
                              </button>
                              <button
                                type="button"
                                className={lyricsStudioMode === "sync" ? "active" : ""}
                                onClick={() => setLyricsStudioMode("sync")}
                              >
                                <Clock size={13} /> 2. Tap-to-Sync ({studioLines.length} lines)
                              </button>
                            </div>
                            <div className="lyrics-studio-transport">
                              <button
                                type="button"
                                className="small-btn"
                                onClick={() => {
                                  if (audioRef.current) {
                                    audioRef.current.currentTime = Math.max(0, audioRef.current.currentTime - 3);
                                    setCurrentTime(audioRef.current.currentTime);
                                  }
                                }}
                              >
                                <RotateCcw size={12} /> -3s
                              </button>
                              <button type="button" className="small-btn accent" onClick={togglePlayPause}>
                                {isPlaying ? <Pause size={12} /> : <Play size={12} />} {isPlaying ? "Pause" : "Play"}
                              </button>
                              <button
                                type="button"
                                className="small-btn"
                                onClick={() => {
                                  if (audioRef.current) {
                                    audioRef.current.currentTime = Math.min(duration || 99999, audioRef.current.currentTime + 3);
                                    setCurrentTime(audioRef.current.currentTime);
                                  }
                                }}
                              >
                                +3s <RotateCw size={12} />
                              </button>
                              <button
                                type="button"
                                className="small-btn"
                                onClick={() => updateSetting("musicSpeed", settings.musicSpeed === 0.75 ? 1 : 0.75)}
                                title="Slow down to 0.75x for easier syncing"
                              >
                                <Gauge size={12} /> {settings.musicSpeed}x
                              </button>
                              <span className="lyrics-clock-readout">{formatLrcTimestamp(currentTime)}</span>
                            </div>
                          </div>

                          {lyricsStudioMode === "write" ? (
                            <div className="lyrics-write-pane">
                              <textarea
                                className="lyrics-draft-textarea"
                                placeholder={"Type or paste lyrics line by line...\nVerse 1 line 1\nVerse 1 line 2\nChorus..."}
                                value={lyricsDraftText}
                                onChange={(e) => setLyricsDraftText(e.target.value)}
                              />
                              <div className="lyrics-studio-actions">
                                <button type="button" className="secondary-btn" onClick={() => setLyricsDraftText("")}>Clear Text</button>
                                <button type="button" className="play-all-btn" onClick={handleBuildStudioLinesFromDraft}>
                                  Load Lines into Tap-to-Sync →
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="lyrics-sync-pane">
                              <div className="lyrics-stamp-bar">
                                <button type="button" className="play-all-btn" onClick={() => handleStampStudioLine()}>
                                  <Clock size={15} /> Stamp Line #{studioCursorIdx + 1} Now (Spacebar)
                                </button>
                                <button
                                  type="button"
                                  className="secondary-btn"
                                  onClick={() => setStudioLines((prev) => [...prev, { time: -1, text: "" }])}
                                >
                                  <Plus size={14} /> Add Line
                                </button>
                                <button type="button" className="secondary-btn" onClick={applyStudioLyricsToPlayer}>
                                  <CheckCircle2 size={14} /> Apply Live
                                </button>
                                <button type="button" className="secondary-btn" onClick={() => saveStudioLyricsToDisk(false)}>
                                  <Save size={14} /> Save .LRC Next to Song
                                </button>
                                <button type="button" className="secondary-btn" onClick={() => saveStudioLyricsToDisk(true)}>
                                  <FolderPlus size={14} /> Save As...
                                </button>
                              </div>
                              {lyricsSaveMsg && <div className="lyrics-status-banner">{lyricsSaveMsg}</div>}
                              <div className="lyrics-sync-rows">
                                {studioLines.map((line, i) => {
                                  const isSelected = i === studioCursorIdx;
                                  return (
                                    <div
                                      key={`sync_${i}`}
                                      className={`lyrics-sync-row ${isSelected ? "cursor" : ""}`}
                                      onClick={() => setStudioCursorIdx(i)}
                                    >
                                      <button
                                        type="button"
                                        className={`sync-time-pill ${line.time >= 0 ? "timed" : ""}`}
                                        title="Click to jump song to this timestamp"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setStudioCursorIdx(i);
                                          if (line.time >= 0 && audioRef.current) {
                                            audioRef.current.currentTime = line.time;
                                            setCurrentTime(line.time);
                                          }
                                        }}
                                      >
                                        [{formatLrcTimestamp(line.time)}]
                                      </button>
                                      <button
                                        type="button"
                                        className="sync-mini-btn"
                                        title="-0.5s"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setStudioLines((prev) =>
                                            prev.map((l, idx) =>
                                              idx === i ? { ...l, time: Math.max(0, +((l.time < 0 ? currentTime : l.time) - 0.5).toFixed(2)) } : l
                                            )
                                          );
                                        }}
                                      >
                                        -0.5
                                      </button>
                                      <button
                                        type="button"
                                        className="sync-mini-btn"
                                        title="+0.5s"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setStudioLines((prev) =>
                                            prev.map((l, idx) =>
                                              idx === i ? { ...l, time: +((l.time < 0 ? currentTime : l.time) + 0.5).toFixed(2) } : l
                                            )
                                          );
                                        }}
                                      >
                                        +0.5
                                      </button>
                                      <button
                                        type="button"
                                        className="sync-mini-btn stamp"
                                        title="Stamp current song timestamp onto this line"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleStampStudioLine(i);
                                        }}
                                      >
                                        Stamp
                                      </button>
                                      <input
                                        type="text"
                                        className="sync-line-input"
                                        placeholder="Type lyric line..."
                                        value={line.text}
                                        onChange={(e) =>
                                          setStudioLines((prev) =>
                                            prev.map((l, idx) => (idx === i ? { ...l, text: e.target.value } : l))
                                          )
                                        }
                                      />
                                      <button
                                        type="button"
                                        className="sync-mini-btn del"
                                        title="Delete line"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setStudioLines((prev) => prev.filter((_, idx) => idx !== i));
                                        }}
                                      >
                                        <Trash2 size={12} />
                                      </button>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <>
                      <div className="music-nav-bar">
                        <div className="breadcrumbs-nav-group">
                          <div className="breadcrumbs">
                            <button
                              type="button"
                              className={`crumb-btn ${musicFilter === "ALL" ? "active" : ""}`}
                              onClick={() => navigateMusicFilter("ALL")}
                            >
                              Music Library
                            </button>
                            {musicFilter.startsWith("DIR:") ? (
                              collectDiskDirCrumbs(musicFilter.slice(4), folders).map((c, idx, arr) => (
                                <span key={c.path} className="crumb-wrap">
                                  <ChevronRight size={14} className="crumb-sep" />
                                  <button
                                    type="button"
                                    className={`crumb-btn ${idx === arr.length - 1 ? "active" : ""}`}
                                    onClick={() => navigateMusicFilter(`DIR:${c.path}`)}
                                  >
                                    {c.name}
                                  </button>
                                </span>
                              ))
                            ) : musicFilter !== "ALL" && (
                              <span className="crumb-wrap">
                                <ChevronRight size={14} className="crumb-sep" />
                                <button
                                  type="button"
                                  className="crumb-btn active"
                                  onClick={() => {
                                    if (currentPlaylistObj) {
                                      startInlineRename({
                                        key: `pl:${currentPlaylistObj.id}`,
                                        kind: "playlist",
                                        value: currentPlaylistObj.name,
                                        folderId: currentPlaylistObj.id,
                                      });
                                    }
                                  }}
                                >
                                  {inlineRename?.key === (currentPlaylistObj ? `pl:${currentPlaylistObj.id}` : "__none__")
                                    ? renderInlineRenameInput()
                                    : getCurrentMusicSourceLabel()}
                                </button>
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="music-nav-actions">
                          <button
                            type="button"
                            className="toolbar-btn"
                            onClick={() => createPlaylistInFolder(null)}
                            title="New Playlist (Ctrl+Shift+N)"
                          >
                            <Plus size={13} /> New Playlist
                          </button>
                          {(selectedTrackPaths.length > 0 || focusedMusicTrack || activeTrack) && (
                            <button
                              type="button"
                              className="toolbar-btn"
                              onClick={openExplorerProperties}
                              title="Properties (Alt+Enter)"
                            >
                              <Info size={13} /> Properties
                            </button>
                          )}
                        </div>
                      </div>

                      <div className={`music-hero ${settings.musicAmbientGlow ? "ambient-glow" : ""}`}>
                        <div className={`hero-art ${musicFilter === "LIKED" ? "liked-art" : ""}`}>{musicFilter.startsWith("USB:") ? <HardDrive size={52} /> : musicFilter === "LIKED" ? <Heart size={52} /> : musicFilter === "TYPE:VIDEO" ? <Film size={52} /> : musicFilter.startsWith("EXT:") ? <FileAudio size={52} /> : musicFilter.startsWith("ARTIST:") ? <User size={52} /> : musicFilter.startsWith("ALBUM:") ? <Disc size={52} /> : musicFilter === "SMART:MOST_PLAYED" ? <Flame size={52} /> : musicFilter === "SMART:RECENT_PLAYED" ? <History size={52} /> : musicFilter === "SMART:RECENT_ADDED" ? <Clock size={52} /> : <Music size={52} />}</div>
                        <div className="hero-info">
                          <span className="hero-type">
                            {musicFilter.startsWith("USB:")
                              ? "TEMPORARY USB DRIVE (NOT SAVED)"
                              : musicFilter === "TYPE:AUDIO"
                              ? "AUDIO ONLY COLLECTION"
                              : musicFilter === "TYPE:VIDEO"
                              ? "VIDEO ONLY COLLECTION"
                              : musicFilter.startsWith("EXT:")
                              ? `BY FILE TYPE • .${musicFilter.slice(4)}`
                              : musicFilter.startsWith("ARTIST:")
                              ? "ARTIST DISCOGRAPHY"
                              : musicFilter.startsWith("ALBUM:")
                              ? "ALBUM COLLECTION"
                              : musicFilter.startsWith("SMART:")
                              ? "SMART AUTO-PLAYLIST"
                              : currentPlaylistObj
                              ? "CUSTOM PLAYLIST"
                              : musicFolderStats.byName.get(musicFilter)
                              ? (() => {
                                  const meta = musicFolderStats.byName.get(musicFilter)!;
                                  const kindTag = meta.category === "music" ? "MUSIC ONLY FOLDER" : meta.category === "video" ? "VIDEO ONLY FOLDER" : meta.category === "mixed" ? "MIXED MEDIA FOLDER" : "FOLDER";
                                  return `${kindTag}${meta.exts.length ? ` • ${meta.exts.join(", ")}` : ""}`;
                                })()
                              : "MUSIC & VIDEO COLLECTION"}
                          </span>
                          <h1>
                            {musicFilter.startsWith("USB:")
                              ? `${activeUsbDrive?.label || "USB Drive"} (${activeUsbDrive?.letter || ""})`
                              : musicFilter === "TYPE:AUDIO"
                              ? "Music Only"
                              : musicFilter === "TYPE:VIDEO"
                              ? "Videos Only"
                              : musicFilter.startsWith("EXT:")
                              ? `.${musicFilter.slice(4)} Files`
                              : musicFilter.startsWith("ARTIST:")
                              ? musicFilter.slice(7)
                              : musicFilter.startsWith("ALBUM:")
                              ? musicFilter.slice(6)
                              : musicFilter === "SMART:RECENT_PLAYED"
                              ? "Recently Played"
                              : musicFilter === "SMART:RECENT_ADDED"
                              ? "Recently Added"
                              : musicFilter === "SMART:MOST_PLAYED"
                              ? "Most Played"
                              : musicFilter === "ALL"
                              ? "All Music & Videos"
                              : musicFilter === "LIKED"
                              ? "Favorites / Liked"
                              : currentPlaylistObj
                              ? currentPlaylistObj.name
                              : musicFolderAliases[musicFilter] || musicFilter}
                          </h1>
                          <p>{visibleSongs.length} {visibleSongs.length === 1 ? "item" : "items"} • {musicFilter.startsWith("USB:") ? "Temporary Browse" : musicFilter.startsWith("SMART:") ? "Auto-Updated Collection" : shuffle ? "Shuffle: All Media" : "Order: Drag to Reorder"}</p>
                          <div className="hero-actions">
                            {visibleSongs.length > 0 && (
                              <>
                                <button className="play-all-btn" onClick={() => { setShuffle(false); setShuffleQueue([]); playTrack(visibleSongs[0]); }}><Play size={18} fill="currentColor" /> Play in Order</button>
                                <button className={`shuffle-pill ${shuffle ? "on" : ""}`} onClick={handleShuffleAllLibrary}><Shuffle size={15} /> Shuffle All</button>
                              </>
                            )}
                            {musicFilter === "SMART:RECENT_PLAYED" && recentMusic.length > 0 && (
                              <button className="shuffle-pill" onClick={() => setConfirmModal({ title: "Clear Play History", message: "Remove all items from your Recently Played music history?", confirmLabel: "Clear History", onConfirm: () => setRecentMusic([]) })}><Trash2 size={14} /> Clear History</button>
                            )}
                            {musicFilter.startsWith("USB:") && (
                              <button className="shuffle-pill" onClick={closeUsbDrive}><ArrowLeft size={15} /> Back to Library</button>
                            )}
                            {(currentPlaylistObj || musicFolderStats.byName.has(musicFilter)) && (() => {
                              const heroPinId = currentPlaylistObj ? `PL:${currentPlaylistObj.id}` : `FLD:${musicFilter}`;
                              const isPinned = pinnedMusicItems.includes(heroPinId);
                              return (
                                <button
                                  className={`shuffle-pill ${isPinned ? "on" : ""}`}
                                  onClick={() => togglePinMusicItem(heroPinId)}
                                  title={isPinned ? "Unpin from top of library sidebar" : "Pin to top of library sidebar"}
                                >
                                  {isPinned ? <PinOff size={15} /> : <Pin size={15} />}
                                  {isPinned ? "Pinned" : "Pin to Top"}
                                </button>
                              );
                            })()}
                            {activeTrack && (
                              <button className="shuffle-pill" onClick={() => { setLyricsTab("studio"); openLyricsStudio(false); }}>
                                <Mic2 size={15} /> Lyrics &amp; Sync Studio
                              </button>
                            )}
                            <button className={`shuffle-pill ${nowPlayingPanelOpen ? "on" : ""}`} onClick={toggleNowPlayingPanel} title="Toggle Now Playing right panel"><PanelRight size={15} /> Now Playing</button>
                            <button className={`shuffle-pill ${queuePanelOpen ? "on" : ""}`} onClick={toggleQueuePanel}><ListOrdered size={15} /> Queues ({queues.length})</button>
                            <LayoutPickerMenu
                              label="View"
                              value={currentMusicView}
                              onChange={setScopedMusicView}
                              title={`Music view layout saved separately for "${musicFilter}"`}
                              alignRight
                            />
                          </div>
                        </div>
                      </div>

                      <div className="filter-chips-bar">
                        <button className={`filter-chip ${!musicOnlyStarred && !musicTagFilter && !musicColorFilter && musicMinStarFilter === 0 ? "active" : ""}`} onClick={() => { setMusicOnlyStarred(false); setMusicTagFilter(null); setMusicColorFilter(null); setMusicMinStarFilter(0); }}>All</button>
                        <button className={`filter-chip star-chip ${musicOnlyStarred ? "active" : ""}`} onClick={() => setMusicOnlyStarred((s) => !s)}><Star size={13} fill={musicOnlyStarred ? "currentColor" : "none"} /> Starred</button>
                        {customTags.map((t) => (
                          <button key={t} className={`filter-chip ${musicTagFilter === t ? "active" : ""}`} onClick={() => setMusicTagFilter(musicTagFilter === t ? null : t)}><Tag size={12} /> {t}</button>
                        ))}
                        {renderFilterMarksControls(musicColorFilter, setMusicColorFilter, musicMinStarFilter, setMusicMinStarFilter)}
                        <button className="filter-chip add-tag-chip" onClick={() => openInputModal("Create Keyword Tag", "Enter tag name (e.g. Workout, Lo-Fi)...", "", "Create Tag", (name) => { if (!customTags.includes(name)) setCustomTags((prev) => [...prev, name]); })}><Plus size={13} /> New Tag</button>
                        <button
                          type="button"
                          className={`filter-chip ${multiSelectMode || selectedTrackPaths.length > 0 ? "active" : ""}`}
                          onClick={() => {
                            setMultiSelectMode((m) => {
                              const next = !m;
                              if (!next) setSelectedTrackPaths([]);
                              return next;
                            });
                          }}
                          title="Select multiple tracks for batch ID3/cover tag editing or queue actions (or Ctrl+Click tracks)"
                        >
                          <CheckSquare size={12} /> Select {selectedTrackPaths.length > 0 ? `(${selectedTrackPaths.length})` : ""}
                        </button>
                        <button
                          type="button"
                          className={`filter-chip find-in-pl-chip ${playlistSearchOpen || playlistSearchQuery.trim() ? "active" : ""}`}
                          onClick={() => {
                            setPlaylistSearchOpen((o) => {
                              const next = !o;
                              if (next) {
                                window.setTimeout(() => {
                                  playlistSearchInputRef.current?.focus();
                                  playlistSearchInputRef.current?.select();
                                }, 0);
                              } else {
                                setPlaylistSearchQuery("");
                              }
                              return next;
                            });
                          }}
                          title="Search tracks inside the current playlist or view (Ctrl+F)"
                        >
                          <Search size={12} /> Find (Ctrl+F)
                        </button>
                        <SortPickerMenu
                          value={musicSort}
                          onChange={setMusicSort}
                          title="Sort tracks (Ctrl + Scroll Wheel to zoom view density)"
                          alignRight
                        />
                      </div>

                      {(multiSelectMode || selectedTrackPaths.length > 0) && visibleSongs.length > 0 && (
                        <div className="batch-select-bar">
                          <span className="batch-select-count">
                            {selectedTrackPaths.length} of {visibleSongs.length} selected
                          </span>
                          <div className="batch-select-actions">
                            <button
                              type="button"
                              className="small-btn"
                              onClick={() => setSelectedTrackPaths(visibleSongs.map((s) => s.path))}
                            >
                              Select All
                            </button>
                            <button
                              type="button"
                              className="small-btn"
                              disabled={selectedTrackPaths.length === 0}
                              onClick={() => setSelectedTrackPaths([])}
                            >
                              Clear
                            </button>
                            <button
                              type="button"
                              className="small-btn"
                              disabled={selectedTrackPaths.length === 0}
                              onClick={() => explorerHandlersRef.current.renameFocused()}
                            >
                              <Pencil size={12} /> {selectedTrackPaths.length > 1 ? "Batch Rename (F2)" : "Rename (F2)"}
                            </button>
                            <button
                              type="button"
                              className="small-btn"
                              disabled={selectedTrackPaths.length === 0}
                              onClick={openExplorerProperties}
                            >
                              <Info size={12} /> Properties (Alt+Enter)
                            </button>
                            <button
                              type="button"
                              className="small-btn"
                              disabled={selectedTrackPaths.length === 0}
                              onClick={() => selectedTrackPaths[0] && openInExplorerForPath(selectedTrackPaths[0])}
                            >
                              <FolderOpen size={12} /> Open in Explorer
                            </button>
                            <button
                              type="button"
                              className="primary-cta batch-edit-btn"
                              disabled={selectedTrackPaths.length === 0}
                              onClick={() => {
                                const picked = visibleSongs.filter((s) => selectedTrackPaths.includes(s.path));
                                if (picked.length > 0) openMetadataEditor(picked);
                              }}
                            >
                              <Pencil size={13} /> Edit ID3 &amp; Cover ({selectedTrackPaths.length})
                            </button>
                            <button
                              type="button"
                              className="small-btn accent"
                              disabled={selectedTrackPaths.length === 0}
                              onClick={() => confirmDeleteTargets(false)}
                            >
                              <Trash2 size={12} /> Remove ({selectedTrackPaths.length})
                            </button>
                          </div>
                        </div>
                      )}

                      {(playlistSearchOpen || playlistSearchQuery.trim().length > 0) && (
                        <div className="playlist-search-bar">
                          <Search size={14} className="playlist-search-icon" />
                          <input
                            ref={playlistSearchInputRef}
                            type="text"
                            className="playlist-search-input"
                            placeholder={currentPlaylistObj ? `Filter tracks inside "${currentPlaylistObj.name}" (Ctrl+F)...` : "Filter tracks in this view (Ctrl+F)..."}
                            value={playlistSearchQuery}
                            onChange={(e) => setPlaylistSearchQuery(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Escape") {
                                e.stopPropagation();
                                if (playlistSearchQuery) setPlaylistSearchQuery("");
                                else setPlaylistSearchOpen(false);
                              }
                            }}
                          />
                          {playlistSearchQuery.trim().length > 0 && (
                            <span className="playlist-search-count">{visibleSongs.length} {visibleSongs.length === 1 ? "match" : "matches"}</span>
                          )}
                          <button
                            type="button"
                            className="playlist-search-clear"
                            title={playlistSearchQuery ? "Clear filter" : "Close search bar (Esc)"}
                            onClick={() => {
                              if (playlistSearchQuery) {
                                setPlaylistSearchQuery("");
                                playlistSearchInputRef.current?.focus();
                              } else {
                                setPlaylistSearchOpen(false);
                              }
                            }}
                          >
                            <X size={14} />
                          </button>
                        </div>
                      )}

                      {musicFilter.startsWith("USB:") && usbScanning ? (
                        <div className="empty-state"><Music size={44} className="empty-icon" /><p>Scanning USB drive...</p></div>
                      ) : visibleSongs.length === 0 ? <div className="empty-state"><Music size={44} className="empty-icon" /><p>No audio or MP4 files found here.</p></div> : (
                        <div
                          className={
                            currentMusicView === "details"
                              ? "track-table"
                              : currentMusicView === "list"
                              ? "music-list-grid"
                              : currentMusicView === "tiles"
                              ? "music-tiles-grid"
                              : currentMusicView === "content"
                              ? "music-content-list"
                              : `music-cards-grid grid-${currentMusicView}`
                          }
                        >
                          {currentMusicView === "details" && (
                            <div className="track-row track-header">
                              <span>#</span>
                              {renderSortableCol("TITLE", "name", musicSort, setMusicSort)}
                              <span>FOLDER</span>
                              {settings.showMusicFormatBadge ? renderSortableCol("FORMAT", "type", musicSort, setMusicSort) : <span></span>}
                              {renderSortableCol("SIZE", "size", musicSort, setMusicSort)}
                              <span></span>
                            </div>
                          )}
                          {visibleSongs.map((track, idx) => {
                            const current = activeTrack?.path === track.path;
                            const isSelected = selectedTrackPaths.includes(track.path);
                            const isFocused = focusedMusicTrack?.path === track.path;
                            const isRenaming = inlineRename?.key === `trk:${track.path}`;
                            const liked = likedPaths.includes(track.path);
                            const isStarred = starredIds.includes(track.path);
                            const tTags = itemTags[track.path] || [];
                            const isDragged = draggedTrack?.path === track.path;
                            const dropPos = dragOverTrack?.path === track.path ? dragOverTrack.pos : null;
                            const canReorderRow = musicSort.field === "default" && !musicFilter.startsWith("USB:") && !musicFilter.startsWith("SMART:") && !musicFilter.startsWith("ARTIST:") && !musicFilter.startsWith("ALBUM:") && !playlistSearchQuery.trim();
                            const cov = audioMetaMap[track.path]?.cover_path ? getCoverSrc(audioMetaMap[track.path].cover_path, track.path) : track.kind === "video" ? thumbnails[track.path] || null : null;
                            const dragProps = {
                              "data-explorer-key": `trk:${track.path}`,
                              draggable: !isRenaming,
                              onDragStart: (e: React.DragEvent<HTMLDivElement>) => {
                                if (isRenaming) return;
                                internalDragActiveRef.current = true;
                                e.dataTransfer.setData("application/x-vmp-internal", "1");
                                e.dataTransfer.setData("text/plain", track.path);
                                e.dataTransfer.effectAllowed = "copyMove";
                                setDraggedTrack(track);
                              },
                              onDragOver: (e: React.DragEvent<HTMLDivElement>) => {
                                if (!isInternalDragEvent(e) || !draggedTrack || !canReorderRow || draggedTrack.path === track.path) return;
                                e.preventDefault();
                                setDragOverTrack({ path: track.path, pos: getDropPosition(e) });
                              },
                              onDragLeave: () => setDragOverTrack((prev) => (prev?.path === track.path ? null : prev)),
                              onDrop: (e: React.DragEvent<HTMLDivElement>) => {
                                if (!isInternalDragEvent(e)) return;
                                e.preventDefault();
                                const pos = getDropPosition(e);
                                const from = draggedTrack;
                                clearAllDragStates();
                                if (from && canReorderRow) handleReorderTracks(from.path, track.path, pos);
                              },
                              onDragEnd: clearAllDragStates,
                              onClick: (e: React.MouseEvent<HTMLDivElement>) => {
                                if (isRenaming) return;
                                setFocusedMusicTrack(track);
                                if (multiSelectMode || e.ctrlKey || e.metaKey || e.shiftKey) {
                                  e.preventDefault();
                                  toggleTrackSelection(track.path, e);
                                  return;
                                }
                                // Inside Music Page, always play every file (including any video) as audio-only
                                playTrack(track);
                              },
                              ...getMiddleClickProps(() => enqueueViaMiddleClick([track], undefined, "music")),
                              onContextMenu: (e: React.MouseEvent) => {
                                e.preventDefault();
                                setFocusedMusicTrack(track);
                                setContextMenu({ x: Math.min(e.clientX, window.innerWidth - 240), y: Math.min(e.clientY, window.innerHeight - 400), track });
                              },
                            };
                            const trackActions = (
                              <div className="track-row-actions" onClick={(e) => e.stopPropagation()}>
                                {(multiSelectMode || selectedTrackPaths.length > 0) && (
                                  <button
                                    type="button"
                                    className={`like-btn ${isSelected ? "starred" : ""}`}
                                    title={isSelected ? "Deselect track" : "Select track"}
                                    onClick={(e) => toggleTrackSelection(track.path, e)}
                                  >
                                    {isSelected ? <CheckSquare size={15} /> : <Square size={15} />}
                                  </button>
                                )}
                                <button className="like-btn" title="Open in File Explorer" onClick={() => openInExplorerForPath(track.path)}><FolderOpen size={13} /></button>
                                <button className="like-btn" title="Edit Metadata & Cover Art" onClick={() => openMetadataEditor([track])}><Pencil size={13} /></button>
                                <button className="like-btn" title="Add to selected queue" onClick={() => { if (selectedQueue) { addTrackToQueue(selectedQueue.id, track.path); setQueuePanelOpen(true); } }}><ListPlus size={15} /></button>
                                <button className={`like-btn ${isStarred ? "starred" : ""}`} title="Star track" onClick={() => toggleStar(track.path)}><Star size={14} fill={isStarred ? "currentColor" : "none"} /></button>
                                <button className="like-btn" title="Assign tags" onClick={() => setTagPickerFor({ id: track.path, name: track.name })}><Tag size={14} /></button>
                                <button className={`like-btn ${liked ? "liked" : ""}`} title="Like track" onClick={() => toggleLike(track.path)}><Heart size={15} fill={liked ? "currentColor" : "none"} /></button>
                                {currentPlaylistObj ? (
                                  <button className="like-btn del" title="Remove from playlist" onClick={() => removeTrackFromPlaylist(currentPlaylistObj.id, track.path)}><MinusCircle size={14} /></button>
                                ) : !musicFilter.startsWith("USB:") ? (
                                  <button className="like-btn del" title="Remove from app" onClick={() => handleRemoveTrackFromApp(track)}><Trash2 size={14} /></button>
                                ) : null}
                              </div>
                            );
                            const dragStateClass = `${current ? "current" : ""} ${isSelected ? "selected-row" : ""} ${isFocused ? "focused-card" : ""} ${isDragged ? "dragging" : ""} ${dropPos === "before" ? "drag-over-before" : dropPos === "after" ? "drag-over-after" : ""}`;

                            if (currentMusicView === "list") {
                              return (
                                <div key={track.path} className={`music-list-row ${dragStateClass}`} {...dragProps}>
                                  <span className="track-num-cell">{current && isPlaying ? <span className="eq-bars"><i /><i /><i /></span> : <span className="track-index">{idx + 1}</span>}</span>
                                  <span className="track-name">{isRenaming ? renderInlineRenameInput() : track.name} {renderItemMarks(track.path)}</span>
                                  <span className="format-pill">{track.ext}</span>
                                  {trackActions}
                                </div>
                              );
                            }

                            if (currentMusicView === "tiles") {
                              return (
                                <div key={track.path} className={`music-tile-card ${dragStateClass}`} {...dragProps}>
                                  <div className="music-tile-art">
                                    {cov ? <img src={cov} alt={track.name} /> : track.kind === "video" ? <Film size={18} /> : <Music size={18} />}
                                  </div>
                                  <div className="music-tile-info">
                                    <div className="track-name">{isRenaming ? renderInlineRenameInput() : track.name} {renderItemMarks(track.path)}</div>
                                    <div className="simple-video-meta">{musicFolderAliases[track.folder] || track.folder} • {track.ext} • {track.size_mb} MB</div>
                                    {tTags.length > 0 && <div className="item-tags-row">{tTags.map((t) => <span key={t} className="mini-tag">{t}</span>)}</div>}
                                  </div>
                                  {trackActions}
                                </div>
                              );
                            }

                            if (currentMusicView === "content") {
                              return (
                                <div key={track.path} className={`music-content-card ${dragStateClass}`} {...dragProps}>
                                  <div className="music-content-art">
                                    {cov ? <img src={cov} alt={track.name} /> : track.kind === "video" ? <Film size={22} /> : <Music size={22} />}
                                  </div>
                                  <div className="content-card-info">
                                    <div className="track-name">{isRenaming ? renderInlineRenameInput() : track.name} {renderItemMarks(track.path)}</div>
                                    <div className="simple-video-meta">
                                      {musicFolderAliases[track.folder] || track.folder} • {track.ext} • {track.size_mb} MB
                                      {resumePositions[track.path] ? ` • Resume ${formatTime(resumePositions[track.path].position)}` : ""}
                                      {mediaStats.playCounts[track.path] ? ` • ${mediaStats.playCounts[track.path]} plays` : ""}
                                    </div>
                                    {tTags.length > 0 && <div className="item-tags-row">{tTags.map((t) => <span key={t} className="mini-tag">{t}</span>)}</div>}
                                  </div>
                                  {trackActions}
                                </div>
                              );
                            }

                            if (isCardGridLayout(currentMusicView)) {
                              return (
                                <div key={track.path} className={`music-grid-card ${dragStateClass}`} {...dragProps}>
                                  <div className="music-grid-art">
                                    {cov ? <img src={cov} alt={track.name} /> : <div className="music-grid-placeholder">{track.kind === "video" ? <Film size={32} /> : <Music size={32} />}</div>}
                                    {settings.showMusicFormatBadge && <span className="ext-tag">{track.ext}</span>}
                                    <div className="card-hover-actions" onClick={(e) => e.stopPropagation()}>
                                      {(multiSelectMode || selectedTrackPaths.length > 0) && (
                                        <button type="button" className={isSelected ? "starred" : ""} title="Select track" onClick={(e) => toggleTrackSelection(track.path, e)}>
                                          {isSelected ? <CheckSquare size={13} /> : <Square size={13} />}
                                        </button>
                                      )}
                                      <button title="Open in File Explorer" onClick={() => openInExplorerForPath(track.path)}><FolderOpen size={13} /></button>
                                      <button className={isStarred ? "starred" : ""} title="Star track" onClick={() => toggleStar(track.path)}><Star size={13} fill={isStarred ? "currentColor" : "none"} /></button>
                                      <button title="Assign tags" onClick={() => setTagPickerFor({ id: track.path, name: track.name })}><Tag size={13} /></button>
                                      <button className={liked ? "starred" : ""} title="Like track" onClick={() => toggleLike(track.path)}><Heart size={13} fill={liked ? "currentColor" : "none"} /></button>
                                      <button title="Add to queue" onClick={() => { if (selectedQueue) { addTrackToQueue(selectedQueue.id, track.path); setQueuePanelOpen(true); } }}><ListPlus size={13} /></button>
                                    </div>
                                  </div>
                                  <div className="music-grid-body">
                                    <div className="track-name">{isRenaming ? renderInlineRenameInput() : track.name} {renderItemMarks(track.path)}</div>
                                    <div className="simple-video-meta">{musicFolderAliases[track.folder] || track.folder} • {track.size_mb} MB</div>
                                    {tTags.length > 0 && <div className="item-tags-row">{tTags.map((t) => <span key={t} className="mini-tag">{t}</span>)}</div>}
                                  </div>
                                </div>
                              );
                            }

                            return (
                              <div key={track.path} className={`track-row ${dragStateClass}`} {...dragProps}>
                                <span className="track-num-cell">{current && isPlaying ? <span className="eq-bars"><i /><i /><i /></span> : <><span className="track-index">{idx + 1}</span><Play size={14} fill="currentColor" className="track-hover-play" /></>}</span>
                                <div className="track-title-cell">
                                  <div className="track-avatar">{cov ? <img src={cov} alt="" className="track-avatar-img" /> : track.kind === "video" ? <Film size={14} /> : <Music size={14} />}</div>
                                  <div className="track-title-wrap">
                                    {isRenaming ? renderInlineRenameInput() : <span className="track-name">{track.name}</span>}
                                    {renderItemMarks(track.path)}
                                    {tTags.length > 0 && <span className="track-inline-tags">{tTags.map((t) => <span key={t} className="mini-tag">{t}</span>)}</span>}
                                  </div>
                                  {resumePositions[track.path] && (
                                    <span className="track-resume-badge">Resume {formatTime(resumePositions[track.path].position)}</span>
                                  )}
                                </div>
                                <span className="track-folder">{musicFolderAliases[track.folder] || track.folder}</span>
                                <span>{settings.showMusicFormatBadge && <span className="format-pill">{track.kind === "video" ? `${track.ext} AUDIO` : track.ext}</span>}</span>
                                <span className="track-folder">{musicFilter === "SMART:MOST_PLAYED" ? `${mediaStats.playCounts[track.path] || 0} plays` : `${track.size_mb} MB`}</span>
                                {trackActions}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </>
                  )}
                </section>

                {/* Right-Side Persistent Dock: Now Playing Panel & Multi-Queue Panel */}
                {(queuePanelOpen || nowPlayingPanelOpen) && (
                  <aside
                    className={`queue-panel ${nowPlayingPanelOpen ? "now-playing-mode" : ""} ${dragOverQueue ? "drop-active" : ""}`}
                    onDragOver={(e) => {
                      if (!isInternalDragEvent(e) || !draggedTrack || nowPlayingPanelOpen) return;
                      e.preventDefault();
                      setDragOverQueue(true);
                    }}
                    onDragLeave={() => setDragOverQueue(false)}
                    onDrop={(e) => {
                      if (!isInternalDragEvent(e) || nowPlayingPanelOpen) return;
                      e.preventDefault();
                      const track = draggedTrack;
                      clearAllDragStates();
                      if (track && selectedQueue) addTrackToQueue(selectedQueue.id, track.path);
                    }}
                  >
                    <div className="queue-panel-header">
                      <div className="right-panel-mode-tabs">
                        <button
                          type="button"
                          className={`right-panel-tab ${nowPlayingPanelOpen ? "active" : ""}`}
                          onClick={() => { setNowPlayingPanelOpen(true); setQueuePanelOpen(false); }}
                        >
                          <PanelRight size={13} /> Now Playing
                        </button>
                        <button
                          type="button"
                          className={`right-panel-tab ${!nowPlayingPanelOpen && queuePanelOpen ? "active" : ""}`}
                          onClick={() => { setQueuePanelOpen(true); setNowPlayingPanelOpen(false); }}
                        >
                          <ListOrdered size={13} /> Queues ({queues.length})
                        </button>
                      </div>
                      <div className="queue-header-btns">
                        {!nowPlayingPanelOpen && (
                          <button className="small-btn" onClick={handleCreateQueue} title="Create New Queue"><Plus size={13} /> New</button>
                        )}
                        <button className="modal-close" onClick={() => { setQueuePanelOpen(false); setNowPlayingPanelOpen(false); }}><X size={16} /></button>
                      </div>
                    </div>

                    {nowPlayingPanelOpen ? (
                      !activeTrack ? (
                        <div className="np-empty-state">
                          <Disc size={38} />
                          <h4>Nothing Playing</h4>
                          <p>Play any song or video track to see artwork, details, queue &amp; live lyrics here.</p>
                        </div>
                      ) : (() => {
                        const activeTrackMeta = audioMetaMap[activeTrack.path];
                        const npArt = activeTrackMeta?.cover_path ? getCoverSrc(activeTrackMeta.cover_path, activeTrack.path) : activeTrack.kind === "video" ? thumbnails[activeTrack.path] || null : null;
                        const npTitle = activeTrackMeta?.title?.trim() || activeTrack.name;
                        const npArtist = activeTrackMeta?.artist?.trim() || "";
                        const npAlbum = activeTrackMeta?.album?.trim() || musicFolderAliases[activeTrack.folder] || activeTrack.folder;
                        const npLiked = likedPaths.includes(activeTrack.path);
                        const npStarred = starredIds.includes(activeTrack.path);
                        const activeCtx = resolveMusicContext();
                        const upcomingContextPaths = shuffle
                          ? (() => {
                              const ctxSet = new Set(activeCtx.paths);
                              const remaining = shuffleQueue.filter((p) => ctxSet.has(p) && p !== activeTrack.path);
                              if (remaining.length > 0) return remaining;
                              return activeCtx.paths.filter((p) => p !== activeTrack.path);
                            })()
                          : (() => {
                              const curIdx = activeCtx.paths.findIndex((p) => p === activeTrack.path);
                              if (curIdx < 0) return activeCtx.paths;
                              const after = activeCtx.paths.slice(curIdx + 1);
                              return repeat ? [...after, ...activeCtx.paths.slice(0, curIdx)] : after;
                            })();
                        const priorityPreview = (selectedQueue?.trackPaths || [])
                          .map((tp) => fileByPath.get(tp) || songByPath.get(tp))
                          .filter((t): t is MediaFile => Boolean(t))
                          .slice(0, 3);
                        const sourcePreview = upcomingContextPaths
                          .map((tp) => fileByPath.get(tp) || songByPath.get(tp))
                          .filter((t): t is MediaFile => Boolean(t))
                          .slice(0, Math.max(0, 4 - priorityPreview.length));

                        return (
                          <div className="np-panel-scroll">
                            <div className="np-cover-card">
                              {npArt ? (
                                <img src={npArt} alt={npTitle} className="np-cover-img" />
                              ) : (
                                <div className="np-cover-fallback">
                                  {activeTrack.kind === "video" ? <Film size={48} /> : <Disc size={54} className={isPlaying ? "np-spin-slow" : ""} />}
                                </div>
                              )}
                              {isPlaying && (
                                <div className="np-live-badge">
                                  <span className="eq-bars"><i /><i /><i /></span> Playing
                                </div>
                              )}
                            </div>

                            {settings.musicVisualizerStyle !== "off" && settings.musicVisualizerInNowPlaying && (
                              <div className="np-section-card np-visualizer-card">
                                <div className="np-section-head">
                                  <span>
                                    Visualizer ({AUDIO_VISUALIZER_OPTIONS.find((v) => v.id === settings.musicVisualizerStyle)?.label || "Spectrum"})
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const activeIds = AUDIO_VISUALIZER_OPTIONS.filter((v) => v.id !== "off").map((v) => v.id);
                                      const curIdx = activeIds.indexOf(settings.musicVisualizerStyle);
                                      const nextId = activeIds[(curIdx + 1) % activeIds.length] || "spectrum_bars";
                                      updateSetting("musicVisualizerStyle", nextId);
                                    }}
                                    title="Cycle visualizer style"
                                  >
                                    Switch Style
                                  </button>
                                </div>
                                <AudioVisualizer
                                  styleId={settings.musicVisualizerStyle}
                                  analyserNode={getMediaElementAnalyser(audioRef.current)}
                                  isPlaying={isPlaying}
                                  intensity={settings.musicVisualizerIntensity}
                                  accentRgb={coverColors?.primaryRgb}
                                  height={88}
                                />
                              </div>
                            )}

                            <div className="np-details-card">
                              <div className="np-title-row">
                                <div className="np-title-block">
                                  <h4 title={npTitle}>{npTitle}</h4>
                                  <div className="np-subline">
                                    {npArtist ? (
                                      <button
                                        type="button"
                                        className="np-meta-link"
                                        onClick={() => { closeUsbDrive(); setMusicFilter(`ARTIST:${npArtist}`); }}
                                        title={`Filter by artist "${npArtist}"`}
                                      >
                                        <User size={12} /> {npArtist}
                                      </button>
                                    ) : (
                                      <span className="np-meta-muted">{activeTrack.kind.toUpperCase()}</span>
                                    )}
                                    {npAlbum && (
                                      <button
                                        type="button"
                                        className="np-meta-link"
                                        onClick={() => {
                                          closeUsbDrive();
                                          if (activeTrackMeta?.album?.trim()) setMusicFilter(`ALBUM:${activeTrackMeta.album.trim()}`);
                                          else setMusicFilter(activeTrack.folder);
                                        }}
                                        title={`Open "${npAlbum}"`}
                                      >
                                        • {npAlbum}
                                      </button>
                                    )}
                                  </div>
                                </div>
                                <div className="np-quick-btns">
                                  <button type="button" className={`like-btn ${npLiked ? "liked" : ""}`} title="Like track" onClick={() => toggleLike(activeTrack.path)}><Heart size={16} fill={npLiked ? "currentColor" : "none"} /></button>
                                  <button type="button" className={`like-btn ${npStarred ? "starred" : ""}`} title="Star track" onClick={() => toggleStar(activeTrack.path)}><Star size={15} fill={npStarred ? "currentColor" : "none"} /></button>
                                  <button type="button" className="like-btn" title="Edit Metadata & Cover Art" onClick={() => openMetadataEditor([activeTrack])}><Pencil size={14} /></button>
                                  <button type="button" className="like-btn" title="Codec & Media Info" onClick={() => openMediaInfoInspector(activeTrack)}><Info size={15} /></button>
                                </div>
                              </div>

                              <div className="np-spec-chips">
                                <span>{activeTrack.ext.toUpperCase()}</span>
                                <span>{activeTrack.size_mb.toFixed(1)} MB</span>
                                {duration > 0 && <span>{formatTime(duration)}</span>}
                                <span>{mediaStats.playCounts[activeTrack.path] || 1} plays</span>
                                {settings.musicSpeed !== 1 && <span>{settings.musicSpeed}x</span>}
                                {settings.musicBoost > 100 && <span>Boost {settings.musicBoost}%</span>}
                              </div>
                            </div>

                            <div className="np-section-card">
                              <div className="np-section-head">
                                <span>Next in Queue</span>
                                <button type="button" onClick={() => { setQueuePanelOpen(true); setNowPlayingPanelOpen(false); }}>Open Queue</button>
                              </div>
                              {priorityPreview.length === 0 && sourcePreview.length === 0 ? (
                                <div className="np-muted-note">No upcoming tracks queued.</div>
                              ) : (
                                <div className="np-queue-list">
                                  {priorityPreview.map((tr, i) => (
                                    <button
                                      type="button"
                                      key={`np_p_${tr.path}_${i}`}
                                      className="np-queue-row"
                                      onClick={() => selectedQueue && playFromQueue(selectedQueue, i)}
                                    >
                                      <span className="np-q-badge">Queued</span>
                                      <span className="np-q-name">{tr.name}</span>
                                    </button>
                                  ))}
                                  {sourcePreview.map((tr, i) => (
                                    <button
                                      type="button"
                                      key={`np_s_${tr.path}_${i}`}
                                      className="np-queue-row"
                                      onClick={() => playTrack(tr, { overrideContext: activeCtx })}
                                    >
                                      <span className="np-q-idx">{i + 1}</span>
                                      <span className="np-q-name">{tr.name}</span>
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>

                            <div className="np-section-card np-lyrics-card">
                              <div className="np-section-head">
                                <span>Lyrics</span>
                                <div className="np-lyrics-actions">
                                  <button type="button" onClick={() => { setLyricsTab("studio"); openLyricsStudio(activeLyrics.length === 0); }}>Studio</button>
                                  <button type="button" onClick={() => setLyricsOpen(true)}>Expand</button>
                                </div>
                              </div>
                              {activeLyrics.length === 0 ? (
                                <div className="np-lyrics-empty">
                                  <p>No lyrics loaded for this track.</p>
                                  <div className="np-lyrics-empty-btns">
                                    <button type="button" className="small-btn" onClick={() => handleLoadLrcFile(activeTrack)}><Upload size={12} /> Load</button>
                                    <button type="button" className="small-btn" onClick={() => { setLyricsTab("studio"); openLyricsStudio(true); }}><Edit3 size={12} /> Write</button>
                                  </div>
                                </div>
                              ) : (
                                <div className="np-lyrics-scroll">
                                  {activeLyrics.map((l, idx) => (
                                    <button
                                      type="button"
                                      key={`${l.time}_${idx}`}
                                      ref={idx === activeLyricIndex ? activePanelLyricRef : null}
                                      className={`np-lyric-line ${idx === activeLyricIndex ? "current" : activeLyricIndex > idx ? "past" : ""}`}
                                      onClick={() => {
                                        if (l.time >= 0 && audioRef.current) {
                                          audioRef.current.currentTime = Math.max(0, l.time + lyricsOffsetMs / 1000);
                                        }
                                      }}
                                    >
                                      {l.text}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })()
                    ) : (
                      <>
                        <div className="queue-tabs">
                      {queues.map((q) => (
                        <div
                          key={q.id}
                          className={`queue-tab-chip ${selectedQueue?.id === q.id ? "active" : ""} ${dragOverQueueTabId === q.id ? "drag-over" : ""}`}
                          onClick={() => setSelectedQueueId(q.id)}
                          onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setDragOverQueueTabId(q.id); }}
                          onDragLeave={() => setDragOverQueueTabId(null)}
                          onDrop={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setDragOverQueueTabId(null);
                            if (draggedTrack) {
                              addTrackToQueue(q.id, draggedTrack.path);
                              setSelectedQueueId(q.id);
                            }
                          }}
                        >
                          <span>{q.name} ({q.trackPaths.length})</span>
                          {queues.length > 1 && <button className="queue-tab-del" title="Remove queue" onClick={(e) => { e.stopPropagation(); handleDeleteQueue(q.id, q.name); }}><X size={12} /></button>}
                        </div>
                      ))}
                    </div>

                    {selectedQueue && (() => {
                      const activeCtx = resolveMusicContext();
                      const upcomingContextPaths = shuffle
                        ? (() => {
                            const ctxSet = new Set(activeCtx.paths);
                            const remaining = shuffleQueue.filter((p) => ctxSet.has(p) && p !== activeTrack?.path);
                            if (remaining.length > 0) return remaining;
                            return activeCtx.paths.filter((p) => p !== activeTrack?.path);
                          })()
                        : (() => {
                            if (activeCtx.paths.length === 0) return [];
                            const curIdx = activeTrack ? activeCtx.paths.findIndex((p) => p === activeTrack.path) : -1;
                            if (curIdx < 0) return activeCtx.paths;
                            const after = activeCtx.paths.slice(curIdx + 1);
                            return repeat ? [...after, ...activeCtx.paths.slice(0, curIdx)] : after;
                          })();
                      return (
                        <>
                          {activeTrack && (
                            <div className="queue-section-block">
                              <div className="queue-section-header">
                                <span>NOW PLAYING</span>
                              </div>
                              <div className="queue-track-item current">
                                <span className="queue-idx"><span className="eq-bars"><i /><i /><i /></span></span>
                                <div className="queue-track-info">
                                  <div className="queue-track-name">{activeTrack.name}</div>
                                  <div className="queue-track-sub">{musicFolderAliases[activeTrack.folder] || activeTrack.folder}</div>
                                </div>
                              </div>
                            </div>
                          )}

                          <div className="queue-section-block">
                            <div className="queue-section-header">
                              <span>NEXT IN QUEUE ({selectedQueue.trackPaths.length})</span>
                              <div className="queue-section-actions">
                                <button
                                  type="button"
                                  className="queue-mini-action play"
                                  disabled={selectedQueue.trackPaths.length === 0}
                                  onClick={() => playFromQueue(selectedQueue, 0)}
                                  title="Play queue now"
                                >
                                  <Play size={11} fill="currentColor" /> Play
                                </button>
                                <button
                                  type="button"
                                  className="queue-mini-action"
                                  disabled={selectedQueue.trackPaths.length < 2}
                                  onClick={() => shuffleQueueTracks(selectedQueue.id)}
                                  title="Shuffle priority queue items"
                                >
                                  <Shuffle size={11} />
                                </button>
                                <button
                                  type="button"
                                  className="queue-mini-action clear"
                                  disabled={selectedQueue.trackPaths.length === 0}
                                  onClick={() => clearQueueTracks(selectedQueue.id)}
                                  title="Clear priority queue"
                                >
                                  Clear Queue
                                </button>
                              </div>
                            </div>

                            <div className="queue-track-list split-priority">
                              {selectedQueue.trackPaths.length === 0 ? (
                                <div className="queue-empty-drop compact">
                                  <ListPlus size={20} />
                                  <p>No tracks queued manually. Drag tracks here or click Add to Queue.</p>
                                </div>
                              ) : selectedQueue.trackPaths.map((tp, idx) => {
                                const tr = fileByPath.get(tp) || songByPath.get(tp);
                                if (!tr) return null;
                                const isDragged = draggedQueueIdx === idx;
                                const dropPos = dragOverQueueItem?.idx === idx ? dragOverQueueItem.pos : null;
                                return (
                                  <div
                                    key={`${tp}_${idx}`}
                                    draggable
                                    className={`queue-track-item ${isDragged ? "dragging" : ""} ${dropPos === "before" ? "drag-over-before" : dropPos === "after" ? "drag-over-after" : ""}`}
                                    onDragStart={(e) => {
                                      e.stopPropagation();
                                      internalDragActiveRef.current = true;
                                      e.dataTransfer.setData("application/x-vmp-internal", "1");
                                      e.dataTransfer.setData("text/plain", tr.path);
                                      e.dataTransfer.effectAllowed = "copyMove";
                                      setDraggedQueueIdx(idx);
                                    }}
                                    onDragOver={(e) => {
                                      if (!isInternalDragEvent(e)) return;
                                      if (draggedQueueIdx === null && !draggedTrack) return;
                                      if (draggedQueueIdx === idx) return;
                                      e.preventDefault();
                                      e.stopPropagation();
                                      setDragOverQueueItem({ idx, pos: getDropPosition(e) });
                                    }}
                                    onDragLeave={() => setDragOverQueueItem((prev) => (prev?.idx === idx ? null : prev))}
                                    onDrop={(e) => {
                                      if (!isInternalDragEvent(e)) return;
                                      e.preventDefault();
                                      e.stopPropagation();
                                      const pos = getDropPosition(e);
                                      const fromIdx = draggedQueueIdx;
                                      const fromTrack = draggedTrack;
                                      clearAllDragStates();
                                      if (fromIdx !== null) handleReorderQueue(selectedQueue.id, fromIdx, idx, pos);
                                      else if (fromTrack) insertTrackToQueueAt(selectedQueue.id, fromTrack.path, idx, pos);
                                    }}
                                    onDragEnd={clearAllDragStates}
                                    onClick={() => playFromQueue(selectedQueue, idx)}
                                  >
                                    <span className="queue-idx">{idx + 1}</span>
                                    <div className="queue-track-info"><div className="queue-track-name">{tr.name}</div><div className="queue-track-sub">{musicFolderAliases[tr.folder] || tr.folder}</div></div>
                                    <button className="queue-item-del" onClick={(e) => { e.stopPropagation(); removeTrackFromQueue(selectedQueue.id, idx); }}><X size={13} /></button>
                                  </div>
                                );
                              })}
                            </div>
                          </div>

                          <div className="queue-section-block next-from-block">
                            <div className="queue-section-header">
                              <span title={activeCtx.label}>NEXT FROM: {activeCtx.label}</span>
                              {shuffle && (
                                <span className="queue-shuffle-pill" title="Non-repeating shuffle cycle: plays every track once before repeating">
                                  <Shuffle size={10} /> {upcomingContextPaths.length} left
                                </span>
                              )}
                            </div>
                            <div className="queue-track-list split-source">
                              {upcomingContextPaths.length === 0 ? (
                                <div className="queue-empty-drop compact">
                                  <p>{shuffle ? "End of shuffle cycle — next track starts a fresh shuffle." : "End of current playlist/folder."}</p>
                                </div>
                              ) : (
                                upcomingContextPaths.slice(0, 60).map((tp, idx) => {
                                  const tr = fileByPath.get(tp) || songByPath.get(tp);
                                  if (!tr) return null;
                                  return (
                                    <div
                                      key={`src_${tp}_${idx}`}
                                      className="queue-track-item source-item"
                                      onClick={() => playTrack(tr, { overrideContext: activeCtx })}
                                    >
                                      <span className="queue-idx">{idx + 1}</span>
                                      <div className="queue-track-info">
                                        <div className="queue-track-name">{tr.name}</div>
                                        <div className="queue-track-sub">{musicFolderAliases[tr.folder] || tr.folder} • {tr.ext}</div>
                                      </div>
                                      <button
                                        className="queue-item-del add"
                                        title="Move to Next in Queue"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          addTrackToQueue(selectedQueue.id, tr.path);
                                        }}
                                      >
                                        <ListPlus size={13} />
                                      </button>
                                    </div>
                                  );
                                })
                              )}
                            </div>
                          </div>
                        </>
                      );
                    })()}
                      </>
                    )}
                  </aside>
                )}
              </div>
              );
            })()}
          </>
        )}
      </main>

      {/* Draggable Floating Music Popup inside Video Mode */}
      {showFloatingMusicPopup && activeTrack && (
        <div
          className="music-popup-dock"
          style={{ right: `${musicPopupPos.x}px`, bottom: `${musicPopupPos.y}px` }}
          onContextMenu={(e) => openWorkspaceContextMenu(e, "miniplayer")}
        >
          <div className="music-popup-header drag-handle" onMouseDown={(e) => startPopupDrag(e, musicPopupPos, setMusicPopupPos)}>
            <GripHorizontal size={14} className="drag-grip-icon" />
            <span className="music-popup-title">{activeTrack.name}</span>
            <button className="miniplayer-btn" title="Always-on-Top Mini-Player" onMouseDown={(e) => e.stopPropagation()} onClick={() => setCompactMiniPlayerMode(true, "music")}><PictureInPicture2 size={13} /></button>
            <button className="miniplayer-btn" title="Close popup (music keeps playing)" onMouseDown={(e) => e.stopPropagation()} onClick={() => setMusicPopupDismissed(true)}><X size={14} /></button>
          </div>
          <div className="music-popup-controls">
            <button className="ctrl-btn" onClick={playPrevTrack}><SkipBack size={16} /></button>
            <button className="play-circle" onClick={togglePlayPause}>{isPlaying ? <Pause size={16} fill="#000" /> : <Play size={16} fill="#000" />}</button>
            <button className="ctrl-btn" onClick={playNextTrack}><SkipForward size={16} /></button>
            <input
              type="range"
              className="music-popup-scrub"
              min={0}
              max={duration || 0}
              step={0.1}
              value={currentTime}
              onPointerDown={() => { isMusicScrubbingRef.current = true; }}
              onPointerUp={() => { isMusicScrubbingRef.current = false; }}
              onPointerCancel={() => { isMusicScrubbingRef.current = false; }}
              onChange={(e) => { const val = Number(e.target.value); setCurrentTime(val); if (audioRef.current) audioRef.current.currentTime = val; }}
            />
          </div>
        </div>
      )}

      {/* Floating Sidebar Playlist Drop Targets when dragging a video in Video Mode */}
      {mode === "video" && draggedVideo && (
        <aside className="video-playlist-drop-sidebar">
          <div className="sidebar-label"><ListMusic size={13} /> DROP TO PLAYLIST</div>
          {playlists.length === 0 ? (
            <div className="sidebar-empty-hint">No playlists yet. Create one in Music mode to drop videos here.</div>
          ) : (
            playlists.map((pl) => (
              <div
                key={pl.id}
                className={`sidebar-item ${dragOverPlaylistId === pl.id ? "drag-over" : ""}`}
                onDragOver={(e) => {
                  if (!isInternalDragEvent(e)) return;
                  e.preventDefault();
                  setDragOverPlaylistId(pl.id);
                }}
                onDragLeave={() => setDragOverPlaylistId(null)}
                onDrop={(e) => {
                  if (!isInternalDragEvent(e)) return;
                  e.preventDefault();
                  const vid = draggedVideo;
                  clearAllDragStates();
                  if (vid) addTrackToPlaylist(pl.id, vid.path);
                }}
              >
                <ListMusic size={15} />
                <span>{pl.name}</span>
                <span className="sidebar-count">{pl.trackPaths.length}</span>
              </div>
            ))
          )}
        </aside>
      )}

      {/* Move Playlist to Folder Modal */}
      {movePlModal && (
        <div className="modal-backdrop" onClick={() => setMovePlModal(null)}>
          <div className="input-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title"><FolderInput size={18} /><h3>Move "{movePlModal.name}" to Folder</h3></div>
              <button className="modal-close" onClick={() => setMovePlModal(null)}><X size={17} /></button>
            </div>
            <div className="input-modal-body">
              <div className="move-pl-folder-list">
                <button
                  type="button"
                  className={`move-pl-folder-option ${!movePlModal.folderId ? "active" : ""}`}
                  onClick={() => { assignPlaylistToFolder(movePlModal.id, null); setMovePlModal(null); }}
                >
                  <ListMusic size={15} />
                  <span>Root Playlists (No Folder)</span>
                </button>
                {playlistFolders.map((folder) => (
                  <button
                    type="button"
                    key={folder.id}
                    className={`move-pl-folder-option ${movePlModal.folderId === folder.id ? "active" : ""}`}
                    onClick={() => { assignPlaylistToFolder(movePlModal.id, folder.id); setMovePlModal(null); }}
                  >
                    <Folder size={15} />
                    <span>{folder.name}</span>
                  </button>
                ))}
              </div>
              <div className="input-modal-actions">
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => {
                    const targetPl = movePlModal;
                    setMovePlModal(null);
                    openInputModal("Create Folder & Move Playlist", "Enter folder name...", "", "Create & Move", (name) => {
                      const folder: PlaylistFolder = { id: `plf_${Date.now()}`, name, expanded: true };
                      setPlaylistFolders((prev) => [...prev, folder]);
                      assignPlaylistToFolder(targetPl.id, folder.id);
                    });
                  }}
                >
                  <FolderPlus size={14} /> New Folder
                </button>
                <button type="button" className="primary-cta" onClick={() => setMovePlModal(null)}>Done</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Move or Copy Track Between Playlists Modal */}
      {playlistDropModal && (
        <div className="modal-backdrop" onClick={() => setPlaylistDropModal(null)}>
          <div className="input-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title"><ListMusic size={18} /><h3>Add to "{playlistDropModal.targetPlaylistName}"</h3></div>
              <button className="modal-close" onClick={() => setPlaylistDropModal(null)}><X size={17} /></button>
            </div>
            <div className="input-modal-body">
              <p className="confirm-message">
                Move <strong>{playlistDropModal.item.name}</strong> from <strong>{playlistDropModal.sourcePlaylistName}</strong> to <strong>{playlistDropModal.targetPlaylistName}</strong>, or add a copy?
              </p>
              <div className="input-modal-actions">
                <button className="secondary-btn" onClick={() => executePlaylistDrop("copy")}><Copy size={14} /> Add Copy</button>
                <button className="primary-cta" onClick={() => executePlaylistDrop("move")}>Move Here</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Move or Copy Video to Folder Modal */}
      {dropActionModal && (
        <div className="modal-backdrop" onClick={() => setDropActionModal(null)}>
          <div className="input-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title"><Folder size={18} /><h3>Add to "{dropActionModal.targetFolderName}"</h3></div>
              <button className="modal-close" onClick={() => setDropActionModal(null)}><X size={17} /></button>
            </div>
            <div className="input-modal-body">
              <p className="confirm-message">How do you want to place <strong>{dropActionModal.video.name}</strong> into <strong>{dropActionModal.targetFolderName}</strong>? (Files on your PC are not modified.)</p>
              <div className="input-modal-actions">
                <button className="secondary-btn" onClick={() => executeVideoFolderDrop("copy")}><Copy size={14} /> Copy Reference</button>
                <button className="primary-cta" onClick={() => executeVideoFolderDrop("move")}>Move Here</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Right-Click Context Menu */}
      {contextMenu && (
        <div className="context-menu" style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }} onClick={(e) => e.stopPropagation()}>
          <button className="ctx-item" onClick={() => { playTrack(contextMenu.track); setContextMenu(null); }}><Play size={14} /> Play Now</button>
          <div className="ctx-divider" />
          <div className="ctx-label">Add to Queue</div>
          {queues.map((q) => (
            <button key={q.id} className="ctx-item" onClick={() => { addTrackToQueue(q.id, contextMenu.track.path); setSelectedQueueId(q.id); setQueuePanelOpen(true); setContextMenu(null); }}><ListPlus size={14} /> {q.name}</button>
          ))}
          {playlists.length > 0 && (
            <>
              <div className="ctx-divider" />
              <div className="ctx-label">Add to Playlist</div>
              {playlists.map((pl) => <button key={pl.id} className="ctx-item" onClick={() => { addTrackToPlaylist(pl.id, contextMenu.track.path); setContextMenu(null); }}><ListMusic size={14} /> {pl.name}</button>)}
            </>
          )}
          {currentPlaylistObj && (
            <button className="ctx-item danger" onClick={() => { removeTrackFromPlaylist(currentPlaylistObj.id, contextMenu.track.path); setContextMenu(null); }}><MinusCircle size={14} /> Remove from "{currentPlaylistObj.name}"</button>
          )}
          <div className="ctx-divider" />
          <button className="ctx-item" onClick={() => { openMetadataEditor([contextMenu.track]); setContextMenu(null); }}><Pencil size={14} /> Edit ID3 Tags &amp; Cover Art</button>
          <button className="ctx-item" onClick={() => { startInlineRename({ key: `trk:${contextMenu.track.path}`, kind: "mediaFile", value: contextMenu.track.name, mediaItem: contextMenu.track }); setContextMenu(null); }}><Pencil size={14} /> Rename File (F2)</button>
          <button className="ctx-item" onClick={() => { openInExplorerForPath(contextMenu.track.path); setContextMenu(null); }}><FolderOpen size={14} /> Open in File Explorer</button>
          <button className="ctx-item" onClick={() => { openMediaInfoInspector(contextMenu.track); setContextMenu(null); }}><Info size={14} /> Properties / Codec Info (Alt+Enter)</button>
          <button className="ctx-item" onClick={() => { openConverterTool(contextMenu.track.path, "extract_audio"); setContextMenu(null); }}><ArrowLeftRight size={14} /> Convert / Extract Audio</button>
          <button className="ctx-item" onClick={() => { handleLoadLrcFile(contextMenu.track); setContextMenu(null); }}><Mic2 size={14} /> Load Lyrics / Text File</button>
          <button className="ctx-item" onClick={() => { playTrack(contextMenu.track); setLyricsTab("studio"); setLyricsOpen(true); setContextMenu(null); }}><Edit3 size={14} /> Sync / Create Lyrics</button>
          <button className="ctx-item" onClick={() => { toggleStar(contextMenu.track.path); setContextMenu(null); }}><Star size={14} /> {starredIds.includes(contextMenu.track.path) ? "Unstar Track" : "Star Track"}</button>
          <button className="ctx-item" onClick={() => { setTagPickerFor({ id: contextMenu.track.path, name: contextMenu.track.name }); setContextMenu(null); }}><Tag size={14} /> Tags, Color &amp; Rating...</button>
          {renderQuickRatingColorControls(contextMenu.track.path, true)}
          <button className="ctx-item" onClick={() => { toggleLike(contextMenu.track.path); setContextMenu(null); }}><Heart size={14} /> {likedPaths.includes(contextMenu.track.path) ? "Unlike Song" : "Like Song"}</button>
          <button className="ctx-item danger" onClick={() => { handleRemoveTrackFromApp(contextMenu.track); setContextMenu(null); }}><Trash2 size={14} /> Remove from App (Del)</button>
        </div>
      )}

      {videoContextMenu && (
        <div className="context-menu" style={{ left: `${videoContextMenu.x}px`, top: `${videoContextMenu.y}px` }} onClick={(e) => e.stopPropagation()}>
          {videoContextMenu.target.kind === "folder" ? (() => {
            const fld = videoContextMenu.target.folder;
            const isStarred = starredIds.includes(fld.id);
            return (
              <>
                <button className="ctx-item" onClick={() => { navigateVideoFolder([...currentFolderPath, fld.id]); setVideoContextMenu(null); }}><FolderOpen size={14} /> Open Folder</button>
                <button className="ctx-item" onClick={() => { startInlineRename({ key: `fld:${fld.id}`, kind: "appFolder", value: fld.name, folderId: fld.id }); setVideoContextMenu(null); }}><Pencil size={14} /> Rename Folder (F2)</button>
                <button className="ctx-item" onClick={() => { setFocusedVideoTarget({ kind: "folder", folder: fld }); openExplorerProperties(); setVideoContextMenu(null); }}><Info size={14} /> Folder Properties (Alt+Enter)</button>
                <div className="ctx-divider" />
                <button className="ctx-item" onClick={() => { toggleStar(fld.id); setVideoContextMenu(null); }}><Star size={14} /> {isStarred ? "Unstar Folder" : "Star Folder"}</button>
                <button className="ctx-item" onClick={() => { setTagPickerFor({ id: fld.id, name: fld.name }); setVideoContextMenu(null); }}><Tag size={14} /> Tags, Color &amp; Rating...</button>
                {renderQuickRatingColorControls(fld.id, true)}
                <button className="ctx-item" onClick={() => { handleCopyFolder(fld); setVideoContextMenu(null); }}><Copy size={14} /> Copy Folder</button>
                {fld.videos[0] && (
                  <button className="ctx-item" onClick={() => { openInExplorerForPath(fld.videos[0].path); setVideoContextMenu(null); }}><ExternalLink size={14} /> Open First Video in Explorer</button>
                )}
                <div className="ctx-divider" />
                <button className="ctx-item danger" onClick={() => { handleDeleteFolder(fld.id, fld.name); setVideoContextMenu(null); }}><Trash2 size={14} /> Remove Folder (Del)</button>
              </>
            );
          })() : (() => {
            const v = videoContextMenu.target.video;
            const isStarred = starredIds.includes(v.path);
            const savedResumeSec = resumePositions[v.path]?.position || 0;
            return (
              <>
                {savedResumeSec >= 3 ? (
                  <>
                    <button className="ctx-item" onClick={() => { playVideo(v, 0, Boolean(activeUsbDrive), false); setVideoContextMenu(null); }}><Play size={14} /> Resume from {formatTime(savedResumeSec)}</button>
                    <button className="ctx-item" onClick={() => { playVideo(v, 0, Boolean(activeUsbDrive), true); setVideoContextMenu(null); }}><RotateCcw size={14} /> Play from Beginning</button>
                  </>
                ) : (
                  <button className="ctx-item" onClick={() => { playVideo(v, 0, Boolean(activeUsbDrive)); setVideoContextMenu(null); }}><Play size={14} /> Play Video</button>
                )}
                <button className="ctx-item" onClick={() => { enqueueViaMiddleClick([v], v.name, "video"); setVideoContextMenu(null); }}><ListPlus size={14} /> Add to Queue</button>
                <button className="ctx-item" onClick={() => { setMode("music"); playTrack(v); setVideoContextMenu(null); }}><FileAudio size={14} /> Play as Audio-Only</button>
                {playlists.length > 0 && (
                  <div className="ctx-submenu-anchor">
                    <button type="button" className="ctx-item ctx-sub-trigger">
                      <ListMusic size={14} /> <span>Add to Playlist</span> <ChevronRight size={13} className="ctx-chevron" />
                    </button>
                    <div className="ctx-submenu">
                      {playlists.map((pl) => (
                        <button key={pl.id} className="ctx-item" onClick={() => { addTrackToPlaylist(pl.id, v.path); setVideoContextMenu(null); }}>
                          <ListMusic size={13} /> {pl.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div className="ctx-divider" />
                <button className="ctx-item" onClick={() => { openInExplorerForPath(v.path); setVideoContextMenu(null); }}><FolderOpen size={14} /> Open in File Explorer</button>
                <button className="ctx-item" onClick={() => { openMediaInfoInspector(v); setVideoContextMenu(null); }}><Info size={14} /> Properties / Codec Info (Alt+Enter)</button>
                {!activeUsbDrive && (
                  <button className="ctx-item" onClick={() => { startInlineRename({ key: `vid:${v.path}`, kind: "mediaFile", value: v.name, mediaItem: v }); setVideoContextMenu(null); }}><Pencil size={14} /> Rename File (F2)</button>
                )}
                <div className="ctx-divider" />
                <button className="ctx-item" onClick={() => { openConverterTool(v.path, "extract_audio"); setVideoContextMenu(null); }}><ArrowLeftRight size={14} /> Convert / Extract Audio</button>
                {!activeUsbDrive && (
                  <>
                    <button className="ctx-item" onClick={() => { toggleStar(v.path); setVideoContextMenu(null); }}><Star size={14} /> {isStarred ? "Unstar Video" : "Star Video"}</button>
                    <button className="ctx-item" onClick={() => { setTagPickerFor({ id: v.path, name: v.name }); setVideoContextMenu(null); }}><Tag size={14} /> Tags, Color &amp; Rating...</button>
                    {renderQuickRatingColorControls(v.path, true)}
                    <div className="ctx-divider" />
                    <button className="ctx-item danger" onClick={() => { handleRemoveVideoFromApp(v); setVideoContextMenu(null); }}><Trash2 size={14} /> Remove from App (Del)</button>
                  </>
                )}
              </>
            );
          })()}
        </div>
      )}

      {/* Workspace / Topbar / Mini-Player Empty Space Context Menu */}
      {workspaceContextMenu && (
        <div className="context-menu" style={{ left: `${workspaceContextMenu.x}px`, top: `${workspaceContextMenu.y}px` }} onClick={(e) => e.stopPropagation()}>
          <button className="ctx-item" onClick={() => { setWorkspaceContextMenu(null); void handleOpenPlayOnceFiles(); }}><FilePlus size={14} /> Open File(s)</button>
          <button className="ctx-item" onClick={() => { setWorkspaceContextMenu(null); void handleOpenPlayOnceFolder(); }}><FolderOpen size={14} /> Open Folder (Play Once)</button>
          <div className="ctx-divider" />
          <button className="ctx-item" onClick={() => { setWorkspaceContextMenu(null); switchMode(mode === "video" ? "music" : "video"); }}>
            {mode === "video" ? <Music size={14} /> : <Film size={14} />}
            <span>Switch to {mode === "video" ? "Music" : "Video"} Mode</span>
          </button>
          <button className="ctx-item" onClick={() => { setWorkspaceContextMenu(null); void toggleWindowAlwaysOnTop(); }}>
            <Pin size={14} />
            <span>{windowAlwaysOnTop ? "Always-on-Top: ON" : "Always-on-Top"}</span>
          </button>
          <div className="ctx-divider" />
          <button className="ctx-item" onClick={() => { setWorkspaceContextMenu(null); setSettingsModalOpen(true); }}><Settings size={14} /> Settings</button>
        </div>
      )}

      {/* Confirm Modal */}
      {confirmModal && (
        <div className="modal-backdrop" onClick={() => setConfirmModal(null)}>
          <div className="input-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header"><div className="modal-title"><h3>{confirmModal.title}</h3></div><button className="modal-close" onClick={() => setConfirmModal(null)}><X size={17} /></button></div>
            <div className="input-modal-body">
              <p className="confirm-message">{confirmModal.message}</p>
              <div className="input-modal-actions">
                <button className="secondary-btn" onClick={() => setConfirmModal(null)}>Cancel</button>
                <button className="primary-cta" onClick={() => { confirmModal.onConfirm(); setConfirmModal(null); }}>{confirmModal.confirmLabel}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Input Modal */}
      {inputModal && (
        <div className="modal-backdrop" onClick={() => setInputModal(null)}>
          <div className="input-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header"><div className="modal-title"><Folder size={18} /><h3>{inputModal.title}</h3></div><button className="modal-close" onClick={() => setInputModal(null)}><X size={17} /></button></div>
            <div className="input-modal-body">
              <input type="text" autoFocus placeholder={inputModal.placeholder} value={inputModalValue} onChange={(e) => setInputModalValue(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") submitInputModal(); if (e.key === "Escape") setInputModal(null); }} />
              <div className="input-modal-actions">
                <button className="secondary-btn" onClick={() => setInputModal(null)}>Cancel</button>
                <button className="primary-cta" onClick={submitInputModal}>{inputModal.confirmLabel}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tag, Color & Rating Picker Modal */}
      {tagPickerFor && (
        <div className="modal-backdrop" onClick={() => setTagPickerFor(null)}>
          <div className="tag-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header"><div className="modal-title"><Tag size={17} /><h3>Labels &amp; Rating for "{tagPickerFor.name}"</h3></div><button className="modal-close" onClick={() => setTagPickerFor(null)}><X size={17} /></button></div>
            <div className="tag-modal-body">
              <div className="tag-modal-section">
                <div className="tag-modal-section-label">Star Rating &amp; Color Label</div>
                {renderQuickRatingColorControls(tagPickerFor.id, false)}
              </div>
              <div className="tag-create-row">
                <input type="text" placeholder="Create new keyword tag..." value={newTagInput} onChange={(e) => setNewTagInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") handleCreateCustomTag(); }} />
                <button className="small-btn" onClick={handleCreateCustomTag}><Plus size={14} /> Add</button>
              </div>
              <div className="tag-picker-grid">
                {customTags.map((t) => {
                  const applied = (itemTags[tagPickerFor.id] || []).includes(t);
                  return <button key={t} className={`filter-chip ${applied ? "active" : ""}`} onClick={() => toggleItemTag(tagPickerFor.id, t)}><Tag size={12} /> {t}</button>;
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
            <div className="modal-title"><Sliders size={20} /><h2>VMP Settings</h2></div>
            <div className="settings-tabs">
              <button className={`settings-tab ${settingsTab === "universal" ? "active" : ""}`} onClick={() => setSettingsTab("universal")}><Sliders size={15} /> Universal</button>
              <button className={`settings-tab ${settingsTab === "theme" ? "active" : ""}`} onClick={() => setSettingsTab("theme")}><Palette size={15} /> Theme</button>
              <button className={`settings-tab ${settingsTab === "video" ? "active video" : ""}`} onClick={() => setSettingsTab("video")}><Film size={15} /> Video</button>
              <button className={`settings-tab ${settingsTab === "music" ? "active music" : ""}`} onClick={() => setSettingsTab("music")}><Music size={15} /> Music</button>
              <button className={`settings-tab ${settingsTab === "controls" ? "active" : ""}`} onClick={() => setSettingsTab("controls")}><Keyboard size={15} /> Controls &amp; Keybinds</button>
              <button className={`settings-tab ${settingsTab === "about" ? "active" : ""}`} onClick={() => setSettingsTab("about")}>
                <Info size={15} /> About
                {availableUpdate && <span className="update-yellow-dot inline" aria-label="Update available" />}
              </button>
            </div>
            <button className="fs-close-btn" onClick={() => setSettingsModalOpen(false)}><X size={18} /> Close</button>
          </div>

          <div className="fs-settings-body">
            <div className={`fs-settings-inner ${settingsTab === "video" || settingsTab === "music" ? "dsp-wide" : ""}`}>
              {settingsTab === "universal" && (
                <div className="settings-group">
                  <div className="settings-section-title-row">
                    <span className="settings-section-title">Added PC Folders ({folders.length})</span>
                    <button className="small-btn" onClick={handleAddFolder}><FolderPlus size={14} /> Add Folder</button>
                  </div>
                  {folders.length === 0 ? (
                    <div className="folder-empty-card"><span>No PC folders added yet.</span></div>
                  ) : (
                    <div className="folder-list">
                      {folders.map((fp) => (
                        <div key={fp} className="folder-item"><Folder size={16} className="folder-item-icon" /><span className="folder-path" title={fp}>{fp}</span><button className="folder-remove-btn" onClick={() => handleRemoveFolder(fp)} title="Remove folder from app"><Trash2 size={15} /></button></div>
                      ))}
                    </div>
                  )}

                  <div className="settings-section-title-row" style={{ marginTop: 8 }}>
                    <span className="settings-section-title">Added Single Files ({singleFiles.length})</span>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button className="small-btn" onClick={() => handleAddMediaFiles("video")}><FilePlus size={14} /> Add Video</button>
                      <button className="small-btn" onClick={() => handleAddMediaFiles("audio")}><FileAudio size={14} /> Add Song</button>
                    </div>
                  </div>
                  {singleFiles.length === 0 ? <div className="folder-empty-card"><span>No individual video/song files added yet.</span></div> : (
                    <div className="folder-list">
                      {singleFiles.map((fp) => (
                        <div key={fp} className="folder-item"><FileAudio size={16} className="folder-item-icon" /><span className="folder-path" title={fp}>{fp}</span><button className="folder-remove-btn" onClick={() => handleRemoveSingleFile(fp)} title="Remove file from app"><Trash2 size={15} /></button></div>
                      ))}
                    </div>
                  )}

                  <div className="settings-divider" />
                  <div className="settings-section-title">Cross-Mode Playback &amp; Mode-Switch Popups</div>

                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Show Mode-Switch Popups</div>
                      <div className="setting-desc">Automatically pop up active video or music when switching between Video and Music pages (re-appears each time you switch)</div>
                    </div>
                    <CapsuleToggle variant="universal" checked={popupsAllowed} onChange={toggleModeSwitchPopups} />
                  </div>

                  <div className="mode-switch-options-grid">
                    {([
                      {
                        id: "keep_playing_with_popup",
                        title: "Keep Playing + Show Popups (Default)",
                        desc: "Media continues playing across Video & Music tabs in a floating popup (stays visible when paused inside the popup).",
                      },
                      {
                        id: "keep_playing_no_popup",
                        title: "1. Disable Popups Only (Keep Playing on Page)",
                        desc: "Hides floating popups on switch while audio or video keeps running inside its page (only one plays at a time).",
                      },
                      {
                        id: "stop_no_popup",
                        title: "2. Stop Playback on Switch (Without Popups)",
                        desc: "Stops active music or video immediately when switching between Video and Music, with no popup shown.",
                      },
                      {
                        id: "stop_with_popup",
                        title: "3. Stop Playback on Switch (With Popup)",
                        desc: "Stops/pauses active music or video immediately on mode switch while keeping its popup visible to resume anytime.",
                      },
                    ] as { id: ModeSwitchBehavior; title: string; desc: string }[]).map((opt) => (
                      <button
                        type="button"
                        key={opt.id}
                        className={`mode-switch-option-card ${settings.modeSwitchBehavior === opt.id ? "active" : ""}`}
                        onClick={() => selectModeSwitchBehavior(opt.id)}
                      >
                        <div className="mode-switch-option-head">
                          <strong>{opt.title}</strong>
                          {settings.modeSwitchBehavior === opt.id && <CheckCircle2 size={15} className="mode-switch-check" />}
                        </div>
                        <span>{opt.desc}</span>
                      </button>
                    ))}
                  </div>
                  <div className="setting-row">
                    <div><div className="setting-label">Default Startup Mode</div><div className="setting-desc">Choose which player opens first</div></div>
                    <select className="setting-select" value={settings.defaultMode} onChange={(e) => updateSetting("defaultMode", e.target.value as Mode)}>
                      <option value="video">Video Player</option><option value="music">Music Player</option>
                    </select>
                  </div>
                  <div className="setting-row">
                    <div><div className="setting-label">Default Folders Layout</div><div className="setting-desc">Default view mode for folders (applies at Library Root unless customized)</div></div>
                    <LayoutPickerMenu
                      value={settings.defaultFolderView}
                      onChange={(v) => updateSetting("defaultFolderView", v)}
                      alignRight
                    />
                  </div>
                  <div className="setting-row">
                    <div><div className="setting-label">Default Videos Layout</div><div className="setting-desc">Default view mode for videos inside root and subfolders</div></div>
                    <LayoutPickerMenu
                      value={settings.defaultVideoView}
                      onChange={(v) => updateSetting("defaultVideoView", v)}
                      alignRight
                    />
                  </div>
                  <div className="setting-row">
                    <div><div className="setting-label">Default Music Layout</div><div className="setting-desc">Default view mode for music tracks (folders/playlists can override separately)</div></div>
                    <LayoutPickerMenu
                      value={settings.defaultMusicView}
                      onChange={(v) => updateSetting("defaultMusicView", v)}
                      alignRight
                    />
                  </div>
                  {(() => {
                    const folderScopes: { scopeKey: string; label: string; hasSubfolders: boolean }[] = [];
                    const walkApp = (list: AppFolder[], prefix: string) => {
                      list.forEach((f) => {
                        const pathLabel = prefix ? `${prefix} / ${f.name}` : f.name;
                        folderScopes.push({ scopeKey: `folder:${f.id}`, label: pathLabel, hasSubfolders: f.subfolders.length > 0 });
                        if (f.subfolders.length > 0) walkApp(f.subfolders, pathLabel);
                      });
                    };
                    walkApp(appFolders, "");
                    return (
                      <div className="per-folder-settings-card">
                        <div className="per-folder-settings-header">
                          <div>
                            <div className="setting-label">Library Root &amp; Inside-Folder Layout Settings</div>
                            <div className="setting-desc">Configure outside Library Root, each Inside Folder, and Music Folders independently</div>
                          </div>
                          {(Object.keys(folderViewByScope).length > 0 || Object.keys(videoViewByScope).length > 0 || Object.keys(musicViewByScope).length > 0) && (
                            <button
                              type="button"
                              className="mini-reset-btn"
                              onClick={() => {
                                setFolderViewByScope({});
                                setVideoViewByScope({});
                                setMusicViewByScope({});
                              }}
                            >
                              Reset All Overrides
                            </button>
                          )}
                        </div>
                        <div className="per-folder-settings-list">
                          <div className="per-folder-setting-row">
                            <span className="per-folder-name"><LayoutGrid size={13} /> Library Root (Outside Folders)</span>
                            <div className="per-folder-pickers">
                              <LayoutPickerMenu
                                compact
                                label="Folders"
                                value={normalizeViewLayout(folderViewByScope["root"], settings.defaultFolderView)}
                                onChange={(v) => setFolderViewByScope((p) => ({ ...p, root: v }))}
                                alignRight
                              />
                              <LayoutPickerMenu
                                compact
                                label="Videos"
                                value={normalizeViewLayout(videoViewByScope["root"], settings.defaultVideoView)}
                                onChange={(v) => setVideoViewByScope((p) => ({ ...p, root: v }))}
                                alignRight
                              />
                            </div>
                          </div>
                          {folderScopes.map((fs) => (
                            <div key={fs.scopeKey} className="per-folder-setting-row">
                              <span className="per-folder-name"><Folder size={13} /> Inside: {fs.label}</span>
                              <div className="per-folder-pickers">
                                {fs.hasSubfolders && (
                                  <LayoutPickerMenu
                                    compact
                                    label="Subfolders"
                                    value={normalizeViewLayout(folderViewByScope[fs.scopeKey], settings.defaultFolderView)}
                                    onChange={(v) => setFolderViewByScope((p) => ({ ...p, [fs.scopeKey]: v }))}
                                    alignRight
                                  />
                                )}
                                <LayoutPickerMenu
                                  compact
                                  label="Videos"
                                  value={normalizeViewLayout(videoViewByScope[fs.scopeKey], settings.defaultVideoView)}
                                  onChange={(v) => setVideoViewByScope((p) => ({ ...p, [fs.scopeKey]: v }))}
                                  alignRight
                                />
                              </div>
                            </div>
                          ))}
                          {musicFolders.map((mf) => (
                            <div key={`ms_${mf}`} className="per-folder-setting-row">
                              <span className="per-folder-name"><Music size={13} /> Music Folder: {musicFolderAliases[mf] || mf}</span>
                              <div className="per-folder-pickers">
                                <LayoutPickerMenu
                                  compact
                                  label="Layout"
                                  value={normalizeViewLayout(musicViewByScope[mf], settings.defaultMusicView)}
                                  onChange={(v) => setMusicViewByScope((p) => ({ ...p, [mf]: v }))}
                                  alignRight
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()}
                  <div className="setting-row">
                    <div><div className="setting-label">Smooth Mode Transitions</div><div className="setting-desc">Fade smoothly when switching Video & Music</div></div>
                    <CapsuleToggle variant="universal" checked={settings.smoothTransitions} onChange={() => updateSetting("smoothTransitions", !settings.smoothTransitions)} />
                  </div>

                  <div className="settings-divider" />
                  <div className="settings-section-title">Windows System Tray & Open With</div>
                  <div className="setting-row">
                    <div><div className="setting-label">Minimize to System Tray</div><div className="setting-desc">Hide VMP to the notification tray instead of the taskbar when minimized</div></div>
                    <CapsuleToggle variant="universal" checked={settings.minimizeToTray} onChange={() => updateSetting("minimizeToTray", !settings.minimizeToTray)} />
                  </div>
                  <div className="setting-row">
                    <div><div className="setting-label">Close to System Tray</div><div className="setting-desc">Keep VMP running in the tray when clicking the window close button</div></div>
                    <CapsuleToggle variant="universal" checked={settings.closeToTray} onChange={() => updateSetting("closeToTray", !settings.closeToTray)} />
                  </div>
                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Background Library Folder Watcher</div>
                      <div className="setting-desc">Automatically detect added, renamed, and removed files inside your {folders.length} manual library folder{folders.length === 1 ? "" : "s"}</div>
                    </div>
                    <div className="assoc-actions">
                      <button type="button" className="secondary-btn" onClick={handleAddFolder}><FolderPlus size={14} /> Add Folder</button>
                      <CapsuleToggle variant="universal" checked={settings.watchLibraryFolders} onChange={() => updateSetting("watchLibraryFolders", !settings.watchLibraryFolders)} />
                    </div>
                  </div>
                  <div className="setting-row">
                    <div><div className="setting-label">Restore Window Size &amp; Position</div><div className="setting-desc">Remember VMP window bounds and maximized state across restarts</div></div>
                    <CapsuleToggle variant="universal" checked={settings.restoreWindowState} onChange={() => updateSetting("restoreWindowState", !settings.restoreWindowState)} />
                  </div>
                  <div className="setting-row">
                    <div><div className="setting-label">Windows Taskbar Progress &amp; Thumbnail Controls</div><div className="setting-desc">Sync live playback progress and Prev / Play-Pause / Next buttons on the Windows taskbar</div></div>
                    <CapsuleToggle variant="universal" checked={settings.taskbarIntegration} onChange={() => updateSetting("taskbarIntegration", !settings.taskbarIntegration)} />
                  </div>
                  <div className="setting-row">
                    <div><div className="setting-label">Global System-Wide Hotkeys</div><div className="setting-desc">Control playback when another app or game is focused (customize keys in Controls &amp; Keybinds)</div></div>
                    <div className="assoc-actions">
                      <button type="button" className="secondary-btn" onClick={() => setSettingsTab("controls")}><Keyboard size={14} /> Keybinds</button>
                      <CapsuleToggle variant="universal" checked={settings.globalHotkeysEnabled} onChange={() => updateSetting("globalHotkeysEnabled", !settings.globalHotkeysEnabled)} />
                    </div>
                  </div>
                  <div className="setting-row">
                    <div><div className="setting-label">Single-Instance &amp; Play-Only External Open</div><div className="setting-desc">Active — opening files via Explorer focuses this VMP window and plays directly without adding folders to your library</div></div>
                    <span className="assoc-status-badge ok">Active</span>
                  </div>

                  <div className="settings-divider" />
                  <div className="settings-section-title">Windows Open With & Default Apps</div>
                  <div className="setting-row assoc-setting-row">
                    <div>
                      <div className="setting-label">
                        Windows File Associations
                        {assocStatus && (
                          <span className={`assoc-status-badge ${assocStatus.registered ? "ok" : ""}`}>
                            {assocStatus.registered ? "Registered" : "Not Registered"}
                          </span>
                        )}
                      </div>
                      <div className="setting-desc">
                        Register {assocStatus?.video_formats_count ?? 16} video & {assocStatus?.audio_formats_count ?? 8} audio formats for Explorer "Open With" or open Windows Default Apps to set VMP as your default player.
                      </div>
                      {assocFeedback && <div className="assoc-feedback">{assocFeedback}</div>}
                    </div>
                    <div className="assoc-actions">
                      <button
                        type="button"
                        className="small-btn"
                        disabled={assocBusy || (assocStatus !== null && !assocStatus.supported)}
                        onClick={handleRegisterFileAssociations}
                      >
                        <CheckCircle2 size={14} /> {assocBusy ? "Registering..." : assocStatus?.registered ? "Re-register Extensions" : "Register Extensions"}
                      </button>
                      <button
                        type="button"
                        className="secondary-btn"
                        disabled={assocStatus !== null && !assocStatus.supported}
                        onClick={handleOpenDefaultApps}
                      >
                        <ExternalLink size={14} /> Default Apps Settings
                      </button>
                    </div>
                  </div>

                  <div className="settings-divider" />
                  <div className="settings-section-title"><Speaker size={13} /> Audio Output & Playback Engine</div>
                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Audio Output Device</div>
                      <div className="setting-desc">Switch headphones or speakers directly inside VMP</div>
                    </div>
                    <select
                      className="setting-select"
                      value={settings.audioOutputDeviceId}
                      onChange={(e) => updateSetting("audioOutputDeviceId", e.target.value)}
                    >
                      <option value="">System Default Output</option>
                      {audioOutputs.map((dev) => (
                        <option key={dev.deviceId} value={dev.deviceId}>
                          {dev.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Preserve Pitch at Variable Speeds</div>
                      <div className="setting-desc">Keep natural vocal & instrument pitch when playing faster or slower</div>
                    </div>
                    <CapsuleToggle variant="universal" checked={settings.preservesPitch} onChange={() => updateSetting("preservesPitch", !settings.preservesPitch)} />
                  </div>
                  <div className="setting-row assoc-setting-row">
                    <div>
                      <div className="setting-label">
                        <Timer size={14} /> Sleep Timer {sleepMode === "countdown" ? `(${formatTime(sleepRemainingSec)} left)` : sleepMode === "end_of_item" ? "(End of Item)" : "(Off)"}
                      </div>
                      <div className="setting-desc">Automatically pause, minimize, or close VMP after a countdown or current item</div>
                    </div>
                    <div className="assoc-actions">
                      <select
                        className="setting-select"
                        value={sleepAction}
                        onChange={(e) => setSleepAction(e.target.value as "pause" | "minimize" | "close")}
                      >
                        <option value="pause">Pause Playback</option>
                        <option value="minimize">Minimize VMP</option>
                        <option value="close">Close VMP</option>
                      </select>
                      <select
                        className="setting-select"
                        value={sleepMode === "off" ? "off" : sleepMode === "end_of_item" ? "end_of_item" : String(Math.ceil(sleepRemainingSec / 60))}
                        onChange={(e) => {
                          const v = e.target.value;
                          if (v === "off") { setSleepMode("off"); setSleepRemainingSec(0); }
                          else if (v === "end_of_item") { setSleepMode("end_of_item"); setSleepRemainingSec(0); }
                          else { setSleepMode("countdown"); setSleepRemainingSec(Number(v) * 60); }
                        }}
                      >
                        <option value="off">Off</option>
                        <option value="end_of_item">End of Current Item</option>
                        <option value="15">15 minutes</option>
                        <option value="30">30 minutes</option>
                        <option value="45">45 minutes</option>
                        <option value="60">60 minutes</option>
                      </select>
                    </div>
                  </div>

                  <div className="settings-divider" />
                  <div className="settings-section-title"><FolderOpen size={13} /> Saved Files &amp; Notifications</div>
                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Save Popup Auto-Close Timer ({settings.saveToastSeconds}s)</div>
                      <div className="setting-desc">How long the saved file notification &amp; Open Location popup stays visible</div>
                    </div>
                    <div className="setting-slider-wrap">
                      <input
                        type="range"
                        min={2}
                        max={15}
                        step={1}
                        value={settings.saveToastSeconds}
                        onChange={(e) => updateSetting("saveToastSeconds", Number(e.target.value))}
                      />
                      <button type="button" className="mini-reset-btn" onClick={() => updateSetting("saveToastSeconds", 5)}>5s</button>
                    </div>
                  </div>
                  <div className="setting-row assoc-setting-row">
                    <div>
                      <div className="setting-label">Snapshots Save Location</div>
                      <div className="setting-desc">
                        {settings.snapshotSaveDir ? settings.snapshotSaveDir : "Default: Pictures / VMP Snapshots"}
                      </div>
                    </div>
                    <div className="assoc-actions">
                      <button
                        type="button"
                        className="small-btn"
                        onClick={async () => {
                          if (IS_BROWSER_PREVIEW) return;
                          const dir = await open({ directory: true, multiple: false });
                          if (dir && !Array.isArray(dir)) updateSetting("snapshotSaveDir", dir);
                        }}
                      >
                        <FolderOpen size={14} /> Change Folder
                      </button>
                      {settings.snapshotSaveDir && (
                        <button type="button" className="secondary-btn" onClick={() => updateSetting("snapshotSaveDir", "")}>
                          Reset Default
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="setting-row assoc-setting-row">
                    <div>
                      <div className="setting-label">Clips &amp; Converted Media Location</div>
                      <div className="setting-desc">
                        {settings.mediaOutputDir ? settings.mediaOutputDir : "Default: Same folder as source file"}
                      </div>
                    </div>
                    <div className="assoc-actions">
                      <button
                        type="button"
                        className="small-btn"
                        onClick={async () => {
                          if (IS_BROWSER_PREVIEW) return;
                          const dir = await open({ directory: true, multiple: false });
                          if (dir && !Array.isArray(dir)) updateSetting("mediaOutputDir", dir);
                        }}
                      >
                        <FolderOpen size={14} /> Change Folder
                      </button>
                      {settings.mediaOutputDir && (
                        <button type="button" className="secondary-btn" onClick={() => updateSetting("mediaOutputDir", "")}>
                          Reset Default
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="settings-divider" />
                  <div className="settings-section-title"><Wrench size={13} /> Library Maintenance</div>
                  <div className="setting-row assoc-setting-row">
                    <div>
                      <div className="setting-label">One-Click Library Cleanup</div>
                      <div className="setting-desc">Detect and remove duplicate entries or missing file paths from VMP without deleting any files on your PC.</div>
                      {cleanupSummary && <div className="cleanup-summary">{cleanupSummary}</div>}
                    </div>
                    <button
                      type="button"
                      className="small-btn"
                      disabled={cleanupBusy}
                      onClick={handleRunLibraryCleanup}
                    >
                      <Wrench size={14} /> {cleanupBusy ? "Scanning..." : "Clean Library Now"}
                    </button>
                  </div>

                  <div className="settings-divider" />

                  <div className="setting-row assoc-setting-row">
                    <div className="updates-setting-info">
                      <div className="setting-label">
                        App Updates &amp; About (v{appVersion})
                        {availableUpdate && <span className="update-yellow-dot inline" aria-label="Update available" />}
                      </div>
                      <div className="setting-desc">Automatic signed GitHub updates &amp; offline desktop media player info.</div>
                      {updateCheckMessage && (
                        <div className={`updates-status-pill ${updateStatusKind === "up_to_date" ? "ok" : updateStatusKind === "available" ? "warn" : ""}`}>
                          {updateCheckMessage}
                        </div>
                      )}
                      {updateErrorMessage && <div className="updates-error-pill">{updateErrorMessage}</div>}
                      {availableUpdate && (
                        <div className="updates-inline-card">
                          <div className="updates-inline-head">
                            <strong>New version ready: v{availableUpdate.version}</strong>
                            <span>Current: v{availableUpdate.currentVersion || appVersion}</span>
                          </div>
                          {availableUpdate.body && <p className="updates-inline-notes">{availableUpdate.body}</p>}
                          {updateInstalling && updateProgressPct !== null && (
                            <div className="update-progress-wrap">
                              <div className="update-progress-bar">
                                <div className="update-progress-fill" style={{ width: `${updateProgressPct}%` }} />
                              </div>
                              <div className="update-progress-meta">
                                <span>{updateProgressPct}%</span>
                                {updateBytes.total > 0 && (
                                  <span>{(updateBytes.downloaded / (1024 * 1024)).toFixed(1)} MB / {(updateBytes.total / (1024 * 1024)).toFixed(1)} MB</span>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                    <div className="assoc-actions">
                      {availableUpdate && (
                        <button
                          type="button"
                          className="primary-cta"
                          disabled={updateInstalling}
                          onClick={handleInstallUpdate}
                        >
                          <Upload size={14} /> {updateInstalling ? `Updating (${updateProgressPct ?? 0}%)` : `Update & Restart (v${availableUpdate.version})`}
                        </button>
                      )}
                      <button
                        type="button"
                        className="small-btn"
                        disabled={updateChecking || updateInstalling}
                        onClick={handleCheckForUpdates}
                      >
                        <RefreshCw size={14} /> {updateChecking ? "Checking..." : "Check for Updates"}
                      </button>
                      <button type="button" className="secondary-btn" onClick={() => setSettingsTab("about")}>
                        <Info size={14} /> About VMP
                      </button>
                    </div>
                  </div>

                  <div className="settings-divider" />
                  <div className="settings-actions-row">
                    <button className="danger-btn" onClick={handleClearFolders}><Trash2 size={14} /> Clear App Library</button>
                    <button className="secondary-btn" onClick={handleResetSettings}><RotateCcw size={14} /> Reset Defaults</button>
                  </div>
                </div>
              )}

              {settingsTab === "theme" && (() => {
                const activeTheme = settings.theme;
                const updateThemeField = <K extends keyof ThemeConfig>(key: K, val: ThemeConfig[K], markCustom = true) => {
                  updateSetting("theme", {
                    ...activeTheme,
                    [key]: val,
                    presetId: markCustom ? "custom" : activeTheme.presetId,
                  });
                };

                return (
                  <div className="settings-group">
                    <div className="settings-section-title-row">
                      <span className="settings-section-title"><Palette size={13} /> Live Theme Preview</span>
                      <button
                        type="button"
                        className="small-btn"
                        onClick={() => updateSetting("theme", { ...DEFAULT_THEME_CONFIG })}
                      >
                        <RotateCcw size={13} /> Reset to Default Theme
                      </button>
                    </div>

                    {/* Interactive Live Preview Canvas */}
                    <div
                      className="theme-live-preview"
                      style={{
                        background: activeTheme.bg,
                        borderColor: activeTheme.border,
                        borderRadius: `${activeTheme.uiRadius + 4}px`,
                        color: activeTheme.text,
                      }}
                    >
                      <div className="tlp-topbar" style={{ background: activeTheme.sidebarBg, borderColor: activeTheme.border }}>
                        <div className="tlp-brand">
                          <span className="tlp-dot" style={{ background: activeTheme.videoAccent }} />
                          <strong>VMP - Viper Media Player</strong>
                        </div>
                        <div className="tlp-pills">
                          <span className="tlp-pill" style={{ background: activeTheme.videoAccent, color: "#fff", borderRadius: "999px" }}>Video</span>
                          <span className="tlp-pill" style={{ background: activeTheme.musicAccent, color: "#000", borderRadius: "999px" }}>Music</span>
                        </div>
                      </div>
                      <div className="tlp-body">
                        <div className="tlp-sidebar" style={{ background: activeTheme.sidebarBg, borderColor: activeTheme.border }}>
                          <div className="tlp-nav-item active" style={{ background: `${activeTheme.musicAccent}26`, color: activeTheme.text, borderRadius: `${Math.max(4, activeTheme.uiRadius - 4)}px` }}>Pinned Playlist</div>
                          <div className="tlp-nav-item" style={{ color: activeTheme.muted }}>Favorites / Liked</div>
                          <div className="tlp-nav-item" style={{ color: activeTheme.muted }}>Smart Collections</div>
                        </div>
                        <div className="tlp-content">
                          <div className="tlp-card" style={{ background: activeTheme.surface, borderColor: activeTheme.border, borderRadius: `${activeTheme.uiRadius}px` }}>
                            <div>
                              <div className="tlp-card-title" style={{ color: activeTheme.text }}>Now Playing Preview</div>
                              <div className="tlp-card-sub" style={{ color: activeTheme.muted }}>Custom colors • {activeTheme.uiRadius}px radius • {activeTheme.fontScale}% scale</div>
                            </div>
                            <span className="tlp-play-btn" style={{ background: activeTheme.musicAccent, color: "#000" }}><Play size={13} fill="currentColor" /></span>
                          </div>
                          <div className="tlp-card hover-sample" style={{ background: activeTheme.surfaceHover, borderColor: activeTheme.border, borderRadius: `${activeTheme.uiRadius}px` }}>
                            <div>
                              <div className="tlp-card-title" style={{ color: activeTheme.text }}>4K Video Theater Stage</div>
                              <div className="tlp-card-sub" style={{ color: activeTheme.muted }}>Glass blur {activeTheme.glassBlur}px active</div>
                            </div>
                            <span className="tlp-play-btn" style={{ background: activeTheme.videoAccent, color: "#fff" }}><Film size={13} /></span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="settings-divider" />
                    <div className="settings-section-title">Theme Presets ({THEME_PRESETS.length})</div>
                    <div className="theme-presets-grid">
                      {THEME_PRESETS.map((preset) => {
                        const isSelected = activeTheme.presetId === preset.id;
                        const c = preset.config;
                        return (
                          <button
                            type="button"
                            key={preset.id}
                            className={`theme-preset-card ${isSelected ? "active" : ""}`}
                            onClick={() => updateSetting("theme", { ...c })}
                          >
                            <div className="theme-preset-mini" style={{ background: c.bg, borderColor: c.border }}>
                              <div className="tpm-side" style={{ background: c.sidebarBg, borderColor: c.border }}>
                                <span style={{ background: c.musicAccent }} />
                                <span style={{ background: c.surfaceHover }} />
                                <span style={{ background: c.surfaceHover }} />
                              </div>
                              <div className="tpm-main">
                                <div className="tpm-bar" style={{ background: c.surface }}>
                                  <i style={{ background: c.videoAccent }} />
                                  <i style={{ background: c.musicAccent }} />
                                </div>
                                <div className="tpm-lines">
                                  <div style={{ background: c.text, width: "68%" }} />
                                  <div style={{ background: c.muted, width: "45%" }} />
                                </div>
                              </div>
                            </div>
                            <div className="theme-preset-info">
                              <div className="theme-preset-name">
                                <strong>{preset.name}</strong>
                                {isSelected && <CheckCircle2 size={14} className="theme-preset-check" />}
                              </div>
                              <span>{preset.tagline}</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="settings-divider" />
                    <div className="settings-section-title">Accent Color Options</div>

                    <div className="setting-row theme-swatch-row">
                      <div>
                        <div className="setting-label">Music Mode Accent</div>
                        <div className="setting-desc">Highlights playlists, active music navigation, play buttons &amp; progress</div>
                      </div>
                      <div className="swatch-picker-wrap">
                        {MUSIC_ACCENT_SWATCHES.map((hex) => (
                          <button
                            type="button"
                            key={hex}
                            className={`color-swatch-btn ${activeTheme.musicAccent.toLowerCase() === hex.toLowerCase() ? "active" : ""}`}
                            style={{ background: hex }}
                            title={`Use ${hex}`}
                            onClick={() => updateThemeField("musicAccent", hex)}
                          />
                        ))}
                        <label className="color-picker-pill" title="Pick custom music accent color">
                          <input type="color" value={activeTheme.musicAccent} onChange={(e) => updateThemeField("musicAccent", e.target.value)} />
                          <span>{activeTheme.musicAccent.toUpperCase()}</span>
                        </label>
                      </div>
                    </div>

                    <div className="setting-row theme-swatch-row">
                      <div>
                        <div className="setting-label">Video Mode Accent</div>
                        <div className="setting-desc">Highlights video controls, theater indicators &amp; active badges</div>
                      </div>
                      <div className="swatch-picker-wrap">
                        {VIDEO_ACCENT_SWATCHES.map((hex) => (
                          <button
                            type="button"
                            key={hex}
                            className={`color-swatch-btn ${activeTheme.videoAccent.toLowerCase() === hex.toLowerCase() ? "active" : ""}`}
                            style={{ background: hex }}
                            title={`Use ${hex}`}
                            onClick={() => updateThemeField("videoAccent", hex)}
                          />
                        ))}
                        <label className="color-picker-pill" title="Pick custom video accent color">
                          <input type="color" value={activeTheme.videoAccent} onChange={(e) => updateThemeField("videoAccent", e.target.value)} />
                          <span>{activeTheme.videoAccent.toUpperCase()}</span>
                        </label>
                      </div>
                    </div>

                    <div className="settings-divider" />
                    <div className="settings-section-title">Custom Colors &amp; Appearance Tuning</div>

                    <div className="theme-custom-colors-grid">
                      {([
                        { key: "bg", label: "App Background" },
                        { key: "sidebarBg", label: "Sidebar & Side Panels" },
                        { key: "surface", label: "Cards & Controls" },
                        { key: "surfaceHover", label: "Hover Surface" },
                        { key: "border", label: "Borders & Dividers" },
                        { key: "text", label: "Primary Text" },
                        { key: "muted", label: "Secondary Text" },
                      ] as { key: keyof ThemeConfig; label: string }[]).map((field) => (
                        <label key={field.key} className="theme-color-tile">
                          <div className="theme-color-tile-meta">
                            <span>{field.label}</span>
                            <small>{String(activeTheme[field.key]).toUpperCase()}</small>
                          </div>
                          <input
                            type="color"
                            value={String(activeTheme[field.key])}
                            onChange={(e) => updateThemeField(field.key, e.target.value)}
                          />
                        </label>
                      ))}
                    </div>

                    <div className="enhance-sliders-card">
                      <div className="enhance-slider-row">
                        <span>Card &amp; Panel Corner Radius ({activeTheme.uiRadius}px)</span>
                        <input
                          type="range"
                          min={4}
                          max={22}
                          step={1}
                          value={activeTheme.uiRadius}
                          onChange={(e) => updateThemeField("uiRadius", Number(e.target.value), false)}
                        />
                      </div>
                      <div className="enhance-slider-row">
                        <span>Overlay Glass Blur ({activeTheme.glassBlur}px)</span>
                        <input
                          type="range"
                          min={0}
                          max={24}
                          step={1}
                          value={activeTheme.glassBlur}
                          onChange={(e) => updateThemeField("glassBlur", Number(e.target.value), false)}
                        />
                      </div>
                      <div className="enhance-slider-row">
                        <span>Interface Text Scale ({activeTheme.fontScale}%)</span>
                        <input
                          type="range"
                          min={90}
                          max={115}
                          step={1}
                          value={activeTheme.fontScale}
                          onChange={(e) => updateThemeField("fontScale", Number(e.target.value), false)}
                        />
                      </div>
                      <div className="enhance-slider-row">
                        <span>Glow &amp; Accent Intensity ({activeTheme.glowIntensity ?? 100}%)</span>
                        <input
                          type="range"
                          min={0}
                          max={200}
                          step={5}
                          value={activeTheme.glowIntensity ?? 100}
                          onChange={(e) => updateThemeField("glowIntensity", Number(e.target.value), false)}
                        />
                      </div>
                    </div>

                    <div className="settings-divider" />
                    <div className="settings-section-title">Saved Custom Theme Presets</div>
                    <div className="theme-custom-presets-card">
                      <div className="theme-preset-save-row">
                        <input
                          type="text"
                          className="theme-preset-name-input"
                          placeholder="Enter custom theme name (e.g., Late Night Green)..."
                          value={newCustomThemeName}
                          onChange={(e) => setNewCustomThemeName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && newCustomThemeName.trim()) {
                              const id = `custom_${Date.now()}`;
                              const created: CustomThemePreset = {
                                id,
                                name: newCustomThemeName.trim(),
                                config: { ...activeTheme, presetId: id },
                              };
                              setCustomThemePresets((prev) => [...prev, created]);
                              updateSetting("theme", created.config);
                              setNewCustomThemeName("");
                            }
                          }}
                        />
                        <button
                          type="button"
                          className="small-btn"
                          onClick={() => {
                            const label = newCustomThemeName.trim() || `Custom Theme ${customThemePresets.length + 1}`;
                            const id = `custom_${Date.now()}`;
                            const created: CustomThemePreset = {
                              id,
                              name: label,
                              config: { ...activeTheme, presetId: id },
                            };
                            setCustomThemePresets((prev) => [...prev, created]);
                            updateSetting("theme", created.config);
                            setNewCustomThemeName("");
                          }}
                        >
                          <Save size={14} /> Save Current Preset
                        </button>
                      </div>
                      {customThemePresets.length > 0 && (
                        <div className="custom-preset-chip-list">
                          {customThemePresets.map((cp) => {
                            const isActive = activeTheme.presetId === cp.id;
                            return (
                              <div key={cp.id} className={`custom-preset-item ${isActive ? "active" : ""}`}>
                                <span className="cp-swatch" style={{ background: `linear-gradient(135deg, ${cp.config.musicAccent}, ${cp.config.videoAccent})` }} />
                                {renamingThemeId === cp.id ? (
                                  <input
                                    type="text"
                                    autoFocus
                                    className="cp-rename-input"
                                    value={renamingThemeDraft}
                                    onChange={(e) => setRenamingThemeDraft(e.target.value)}
                                    onBlur={() => {
                                      if (renamingThemeDraft.trim()) {
                                        setCustomThemePresets((prev) => prev.map((x) => (x.id === cp.id ? { ...x, name: renamingThemeDraft.trim() } : x)));
                                      }
                                      setRenamingThemeId(null);
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") {
                                        if (renamingThemeDraft.trim()) {
                                          setCustomThemePresets((prev) => prev.map((x) => (x.id === cp.id ? { ...x, name: renamingThemeDraft.trim() } : x)));
                                        }
                                        setRenamingThemeId(null);
                                      } else if (e.key === "Escape") {
                                        setRenamingThemeId(null);
                                      }
                                    }}
                                  />
                                ) : (
                                  <button type="button" className="cp-apply-btn" onClick={() => updateSetting("theme", { ...cp.config })}>
                                    {cp.name}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="cp-icon-btn"
                                  title="Rename preset"
                                  onClick={() => { setRenamingThemeId(cp.id); setRenamingThemeDraft(cp.name); }}
                                >
                                  <Pencil size={12} />
                                </button>
                                <button
                                  type="button"
                                  className="cp-icon-btn danger"
                                  title="Delete preset"
                                  onClick={() => setCustomThemePresets((prev) => prev.filter((x) => x.id !== cp.id))}
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              {settingsTab === "video" && (
                <div className="settings-group">
                  <EqualizerDspPanel
                    variant="video"
                    title="Video Equalizer & DSP"
                    subtitle="Scoped independently for movies, dialogue, and video playback"
                    dsp={settings.videoDsp}
                    boostPct={settings.videoBoost}
                    channelMode={settings.videoChannelMode}
                    audioOutputs={audioOutputs}
                    selectedSinkId={settings.audioOutputDeviceId}
                    analyserNode={videoControlRef.current?.getAnalyser?.() ?? null}
                    isAudioPlaying={Boolean(activeVideo && videoIsPlaying)}
                    spatial8DEnabled={settings.video8DEnabled}
                    spatial8DSpeed={settings.video8DSpeed}
                    spatial8DDistance={settings.video8DDistance}
                    customPresets={customDspPresets}
                    onChangeDsp={(patch) => updateSetting("videoDsp", { ...settings.videoDsp, ...patch })}
                    onResetDsp={() => {
                      updateSetting("videoDsp", createDefaultDspProfile());
                      updateSetting("videoBoost", 100);
                      updateSetting("videoChannelMode", "stereo");
                      updateSetting("video8DEnabled", false);
                      updateSetting("video8DDistance", 45);
                    }}
                    onChangeBoostPct={(pct) => updateSetting("videoBoost", pct)}
                    onChangeChannelMode={(m) => updateSetting("videoChannelMode", m)}
                    onSelectSinkId={(id) => updateSetting("audioOutputDeviceId", id)}
                    onChangeSpatial8D={(enabled, speed, distance) => {
                      updateSetting("video8DEnabled", enabled);
                      updateSetting("video8DSpeed", speed);
                      updateSetting("video8DDistance", distance);
                    }}
                    onSaveCustomPreset={(name) => saveCustomDspPreset(name, "video")}
                    onDeleteCustomPreset={deleteCustomDspPreset}
                  />

                  <div className="settings-divider" />
                  <div className="settings-section-title">Video Playback & Library</div>
                  <div className="setting-row"><div><div className="setting-label">Show Recently Watched Section</div><div className="setting-desc">Display your recent watch strip at the top of Videos</div></div><CapsuleToggle variant="video" checked={settings.showRecentWatch} onChange={() => updateSetting("showRecentWatch", !settings.showRecentWatch)} /></div>
                  <div className="setting-row"><div><div className="setting-label">Auto-Play Next Video</div><div className="setting-desc">Automatically play the next video in Up Next</div></div><CapsuleToggle variant="video" checked={settings.autoPlayNextVideo} onChange={() => updateSetting("autoPlayNextVideo", !settings.autoPlayNextVideo)} /></div>
                  <div className="setting-row"><div><div className="setting-label">Sequential Episode Auto-Order</div><div className="setting-desc">Order folder &amp; playlist videos naturally (S01E01 → S01E02, Part 1 → Part 2) for Up Next and auto-play</div></div><CapsuleToggle variant="video" checked={settings.sequentialEpisodeOrder} onChange={() => updateSetting("sequentialEpisodeOrder", !settings.sequentialEpisodeOrder)} /></div>
                  <div className="setting-row"><div><div className="setting-label">Auto-Load Subtitles</div><div className="setting-desc">Automatically enable embedded or matching .srt, .vtt, and .ass subtitles</div></div><CapsuleToggle variant="video" checked={settings.autoLoadSubtitles} onChange={() => updateSetting("autoLoadSubtitles", !settings.autoLoadSubtitles)} /></div>
                  <div className="setting-row">
                    <div><div className="setting-label">Preferred Subtitle Language</div><div className="setting-desc">Auto-select matching embedded track when multiple subtitle languages exist</div></div>
                    <select className="setting-select" value={settings.preferredSubtitleLang} onChange={(e) => updateSetting("preferredSubtitleLang", e.target.value)}>
                      <option value="auto">Auto (First Available)</option>
                      <option value="eng">English (eng/en)</option>
                      <option value="jpn">Japanese (jpn/ja)</option>
                      <option value="spa">Spanish (spa/es)</option>
                      <option value="fre">French (fre/fr)</option>
                      <option value="ger">German (ger/de)</option>
                      <option value="hin">Hindi (hin/hi)</option>
                    </select>
                  </div>
                  <div className="setting-row">
                    <div><div className="setting-label">Subtitle &amp; Audio Sync Step</div><div className="setting-desc">Adjustment step per click/hotkey when shifting timing offset</div></div>
                    <select className="setting-select" value={settings.subtitleSyncStepMs} onChange={(e) => updateSetting("subtitleSyncStepMs", Number(e.target.value))}>
                      <option value={50}>±50 ms</option>
                      <option value={100}>±100 ms</option>
                      <option value={250}>±250 ms</option>
                      <option value={500}>±500 ms</option>
                    </select>
                  </div>
                  <div className="setting-row">
                    <div><div className="setting-label">Subtitle Font Size ({settings.subtitleStyle.fontSize}px)</div><div className="setting-desc">Scale caption text size across video playback</div></div>
                    <div className="setting-slider-wrap">
                      <input
                        type="range"
                        min={14}
                        max={40}
                        step={1}
                        value={settings.subtitleStyle.fontSize}
                        onChange={(e) => setSettings((prev) => ({ ...prev, subtitleStyle: { ...prev.subtitleStyle, fontSize: Number(e.target.value) } }))}
                      />
                      <button type="button" className="mini-reset-btn" onClick={() => setSettings((prev) => ({ ...prev, subtitleStyle: { ...DEFAULT_SUBTITLE_STYLE } }))}>Reset</button>
                    </div>
                  </div>
                  <div className="setting-row"><div><div className="setting-label">GPU / Hardware Video Decoding</div><div className="setting-desc">Prefer hardware-accelerated video decoding when supported by your GPU</div></div><CapsuleToggle variant="video" checked={settings.videoHardwareDecoding} onChange={() => updateSetting("videoHardwareDecoding", !settings.videoHardwareDecoding)} /></div>
                  <div className="setting-row"><div><div className="setting-label">Prevent Display Sleep During Video</div><div className="setting-desc">Keep screen awake automatically while video playback is active</div></div><CapsuleToggle variant="video" checked={settings.preventDisplaySleep} onChange={() => updateSetting("preventDisplaySleep", !settings.preventDisplaySleep)} /></div>
                  <div className="setting-row">
                    <div><div className="setting-label">Playback Resume Behavior</div><div className="setting-desc">Automatically continue from saved position or always start from 0:00</div></div>
                    <div className="assoc-actions">
                      <select className="setting-select" value={settings.resumeBehavior} onChange={(e) => updateSetting("resumeBehavior", e.target.value as "always" | "off")}>
                        <option value="always">Auto-Resume Saved Position</option>
                        <option value="off">Always Start from Beginning</option>
                      </select>
                      <select
                        className="setting-select"
                        disabled={settings.resumeBehavior === "off"}
                        value={settings.resumeThresholdSeconds}
                        onChange={(e) => updateSetting("resumeThresholdSeconds", Number(e.target.value))}
                        title="Minimum video duration required to remember resume position"
                      >
                        <option value={5}>Min 5s clip</option>
                        <option value={10}>Min 10s clip</option>
                        <option value={30}>Min 30s clip</option>
                        <option value={60}>Min 1m clip</option>
                        <option value={120}>Min 2m clip</option>
                      </select>
                    </div>
                  </div>
                  <div className="setting-row">
                    <div><div className="setting-label">Default Aspect Ratio</div><div className="setting-desc">Framing preset applied when opening videos</div></div>
                    <select className="setting-select" value={settings.defaultAspectRatio} onChange={(e) => updateSetting("defaultAspectRatio", e.target.value as VideoAspectPreset)}>
                      <option value="auto">Auto (Original)</option>
                      <option value="16:9">16:9 Widescreen</option>
                      <option value="21:9">21:9 Ultrawide</option>
                      <option value="2.39:1">2.39:1 Anamorphic</option>
                      <option value="fit">Fit Frame</option>
                      <option value="fill">Fill / Crop</option>
                    </select>
                  </div>
                  <div className="setting-row"><div><div className="setting-label">Timeline Hover Preview Thumbnails</div><div className="setting-desc">Show live video preview frames when hovering across the scrubber bar</div></div><CapsuleToggle variant="video" checked={settings.enableTimelineHoverPreview} onChange={() => updateSetting("enableTimelineHoverPreview", !settings.enableTimelineHoverPreview)} /></div>
                  <div className="setting-row"><div><div className="setting-label">Library Card Hover Video Preview</div><div className="setting-desc">Play muted inline preview loop when hovering video thumbnails for 800ms</div></div><CapsuleToggle variant="video" checked={settings.enableCardHoverPreview} onChange={() => updateSetting("enableCardHoverPreview", !settings.enableCardHoverPreview)} /></div>
                  <div className="setting-row">
                    <div><div className="setting-label">Default Frame Snapshot Format</div><div className="setting-desc">Image file format used when capturing video frame snapshots</div></div>
                    <select className="setting-select" value={settings.defaultSnapshotFormat} onChange={(e) => updateSetting("defaultSnapshotFormat", e.target.value as "png" | "jpg")}>
                      <option value="png">PNG (Lossless)</option>
                      <option value="jpg">JPG (Compact)</option>
                    </select>
                  </div>
                  <div className="setting-row"><div><div className="setting-label">Show Chapters Strip</div><div className="setting-desc">Display chapter preview cards below the video</div></div><CapsuleToggle variant="video" checked={settings.showChaptersStrip} onChange={() => updateSetting("showChaptersStrip", !settings.showChaptersStrip)} /></div>
                  <div className="setting-row"><div><div className="setting-label">Default Theater Mode</div><div className="setting-desc">Open videos in wide theater layout by default</div></div><CapsuleToggle variant="video" checked={settings.defaultTheaterMode} onChange={() => updateSetting("defaultTheaterMode", !settings.defaultTheaterMode)} /></div>
                  <div className="setting-row">
                    <div><div className="setting-label">Default Playback Speed</div><div className="setting-desc">Starting speed for all videos</div></div>
                    <select className="setting-select" value={settings.defaultVideoSpeed} onChange={(e) => updateSetting("defaultVideoSpeed", Number(e.target.value))}>
                      <option value={0.25}>0.25x</option><option value={0.5}>0.5x</option><option value={0.75}>0.75x</option><option value={1}>Normal (1x)</option><option value={1.25}>1.25x</option><option value={1.5}>1.5x</option><option value={1.75}>1.75x</option><option value={2}>2x</option><option value={2.5}>2.5x</option><option value={3}>3x</option>
                    </select>
                  </div>
                  <div className="setting-row">
                    <div><div className="setting-label">Arrow Key / Double-Click Seek</div><div className="setting-desc">Seconds skipped when seeking forward or back</div></div>
                    <select className="setting-select" value={settings.seekStepSeconds} onChange={(e) => updateSetting("seekStepSeconds", Number(e.target.value))}>
                      <option value={5}>5 seconds</option><option value={10}>10 seconds</option><option value={15}>15 seconds</option><option value={30}>30 seconds</option>
                    </select>
                  </div>
                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Enable Intro / Outro Skip</div>
                      <div className="setting-desc">Show Skip Intro / Outro buttons and enable the N skip shortcut</div>
                    </div>
                    <CapsuleToggle
                      variant="video"
                      checked={settings.introOutroSkipEnabled}
                      onChange={() => updateSetting("introOutroSkipEnabled", !settings.introOutroSkipEnabled)}
                    />
                  </div>
                  {(
                    [
                      {
                        key: "introSkipSeconds" as const,
                        label: "Intro Skip Interval",
                        desc: "Custom skip duration used near the start of episodes (Shortcut: N)",
                        presets: [
                          { val: 30, text: "+30s" },
                          { val: 60, text: "+60s" },
                          { val: 85, text: "+85s (Anime OP)" },
                          { val: 90, text: "+90s (Series Intro)" },
                          { val: 120, text: "+120s" },
                        ],
                      },
                      {
                        key: "outroSkipSeconds" as const,
                        label: "Outro Skip Interval",
                        desc: "Custom skip duration used during ending credits when no next episode auto-triggers",
                        presets: [
                          { val: 30, text: "+30s" },
                          { val: 60, text: "+60s" },
                          { val: 85, text: "+85s (Anime ED)" },
                          { val: 90, text: "+90s (Credits)" },
                          { val: 120, text: "+120s" },
                        ],
                      },
                    ]
                  ).map((row) => {
                    const curVal = settings[row.key];
                    const presetVals = row.presets.map((p) => p.val);
                    return (
                      <div key={row.key} className="setting-row">
                        <div>
                          <div className="setting-label">{row.label} ({curVal}s)</div>
                          <div className="setting-desc">{row.desc}</div>
                        </div>
                        <div className="setting-slider-wrap">
                          <select
                            className="setting-select"
                            disabled={!settings.introOutroSkipEnabled}
                            value={presetVals.includes(curVal) ? String(curVal) : "custom"}
                            onChange={(e) => {
                              if (e.target.value !== "custom") updateSetting(row.key, Number(e.target.value));
                            }}
                          >
                            {row.presets.map((p) => (
                              <option key={p.val} value={String(p.val)}>{p.text}</option>
                            ))}
                            <option value="custom">Custom ({curVal}s)</option>
                          </select>
                          <input
                            type="number"
                            className="setting-number-input"
                            min={5}
                            max={300}
                            step={5}
                            disabled={!settings.introOutroSkipEnabled}
                            value={curVal}
                            onChange={(e) => updateSetting(row.key, Math.max(5, Math.min(300, Number(e.target.value) || 85)))}
                            title="Custom skip seconds (5–300)"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {settingsTab === "music" && (
                <div className="settings-group">
                  <EqualizerDspPanel
                    variant="music"
                    title="Music Equalizer & DSP"
                    subtitle="Independent studio equalizer, AutoEQ, spatial width & boost for Music playback"
                    dsp={settings.musicDsp}
                    boostPct={settings.musicBoost}
                    channelMode={settings.musicChannelMode}
                    audioOutputs={audioOutputs}
                    selectedSinkId={settings.audioOutputDeviceId}
                    analyserNode={getMediaElementAnalyser(audioRef.current)}
                    isAudioPlaying={Boolean(activeTrack && isPlaying)}
                    spatial8DEnabled={settings.music8DEnabled}
                    spatial8DSpeed={settings.music8DSpeed}
                    spatial8DDistance={settings.music8DDistance}
                    customPresets={customDspPresets}
                    onChangeDsp={(patch) => updateSetting("musicDsp", { ...settings.musicDsp, ...patch })}
                    onResetDsp={() => {
                      updateSetting("musicDsp", createDefaultDspProfile());
                      updateSetting("musicBoost", 100);
                      updateSetting("musicChannelMode", "stereo");
                      updateSetting("music8DEnabled", false);
                      updateSetting("music8DDistance", 45);
                    }}
                    onChangeBoostPct={(pct) => updateSetting("musicBoost", pct)}
                    onChangeChannelMode={(m) => updateSetting("musicChannelMode", m)}
                    onSelectSinkId={(id) => updateSetting("audioOutputDeviceId", id)}
                    onChangeSpatial8D={(enabled, speed, distance) => {
                      updateSetting("music8DEnabled", enabled);
                      updateSetting("music8DSpeed", speed);
                      updateSetting("music8DDistance", distance);
                    }}
                    onSaveCustomPreset={(name) => saveCustomDspPreset(name, "music")}
                    onDeleteCustomPreset={deleteCustomDspPreset}
                  />

                  <div className="settings-divider" />
                  <div className="settings-section-title">Loudness Leveling, Gapless &amp; Crossfade</div>
                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Loudness Normalization / ReplayGain</div>
                      <div className="setting-desc">
                        Level volume evenly across tracks using ReplayGain tags or automatic acoustic loudness{activeTrack ? ` (Now: ${activeTrackLoudness.label}${activeTrackLoudness.appliedDb !== 0 ? ` ${activeTrackLoudness.appliedDb > 0 ? "+" : ""}${activeTrackLoudness.appliedDb} dB` : ""})` : ""}
                      </div>
                    </div>
                    <select
                      className="setting-select"
                      value={settings.musicLoudnessNorm}
                      onChange={(e) => updateSetting("musicLoudnessNorm", e.target.value as LoudnessNormMode)}
                    >
                      <option value="auto">Auto (ReplayGain + RMS Leveling)</option>
                      <option value="track">ReplayGain Track (Fallback Auto)</option>
                      <option value="album">ReplayGain Album (Fallback Track)</option>
                      <option value="off">Off (Original Dynamics)</option>
                    </select>
                  </div>
                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Crossfade Duration ({settings.musicCrossfadeSeconds === 0 ? "Off" : `${settings.musicCrossfadeSeconds}s`})</div>
                      <div className="setting-desc">Smoothly overlap and blend track endings into the next track (0s–12s)</div>
                    </div>
                    <div className="setting-slider-wrap">
                      <input
                        type="range"
                        className="music-range"
                        min={0}
                        max={12}
                        step={0.5}
                        value={settings.musicCrossfadeSeconds}
                        onChange={(e) => updateSetting("musicCrossfadeSeconds", Number(e.target.value))}
                      />
                      <button type="button" className="mini-reset-btn" onClick={() => updateSetting("musicCrossfadeSeconds", 0)}>0s</button>
                    </div>
                  </div>
                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Gapless Playback</div>
                      <div className="setting-desc">Pre-buffer the upcoming track on a standby audio deck for seamless zero-gap transitions</div>
                    </div>
                    <CapsuleToggle
                      variant="music"
                      checked={settings.musicGaplessPlayback}
                      onChange={() => updateSetting("musicGaplessPlayback", !settings.musicGaplessPlayback)}
                    />
                  </div>
                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Silence Trimming at Track Boundaries</div>
                      <div className="setting-desc">Automatically skip silent lead-ins and trailing silence gaps between tracks</div>
                    </div>
                    <CapsuleToggle
                      variant="music"
                      checked={settings.musicSilenceTrimming}
                      onChange={() => updateSetting("musicSilenceTrimming", !settings.musicSilenceTrimming)}
                    />
                  </div>

                  <div className="settings-divider" />
                  <div className="settings-section-title">Music Playback & Visuals</div>
                  <div className="setting-row">
                    <div><div className="setting-label">Music Playback Speed</div><div className="setting-desc">Variable speed (0.25x – 3x) with pitch preservation</div></div>
                    <select className="setting-select" value={settings.musicSpeed} onChange={(e) => updateSetting("musicSpeed", Number(e.target.value))}>
                      {[0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3].map((s) => (
                        <option key={s} value={s}>{s === 1 ? "Normal (1x)" : `${s}x`}</option>
                      ))}
                    </select>
                  </div>
                  <div className="setting-row"><div><div className="setting-label">Auto-Play Next Song</div><div className="setting-desc">Continue playing the next track when one ends</div></div><CapsuleToggle variant="music" checked={settings.autoPlayNextTrack} onChange={() => updateSetting("autoPlayNextTrack", !settings.autoPlayNextTrack)} /></div>
                  <div className="setting-row"><div><div className="setting-label">Ambient Header Glow</div><div className="setting-desc">Extract dominant colors from the active cover art for subtle background glow</div></div><CapsuleToggle variant="music" checked={settings.musicAmbientGlow} onChange={() => updateSetting("musicAmbientGlow", !settings.musicAmbientGlow)} /></div>
                  <div className="setting-row"><div><div className="setting-label">Show Audio Format Badges</div><div className="setting-desc">Display FLAC / MP3 / MP4 AUDIO pills in the tracklist</div></div><CapsuleToggle variant="music" checked={settings.showMusicFormatBadge} onChange={() => updateSetting("showMusicFormatBadge", !settings.showMusicFormatBadge)} /></div>
                  <div className="setting-row"><div><div className="setting-label">Auto-Load Local .lrc / Lyrics Files</div><div className="setting-desc">Automatically read matching .lrc, .txt, or embedded lyrics tags when playing tracks</div></div><CapsuleToggle variant="music" checked={settings.autoLoadLyrics} onChange={() => updateSetting("autoLoadLyrics", !settings.autoLoadLyrics)} /></div>
                  <div className="setting-row">
                    <div><div className="setting-label">Lyrics Font Size ({settings.lyricsFontSize}px)</div><div className="setting-desc">Adjust text size in the fullscreen Synced Lyrics view</div></div>
                    <div className="setting-slider-wrap">
                      <input
                        type="range"
                        className="music-range"
                        min={16}
                        max={38}
                        step={1}
                        value={settings.lyricsFontSize}
                        onChange={(e) => updateSetting("lyricsFontSize", Number(e.target.value))}
                      />
                      <button type="button" className="mini-reset-btn" onClick={() => updateSetting("lyricsFontSize", 26)}>26px</button>
                    </div>
                  </div>
                  <div className="setting-row"><div><div className="setting-label">Include Video Files as Audio-Only in Music Mode</div><div className="setting-desc">Show video files alongside audio tracks inside Music playlists and library views</div></div><CapsuleToggle variant="music" checked={settings.playVideosAsAudioOnly} onChange={() => updateSetting("playVideosAsAudioOnly", !settings.playVideosAsAudioOnly)} /></div>

                  <div className="settings-divider" />
                  <div className="settings-section-title">Real-Time Audio Visualizer</div>
                  <div className="vis-settings-card">
                    <div className="vis-settings-header">
                      <div>
                        <div className="setting-label">Visualizer Style</div>
                        <div className="setting-desc">Choose from 7 live audio visualizer engines or turn visuals off</div>
                      </div>
                      <select
                        className="setting-select"
                        value={settings.musicVisualizerStyle}
                        onChange={(e) => updateSetting("musicVisualizerStyle", e.target.value as AudioVisualizerStyle)}
                      >
                        {AUDIO_VISUALIZER_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>{opt.label}</option>
                        ))}
                      </select>
                    </div>

                    <div className="vis-style-pills">
                      {AUDIO_VISUALIZER_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          className={`vis-style-pill ${settings.musicVisualizerStyle === opt.id ? "active" : ""}`}
                          title={opt.desc}
                          onClick={() => updateSetting("musicVisualizerStyle", opt.id)}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    {settings.musicVisualizerStyle !== "off" && (
                      <AudioVisualizer
                        styleId={settings.musicVisualizerStyle}
                        analyserNode={getMediaElementAnalyser(audioRef.current)}
                        isPlaying={Boolean(activeTrack && isPlaying)}
                        intensity={settings.musicVisualizerIntensity}
                        accentRgb={coverColors?.primaryRgb}
                        demoAnimate={!activeTrack || !isPlaying}
                        height={102}
                        className="vis-settings-preview"
                      />
                    )}
                  </div>

                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Visualizer Sensitivity ({settings.musicVisualizerIntensity}%)</div>
                      <div className="setting-desc">Scale reactive bar height, radial pulse radius, and wave amplitude</div>
                    </div>
                    <div className="setting-slider-wrap">
                      <input
                        type="range"
                        className="music-range"
                        min={50}
                        max={200}
                        step={5}
                        disabled={settings.musicVisualizerStyle === "off"}
                        value={settings.musicVisualizerIntensity}
                        onChange={(e) => updateSetting("musicVisualizerIntensity", Number(e.target.value))}
                      />
                      <button type="button" className="mini-reset-btn" onClick={() => updateSetting("musicVisualizerIntensity", 100)}>100%</button>
                    </div>
                  </div>
                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Show Visualizer in Now Playing Panel</div>
                      <div className="setting-desc">Display the real-time audio visualizer under album artwork in the side panel</div>
                    </div>
                    <CapsuleToggle
                      variant="music"
                      checked={settings.musicVisualizerInNowPlaying}
                      onChange={() => updateSetting("musicVisualizerInNowPlaying", !settings.musicVisualizerInNowPlaying)}
                    />
                  </div>
                  <div className="setting-row">
                    <div>
                      <div className="setting-label">Show Visualizer in Lyrics View</div>
                      <div className="setting-desc">Display a live music visualizer header while reading synced lyrics</div>
                    </div>
                    <CapsuleToggle
                      variant="music"
                      checked={settings.musicVisualizerInLyrics}
                      onChange={() => updateSetting("musicVisualizerInLyrics", !settings.musicVisualizerInLyrics)}
                    />
                  </div>
                </div>
              )}

              {settingsTab === "controls" && (() => {
                const disabledSet = new Set(settings.disabledShortcuts || []);
                const toggleInAppShortcut = (id: string) => {
                  const next = new Set(settings.disabledShortcuts || []);
                  if (next.has(id)) next.delete(id);
                  else next.add(id);
                  updateSetting("disabledShortcuts", Array.from(next));
                };

                const allEntries = [
                  ...IN_APP_KEYBINDS.map((entry) => {
                    const enabled = entry.alwaysEnabled || (settings.inAppShortcutsEnabled && !disabledSet.has(entry.id));
                    const reason = !entry.alwaysEnabled && !settings.inAppShortcutsEnabled
                      ? "In-app shortcuts disabled"
                      : !entry.alwaysEnabled && disabledSet.has(entry.id)
                      ? "Disabled"
                      : null;
                    return { kind: "in_app" as const, entry, enabled, reason };
                  }),
                  ...GLOBAL_HOTKEY_META.map((item) => {
                    const currentShortcut = settings.globalHotkeys[item.action] || "";
                    const regStatus = hotkeyStatuses[item.action];
                    const enabled = Boolean(settings.globalHotkeysEnabled && currentShortcut && regStatus?.registered !== false);
                    const reason = !settings.globalHotkeysEnabled
                      ? "Global hotkeys OFF"
                      : !currentShortcut
                      ? "No shortcut assigned"
                      : regStatus?.error
                      ? regStatus.error
                      : null;
                    return {
                      kind: "global" as const,
                      category: GLOBAL_HOTKEY_CATEGORY[item.action],
                      item,
                      currentShortcut,
                      enabled,
                      reason,
                    };
                  }),
                ];

                const enabledCount = allEntries.filter((e) => e.enabled).length;
                const disabledCount = allEntries.length - enabledCount;

                return (
                  <div className="settings-group">
                    <div className="keybinds-header-bar">
                      <div className="keybinds-summary-pills">
                        <span className="kb-status-badge on">{enabledCount} Enabled</span>
                        <span className="kb-status-badge off">{disabledCount} Disabled</span>
                      </div>
                      <button
                        type="button"
                        className="small-btn"
                        onClick={() => {
                          updateSetting("globalHotkeys", { ...DEFAULT_GLOBAL_HOTKEYS });
                          updateSetting("globalHotkeysEnabled", true);
                          updateSetting("inAppShortcutsEnabled", true);
                          updateSetting("disabledShortcuts", []);
                        }}
                      >
                        <RotateCcw size={13} /> Reset All Keybinds
                      </button>
                    </div>

                    <div className="setting-row">
                      <div>
                        <div className="setting-label">Enable Global System-Wide Hotkeys</div>
                        <div className="setting-desc">Control VMP playback even while another app or game is focused</div>
                      </div>
                      <CapsuleToggle variant="universal" checked={settings.globalHotkeysEnabled} onChange={() => updateSetting("globalHotkeysEnabled", !settings.globalHotkeysEnabled)} />
                    </div>
                    <div className="setting-row">
                      <div>
                        <div className="setting-label">Enable In-App &amp; Video Player Shortcuts</div>
                        <div className="setting-desc">Single-key player controls (Space, Arrows, F, T, M) and app shortcuts (Ctrl+N, Esc)</div>
                      </div>
                      <CapsuleToggle variant="universal" checked={settings.inAppShortcutsEnabled} onChange={() => updateSetting("inAppShortcutsEnabled", !settings.inAppShortcutsEnabled)} />
                    </div>

                    {KEYBIND_CATEGORIES.map((category) => {
                      const catItems = allEntries.filter((entry) =>
                        entry.kind === "in_app" ? entry.entry.category === category : entry.category === category
                      );
                      if (catItems.length === 0) return null;

                      return (
                        <div key={category} className="keybind-category-block">
                          <div className="settings-divider" />
                          <div className="settings-section-title"><Keyboard size={13} /> {category}</div>
                          <div className="keybinds-list">
                            {catItems.map((entry) => {
                              if (entry.kind === "in_app") {
                                const { id, label, desc, scope, keys = [], toggleable, alwaysEnabled } = entry.entry;
                                return (
                                  <div key={id} className={`setting-row hotkey-row ${entry.enabled ? "" : "is-disabled-row"}`}>
                                    <div className="keybind-info-col">
                                      <div className="keybind-title-row">
                                        <span className="setting-label">{label}</span>
                                        <span className="keybind-scope-tag">{scope}</span>
                                        <span className={`kb-status-badge ${entry.enabled ? "on" : "off"}`}>
                                          {entry.enabled ? "Enabled" : "Disabled"}
                                        </span>
                                      </div>
                                      <div className="setting-desc">
                                        {desc}{entry.reason && entry.reason !== "Disabled" ? ` • ${entry.reason}` : ""}
                                      </div>
                                    </div>
                                    <div className="hotkey-controls">
                                      <div className="keycap-group">
                                        {keys.map((k) => <kbd key={k} className="keycap-badge">{k}</kbd>)}
                                      </div>
                                      {toggleable && !alwaysEnabled && (
                                        <button
                                          type="button"
                                          className={`kb-toggle-btn ${!disabledSet.has(id) ? "active" : ""}`}
                                          disabled={!settings.inAppShortcutsEnabled}
                                          onClick={() => toggleInAppShortcut(id)}
                                          title={disabledSet.has(id) ? "Enable shortcut" : "Disable shortcut"}
                                        >
                                          {disabledSet.has(id) ? "Off" : "On"}
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                );
                              }

                              const { item, currentShortcut, enabled, reason } = entry;
                              const isRec = recordingHotkey === item.action;
                              return (
                                <div key={`global_${item.action}`} className={`setting-row hotkey-row ${enabled ? "" : "is-disabled-row"}`}>
                                  <div className="keybind-info-col">
                                    <div className="keybind-title-row">
                                      <span className="setting-label">{item.label}</span>
                                      <span className="keybind-scope-tag global">Global OS</span>
                                      <span className={`kb-status-badge ${enabled ? "on" : "off"}`}>
                                        {enabled ? "Enabled" : "Disabled"}
                                      </span>
                                    </div>
                                    <div className="setting-desc">{item.desc}</div>
                                    {reason && <div className="hotkey-reason">{reason}</div>}
                                  </div>
                                  <div className="hotkey-controls">
                                    <button
                                      type="button"
                                      className={`hotkey-capture-btn ${isRec ? "recording" : ""} ${!currentShortcut ? "unassigned" : ""}`}
                                      onClick={() => setRecordingHotkey(isRec ? null : item.action)}
                                      onBlur={() => { if (isRec) setRecordingHotkey(null); }}
                                      onKeyDown={(e) => {
                                        if (!isRec) return;
                                        e.preventDefault();
                                        e.stopPropagation();
                                        if (e.key === "Escape") { setRecordingHotkey(null); return; }
                                        const combo = formatHotkeyFromEvent(e);
                                        if (!combo) return;
                                        updateSetting("globalHotkeys", { ...settings.globalHotkeys, [item.action]: combo });
                                        setRecordingHotkey(null);
                                      }}
                                    >
                                      {isRec ? "Press keys..." : currentShortcut || "Unassigned"}
                                    </button>
                                    {currentShortcut && (
                                      <button
                                        type="button"
                                        className="folder-remove-btn"
                                        title="Clear shortcut (Disable)"
                                        onClick={() => updateSetting("globalHotkeys", { ...settings.globalHotkeys, [item.action]: "" })}
                                      >
                                        <X size={14} />
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}

              {settingsTab === "about" && (
                <div className="settings-group">
                  <div className="about-hero-card">
                    <img src="/VMP_LOGO.png" alt="VMP - Viper Media Player Logo" className="about-logo" />
                    <div className="about-hero-info">
                      <div className="about-title-row">
                        <h3>VMP - Viper Media Player</h3>
                        <span className="about-version-pill">v{appVersion}</span>
                      </div>
                      <p className="about-desc">
                        A fast, lightweight, strictly offline desktop media player for your local video and music libraries — featuring hardware media controls, studio-grade WebAudio EQ &amp; 200% boost, FFmpeg/FFprobe codec support, smart collections, A-B looping, timestamps, and Windows desktop integration with zero telemetry.
                      </p>
                      <div className="about-badges">
                        <span>100% Offline</span>
                        <span>Local Video &amp; Music</span>
                        <span>Zero Tracking</span>
                      </div>
                    </div>
                  </div>

                  <div className="setting-row assoc-setting-row">
                    <div className="updates-setting-info">
                      <div className="setting-label">
                        Software Updates
                        {availableUpdate && <span className="update-yellow-dot inline" aria-label="Update available" />}
                      </div>
                      <div className="setting-desc">Current installed build: v{appVersion}</div>
                      {updateCheckMessage && (
                        <div className={`updates-status-pill ${updateStatusKind === "up_to_date" ? "ok" : updateStatusKind === "available" ? "warn" : ""}`}>
                          {updateCheckMessage}
                        </div>
                      )}
                      {updateErrorMessage && <div className="updates-error-pill">{updateErrorMessage}</div>}
                      {updateInstalling && updateProgressPct !== null && (
                        <div className="update-progress-wrap">
                          <div className="update-progress-bar">
                            <div className="update-progress-fill" style={{ width: `${updateProgressPct}%` }} />
                          </div>
                          <div className="update-progress-meta">
                            <span>{updateProgressPct}%</span>
                            {updateBytes.total > 0 && (
                              <span>{(updateBytes.downloaded / (1024 * 1024)).toFixed(1)} MB / {(updateBytes.total / (1024 * 1024)).toFixed(1)} MB</span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                    <div className="assoc-actions">
                      {availableUpdate && (
                        <button
                          type="button"
                          className="primary-cta"
                          disabled={updateInstalling}
                          onClick={handleInstallUpdate}
                        >
                          <Upload size={14} /> {updateInstalling ? `Updating (${updateProgressPct ?? 0}%)` : `Update & Restart (v${availableUpdate.version})`}
                        </button>
                      )}
                      <button
                        type="button"
                        className="small-btn"
                        disabled={updateChecking || updateInstalling}
                        onClick={handleCheckForUpdates}
                      >
                        <RefreshCw size={14} /> {updateChecking ? "Checking..." : "Check for Updates"}
                      </button>
                    </div>
                  </div>

                  <div className="settings-divider" />
                  {renderCreatorLinksSection()}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {(["A", "B"] as const).map((deck) => (
        <audio
          key={deck}
          ref={(el) => {
            if (deck === "A") deckARef.current = el;
            else deckBRef.current = el;
            if (activeDeckRef.current === deck) audioRef.current = el;
          }}
          crossOrigin="anonymous"
          onTimeUpdate={(e) => {
            if (activeDeckRef.current !== deck) return;
            const aud = e.currentTarget;
            const pos = aud.currentTime || 0;
            const dur = aud.duration || 0;
            if (musicAbLoop.a !== null && musicAbLoop.b !== null && musicAbLoop.b > musicAbLoop.a) {
              if (pos >= musicAbLoop.b || pos < musicAbLoop.a - 0.5) {
                aud.currentTime = musicAbLoop.a;
                setCurrentTime(musicAbLoop.a);
                return;
              }
            }
            const activeAnalysis = activeTrack ? audioAnalysisMap[activeTrack.path] ?? getCachedAudioAnalysis(activeTrack.path) : null;
            if (
              activeTrack &&
              settings.musicSilenceTrimming &&
              activeAnalysis &&
              activeAnalysis.leadingSilenceSec > 0.12 &&
              trimmedStartAppliedForPathRef.current !== activeTrack.path &&
              pendingAudioResumeRef.current <= 0 &&
              pos < 0.35 &&
              dur > activeAnalysis.leadingSilenceSec + 1.5
            ) {
              trimmedStartAppliedForPathRef.current = activeTrack.path;
              aud.currentTime = activeAnalysis.leadingSilenceSec;
              setCurrentTime(activeAnalysis.leadingSilenceSec);
              return;
            }
            if (!isMusicScrubbingRef.current) setCurrentTime(pos);
            if (activeTrack && dur >= 10) {
              saveResumePosition(activeTrack.path, pos, dur, false);
            }
            if (
              activeTrack &&
              !transitioningRef.current &&
              settings.autoPlayNextTrack &&
              sleepMode !== "end_of_item" &&
              !repeat &&
              musicAbLoop.a === null &&
              dur > 1.5
            ) {
              const effectiveEnd =
                settings.musicSilenceTrimming &&
                activeAnalysis?.effectiveEndSec &&
                activeAnalysis.effectiveEndSec > 0.5 &&
                activeAnalysis.effectiveEndSec <= dur
                  ? activeAnalysis.effectiveEndSec
                  : dur;
              const fadeSec = Math.max(0, Math.min(12, settings.musicCrossfadeSeconds));
              const triggerLead =
                fadeSec > 0 && dur > fadeSec + 1.5
                  ? fadeSec
                  : settings.musicGaplessPlayback || settings.musicSilenceTrimming
                  ? 0.08
                  : 0;
              if (triggerLead > 0 && pos >= effectiveEnd - triggerLead && peekNextAutoTrack()) {
                beginSmoothTrackTransition(fadeSec > 0 && dur > fadeSec + 1.5 ? fadeSec : 0);
              }
            }
          }}
          onLoadedMetadata={(e) => {
            if (activeDeckRef.current !== deck) return;
            const aud = e.currentTarget as HTMLAudioElement & { preservesPitch?: boolean; webkitPreservesPitch?: boolean; mozPreservesPitch?: boolean };
            const dur = aud.duration || 0;
            setDuration(dur);
            aud.playbackRate = settings.musicSpeed;
            if ("preservesPitch" in aud) aud.preservesPitch = settings.preservesPitch;
            if ("webkitPreservesPitch" in aud) aud.webkitPreservesPitch = settings.preservesPitch;
            if ("mozPreservesPitch" in aud) aud.mozPreservesPitch = settings.preservesPitch;
            if (pendingAudioResumeRef.current > 0 && pendingAudioResumeRef.current < dur - 2) {
              aud.currentTime = pendingAudioResumeRef.current;
              setCurrentTime(pendingAudioResumeRef.current);
            }
            pendingAudioResumeRef.current = 0;
            setMusicPosSyncTick((n) => n + 1);
          }}
          onPlay={(e) => {
            if (activeDeckRef.current !== deck) return;
            const aud = e.currentTarget as HTMLAudioElement & { preservesPitch?: boolean; webkitPreservesPitch?: boolean; mozPreservesPitch?: boolean };
            aud.playbackRate = settings.musicSpeed;
            if ("preservesPitch" in aud) aud.preservesPitch = settings.preservesPitch;
            setIsPlaying(true);
            setActiveMediaKind("music");
            setMusicPosSyncTick((n) => n + 1);
          }}
          onPause={(e) => {
            if (activeDeckRef.current !== deck) return;
            setIsPlaying(false);
            const aud = e.currentTarget;
            if (activeTrack && Number.isFinite(aud.duration)) {
              saveResumePosition(activeTrack.path, aud.currentTime || 0, aud.duration, true);
            }
            setMusicPosSyncTick((n) => n + 1);
          }}
          onSeeked={(e) => {
            if (activeDeckRef.current !== deck) return;
            const aud = e.currentTarget;
            if (activeTrack && Number.isFinite(aud.duration)) {
              saveResumePosition(activeTrack.path, aud.currentTime || 0, aud.duration, true);
            }
            setMusicPosSyncTick((n) => n + 1);
          }}
          onEnded={(e) => {
            if (activeDeckRef.current !== deck || transitioningRef.current) return;
            if (activeTrack) clearResumePosition(activeTrack.path);
            if (sleepMode === "end_of_item") {
              executeSleepActionRef.current();
              return;
            }
            const aud = e.currentTarget;
            if (repeat) { aud.currentTime = 0; aud.play().catch(() => {}); }
            else if (settings.autoPlayNextTrack) playNextTrack();
            else setIsPlaying(false);
          }}
        />
      ))}

      {showBottomMusicBar && activeTrack && (
        <footer
          className={`player-bar ${settings.musicAmbientGlow && coverColors ? "ambient-active" : ""}`}
          style={
            settings.musicAmbientGlow && coverColors
              ? ({
                  "--cover-glow-rgb": coverColors.primaryRgb,
                  "--cover-accent-rgb": coverColors.accentRgb,
                } as React.CSSProperties)
              : undefined
          }
        >
          <div className="player-left">
            <div className="mini-art">
              {smtcMusicArtwork ? <img src={smtcMusicArtwork} alt="" className="mini-art-img" /> : activeTrack.kind === "video" ? <Film size={18} /> : <Music size={18} />}
            </div>
            <div className="mini-info">
              <div className="mini-title">{activeTrack.name}</div>
              <div className="mini-sub">
                {musicFolderAliases[activeTrack.folder] || activeTrack.folder} • {activeTrack.ext} • {activeTrack.size_mb} MB
                {settings.musicSpeed !== 1 ? ` • ${settings.musicSpeed}x` : ""}
                {settings.musicBoost > 100 ? ` • Boost ${settings.musicBoost}%` : ""}
              </div>
            </div>
          </div>

          <div className="player-center">
            <div className="player-controls">
              <button className={`ctrl-btn ${shuffle ? "active" : ""}`} onClick={handleToggleShuffle} title={shuffle ? "Non-Repeating Shuffle ON" : "Shuffle OFF"}><Shuffle size={16} /></button>
              <button className="ctrl-btn" onClick={playPrevTrack}><SkipBack size={18} /></button>
              <button className="play-circle" onClick={togglePlayPause}>{isPlaying ? <Pause size={18} /> : <Play size={18} fill="currentColor" />}</button>
              <button className="ctrl-btn" onClick={playNextTrack}><SkipForward size={18} /></button>
              <button className={`ctrl-btn ${repeat ? "active" : ""}`} onClick={() => setRepeat((r) => !r)} title={repeat ? "Repeat ON" : "Repeat OFF"}><Repeat size={16} /></button>
            </div>
            <div className="scrubber">
              <span>{formatTime(currentTime)}</span>
              <WaveformScrubber
                trackKey={activeTrack.path}
                currentTime={currentTime}
                duration={duration}
                peaks={audioAnalysisMap[activeTrack.path]?.peaks ?? getCachedAudioAnalysis(activeTrack.path)?.peaks}
                onScrubStart={() => { isMusicScrubbingRef.current = true; }}
                onScrubEnd={() => { isMusicScrubbingRef.current = false; }}
                onSeek={(val) => {
                  setCurrentTime(val);
                  if (audioRef.current) audioRef.current.currentTime = val;
                }}
                formatTime={formatTime}
              />
              <span>{formatTime(duration)}</span>
            </div>
          </div>

          <div className="player-right">
            <div className="player-popover-anchor">
              <button
                className={`ctrl-btn ${musicSpeedOpen || settings.musicSpeed !== 1 ? "active" : ""}`}
                title={`Playback Speed (${settings.musicSpeed}x)`}
                onClick={() => { setMusicSpeedOpen((o) => !o); setMusicLoopBmOpen(false); setMusicAudioPanelOpen(false); }}
              >
                <Gauge size={17} />
              </button>
              {musicSpeedOpen && (
                <div className="player-popover">
                  <div className="player-popover-header">
                    <span>Music Speed</span>
                    <button type="button" onClick={() => setMusicSpeedOpen(false)}><X size={14} /></button>
                  </div>
                  <div className="speed-chips-grid">
                    {[0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3].map((s) => (
                      <button
                        type="button"
                        key={s}
                        className={settings.musicSpeed === s ? "active" : ""}
                        onClick={() => { updateSetting("musicSpeed", s); setMusicSpeedOpen(false); }}
                      >
                        {s}x
                      </button>
                    ))}
                  </div>
                  <label className="popover-check-row">
                    <input
                      type="checkbox"
                      checked={settings.preservesPitch}
                      onChange={() => updateSetting("preservesPitch", !settings.preservesPitch)}
                    />
                    Preserve Pitch
                  </label>
                </div>
              )}
            </div>

            <div className="player-popover-anchor">
              <button
                className={`ctrl-btn ${musicLoopBmOpen || (musicAbLoop.a !== null && musicAbLoop.b !== null) || (bookmarksMap[activeTrack.path]?.length ?? 0) > 0 ? "active" : ""}`}
                title="A-B Loop & Bookmarks"
                onClick={() => { setMusicLoopBmOpen((o) => !o); setMusicSpeedOpen(false); setMusicAudioPanelOpen(false); }}
              >
                <Bookmark size={17} />
              </button>
              {musicLoopBmOpen && (
                <div className="player-popover wide">
                  <div className="player-popover-header">
                    <span>A-B Loop & Bookmarks</span>
                    <button type="button" onClick={() => setMusicLoopBmOpen(false)}><X size={14} /></button>
                  </div>
                  <div className="popover-sub-label">A-B Section Loop</div>
                  <div className="popover-ab-row">
                    <button type="button" className={musicAbLoop.a !== null ? "active" : ""} onClick={() => setMusicAbLoop((p) => ({ ...p, a: currentTime }))}>
                      Set A {musicAbLoop.a !== null ? `(${formatTime(musicAbLoop.a)})` : ""}
                    </button>
                    <button type="button" className={musicAbLoop.b !== null ? "active" : ""} onClick={() => setMusicAbLoop((p) => ({ a: p.a ?? 0, b: Math.max((p.a ?? 0) + 0.5, currentTime) }))}>
                      Set B {musicAbLoop.b !== null ? `(${formatTime(musicAbLoop.b)})` : ""}
                    </button>
                    {(musicAbLoop.a !== null || musicAbLoop.b !== null) && (
                      <button type="button" onClick={() => setMusicAbLoop({ a: null, b: null })}>Clear</button>
                    )}
                  </div>
                  <div className="popover-sub-label">Timestamp Bookmarks & Notes</div>
                  <div className="popover-bm-form">
                    <input
                      type="text"
                      placeholder={`Label at ${formatTime(currentTime)}`}
                      value={musicBmLabel}
                      onChange={(e) => setMusicBmLabel(e.target.value)}
                    />
                    <input
                      type="text"
                      placeholder="Optional note..."
                      value={musicBmNote}
                      onChange={(e) => setMusicBmNote(e.target.value)}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        addBookmarkForPath(activeTrack.path, currentTime, musicBmLabel, musicBmNote);
                        setMusicBmLabel("");
                        setMusicBmNote("");
                      }}
                    >
                      + Save Here
                    </button>
                  </div>
                  <div className="popover-bm-list">
                    {(bookmarksMap[activeTrack.path] || []).length === 0 ? (
                      <div className="popover-empty">No bookmarks saved for this track.</div>
                    ) : (
                      (bookmarksMap[activeTrack.path] || []).map((bm) => (
                        <div key={bm.id} className="popover-bm-row">
                          <button
                            type="button"
                            className="popover-bm-jump"
                            onClick={() => {
                              if (audioRef.current) {
                                audioRef.current.currentTime = bm.time;
                                setCurrentTime(bm.time);
                              }
                            }}
                          >
                            <span className="bm-ts">{formatTime(bm.time)}</span>
                            <span className="bm-meta">
                              <strong>{bm.label}</strong>
                              {bm.note && <small>{bm.note}</small>}
                            </span>
                          </button>
                          <button type="button" className="popover-bm-del" onClick={() => deleteBookmarkForPath(activeTrack.path, bm.id)}>
                            <Trash2 size={13} />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="player-popover-anchor">
              <button
                className={`ctrl-btn ${musicAudioPanelOpen || settings.musicBoost > 100 || settings.audioOutputDeviceId || trackAudioTracks.length > 1 ? "active" : ""}`}
                title="Boost, Audio Tracks & Output Device"
                onClick={() => { setMusicAudioPanelOpen((o) => !o); setMusicSpeedOpen(false); setMusicLoopBmOpen(false); }}
              >
                <Speaker size={17} />
              </button>
              {musicAudioPanelOpen && (
                <div className="player-popover wide">
                  <div className="player-popover-header">
                    <span>Audio & Output</span>
                    <button type="button" onClick={() => setMusicAudioPanelOpen(false)}><X size={14} /></button>
                  </div>
                  <div className="popover-sub-label">Preamp Boost: {settings.musicBoost}%</div>
                  <input
                    type="range"
                    className="music-range popover-range"
                    min={100}
                    max={200}
                    step={5}
                    value={settings.musicBoost}
                    onChange={(e) => updateSetting("musicBoost", Number(e.target.value))}
                  />
                  <div className="popover-sub-label">
                    Crossfade: {settings.musicCrossfadeSeconds === 0 ? "Off (Gapless)" : `${settings.musicCrossfadeSeconds}s`}
                  </div>
                  <input
                    type="range"
                    className="music-range popover-range"
                    min={0}
                    max={12}
                    step={0.5}
                    value={settings.musicCrossfadeSeconds}
                    onChange={(e) => updateSetting("musicCrossfadeSeconds", Number(e.target.value))}
                  />
                  <div className="popover-sub-label">
                    Loudness / ReplayGain ({activeTrackLoudness.label}{activeTrackLoudness.appliedDb !== 0 ? `: ${activeTrackLoudness.appliedDb > 0 ? "+" : ""}${activeTrackLoudness.appliedDb} dB` : ""})
                  </div>
                  <select
                    className="popover-select"
                    value={settings.musicLoudnessNorm}
                    onChange={(e) => updateSetting("musicLoudnessNorm", e.target.value as LoudnessNormMode)}
                  >
                    <option value="auto">Auto (ReplayGain + RMS)</option>
                    <option value="track">ReplayGain Track</option>
                    <option value="album">ReplayGain Album</option>
                    <option value="off">Off</option>
                  </select>
                  <div className="popover-sub-label">Audio Output Device</div>
                  <select
                    className="popover-select"
                    value={settings.audioOutputDeviceId}
                    onChange={(e) => updateSetting("audioOutputDeviceId", e.target.value)}
                  >
                    <option value="">System Default Output</option>
                    {audioOutputs.map((dev) => (
                      <option key={dev.deviceId} value={dev.deviceId}>
                        {dev.label}
                      </option>
                    ))}
                  </select>
                  {trackAudioTracks.length > 1 && (
                    <>
                      <div className="popover-sub-label">
                        Embedded Audio Tracks {loadingMusicAudio ? "(Switching...)" : ""}
                      </div>
                      <div className="popover-track-list">
                        {trackAudioTracks.map((t) => (
                          <button
                            type="button"
                            key={t.index}
                            disabled={loadingMusicAudio}
                            className={selectedMusicAudioIndex === t.index ? "active" : ""}
                            onClick={() => handleSelectMusicAudioTrack(t.index)}
                          >
                            {t.title || `Track ${t.index + 1}`}{t.language ? ` (${t.language.toUpperCase()})` : ""}{t.codec ? ` • ${t.codec}` : ""}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>

            <button className={`ctrl-btn ${nowPlayingPanelOpen ? "active" : ""}`} title="Now Playing Panel" onClick={() => { setMode("music"); toggleNowPlayingPanel(); }}><PanelRight size={18} /></button>
            <button className={`ctrl-btn ${lyricsOpen ? "active" : ""}`} title="Synced Lyrics (.lrc)" onClick={() => { setMode("music"); setLyricsOpen((o) => !o); }}><Mic2 size={18} /></button>
            <button className={`ctrl-btn ${queuePanelOpen ? "active" : ""}`} title="Queues" onClick={() => { setMode("music"); toggleQueuePanel(); }}><ListOrdered size={18} /></button>
            <button className="ctrl-btn" title="Media & Codec Info" onClick={() => activeTrack && openMediaInfoInspector(activeTrack)}><Info size={17} /></button>
            <button className="ctrl-btn" title="Always-on-Top Compact Mini-Player" onClick={() => setCompactMiniPlayerMode(true, "music")}><PictureInPicture2 size={17} /></button>
            <div className="music-vol-wheel-group" ref={musicVolGroupRef}>
              <button className="ctrl-btn" onClick={() => setMuted((m) => !m)}>{muted || volume === 0 ? <VolumeX size={18} /> : <Volume2 size={18} />}</button>
              <input type="range" className="vol-slider" min={0} max={1} step={0.01} value={muted ? 0 : volume} onChange={(e) => { setMuted(false); setVolume(Number(e.target.value)); }} />
            </div>
          </div>
        </footer>
      )}

      {streamModalOpen && (
        <div className="modal-backdrop" onClick={() => setStreamModalOpen(false)}>
          <div className="stream-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title"><Link2 size={18} /><h3>Open Network / Stream URL (Ctrl+N)</h3></div>
              <button className="modal-close" onClick={() => setStreamModalOpen(false)}><X size={17} /></button>
            </div>
            <div className="stream-modal-body">
              <label className="tool-field-label">Stream URL</label>
              <input
                type="url"
                autoFocus
                className="tool-input"
                placeholder="https://example.com/video.mp4 or http://192.168.1.50:8080/live.mp3"
                value={streamUrlInput}
                onChange={(e) => { setStreamUrlInput(e.target.value); setStreamError(null); }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handlePlayStreamUrl();
                  if (e.key === "Escape") setStreamModalOpen(false);
                }}
              />

              <div className="tool-two-col">
                <div>
                  <label className="tool-field-label">Optional Title</label>
                  <input
                    type="text"
                    className="tool-input"
                    placeholder="My LAN Stream / Internet Radio"
                    value={streamTitleInput}
                    onChange={(e) => setStreamTitleInput(e.target.value)}
                  />
                </div>
                <div>
                  <label className="tool-field-label">Media Type</label>
                  <select
                    className="tool-input"
                    value={streamKindPref}
                    onChange={(e) => setStreamKindPref(e.target.value as "auto" | "video" | "audio")}
                  >
                    <option value="auto">Auto-detect from URL</option>
                    <option value="video">Video Stream</option>
                    <option value="audio">Audio / Radio Stream</option>
                  </select>
                </div>
              </div>

              {streamError && <div className="tool-error-msg">{streamError}</div>}

              <div className="input-modal-actions">
                <button type="button" className="secondary-btn" onClick={() => setStreamModalOpen(false)}>Cancel</button>
                <button type="button" className="primary-cta" onClick={() => handlePlayStreamUrl()}><Play size={14} /> Stream Now</button>
              </div>

              {recentStreams.length > 0 && (
                <div className="recent-streams-box">
                  <div className="recent-streams-header">
                    <span>Recent Network Streams</span>
                    <button type="button" onClick={() => setRecentStreams([])}>Clear</button>
                  </div>
                  <div className="recent-streams-list">
                    {recentStreams.map((rs) => (
                      <button
                        type="button"
                        key={rs.url}
                        className="recent-stream-row"
                        onClick={() => handlePlayStreamUrl(rs.url, rs.kind, rs.title)}
                      >
                        <span className="recent-stream-badge">{rs.kind.toUpperCase()}</span>
                        <span className="recent-stream-meta">
                          <strong>{rs.title}</strong>
                          <small>{rs.url}</small>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {converterOpen && (
        <div className="modal-backdrop" onClick={() => { if (!convRunning) setConverterOpen(false); }}>
          <div className="converter-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title"><ArrowLeftRight size={18} /><h3>Media Converter &amp; Audio Extractor</h3></div>
              <button className="modal-close" disabled={convRunning} onClick={() => setConverterOpen(false)}><X size={17} /></button>
            </div>
            <div className="converter-modal-body">
              <div className="converter-mode-tabs">
                <button
                  type="button"
                  disabled={convRunning}
                  className={convMode === "extract_audio" ? "active" : ""}
                  onClick={() => {
                    const fmt = ffmpegStatus?.available ? "mp3" : "wav";
                    setConvMode("extract_audio");
                    setConvTargetFormat(fmt);
                    if (convInputPath) setConvOutputPath(suggestConvertedPath(convInputPath, "extract_audio", fmt));
                    setConvError(null);
                  }}
                >
                  <FileAudio size={15} /> Extract Audio Track
                </button>
                <button
                  type="button"
                  disabled={convRunning}
                  className={convMode === "convert_video" ? "active" : ""}
                  onClick={() => {
                    setConvMode("convert_video");
                    setConvTargetFormat("mp4");
                    if (convInputPath) setConvOutputPath(suggestConvertedPath(convInputPath, "convert_video", "mp4"));
                    setConvError(null);
                  }}
                >
                  <Film size={15} /> Convert Video
                </button>
              </div>

              <div>
                <label className="tool-field-label">Source File</label>
                <div className="tool-path-row">
                  <input
                    type="text"
                    className="tool-input"
                    placeholder="Choose any video or audio file..."
                    value={convInputPath}
                    onChange={(e) => {
                      const val = e.target.value;
                      setConvInputPath(val);
                      setConvOutputPath(val ? suggestConvertedPath(val, convMode, convTargetFormat) : "");
                    }}
                  />
                  <button type="button" className="small-btn" disabled={convRunning} onClick={handleOpenMediaFileForConverter}>Browse</button>
                </div>
              </div>

              <div className="tool-two-col">
                <div>
                  <label className="tool-field-label">Output Format</label>
                  <select
                    className="tool-input"
                    disabled={convRunning}
                    value={convTargetFormat}
                    onChange={(e) => {
                      const fmt = e.target.value;
                      setConvTargetFormat(fmt);
                      if (convInputPath) setConvOutputPath(suggestConvertedPath(convInputPath, convMode, fmt));
                    }}
                  >
                    {convMode === "extract_audio" ? (
                      <>
                        <option value="wav">WAV (Uncompressed PCM — Built-in &amp; FFmpeg)</option>
                        <option value="mp3">MP3 (Compressed — Requires FFmpeg)</option>
                        <option value="m4a">M4A / AAC (Requires FFmpeg)</option>
                        <option value="flac">FLAC (Lossless — Requires FFmpeg)</option>
                        <option value="ogg">OGG Vorbis (Requires FFmpeg)</option>
                      </>
                    ) : (
                      <>
                        <option value="mp4">MP4 (H.264 + AAC)</option>
                        <option value="mkv">MKV (Matroska)</option>
                        <option value="webm">WebM (VP9 + Opus)</option>
                        <option value="mov">MOV (QuickTime)</option>
                      </>
                    )}
                  </select>
                </div>

                {convMode === "extract_audio" ? (
                  <div>
                    <label className="tool-field-label">Audio Bitrate</label>
                    <select
                      className="tool-input"
                      disabled={convRunning || convTargetFormat === "wav" || convTargetFormat === "flac"}
                      value={convAudioBitrate}
                      onChange={(e) => setConvAudioBitrate(e.target.value)}
                    >
                      <option value="128k">128 kbps</option>
                      <option value="192k">192 kbps (Recommended)</option>
                      <option value="256k">256 kbps</option>
                      <option value="320k">320 kbps (High)</option>
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="tool-field-label">Video Quality Preset</label>
                    <select
                      className="tool-input"
                      disabled={convRunning}
                      value={convVideoQuality}
                      onChange={(e) => setConvVideoQuality(e.target.value)}
                    >
                      <option value="high">High Quality (CRF 18)</option>
                      <option value="balanced">Balanced (CRF 22)</option>
                      <option value="compact">Compact Size (CRF 27)</option>
                      <option value="copy_streams">Fast Remux (Stream Copy)</option>
                    </select>
                  </div>
                )}
              </div>

              {convAudioTracks.length > 1 && (
                <div>
                  <label className="tool-field-label">Source Audio Track</label>
                  <select
                    className="tool-input"
                    disabled={convRunning}
                    value={convAudioTrackIndex}
                    onChange={(e) => setConvAudioTrackIndex(Number(e.target.value))}
                  >
                    {convAudioTracks.map((t) => (
                      <option key={t.index} value={t.index}>
                        Track {t.index + 1}: {t.title || "Audio"} ({t.language})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="tool-field-label">Output Destination</label>
                <div className="tool-path-row">
                  <input
                    type="text"
                    className="tool-input"
                    placeholder="Output file path..."
                    value={convOutputPath}
                    onChange={(e) => setConvOutputPath(e.target.value)}
                  />
                  <button type="button" className="secondary-btn" disabled={convRunning} onClick={handlePickConverterOutput}>Save As...</button>
                </div>
              </div>

              <div className="ffmpeg-engine-banner">
                <div className="ffmpeg-engine-info">
                  <strong>Conversion Engine: </strong>
                  {ffmpegStatus?.available ? (
                    <span className="engine-ok">FFmpeg ready ({ffmpegStatus.source})</span>
                  ) : (
                    <span className="engine-warn">FFmpeg not detected — built-in WAV extraction ready, locate ffmpeg.exe for MP3/MP4/MKV</span>
                  )}
                </div>
                <button type="button" className="mini-reset-btn" disabled={convRunning} onClick={handleBrowseCustomFfmpeg}>
                  {customFfmpegPath ? "Change ffmpeg.exe" : "Locate ffmpeg.exe"}
                </button>
              </div>

              {convRunning && (
                <div className="conv-progress-box">
                  <div className="conv-progress-label"><span>{convProgressMsg || "Converting..."}</span><span>{Math.round(convProgressPct)}%</span></div>
                  <div className="conv-progress-track"><div className="conv-progress-fill" style={{ width: `${Math.min(100, convProgressPct)}%` }} /></div>
                </div>
              )}

              {convError && <div className="tool-error-msg">{convError}</div>}

              {convResult && (
                <div className="conv-success-box">
                  <div>
                    <strong>Done!</strong> Saved {convResult.size_mb} MB to <span>{convResult.output_path}</span>
                  </div>
                  <div className="conv-result-actions">
                    {convResult.media_file && (
                      <button
                        type="button"
                        className="small-btn"
                        onClick={() => {
                          const mf = convResult.media_file!;
                          setConverterOpen(false);
                          if (mf.kind === "video") { setMode("video"); playVideo(mf); }
                          else { setMode("music"); playTrack(mf); }
                        }}
                      >
                        <Play size={13} /> Play Output
                      </button>
                    )}
                    {convResult.media_file && (
                      <button
                        type="button"
                        className="secondary-btn"
                        onClick={() => {
                          const mf = convResult.media_file!;
                          setSingleFiles((prev) => Array.from(new Set([...prev, mf.path])));
                          setFiles((prev) => (prev.some((f) => f.path === mf.path) ? prev : [...prev, mf]));
                        }}
                      >
                        <Plus size={13} /> Add to Library
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className="input-modal-actions">
                <button type="button" className="secondary-btn" disabled={convRunning} onClick={() => setConverterOpen(false)}>Close</button>
                <button type="button" className="primary-cta" disabled={convRunning || !convInputPath} onClick={handleRunConversion}>
                  <ArrowLeftRight size={14} /> {convRunning ? "Processing..." : convMode === "extract_audio" ? "Extract Audio" : "Convert Video"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {mediaInfoModal && (
        <div className="modal-backdrop" onClick={() => setMediaInfoModal(null)}>
          <div className="codec-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title"><Cpu size={18} /><h3>Media & Codec Inspector</h3></div>
              <button className="modal-close" onClick={() => setMediaInfoModal(null)}><X size={17} /></button>
            </div>
            <div className="codec-modal-body">
              <div className="codec-file-banner">
                <div className="codec-file-name">{mediaInfoModal.item.name}</div>
                <div className="codec-file-path" title={mediaInfoModal.item.path}>{mediaInfoModal.item.path}</div>
              </div>

              {mediaInfoModal.loading ? (
                <div className="codec-loading">Inspecting streams & codec metadata via FFprobe...</div>
              ) : mediaInfoModal.error ? (
                <div className="codec-error">Unable to inspect file: {mediaInfoModal.error}</div>
              ) : mediaInfoModal.info ? (
                <div className="codec-sections">
                  <div className="codec-section">
                    <div className="codec-section-title">Container & General</div>
                    <div className="codec-grid">
                      <div className="codec-kv"><span>Format</span><strong>{mediaInfoModal.info.container_format}</strong></div>
                      <div className="codec-kv"><span>File Size</span><strong>{formatFileBytes(mediaInfoModal.info.file_size_bytes)}</strong></div>
                      <div className="codec-kv"><span>Duration</span><strong>{formatTime(mediaInfoModal.info.duration)}</strong></div>
                      <div className="codec-kv"><span>Overall Bitrate</span><strong>{formatBitrate(mediaInfoModal.info.overall_bitrate_bps)}</strong></div>
                    </div>
                  </div>

                  {mediaInfoModal.info.has_video && (
                    <div className="codec-section">
                      <div className="codec-section-title">Video Stream</div>
                      <div className="codec-grid">
                        <div className="codec-kv">
                          <span>Resolution</span>
                          <strong>
                            {mediaInfoModal.info.width && mediaInfoModal.info.height
                              ? `${mediaInfoModal.info.width} × ${mediaInfoModal.info.height}`
                              : "N/A"}
                          </strong>
                        </div>
                        <div className="codec-kv"><span>Frame Rate</span><strong>{mediaInfoModal.info.frame_rate || "N/A"}</strong></div>
                        <div className="codec-kv">
                          <span>Video Codec</span>
                          <strong>
                            {(mediaInfoModal.info.video_codec || "N/A").toUpperCase()}
                            {mediaInfoModal.info.video_profile ? ` (${mediaInfoModal.info.video_profile})` : ""}
                          </strong>
                        </div>
                        <div className="codec-kv"><span>Video Bitrate</span><strong>{formatBitrate(mediaInfoModal.info.video_bitrate_bps)}</strong></div>
                        <div className="codec-kv"><span>Pixel Format</span><strong>{mediaInfoModal.info.pixel_format || "N/A"}</strong></div>
                        <div className="codec-kv"><span>Color Space</span><strong>{mediaInfoModal.info.color_space || "N/A"}</strong></div>
                      </div>
                    </div>
                  )}

                  {mediaInfoModal.info.has_audio && (
                    <div className="codec-section">
                      <div className="codec-section-title">Audio Stream</div>
                      <div className="codec-grid">
                        <div className="codec-kv">
                          <span>Audio Codec</span>
                          <strong>{(mediaInfoModal.info.audio_codec || "N/A").toUpperCase()}</strong>
                        </div>
                        <div className="codec-kv">
                          <span>Sample Rate</span>
                          <strong>
                            {mediaInfoModal.info.sample_rate_hz
                              ? `${mediaInfoModal.info.sample_rate_hz.toLocaleString()} Hz (${(mediaInfoModal.info.sample_rate_hz / 1000).toFixed(1)} kHz)`
                              : "N/A"}
                          </strong>
                        </div>
                        <div className="codec-kv">
                          <span>Channels</span>
                          <strong>
                            {mediaInfoModal.info.channels
                              ? `${mediaInfoModal.info.channels} ch${mediaInfoModal.info.channel_layout ? ` (${mediaInfoModal.info.channel_layout})` : ""}`
                              : mediaInfoModal.info.channel_layout || "N/A"}
                          </strong>
                        </div>
                        <div className="codec-kv"><span>Audio Bitrate</span><strong>{formatBitrate(mediaInfoModal.info.audio_bitrate_bps)}</strong></div>
                        {mediaInfoModal.info.bits_per_sample && (
                          <div className="codec-kv"><span>Bit Depth</span><strong>{mediaInfoModal.info.bits_per_sample}-bit</strong></div>
                        )}
                        {mediaInfoModal.info.audio_codec_long && (
                          <div className="codec-kv"><span>Decoder</span><strong>{mediaInfoModal.info.audio_codec_long}</strong></div>
                        )}
                      </div>
                    </div>
                  )}

                  {mediaInfoModal.info.streams.length > 0 && (
                    <div className="codec-section">
                      <div className="codec-section-title">All Streams ({mediaInfoModal.info.streams.length})</div>
                      <div className="codec-streams-list">
                        {mediaInfoModal.info.streams.map((st) => (
                          <div key={st.index} className="codec-stream-row">
                            <span className="codec-stream-badge">{st.codec_type.toUpperCase()} #{st.index}</span>
                            <span className="codec-stream-main">
                              <strong>{st.codec.toUpperCase()}</strong>
                              {st.language && st.language !== "UND" ? ` • ${st.language}` : ""}
                              {st.title ? ` • ${st.title}` : ""}
                            </span>
                            {st.details && <span className="codec-stream-details">{st.details}</span>}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : null}
              <div className="codec-modal-footer">
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => openInExplorerForPath(mediaInfoModal.item.path)}
                >
                  <FolderOpen size={14} /> Open in File Explorer
                </button>
                <button type="button" className="primary-cta" onClick={() => setMediaInfoModal(null)}>
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {batchPropsModal && (
        <div className="modal-backdrop" onClick={() => setBatchPropsModal(null)}>
          <div className="codec-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title"><Info size={18} /><h3>Properties — {batchPropsModal.title}</h3></div>
              <button className="modal-close" onClick={() => setBatchPropsModal(null)}><X size={17} /></button>
            </div>
            <div className="codec-modal-body">
              <div className="codec-file-banner">
                <div className="codec-file-name">{batchPropsModal.title}</div>
                <div className="codec-file-path">{batchPropsModal.subtitle}</div>
              </div>
              <div className="codec-grid">
                <div className="codec-kv"><span>Total Items</span><strong>{batchPropsModal.folderSummary?.count ?? batchPropsModal.items.length}</strong></div>
                <div className="codec-kv"><span>Total Size</span><strong>{(batchPropsModal.folderSummary?.totalSizeMb ?? 0).toFixed(2)} MB</strong></div>
                <div className="codec-kv">
                  <span>Formats</span>
                  <strong>
                    {batchPropsModal.items.length > 0
                      ? Array.from(new Set(batchPropsModal.items.map((it) => it.ext))).join(", ")
                      : "Virtual Folder"}
                  </strong>
                </div>
                {batchPropsModal.folderSummary?.tags && batchPropsModal.folderSummary.tags.length > 0 && (
                  <div className="codec-kv"><span>Tags</span><strong>{batchPropsModal.folderSummary.tags.join(", ")}</strong></div>
                )}
              </div>
              {batchPropsModal.items.length > 0 && (
                <div className="codec-section">
                  <div className="codec-section-title">Included Files ({batchPropsModal.items.length})</div>
                  <div className="codec-streams-list">
                    {batchPropsModal.items.slice(0, 25).map((it) => (
                      <div key={it.path} className="codec-stream-row">
                        <span className="codec-stream-badge">{it.ext}</span>
                        <span className="codec-stream-main">{it.name}</span>
                        <span className="codec-stream-details">{it.size_mb} MB</span>
                      </div>
                    ))}
                    {batchPropsModal.items.length > 25 && (
                      <div className="details-muted">...and {batchPropsModal.items.length - 25} more files</div>
                    )}
                  </div>
                </div>
              )}
              <div className="codec-modal-footer">
                {batchPropsModal.folderSummary?.revealPath && (
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={() => openInExplorerForPath(batchPropsModal.folderSummary!.revealPath!)}
                  >
                    <FolderOpen size={14} /> Open in File Explorer
                  </button>
                )}
                {mode === "music" && batchPropsModal.items.length > 0 && (
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={() => {
                      const items = batchPropsModal.items;
                      setBatchPropsModal(null);
                      openMetadataEditor(items);
                    }}
                  >
                    <Pencil size={14} /> Edit ID3 &amp; Cover Art
                  </button>
                )}
                <button type="button" className="primary-cta" onClick={() => setBatchPropsModal(null)}>
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {densityZoomOsd && (
        <div className="density-zoom-osd">
          <LayoutGrid size={14} />
          <span>{densityZoomOsd.text}</span>
        </div>
      )}

      {jumpModalOpen && activeVideo && (
        <div className="modal-backdrop" onClick={() => setJumpModalOpen(false)}>
          <div className="stream-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title"><Clock size={18} /><h3>Jump to Exact Timestamp</h3></div>
              <button className="modal-close" onClick={() => setJumpModalOpen(false)}><X size={17} /></button>
            </div>
            <div className="stream-modal-body">
              <p className="modal-subtitle">Enter <code>HH:MM:SS</code>, <code>MM:SS</code>, or total seconds (Shortcut: <code>Ctrl+T</code>).</p>
              <label className="tool-field-label">Target Timestamp (Duration: {formatHmsFull(videoPosState.duration || 0)})</label>
              <input
                type="text"
                autoFocus
                className="tool-input"
                placeholder="00:12:30"
                value={jumpInput}
                onChange={(e) => { setJumpInput(e.target.value); setJumpError(null); }}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleSubmitTimestampJump(); } }}
              />
              {videoPosState.duration > 0 && (
                <div className="jump-presets-row">
                  <button type="button" onClick={() => setJumpInput("00:00:00")}>Start</button>
                  <button type="button" onClick={() => setJumpInput(formatHmsFull(videoPosState.duration * 0.25))}>25%</button>
                  <button type="button" onClick={() => setJumpInput(formatHmsFull(videoPosState.duration * 0.5))}>50%</button>
                  <button type="button" onClick={() => setJumpInput(formatHmsFull(videoPosState.duration * 0.75))}>75%</button>
                  <button type="button" onClick={() => setJumpInput(formatHmsFull(Math.max(0, videoPosState.duration - 10)))}>-10s End</button>
                </div>
              )}
              {jumpError && <div className="tool-error-msg">{jumpError}</div>}
              <div className="input-modal-actions">
                <button type="button" className="secondary-btn" onClick={() => setJumpModalOpen(false)}>Cancel</button>
                <button type="button" className="primary-cta" onClick={handleSubmitTimestampJump}>
                  <Play size={14} /> Jump Here
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {trimModalOpen && activeVideo && (
        <div className="modal-backdrop" onClick={() => { if (!trimRunning) setTrimModalOpen(false); }}>
          <div className="converter-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title"><Scissors size={18} /><h3>Quick Clip Trimmer</h3></div>
              <button className="modal-close" disabled={trimRunning} onClick={() => setTrimModalOpen(false)}><X size={17} /></button>
            </div>
            <div className="converter-modal-body">
              <div className="codec-file-banner">
                <div className="codec-file-name">{activeVideo.name}</div>
                <div className="codec-file-path">Duration: {formatHmsFull(videoPosState.duration || 0)} • Segment: {formatHmsFull(Math.max(0, trimEndSec - trimStartSec))}</div>
              </div>

              <div className="trim-range-grid">
                <div>
                  <label className="tool-field-label">Start Time (seconds)</label>
                  <div className="tool-path-row">
                    <input
                      type="number"
                      min={0}
                      max={Math.max(0, videoPosState.duration || 999999)}
                      step={0.5}
                      disabled={trimRunning}
                      className="tool-input"
                      value={trimStartSec}
                      onChange={(e) => setTrimStartSec(Math.max(0, Number(e.target.value) || 0))}
                    />
                    <button
                      type="button"
                      className="secondary-btn"
                      disabled={trimRunning}
                      onClick={() => setTrimStartSec(+(videoControlRef.current?.getCurrentTime?.() ?? videoPosState.position ?? 0).toFixed(1))}
                    >
                      Use Current ({formatTime(videoControlRef.current?.getCurrentTime?.() ?? videoPosState.position ?? 0)})
                    </button>
                  </div>
                </div>
                <div>
                  <label className="tool-field-label">End Time (seconds)</label>
                  <div className="tool-path-row">
                    <input
                      type="number"
                      min={0}
                      max={Math.max(0, videoPosState.duration || 999999)}
                      step={0.5}
                      disabled={trimRunning}
                      className="tool-input"
                      value={trimEndSec}
                      onChange={(e) => setTrimEndSec(Math.max(0, Number(e.target.value) || 0))}
                    />
                    <button
                      type="button"
                      className="secondary-btn"
                      disabled={trimRunning}
                      onClick={() => setTrimEndSec(+(videoControlRef.current?.getCurrentTime?.() ?? videoPosState.position ?? 0).toFixed(1))}
                    >
                      Use Current
                    </button>
                  </div>
                </div>
              </div>

              {ffmpegStatus?.available && (
                <label className="trim-fast-toggle">
                  <input type="checkbox" disabled={trimRunning} checked={trimFastCopy} onChange={(e) => setTrimFastCopy(e.target.checked)} />
                  <span>Fast lossless stream copy (near-instant cut; uncheck for frame-accurate H.264 re-encode)</span>
                </label>
              )}

              <div>
                <label className="tool-field-label">Output Clip Path</label>
                <div className="tool-path-row">
                  <input
                    type="text"
                    className="tool-input"
                    disabled={trimRunning}
                    value={trimOutputPath}
                    onChange={(e) => setTrimOutputPath(e.target.value)}
                  />
                  <button type="button" className="secondary-btn" disabled={trimRunning} onClick={handlePickTrimOutput}>Save As...</button>
                </div>
              </div>

              <div className="ffmpeg-engine-banner">
                <div className="ffmpeg-engine-info">
                  <strong>Trim Engine: </strong>
                  {ffmpegStatus?.available ? (
                    <span className="engine-ok">FFmpeg ready ({ffmpegStatus.source})</span>
                  ) : (
                    <span className="engine-warn">Built-in WebM trimmer ready (or locate ffmpeg.exe for MP4/MKV instant copy)</span>
                  )}
                </div>
                <button type="button" className="mini-reset-btn" disabled={trimRunning} onClick={handleBrowseCustomFfmpeg}>
                  {customFfmpegPath ? "Change ffmpeg.exe" : "Locate ffmpeg.exe"}
                </button>
              </div>

              {trimRunning && (
                <div className="conv-progress-box">
                  <div className="conv-progress-label"><span>{trimProgressMsg || "Trimming clip..."}</span><span>{Math.round(trimProgressPct)}%</span></div>
                  <div className="conv-progress-track"><div className="conv-progress-fill" style={{ width: `${Math.min(100, trimProgressPct)}%` }} /></div>
                </div>
              )}

              {trimError && <div className="tool-error-msg">{trimError}</div>}

              {trimResult && (
                <div className="conv-success-box">
                  <div>
                    <strong>Clip Saved!</strong> {trimResult.size_mb} MB at <span>{trimResult.output_path}</span>
                  </div>
                  {trimResult.media_file && (
                    <div className="conv-result-actions">
                      <button
                        type="button"
                        className="small-btn"
                        onClick={() => {
                          setTrimModalOpen(false);
                          playVideo(trimResult.media_file!);
                        }}
                      >
                        <Play size={13} /> Play Clip
                      </button>
                      <button
                        type="button"
                        className="small-btn"
                        onClick={() => {
                          const mf = trimResult.media_file!;
                          setSingleFiles((prev) => Array.from(new Set([...prev, mf.path])));
                          setFiles((prev) => (prev.some((f) => f.path === mf.path) ? prev : [...prev, mf]));
                        }}
                      >
                        <Plus size={13} /> Add to Library
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div className="input-modal-actions">
                <button type="button" className="secondary-btn" disabled={trimRunning} onClick={() => setTrimModalOpen(false)}>Close</button>
                <button type="button" className="primary-cta" disabled={trimRunning} onClick={handleRunClipTrim}>
                  <Scissors size={14} /> {trimRunning ? "Trimming..." : "Save Trimmed Clip"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ID3 Metadata & Cover Art Tag Editor Modal (Single or Multi-Track) */}
      {metaEditorModal && (
        <div className="modal-backdrop" onClick={() => { if (!metaEditorModal.saving) setMetaEditorModal(null); }}>
          <div className="meta-editor-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title">
                <Pencil size={18} />
                <h3>
                  {metaEditorModal.tracks.length === 1
                    ? `Edit Metadata & Cover Art — ${metaEditorModal.tracks[0].name}`
                    : `Batch Edit ID3 Tags & Cover Art (${metaEditorModal.tracks.length} Tracks)`}
                </h3>
              </div>
              <button className="modal-close" disabled={metaEditorModal.saving} onClick={() => setMetaEditorModal(null)}><X size={17} /></button>
            </div>

            <div className="meta-editor-body">
              {metaEditorModal.loading ? (
                <div className="codec-loading">Reading track ID3 tags &amp; cover artwork...</div>
              ) : (
                <>
                  <div className="meta-editor-layout">
                    <div className="meta-cover-col">
                      <div className="meta-cover-preview">
                        {metaEditorModal.coverAction === "remove" ? (
                          <div className="meta-cover-empty">
                            <X size={28} />
                            <span>Cover will be removed</span>
                          </div>
                        ) : metaEditorModal.previewCoverUrl ? (
                          <img src={metaEditorModal.previewCoverUrl} alt="Cover art preview" />
                        ) : (
                          <div className="meta-cover-empty">
                            <ImageIcon size={32} />
                            <span>No Cover Art</span>
                          </div>
                        )}
                      </div>
                      <div className="meta-cover-actions">
                        <button type="button" className="small-btn" disabled={metaEditorModal.saving} onClick={handleChooseEditorCover}>
                          <Upload size={13} /> Choose Cover Image
                        </button>
                        <button
                          type="button"
                          className="small-btn danger-outline"
                          disabled={metaEditorModal.saving}
                          onClick={() =>
                            setMetaEditorModal((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    coverAction: prev.coverAction === "remove" ? "keep" : "remove",
                                    coverImagePath: null,
                                  }
                                : null
                            )
                          }
                        >
                          <Trash2 size={13} /> {metaEditorModal.coverAction === "remove" ? "Keep Existing Cover" : "Remove Cover"}
                        </button>
                      </div>
                      <div className="meta-track-list-note">
                        {metaEditorModal.tracks.length === 1
                          ? metaEditorModal.tracks[0].path
                          : `${metaEditorModal.tracks.length} selected tracks — check fields below to apply across all selected files.`}
                      </div>
                    </div>

                    <div className="meta-fields-col">
                      {([
                        { key: "title", applyKey: "applyTitle", valKey: "title", label: "Title", mixed: metaEditorModal.mixedFields.title },
                        { key: "artist", applyKey: "applyArtist", valKey: "artist", label: "Artist", mixed: metaEditorModal.mixedFields.artist },
                        { key: "album", applyKey: "applyAlbum", valKey: "album", label: "Album", mixed: metaEditorModal.mixedFields.album },
                        { key: "albumArtist", applyKey: "applyAlbumArtist", valKey: "albumArtist", label: "Album Artist", mixed: metaEditorModal.mixedFields.albumArtist },
                        { key: "genre", applyKey: "applyGenre", valKey: "genre", label: "Genre", mixed: metaEditorModal.mixedFields.genre },
                        { key: "year", applyKey: "applyYear", valKey: "year", label: "Year / Date", mixed: metaEditorModal.mixedFields.year },
                        { key: "trackNumber", applyKey: "applyTrackNumber", valKey: "trackNumber", label: "Track #", mixed: metaEditorModal.mixedFields.trackNumber },
                        { key: "comment", applyKey: "applyComment", valKey: "comment", label: "Comment", mixed: metaEditorModal.mixedFields.comment },
                      ] as const).map((fld) => {
                        const checked = metaEditorModal[fld.applyKey];
                        const val = metaEditorModal[fld.valKey];
                        return (
                          <div key={fld.key} className={`meta-field-row ${checked ? "" : "unchecked"}`}>
                            <label className="meta-field-check">
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={metaEditorModal.saving}
                                onChange={(e) =>
                                  setMetaEditorModal((prev) =>
                                    prev ? { ...prev, [fld.applyKey]: e.target.checked } : null
                                  )
                                }
                              />
                              <span>{fld.label}</span>
                            </label>
                            <input
                              type="text"
                              className="tool-input meta-field-input"
                              disabled={!checked || metaEditorModal.saving}
                              placeholder={
                                !checked && metaEditorModal.tracks.length > 1 && fld.mixed
                                  ? "<Mixed values — check to overwrite>"
                                  : `Enter ${fld.label.toLowerCase()}...`
                              }
                              value={val}
                              onChange={(e) =>
                                setMetaEditorModal((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        [fld.applyKey]: true,
                                        [fld.valKey]: e.target.value,
                                      }
                                    : null
                                )
                              }
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {!IS_BROWSER_PREVIEW && ffmpegStatus && !ffmpegStatus.available && (
                    <div className="conv-engine-bar">
                      <span className="engine-warn">FFmpeg not detected automatically — locate ffmpeg.exe to save ID3 &amp; cover tags.</span>
                      <button type="button" className="mini-reset-btn" disabled={metaEditorModal.saving} onClick={handleBrowseCustomFfmpeg}>
                        {customFfmpegPath ? "Change ffmpeg.exe" : "Locate ffmpeg.exe"}
                      </button>
                    </div>
                  )}

                  {metaEditorModal.error && <div className="tool-error-msg">{metaEditorModal.error}</div>}
                  {metaEditorModal.successMsg && <div className="lyrics-status-banner"><Check size={14} /> {metaEditorModal.successMsg}</div>}

                  <div className="input-modal-actions">
                    <button type="button" className="secondary-btn" disabled={metaEditorModal.saving} onClick={() => setMetaEditorModal(null)}>Close</button>
                    <button type="button" className="primary-cta" disabled={metaEditorModal.saving} onClick={handleSaveMetadataEditor}>
                      <Save size={14} />
                      {metaEditorModal.saving
                        ? "Saving Tags..."
                        : metaEditorModal.tracks.length === 1
                        ? "Save Tags & Cover"
                        : `Apply to ${metaEditorModal.tracks.length} Tracks`}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Saved File Location Dialogue Toast with Round Countdown Ring */}
      {saveToast && (() => {
        const radius = 15;
        const circumference = 2 * Math.PI * radius;
        const ratio = Math.max(0, Math.min(1, saveToast.remainingMs / (saveToast.totalSec * 1000)));
        const offset = circumference * (1 - ratio);
        const secsLeft = Math.max(1, Math.ceil(saveToast.remainingMs / 1000));
        const fileName = saveToast.path.split(/[\\/]/).pop() || saveToast.path;
        return (
          <div
            className="save-toast-dialog"
            role="status"
            onMouseEnter={() => setSaveToast((p) => (p ? { ...p, paused: true } : p))}
            onMouseLeave={() => setSaveToast((p) => (p ? { ...p, paused: false } : p))}
          >
            <div className="save-toast-ring-wrap" title={`Closing in ${secsLeft}s`}>
              <svg width="38" height="38" viewBox="0 0 38 38" className="save-toast-svg">
                <circle className="save-toast-ring-bg" cx="19" cy="19" r={radius} />
                <circle
                  className="save-toast-ring-fg"
                  cx="19"
                  cy="19"
                  r={radius}
                  strokeDasharray={circumference}
                  strokeDashoffset={offset}
                />
              </svg>
              <span className="save-toast-sec">{secsLeft}</span>
            </div>

            <div className="save-toast-info">
              <div className="save-toast-title">{saveToast.title}</div>
              <div className="save-toast-path" title={saveToast.path}>{fileName}</div>
              <div className="save-toast-countdown">
                {saveToast.paused ? "Paused • " : ""}Disappears in {secsLeft} {secsLeft === 1 ? "second" : "seconds"}
              </div>
              <div className="save-toast-actions">
                <button
                  type="button"
                  className="save-toast-open-btn"
                  onClick={() => handleRevealSavedPath(saveToast.path)}
                >
                  <FolderOpen size={13} /> Open Location
                </button>
              </div>
            </div>

            <button
              type="button"
              className="save-toast-close-btn"
              title="Close notification"
              onClick={() => setSaveToast(null)}
            >
              <X size={15} />
            </button>
          </div>
        );
      })()}

      <BatchRenameModal
        items={batchRenameItems}
        busy={batchRenameBusy}
        onClose={() => setBatchRenameItems(null)}
        onApply={handleApplyBatchRename}
      />

      {queueToast && (
        <div className="queue-toast-pill" role="status">
          <ListPlus size={15} />
          <div className="queue-toast-text">
            <strong>{queueToast.title}</strong>
            <span>{queueToast.subtitle}</span>
          </div>
        </div>
      )}

      {availableUpdate && updateDialogOpen && !compactMiniPlayer && (
        <div
          className="modal-backdrop"
          onClick={() => {
            if (!updateInstalling) {
              setUpdateDialogOpen(false);
              setUpdateBannerDismissed(true);
            }
          }}
        >
          <div className="input-modal update-modal" role="dialog" aria-modal="true" aria-labelledby="vmp-update-dialog-title" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title">
                <span className="update-yellow-dot inline" />
                <h3 id="vmp-update-dialog-title">VMP Update Available</h3>
              </div>
              {!updateInstalling && (
                <button
                  type="button"
                  className="modal-close"
                  title="Remind me later"
                  onClick={() => {
                    setUpdateDialogOpen(false);
                    setUpdateBannerDismissed(true);
                  }}
                >
                  <X size={17} />
                </button>
              )}
            </div>
            <div className="update-modal-body">
              <div className="update-modal-hero">
                <img src="/VMP_LOGO.png" alt="VMP" className="update-modal-logo" />
                <div>
                  <div className="update-modal-ver-title">Version v{availableUpdate.version} is ready</div>
                  <div className="update-modal-ver-sub">Currently installed: v{availableUpdate.currentVersion || appVersion}</div>
                </div>
              </div>
              {availableUpdate.body && (
                <div className="update-toast-notes">{availableUpdate.body}</div>
              )}
              {updateErrorMessage && <div className="updates-error-pill">{updateErrorMessage}</div>}
              {updateInstalling && updateProgressPct !== null && (
                <div className="update-progress-wrap">
                  <div className="update-progress-bar">
                    <div className="update-progress-fill" style={{ width: `${updateProgressPct}%` }} />
                  </div>
                  <div className="update-progress-meta">
                    <span>Downloading &amp; installing... {updateProgressPct}%</span>
                    {updateBytes.total > 0 && (
                      <span>{(updateBytes.downloaded / (1024 * 1024)).toFixed(1)} MB / {(updateBytes.total / (1024 * 1024)).toFixed(1)} MB</span>
                    )}
                  </div>
                </div>
              )}
              <div className="input-modal-actions">
                {!updateInstalling && (
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={() => {
                      setUpdateDialogOpen(false);
                      setUpdateBannerDismissed(true);
                    }}
                  >
                    Remind Me Later
                  </button>
                )}
                <button
                  type="button"
                  className="primary-cta"
                  disabled={updateInstalling}
                  onClick={handleInstallUpdate}
                >
                  <Upload size={14} /> {updateInstalling ? `Updating (${updateProgressPct ?? 0}%)...` : "Update & Restart"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {availableUpdate && !updateDialogOpen && !updateBannerDismissed && !compactMiniPlayer && (
        <div className="update-toast-card" role="status" aria-live="polite">
          <div className="update-toast-head">
            <div className="update-toast-title-wrap">
              <RefreshCw size={15} className={updateInstalling ? "spin-icon" : ""} />
              <div>
                <div className="update-toast-title">VMP Update Available — v{availableUpdate.version}</div>
                <div className="update-toast-ver">Installed: v{availableUpdate.currentVersion || appVersion}</div>
              </div>
            </div>
            {!updateInstalling && (
              <button
                type="button"
                className="save-toast-close-btn"
                title="Remind me later"
                onClick={() => setUpdateBannerDismissed(true)}
              >
                <X size={15} />
              </button>
            )}
          </div>
          {updateErrorMessage && <div className="updates-error-pill">{updateErrorMessage}</div>}
          {updateInstalling && updateProgressPct !== null && (
            <div className="update-progress-wrap">
              <div className="update-progress-bar">
                <div className="update-progress-fill" style={{ width: `${updateProgressPct}%` }} />
              </div>
              <div className="update-progress-meta">
                <span>Downloading &amp; preparing install... {updateProgressPct}%</span>
                {updateBytes.total > 0 && (
                  <span>{(updateBytes.downloaded / (1024 * 1024)).toFixed(1)} / {(updateBytes.total / (1024 * 1024)).toFixed(1)} MB</span>
                )}
              </div>
            </div>
          )}
          <div className="update-toast-actions">
            <button
              type="button"
              className="primary-cta"
              disabled={updateInstalling}
              onClick={handleInstallUpdate}
            >
              <Upload size={14} /> {updateInstalling ? `Installing (${updateProgressPct ?? 0}%)...` : "Update & Restart"}
            </button>
            {!updateInstalling && (
              <button
                type="button"
                className="secondary-btn"
                onClick={() => setUpdateDialogOpen(true)}
              >
                Details
              </button>
            )}
          </div>
        </div>
      )}

      {typeAheadHud && (
        <div className="type-ahead-hud" role="status">
          <Search size={13} />
          <span>Jump: <strong>{typeAheadHud.query}</strong></span>
          <span className="type-ahead-sep">→</span>
          <span className={typeAheadHud.match ? "type-ahead-hit" : "type-ahead-miss"}>
            {typeAheadHud.match || "No match"}
          </span>
        </div>
      )}
    </div>
  );
}