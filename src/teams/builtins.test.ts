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
  listPinnedAgents,
  listTeams,
  missingBuiltinCeos,
  missingBuiltinTeams,
  seedBuiltinTeams,
  setCeoPinned,
  setTeamPinned,
} = await import("./store.ts");
const { ensureAttachedFilesStore } = await import("../attachments/index.ts");
const { avatarUrl, isTeamAvatarStyle, normalizeAvatarBackground, parseAvatarFile } = await import("./avatars.ts");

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
    assert.ok(isTeamAvatarStyle(team.avatar.style), `${team.name} needs a valid avatar style`);
    assert.equal(team.avatar.style, "notionists", `${team.name} must use the catalogue avatar style`);
    assert.ok(team.avatar.seed.length > 0, `${team.name} needs an avatar seed`);
    for (const agent of team.agents) {
      assert.ok(isTeamAvatarStyle(agent.avatar.style), `${team.name}/${agent.name} needs a valid avatar style`);
      assert.equal(agent.avatar.style, "notionists", `${team.name}/${agent.name} must use the catalogue avatar style`);
      assert.ok(agent.avatar.seed.length > 0, `${team.name}/${agent.name} needs an avatar seed`);
      assert.ok(agent.description.length > 0, `${team.name}/${agent.name} needs a description`);
      assert.ok(agent.systemPrompt.split("\n").length >= 3, `${team.name}/${agent.name} prompt is too thin`);
      assert.ok(agent.systemPrompt.length <= 4400, `${team.name}/${agent.name} prompt is too long`);
    }
  }
});

