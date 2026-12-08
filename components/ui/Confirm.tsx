"use client";

import { useSyncExternalStore } from "react";
import { Button } from "./Button";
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
  return (
    <CenterModal open={!!req} onClose={() => settle(false)}>
      {req && (
        <div className="p-5 space-y-4">
          <div className="space-y-1.5">
            <h3 className="t-title text-ink">{req.title}</h3>
            <p className="t-body text-muted">{req.message}</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" size="lg" onClick={() => settle(false)}>
              Cancel
            </Button>
            <Button variant={req.danger ? "danger" : "primary"} size="lg" autoFocus onClick={() => settle(true)}>
              {req.confirmLabel}
            </Button>
          </div>
        </div>
      )}
    </CenterModal>
  );
}
