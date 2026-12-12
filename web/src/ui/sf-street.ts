import { OFFLINE } from '../offline.ts';
import { h } from './dom.ts';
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
  return h('div', { class: 'sf-entry', role: 'group', 'aria-label': 'Enter San Francisco' },
    h('span', {}, 'Enter SF'),
    h('button', { onclick: () => enter('walk') }, 'Walk'),
    h('button', { onclick: () => enter('drive') }, 'Drive'));
}
