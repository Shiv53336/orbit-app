# Sign-in without a Google account: "Email me a sign-in link"

Travellers abroad and older travellers often have no Google account on the phone they hold. They can now type an
email address, get a link by email, open it and be signed in. No password. Google sign-in is unchanged and stays first.

**It is switched off in production until you do the steps below.** One setting turns it on: `NEXT_PUBLIC_EMAIL_LINK=1`.

What was checked and what was not:

- Checked here, in Chromium at 360 and 390 px, light and dark, with the test stand-in (no Firebase, no email): every screen,
  the wait before "Send again", a mistyped address, a used link, an expired link, a link opened without the saved address,
  an invited traveller who joins after signing in by link, and deleting the account on `/delete-account`.
- **Not checked: anything with real Firebase.** No email was sent, no real link was opened, and nothing was run on a phone.
  The test list in section 6 is what to do on a real phone before you turn it on for everyone.

## 1. What people see

| Where | What happens |
| --- | --- |
| Sign-in screen | Under "Continue with Google": **Email me a sign-in link**. They type their address and tap "Email me a link". |
| After sending | "Check your email. We sent a link to **name@example.com**." with **Wrong address? Change it**, and **Send again** after a wait (30 s, then 1, 2 and 5 minutes). A slip such as `gmial.com` gets "Did you mean …@gmail.com?". |
| Link opened on the same phone and browser | Signed in straight away. |
| Link opened on another phone or browser | "Confirm your email": they type the address again. Firebase requires this, so that a forwarded link can't sign someone else in. |
| Link expired or already used | "This link can't sign you in", with **Email me a new link**. |
| Invited traveller | The invite travels inside the link, so after sign-in they land on "Join trip" for the same trip, on another device too. |
| `/delete-account` | Offers the same email link, and comes back to that page. |

## 2. Until you set it up

- The button does not show in a production build with Firebase. The invite page, terms and privacy pages keep saying
  that a Google account is needed, because that is still true.
- In local development (`npm run dev`) and with device sign-in (`NEXT_PUBLIC_AUTH_PROVIDER=device`) it is on by default.
  `NEXT_PUBLIC_EMAIL_LINK=0` switches it off there.
- If you turn the setting on before the Firebase console is ready, nothing fails silently: the form says
  "Email sign-in isn't switched on for Orbit yet. Use Google for now."

## 3. Your steps in the Firebase console (project `orbit-7ae96`)

The menu names below are written from memory of the console. If one has moved, look for the same words nearby.

1. **Enable the sign-in method.** Authentication → Sign-in method → Email/Password → turn on **Email/Password**, then turn on
   **Email link (passwordless sign-in)** → Save. Orbit never shows a password field; the first switch is only needed for the second.
2. **Keep one account per email.** Authentication → Settings → User account linking → **Link accounts that use the same email**
   (the default). Do **not** choose "Create multiple accounts for each identity provider": with that, a traveller who used
   Google before and an email link now would get a second, empty account. See section 5.
3. **Authorised domains.** Authentication → Settings → Authorised domains. The link comes back to the site it was asked from,
   so the list must contain `orbit-7ae96.web.app` and `orbit-7ae96.firebaseapp.com` (both are there by default), `localhost`
   for development, and any custom domain you add later. A missing domain shows as "Email sign-in isn't set up for this address of Orbit yet."
4. **The email itself.** Authentication → Templates. Set the **sender name** to `Orbit` and a reply-to address you read.
   The email uses the project's **public-facing name** (Project settings → General), which should read `Orbit`; the subject is then
   "Sign in to Orbit". From memory, Firebase does not let you rewrite the text of the sign-in email (to stop spam); you can set its language.
   To keep it out of spam folders, use **Customise domain** on that page to send from your own domain (it asks for DNS records).
5. **Daily limit.** Firebase limits how many sign-in emails a project sends per day, and the limit is much lower on the free plan
   than on Blaze (this project is on Blaze). Check the current numbers under Authentication → Usage, or "Firebase Authentication limits" in Firebase's documentation,
   before a big tour signs in on the same morning.
6. **Nothing else.** No Dynamic Links (Firebase closed that service), no new hosting file, no new Cloud Function, no new package.

## 4. Android

The app finishes the sign-in itself, with the same web SDK it already uses for Google (`skipNativeAuth` in `capacitor.config.ts`).
The `@capacitor-firebase/authentication` plugin can also do email links, but only inside its own native sign-in, which Orbit's data layer does not use,
so it is not used for this and its settings are unchanged.

How the link gets back into the app:

1. **Straight into the app (wanted).** The link in the email starts with `https://orbit-7ae96.firebaseapp.com/__/auth/action`. The app now claims that
   address (a new `intent-filter` with `autoVerify` in `android/app/src/main/AndroidManifest.xml`). Android opens the app for it only when the address is
   verified, using the file that already exists for invite links: `public/.well-known/assetlinks.json`.
