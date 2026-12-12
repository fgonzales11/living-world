import { describe, expect, it } from 'vitest';
import { Store } from '../server/src/core/store.ts';
import { cleanUrl } from '../server/src/core/pg.ts';
import type { CityEvent, Delta, Entity } from '../shared/model.ts';

const ent = (id: string, o: Partial<Entity> = {}): Entity => ({ id, kind: 'bus', source: 's', label: id, lat: 42.35, lon: -71.06, t: 1, basis: 'observed', props: {}, ...o });
const evt = (id: string, o: Partial<CityEvent> = {}): CityEvent => ({ id, kind: '311', source: 's', title: id, t: 1, severity: 0, basis: 'observed', props: {}, ...o });
/** What a viewer would be shown, without the moment it was taken. */
const state = (s: Store) => { const { now: _, ...rest } = s.snapshot(); return JSON.parse(JSON.stringify(rest)); };

/** A poller's store and a mirror fed only with what the poller publishes. */
function pair() {
  const poller = new Store(), mirror = new Store(), sent: Delta[] = [];
  poller.onDelta((d) => sent.push(JSON.parse(JSON.stringify(d))));
  const pass = () => { poller.flush(); for (const d of sent.splice(0)) mirror.apply(d); mirror.flush(); };
  return { poller, mirror, pass };
}

describe('live relay', () => {
  it('a mirror fed only deltas holds the same city as the poller', () => {
    const { poller, mirror, pass } = pair();
    poller.setEntities('s', '', [ent('a'), ent('b', { props: { color: 'red' } })]);
    poller.setEvents('s', '', [evt('e1'), evt('e2', { lat: 42.36, lon: -71.05 })]);
    poller.setEnv({ key: 'temp', value: 3, t: 1, source: 's', basis: 'observed' });
    poller.setHealth({ id: 's', state: 'ok', failures: 0, entities: 2, events: 2, intervalMs: 1000 });
    pass(); expect(state(mirror)).toEqual(state(poller));
    // moves, a label taken away, one gone, one new
    poller.setEntities('s', '', [ent('a', { lat: 42.4, heading: 90 }), ent('c')]);
    const b = { ...poller.entities.get('a')! }; delete (b as any).heading; poller.putEntity(b);
    poller.setEvents('s', '', [evt('e2', { lat: 42.36, lon: -71.05, title: 'changed' })]);
    pass(); expect(state(mirror)).toEqual(state(poller));
    expect(mirror.entities.get('a')!.heading).toBeUndefined(); expect(mirror.entityIndex.near(42.4, -71.06, 50).map((x) => x.v.id)).toEqual(['a']);
  });

  it('replaying deltas a snapshot already holds changes nothing', () => {
    const { poller, mirror, pass } = pair();
    poller.setEntities('s', '', [ent('a'), ent('b')]); pass();
    const again = new Store(); again.replace(poller.snapshot());
    poller.setEntities('s', '', [ent('a', { lat: 42.5 })]); poller.flush();
    const late = poller.snapshot(); again.replace(late); again.apply({ now: 2, patch: [{ id: 'a', lat: 42.5 }], del: ['b'] });
    pass(); expect(state(again)).toEqual(state(mirror)); expect(state(again)).toEqual(state(poller));
  });

  it('a snapshot replaces what a mirror held, dropping what is gone', () => {
    const m = new Store(); m.putEntity(ent('old')); m.putEvent(evt('gone'));
    m.replace({ now: 1, up: [ent('new')], ev: [evt('kept')] });
    expect([...m.entities.keys()]).toEqual(['new']); expect([...m.events.keys()]).toEqual(['kept']);
  });

  it('keeps only sslmode from an integration database address', () => {
    expect(cleanUrl('postgres://u:p@h.pooler.example.com:6543/postgres?sslmode=require&supa=base-pooler.x')).toBe('postgres://u:p@h.pooler.example.com:6543/postgres?sslmode=require');
  });
});
