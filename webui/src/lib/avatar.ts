/** Avatar helpers shared by the multi-agent page and the avatar picker. */

const SEED_WORDS = [
  "maple",
  "nova",
  "orbit",
  "pixel",
  "cedar",
  "ember",
  "harbor",
  "indigo",
  "juniper",
  "lumen",
  "meadow",
  "onyx",
  "quartz",
  "raven",
  "summit",
  "tundra",
  "umber",
  "violet",
  "willow",
  "zenith",
];

/** URL of one generated avatar. Mirrors `avatarUrl()` in `src/teams/avatars.ts`. */
export function teamAvatarUrl(style: string, seed: string, background?: string | null): string {
  const url = `/api/teams/avatars/${style}/${encodeURIComponent(seed)}.svg`;
  const bg = (background ?? "").trim().replace(/^#/, "").toLowerCase();
  return /^[0-9a-f]{6}$/.test(bg) ? `${url}?bg=${bg}` : url;
}

/** Split a stored avatar URL back into style + seed + background so the picker can show the choice. */
export function parseTeamAvatarUrl(
  logo: string | null,
): { style: string; seed: string; background: string | null } | null {
  if (!logo) return null;
  const match = /^\/api\/teams\/avatars\/([A-Za-z]+)\/(.+)\.svg(?:\?bg=([0-9a-fA-F]{6}))?$/.exec(logo);
  if (!match) return null;
  try {
    return {
      style: match[1],
      seed: decodeURIComponent(match[2]),
      background: match[3] ? match[3].toLowerCase() : null,
    };
  } catch {
    return null;
  }
}

/** A readable, unique-enough seed. DiceBear hashes it, so any short word plus digits works. */
export function randomAvatarSeed(): string {
  const bytes = new Uint32Array(2);
  crypto.getRandomValues(bytes);
  return `${SEED_WORDS[bytes[0] % SEED_WORDS.length]}-${1000 + (bytes[1] % 9000)}`;
}

export function randomAvatarSeeds(count: number): string[] {
  const seeds: string[] = [];
  const seen = new Set<string>();
  while (seeds.length < count) {
    const seed = randomAvatarSeed();
    if (seen.has(seed)) continue;
    seen.add(seed);
    seeds.push(seed);
  }
  return seeds;
}

/** Two-letter monogram used while a record has no avatar. */
export function avatarInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}
