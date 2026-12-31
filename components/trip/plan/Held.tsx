import type { ReactNode } from "react";

/** A distance that is still on its way (`wait`): its place is kept, so nothing moves when it arrives (lib/dayNumbers.ts heldKm) */
export function Held({ wait, children }: { wait: boolean; children: ReactNode }) {
  return wait ? (
    <span className="invisible" aria-hidden>
      {children}
    </span>
  ) : (
    <>{children}</>
  );
}
