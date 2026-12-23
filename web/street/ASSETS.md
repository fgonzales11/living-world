
## Vehicles (models/vehicles/*.glb)

sedan, hatch, suv, van, pickup, bus: this project's own work, modelled by `tools/make-vehicles.py` in Blender's Python API (generic shapes of no make,
no logos; the number plates carry invented letters drawn with Liberation Sans, SIL OFL 1.1, as a picture inside each file). Licence: that of this project.
The motorcycle (`src/bike.js`) is built in code, likewise our own design.

concept.glb (the car one drives): "Car Concept" from the Khronos glTF Sample Assets (`Models/CarConcept`), © 2024 Darmstadt Graphics Group GmbH, model and
textures by Eric Chadwick, licensed under CC-BY 4.0 (https://creativecommons.org/licenses/by/4.0/legalcode). Changed by us (`tools/make-concept-car.mjs`): the
Khronos and 3D Commerce logos, the number plate, the lettering of the tyres and of the dashboard were removed; engine, pedals and other hidden parts dropped; the
meshes thinned and joined by material; textures made 1024 px WebP; meshopt compression.

Not shipped: openx-assets (bounverif, MPL-2.0 AND CC-BY-4.0). `tools/convert-openx.py` turns one of its .blend files into a file of the fleet when they are there;
add its authors here from its .xoma then. MPL-2.0 is not among the licences the brief allows without asking, and most of its models are named for real makes.

Rebuild with `/home/user/bpyenv/bin/python web/street/tools/make-vehicles.py [kind ...]`; look at them alone with `node web/street/tools/vehicle-shot.mjs out.png '[{"kind":"sedan"}]'`, path traced with `python web/street/tools/render-vehicle.py sedan.glb out.png`.
