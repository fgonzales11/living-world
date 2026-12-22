// Which country's street this is. HakoniwaCity draws a Japanese one; a preset with "dress": "local" is drawn the way the place's own streets are:
// the side its traffic keeps to, the language of the invented shop signs, its signals, stop signs and post boxes. buildWorld sets it once, before
// anything is drawn, from the preset and the scene's `region` (web/src/street/region.ts). Every Japanese preset draws exactly what it always drew,
// apart from the side of the road, which is the place's whatever the houses look like.
import * as J from './trades.js';

const JAPAN = { japanese: true, side: 'left', words: 'ja', country: 'JP', mast: false };
let now = JAPAN;
export const dress = () => now;
/** A road's own side as a sign: 1 where traffic keeps to the left, -1 where it keeps to the right. */
export const hand = () => (now.side === 'right' ? -1 : 1);
export function setDress(preset, region) {
  const local = preset?.dress === 'local', country = region?.country || '';
  now = !region && !local ? JAPAN : { japanese: !local, side: region?.side === 'right' ? 'right' : 'left', words: local ? (WORDS[region?.words] || region?.words === 'ja' ? region.words : 'en') : 'ja', country, mast: local && ['US', 'CA', 'PR', 'MX'].includes(country) };
  return now;
}

// The same rooms behind the glass (cells of the shop atlas), without the trades that only a Japanese street has: the izakaya, the sushi and noodle
// counters, the tea and sweet shops with their curtains.
const ROOMS = [0, 1, 2, 3, 5, 6, 8, 12, 14, 15, 16, 17, 18, 3, 6];
const WORDS = {
  en: { 0: ['Produce', 'Greengrocer', 'Fruit & Veg'], 1: ['Florist', 'Flowers'], 2: ['Books', 'Bookshop'], 3: ['Café', 'Coffee', 'Diner'], 5: ['Toys'], 6: ['Bakery', 'Fresh Bread'], 8: ['Pharmacy'], 12: ['Wine & Spirits', 'Wines'], 13: ['Clothing', 'Tailor'], 14: ['Dry Cleaning', 'Laundry'], 15: ['Barber', 'Hair Salon'], 16: ['Fishmonger', 'Seafood'], 17: ['Butcher'], 18: ['Stationery', 'Cards & Gifts'],
    office: [['Dentist', 'Clinic', 'Optician'], ['Attorneys', 'Realty', 'Architects', 'Accounting', 'Printing'], ['Music School', 'Dance Studio', 'Yoga']],
    convenience: 'Convenience', supermarket: 'Supermarket', grocery: 'Grocery', restaurant: 'Restaurant', fast_food: 'Burgers', noodle: 'Noodles', bank: 'Bank', post_office: 'Post Office', clinic: 'Clinic', dentist: 'Dentist', estate_agent: 'Real Estate', bar: 'Bar', pub: 'Pub', sushi: 'Sushi', tea: 'Tea', confectionery: 'Candy', open: 'OPEN', mail: 'MAIL', posters: ['SOUP', 'HIKE', 'COFFEE', 'SURF'], homes: ['Maple Court', 'The Elms', 'Park View', 'Linden House'] },
  fr: { 0: ['Primeur', 'Fruits et Légumes'], 1: ['Fleuriste', 'Fleurs'], 2: ['Librairie', 'Livres'], 3: ['Café', 'Salon de thé'], 5: ['Jouets'], 6: ['Boulangerie', 'Pâtisserie'], 8: ['Pharmacie'], 12: ['Cave à vins', 'Vins'], 13: ['Couture', 'Vêtements'], 14: ['Pressing', 'Laverie'], 15: ['Coiffeur', 'Coiffure'], 16: ['Poissonnerie'], 17: ['Boucherie'], 18: ['Papeterie'],
    office: [['Dentiste', 'Opticien', 'Cabinet médical'], ['Notaire', 'Immobilier', 'Architectes', 'Assurances'], ['École de musique', 'Danse']],
    convenience: 'Épicerie', supermarket: 'Supermarché', grocery: 'Alimentation', restaurant: 'Restaurant', fast_food: 'Snack', noodle: 'Nouilles', bank: 'Banque', post_office: 'La Poste', clinic: 'Clinique', dentist: 'Dentiste', estate_agent: 'Immobilier', bar: 'Bar', pub: 'Bar', sushi: 'Sushi', tea: 'Thé', confectionery: 'Confiserie', open: 'OUVERT', mail: 'POSTE', posters: ['SOUPE', 'ALPES', 'CAFÉ', 'MER'], homes: ['Résidence du Parc', 'Les Tilleuls', 'Villa Flore', 'Bellevue'] },
  de: { 0: ['Obst & Gemüse'], 1: ['Blumen'], 2: ['Bücher', 'Buchhandlung'], 3: ['Café', 'Kaffee'], 5: ['Spielwaren'], 6: ['Bäckerei', 'Konditorei'], 8: ['Apotheke'], 12: ['Weinhandlung', 'Getränke'], 13: ['Mode', 'Schneiderei'], 14: ['Reinigung'], 15: ['Friseur'], 16: ['Fisch'], 17: ['Metzgerei'], 18: ['Schreibwaren'],
    office: [['Zahnarzt', 'Optiker', 'Praxis'], ['Notar', 'Immobilien', 'Architekten', 'Versicherung'], ['Musikschule', 'Tanzschule']],
    convenience: 'Kiosk', supermarket: 'Supermarkt', grocery: 'Lebensmittel', restaurant: 'Restaurant', fast_food: 'Imbiss', noodle: 'Nudeln', bank: 'Bank', post_office: 'Post', clinic: 'Klinik', dentist: 'Zahnarzt', estate_agent: 'Immobilien', bar: 'Bar', pub: 'Kneipe', sushi: 'Sushi', tea: 'Tee', confectionery: 'Konfekt', open: 'OFFEN', mail: 'POST', posters: ['SUPPE', 'ALPEN', 'KAFFEE', 'MEER'], homes: ['Haus Linde', 'Parkhaus', 'Am Markt', 'Rosenhof'] },
  it: { 0: ['Frutta e Verdura', 'Ortofrutta'], 1: ['Fiori', 'Fioraio'], 2: ['Libreria', 'Libri'], 3: ['Caffè', 'Bar'], 5: ['Giocattoli'], 6: ['Panificio', 'Pasticceria'], 8: ['Farmacia'], 12: ['Enoteca', 'Vini'], 13: ['Sartoria', 'Abbigliamento'], 14: ['Lavanderia'], 15: ['Barbiere', 'Parrucchiere'], 16: ['Pescheria'], 17: ['Macelleria'], 18: ['Cartoleria'],
    office: [['Dentista', 'Ottica', 'Studio medico'], ['Notaio', 'Immobiliare', 'Architetti', 'Assicurazioni'], ['Scuola di musica', 'Danza']],
    convenience: 'Minimarket', supermarket: 'Supermercato', grocery: 'Alimentari', restaurant: 'Ristorante', fast_food: 'Tavola calda', noodle: 'Pasta', bank: 'Banca', post_office: 'Poste', clinic: 'Clinica', dentist: 'Dentista', estate_agent: 'Immobiliare', bar: 'Bar', pub: 'Birreria', sushi: 'Sushi', tea: 'Tè', confectionery: 'Dolci', open: 'APERTO', mail: 'POSTE', posters: ['ZUPPA', 'ALPI', 'CAFFÈ', 'MARE'], homes: ['Villa Rosa', 'Palazzo Verde', 'Bella Vista', 'Casa Olivo'] },
  pt: { 0: ['Frutas e Legumes', 'Frutaria'], 1: ['Flores', 'Florista'], 2: ['Livraria', 'Livros'], 3: ['Café', 'Cafetaria'], 5: ['Brinquedos'], 6: ['Padaria', 'Pastelaria'], 8: ['Farmácia'], 12: ['Garrafeira', 'Vinhos'], 13: ['Roupas', 'Alfaiate'], 14: ['Lavandaria'], 15: ['Barbearia', 'Cabeleireiro'], 16: ['Peixaria'], 17: ['Talho'], 18: ['Papelaria'],
    office: [['Dentista', 'Óptica', 'Clínica'], ['Advogados', 'Imobiliária', 'Arquitetos', 'Seguros'], ['Escola de música', 'Dança']],
    convenience: 'Minimercado', supermarket: 'Supermercado', grocery: 'Mercearia', restaurant: 'Restaurante', fast_food: 'Lanches', noodle: 'Massas', bank: 'Banco', post_office: 'Correios', clinic: 'Clínica', dentist: 'Dentista', estate_agent: 'Imobiliária', bar: 'Bar', pub: 'Cervejaria', sushi: 'Sushi', tea: 'Chá', confectionery: 'Doces', open: 'ABERTO', mail: 'CORREIO', posters: ['SOPA', 'SERRA', 'CAFÉ', 'MAR'], homes: ['Bela Vista', 'Casa do Largo', 'Jardim', 'Miradouro'] },
  es: { 0: ['Frutas y Verduras', 'Frutería'], 1: ['Flores', 'Florería'], 2: ['Librería', 'Libros'], 3: ['Café', 'Cafetería'], 5: ['Juguetes'], 6: ['Panadería', 'Pastelería'], 8: ['Farmacia'], 12: ['Vinos', 'Licores'], 13: ['Ropa', 'Sastrería'], 14: ['Tintorería', 'Lavandería'], 15: ['Barbería', 'Peluquería'], 16: ['Pescadería'], 17: ['Carnicería'], 18: ['Papelería'],
    office: [['Dentista', 'Óptica', 'Clínica'], ['Notaría', 'Abogados', 'Inmobiliaria', 'Arquitectos', 'Seguros'], ['Escuela de música', 'Danza']],
    convenience: 'Tienda', supermarket: 'Supermercado', grocery: 'Abarrotes', restaurant: 'Restaurante', fast_food: 'Tacos', noodle: 'Fideos', bank: 'Banco', post_office: 'Correos', clinic: 'Clínica', dentist: 'Dentista', estate_agent: 'Inmobiliaria', bar: 'Bar', pub: 'Cervecería', sushi: 'Sushi', tea: 'Té', confectionery: 'Dulces', open: 'ABIERTO', mail: 'CORREOS', posters: ['SOPA', 'SIERRA', 'CAFÉ', 'MAR'], homes: ['Bella Vista', 'Casa Rosa', 'El Parque', 'Los Olivos'] },
};
/** The words of the place's language; null for a Japanese street, which has its own all through the code. */
export const words = () => (now.words === 'ja' ? null : WORDS[now.words] || WORDS.en);

