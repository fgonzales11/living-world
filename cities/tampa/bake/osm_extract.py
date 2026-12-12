"""OSM PBF -> pickled layers in local metres for the city.

The worldwide extract (tools/bake/osm_extract.py) with two layers more, each written beside layers.pkl:
  coast.pkl   natural=coastline ways, in the direction they were drawn (land on the left), for coast.py
  admin.pkl   named municipalities and census places, for areas.py
Objects without tags are dropped before they reach Python, which is most of a state file.
The first argument is one extract, or several with commas between them for a place that lies across a border. Extracts
overlap a little (each holds whole the ways and areas that cross its edge), so an object is taken from the first that has it."""
import sys, pickle, osmium, shapely, numpy as np, time
from shapely import wkb
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from geo import *
pbf, out = sys.argv[1], sys.argv[2]
fab = osmium.geom.WKBFactory()
PAD = 0.015
CPAD = 0.03  # coastline is kept a little further out, so that it crosses the frame's edge cleanly
COAST, ADMIN = [], []
L = {k: [] for k in ('road', 'rail', 'area', 'water', 'waterway', 'pier', 'tree', 'lamp', 'place', 'poi', 'runway', 'barrier', 'named_building', 'osm_building', 'part')}
ROAD = {'motorway':0,'motorway_link':0,'trunk':1,'trunk_link':1,'primary':2,'primary_link':2,'secondary':3,'secondary_link':3,'tertiary':4,'tertiary_link':4,
        'residential':5,'unclassified':5,'living_street':5,'service':6,'pedestrian':7,'footway':8,'cycleway':8,'path':8,'steps':8,'busway':4,'track':9}
AREA = {('leisure','park'):'park',('leisure','garden'):'park',('leisure','golf_course'):'golf',('leisure','pitch'):'pitch',('leisure','track'):'track',('leisure','playground'):'playground',
 ('leisure','nature_reserve'):'reserve',('leisure','dog_park'):'park',('leisure','swimming_pool'):'pool',('leisure','marina'):None,('leisure','stadium'):'campus',
 ('landuse','grass'):'grass',('landuse','recreation_ground'):'park',('landuse','village_green'):'park',('landuse','meadow'):'grass',('landuse','forest'):'wood',('landuse','cemetery'):'cemetery',
 ('landuse','residential'):'residential',('landuse','commercial'):'commercial',('landuse','retail'):'commercial',('landuse','industrial'):'industrial',('landuse','railway'):'railyard',('landuse','construction'):'construction',('landuse','brownfield'):'construction',
 ('landuse','farmland'):'grass',('landuse','pasture'):'grass',('landuse','orchard'):'wood',('landuse','peat_cutting'):'wetland',('landuse','quarry'):'rock',('landuse','religious'):'campus',('landuse','education'):'campus',
 ('natural','wood'):'wood',('natural','scrub'):'scrub',('natural','grassland'):'grass',('natural','heath'):'scrub',('natural','moor'):'scrub',('natural','fell'):'scrub',('natural','wetland'):'wetland',('natural','mud'):'wetland',('natural','beach'):'beach',('natural','sand'):'beach',('natural','bare_rock'):'rock',('natural','scree'):'rock',('natural','shingle'):'beach',
 ('amenity','parking'):'parking',('amenity','university'):'campus',('amenity','college'):'campus',('amenity','school'):'campus',('amenity','hospital'):'campus',('amenity','grave_yard'):'cemetery',
 ('aeroway','aerodrome'):'aerodrome',('aeroway','apron'):'apron',('place','square'):'plaza',('highway','pedestrian'):'plaza',('highway','footway'):'plaza',('area:highway','*'):None}
