/**
 * Live stream transport for one session or run.
 *
 * The same route serves two transports:
 * - SSE (`text/event-stream`), the default: replay from `after`, then live rows.
 * - Polling (`?poll=1`), used when a proxy buffers, strips or kills event streams (Google Cloud
 *   Shell and several corporate gateways do): the client asks for "everything after N" as JSON.
 *
 * Both share one replay path. Rows a flush merged are served from the exact-row cache, so a client
 * that already received part of a merged group never gets that text twice.
 */
import type { Response, Request } from "express";
import type { StoredEvent } from "../session/events.ts";
import { repo } from "../db/repo.ts";
import { exactRowsAfter } from "../session/replayCache.ts";

export interface StreamableSession {
  id: string;
  seq: number;
  persistedSeq: number;
  pending: StoredEvent[];
  status?: string;
  subscribe(fn: (row: StoredEvent) => void): () => void;
}

/** Visible heartbeat: a named event, so client code can tell "alive" from "buffered". */
export const STREAM_HEARTBEAT_MS = 10_000;
export const STREAM_RETRY_MS = 1000;
/**
 * Bytes of SSE comment written before anything else. Intermediaries that buffer the start of a
 * response (nginx without `X-Accel-Buffering: no`, Cloud Shell's preview proxy, some corporate
 * TLS gateways) hold a small response until their buffer fills, which stalls a live stream until
 * the page is reloaded. Priming the connection forces them to start forwarding immediately.
 */
export const STREAM_PRIME_BYTES = 2048;
const STREAM_PRIME = `:${" ".repeat(STREAM_PRIME_BYTES)}\n\n`;
const REPLAY_LIMIT = 50_000;
const POLL_LIMIT = 4000;
/** A client that cannot keep up must reconnect instead of growing this process. */
const MAX_BUFFERED_BYTES = 4 * 1024 * 1024;

export const sseStats = {
  active: 0,
  total: 0,
  polls: 0,
  lastWriteAt: 0,
  lastCloseAt: 0,
};

export interface PollPayload {
  events: StoredEvent[];
  lastSeq: number;
  persistedSeq: number;
  reset: boolean;
  status: string | null;
}

function wantsPolling(req: Request): boolean {
  const value = req.query.poll;
  if (value === "1" || value === "true") return true;
  const accept = String(req.headers.accept ?? "");
  // A plain browser fetch or curl asked for JSON; EventSource always sends text/event-stream.
  return accept.includes("application/json") && !accept.includes("text/event-stream");
}

