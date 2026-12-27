import type { Metadata } from "next";
import { ContactEmail, LegalPage, Section } from "@/components/legal/LegalPage";
import { emailLinkEnabled } from "@/lib/authEmail";
import { DELETE_ACCOUNT_URL, POLICY_DATE, PRIVACY_URL, PUBLISHER } from "@/lib/legal";
import { PEOPLE_LIMIT } from "@/lib/plans";

export const metadata: Metadata = { title: "Terms of use · Orbit", robots: { index: true } };

export default function TermsPage() {
  return (
    <LegalPage title="Terms of use" updated={POLICY_DATE}>
      <p>
        Orbit is a trip-planning app made by {PUBLISHER} (&quot;we&quot;). These terms are the rules for using it. By signing in to Orbit you agree to
        them and to our{" "}
        <a href={PRIVACY_URL} className="font-semibold underline underline-offset-2">
          privacy policy
        </a>
        . If you don&apos;t agree, please don&apos;t use Orbit.
      </p>

      <Section title="Who can use Orbit">
        <p>Orbit is for people aged 18 and over. You need {emailLinkEnabled() ? "a Google account or an email address" : "a Google account"} to sign in, and you are responsible for what happens under your account.</p>
      </Section>

      <Section title="Your content">
        <p>
          What you add to a trip (plans, photos, files, expenses, notes) stays yours. You give us permission to store it and show it to the members of
          that trip, which is how Orbit works. Only add content you have the right to share, and only invite people you trust: everyone on a trip
          can see what is shared in it.
        </p>
      </Section>

      <Section title="What is not allowed">
        <p>Do not use Orbit to add, share or do any of the following:</p>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>Anything that sexualises or endangers children. We remove it, close the account and report it to the authorities.</li>
          <li>Nudity or sexually explicit content.</li>
          <li>Hate, harassment, bullying or threats against a person or a group.</li>
          <li>Violence, or content that promotes dangerous or illegal acts.</li>
          <li>Someone else&apos;s private information or documents without their permission.</li>
          <li>Spam, scams, or pretending to be someone else.</li>
          <li>Anything that breaks the law or other people&apos;s rights, including copyright.</li>
          <li>Attempts to break into Orbit, overload it, or get at other people&apos;s trips.</li>
        </ul>
      </Section>

      <Section title="Reporting and hiding">
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <b>Report:</b> you can report a photo, a document, a member or a whole trip from inside the app. The other person isn&apos;t told who
            reported them.
          </li>
          <li>
            <b>Hide:</b> you can hide a member&apos;s photos and files from yourself (Trip settings, then the member&apos;s options).
          </li>
          <li>
            <b>Remove:</b> a trip&apos;s admin can remove a member from the trip, and anyone can leave a trip.
          </li>
        </ul>
        <p>
          We review reports, usually within two working days. We may remove content, remove someone from a trip, or suspend or close an account that
          breaks these terms. For anything urgent, email <ContactEmail />.
        </p>
      </Section>

      <Section title="AI features">
        <p>
          Orbit can read a plan you upload using AI and turn it into days and stops. AI can get things wrong or invent details. Always check the
          result before you rely on it, especially timings, bookings and closing times. You can report a wrong or harmful AI result from the review
          screen.
        </p>
      </Section>

      <Section title="Free and paid plans">
        <ul className="list-disc pl-5 space-y-1.5">
          <li>Creating and joining trips is free. A free trip can share up to 30 photos online, in a group of up to {PEOPLE_LIMIT.normal} people.</li>
          <li>
            A Trip Pass is bought once for one trip and covers everyone on it: the paid features and up to 200 photos. A Big Group Pass does the same
            for a group of up to {PEOPLE_LIMIT.big} people. Orbit Pro, monthly or yearly, gives the trips you create the paid features while your subscription is
            active, with up to 1,500 photos online across them.
          </li>
          <li>
            In a bigger group than the plan covers, people can still join and use the trip. New photos wait on the phone that took them until the trip
            is upgraded.
          </li>
          <li>
            Travel agencies: the first client trip is free. Each client trip after that needs a Big Group Pass.
          </li>
          <li>Trips created before these terms keep what they were promised, without these limits.</li>
          <li>
            Purchases are made through Google Play and follow Google Play&apos;s terms, including its refund policy. Subscriptions renew
            automatically until you cancel them in Google Play. A free trial, where offered, turns into a paid subscription unless you cancel before
            it ends.
          </li>
          <li>Prices are shown in the app before you buy and can change for future purchases.</li>
        </ul>
      </Section>

      <Section title="How long photos stay online">
        <p>
          Shared photos stay online for 90 days after a free trip ends, and for 6 months after a trip with a Trip Pass or Big Group Pass ends. With
          Orbit Pro they stay while you subscribe and for 90 days after. The date is set when the first photo is shared, so changing the trip&apos;s
          dates later doesn&apos;t move it. The album shows the date, and we send reminders before it. After it, the online copies are removed for
          good. Photos already saved on a phone are not touched. Download the ones you want to keep.
        </p>
      </Section>

      <Section title="Travel agencies">
        <p>
          If you run trips for clients, you are responsible for the details you add about them and for having their permission. Record only that a
          photo ID was received. Don&apos;t type ID numbers into Orbit. Payments in the Manage tab are a record only: Orbit doesn&apos;t collect or hold them.
        </p>
      </Section>

      <Section title="Maps, timings and money">
        <ul className="list-disc pl-5 space-y-1.5">
          <li>Routes, distances, drive times and closing times in Orbit are estimates. Check them with the place itself before you travel.</li>
          <li>
            Orbit keeps track of who paid and who owes. It does not move money. UPI links open your own payment app, and any payment is between you
            and the other person.
          </li>
          <li>Keep your own copies of important tickets and documents. Don&apos;t rely on Orbit as your only copy.</li>
        </ul>
      </Section>

      <Section title="Ending your use">
        <p>
          You can stop using Orbit at any time and delete your account in the app or at{" "}
          <a href={DELETE_ACCOUNT_URL} className="font-semibold underline underline-offset-2">
            {DELETE_ACCOUNT_URL.replace("https://", "")}
          </a>
          . We may suspend or close accounts that break these terms.
        </p>
      </Section>

      <Section title="Our responsibility">
        <p>
          We work to keep Orbit running and your data safe, but Orbit is provided as it is, without guarantees. As far as the law allows, we are not
          responsible for losses that come from using Orbit, such as a missed booking, a wrong timing or a problem between trip members. Nothing in
          these terms takes away rights the law gives you as a consumer.
        </p>
      </Section>

      <Section title="Changes, law and contact">
        <p>
          We may update these terms as Orbit changes. If a change matters, we will tell you in the app. These terms are governed by the laws of
          India. Questions: <ContactEmail />.
        </p>
      </Section>
    </LegalPage>
  );
}
