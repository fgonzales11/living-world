#!/usr/bin/env node
// Condenses the two California camera inventories into the one small file the camera feeds read:
//
//   node tools/camera-catalog.mjs [data/caltrans-camera-feeds.json] [data/alertcalifornia-camera-feeds.json]
//
// The inventories are large and stay out of the repository (data/ is not committed). What a feed needs of each camera is
// its name, its place and where its picture is, and those go to server/src/adapters/streets/_california-cameras.json,
// one camera a line. Cameras their owner lists as out of service are left out. Run it again when an inventory is renewed.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const [roads = ROOT + 'data/caltrans-camera-feeds.json', lookouts = ROOT + 'data/alertcalifornia-camera-feeds.json'] = process.argv.slice(2);
const OUT = ROOT + 'server/src/adapters/streets/_california-cameras.json';
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const r5 = (v) => Math.round(v * 1e5) / 1e5;
const here = (c) => Number.isFinite(c.latitude) && Number.isFinite(c.longitude) && Math.abs(c.latitude) <= 90 && Math.abs(c.longitude) <= 180;

// Caltrans: a still at cwwp2.dot.ca.gov/data/d<district>/cctv/image/<slug>/<slug>.jpg and video at wzmedia.dot.ca.gov/<path>/playlist.m3u8
const ct = read(roads), STILL = /^https:\/\/cwwp2\.dot\.ca\.gov\/data\/d(\d+)\/cctv\/image\/([^/]+)\/\2\.jpg$/, VIDEO = /^https:\/\/wzmedia\.dot\.ca\.gov(?::443)?\/([\w./-]+)\/playlist\.m3u8$/;
/** "TV304 -- I-80 : US-101" and "(C214) SB 5 :  Via De San Ysidro" carry the camera's number, which nobody reads */
const roadName = (s) => String(s ?? '').replace(/^\s*(?:\([^)]*\)|T[\w]{2,5}\s+--)\s*/, '').replace(/\s*:\s*/, ', ').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
const caltrans = [];
for (const c of ct.cameras) {
  const s = STILL.exec(c.snapshotUrl ?? ''); if (!c.inService || !s || !here(c) || +s[1] !== c.district) continue;
  const name = roadName(c.name) || roadName(c.location); if (!name) continue;
  caltrans.push([`d${c.district}-${c.sourceIndex}`, name, r5(c.latitude), r5(c.longitude), ['North', 'East', 'South', 'West'].includes(c.direction) ? c.direction : '', s[2], VIDEO.exec(c.videoUrl ?? '')?.[1] ?? '', c.roadway ?? '', c.nearbyPlace ?? '']);
}

// ALERTCalifornia: the newest frame at cameras.alertcalifornia.org/public-camera-data/<key>/latest-frame.jpg
const ac = read(lookouts), alertcalifornia = [];
for (const c of ac.cameras) {
  if (!c.isActive || !here(c) || !/^[\w.-]+$/.test(c.cameraKey ?? '') || c.imageUrl !== `https://cameras.alertcalifornia.org/public-camera-data/${c.cameraKey}/latest-frame.jpg`) continue;
  alertcalifornia.push([c.cameraKey, String(c.name ?? c.cameraKey).replace(/\s+/g, ' ').trim(), r5(c.latitude), r5(c.longitude)]);
}

const rows = (l) => '[\n' + l.sort((a, b) => String(a[0]).localeCompare(String(b[0]), 'en', { numeric: true })).map((r) => '   ' + JSON.stringify(r)).join(',\n') + '\n  ]';
writeFileSync(OUT, `{
 "note": "Made by tools/camera-catalog.mjs from the two inventories. Do not edit by hand.",
 "caltrans": {
  "indexedAt": ${JSON.stringify(ct.indexedAt)},
  "columns": ["id", "name", "lat", "lon", "looking", "still", "video", "road", "place"],
  "rows": ${rows(caltrans)}
 },
 "alertcalifornia": {
  "indexedAt": ${JSON.stringify(ac.indexedAt)},
  "attribution": ${JSON.stringify(ac.attribution)},
  "license": ${JSON.stringify(ac.license?.name ?? '')},
  "refreshSeconds": ${JSON.stringify(ac.imageRefreshSeconds ?? 15)},
  "columns": ["key", "name", "lat", "lon"],
  "rows": ${rows(alertcalifornia)}
 }
}
`);
console.log(`${caltrans.length} of ${ct.cameras.length} Caltrans cameras and ${alertcalifornia.length} of ${ac.cameras.length} ALERTCalifornia cameras written to ${OUT.slice(ROOT.length)}`);
