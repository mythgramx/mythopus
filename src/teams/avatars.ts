/**
 * DiceBear avatars for multi-agent teams, their agents and CEO agents.
 *
 * A team used to be only a name, so every card fell back to an initials tile. Avatars are generated
 * locally with `@dicebear/core` + `@dicebear/collection` (no network, no build step, no native code)
 * and served from this app, so a chosen avatar keeps working offline and a built-in team ships with
 * one out of the box.
 *
 * The stored value is a URL (`/api/teams/avatars/<style>/<seed>.svg`), exactly like an uploaded
 * asset URL, so every existing surface (`<img src>`, the chat rail, the roster prompt) needs no
 * change. Rendering is deterministic: the same style + seed always produces the same bytes, which is
 * what makes the one-year immutable cache header safe.
 */
import { createAvatar, type Options, type Style } from "@dicebear/core";
import {
  adventurer,
  avataaars,
  bigSmile,
  bottts,
  botttsNeutral,
  croodles,
  dylan,
  funEmoji,
  glass,
  icons,
  identicon,
  lorelei,
  micah,
  miniavs,
  notionists,
  openPeeps,
  personas,
  pixelArt,
  rings,
  shapes,
  thumbs,
} from "@dicebear/collection";

export type TeamAvatarGroup = "people" | "fun" | "abstract";

export interface TeamAvatarStyle {
  id: string;
  label: string;
  group: TeamAvatarGroup;
}

/** The catalogue the picker renders. Labels are short so a chip row stays readable. */
export const TEAM_AVATAR_STYLES: TeamAvatarStyle[] = [
  { id: "personas", label: "Personas", group: "people" },
  { id: "notionists", label: "Notionists", group: "people" },
  { id: "lorelei", label: "Lorelei", group: "people" },
  { id: "micah", label: "Micah", group: "people" },
  { id: "miniavs", label: "Mini", group: "people" },
  { id: "openPeeps", label: "Peeps", group: "people" },
  { id: "adventurer", label: "Adventurer", group: "people" },
  { id: "avataaars", label: "Avataaars", group: "people" },
  { id: "bigSmile", label: "Big smile", group: "people" },
  { id: "dylan", label: "Dylan", group: "people" },
  { id: "bottts", label: "Robots", group: "fun" },
  { id: "botttsNeutral", label: "Robots neutral", group: "fun" },
  { id: "funEmoji", label: "Emoji", group: "fun" },
  { id: "thumbs", label: "Thumbs", group: "fun" },
  { id: "croodles", label: "Croodles", group: "fun" },
  { id: "pixelArt", label: "Pixel art", group: "fun" },
  { id: "shapes", label: "Shapes", group: "abstract" },
  { id: "rings", label: "Rings", group: "abstract" },
  { id: "glass", label: "Glass", group: "abstract" },
  { id: "icons", label: "Icons", group: "abstract" },
  { id: "identicon", label: "Identicon", group: "abstract" },
];

export type TeamAvatarStyleId = (typeof TEAM_AVATAR_STYLES)[number]["id"];

const STYLE_DEFS: Record<TeamAvatarStyleId, Style<Options>> = {
  personas,
  notionists,
  lorelei,
  micah,
  miniavs,
  openPeeps,
  adventurer,
  avataaars,
  bigSmile,
  dylan,
  bottts,
  botttsNeutral,
  funEmoji,
  thumbs,
  croodles,
  pixelArt,
  shapes,
  rings,
  glass,
  icons,
  identicon,
};

export const TEAM_AVATAR_STYLE_IDS = TEAM_AVATAR_STYLES.map((style) => style.id) as TeamAvatarStyleId[];

export const TEAM_AVATAR_URL_PREFIX = "/api/teams/avatars";
/** The style the built-in catalogue and a new picker start from, so a roster looks like one family. */
export const TEAM_AVATAR_DEFAULT_STYLE: TeamAvatarStyleId = "notionists";
export const TEAM_AVATAR_SEED_MAX = 48;

/** Pale tints that keep every style legible on both the dark shell and a light palette. */
const AVATAR_BACKGROUNDS = [
  "e7e5e4",
  "e2e8f0",
  "dbeafe",
  "e0f2fe",
  "dcfce7",
  "fef9c3",
  "ffedd5",
  "ffe4e6",
  "f3e8ff",
  "ccfbf1",
];

