import { describe, expect, it } from 'vitest';
import { oneway, pieces, spanOf } from '../web/src/street/raw.ts';
import { regionOf } from '../web/src/street/region.ts';
import { easeOff, fits, incidentIn, nextTown, previewed, readStart, runway, seasonAt, SIDE_LITE, stickAt, streetWeather, WIND } from '../web/src/street/walk.ts';
import { dress, hand, setDress, trades, words } from '../web/street/src/dress.js';
// @ts-expect-error plain JavaScript
import { halve, large } from '../web/street/src/style/slim.js';

type Pt = [number, number];

describe('the address of a street', () => {
  it('keeps the Futuristic streets a night, wet unless it rains or snows', () => {
    const f = readStart('?at=1,2&hour=12&weather=clear&basemap=futuristic'); expect([f.future, f.matrix, f.hour, f.weather]).toEqual([true, false, 22, 'after']);
    expect(readStart('?at=1,2&weather=snow&basemap=futuristic').weather).toBe('snow'); expect(readStart('?at=1,2&hour=12&basemap=cyberpunk')).toMatchObject({ hour: 12, matrix: false }); expect(readStart('?at=1,2').future).toBeUndefined();
  });
  it('reads where, when and how large', () => expect(readStart('?at=48.857,2.359&name=Paris&size=430&hour=18.6&weather=rain&season=autumn')).toEqual({ at: { lat: 48.857, lon: 2.359 }, name: 'Paris', size: 450, hour: 18.6, weather: 'rain', season: 'autumn', matrix: false, wind: null, incident: null }));
  it('asks for a place when there is none, or none on earth', () => { for (const q of ['', '?at=', '?at=paris', '?at=95,10', '?at=10']) expect(readStart(q).at).toBeNull(); });
  it('takes a date, and the season from it unless one is named', () => { expect(readStart('?at=40,-74&date=2026-12-25')).toMatchObject({ date: [2026, 12, 25], season: 'actual' }); expect(readStart('?at=40,-74&date=2026-12-25&season=summer').season).toBe('summer'); expect(readStart('?at=40,-74&date=soon').date).toBeUndefined(); });
  it('follows the clock of the place where the map did', () => {
    expect(readStart('?at=40,-74&hour=now&tz=America/New_York&weather=rain&actual=clear')).toMatchObject({ live: true, hour: null, tz: 'America/New_York', weather: 'rain', actual: 'clear', season: 'actual' });
    expect(readStart('?at=40,-74&hour=7&tz=Mars/Olympus').tz).toBeUndefined(); expect(readStart('?at=40,-74&hour=7').live).toBeUndefined();
    const night = readStart('?at=40,-74&hour=now&tz=America/New_York&season=actual&date=2026-12-25&basemap=matrix'); expect(night).toMatchObject({ hour: 22, season: 'winter' }); expect(night.live).toBeUndefined();
  });
  it('shows what is looked at in the map\'s light panel', () => {
    expect(previewed(null, 'cloudy')).toEqual({ season: 'actual', weather: 'cloudy' }); expect(previewed('snow', 'clear')).toEqual({ season: 'winter', weather: 'snow' });
    expect(previewed('fog', 'clear')).toEqual({ season: 'actual', weather: 'fog' }); expect(previewed('autumn', 'snow')).toEqual({ season: 'autumn', weather: 'clear' });
    expect(streetWeather({ wx: 'fog' })).toBe('fog'); expect(streetWeather({ cloud: 0.1, snowDepthM: 0.1 })).toBe('lying'); expect(streetWeather({ cloud: 0.9, snowDepthM: 0.1 })).toBe('lying-cloudy'); expect(streetWeather({ wx: 'rain', snowDepthM: 0.1 })).toBe('rain');
  });
  it('ignores what it does not know', () => expect(readStart('?at=0,0&weather=frogs&season=x&hour=noon')).toMatchObject({ at: { lat: 0, lon: 0 }, hour: null, weather: null, season: null }));
});

