# Orbit's own route server (Valhalla)

For the owners. This sets up one small rented server that works out drives, walks and treks (with climb) for Orbit, so Orbit no longer leans on the free public demo server, which is car-only, allows about one request a second and is not meant for a paid product.

**Read this first: none of the server commands below were run while writing this.** The build environment has no Docker and cannot reach outside hosts. The commands follow the Valhalla Docker image's documented settings as remembered, and the app side is tested only against made-up replies in the documented shape. Treat the first set-up as a trial: do steps 1 to 6 once on the rented server, run the three checks in step 7, and only then point the live app at it. Where a figure is an estimate it says so.

## What you get

| | Public demo (today) | Your own Valhalla |
|---|---|---|
| Drives | yes | yes |
| Walks and treks on real paths | no | yes |
| Climb, descent, height profile | no | yes |
| Time matrix for the "better order for this day" check | drives only | drives, walks and treks |
| Allowed for a paid app | no | yes (your server; OpenStreetMap data, credit "© OpenStreetMap contributors") |
| Limit | about 1 request a second, no promise | whatever the server can carry |

The day's timing check ("This day runs 50 minutes over", and a better order of stops) is built and tested as data and sentences in `lib/routing/timing.ts`; its screen is a later piece of work.

## 1. What to rent

- **Size:** 4 CPU cores, 8 GB memory, 80 GB SSD, Ubuntu 24.04. Any cloud works (Hetzner, DigitalOcean, AWS Lightsail, an Indian provider).
- **Cost (estimate, not checked on the day):** about **Rs 700 to Rs 2,000 a month** depending on the provider. Hetzner's plan of this size was about EUR 7 a month before its June 2026 price rise; the big US clouds charge roughly Rs 3,500 to Rs 4,500 for the same size.
- **Place:** Singapore, Mumbai or Europe are all fine. Routes are asked only when an organiser edits a plan, so a few hundred milliseconds do not matter.
- **Also needed:** a web address for it, such as `routes.yourdomain.com`, pointed at the server's IP address (an "A record" at your domain company). HTTPS needs a real name; an IP address alone will not do.

