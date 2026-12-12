#!/bin/sh
# Pittsburgh with Ohio north of 39.29 N: 440 km by 300 km, far more than the Tampa Bay recipe can hold in memory at once. It is baked
# by that recipe in chunks of 96 km, which tools/bake/chunked.py then joins (that file says how, and what bake.json may ask for).
# Run through `CITY=pittsburgh-ohio TILES_DIR=data/pittsburgh-ohio npm run bake`; a stage and a list of chunks may follow, as in
# `npm run bake -- bake 4_1,2_2`. Needs the extracts bake.json lists in .geo/osm/ and the footprints of data/load_building_footprints_oh.sql.
set -e
: "${ROOT:?run this with: CITY=pittsburgh-ohio TILES_DIR=data/pittsburgh-ohio npm run bake}"; cd "$ROOT"
mkdir -p "$OUT" "$ROOT/.geo/osm"
for u in $(.geo/venv-world/bin/python -c "import json; print(' '.join(json.load(open('cities/$CITY/bake.json'))['osm']))"); do
  p=.geo/osm/$(basename "$u"); [ -s "$p" ] || { echo "downloading $u"; curl -fSL --retry 3 -o "$p.part" "$u" && mv "$p.part" "$p"; }
done
exec .geo/venv-world/bin/python tools/bake/chunked.py "$@"
