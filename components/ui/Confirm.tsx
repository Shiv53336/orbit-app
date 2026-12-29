"use client";

import { useId, useSyncExternalStore } from "react";
import { CenterModal } from "./Sheet";

interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel: string;
  danger: boolean;
  resolve: (ok: boolean) => void;
}

let pending: ConfirmRequest | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** In-app confirm dialog (window.confirm is blocked in some webviews/frames). */
export function confirmAction(opts: { title: string; message: string; confirmLabel?: string; danger?: boolean }): Promise<boolean> {
  pending?.resolve(false);
  return new Promise((resolve) => {
    pending = { confirmLabel: "Confirm", danger: false, ...opts, resolve };
    emit();
  });
}

function settle(ok: boolean) {
  const p = pending;
  pending = null;
  emit();
  p?.resolve(ok);
}

export function ConfirmHost() {
  const req = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    () => pending,
    () => null,
  );
  const id = useId();
  return (
    <CenterModal open={!!req} onClose={() => settle(false)} alert labelledBy={`${id}-title`} describedBy={`${id}-why`}>
      {req && (
        <>
          {/* Large text: the words scroll, the buttons stay in reach */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 pt-5 pb-1 space-y-1.5">
            <h3 id={`${id}-title`} className="t-title text-ink [overflow-wrap:anywhere]">
              {req.title}
            </h3>
            <p id={`${id}-why`} className="t-body text-muted [overflow-wrap:anywhere]">
              {req.message}
            </p>
          </div>
          <div className="pp-acts pp-acts-ask shrink-0 p-5 pt-3">
            {/* Where something would be lost, Enter and the first double tap keep it */}
            <button type="button" autoFocus={req.danger} onClick={() => settle(false)} className="pp-btn pp-btn-line">
              Cancel
            </button>
            <button type="button" autoFocus={!req.danger} onClick={() => settle(true)} className={`pp-btn ${req.danger ? "pp-btn-red" : "pp-btn-navy"}`}>
              {req.confirmLabel}
            </button>
          </div>
        </>
      )}
    </CenterModal>
  );
}
