"""Power lines and gas pipelines, baked as switchable layers beside the tiles: the overlays the engine draws (web/src/live/overlays.ts).
  utilities.py <PBF> <G> <OUT> [<layers>]     keeps what it read in <G>/utilities, writes <OUT>/o/meta.json and <OUT>/o/<id>.json.gz
<PBF> is one extract, or several with commas between them for a place that lies across a border; a line both hold is taken once.
A city asks for this step with "utilities" in its bake.json: true for every layer, or a list of the ones it wants, such as
["transmission"]. Layers that another step baked into <OUT>/o (Boston's own overlays) are kept as they are and listed first.
The layers, each left out where the sources hold nothing:
  gas           gas pipelines that are not marked as above the ground      OpenStreetMap (man_made=pipeline, substance gas)
  cables        underground power cables                                   OpenStreetMap (power=cable); HIFLD lines typed underground
  distribution  overhead distribution lines, the ones on poles             OpenStreetMap (power=minor_line, and power=line under 60 kV)
  transmission  overhead transmission lines, 60 kV and above               OpenStreetMap (power=line of 60 kV and more, or of no stated
                                                                           voltage); HIFLD Electric Power Transmission Lines (the
                                                                           United States only) where OpenStreetMap has none
The two sources draw the same transmission lines some way apart, so one of them leads. It is OpenStreetMap: its lines run from
tower to tower over the streets the city is baked from, while HIFLD draws each circuit of a line beside the other, 50 to 300 m
off. Around Austin (December 2026) OpenStreetMap held all but 9 km of HIFLD's 1,330 km and 150 km more, the 69 kV lines among
them. A stretch of a HIFLD line is drawn where no line of OpenStreetMap runs within 150 m of it and it is 500 m long or more.
A utility's own maps of its mains and low-voltage lines are seldom public, so the two underground layers hold only what
mappers have drawn, which in most places is a small part of what is there.
The two overhead layers keep every point of their lines, which is where a tower or a pole stands, and a height for each line
("h", metres: by voltage for towers, one height for poles). The engine stands the towers and poles there and strings the
conductors between them; the other two layers are drawn as lines over the city."""
import gzip, hashlib, json, os, sys, time, requests
import numpy as np, osmium, shapely
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from geo import fwd, W, S, E, N, X0, N0, X1, N1

PBF, G, OUT = sys.argv[1], sys.argv[2], sys.argv[3]; ALL = ('gas', 'cables', 'distribution', 'transmission')
WANT = sys.argv[4].split(',') if len(sys.argv) > 4 and sys.argv[4] not in ('', 'True') else list(ALL)
if set(WANT) - set(ALL): raise SystemExit(f'utilities: no layer {sorted(set(WANT) - set(ALL))}; the layers are {ALL}')
SRC = f'{G}/utilities'; os.makedirs(SRC, exist_ok=True); os.makedirs(f'{OUT}/o', exist_ok=True)
AREA = shapely.box(X0, N0, X1, N1); PAD = 0.015
HIFLD = 'https://services1.arcgis.com/Hp6G80Pky0om7QvQ/arcgis/rest/services/Electric_Power_Transmission_Lines/FeatureServer/0'
log = lambda *a: print(time.strftime('%H:%M:%S'), *a, flush=True)

def osm():
    """Every power line, power cable and pipeline of the extract that has a point in the city's box: (tags, [[lon, lat], ...])."""
    p = f'{SRC}/osm.json'
    if os.path.exists(p) and os.path.getsize(p): return json.load(open(p))
    rows, keep, seen = [], ('power', 'man_made', 'voltage', 'location', 'substance', 'type'), set()
    def scan():
        for f in PBF.split(','): yield from osmium.FileProcessor(f).with_locations().with_filter(osmium.filter.EntityFilter(osmium.osm.WAY)).with_filter(osmium.filter.KeyFilter('power', 'man_made'))
    for o in scan():
        t = o.tags
        if t.get('power') not in ('line', 'minor_line', 'cable') and t.get('man_made') != 'pipeline' or o.id in seen: continue
        seen.add(o.id)
        c = [[round(n.location.lon, 7), round(n.location.lat, 7)] for n in o.nodes if n.location.valid()]
        if len(c) >= 2 and any(W - PAD < x < E + PAD and S - PAD < y < N + PAD for x, y in c): rows.append([{k: t[k] for k in keep if k in t}, c])
    json.dump(rows, open(p + '.part', 'w'), separators=(',', ':')); os.replace(p + '.part', p); log('osm', len(rows), 'ways'); return rows

