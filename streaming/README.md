# Streaming: a place anywhere in the United States, built on request

**Can Living Boston's engine show any place in the United States, built from data streamed on request instead of
baked ahead of time?** Yes. The prototype here does it for one place at a time, from a latitude and longitude, in
25 to 40 seconds. No state-wide OpenStreetMap download and no footprint table are needed. The renderer is unchanged,
and so are its day, dusk and night.

```sh
sh streaming/place.sh charleston "Charleston" 32.7795 -79.9375 6        # id, name, lat, lon, half width in km
CITY=charleston TILES_DIR=data/charleston DATA_DIR=data/charleston npm run dev
```

`ELEVATION=mapterhorn` takes the ground from Mapterhorn's static tiles instead of the USGS 3DEP service.
`PORT=<n>` runs the server on another port; the dev proxy follows it.

## No bake at all: the map built in the browser

`web/src/stream/` goes the rest of the way. The page is given a point, and the engine's own tiles for the country
around it are made **in the browser** while the camera asks for them: no bake, no server, no files for any place.

```sh
npm run live                 # http://localhost:5183/  (Santa Cruz, California until told otherwise)
# http://localhost:5183/?at=40.4406,-79.9959&name=Pittsburgh      any latitude,longitude; ",8" after them for a 16 km map
npx vite build --config web/vite.live.config.ts                   # the same page as plain static files
```

It is the same renderer, shaders and interface; only where a tile comes from differs (`City.decode` in
`web/src/engine/tiles.ts` asks `liveCity()` when there is one). Workers read Overture's PMTiles archives in place
(buildings, streets, water, land use, names) and Mapterhorn's elevation tiles, and build ground, far ground,
buildings with roofs, trees, lamps and skyline as `cities/tampa/bake/bake.py` does. "Go to another place" under the
title searches the world: Open-Meteo's geocoder (GeoNames) for cities, towns and postal codes, and Photon for streets
and addresses where its server will answer the page; a result on the map already drawn is flown to.

Measured 18–19 December 2026, this Mac, headless Chrome, cold, 1500 × 950, to the opening view complete:

| place | seconds | downloaded | of which streets / buildings / land |
|---|---|---|---|
| Charleston (baked, from local disk) | 1.1 | | |
| Charleston | 4.0 | 17 MB | 7.5 / 4.9 / 4.2 |
| San Francisco | 6.4 | 22 MB | 11.8 / 4.2 / 4.8 |
| Pittsburgh | 5.9 | 33 MB | |
| Chicago | 4.4 | 46 MB | 26.5 / 10.0 / 8.4 |
| Tokyo (16 km map) | 18.1 | 141 MB | 65.7 / 54.6 / 17.0 |
| open ocean | 3.0 | 0.2 MB | |

60 frames a second everywhere, as baked. A ground tile takes 50–300 ms to build and a block of buildings about
100 ms (1.5 s and 0.4 s in Tokyo). The cost is the download: Overture's tiles carry every property of every feature
(a street tile of a dense city is 0.5–1.3 MB compressed, mostly footpaths and tags the map never reads), and only
zoom 14 keeps heights and street classes, so there is no lighter level to read instead.

### Planes and ships

The map shows the planes and ships that are there now, with no key: planes from adsb.fi (adsb.lol when it does not answer), ships from
Open Waters AIS. The page asks its own site, `/feed/air` and `/feed/sea`, which asks the providers, keeps each answer for a few
seconds and withholds what must not be shown (military, privacy-listed and private registrations). `npm run live` answers
these itself; a site on Vercel does it in one function (`live/api/feed.ts`), which `npm run live:build` puts beside the page too. On a host
that only serves files the page works without them.

- **The list.** Flights, a button of ambient mode (below) that a click on the count of planes at the lower left opens too, tells who is
  landing, taking off, overhead and on the ground, with height, type, scheduled route, and distance from the middle of the map. A click
  on a row flies to the plane and follows it. What it says is `board` in `web/src/ui/flights.ts`; baked cities with a server have it too.
- **Landings and take-offs.** `server/src/feeds/airports.json` holds the runways of 4,009 airports (OurAirports; made by
  `node tools/airports.mjs`). A plane low, in line with a runway and descending or climbing is said to be landing at or taking off from it.
