import { defineAdapter } from '../../core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';
import { CITY } from '../../../../shared/city.ts';
import { gtfsRoutes, kindOf, OCC, vehiclePositions, type GtfsRoute } from './_gtfs.ts';

/**
 * Buses, trains and trams from any agency that publishes GTFS-realtime vehicle positions. A city lists its agencies in
 * city.json ("transit") and each becomes a feed, transit-<id>. Route names, colours and kinds come from the agency's
 * static GTFS, fetched once a day; without it vehicles are drawn as buses and labelled with the route id.
 *
 * `props.route` matches the keys tools/bake/shapes.py writes (route_id for rail, the short name for buses), so vehicles
 * follow their baked lines. An agency with a richer API of its own deserves its own feed in the city's folder.
 */
export default (CITY.transit ?? []).map((f) => {
  const id = 'transit-' + f.id; let routes: { at: number; r: Record<string, GtfsRoute> } | undefined;
  return defineAdapter({
    id,
    intervalMs: 15e3,
    staleAfterMs: 120e3,
    async poll(ctx) {
      const d = vehiclePositions(await ctx.buffer(f.vehicles, { timeoutMs: 12e3 })), now = Date.now();
      if (f.gtfs && (!routes || now - routes.at > 24 * 3600e3)) {
        // a failed download keeps yesterday's names and is tried again in an hour
        const r = await ctx.buffer(f.gtfs, { timeoutMs: 60e3 }).then(gtfsRoutes).catch(() => undefined);
        routes = r ? { at: now, r } : { at: now - 23 * 3600e3, r: routes?.r ?? {} };
      }
      const out: Entity[] = [];
      for (const v of d.vehicles) {
        if (!v.id || !inBounds(v.lat, v.lon, 0.05)) continue;
        const t = v.t ?? d.t ?? now; if (now - t > 10 * 60e3) continue;
        const r = v.route ? routes?.r[v.route] : undefined, kind = kindOf(r?.type), rail = kind !== 'bus';
        const short = r?.short ?? v.route ?? '', name = r?.name || short;
        out.push({
          id: `${id}:${v.id}`, kind, source: id, basis: 'observed', label: rail ? name || f.name : short ? `${short}` : f.name,
          lat: v.lat, lon: v.lon, heading: v.bearing, speed: v.speed, t, expires: now + 90e3,
          props: {
            route: rail ? v.route : short || v.route, routeName: name || undefined, agency: f.name, vehicle: v.label ?? v.id, color: r?.color, trip: v.trip,
            occupancy: v.occupancy == null ? undefined : OCC[v.occupancy]?.toLowerCase().replace(/_/g, ' '),
          },
        });
      }
      ctx.setEntities(out);
    },
  });
});
