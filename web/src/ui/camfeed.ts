import type { Entity } from '../../../shared/model.ts';
import { CITY } from '../../../shared/city.ts';
import { LIVE } from '../offline.ts';
import { h, safeUrl, svg } from './dom.ts';

/** A camera worth watching: it says how often its picture is renewed (props.refresh, in seconds), or it sends video. */
export const isFeed = (e: Entity) => e.kind === 'camera' && !!safeUrl(e.props.image) && (+(e.props.refresh as number) > 0 || !!safeUrl(e.props.video));
const HLS = 'application/vnd.apple.mpegurl';

/**
 * The window a camera opens in, over the map. It shows the camera's video where the camera sends one and the browser can
 * play it, and otherwise its newest still, asked for again as often as the camera makes one. Video comes from the camera's
 * owner and only from a site the city file names ("media"); stills come through this site's own relay, or, on the map of any
 * place, which has none, from the camera's owner too. The window is
 * dragged by its top and closed by its button or Escape, and one camera is open at a time.
 */
export class FeedWindow {
  private el = h('section', { class: 'feedwin', hidden: true, role: 'dialog', 'aria-label': 'Camera feed' });
  private foot = h('div', { class: 'fw-foot' }); private said = h('b', {}); private id = ''; private key = ''; private at: [number, number] | null = null;
  private timer: ReturnType<typeof setInterval> | undefined; private quit: (() => void) | null = null;
  constructor(root: HTMLElement, private close: () => void) { root.append(this.el); }
  /** the camera shown, or '' */
  get open() { return this.el.hidden ? '' : this.id; }

  /** Open on this camera, or, when it is the one already open, only renew the lines under the picture. */
  show(e: Entity, kick: string, foot: (Node | null)[]) {
    const key = foot.map((n) => n?.textContent ?? '').join('¦');
    if (this.open === e.id) { if (key !== this.key) { this.key = key; this.foot.replaceChildren(...(foot.filter(Boolean) as Node[])); } return; }
    this.stop(); this.id = e.id; this.key = key; this.foot.replaceChildren(...(foot.filter(Boolean) as Node[]));
    const p = e.props as any, image = safeUrl(p.image)!, every = Math.min(300, Math.max(10, +p.refresh || 60));
    const nth = () => Math.floor(Date.now() / (every * 1000)), still = () => LIVE ? image + (image.includes('?') ? '&' : '?') + 't=' + nth() : '/api/img?u=' + encodeURIComponent(image) + '&t=' + nth();
    const img = h('img', { alt: e.label, src: still() }), view = h('div', { class: 'fw-view' }, img);
    // until the first picture arrives, and when none does, the window says so, in place of the browser's sign for a broken one
    let state = 'waiting', tries = 0; const playing = () => !!view.querySelector('video:not([hidden])'), often = every < 60 ? `A new still every ${every} seconds` : every === 60 ? 'A new still every minute' : `A new still every ${Math.round(every / 60)} minutes`;
    const stills = () => { if (playing()) return; img.hidden = state !== 'shown'; this.said.textContent = state === 'shown' ? often : state === 'waiting' ? 'Waiting for its picture' : 'This camera is sending no picture just now'; };
    img.addEventListener('load', () => { state = 'shown'; stills(); });
    // a connection that failed is often good the second time
    img.addEventListener('error', () => { state = 'none'; stills(); if (tries++ < 3) setTimeout(() => { if (img.isConnected && state === 'none') img.src = still() + '&r=' + tries; }, 3000); });
    // the next still is loaded aside and shown when it has arrived, so the picture never blinks to nothing. It is kept
    // current under the video too, so that the still is a new one whenever the video gives way to it
    this.timer = setInterval(() => { if (document.hidden || !img.isConnected) return; const n = new Image(); n.onload = () => { if (img.isConnected) img.src = n.src; }; n.src = still(); }, every * 1000);
    stills();
    const src = safeUrl(p.video); if (src && (CITY.media ?? []).includes(new URL(src).origin)) void this.play(src, view, img, stills);
    const top = h('header', { class: 'fw-top' }, h('p', { class: 'kick' }, kick), h('h2', {}, e.label), h('button', { class: 'x', 'aria-label': 'Close', onclick: () => this.close() }, svg('M6 6l12 12M18 6L6 18', 14)));
    this.drag(top);
    this.el.replaceChildren(top, view, h('p', { class: 'fw-cap' }, this.said, p.attribution ? ` · ${p.attribution}` : ''), this.foot);
    this.el.hidden = false; this.place();
  }
  hide() { if (this.el.hidden) return; this.stop(); this.el.hidden = true; this.el.replaceChildren(); }

