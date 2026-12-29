# The map, the place search and what a launch needs

Orbit's map is made of four services. Each has one setting, read when the app is built, and a free public default.
The defaults are fine for a closed test. Two of them are not meant for a launched app.

| What it does | Setting | Default | Launch |
|---|---|---|---|
| The map itself (roads, names, water) | `NEXT_PUBLIC_MAP_URL` | OpenFreeMap | Allowed, no promise that it is always up |
| Finding places: pins for an imported plan, the search when a stop is added, what stands at a pin | `NEXT_PUBLIC_PLACES_URL` | photon.komoot.io, the public Photon | **Needs a server of its own or a paid one** |
| The way between stops | `NEXT_PUBLIC_ROUTER_URL` | router.project-osrm.org, the OSRM demo | **Needs a server of its own or a paid one** (docs/MAPS_SERVER.md) |
| Near this stop | `NEXT_PUBLIC_OVERPASS_URL` | overpass-api.de | Fine for light use (docs/NEARBY.md) |

What the public servers say of themselves was not opened again while this was written. Read their pages before a launch.

## Place search

- The setting is the address of a **Photon** server's search. The app also asks `/reverse` beside it ("what stands
  here"). Any Photon works with nothing else changed. Another kind of service needs its answers read in
  `placeHits` (lib/geo.ts) and `nameFrom` (lib/pinName.ts), about 40 lines.
- Your own Photon: ready-made data for the whole world or one country can be downloaded, so nothing has to be built.
  The whole world needs a machine with plenty of disk and memory; look up today's size on Photon's page before renting.
- A paid service: check that it lets the app **keep** the positions it finds (Orbit saves them with the trip), that they
  may be shown on this map, and what it wants said on the screen.
- Everything goes through one queue on the phone (`lib/placeServer.ts`): one search at a time, 1.1 seconds apart, what
  somebody types first. When the server says it is too much, Orbit waits and goes on by itself. With your own server,
  lower `GAP_MS`: a 75 stop plan takes a few minutes at today's pace.

## How a pin is found (`lib/import/pins.ts`)

The search gets the stop's name with the town of the day, looks near the towns the day goes through first, and takes an
answer only when its name fits (`lib/placeMatch.ts`). A meal or a rest is never looked for. When only the town is found
the pin stands there and is marked to be checked. What is left over is listed under the map ("5 of 75 stops aren't on the
map yet") and can be placed by hand, one after another.

## The map without signal

- Up to 500 pieces of the map that were looked at stay on the phone (`lib/mapTiles.ts`).
- A saved trip (docs/TRIP_PACK.md) brings a map of its own.
- With neither, the route is drawn from the saved stops, and can be moved and zoomed.

## Credit

The map shows "© OpenStreetMap" at its foot, and all credits after a tap. The licence asks for it: keep it.