describe('a windy day and a line brought down', () => {
  it('reads how hard it blows', () => {
    expect(readStart('?at=1,2').wind).toBeNull(); expect(readStart('?at=1,2&wind=gale').wind).toBe(WIND.gale); expect(readStart('?at=1,2&wind=1.5').wind).toBe(1.5);
    expect(readStart('?at=1,2&wind=99').wind).toBe(4); expect(readStart('?at=1,2&wind=storm').wind).toBeNull(); expect(readStart('?at=1,2&wind=gale&basemap=matrix').wind).toBeNull();
  });
  it('reads a ride, which has its own place', () => {
    const s = readStart('?ride=giant-dipper'); expect(s.ride).toBe('giant-dipper'); expect(s.at).toEqual({ lat: 36.96436, lon: -122.0161 }); expect(readStart('?at=48.857,2.359&ride=giant-dipper').at!.lat).toBeCloseTo(36.964, 2);
    expect(readStart('?at=36.9640,-122.0160&ride=giant-dipper').at).toEqual({ lat: 36.964, lon: -122.016 }); expect(readStart('?ride=ferris').ride).toBeUndefined(); expect(readStart('?at=1,2&ride=giant-dipper&basemap=matrix').ride).toBeUndefined();
  });
  it('reads a downed line, which comes with a wind', () => {
    const s = readStart('?at=38.5788,-122.5797&incident=downed-line&line=38.5788,-122.5800;38.5788,-122.5790');
    expect(s.incident).toEqual({ kind: 'downed-line', at: { lat: 38.5788, lon: -122.5797 }, line: [{ lat: 38.5788, lon: -122.58 }, { lat: 38.5788, lon: -122.579 }] }); expect(s.wind).toBe(WIND.windy);
    expect(readStart('?at=38.5788,-122.5797&incident=downed-line&wind=gale').wind).toBe(WIND.gale); expect(readStart('?at=38.5788,-122.5797&incident=downed-line').incident!.line).toBeNull();
    expect(readStart('?at=38.5788,-122.5797&incident=downed-line&line=x;y').incident!.line).toBeNull();
    expect(readStart('?at=38.5798,-122.5797&incident=downed-line&there=38.5788,-122.5797').incident!.at).toEqual({ lat: 38.5788, lon: -122.5797 });      // entered elsewhere
    for (const q of ['?incident=downed-line', '?at=1,2&incident=flood', '?at=1,2&incident=downed-line&basemap=matrix']) expect(readStart(q).incident).toBeNull();
  });
  it('puts it in the metres of the square it lies in, and in no other', () => {
    const inc = readStart('?at=38.5788,-122.5797&incident=downed-line&line=38.5788,-122.5800;38.5788,-122.5790').incident;
    expect(incidentIn(inc, 38.5788, -122.5797, 300)).toEqual({ kind: 'downed-line', at: [0, 0], along: [1, 0] });                       // the line runs east
    const moved = incidentIn(inc, 38.5797, -122.5797, 300)!; expect(moved.at[0]).toBeCloseTo(0, 1); expect(moved.at[1]).toBeGreaterThan(95); expect(moved.at[1]).toBeLessThan(105);   // a square 100 m to the north: it lies to the south
    expect(incidentIn(inc, 38.5838, -122.5797, 300)).toBeNull(); expect(incidentIn(null, 38.5788, -122.5797, 300)).toBeNull();
    expect(incidentIn({ ...inc!, line: null }, 38.5788, -122.5797, 300)!.along).toBeNull();
  });
});

describe('a phone or a tablet', () => {
  it('is given a smaller square, unless the address asks for a size', () => { expect(readStart('?at=1,2', SIDE_LITE).size).toBe(250); expect(readStart('?at=1,2&size=400', SIDE_LITE).size).toBe(400); expect(readStart('?at=1,2').size).toBe(500); });
  it('walks where the thumb points', () => {
    expect(stickAt(3, -4, 50)).toEqual({ x: 0, y: 0 }); expect(stickAt(0, -25, 50)).toEqual({ x: 0, y: 0.5 });
    const far = stickAt(300, 400, 50); expect(far.x).toBeCloseTo(0.6); expect(far.y).toBeCloseTo(-0.8);
  });
  it('halves pictures by the mean, and leaves the lettering of small signs', () => {
    expect(halve({ data: new Uint8Array([0, 0, 0, 255, 4, 8, 0, 255, 0, 0, 0, 255, 4, 8, 0, 255]), width: 2, height: 2 })).toEqual({ data: new Uint8Array([2, 4, 0, 255]), width: 1, height: 1 });
    expect(large('map', 512, 128)).toBe(false); expect(large('map', 512, 512)).toBe(true); expect(large('normalMap', 256, 256)).toBe(true);
  });
});

