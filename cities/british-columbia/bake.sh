#!/bin/sh
# British Columbia's south-west corner is built as Tampa Bay is: from OpenStreetMap, a table of building footprints (bake.json names it)
# and open elevation data. The frame lies across the border, so bake.json lists two extracts: British Columbia's and Washington's.
# Run through `CITY=british-columbia TILES_DIR=data/british-columbia npm run bake`. The recipe and what it needs are described in cities/tampa/bake.sh.
set -e
: "${ROOT:?run this with: CITY=british-columbia TILES_DIR=data/british-columbia npm run bake}"
exec sh "$ROOT/cities/tampa/bake.sh"