POI = {'tourism':{'museum','attraction','gallery','viewpoint','hotel','artwork','zoo','aquarium','theme_park'},'amenity':{'theatre','library','university','college','hospital','place_of_worship','townhall','courthouse','concert_hall','arts_centre','cinema','marketplace','ferry_terminal','bus_station','school','fire_station','police','fountain','music_venue','stadium'},
 'leisure':{'stadium','park','marina','nature_reserve','garden','golf_course','sports_centre'},'historic':{'monument','memorial','castle','fort','ship','building','battlefield','abbey','ruins','tower'},'railway':{'station'},'man_made':{'lighthouse','bridge','tower','obelisk','windmill'},'aeroway':{'terminal','aerodrome'},'office':{'government'},'natural':{'peak','bay','cape','beach'}}
def inb(lon, lat): return W - PAD < lon < E + PAD and S - PAD < lat < N + PAD
# a way or area that starts half a degree away is not ours: say so before its geometry is built
def far(loc): return loc.valid() and not (W - .5 < loc.lon < E + .5 and S - .5 < loc.lat < N + .5)
t0 = time.time(); n = 0
SEEN = {'n': set(), 'w': set(), 'a': set()}; MANY = ',' in pbf
def scan():
    for f in pbf.split(','):
        print('reading', f, flush=True)
        yield from osmium.FileProcessor(f).with_locations().with_areas().with_filter(osmium.filter.EmptyTagFilter())
