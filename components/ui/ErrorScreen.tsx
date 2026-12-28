"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";
import { reportError } from "@/lib/analytics";
import { buttonCls } from "./Button";

/**
 * What the person sees when a screen fails to draw. Before, a render error left a white page with nothing to
 * tap: the only way out was to kill the app. The error goes to the reports with where it came from, and the
 * two buttons get them back in: the same place again, or Home.
 */
export class ErrorScreen extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    reportError(error, `render${info.componentStack ? ` in${info.componentStack.split("\n").slice(0, 3).join(" <")}` : ""}`);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main role="alert" className="min-h-dvh bg-warmbg flex flex-col items-center justify-center gap-4 px-6 text-center pt-[var(--safe-t)] pb-[var(--safe-b)]">
        <h1 className="t-headline text-ink">Something went wrong on this screen</h1>
        <p className="t-body text-muted max-w-[300px]">Your trips are safe. Try again, or go back to Home.</p>
        <div className="w-full max-w-[300px] space-y-2">
          <button type="button" className={buttonCls({ variant: "primary", size: "lg", full: true })} onClick={() => this.setState({ failed: false })}>
            Try again
          </button>
          <button
            type="button"
            className={buttonCls({ variant: "secondary", size: "lg", full: true })}
            onClick={() => {
              // Home, drawn afresh: whatever state broke the screen is dropped
              window.location.hash = "";
              window.location.reload();
            }}
          >
            Go to Home
          </button>
        </div>
      </main>
    );
  }
}
