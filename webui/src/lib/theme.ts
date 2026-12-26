import { useCallback, useSyncExternalStore } from "react";
import { customThemeById, customThemePalettes, customTokenNames, onCustomThemesChanged } from "./customTheme.ts";

/**
 * Appearance: a light/dark mode plus a colour palette for each side.
 *
 * The inline script in `index.html` applies the stored choice before the first paint, so this
 * module only keeps React in sync with it. `system` follows the OS and re-resolves live, and each
 * resolution side keeps its own palette, so a system user can choose a dark and a light theme.
 */

export type ThemeMode = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

export type ThemeCollection =
  | "core"
  | "premium"
  | "elegant"
  | "beautiful"
  | "simple"
  | "impressive"
  | "attractive"
  | "custom";

export interface ThemeCollectionDef {
  id: ThemeCollection;
  label: string;
  description: string;
}

export const THEME_COLLECTIONS: ThemeCollectionDef[] = [
  { id: "core", label: "Core", description: "The original Mythopus set: ten dark and ten light palettes." },
  { id: "premium", label: "Premium", description: "Researched palettes with a crafted, editorial character." },
  { id: "elegant", label: "Elegant", description: "Quiet luxury: muted jewel tones, brass and refined neutrals." },
  { id: "beautiful", label: "Beautiful", description: "Soft, atmospheric colour with a romantic edge." },
  { id: "simple", label: "Simple", description: "Near-monochrome surfaces and one quiet accent." },
  { id: "impressive", label: "Impressive", description: "Cinematic contrast and luminous accents." },
  { id: "attractive", label: "Attractive", description: "Warm, welcoming colour with an easy confidence." },
  { id: "custom", label: "Custom", description: "Your own palettes, saved in this browser." },
];

export interface ThemeColors {
  bg: string;
  surface: string;
  fg: string;
  accent: string;
  danger: string;
  warn: string;
  ok: string;
}

export interface ThemePalette {
  id: string;
  name: string;
  mode: ResolvedTheme;
  description: string;
  collection: ThemeCollection;
  /** A browser-local custom palette; its tokens are applied inline. */
  custom?: boolean;
  colors?: ThemeColors;
  tokens?: Record<string, string>;
}

export const THEME_STORAGE_KEY = "mythopus.theme";
export const PALETTE_STORAGE_KEY = "mythopus.palette";

export const DEFAULT_PALETTES: Record<ResolvedTheme, string> = { dark: "midnight", light: "paper" };

