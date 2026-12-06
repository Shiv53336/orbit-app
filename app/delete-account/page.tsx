import type { Metadata } from "next";
import { ContactEmail, LegalPage, Section } from "@/components/legal/LegalPage";
import { DeleteOnWeb } from "@/components/legal/DeleteOnWeb";
import { PRIVACY_URL, PUBLISHER } from "@/lib/legal";

export const metadata: Metadata = { title: "Delete your Orbit account", robots: { index: true } };

export default function DeleteAccountPage() {
  return (
    <LegalPage title="Delete your Orbit account">
      <p>
        You can delete your Orbit account (by {PUBLISHER}) and its data at any time, from the app or from this page.
      </p>

      <Section title="In the app">
        <p>
          Open Orbit, tap your profile, then <b>Delete account</b>. Type DELETE to confirm.
        </p>
      </Section>

      <Section title="On this page">
        <p>Sign in with the same Google account you use in Orbit, then confirm.</p>
        <DeleteOnWeb />
      </Section>

      <Section title="What gets deleted">
        <ul className="list-disc pl-5 space-y-1.5">
          <li>Your profile (name, email, UPI ID) and your Google sign-in for Orbit.</li>
          <li>Orbits where you&apos;re the only member, with their photos, expenses, documents and receipts.</li>
          <li>Your private vault files and any pending requests to join an orbit.</li>
        </ul>
      </Section>

      <Section title="What stays">
        <p>
          In orbits shared with other people, what you added (photos, expenses, plans) stays for them under your name, so their records still add
          up. Your UPI ID is removed from those orbits. Deleted data may stay in Google&apos;s backups for a short time.
        </p>
      </Section>

      <Section title="Can't sign in?">
        <p>
          Email <ContactEmail /> from the address you used with Orbit and ask us to delete your account. More details are in the{" "}
          <a href={PRIVACY_URL} className="font-semibold underline underline-offset-2">
            privacy policy
          </a>
          .
        </p>
      </Section>
    </LegalPage>
  );
}
