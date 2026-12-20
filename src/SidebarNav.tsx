import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Folder,
  FolderOpen,
  FolderSync,
  Heart,
  History,
  Home,
  Library,
  ListMusic,
  ListPlus,
  ListVideo,
  Menu,
  MoreHorizontal,
  Music,
  Plus,
  RefreshCw,
  Trash2,
  Video,
} from "lucide-react";

export type NavDestination =
  | "home"
  | "folders"
  | "videos"
  | "music"
  | "favorites"
  | "most_played"
  | "unplayed"
  | "history";

export type RegisteredFolderType = "auto" | "music" | "video";

export interface SidebarFolderEntry {
  path: string;
  name: string;
  sourceType: RegisteredFolderType;
  resolvedKind: "music" | "video" | "mixed";
  available: boolean;
  mediaCount: number;
}

export interface SidebarPlaylistEntry {
  id: string;
  name: string;
  count: number;
  kind?: "music" | "video";
}

interface SidebarNavProps {
  active: NavDestination;
  mode: "video" | "music";
  activeFolderPath: string | null;
  activePlaylistId?: string | null;
  playlists?: SidebarPlaylistEntry[];
  collapsed: boolean;
  libraryOpen: boolean;
  foldersOpen: boolean;
  folders: SidebarFolderEntry[];
  onToggleCollapse: () => void;
  onToggleLibrary: () => void;
  onToggleFolders: () => void;
  onSelect: (dest: NavDestination) => void;
  onCreatePlaylist?: () => void;
  onSelectPlaylist?: (playlistId: string) => void;
  onDeletePlaylist?: (playlistId: string) => void;
  onAddFolder: () => void;
  onOpenFolder: (folder: SidebarFolderEntry) => void;
  onRescanFolder: (folderPath: string) => void;
  onRefreshFolderMetadata: (folderPath: string) => void;
  onRemoveFolder: (folderPath: string) => void;
  onRevealFolder: (folderPath: string) => void;
  onSetFolderType: (folderPath: string, nextType: RegisteredFolderType) => void;
  openInFileManagerLabel?: string;
}

function MostPlayedIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
      <polygon points="10.5 9 16 12 10.5 15" fill="currentColor" stroke="none" />
    </svg>
  );
}

function UnplayedIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="8" cy="15.5" r="3.5" />
      <circle cx="15.5" cy="8.5" r="3.5" />
    </svg>
  );
}

