/**
 * Port hygiene for environments where a previous process survived.
 *
 * A crashed terminal, a closed Cloud Shell tab or a killed IDE task can leave the old server alive
 * holding port 1000, so the next start dies with EADDRINUSE and the browser shows a dead UI. Before
 * listening, this checks whether the port is held by *this* installation (same data directory) and,
 * if so, stops it. Anything else is reported and left alone.
 */
import { datadir } from "../datadir/index.ts";
import { listenerPids, terminate } from "../daemon/proc.ts";
import { sleep } from "../util/async.ts";
import { createLogger } from "../util/logger.ts";

const log = createLogger("selfheal");

export interface PortReclaimResult {
  /** The port is free (or was freed) and the server may listen. */
  ok: boolean;
  reclaimed: boolean;
  message: string;
}

interface HealthAnswer {
  app?: string;
  datadir?: string;
  profile?: { id?: string };
  pid?: number;
}

async function probe(port: number, timeoutMs = 1500): Promise<{ response: Response; body: HealthAnswer | null } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  timer.unref?.();
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: controller.signal });
    let body: HealthAnswer | null = null;
    try {
      body = (await response.json()) as HealthAnswer;
    } catch {
      body = null;
    }
    return { response, body };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Stop a stale server of this installation so the new process can own the port. */
export async function reclaimOwnPort(port: number): Promise<PortReclaimResult> {
  const answer = await probe(port);
  if (!answer) return { ok: true, reclaimed: false, message: `port ${port} is free` };

  const body = answer.body;
  const isMythopus = body?.app === "mythopus" || answer.response.headers.get("x-powered-by") === undefined;
  if (!body || !isMythopus) {
    return {
      ok: false,
      reclaimed: false,
      message: `port ${port} is used by another program (${answer.response.status}).`,
    };
  }
  if (body.datadir && body.datadir !== datadir.path) {
    return {
      ok: false,
      reclaimed: false,
      message:
        `port ${port} is used by another Mythopus instance with data in ${body.datadir}. ` +
        "Stop it first, or start this one with a different PORT.",
    };
  }

  const pids = listenerPids(port).filter((pid) => pid !== process.pid);
  if (!pids.length) {
    return {
      ok: false,
      reclaimed: false,
      message: `port ${port} is used by a Mythopus server this process cannot identify; stop it manually.`,
    };
  }
  log.warn(`port ${port} is held by a previous Mythopus server (pid ${pids.join(", ")}); stopping it`);
  for (const pid of pids) await terminate(pid, 6000).catch(() => false);

  // Give the socket a moment to be released, then confirm the port answers nothing.
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const again = await probe(port, 700);
    if (!again) {
      log.info(`port ${port} was reclaimed from the previous server`);
      return { ok: true, reclaimed: true, message: `stopped a previous Mythopus server on port ${port}` };
    }
    await sleep(250);
  }
  return { ok: false, reclaimed: false, message: `port ${port} is still held after stopping the previous server.` };
}