export const THEME_PALETTES: ThemePalette[] = [
  {
    id: "midnight",
    name: "Midnight",
    mode: "dark",
    description: "Graphite shell, charcoal cards and pure-white ink.",
    collection: "core",
  },
  {
    id: "obsidian",
    name: "Obsidian",
    mode: "dark",
    description: "Blue-black with electric blue highlights.",
    collection: "core",
  },
  {
    id: "forest",
    name: "Forest",
    mode: "dark",
    description: "Deep evergreen with a mint accent.",
    collection: "core",
  },
  {
    id: "ocean",
    name: "Ocean",
    mode: "dark",
    description: "Abyssal teal with an aqua accent.",
    collection: "core",
  },
  {
    id: "dusk",
    name: "Dusk",
    mode: "dark",
    description: "Indigo night with a violet glow.",
    collection: "core",
  },
  {
    id: "ember",
    name: "Ember",
    mode: "dark",
    description: "Warm charcoal with an amber glow.",
    collection: "core",
  },
  {
    id: "wine",
    name: "Wine",
    mode: "dark",
    description: "Deep burgundy with rose light.",
    collection: "core",
  },
  {
    id: "slate",
    name: "Slate",
    mode: "dark",
    description: "Steel blue-grey, calm and precise.",
    collection: "core",
  },
  {
    id: "sand",
    name: "Sand",
    mode: "dark",
    description: "Desert taupe with a gold accent.",
    collection: "core",
  },
  {
    id: "nebula",
    name: "Nebula",
    mode: "dark",
    description: "Cosmic purple with orchid light.",
    collection: "core",
  },
  {
    id: "paper",
    name: "Paper",
    mode: "light",
    description: "Classic paper with a clean blue accent.",
    collection: "core",
  },
  {
    id: "mist",
    name: "Mist",
    mode: "light",
    description: "Cool grey-blue haze.",
    collection: "core",
  },
  {
    id: "sage",
    name: "Sage",
    mode: "light",
    description: "Garden green and soft stone.",
    collection: "core",
  },
  {
    id: "sky",
    name: "Sky",
    mode: "light",
    description: "Clear daylight blue.",
    collection: "core",
  },
  {
    id: "lavender",
    name: "Lavender",
    mode: "light",
    description: "Lilac and iris.",
    collection: "core",
  },
  {
    id: "cream",
    name: "Cream",
    mode: "light",
    description: "Warm ivory and walnut.",
    collection: "core",
  },
  {
    id: "blush",
    name: "Blush",
    mode: "light",
    description: "Powder rose and plum.",
    collection: "core",
  },
  {
    id: "mint",
    name: "Mint",
    mode: "light",
    description: "Fresh aqua and eucalyptus.",
    collection: "core",
  },
  {
    id: "clay",
    name: "Clay",
    mode: "light",
    description: "Terracotta and linen.",
    collection: "core",
  },
  {
    id: "pearl",
    name: "Pearl",
    mode: "light",
    description: "Platinum with an indigo accent.",
    collection: "core",
  },
  {
    id: "shinjuku",
    name: "Shinjuku",
    mode: "dark",
    description: "Tokyo midnight with neon blue and violet.",
    collection: "premium",
  },
  {
    id: "polaris",
    name: "Polaris",
    mode: "dark",
    description: "Arctic slate with a frost-cyan glow.",
    collection: "premium",
  },
  {
    id: "rosewood",
    name: "Rosewood",
    mode: "dark",
    description: "Smoked plum and rose gold.",
    collection: "premium",
  },
  {
    id: "sumi",
    name: "Sumi",
    mode: "dark",
    description: "Ink black, wave indigo and old gold.",
    collection: "premium",
  },
  {
    id: "moss",
    name: "Moss",
    mode: "dark",
    description: "Deep evergreen, sage and warm parchment.",
    collection: "premium",
  },
  {
    id: "cortado",
    name: "Cortado",
    mode: "light",
    description: "Warm milk with mauve and espresso.",
    collection: "premium",
  },
  {
    id: "chantilly",
    name: "Chantilly",
    mode: "light",
    description: "Rose cream with iris and antique gold.",
    collection: "premium",
  },
  {
    id: "solstice",
    name: "Solstice",
    mode: "light",
    description: "Solarized parchment with teal ink.",
    collection: "premium",
  },
  {
    id: "atelier",
    name: "Atelier",
    mode: "light",
    description: "Gallery white with amber and graphite.",
    collection: "premium",
  },
  {
    id: "glacier",
    name: "Glacier",
    mode: "light",
    description: "Polar blue-white with steel accents.",
    collection: "premium",
  },
  {
    id: "savile",
    name: "Savile",
    mode: "dark",
    description: "Tailored navy with antique brass.",
    collection: "elegant",
  },
  {
    id: "ritz",
    name: "Ritz",
    mode: "dark",
    description: "Black tie, ivory linen and champagne.",
    collection: "elegant",
  },
  {
    id: "mahogany",
    name: "Mahogany",
    mode: "dark",
    description: "Espresso wood and polished cognac.",
    collection: "elegant",
  },
  {
    id: "sapphire",
    name: "Sapphire",
    mode: "dark",
    description: "Royal navy with cool sapphire light.",
    collection: "elegant",
  },
  {
    id: "juniper",
    name: "Juniper",
    mode: "dark",
    description: "Pine shadow and muted brass.",
    collection: "elegant",
  },
  {
    id: "belgravia",
    name: "Belgravia",
    mode: "light",
    description: "Ivory rooms and deep garden green.",
    collection: "elegant",
  },
  {
    id: "vellum",
    name: "Vellum",
    mode: "light",
    description: "Aged parchment and oxblood ink.",
    collection: "elegant",
  },
  {
    id: "greige",
    name: "Greige",
    mode: "light",
    description: "Quiet greige with charcoal and taupe.",
    collection: "elegant",
  },
  {
    id: "alabaster",
    name: "Alabaster",
    mode: "light",
    description: "Porcelain white and slate blue.",
    collection: "elegant",
  },
  {
    id: "champagne",
    name: "Champagne",
    mode: "light",
    description: "Champagne silk and dark espresso.",
    collection: "elegant",
  },
  {
    id: "aurora",
    name: "Aurora",
    mode: "dark",
    description: "Northern mint light over deep teal night.",
    collection: "beautiful",
  },
  {
    id: "velvet",
    name: "Velvet",
    mode: "dark",
    description: "Dusty rose and smoked aubergine.",
    collection: "beautiful",
  },
  {
    id: "moonlit",
    name: "Moonlit",
    mode: "dark",
    description: "Periwinkle moonlight on blue-violet.",
    collection: "beautiful",
  },
  {
    id: "orchid",
    name: "Orchid",
    mode: "dark",
    description: "Orchid pink blooming in the dark.",
    collection: "beautiful",
  },
  {
    id: "sirene",
    name: "Sirene",
    mode: "dark",
    description: "Sea-glass green and pearl light.",
    collection: "beautiful",
  },
  {
    id: "peony",
    name: "Peony",
    mode: "light",
    description: "Peony blush with a soft green stem.",
    collection: "beautiful",
  },
  {
    id: "seafoam",
    name: "Seafoam",
    mode: "light",
    description: "Sea-glass aqua and driftwood.",
    collection: "beautiful",
  },
  {
    id: "wisteria",
    name: "Wisteria",
    mode: "light",
    description: "Wisteria blossom and silver lilac.",
    collection: "beautiful",
  },
  {
    id: "peach",
    name: "Peach",
    mode: "light",
    description: "Peach skin and warm terracotta.",
    collection: "beautiful",
  },
  {
    id: "starlight",
    name: "Starlight",
    mode: "light",
    description: "Silver starlight and deep navy.",
    collection: "beautiful",
  },
  {
    id: "ink",
    name: "Ink",
    mode: "dark",
    description: "Neutral ink black, quiet and exact.",
    collection: "simple",
  },
  {
    id: "onyx",
    name: "Onyx",
    mode: "dark",
    description: "Pure black and white, nothing extra.",
    collection: "simple",
  },
  {
    id: "graphite",
    name: "Graphite",
    mode: "dark",
    description: "Cool graphite with a silver edge.",
    collection: "simple",
  },
  {
    id: "charcoal",
    name: "Charcoal",
    mode: "dark",
    description: "Warm charcoal and natural stone.",
    collection: "simple",
  },
  {
    id: "stone",
    name: "Stone",
    mode: "dark",
    description: "Limestone, flint and soft shadow.",
    collection: "simple",
  },
  {
    id: "chalk",
    name: "Chalk",
    mode: "light",
    description: "Warm white and blackboard ink.",
    collection: "simple",
  },
  {
    id: "snow",
    name: "Snow",
    mode: "light",
    description: "Pure white, cool shadow and graphite.",
    collection: "simple",
  },
  {
    id: "fog",
    name: "Fog",
    mode: "light",
    description: "Morning fog and wet slate.",
    collection: "simple",
  },
  {
    id: "linen",
    name: "Linen",
    mode: "light",
    description: "Natural linen and warm taupe.",
    collection: "simple",
  },
  {
    id: "ash",
    name: "Ash",
    mode: "light",
    description: "Soft ash grey and smoked oak.",
    collection: "simple",
  },
  {
    id: "cobalt",
    name: "Cobalt",
    mode: "dark",
    description: "Deep space navy and electric cobalt.",
    collection: "impressive",
  },
  {
    id: "crimson",
    name: "Crimson",
    mode: "dark",
    description: "Cinematic black and signal crimson.",
    collection: "impressive",
  },
  {
    id: "abyss",
    name: "Abyss",
    mode: "dark",
    description: "Bioluminescent cyan in the deep.",
    collection: "impressive",
  },
  {
    id: "solaris",
    name: "Solaris",
    mode: "dark",
    description: "Molten amber against burnt black.",
    collection: "impressive",
  },
  {
    id: "phantom",
    name: "Phantom",
    mode: "dark",
    description: "Ultraviolet light in a black room.",
    collection: "impressive",
  },
  {
    id: "signal",
    name: "Signal",
    mode: "light",
    description: "Swiss white, black and signal red.",
    collection: "impressive",
  },
  {
    id: "blueprint",
    name: "Blueprint",
    mode: "light",
    description: "Drafting white and cobalt ink.",
    collection: "impressive",
  },
  {
    id: "voltage",
    name: "Voltage",
    mode: "light",
    description: "Clean white and electric violet.",
    collection: "impressive",
  },
  {
    id: "limewire",
    name: "Limewire",
    mode: "light",
    description: "Crisp white and electric olive.",
    collection: "impressive",
  },
  {
    id: "sunburst",
    name: "Sunburst",
    mode: "light",
    description: "Warm white and molten orange.",
    collection: "impressive",
  },
  {
    id: "mocha",
    name: "Mocha",
    mode: "dark",
    description: "Chocolate, caramel and warm cream.",
    collection: "attractive",
  },
  {
    id: "teal",
    name: "Teal",
    mode: "dark",
    description: "Deep teal with a coral smile.",
    collection: "attractive",
  },
  {
    id: "fig",
    name: "Fig",
    mode: "dark",
    description: "Ripe fig, peach and warm dusk.",
    collection: "attractive",
  },
  {
    id: "olive",
    name: "Olive",
    mode: "dark",
    description: "Olive grove and soft butter.",
    collection: "attractive",
  },
  {
    id: "denim",
    name: "Denim",
    mode: "dark",
    description: "Indigo denim and tangerine thread.",
    collection: "attractive",
  },
  {
    id: "apricot",
    name: "Apricot",
    mode: "light",
    description: "Apricot cream and toasted spice.",
    collection: "attractive",
  },
  {
    id: "rosewater",
    name: "Rosewater",
    mode: "light",
    description: "Rose water, berry and soft linen.",
    collection: "attractive",
  },
  {
    id: "butter",
    name: "Butter",
    mode: "light",
    description: "Butter yellow and dark chocolate.",
    collection: "attractive",
  },
  {
    id: "lagoon",
    name: "Lagoon",
    mode: "light",
    description: "Lagoon water and deep navy.",
    collection: "attractive",
  },
  {
    id: "grape",
    name: "Grape",
    mode: "light",
    description: "Black grape and pale lilac.",
    collection: "attractive",
  },
];