const made = {};
const FACE = { 0: 'round', 1: 'retro', 2: 'retro', 3: 'retro', 5: 'round', 6: 'retro', 8: 'heavy', 12: 'retro', 13: 'retro', 14: 'round', 15: 'retro', 16: 'heavy', 17: 'heavy', 18: 'heavy' };
function set() {
  const w = words(); if (!w) return { TRADES: J.TRADES, OLD: J.OLD_TRADES.concat(J.TRADES.filter(t => t.noren)), OFFICE: J.OFFICE_TRADES, mapped: J.mappedTrade };
  return made[now.words] ||= (() => {
    const row = cell => { const t = J.TRADES.find(q => q.cell === cell); return { ...t, words: w[cell], face: FACE[cell], noren: false }; };
    const TRADES = ROOMS.map(row), named = {}, one = (key, cell, color, cooks = false) => { named[key] = { cell, words: [w[key]], face: cell === 7 || cell === 18 ? 'heavy' : 'retro', boards: [[color, '#ffffff']], noren: false, cooks }; };
    one('convenience', 18, '#1f6b52'); one('supermarket', 18, '#a82f29'); one('grocery', 18, '#3f7434'); one('restaurant', 3, '#3b2a22', true); one('fast_food', 3, '#b8402a', true); one('noodle', 3, '#772e2a', true); one('bank', 7, '#255682'); one('post_office', 7, '#27406b');
    one('clinic', 7, '#307288'); one('dentist', 7, '#307288'); one('estate_agent', 7, '#374862'); one('bar', 12, '#2b2622'); one('pub', 12, '#1f3a2c'); one('sushi', 3, '#1f2a3a', true); one('tea', 3, '#2f5a44'); one('confectionery', 6, '#a83f5a');
    Object.assign(named, { noodles: named.noodle, ramen: named.noodle, soba: named.noodle, udon: named.noodle });
    const cells = { clothes: 13, clothing_store: 13 };
    return { TRADES, OLD: TRADES, OFFICE: J.OFFICE_TRADES.map((t, i) => ({ ...t, words: w.office[i] })),
      mapped: key => Object.hasOwn(named, key) ? named[key] : Object.hasOwn(cells, key) ? row(cells[key]) : (t => t && (TRADES.find(q => q.cell === t.cell) || row(3)))(J.mappedTrade(key)) };
  })();
}
export const trades = () => set().TRADES;
export const oldTrades = () => set().OLD;
export const officeTrades = () => set().OFFICE;
export const mappedTrade = key => set().mapped(key);

/** Is this written one character to a square, as Japanese, Chinese and Korean are? Everything else is set as a line of running text. */
export const squareScript = text => /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uff00-\uffef]/u.test(text);
/** The body of a post box. */
export const postColour = () => ({ US: '#23407a', CA: '#c8102e', GB: '#c4161c', IE: '#1f7a4a', FR: '#f2c21a', DE: '#f2c21a', ES: '#f2c21a', AT: '#f2c21a', CH: '#f2c21a', SE: '#f2c21a', BR: '#f2c21a', IT: '#c4161c', PT: '#c4161c', NL: '#e0601a' }[now.country] || '#c4161c');
