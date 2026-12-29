/**
 * Whose aerial photographs the live map lays under a place (imagery.ts draws them). Every one is published for anyone to use,
 * needs no key, and is read by the visitor's browser from its publisher; nothing is copied to this site. Each is credited in
 * the About text of the places it covers. Terms: DATA_LICENSES.md.
 *
 * Left out on purpose: Esri's World Imagery (needs an account), EOX's mosaics after 2016 (non-commercial), city services
 * that state no licence or refuse reuse, and New York City's own tiles (closed: every address answers with a notice).
 */
export interface Photos {
  id: string;
  /** the address of a tile; for a source drawn on request (`big`), of a picture `px` pixels wide of that tile's square */
  url(z: number, x: number, y: number, px: number): string;
  /** the zooms it is used at: a coarser picture is made of another source's tiles */
  min: number; top: number;
  /** a server that draws any box on request: asked for a few large pictures and not for many small tiles */
  big?: boolean;
  /** takes many seconds an answer: nothing waits for it, and it is not asked first whether it answers */
  slow?: boolean;
  /** west, south, east, north, in degrees: none for the whole world */
  box?: [number, number, number, number][];
  credit: [string, string]; terms: string;
}

const R = 20037508.342789244;
/** A tile's square in Web Mercator metres: west, south, east, north. */
export function square(z: number, x: number, y: number): [number, number, number, number] { const s = (2 * R) / 2 ** z; return [x * s - R, R - (y + 1) * s, (x + 1) * s - R, R - y * s]; }
const wms = (base: string, layer: string) => (z: number, x: number, y: number, px: number) => `${base}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${layer}&STYLES=&CRS=EPSG:3857&FORMAT=image/jpeg&WIDTH=${px}&HEIGHT=${px}&BBOX=${square(z, x, y).join(',')}`;
const wmts = (base: string, layer: string, style: string, set: string) => (z: number, x: number, y: number) => `${base}?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${layer}&STYLE=${style}&TILEMATRIXSET=${set}&FORMAT=image/jpeg&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}`;
const US: [number, number, number, number][] = [[-125, 24.3, -66.9, 49.4], [-161, 18.8, -154.7, 22.4], [-180, 51, -129, 71.5], [-67.4, 17.6, -64.5, 18.6]];

