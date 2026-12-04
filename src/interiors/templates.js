// The interior registry: generic layouts by building type and per-building overrides. Pure data plumbing, so any
// template file can import it; src/interiors/index.js imports every template file so they register.

const TYPES = new Map();
const OVERRIDES = [];

const RES_KINDS = new Set(['apartments', 'dormitory', 'residential', 'house', 'detached', 'terrace', 'semidetached_house']);
const RULES = [
  ['parkade', (n, k) => k === 'parking' || /parkade/i.test(n)],
  ['library', (n) => /librar|irving k\. barber|learning centre/i.test(n)],
  ['food', (n) => /\bnest\b|student union|life building|dining|marketplace|cafeteria|commons block/i.test(n)],
  ['residence', (n, k) => RES_KINDS.has(k) || /residence|totem park|vanier|gage|orchard|ponderosa|brock commons|tallwood|thunderbird|fairview/i.test(n)],
  ['retail', (n, k) => k === 'retail' || k === 'commercial' || k === 'supermarket'],
  ['sports', (n, k) => k === 'sports_centre' || k === 'sports_hall' || /aquatic|recreation|arena|gym/i.test(n)],
];

/** The interior type of a building record from data.buildings. */
export function typeOf(b) {
  const n = b.n || '', k = b.k || 'yes';
  for (const [type, test] of RULES) if (test(n, k)) return type;
  return 'academic';
}

/** Register the layout every building of `type` gets: build(room, entry). */
export function template(type, build) {
  TYPES.set(type, build);
}

/** Register a layout for one building, matched by { id }, { name } (string or RegExp), { at: [x, z] } inside it, or { test: (b, entry) => bool }. */
export function override(match, build) {
  OVERRIDES.push({ match, build });
}

/** The build function for an entry: an id, name or at override, then a test override, else its type's template, else null (the building stays solid). */
export function layoutFor(entry, contains, fallback = null) {
  for (const { match, build } of OVERRIDES) {
    if (match.id != null && match.id === entry.b.id) return build;
    if (match.name && (match.name instanceof RegExp ? match.name.test(entry.name) : match.name === entry.name)) return build;
    if (match.at && contains(match.at[0], match.at[1])) return build;
  }
  for (const { match, build } of OVERRIDES) if (match.test && match.test(entry.b, entry)) return build;
  return TYPES.get(entry.type) || (fallback && TYPES.get(fallback)) || null;
}

