/** What the pages with live planes have in common in asking for them (the map: stream/feeds.ts; the streets: street/overhead.ts). */

/** A plain static host has nothing at the feed's address, or its own page: there is no feed to wait for. Any other error page may pass, so is asked again. */
export const noFeed = (r: Pick<Response, 'ok' | 'status' | 'headers'>) => !r.headers.get('content-type')?.includes('json') && (r.ok || [404, 405, 410].includes(r.status));
