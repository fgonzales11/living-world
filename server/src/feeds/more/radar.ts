/** Rain and snow as the weather radars see them now, over the contiguous United States: the Iowa Environmental Mesonet's national picture (public domain). */
import { Failed, Kept } from '../area.ts';
import type { Feed, More } from './kinds.ts';

const kept = new Kept<More>(5 * 60e3, 20 * 60e3, 40);
export const radar: Feed = (area, _env, _get, bytes) => kept.of(`${area.lat},${area.lon},${area.half}`, async () => {
  // twice the map's width, so that its edge is not seen from above
  const r = (area.half * 2) / 111.2, e = r / Math.cos((area.lat * Math.PI) / 180), b: [number, number, number, number] = [area.lon - e, area.lat - r, area.lon + e, area.lat + r];
  const png = await bytes(`https://mesonet.agron.iastate.edu/cgi-bin/wms/nexrad/n0q.cgi?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=nexrad-n0q-900913&STYLES=&SRS=EPSG:4326&FORMAT=image/png&TRANSPARENT=TRUE&WIDTH=512&HEIGHT=512&BBOX=${b.map((v) => v.toFixed(4)).join(',')}`, 15e3);
  // an error comes as a page of XML with a 200
  if (png.readUInt32BE(0) !== 0x89504e47) throw new Failed(502, 'The radar service sent no picture');
  const now = Date.now(); return { now, picture: { url: 'data:image/png;base64,' + png.toString('base64'), bounds: b, t: now }, text: 'As the radars saw it within the last ten minutes' };
});
