# Entering a city

`npm run live` serves two pages: the map of any place (`index.html`, see [streaming](../streaming/README.md)) and its streets (`street.html`).

- **From the map:** the door in the toolbar, or `E`, enters at the middle of the view, in the map's own light, weather and season, previews included. **← Map** goes back to where the walk ended.
- **From the search:** "Enter" beside any result goes straight to its streets.
- **By address:** `street.html?at=48.8570,2.3590&name=Paris`, with `&size=` (100 to 1000 m, 500 unless told otherwise), `&hour=18.5` (or `now`, which follows the clock there), `&tz=Europe/Paris`, `&weather=clear|after|cloudy|rain|snow|fog|lying|lying-cloudy`, `&season=actual|spring|summer|autumn|winter`,
  `&wind=calm|breeze|windy|gale` (or a number: 1 is the usual breeze), and `&incident=downed-line` (below).

Walk with WASD or the arrows, Shift to run, Space to jump, drag to look. "About" lists the controls, what one can ride and the map's sources. "Town" opens HakoniwaCity's own controls: time, weather, season, finish, one's own
character (GLB), photographs and video, and exports. On a phone or a tablet a stick at the lower left walks (pushed all the way, it runs) or rides, the button at the lower right jumps or brakes,
and a finger anywhere else looks round. While one goes on, the next square is fetched and built between the
frames of this one, and takes its place in one frame when it is ready.

**The small round map** at the upper right shows the streets, buildings, water and green within 125 m, with the names of the streets, and oneself in the middle. It turns with the view: what is ahead is up, and N on its rim
is north. Press it to open a larger north-up map. Drag to pan, use the wheel or zoom buttons, then select a destination and confirm with Yes. No keeps you browsing. It is hidden while the Town panel is open and in photo mode.

**How real it looks.** It starts at the finest of four levels, *ultra-realistic*, and goes down one level by itself whenever the frames come too slowly for a few seconds. "Realism" in the Town panel
chooses a level, and the box under it stops the stepping down; "Trees and plants up to" sets how far vegetation is drawn, apart from the level. All are kept for the next visit. A phone or tablet, and a computer without a
graphics card, start at *low*. The levels are one table, `QUALITY` in `web/street/src/style/quality.js`:

| | ultra | high | medium | low |
|---|---|---|---|---|
| People (walking and standing), cars, animals about at once | 17 + 5, 14, 12 | 11 + 4, 10, 8 | 7 + 2, 7, 4 | 4 + 1, 5, 2 |
| Finest shapes within | 45 m | 28 m | 16 m | 8 m |
| Trees in some form, leaf by leaf, standing grass | 1500, 160, 60 m | 900, 90, 35 m | 600, 50, 20 m | 350, 25, 8 m |
| Water | light on the bed | breaking crests | swell and foam | a rippled sheet |

**On the Matrix basemap** the streets have a look of their own (`&basemap=matrix`): always a wet night, with walls, ground and sky written over in running characters, a black road, and lit signs
on the fronts. One starts on the motorcycle there; everywhere else, on foot. The rider (Wren, in charcoal armored gear with silver panels), the characters and the signs are this project's own.

**On the Futuristic basemap** too (`&basemap=futuristic`): great ribbons of light, golden stars and a glowing horizon overhead, with lines of light along the edges of buildings and kerbs, screens on the
fronts, and small craft passing over the streets. It is always night there, on a wet street unless the map or the address says rain or snow, so the hour can't be changed. The poles and wires along the street
are left out, and the eye starts low so that the sky is in view; drag down to see more of it. The sky is one picture painted when the page opens and then slowly turned, which costs about as much as the ordinary one.

The craft are few, and each stream of them keeps to one level height of its own: at least 20 m over the ground and any bridge, over the roofs it passes close to, and never at the height of a stream it meets.

**One of them can be flown**: `4`, or "Space car" in About, on this basemap only. It takes off by itself when one gets in. W and S fly forward and back, A and D turn, Shift goes faster (34 m/s at most instead of 22), Space or `E`
climbs and `Q` goes down; let go, and it hovers where it is. `F`, or another ride's key, lands it on the nearest ground with room for it. Where there is none, over the sea for instance, it says so and stays up. It never goes through anything:
ground, water, houses and roofs, bridges with their towers and cables, viaducts and trees are solid to it, and the other craft give way. It goes no higher than 170 m over the highest roof (or the ground, where that is higher), and flies on from one square into the next.
On a phone the stick flies, and two buttons at the right go up and down. The craft is this project's own design, and the traffic overhead has the same shape in plainer forms.

