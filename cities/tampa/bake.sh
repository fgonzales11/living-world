#!/bin/sh
# Tampa Bay's own recipe: OpenStreetMap, a table of building footprints, and open elevation data for the ground.
# Other places built the same way run this file from a bake.sh of their own (see cities/miami/bake.sh).
# Run through `CITY=tampa npm run bake` (tools/bake.sh), which sets CITY, ROOT, G (downloads) and OUT (tiles) and puts tools/bake on PYTHONPATH.
# Needs: uv (or python3.12 + pip), curl, ~2 GB disk, ~12 GB RAM, ~15 min.
# cities/<CITY>/bake.json names the sources:
#   "osm"        an OpenStreetMap extract that covers the place (download.geofabrik.de lists them), or a list of them
#                for a place that lies across a border (cities/british-columbia): each is read, and what two of them
#                both hold is taken once
#   "buildings"  { "db", "table" }: a DuckDB database and the table in it that holds the place's footprints
#                (data/load_building_footprints.sql fills one table a region from Overture Maps).
#                "tables": [..] in place of "table" joins several; "fill": "osm" draws OpenStreetMap's own
#                buildings wherever the frame reaches past what the tables cover
#   "elevation"  "3dep" takes the ground's height from the USGS 3D Elevation Program (the United States, and what its
#                service holds across the border: all of the frame of cities/british-columbia).
#                Left out, it comes from the open Terrarium tiles alone, which in places hold roofs and not ground
#   "skipAreas"  optional: a regular expression for boundaries OpenStreetMap holds that should not name an area
#   "bridges"    optional: how high the decks of the place's great bridges run, and their towers and cables
#                (bake/bake.py says how each is written; cities/san-francisco/bake.json is an example)
#   "utilities"  optional: power lines and gas pipelines as layers to switch on, from the extract and, for
#                transmission lines, from HIFLD (the United States only). true for every layer, or a list of the
#                ones wanted, such as ["transmission"]. bake/utilities.py says what each layer holds
# Every step keeps what it made under .geo/<CITY>/ and is skipped when that is there; remove a file to make it again.
# The extract is kept in .geo/osm/ under its own name, so places in one state share one download.
set -e
: "${ROOT:?run this with: CITY=tampa npm run bake}"; cd "$ROOT"; C=cities/$CITY; B=$(dirname "$0")/bake
mkdir -p "$G/osm" "$G/buildings" "$G/ras" "$G/misc" "$OUT" "$ROOT/data"
V=$ROOT/.geo/venv-world
[ -x "$V/bin/python" ] || { uv venv -q --python 3.12 "$V"; uv pip install -q --python "$V/bin/python" -r "$B/requirements.txt"; }
PY=$V/bin/python
# the bake forks its workers; macOS stops a forked process that touches its own frameworks unless told otherwise
export OBJC_DISABLE_INITIALIZE_FORK_SAFETY=YES
cfg() { "$PY" -c "import json,sys,functools; v=functools.reduce(lambda o,k:(o or {}).get(k),sys.argv[1].split('.'),json.load(open('$C/bake.json'))); print('' if v is None else ','.join(v) if isinstance(v, list) else v)" "$1"; }
get() { [ -s "$2" ] || { echo "downloading $1"; curl -fSL --retry 3 -o "$2.part" "$1" && mv "$2.part" "$2"; }; }
OSM=$(cfg osm); DB=$(cfg buildings.db); TABLE=$(cfg buildings.tables); [ -n "$TABLE" ] || TABLE=$(cfg buildings.table)
[ -n "$OSM" ] || { echo "$C/bake.json needs \"osm\": the address of an .osm.pbf extract that covers the place"; exit 1; }
[ -n "$DB" ] && [ -n "$TABLE" ] || { echo "$C/bake.json needs \"buildings\": { \"db\": a DuckDB file, \"table\": the table of footprints in it }"; exit 1; }
# one extract or several: PBF is their files, with commas between them as bake.json's list comes
mkdir -p "$ROOT/.geo/osm"; PBF=
for u in $(echo "$OSM" | tr ',' ' '); do p=$ROOT/.geo/osm/$(basename "$u"); get "$u" "$p"; PBF=${PBF:+$PBF,}$p; done
# streets, land use, water, trees and names; and beside them the coastline and the towns' boundaries
[ -s "$G/osm/layers.pkl" ] || "$PY" "$B/osm_extract.py" "$PBF" "$G/osm/layers.pkl"
# the sea, from the coastline
[ -s "$G/osm/ocean.pkl" ] || "$PY" "$B/coast.py" "$G/osm/coast.pkl" "$G/osm/ocean.pkl"
# named areas, from the towns' boundaries, unless someone has drawn cities/<CITY>/areas.geojson
[ -s "$C/areas.geojson" ] || [ -s "$G/osm/areas.geojson" ] || "$PY" "$B/areas.py" "$G/osm/admin.pkl" "$G/osm/ocean.pkl" "$G/osm/areas.geojson"
# footprints, from the table or tables
[ -s "$G/buildings/building.parquet" ] || "$PY" "$B/buildings.py" "$DB" "$TABLE" "$G/buildings"
# the ground's height, 10 m a cell: from the USGS where bake.json says so, and from open elevation tiles (Terrarium on
# AWS, as the worldwide bake takes it) for whatever that leaves empty, or for all of it.
# Without this raster bake.py draws the ground level, at bake.json "ground" metres.
[ "$(cfg elevation)" != 3dep ] || [ -s "$G/ras/dtm10.npy" ] || [ -s "$G/ras/dtm10f.npy" ] || "$PY" "$B/usgs_dem.py" "$G/ras"
[ -s "$G/ras/dtm10f.npy" ] || "$PY" tools/bake/fill_dtm.py "$G/ras"
"$PY" "$B/bake.py" "$G" "$OUT"
"$PY" "$B/shore.py" "$G" "$OUT"
# no transit lines yet (bake.json "gtfs" and a download here would add them): this writes the empty list the page expects
"$PY" tools/bake/shapes.py "$G" "$OUT"
"$PY" tools/bake/codec.py "$OUT"
# power lines and gas pipelines where bake.json asks for them: layers of their own beside the tiles, which they do not change
U=$(cfg utilities); [ -z "$U" ] || [ "$U" = False ] || "$PY" "$B/utilities.py" "$PBF" "$G" "$OUT" "$U"
echo "$CITY baked into $OUT"
