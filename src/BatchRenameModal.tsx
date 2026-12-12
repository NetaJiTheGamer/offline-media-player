import { useEffect, useMemo, useState } from "react";
import { Pencil, X } from "lucide-react";

export interface BatchRenameItemLike {
  path: string;
  name: string;
  ext: string;
}

interface BatchRenameModalProps<T extends BatchRenameItemLike> {
  items: T[] | null;
  busy?: boolean;
  onClose: () => void;
  onApply: (renames: { item: T; nextName: string }[]) => Promise<void> | void;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function BatchRenameModal<T extends BatchRenameItemLike>({
  items,
  busy = false,
  onClose,
  onApply,
}: BatchRenameModalProps<T>) {
  const [findText, setFindText] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [prefix, setPrefix] = useState("");
  const [suffix, setSuffix] = useState("");
  const [seqEnabled, setSeqEnabled] = useState(false);
  const [seqBaseName, setSeqBaseName] = useState("");
  const [seqStart, setSeqStart] = useState(1);
  const [seqPadding, setSeqPadding] = useState(2);
  const [seqPos, setSeqPos] = useState<"prefix" | "suffix">("prefix");

  useEffect(() => {
    if (!items) return;
    setFindText("");
    setReplaceText("");
    setPrefix("");
    setSuffix("");
    setSeqEnabled(false);
    setSeqBaseName("");
    setSeqStart(1);
    setSeqPadding(2);
    setSeqPos("prefix");
  }, [items]);

  const previews = useMemo(() => {
    if (!items) return [];
    return items.map((item, idx) => {
      let base = seqEnabled && seqBaseName.trim() ? seqBaseName.trim() : item.name;
      if (findText) {
        const flags = caseSensitive ? "g" : "gi";
        base = base.replace(new RegExp(escapeRegExp(findText), flags), replaceText);
      }
      let nextName = `${prefix}${base}${suffix}`;
      if (seqEnabled) {
        const numStr = String(seqStart + idx).padStart(Math.max(1, Math.min(5, seqPadding)), "0");
        nextName = seqPos === "prefix" ? `${numStr} - ${nextName}` : `${nextName} ${numStr}`;
      }
      nextName = nextName.trim();
      return {
        item,
        nextName,
        changed: Boolean(nextName && nextName !== item.name),
      };
    });
  }, [items, findText, replaceText, caseSensitive, prefix, suffix, seqEnabled, seqBaseName, seqStart, seqPadding, seqPos]);

  if (!items || items.length === 0) return null;

  const changedList = previews.filter((p) => p.changed);

  return (
    <div className="modal-backdrop" onClick={() => !busy && onClose()}>
      <div className="codec-modal batch-rename-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title">
            <Pencil size={18} />
            <h3>Batch Rename ({items.length} file{items.length === 1 ? "" : "s"})</h3>
          </div>
          <button type="button" className="modal-close" disabled={busy} onClick={onClose}>
            <X size={17} />
          </button>
        </div>

        <div className="codec-modal-body">
          <div className="batch-rename-grid">
            <div className="batch-rename-field">
              <label>Find Text</label>
              <input
                type="text"
                autoFocus
                placeholder="e.g. [1080p] or _"
                value={findText}
                onChange={(e) => setFindText(e.target.value)}
              />
            </div>
            <div className="batch-rename-field">
              <label>Replace With</label>
              <input
                type="text"
                placeholder="Leave blank to remove"
                value={replaceText}
                onChange={(e) => setReplaceText(e.target.value)}
              />
            </div>
            <div className="batch-rename-field">
              <label>Add Prefix</label>
              <input
                type="text"
                placeholder="e.g. Series - "
                value={prefix}
                onChange={(e) => setPrefix(e.target.value)}
              />
            </div>
            <div className="batch-rename-field">
              <label>Add Suffix</label>
              <input
                type="text"
                placeholder="e.g. (Remastered)"
                value={suffix}
                onChange={(e) => setSuffix(e.target.value)}
              />
            </div>
          </div>

          <div className="batch-rename-seq-box">
            <div className="batch-rename-seq-toggles">
              <label className="popover-check-row">
                <input
                  type="checkbox"
                  checked={caseSensitive}
                  onChange={(e) => setCaseSensitive(e.target.checked)}
                />
                Case-sensitive find
              </label>
              <label className="popover-check-row">
                <input
                  type="checkbox"
                  checked={seqEnabled}
                  onChange={(e) => setSeqEnabled(e.target.checked)}
                />
                Sequential Numbering (01, 02...)
              </label>
            </div>

            {seqEnabled && (
              <div className="batch-rename-grid seq-fields">
                <div className="batch-rename-field">
                  <label>Custom Base Name (optional)</label>
                  <input
                    type="text"
                    placeholder="Keep original name if blank"
                    value={seqBaseName}
                    onChange={(e) => setSeqBaseName(e.target.value)}
                  />
                </div>
                <div className="batch-rename-field">
                  <label>Number Position</label>
                  <select
                    value={seqPos}
                    onChange={(e) => setSeqPos(e.target.value as "prefix" | "suffix")}
                  >
                    <option value="prefix">Before Name (01 - Name)</option>
                    <option value="suffix">After Name (Name 01)</option>
                  </select>
                </div>
                <div className="batch-rename-field">
                  <label>Start At</label>
                  <input
                    type="number"
                    min={0}
                    max={9999}
                    value={seqStart}
                    onChange={(e) => setSeqStart(Math.max(0, Number(e.target.value) || 0))}
                  />
                </div>
                <div className="batch-rename-field">
                  <label>Zero Padding</label>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={seqPadding}
                    onChange={(e) => setSeqPadding(Math.max(1, Math.min(5, Number(e.target.value) || 2)))}
                  />
                </div>
              </div>
            )}
          </div>

          <div className="codec-section">
            <div className="codec-section-title">
              Live Preview ({changedList.length} of {items.length} will change)
            </div>
            <div className="batch-rename-preview-list">
              {previews.map((p) => (
                <div key={p.item.path} className={`batch-rename-preview-row ${p.changed ? "changed" : ""}`}>
                  <span className="br-old" title={p.item.name}>{p.item.name}</span>
                  <span className="br-arrow">→</span>
                  <span className="br-new" title={p.nextName || p.item.name}>
                    {p.nextName || "(empty)"}{p.item.ext ? `.${p.item.ext.toLowerCase()}` : ""}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="codec-modal-footer">
            <button type="button" className="secondary-btn" disabled={busy} onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="primary-cta"
              disabled={busy || changedList.length === 0}
              onClick={() => onApply(changedList.map((c) => ({ item: c.item, nextName: c.nextName })))}
            >
              <Pencil size={14} /> {busy ? "Renaming..." : `Rename ${changedList.length} File${changedList.length === 1 ? "" : "s"}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
