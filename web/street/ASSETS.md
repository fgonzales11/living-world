
## Vehicles (models/vehicles/*.glb)

sedan, hatch, suv, van, pickup, bus, roadster: this project's own work, modelled by `tools/make-vehicles.py` in Blender's Python API (generic shapes of no make,
no logos; number plates carry plain blocks instead of text). Nothing was taken from elsewhere: the Khronos CarConcept sample (CC-BY 4.0) was looked at as a
reference for quality only and none of its data is shipped. Licence: that of this project. The motorcycle (`src/bike.js`) is built in code, likewise our own design.
Rebuild with `/home/user/bpyenv/bin/python web/street/tools/make-vehicles.py [kind ...]`; look at them alone with `node web/street/tools/vehicle-shot.mjs out.png '[{"kind":"sedan"}]'`.
