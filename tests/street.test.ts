import { describe, expect, it } from 'vitest';
import { oneway, pieces, spanOf } from '../web/src/street/raw.ts';
import { regionOf } from '../web/src/street/region.ts';
import { easeOff, fits, nextTown, readStart, runway, seasonAt, SIDE_LITE, stickAt, streetWeather } from '../web/src/street/walk.ts';
import { dress, hand, setDress, trades, words } from '../web/street/src/dress.js';
// @ts-expect-error plain JavaScript
import { halve, large } from '../web/street/src/style/slim.js';

type Pt = [number, number];

describe('the address of a street', () => {
  it('reads where, when and how large', () => expect(readStart('?at=48.857,2.359&name=Paris&size=430&hour=18.6&weather=rain&season=autumn')).toEqual({ at: { lat: 48.857, lon: 2.359 }, name: 'Paris', size: 450, hour: 18.5, weather: 'rain', season: 'autumn', matrix: false }));
  it('asks for a place when there is none, or none on earth', () => { for (const q of ['', '?at=', '?at=paris', '?at=95,10', '?at=10']) expect(readStart(q).at).toBeNull(); });
  it('ignores what it does not know', () => expect(readStart('?at=0,0&weather=frogs&season=x&hour=noon')).toMatchObject({ at: { lat: 0, lon: 0 }, hour: null, weather: null, season: null }));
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
