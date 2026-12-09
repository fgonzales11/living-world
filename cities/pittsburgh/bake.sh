#!/bin/sh
# Pittsburgh is built as Tampa Bay is: from OpenStreetMap, tables of building footprints (bake.json names them) and open elevation data.
# Run through `CITY=pittsburgh TILES_DIR=data/pittsburgh npm run bake`. The recipe and what it needs are described in cities/tampa/bake.sh.
set -e
: "${ROOT:?run this with: CITY=pittsburgh TILES_DIR=data/pittsburgh npm run bake}"
exec sh "$ROOT/cities/tampa/bake.sh"