function requestedSeq(req: Request): number {
  const raw = req.query.after ?? req.headers["last-event-id"] ?? 0;
  const parsed = Number(Array.isArray(raw) ? raw[0] : raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : 0;
}

function persistedRows(
  session: StreamableSession,
  requested: number,
  replay?: (after: number) => Promise<StoredEvent[]>,
): Promise<StoredEvent[]> {
  return replay ? replay(requested) : repo.getEvents(session.id, requested, REPLAY_LIMIT);
}

/**
 * Everything after the cursor, or a reset signal when the window cannot be replayed exactly.
 *
 * A reset means "re-read the snapshot": it happens when the cursor is ahead of the stream (the
 * log was cleared or rebuilt) or behind the merged rows the database kept.
 */
async function collect(
  session: StreamableSession,
  requested: number,
  replay?: (after: number) => Promise<StoredEvent[]>,
): Promise<{ events: StoredEvent[]; reset: boolean }> {
  if (requested > session.seq) return { events: [], reset: true };

  const tail = exactRowsAfter(session.id, requested);
  let events: StoredEvent[] = [];
  if (tail) {
    events = tail.rows;
  } else if (requested > 0 && requested < session.persistedSeq) {
    return { events: [], reset: true };
  } else {
    try {
      events = await persistedRows(session, requested, replay);
    } catch {
      events = [];
    }
  }

  if (session.pending.length) {
    const seen = new Set(events.map((row) => row.seq));
    for (const row of session.pending) {
      if (row.seq <= requested || seen.has(row.seq)) continue;
      events.push(row);
    }
  }
  events.sort((a, b) => a.seq - b.seq);
  return { events, reset: false };
}

/** One JSON batch for a client that cannot use SSE. */
export async function pollSession(
  req: Request,
  res: Response,
  session: StreamableSession,
  replay?: (after: number) => Promise<StoredEvent[]>,
): Promise<void> {
  sseStats.polls += 1;
  const requested = requestedSeq(req);
  const { events, reset } = await collect(session, requested, replay);
  const limited = events.length > POLL_LIMIT ? events.slice(0, POLL_LIMIT) : events;
  const payload: PollPayload = {
    events: limited,
    lastSeq: session.seq,
    persistedSeq: session.persistedSeq,
    reset,
    status: session.status ?? null,
  };
  res.setHeader("Cache-Control", "no-store");
  res.json(payload);
}

/**
 * SSE endpoint for one session (or sub-agent, context, memory, ACP, team-agent run).
 *
 * - Primes the connection so a buffering proxy starts forwarding at once.
 * - Replays everything after `after` (query or Last-Event-ID) from the exact-row cache, or from
 *   SQLite plus the RAM tail when the cursor is older than that window.
 * - Subscribes before reading so no event can slip through the gap.
 * - Sends `ready` and a visible `ping` every few seconds so a client can prove the stream is alive.
 * - If the client is behind a merged/persisted window, it receives a `reset` event and must
 *   re-fetch the snapshot, guaranteeing no gaps and no duplicates.
 */
export async function streamSession(
  req: Request,
  res: Response,
  session: StreamableSession,
  replay?: (after: number) => Promise<StoredEvent[]>,
) {
  if (wantsPolling(req)) return pollSession(req, res, session, replay);

  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-store, no-transform, must-revalidate",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
    // Ask intermediaries not to re-encode the body: a gzip filter that waits for a full block
    // delays every token, which is indistinguishable from a dead stream in the UI.
    "Content-Encoding": "identity",
  });
  // Small frames must leave immediately, even behind a Nagle-enabled proxy.
  res.socket?.setNoDelay(true);
  res.flushHeaders?.();
  res.write(`retry: ${STREAM_RETRY_MS}\n\n`);
  res.write(STREAM_PRIME);

  sseStats.active += 1;
  sseStats.total += 1;

  const requested = requestedSeq(req);
  let maxSent = requested;
  let replaying = true;
  let buffer: StoredEvent[] = [];
  let closed = false;

  const cleanup = () => {
    if (closed) return;
    closed = true;
    clearInterval(heartbeat);
    unsubscribe();
    sseStats.active = Math.max(0, sseStats.active - 1);
    sseStats.lastCloseAt = Date.now();
  };

  const close = (_reason: string) => {
    cleanup();
    try {
      res.end();
    } catch {
      // the socket is already gone
    }
  };

  const write = (row: StoredEvent) => {
    if (closed || row.seq <= maxSent) return;
    maxSent = row.seq;
    sseStats.lastWriteAt = Date.now();
    res.write(`id: ${row.seq}\ndata: ${JSON.stringify(row)}\n\n`);
    // A client that stopped reading (a hung proxy) must not buffer the process to death.
    if (res.writableLength > MAX_BUFFERED_BYTES) close("backpressure");
  };

  const unsubscribe = session.subscribe((row) => {
    if (replaying) buffer.push(row);
    else write(row);
  });

  const heartbeat = setInterval(() => {
    if (closed) return;
    res.write(`event: ping\ndata: ${JSON.stringify({ lastSeq: maxSent, at: Date.now() })}\n\n`);
  }, STREAM_HEARTBEAT_MS);
  heartbeat.unref?.();

  req.on("close", cleanup);
  res.on("close", cleanup);
  res.on("error", cleanup);

  const collected = await collect(session, requested, replay);
  if (collected.reset) {
    cleanup();
    res.write(`event: reset\ndata: ${JSON.stringify({ lastSeq: session.seq })}\n\n`);
    res.end();
    return;
  }
  for (const row of collected.events) write(row);

  replaying = false;
  for (const row of buffer) write(row);
  buffer = [];

  if (closed) return;
  res.write(
    `event: ready\ndata: ${JSON.stringify({
      lastSeq: maxSent,
      heartbeatMs: STREAM_HEARTBEAT_MS,
      retryMs: STREAM_RETRY_MS,
    })}\n\n`,
  );
}
