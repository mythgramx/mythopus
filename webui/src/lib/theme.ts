import { useCallback, useSyncExternalStore } from "react";

/**
 * Light/dark theme, resolved on the client and stored per browser.
 *
 * The inline script in `index.html` applies the stored choice before the first paint, so this
 * module only keeps React in sync with it. `system` follows the OS and re-resolves live.
 */

export type ThemeMode = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

export const THEME_STORAGE_KEY = "mythopus.theme";

const MEDIA = "(prefers-color-scheme: dark)";

function systemTheme(): ResolvedTheme {
  if (typeof window === "undefined" || !window.matchMedia) return "dark";
  return window.matchMedia(MEDIA).matches ? "dark" : "light";
}

/** Dark is the product default; `system` is an explicit choice, not a fallback. */
function readStoredMode(): ThemeMode {
  try {
    const value = localStorage.getItem(THEME_STORAGE_KEY);
    return value === "light" || value === "dark" || value === "system" ? value : "dark";
  } catch {
    return "dark";
  }
}

export function resolveTheme(mode: ThemeMode): ResolvedTheme {
  return mode === "system" ? systemTheme() : mode;
}

function apply(theme: ResolvedTheme) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.classList.toggle("dark", theme === "dark");
  root.style.colorScheme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#000000" : "#f4f4f4");
  document.querySelector('meta[name="color-scheme"]')?.setAttribute("content", theme);
}

let mode: ThemeMode = readStoredMode();
let theme: ResolvedTheme = resolveTheme(mode);
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function setMode(next: ThemeMode) {
  mode = next;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch {
    // A private-mode quota error must not stop the theme from applying.
  }
  const resolved = resolveTheme(next);
  if (resolved !== theme) {
    theme = resolved;
    apply(theme);
  }
  emit();
}

if (typeof window !== "undefined" && window.matchMedia) {
  apply(theme);
  window.matchMedia(MEDIA).addEventListener("change", () => {
    if (mode !== "system") return;
    const resolved = systemTheme();
    if (resolved === theme) return;
    theme = resolved;
    apply(theme);
    emit();
  });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function snapshot(): string {
  return `${mode}:${theme}`;
}

/** Current mode, resolved theme and the setters a control needs. */
export function useTheme(): {
  mode: ThemeMode;
  theme: ResolvedTheme;
  setMode: (mode: ThemeMode) => void;
  toggle: () => void;
} {
  const value = useSyncExternalStore(subscribe, snapshot, () => `${mode}:${theme}`);
  const [currentMode, currentTheme] = value.split(":") as [ThemeMode, ResolvedTheme];
  const toggle = useCallback(() => {
    setMode(currentTheme === "dark" ? "light" : "dark");
  }, [currentTheme]);
  return { mode: currentMode, theme: currentTheme, setMode, toggle };
}

export function currentTheme(): ResolvedTheme {
  return theme;
}