Why this size: building the routing data for India needs the memory (estimate: India's map file is about 1.5 GB; the build uses several GB). Running it afterwards needs much less.

## 2. Prepare the server (once)

Log in (`ssh root@SERVER_IP`) and run:

```bash
apt-get update && apt-get -y upgrade
apt-get -y install docker.io caddy ufw unattended-upgrades

# Only SSH and the web are open. Valhalla itself is never reachable from outside.
ufw allow OpenSSH
ufw allow 80,443/tcp
ufw --force enable

# Extra working memory for the build (8 GB swap file)
fallocate -l 8G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab

mkdir -p /srv/valhalla
```

If `apt-get install caddy` says the package is not found, install Caddy from its own instructions (caddyserver.com → Install → Ubuntu), then carry on.

## 3. Build the routing data and start Valhalla: India and Nepal

One command downloads the two map files, downloads height data for the same area, builds the routing data and starts the server. The first build is long (estimate: 1 to 3 hours for India on this size). It only happens again when you refresh the maps.

```bash
docker run -d --name valhalla --restart unless-stopped \
  -p 127.0.0.1:8002:8002 \
  -v /srv/valhalla:/custom_files \
  -e tile_urls="https://download.geofabrik.de/asia/india-latest.osm.pbf https://download.geofabrik.de/asia/nepal-latest.osm.pbf" \
  -e build_elevation=True \
  -e build_admins=True \
  -e build_time_zones=True \
  -e server_threads=4 \
  ghcr.io/valhalla/valhalla-scripted:latest
```

- `-p 127.0.0.1:8002:8002` keeps Valhalla private to the server; only the proxy in step 5 can reach it.
- `build_elevation=True` is what gives treks their climb and height profile. It downloads height files for the area of the maps into `/srv/valhalla/elevation_data` (estimate: 5 to 10 GB for India and Nepal). Without it, routes still work but walks come back with no climb.
- `build_admins` and `build_time_zones` make drives obey each country's rules (which side of the road, border crossings).
- The image name: this is the Valhalla project's ready-to-run image (until 2025 it was published as `ghcr.io/gis-ops/docker-valhalla/valhalla`). If the pull fails, look up the current name on the Valhalla GitHub page under "Docker" and use it; the settings are the same.

Watch the build:

```bash
docker logs -f valhalla
```

It is ready when the log stops scrolling and a line says the service is running on port 8002. Check from the server itself:

```bash
curl -s http://127.0.0.1:8002/status
```

A short JSON answer with a version number means it is up.

## 4. Add a country later

Map files are listed at download.geofabrik.de (Africa → Tanzania, Kenya; Asia → "GCC States" covers Saudi Arabia). Add the address to the list and rebuild everything in one go. The old data keeps serving until you stop the container, so do this at a quiet hour: routing is off while it rebuilds (Orbit shows estimates meanwhile, see "If the server is down").

```bash
docker stop valhalla && docker rm valhalla

docker run -d --name valhalla --restart unless-stopped \
  -p 127.0.0.1:8002:8002 \
  -v /srv/valhalla:/custom_files \
  -e tile_urls="https://download.geofabrik.de/asia/india-latest.osm.pbf https://download.geofabrik.de/asia/nepal-latest.osm.pbf https://download.geofabrik.de/africa/tanzania-latest.osm.pbf" \
  -e build_elevation=True -e build_admins=True -e build_time_zones=True \
  -e force_rebuild=True \
  -e server_threads=4 \
  ghcr.io/valhalla/valhalla-scripted:latest
```

After the build has finished, run it once more **without** `force_rebuild=True` (stop, remove, run the same command minus that line). Otherwise it rebuilds on every restart of the server.

Each country adds memory and disk. India, Nepal, Tanzania, Kenya and the Gulf states should fit this server (estimate). If the build is killed for lack of memory, rent the 16 GB size for a day to build, or build one size up permanently.

## 5. HTTPS, and keeping strangers out

Caddy sits in front of Valhalla. It gets and renews the HTTPS certificate by itself, lets in only requests that carry Orbit's key, and answers browsers only when the page is Orbit.

Make up a long random key:

```bash
openssl rand -hex 24
```

Put this in `/etc/caddy/Caddyfile`, with your own web address and key (the key appears once, on the `header X-Api-Key` line):

```
routes.yourdomain.com {
	encode gzip

	# Pages allowed to call this server from a browser: the Orbit website and the Orbit app.
	# (The Android app's pages are served from https://localhost; a future iPhone app from capacitor://localhost.)
	@fromOrbit header Origin https://orbit-7ae96.web.app https://localhost capacitor://localhost
	header @fromOrbit Access-Control-Allow-Origin "{http.request.header.Origin}"
	header @fromOrbit Access-Control-Allow-Headers "Content-Type, X-Api-Key"
	header @fromOrbit Access-Control-Allow-Methods "GET, POST, OPTIONS"
	header @fromOrbit Access-Control-Max-Age "86400"
	header Vary "Origin"

	# The browser's "may I?" question before each kind of request
	@ask method OPTIONS
	handle @ask {
		respond 204
	}

	# Only requests with Orbit's key reach Valhalla
	@withKey header X-Api-Key PUT-THE-LONG-RANDOM-KEY-HERE
	handle @withKey {
		reverse_proxy 127.0.0.1:8002 {
			header_down -Access-Control-Allow-Origin
			header_down -Access-Control-Allow-Headers
			header_down -Access-Control-Allow-Methods
		}
	}

	handle {
		respond "Not allowed" 403
	}
}
```

Then:

```bash
systemctl reload caddy
```

If Orbit's website moves to another address, add that address to the `@fromOrbit` line and reload.

**What this does and does not protect.** The key and the allowed-pages list stop search engines, scanners and other websites from using your server. The key is built into the Orbit app, so a determined person can dig it out of the app; this is a lock on the door, not a vault. If the server ever gets busy with requests that are not Orbit's, make a new key, put it in the Caddyfile and in Orbit's settings, and release the app again. Valhalla's own limits (at most 20 stops and a few hundred km on foot per request, set in `/srv/valhalla/valhalla.json` under `service_limits`) cap what any one request can cost.

## 6. Point Orbit at it

Orbit reads one setting, in one place (`lib/roads.ts`), plus the key. Set both where the app is built (the build machine's `.env.local`, and the CI settings for the Android build):

```
NEXT_PUBLIC_ROUTER_URL=valhalla+https://routes.yourdomain.com
NEXT_PUBLIC_ROUTER_KEY=the-long-random-key
```

The word before the `+` says what kind of server it is: `valhalla`, `ors` or `osrm`. A plain address with no word is taken as OSRM, as before. With nothing set Orbit keeps using the public demo server for drives only.

Then build and release as usual (`npm run deploy:web`, and a new Android build). The setting is baked in at build time, so already-installed apps keep using the old server until they update.

**Free stopgap until the server is up: OpenRouteService.** Sign up at openrouteservice.org for a free key (about 2,000 routes and 500 matrices a day, 40 requests a minute) and set:

```
NEXT_PUBLIC_ROUTER_URL=ors+https://api.openrouteservice.org
NEXT_PUBLIC_ROUTER_KEY=your-ors-key
```

It gives drives, walks and treks with climb. Two cautions: the key is visible inside the app like any other, and it has not been confirmed that their free plan allows use by a paid app at Orbit's volume. Read their terms before relying on it.

**Also update:** the privacy page (`app/privacy/page.tsx`) names "the OSRM route service". When you switch, change that line to say routes come from Orbit's own server (or OpenRouteService).

## 7. Check it works: three commands

Run these from your own computer, with your address and key.

**1. Is it up, and is the key needed?**

```bash
curl -s -o /dev/null -w "%{http_code}\n" https://routes.yourdomain.com/status
curl -s -H "X-Api-Key: YOUR-KEY" https://routes.yourdomain.com/status
```

The first line must print `403` (strangers are refused). The second prints a short JSON answer with a version.

**2. A drive: Amber Fort to City Palace, Jaipur.**

```bash
curl -s -H "X-Api-Key: YOUR-KEY" -H "Content-Type: application/json" https://routes.yourdomain.com/route \
  -d '{"locations":[{"lat":26.9855,"lon":75.8513},{"lat":26.9258,"lon":75.8237}],"costing":"auto","units":"kilometers","directions_type":"none"}'
```

Look for `"status":0` and, under `summary`, a `length` (km) and a `time` (seconds) that make sense for a drive across Jaipur: somewhere around 10 to 15 km and 20 to 40 minutes.

**3. A trek with climb: Phakding to Namche Bazaar, Nepal.** Two commands: the path, then heights along a straight line between the two (enough to prove height data is installed).

```bash
curl -s -H "X-Api-Key: YOUR-KEY" -H "Content-Type: application/json" https://routes.yourdomain.com/route \
  -d '{"locations":[{"lat":27.7402,"lon":86.7128},{"lat":27.8069,"lon":86.7140}],"costing":"pedestrian","costing_options":{"pedestrian":{"max_hiking_difficulty":6,"use_hills":1,"walking_speed":4}},"units":"kilometers","directions_type":"none"}'

curl -s -H "X-Api-Key: YOUR-KEY" -H "Content-Type: application/json" https://routes.yourdomain.com/height \
  -d '{"shape":[{"lat":27.7402,"lon":86.7128},{"lat":27.8069,"lon":86.7140}],"range":true,"resample_distance":500}'
```

The first should show a `length` near 10 to 11 km. The second should list pairs under `range_height` that start near 2,600 and end near 3,400 (metres). If the heights are `null`, the height data did not download: rebuild with `build_elevation=Force`.

If a route answers `"error_code":171` ("No suitable edges near location"), the pin is not near any road or path in that country's data, or that country is not built yet.

Last, open Orbit, edit a stop on a trek day, and check that the leg shows a real distance and a climb within a minute.

## 8. Monthly upkeep (about an hour)

1. **Fresh maps.** OpenStreetMap changes daily; once a month is plenty. Run the step 4 command with `force_rebuild=True` at a quiet hour, wait for the build, then run it again without that line. Run the three checks.
2. **Server updates.** `apt-get update && apt-get -y upgrade`, then `reboot` if it asks. Valhalla and Caddy start again by themselves.
3. **Newer Valhalla, a few times a year.** `docker pull ghcr.io/valhalla/valhalla-scripted:latest` before a monthly rebuild.
4. **Disk.** `df -h /srv` should show more than 15 GB free.
5. **A free uptime check** (UptimeRobot or similar) on `https://routes.yourdomain.com/status` expecting `403` tells you by email when the server is gone.

The HTTPS certificate renews by itself.

## If the server is down

Travellers notice nothing. Routes are saved with the trip the moment they are worked out, and saved routes keep showing on the map and in the day list, offline too.

Organisers who add or move a stop while the server is down see estimates for that leg instead of a route:

- a drive shows a straight line and "≈" before the distance (straight line × 1.3, at 45 km an hour);
- a walk or trek shows a dashed straight line and "≈"; a trek's time comes from the walking rule (4 km an hour on the flat, plus 1 hour per 600 m climbed when the plan names both altitudes, with Langmuir's corrections for descents). The organiser's own time for a leg always wins;
- no "better order for this day" is suggested, because that needs the server's time matrix;
- nothing made up is ever saved as a route.

Orbit asks again by itself: one failed day is retried after 10 minutes, and after three failures in a row the app leaves the server alone for 5 minutes. When the server is back, the missing routes fill in as organisers open their trips. Nothing needs to be re-entered.

## What was not run or checked here

- Every command in steps 2 to 5 and 7: not run (no Docker, no outside network in the build environment).
- The Docker image name and its settings (`tile_urls`, `build_elevation`, `force_rebuild`, `server_threads`): from memory of the image's documentation. Check against the Valhalla GitHub page before the first build.
- Build time, memory and disk figures, and the rent: estimates.
- The Caddy file: written to Caddy 2's documented syntax, not run. Check 1 in step 7 proves the key rule; opening Orbit's website and editing a stop proves the browser rule.
- Orbit's reading of Valhalla's and OpenRouteService's answers: unit-tested against made-up replies in the documented shape (`lib/routing/*.test.ts`), never against a live server. The first real route in the app is the real test.
- Whether Valhalla finds a path for a given trek depends on OpenStreetMap having that trail. Nepal's main trekking valleys are well mapped; a remote route may come back "no route", and Orbit then shows the estimate.
