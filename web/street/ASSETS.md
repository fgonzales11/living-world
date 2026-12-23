# Assets

## People (`models/people/`)

| What | Source | Licence | Credit |
| --- | --- | --- | --- |
| 14 adults, skinned, with their pictures: `m01 m03 m04 m06 m08 m12 bm02 bm04 f01 f02 f08 f13 bf01 bf03` (`.glb`, `_body.webp`, `_body_n.webp`, `_head.webp`, `_head_n.webp`, `_hair.webp`) | [Microsoft Rocketbox Avatar Library](https://github.com/microsoft/Microsoft-Rocketbox), `Assets/Avatars/Adults/{Male,Female}_Adult_NN` and `Assets/Avatars/Professions/Business_{Male,Female}_NN` (see `source` in `people.json`) | MIT | © Microsoft Corporation. Gonzalez-Franco et al., "The Rocketbox Library and the Utility of Freely Available Rigged Avatars", Frontiers in Virtual Reality, 2020 |
| Walks, runs, idles and a sitting pose (`clips.bin`, listed in `people.json`) | the same library, `Assets/Animations/all_animations_max_motextr_{xy,static}`: `{m,f}_walk_neutral_01`, `_walk_stroll_01`, `_walk_fast_01`, `_run_neutral_01`, `_idle_neutral_01`, `_idle_look_around_01`, `_sit_chair_idle_neutral_01` | MIT | as above |

Made by `tools/make-people.py` (Blender as a Python module, numpy, Pillow) from a checkout of the library: the shapes are reduced to three levels of detail
on 22 bones (fingers and face are baked into hand and head), the pictures to 1024 and 512 pixels as WebP, the clips to loops without their travel. The
people are generic adults in everyday and business dress: nobody real, no brand, no uniform of a force. The source FBX and TGA files are not kept here.