const PALETTES_BY_ID = new Map(THEME_PALETTES.map((palette) => [palette.id, palette]));

function staticPalettesFor(mode: ResolvedTheme, collection: ThemeCollection): ThemePalette[] {
  return THEME_PALETTES.filter((palette) => palette.mode === mode && palette.collection === collection);
}

export function palettesFor(mode: ResolvedTheme, collection: ThemeCollection = "core"): ThemePalette[] {
  const palettes = staticPalettesFor(mode, collection);
  if (collection === "custom") {
    return [...palettes, ...customThemePalettes().filter((palette) => palette.mode === mode)];
  }
  return palettes;
}

export function palettesForCollection(collection: ThemeCollection): ThemePalette[] {
  if (collection === "custom") {
    return [...THEME_PALETTES.filter((palette) => palette.collection === "custom"), ...customThemePalettes()];
  }
  return THEME_PALETTES.filter((palette) => palette.collection === collection);
}

export function premiumPalettes(): ThemePalette[] {
  return palettesForCollection("premium");
}

export function paletteById(id: string | null | undefined): ThemePalette | null {
  if (!id) return null;
  return PALETTES_BY_ID.get(id) ?? customThemeById(id);
}

interface PaletteSlots {
  dark: string;
  light: string;
}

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

function readStoredPalettes(): PaletteSlots {
  const slots: PaletteSlots = { ...DEFAULT_PALETTES };
  try {
    const raw = localStorage.getItem(PALETTE_STORAGE_KEY);
    if (!raw) return slots;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return slots;
    for (const mode of ["dark", "light"] as const) {
      const id = (parsed as Record<string, unknown>)[mode];
      const palette = typeof id === "string" ? paletteById(id) : null;
      if (palette && palette.mode === mode) slots[mode] = palette.id;
    }
  } catch {
    // A corrupt or blocked store must fall back to the default palettes.
  }
  return slots;
}

