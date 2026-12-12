import { OFFLINE } from '../offline.ts';
import { h, svg } from './dom.ts';

const FIGURE = 'M12 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM10 21l1-6-2-2 1-5 4 2 2 3M13 9l-3 1M12 15l3 6';
import type { Engine } from '../engine/engine.ts';

type Travel = 'walk' | 'drive';

// Keep the map mounted at its current camera pose. Only one renderer runs at a time.
export function streetControls(engine: Engine) {
  async function enter(mode: Travel) {
    const frame = h('iframe', { title: 'San Francisco street view' });
    const status = h('span', { role: 'status' }, 'Loading San Francisco…');
    const close = h('button', { onclick: () => dialog.close() }, '← Map');
    const dialog = h('dialog', { class: 'sf-street', 'aria-label': 'Explore San Francisco' },
      h('header', {}, close, status), frame);
    const request = new AbortController();
    const wasManual = engine.manual;
    dialog.onclose = () => {
      request.abort();
      dialog.remove();
      engine.manual = wasManual;
    };
    document.body.append(dialog);
    dialog.showModal();
    engine.manual = true;
    frame.onload = () => {
      status.textContent = 'San Francisco · Waterfront';
      frame.focus();
    };
    if (!OFFLINE) {
      frame.src = '/sf-waterfront.html?mode=' + mode;
      return;
    }
    try {
      const response = await fetch('/sf-waterfront.bin', { signal: request.signal });
      if (!response.ok || !response.body) throw Error('Missing street scene');
      const page = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).text();
      if (!dialog.open) return;
      if (!page.includes('__TRAVEL__')) throw Error('Invalid street scene');
      frame.srcdoc = page.replace('__TRAVEL__', mode);
    } catch (err) {
      if (!request.signal.aborted) {
        console.error(err);
        status.textContent = 'Street view unavailable. Return to the map to retry.';
      }
    }
  }
  const menu = h('div', { class: 'sf-menu', role: 'menu', hidden: true },
    h('button', { role: 'menuitem', onclick: () => { close(); void enter('walk'); } }, 'Walk'),
    h('button', { role: 'menuitem', onclick: () => { close(); void enter('drive'); } }, 'Drive'));
  const toggle = h('button', { class: 'ib', id: 'b-sf', title: 'Enter SF', 'aria-label': 'Enter SF', 'aria-haspopup': 'menu', 'aria-expanded': 'false' }, svg(FIGURE));
  function close() { menu.hidden = true; toggle.setAttribute('aria-expanded', 'false'); }
  toggle.onclick = () => { menu.hidden = !menu.hidden; toggle.setAttribute('aria-expanded', String(!menu.hidden)); };
  document.addEventListener('pointerdown', (e) => { if (!wrap.contains(e.target as Node)) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  const wrap = h('div', { class: 'sf-entry' }, toggle, menu);
  return wrap;
}
