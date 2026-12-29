// What traffic is like where and when, as tables. flow.js reads them. Where each comes from, and what is an estimate, is written beside it and in docs/TRAFFIC.md.
// Shares of a day by hour are percentages that add up to about 100, from midnight; days run from Sunday; months from January.

/** Hours of the day, by the way of life of a region: a working day, a Saturday-like day, a Sunday-like day. */
export const HOURS = {
  america: { work: [0.9, 0.6, 0.5, 0.6, 1.1, 2.5, 5.0, 7.1, 6.9, 5.5, 5.0, 5.2, 5.5, 5.6, 6.2, 7.1, 7.7, 7.9, 5.9, 4.3, 3.4, 2.8, 2.0, 1.4], free: [1.9, 1.3, 1.0, 0.8, 0.9, 1.4, 2.4, 3.5, 4.6, 5.6, 6.3, 6.8, 7.1, 7.1, 7.0, 6.9, 6.7, 6.3, 5.6, 4.7, 3.9, 3.4, 2.8, 2.1], rest: [2.2, 1.5, 1.2, 0.8, 0.7, 1.0, 1.7, 2.4, 3.6, 5.1, 6.3, 7.1, 7.7, 7.7, 7.6, 7.5, 7.3, 6.8, 5.9, 5.0, 4.0, 3.2, 2.3, 1.6] },
  europe: { work: [0.7, 0.4, 0.4, 0.5, 1.0, 2.2, 4.6, 7.2, 7.2, 5.8, 5.3, 5.4, 5.6, 5.7, 6.0, 6.8, 7.9, 8.0, 6.3, 4.6, 3.3, 2.4, 1.8, 1.2], free: [1.5, 1.0, 0.8, 0.7, 0.8, 1.4, 2.3, 3.5, 5.0, 6.4, 7.4, 7.8, 7.7, 7.2, 6.8, 6.6, 6.4, 6.1, 5.3, 4.2, 3.2, 2.7, 2.4, 1.9], rest: [1.9, 1.3, 0.9, 0.7, 0.7, 1.0, 1.5, 2.1, 3.4, 5.5, 7.3, 8.1, 7.9, 7.5, 7.5, 7.6, 7.5, 7.1, 6.1, 5.0, 3.8, 2.8, 1.9, 1.2] },
};
/** Which of those a region follows, how busy its days and months are against the average one, and how many of its vehicles are what. */
export const REGIONS = {
  america: { hours: 'america', days: [0.80, 0.99, 1.02, 1.04, 1.06, 1.12, 0.97], months: [0.91, 0.94, 1.00, 1.02, 1.04, 1.06, 1.04, 1.05, 1.01, 1.02, 0.98, 0.96], trucks: 0.07, buses: 0.01, taxis: 0.02, twowheel: 0.01 },
  europe: { hours: 'europe', days: [0.77, 1.02, 1.05, 1.06, 1.07, 1.10, 0.93], months: [0.91, 0.95, 0.99, 1.02, 1.04, 1.05, 1.04, 1.02, 1.03, 1.02, 0.99, 0.95], trucks: 0.06, buses: 0.02, taxis: 0.03, twowheel: 0.03 },
};
/** Countries that differ from America's or Europe's habits: region, and the days off (0 Sunday). Everything else falls back by continent (flow.js). */
export const COUNTRIES = { US: { region: 'america' }, CA: { region: 'america' }, GB: { region: 'europe' } };
/** Cities: how much longer a trip takes than on an empty road over the year, in per cent (jam), and what sets them apart. r: how far the city reaches, km. */
export const CITIES = [{ name: 'New York', lat: 40.7128, lon: -74.006, r: 25, jam: 35, taxis: 0.2 }];
/** Days on which people do not go to work: by country, as [month, day], or as a word flow.js can work out. like: the kind of day it is, k: how busy against such a day. */
export const HOLIDAYS = { '*': [{ on: [1, 1], name: "New Year's Day", like: 'rest', k: 0.75 }], US: [{ on: [12, 25], name: 'Christmas Day', like: 'rest', k: 0.6 }] };
/** Vehicles a lane carries over an average day, by kind of road, in the middle of a city and at its edge. */
export const LANES = { highway: { mid: 19000, edge: 14000, capacity: 2000, free: 27 }, arterial: { mid: 7500, edge: 5000, capacity: 800, free: 13 }, street: { mid: 2400, edge: 1200, capacity: 500, free: 9.5 } };
/** What weather does: to how many set out, and to how fast they drive. */
export const WEATHER = { clear: [1, 1], cloudy: [1, 1], after: [1, 0.97], fog: [0.96, 0.88], rain: [0.97, 0.92], thunder: [0.93, 0.85], sleet: [0.85, 0.75], snow: [0.75, 0.68] };
