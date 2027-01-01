# Changes to HakoniwaCity

This folder is [HakoniwaCity](https://github.com/ntakafumi/hakoniwa-city) 0.3.0 by Takafumi Nakanishi (MIT, see `LICENSE` and `NOTICE.md`), without its
single-file build, media, Colab notebook and the character Takanyan. Changed here:

- **Any country's streets.** `src/dress.js` (new) and the presets `north-america`, `europe` and `world-city` (new): the side of the road, signals, stop, speed and crossing signs, hydrants,
  post boxes, shop signs in the country's language, churches, and none of the things only a Japanese street has. Used in `buildings`, `scatter`, `textures`, `shop-signs`,
  `shop-print`, `ground`, `rails`, `road-graph`, `sim-export`, `spec`, `world` and `style/street-finish`. Japanese presets look as they did.
- **Its map can come from outside.** `src/app.js`: `HAKONIWA_START.source`, `.look` and `.onTown`, `hakoniwa.enter(raw, shift)`, assets given as functions; `src/play.js`: `setWorld(next, { shift })`.
- **Someone to walk as.** `src/walker.js` (new) in place of the capsule.
- **The `code` style** (`HAKONIWA_START.style: 'code'`), for the Matrix basemap. `src/style/code-look.js`, `src/code-signs.js`, `src/rider.js` and `src/ride.js` (new); used in `play` and
  `style/post-pipeline`; `src/walker.js` can be dressed and can sit; `src/world.js` hands out its `lots`. Without it nothing changes.
- **The next town is built without stopping this one.** The heavy builders (`spec`, `surface`, `buildings`, `ground`, `scatter`, `mesh`, `world`, `style/street-light`,
  `style/wall-visibility`) are generators that stop often; the old functions run them straight through (`src/steps.js`, new). `hakoniwa.prepare(raw, shift)` runs them between the frames,
  sends the result to the graphics card, and `enter` then only swaps. `src/ground-update.js` paints ahead at speed. With `raw.origin`, lamps, poles and trees are counted from a point
  common to neighbouring squares (`walkEven`, `chances` in `src/geo.js`), and a building's `seed` may come with the map.
- **Others about, and something to ride.** `src/traffic.js` (cars and people as arithmetic, on the lanes of `road-graph`), `src/street-life.js` (their drawing, instanced) and `src/mounts.js` (a car and a
  horse), all new; `src/ride.js` drives all three mounts, `src/play.js` lets one choose in any style (`game.ride`, `game.life`). `src/scatter.js` lends the shapes of its parked cars, `src/world.js` its road graph.
- **Roads meet smoothly on hills.** `src/surface.js`: a road may be as steep as the land it lies on, and `easeJunctions` brings the paving round every meeting into one surface.
- **Trains and streetcars glide.** `src/rails.js`: a car is placed between the track's one-metre points, not at the nearest one, and rides over short ledges in the street as on springs.
- **Suspension and cable-stayed bridges.** `src/hung-bridges.js` (new): towers and cables that come with the map (`raw.hung`), stood on the town's own deck. Used in `spec` and `world`.
- **Levels of realism.** `src/style/quality.js` (new) in place of `style/frame-budget.js` and of "Run lighter": four levels, a separate reach for vegetation, and a step down when it is slow.
- **People, vehicles and animals of real shape.** `src/people.js`, `vehicles.js`, `vehicle-kinds.js`, `animals.js`, `creatures.js`, `animal-models.js`, `gaits.js`, `horse.js` and `bike.js`
  (new), with files in `models/` made by `tools/` from the sources in `ASSETS.md`. Each has levels of detail and is drawn many at a time.
- **Vegetation near and far.** `style/grass.js`, `land.js`, `shrubs.js` (new); trees by kind with leaves near, and their own pictures far away, out to 1.5 km.
- **The land goes on outside the square.** `src/beyond.js`, `style/around.js` (new): real ground, water and mapped buildings round about, from `raw.outside` and `raw.around`.
  Where few houses stand it has the tone of open country (`settledField`, `openTone`), in a town that of streets and yards (`townTone`), and no houses are made up behind open country. It does not thin out into the sky, so that no house
  stands on nothing, and among hills (`reliefOf`) the haze is lighter; from one square into the next that changes over some seconds. In rain the far hills are no lighter than the sky (`fog.tone`), the bed
  of the water has the tone of its shore in every weather (`bankTone`), a wet street gives back the sky (`style/edge-pavement.js`), and where the map's picture of the water ends the sea goes on as the ground does.
  Round a square that has no water of its own, a river or the sea is painted on that land along the mapped shore (`paintBeyond` in `style/water.js`).
  It is drawn from the farthest ring inwards, and a hem closes the gap along the square's edge.
- **No blinking.** Depth runs from 1 near to 0 far in floating point (`style/depth.js`, new), walls that share a plane are drawn over one another in a set order, and small details fade with distance.
- **Water** has swell, foam, a shore, a visible bed and reflections by level (`style/water.js`).
- **Heights.** `surface.js`, `approach.js`, and `elevated.js`, `waterline.js`, `quays.js`, `footing.js`, `standing.js` (new): roads, bridges and their ramps are fitted together; the sea is one level; a building the map puts in the water stands on a deck or is left out.
- **three.js 0.187.** The paint shader's `vColor` is a `vec4`, and shadows use `PCFShadowMap`.
- **Cars along the kerb** (`src/kerb-parking.js`, new; chosen and drawn in `src/street-life.js`): only where a whole car fits between kerb and lane. Those that stand near are carried into the next
  square as the same cars in the same paint (`carryKerb`, `joinKerb`), and between looks one that stands stays until it is left well behind (`chooseSlots`).
- **Walkers mind each other.** `src/traffic.js`: those who walk go round whoever stands about (`town.still`, the standing people of `people.js`) and past whoever comes the other way, never off the pavement.
- **Benches and play equipment** stand in the same places in every square that shows a park (`src/park-things.js`, new), and whoever sits keeps the seat only where the next square has it too.
- **Wind, and a line brought down.** `src/life.js`: how hard it blows (`wind`, from `conditions.wind`, which `HAKONIWA_START.wind` sets) is read by the sway of trees (also far off, `style/foliage.js`),
  by the grass and by what flies in the air; a strong wind tears leaves off in any season. `src/incident.js` (new; `raw.incident`, used in `spec` and `world`): a limb off a tree has brought down
  one of the three conductors of an overhead line (poles with crossarms and pin insulators), whose live end arcs on the ground.
- **Hung bridges past the square** (`src/hung-bridges.js`) stand on the deck as the map has it, high over the sea, and always on the upper of two decks; the cables no longer go up and down with the shore at the square's edge.
- **The same in the next square.** Whatever is made up for a town is counted from `raw.origin` (`src/same-place.js`, new; along a street in `walkEven`, by one of 128 fixed directions): seats and who sits in them, weeds, pots, rocks, reeds, lids, signs, lamps and the cars of car parks.
- **Memory.** `src/style/lighten.js` (new): big shapes and wall pictures leave the page once the graphics card has them, and are read back from the card for a GLB; big shapes are split, so none takes long to send.
  When the browser takes the graphics context away, the street opens afresh where one stood.
- **Beaches come down to the water.** `src/strand.js` (new; used in `surface` and `beyond`): the sand falls to the mapped shoreline as gently as a beach does, and the bed goes on down from there. Streets, squares, piers and
  cliffs beside it keep their height, with a bank down to the sand; loose ground between sand and water comes down as well, and sand that a paved shore parts from the water stays. Past the square the sand runs on (`beyondField`), the far
  shoreline follows the map more closely (`raw.outside.shore`), and the ground under its edge (`world`) closes the gaps through which one saw the bed.
  The sea out there stands at the level its sand came down to, also where next to none of it lies inside the square; a lagoon behind the beach or a fountain at the edge does not lift it. Mapped roads and bluffs out there keep their height.
- **Seas below zero, and piers.** `src/waterline.js` takes the sea's level from its own shore (Baku lies below zero); `src/quays.js` gives a pier one unbroken edge and keeps it level to its end.
- **People with something to do, and sound.** `src/manners.js` (new; used in `traffic`, `people`, `street-life`): errands, stops, pairs, turns in a talk, sitting down and getting up, a berth for a live wire; more recorded movements in
  `models/people/clips.bin`; cups, bags, telephones and umbrellas in hand. `src/soundscape.js` (new; used in `play`, `app`): the sound of the street, made in the browser. Tests: `tests/manners.mjs`, `tests/sound.mjs`; `tools/hear.mjs` measures the sound.
- **People who go somewhere.** `src/wayfinding.js` (new; used in `traffic`): the pieces of pavement and path one can walk, in both directions, and what leads on from each. `src/traffic.js`: trips from door to door, twos and threes, varied pace and
  line, cut corners, fear by degrees, little thought for whoever is far off; `src/manners.js`: needs, nerves, words; `src/people.js`: about half as many people, few who stand, shelter, running, the head before the body; `src/buildings.js` notes
  shop fronts and awnings (`simWindows`, `simAwnings`); `src/soundscape.js` plays the words of `models/people/voices.bin` (`tools/make-voices.py`, new).
- **The Santa Cruz Beach Boardwalk, with a roller coaster to ride.** `src/boardwalk/` (new; used in `world`, `play`): the Giant Dipper from surveyed track, its timetable, its timbers, the rides beside it, the buildings that make room for it, and
  the seat (`game.coaster`); its chain, wheels and riders in `src/soundscape.js`. Test: `tests/boardwalk.mjs`. See `docs/BOARDWALK.md`.
- **Traffic as it usually is.** `src/flow.js`, `src/flow-data.js`, `src/town-flow.js` (new; used in `traffic`, `street-life` and by the map): how many vehicles are about, how fast they go, what they are and which roads they take, by place, hour, day of
  the week, month, holiday and weather; `src/style/quality.js`: more cars at most (36 at `ultra`). `HAKONIWA_START.date` says which day it is. See `docs/TRAFFIC.md`.
- **Planes overhead.** `src/play.js`: `game.sky`, called before each picture, may turn the eye for that picture alone; `game.scene`, `game.planeHeard`. `src/soundscape.js`: the rumble of the nearest plane. The planes themselves are the
  site's own (`web/src/street/overhead.ts`).
- **The `future` style** (`HAKONIWA_START.style: 'future'`), for the Futuristic basemap. `src/style/future-sky.js` (the sky), `src/future-city.js` (lit edges, screens, kerb lights, craft) and `src/style/screen-pictures.js` (shared with the
  map), all new; used in `play`, `app` and `style/post-pipeline`. Always night; no poles or wires; the eye may look up. Everything is counted from `scene.origin`, and craft fly on into the next square, each stream at a height free of ground, houses, bridges and other streams (`laneSteps`). Without it nothing changes. Test: `tests/future-city.mjs`.
- **A space car to fly**, in the `future` style only (`4`, `game.ride.choose('spacecar')`). `src/spacecar.js` (the craft, its materials and lights, and the plainer forms `craftLevel` gives the traffic of `future-city`), `src/flight.js` (how it flies and
  lands), `src/airspace.js` (what is solid at which height) and `src/roof-picture.js` (roof heights, read from a picture taken from above), all new; `src/play.js`: getting in and out, the camera, keys, going on into the next square in the air;
  `src/rails.js` notes its viaducts (`userData.raised`); `src/traffic.js`, `people.js`, `street-life.js`: who flies overhead stops nobody; `src/soundscape.js`: its hum. Model: `models/vehicles/spacecar.glb` (`tools/make-spacecar.py`,
  `tools/pack-spacecar.mjs`). Test: `tests/flight.test.ts` at the top of the repository.
- **The sun, the moon and the seasons of the place**, shared with the map. `src/almanac.js` (new): the ephemeris and the year's leaves, moved here from the map's `sky.ts`. `applyConditions` takes `place: { lat, lon, date, tz, country }` and the season `actual`; the weathers
  `fog`, `lying` and `lying-cloudy` are new; `src/style/sky.js`: the moon's phase, and none when it is down; `src/app.js`: `HAKONIWA_START.live`, `tz` and `actual`, the light panel, and a town built again as the light changes. Without `place` nothing changes. Test: `tests/almanac.test.ts` at the top of the repository.