/** The best for a place comes first. */
export const PHOTOS: Photos[] = [
  // a state with photographs of its own: the close picture only, over the country's
  { id: 'massgis', url: (z, x, y) => `https://tiles.arcgis.com/tiles/hGdibHYSPO59RG1h/arcgis/rest/services/Massachusetts_Aerial_Imagery_2025/MapServer/tile/${z}/${y}/${x}`, min: 17, top: 18, box: [[-73.5, 41.2, -69.9, 42.9]], credit: ['MassGIS, Commonwealth of Massachusetts EOTSS', 'https://www.mass.gov/info-details/massgis-data-2025-aerial-imagery'], terms: 'public domain' },
  // the United States
  { id: 'usgs', url: (z, x, y) => `https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/${z}/${y}/${x}`, min: 0, top: 16, box: US, credit: ['U.S. Geological Survey, The National Map', 'https://www.usgs.gov/programs/national-geospatial-program/national-map'], terms: 'public domain' },
  { id: 'naip', url: (z, x, y, px) => `https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer/exportImage?bbox=${square(z, x, y).join(',')}&bboxSR=3857&imageSR=3857&size=${px},${px}&format=jpg&f=image`, min: 17, top: 18, big: true, slow: true, box: [US[0]], credit: ['USDA National Agriculture Imagery Program', 'https://www.usgs.gov/centers/eros/science/usgs-eros-archive-aerial-photography-national-agriculture-imagery-program-naip'], terms: 'public domain' },
  // elsewhere, by country, city or state
  { id: 'berlin', url: wms('https://gdi.berlin.de/services/wms/truedop_2025_sommer', 'truedop_2025_sommer_rgb'), min: 13, top: 18, big: true, box: [[13.09, 52.34, 13.76, 52.68]], credit: ['Geoportal Berlin', 'https://gdi.berlin.de/geonetwork/srv/api/records/488857c4-d13f-410e-bf3b-569ca73af5d2'], terms: 'dl-de/zero-2-0' },
  { id: 'bavaria', url: wms('https://geoservices.bayern.de/od/wms/dop/v1/dop20', 'by_dop20c'), min: 13, top: 18, big: true, box: [[10.6, 47.7, 12.9, 49.8]], credit: ['Bayerische Vermessungsverwaltung', 'https://geodaten.bayern.de/opengeodata/OpenDataDetail.html?pn=dop20rgb'], terms: 'CC BY 4.0' },
  { id: 'portugal', url: wms('https://cartografia.dgterritorio.gov.pt/wms/ortos2025', 'Ortos2025-RGB'), min: 13, top: 18, big: true, box: [[-9.55, 36.9, -6.2, 42.2]], credit: ['Direção-Geral do Território', 'https://snig.dgterritorio.gov.pt/rndg/srv/por/catalog.search#/metadata/96d83932-f957-40d6-a2ea-3a25751c4b2d'], terms: 'CC BY 4.0' },
  { id: 'swisstopo', url: (z, x, y) => `https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/${z}/${x}/${y}.jpeg`, min: 0, top: 18, box: [[5.9, 45.8, 10.5, 47.85]], credit: ['swisstopo', 'https://www.swisstopo.admin.ch/en/terms-of-use-free-geodata-and-geoservices'], terms: 'free with credit' },
  { id: 'austria', url: (z, x, y) => `https://mapsneu.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/${z}/${y}/${x}.jpeg`, min: 0, top: 18, box: [[9.5, 46.4, 17.2, 49.05]], credit: ['basemap.at', 'https://basemap.at/'], terms: 'CC BY 4.0' },
  { id: 'pdok', url: (z, x, y) => `https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/Actueel_orthoHR/EPSG:3857/${z}/${x}/${y}.jpeg`, min: 0, top: 18, box: [[3.3, 51.2, 7.0, 53.6]], credit: ['Kadaster / Beeldmateriaal.nl', 'https://www.beeldmateriaal.nl/'], terms: 'CC BY 4.0' },
  { id: 'ign-fr', url: wmts('https://data.geopf.fr/wmts', 'ORTHOIMAGERY.ORTHOPHOTOS', 'normal', 'PM'), min: 0, top: 18, box: [[-5.2, 41.3, 9.6, 51.1]], credit: ['IGN, BD ORTHO', 'https://geoservices.ign.fr/bdortho'], terms: 'Licence Ouverte 2.0' },
  { id: 'pnoa', url: (z, x, y) => `https://tms-pnoa-ma.idee.es/1.0.0/pnoa-ma/${z}/${x}/${2 ** z - 1 - y}.jpeg`, min: 0, top: 18, box: [[-9.4, 42.15, 4.4, 43.9], [-6.9, 35.9, 4.4, 42.15], [-18.3, 27.5, -13.3, 29.5]], credit: ['PNOA, scne.es', 'https://pnoa.ign.es/'], terms: 'CC BY 4.0' },
  { id: 'gsi', url: (z, x, y) => `https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/${z}/${x}/${y}.jpg`, min: 14, top: 18, box: [[122.6, 23.9, 146.2, 45.7]], credit: ['地理院タイル (Geospatial Information Authority of Japan)', 'https://maps.gsi.go.jp/development/ichiran.html'], terms: 'free with credit' },
  { id: 'nsw', url: (z, x, y) => `https://maps.six.nsw.gov.au/arcgis/rest/services/public/NSW_Imagery/MapServer/tile/${z}/${y}/${x}`, min: 0, top: 18, box: [[141, -37.5, 153.7, -28.1]], credit: ['State of New South Wales (Spatial Services)', 'https://www.spatial.nsw.gov.au/'], terms: 'CC BY' },
  // anywhere: satellite pictures, ten metres a pixel. Of EOX's yearly mosaics only this one, of 2016, may be used for any purpose
  { id: 'eox', url: (z, x, y) => `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/${z}/${y}/${x}.jpg`, min: 0, top: 14, credit: ['EOxCloudless by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2016 & 2017)', 'https://cloudless.eox.at/'], terms: 'CC BY 4.0' },
];
export function photosFor(lat: number, lon: number): Photos[] {
  const here = PHOTOS.filter((p) => !p.box || p.box.some(([w, s, e, n]) => lon >= w && lon <= e && lat >= s && lat <= n));
  return here.some((p) => p.id === 'usgs') ? here.filter((p) => p.id !== 'eox') : here;   // the USGS covers every zoom there
}
/** The sources to draw a picture of this zoom from, best first, all of one kind: tiles, or pictures on request. */
export function sourcesAt(live: Photos[], z: number): Photos[] { const fit = live.filter((p) => z >= p.min && z <= p.top); return fit.filter((p) => !!p.big === !!fit[0]?.big); }
/** The finest zoom, up to `most`, that the sources reach. */
export const topOf = (live: Photos[], most: number) => Math.min(most, Math.max(0, ...live.map((p) => p.top)));