const SEED_PATTERN = new RegExp(`^[A-Za-z0-9][A-Za-z0-9 ._-]{0,${TEAM_AVATAR_SEED_MAX - 1}}$`);
const BACKGROUND_PATTERN = /^[0-9a-f]{6}$/;

/**
 * A six-digit hex background from build data or a query string (`#66bb6a` and `66BB6A` both work).
 * Anything else returns null so the caller keeps the seed-derived pale tint.
 */
export function normalizeAvatarBackground(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const hex = value.trim().replace(/^#/, "").toLowerCase();
  return BACKGROUND_PATTERN.test(hex) ? hex : null;
}

export function isTeamAvatarStyle(value: unknown): value is TeamAvatarStyleId {
  return typeof value === "string" && Object.hasOwn(STYLE_DEFS, value);
}

/** A seed is user input: keep it short and URL-safe instead of trusting it into a filename. */
export function normalizeAvatarSeed(value: unknown): string {
  const seed = typeof value === "string" ? value.trim() : "";
  if (!seed) throw new Error("An avatar seed is required.");
  if (!SEED_PATTERN.test(seed)) {
    throw new Error(
      `An avatar seed must start with a letter or digit and use at most ${TEAM_AVATAR_SEED_MAX} letters, digits, spaces, dots, dashes or underscores.`,
    );
  }
  return seed;
}

/** FNV-1a: a stable colour choice per seed, so a render never changes between requests. */
function seedHash(seed: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

export function avatarBackground(seed: string): string {
  return AVATAR_BACKGROUNDS[seedHash(seed) % AVATAR_BACKGROUNDS.length];
}

/**
 * Deterministic avatar URL for one style + seed, with an optional fixed background.
 *
 * The background lives in the URL because it is part of the identity: a team with a grey tile and its
 * agents without one are different URLs, so the immutable cache header stays honest.
 */
export function avatarUrl(style: TeamAvatarStyleId, seed: string, background?: string | null): string {
  const url = `${TEAM_AVATAR_URL_PREFIX}/${style}/${encodeURIComponent(seed)}.svg`;
  const bg = normalizeAvatarBackground(background);
  return bg ? `${url}?bg=${bg}` : url;
}

/**
 * A stable avatar for a name when no explicit style is known (legacy built-ins, fallbacks).
 *
 * Names are free text, so the seed is clipped to the allowed characters instead of throwing: this
 * runs while seeding a record, where a throw would abort the boot.
 */
export function avatarUrlForName(name: string, style?: TeamAvatarStyleId): string {
  const cleaned = String(name ?? "")
    .replace(/[^A-Za-z0-9 ._-]/g, "")
    .replace(/^[^A-Za-z0-9]+/, "")
    .slice(0, TEAM_AVATAR_SEED_MAX)
    .trim();
  const seed = cleaned || "agent";
  const chosen = style ?? TEAM_AVATAR_STYLE_IDS[seedHash(seed) % TEAM_AVATAR_STYLE_IDS.length];
  return avatarUrl(chosen, seed);
}

/** Render one avatar as SVG. Deterministic for a given style + seed + background. */
export function renderAvatarSvg(style: TeamAvatarStyleId, seed: string, background?: string | null): string {
  const normalized = normalizeAvatarSeed(seed);
  const bg = normalizeAvatarBackground(background) ?? avatarBackground(normalized);
  return createAvatar(STYLE_DEFS[style], {
    seed: normalized,
    size: 160,
    radius: 50,
    backgroundColor: [bg],
  }).toString();
}

/** Split `/<style>/<seed>.svg` into its parts, or null when the request is not shaped like one. */
export function parseAvatarFile(style: string, file: string): { style: TeamAvatarStyleId; seed: string } | null {
  if (!isTeamAvatarStyle(style)) return null;
  const match = /^(.+)\.svg$/i.exec(String(file ?? ""));
  if (!match) return null;
  let seed: string;
  try {
    seed = decodeURIComponent(match[1]);
  } catch {
    return null;
  }
  if (!SEED_PATTERN.test(seed.trim())) return null;
  return { style, seed: seed.trim() };
}
