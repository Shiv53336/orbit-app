# Trip pack

A trip pack is a trip's map, plan, tickets and contacts saved on the phone, so they work with no signal.
People open it from the trip menu (the three dots on a trip) → **Trip pack**.

This page says what a pack holds, what has been proved and what has not, how to run the map server the
map part needs, and a ten-minute test for a real phone.

## What a pack holds

| Part | What is saved | Where it comes from |
| --- | --- | --- |
| Map | One PMTiles file for the trip's area: roads, paths, water, place names | The owners' pack server (below) |
| Plan | Every day and stop, with the road lines already drawn for drives | The trip, as it is on the phone |
| Tickets and documents | Every vault file this person can see | The vault's own store (`orbit-blobs`); the pack makes sure each file is really on the phone |
| Contacts | Emergency contacts, stays, the organiser's office number and leaders, each traveller's emergency contact | The trip |

The pack does not replace what already survived offline (the app shell, the trip data, the vault's files).
It adds the map, pulls every ticket onto the phone instead of only the ones that were opened, and **checks**:
each part's size and SHA-256, and for the map every 1 MB piece. The sheet says **Ready for no signal** only
when every part passed that check. Otherwise it says exactly what is missing.

Other behaviour, each covered by a unit test in `lib/tripPack/*.test.ts`:

- Sizes are shown before anything is downloaded. The map's size is the server's real figure once it answers.
- The map downloads in 1 MB ranges with real progress. After a break it carries on from the first missing
  piece. A piece that was cut off half-way is not kept, and the sheet shows only what was kept.
- A connection that hangs without failing is given up on after 30 seconds.
- **Download the map on Wi-Fi only** is on by default. Plan, tickets and contacts are small and save on any connection.
- When the trip changes, the pack stops saying it is ready and catches up by itself when it can.
- A stop moved outside the saved map means a new map is asked for.
- **Remove from this phone** deletes the map and the pack's copies. The trip, tickets and photos stay.
- Packs of trips that ended more than two days ago are listed under **Packs from finished trips** with a Remove button.
- Going offline never signs anybody out and never removes a pack. Signing out (or deleting the account)
  clears packs with everything else on the phone (`lib/wipe.ts`).

Files: the map and the pack's copies are in IndexedDB database `orbit-packs`; the small record of each pack
is in localStorage key `orbit.v1.packs`.

## The question: can the app read one saved map file per trip?

**Yes in Chromium, which is the engine of the Android app's web view. Not yet shown on a real phone.**

What was run (Chromium 159, 390 px wide, software graphics, the real pack code):

| Check | Result |
| --- | --- |
| Save a 36.3 MB PMTiles file into IndexedDB in 1 MB pieces | Worked. Stopped after 10 pieces, page reopened, carried on from piece 10 |
| SHA-256 of the 36 MB file on the phone side | About 0.23 s |
| 200 random range reads from the saved file | About 1.6 ms each |
| Network cut (browser offline and the server stopped), then draw the map with MapLibre from the saved file | Drew 6,364 features in about 0.8 s. No network request succeeded |
| Place names with no font files | Drawn. With no `glyphs` address in the style, MapLibre 6 draws text with the phone's own fonts |
| The real app, static build: save a pack through the sheet from the pack server below, cut the network, reload, open Plan → Map | The app opened signed in, the map drew from the pack ("Saved map · no signal needed"), the sheet still said Ready |
| Same run: signal cut during the download | "Waiting for a connection", then carried on by itself and finished |

Honest limits of that proof:

- **The map data was a stand-in.** The planet build host is not reachable from where this was built, so the
  test files were drawn by hand in the Protomaps layer layout and cut with the real `pmtiles` tool. The file
  format, sizes and reading code are real; the look of real OpenStreetMap data in Orbit's style
  (`lib/tripPack/style.ts`) has not been seen yet. Expect to tune colours and label density once it has.
- **No real phone.** Storage limits, speed on a cheap phone, and what Android does to the app's storage
  when the phone is nearly full are unproven. The ten-minute test below covers them.
- **Firebase mode was not run.** The checks used local data and device sign-in. With Firebase the tickets
  come through `repo().getBlob()`, which answers from the phone first; that path is unit-tested with a
  stand-in vault only.

### Why IndexedDB and not the Capacitor Filesystem plugin

OPFS was measured too (0.7 ms a read): both are fast enough. IndexedDB was chosen because it behaves the
same in the web app and the Android app, and the vault already relies on it.

`@capacitor/filesystem` 8.1.6 can read a byte range (`readFile` with `offset` and `length`, native only),
but returns it as base64 over the bridge, which is slower and needs different code on web. Reading the
file through the web view's local server with `Range` headers is marked in Capacitor's Android source as
possibly returning wrong headers when ranges overlap in time, which is exactly how a map reads. So the
plugin is not used. If the phone test shows Android evicting IndexedDB, a second store can be added behind
the same small interface (`PackFiles` in `lib/tripPack/store.ts`: put, get, pieces, remove, names) with one
file per 1 MB piece in `Directory.Data`.

In a browser (not the installed app) saved files can be cleared when the phone runs low on space. The
sheet says so, and the app asks the browser to keep them (`navigator.storage.persist()`).

## The map server

The app asks one address, `NEXT_PUBLIC_PACK_URL`, for a trip's map. **Until that is set the sheet says
"The map can't be saved yet. Orbit's map downloads are not switched on.", saves the other three parts, and
does not say Ready.**

`scripts/pack-server/server.mjs` is that server: plain Node 20, no packages. It needs the `pmtiles`
command-line tool and a Protomaps planet file.

1. **Get `pmtiles`.** Releases are at `github.com/protomaps/go-pmtiles`. With Go installed,
   `go install github.com/protomaps/go-pmtiles@latest` also works (that is how v1.31.2 was built for the
   checks here; the program is then called `go-pmtiles`, so set `PMTILES=go-pmtiles`).
2. **Get a planet.** Daily builds are listed at `maps.protomaps.com/builds`. Either download one (over
   100 GB) or point the server at its address: `pmtiles` then reads only the ranges it needs.
3. **Run it.**

   ```sh
   # planet on this machine
   PLANET=/data/planet.pmtiles PACK_DIR=/data/packs PORT=8090 node scripts/pack-server/server.mjs

   # or a remote planet (replace the date with a current build)
   PLANET=https://build.protomaps.com/20261220.pmtiles PLANET_LABEL=20261220 \
     PACK_DIR=/data/packs PORT=8090 node scripts/pack-server/server.mjs
   ```

4. **Put HTTPS in front of it** (Caddy, nginx, a load balancer). The Android app will not talk to a plain
   `http` address. Add a request limit there: the server itself only limits the size of what is asked for.
5. **Set** `NEXT_PUBLIC_PACK_URL=https://your-host/packs` (whatever path the proxy forwards) and rebuild the app.

What the server does: `POST /v1/packs` with the trip's boxes (`[[west, south, east, north], …]`, at most
120, rounded to 0.01°) and a zoom. It runs

