import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { ReactNode } from "react";
import { AlertTriangle, Info, X } from "lucide-react";

export interface ConfirmOptions {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

type ConfirmHandler = (options: ConfirmOptions) => Promise<boolean>;

let handler: ConfirmHandler | null = null;

/** Open the application confirm dialog. Resolves false when it is unavailable. */
export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  return handler ? handler(options) : Promise.resolve(false);
}

interface PendingConfirm {
  options: ConfirmOptions;
  resolve: (value: boolean) => void;
}

/** Mounted once in the app shell; owns the single visible confirmation. */
export function ConfirmHost() {
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const pendingRef = useRef<PendingConfirm | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    handler = (options) =>
      new Promise<boolean>((resolve) => {
        pendingRef.current?.resolve(false);
        const next = { options, resolve };
        pendingRef.current = next;
        setPending(next);
      });
    return () => {
      handler = null;
      pendingRef.current = null;
    };
  }, []);

  const finish = useCallback((value: boolean) => {
    const current = pendingRef.current;
    if (!current) return;
    pendingRef.current = null;
    current.resolve(value);
    setPending(null);
  }, []);

  useEffect(() => {
    if (!pending) return;
    restoreFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const timer = window.setTimeout(() => cancelRef.current?.focus(), 0);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        finish(false);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("keydown", onKey);
      restoreFocus.current?.focus?.();
    };
  }, [pending, finish]);

  if (!pending) return null;
  const { options } = pending;
  const danger = Boolean(options.danger);

  return (
    <div
      className="confirm-overlay app-confirm-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) finish(false);
      }}
    >
      <div
        className="confirm-dialog app-confirm"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
      >
        <div className="app-confirm-head">
          <span className={`app-confirm-mark${danger ? " danger" : ""}`} aria-hidden="true">
            {danger ? <AlertTriangle size={16} /> : <Info size={16} />}
          </span>
          <div className="confirm-title" id={titleId}>
            {options.title}
          </div>
          <button className="icon-btn" onClick={() => finish(false)} title="Close" aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="confirm-text" id={descriptionId}>
          {options.message}
        </div>
        <div className="confirm-actions">
          <button ref={cancelRef} className="btn" onClick={() => finish(false)}>
            {options.cancelLabel ?? "Cancel"}
          </button>
          <button className={`btn ${danger ? "danger" : "primary"}`} onClick={() => finish(true)}>
            {options.confirmLabel ?? "Confirm"}
          </button>
        </div>
      </div>
    </div>
  );
}
