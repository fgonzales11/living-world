# Assets

## People (`models/people/`)

| What | Source | Licence | Credit |
| --- | --- | --- | --- |
| 20 adults, skinned, with their pictures: `m01 m02 m03 m04 m06 m08 m12 m15 bm02 bm04 dm01 f01 f02 f06 f08 f11 f13 bf01 bf02 bf03` (`.glb`, `_body.webp`, `_body_n.webp`, `_head.webp`, `_head_n.webp`, `_hair.webp`) | [Microsoft Rocketbox Avatar Library](https://github.com/microsoft/Microsoft-Rocketbox), `Assets/Avatars/Adults/{Male,Female}_Adult_NN` and `Assets/Avatars/Professions/{Business_Male,Business_Female,Delivery_Male}_NN` (see `source` in `people.json`) | MIT | © Microsoft Corporation. Gonzalez-Franco et al., "The Rocketbox Library and the Utility of Freely Available Rigged Avatars", Frontiers in Virtual Reality, 2020 |
| Walks, runs, idles, talking, listening, a phone in the hand, waiting and a sitting pose (`clips.bin`, listed in `people.json`) | the same library, `Assets/Animations/all_animations_max_motextr_{xy,static}`: `{m,f}_walk_neutral_01`, `_walk_stroll_01`, `_walk_fast_01`, `_run_neutral_01`, `_run_fast_01`, `_idle_neutral_01`, `_idle_look_around_01`, `_idle_waiting_01`, `_gestic_talk_neutral_01`, `_gestic_listen_neutral_01`, `_cell_phone_textmessage`, `_sit_chair_idle_neutral_01` | MIT | as above |

Made by `tools/make-people.py` (Blender as a Python module, numpy, Pillow) and then `tools/pack-people.mjs` (meshoptimizer) from a checkout of the library: the shapes are reduced to three levels of detail
on 22 bones (fingers and face are baked into hand and head), the pictures to 1024 and 512 pixels as WebP, the clips to loops without their travel. The
people are generic adults in everyday and business dress: nobody real, no brand, no uniform of a force. The source FBX and TGA files are not kept here.