```sh
pmtiles extract "$PLANET" out.pmtiles --region=boxes.json --maxzoom=14
```

and if the file is over 40 MB it tries one zoom level less, down to zoom 10. It answers with the file's
address, size, SHA-256 and a SHA-256 for every 1 MB piece. The same boxes give the same file, so a trip is
cut once however many phones ask. Files nobody asked for in 60 days are deleted. `GET /v1/files/<id>.pmtiles`
serves byte ranges with the CORS headers the app needs. `GET /v1/health` says it is up. Settings
(`MAX_MB`, `MAX_KM2`, `KEEP_DAYS`, `ALLOW_ORIGIN`, …) are listed at the top of the script.

Run here against a stand-in planet: a 13-box Everest trek request gave a 7.0 MB file in under a second;
with `MAX_MB=5` the server stepped from zoom 15 to 13 and served 4.3 MB; a second ask returned the same
file without cutting; ranges, the CORS preflight, an over-large area (413) and a bad box (400) all answered
as they should. **Not run here:** a cut from a real planet, local or remote, so real timings are unknown.

**Sizes are estimates.** The app's guess before the server answers comes from a per-zoom table
(`TILE_KB` in `lib/tripPack/area.ts`) that is itself a guess. The goal is 10–40 MB a trip: a trek gets
zoom 15 if it fits, a road trip gets its stops and a thin band along each saved road. After the first real
cuts, run `pmtiles extract … --dry-run` on a few trips and correct that table.

