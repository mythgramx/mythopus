import { useMemo, useRef, useState } from "react";
import { DynamicIcon, iconNames, type IconName } from "lucide-react/dynamic";
import { Search, Trash2, Upload, X } from "lucide-react";
import {
  AUTO_ICON_COLOR,
  imageIconValue,
  isAutoIconColor,
  lucideIconValue,
  parseModeIcon,
  resolvedIconColor,
  sanitizeModeSvg,
  svgIconValue,
  toHexColor,
} from "../lib/modeIcon.ts";
import { useTheme } from "../lib/theme.ts";
import { ModeIcon } from "./ModeIcon.tsx";

interface Props {
  icon: string;
  color: string;
  onChange: (icon: string) => void;
  onColorChange: (color: string) => void;
}

type Tab = "icons" | "svg" | "upload";

const PAGE_SIZE = 96;
const MAX_FILE_BYTES = 100_000;
const PRESET_COLORS = ["#a1a1a1", "#9bd9fe", "#3dd4ff", "#3ddc84", "#e3b341", "#ff8f87", "#c084fc", "#f472b6"];

function labelFor(name: string): string {
  return name
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

const ICON_LABELS = new Map<string, string>(iconNames.map((name) => [name, labelFor(name)]));
const SEARCH_INDEX = iconNames.map((name) => ({ name, haystack: `${name} ${ICON_LABELS.get(name) ?? ""}`.toLowerCase() }));

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Could not read that file."));
    reader.readAsDataURL(file);
  });
}

