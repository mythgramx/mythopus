import test from "node:test";
import assert from "node:assert/strict";
import {
  TEAM_AVATAR_DEFAULT_STYLE,
  avatarUrl,
  normalizeAvatarBackground,
  avatarUrlForName,
  isTeamAvatarStyle,
  normalizeAvatarSeed,
  parseAvatarFile,
  renderAvatarSvg,
  TEAM_AVATAR_SEED_MAX,
  TEAM_AVATAR_STYLE_IDS,
  TEAM_AVATAR_STYLES,
  TEAM_AVATAR_URL_PREFIX,
} from "./avatars.ts";

test("the catalogue default is the Notionists style every built-in uses", () => {
  assert.equal(TEAM_AVATAR_DEFAULT_STYLE, "notionists");
  assert.ok(isTeamAvatarStyle(TEAM_AVATAR_DEFAULT_STYLE));
});

test("the avatar catalogue lists every style once with a label and a group", () => {
  assert.ok(TEAM_AVATAR_STYLES.length >= 15);
  assert.equal(TEAM_AVATAR_STYLE_IDS.length, TEAM_AVATAR_STYLES.length);
  const ids = new Set(TEAM_AVATAR_STYLES.map((style) => style.id));
  assert.equal(ids.size, TEAM_AVATAR_STYLES.length, "style ids must be unique");
  for (const style of TEAM_AVATAR_STYLES) {
    assert.ok(style.label.trim().length > 0, `${style.id} needs a label`);
    assert.ok(["people", "fun", "abstract"].includes(style.group), `${style.id} has an unknown group`);
    assert.equal(isTeamAvatarStyle(style.id), true);
  }
  assert.equal(isTeamAvatarStyle("nope"), false);
  assert.equal(isTeamAvatarStyle(undefined), false);
});

test("an avatar URL round-trips through the route parser", () => {
  const url = avatarUrl("bottts", "tech lead");
  assert.equal(url, `${TEAM_AVATAR_URL_PREFIX}/bottts/tech%20lead.svg`);

  const parsed = parseAvatarFile("bottts", "tech%20lead.svg");
  assert.deepEqual(parsed, { style: "bottts", seed: "tech lead" });
  assert.deepEqual(parseAvatarFile("bottts", "tech lead.svg"), { style: "bottts", seed: "tech lead" });
});

test("a fixed background is validated and becomes part of the URL", () => {
  assert.equal(normalizeAvatarBackground("#66BB6A"), "66bb6a");
  assert.equal(normalizeAvatarBackground("adb5bd"), "adb5bd");
  assert.equal(normalizeAvatarBackground(""), null);
  assert.equal(normalizeAvatarBackground("green"), null);
  assert.equal(normalizeAvatarBackground("66bb6"), null);
  assert.equal(normalizeAvatarBackground(undefined), null);

  assert.equal(avatarUrl("notionists", "coding-team"), `${TEAM_AVATAR_URL_PREFIX}/notionists/coding-team.svg`);
  assert.equal(
    avatarUrl("notionists", "coding-team", "#adb5bd"),
    `${TEAM_AVATAR_URL_PREFIX}/notionists/coding-team.svg?bg=adb5bd`,
  );
  assert.equal(
    avatarUrl("notionists", "coding-team", "green"),
    `${TEAM_AVATAR_URL_PREFIX}/notionists/coding-team.svg`,
    "an unusable colour falls back to the seed tint",
  );
});

test("the route parser refuses unknown styles, other extensions and unsafe seeds", () => {
  assert.equal(parseAvatarFile("unknown-style", "seed.svg"), null);
  assert.equal(parseAvatarFile("bottts", "seed.png"), null);
  assert.equal(parseAvatarFile("bottts", "seed"), null);
  assert.equal(parseAvatarFile("bottts", ".svg"), null);
  assert.equal(parseAvatarFile("bottts", "../etc/passwd.svg"), null);
  assert.equal(parseAvatarFile("bottts", "a/b.svg"), null);
  assert.equal(parseAvatarFile("bottts", "-leading-dash.svg"), null);
  assert.equal(parseAvatarFile("bottts", `x${"a".repeat(TEAM_AVATAR_SEED_MAX)}.svg`), null);
});

test("a seed is validated before it is rendered", () => {
  assert.equal(normalizeAvatarSeed("  coding-team  "), "coding-team");
  assert.equal(normalizeAvatarSeed("a"), "a");
  assert.throws(() => normalizeAvatarSeed(""), /required/i);
  assert.throws(() => normalizeAvatarSeed("-dash"), /must start/i);
  assert.throws(() => normalizeAvatarSeed("bad/slash"), /seed/i);
  assert.throws(() => normalizeAvatarSeed("a".repeat(TEAM_AVATAR_SEED_MAX + 1)), /seed/i);
});

test("rendering an avatar is deterministic, rounded and script-free", () => {
  const first = renderAvatarSvg("notionists", "research-lead");
  const second = renderAvatarSvg("notionists", "research-lead");
  assert.equal(first, second, "the same style and seed must produce the same bytes");
  assert.match(first, /^<svg[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(first, /rx=/, "the background must be rounded into an avatar disc");
  assert.doesNotMatch(first, /<script/i);
  assert.notEqual(first, renderAvatarSvg("notionists", "web-researcher"));
});

test("an explicit background colours the disc and is deterministic", () => {
  const plain = renderAvatarSvg("notionists", "coding-team");
  const grey = renderAvatarSvg("notionists", "coding-team", "adb5bd");
  assert.notEqual(plain, grey, "the fixed colour must change the render");
  assert.equal(grey, renderAvatarSvg("notionists", "coding-team", "#ADB5BD"));
  assert.match(grey, /adb5bd|173,\s*181,\s*189/i);
});

test("every catalogue style renders a usable SVG", () => {
  for (const style of TEAM_AVATAR_STYLE_IDS) {
    const svg = renderAvatarSvg(style, "mythopus");
    assert.match(svg, /^<svg/, style);
    assert.ok(svg.length > 300, `${style} produced a suspiciously small SVG`);
  }
});

test("a name-based avatar survives a name that is not a valid seed", () => {
  for (const name of ["..", "★★★", "研究チーム", ""]) {
    const url = avatarUrlForName(name);
    const parts = url.split("/");
    assert.ok(parseAvatarFile(parts[4], parts[5]), `${name || "empty"} produced ${url}`);
  }
  assert.equal(avatarUrlForName(".."), avatarUrlForName("agent"));
});

test("a name-based avatar is stable and parseable", () => {
  const first = avatarUrlForName("Legacy Team");
  assert.equal(first, avatarUrlForName("Legacy Team"));
  assert.match(first, new RegExp(`^${TEAM_AVATAR_URL_PREFIX}/[A-Za-z]+/Legacy%20Team\\.svg$`));
  const parts = first.split("/");
  assert.ok(parseAvatarFile(parts[4], parts[5]));
});
