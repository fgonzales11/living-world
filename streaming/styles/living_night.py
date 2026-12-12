"""Recolour a Maptoolkit dark style (dark.json) to Living's night.

    python3 streaming/styles/living_night.py <dark.json> <out.json>

The colours are what Living renders at deep night (sun 20° or more below the horizon, clear sky, no moon, lamps on),
seen from above. They come from the engine's own lighting and grade (web/src/engine: ground.ts palette × the night sky
ambient, street-lamp light, exposure, AgX), checked against straight-down night renders of Charleston.

Maptoolkit's dark style is all grey: each colour's hue is only a code for the kind of thing it paints, so colours are
mapped layer by layer, keyed on hue/lightness, and each keeps its own alpha (fade-ins by zoom stay as they were).
The landuse and natural fills are rebuilt whole, because their codes collide across zoom stops.
"""
import json, re, sys

# Living at night (display colours)
LAND = '#0d1626'; RESID = '#0c1525'; COMMERCIAL = '#3b3130'; INDUSTRIAL = '#0b142a'; CAMPUS = '#0e1826'; RAILYARD = '#091122'
CONSTRUCTION = '#0f141c'; PARKING = '#2f282a'; PLAZA = '#413634'; AERODROME = '#09151b'; PARK = '#0a1618'; CEMETERY = '#091519'
GOLF = '#0a1714'; PITCH = '#071711'; PLAYGROUND = '#10131a'; WOOD = '#041210'; GRASS = '#0a1719'; SCRUB = '#061311'
WETLAND = '#09141a'; ROCK = '#0a1222'; SAND = '#131c27'; SNOW = '#142346'
OCEAN = '#010719'; INLAND = '#030a1b'; LAGOON = '#020819'; INTERMITTENT = '#091224'
ROOF = '#0a1430'; ROOF_A = '#071027'; ROOF_B = '#0e1832'; ROOF_C = '#0a142c'; WINDOWS = '#3a3026'   # roofs are dark; the lit windows show at the walls' edges
STREET = '#463326'; SERVICE = '#2a2220'; MEDIUM = '#533e2b'; MAJOR = '#5a4128'; TRACK = '#1a1c24'; RUNWAY = '#070c1a'; TAXIWAY = '#0a1020'
PATH = '#161d2c'; SIDEWALK = '#3a3029'; RAIL = '#05080f'; PIER = '#403533'; PIER_EDGE = '#2a2322'; SEAWALL = '#0a1020'; DECK = '#2c2828'; DECK_EDGE = '#1a1718'
SHADOW = '#000208'; TUNNEL = '#1e1a1c'
INK = '#fffdf6'; MARK = '#fff8e8'; HALO = '#1a1c1e'; WATER_INK = '#cfe6ee'; WATER_HALO = '#10303f'; ACCENT = '#e9c98c'; UI_BG = '#15191e'; UI_INK = '#f2eee5'

HSLA = re.compile(r'hsla?\(\s*([\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%\s*(?:,\s*([\d.]+)\s*)?\)')
def rgba(hexc, a):
    r, g, b = (int(hexc[i:i + 2], 16) for i in (1, 3, 5))
    return hexc if a >= 1 else f'rgba({r}, {g}, {b}, {a:g})'
def key(h, l): return f'{float(h):g}/{float(l):g}'

def recolor(v, m, lid, missing):
    """m maps 'hue/lightness' to a colour, or to (colour, alpha) to set the alpha too."""
    if isinstance(v, str):
        x = HSLA.fullmatch(v.strip())
        if not x: return v
        h, _, l, a = x.groups(); a = 1. if a is None else float(a); k = key(h, l)
        if k not in m: missing.add(f'{lid}: {v}'); return v
        c = m[k]
        if isinstance(c, tuple): c, a = c[0], (c[1] * a if a > 0 else 0)   # a faded-out stop stays faded out
        return rgba(c, a)
    if isinstance(v, list): return [recolor(x, m, lid, missing) for x in v]
    if isinstance(v, dict): return {k: recolor(x, m, lid, missing) for k, x in v.items()}
    return v

# per-layer maps, by layer id prefix (the first that matches wins)
PLACE = {'72/100': INK, '72/95': MARK, '72/85': '#e9e5dc', '72/65': '#b8b4ab', '207/100': MARK, '122.5/100': MARK,
         '72/0': HALO, '72/20': '#22252a', '72/40': '#2a2c2e'}
