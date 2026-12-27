# Phone location in Orbit

For the owners, and for whoever wires this into the map and the roll call. Written with the code
in `lib/location/` and `components/location/`; the tests beside the code are the proof of each rule.

Nothing here is legal advice. The sections on Google Play and on Indian law say what to check and
with whom.

## 1. What Orbit does with location, in one page

- **Only while Orbit is open.** Location is read while Orbit is on the screen, and never otherwise.
  There is no background location and no foreground service. When the app is hidden the reading is
  stopped at once (the Android plugin does not stop by itself, so our code does).
- **Never on by default.** Nothing asks the phone for location until the person taps a button.
  Sharing needs a second, separate yes on our own screen, per person and per trip, before the
  phone's question is shown.
- **Three uses.**
  1. *My own dot* and "how far am I from this stop or the meeting point". Worked out on the phone.
     Nothing is sent anywhere.
  2. *Sharing with the leader* for roll call. Only the people who run the trip (its owner, the
     agency's account, its tour leaders) can read it. Other travellers cannot, and the server
     enforces that, not the app.
  3. *The leader's or the bus's position*, shown to everyone on the trip if the leader turns it on.
- **Latest only.** One stored record per person per trip, overwritten each time. No trail.
- **It ends.** Sharing stops when the person taps Stop, when the leader ends the day, at midnight,
  and it cannot be on outside the trip's dates. Each morning it is off until turned on again.
  Stopping deletes the stored record. A record left behind (no signal, phone died) cannot be read
  by anyone after midnight and is erased by the server (see 5, "Expiry").
- **Honest about quality.** Every position carries its accuracy and its age. A rough reading is
  shown as an area, never a dot. A position older than 3 minutes is "Last seen 12 min ago", never
  shown or counted as where someone is now. This is the answer to the rival apps' "it said she was
  across town": we do not place anyone more exactly than the phone knows.

## 2. Why foreground only (Google Play), and what background would change

Foreground location needs two ordinary permissions (`ACCESS_COARSE_LOCATION`,
`ACCESS_FINE_LOCATION`), the Data safety answers in section 6 and an accurate privacy policy.
Nothing else is declared in the manifest. No extra Play review step applies to it.

If Orbit ever tracked with the app closed, all of this would be needed, and none of it is built:

- the `ACCESS_BACKGROUND_LOCATION` permission, or a foreground service of type `location`
  (`FOREGROUND_SERVICE` and `FOREGROUND_SERVICE_LOCATION`) with a lasting notification;
- Play Console's permission declaration for background location: a written case that the feature
  is core to the app and cannot work without it, and a short video of the in-app disclosure. Play
  reviews it and can refuse; reviews of this kind take days to weeks and can hold up a release;
- a "prominent disclosure" screen whose wording says location is collected in the background,
  "even when the app is closed or not in use";
- on the phone, Android makes the person go to Settings and choose "Allow all the time", which
  many refuse;
- the battery cost the rivals' users complain about, and a new privacy policy, Data safety form
  and consent screen, because every promise in section 1 would change.

Check the current Play policy pages before relying on this list: we could not open them from the
build machine, and Play changes these rules often.

**The honest limit of foreground only:** a traveller whose phone is in a pocket with the screen
off is not seen. The roll call says so on screen ("Positions come only from phones with Orbit open,
so count heads before you leave") and shows how old each position is.

## 3. What the owners must do by hand

1. **Deploy the rules and the function**: `npm run deploy:firebase`. This publishes the new
   Firestore rules for `positions` and `beacons`, and the account-deletion function that now also
   removes a person's shared position.
2. **Turn on expiry** (once). In Google Cloud console, Firestore, Time-to-live, create two
   policies: collection group `positions`, field `until`; collection group `beacons`, field
   `until`. Or:
   `gcloud firestore fields ttls update until --collection-group=positions --enable-ttl --project orbit-7ae96`
   and the same for `beacons`. Until this is done, a left-behind record stays on the server
   (unreadable, but not erased), and the privacy page's "erased from our servers, usually within a
   day" is not yet true. Do it before the release.
3. **Play Console**: update Data safety (section 6) and the store listing (section 7) in the same
   release as the app. The app's permissions and the form must agree or Play rejects the update.
4. **Privacy policy**: the page at `/privacy` is updated in this change. Publish the website
   (`npm run deploy:web`) before or with the app. If the release date is not the date already in
   `POLICY_DATE` (`lib/legal.ts`), change it there.
5. **Test on two real phones** (section 8). Nothing here has run on a real phone.
6. **Ask an adviser** about section 9 before travellers in India are asked to share.

## 4. Where it is in the app, and how to use the layer

| In the app | File |
| --- | --- |
| My own dot: the locate button on the Plan's map | `components/trip/MapView.tsx` |
| How far am I from the meeting point: its card on today's plan and under the map | `components/trip/MeetingPoint.tsx` |
| "Share your location with the leader": today's plan, travellers only | `components/trip/MeetingPoint.tsx` |
| "Sharing your location with the leader", with Stop: on every tab of the trip | `components/trip/TripScreen.tsx` |
| "Is everyone here?", showing the group where the bus is, and "End sharing for today": the people who run the trip, from the map and from Manage | `components/agency/EveryoneHere.tsx`, marks in `lib/location/marks.ts` |
| The leader or the bus on everyone's map, with its age | `components/trip/MapView.tsx` |

Do not read `navigator.geolocation` or the Capacitor plugin anywhere else: go through this layer,
so the rules above hold everywhere.

**Sharing (traveller).** Put the marker where it shows on every tab of an open trip, and the card
wherever sharing is offered (the meeting point sheet, the day's plan):

```tsx
import { ShareLocationCard, SharingMarker } from "@/components/location/ShareLocation";

<SharingMarker trip={trip} uid={user.id} />          // nothing while off; the bar with Stop while on
<ShareLocationCard trip={trip} uid={user.id} />      // "Turn on" -> our consent screen -> the phone's question
```

Sharing runs only while one of these two is mounted and Orbit is on screen. That is on purpose:
no visible marker, no sharing. Show the card only to travellers (`!seesPositions(trip, user.id)`).

**The leader showing the bus or themselves** (only for people who run the trip; the server refuses
anyone else):

```tsx
<ShareLocationCard trip={trip} uid={user.id} audience="group" kind="bus" />   // or kind="leader"
<SharingMarker trip={trip} uid={user.id} audience="group" />
```

**My own dot and distance** (stays on the phone):

```tsx
const me = useMyPosition(mapIsOpen);            // lib/location/useLocation
// me.access === "ask": show a button that calls me.ask(). Never call ask() without a tap.
// me.fix: { lat, lng, accuracy, at }. Draw the accuracy as a circle; if isRough(me.fix), draw only the circle.
const far = howFar(me.fix, stop.coords, Date.now());   // lib/location/distance
// far.line: "450 m away, about 9 min walk." | "You're here." | "About 400 m away. Your phone only knows ... 900 m."
```

**Roll call (leader):**

```tsx
const { positions, refused, endDay } = usePositions(trip, user.id, rollCallIsOpen);
const roll = rollCall({ members: travellers(trip), positions, target: point.coords, at: "the bus", now: Date.now(), leavesAt: leavesAtMs(trip, point) ?? undefined });
// roll.headline "39 of 42 are at the bus"; roll.counts {here, coming, far, unsure, stale, off}
// roll.rows[i].line "250 m away, about 5 min walk. Seen 1 min ago"; rows come farthest first
// roll.rows[i].dot  { lat, lng, accuracy, current }: draw current === false faded with its age, never as a live dot
// roll.note is the sentence to show under the list. endDay() is "End sharing for today".
// refused === true: the server would not list positions, almost always a wrong date on this phone.
```

Tick `now` every 30 seconds or so while the list is open, so ages stay true. Keep the head count
(`trip.rollCall`) as the record: positions are a help, not proof someone is on the bus.

**The leader's position (traveller):** `const bus = useBeacon(trip.id, open, Date.now(), leaderName)`
gives `{ lat, lng, accuracy, current, line: "The bus, seen 1 min ago" }` or null.

**Meeting point** (`lib/location/meetingPoint.ts`): `trip.meetingPoints` is optional, so old trips
open unchanged. `currentMeetingPoint(trip, new Date())` is the one to show now;
`countdown(trip, point, Date.now()).line` is "Bus leaves at 5:30 PM, in 24 min";
`meetingFigures(trip, point, me.fix, Date.now())` gives the three figures of the mock-up (leaves,
from now, walk) and `late`. Save with `withMeetingPoint` / `withoutMeetingPoint` after
`meetingPointProblem` returns null. The editing sheet is
`components/trip/MeetingPoint.tsx`, and `meetingPoints` syncs and merges row by row like the rest of the
trip (`lib/merge.ts`), so two leaders editing at once keep both edits. On an agency trip the
existing rules already let only the people who run it change the trip, so travellers cannot move
a meeting point; on a friends' trip any member can.

**Leaving and deleting.** `lib/location/leaving.ts` removes a person's own shared position before they
leave a trip, and every traveller's before a trip is deleted (`components/trip/SettingsDrawer.tsx`).
If that fails, the record is still unreadable after midnight and erased by expiry. `deleteTrip` in `lib/repo/firebase.ts` must not simply add
`positions` to its list of collections: the rules refuse a plain listing (see 5).

Times follow the app's own format ("5:30 PM"), and distances follow the km or miles setting.

## 5. How it is built

| File | What it holds |
| --- | --- |
| `lib/location/provider.ts` | The one place that talks to the phone: the browser on the web, `@capacitor/geolocation` on Android. One watch however many screens want readings. |
| `fixes.ts` | Which readings to trust (drops no-accuracy, (0,0), worse than 5 km, older than 2 min; keeps a sharp reading over a much rougher one for 30 s) and when to send. |
| `distance.ts` | Distance, the walking estimate (4 km/h, straight line plus 30%), "4 min ago". |
| `consent.ts` | Who sees positions, the consent screen's words, today's sharing window, the yes saved on the phone. |
| `sharing.ts` | The engine: starts only from a tap after a yes, never asks by itself, stops when hidden, ends at midnight. |
| `store.ts`, `firestoreStore.ts` | Where a shared position is kept: Firestore, or this browser in local mode. |
| `rollcall.ts` | Here, on the way, far, unsure, old, not sharing; the leader's position for travellers. |
| `meetingPoint.ts` | The meeting point and its countdown. |
| `useLocation.ts`, `components/location/ShareLocation.tsx` | Hooks and the three small screens. |

**The package.** `@capacitor/geolocation` was added: without it an Android app cannot show the
system permission question or read GPS reliably from a web view. It is the official plugin, same
major version as the rest of Capacitor here. Its own manifest declares nothing, so the two
permissions are in ours. Capacitor's bundled R8 rules keep every plugin class, so
`android/app/proguard-rules.pro` did not need a line; the release build in CI is the proof of that
and has not run yet with this plugin.

**Sending.** While sharing: the first reading, then at most about once a minute, or sooner (never
within 15 s of the last) after moving 50 m. At that pace a traveller with Orbit open all day
writes at most 60 records an hour.

**Stored record** (`trips/{tripId}/positions/{uid}`; the leader's is `…/beacons/{uid}`): position,
accuracy, how old the reading was when sent, the server's time, the day, and `until` (the coming
midnight on the sender's phone, never more than 24 hours ahead).

**Rules** (`firebase/firestore.rules`, tested in `firebase/rules.test.ts` with `npm run test:rules`):
a person writes only their own record; only people who run the trip read travellers' positions;
every member reads the leader's; nobody reads a record past its `until`; a list must ask only for
unexpired records; the server's own clock stamps each one; a record cannot carry extra fields or
live longer than a day; the sender and the people who run the trip can delete.

**Expiry.** Three layers: the app deletes on Stop and when it next opens after midnight; the rules
hide anything past `until` from everyone; the TTL policy (section 3, step 2) erases it. Google
says TTL deletion usually happens within 24 hours of the time in the field, not at that instant.

**A wrong clock.** The server stamps the sending time, and the roll call never treats a position
as fresher than the newest server time it has seen, so a leader's phone with a slow clock does not
make old positions look current. A traveller's phone with a wrong date is refused by the server
and told sharing has ended.

**Consent record.** The yes is kept on the phone (`orbit.v1.location.<uid>`), with the version of
the wording. Reinstalling the app asks again. No server-side record of consent is kept; an adviser
may want one (section 9).

## 6. Play Console: Data safety answers

- Does your app collect or share any of the required user data types? **Yes** (already yes).
- **Location, Approximate location**: Collected **yes**. Shared **no**. Processed ephemerally
  **no** (the latest position is stored until sharing stops). Required or optional: **optional**
  (users can choose). Purpose: **App functionality** only.
- **Location, Precise location**: the same answers.
- Is all of the user data encrypted in transit? **Yes** (unchanged).
- Can users ask for their data to be deleted? **Yes** (unchanged; a shared position is deleted
  when sharing stops, and with the account).

Why "Shared: no": Play does not count a transfer to a service provider working for us (Google
Firebase), nor a transfer the user starts themselves after a clear notice, where they expect the
data to go to that person (the tour leader). Both are how sharing works here. The tour agency is a
separate business, though, so read Play's definition of "sharing" once more when you fill the
form; if in doubt, an adviser can settle it.

Location used only on the phone (the blue dot) is not "collected" in Play's terms, but because
sharing exists, both types are declared.

## 7. Store listing sentence

Add to the long description, near the features:

> See how far you are from the next stop or the meeting point. On a group tour you can choose to
> share your location with your tour leader while Orbit is open, so nobody is left behind. It is
> off until you turn it on, only your leader sees it, and it stops when you say or at the end of
> the day.

Do not write "live tracking", "always know where everyone is" or "real-time": Orbit does not do
those, and Play treats claims in the listing as promises.

## 8. Fifteen minutes with two real phones

Two Android phones, the release build from Play's internal testing track, one signed in as a
traveller (T) and one as the tour leader (L) of an agency trip that includes today.

1. *(1 min)* T: fresh install, open the trip. **No location question may appear.** In Android
   Settings, Apps, Orbit, Permissions: Location shows "Not allowed", and there is no "Allow all
   the time" choice.
2. *(2 min)* T: tap "Turn on" on the share card. Our screen must come first, naming the leader and
   the agency. Tap "Not now": nothing happens, no system question. Tap "Turn on" again, "Share my
   location": the Android question appears. Choose **While using the app**, precise on.
3. *(1 min)* T: the green bar "Sharing your location with the leader" shows on every tab. L: open
   the roll call: T appears with a distance and "Seen just now" within a few seconds.
4. *(2 min)* Stand together at the meeting point: L must show T as at the meeting point, not 100 m
   away. Then T walks 150 m off: within about a minute L shows "about 150 m away".
5. *(2 min)* T: press Home. Wait 4 minutes. L: T must change to "Last seen 4 min ago" and no
   longer count as here. Android's location indicator (green dot, top right) on T must go out
   within seconds of pressing Home. T: reopen Orbit: back to "Seen just now" without any question.
6. *(1 min)* T: tap Stop. L: T reads "Not sharing location" within seconds.
7. *(2 min)* T: turn on again (no consent screen this time, it was given). L: tap "End sharing for
   today". T: within about a minute the bar goes and the card says the leader ended it.
8. *(2 min)* On T, Settings, Orbit, Location: **Don't allow**. Open Orbit, tap "Turn on". Android
   may show its question once more, because you tapped; refuse it. One plain line then says how to
   allow it in Settings, and nothing asks again by itself, now or when Orbit is next opened.
   Then set "Ask every time", choose **Only this time**, share, close Orbit for a minute, reopen:
   the bar must say sharing is paused with an "Allow" button, not ask by itself.
9. *(1 min)* Choose **Approximate** instead of precise: T's own line must say the phone only knows
   roughly where it is; L must see "Somewhere within about 2 km", never "far" or "here".
10. *(1 min)* L: turn on "Show the group where the bus is". T: sees "The bus, seen just now". L:
    Stop. T: it goes.

Also watch, over a longer day: battery on T with Orbit open for an hour of sharing compared with
an hour without; that sharing is off the next morning; and, with a third account that is an
ordinary traveller, that no screen shows anyone else's position.

## 9. Indian data-protection duties to check with an adviser

Not legal advice. Our earlier research note says the Digital Personal Data Protection Act's rules
were notified in November 2025 and most duties apply from about May 2027; an adviser should
confirm the dates and what applies to Orbit. Location is personal data. Questions to take to them:

- **Who is responsible**: Orbit, the tour agency, or both? The agency's leader sees the positions.
  Do agencies need terms with us covering this?
- **Notice**: is our consent screen plus the privacy page enough as the notice (what data, what
  purpose, how to withdraw, how to complain to the Data Protection Board)? Must it be offered in
  Indian languages?
- **Consent**: free, specific, informed, and as easy to withdraw as to give. We built it that way
  (one tap either way). Do we need to keep a record of each consent on our servers? Today it is
  kept only on the phone.
- **Children**: the Act treats under-18s as children, asks for verifiable consent from a parent,
  and restricts tracking of children. Family tours include children with phones. Orbit shows no
  age note and does not ask ages. Is that acceptable, or must sharing be limited to adults?
- **Deletion**: data must go when the purpose is served or consent is withdrawn. Ours is deleted
  on Stop and expires at midnight; confirm the "usually within a day" server erasure is acceptable.
- **Security and breach**: reasonable safeguards, and notice to the Board and to the people
  affected after a breach. Who at Orbit does this, and how fast?
- **Where it is stored**: positions sit in Google Firebase with the rest of the trip. Confirm the
  region and whether any transfer rule applies.
- **Complaints**: a named contact for privacy requests (the policy gives an email).
- Travellers from elsewhere (for example the EU or UK on an Indian tour) may bring their own
  countries' rules.

## 10. What is proven, and what is not

Proven here, by tests: the rules on the Firestore emulator (who reads, who writes, expiry, no
history); the throttle, the quality filter, the stop-when-hidden rule, the midnight end and every
sentence shown, with injected positions; the consent flow and the two-phone exchange in desktop
Chromium with an overridden position (two tabs sharing one browser's storage, not Firebase).

**Not proven, because no real phone or real project was available:**

- any real GPS reading: how fast a first fix comes indoors, how accurate, how often;
- the Android permission dialogs, including "Only this time" and "Approximate";
- that the plugin behaves as its documentation says on real devices and that the release (R8)
  build runs with it. Capacitor's generated Gradle files are rebuilt by `cap sync` in CI and are
  not checked in here in their new form;
- that reading really stops when the app goes to the background on every make of phone;
- battery use;
- Firestore's TTL erasure on the real project, and the rules once deployed there;
- the screens with real positions: they were looked at inside the trip in Chromium, at 390 and 1366
  pixels wide, light and dark, with made-up positions.