export function SidebarNav({
  active,
  mode,
  activeFolderPath,
  activePlaylistId = null,
  playlists = [],
  collapsed,
  libraryOpen,
  foldersOpen,
  folders,
  onToggleCollapse,
  onToggleLibrary,
  onToggleFolders,
  onSelect,
  onCreatePlaylist,
  onSelectPlaylist,
  onDeletePlaylist,
  onAddFolder,
  onOpenFolder,
  onRescanFolder,
  onRefreshFolderMetadata,
  onRemoveFolder,
  onRevealFolder,
  onSetFolderType,
  openInFileManagerLabel = "Open in File Explorer",
}: SidebarNavProps) {
  const [flyout, setFlyout] = useState<"library" | "folders" | null>(null);
  const [folderMenu, setFolderMenu] = useState<{
    folder: SidebarFolderEntry;
    x: number;
    y: number;
  } | null>(null);
  const flyoutCloseRef = useRef<number | null>(null);
  const navRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!collapsed) setFlyout(null);
  }, [collapsed]);

  useEffect(() => {
    const closeAll = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (folderMenu && !target?.closest(".nav-folder-ctx-menu")) {
        setFolderMenu(null);
      }
      if (flyout && navRef.current && !navRef.current.contains(e.target as Node)) {
        setFlyout(null);
      }
    };
    window.addEventListener("mousedown", closeAll);
    return () => window.removeEventListener("mousedown", closeAll);
  }, [folderMenu, flyout]);

  const cancelFlyoutClose = () => {
    if (flyoutCloseRef.current) {
      window.clearTimeout(flyoutCloseRef.current);
      flyoutCloseRef.current = null;
    }
  };

  const scheduleFlyoutClose = () => {
    cancelFlyoutClose();
    flyoutCloseRef.current = window.setTimeout(() => setFlyout(null), 160);
  };

  const isFolderSelected = (path: string) =>
    Boolean(activeFolderPath && activeFolderPath.toLowerCase() === path.toLowerCase());

  const isVideoMode = mode === "video";
  const isMusicMode = mode === "music";
  const libraryHeadHighlight = !libraryOpen
    ? isVideoMode
      ? "active nav-mode-video"
      : "active nav-mode-music"
    : "";
  const foldersGroupActive = Boolean(activeFolderPath);

  return (
    <aside
      ref={navRef}
      className={`nav-sidebar ${collapsed ? "collapsed" : ""}`}
      aria-label="Primary library navigation"
    >
      <div className="nav-sidebar-top">
        <button
          type="button"
          className="nav-hamburger-btn"
          onClick={onToggleCollapse}
          title={collapsed ? "Expand navigation" : "Collapse navigation"}
          aria-label={collapsed ? "Expand navigation" : "Collapse navigation"}
          aria-expanded={!collapsed}
        >
          <Menu size={19} strokeWidth={1.75} />
        </button>
      </div>

      <nav className="nav-sidebar-scroll">
        {/* 1. Home */}
        <button
          type="button"
          className={`nav-item ${!activeFolderPath && active === "home" ? "active" : ""}`}
          onClick={() => {
            setFlyout(null);
            onSelect("home");
          }}
          title="Home (Mixed Music & Videos)"
        >
          <Home size={18} strokeWidth={1.75} className="nav-item-ico" />
          {!collapsed && <span className="nav-item-label">Home</span>}
        </button>

        {/* 2. Library (Videos & Music) */}
        <div
          className="nav-flyout-anchor"
          onMouseEnter={() => {
            if (collapsed) {
              cancelFlyoutClose();
              setFlyout("library");
            }
          }}
          onMouseLeave={() => {
            if (collapsed) scheduleFlyoutClose();
          }}
        >
          <div className="nav-folders-head-row">
            <button
              type="button"
              className={`nav-item nav-library-head ${libraryHeadHighlight}`}
              onClick={() => {
                if (collapsed) setFlyout(null);
                onToggleLibrary();
              }}
              aria-expanded={libraryOpen}
              title="Library"
            >
              <Library size={18} strokeWidth={1.75} className="nav-item-ico" />
              {collapsed && libraryOpen && (
                <span className="nav-compact-chev" aria-hidden="true">
                  <ChevronDown size={10} strokeWidth={2.4} />
                </span>
              )}
              {!collapsed && (
                <>
                  <span className="nav-item-label">Library</span>
                  <span className="nav-library-chev">
                    {libraryOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                  </span>
                </>
              )}
            </button>
            {!collapsed && onCreatePlaylist && (
              <button
                type="button"
                className="nav-folder-plus-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onCreatePlaylist();
                }}
                title="Create Playlist inside Library"
                aria-label="Create Playlist"
              >
                <Plus size={15} />
              </button>
            )}
          </div>

          {!collapsed && libraryOpen && (
            <div className="nav-tree-branch">
              <button
                type="button"
                className={`nav-item nav-child nav-mode-video ${isVideoMode && !activePlaylistId ? "active" : ""}`}
                onClick={() => onSelect("videos")}
                title="Videos"
              >
                <Video size={17} strokeWidth={1.75} className="nav-item-ico" />
                <span className="nav-item-label">Videos</span>
              </button>

              <button
                type="button"
                className={`nav-item nav-child nav-mode-music ${isMusicMode && !activePlaylistId ? "active" : ""}`}
                onClick={() => onSelect("music")}
                title="Music"
              >
                <Music size={17} strokeWidth={1.75} className="nav-item-ico" />
                <span className="nav-item-label">Music</span>
              </button>

              {onCreatePlaylist && (
                <button
                  type="button"
                  className="nav-item nav-child nav-lib-create-pl"
                  onClick={onCreatePlaylist}
                  title="Create Playlist inside Library"
                >
                  <ListPlus size={16} strokeWidth={1.75} className="nav-item-ico" />
                  <span className="nav-item-label">Create Playlist</span>
                </button>
              )}

              {playlists.map((pl) => (
                <div key={pl.id} className={`nav-folder-entry-row nav-lib-pl-row ${activePlaylistId === pl.id ? "active" : ""}`}>
                  <button
                    type="button"
                    className={`nav-item nav-child nav-lib-pl-item ${activePlaylistId === pl.id ? "active" : ""}`}
                    onClick={() => onSelectPlaylist?.(pl.id)}
                    title={`${pl.name} (${pl.kind === "video" ? "Video Playlist" : "Music Playlist"} • ${pl.count} items)`}
                  >
                    {pl.kind === "video" ? (
                      <ListVideo size={15} strokeWidth={1.75} className="nav-item-ico" />
                    ) : (
                      <ListMusic size={15} strokeWidth={1.75} className="nav-item-ico" />
                    )}
                    <span className="nav-item-label">{pl.name}</span>
                    {pl.count > 0 && <span className="nav-folder-count">{pl.count}</span>}
                  </button>
                  {onDeletePlaylist && (
                    <button
                      type="button"
                      className="nav-folder-more-btn nav-pl-del-btn"
                      title={`Delete playlist "${pl.name}"`}
                      aria-label={`Delete playlist ${pl.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeletePlaylist(pl.id);
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {collapsed && libraryOpen && (
            <div className="nav-collapsed-branch">
              <button
                type="button"
                className={`nav-item nav-mode-video ${isVideoMode && !activePlaylistId ? "active" : ""}`}
                onClick={() => {
                  setFlyout(null);
                  onSelect("videos");
                }}
                title="Videos"
                aria-label="Videos"
              >
                <Video size={17} strokeWidth={1.75} className="nav-item-ico" />
              </button>

              <button
                type="button"
                className={`nav-item nav-mode-music ${isMusicMode && !activePlaylistId ? "active" : ""}`}
                onClick={() => {
                  setFlyout(null);
                  onSelect("music");
                }}
                title="Music"
                aria-label="Music"
              >
                <Music size={17} strokeWidth={1.75} className="nav-item-ico" />
              </button>

              {onCreatePlaylist && (
                <button
                  type="button"
                  className="nav-item"
                  onClick={() => {
                    setFlyout(null);
                    onCreatePlaylist();
                  }}
                  title="Create Playlist"
                  aria-label="Create Playlist"
                >
                  <ListPlus size={16} strokeWidth={1.75} className="nav-item-ico" />
                </button>
              )}
            </div>
          )}

          {collapsed && flyout === "library" && (
            <div
              className="nav-compact-flyout"
              onMouseEnter={cancelFlyoutClose}
              onMouseLeave={scheduleFlyoutClose}
            >
              <div className="nav-compact-flyout-head">
                <span className="nav-compact-flyout-title">Library</span>
                {onCreatePlaylist && (
                  <button
                    type="button"
                    className="nav-folder-plus-btn"
                    onClick={() => {
                      setFlyout(null);
                      onCreatePlaylist();
                    }}
                    title="Create Playlist"
                  >
                    <Plus size={14} />
                  </button>
                )}
              </div>
              <button
                type="button"
                className={`nav-item nav-mode-video ${isVideoMode && !activePlaylistId ? "active" : ""}`}
                onClick={() => {
                  setFlyout(null);
                  onSelect("videos");
                }}
              >
                <Video size={16} className="nav-item-ico" />
                <span className="nav-item-label">Videos</span>
              </button>
              <button
                type="button"
                className={`nav-item nav-mode-music ${isMusicMode && !activePlaylistId ? "active" : ""}`}
                onClick={() => {
                  setFlyout(null);
                  onSelect("music");
                }}
              >
                <Music size={16} className="nav-item-ico" />
                <span className="nav-item-label">Music</span>
              </button>
              {onCreatePlaylist && (
                <button
                  type="button"
                  className="nav-item"
                  onClick={() => {
                    setFlyout(null);
                    onCreatePlaylist();
                  }}
                >
                  <ListPlus size={15} className="nav-item-ico" />
                  <span className="nav-item-label">Create Playlist</span>
                </button>
              )}
              {playlists.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  className={`nav-item ${activePlaylistId === pl.id ? "active" : ""}`}
                  onClick={() => {
                    setFlyout(null);
                    onSelectPlaylist?.(pl.id);
                  }}
                >
                  {pl.kind === "video" ? (
                    <ListVideo size={15} className="nav-item-ico" />
                  ) : (
                    <ListMusic size={15} className="nav-item-ico" />
                  )}
                  <span className="nav-item-label">{pl.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 3. Favorites */}
        <button
          type="button"
          className={`nav-item ${!activeFolderPath && active === "favorites" ? "active" : ""}`}
          onClick={() => {
            setFlyout(null);
            onSelect("favorites");
          }}
          title="Favorites"
        >
          <Heart size={18} strokeWidth={1.75} className="nav-item-ico" />
          {!collapsed && <span className="nav-item-label">Favorites</span>}
        </button>

        {/* 4. Expandable Folders Group (Placed right after Favorites) */}
        <div
          className="nav-flyout-anchor nav-folders-group"
          onMouseEnter={() => {
            if (collapsed) {
              cancelFlyoutClose();
              setFlyout("folders");
            }
          }}
          onMouseLeave={() => {
            if (collapsed) scheduleFlyoutClose();
          }}
        >
          <div className="nav-folders-head-row">
            <button
              type="button"
              className={`nav-item nav-library-head ${!activeFolderPath && (active === "folders" || (!foldersOpen && foldersGroupActive)) ? "active" : ""}`}
              onClick={() => {
                if (collapsed) setFlyout(null);
                onSelect("folders");
              }}
              aria-expanded={foldersOpen}
              title="All Folders (Click to view all folders in main area)"
            >
              <Folder size={18} strokeWidth={1.75} className="nav-item-ico" />
              {collapsed && foldersOpen && (
                <span className="nav-compact-chev" aria-hidden="true">
                  <ChevronDown size={10} strokeWidth={2.4} />
                </span>
              )}
              {!collapsed && (
                <>
                  <span className="nav-item-label">Folders</span>
                  <span
                    role="button"
                    tabIndex={-1}
                    className="nav-library-chev nav-folders-chev-toggle"
                    title={foldersOpen ? "Hide sidebar folders" : "Show sidebar folders"}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFolders();
                    }}
                  >
                    {foldersOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                  </span>
                </>
              )}
            </button>
            {!collapsed && (
              <button
                type="button"
                className="nav-folder-plus-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onAddFolder();
                }}
                title="Add Local Folder"
                aria-label="Add Local Folder"
              >
                <Plus size={15} />
              </button>
            )}
          </div>

          {!collapsed && foldersOpen && (
            <div className="nav-tree-branch nav-folder-tree">
              {folders.length === 0 ? (
                <button
                  type="button"
                  className="nav-folder-empty-cta"
                  onClick={onAddFolder}
                >
                  <Plus size={13} />
                  <span>Add local folder</span>
                </button>
              ) : (
                folders.map((fld) => {
                  const selected = isFolderSelected(fld.path);
                  return (
                    <div
                      key={fld.path}
                      className={`nav-folder-entry-row ${selected ? "active" : ""} ${!fld.available ? "unavailable" : ""}`}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setFolderMenu({
                          folder: fld,
                          x: Math.min(e.clientX, window.innerWidth - 220),
                          y: Math.min(e.clientY, window.innerHeight - 250),
                        });
                      }}
                    >
                      <button
                        type="button"
                        className={`nav-item nav-child nav-folder-btn nav-mode-${fld.resolvedKind === "mixed" ? "neutral" : fld.resolvedKind} ${selected ? "active" : ""}`}
                        onClick={() => onOpenFolder(fld)}
                        title={
                          fld.available
                            ? `${fld.name} (${fld.path}) • ${fld.mediaCount} items`
                            : `${fld.name} (Folder currently unavailable: ${fld.path})`
                        }
                      >
                        <span className="nav-item-ico">
                          {!fld.available ? (
                            <AlertTriangle size={15} className="nav-folder-warn-ico" />
                          ) : selected ? (
                            <FolderOpen size={16} />
                          ) : (
                            <Folder size={16} />
                          )}
                        </span>
                        <span className="nav-item-label">{fld.name}</span>
                        {fld.mediaCount > 0 && (
                          <span className="nav-folder-count">{fld.mediaCount}</span>
                        )}
                      </button>
                      <button
                        type="button"
                        className="nav-folder-more-btn"
                        title="Folder options"
                        aria-label={`Options for ${fld.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          const r = e.currentTarget.getBoundingClientRect();
                          setFolderMenu({
                            folder: fld,
                            x: Math.min(r.right + 4, window.innerWidth - 220),
                            y: Math.min(r.top, window.innerHeight - 250),
                          });
                        }}
                      >
                        <MoreHorizontal size={14} />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {collapsed && foldersOpen && (
            <div className="nav-collapsed-branch">
              {folders.length === 0 ? (
                <button
                  type="button"
                  className="nav-item"
                  onClick={() => {
                    setFlyout(null);
                    onAddFolder();
                  }}
                  title="Add Local Folder"
                  aria-label="Add Local Folder"
                >
                  <Plus size={16} strokeWidth={1.75} className="nav-item-ico" />
                </button>
              ) : (
                folders.map((fld) => {
                  const selected = isFolderSelected(fld.path);
                  return (
                    <button
                      key={fld.path}
                      type="button"
                      className={`nav-item nav-mode-${fld.resolvedKind === "mixed" ? "neutral" : fld.resolvedKind} ${selected ? "active" : ""}`}
                      onClick={() => {
                        setFlyout(null);
                        onOpenFolder(fld);
                      }}
                      title={fld.available ? `${fld.name} (${fld.path})` : `${fld.name} (Unavailable)`}
                      aria-label={fld.name}
                    >
                      <span className="nav-item-ico">
                        {!fld.available ? (
                          <AlertTriangle size={15} className="nav-folder-warn-ico" />
                        ) : selected ? (
                          <FolderOpen size={16} />
                        ) : (
                          <Folder size={16} />
                        )}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          )}

          {collapsed && flyout === "folders" && (
            <div
              className="nav-compact-flyout nav-compact-folders-flyout"
              onMouseEnter={cancelFlyoutClose}
              onMouseLeave={scheduleFlyoutClose}
            >
              <div className="nav-compact-flyout-head">
                <span className="nav-compact-flyout-title">Folders</span>
                <button
                  type="button"
                  className="nav-folder-plus-btn"
                  onClick={() => {
                    setFlyout(null);
                    onAddFolder();
                  }}
                  title="Add Local Folder"
                >
                  <Plus size={14} />
                </button>
              </div>
              {folders.length === 0 ? (
                <button
                  type="button"
                  className="nav-item"
                  onClick={() => {
                    setFlyout(null);
                    onAddFolder();
                  }}
                >
                  <Plus size={15} className="nav-item-ico" />
                  <span className="nav-item-label">Add Local Folder</span>
                </button>
              ) : (
                folders.map((fld) => (
                  <button
                    key={fld.path}
                    type="button"
                    className={`nav-item nav-mode-${fld.resolvedKind === "mixed" ? "neutral" : fld.resolvedKind} ${isFolderSelected(fld.path) ? "active" : ""}`}
                    onClick={() => {
                      setFlyout(null);
                      onOpenFolder(fld);
                    }}
                    title={fld.path}
                  >
                    <Folder size={15} className="nav-item-ico" />
                    <span className="nav-item-label">{fld.name}</span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {/* 5–7. Most Played, Unplayed, History */}
        <div className="nav-standalone-group">
          <button
            type="button"
            className={`nav-item ${!activeFolderPath && active === "most_played" ? "active" : ""}`}
            onClick={() => {
              setFlyout(null);
              onSelect("most_played");
            }}
            title="Most Played"
          >
            <span className="nav-item-ico">
              <MostPlayedIcon size={18} />
            </span>
            {!collapsed && <span className="nav-item-label">Most Played</span>}
          </button>

          <button
            type="button"
            className={`nav-item ${!activeFolderPath && active === "unplayed" ? "active" : ""}`}
            onClick={() => {
              setFlyout(null);
              onSelect("unplayed");
            }}
            title="Unplayed"
          >
            <span className="nav-item-ico">
              <UnplayedIcon size={18} />
            </span>
            {!collapsed && <span className="nav-item-label">Unplayed</span>}
          </button>

          <button
            type="button"
            className={`nav-item ${!activeFolderPath && active === "history" ? "active" : ""}`}
            onClick={() => {
              setFlyout(null);
              onSelect("history");
            }}
            title="History"
          >
            <History size={18} strokeWidth={1.75} className="nav-item-ico" />
            {!collapsed && <span className="nav-item-label">History</span>}
          </button>
        </div>
      </nav>

      {folderMenu && (
        <div
          className="context-menu nav-folder-ctx-menu"
          style={{ left: `${folderMenu.x}px`, top: `${folderMenu.y}px`, position: "fixed", zIndex: 980 }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="ctx-label">{folderMenu.folder.name}</div>
          <button
            type="button"
            className="ctx-item"
            onClick={() => {
              onRescanFolder(folderMenu.folder.path);
              setFolderMenu(null);
            }}
          >
            <FolderSync size={14} /> Rescan Folder
          </button>
          <button
            type="button"
            className="ctx-item"
            onClick={() => {
              onRefreshFolderMetadata(folderMenu.folder.path);
              setFolderMenu(null);
            }}
          >
            <RefreshCw size={14} /> Refresh Metadata
          </button>
          <button
            type="button"
            className="ctx-item"
            onClick={() => {
              onRevealFolder(folderMenu.folder.path);
              setFolderMenu(null);
            }}
          >
            <FolderOpen size={14} /> {openInFileManagerLabel}
          </button>
          <div className="ctx-divider" />
          <div className="ctx-label">Classify Source</div>
          {(["auto", "music", "video"] as RegisteredFolderType[]).map((kindOpt) => (
            <button
              key={kindOpt}
              type="button"
              className={`ctx-item ${folderMenu.folder.sourceType === kindOpt ? "active" : ""}`}
              onClick={() => {
                onSetFolderType(folderMenu.folder.path, kindOpt);
                setFolderMenu(null);
              }}
            >
              <span>
                {kindOpt === "auto"
                  ? "Auto-Detect Media"
                  : kindOpt === "music"
                    ? "Music Library Folder"
                    : "Video Library Folder"}
              </span>
            </button>
          ))}
          <div className="ctx-divider" />
          <button
            type="button"
            className="ctx-item danger"
            onClick={() => {
              onRemoveFolder(folderMenu.folder.path);
              setFolderMenu(null);
            }}
          >
            <Trash2 size={14} /> Remove from Library
          </button>
        </div>
      )}
    </aside>
  );
}
