import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  CircleAlert,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { AppSelect } from "./AppSelect.tsx";
import { api } from "../lib/api.ts";
import { connectGlobal } from "../lib/ws.ts";
import type { SelfHealCheck, SelfHealSeverity, SelfHealStatus } from "../lib/types.ts";

const INTERVALS = [
  { value: "0", label: "Off" },
  { value: "5", label: "Every 5 minutes" },
  { value: "10", label: "Every 10 minutes" },
  { value: "30", label: "Every 30 minutes" },
  { value: "60", label: "Every hour" },
];

function severityLabel(severity: SelfHealSeverity): string {
  if (severity === "repaired") return "Repaired";
  if (severity === "warn") return "Warning";
  if (severity === "error") return "Needs attention";
  return "OK";
}

function SeverityIcon({ severity }: { severity: SelfHealSeverity }) {
  if (severity === "repaired") return <Wrench size={16} className="selfheal-icon repaired" aria-hidden="true" />;
  if (severity === "warn") return <AlertTriangle size={16} className="selfheal-icon warn" aria-hidden="true" />;
  if (severity === "error") return <CircleAlert size={16} className="selfheal-icon error" aria-hidden="true" />;
  return <CheckCircle2 size={16} className="selfheal-icon ok" aria-hidden="true" />;
}