**Something to ride**, in every city and on every basemap: `1` motorcycle, `2` car, `3` horse, or their buttons in About (and `4`, the space car, on the Futuristic basemap: above). W and S go and brake, A and D steer, Shift goes faster. Space
stops the motorcycle and the car hard, and makes the horse jump. `F` gets off and on again; what one rode stays where it was left, and when that is far away `F` brings it. The car needs a street wide
enough for it. The motorcycle (the Moth) is this project's own design; the car and the horse come from
free libraries ([who made what](../web/street/ASSETS.md)).

**Others about.** Cars, people and animals near the one who plays, as many as the level above allows and at most four, three and one on a phone. The cars keep to the lanes and the country's side of the road, wait at
red lights and level crossings, take a junction one at a time and stop for whoever is in the way. Others stand along the kerb where a whole car fits between kerb and lane; they stay the same cars in the same
places when one walks on into the next square, and none comes or goes close by. The people walk round their block, step aside, go round whoever stands about and pass each other on the right. All are invented; none stands for anyone real.

**What people do.** People come out of a door, go somewhere, and go in at another; most of those who are out are on their way, and only a few stand or sit. A map draws a pavement or a path in short bits, some of them over
a road; `web/street/src/wayfinding.js` cuts them to what can be walked and joins their ends, so that nobody turns round where a bit stops, and people choose among the ways that lead on, rather one they have not been along. They do not cross roads and never walk on one, not along its edge either: where a street has no pavement nobody walks.
Everyone has an errand, by the hour and the weather (`web/street/src/manners.js`): to work, shopping, a stroll, home, on the telephone. It sets how far and how fast they go, what they carry (a cup, a shopping bag, a telephone, an umbrella in the rain) and
how their needs grow: for a rest, a look at the shops, company, something to see to. What the street has to offer meets them: a bench (some read their telephone there), a shop window, a bus stop, a friend, and in the rain, for whoever has no
umbrella, an awning. Some walk in twos and threes. Nobody walks like a ruler: pace and line vary a little, corners are cut, the head turns before the body, and people step aside early for each other and for the visitor.

What frightens them does so by degrees: they look, they stop and step back, they run, to a door if there is one; others who hear it look round; and for some twenty seconds afterwards they walk faster and look over their shoulder. That is so for a
vehicle that is ridden at them or along the pavement. Near a wire that is down they stop, look, and turn back ten metres off. Whoever is walked into, startled or greeted may say a word or two (heard, not written; in English where that
is spoken, elsewhere only an exclamation), nobody twice within half a minute. Beyond 45 metres (28 on a phone) people are only moved along their way. Nobody stands in a road, as before.

**Planes overhead.** The planes in the sky are the real ones, in every city: where the map's own feed says they are now ([how](../streaming/README.md#planes-and-ships)), at their true size, height and bearing, in the colours of
their airline. The view looks along the street, so `L` looks up: at the plane that is largest to the eye, drawn nearer as through binoculars, with its flight, make, height and direction at the top; `L` again goes to the next.
Walking, dragging or Esc ends it. "In the sky now" in About lists them, also on a phone; one that stands behind a building, by the map's heights, cannot be chosen. At night they carry their lights. Two things are drawn by rule and
not reported: the lights' flashing, and a trail behind a jet above 8,500 m in clear weather. Low ones can be heard. The hour and the weather of the street may be set to anything; the planes are always those of this moment. Where nobody has a receiver there are none.

**Sound.** The street can be heard, quietly: traffic, the wind and the leaves, rain, water near by, birds in the morning, crickets on a warm evening, people who talk, footsteps on the ground there is, trams, whatever one rides, and the arc of a
downed line. It is made in the browser out of noise and tones (`web/street/src/soundscape.js`); only the words people say are fetched (half a megabyte, when the first of them comes near): a speech model spoke them beforehand (`web/street/tools/make-voices.py`). A browser lets a page be heard only after a click, a touch or a key, so it begins then. *Sounds of the street* in the
settings panel makes it louder, softer or silent, and is remembered. `node web/street/tools/hear.mjs [folder]` measures fourteen scenes without loudspeakers and writes them as .wav files.

