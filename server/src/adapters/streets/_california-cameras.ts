import { defineAdapter } from '../../core/adapter.ts';
import { inBounds } from '../../../../shared/model.ts';
import { LOOKOUTS, ROADS } from '../../../../shared/cameras.ts';
import { CATALOG, checkLookouts, checkRoads } from '../../feeds/cams.ts';

/**
 * California's public cameras that stand inside the city's bounds: the road cameras of Caltrans and the lookout cameras
 * of ALERTCalifornia. Which work now is found out as for the map of any place: server/src/feeds/cams.ts.
 *
 * A city in California takes both feeds with one line in its adapters folder,
 *   export { default } from '<engine>/server/src/adapters/streets/_california-cameras.ts';
 * a source record for each in its registry, and, to play the road cameras' video, "media" in its city.json.
 */
const roads = CATALOG.caltrans.rows.filter((r) => inBounds(r[2], r[3])), lookouts = CATALOG.alertcalifornia.rows.filter((r) => inBounds(r[2], r[3]));

const caltrans = defineAdapter({
  id: ROADS,
  intervalMs: 10 * 60e3,
  async poll(ctx) {
    const { ok, shown } = await checkRoads(roads, ctx.signal); if (roads.length && !ok) throw new Error('no Caltrans camera responded');
    ctx.setEntities(shown);
  },
});

const alertcalifornia = defineAdapter({
  id: LOOKOUTS,
  intervalMs: 10 * 60e3,
  async poll(ctx) {
    const { ok, shown } = await checkLookouts(lookouts, ctx.signal); if (lookouts.length && !ok) throw new Error('no ALERTCalifornia camera responded');
    ctx.setEntities(shown);
  },
});

export default [caltrans, alertcalifornia];
