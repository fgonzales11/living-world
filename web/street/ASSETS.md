# Assets of the street view that others made

Every file here may be used commercially, changed and passed on under the licence named with it.

## Animals

Source: [Microsoft Rocketbox Avatar Library](https://github.com/microsoft/Microsoft-Rocketbox), folder `Assets/Animals`. Licence: MIT. Credit: Copyright (c) 2020 Microsoft.

| File in `models/animals/` | Made from |
| --- | --- |
| `horse.glb` | `Horse_Brown_Saddle_01` |
| `shepherd.glb` | `Dog_GermanShepard_01` |
| `beagle.glb` | `Dog_Beagle_01` |
| `sparrow.glb` | `Bird_Sparrow_01` |
| `pigeon.glb`, `gull.glb` | `Bird_Sparrow_01`, given another shape and other colours |
| `mallard.glb`, `hen.webp` | `Bird_Duck_Male_01`; the coat of `Bird_Duck_Female_01` |
| `goose.glb` | `Bird_Goose_Grey_01` |

Changed by this project with `tools/make-animals.py` (Blender as a Python module): the skeletons put in order for `src/creatures.js`, finer and coarser shapes for near and far, pictures made smaller and saved as WebP, normal maps from the bump maps, and for the horse a mane, tail and forelock of locks of hair, whose picture the script draws. The movements are this project's own; the source has none.

The licence of the source (the people below come from the same library):

> MIT License
>
> Copyright (c) 2020 Microsoft
>
> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all
> copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
> SOFTWARE.

## People (`models/people/`)

| What | Source | Licence | Credit |
| --- | --- | --- | --- |
| 20 adults, skinned, with their pictures: `m01 m02 m03 m04 m06 m08 m12 m15 bm02 bm04 dm01 f01 f02 f06 f08 f11 f13 bf01 bf02 bf03` (`.glb`, `_body.webp`, `_body_n.webp`, `_head.webp`, `_head_n.webp`, `_hair.webp`) | [Microsoft Rocketbox Avatar Library](https://github.com/microsoft/Microsoft-Rocketbox), `Assets/Avatars/Adults/{Male,Female}_Adult_NN` and `Assets/Avatars/Professions/{Business_Male,Business_Female,Delivery_Male}_NN` (see `source` in `people.json`) | MIT | © Microsoft Corporation. Gonzalez-Franco et al., "The Rocketbox Library and the Utility of Freely Available Rigged Avatars", Frontiers in Virtual Reality, 2020 |
| Walks, runs, idles, talking, listening, a phone in the hand, waiting and a sitting pose (`clips.bin`, listed in `people.json`) | the same library, `Assets/Animations/all_animations_max_motextr_{xy,static}`: `{m,f}_walk_neutral_01`, `_walk_stroll_01`, `_walk_fast_01`, `_run_neutral_01`, `_run_fast_01`, `_idle_neutral_01`, `_idle_look_around_01`, `_idle_waiting_01`, `_gestic_talk_neutral_01`, `_gestic_listen_neutral_01`, `_cell_phone_textmessage`, `_sit_chair_idle_neutral_01`, and those in the list `MORE` of `tools/make-people.py` (other ways to talk, listen, nod, laugh, think, wait and look about, a wave, a call, a photograph, a cup, a bag, an umbrella, and movements while sitting) | MIT | as above |
| The words people say (`voices.bin`, listed in `voices.json`) | spoken by the speech model [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache 2.0) with six of its voices, through `tools/make-voices.py`; no person was recorded for them |

Made by `tools/make-people.py` (Blender as a Python module, numpy, Pillow) and then `tools/pack-people.mjs` (meshoptimizer) from a checkout of the library: the shapes are reduced to three levels of detail
on 22 bones (fingers and face are baked into hand and head), the pictures to 1024 and 512 pixels as WebP, the clips to loops without their travel. The
people are generic adults in everyday and business dress: nobody real, no brand, no uniform of a force. The source FBX and TGA files are not kept here.

## Vehicles (models/vehicles/*.glb)

The cars and the van of traffic and of the kerb (compact07, hatchback07, hatchback11, sedan90, sedan91, sedan94, sedan95, sedan98, sedan99, sedan03,
van92, wagon80 .glb): the `generic_*` vehicles of openx-assets (https://github.com/bounverif/openx-assets, `src/vehicles/generic_<kind>_<year>`),
© 2026 Dogan Ulus (Boğaziçi University), derived from models © 2020–2025 Daniel Zhabotinsky (https://sketchfab.com/DanielZhabotinsky) licensed under
CC-BY-4.0. Licence of the files as we took them, by each one's `.xoma` and the repository's README: MPL-2.0 AND CC-BY-4.0
(https://www.mozilla.org/MPL/2.0/, https://creativecommons.org/licenses/by/4.0/). The thirteen name no other licence. Twelve are shipped: generic_suv_1965 is left out, its upright slotted grille being one maker's sign.
**Changed by us** (`tools/convert-openx.py`, `tools/convert-openx-all.sh`): turned into GLB with three levels of detail (thinned meshes), one wheel kept and
drawn four times, brake calipers and their number plates left out and plates of invented letters put on, a plain seated driver and (sedans) a taxi sign added,
their materials sorted into ours (paint that takes any colour, glass, bright metal, dark trim, lamps), meshopt compression. These files stay under MPL-2.0;
their source form is the `.blend` files of the repository named above, and our changes are the two scripts here. No make is named and no badge is on them.

bus.glb: this project's own work, modelled by `tools/make-vehicles.py` in Blender's Python API (a low-floor city bus of no make and no operator; its display shows the number 42 in dots; the people in it are those of `models/people`, see above). The same tool
still holds our own sedan, hatchback, SUV, van and pickup, which are no longer shipped. The plates' letters are drawn with Liberation Sans (SIL OFL 1.1) as a
picture inside each file. Licence: that of this project. The motorcycle (`src/bike.js`) is built in code, likewise our own design.

spacecar.glb (the space car of the Futuristic basemap, flown and in the traffic overhead): this project's own work and design, of no make, modelled by `tools/make-spacecar.py` in Blender's Python API. Licence: that of this project.
Rebuild with `python web/street/tools/make-spacecar.py /tmp/spacecar-raw.glb`, then pack it with `tools/pack-spacecar.mjs` (its first lines say how).

concept.glb (the car one drives): "Car Concept" from the Khronos glTF Sample Assets (`Models/CarConcept`), © 2024 Darmstadt Graphics Group GmbH, model and
textures by Eric Chadwick, licensed under CC-BY 4.0 (https://creativecommons.org/licenses/by/4.0/legalcode). Changed by us (`tools/make-concept-car.mjs`): the
Khronos and 3D Commerce logos, the number plate, the lettering of the tyres and of the dashboard were removed; engine, pedals and other hidden parts dropped; the
meshes thinned and joined by material; textures made 1024 px WebP; meshopt compression.

Rebuild with `python web/street/tools/make-vehicles.py [kind ...]` (Blender as a Python module: `pip install bpy`, and Pillow); look at them alone with `node web/street/tools/vehicle-shot.mjs out.png '[{"kind":"sedan"}]'`, path traced with `python web/street/tools/render-vehicle.py sedan.glb out.png`.