## Light and season

The street and the map go by one almanac (`web/street/src/almanac.js`): where the sun and the moon stand over the place on that day, when the lamps come on, and how far the year has come in leaf, blossom, autumn colour and grass. So a winter afternoon
is dark when the sun has set there, and trees are bare until late April in Boston and green in January in Sydney. The colours of each hour are the street's own (`DAY_KEYS` in `atmosphere.js`), chosen by the sun's height instead of the clock.
"Town" opens with the map's light panel: Real time, the hour, and the season and weather previews. In Real time the sun moves every 20 seconds, and when the light has changed enough the town is built again beside the one on the screen; on a phone,
which holds one town at a time, that waits for the next square. Snow that lies without falling is `lying`. Leaves follow the latitude only: a mild coast is given the same bare winter as the map gives it. The Matrix and Futuristic streets keep their own night.

## A windy day, and a line brought down

`&wind=` sets how hard it blows. Trees sway further and faster and lean away from the wind, grass lies over, the trees far off move with the near ones, and from `windy` up torn leaves fly
through the air in any season that has leaves. The wind always blows the same way, towards the east-south-east (`WIND_DIR` in `web/street/src/life.js`).

`&incident=downed-line` puts an accident where one enters: a limb has broken off a tree and brought down one of the three conductors of an overhead distribution line. The live end lies on the ground and arcs, with a
flickering blue-white light, sparks that fall and skip, a little smoke and a scorched patch; it burns, gutters and goes out for a moment, again and again. The other two still hang from the insulators on the crossarm and the pole top, and swing
with the wires of the next spans. One arrives standing back from it, looking at it. It comes with `wind=windy` unless the address names another wind.

```
street.html?at=38.5788,-122.5797&name=Calistoga&size=300&weather=cloudy&wind=gale&incident=downed-line&line=38.5788,-122.5800;38.5788,-122.5790
```

`&line=` gives two points the line runs through (latitude,longitude;latitude,longitude); without it the line follows the nearest street. A line given down the middle of a street is moved to its
verge. The poles (44 m apart), the tree and the limb are placed by rule, not surveyed, and the street's own invented poles and wires are left out round about. It is not on the Matrix basemap.
Only the picture is made: nothing is worked out about the fault itself. `web/street/src/incident.js` lays it out (`layIncident`, arithmetic only) and builds it (`buildIncident`);
`web/street/tests/incident.mjs` checks both without a browser.

## Santa Cruz's Boardwalk, and a ride on the Giant Dipper

`street.html?ride=giant-dipper` opens the Santa Cruz Beach Boardwalk in the front seat of its wooden roller coaster. On foot, the button *Ride the Giant Dipper* (or `R`) appears near its station; on board, `C` changes between
the seat and a view from outside, dragging looks around, and `F` gets off. A ride is one lap, a little under two minutes, and puts one down where one got on. How it was made, and how the map's buildings make room for it:
[BOARDWALK.md](BOARDWALK.md). It is not on the Matrix basemap.

## What is real and what is invented

| From the map | Invented by rule |
|---|---|
| Outlines, heights and roofs of buildings, where they are recorded | Windows, doors, interiors, and heights that are not recorded |
| Streets, paths, crossings, bridges, railways, water, parks, trees, signals and stops | Road widths, markings, parked cars, most street furniture |
| Names and trades of shops that are mapped | Other shops and their signs |
| Terrain | Weather and light, unless the map passes them on |
| Planes in the sky (live) | Their lights and trails |
| | On the Futuristic basemap: the sky, the lit edges, the screens and the craft |

It is an impression of the place, not a survey: a building has the right shape and position, not its real face.

## Where things are

