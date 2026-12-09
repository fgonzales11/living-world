#!/bin/sh
# Miami is built as Tampa Bay is: from OpenStreetMap and tables of building footprints (bake.json names them), and nothing else for now.
# Run through `CITY=miami TILES_DIR=data/miami npm run bake`. The recipe and what it needs are described in cities/tampa/bake.sh.
set -e
: "${ROOT:?run this with: CITY=miami TILES_DIR=data/miami npm run bake}"
exec sh "$ROOT/cities/tampa/bake.sh"