def hifld():
    """Every HIFLD transmission line that touches the city's box, in degrees: (attributes, paths). None where the service does not answer."""
    p = f'{SRC}/hifld.json'
    if os.path.exists(p) and os.path.getsize(p): return json.load(open(p))
    s = requests.Session(); s.headers['User-Agent'] = 'open-data-client/1.0'; rows, off = [], 0
    while True:
        q = dict(where='1=1', outFields='VOLTAGE,TYPE,STATUS', f='json', resultOffset=off, resultRecordCount=1000, orderByFields='OBJECTID', outSR=4326, geometryPrecision=6,
                 geometry=f'{W},{S},{E},{N}', geometryType='esriGeometryEnvelope', inSR=4326, spatialRel='esriSpatialRelIntersects')
        for attempt in range(4):
            try:
                j = s.get(HIFLD + '/query', params=q, timeout=180).json()
                if 'features' in j: break
            except Exception as e: j = {'error': str(e)}
            time.sleep(3 * (attempt + 1))
        else: log('HIFLD does not answer, so transmission lines come from OpenStreetMap alone:', str(j)[:200]); return []
        rows += [[f.get('attributes') or {}, (f.get('geometry') or {}).get('paths') or []] for f in j['features']]; off += len(j['features'])
        if not j['features'] or not j.get('exceededTransferLimit'): break
        time.sleep(0.3)
    json.dump(rows, open(p + '.part', 'w'), separators=(',', ':')); os.replace(p + '.part', p); log('hifld', len(rows), 'lines'); return rows

def volts(t):
    """The highest voltage a way states, in volts; 0 where it states none."""
    v = [float(s) for s in str(t.get('voltage', '')).replace(',', ';').split(';') if s.strip().replace('.', '', 1).isdigit()]
    return max(v) if v else 0
def kind(t):
    """Which layer a way of OpenStreetMap belongs to, or None."""
    where = t.get('location'); below = where in ('underground', 'underwater')
    if t.get('man_made') == 'pipeline': return 'gas' if t.get('substance') in ('gas', 'natural_gas') and where not in ('overground', 'overhead') else None
    if t.get('power') == 'cable': return 'cables' if below or not where else None        # a cable is under the ground unless it says it is indoors or in the open
    if below: return 'cables'
    if t.get('power') == 'minor_line' or 0 < volts(t) < 60000: return 'distribution'
    return 'transmission'

def metres(path):
    a = np.array(path, 'f8'); return shapely.linestrings(np.column_stack(fwd(a[:, 0], a[:, 1])))
def tall(v):
    """How high a transmission line's towers stand, in metres, from its voltage in volts. These are usual heights, not surveyed ones."""
    return 42 if v >= 300e3 else 30 if v >= 100e3 else 21 if v >= 60e3 else 26
POLE = 11
def runs(ls, tol):
    """Lines in metres -> runs of [x, n, x, n, ...]: joined where they meet end to end, cut at the frame, and thinned by tol metres.
    With no tol every point is kept: the points of an overhead line are where its towers or poles stand."""
    if not ls: return [], 0
    # joined first and then cut at the frame one by one: cut together, every line would also be cut where another crosses it
    cut = shapely.intersection(shapely.get_parts(shapely.line_merge(shapely.multilinestrings(ls))), AREA)
    parts = [x.simplify(tol) if tol else x for x in shapely.get_parts(cut) if x.geom_type == 'LineString' and x.length >= 8]
    return [[round(float(v), 1) for v in np.asarray(x.coords).ravel()] for x in parts], sum(x.length for x in parts) / 1000