| | |
|---|---|
| `web/street.html`, `web/src/street/enter.ts` | the page, and the walk from one square into the next |
| `web/src/street/walk.ts` | when the next square is asked for, and where |
| `web/src/street/raw.ts`, `reader.ts`, `town.worker.ts` | Overture tiles → HakoniwaCity's `raw.json`, read in a worker |
| `web/street/src/steps.js`, `prepare` in `app.js`, `background` and `ready` in `play.js` | building the next square a few milliseconds at a time |
| `web/src/street/minimap.ts`, `plan.ts` | the small round map, and what it draws past the square's edge |
| `web/src/street/terrain.ts` | the ground |
| `web/src/street/overhead.ts`, `sightline.ts` | the live planes: asking, drawing and looking up at them; where each is and whether a building hides it |
| `web/src/street/region.ts` | a country's preset, side of the road and language |
| `web/src/ui/enter.ts` | the button on the map |
| `web/street/src/style/code-look.js`, `code-signs.js`, `rider.js` | the Matrix streets: the writing, the signs, the rider |
| `web/street/src/style/future-sky.js`, `future-city.js`, `style/screen-pictures.js` | the Futuristic streets: the sky, the lights, screens and craft, and the pictures on the screens (the map's too) |
| `web/street/src/ride.js`, `mounts.js`, `rider.js` | how each mount goes, the car and the horse, the motorcycle |
| `web/street/src/spacecar.js`, `flight.js`, `airspace.js`, `roof-picture.js` | the space car: how it looks, how it flies, what is in its way at a given height, and how high the roofs are |
| `web/street/src/manners.js`, `soundscape.js` | what people are about, need, fear and say, and what one hears |
| `web/street/src/wayfinding.js` | how people find their way along pavements and paths |
| `web/street/src/traffic.js`, `street-life.js` | the cars and people about: where they go, and how they are drawn |
| `web/street/src/kerb-parking.js` | the cars along the kerb: where one may stand, which stand near, and how they are carried into the next square |
| `web/street/src/people.js`, `vehicles.js`, `animals.js`, `creatures.js` | their bodies: files, levels of detail, movement and light |
| `web/street/src/style/quality.js` | the levels of realism |
| `web/street/src/beyond.js`, `style/around.js` | the land and the mapped buildings outside the square, seen but not entered |
| `web/street/src/style/grass.js`, `land.js`, `shrubs.js`, `water.js`, `depth.js` | grass, lawns, shrubs, water, and how depth is read |
| `web/street/src/park-things.js` | where benches and play equipment stand: the same places in every square |
| `web/street/src/incident.js`, `incidentIn` in `web/src/street/walk.ts` | a line brought down by a broken limb: where it is put, how it is drawn, how the arc burns |
| `web/street/src/boardwalk/`, `web/src/stream/boardwalk.ts` | Santa Cruz's Boardwalk and the Giant Dipper: at street level, and on the map |
| `web/street/tools/` | how the models were made from their sources; `check-heights.mjs` counts bad heights in the 29 places of `height-places.mjs`; `shared-ground.mjs` compares what two neighbouring squares show in the same places, `pier-edges.mjs` counts gaps in pier edges, `context-check.mjs` takes the graphics context away and looks whether the street comes back; `walk-check.mjs` measures memory and long steps on a walk |
| `tools/street-shot.mjs` | takes pictures of the street view, also without a graphics card (`CHROMIUM` names the browser if Playwright's own is not installed) |
| `web/street/` | HakoniwaCity 0.3.0, with [our changes](../web/street/CHANGES.md) |

`npm test` covers the first group and `npm run test:street` HakoniwaCity's own suite. To add a country, or a language for the invented signs: `region.ts`, and `WORDS` in
`web/street/src/dress.js`. Languages now: English, French, German, Italian, Portuguese, Spanish and Japanese; elsewhere the invented signs are in English and the mapped names in their own script.

## Limits

- Overture keeps a release for about two months. When `RELEASE` in `web/src/stream/source.ts` is gone, both pages fail until it is moved on.
- A square takes some seconds to fetch and build. If it is not ready in time the motorcycle eases off towards the edge until it is. On a device that reports less than 4 GB of memory
  two squares are not held at once, and the picture stands still while the next one is built. It wants a computer with a real graphics card.
- A phone's browser closes a page that holds too much, so there (`isTouch` in `web/src/engine/device.ts`, `HAKONIWA_START.lite`) a square is 250 m, its larger pictures are half the size
  (`web/street/src/style/slim.js`), it starts at *low*, the picture stands still while the next square is built, and the street opens in place of the map instead of over it.
  In midtown Manhattan that took a square from about 2.4 GB to 0.4 GB (graphics card, canvases and script together, measured in Chromium at a phone's size).
- Suspension and cable-stayed bridges have the map's towers and cables, stood on the street view's own deck, which runs lower over the water than the real one. One can walk through a tower's legs.
- A railway's bridges and tunnels are placed from its junctions. Where the map gives only one, their place along the line is an estimate.
