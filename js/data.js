// Sample catalogue for the concept site. Products, prices and copy are illustrative.
import * as F from './furniture.js';

export const eur = (n) => '€' + n.toLocaleString('en-GB');

export const BASE_PRICE = 3480;

export const PRODUCTS = [
  { id: 'aura', name: 'Aura lounge chair', cat: 'seating', mat: 'Black walnut, wool bouclé', price: 3480, tag: 'New',
    build: (M) => F.buildChair(M), dots: ['#e9e3d8', '#cbbb9f', '#4d4b48', '#58623f', '#8e512d'] },
  { id: 'mira', name: 'Mira three-seat sofa', cat: 'seating', mat: 'Oat bouclé on a walnut plinth', price: 7900,
    build: (M) => F.buildSofa(M), dots: ['#cbbb9f', '#e9e3d8', '#4d4b48'] },
  { id: 'plinth', name: 'Plinth coffee table', cat: 'tables', mat: 'Solid black walnut', price: 2650,
    build: (M) => F.buildCoffeeTable(M), dots: ['#5a3823', '#c9a77c'] },
  { id: 'orb', name: 'Orb side table', cat: 'tables', mat: 'Honed travertine', price: 1240,
    build: (M) => F.buildSideTable(M), dots: ['#d9cbb1'] },
  { id: 'halo', name: 'Halo floor lamp', cat: 'lighting', mat: 'Brass, linen and travertine', price: 1480,
    build: (M) => F.buildLamp(M), dots: ['#c09858', '#f3ede2'] },
  { id: 'tiers', name: 'Tiers sideboard', cat: 'storage', mat: 'Reeded walnut, blackened steel', price: 5300,
    build: (M) => F.buildSideboard(M), dots: ['#5a3823', '#c9a77c', '#2a2624'] },
];

export const LUNE = { id: 'lune', name: 'Lune pouf', mat: 'Ivory bouclé', price: 890 };

export const byId = (id) => PRODUCTS.find((p) => p.id === id) || (id === 'lune' ? LUNE : null);

export const CATEGORIES = [
  ['all', 'All'], ['seating', 'Seating'], ['tables', 'Tables'], ['lighting', 'Lighting'], ['storage', 'Storage'],
];

// Materials library; `swatch` names the texture drawn for it in textures.js.
export const LIBRARY = [
  { name: 'Black walnut', note: 'FSC-certified, air-dried for two years', swatch: 'walnut' },
  { name: 'White oak', note: 'FSC-certified, quarter-sawn', swatch: 'oak' },
  { name: 'Ebonised ash', note: 'Darkened by hand, grain left open', swatch: 'ash' },
  { name: 'Wool bouclé', note: '86% wool, 14% linen, 60,000 rubs', swatch: 'boucle' },
  { name: 'Cotton velvet', note: 'Dense pile with a soft sheen', swatch: 'velvet' },
  { name: 'Saddle leather', note: 'Vegetable-tanned, ages darker', swatch: 'leather' },
  { name: 'Travertine', note: 'Honed, pores left unfilled', swatch: 'travertine' },
  { name: 'Solid brass', note: 'Unlacquered, gains a patina', swatch: 'brass' },
];
