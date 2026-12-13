# Where next? Nearby trains and buses

A mobile-friendly web app that finds where you are, looks up the rail stations
and bus stops within walking distance, and lists **the places you can get to,
ordered by the next departure**. Trains include every stop they call at, so a
service to London Kings Cross also lists Finsbury Park, Knebworth and so on.

- **Destinations** view: one row per place, with the soonest departure you can
  still walk to in time, the stop or platform, the walk time and later options.
- **Departure boards** view: the classic board for each nearby station and stop.
- Filter by train or bus, or by place name. Auto-refreshes every minute.
- No GPS, or permission refused? Type a postcode or town instead.
- **Demo mode** shows sample data so you can try it without any API keys.

## Run it

Needs Node.js 22 or later. There are no npm dependencies.

```sh
npm run demo          # sample data, no keys needed → http://localhost:3000
cp .env.example .env  # then add your keys (see below)
npm start             # live data
npm test
```

Browsers only give websites your location over HTTPS (or on `localhost`), so
to use it from your phone, deploy it behind HTTPS (any Node host works, such as
Render, Railway, Fly.io) or use a tunnel such as `cloudflared` or `ngrok`.

### Hosting under a sub-path (e.g. `https://example.com/travel/`)

The page calls the API relative to its own folder, so `https://example.com/travel/`
requests `https://example.com/travel/api/departures`. Point your web server's
`/travel/` path at the Node app (`npm start`). If the proxy passes the
`/travel` prefix through unchanged, set `BASE_PATH=/travel` in `.env`. For example, in nginx:

```nginx
location /travel/ {
    proxy_pass http://127.0.0.1:3000/;   # trailing slash strips /travel, so no BASE_PATH needed
}
```

### Troubleshooting

**"Unexpected token '<'" or "The app's server isn't answering"**: the page was
loaded without the Node server behind it. The `public/` folder can't run on its
own (opened as a file, VS Code Live Server, GitHub Pages, Netlify and similar),
because the API keys and the `/api/...` routes live in `server.js`. Run
`npm start` and open the address it prints, or deploy to a host that runs Node.

## Data sources and the API keys you need

| What | Source | Key needed? | Env var |
| --- | --- | --- | --- |
| Nearby stations and bus stops | OpenStreetMap via the Overpass API | No | `OVERPASS_URL` (optional) |
| Postcode / town search | postcodes.io | No | – |
| **Live train departures** | National Rail Darwin, via the Rail Data Marketplace "Live Departure Board" API | **Yes, free** | `RAIL_DATA_API_KEY` |
| **Live bus departures (all of GB)** | TransportAPI | **Yes** (free tier, then paid) | `TRANSPORTAPI_APP_ID`, `TRANSPORTAPI_APP_KEY` |
| Live bus arrivals (London) | TfL Unified API | No (optional key raises limits) | `TFL_APP_KEY` |

How the server chooses:

- Trains: National Rail if `RAIL_DATA_API_KEY` is set, otherwise TransportAPI's
  train endpoint if its keys are set.
- Buses: TfL for London stops (NaPTAN codes starting `490`), TransportAPI for
  everywhere else.
- Anything without a key is shown as a note in the app rather than an error.

### Getting the keys

1. **Rail Data Marketplace** (trains): register at <https://raildata.org.uk>,
   find the product **"Live Departure Board - with details"** (Darwin LDBWS),
   subscribe (free), and copy the **Consumer key** into `RAIL_DATA_API_KEY`.
   If your subscription page shows a different endpoint URL, put it in
   `RAIL_DATA_DEPARTURES_URL` with `{crs}` where the station code goes.
2. **TransportAPI** (buses): sign up at <https://developer.transportapi.com>,
   create an app and copy its App ID and App Key. Check the current free
   allowance on their pricing page; results are cached for 45 seconds per stop
   to keep usage down.
3. **TfL** (optional): <https://api-portal.tfl.gov.uk>.

Keep keys in `.env` (git-ignored). They stay on the server and are never sent
to the browser.

## How it works

```
browser ──(lat, lon)──▶ server.js ──▶ lib/nearby.js       OpenStreetMap: stations (ref:crs) + bus stops (naptan:AtcoCode)
                                  ├─▶ lib/providers/*     live departures per stop (National Rail, TransportAPI, TfL)
                                  └─▶ lib/aggregate.js    group by destination, drop cancelled/missed, sort by soonest
```

- `GET /api/departures?lat=…&lon=…[&demo=1]` returns nearby `stops` (each with
  its `departures`) and `destinations` sorted by next departure.
- `GET /api/geocode?q=…` turns a postcode or town into coordinates.
- `GET /api/config` says which live sources are configured.

Settings: `PORT` (3000), `BASE_PATH` (see above), `SEARCH_RADIUS_METRES` for bus stops (600),
`STATION_RADIUS_METRES` for stations (2000), `DEMO_MODE=1`.

Walking time is estimated from straight-line distance, so a departure is
marked "you may not make this one" when it leaves sooner than you could walk
there.

## Limitations

- Bus coverage outside London depends on TransportAPI; the free Bus Open Data
  Service (BODS) publishes timetables and vehicle positions but not ready-made
  stop departures, so it would need a much larger ingest pipeline.
- Destinations come from the next ~2 hours of departures at the nearest 3
  stations and 8 bus stops. Bus destinations are the route's final stop only,
  since the live bus feeds don't list intermediate stops.
- The live API integrations are built against each provider's documented
  response format and covered by fixture tests; they still need a run with real
  keys.
