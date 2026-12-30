import assert from "node:assert/strict";
import test from "node:test";
import type { StoredEvent } from "./events.ts";
import {
  exactRowsAfter,
  forgetStream,
  pruneReplayCache,
  rememberFlushedRows,
  replayCacheSize,
} from "./replayCache.ts";

function row(seq: number, text = `t${seq}`): StoredEvent {
  return { seq, type: "text_delta", data: JSON.stringify({ messageId: "m1", text }), ts: seq };
}

test("a cursor inside a merged group replays exactly what was flushed", () => {
  // The database merged seq 1..3 into one row, but the cache kept all three.
  rememberFlushedRows("s1", [row(1), row(2), row(3)]);
  const tail = exactRowsAfter("s1", 2);
  assert.ok(tail);
  assert.deepEqual(
    tail.rows.map((r) => r.seq),
    [3],
  );
  assert.equal(tail.floor, 1);
  forgetStream("s1");
});

test("a cursor before the window still gets every flushed row", () => {
  rememberFlushedRows("s2", [row(10), row(11), row(12)]);
  const tail = exactRowsAfter("s2", 9);
  assert.ok(tail);
  assert.deepEqual(
    tail.rows.map((r) => r.seq),
    [10, 11, 12],
  );
  // Right at the floor: the client already has it, so it is not repeated.
  const atFloor = exactRowsAfter("s2", 10);
  assert.deepEqual(
    atFloor?.rows.map((r) => r.seq),
    [11, 12],
  );
  forgetStream("s2");
});

test("a cursor older than the window falls back to the database", () => {
  rememberFlushedRows("s3", [row(5), row(6)]);
  assert.equal(exactRowsAfter("s3", 1), null);
  assert.equal(exactRowsAfter("unknown-stream", 0), null);
  forgetStream("s3");
});

test("a cursor at the newest row gets an empty tail instead of everything again", () => {
  rememberFlushedRows("s4", [row(1), row(2)]);
  const tail = exactRowsAfter("s4", 2);
  assert.ok(tail);
  assert.equal(tail.rows.length, 0);
  forgetStream("s4");
});

test("successive flushes append, and a restarted sequence clears the window", () => {
  rememberFlushedRows("s5", [row(1), row(2)]);
  rememberFlushedRows("s5", [row(3), row(4)]);
  assert.deepEqual(
    exactRowsAfter("s5", 2)?.rows.map((r) => r.seq),
    [3, 4],
  );
  // A cleared chat restarts at seq 1: the old rows must not leak into the new stream.
  rememberFlushedRows("s5", [row(1)]);
  assert.deepEqual(
    exactRowsAfter("s5", 0)?.rows.map((r) => r.seq),
    [1],
  );
  forgetStream("s5");
});

test("the window is capped so a long run cannot grow the process", () => {
  const rows = Array.from({ length: 6000 }, (_, index) => row(index + 1));
  rememberFlushedRows("big", rows);
  // Only the newest 4000 rows are kept, so a cursor at 2000 is the oldest exact one.
  const tail = exactRowsAfter("big", 2000);
  assert.ok(tail);
  assert.equal(tail.floor, 2001);
  assert.equal(tail.rows.length, 4000);
  assert.equal(tail.rows[tail.rows.length - 1].seq, 6000);
  assert.equal(exactRowsAfter("big", 1999), null);
  forgetStream("big");
});

test("idle streams and surplus entries are pruned", () => {
  rememberFlushedRows("old", [row(1)]);
  rememberFlushedRows("new", [row(1)]);
  const dropped = pruneReplayCache(Date.now() + 31 * 60_000);
  assert.equal(dropped, 2);
  assert.equal(replayCacheSize(), 0);
});
