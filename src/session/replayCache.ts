/**
 * Exact-row replay cache for live streams.
 *
 * A flush merges adjacent deltas into one row, so the persisted log alone cannot answer
 * "give me everything after seq N": a client that already received the first deltas of a merged
 * group would get that text twice. Each producer therefore keeps the rows it just flushed,
 * verbatim, in a small per-stream ring. A reconnect (SSE or polling) inside that window replays
 * exactly what the client missed; older cursors fall back to the database and its reset path.
 */
import type { StoredEvent } from "./events.ts";

/** Rows kept per stream. A poll is one second apart, so this covers minutes of dense output. */
const MAX_ROWS_PER_STREAM = 4000;
/** Hard cap on tracked streams, so many finished runs cannot grow the process forever. */
const MAX_STREAMS = 200;
const IDLE_DROP_MS = 30 * 60_000;

interface Tail {
  rows: StoredEvent[];
  touchedAt: number;
}

const tails = new Map<string, Tail>();

/** Remember the rows a flush is about to merge. Duplicates are harmless: replay dedupes by seq. */
export function rememberFlushedRows(streamId: string, rows: StoredEvent[]): void {
  if (!streamId || !rows.length) return;
  let tail = tails.get(streamId);
  if (!tail) {
    tail = { rows: [], touchedAt: Date.now() };
    tails.set(streamId, tail);
  }
  // A cleared or restarted stream begins a new sequence; drop the previous window then.
  const last = tail.rows.length ? tail.rows[tail.rows.length - 1].seq : 0;
  if (rows[0].seq <= last) tail.rows = [];
  tail.rows.push(...rows);
  if (tail.rows.length > MAX_ROWS_PER_STREAM) tail.rows = tail.rows.slice(-MAX_ROWS_PER_STREAM);
  tail.touchedAt = Date.now();
  if (tails.size > MAX_STREAMS) evictOldest(MAX_STREAMS);
}

/**
 * The rows after `after`, or null when the cursor predates the window (the caller must use the
 * persisted log and its reset rule instead). `floor` is the first seq still held here.
 */
export function exactRowsAfter(streamId: string, after: number): { rows: StoredEvent[]; floor: number } | null {
  const tail = tails.get(streamId);
  if (!tail || !tail.rows.length) return null;
  const floor = tail.rows[0].seq;
  if (after + 1 < floor) return null;
  tail.touchedAt = Date.now();
  if (after < floor) return { rows: tail.rows.slice(), floor };
  const index = upperBound(tail.rows, after);
  const rows = index >= tail.rows.length ? [] : tail.rows.slice(index);
  return { rows, floor };
}

function upperBound(rows: StoredEvent[], after: number): number {
  let low = 0;
  let high = rows.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (rows[mid].seq <= after) low = mid + 1;
    else high = mid;
  }
  return low;
}

/** Drop one stream (a deleted session or run). */
export function forgetStream(streamId: string): void {
  tails.delete(streamId);
}

/** Drop streams nobody has asked about for a while, and trim the map back to its cap. */
export function pruneReplayCache(now = Date.now()): number {
  let dropped = 0;
  for (const [id, tail] of tails) {
    if (now - tail.touchedAt < IDLE_DROP_MS) continue;
    tails.delete(id);
    dropped += 1;
  }
  if (tails.size > MAX_STREAMS) dropped += evictOldest(MAX_STREAMS);
  return dropped;
}

export function replayCacheSize(): number {
  return tails.size;
}

function evictOldest(keep: number): number {
  if (tails.size <= keep) return 0;
  const ordered = [...tails.entries()].toSorted((a, b) => a[1].touchedAt - b[1].touchedAt);
  let dropped = 0;
  for (const [id] of ordered.slice(0, tails.size - keep)) {
    tails.delete(id);
    dropped += 1;
  }
  return dropped;
}