export function resolveTheme(mode: ThemeMode): ResolvedTheme {
  return mode === "system" ? systemTheme() : mode;
}

function apply(theme: ResolvedTheme, palette: ThemePalette) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  for (const token of customTokenNames()) root.style.removeProperty(token);
  root.dataset.theme = theme;
  root.dataset.palette = palette.id;
  root.classList.toggle("dark", theme === "dark");
  root.style.colorScheme = theme;
  if (palette.custom && palette.tokens) {
    for (const [token, value] of Object.entries(palette.tokens)) root.style.setProperty(token, value);
  }
  const background = getComputedStyle(root).getPropertyValue("--bg").trim();
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", background || (theme === "dark" ? "#0a0a0a" : "#f4f4f4"));
  document.querySelector('meta[name="color-scheme"]')?.setAttribute("content", theme);
}

let mode: ThemeMode = readStoredMode();
let slots: PaletteSlots = readStoredPalettes();
let theme: ResolvedTheme = resolveTheme(mode);
let paletteId: string = slots[theme];
let customRevision = 0;
const listeners = new Set<() => void>();

function currentPalette(): ThemePalette {
  return paletteById(paletteId) ?? paletteById(DEFAULT_PALETTES[theme])!;
}

function emit() {
  for (const listener of listeners) listener();
}

