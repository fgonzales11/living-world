#!/bin/sh
# The Living Places site as a push to GitHub builds it on Vercel, whose project has this folder as its Root Directory
# (vercel.json here is that project's; the one at the top of the repository describes the baked cities). The tiles the
# site keeps are not in the repository, so the archive tiles.env names is fetched and checked first; tiles already made
# on this machine (npx tsx tools/live_tiles.ts) are used as they are.
set -eu
cd "$(dirname "$0")/.."
. live/tiles.env
T=.geo/live-tiles
if [ ! -f "$T/index.json" ]; then
  f=$(mktemp)
  echo "fetching $TILES_FILE"
  curl -fsSL --retry 3 -o "$f" "$TILES_URL/$TILES_FILE"
  sum=$( (sha256sum "$f" 2>/dev/null || shasum -a 256 "$f") | cut -d' ' -f1)
  [ "$sum" = "$TILES_SHA256" ] || { echo "the tile archive fetched is not the one tiles.env names" >&2; exit 1; }
  mkdir -p "$T"
  tar -xf "$f" -C "$T"
  rm -f "$f"
fi
# the site's address goes into the tags that need one: the project's own production address unless one is given
site=${PUBLIC_URL:-${VERCEL_PROJECT_PRODUCTION_URL:+https://$VERCEL_PROJECT_PRODUCTION_URL}}
PUBLIC_URL=$site DIST_DIR=live/dist npx vite build --config web/vite.live.config.ts
