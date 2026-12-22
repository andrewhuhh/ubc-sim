/**
 * Indoor shops: which OSM shops in `data.shops` sit inside their building (a food court, a museum cafe, a counter in a
 * student centre) instead of on its street wall. An indoor shop gets no exterior storefront: its name goes on a plate
 * by the building's entrance and its counter opens inside the building's interior. Pure data.
 *
 * A shop is indoor when its building's mode (BUILDINGS, by building id) or its own (SHOPS, by name) says 'inside',
 * or, with neither set, when it lies at least DEEP metres inside a plain academic footprint that can open as a kiosk
 * hall (no courtyard holes and no landmark walls). 'front' keeps a street storefront.
 * SHOPS may also move a shop to another building (`b`): a POI mapped on the wrong footprint, and replace its OSM fields
 * (`as`: n, k, c): a shop that has changed hands since it was mapped.
 */

/** Master switch: false gives every shop a street storefront again. */
export const INDOOR_SHOPS = true;

/** Metres inside its footprint past which a shop is indoor. */
export const DEEP = 6;

/** Per-building mode by building id. Plan-based interiors list their shops here. */
export const BUILDINGS = {
  426: 'inside', // AMS Student Nest: the food court, the Pit and the Level 1 counters (places/nest.js)
  6722: 'inside', // Life Building (places/life-building.js)
  2116: 'inside', // Irving K. Barber Learning Centre: DaBao, in the old Ike's Café on Level 2 (places/ikb.js)
  1060: 'inside', // Orchard Commons: Open Kitchen (places/orchard-commons.js)
  5465: 'inside', // UBC Bookstore: the store is the building, with a Starbucks inside
  9163: 'inside', // David Lam Management Research Centre: Triple O's, Tim Hortons and Presto in its hall (landmarks/angus.js owns the walls)
  5413: 'inside', // Coquihalla Common Block (Totem Park): Feast and Magda's on level 2
  2794: 'front', // Save-On-Foods: the store is the building
  5980: 'front', // Museum of Anthropology: Cafe MOA is inside, but the landmark owns the walls; needs a place layout
  6556: 'front', // Forest Sciences Centre: Tim Hortons is in the atrium, but the landmark owns the walls; needs a place layout
};

/** Per-shop overrides by OSM name: mode ('inside' | 'front'), b, the building id it belongs to, and as, fields that replace the OSM record's. */
export const SHOPS = {
  "Ike's Café": { as: { n: 'DaBao Dim Sum & Bakery', k: 'cafe', c: 'dim sum' } }, // UBC Food Services replaced Ike's in fall 2024 (shcs.ubc.ca)
  'Blue Chip Cafe': { mode: 'inside', b: 426 }, // mapped on the Nest's north block; the counter is in the Nest
  'The Loop Cafe': { mode: 'front' }, // level 1 is CIRS's street level
  Sprouts: { mode: 'inside', b: 6722 }, // mapped just north of the Life Building; the cafe is room 0001C on its Lower Level
  'Corner Store': { mode: 'inside', b: 5465 }, // mapped just off the Bookstore's west end; the store is the 2014 addition's west bay (places/bookstore.js)
};
