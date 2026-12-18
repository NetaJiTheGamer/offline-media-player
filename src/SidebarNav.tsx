import { ChevronDown, ChevronUp, Heart, History, Library, Menu, Music, Video } from "lucide-react";

export type NavDestination =
  | "videos"
  | "music"
  | "favorites"
  | "most_played"
  | "unplayed"
  | "history";

interface SidebarNavProps {
  active: NavDestination;
  collapsed: boolean;
  libraryOpen: boolean;
  onToggleCollapse: () => void;
  onToggleLibrary: () => void;
  onSelect: (dest: NavDestination) => void;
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
  collapsed,
  libraryOpen,
  onToggleCollapse,
  onToggleLibrary,
  onSelect,
}: SidebarNavProps) {
  return (
    <aside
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
        <button
          type="button"
          className="nav-item nav-library-head"
          onClick={collapsed ? onToggleCollapse : onToggleLibrary}
          aria-expanded={collapsed ? false : libraryOpen}
          title="Library"
        >
          <Library size={18} strokeWidth={1.75} className="nav-item-ico" />
          {!collapsed && (
            <>
              <span className="nav-item-label">Library</span>
              <span className="nav-library-chev">
                {libraryOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              </span>
            </>
          )}
        </button>

        {(collapsed || libraryOpen) && (
          <div className={collapsed ? "nav-collapsed-group" : "nav-tree-branch"}>
            <button
              type="button"
              className={`nav-item nav-child ${active === "videos" ? "active" : ""}`}
              onClick={() => onSelect("videos")}
              title="Videos"
            >
              <Video size={18} strokeWidth={1.75} className="nav-item-ico" />
              {!collapsed && <span className="nav-item-label">Videos</span>}
            </button>

            <button
              type="button"
              className={`nav-item nav-child ${active === "music" ? "active" : ""}`}
              onClick={() => onSelect("music")}
              title="Music"
            >
              <Music size={18} strokeWidth={1.75} className="nav-item-ico" />
              {!collapsed && <span className="nav-item-label">Music</span>}
            </button>

            <button
              type="button"
              className={`nav-item nav-child ${active === "favorites" ? "active" : ""}`}
              onClick={() => onSelect("favorites")}
              title="Favorites"
            >
              <Heart size={18} strokeWidth={1.75} className="nav-item-ico" />
              {!collapsed && <span className="nav-item-label">Favorites</span>}
            </button>
          </div>
        )}

        <div className="nav-standalone-group">
          <button
            type="button"
            className={`nav-item ${active === "most_played" ? "active" : ""}`}
            onClick={() => onSelect("most_played")}
            title="Most Played"
          >
            <span className="nav-item-ico">
              <MostPlayedIcon size={18} />
            </span>
            {!collapsed && <span className="nav-item-label">Most Played</span>}
          </button>

          <button
            type="button"
            className={`nav-item ${active === "unplayed" ? "active" : ""}`}
            onClick={() => onSelect("unplayed")}
            title="Unplayed"
          >
            <span className="nav-item-ico">
              <UnplayedIcon size={18} />
            </span>
            {!collapsed && <span className="nav-item-label">Unplayed</span>}
          </button>

          <button
            type="button"
            className={`nav-item ${active === "history" ? "active" : ""}`}
            onClick={() => onSelect("history")}
            title="History"
          >
            <History size={18} strokeWidth={1.75} className="nav-item-ico" />
            {!collapsed && <span className="nav-item-label">History</span>}
          </button>
        </div>
      </nav>
    </aside>
  );
}
