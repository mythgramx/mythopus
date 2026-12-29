import { useRef, useState } from "react";
import { Check, Dices, Loader2, RefreshCw, Upload, Users, X } from "lucide-react";
import { api } from "../lib/api.ts";
import { avatarInitials, parseTeamAvatarUrl, randomAvatarSeed, randomAvatarSeeds, teamAvatarUrl } from "../lib/avatar.ts";
import type { TeamAvatarStyle } from "../lib/types.ts";

const MAX_LOGO_BYTES = 4 * 1024 * 1024;
const GRID_SEEDS = 18;

interface Props {
  logo: string | null;
  name: string;
  /** DiceBear catalogue from `GET /api/teams/avatars`; empty while it loads. */
  styles: TeamAvatarStyle[];
  /** Set when the catalogue request failed, so the panel explains why it is empty. */
  stylesError?: string | null;
  /** Catalogue default, used when the record has no avatar yet. */
  defaultStyle?: string | null;
  size?: number;
  disabled?: boolean;
  onChange: (logo: string | null) => void;
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Could not read that image."));
    reader.readAsDataURL(file);
  });
}

/**
 * Avatar picker for a team, a team agent or a CEO agent.
 *
 * The value it writes is the same `logo` string every surface already renders, so a generated avatar
 * and an uploaded image are interchangeable: a choose is a URL, an upload is the returned asset URL.
 */
export function AvatarPicker({ logo, name, styles, stylesError, defaultStyle, size = 44, disabled, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [styleId, setStyleId] = useState<string | null>(null);
  const [seeds, setSeeds] = useState<string[]>(() => randomAvatarSeeds(GRID_SEEDS));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [placement, setPlacement] = useState<"below" | "above">("below");
  const fileInput = useRef<HTMLInputElement | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);

  const current = parseTeamAvatarUrl(logo);
  const selectedStyle =
    styles.find((style) => style.id === (styleId ?? current?.style)) ??
    styles.find((style) => style.id === defaultStyle) ??
    styles[0] ??
    null;
  const initials = name.trim() ? avatarInitials(name) : "";

  // Flip above when the scroller leaves no room below, so a panel in the last section is never clipped.
  const toggle = () => {
    if (!open) {
      const box = trigger.current?.getBoundingClientRect();
      const scroller = trigger.current?.closest<HTMLElement>(".team-dialog-body");
      const bottom = scroller?.getBoundingClientRect().bottom ?? window.innerHeight;
      setPlacement(box && bottom - box.bottom < 340 ? "above" : "below");
    }
    setOpen((value) => !value);
  };

  // A fixed tile colour belongs to the record, so changing the seed keeps it.
  const withBackground = (style: string, seed: string) => teamAvatarUrl(style, seed, current?.background);

  const select = (seed: string) => {
    if (!selectedStyle) return;
    setError(null);
    onChange(withBackground(selectedStyle.id, seed));
  };

  // Keep the current avatar visible after a new set, so the grid never loses the selection.
  const newSet = () => {
    const selectedSeed = parseTeamAvatarUrl(logo)?.seed;
    const next = randomAvatarSeeds(GRID_SEEDS).filter((seed) => seed !== selectedSeed);
    setSeeds(selectedSeed ? [selectedSeed, ...next.slice(0, GRID_SEEDS - 1)] : next.slice(0, GRID_SEEDS));
  };

  // Random keeps the style the roster uses; only the seed changes.
  const shuffle = () => {
    if (!selectedStyle) return;
    setError(null);
    onChange(withBackground(selectedStyle.id, randomAvatarSeed()));
  };

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (!file.type.startsWith("image/")) {
      setError("Use an image file.");
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      setError("The logo must be 4 MB or smaller.");
      return;
    }
    setBusy(true);
    try {
      const res = await api.uploadTeamAsset(await readAsDataUrl(file));
      onChange(res.url);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="team-avatar-picker">
      <button
        ref={trigger}
        type="button"
        className="team-avatar-trigger"
        aria-expanded={open}
        aria-label={logo ? "Change avatar" : "Choose avatar"}
        onClick={toggle}
        disabled={disabled}
      >
        {logo ? (
          <img className="team-avatar-frame" src={logo} width={size} height={size} alt="" loading="lazy" />
        ) : (
          <span
            className="team-avatar-frame fallback"
            style={{ width: size, height: size, fontSize: size * 0.3 }}
            aria-hidden="true"
          >
            {initials || <Users size={size * 0.38} />}
          </span>
        )}
        <span className="team-avatar-label">{open ? "Close" : logo ? "Change" : "Choose"}</span>
      </button>

      {open && (
        <div className={`team-avatar-panel ${placement}`}>
          {styles.length ? (
            <>
              <div className="team-avatar-styles" role="group" aria-label="Avatar style">
                {styles.map((style) => (
                  <button
                    key={style.id}
                    type="button"
                    className={`team-avatar-style${style.id === selectedStyle?.id ? " active" : ""}`}
                    aria-pressed={style.id === selectedStyle?.id}
                    onClick={() => setStyleId(style.id)}
                  >
                    {style.label}
                  </button>
                ))}
              </div>
              <div className="team-avatar-grid">
                {seeds.map((seed) => {
                  const selected = current?.style === selectedStyle?.id && current?.seed === seed;
                  return (
                    <button
                      key={seed}
                      type="button"
                      className={`team-avatar-option${selected ? " active" : ""}`}
                      aria-pressed={selected}
                      aria-label={`Avatar ${seed}`}
                      title={seed}
                      onClick={() => select(seed)}
                    >
                      <img
                        src={withBackground(selectedStyle!.id, seed)}
                        alt=""
                        width={40}
                        height={40}
                        loading="lazy"
                      />
                      {selected && <Check className="team-avatar-check" size={11} aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <span className="team-avatar-hint">
              {stylesError ? (
                "Avatar styles could not load. Upload an image instead."
              ) : (
                <>
                  <Loader2 size={12} className="spin" /> Loading avatar styles…
                </>
              )}
            </span>
          )}

          <div className="team-avatar-panel-foot">
            {styles.length > 0 && (
              <>
                <button type="button" className="btn team-avatar-more" onClick={newSet}>
                  <RefreshCw size={12} /> New set
                </button>
                <button type="button" className="btn team-avatar-more" onClick={shuffle}>
                  <Dices size={12} /> Random
                </button>
              </>
            )}
            <button
              type="button"
              className="btn team-avatar-more"
              onClick={() => fileInput.current?.click()}
              disabled={busy}
            >
              {busy ? <Loader2 size={12} className="spin" /> : <Upload size={12} />} Upload
            </button>
            {logo && (
              <button type="button" className="btn team-avatar-more" onClick={() => onChange(null)} disabled={busy}>
                <X size={12} /> Remove
              </button>
            )}
          </div>

          {styles.length > 0 && (
            <span className="team-avatar-hint">Avatars by DiceBear · {selectedStyle?.label}</span>
          )}
        </div>
      )}

      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        hidden
        disabled={busy || disabled}
        onChange={(event) => {
          void upload(event.target.files?.[0]);
          event.target.value = "";
        }}
      />

      {error && <div className="team-avatar-error">{error}</div>}
    </div>
  );
}