POI = {f'{h}/{l}': MARK for h in (340, 115, 93, 2, 215, 295, 25, 70, 48, 261) for l in (50, 60, 70)}
POI.update({f'{h}/{l}': HALO for h in (340, 115, 93, 2, 215, 295, 25, 70, 48, 261) for l in (0, 10, 20)})
LAYERS = [
    ('background', {'160/23': LAND}),
    ('nature_natural_land', {'160/23': LAND}),
    ('water_area_ocean', {'303/41': OCEAN}),
    ('water_bathymetry', {'303/0': '#000105', '303/15': '#000209', '303/17': '#00030c', '303/19': '#00040f', '303/21': '#000513', '303/27': '#010617', '303/41': OCEAN}),
    ('water_area_lagoon', {'303/36': LAGOON}),
    ('water_area_inland', {'303/36': INLAND}),
    ('water_intermittent_outline', {'314.25/31': INLAND}),
    ('water_intermittent', {'303/52': INTERMITTENT}),
    ('water_waterway_label', {'325.5/3': WATER_INK, '325.5/73': WATER_HALO}),
    ('water_area_label', {'325.5/3': WATER_INK, '325.5/73': WATER_HALO}),
    ('water_waterway', {'314.25/31': INLAND}),
    ('nature_pedestrian', {'115/20': PLAZA, '115/22': PLAZA}),
    ('relief_hillshade', {'72/13': '#000308', '72/43': '#10182c', '72/73': '#2a3350', '273/93': '#a9b8dc'}),
    ('border_protected_area', {'207/33': '#2e4a3c', '122.5/41': '#4a3a2a', '72/58': '#4a4248'}),
    ('border_admin_province_band', {'9/25': '#1e2536', '9/30': '#232a3c'}),
    ('border_admin_country_band', {'9/30': '#232a3c', '9/35': '#28304a'}),
    ('border_admin_disputed_band', {'27/30': '#232a3c', '27/35': '#28304a'}),
    ('border_admin_province', {'27/58': '#7d7b77'}),
    ('border_admin_', {'27/48': '#a29f98'}),
    ('road_walls_area_shadow', {'117/0': SHADOW}), ('road_walls_shadow', {'117/0': SHADOW}), ('building_shadow', {'117/0': SHADOW}),
    ('road_walls_base', {'115/25': SEAWALL}),
    ('road_walls_casing', {'117/15': PIER_EDGE}),
    ('road_walls', {'117/31': PIER, '117/15': PIER_EDGE}),
    ('road_bridge_area', {'117/31': DECK, '117/15': DECK_EDGE}),
    ('building_base', {'115/25': ROOF}),
    ('building_footprint', {'113/23': ROOF_A, '120/31': ROOF_B, '117/23': ROOF_C, '117/15': WINDOWS}),
    ('road_path_urban_tunnel', {'45/8': '#1a1d28'}),
    ('road_rail_tunnel', {'45/0': RAIL, '45/8': RAIL}),
    ('road_minor_blur_tunnel', {'45/38': TUNNEL}), ('road_major_blur_tunnel', {'45/38': TUNNEL}),
    ('road_minor_casing_tunnel', {'45/0': SHADOW}), ('road_major_casing_tunnel', {'45/0': SHADOW}),
    ('road_path_urban', {'45/8': SIDEWALK}),
    ('road_path_steps', {'45/8': SIDEWALK, '45/0': PATH}),
    ('road_path_blur_bridge', {'45/0': SHADOW}), ('road_minor_blur_bridge', {'45/0': SHADOW}), ('road_major_blur_bridge', {'45/0': SHADOW}), ('road_rail_blur_bridge', {'45/0': SHADOW}),
    ('road_path_alpine_via_ferrata', {'160/50': ACCENT, '160/0': HALO}),
    ('road_path_oneway', {'295/70': '#b9a27c', '295/20': LAND}),
    ('road_path_label', {'25/50': (INK, .72), '25/0': HALO}),
    ('road_path', {'45/0': PATH, '45/8': PATH}),
    ('road_major_label', {'25/50': (INK, .72), '25/0': HALO}),
    ('road_major_shield', {'295/80': UI_BG, '295/30': '#3a3d42', '295/0': UI_INK}),
    ('road_minor_label', {'25/50': (INK, .72), '25/0': HALO}),
    ('road_major_medium', {'45/38': MEDIUM}),
    ('road_major_dark', {'45/38': MAJOR}),
    ('road_rail_label', {'25/50': (INK, .72), '25/0': HALO}),
    ('road_rail', {'45/0': RAIL, '45/8': RAIL}),
    ('road_restriction', {'295/70': '#b9a27c', '295/20': LAND}),
    ('road_minor_label', {'25/50': (INK, .72), '25/0': HALO}),
    ('road_major_label', {'25/50': (INK, .72), '25/0': HALO}),
    ('road_major_shield', {'295/80': UI_BG, '295/30': '#3a3d42', '295/0': UI_INK}),
    ('place_peak_label', {'25/50': (INK, .72), '25/0': HALO}),
    ('place_', PLACE),
    ('road_', {'295/70': '#b9a27c', '295/20': LAND}),            # one-way arrows
    ('poi_', POI),
]
def mapping(lid):
    for p, m in LAYERS:
        if lid.startswith(p): return m
    return {}

