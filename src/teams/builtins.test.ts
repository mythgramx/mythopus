import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = await mkdtemp(join(tmpdir(), "mythopus-builtin-teams-"));
process.env.MYTHOPUS_ROOT = root;

const { ensureDatadir } = await import("../datadir/index.ts");
const { db } = await import("../db/index.ts");
const { teamChatManager } = await import("./manager.ts");
const { BUILTIN_CEOS, BUILTIN_TEAMS, BUILTIN_TEAMS_CATALOG_VERSION, builtinCeoNames, builtinTeamNames } =
  await import("./builtins.ts");
const {
  createCeo,
  createTeam,
  deleteCeo,
  deleteTeam,
  listCeos,
  listTeams,
  missingBuiltinCeos,
  missingBuiltinTeams,
  seedBuiltinTeams,
} = await import("./store.ts");
const { ensureAttachedFilesStore } = await import("../attachments/index.ts");

ensureDatadir();
await ensureAttachedFilesStore();
await db.init();
await teamChatManager.init();

after(async () => {
  await teamChatManager.shutdown();
  await db.close();
  await rm(root, { recursive: true, force: true });
});

test("the catalogue is two teams with one leader each and one CEO", () => {
  assert.deepEqual(builtinTeamNames(), ["coding-team", "research-team"]);
  assert.equal(BUILTIN_TEAMS.length, 2);
  assert.deepEqual(builtinCeoNames(), ["product-build"]);
  for (const team of BUILTIN_TEAMS) {
    const leaders = team.agents.filter((agent) => agent.role === "leader");
    assert.equal(leaders.length, 1, `${team.name} needs exactly one leader`);
    assert.ok(team.agents.length >= 3, `${team.name} needs members`);
    assert.ok(team.description.length > 20, `${team.name} needs a description`);
    const names = new Set(team.agents.map((agent) => agent.name));
    assert.equal(names.size, team.agents.length, `${team.name} has duplicate agent names`);
    for (const agent of team.agents) {
      assert.ok(agent.description.length > 0, `${team.name}/${agent.name} needs a description`);
      assert.ok(agent.systemPrompt.split("\n").length >= 3, `${team.name}/${agent.name} prompt is too thin`);
      assert.ok(agent.systemPrompt.length <= 4000, `${team.name}/${agent.name} prompt is too long`);
    }
  }
});

test("the CEO catalogue only links teams that exist in the catalogue", () => {
  const known = new Set(builtinTeamNames());
  for (const ceo of BUILTIN_CEOS) {
    assert.ok(ceo.systemPrompt.length > 200, "the CEO prompt must explain the delegation model");
    assert.ok(ceo.teams.length >= 1);
    for (const name of ceo.teams) assert.ok(known.has(name), `CEO links an unknown team: ${name}`);
  }
});

test("booting seeds the two teams and the CEO, and links the CEO to both", async () => {
  const teams = await listTeams();
  assert.deepEqual(teams.map((team) => team.name).sort(), [...builtinTeamNames()].sort());
  for (const team of teams) {
    assert.equal(team.builtin, true, `${team.name} must be flagged built-in`);
    assert.equal(team.enabled, true);
    assert.ok(team.leader, `${team.name} needs a leader`);
    assert.ok(team.members.length >= 2, `${team.name} needs members`);
    assert.equal(team.agents.length, BUILTIN_TEAMS.find((entry) => entry.name === team.name)!.agents.length);
  }

  const ceos = await listCeos();
  assert.equal(ceos.length, 1);
  const [ceo] = ceos;
  assert.equal(ceo.name, "product-build");
  assert.equal(ceo.builtin, true);
  assert.deepEqual(ceo.teams.map((team) => team.name).sort(), [...builtinTeamNames()].sort());

  assert.deepEqual(missingBuiltinTeams(teams), []);
  assert.deepEqual(missingBuiltinCeos(ceos), []);
});

test("seeding is idempotent once the catalogue version is stored", async () => {
  const before = { teams: (await listTeams()).length, ceos: (await listCeos()).length };
  const result = await seedBuiltinTeams();
  assert.deepEqual(result, { teams: [], ceos: [], removedTeams: [], removedCeos: [] });
  assert.deepEqual({ teams: (await listTeams()).length, ceos: (await listCeos()).length }, before);
});

test("a deleted built-in stays deleted until the restore runs", async () => {
  const target = (await listTeams()).find((team) => team.name === "research-team")!;
  await deleteTeam(target.id);
  await seedBuiltinTeams();
  assert.deepEqual(missingBuiltinTeams(await listTeams()), ["research-team"]);

  const restored = await seedBuiltinTeams(true);
  assert.deepEqual(restored.teams, ["research-team"]);
  const team = (await listTeams()).find((entry) => entry.name === "research-team")!;
  assert.equal(team.builtin, true);
  assert.equal(team.members.length, 3);
});

test("a user team under another name survives seeding and is not flagged built-in", async () => {
  const mine = await createTeam({
    name: "My Own Team",
    description: "A team the user made",
    agents: [
      { role: "leader", name: "Boss", description: "Leads", systemPrompt: "Lead." },
      { role: "member", name: "Helper", description: "Helps", systemPrompt: "Help." },
    ],
  });
  assert.equal(mine.builtin, false);

  await seedBuiltinTeams(true);
  const teams = await listTeams();
  const kept = teams.find((team) => team.id === mine.id);
  assert.ok(kept, "a user team must never be pruned");
  assert.equal(kept.builtin, false);
  assert.equal(teams.filter((team) => team.builtin).length, BUILTIN_TEAMS.length);
});

test("a catalogue version bump prunes built-ins that left it and keeps the rest", async () => {
  const stale = await createTeam({
    name: "Retired Team",
    description: "From an older catalogue",
    agents: [{ role: "leader", name: "Old Lead", description: "Leads", systemPrompt: "Lead." }],
  });
  await db.exec("UPDATE agent_teams SET builtin = 1 WHERE id = ?", [stale.id]);
  const staleCeo = await createCeo({
    name: "Retired CEO",
    description: "From an older catalogue",
    systemPrompt: "Old.",
    teamIds: [stale.id],
  });
  await db.exec("UPDATE ceo_agents SET builtin = 1 WHERE id = ?", [staleCeo.id]);
  await db.exec("INSERT OR REPLACE INTO settings(key, value) VALUES ('builtin_teams_version', '0')");

  const result = await seedBuiltinTeams();
  assert.deepEqual(result.removedTeams, ["Retired Team"]);
  assert.deepEqual(result.removedCeos, ["Retired CEO"]);
  const teams = await listTeams();
  assert.ok(!teams.some((team) => team.name === "Retired Team"));
  assert.ok(teams.some((team) => team.name === "My Own Team"), "user teams survive the migration");
  const stored = await db.get<{ value: string }>(
    "SELECT value FROM settings WHERE key = 'builtin_teams_version'",
  );
  assert.equal(Number(stored?.value), BUILTIN_TEAMS_CATALOG_VERSION);
});