function relativeTime(at: number | null): string {
  if (!at) return "never";
  const seconds = Math.max(1, Math.round((Date.now() - at) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

/** "in 9m" for a future timestamp; `relativeTime` would answer "1s ago" for it. */
function timeUntil(at: number | null): string {
  if (!at) return "—";
  const seconds = Math.max(0, Math.round((at - Date.now()) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.round(hours / 24)}d`;
}

function bytes(value: number | null | undefined): string {
  if (value == null) return "—";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let size = value;
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024;
    unit += 1;
  }
  return `${size >= 10 || unit === 0 ? Math.round(size) : size.toFixed(1)} ${units[unit]}`;
}

function duration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m`;
}

function CheckRow({ check }: { check: SelfHealCheck }) {
  return (
    <div className="selfheal-row">
      <SeverityIcon severity={check.severity} />
      <div className="selfheal-row-main">
        <div className="selfheal-row-title">
          <span>{check.title}</span>
          <span className={`selfheal-pill ${check.severity}`}>{severityLabel(check.severity)}</span>
        </div>
        <p>{check.detail}</p>
        {check.action && <p className="selfheal-action">{check.action}</p>}
      </div>
      <span className="selfheal-row-time">{check.durationMs < 1 ? "<1 ms" : `${Math.round(check.durationMs)} ms`}</span>
    </div>
  );
}

/**
 * Settings → Health: what the self-heal scan found, what it repaired on its own, and the runtime
 * facts that explain environment problems (platform, port, streaming transport, proxy).
 */
export function SelfHealSettings() {
  const [status, setStatus] = useState<SelfHealStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [interval, setIntervalValue] = useState("10");

  const load = useCallback(async () => {
    try {
      const next = await api.selfheal();
      setStatus(next);
      setIntervalValue(String(next.intervalMinutes));
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
    // A periodic scan publishes its result, so the panel never shows stale checks.
    return connectGlobal((event) => {
      if (event.type === "selfheal") void load();
    });
  }, [load]);

  const runNow = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      setStatus(await api.runSelfHeal());
      setNotice("Scan finished.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const saveInterval = async (value: string) => {
    setIntervalValue(value);
    setError(null);
    try {
      await api.saveSettings({ selfheal_interval_minutes: Number(value) });
      await load();
      setNotice(Number(value) === 0 ? "Automatic scans are off." : "Scan cadence saved.");
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const report = status?.report ?? null;
  const counts = report?.counts ?? { ok: 0, repaired: 0, warn: 0, error: 0 };
  const environment = report?.environment ?? null;

  return (
    <>
      <div className="page-section-head">
        <div>
          <h2>Health</h2>
          <p>
            Mythopus checks this machine and its own data on every start and every few minutes, and repairs what it can
            on its own.
          </p>
        </div>
        <div className="page-actions">
          <button className="btn" onClick={() => void runNow()} disabled={busy}>
            {busy ? <Loader2 size={15} className="spin" /> : <RefreshCw size={15} />}
            {busy ? "Checking…" : "Run check now"}
          </button>
        </div>
      </div>

      {error && <div className="error-box">{error}</div>}
      {notice && <div className="settings-note">{notice}</div>}

      <div className="stat-strip">
        <div className="stat">
          <span>Healthy checks</span>
          <strong>{counts.ok}</strong>
        </div>
        <div className="stat">
          <span>Repaired</span>
          <strong>{counts.repaired}</strong>
        </div>
        <div className="stat">
          <span>Warnings</span>
          <strong>{counts.warn}</strong>
        </div>
        <div className="stat">
          <span>Needs attention</span>
          <strong>{counts.error}</strong>
        </div>
      </div>
      <p className="selfheal-scan-meta">
        Last scan {relativeTime(report?.at ?? null)}
        {report ? ` · ${report.mode} · ${report.durationMs} ms` : ""}
        {status?.nextRunAt ? ` · next scan in ${timeUntil(status.nextRunAt)}` : ""}
      </p>

      <section className="settings-card">
        <div className="settings-card-head">
          <div>
            <h3>Automatic checks</h3>
            <p>
              Each scan repairs missing folders, corrupt store files, dangling file references, stale staging folders
              and runs left behind by a crash. A scheduled scan waits while a chat is working, so it never competes
              with a live answer. Turn it off to scan only on start.
            </p>
          </div>
        </div>
        <div className="settings-card-body">
          <div className="field">
            <label htmlFor="selfheal-interval">Scan cadence</label>
            <AppSelect
              id="selfheal-interval"
              value={interval}
              options={INTERVALS}
              onChange={(value) => void saveInterval(value)}
              disabled={busy}
              ariaLabel="Scan cadence"
            />
            <p className="hint">
              The report is written to <code>logs/selfheal.json</code> inside the data directory.
            </p>
          </div>
          <div className="selfheal-default">
            <ShieldCheck size={16} aria-hidden="true" />
            <span>
              Tool permissions, API keys, chats and files are never touched by a repair. Problems it cannot fix are
              reported with an action instead of being hidden.
            </span>
          </div>
        </div>
      </section>

      <section className="settings-card">
        <div className="settings-card-head">
          <div>
            <h3>Environment</h3>
            <p>What the last scan found on this machine.</p>
          </div>
        </div>
        <div className="settings-card-body">
          {!environment ? (
            <div className="empty-state compact">
              <p>{status?.running ? "The first scan is running…" : "No scan yet. Run one now."}</p>
            </div>
          ) : (
            <dl className="settings-meta">
              <div>
                <dt>Platform</dt>
                <dd>
                  {environment.platform} {environment.arch} · {environment.release}
                </dd>
              </div>
              <div>
                <dt>Node / SQLite</dt>
                <dd>
                  {environment.node}
                  {environment.nodeSupported ? "" : " (too old)"}
                  {environment.sqlite ? ` · SQLite ${environment.sqlite} (${environment.driver ?? "?"})` : ""}
                </dd>
              </div>
              <div>
                <dt>Listening</dt>
                <dd>
                  {environment.host ?? "0.0.0.0"}:{environment.port ?? "—"} · pid {environment.pid}
                </dd>
              </div>
              <div>
                <dt>Streaming</dt>
                <dd>SSE with polling fallback · 10s heartbeat (switches automatically behind buffering proxies)</dd>
              </div>
              <div>
                <dt>Data directory</dt>
                <dd>{environment.datadir}</dd>
              </div>
              <div>
                <dt>Resources</dt>
                <dd>
                  {environment.cpus} CPU · {bytes(environment.memoryFreeBytes)} free of {bytes(environment.memoryTotalBytes)}{" "}
                  · {bytes(environment.diskFreeBytes)} disk free
                </dd>
              </div>
              <div>
                <dt>Environment</dt>
                <dd>
                  {environment.container ? "container" : "native"} · up {duration(environment.uptimeSeconds)}
                  {environment.proxy ? ` · proxy ${environment.proxy}` : ""}
                  {environment.uiBundle ? " · UI build present" : " · no UI build (use the Vite dev server)"}
                </dd>
              </div>
            </dl>
          )}
        </div>
      </section>

      <section className="settings-card">
        <div className="settings-card-head">
          <div>
            <h3>Checks</h3>
            <p>Every scan walks this list in order and records what it changed.</p>
          </div>
          {report && (
            <span className="selfheal-count">
              {report.checks.length} check{report.checks.length === 1 ? "" : "s"}
            </span>
          )}
        </div>
        <div className="settings-card-body selfheal-list">
          {!report ? (
            <div className="empty-state compact">
              <p>No scan yet.</p>
            </div>
          ) : (
            report.checks.map((check) => <CheckRow key={check.id} check={check} />)
          )}
        </div>
      </section>
    </>
  );
}
