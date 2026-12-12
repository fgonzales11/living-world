#!/bin/sh
# Build a place anywhere in the United States from data streamed on request: no OpenStreetMap extract, no footprint table.
#
#   sh streaming/place.sh <id> "<Name>" <lat> <lon> [half width in km, 6 when left out]
#   CITY=<id> TILES_DIR=data/<id> DATA_DIR=data/<id> npm run dev      then shows it, with its day and night
#
# Streamed: Overture Maps (buildings, roads, water, land use, places) read in place from its GeoParquet on S3 by DuckDB,
# through streaming/index/ (which row groups hold which box); the ground from the USGS 3DEP service and Terrarium tiles.
# The tiles are then made by the Tampa recipe's own bake, unchanged, so the renderer cannot tell a streamed place from a baked one.
# The place's files go to streaming/places/<id>/, with cities/<id> a link to them, since the engine looks there.
# ELEVATION=mapterhorn takes the ground from Mapterhorn's static tiles (the same surveys, on a CDN) in place of the 3DEP service.
# times.json in the tiles' folder says how long each step took.
set -e
[ $# -ge 4 ] || { sed -n 2,12p "$0"; exit 2; }
ID=$1; NAME=$2; LAT=$3; LON=$4; HALF=${5:-6}
ROOT=$(cd "$(dirname "$0")/.." && pwd); cd "$ROOT"
PY=$ROOT/.geo/venv-world/bin/python
[ -x "$PY" ] || { uv venv -q --python 3.12 "$ROOT/.geo/venv-world"; uv pip install -q --python "$PY" -r cities/tampa/bake/requirements.txt; }
[ ! -e "cities/$ID" ] || [ -L "cities/$ID" ] || { echo "cities/$ID is a baked city of its own: pick another id"; exit 1; }
G=$ROOT/.geo/$ID; OUT=$ROOT/data/$ID/city; B=cities/tampa/bake
export CITY=$ID ROOT G OUT PYTHONPATH="$ROOT/tools/bake" OBJC_DISABLE_INITIALIZE_FORK_SAFETY=YES
mkdir -p "$G/ras" "$OUT"
T=$OUT/times.json; echo '{' > "$T"; START=$(date +%s)
step() { s=$(date +%s); name=$1; shift; "$@"; printf '"%s": %d,\n' "$name" $(( $(date +%s) - s )) >> "$T"; }

step place "$PY" streaming/make_place.py "$ID" "$NAME" "$LAT" "$LON" "$HALF"
ln -sfn "../streaming/places/$ID" "cities/$ID"
step stream "$PY" streaming/stream_inputs.py "$G"
step areas "$PY" $B/areas.py "$G/osm/admin.pkl" "$G/osm/ocean.pkl" "$G/osm/areas.geojson"
DEM=$B/usgs_dem.py; [ "$ELEVATION" != mapterhorn ] || DEM=streaming/mapterhorn_dem.py
rm -f "$G/ras/dtm10.npy" "$G/ras/dtm10f.npy"
step elevation sh -c "\"$PY\" $DEM \"$G/ras\" && \"$PY\" tools/bake/fill_dtm.py \"$G/ras\""
step bake "$PY" $B/bake.py "$G" "$OUT"
step shore "$PY" $B/shore.py "$G" "$OUT"
step shapes "$PY" tools/bake/shapes.py "$G" "$OUT"
step codec "$PY" tools/bake/codec.py "$OUT"
printf '"total": %d\n}\n' $(( $(date +%s) - START )) >> "$T"
cat "$T"; du -sh "$OUT"
echo "$NAME is ready: CITY=$ID TILES_DIR=data/$ID DATA_DIR=data/$ID npm run dev"
