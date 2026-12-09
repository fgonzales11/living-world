#!/bin/sh
# San Diego is built as Tampa Bay is: from OpenStreetMap and tables of building footprints (bake.json names them), and nothing else for now.
# Run through `CITY=san-diego TILES_DIR=data/san-diego npm run bake`. The recipe and what it needs are described in cities/tampa/bake.sh.
set -e
: "${ROOT:?run this with: CITY=san-diego TILES_DIR=data/san-diego npm run bake}"
exec sh "$ROOT/cities/tampa/bake.sh"
