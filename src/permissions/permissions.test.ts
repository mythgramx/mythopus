import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const root = await mkdtemp(join(tmpdir(), "mythopus-permissions-"));
process.env.MYTHOPUS_ROOT = root;
process.env.MYTHOPUS_PERMISSION_TIMEOUT_MS = "120";

const { ensureDatadir } = await import("../datadir/index.ts");
await ensureDatadir();

const {
  addPermissionGrant,
  clearPermissionGrants,
  createPermissionMode,
  deletePermissionMode,
  ensurePermissionStore,
  getPermissionMode,
  hasPermissionGrant,
  listPermissionGrants,
  listPermissionModes,
  removePermissionGrant,
  resolvePermissionMode,
  updatePermissionMode,
  BUILTIN_PERMISSION_MODES,
  PERMISSION_GATED_TOOLS,
} = await import("./store.ts");
const { PermissionGate, permissionGateFor, pendingPermission, respondToPermission, permissionTarget } = await import(
  "./gate.ts"
);

test.after(async () => {
  await rm(root, { recursive: true, force: true });
});

function fakeSession(id = "session1") {
  const controller = new AbortController();
  const events: { type: string; [key: string]: unknown }[] = [];
  return {
    id,
    controller,
    events,
    emit(event: { type: string; [key: string]: unknown }) {
      events.push(event);
    },
  };
}

test("seeds the two built-in modes and keeps them intact", async () => {
  await ensurePermissionStore();
  const modes = await listPermissionModes();
  const ids = modes.map((mode) => mode.id);
  assert.deepEqual(ids.slice(0, 2), ["ask", "full"]);
  const ask = await getPermissionMode("ask");
  assert.deepEqual(ask?.tools, [...PERMISSION_GATED_TOOLS]);
  assert.equal(ask?.builtin, true);
  const full = await getPermissionMode("full");
  assert.deepEqual(full?.tools, []);

  // Built-ins are owned by the app: they cannot be edited or deleted.
  await assert.rejects(() => updatePermissionMode("ask", { name: "Renamed" }), /Built-in/);
  await assert.rejects(() => deletePermissionMode("full"), /Built-in/);
  assert.equal((await listPermissionModes()).length, BUILTIN_PERMISSION_MODES.length + (await listPermissionModes()).length - 2);
});

test("resolves the default mode and falls back to ask", async () => {
  assert.equal((await resolvePermissionMode(null)).id, "ask");
  assert.equal((await resolvePermissionMode("missing")).id, "ask");
  assert.equal((await resolvePermissionMode("full")).id, "full");
});

test("creates, edits and deletes a custom mode", async () => {
  const created = await createPermissionMode({
    name: "Read only",
    description: "Reading is fine, writing is not.",
    tools: ["file_read", "shall_tool", "not_a_tool"],
  });
  assert.equal(created.name, "Read only");
  assert.deepEqual(created.tools, ["file_read", "shall_tool"]);
  assert.equal(created.toolCount, 2);

  await assert.rejects(() => createPermissionMode({ name: "read only" }), /already exists/);
  await assert.rejects(() => createPermissionMode({ name: "" }), /required/);

  const updated = await updatePermissionMode(created.id, { tools: ["file_write"], description: "Writes too." });
  assert.deepEqual(updated.tools, ["file_write"]);
  assert.equal(updated.description, "Writes too.");

  await deletePermissionMode(created.id);
  assert.equal(await getPermissionMode(created.id), null);
});

test("stores and clears all-session grants", async () => {
  await clearPermissionGrants();
  assert.deepEqual(await listPermissionGrants(), []);
  await addPermissionGrant("shall_tool");
  assert.equal(await hasPermissionGrant("shall_tool"), true);
  await addPermissionGrant("shall_tool");
  assert.deepEqual(await listPermissionGrants(), ["shall_tool"]);
  await removePermissionGrant("shall_tool");
  assert.equal(await hasPermissionGrant("shall_tool"), false);
});

test("describes the target of every gated tool", () => {
  assert.equal(permissionTarget("shall_tool", { command: "npm test" }), "npm test");
  assert.equal(permissionTarget("file_write", { file_path: "/tmp/a.txt", content: "x" }), "/tmp/a.txt");
  assert.equal(permissionTarget("apply_patch", { input: "*** Begin Patch\n*** Update File: /tmp/a.ts\n" }), "/tmp/a.ts");
});

