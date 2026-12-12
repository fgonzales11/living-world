#!/bin/sh
set -eu

cd "$(dirname "$0")/.."
places=streaming/atlas-places.txt
count=$(awk 'END { print NR }' "$places")

while :; do
    printf 'Choose a place to stream (20 miles across unless shown):\n'
    awk -F '|' '{ printf "%3d) %s\n", NR, $6 }' "$places"
    printf '  0) Exit\nSelection: '
    IFS= read -r selection || exit 0
    case "$selection" in
        0) exit 0 ;;
        ''|*[!0-9]*) place= ;;
        *) place=$(awk -v number="$selection" 'NR == number { print; exit }' "$places") ;;
    esac
    if [ -n "$place" ]; then
        break
    fi
    printf 'Enter a number from 0 to %s.\n\n' "$count" >&2
done

IFS='|' read -r slug name lat lon half_width_km label <<EOF
$place
EOF
# Keep streamed data separate from existing baked cities.
city=$slug-streamed
sh streaming/place.sh "$city" "$name" "$lat" "$lon" "$half_width_km"

CITY="$city" TILES_DIR="data/$city" DATA_DIR="data/$city" VITE_OPEN_BROWSER=1 exec npm run dev