- **Height.** True up to 1,500 m above the ground, compressed above. Pressure altitude is put right for the day's pressure.
- **Size.** Everything is drawn at its real size (`web/src/live/sizes.ts`): a plane as its type is built, a ship as long and wide
  as it reports, or as is usual for its kind when it reports nothing believable. A dot marks what is too small to see from afar.
- **Coverage** depends on volunteers' receivers: some ports and airports have few or none.
- **Terms.** adsb.fi and Open Waters AIS are free for personal use. For anything else set `AIRCRAFT_PROVIDER=adsb.lol` (ODbL) and
  arrange the ships with Open Waters: [DATA_LICENSES.md](../DATA_LICENSES.md).

### Cameras in California

A map of any place in California shows the public cameras that stand on it: 2,173 road cameras of Caltrans and 1,285 lookout cameras
of ALERTCalifornia. Los Angeles has about 115, San Francisco and Oakland about 45 each. A click opens one: its newest still, and
video where a road camera sends it.

- **Where they stand** is an inventory of October 2026, `server/src/adapters/streets/_california-cameras.json`, which the baked San
  Francisco and San Diego read too. `node tools/camera-catalog.mjs` makes it from the two inventories that `apps/spatial` in
  spatial_intelligence writes to `data/camera-catalogs/`. A camera put up since is missing until it is made again.
- **Which work now** is asked by `/feed/cams` (`server/src/feeds/cams.ts`), by the headers of each picture, every ten minutes: one
  whose picture is gone or over two hours old is left out. One that could not be reached stays, and so do all of them on a host with no
  feed behind it; its window then says when no picture comes.
- **Pictures and video** go from the owner to the visitor's browser. This site neither relays nor keeps them.
- **Terms.** Caltrans: its Conditions of Use, with credit. ALERTCalifornia: CC BY-NC-ND 4.0, so not for commercial use.

### Further live layers

The list of layers (`L`) holds more that is live, each asked for only while it is switched on and only where its source reaches.
None needs a key. The page asks `/feed/<kind>` (`server/src/feeds/more/`, one file a feed); `web/src/stream/more.ts` puts the answers on the map.

| layer | feed | where | from | asked every |
|---|---|---|---|---|
| Trains & trams, Regional trains, Buses | `transit` | the cities in `_transit-where.json` | each agency's GTFS-realtime feed | 15 s |
| Bike share docks | `bikes` | worldwide | CityBikes | 1 min |
| Weather alerts | `hazards` | United States | National Weather Service | 2 min |
| Tides & rivers | `water` | United States | NOAA, U.S. Geological Survey | 6 min |
| Air quality & earthquakes (off at first) | `ground` | worldwide | Open-Meteo with Copernicus (a model), U.S. Geological Survey | 10 min |
| Road closures, Highway message signs | `roads` | California | Caltrans | 3 min |
| Precipitation radar (off at first) | `radar` | contiguous United States | Iowa Environmental Mesonet | 5 min |

- **Buses and trains** are placed where they last reported. The map has no tracks to hold them to, so an underground train is drawn on the
  surface. `npx tsx tools/transit-feeds.mjs` writes the agencies, their boxes and the names of their routes. Several large ones (New York's
  buses, San Francisco, Los Angeles Metro, Chicago, Washington, Honolulu) ask for a key and are not in it.
- **A weather alert** holds for a county or a forecast zone, so it stands over the middle of the map and its panel names the area.
- **A closure** is shown from its planned start to its planned end; "Observed" means that the crew has reported being at work.
- **Failure.** What a source last said stays until it is too old to be believed, and the list then says "no answer".

### Ambient mode

The one way to be shown around: the film button or `M`. The camera goes from landmark to landmark, with a few words on each, and between
two landmarks to something that is there now: a plane (best one landing or taking off), a ship, a train, an event. The bar at the foot of
the screen has Back, Pause, Next, Flights (the list of planes) and End; it fades while the pointer rests. The programme waits while you
move the map, and while a list or the details of something you clicked are open. What comes next is decided in `web/src/ui/ambient.ts`.

Each of the 27 places in `tools/live_places.json` has its landmarks written down. They are also named on the map, found by the search
(`/`) and offered as views under Places. Anywhere else ambient mode has the plain views and what is live. A baked city goes through its
`places`, where a third entry is the text to show; its narrated tours, if it has any, stay under Places.

