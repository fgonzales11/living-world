/** The further live layers of the map of any place: whose data they are and what the list of layers calls them. */
type Credit = string | [string, string];
export const CREDITS: Credit[] = [
  'Bike share: ', ['CityBikes', 'https://citybik.es/'], '. Buses and trains: the agencies’ own open feeds, found through the ', ['Mobility Database', 'https://mobilitydatabase.org/'], '. Tides: ', ['NOAA', 'https://tidesandcurrents.noaa.gov/'], '. Rivers and earthquakes: ', ['U.S. Geological Survey', 'https://www.usgs.gov/'],
  '. Weather alerts: ', ['National Weather Service', 'https://www.weather.gov/'], '. Radar: ', ['Iowa Environmental Mesonet', 'https://mesonet.agron.iastate.edu/'], ' of Iowa State University. Air quality: ', ['Open-Meteo', 'https://open-meteo.com/'], ' (CC BY 4.0), from ', ['Copernicus Atmosphere Monitoring Service', 'https://atmosphere.copernicus.eu/'], ' data. California road closures and message signs: ', ['Caltrans', 'https://quickmap.dot.ca.gov/'], '. ',
];
/** Layers that hold less here than on a baked city, by what they do hold. */
export const NAMED: Record<string, string> = { rail: 'Trains & trams', commuter: 'Regional trains', bus: 'Buses', buoys: 'Tides & rivers', roads: 'Road closures', speed: 'Highway message signs', 'air-sensors': 'Air quality & earthquakes' };