**What the server learns:** the boxes around a trip's stops and the caller's IP address. No account, no
trip id, no phone location. It logs only the cut's id, zoom and size. The privacy page says so
(`lib/mapServices.ts`).

**Credit:** the map data is OpenStreetMap. The saved map carries "© OpenStreetMap" on screen; keep it.

## Ten-minute test on a real phone

This uses Chrome on an Android phone, which is the same engine the installed app uses. You need the phone,
a USB cable, a laptop with this repository, Node, `adb`, `pmtiles`, and any real PMTiles file that covers
a trip of yours (for example an extract of the area made with `pmtiles extract`).

1. On the laptop, build and serve the app with a local pack server:

   ```sh
   NEXT_PUBLIC_REPO_PROVIDER=local NEXT_PUBLIC_AUTH_PROVIDER=device \
     NEXT_PUBLIC_PACK_URL=http://localhost:8090 npm run build:static
   python3 -m http.server 4620 --directory out &
   PLANET=/path/to/your-area.pmtiles PACK_DIR=/tmp/packs PORT=8090 node scripts/pack-server/server.mjs &
   ```

2. Plug the phone in (USB debugging on) and run `adb reverse tcp:4620 tcp:4620` and `adb reverse tcp:8090 tcp:8090`.
3. On the phone open `http://localhost:4620` in Chrome. Sign in with a name, make a trip with four or five
   stops inside your file's area, each with a place on the map, and add a photo of a ticket to the vault.
4. Trip menu → **Trip pack**. Note the size shown. Turn **Download the map on Wi-Fi only** off if the phone
   is on mobile data. Tap **Save for no signal**.
5. While the bar is moving, switch aeroplane mode on. Expect **Waiting for a connection** within a few
   seconds, with the plan, tickets and contacts already Saved.
6. Switch aeroplane mode off. Expect it to carry on by itself and end at **Ready for no signal**.
7. Unplug the cable, switch aeroplane mode on, and close Chrome from the recent apps list.
8. Open Chrome again at the same address. Expect to be signed in still. Open the trip → Plan → **Map**.
   Expect a real map with roads and place names and the label **Saved map · no signal needed**. Pinch to
   zoom in to a village: note how many seconds it takes to sharpen.
9. Vault → open the ticket. Trip menu → Trip pack: still **Ready for no signal**.
10. Leave the phone in aeroplane mode overnight if you can, and repeat step 8 in the morning.

Write down: phone model and Android version, the pack's size, seconds to save, seconds for the map to
appear in step 8, and anything that was not as expected. If step 8 shows the route sketch instead of the
map, or the pack is gone in step 10, that is the result that matters most.

**Then, once the server is live over HTTPS:** install the Android build made with `NEXT_PUBLIC_PACK_URL`
set, and repeat steps 4 to 10 in the app itself.

## For developers

- **Pricing switch:** `lib/tripPack/access.ts`. `canDownloadPack(trip, user)` returns `true` for everyone.
  The sheet and the engine ask `packAccess`; gate it there and nowhere else.
- **How the saved map reaches the map screen:** `useSavedMap(tripId)` (`lib/tripPack/useSavedMap.ts`)
  returns the trip's checked map or `null`. `RouteMap` takes an optional `tripId`; when there is a saved map
  and the phone is offline (or the online map fails to load) it passes
  `saved.style(ml, { dark })` to MapLibre in place of `STYLE_URL`. That call registers the `pmtiles://`
  reader once and returns a complete style in Orbit's colours. `PinDrop` does the same; any other map can.
- **Places near stops:** the plan part also carries what this phone has already looked up near the stops
  (`nearby`, from `cachedNearbyForTrip`). `restorePackPlaces` puts it back when the phone's own copy is gone,
  so "Near this stop" answers with no signal. Saving a pack looks nothing up: only stops someone opened count.
- **"Marked near your stops"** in the sheet (`lib/tripPack/marked.ts`, saved as `marked`): what the leader added
  near a stop, and the nearest cash machine and hospital or clinic among the places above. It never says "last
  cash machine", because the open map can't show there is none further on. Tea houses are not listed.
- **State:** `lib/tripPack/machine.ts` is a pure reducer; `lib/tripPack/pack.ts` is the engine;
  `components/trip/TripPackSheet.tsx` only draws the state.
