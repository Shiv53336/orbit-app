import type { Metadata } from "next";
import { ContactEmail, LegalPage, Section } from "@/components/legal/LegalPage";
import { emailLinkEnabled } from "@/lib/authEmail";
import { mapServices } from "@/lib/mapServices";
import { DELETE_ACCOUNT_URL, POLICY_DATE, PUBLISHER } from "@/lib/legal";

export const metadata: Metadata = { title: "Privacy policy · Orbit", robots: { index: true } };

export default function PrivacyPage() {
  // Signing in with a link by email is described only once it is switched on (docs/EMAIL_SIGN_IN.md)
  const emailLink = emailLinkEnabled();
  return (
    <LegalPage title="Privacy policy" updated={POLICY_DATE}>
      <p>
        Orbit is a trip-planning app made by {PUBLISHER} (&quot;we&quot;). This policy explains what Orbit collects, why, who can see it, and how
        to delete it. Orbit has no ads, and we don&apos;t sell your data.
      </p>

      <Section title="What Orbit collects">
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <b>Your Google account basics</b> when you sign in: your name, email address and an account ID from Google. We never see your Google
            password.
          </li>
          {emailLink && (
            <li>
              <b>Your email address</b>, if you sign in with a link sent to your email instead of Google. We store the address you type with your
              account, and Google Firebase sends the email with the link. There is no password. The address is also kept in your browser or
              the app while you wait for the link, so you don&apos;t have to type it twice.
            </li>
          )}
          <li>
            <b>Your profile</b>: the display name you choose and, if you add it, your UPI ID so trip members can pay you back.
          </li>
          <li>
            <b>What you add to a trip</b>: itinerary, places, meeting points, dates, GPS tracks you choose to add from a file, expenses and payments, bookings, checklists, documents and receipts in the vault,
            and photos.
          </li>
          <li>
            <b>Photo details</b>: the time a photo was taken and, if your camera saved it, its location. Orbit uses these to put photos on the right
            day and stop. Photos are shared as you took them, so anyone on the trip who downloads an original also gets these details and any others
            your camera saved in the file.
          </li>
          <li>
            <b>Trips run by a travel agency</b>: the agency can add its clients&apos; names, mobile numbers, food needs, an emergency contact, what
            each client is to pay and has paid (the amount, the date, how it was paid, and a reference or note the agency types) and whether a photo
            ID was received (not the ID itself). The agency can also add its own payment details (a UPI ID, a payment link, bank details) to show its
            clients. Orbit only keeps the record: the money goes from the client to the agency and never through Orbit.
          </li>
          <li>
            <b>Forms you sign on an agency trip</b>: an agency can ask its travellers to fill in and sign its own form before a trip. Orbit keeps
            the words you signed, your answers (these can include health details, medicines you take and an emergency contact&apos;s name and
            number), your signature (the lines you drew with your finger, or the name you typed), and the date and time. If someone fills the form
            in for you on their phone, the form says who did. The agency can also keep its roll calls (who was counted as present, where and when)
            and a log of incidents on the trip, which can name travellers.
          </li>
          <li>
            <b>Files you import with AI</b>: when you use AI import, the PDF, image or text you choose is sent for reading. We count how many imports
            you make each day to keep the feature fair.
          </li>
          <li>
            <b>Reports and hidden members</b>: if you report a photo, file, member, trip or AI result, we keep your report (what you reported, the
            reason and any note). If you hide a member&apos;s photos and files, we keep that choice with your profile.
          </li>
          <li>
            <b>Purchases</b>: if you buy a Trip Pass, a Big Group Pass or Orbit Pro, Google Play handles the payment. We receive a purchase token, the product and
            its status (active, renewed, cancelled or refunded) to unlock your trips. We never see your card or bank details.
          </li>
          <li>
            <b>App usage and crash reports (Android app)</b>: which features are used (for example that a trip was created, a video made or the
            upgrade screen shown), your device model, Android version and app version, and crash details. These are collected by Google Firebase
            Analytics and Crashlytics with an app instance ID, not your name, email or trip contents. Orbit doesn&apos;t collect the advertising ID.
          </li>
        </ul>
        <p>
          Orbit does not use your phone&apos;s contacts, microphone or camera roll beyond the photos and files you pick. It uses your
          phone&apos;s location only as described next.
        </p>
      </Section>

      <Section title="Your phone&apos;s location">
        <p>
          Orbit uses your phone&apos;s location only if you turn it on, and only while Orbit is open on your screen. It is never read in the
          background, when Orbit is closed or when your screen is off. Orbit works without it.
        </p>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <b>Where you are, on your own phone</b>: to show your position on the map and how far you are from a stop or the meeting point. This
            is worked out on your phone. It is not sent to us or to anyone else.
          </li>
          <li>
            <b>Sharing with your tour leader</b>: on a trip you can choose to share your position, so the leader can see who has reached the
            meeting point and who is on the way. It is off until you turn it on in that trip, and before your phone asks for permission Orbit
            tells you what is shared and with whom. Only the people who run that trip (its organiser and tour leaders) can see it. Other
            travellers cannot.
          </li>
          <li>
            <b>A leader&apos;s position</b>: someone who runs a trip can choose to show their own position, or the bus&apos;s, to everyone on
            that trip.
          </li>
          <li>
            <b>What is stored when you share</b>: only your latest position, how accurate it is and the time, on Google Firebase. Each new
            position replaces the one before, so there is no record of where you have been.
          </li>
          <li>
            <b>How long it is kept</b>: unlike the rest of a trip, a shared position is not kept. It is deleted when you stop sharing, when
            your leader ends the day or when you leave the trip. Sharing stops by itself at midnight and when the trip ends. If a position is left behind, for example
            because your phone had no signal, nobody can read it after midnight and it is erased from our servers, usually within a day.
          </li>
          <li>
            <b>How to turn it off</b>: tap <b>Stop</b> on the &quot;Sharing your location&quot; bar in the trip, at any time. You can also take
            away Orbit&apos;s location permission in your phone&apos;s settings.
          </li>
          <li>
            <b>Never for advertising</b>: your location is never used for ads, never sold, and never given to anyone other than the people above
            and Google Firebase, which stores it for us.
          </li>
        </ul>
      </Section>

      <Section title="How it is used">
        <p>
          Only to run Orbit: to sign you in, sync your trips between your devices and your trip members, show maps and routes, split expenses, and
          read itineraries you import, and to unlock what you paid for. Usage and crash reports help us fix problems and see which features
          people use. Orbit also keeps a copy on your phone so trips work offline.
        </p>
      </Section>

      <Section title="Who can see it">
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <b>Your trip members.</b> Everyone on a trip sees what is shared in it, along with your display name and UPI ID. Private vault files
            are visible only to you.
          </li>
          <li>
            <b>People with an invite link or code.</b> Before joining, they see the trip&apos;s name, dates, the names of its places and the first
            names of who is going. Not the plan&apos;s times, expenses, tickets or photos.
          </li>
          <li>
            <b>People with a view-only link.</b> A trip&apos;s organiser can turn on a link that shows the plan to anyone who has it, without
            signing in: the trip&apos;s name and dates, each day&apos;s stops, times and night stays, and who shared it (the agency&apos;s name and
            logo, or the organiser&apos;s first name). Not who is going, phone numbers, notes, payments, photos or tickets. The organiser can turn
            the link off at any time, and it stops working at once.
          </li>
          <li>
            <b>On an agency trip</b>, the client details and payments above are visible to the agency and its tour leaders, not to other travellers.
            You see your own payments and the agency&apos;s payment details. Your rating is visible to you and to them.
          </li>
          <li>
            <b>Health answers and signatures.</b> A form you signed on an agency trip can be read only by you, by the person who filled it in for
            you if someone did, and by the agency and that trip&apos;s tour leaders. Other travellers can&apos;t read it, and it is never part of a
            view-only link. Roll calls and the incident log can be read only by the agency and the tour leaders. The agency can save all of these
            from the app as one file; what it does with that file is the agency&apos;s responsibility.
          </li>
          <li>
            <b>Service providers</b> that run parts of Orbit for us:
            <ul className="list-[circle] pl-5 mt-1 space-y-1">
              <li>Google Firebase (sign-in{emailLink ? " and the sign-in emails" : ""}, database, file storage, server functions, Analytics and Crashlytics).</li>
              <li>Google Play, which handles payments for the passes and Orbit Pro.</li>
              <li>
                Google Gemini API, which reads files you send to AI import and, on trips with the paid features, suggests what to change when your group
                is running late. For that it gets the day&apos;s stops with their times and closing times, how late you are, where you stay that night
                and when the next day starts. Not your name or account.
              </li>
              {mapServices().map((line) => (
                <li key={line}>{line}</li>
              ))}
              <li>
                Wikipedia (Wikimedia Foundation) for well-known places to see and where they are. To find them, Orbit sends the name you type for a new trip or a place,
                or where that place is on the map, from your phone. Nothing else about you or your trip is sent. The pictures of places are Orbit&apos;s own drawings.
              </li>
            </ul>
          </li>
          <li>
            <b>The law.</b> We may share data if a valid legal request requires it.
          </li>
        </ul>
      </Section>

      <Section title="How long we keep it">
        <p>
          Your data stays until you delete it, except shared photos: their online copies are removed 90 days after a free trip ends, 6 months after
          a trip with a pass ends, or 90 days after Orbit Pro stops. The album shows the date and we remind you first. Deleting a trip removes it for everyone in it. Deleting your account removes your profile, private
          files and the trips only you are in. In trips shared with others, what you added stays for them under your name, without your UPI ID.
          Deleted data leaves our live systems right away and may stay in Google&apos;s backups for a short time.
        </p>
        <p>
          A form you signed on an agency trip is not changed afterwards: if you sign again, the earlier copy is kept beside the new one. Signed
          forms, roll calls and the incident log are deleted when the agency deletes the trip. Deleting your account deletes the forms you signed.
          A form you filled in for someone else, and roll calls or incident entries that name you, stay with the agency&apos;s trip.
        </p>
      </Section>

      <Section title="Delete your account">
        <p>
          In the app: <b>Profile → Delete account</b>. Without the app:{" "}
          <a href={DELETE_ACCOUNT_URL} className="font-semibold underline underline-offset-2">
            {DELETE_ACCOUNT_URL.replace(/^https:\/\//, "")}
          </a>
          .
        </p>
      </Section>

      <Section title="Security">
        <p>
          Data travels over encrypted connections. Server rules check that only members of a trip can read or change it, and only you can open your
          private files.
        </p>
      </Section>

      <Section title="Children">
        <p>Orbit is for adults aged 18 and over. It is not meant for children, and we don&apos;t knowingly collect their data.</p>
      </Section>

      <Section title="Changes and contact">
        <p>
          If this policy changes, we&apos;ll update the date at the top. For questions or requests, email <ContactEmail />.
        </p>
      </Section>
    </LegalPage>
  );
}
