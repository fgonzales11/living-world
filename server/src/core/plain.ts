/** Helpers that know nothing of the city in use, so the feeds for any place (server/src/feeds/) can share them. adapter.ts passes them on. */

export const MPS_PER_KNOT = 0.514444;
export const FT = 0.3048;

/** Parse many timestamp shapes to epoch ms; NaN-safe (returns undefined). */
export function ts(v: unknown): number | undefined {
  if (v == null || v === '') return undefined;
  if (typeof v === 'number') return v > 1e12 ? v : v * 1000;
  const n = Date.parse(String(v));
  return Number.isFinite(n) ? n : undefined;
}

/** Minimal RFC-4180 CSV → objects. */
export function csv(text: string): Record<string, string>[] {
  const rows: string[][] = []; let row: string[] = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f.endsWith('\r') ? f.slice(0, -1) : f); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  const head = rows.shift()?.map((h) => h.trim().replace(/^﻿/, '')) ?? [];
  return rows.filter((r) => r.length > 1 || r[0]).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

export function distM(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const k = Math.PI / 180, x = (bLon - aLon) * k * Math.cos(((aLat + bLat) / 2) * k), y = (bLat - aLat) * k;
  return Math.hypot(x, y) * 6371008.8;
}
export function bearing(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const k = Math.PI / 180, y = Math.sin((bLon - aLon) * k) * Math.cos(bLat * k);
  const x = Math.cos(aLat * k) * Math.sin(bLat * k) - Math.sin(aLat * k) * Math.cos(bLat * k) * Math.cos((bLon - aLon) * k);
  return (Math.atan2(y, x) / k + 360) % 360;
}
/** Deliberately generic: no project, operator or contact. Operators may set their own identity with USER_AGENT. */
export const userAgent = () => process.env.USER_AGENT || 'open-data-client/1.0';
