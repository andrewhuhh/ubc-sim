/**
 * Big Way Hot Pot UBC (2155 Allison Rd #222): what the self-serve bar holds and the broths a bowl is cooked in, from the
 * chain's menu. Pure data: the interior stocks its cooler from it (interiors/places/bigway.js), the venue plays it
 * (hotpot.js) and the Worker weighs a bowl with it (economy/actions.js `hotpot`). The price per 100 g and the Guess the
 * Pot terms are in economy/prices.js HOTPOT.
 */

/**
 * One tongful of each ingredient: g grams on average, v the share of a bowl it fills, size a piece's half extents (m) and
 * colors its pieces' colours. Bulky greens weigh little and noodles weigh a lot, so a full bowl can cost anything.
 */
export const INGREDIENTS = [
  { id: 'bokchoy', name: 'bok choy', g: 24, v: 0.1, size: [0.035, 0.008, 0.02], colors: ['#5f9a45', '#7fb35a', '#dfe8cf'] },
  { id: 'enoki', name: 'enoki', g: 28, v: 0.07, size: [0.045, 0.005, 0.006], colors: ['#f6efdc', '#d8b06a', '#eadfc0'] },
  { id: 'lotus', name: 'lotus root', g: 46, v: 0.06, size: [0.028, 0.007, 0.028], colors: ['#f0ddbf', '#b98a63', '#d9b792'] },
  { id: 'corn', name: 'corn', g: 72, v: 0.07, size: [0.026, 0.024, 0.026], colors: ['#f0c23c', '#e5ad28'] },
  { id: 'kelp', name: 'kelp knots', g: 38, v: 0.05, size: [0.024, 0.014, 0.018], colors: ['#2f4a33', '#3c5b3d'] },
  { id: 'puff', name: 'tofu puffs', g: 14, v: 0.08, size: [0.024, 0.022, 0.024], colors: ['#d79b45', '#c98936'] },
  { id: 'beef', name: 'sliced beef', g: 56, v: 0.07, size: [0.042, 0.007, 0.022], colors: ['#a83a3a', '#c25a52', '#e8c9bf'] },
  { id: 'shrimp', name: 'shrimp', g: 44, v: 0.06, size: [0.026, 0.013, 0.014], colors: ['#e88f6a', '#f0b59a'] },
  { id: 'fishball', name: 'fish balls', g: 52, v: 0.06, size: [0.019, 0.019, 0.019], colors: ['#f6f2e8', '#e58f94', '#dcd6ca'] },
  { id: 'quailegg', name: 'quail eggs', g: 40, v: 0.05, size: [0.014, 0.018, 0.014], colors: ['#efe4c9', '#7d6248', '#c9b48f'] },
  { id: 'glassnoodle', name: 'glass noodles', g: 62, v: 0.08, size: [0.05, 0.005, 0.008], colors: ['#b9b3c4', '#a59db4', '#8f8799'] },
  { id: 'udon', name: 'udon', g: 96, v: 0.1, size: [0.05, 0.007, 0.008], colors: ['#f5eedb', '#ebdfc2'] },
];
export const INGREDIENT = Object.fromEntries(INGREDIENTS.map((x) => [x.id, x]));

/** The most tongfuls a bowl's list may name; its volume (1 is full) stops it sooner. */
export const PICKS_MAX = 24;
export const fillOf = (picks) => picks.reduce((v, id) => v + INGREDIENT[id].v, 0);
export const roomFor = (picks, id) => picks.length < PICKS_MAX && fillOf(picks) + INGREDIENT[id].v <= 1 + 1e-9;

/** The broths on the counter, soup its colour and oil the colour of what floats on it. */
export const BROTHS = [
  { id: 'mala', name: 'signature mala', soup: '#a8301c', oil: '#d2431f' },
  { id: 'bone', name: 'collagen bone', soup: '#e8d9b8', oil: '#f3ead2' },
  { id: 'sesame', name: 'classic mala sesame', soup: '#b8733c', oil: '#c9562a' },
  { id: 'tomato', name: 'tomato', soup: '#cf4a26', oil: '#e2703a' },
  { id: 'tomyum', name: 'tom yum coconut', soup: '#df9a5a', oil: '#cf5a2c' },
  { id: 'mushroom', name: 'mushroom vegan', soup: '#8a6238', oil: '#a67c48' },
];
export const BROTH = Object.fromEntries(BROTHS.map((x) => [x.id, x]));
