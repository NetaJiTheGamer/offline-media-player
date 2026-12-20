export type VmpPlatform = "windows" | "linux" | "macos" | "android" | "ios";

export const VMP_PREVIEW_PLATFORM_STORAGE_KEY = "vmp_preview_platform";

export function normalizePlatformName(raw?: string | null): VmpPlatform | null {
  if (!raw) return null;
  const v = raw.trim().toLowerCase();
  if (v === "win" || v === "win32" || v === "windows") return "windows";
  if (v === "linux" || v === "ubuntu" || v === "fedora" || v === "arch") return "linux";
  if (v === "mac" || v === "macos" || v === "darwin" || v === "osx") return "macos";
  if (v === "android") return "android";
  if (v === "ios" || v === "iphone" || v === "ipad" || v === "ipados") return "ios";
  return null;
}

export function getPreviewPlatformOverride(): VmpPlatform | null {
  if (typeof window === "undefined") return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = normalizePlatformName(params.get("platform"));
    if (fromQuery) return fromQuery;
  } catch {
    // ignore URL parse errors
  }
  try {
    const stored = normalizePlatformName(window.localStorage.getItem(VMP_PREVIEW_PLATFORM_STORAGE_KEY));
    if (stored) return stored;
  } catch {
    // ignore storage errors
  }
  return null;
}

export function setPreviewPlatformOverride(platform: VmpPlatform | null): void {
  if (typeof window === "undefined") return;
  try {
    if (!platform) {
      window.localStorage.removeItem(VMP_PREVIEW_PLATFORM_STORAGE_KEY);
    } else {
      window.localStorage.setItem(VMP_PREVIEW_PLATFORM_STORAGE_KEY, platform);
    }
  } catch {
    // ignore storage errors
  }
}

export function detectNativePlatform(): VmpPlatform {
  if (typeof navigator === "undefined") return "windows";
  const ua = navigator.userAgent || "";
  if (/Android/i.test(ua)) return "android";
  if (/iPhone|iPad|iPod/i.test(ua)) return "ios";
  if (/Macintosh|Mac OS X/i.test(ua)) return "macos";
  if (/Linux|X11|Wayland/i.test(ua)) return "linux";
  return "windows";
}

export function resolveVmpPlatform(runtimeOs?: string | null): VmpPlatform {
  const override = getPreviewPlatformOverride();
  if (override) return override;
  const fromRuntime = normalizePlatformName(runtimeOs);
  if (fromRuntime) return fromRuntime;
  return detectNativePlatform();
}

export interface PlatformCapabilities {
  platform: VmpPlatform;
  isMobile: boolean;
  isDesktop: boolean;
  isApple: boolean;
  supportsWindowControls: boolean;
  trafficLightsOnLeft: boolean;
  supportsSystemTray: boolean;
  supportsFileAssociations: boolean;
  supportsAutoUpdater: boolean;
  usesSystemFileManagerLabel: string;
}

export function getPlatformCapabilities(platform: VmpPlatform): PlatformCapabilities {
  const isMobile = platform === "android" || platform === "ios";
  const isApple = platform === "macos" || platform === "ios";
  const usesSystemFileManagerLabel =
    platform === "macos"
      ? "Finder"
      : platform === "linux"
        ? "File Manager"
        : platform === "android" || platform === "ios"
          ? "Files"
          : "File Explorer";

  return {
    platform,
    isMobile,
    isDesktop: !isMobile,
    isApple,
    supportsWindowControls: !isMobile,
    trafficLightsOnLeft: platform === "macos",
    supportsSystemTray: !isMobile,
    supportsFileAssociations: platform === "windows" || platform === "linux" || platform === "macos",
    supportsAutoUpdater: !isMobile,
    usesSystemFileManagerLabel,
  };
}

export function formatShortcutForPlatform(combo: string, platform: VmpPlatform): string {
  if (!combo) return "";
  if (platform === "macos" || platform === "ios") {
    return combo
      .replace(/\bCtrl\+/gi, "⌘")
      .replace(/\bAlt\+/gi, "⌥")
      .replace(/\bShift\+/gi, "⇧");
  }
  return combo;
}

export function formatPlatformShortcut(combo: string, platform: VmpPlatform): string {
  if (!combo) return "";
  if (platform === "android" || platform === "ios") return "";
  return formatShortcutForPlatform(combo, platform);
}

export function formatShortcutLabel(baseLabel: string, combo: string, platform: VmpPlatform): string {
  const formatted = formatPlatformShortcut(combo, platform);
  return formatted ? `${baseLabel} (${formatted})` : baseLabel;
}

export interface PlatformCopy {
  osDisplayName: string;
  deviceNoun: string;
  fileManagerName: string;
  openInFileManager: string;
  addedFoldersLabel: string;
  scanDrivesDescription: string;
  scanningProgressText: string;
  desktopIntegrationTitle: string;
  desktopIntegrationDescription: string;
  trayOptionDescription: string;
  browserPreviewHint: (featureName: string) => string;
  importMusicEmptyHint: string;
  searchPlaceholder: string;
  searchKbdHint: string;
}