by = {k: [] for k in ALL}   # (line in metres, height of what carries it)
for t, c in osm():
    k = kind(t)
    if k in WANT: by[k].append((metres(c), tall(volts(t)) if k == 'transmission' else POLE))
fed = []
for a, paths in hifld() if {'cables', 'transmission'} & set(WANT) else []:
    v = a.get('VOLTAGE') or 0; h = tall(v * 1000 if v > 0 else 0)
    (by['cables'] if 'UNDERGROUND' in str(a.get('TYPE') or '').upper() else fed).extend((metres(p), h) for p in paths if len(p) >= 2)
if fed:                                                                 # HIFLD's overhead lines, where OpenStreetMap has none
    own = [g for g, _ in by['transmission']]; near = shapely.buffer(shapely.union_all(own), 150) if own else None; fill = []
    for g, h in fed:
        rest = shapely.intersection(g, AREA)
        if near is not None: rest = shapely.difference(rest, near)
        fill += [(x, h) for x in shapely.get_parts(rest) if x.geom_type == 'LineString' and x.length >= 500]
    log('transmission:', round(sum(g.intersection(AREA).length for g in own) / 1000), 'km from OpenStreetMap,', round(sum(g.length for g, _ in fill) / 1000, 1), 'km more from HIFLD'); by['transmission'] += fill

# A layer is listed under the ground unless it names another group, and is drawn as a line over the city unless it says what carries
# it: then the engine stands a tower or a pole at every point and strings the conductors between them (web/src/live/strung.ts).
# The colours of the lines are the ones Boston's overlays use; those of the strung layers are only their swatches in the list.
LAYERS = []
for id, name, color, more, tol in (('gas', 'Gas pipelines', '#ff7f6e', {}, 1.5), ('cables', 'Underground power cables', '#fff0c2', {}, 1.5),
                                   ('distribution', 'Overhead distribution lines', '#b08a5e', {'group': 'Power lines', 'support': 'pole'}, 0),
                                   ('transmission', 'Overhead transmission lines', '#c8d0d6', {'group': 'Power lines', 'support': 'tower'}, 0)):
    if id not in WANT: continue
    ln, hs, km = [], [], 0
    for h in sorted({h for _, h in by[id]}) if 'support' in more else [None]:
        a, b = runs([g for g, x in by[id] if h is None or x == h], tol); ln += a; hs += [h] * len(a); km += b
    if not ln: log('skipped, empty:', id); continue
    data = {'lines': ln, 'points': [], **({'h': hs} if 'support' in more else {})}
    body = gzip.compress(json.dumps(data, separators=(',', ':')).encode(), 9, mtime=0); open(f'{OUT}/o/{id}.json.gz', 'wb').write(body)
    LAYERS.append({'id': id, 'name': name, 'color': color, 'note': '', **more}); log(id, len(ln), 'lines,', sum(len(l) for l in ln) // 2, 'points,', round(km), 'km,', len(body) >> 10, 'kB')
for id in ALL:                                                          # a layer that was baked before and is empty or unwanted now
    if id not in [l['id'] for l in LAYERS] and os.path.exists(f'{OUT}/o/{id}.json.gz'): os.remove(f'{OUT}/o/{id}.json.gz')
try: LAYERS = [l for l in json.load(open(f'{OUT}/o/meta.json'))['overlays'] if l['id'] not in ALL] + LAYERS   # another step's layers stay
except FileNotFoundError: pass

H = hashlib.sha256()
for l in LAYERS: H.update(open(f"{OUT}/o/{l['id']}.json.gz", 'rb').read())
json.dump({'v': H.hexdigest()[:10], 'built': time.strftime('%Y-%m-%d'), 'overlays': LAYERS}, open(f'{OUT}/o/meta.json', 'w'), separators=(',', ':'))
log('overlays', [l['id'] for l in LAYERS], sum(os.path.getsize(f'{OUT}/o/' + f) for f in os.listdir(f'{OUT}/o')) >> 10, 'kB')
