#!/bin/sh
# Puts the tiles made on this machine (npx tsx tools/live_tiles.ts) where a build on Vercel fetches them: one archive,
# named by its hash, on the `live` release of the public tile repository, and tiles.env rewritten to name it. The
# site changes when tiles.env is committed and pushed. Needs gh, signed in.
set -eu
cd "$(dirname "$0")/.."
T=.geo/live-tiles
REPO=fgonzales11/si-city-tiles
[ -f "$T/index.json" ] || { echo "no tiles here: run npx tsx tools/live_tiles.ts first" >&2; exit 1; }
tmp=$(mktemp -d)
# nothing of this machine goes into the archive: no owner names, no extended attributes
if tar --version 2>/dev/null | grep -q bsdtar; then own="--uid 0 --gid 0 --uname root --gname root --no-xattrs"; else own="--owner=0 --group=0 --numeric-owner"; fi
# shellcheck disable=SC2086
COPYFILE_DISABLE=1 tar $own -cf "$tmp/tiles.tar" -C "$T" .
sum=$( (sha256sum "$tmp/tiles.tar" 2>/dev/null || shasum -a 256 "$tmp/tiles.tar") | cut -d' ' -f1)
name=living-places-tiles-$(echo "$sum" | cut -c1-10).tar
mv "$tmp/tiles.tar" "$tmp/$name"
gh release upload live "$tmp/$name" -R "$REPO" --clobber
printf 'TILES_FILE=%s\nTILES_SHA256=%s\nTILES_URL=https://github.com/%s/releases/download/live\n' "$name" "$sum" "$REPO" > live/tiles.env
rm -rf "$tmp"
echo "published $name: commit live/tiles.env and push to put it on the site"