export function getPlatformCopy(platform: VmpPlatform): PlatformCopy {
  switch (platform) {
    case "macos":
      return {
        osDisplayName: "macOS",
        deviceNoun: "Mac",
        fileManagerName: "Finder",
        openInFileManager: "Reveal in Finder",
        addedFoldersLabel: "Added Mac Folders",
        scanDrivesDescription: "Scan your Mac folders and connected drives for media",
        scanningProgressText: "Scanning your Mac for video and music folders...",
        desktopIntegrationTitle: "macOS Menu Bar & Dock Integration",
        desktopIntegrationDescription: "Control VMP from the menu bar, media keys, and macOS Now Playing.",
        trayOptionDescription: "Keep VMP running in the menu bar when closing the window.",
        browserPreviewHint: (featureName) => `Browser Preview Mode: ${featureName} runs in the native VMP macOS app.`,
        importMusicEmptyHint: "Import local music folders or audio files from your Mac to get started.",
        searchPlaceholder: "Search video & music...",
        searchKbdHint: "⌘K",
      };
    case "linux":
      return {
        osDisplayName: "Linux",
        deviceNoun: "device",
        fileManagerName: "File Manager",
        openInFileManager: "Show in File Manager",
        addedFoldersLabel: "Added Folders",
        scanDrivesDescription: "Scan your Linux directories and mounted drives for media",
        scanningProgressText: "Scanning your system for video and music folders...",
        desktopIntegrationTitle: "Linux Desktop & MPRIS Integration",
        desktopIntegrationDescription: "Control VMP via system tray, MPRIS media keys, and Linux desktop notifications.",
        trayOptionDescription: "Minimize VMP to the system tray instead of quitting on window close.",
        browserPreviewHint: (featureName) => `Browser Preview Mode: ${featureName} runs in the native VMP Linux app.`,
        importMusicEmptyHint: "Import local music folders or audio files from your device to get started.",
        searchPlaceholder: "Search video & music...",
        searchKbdHint: "Ctrl+K",
      };
    case "android":
      return {
        osDisplayName: "Android",
        deviceNoun: "device",
        fileManagerName: "Files",
        openInFileManager: "Open Folder",
        addedFoldersLabel: "Device Folders",
        scanDrivesDescription: "Scan internal storage and SD cards for videos and music",
        scanningProgressText: "Scanning Android storage for video and music folders...",
        desktopIntegrationTitle: "Android Media Notification",
        desktopIntegrationDescription: "Show playback controls on lock screen, notification shade, and Bluetooth headsets.",
        trayOptionDescription: "Continue background audio playback when leaving the app.",
        browserPreviewHint: (featureName) => `Browser Preview Mode: ${featureName} runs in the native VMP Android app.`,
        importMusicEmptyHint: "Add music folders or select audio files from your Android device to get started.",
        searchPlaceholder: "Search songs, videos, folders...",
        searchKbdHint: "",
      };
    case "ios":
      return {
        osDisplayName: "iOS / iPadOS",
        deviceNoun: "device",
        fileManagerName: "Files",
        openInFileManager: "Show in Files",
        addedFoldersLabel: "Device Folders",
        scanDrivesDescription: "Scan your iPhone/iPad library and Files folders for media",
        scanningProgressText: "Scanning your device for video and music folders...",
        desktopIntegrationTitle: "iOS Control Center & Lock Screen",
        desktopIntegrationDescription: "Control playback from Control Center, AirPods, and CarPlay / AirPlay.",
        trayOptionDescription: "Keep audio playing in the background when switching apps.",
        browserPreviewHint: (featureName) => `Browser Preview Mode: ${featureName} runs in the native VMP iOS app.`,
        importMusicEmptyHint: "Import music folders or audio files from the Files app to get started.",
        searchPlaceholder: "Search library...",
        searchKbdHint: "",
      };
    case "windows":
    default:
      return {
        osDisplayName: "Windows",
        deviceNoun: "PC",
        fileManagerName: "File Explorer",
        openInFileManager: "Open in File Explorer",
        addedFoldersLabel: "Added PC Folders",
        scanDrivesDescription: "Scan your PC drives and mounted locations for media",
        scanningProgressText: "Scanning your PC for video and music folders...",
        desktopIntegrationTitle: "Windows Desktop Integration",
        desktopIntegrationDescription: "SMTC lock-screen media controls, file associations, and Windows system tray.",
        trayOptionDescription: "Keep VMP running in the Windows system tray when closing the window.",
        browserPreviewHint: (featureName) => `Browser Preview Mode: ${featureName} works in the Windows .exe / desktop app.`,
        importMusicEmptyHint: "Import local music folders or audio files from your PC to get started.",
        searchPlaceholder: "Search video & music...",
        searchKbdHint: "Ctrl+K",
      };
  }
}
