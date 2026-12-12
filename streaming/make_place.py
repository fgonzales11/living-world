"""Write the two files a streamed place needs: streaming/places/<id>/city.json and bake.json.

  make_place.py <id> <name> <lat> <lon> [half width in km, 6 when left out]

The frame is a square about the point. The time zone is asked of Open-Meteo (a feed the page already uses), which
answers it for any point. Nothing local is known, so the files hold only what the engine requires and what is true
of every streamed place: where its data comes from."""
import json, math, os, re, sys, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
pid, name, lat, lon = sys.argv[1], sys.argv[2], float(sys.argv[3]), float(sys.argv[4])
half = float(sys.argv[5]) if len(sys.argv) > 5 else 6.0
if not re.fullmatch(r'[a-z0-9]+(-[a-z0-9]+)*', pid): raise SystemExit(f'the id is lowercase letters, digits and hyphens, not "{pid}"')
if not (17 < lat < 72 and -180 < lon < -64): raise SystemExit(f'{lat}, {lon} is not in the United States')
if not (1 <= half <= 60): raise SystemExit('the half width is between 1 and 60 km: the height grid allows a frame of at most 127 km a side')
dlat, dlon = half / 111.0, half / (111.32 * math.cos(math.radians(lat)))
r = json.load(urllib.request.urlopen(f'https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}&timezone=auto&current=temperature_2m', timeout=30))
tz = r['timezone']
d = os.path.join(HERE, 'places', pid); os.makedirs(d, exist_ok=True)
pose = lambda dist, tilt: {'x': 0, 'z': 0, 'dist': dist, 'az': 20, 'tilt': tilt}
city = {
    'v': 1, 'id': pid, 'name': name, 'title': f'Living {name}', 'region': name,
    'description': f'{name} built on request from data streamed from Overture Maps and the USGS.',
    'tz': tz, 'center': {'lat': lat, 'lon': lon},
    'bounds': {'south': round(lat - dlat, 5), 'west': round(lon - dlon, 5), 'north': round(lat + dlat, 5), 'east': round(lon + dlon, 5)},
    'view': {'open': pose(3400, 26), 'openPhone': pose(4400, 28)},
    'places': [[name, pose(3400, 30)], ['The whole frame', {**pose(round(half * 2600), 50), 'az': 0}]],
    'text': {
        'buildingRest': 'Footprint and height: Overture Maps (OpenStreetMap, Microsoft and Esri building footprints). Height is estimated from the kind of building where none is recorded',
        'form': 'Buildings, streets and water are Overture Maps data, streamed when the place was asked for, and the ground’s height is from the USGS 3D Elevation Program. Colors, windows and trees are stylized.',
        'credits': ['City form: ', ['Overture Maps Foundation', 'https://overturemaps.org/'], ' (with © ', ['OpenStreetMap contributors', 'https://www.openstreetmap.org/copyright'],
                    ', Microsoft and Esri Community Maps footprints); elevation from the ', ['USGS 3D Elevation Program', 'https://www.usgs.gov/3d-elevation-program'],
                    ', with gaps filled from ', ['Terrain Tiles on AWS', 'https://registry.opendata.aws/terrain-tiles/'], '. Aircraft: ', ['adsb.fi', 'https://adsb.fi/'],
                    ' and ', ['adsb.lol', 'https://adsb.lol/'], ' (ODbL). Weather: ', ['Open-Meteo', 'https://open-meteo.com/'], ' (CC BY 4.0). '],
        'standing': 'An independent experiment. Not affiliated with or endorsed by any data provider. Not for navigation, safety or travel decisions.',
    },
}
json.dump(city, open(os.path.join(d, 'city.json'), 'w'), indent=2, ensure_ascii=False)
json.dump({'source': 'streamed from Overture Maps by streaming/place.sh', 'elevation': '3dep', 'ground': 2}, open(os.path.join(d, 'bake.json'), 'w'), indent=2)
print(f'{pid}: {name}, {city["bounds"]}, {tz}')
