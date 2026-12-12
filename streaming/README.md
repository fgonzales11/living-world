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
