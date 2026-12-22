/**
 * How a place's streets are dressed when it is walked: which preset the town is built with, which side its traffic keeps to
 * and which language the invented shop signs are in. (A shop whose name the map records shows that name, in its own script.)
 * HakoniwaCity was made for Japan and draws every place as a Japanese town unless it is told otherwise.
 */
export interface Region { preset: string; side: 'left' | 'right'; words: string; country: string }

const NORTH_AMERICA = new Set(['US', 'CA', 'PR', 'GU', 'VI', 'BM', 'BS', 'AU', 'NZ']);
const EUROPE = new Set(('AD AL AT BA BE BG BY CH CY CZ DE DK EE ES FI FO FR GB GG GI GR HR HU IE IM IS IT JE LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS RU SE SI SJ SK SM UA VA XK').split(' '));
/** Countries and territories that drive on the left. */
const LEFT = new Set(('AG AI AU BB BD BM BN BS BT BW CC CK CX CY DM FJ FK GB GD GG GY HK ID IE IM IN JE JM JP KE KI KN KY LC LK LS MO MS MT MU MV MW MY MZ NA NF NP NR NU NZ PG PK PN SB SC SG SH SR SZ TC TH TK TL TO TT TV TZ UG VC VG VI WS ZA ZM ZW').split(' '));
const WORDS: Record<string, string> = {};
for (const [lang, list] of Object.entries({
  ja: 'JP', fr: 'FR MC BJ BF CI CM CD CG GA GN ML NE SN TG', de: 'DE AT LI', it: 'IT SM VA', pt: 'PT BR AO MZ CV',
  es: 'ES MX AR CL CO PE VE EC BO PY UY GT HN SV NI CR PA DO CU PR GQ',
})) for (const c of list.split(' ')) WORDS[c] = lang;

export function regionOf(country: string | null | undefined): Region {
  const c = (country ?? '').toUpperCase();
  return { preset: c === 'JP' ? 'japan-city' : NORTH_AMERICA.has(c) ? 'north-america' : EUROPE.has(c) ? 'europe' : 'world-city', side: LEFT.has(c) ? 'left' : 'right', words: WORDS[c] ?? 'en', country: c };
}