describe('walking on', () => {
  it('asks for the next square in good time, ahead of where one is going', () => {
    expect(nextTown(0, 0, [0, 0], 250)).toBeNull(); expect(nextTown(190, 0, [0, 0], 250)).toEqual([190, 0]);
    expect(nextTown(190, 0, [-1.4, 0], 250)).toBeNull();                                   // walking back in
    const [x, z] = nextTown(190, 10, [1.4, 0], 250)!; expect(x).toBeGreaterThan(200); expect(z).toBe(10);
  });
  it('measures the way left in the direction one goes', () => { expect(runway(100, 0, [1, 0], 250)).toBe(150); expect(runway(100, 0, [-1, 0], 250)).toBe(350); expect(runway(100, 200, [0, 0], 250)).toBe(50); });
  it('goes into a square only when it reaches past one', () => { expect(fits(200, 0, -10, 0, 250)).toBe(true); expect(fits(200, 0, -245, 0, 250)).toBe(false); expect(fits(249, 0, -245, 0, 250)).toBe(true); expect(fits(0, 0, 300, 0, 250)).toBe(false); });
  it('takes the map\'s weather and season', () => {
    expect(streetWeather({ wx: 'thunder' })).toBe('rain'); expect(streetWeather({ cloud: 0.9 })).toBe('cloudy'); expect(streetWeather(null)).toBe('clear');
    const july = Date.UTC(2026, 6, 1); expect(seasonAt(july, 48)).toBe('summer'); expect(seasonAt(july, -34)).toBe('winter'); expect(seasonAt(july, 10)).toBe('summer');
  });
});

describe('a country\'s streets', () => {
  it('knows the side of the road and the language', () => {
    expect(regionOf('US')).toMatchObject({ preset: 'north-america', side: 'right', words: 'en' }); expect(regionOf('GB')).toMatchObject({ preset: 'europe', side: 'left' });
    expect(regionOf('FR')).toMatchObject({ preset: 'europe', side: 'right', words: 'fr' }); expect(regionOf('JP')).toMatchObject({ preset: 'japan-city', side: 'left', words: 'ja' }); expect(regionOf(null).preset).toBe('world-city');
  });
  it('dresses a town in them, and leaves a Japanese one as it was', () => {
    setDress({ dress: 'local' }, regionOf('FR')); expect(hand()).toBe(-1); expect(dress().japanese).toBe(false); expect(trades().some((t: any) => t.words.includes('Boulangerie'))).toBe(true);
    setDress({}, regionOf('JP')); expect(hand()).toBe(1); expect(dress().japanese).toBe(true); expect(words()).toBeNull();
  });
});

describe('roads and railways cut by the map\'s tiles', () => {
  const line: Pt[] = [[0, 0], [100, 0]];
  it('cuts a line where its bridge begins and ends', () => {
    const out = pieces(line, [0, 1], [{ values: ['is_bridge'], between: [0.25, 0.5] }], [{ value: 1, between: [0.25, 0.5] }]);
    expect(out.map((p) => [p.points[0][0], p.points.at(-1)![0], p.bridge, p.layer])).toEqual([[0, 25, false, 0], [25, 50, true, 1], [50, 100, false, 0]]);
  });
  it('finds where a cut line lies along its road from two junctions', () => {
    const span = spanOf(line, [{ p: [20, 0], at: 0.52 }, { p: [80, 0], at: 0.58 }, { p: [50, 40], at: 0.9 }])!; expect(span[0]).toBeCloseTo(0.5); expect(span[1]).toBeCloseTo(0.6);
    const out = pieces(line, span, [{ values: ['is_tunnel'], between: [0.55, 1] }], []); expect(out.map((p) => p.tunnel)).toEqual([false, true]); expect(out[0].points.at(-1)![0]).toBeCloseTo(50);
    expect(spanOf(line, [{ p: [20, 0], at: 0.5 }])).toBeNull();
  });
  it('reads one-way streets', () => {
    expect(oneway('[{"access_type":"denied","when":{"heading":"backward"}}]')).toBe(1); expect(oneway('[{"access_type":"denied","when":{"heading":"forward"}}]')).toBe(-1);
    expect(oneway('[{"access_type":"denied","when":{"heading":"backward","mode":["bicycle"]}}]')).toBe(0); expect(oneway(null)).toBe(0);
  });
});
