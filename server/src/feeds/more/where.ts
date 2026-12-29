/** Where each further feed has anything to say, so that a page neither lists nor asks for what cannot be there. Shared with the browser: nothing of the server in it. */
export const inside = (lat: number, lon: number, b: readonly [west: number, south: number, east: number, north: number]) => lon >= b[0] && lon <= b[2] && lat >= b[1] && lat <= b[3];
const STATES = [[-125, 24.4, -66.8, 49.4], [-161, 18.7, -154.5, 22.5], [-170, 51, -129.5, 71.5], [-67.6, 17.6, -64.5, 18.7]] as const;
/** The boxes round the United States take in some of Canada and Mexico, where the answer is simply empty. */
export const nearStates = (lat: number, lon: number) => STATES.some((b) => inside(lat, lon, b));
export const underRadar = (lat: number, lon: number) => inside(lat, lon, STATES[0]);