function persist(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // A private-mode quota error must not stop the theme from applying.
  }
}

function refresh() {
  paletteId = slots[theme];
  apply(theme, currentPalette());
  emit();
}

function setMode(next: ThemeMode) {
  mode = next;
  persist(THEME_STORAGE_KEY, next);
  theme = resolveTheme(next);
  refresh();
}

function setPalette(id: string) {
  const palette = paletteById(id);
  if (!palette) return;
  slots = { ...slots, [palette.mode]: palette.id };
  persist(PALETTE_STORAGE_KEY, JSON.stringify(slots));
  // Keep `system` when the chosen palette belongs to the side it currently resolves to; otherwise
  // pin the mode so the click always shows the palette the user picked.
  if (mode !== "system" || palette.mode !== theme) {
    mode = palette.mode;
    persist(THEME_STORAGE_KEY, mode);
    theme = palette.mode;
  }
  refresh();
}

if (typeof window !== "undefined" && window.matchMedia) {
  apply(theme, currentPalette());
  window.matchMedia(MEDIA).addEventListener("change", () => {
    if (mode !== "system") return;
    const resolved = systemTheme();
    if (resolved === theme) return;
    theme = resolved;
    refresh();
  });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function snapshot(): string {
  return `${mode}:${theme}:${paletteId}:${customRevision}`;
}

onCustomThemesChanged(() => {
  let changed = false;
  for (const side of ["dark", "light"] as const) {
    const palette = paletteById(slots[side]);
    if (!palette || palette.mode !== side) {
      slots = { ...slots, [side]: DEFAULT_PALETTES[side] };
      changed = true;
    }
  }
  if (changed) persist(PALETTE_STORAGE_KEY, JSON.stringify(slots));
  customRevision += 1;
  refresh();
});

/** Current mode, resolved theme, active palette and the setters a control needs. */
export function useTheme(): {
  mode: ThemeMode;
  theme: ResolvedTheme;
  paletteId: string;
  palette: ThemePalette;
  palettes: ThemePalette[];
  setMode: (mode: ThemeMode) => void;
  setPalette: (id: string) => void;
  toggle: () => void;
} {
  const value = useSyncExternalStore(subscribe, snapshot, () => `${mode}:${theme}:${paletteId}:${customRevision}`);
  const [currentMode, currentTheme, currentId] = value.split(":") as [ThemeMode, ResolvedTheme, string, string];
  const toggle = useCallback(() => {
    const next: ResolvedTheme = currentTheme === "dark" ? "light" : "dark";
    setMode(next);
  }, [currentTheme]);
  const palette = paletteById(currentId) ?? THEME_PALETTES[0];
  return {
    mode: currentMode,
    theme: currentTheme,
    paletteId: currentId,
    palette,
    palettes: palettesForCollection(palette.collection),
    setMode,
    setPalette,
    toggle,
  };
}

export function currentTheme(): ResolvedTheme {
  return theme;
}

export function currentPaletteId(): string {
  return paletteId;
}
