import test from "node:test";
import assert from "node:assert/strict";
import { avatarInitials, parseTeamAvatarUrl, randomAvatarSeeds, teamAvatarUrl } from "./avatar.ts";

test("an avatar URL encodes the seed and parses back", () => {
  const url = teamAvatarUrl("notionists", "research lead");
  assert.equal(url, "/api/teams/avatars/notionists/research%20lead.svg");
  assert.deepEqual(parseTeamAvatarUrl(url), { style: "notionists", seed: "research lead", background: null });
  assert.equal(teamAvatarUrl("bottts", "alpha-1"), "/api/teams/avatars/bottts/alpha-1.svg");
});

test("a fixed tile colour rides in the URL and survives a round trip", () => {
  assert.equal(teamAvatarUrl("notionists", "coding-team", "#ADB5BD"), "/api/teams/avatars/notionists/coding-team.svg?bg=adb5bd");
  assert.deepEqual(parseTeamAvatarUrl("/api/teams/avatars/notionists/coding-team.svg?bg=adb5bd"), {
    style: "notionists",
    seed: "coding-team",
    background: "adb5bd",
  });
  assert.equal(teamAvatarUrl("notionists", "coding-team", "grey"), "/api/teams/avatars/notionists/coding-team.svg");
});

test("a stored logo that is not a generated avatar parses to null", () => {
  assert.equal(parseTeamAvatarUrl(null), null);
  assert.equal(parseTeamAvatarUrl(""), null);
  assert.equal(parseTeamAvatarUrl("/api/teams/assets/logo_abc.png"), null);
  assert.equal(parseTeamAvatarUrl("data:image/png;base64,AAAA"), null);
  assert.equal(parseTeamAvatarUrl("https://example.com/a.svg"), null);
});

test("a random seed set is unique and uses the accepted seed shape", () => {
  const seeds = randomAvatarSeeds(18);
  assert.equal(seeds.length, 18);
  assert.equal(new Set(seeds).size, 18);
  for (const seed of seeds) assert.match(seed, /^[a-z]+-\d{4}$/);
  assert.notDeepEqual(randomAvatarSeeds(6), randomAvatarSeeds(6));
});

test("initials fall back to two letters and never render empty", () => {
  assert.equal(avatarInitials("Coding Team"), "CT");
  assert.equal(avatarInitials("Planner"), "PL");
  assert.equal(avatarInitials("  "), "?");
});
