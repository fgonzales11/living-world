# The Santa Cruz Beach Boardwalk

The Giant Dipper and the rides beside it are modelled at their real place and size, in the street view (where one can ride) and on the living map. Nothing is downloaded for them: the shapes are worked out in the browser
from `web/street/src/boardwalk/data.js` (27 KB).

## What is measured and what is not

| From a survey or the map | Made by rule or by eye |
|---|---|
| The track in plan: OpenStreetMap (ODbL) | Every timber: posts, braces, walkways and lamps are placed by rule along the track |
| The track's height and bank, the bare ground, and the heights of 57 buildings: U.S. Geological Survey 3DEP lidar, `CA_SantaCruzCounty_2020` (public domain) | The station front, the trains, the riders and the colors |
| Where the Sky Glider, Double Shot, Sea Swings and Ferris wheel stand, and how high they are | How those rides look and turn |

The first 90 m after the station run through a closed tunnel that no survey from the air can see. Its course is the map's; **its heights are an estimate**, kept just above the ground.

The circuit is 810 m long and its top 26 m above sea level. The speed is worked out from the height, with the losses of a wooden track: 7.6 km/h on the chain, at most about 67 km/h, a lap of 108 s (the real ride: 1:52).
Two trains run half a round apart.

## Room for it

The map has buildings drawn right where the coaster stands. `clearing.js` leaves out the three that are the coaster's own outline, and any other that lies mostly under the track, so a new map release with other ids does not bring them back.
A building that only reaches into the way is cut back to the edge of it. The rest keep their outline and get their surveyed height. Both pages do this as they read the map (`web/src/street/raw.ts`, `web/src/stream/source.ts`),
so the minimap, shadows and walking agree with what one sees. Trees, lamps and other things invented by rule stay out too.

`node web/street/tests/boardwalk.mjs` goes round the whole track and checks that no timber, no other stretch of track and not the ground comes within a train's reach, that the trains never meet, and that the footpath under the track stays open.

## Where things are

| `web/street/src/boardwalk/` | |
|---|---|
| `data.js` | the measurements, in metres east and north of `at` and above the sea (NAVD88) |
| `track.js` | the curve of the track, the timetable, and the room a train needs |
| `parts.js` | the timbers, the station front, lamps and what one bumps into |
| `model.js` | the meshes, the trains and the other rides |
| `clearing.js` | the buildings that make room |
| `street.js`, `aboard.js` | its place in the street view, and the ride |

`web/src/stream/boardwalk.ts` puts the same model on the map, in the map's own light.

This is an unofficial likeness. The Santa Cruz Seaside Company, which owns the Boardwalk, has no part in it.
