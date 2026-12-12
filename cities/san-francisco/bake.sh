#!/bin/sh
# San Francisco with Santa Cruz is built as Tampa Bay is: from OpenStreetMap, tables of building footprints (bake.json names them) and open elevation data.
# Run through `CITY=san-francisco TILES_DIR=data/san-francisco npm run bake`. The recipe and what it needs are described in cities/tampa/bake.sh.
set -e
: "${ROOT:?run this with: CITY=san-francisco TILES_DIR=data/san-francisco npm run bake}"
exec sh "$ROOT/cities/tampa/bake.sh"