def minor_color():
    """road_minor and road_minor_bridge: street, service, track, pedestrian street, runway and taxiway apart."""
    sub, typ = ['get', 'subtype'], ['get', 'type']
    full = ['case', ['in', sub, ['literal', ['pedestrian', 'living_street']]], PLAZA, ['==', sub, 'runway'], RUNWAY,
            ['match', typ, 'service', SERVICE, 'track', TRACK, 'aeroway', TAXIWAY, STREET]]
    return ['interpolate', ['linear'], ['zoom'], 10, rgba(STREET, 0), 11, ['case', ['==', sub, 'runway'], RUNWAY, rgba(STREET, 0)], 12, full]

def landuse_color():
    pairs = [('quarry', CONSTRUCTION), ('construction', CONSTRUCTION), ('park', PARK), ('garden', PARK), ('flowerbed', PARK), ('recreation_ground', PARK),
             ('cemetery', CEMETERY), ('parking', PARKING), ('school', CAMPUS), ('hospital', CAMPUS), ('college', CAMPUS), ('university', CAMPUS),
             ('pitch', PITCH), ('golf_course', GOLF), ('playground', PLAYGROUND), ('aeroway', AERODROME), ('military', INDUSTRIAL),
             ('industrial', INDUSTRIAL), ('railway', RAILYARD), ('commercial', COMMERCIAL), ('retail', COMMERCIAL), ('residential', RESID)]
    def m(a): return ['match', ['get', 'type'], *[x for t, c in pairs for x in (t, rgba(c, a))], rgba(RESID, a)]
    return ['interpolate', ['linear'], ['zoom'], 4, m(0), 5, m(1)]

def natural_color():
    pairs = [('wood', WOOD), ('forest', WOOD), ('farmland', GRASS), ('grass', GRASS), ('meadow', GRASS), ('fell', GRASS), ('heath', SCRUB), ('scrub', SCRUB),
             (['wetland', 'tidalflat'], WETLAND), ('rock', ROCK), ('bare_rock', ROCK), ('scree', ROCK), ('sand', SAND), ('beach', SAND), ('salt_desert', SAND),
             (['ice', 'glacier'], SNOW)]
    def m(a): return ['match', ['get', 'type'], *[x for t, c in pairs for x in (t, rgba(c, a))], rgba(GRASS, a)]
    return ['interpolate', ['linear'], ['zoom'], 4, m(0), 5, m(1)]

def main(src, out):
    s = json.load(open(src)); missing = set()
    s['name'] = 'Maptoolkit · Living night'
    # the water texture is tinted by its sprite URL
    for sp in s.get('sprite', []):
        if sp.get('id') == 'water': sp['url'] = 'https://icons.maptoolkit.org/water~hsl_222_80_6'
    s['light'] = {'color': '#a9b8dc', 'anchor': 'viewport', 'intensity': 0.3, 'position': [1.15, 210, 28]}   # moonlight
    s['sky'] = {'sky-color': '#020d2b', 'sky-horizon-blend': 0.5, 'horizon-color': '#1e2a48', 'horizon-fog-blend': 0.5,
                'fog-color': '#2e2a30', 'fog-ground-blend': 0.5, 'atmosphere-blend': s['sky']['atmosphere-blend']}   # the city's lamps warm the haze
    for L in s['layers']:
        lid, p = L['id'], L.setdefault('paint', {})
        if lid == 'nature_landuse': p['fill-color'] = landuse_color(); continue
        if lid == 'nature_natural': p['fill-color'] = natural_color(); continue
        if lid in ('road_minor', 'road_minor_bridge'): p['line-color'] = minor_color(); continue
        if lid.startswith('poi_generic_label'):   # Living marks places in one warm white with an amber icon
            p['text-color'] = MARK; p['text-halo-color'] = rgba(HALO, .8); p['icon-color'] = ACCENT; p['icon-halo-color'] = HALO; continue
        L['paint'] = recolor(p, mapping(lid), lid, missing)
    json.dump(s, open(out, 'w'), indent=2, ensure_ascii=False)
    for x in sorted(missing): print('unmapped', x)
    print('wrote', out, len(s['layers']), 'layers')

if __name__ == '__main__':
    main(*sys.argv[1:3])
