import type { ResolvedTheme, ThemeColors, ThemePalette } from "./theme.ts";

/**
 * Custom palettes are stored in this browser, next to the selected theme. The editor asks for
 * seven anchor colours; every surface, line, status and terminal token is derived from them so a
 * custom theme behaves exactly like a built-in palette.
 *
 * `tokens` is duplicated into localStorage on purpose: the inline pre-paint script cannot import
 * TypeScript, so it replays the saved token map before React mounts.
 */
export interface CustomTheme extends ThemePalette {
  custom: true;
  colors: ThemeColors;
  tokens: Record<string, string>;
  createdAt: number;
  updatedAt: number;
}

export interface CustomThemeInput {
  id?: string;
  name: string;
  description?: string;
  mode: ResolvedTheme;
  colors: ThemeColors;
  reservedNames?: string[];
}

export const CUSTOM_THEMES_STORAGE_KEY = "mythopus.customThemes";
const MAX_CUSTOM_THEMES = 100;
const HEX = /^#[0-9a-f]{6}$/i;
const CUSTOM_ID = /^custom-[a-z0-9]+$/;
const SHADOWS_DARK = {
  "--shadow-xs": "0 1px 2px rgba(0, 0, 0, 0.45)",
  "--shadow-sm": "0 10px 30px rgba(0, 0, 0, 0.55)",
  "--shadow-md": "0 16px 44px rgba(0, 0, 0, 0.60)",
  "--shadow-lg": "0 20px 56px rgba(0, 0, 0, 0.75)",
  "--shadow-xl": "0 24px 80px rgba(0, 0, 0, 0.80)",
  "--shadow-2xl": "0 30px 100px rgba(0, 0, 0, 0.85)",
};
const SHADOWS_LIGHT = {
  "--shadow-xs": "0 1px 2px rgba(15, 15, 15, 0.08)",
  "--shadow-sm": "0 6px 20px rgba(15, 15, 15, 0.08)",
  "--shadow-md": "0 12px 32px rgba(15, 15, 15, 0.10)",
  "--shadow-lg": "0 18px 48px rgba(15, 15, 15, 0.12)",
  "--shadow-xl": "0 24px 64px rgba(15, 15, 15, 0.14)",
  "--shadow-2xl": "0 30px 90px rgba(15, 15, 15, 0.16)",
};

const DEFAULT_DARK: ThemeColors = {
  bg: "#161418",
  surface: "#221f26",
  fg: "#f2edf7",
  accent: "#c79bff",
  danger: "#ff6b6b",
  warn: "#e0b45a",
  ok: "#4ddc9a",
};

const DEFAULT_LIGHT: ThemeColors = {
  bg: "#f6f3f8",
  surface: "#fffaff",
  fg: "#211c28",
  accent: "#7a4bbd",
  danger: "#b4342b",
  warn: "#7a5a10",
  ok: "#0f7a45",
};

const COLOR_KEYS: Array<keyof ThemeColors> = ["bg", "surface", "fg", "accent", "danger", "warn", "ok"];
const COLOR_LABELS: Record<keyof ThemeColors, string> = {
  bg: "Background",
  surface: "Surface",
  fg: "Text",
  accent: "Accent",
  danger: "Danger",
  warn: "Warning",
  ok: "Success",
};

export function customColorKeys(): Array<keyof ThemeColors> {
  return [...COLOR_KEYS];
}

export function customColorLabel(key: keyof ThemeColors): string {
  return COLOR_LABELS[key];
}

export function defaultCustomColors(mode: ResolvedTheme): ThemeColors {
  return { ...(mode === "dark" ? DEFAULT_DARK : DEFAULT_LIGHT) };
}

export function normalizeHex(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    return `#${trimmed
      .slice(1)
      .split("")
      .map((character) => character + character)
      .join("")}`.toLowerCase();
  }
  return HEX.test(trimmed) ? trimmed.toLowerCase() : null;
}

export function isHexColor(value: unknown): value is string {
  return typeof value === "string" && HEX.test(value);
}

/** Read the live palette so a new custom theme starts from what the user is looking at. */
export function readCurrentColors(mode: ResolvedTheme): ThemeColors {
  const fallback = defaultCustomColors(mode);
  if (typeof document === "undefined") return fallback;
  const styles = getComputedStyle(document.documentElement);
  const read = (name: string, value: string) => normalizeHex(styles.getPropertyValue(name)) ?? value;
  return {
    bg: read("--bg", fallback.bg),
    surface: read("--surface", fallback.surface),
    fg: read("--fg", fallback.fg),
    accent: read("--accent", fallback.accent),
    danger: read("--danger", fallback.danger),
    warn: read("--warn", fallback.warn),
    ok: read("--ok", fallback.ok),
  };
}