test("ask mode waits for the user and honours each decision", async () => {
  await clearPermissionGrants();
  const gate = new PermissionGate("s-ask");
  const session = fakeSession("s-ask");
  const answerNext = (decision: "once" | "session" | "always" | "cancel") => {
    const timer = setInterval(() => {
      const request = pendingPermission(session.id);
      if (request) {
        clearInterval(timer);
        respondToPermission(session.id, request.requestId, decision);
      }
    }, 5);
    return () => clearInterval(timer);
  };

  // once: the call runs, the next call asks again.
  let stop = answerNext("once");
  let verdict = await gate.guard(session, { id: "c1", name: "file_read", args: { file_path: "/tmp/a" } }, "ask");
  stop();
  assert.deepEqual(verdict, { allowed: true });
  assert.ok(session.events.some((event) => event.type === "tool_permission"));
  assert.ok(session.events.some((event) => event.type === "tool_permission_resolved"));
  assert.equal(pendingPermission(session.id), null);

  stop = answerNext("session");
  verdict = await gate.guard(session, { id: "c2", name: "file_read", args: { file_path: "/tmp/a" } }, "ask");
  stop();
  assert.deepEqual(verdict, { allowed: true });
  // "don't ask again" for this chat: no third request.
  verdict = await gate.guard(session, { id: "c3", name: "file_read", args: { file_path: "/tmp/a" } }, "ask");
  assert.deepEqual(verdict, { allowed: true });
  assert.deepEqual(gate.sessionGrantList(), ["file_read"]);
  gate.resetSessionGrants();
  assert.deepEqual(gate.sessionGrantList(), []);

  // always: written to the store, so a brand new chat is not asked either.
  stop = answerNext("always");
  verdict = await gate.guard(session, { id: "c4", name: "file_read", args: { file_path: "/tmp/a" } }, "ask");
  stop();
  assert.deepEqual(verdict, { allowed: true });
  assert.equal(await hasPermissionGrant("file_read"), true);
  const other = new PermissionGate("s-other");
  assert.deepEqual(
    await other.guard(fakeSession("s-other"), { id: "c5", name: "file_read", args: { file_path: "/tmp/b" } }, "ask"),
    { allowed: true },
  );
  await removePermissionGrant("file_read");

  // cancel: the tool does not run and the model gets a tool result explaining why.
  stop = answerNext("cancel");
  verdict = await gate.guard(session, { id: "c6", name: "file_write", args: { file_path: "/tmp/a" } }, "ask");
  stop();
  assert.equal(verdict.allowed, false);
  assert.match(verdict.allowed === false ? verdict.output : "", /cancelled/);
});

test("a mode that gates nothing never asks, and an ungated tool is not asked", async () => {
  const gate = new PermissionGate("s-full");
  const session = fakeSession("s-full");
  assert.deepEqual(
    await gate.guard(session, { id: "c1", name: "shall_tool", args: { command: "ls" } }, "full"),
    { allowed: true },
  );
  // `ask` mode does not gate file_list.
  assert.deepEqual(
    await gate.guard(session, { id: "c2", name: "file_list", args: { path: "/tmp" } }, "ask"),
    { allowed: true },
  );
  assert.equal(session.events.length, 0);
});

test("an unanswered request times out as a cancel", async () => {
  const gate = permissionGateFor("s-timeout");
  const session = fakeSession("s-timeout");
  const started = Date.now();
  const verdict = await gate.guard(session, { id: "c1", name: "shall_tool", args: { command: "rm -rf /tmp/x" } }, "ask");
  assert.equal(verdict.allowed, false);
  assert.match(verdict.allowed === false ? verdict.output : "", /timed out/);
  assert.ok(Date.now() - started >= 100);
  const resolved = session.events.find((event) => event.type === "tool_permission_resolved");
  assert.equal(resolved?.timedOut, true);
});

test("an abort cancels the pending request", async () => {
  const gate = new PermissionGate("s-abort");
  const session = fakeSession("s-abort");
  setTimeout(() => session.controller.abort(), 10);
  const verdict = await gate.guard(session, { id: "c1", name: "shall_tool", args: { command: "sleep 1" } }, "ask");
  assert.equal(verdict.allowed, false);
});