  private stop() { clearInterval(this.timer); this.quit?.(); }
  /**
   * The camera's video, laid over the still once it is really playing: not every camera sends video at every hour, and
   * until it does, and whenever it fails, the still is what is shown. The stream is HLS. Most browsers need a player for
   * it, which is fetched only now; one that cannot run the player but plays HLS itself (an older iPhone) is left to.
   */
  private async play(src: string, view: HTMLElement, img: HTMLImageElement, stills: () => void) {
    const v = h('video', { muted: true, autoplay: true, playsInline: true, hidden: true }); let player: { destroy(): void } | undefined, over = false, was = -1, idle = 0;
    const wait = setTimeout(() => { if (v.hidden) drop(); }, 20000);
    // video that stops moving is worse than a still that says what it is: twelve seconds without a new moment and the still is back
    const watch = setInterval(() => { if (v.hidden || document.hidden) return; if (v.currentTime !== was) { was = v.currentTime; idle = 0; } else if (++idle >= 3) drop(); }, 4000);
    const quit = () => { if (over) return; over = true; clearTimeout(wait); clearInterval(watch); player?.destroy(); v.pause(); v.removeAttribute('src'); v.load(); v.remove(); if (this.quit === quit) this.quit = null; };
    const drop = () => { if (over) return; quit(); stills(); };
    this.quit = quit; view.append(v);
    // a browser does not start by itself a video that is not in view yet, and this one is not until it plays
    v.addEventListener('canplay', () => { if (!over && v.paused) void v.play().catch(() => {}); });
    v.addEventListener('playing', () => { if (over) return; clearTimeout(wait); v.hidden = false; img.hidden = true; this.said.textContent = 'Live video'; });
    v.addEventListener('ended', drop);
    try {
      const { default: Hls } = await import('hls.js/light'); if (over) return;
      if (Hls.isSupported()) {
        // a stream joined in the middle of a picture can trip the decoder: the player is asked to start over, twice at most
        const p = new Hls(); let mended = 0; player = p;
        p.on(Hls.Events.ERROR, (_e, d) => { if (!d.fatal) return; if (d.type === Hls.ErrorTypes.MEDIA_ERROR && mended++ < 2) p.recoverMediaError(); else drop(); });
        p.loadSource(src); p.attachMedia(v); return;
      }
    } catch { if (over) return; /* the player did not arrive: the browser's own is tried */ }
    if (v.canPlayType(HLS)) { v.addEventListener('error', drop); v.src = src; } else drop();
  }
  /** where the visitor last put it, kept inside the page */
  private place() {
    if (!this.at) { this.el.style.left = this.el.style.top = ''; this.el.classList.remove('moved'); return; }
    const w = this.el.offsetWidth, x = Math.max(8, Math.min(innerWidth - w - 8, this.at[0])), y = Math.max(8, Math.min(innerHeight - 60, this.at[1]));
    this.el.classList.add('moved'); this.el.style.left = x + 'px'; this.el.style.top = y + 'px';
  }
  private drag(top: HTMLElement) {
    top.addEventListener('pointerdown', (d) => {
      if (d.button !== 0 || (d.target as HTMLElement).closest('button,a')) return;
      const r = this.el.getBoundingClientRect(), dx = d.clientX - r.left, dy = d.clientY - r.top; top.setPointerCapture(d.pointerId); d.preventDefault();
      const move = (m: PointerEvent) => { this.at = [m.clientX - dx, m.clientY - dy]; this.place(); };
      const end = () => { top.removeEventListener('pointermove', move); top.removeEventListener('pointerup', end); top.removeEventListener('pointercancel', end); };
      top.addEventListener('pointermove', move); top.addEventListener('pointerup', end); top.addEventListener('pointercancel', end);
    });
  }
}
