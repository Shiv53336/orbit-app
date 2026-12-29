import type { ReactNode } from "react";
import { CONTACT_EMAIL } from "@/lib/legal";
import { THEME_SCRIPT } from "@/lib/themeScript";

/** Plain reading layout for /privacy and /delete-account (public web pages, also inside the app). */
export function LegalPage({ title, updated, children }: { title: string; updated?: string; children: ReactNode }) {
  return (
    <main className="min-h-dvh bg-warmbg text-ink">
      <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      <div className="max-w-2xl mx-auto px-5 py-10 sm:py-14">
        <a href="/" className="inline-flex items-center gap-2 t-label font-semibold text-ink no-underline">
          <span className="inline-block w-6 h-6 rounded-full bg-navy ring-2 ring-gold-500" aria-hidden />
          Orbit
        </a>
        <h1 className="mt-6 t-hero font-extrabold tracking-tight">{title}</h1>
        {updated && <p className="mt-1 t-label text-muted">Last updated {updated}</p>}
        <div className="legal mt-8 space-y-6 t-body text-ink/90">{children}</div>
      </div>
    </main>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="t-headline text-ink">{title}</h2>
      {children}
    </section>
  );
}

/** The contact line: the Minion Labs email once it's set, else the Play listing's email. */
export function ContactEmail() {
  if (CONTACT_EMAIL) {
    return (
      <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold underline underline-offset-2">
        {CONTACT_EMAIL}
      </a>
    );
  }
  return <span className="font-semibold">the developer email on Orbit&apos;s Google Play page</span>;
}
