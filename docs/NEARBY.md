# Near this stop

What it is: for one stop of a trip, the toilets, drinking water, cash machines, pharmacies, hospitals and
clinics, vegetarian food, places of worship and fuel around it, with the leader's own places on top.
Code: `lib/nearby/` and `components/trip/NearbySheet.tsx`.

## Where the places come from

OpenStreetMap, asked through an **Overpass** server (a query service for OpenStreetMap data). The phone sends
one query per stop: the stop's map position and the kinds of place wanted. Nothing about the person or the trip
is sent. The answer is kept on the phone, so the same stop never asks twice unless someone taps
"Check the open map again" (offered after 30 days, or after an error).

The data is © OpenStreetMap contributors, under the Open Database Licence. The sheet says so and links to
openstreetmap.org/copyright. Keep that line: the licence requires it.

## The one setting

    NEXT_PUBLIC_OVERPASS_URL=https://overpass-api.de/api/interpreter

That is the address of the server's "interpreter". Left out, the app uses the public server above.
To move to your own server later, change this one line and build the app again. Nothing else changes.

## Limits of the public server

The public Overpass servers are run by volunteers for light use. They are not a supplier and promise nothing.

- The main public server's guidance is under about 10,000 queries a day and under 1 GB of downloads a day
  for one app. This figure is FROM MEMORY and was not opened when this was written (outside hosts were blocked
  in the build session). Check https://wiki.openstreetmap.org/wiki/Overpass_API and
  https://dev.overpass-api.de/overpass-doc/en/preface/commons.html before relying on it.
- The limit is counted per phone address, not per app, so one office Wi-Fi with twenty leaders counts as one user.
- When it is busy it answers "429 Too Many Requests" or "504", or a time-out page. The app then says
  "The open map is busy. Try again in a minute." and shows whatever it already has for that stop.
- There is no uptime promise. Expect some hours a month when it does not answer.

What the app does to stay light:

| Rule | Value | Where |
|---|---|---|
| Queries per stop | 1, then kept on the phone | `lib/nearby/cache.ts` |
| Queries at a time from one phone | 1, at least 2.5 seconds apart | `MIN_GAP_MS` in `lib/nearby/overpass.ts` |
| Server time allowed per query | 20 seconds | `QUERY_TIMEOUT_S` |
| Places asked for per query | at most 250, 8 kept of each kind | `MAX_ELEMENTS`, `KEEP_PER_KIND` |
| How far it looks | 1 km; 3 km for hospitals, clinics and fuel | `lib/nearby/kinds.ts` |
| When it asks | only when a person opens "Near this stop" for a stop with nothing kept | `NearbySheet.tsx` |

It never looks up every stop of a trip by itself. If the trip pack later wants all stops ready before departure,
it must go through `fetchNearby` one stop at a time (the 2.5-second spacing is built in) and only when the
organiser asks. A 40-stop trip is then 40 queries over about two minutes.

Rough sums, as a guide only: 100 organisers each opening 10 stops a day is 1,000 queries a day, inside the
guidance above. A few thousand active organisers is not. Move to your own server before that.

## Your own server later

Any server that speaks the Overpass API works with the one setting. Two ways:

1. Run Overpass yourselves for India and Nepal (plus Tanzania, Kenya, Saudi Arabia when needed). It needs a
   machine with a few tens of GB of disk for those countries and a daily update job. Sizes were not measured here.
2. Skip the live server: put the same places into the trip map pack when it is built, and fill the phone's
   store with `restoreNearby(tripId, pack)`. Then "Near this stop" works with no server at all for packed trips.
   `cachedNearbyForTrip(tripId, days)` gives the pack builder what a phone already holds.

## What the data is like

- Fair in Indian metros and tourist towns for cash machines, pharmacies, fuel and hospitals. Thin elsewhere.
- Public toilets: thin outside big cities and highways.
- Opening hours: on a small share of places, and sometimes out of date. The app shows what the map lists
  ("Tue 9 am to 6 pm") or "Hours unknown". It never says a place is open now.
- Vegetarian tags are rare. The app also takes eating places whose name says "veg" (and not "non-veg") and
  labels them "Name says veg".
- Prayer rooms inside malls, airports and fuel stations have no common tag, so they do not show. Mosques,
  temples, gurdwaras and churches do. The leader's own places cover the rest.
- Nepal's trekking valleys are well mapped; small Indian towns often are not.

These are judgements from the map research (not live counts), and nothing in this feature was tried against
the real server: the tests use a made-up answer in the real shape (`lib/nearby/fixtures.ts`).

So the screen is honest about it: "Nothing found on the open map here. Add what you know."

## Walking time

An estimate, always shown with "about": straight-line metres x 1.3, at 4 km an hour (a group's pace), rounded
up. Past 20 minutes it shows the distance instead. Constants and reasons: `lib/nearby/walk.ts`.

## The leader's own places

Saved on the stop (`Stop.near`), inside the trip's plan, so they sync, merge and work offline like the rest of
the plan. Up to 20 a stop, 120 characters each. "Send these to the group" posts a trip update
(`withUpdate` in `lib/agency.ts`, kind "note") when the person runs the trip, and opens the phone's share
sheet for everyone else.

## Where it is in the app

"Near this stop" on a pin's card on the map, and in a stop's own menu on the plan. On a phone the map fills the
screen above the sheet, with the listed places as numbered pins (`components/trip/MapView.tsx`). The privacy page
names Overpass (OpenStreetMap) and says it gets the stop's map position (`lib/mapServices.ts`).

## Before this ships

- Open one real stop in Jaipur and one in a small town and compare with what is on the ground.
