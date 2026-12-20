import React from "react";
import { Folder, Music, X } from "lucide-react";
import type { MobileActionSheetState } from "../../platform/mobileShellTypes";

interface AndroidActionSheetProps {
  sheet: MobileActionSheetState | null;
  onClose: () => void;
}

export const AndroidActionSheet: React.FC<AndroidActionSheetProps> = ({ sheet, onClose }) => {
  if (!sheet) return null;

  return (
    <div className="m3-sheet-backdrop" onClick={onClose} role="presentation">
      <div
        className="m3-bottom-sheet"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={sheet.title}
      >
        <div className="m3-sheet-drag-handle" />
        <div className="m3-sheet-header">
          <div className="m3-sheet-thumb">
            {sheet.artworkUrl ? (
              <img src={sheet.artworkUrl} alt="" />
            ) : sheet.isFolder ? (
              <Folder size={20} />
            ) : (
              <Music size={20} />
            )}
          </div>
          <div className="m3-sheet-title-wrap">
            <div className="m3-sheet-title">{sheet.title}</div>
            {sheet.subtitle && <div className="m3-sheet-sub">{sheet.subtitle}</div>}
          </div>
          <button type="button" className="m3-icon-btn compact" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="m3-sheet-actions">
          {sheet.actions.map((act) => (
            <button
              key={act.id}
              type="button"
              className={`m3-sheet-action-row ${act.danger ? "danger" : ""}`}
              onClick={() => {
                onClose();
                act.onClick();
              }}
            >
              <span className="m3-sheet-action-ico">{act.icon}</span>
              <span>{act.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
