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
- **Phones and tablets** (`HAKONIWA_START.lite`). `src/style/slim.js` (new) halves the larger pictures of a town; `src/app.js` asks for smaller ground pictures and shadows; `src/play.js`: `lite`,
  and `setStick(x, y)` and `press(code, down)` for controls on the screen. Without `lite` nothing changes.
- **three.js 0.187.** The paint shader's `vColor` is a `vec4`, and shadows use `PCFShadowMap`.