test("the CEO catalogue only links teams that exist in the catalogue", () => {
  const known = new Set(builtinTeamNames());
  for (const ceo of BUILTIN_CEOS) {
    assert.ok(ceo.systemPrompt.length > 200, "the CEO prompt must explain the delegation model");
    assert.ok(isTeamAvatarStyle(ceo.avatar.style), `${ceo.name} needs a valid avatar style`);
    assert.equal(ceo.avatar.style, "notionists", `${ceo.name} must use the catalogue avatar style`);
    assert.ok(ceo.avatar.seed.length > 0, `${ceo.name} needs an avatar seed`);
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

test("seeded teams, agents and the CEO carry resolvable Notionists avatars", async () => {
  const logoSeed = (logo: string | null) => {
    assert.ok(logo, "a built-in must ship with an avatar instead of an initials tile");
    const [path, query] = logo.split("?");
    const parts = path.split("/");
    const parsed = parseAvatarFile(parts[4], parts[5]);
    assert.ok(parsed, `not an avatar URL: ${logo}`);
    assert.equal(parsed.style, "notionists", `${logo} is not a Notionists avatar`);
    return { seed: parsed.seed, background: query ? new URLSearchParams(query).get("bg") : null };
  };

  for (const team of await listTeams()) {
    if (!team.builtin) continue;
    assert.equal(logoSeed(team.logo).seed, team.name, "the team seed is its name");
    for (const agent of team.agents) {
      assert.equal(logoSeed(agent.logo).seed, agent.name);
      assert.equal(logoSeed(agent.logo).background, null, `${agent.name} keeps the plain tile`);
    }
  }
  for (const ceo of await listCeos()) {
    if (ceo.builtin) assert.equal(logoSeed(ceo.logo).seed, ceo.name);
  }
});

test("only the CEO and the coding team carry a colour tile", () => {
  const coloured = [
    ...BUILTIN_TEAMS.filter((team) => team.avatar.background).map((team) => team.name),
    ...BUILTIN_CEOS.filter((ceo) => ceo.avatar.background).map((ceo) => ceo.name),
  ];
  assert.deepEqual(coloured.sort(), ["coding-team", "product-build"]);
  for (const team of BUILTIN_TEAMS) {
    for (const agent of team.agents) assert.equal(agent.avatar.background, undefined, `${agent.name} must stay plain`);
  }
  for (const entry of [...BUILTIN_TEAMS, ...BUILTIN_CEOS]) {
    if (!entry.avatar.background) continue;
    assert.ok(normalizeAvatarBackground(entry.avatar.background), `${entry.name} needs a six-digit hex tile colour`);
  }
});

test("the coloured tiles reach the stored logos", async () => {
  const tileOf = (logo: string | null) => {
    assert.ok(logo);
    const query = logo.split("?")[1];
    return query ? new URLSearchParams(query).get("bg") : null;
  };
  const coding = (await listTeams()).find((team) => team.name === "coding-team")!;
  const research = (await listTeams()).find((team) => team.name === "research-team")!;
  const [ceo] = await listCeos();
  assert.equal(tileOf(coding.logo), "adb5bd", "the coding team keeps its grey tile");
  for (const agent of coding.agents) assert.equal(tileOf(agent.logo), null);
  assert.equal(tileOf(research.logo), null, "the research team stays on the seed tint");
  assert.equal(tileOf(ceo.logo), "e8f8ed", "the built-in CEO keeps its very light green tile");
});

test("the CEO tile is an extremely light green", () => {
  const ceo = BUILTIN_CEOS.find((entry) => entry.name === "product-build")!;
  const hex = ceo.avatar.background!;
  const [red, green, blue] = [0, 2, 4].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));
  assert.ok(green > red && green > blue, "the green channel must dominate");
  assert.ok([red, green, blue].every((channel) => channel >= 0xe0), `${hex} is not light enough`);
  assert.ok(red >= 0xe0 && blue >= 0xe0, "a green-tinted near-white, not a saturated green");
});

test("a catalogue style change refreshes a generated avatar but keeps a picked one", async () => {
  const team = (await listTeams()).find((entry) => entry.name === "coding-team")!;
  const leader = team.leader!;
  const member = team.members[0]!;
  // The team still holds its old default, the leader holds a default of another style with the same
  // seed (what an older catalogue left behind), the member holds a seed the user picked by hand.
  const picked = avatarUrl("personas", "a-name-the-user-chose");
  await db.exec("UPDATE agent_teams SET logo = ? WHERE id = ?", [
    avatarUrl("rings", team.name),
    team.id,
  ]);
  await db.exec("UPDATE agent_team_agents SET logo = ? WHERE id = ?", [
    avatarUrl("rings", leader.name),
    leader.id,
  ]);
  await db.exec("UPDATE agent_team_agents SET logo = ? WHERE id = ?", [picked, member.id]);
  await db.exec("INSERT OR REPLACE INTO settings(key, value) VALUES ('builtin_teams_version', '0')");

  const result = await seedBuiltinTeams();
  assert.ok(result.avatars >= 2, "both stale defaults must be refreshed");

  const spec = BUILTIN_TEAMS.find((entry) => entry.name === team.name)!;
  const leaderSpec = spec.agents.find((entry) => entry.name === leader.name)!;
  const after = (await listTeams()).find((entry) => entry.id === team.id)!;
  assert.equal(after.logo, avatarUrl(spec.avatar.style, spec.avatar.seed, spec.avatar.background));
  assert.equal(after.leader?.logo, avatarUrl(leaderSpec.avatar.style, leaderSpec.avatar.seed, leaderSpec.avatar.background));
  assert.equal(
    after.members.find((entry) => entry.id === member.id)?.logo,
    picked,
    "a generated avatar with another seed is the user's pick",
  );
});

test("a version bump fills an empty built-in avatar and never replaces a chosen one", async () => {
  const team = (await listTeams()).find((entry) => entry.name === "coding-team")!;
  const leader = team.leader!;
  const chosen = "/api/teams/assets/mine.png";
  await db.exec("UPDATE agent_teams SET logo = NULL WHERE id = ?", [team.id]);
  await db.exec("UPDATE agent_team_agents SET logo = ? WHERE id = ?", [chosen, leader.id]);
  await db.exec("INSERT OR REPLACE INTO settings(key, value) VALUES ('builtin_teams_version', '0')");

  const result = await seedBuiltinTeams();
  assert.ok(result.avatars >= 1, "the empty team logo must be refilled");

  const after = (await listTeams()).find((entry) => entry.id === team.id)!;
  assert.ok(after.logo, "the built-in team got its catalogue avatar back");
  assert.equal(after.leader?.logo, chosen, "a logo the user picked is never overwritten");
});

test("alignment leaves a user team without a logo alone", async () => {
  const mine = await createTeam({
    name: "Plain Team",
    description: "No logo on purpose",
    agents: [
      { role: "leader", name: "Lead", description: "Leads", systemPrompt: "Lead." },
      { role: "member", name: "Member", description: "Works", systemPrompt: "Work." },
    ],
  });
  assert.equal(mine.logo, null);
  await seedBuiltinTeams(true);
  const after = (await listTeams()).find((team) => team.id === mine.id)!;
  assert.equal(after.logo, null, "only built-in records are aligned");
  assert.equal(after.leader?.logo ?? null, null, "a user agent keeps its empty logo");
});

test("seeding is idempotent once the catalogue version is stored", async () => {
  const before = { teams: (await listTeams()).length, ceos: (await listCeos()).length };
  const result = await seedBuiltinTeams();
  assert.deepEqual(result, { teams: [], ceos: [], removedTeams: [], removedCeos: [], avatars: 0, prompts: 0 });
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

test("the built-in teams and the CEO start pinned as Home shortcuts", async () => {
  const pinned = await listPinnedAgents();
  assert.deepEqual(
    pinned.map((entry) => `${entry.kind}:${entry.name}`),
    ["team:coding-team", "team:research-team", "ceo:product-build"],
    "teams come first, then the CEO, each in catalogue order",
  );
  for (const entry of pinned) {
    assert.ok(entry.logo, `${entry.name} needs a logo to render a shortcut`);
    assert.equal(entry.enabled, true);
    assert.ok(entry.pinnedAt && entry.pinnedAt > 0);
  }
});

test("a user team is never pinned by seeding, and pinning it joins the team group", async () => {
  const team = await createTeam({
    name: "Evening Shift",
    description: "User team.",
    enabled: true,
    agents: [
      { role: "leader", name: "Evening Lead", description: "Leads.", systemPrompt: "Lead the evening shift." },
    ],
  });
  let pinned = await listPinnedAgents();
  assert.ok(!pinned.some((entry) => entry.id === team.id), "seeding must not pin a user team");

  const updated = await setTeamPinned(team.id, true);
  assert.equal(updated.pinned, true);
  pinned = await listPinnedAgents();
  assert.deepEqual(
    pinned.map((entry) => `${entry.kind}:${entry.name}`),
    ["team:coding-team", "team:research-team", "team:Evening Shift", "ceo:product-build"],
    "the new pin joins the team group, ahead of the CEO",
  );

  await setTeamPinned(team.id, false);
  pinned = await listPinnedAgents();
  assert.ok(!pinned.some((entry) => entry.id === team.id));
  await deleteTeam(team.id);
});

test("unpinning a built-in survives a catalogue version bump", async () => {
  const team = (await listTeams()).find((entry) => entry.name === "research-team")!;
  const [ceo] = await listCeos();
  await setTeamPinned(team.id, false);
  await setCeoPinned(ceo.id, false);
  assert.deepEqual(
    (await listPinnedAgents()).map((entry) => entry.name),
    ["coding-team"],
    "only the untouched built-in stays pinned",
  );

  await db.exec("INSERT OR REPLACE INTO settings(key, value) VALUES ('builtin_teams_version', '0')");
  await seedBuiltinTeams();
  assert.deepEqual(
    (await listPinnedAgents()).map((entry) => entry.name),
    ["coding-team"],
    "a bumped catalogue must not re-pin what the user unpinned",
  );

  // Restore the catalogue default for the remaining tests in this file.
  await setTeamPinned(team.id, true);
  await setCeoPinned(ceo.id, true);
});

test("every agent prompt is a seat manual: ownership, method, tools, skills, gates, report", async () => {
  const { BUILTIN_SKILLS } = await import("../skills/builtins.ts");
  const { ALL_TOOLS } = await import("../tools/index.ts");
  const skills = new Set(BUILTIN_SKILLS.map((entry) => entry.name));
  const tools = new Set(ALL_TOOLS.map((tool) => tool.name));
  // A floor per seat keeps a persona from shrinking back into a paragraph.
  const minimum: Record<string, number> = {
    "tech-lead": 3900,
    "backend-engineer": 3400,
    "frontend-engineer": 3400,
    "test-engineer": 3100,
    "code-reviewer": 3200,
    "research-lead": 3300,
    "web-researcher": 3200,
    "data-analyst": 3200,
    editor: 3100,
  };
  const headings = ["## What this seat owns", "## How you work", "## Tools", "## Skills to read first", "## Gates"];

  for (const team of BUILTIN_TEAMS) {
    for (const agent of team.agents) {
      const prompt = agent.systemPrompt;
      assert.ok(prompt.length >= minimum[agent.name], `${agent.name} is ${prompt.length} chars, too thin`);
      assert.ok(prompt.length <= 4400, `${agent.name} is ${prompt.length} chars, too long for a seat`);
      for (const heading of headings) {
        assert.ok(prompt.includes(heading), `${team.name}/${agent.name} is missing ${heading}`);
      }
      assert.ok(prompt.includes("## What you report"), `${agent.name} does not say what its report contains`);

      const steps = prompt.match(/^\d+\. /gm)?.length ?? 0;
      assert.ok(steps >= 4, `${agent.name} has only ${steps} method steps`);

      const skillsSection = prompt.split("## Skills to read first")[1]?.split("## ")[0] ?? "";
      const referenced = [...skillsSection.matchAll(/\*\*([a-z0-9]+(?:-[a-z0-9]+)*)\*\*/g)].map((hit) => hit[1]);
      assert.ok(referenced.length >= 2, `${agent.name} names ${referenced.length} skills`);
      for (const skill of referenced) {
        assert.ok(skills.has(skill), `${agent.name} references unknown skill "${skill}"`);
      }

      const named = [...tools].filter((tool) => prompt.includes(`\`${tool}\``));
      assert.ok(named.length >= 3, `${agent.name} names only ${named.length} tools`);

      // The protocol, the roster and the anti-polling rules come from teamSection(), never from a persona.
      assert.ok(!prompt.includes("## Your teammates"), `${agent.name} duplicates the roster block`);
      assert.ok(!prompt.includes("Never wait inside a turn"), `${agent.name} duplicates the stop rule`);
      assert.ok(!prompt.includes("delegate_task_or_send_message"), `${agent.name} duplicates the protocol`);
      assert.ok(!/\bTODO\b|lorem ipsum/i.test(prompt), `${agent.name} ships placeholder text`);
    }
  }
});

test("the CEO prompt decides the split, the order and the combined answer", () => {
  const ceo = BUILTIN_CEOS[0];
  const prompt = ceo.systemPrompt;
  assert.ok(prompt.length >= 3300, `the CEO prompt is ${prompt.length} chars`);
  assert.ok(prompt.length <= 4400, "the CEO prompt must leave room for the team section");
  for (const heading of ["## What this seat owns", "## How you work", "## Tools", "## Skills to read first", "## Gates"]) {
    assert.ok(prompt.includes(heading), `the CEO prompt is missing ${heading}`);
  }
  for (const team of builtinTeamNames()) {
    assert.ok(prompt.includes(team), `the CEO prompt does not name ${team}`);
  }
  assert.match(prompt, /research runs first|research first|research has to land/);
  assert.match(prompt, /Never invent|nothing invented/i);
  assert.ok(!prompt.includes("Never wait inside a turn"), "the stop rule comes from teamSection()");
});

test("a catalogue bump rewrites an untouched seat prompt and keeps an edited one", async () => {
  const team = (await listTeams()).find((entry) => entry.name === "coding-team")!;
  const untouched = team.members[0]!;
  const edited = team.members[1]!;
  await db.exec("UPDATE agent_team_agents SET system_prompt = ?, updated_at = created_at WHERE id = ?", [
    "Old seat prompt.\n",
    untouched.id,
  ]);
  await db.exec("UPDATE agent_team_agents SET system_prompt = ?, updated_at = created_at + 5000 WHERE id = ?", [
    "My own seat prompt.\n",
    edited.id,
  ]);
  await db.exec("INSERT OR REPLACE INTO settings(key, value) VALUES ('builtin_teams_version', '0')");

  const result = await seedBuiltinTeams();
  assert.ok(result.prompts > 0, "the bump must rewrite the catalogue prompts");

  const after = (await listTeams()).find((entry) => entry.id === team.id)!;
  const spec = BUILTIN_TEAMS.find((entry) => entry.name === team.name)!;
  const refreshed = after.members.find((entry) => entry.id === untouched.id)!;
  const specOf = spec.agents.find((entry) => entry.name === untouched.name)!;
  assert.equal(refreshed.systemPrompt, specOf.systemPrompt, "an untouched seat takes the catalogue prompt");
  assert.equal(
    after.members.find((entry) => entry.id === edited.id)?.systemPrompt,
    "My own seat prompt.\n",
    "a seat prompt the user rewrote is never overwritten",
  );
});

test("a restored built-in team is seeded with the current seat manuals", async () => {
  const target = (await listTeams()).find((entry) => entry.name === "research-team")!;
  await deleteTeam(target.id);
  await seedBuiltinTeams(true);
  const restored = (await listTeams()).find((entry) => entry.name === "research-team")!;
  const spec = BUILTIN_TEAMS.find((entry) => entry.name === "research-team")!;
  for (const agent of restored.members) {
    const prompt = spec.agents.find((entry) => entry.name === agent.name)?.systemPrompt;
    assert.equal(agent.systemPrompt, prompt, `${agent.name} must come back with its manual`);
  }
});