/** Icon editor for a mode: a searchable Lucide catalogue, pasted SVG, an upload, and the icon colour. */
export function ModeIconPicker({ icon, color, onChange, onColorChange }: Props) {
  const [tab, setTab] = useState<Tab>("icons");
  const [query, setQuery] = useState("");
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [paste, setPaste] = useState("");
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const { theme } = useTheme();
  const parsed = parseModeIcon(icon);
  const auto = isAutoIconColor(color);
  const resolvedHex = toHexColor(resolvedIconColor(color, theme));

  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return SEARCH_INDEX;
    return SEARCH_INDEX.filter((entry) => entry.haystack.includes(needle));
  }, [query]);

  const shown = matches.slice(0, visible);

  const pickFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      if (file.size > MAX_FILE_BYTES) throw new Error("Pick an image under 100 KB.");
      const isSvg = file.type === "image/svg+xml" || file.name.toLowerCase().endsWith(".svg");
      if (isSvg) {
        const markup = sanitizeModeSvg(await file.text());
        if (!markup) throw new Error("That SVG could not be read. Paste the markup instead.");
        onChange(svgIconValue(markup));
        return;
      }
      if (!/^image\//.test(file.type)) throw new Error("Upload an SVG, PNG, JPEG, WebP or GIF file.");
      onChange(imageIconValue(await readAsDataUrl(file)));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const applyPaste = () => {
    setError(null);
    const markup = sanitizeModeSvg(paste);
    if (!markup) {
      setError("Paste an <svg> element. Scripts, styles, external references and event handlers are rejected.");
      return;
    }
    onChange(svgIconValue(markup));
    setPaste("");
  };

  return (
    <div className="mode-icon-editor">
      <div className="mode-icon-head">
        <div className="mode-icon-preview">
          <ModeIcon icon={icon} color={color} size={22} />
        </div>
        <div className="mode-icon-head-text">
          <strong>{parsed ? (parsed.kind === "lucide" ? ICON_LABELS.get(parsed.name) ?? parsed.name : parsed.kind === "svg" ? "Custom SVG" : "Uploaded image") : "No icon yet"}</strong>
          <span>Shown above the mode name in the Home prompt box.</span>
        </div>
        {icon && (
          <button type="button" className="btn mode-icon-remove" onClick={() => onChange("")}>
            <Trash2 size={14} /> Remove
          </button>
        )}
      </div>

      <div className="mode-icon-tools">
        <div className="segmented" role="group" aria-label="Icon source">
          {(
            [
              ["icons", "Icons"],
              ["svg", "Paste SVG"],
              ["upload", "Upload"],
            ] as [Tab, string][]
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={`segmented-item${tab === value ? " active" : ""}`}
              onClick={() => {
                setTab(value);
                setError(null);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="mode-color-picker" title="Icon colour">
          <input
            type="color"
            value={resolvedHex}
            onChange={(event) => onColorChange(event.target.value)}
            aria-label="Icon colour"
          />
          <code>{auto ? "auto" : toHexColor(color)}</code>
        </label>
      </div>

      <div className="mode-color-row" role="group" aria-label="Icon colour presets">
        <button
          type="button"
          className={`mode-color-default${auto ? " active" : ""}`}
          onClick={() => onColorChange(AUTO_ICON_COLOR)}
          aria-pressed={auto}
          title="Follow the theme: white in dark mode, black in light mode"
        >
          <span className="mode-color-default-dot" aria-hidden="true" />
          Default
        </button>
        {PRESET_COLORS.map((preset) => (
          <button
            key={preset}
            type="button"
            className={`mode-color-dot${!auto && toHexColor(color) === toHexColor(preset) ? " active" : ""}`}
            style={{ background: preset }}
            onClick={() => onColorChange(preset)}
            title={`Use ${preset}`}
            aria-label={`Use ${preset}`}
          />
        ))}
        <span className="hint">Default adapts to the theme.</span>
      </div>

      {tab === "icons" && (
        <div className="mode-icon-panel">
          <div className="mode-icon-search">
            <Search size={14} />
            <input
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setVisible(PAGE_SIZE);
              }}
              placeholder="Search all Lucide icons…"
              aria-label="Search Lucide icons"
            />
            {query && (
              <button type="button" className="icon-btn" onClick={() => setQuery("")} title="Clear search" aria-label="Clear search">
                <X size={13} />
              </button>
            )}
          </div>
          <div className="mode-icon-grid">
            {shown.map(({ name }) => {
              const selected = icon === lucideIconValue(name);
              return (
                <button
                  key={name}
                  type="button"
                  className={`mode-icon-cell${selected ? " active" : ""}`}
                  title={ICON_LABELS.get(name)}
                  aria-label={ICON_LABELS.get(name)}
                  aria-pressed={selected}
                  onClick={() => onChange(selected ? "" : lucideIconValue(name))}
                >
                  <DynamicIcon name={name as IconName} size={17} strokeWidth={1.9} fallback={() => null} />
                </button>
              );
            })}
          </div>
          <div className="mode-icon-grid-foot">
            <span className="hint">
              {matches.length === 0 ? "No icon matches that search." : `${matches.length.toLocaleString()} icons`}
            </span>
            {matches.length > shown.length && (
              <button type="button" className="btn" onClick={() => setVisible((current) => current + PAGE_SIZE * 2)}>
                Show more
              </button>
            )}
          </div>
        </div>
      )}

      {tab === "svg" && (
        <div className="mode-icon-panel">
          <label className="field">
            <span>SVG markup</span>
            <textarea
              className="mode-icon-svg-input"
              value={paste}
              onChange={(event) => setPaste(event.target.value)}
              placeholder={'<svg viewBox="0 0 24 24"><path d="M12 2 2 22h20z" /></svg>'}
              rows={5}
            />
          </label>
          <div className="mode-icon-panel-foot">
            <span className="hint">Use currentColor or a single-colour icon so the colour below applies.</span>
            <button type="button" className="btn primary" onClick={applyPaste} disabled={!paste.trim()}>
              Use this SVG
            </button>
          </div>
        </div>
      )}

      {tab === "upload" && (
        <div className="mode-icon-panel mode-icon-upload">
          <input
            ref={fileInput}
            type="file"
            accept="image/svg+xml,image/png,image/jpeg,image/webp,image/gif,image/avif,.svg"
            hidden
            onChange={(event) => void pickFile(event.target.files?.[0])}
          />
          <button type="button" className="btn" onClick={() => fileInput.current?.click()}>
            <Upload size={14} /> Choose a file
          </button>
          <span className="hint">SVG, PNG, JPEG, WebP, GIF or AVIF. Keep it under 100 KB.</span>
        </div>
      )}

      {error && <div className="mode-icon-error">{error}</div>}
    </div>
  );
}
