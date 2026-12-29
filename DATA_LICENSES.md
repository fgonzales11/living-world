# Data licenses and attribution

The MIT license covers the code in this repository. It does not cover data. Every source keeps its own terms; the full record for each
is in `cities/boston/registry/*.json` and summarized in [DATA_SOURCES.md](cities/boston/DATA_SOURCES.md).

## The baked city

The downloadable city tiles combine several datasets. Because they include OpenStreetMap and Overture data, **the tile package is
offered under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/)**. Keep this attribution with it:

- © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL): streets, rail, land use, inland water, places
- [Overture Maps Foundation](https://overturemaps.org/) (ODbL): building footprints outside Boston, coastline
- City of Boston Planning Department (PDDL): 3D building and bridge models, neighborhood boundaries, street lights
- City of Cambridge GIS: building heights
- USGS 3D Elevation Program (public domain): terrain, building heights and tree positions from LiDAR
- Terrain Tiles (Mapzen, AWS Open Data): terrain in the outer suburbs
- MBTA and MassDOT: route shapes, used under the MassDOT developers license

Overlays (the "Under the city" layers) are a separate layer beside the tiles, made from:

- MassGIS and the Office of Coastal Zone Management: historic high water lines
- City of Boston, Climate Ready Boston (PDDL): sea level rise flood extents
- HIFLD (U.S. Department of Homeland Security): transmission lines. NOAA, via Massachusetts EEA: transmission substations
- Boston Groundwater Trust: lots on wood pilings. No reuse terms are stated; shown with credit
- © OpenStreetMap contributors (ODbL): road tunnels

The city to come is a separate layer beside the tiles, made from:

- City of Boston Planning Department: 3D models of development projects. No licence is stated on the layer; its sibling, the model of existing
  buildings, is PDDL. Shown with credit

What Wikipedia says about a building is fetched when its card is opened, and shown with its source:

- Wikidata (CC0): which buildings have an article or a picture
- Wikipedia (CC BY-SA 4.0): the opening words of the article, with a link to it
- Wikimedia Commons: the picture, under its own licence, with its maker's name and a link to its page

Tours are a list beside the tiles; their narration and pictures are relayed from their maker, not copied:

- National Park Service: tours, stop text, narration and pictures. Generally in the public domain

Maps of the past are not copied: the page shows tiles relayed from their makers, with credit beside the chooser:

- Leventhal Map & Education Center at the Boston Public Library: georeferenced urban atlases (Atlascope), 1798 to 1938
- MassGIS: aerial imagery, 1990s to 2025

Building records are a separate layer beside the tiles, made from:

- City of Boston Assessing (PDDL): property assessment and parcels. The owner's mailing address and the owner-occupancy flag are not used
- City of Boston Environment Department (PDDL): building energy reporting (BERDO)
- Boston Landmarks Commission (PDDL): landmarks
- Boston Planning Department (PDDL): Article 80 development projects
- Massachusetts Historical Commission, distributed by MassGIS: Inventory of Historic and Archaeological Assets (MACRIS). No reuse terms are stated; it is shown with credit and a link to each record

## Live feeds with conditions

The map of any place (`npm run live`) uses the first and the ships' source below as the baked cities do.

| Source | Condition |
|---|---|
| adsb.fi (aircraft) | Personal, non-commercial use, with citation and link. `AIRCRAFT_PROVIDER=adsb.lol` switches to ODbL data. |
| Open-Meteo (weather model) | CC BY 4.0, free tier is non-commercial |
| MBTA | MassDOT developers license; no use of MBTA marks or implied endorsement |
| Open Waters AIS (ships) | Free for personal use; commercial use by arrangement. Credit Open Waters AIS (openwaters.io/ais) and, for partner data, AISHub (aishub.net). Volunteer-receiver data is CC0 and the aggregate ODbL. Not for navigation. |
| Caltrans (road cameras in California) | Published at no charge under Caltrans' [Conditions of Use](https://dot.ca.gov/conditions-of-use), with credit |
| ALERTCalifornia, UC San Diego (lookout cameras) | CC BY-NC-ND 4.0: non-commercial, unchanged, with credit. Pictures are shown from its own site, not copied |
| CityBikes (bike share docks) | Free service; asks to be named and linked. It gathers operators' own feeds, whose terms vary |
| Public transport agencies (`server/src/feeds/more/_transit.json`) | Each agency's own developer terms, linked from the [Mobility Database](https://mobilitydatabase.org/) |
| Open-Meteo air quality | CC BY 4.0, free tier is non-commercial; credit Copernicus Atmosphere Monitoring Service too |
| National Weather Service, NOAA tides, U.S. Geological Survey, Iowa Environmental Mesonet radar | Public domain; credit appreciated |
| Caltrans (closures and message signs) | As its cameras above |
| iNaturalist | Observations carry their observers' licenses; only facts and links are shown |
| OurAirports (airports and runways) | Public domain |
| Venue coordinates | Partly from OpenStreetMap (ODbL) |

## Aerial photographs under the map of any place

Read by the visitor's browser from the publisher, not copied. The list is `web/src/stream/photos.ts`; the page credits those in view.

| Source | Terms |
|---|---|
| U.S. Geological Survey, The National Map; USDA NAIP | Public domain |
| MassGIS, Commonwealth of Massachusetts EOTSS | Public domain |
| Geoportal Berlin, TrueDOP 2025 | Datenlizenz Deutschland Zero 2.0 |
| Bayerische Vermessungsverwaltung, DOP20 | CC BY 4.0 |
| Direção-Geral do Território (Portugal), orthophotos 2025 | CC BY 4.0 |
| swisstopo, SWISSIMAGE | Free for any use, with credit |
| basemap.at (Austria) | CC BY 4.0 |
| Kadaster / Beeldmateriaal.nl (Netherlands) | CC BY 4.0; not for bulk download |
| IGN (France), BD ORTHO | Licence Ouverte 2.0 |
| PNOA, scne.es (Spain) | CC BY 4.0 |
| Geospatial Information Authority of Japan, 地理院タイル | Free to show live, with credit and link |
| State of New South Wales (Spatial Services) | CC BY |
| EOxCloudless 2016 by EOX IT Services GmbH, with modified Copernicus Sentinel data 2016 & 2017 | CC BY 4.0. The mosaics of later years are non-commercial and not used |

## Feeds whose terms are not stated or are unclear

Included because they are openly published and this is a small non-commercial experiment. Any can be switched off with
`DISABLE_ADAPTERS`, and we will remove one on request from its publisher.

- **IODA** (Georgia Tech): no data license found
- **WHOI Robots4Whales**, **MWRA CSO and reservoir pages**: public pages with no stated data terms
- **Passio GO** shuttle feeds: listed publicly on Transitland, no terms found
- **TransitMatters** slow zones, **atis.info** (Logan ATIS), **Bluebikes** GBFS: public feeds, data terms not stated or not read
- **data.boston.gov**: robots.txt asks crawlers to skip `/api/`; the documented open-data API is polled every 3 to 12 hours

## Software and textures of the street level

`web/street` is HakoniwaCity, © 2026 Takafumi Nakanishi, MIT, changed as listed in `web/street/CHANGES.md`. Its textures, sign lettering and
optional Japanese data layers have their own terms, in `web/street/NOTICE.md` and `web/street/THIRD_PARTY_FONTS.md`. The character Takanyan and
the project's own pictures are not included. A street is built from Overture Maps data (partly © OpenStreetMap contributors, ODbL) and its elevation from
Mapterhorn or Terrain Tiles; the page shows the credits of what it used.

## Not used

Sources whose terms or access controls rule this use out are recorded as `restricted` in the registry and are not contacted. Adapters for
Amtrak, MLB and NHL exist but stay off until an operator confirms permission.

Living Boston is an independent experiment, not affiliated with or endorsed by the MBTA, the City of Boston or any data provider.
Names and marks belong to their owners.
