#!/bin/sh
# All generic vehicles of an openx-assets checkout into the fleet's files, meshopt compressed:
#   sh web/street/tools/convert-openx-all.sh <openx-assets checkout> [folder holding node_modules/.bin/gltf-transform]
# Needs Blender as a Python module (pip install bpy), Pillow, and @gltf-transform/cli for the compression (left out when the second argument is).
here=$(cd "$(dirname "$0")" && pwd); out="$here/../models/vehicles"; n=0
for d in "$1"/src/vehicles/generic_*; do
  stem=$(basename "$d"); [ "$stem" = generic_suv_1965 ] && continue                    # (its grille is one maker's sign)
  kind=${stem#generic_}; year=${kind##*_}; kind=${kind%_*}; name="$kind$(echo "$year" | cut -c3-4)"; n=$((n + 1))
  python -I "$here/convert-openx.py" "$d/$stem.blend" "$name" "$(echo "KRTNLWHBDSGMP" | cut -c$n)$(echo "LTWBKMDRHNSGV" | cut -c$n) $((1047 + n * 613))" 2>&1 | grep triangles
  if [ -n "$KEEP" ]; then cp "$out/$name.glb" "$KEEP/$name.glb"; fi                             # (uncompressed copies, for render-vehicle.py: Blender as a module reads no meshopt)
  if [ -n "$2" ]; then "$2/node_modules/.bin/gltf-transform" meshopt "$out/$name.glb" "$out/$name.glb" --level medium > /dev/null 2>&1 || echo "not compressed: $name"; fi
done