function parseHex(hex: string): [number, number, number] {
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ];
}

function toHex(rgb: [number, number, number]): string {
  return `#${rgb.map((channel) => Math.round(channel).toString(16).padStart(2, "0")).join("")}`;
}

/** `weightA` is the share of `a`; the rest comes from `b`. */
export function mix(a: string, b: string, weightA: number): string {
  const left = parseHex(a);
  const right = parseHex(b);
  const weight = Math.max(0, Math.min(1, weightA));
  return toHex([
    left[0] * weight + right[0] * (1 - weight),
    left[1] * weight + right[1] * (1 - weight),
    left[2] * weight + right[2] * (1 - weight),
  ]);
}

export function relativeLuminance(hex: string): number {
  const channels = parseHex(hex).map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

export function contrastRatio(a: string, b: string): number {
  const [high, low] = [relativeLuminance(a), relativeLuminance(b)].sort((left, right) => right - left);
  return (high + 0.05) / (low + 0.05);
}

function adjust(color: string, background: string, target: number, toward: string): string {
  if (contrastRatio(color, background) >= target) return color;
  for (let index = 1; index <= 100; index += 1) {
    const candidate = mix(color, toward, 1 - index / 100);
    if (contrastRatio(candidate, background) >= target) return candidate;
  }
  return toward;
}

function rgba(hex: string, alpha: number): string {
  const [red, green, blue] = parseHex(hex);
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

function rgbTriplet(hex: string): string {
  return parseHex(hex).join(", ");
}

function bestTextColor(background: string, candidates: string[]): string {
  return candidates.reduce((best, candidate) =>
    contrastRatio(candidate, background) > contrastRatio(best, background) ? candidate : best,
  );
}

/** Derive the complete token contract from seven anchors. */
export function deriveCustomTokens(colors: ThemeColors, mode: ResolvedTheme): Record<string, string> {
  const bg = normalizeHex(colors.bg);
  const surface = normalizeHex(colors.surface);
  const fg = normalizeHex(colors.fg);
  const accent = normalizeHex(colors.accent);
  const danger = normalizeHex(colors.danger);
  const warn = normalizeHex(colors.warn);
  const ok = normalizeHex(colors.ok);
  if (!bg || !surface || !fg || !accent || !danger || !warn || !ok) {
    throw new Error("Every custom theme colour must be a six-digit hex value.");
  }

  const dark = mode === "dark";
  const toward = dark ? "#ffffff" : "#000000";
  const surface2 = dark ? mix(bg, surface, 0.55) : mix(surface, bg, 0.75);
  const surface3 = dark ? mix(surface, fg, 0.94) : mix(surface, bg, 0.55);
  if (contrastRatio(fg, bg) < 4.5 || contrastRatio(fg, surface) < 4.5 || contrastRatio(fg, surface3) < 4.5) {
    throw new Error("Text needs at least a 4.5:1 contrast ratio against the background and surfaces.");
  }
  const line = dark ? mix(surface, fg, 0.88) : mix(bg, fg, 0.9);
  const lineStrong = dark ? mix(surface, fg, 0.8) : mix(bg, fg, 0.82);
  const muted = adjust(mix(fg, bg, 0.66), surface3, 4.8, toward);
  const faint = adjust(mix(fg, bg, 0.46), surface3, 3.2, toward);
  const accentText = adjust(accent, surface3, 4.8, toward);
  const dangerText = adjust(danger, surface3, 4.8, toward);
  const warnText = adjust(warn, surface3, 4.8, toward);
  const okText = adjust(ok, surface3, 4.8, toward);
  const btn = dark ? mix(accent, "#ffffff", 0.3) : adjust(accentText, "#ffffff", 4.8, "#000000");
  const btnFg = dark ? bg : "#ffffff";
  const btnHover = dark ? mix(accent, "#ffffff", 0.46) : mix(btn, "#000000", 0.82);
  // `::selection` paints `--fg` behind the text, so pick the most readable ink for it.
  const selectionFg = bestTextColor(fg, [bg, "#ffffff", "#000000"]);
  const termBg = dark ? bg : surface2;
  // Red/green/yellow/blue follow the theme anchors; magenta and cyan keep their conventional
  // terminal hue instead of being hue-rotated from a warm accent.
  const ansi = [danger, ok, warn, accent, dark ? "#c792ea" : "#7d4bb8", dark ? "#56d4dd" : "#0f7a78"].map((color) =>
    adjust(color, termBg, 4.2, toward),
  );

  const tokens: Record<string, string> = {};
  const set = (name: string, value: string) => {
    tokens[`--${name}`] = value;
  };
  set("bg", bg);
  set("surface", surface);
  set("surface-2", surface2);
  set("surface-3", surface3);
  set("field", dark ? surface3 : surface2);
  set("line", line);
  set("line-strong", lineStrong);
  set("fg", fg);
  set("muted", muted);
  set("faint", faint);
  set("mode-name", dark ? "#ffffff" : "#000000");
  set("mode-icon-ink", dark ? "#ffffff" : "#000000");
  set("hover", rgba(fg, dark ? 0.07 : 0.05));
  set("active", rgba(fg, dark ? 0.12 : 0.09));
  set("wash", rgba(fg, dark ? 0.025 : 0.02));
  set("ring", rgba(fg, dark ? 0.1 : 0.08));
  set("btn", btn);
  set("btn-fg", btnFg);
  set("btn-hover", btnHover);
  set("selection-fg", selectionFg);
  set("scrim", dark ? "rgba(0, 0, 0, 0.66)" : "rgba(20, 20, 20, 0.38)");
  set("danger", danger);
  set("warn", warn);
  set("ok", ok);
  set("danger-text", dangerText);
  set("warn-text", warnText);
  set("ok-text", okText);
  set("info-text", accentText);
  set("danger-line", dark ? rgba(danger, 0.35) : mix(danger, surface, 0.22));
  set("warn-line", dark ? rgba(warn, 0.35) : mix(warn, surface, 0.22));
  set("ok-line", dark ? rgba(ok, 0.35) : mix(ok, surface, 0.22));
  set("info-line", dark ? rgba(accent, 0.32) : mix(accent, surface, 0.22));
  set("accent", accent);
  set("accent-rgb", rgbTriplet(accent));
  set("accent-soft", rgba(accent, dark ? 0.16 : 0.1));
  set("accent-line", rgba(accent, dark ? 0.46 : 0.36));
  set("danger-soft", rgba(danger, dark ? 0.15 : 0.1));
  set("warn-soft", rgba(warn, dark ? 0.15 : 0.1));
  set("ok-soft", rgba(ok, dark ? 0.15 : 0.1));
  set("term-bg", termBg);
  set("term-selection", rgba(fg, dark ? 0.22 : 0.14));
  set("ansi-red", ansi[0]);
  set("ansi-green", ansi[1]);
  set("ansi-yellow", ansi[2]);
  set("ansi-blue", ansi[3]);
  set("ansi-magenta", ansi[4]);
  set("ansi-cyan", ansi[5]);
  set("code-comment", faint);
  set("code-keyword", ansi[4]);
  set("code-string", ansi[1]);
  set("code-number", ansi[2]);
  set("code-title", ansi[3]);
  set("code-builtin", ansi[5]);
  set("code-tag", ansi[0]);
  set("shine-1", mix(accent, bg, dark ? 0.22 : 0.35));
  set("shine-2", dark ? "#ffffff" : fg);
  set("shine-3", mix(accent, bg, dark ? 0.4 : 0.55));
  set("shine-4", dark ? "#ffffff" : fg);
  set("orb-base", dark ? bg : surface);
  for (const [name, value] of Object.entries(dark ? SHADOWS_DARK : SHADOWS_LIGHT)) {
    tokens[name] = value;
  }
  return tokens;
}

/** Every token a custom palette writes, so a switch can clear a stale inline override. */
const CUSTOM_TOKEN_NAMES = Object.keys(deriveCustomTokens(defaultCustomColors("dark"), "dark"));

export function customTokenNames(): string[] {
  return CUSTOM_TOKEN_NAMES;
}

function createId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `custom-${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
  }
  return `custom-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function cleanName(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function sameName(a: string, b: string): boolean {
  return a.localeCompare(b, undefined, { sensitivity: "accent" }) === 0;
}

function normalizeColors(input: ThemeColors): ThemeColors {
  const colors = {} as ThemeColors;
  for (const key of COLOR_KEYS) {
    const value = normalizeHex(input[key]);
    if (!value) throw new Error(`${COLOR_LABELS[key]} must be a six-digit hex colour.`);
    colors[key] = value;
  }
  return colors;
}

let themes: CustomTheme[] | null = null;
let listeners = new Set<() => void>();

function persistCustomThemes(next: CustomTheme[]): boolean {
  try {
    localStorage.setItem(CUSTOM_THEMES_STORAGE_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

function readStoredThemes(): CustomTheme[] {
  if (typeof localStorage === "undefined") return [];
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(CUSTOM_THEMES_STORAGE_KEY);
  } catch {
    return [];
  }
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const clean: CustomTheme[] = [];
  const seen = new Set<string>();
  for (const entry of parsed) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    if (typeof record.id !== "string" || !CUSTOM_ID.test(record.id) || seen.has(record.id)) continue;
    if (record.mode !== "dark" && record.mode !== "light") continue;
    if (!record.colors || typeof record.colors !== "object") continue;
    const colorsInput = record.colors as Partial<ThemeColors>;
    const fallback = record.mode === "dark" ? DEFAULT_DARK : DEFAULT_LIGHT;
    let colors: ThemeColors;
    try {
      colors = normalizeColors({
        bg: colorsInput.bg ?? fallback.bg,
        surface: colorsInput.surface ?? fallback.surface,
        fg: colorsInput.fg ?? fallback.fg,
        accent: colorsInput.accent ?? fallback.accent,
        danger: colorsInput.danger ?? fallback.danger,
        warn: colorsInput.warn ?? fallback.warn,
        ok: colorsInput.ok ?? fallback.ok,
      });
    } catch {
      continue;
    }
    const name = cleanName(record.name);
    if (!name) continue;
    const createdAt = typeof record.createdAt === "number" ? record.createdAt : Date.now();
    const updatedAt = typeof record.updatedAt === "number" ? record.updatedAt : createdAt;
    let tokens: Record<string, string>;
    try {
      tokens = deriveCustomTokens(colors, record.mode);
    } catch {
      continue;
    }
    seen.add(record.id);
    clean.push({
      id: record.id,
      name,
      mode: record.mode,
      description: cleanName(record.description) || `Custom ${record.mode} palette.`,
      collection: "custom",
      custom: true,
      colors,
      tokens,
      createdAt,
      updatedAt,
    });
  }
  return clean;
}

function loadThemes(): CustomTheme[] {
  if (themes) return themes;
  themes = readStoredThemes();
  if (themes.length > 0) persistCustomThemes(themes);
  return themes;
}

function emit() {
  for (const listener of listeners) listener();
}

export function customThemePalettes(): CustomTheme[] {
  return [...loadThemes()];
}

export function customThemeById(id: string | null | undefined): CustomTheme | null {
  if (!id) return null;
  return loadThemes().find((theme) => theme.id === id) ?? null;
}

export function onCustomThemesChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function saveCustomTheme(input: CustomThemeInput): CustomTheme {
  const store = loadThemes();
  if (input.mode !== "dark" && input.mode !== "light") throw new Error("Choose a light or dark mode.");
  const existing = input.id ? store.find((theme) => theme.id === input.id) : undefined;
  const name = cleanName(input.name);
  if (!name) throw new Error("Give the custom theme a name.");
  if (name.length > 40) throw new Error("Keep the theme name under 40 characters.");
  const description = cleanName(input.description);
  if (description.length > 160) throw new Error("Keep the description under 160 characters.");
  const reserved = new Set((input.reservedNames ?? []).map((value) => value.toLowerCase()));
  for (const theme of store) {
    if (theme.id !== existing?.id && sameName(theme.name, name)) {
      throw new Error("A custom theme with that name already exists.");
    }
  }
  if (reserved.has(name.toLowerCase())) throw new Error("A built-in palette already uses that name.");

  const colors = normalizeColors(input.colors);
  const now = Date.now();
  let id = existing?.id ?? createId();
  while (!existing && store.some((theme) => theme.id === id)) id = createId();
  const record: CustomTheme = {
    id,
    name,
    mode: input.mode,
    description: description || `Custom ${input.mode} palette.`,
    collection: "custom",
    custom: true,
    colors,
    tokens: deriveCustomTokens(colors, input.mode),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  const next = existing ? store.map((theme) => (theme.id === existing.id ? record : theme)) : [...store, record];
  if (next.length > MAX_CUSTOM_THEMES) throw new Error(`You can keep up to ${MAX_CUSTOM_THEMES} custom themes.`);
  if (!persistCustomThemes(next)) throw new Error("The browser blocked local storage, so the theme could not be saved.");
  themes = next;
  emit();
  return record;
}

export function deleteCustomTheme(id: string): boolean {
  const store = loadThemes();
  const next = store.filter((theme) => theme.id !== id);
  if (next.length === store.length) return false;
  if (!persistCustomThemes(next)) throw new Error("The browser blocked local storage, so the theme could not be deleted.");
  themes = next;
  emit();
  return true;
}
