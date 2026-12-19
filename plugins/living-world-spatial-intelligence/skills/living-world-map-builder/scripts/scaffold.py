#!/usr/bin/env python3
"""Create an explicit sample-data MapLibre city map starter, without claiming live feeds."""
import argparse
from pathlib import Path
import json

p = argparse.ArgumentParser()
p.add_argument('destination')
p.add_argument('--name', default='Living World Map')
p.add_argument('--longitude', type=float, default=-71.0589)
p.add_argument('--latitude', type=float, default=42.3601)
a = p.parse_args()
out = Path(a.destination).expanduser().resolve()
out.mkdir(parents=True, exist_ok=True)
(out/'package.json').write_text(json.dumps({'name':'living-world-map-starter','private':True,'version':'0.1.0','type':'module','scripts':{'dev':'vite --host 0.0.0.0','build':'vite build','preview':'vite preview'},'dependencies':{'maplibre-gl':'^5.0.0','vite':'^7.0.0'}},indent=2)+'\n')
(out/'index.html').write_text('''<!doctype html><html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>Living World Map</title></head><body><div id="app"></div><script type="module" src="/src.js"></script></body></html>''')
js = '''import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import './style.css';
const APP_NAME=__NAME__, center=[__LON__,__LAT__];
document.querySelector('#app').innerHTML = `<header><b>${APP_NAME}</b><span>DEMO — synthetic data, not live telemetry</span></header><main><div id="map"></div><aside><h2>Layer control</h2><label><input type="checkbox" id="sensors" checked> Example sensors</label><p id="info">Select a marker to inspect.</p><p>Source: synthetic sample. Replace with an authorized provider adapter.</p></aside></main>`;
const map=new maplibregl.Map({container:'map',style:'https://demotiles.maplibre.org/style.json',center,zoom:11});
map.addControl(new maplibregl.NavigationControl(),'top-left');
const data={type:'FeatureCollection',features:[{type:'Feature',id:'demo-1',geometry:{type:'Point',coordinates:center},properties:{name:'Example sensor',quality:'synthetic',value:'Sample only'}}]};
map.on('load',()=>{map.addSource('sensors',{type:'geojson',data});map.addLayer({id:'sensors',type:'circle',source:'sensors',paint:{'circle-radius':9,'circle-color':'#12cedc','circle-stroke-width':2,'circle-stroke-color':'#082c39'}});map.on('click','sensors',e=>{document.querySelector('#info').textContent=`${e.features[0].properties.name}: ${e.features[0].properties.value} (${e.features[0].properties.quality})`;});map.on('mouseenter','sensors',()=>map.getCanvas().style.cursor='pointer');map.on('mouseleave','sensors',()=>map.getCanvas().style.cursor='');document.querySelector('#sensors').addEventListener('change',e=>map.setLayoutProperty('sensors','visibility',e.target.checked?'visible':'none'));});
'''.replace('__NAME__',json.dumps(a.name)).replace('__LON__',str(a.longitude)).replace('__LAT__',str(a.latitude))
(out/'src.js').write_text(js)
(out/'style.css').write_text('''*{box-sizing:border-box}html,body,#app{margin:0;height:100%;font:14px system-ui,sans-serif;background:#081b2b;color:#e3f5fc}header{height:54px;display:flex;align-items:center;justify-content:space-between;padding:0 18px;gap:10px}header span{font-size:12px;color:#e4ba72}main{display:flex;height:calc(100% - 54px)}#map{min-width:0;flex:1}aside{width:265px;padding:14px;background:#112b3f}aside h2{font-size:16px}label{display:block;min-height:40px}@media(max-width:700px){main{flex-direction:column}#map{min-height:55vh}aside{width:100%;flex:1;overflow:auto}header{font-size:12px}}''')
(out/'README.md').write_text(f'# {a.name}\n\nStarter MapLibre application with **synthetic demo data only**. No live data feed, terrain source, or city building dataset is installed.\n\nRun `npm install && npm run dev`; production build `npm run build`.\n\nAdd authorized, attributed providers and a persistent ingestion/event store to implement an actual living world.\n')
print(out)