2. **Fallback, if Android opens the browser instead.** The link lands on the website, which says "You asked for this link in the Orbit app" with a button
   **Open in the Orbit app** (the app's own `com.minionlabs.orbit://signin` link; also new in the manifest). One more tap, and the app finishes the sign-in.
   "Sign in in this browser instead" is there too.

What you must do:

- **Deploy the website first** (`npm run deploy:web`), then ship an app build that contains the new manifest (`npm run build:android`).
- **Check the verification file is served on the second domain:** open `https://orbit-7ae96.firebaseapp.com/.well-known/assetlinks.json` in a browser.
  It must show the same content as `https://orbit-7ae96.web.app/.well-known/assetlinks.json`. Firebase Hosting normally serves one site on both names; this was not checked from here.
  It matters for more than email: on Android 11 and older (from memory of Android's rules), one address that fails to verify stops **all** of the app's links from opening directly, invite links included.
  If the file is not there, remove the new `firebaseapp.com` intent-filter before releasing and rely on the fallback.
- **SHA-256 fingerprints:** the file must list every certificate that signs the app (Play Console → App integrity → App signing, plus the upload key). Two are listed today.
  Nothing new is needed unless the signing key changes.
- **Check on a phone:** `adb shell pm get-app-links com.minionlabs.orbit` should list `orbit-7ae96.firebaseapp.com` as `verified`.
- **If you ever change the auth domain** (`NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`) or set a custom action link in the email templates, change the host in that intent-filter to match.
- A person who has the app and asks for a link **on the website** will also be taken to the app by the link. The app then asks them to type their address once
  ("Confirm your email") and signs them in there.

## 5. One person, one account (Google and email)

Orbit keys everything (trips, expenses, the agency) on the Firebase user ID. With **Link accounts that use the same email** (step 2):

- A traveller who signed in with Google before and now uses an email link **with the same address** lands in the **same account**, with the same trips.
  Firebase adds the email link as a second way into that account.
- The other way round works too: first an email link, later Google with the same address.
- A different address is a different account. Someone whose Google account is `asha@gmail.com` and who types `asha@work.example` gets a new, empty account.
  The fix is to sign out and use the first address.

This is Firebase's documented behaviour, not something this code does, and it was **not run against the real project here**. Test A below takes five minutes.

## 6. Test on a real phone before turning it on for everyone

Build with `NEXT_PUBLIC_EMAIL_LINK=1` and install on a test phone. For the web part, `npm run dev` on a computer is enough (`localhost` is an authorised domain, and the setting is on in development).

- **A. Same account.** Sign in with Google, make a trip, sign out. Ask for an email link with the same address and open it. The trip must be there.
- **B. Web, same browser.** Ask on the website, open the link in the same browser: signed in without typing.
- **C. Web, other device.** Ask on a laptop, open the email on a phone: "Confirm your email", then signed in on the phone.
- **D. Android, straight in.** Ask in the app, open the email on the same phone (try the Gmail app and one other mail app): the app opens and signs in.
- **E. Android, fallback.** If D opened the browser: the page offers "Open in the Orbit app", and the app signs in.
- **F. Invite.** Open an invite link signed out, choose the email link, open it: "Join trip" for that trip.
- **G. Used and expired.** Open the same link twice: "This link can't sign you in". Open a link from the day before: the same, with "Email me a new link".
- **H. Wrong address.** Type an address with a typo, tap "Wrong address? Change it", send again.
- **I. Delete.** On `/delete-account`, sign in by link and delete the test account. In the Firebase console the user must be gone.
- **J. The email.** Sender name, subject, and whether it lands in the inbox or in spam on Gmail, Outlook and one local provider.

Known rough edges, by design of email links, not bugs: some mail apps on iPhone open links in their own small browser, which doesn't share storage with Safari,
so the person is asked to type their address again (test C's screen). A link works once.

## 7. Turning it on

1. Do section 3. Run tests A to J with a build that has `NEXT_PUBLIC_EMAIL_LINK=1`.
2. Set `POLICY_DATE` in `lib/legal.ts` to the day you turn it on: the privacy page gains a paragraph that says the email address typed is stored, and the terms say "a Google account or an email address".
3. Web: `NEXT_PUBLIC_EMAIL_LINK=1 npm run deploy:web`. Android: `NEXT_PUBLIC_EMAIL_LINK=1 npm run build:android`, then release.
   Put the line in `.env.production` (or the build machine's settings) so that later builds keep it.
4. Play Console → Data safety: check that it lists the email address (Google sign-in already gives Orbit one). The email link adds no new kind of data.

To turn it off again: build without the setting. Accounts made by email link stay, and those people can't sign in until it is back on
(unless their address is also a Google account).

## 8. Trying it without Firebase

`NEXT_PUBLIC_REPO_PROVIDER=local NEXT_PUBLIC_AUTH_PROVIDER=device npm run dev`. No email is sent: the "Check your email" screen shows
**Open the test link**. Test links follow the same rules as real ones: they work once, for 15 minutes, for the address they were made for.
To see "Confirm your email", remove `orbit.v1.emailLink` from the browser's local storage before opening the link (that is what another phone looks like).

## 9. Where the code is

| File | What |
| --- | --- |
| `lib/authEmail.ts` (+ `authEmail.test.ts`) | The rules with no Firebase in them: the setting, reading a link in every shape, the wait before sending again, the two small state machines, the words for each problem. |
| `lib/auth.ts` | `sendEmailLink` and `finishEmailLink` on both providers (Firebase, and the device stand-in). |
| `lib/emailLinkInbox.ts` | The address remembered on this phone, and the link the page or the app was opened with. |
| `components/login/EmailLink.tsx` | The form, "Check your email", and finishing with an opened link. |
| `components/login/LoginFlow.tsx`, `components/legal/DeleteOnWeb.tsx` | Where it is shown. |

**Sign in with Apple** is not built: it needs a paid Apple developer account. Its place is marked in `LoginFlow.tsx` (the comment above the email button):
add a button there and an `appleSignIn()` beside `signIn()` in `lib/auth.ts`. With step 2 above, an Apple sign-in with the same real address joins the same account;
Apple's "Hide My Email" addresses do not, and would need a "link my accounts" step.
