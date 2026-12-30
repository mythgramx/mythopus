import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import test, { after } from "node:test";
import express from "express";
import type { StoredEvent } from "../session/events.ts";
import { forgetStream, rememberFlushedRows } from "../session/replayCache.ts";
import { STREAM_PRIME_BYTES, pollSession, streamSession, type StreamableSession } from "./sse.ts";

/**
 * A fake producer with the same surface as AgentSession: a persisted window, a RAM tail and
 * subscribers. Everything below runs against a real HTTP server, so the stream framing,
 * flushing and polling are exercised for real.
 */
class FakeStream implements StreamableSession {
  id = `fake-${nextId()}`;
  seq = 0;
  persistedSeq = 0;
  pending: StoredEvent[] = [];
  status = "idle";
  private subscribers = new Set<(row: StoredEvent) => void>();

  emit(type: string, payload: Record<string, unknown> = {}): StoredEvent {
    const row: StoredEvent = { seq: ++this.seq, type, data: JSON.stringify(payload), ts: Date.now() };
    this.pending.push(row);
    for (const fn of this.subscribers) fn(row);
    return row;
  }

  subscribe(fn: (row: StoredEvent) => void) {
    this.subscribers.add(fn);
    return () => this.subscribers.delete(fn);
  }

  /** Simulate a flush: the database merges deltas, the replay cache keeps them verbatim. */
  flush() {
    rememberFlushedRows(this.id, this.pending);
    this.persistedSeq = this.pending.length ? this.pending[this.pending.length - 1].seq : this.persistedSeq;
    this.pending = [];
  }
}

let idCounter = 0;
function nextId(): number {
  idCounter += 1;
  return idCounter;
}

const app = express();
let current: FakeStream = new FakeStream();
app.get("/events", (req, res) => {
  void streamSession(req, res, current);
});
app.get("/poll", (req, res) => {
  void pollSession(req, res, current);
});
const server = createServer(app);

let base = "";
await new Promise<void>((resolve) => {
  server.listen(0, "127.0.0.1", () => {
    const address = server.address() as AddressInfo;
    base = `http://127.0.0.1:${address.port}`;
    resolve();
  });
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

/** Read an SSE body until `needle` shows up, so a test never waits for the stream to end. */
async function readUntil(reader: ReadableStreamDefaultReader<Uint8Array>, needle: string, timeoutMs = 4000) {
  const decoder = new TextDecoder();
  let text = "";
  const deadline = Date.now() + timeoutMs;
  while (!text.includes(needle)) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new Error(`timed out waiting for ${needle}\n--- received ---\n${text}`);
    const chunk = await Promise.race([
      reader.read(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("read timeout")), remaining)),
    ]);
    if (chunk.done) break;
    text += decoder.decode(chunk.value, { stream: true });
  }
  return text;
}

test("the SSE stream primes the connection, replays and then goes live", async () => {
  current = new FakeStream();
  const replayed = current.emit("user_message", { text: "hello" });
  current.flush();

  const response = await fetch(`${base}/events?after=0`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /text\/event-stream/);
  assert.equal(response.headers.get("x-accel-buffering"), "no");
  assert.match(response.headers.get("cache-control") ?? "", /no-transform/);
  assert.equal(response.headers.get("content-encoding"), "identity");

  const reader = response.body!.getReader();
  const opened = await readUntil(reader, "event: ready");
  // The prime is what makes a buffering proxy forward the first byte immediately.
  assert.ok(opened.includes(":".padEnd(STREAM_PRIME_BYTES + 1, " ")), "the stream starts with padding");
  assert.ok(opened.includes(`id: ${replayed.seq}`), "the missed row is replayed");
  assert.match(opened, /event: ready/);

  // A live row arrives without the client asking again.
  current.emit("text_delta", { messageId: "m1", text: "streaming" });
  const live = await readUntil(reader, "streaming");
  assert.match(live, /id: 2/);
  await reader.cancel();
});

test("a cursor inside a merged group replays exactly the rows it is missing", async () => {
  current = new FakeStream();
  current.emit("text_delta", { messageId: "m1", text: "a" });
  current.emit("text_delta", { messageId: "m1", text: "b" });
  current.emit("text_delta", { messageId: "m1", text: "c" });
  // The flush merged all three into one database row, but the cache kept them separate.
  current.flush();

  const response = await fetch(`${base}/events?after=2`);
  const reader = response.body!.getReader();
  const text = await readUntil(reader, "event: ready");
  assert.ok(text.includes(`id: 3`), "the third row is sent");
  assert.ok(!text.includes(`id: 2\n`), "the row the client already has is not repeated");
  await reader.cancel();
});

test("a cursor ahead of the stream asks the client to re-read the snapshot", async () => {
  current = new FakeStream();
  current.emit("status", { status: "idle" });
  const response = await fetch(`${base}/events?after=99`);
  const text = await readUntil(response.body!.getReader(), "event: reset");
  assert.match(text, /event: reset/);
});

test("polling returns the missed rows as JSON", async () => {
  current = new FakeStream();
  current.emit("user_message", { text: "one" });
  current.emit("text_delta", { messageId: "m1", text: "two" });
  current.flush();
  current.emit("status", { status: "idle" });

  const response = await fetch(`${base}/events?after=1&poll=1`, { headers: { accept: "application/json" } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const payload = (await response.json()) as {
    events: StoredEvent[];
    lastSeq: number;
    persistedSeq: number;
    reset: boolean;
    status: string | null;
  };
  assert.equal(payload.reset, false);
  assert.deepEqual(
    payload.events.map((row) => row.seq),
    [2, 3],
  );
  assert.equal(payload.lastSeq, 3);
  assert.equal(payload.persistedSeq, 2);
  assert.equal(payload.status, "idle");
});

test("polling with everything already seen returns an empty batch", async () => {
  current = new FakeStream();
  current.emit("user_message", { text: "one" });
  const response = await fetch(`${base}/events?after=1&poll=1`);
  const payload = (await response.json()) as { events: StoredEvent[]; reset: boolean };
  assert.deepEqual(payload.events, []);
  assert.equal(payload.reset, false);
});

test("polling outside the replay window resets instead of guessing", async () => {
  current = new FakeStream();
  for (const text of ["one", "two", "three"]) current.emit("text_delta", { messageId: "m1", text });
  current.flush();
  // A long disconnect: the exact window no longer holds the client's cursor (seq 2 was merged
  // into the row for seq 3), so replaying the database would duplicate text.
  forgetStream(current.id);
  for (const text of ["four", "five"]) current.emit("text_delta", { messageId: "m1", text });
  current.flush();

  const response = await fetch(`${base}/events?after=2&poll=1`);
  const payload = (await response.json()) as { events: StoredEvent[]; reset: boolean };
  assert.equal(payload.reset, true);
  assert.deepEqual(payload.events, []);

  // A fresh snapshot re-opens at the newest seq, and from there polling is exact again.
  const caughtUp = await fetch(`${base}/events?after=${current.seq}&poll=1`);
  const next = (await caughtUp.json()) as { events: StoredEvent[]; reset: boolean };
  assert.equal(next.reset, false);
  assert.deepEqual(next.events, []);
});
