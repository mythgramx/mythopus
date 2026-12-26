import { useCallback, useSyncExternalStore } from "react";

/**
 * Interface scale: one multiplier for the whole app.
 *
 * The root element is zoomed in CSS, so layout, type, icons and hit areas shrink
 * together and the viewport simply fits more of the interface. The inline script
 * in `index.html` applies the stored value before first paint; this module keeps
 * React in sync with it. The product default is 90% (the UI used to render too
 * large), and the choice is stored per browser.
 */

export const UI_SCALE_STORAGE_KEY = "mythopus.uiScale";
export const DEFAULT_UI_SCALE = 0.9;

export const UI_SCALE_OPTIONS = [
  { value: 0.8, label: "80%" },
  { value: 0.9, label: "90%" },
  { value: 1, label: "100%" },
  { value: 1.1, label: "110%" },
] as const;

export type UiScale = (typeof UI_SCALE_OPTIONS)[number]["value"];

/** Clamp stored values to a range that stays usable and readable. */
export function normalizeUiScale(value: unknown): number {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return DEFAULT_UI_SCALE;
  if (numeric < 0.7 || numeric > 1.25) return DEFAULT_UI_SCALE;
  return Math.round(numeric * 100) / 100;
}

function readStoredScale(): number {
  try {
    const raw = localStorage.getItem(UI_SCALE_STORAGE_KEY);
    return raw === null ? DEFAULT_UI_SCALE : normalizeUiScale(raw);
  } catch {
    return DEFAULT_UI_SCALE;
  }
}

let scale = readStoredScale();
const listeners = new Set<() => void>();

function apply(next: number) {
  if (typeof document === "undefined") return;
  document.documentElement.style.setProperty("--ui-scale", String(next));
  document.documentElement.dataset.uiScale = String(next);
}

function persist(next: number) {
  try {
    localStorage.setItem(UI_SCALE_STORAGE_KEY, String(next));
  } catch {
    // A private-mode quota error must not stop the scale from applying.
  }
}

function setScale(next: UiScale) {
  const normalized = normalizeUiScale(next);
  if (normalized === scale) return;
  scale = normalized;
  apply(scale);
  persist(scale);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function snapshot(): number {
  return scale;
}

if (typeof window !== "undefined") apply(scale);

export function useUiScale(): {
  scale: number;
  options: typeof UI_SCALE_OPTIONS;
  setScale: (next: UiScale) => void;
} {
  const current = useSyncExternalStore(subscribe, snapshot, () => DEFAULT_UI_SCALE);
  const update = useCallback((next: UiScale) => setScale(next), []);
  return { scale: current, options: UI_SCALE_OPTIONS, setScale: update };
}
