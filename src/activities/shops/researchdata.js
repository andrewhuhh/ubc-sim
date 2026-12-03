// Wandering researchers: one at a time visits a fishing spot for RESEARCH.stay of every RESEARCH.slot of real time and
// buys photos of Epic and Legendary release-only fish (economy/prices.js researchPrice). Who comes and where is a pure
// function of the server's clock (core/realtime.js), so every player and the Worker agree with nothing stored.
import { MINUTE } from '../../core/realtime.js';

export const RESEARCH = { slot: 90 * MINUTE, stay: 45 * MINUTE };

export const RESEARCHERS = [
  { id: 'raman', name: 'Dr. Priya Raman', short: 'Priya', role: 'Marine biologist', look: [12, '#2f6f8f', '#e9e4d8'], lines: ['Epic or Legendary photos? I pay well for those.', 'Every photo helps the survey.', 'Measured, photographed, released. Perfect.'] },
  { id: 'moreau', name: 'Dr. Felix Moreau', short: 'Felix', role: 'Ichthyologist', look: [37, '#5a6b3a', '#d8d2c4'], lines: ['Only the rare ones, please. Epic and up.', 'The rarer the species, the more I pay.', 'I am only here for a while.'] },
  { id: 'whitecrow', name: 'Sam Whitecrow', short: 'Sam', role: 'Field researcher', look: [54, '#7a4a2a', '#2b2f36'], lines: ['Got a photo of something rare? Let me see.', 'Epic and Legendary photos only.', 'I move on soon. Sell while I am here.'] },
];

/** Where a researcher may set up: near the ponds and the shore, [x, z]. */
export const SPOTS = [
  { id: 'nitobe', near: 'Nitobe Memorial Garden', at: [-1092, -632] },
  { id: 'garden', near: 'UBC Botanical Garden', at: [-432, 745] },
  { id: 'tower', near: 'Tower Beach', at: [-910, -1440] },
  { id: 'spanish', near: 'Spanish Banks', at: [1540, -1920] },
  { id: 'wreck', near: 'Wreck Beach', at: [-1215, -175] },
  { id: 'fraser', near: 'the Fraser foreshore', at: [446, 1640] },
];

const mix = (a, b) => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return (h ^ (h >>> 13)) >>> 0;
};

/** The researcher out at `now` (server ms): { ...researcher, spot, from, until }, or null between visits. */
export function researcherAt(now) {
  const slot = Math.floor(now / RESEARCH.slot), from = slot * RESEARCH.slot;
  if (now - from >= RESEARCH.stay) return null;
  return { ...RESEARCHERS[mix(slot, 1) % RESEARCHERS.length], spot: SPOTS[mix(slot, 2) % SPOTS.length], from, until: from + RESEARCH.stay };
}

/** The researcher with id `id` as a buyer (shopdata.js shape) if they are out at `now`, else null. */
export function researchShop(id, now) {
  const r = researcherAt(now);
  return r && r.id === id ? { id: r.id, name: r.name, buys: { photos: 1 }, mod: {}, research: true } : null;
}
