import { useEffect, useState } from "react";
import { ShieldAlert, X } from "lucide-react";
import type { PermissionDecision, PermissionRequest } from "../lib/types.ts";

interface Props {
  request: PermissionRequest;
  busy?: boolean;
  onDecide: (decision: PermissionDecision) => void;
}

function clock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/**
 * The approval card for a tool the active permission mode gates. It sits above the composer so the
 * question is always in view, and it disappears the moment the run is answered or times out.
 */
export function PermissionRequestCard({ request, busy, onDecide }: Props) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [request.requestId]);

  const remaining = request.expiresAt - now;

  return (
    <div className="permission-card" role="alertdialog" aria-label={`Approve ${request.tool}`}>
      <div className="permission-card-head">
        <span className="permission-card-icon" aria-hidden="true">
          <ShieldAlert size={16} />
        </span>
        <div className="permission-card-text">
          <div className="permission-card-title">
            Approve <code>{request.tool}</code>?
          </div>
          <div className="permission-card-reason">{request.reason}</div>
        </div>
        <span className="permission-card-timer" title="Answer before this runs out">
          {clock(remaining)}
        </span>
      </div>

      <div className="permission-card-target" title={request.target}>
        {request.target}
      </div>

      <div className="permission-card-actions">
        <button type="button" className="btn primary" disabled={busy} onClick={() => onDecide("once")}>
          Approve once
        </button>
        <button type="button" className="btn" disabled={busy} onClick={() => onDecide("session")}>
          Approve and don&apos;t ask again
        </button>
        <button type="button" className="btn" disabled={busy} onClick={() => onDecide("always")}>
          Approve for all sessions
        </button>
        <button type="button" className="btn ghost danger" disabled={busy} onClick={() => onDecide("cancel")}>
          <X size={14} /> Cancel
        </button>
      </div>
    </div>
  );
}