The stops are a list in `web/src/stream/stops.ts` (name, kind, position, how the camera looks at it, text); `guide.ts` puts them on
the map in view and leaves out those a smaller map does not reach. `npx tsx tools/check-stops.ts [place]` looks each one up by
name in Overture and tells how far off it is. A new place in `live_places.json` needs its own list; the tests ask for one.
The Hollywood Sign is on no map of buildings, so `sign.ts` draws it.

### On foot

"Enter" on any place opens it at street level, built from the same Overture tiles: [docs/STREET.md](../docs/STREET.md).

### Tiles of our own

The page reads Overture's archives at the address Overture publishes for it, a public bucket that answers a page on
any site (`SOURCE` in `web/src/stream/source.ts`; [Overture's tiles](https://docs.overturemaps.org/examples/overture-tiles/)).
The same files are behind `tiles.overturemaps.org`, the Overture Explorer's own host, which the page read until
21 December 2026: that host refuses (403) a page on a shared hosting address (`*.vercel.app`, `*.netlify.app`,
`*.pages.dev`), so on the deployed site only the places below could be shown. Photon's public server refuses the same
addresses and is a demonstration server for occasional searches, which is why places are searched with Open-Meteo.
Overture keeps a release in the bucket for about two months; when `RELEASE` is gone, any place not kept below fails
until it is moved on (and the kept tiles remade with `--all`).

A place read from Overture costs 17–120 MB of download each time it is opened. The site keeps tiles of its own for
the places it shows most, which open on 3–18 MB and need nothing from Overture:

```sh
npx tsx tools/live_tiles.ts             # every place of tools/live_places.json that has no tiles yet
npx tsx tools/live_tiles.ts chicago     # that place again;  --all for every place (after RELEASE changes in source.ts)
npm run live:publish                    # put the tiles where a build on Vercel fetches them (rewrites live/tiles.env)
```

Each place gets four PMTiles archives in `.geo/live-tiles/<place>/` (not in git) and a line in
`.geo/live-tiles/index.json`; `npm run live` serves the folder at `/tiles` and the build copies it into the site. They
are Overture's own tiles for the place's 24 km square, with the layers, features and attributes the page never reads
left out, the OpenStreetMap tags cut down to the dozen it looks at, and the geometry copied byte for byte. Every tile
written is checked: the page's reader (`Source`) must make exactly the same of it as of Overture's tile, or the tool
stops. The page (`entry.ts`) reads `tiles/index.json`; a point within 5 km of a kept place opens that place's map,
looking at the point, and reads nothing from Overture. Any other place is read from Overture as before; if that
fails, the page says so and lists the places kept.

A place higher than about 1,900 m (Flagstaff, Mexico City, Bogotá) has its heights measured from a level a little under
its own lowest ground and not from the sea (`datum` in `makeFields`, `field.ts`): the engine's tiles hold heights as
16-bit sixteenths of a metre, which end at 2,048 m, and before this such a place was drawn as open water.

The map says where a bridge is and which level it runs on, not how high it stands. `deck.ts` works that out: the pieces of a
bridge are joined, its ends meet the ground (or a short ramp), and between them it keeps room over water, roads and
railways. These are estimates, not surveyed heights. The Bay Bridge's lower deck comes down too low at the San Francisco
shore, because the map does not mark its approach there as a bridge. Along the water `levelShore` (`field.ts`) brings the
ground to a bank of even height, and on a beach to the water itself, with the decks of piers going on over the sand and the
houses behind it keeping their feet where they were. The
beaches within 9 km of the middle are read before the map opens, which takes about a second. Tile archives made before `level_rules` was kept draw stacked bridges on one level.

Suspension and cable-stayed bridges get towers and cables from `cables.ts`. The map says how such a bridge is built, where its
supports stand and usually how tall its towers are and what color it is painted; the curve of the cables, their anchorages and
the hangers are worked out from that. Where the map has no towers the supports beside the widest gap stand in, and a bridge
with neither is left without cables (so is the Millau Viaduct, whose roads the map does not mark as a bridge). A short table there
corrects a few bridges by name. The places the site keeps tiles of read their bridges from `web/src/stream/hung.json` instead,
because those tiles leave them out: run `npx tsx tools/live_bridges.ts` when a place is added or `RELEASE` moves on.

The site is the Vercel project `living-places`, connected to this repository with `live/` as its Root Directory, so
`live/vercel.json` is its configuration and the one at the top of the repository (the baked cities) is not read. A
push to `main` deploys the site and a push to any other branch makes a preview. The build (`live/build.sh`) fetches
the one archive `live/tiles.env` names from the `live` release of the public repository `si-city-tiles`, checks its
hash, unpacks it into `.geo/live-tiles` and builds the page beside it. So new or remade tiles reach the site in three
steps: make them, `npm run live:publish` (which uploads a new archive and rewrites `live/tiles.env`), then commit
`live/tiles.env` and push. `npm run live:deploy` still deploys what is on this machine without a push.

Made 19 December 2026 for 27 places (Santa Cruz, the 22 cities with civic data, Charleston, Pittsburgh, Bozeman,
Lisbon): 2.8 GB as Overture sends those tiles, 841 MB kept, 5 to 50 s a place to make. Buildings are two thirds of
what is left (their outlines and 36-character ids). On the deployed site, cold, to the opening view complete: Santa
Cruz 3.9 s and 3.3 MB, San Francisco 3.6 s and 5.8 MB (22 MB from Overture), New York 5.8 s and 18 MB, Los Angeles
5.3 s and 20 MB; Santa Cruz from this Mac 2.1 s.

What a baked city has and this does not: landmarks modelled by hand, the 32 km region tiles,
points of interest and building records, narrated tours, and every live feed but the weather (read once from Open-Meteo).

### Aerial photographs under the map

The ground and the roofs of buildings under about 22 m take their colour from aerial photographs (`web/src/stream/imagery.ts`,
read in the shaders by `imagery()` in `web/src/engine/env.ts`). `web/src/stream/photos.ts` lists whose they are. Each is published
under open terms, needs no key and answers a page on any site; the visitor's browser reads it from its publisher, and the
About text credits the ones the place in view turned out to have.
A source that is slow to answer when the page opens replaces the coarser one as soon as it does.

| Where | Source | Finest used |
|---|---|---|
| United States | USGS orthoimagery tiles (mostly USDA NAIP) | 2 m |
| the same, close up (not Alaska or Hawaii) | USDA NAIP, drawn on request by the USGS | 0.6 m |
| Massachusetts, close up | MassGIS 2025 | 0.5 m |
| Portugal, Berlin, Bavaria | DGT 2025, Geoportal Berlin 2025, Bavarian survey | 0.5 m |
| France, the Netherlands, Switzerland, Austria, Spain, Japan, New South Wales | the national or state survey | 0.5 m |
| anywhere else, London for one | EOX's cloudless Sentinel-2 satellite mosaic of 2016 | 10 m |

Up to four pictures are kept, each drawn in the place's own frame: the whole place (zoom 12 for a 24 km place), a window about
the camera's focus (zoom 14), a smaller one (zoom 16), and a close one about a kilometre wide (zoom 18), asked for once the
camera is within 1.9 km and not on the low tier. The shader reads the finest that covers a point. Where the close picture is
missing, a 2 m pixel would be a blur near the ground, so there the photograph fades to a soft wash under the map's own
drawing and a roof is one colour; with it, squares, car parks and roofs show as they were photographed.

The NAIP service draws each picture when asked and took 20 to 27 s an answer on 29 December 2026, so in most of the United
States the close picture arrives well after the rest; it has a line of its own so that nothing waits behind it. New York
City's own tiles are closed (every address answers with a notice). San Francisco and other cities have finer pictures without
a stated licence, which are not used. Tall buildings lean in most of these photographs, so their roofs stay drawn.

Settings has a switch, *Aerial imagery*, kept between visits; `?aerial=0` in the address turns it off for one visit. It is drawn
on the natural basemap only, and not on the lightest rendering tier. Measured 19 December 2026 on a Mac, before the close picture:
123 requests and 2.8 to 3.7 MB for a first view, 0.2 to 0.4 ms a frame at 3000 by 1900. The close picture has not been timed on
a real graphics card.

### The futuristic basemap

Settings, *Basemap*, has five looks: natural, cyberpunk, futuristic, Matrix and Holo (`?basemap=futuristic` in the address
opens a place in it; `matrix` and `holo` do the same for the last two). The futuristic one is a night city whatever the hour: amber windows and streets with light trails under a navy sky,
blue and violet lines on the towers, and three things that are imagined and not on any map, all in
`web/src/engine/futuristic.ts`:

- gardens on some flat roofs over 13 m, with trees and small lamps;
- screens on a face or two of some buildings over 30 m, whose pictures are drawn by the shader and hold no text or marks;
- a raised transit line with ring-shaped stations. Its stops are the main-street points nearest the knots of a 1.1 km net,
  and it runs between them by the shortest way along the streets, where there is town enough. It is not a real or planned line.

Ships and ferries have forms of their own there (`web/src/live/futureships.ts`): dark hulls with lines of light, lit decks, a
glow on the water and a coloured wake. The colour tells the trade: blue for cargo, violet for tankers, cyan for passengers,
amber for tugs and pilots, green for fishing and research, pale blue for sailing and pleasure boats. Only the look is imagined. Each form is as long and
as wide as the natural one and no taller, so ships keep their true size, place and heading. Planes look the same on every basemap.

The gardens, screens and line are worked out from the engine's own tiles, so any place has them, baked or streamed, the same each time. Another
basemap makes none of them; choosing this one reads the near building tiles again to add them. About Times Square
it draws 11% more triangles than the natural map (3.76 against 3.38 million).

### The Matrix and Holo basemaps

Both are night cities at any hour, with no seasons and no snow, and both work in any place, baked or streamed. The last image
pass (`post.ts`) draws the whole picture into one colour, green or cyan, so planes, ships and markers match; what is warm
keeps some of its warmth.

*Matrix* (`web/src/engine/matrix.ts`) is black and green. Some buildings show their lit windows; the others, and most tall ones,
are written over in falling code. The signs are sixteen small bitmaps, and where one would fall under a pixel or two the cells
double in size, so a far wall is still made of points. Some towers carry a large panel of code, on the walls where the
futuristic basemap has its screens. Streets are wet, with light running along the lanes. The panels and the code are imagined.

*Holo* (`web/src/engine/holo.ts`) is a wireframe on dark glass. Every edge of the near buildings is a line, found in the tile's own
mesh (where two faces meet at more than about 30 degrees), and seen faintly through what stands before it; buildings over
32 m have a point of light at their top corners. The shader adds storeys, window frames, a ruled ground with the land's heights as
contour lines, and streets with bright edges, the larger ones with an orange core. Beyond the full building tiles there are
no lines, only what the shader draws. Choosing either basemap reads the near building tiles again, as the futuristic one does.

### Towers in their parts

Where the map gives a building its parts (Overture's `building_part` layer, from OpenStreetMap's 3D tagging), the building
is built from them and not from its footprint: a tower on its podium, setbacks, a penthouse, a spire. Each part has its
own height and, often, the height its walls start at; a roof marked pyramidal, dome or onion is built as one (drawn in
slate or green copper), gabled and hipped where the part is near enough a rectangle, anything else flat. What the parts
leave of the footprint stands as high as the lowest of them. A wall material the map records (brick, glass, stone,
concrete, metal, wood) picks the wall style. The plain forms for the middle distance and the skyline use the parts too.
It is in `web/src/stream/build.ts` (`solids`, `solid`, `taper`); `?parts=0` in the address draws every building as its
footprint, for comparison.

Coverage is what mappers have drawn: 10,638 parts on 1,531 buildings in nine tiles about Midtown Manhattan, under a
thousand each about downtown San Francisco and Chicago, few in most suburbs. Measured 19 December 2026 in Lower
Manhattan: 8% more triangles in view (1.94 to 2.10 million), 60 frames a second either way (capped), the near building
tiles about a third larger (186 to 246 kB each). The kept tiles grow by 1 to 4% (New York's buildings 38.7 to 40.1 MB), and a place's kept
tiles made before this have no parts until `tools/live_tiles.ts` makes them again. Not done: skillion, round and mansard
roofs (drawn flat), and the colours the map records for walls and roofs.

Heights are kept to 255 m. A tower that reaches that may go on above it, so its windows now run to its top, and it has
no crown or beacon.

## Offline city atlas

```sh
npm run export-atlas
```

The command bakes the 20 areas in `atlas-places.txt`, reuses matching completed bakes under `data/`, and writes
`release/streamed-cities.html`. Open that file in a desktop browser and use the **City** dropdown. The file includes
the terrain, buildings, and other baked layers for all 20 areas and works offline. Live feeds require the dev server.

Pass an output path after `--` to change the filename. Set `ATLAS_JOBS` to run multiple bakes concurrently on a machine
with enough memory. The atlas uses compact UTF-16 packing by default. The HTML can still reach several gigabytes.

## Enter San Francisco

Choose **San Francisco & Santa Cruz** and select **Walk** or **Drive** beneath the clock.
Both launch the embedded waterfront scene facing inland along Market Street. Switch modes
in the scene to keep your location. **Return** or Escape restores the waterfront overview.
**← Map** closes the scene and resumes the regional map.

Use WASD, arrow keys or the touch pad. Drag to look around. On foot Q/E turn and A/D
sidestep. In the car W accelerates, S brakes then reverses, A/D steer and Home looks forward.
The street scene covers the modeled downtown and waterfront, with approximate building
and shoreline boundaries. It does not extend to Santa Cruz.

Both `san-francisco` and `san-francisco-streamed` use the packed scene in `web/sf/`.
To refresh it after editing the sibling `san-francisco-waterfront` checkout, install its
dependencies and run `node tools/build-sf-waterfront.mjs` from this repo. Set
`SF_WATERFRONT` for a different source directory. Re-export the HTML and run
`node tools/check-sf-waterfront.mjs release/streamed-cities.html` with Chrome installed.

## What it does

1. `make_place.py` writes `places/<id>/city.json` and `bake.json`: a square frame about the point, and the time zone
   from Open-Meteo. `cities/<id>` is made a link to it, because the engine looks there.
2. `stream_inputs.py` reads Overture Maps **in place** with DuckDB: its GeoParquet on S3, by HTTP range requests,
   through `index/` (below). It writes the files the Tampa recipe's bake reads: `layers.pkl`, `admin.pkl`, `ocean.pkl`
   and `building.parquet`. Land use, water and piers are sorted by the recipe's own OpenStreetMap tag tables, read from
   `cities/tampa/bake/osm_extract.py`, through the `source_tags` Overture keeps. Roads are cut where their bridges and
   tunnels begin and end (`road_flags`). The sea is Overture's `ocean` polygons.
3. The ground comes from the USGS 3DEP service, or from Mapterhorn, with gaps filled from Terrarium tiles.
4. `cities/tampa/bake/bake.py`, `shore.py`, `tools/bake/shapes.py` and `codec.py` run unchanged.

`overture.py index` builds `index/<release>/*.json`. It lists the box of every Overture row group in the United States:
11,000 of the 80,000 building row groups, in 56 of the 512 files. That's about 1 MB in all (buildings 214 kB gzipped),
and it takes 20 s once per Overture release. Without it, the first query reads the footer of every file (9 s or more).
With it, a query opens only the one to three files that hold the box.

## Measured (10 December 2026, Overture 2026-11-18.0, this Mac)

| Place | Frame | Buildings | Stream | Elevation | Bake | Total | Tiles |
|---|---|---|---|---|---|---|---|
| Charleston, SC | 12 × 12 km | 48,934 | 3 s | 18 s (3DEP) | 2 s | **25 s** | 9.8 MB |
| Salt Lake City, UT | 16 × 16 km | | 6 s | 8 s | 6 s | **22 s** | 26 MB |
| Salt Lake City, UT | 28 × 28 km | 282,423 | 12 s | 10 s | 10 s | **37 s** | 55 MB |

The page then loads the tiles in view in about 2.5 s, the same as a baked city.

**Sources for the same Charleston box, cold:**

| Source | How | Time | Bytes | Notes |
|---|---|---|---|---|
| Overture PMTiles | browser, 16 at a time | **2.5 s** | 50 MB | CORS open; features cut at tile edges, rejoined by id |
| Overture GeoParquet | native DuckDB + index | 1.5–3 s a layer, ~3 s all together | ~11 MB of geometry | whole features, every attribute |
| Overture GeoParquet | DuckDB-WASM in the browser, range reads only | 21–27 s | 103 MB | see below |
| Overture GeoParquet | DuckDB-WASM, default settings | did not finish | 3.7 GB in 90 s | reads 500 MB files whole |
| OpenFreeMap z14 | browser | 0.4 s | 2.7 MB | OpenStreetMap buildings only: 6,600 pieces |
| Maptoolkit.org z15 | browser | 2.8 s | 4.3 MB | 3,133 buildings, **no heights** |
| Mapterhorn elevation z14 | static tiles | 3.3 s (Charleston), 12.5 s (Salt Lake City, 28 km) | 3–27 MB | vs 3DEP: mean 0.07 m (Charleston), 0.86 m (Salt Lake City) |

## What the measurements say

- **Overture is the source.** It's the only one that covers the whole country with Microsoft and Esri footprints and
  recorded heights. OpenFreeMap and Maptoolkit.org are OpenStreetMap only, so many buildings are missing. Maptoolkit.org also carries no heights. Both are
  good basemaps for a 2D map and poor inputs for a 3D city.
- **DuckDB-WASM doesn't improve first-load latency.** Out of the box it falls back to downloading 500 MB files whole.
  With `db.open({ filesystem: { reliableHeadRequests: true, allowFullHTTPReads: false } })` it reads by range, but one
  instance runs one query at a time and reads Parquet in many small sequential ranges. That's 21–27 s and 103 MB, against
  2.5 s and 50 MB for PMTiles in the same browser. Where it does pay off is the second question: once a place's row groups
  are cached, a query answers in **50–100 ms**. That suits search, building records and filters over a place already
  loaded, not fetching geometry.
- **Mapterhorn can replace the 3DEP service.** It's static tiles on a CDN, CORS-open and keyless, so a browser can read it
  directly, and it agrees with 3DEP to within centimetres on flat ground. The 3DEP service renders every request on demand
  and was the slowest step for Charleston.
- **Meshing is cheap:** about 0.1 CPU-seconds per 1 km tile. Streaming the inputs and the ground dominates.

## Engine fixes this needed

`web/src/engine/tiles.ts` assumed the ground stands near sea level. Tile culling spheres sat at 40 to 60 m, and
level-of-detail distances were measured from the camera's height above sea level. At Salt Lake City's 1,300 m, ground tiles
in view were culled, and the sea plane showed through under the buildings. Each sphere and distance now uses the tile's own
ground height. This affects any city above about 700 m (Denver, Albuquerque, Boise), baked or streamed. Separately,
`web/vite.config.ts`'s dev proxy now follows `PORT`.

## From here to the whole country

What the prototype doesn't do yet, in the order it would be needed:

1. **The place is fixed at build time.** Vite inlines `city.json` (`__CITY__`) and the server reads it once at start-up,
   so each place is its own build. A US-wide page needs the frame chosen at runtime: one server, `city.json` and
   `meta.json` fetched for the frame in view, and the page re-centred when the viewer jumps.
2. **Frames on a fixed lattice.** If frames are snapped to a grid (for example 50 km cells, each baked with a margin), every
   tile has one address. It can then be made the first time anyone looks and cached on a CDN until the next Overture release.
   The bake already makes tiles one at a time. What changes is that it loads the neighbourhood of a tile rather than a whole
   frame up front (`bake.py` reads its inputs at import today).
3. **Small frames end in fog.** The shader fades the ground to fog within 3–6 km of a frame's edges. That's unseen in a
   120 km bake but obvious in a 16 km one. With lattice frames and a margin, the edge stays out of view.
4. **Fewer live feeds.** A streamed place gets the engine's worldwide feeds with no code: 8 are live in Charleston and
   Salt Lake City (aircraft, weather, earthquakes, satellites and others). The city-specific ones (transit, 311, permits)
   are left out, as intended.
5. Not carried over yet: points of interest (`poi` is empty), building records, tours, raised bridge decks,
   landmark materials, an airport for runway use, and water labels.

## Files

| File | What |
|---|---|
| `place.sh` | the whole run, with `times.json` beside the tiles |
| `make_place.py` | `city.json` and `bake.json` for a point |
| `overture.py` | the row-group index and the DuckDB query over it |
| `stream_inputs.py` | Overture → the Tampa recipe's input files |
| `mapterhorn_dem.py` | the ground from Mapterhorn; `COMPARE=1` checks it against 3DEP |
| `fetch.mjs` | the PMTiles route: Overture tiles for a box, as NDJSON |
| `shots.mjs` | headless screenshots of a running page at given hours |
| `bench/` | `wasm.html` (DuckDB-WASM), `pmtiles.html`, `serve.mjs`, `run.mjs`, `trace.mjs` (counts requests and bytes) |