for o in scan():
    n += 1
    if n % 5000000 == 0: print(n, round(time.time() - t0), {k: len(v) for k, v in L.items()}, flush=True)
    t = o.tags
    if not t: continue
    if o.is_node():
        if not inb(o.location.lon, o.location.lat): continue
        if MANY:
            if o.id in SEEN['n']: continue
            SEEN['n'].add(o.id)
        x, y = fwd(o.location.lon, o.location.lat); x, y = float(x), float(y)
        if t.get('natural') == 'tree': L['tree'].append((x, y, t.get('leaf_type', ''), t.get('height', '')))
        if t.get('highway') == 'street_lamp': L['lamp'].append((x, y))
        if 'place' in t and 'name' in t: L['place'].append((x, y, t['place'], t['name'], t.get('population', '')))
        if 'name' in t:
            for k, vs in POI.items():
                if t.get(k) in vs: L['poi'].append((x, y, k, t[k], t['name'], t.get('wikidata', ''), 0.0, 'n%d' % o.id)); break
        if t.get('man_made') == 'lighthouse' and 'name' not in t: L['poi'].append((x, y, 'man_made', 'lighthouse', 'Lighthouse', '', 0.0, 'n%d' % o.id))
        continue
    if o.is_way():
        if far(o.nodes[0].location): continue
        if o.id in SEEN['w']: continue
        hw, rw, ww = t.get('highway'), t.get('railway'), t.get('waterway')
        ae, mm = t.get('aeroway'), t.get('man_made')
        if t.get('natural') == 'coastline':
            try:
                g = wkb.loads(fab.create_linestring(o), hex=True); c = shapely.get_coordinates(g)
                if MANY: SEEN['w'].add(o.id)
                if ((c[:, 0] > W - CPAD) & (c[:, 0] < E + CPAD) & (c[:, 1] > S - CPAD) & (c[:, 1] < N + CPAD)).any(): COAST.append(to_local(g))
            except Exception: pass
        if not (hw or rw or ww or ae or mm == 'breakwater' or t.get('barrier') in ('city_wall', 'wall')): continue
        if o.is_closed() and (t.get('area') == 'yes'): continue
        try: g = wkb.loads(fab.create_linestring(o), hex=True)
        except Exception: continue
        if MANY: SEEN['w'].add(o.id)   # after its line was built, as with areas below: a way cut short in one extract may be whole in the next
        c = shapely.get_coordinates(g)
        if not (inb(*c[0]) or inb(*c[-1])): continue
        g = to_local(g)
        br = t.get('bridge') not in (None, 'no'); tn = t.get('tunnel') not in (None, 'no') ; ly = t.get('layer', '0')
        if hw in ROAD:
            L['road'].append((g, ROAD[hw], hw.endswith('_link'), br, tn, ly, t.get('name', ''), t.get('lanes', ''), t.get('oneway', ''), t.get('service', ''), t.get('ref', ''), t.get('sidewalk', ''), hw, t.get('maxspeed', ''), t.get('lit', '')))
        elif rw in ('rail', 'subway', 'light_rail', 'tram', 'narrow_gauge'):
            L['rail'].append((g, rw, br, tn, ly, t.get('name', ''), t.get('service', ''), t.get('usage', '')))
        elif ww in ('river', 'stream', 'canal'): L['waterway'].append((g, ww, t.get('name', ''), tn))
        elif ae in ('runway', 'taxiway'): L['runway'].append((g, ae, t.get('ref', ''), t.get('width', '')))
        elif t.get('barrier') or mm: L['barrier'].append((g, t.get('barrier') or mm))
        continue
    if o.is_area():
        r0 = next(iter(o.outer_rings()), None)
        if r0 is not None and far(r0[0].location): continue
        nat, mm, lu, b = t.get('natural'), t.get('man_made'), t.get('landuse'), t.get('building')
        adm = 'name' in t and (t.get('boundary') == 'census' or (t.get('boundary') == 'administrative' and t.get('admin_level') in ('7', '8', '9', '10')))
        want = adm or nat == 'water' or t.get('waterway') in ('riverbank', 'dock') or lu in ('reservoir', 'basin') or mm in ('pier', 'breakwater', 'quay', 'groyne') or bool(b) or 'building:part' in t
        cls = None
        for (k, v), c in AREA.items():
            if t.get(k) == v: cls = c; break
        if t.get('highway') in ('pedestrian', 'footway') and t.get('area') != 'yes' and o.from_way(): cls = None if cls == 'plaza' else cls
        poi = None
        if 'name' in t:
            for k, vs in POI.items():
                if t.get(k) in vs: poi = (k, t[k]); break
        if not (want or cls or poi) or o.id in SEEN['a']: continue
        try: g = wkb.loads(fab.create_multipolygon(o), hex=True)
        except Exception: continue
        if MANY: SEEN['a'].add(o.id)   # after its shape was built: an area cut short in one extract may be whole in the next
        c = g.bounds
        if c[2] < W - PAD or c[0] > E + PAD or c[3] < S - PAD or c[1] > N + PAD: continue
        g = to_local(g)
        if not g.is_valid: g = g.buffer(0)
        if g.is_empty: continue
        if adm: ADMIN.append((g, t['name'], t.get('boundary'), t.get('admin_level', ''), t.get('place', ''), t.get('population', '')))
        if nat == 'water' or t.get('waterway') in ('riverbank', 'dock') or lu in ('reservoir', 'basin'):
            if t.get('intermittent') != 'yes': L['water'].append((g, t.get('water', ''), t.get('name', ''), t.get('salt', ''), t.get('tidal', '')))
        elif mm in ('pier', 'breakwater', 'quay', 'groyne'): L['pier'].append((g, mm, t.get('floating', '')))
        elif cls: L['area'].append((g, cls, t.get('name', ''), t.get('sport', '')))
        if 'building:part' in t: L['part'].append((g, dict((x.k, x.v) for x in t)))
        elif b:
            nm = t.get('name', '')
            ht = t.get('height', '')
            lv = t.get('building:levels', '')
            rs = t.get('roof:shape', '')
            if nm: L['named_building'].append((g, nm, b, ht, t.get('wikidata', '')))
            L['osm_building'].append((g, b, nm, ht, lv, rs))
        if poi:
            r = g.representative_point(); L['poi'].append((r.x, r.y, poi[0], poi[1], t['name'], t.get('wikidata', ''), g.area, 'a%d' % o.id))
print({k: len(v) for k, v in L.items()}, round(time.time() - t0), flush=True)
print('coast', len(COAST), 'admin', len(ADMIN), flush=True)
d = out.rsplit('/', 1)[0]
pickle.dump(COAST, open(d + '/coast.pkl', 'wb'), protocol=5)
pickle.dump(ADMIN, open(d + '/admin.pkl', 'wb'), protocol=5)
pickle.dump(L, open(out, 'wb'), protocol=5)
