#!/bin/sh
# Northern and central Ohio, from the Indiana line to the Pennsylvania line and from Lake Erie to south of Columbus: 370 km by 275 km, far more than the Tampa Bay recipe can hold in memory at once. It is baked
# by that recipe in chunks of 96 km, which tools/bake/chunked.py then joins (that file says how, and what bake.json may ask for).
# Run through `CITY=toledo-cleveland-columbus TILES_DIR=data/toledo-cleveland-columbus npm run bake`; a stage and a list of chunks may follow, as in
# `npm run bake -- bake 2_0,1_2`. Needs the extracts bake.json lists in .geo/osm/ and the footprints of data/load_building_footprints_oh.sql (its one table covers this frame too).
set -e
: "${ROOT:?run this with: CITY=toledo-cleveland-columbus TILES_DIR=data/toledo-cleveland-columbus npm run bake}"; cd "$ROOT"
mkdir -p "$OUT" "$ROOT/.geo/osm"
for u in $(.geo/venv-world/bin/python -c "import json; print(' '.join(json.load(open('cities/$CITY/bake.json'))['osm']))"); do
  p=.geo/osm/$(basename "$u"); [ -s "$p" ] || { echo "downloading $u"; curl -fSL --retry 3 -o "$p.part" "$u" && mv "$p.part" "$p"; }
done
exec .geo/venv-world/bin/python tools/bake/chunked.py "$@"
