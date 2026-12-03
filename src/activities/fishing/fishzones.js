// Fishing spots: the two ponds and the coast sections, with each spot's tier odds (percent of non-junk bites) and
// junk rate. Legendary is 0.6 on the coast and 0.9 in the ponds; the other tiers give each spot its character. A pure registry, so the
// Worker rolls catches from the same table (economy/actions.js).
// `hidden` lists a spot's good windows: [conditions that must all hold, tier multipliers]. The game never names
// them; players find them by fishing the same spot at different times.
// `bottom` is what a lure on the seabed meets where it isn't the spot's `kind`: the bull kelp beds off Point Grey.
// activities/fishing/tackle.js snags lures from it.
const STRONG = [1, 1.2, 1.7, 2.4, 3];
const MILD = [1, 1.1, 1.35, 1.7, 2];

export const PONDS = [
  { id: 'nitobe', name: 'Nitobe Garden pond', kind: 'pond', fresh: true, a: [-1102, -664], b: [-1102, -592], r: 34, tiers: [40.3, 34.5, 17.2, 7.1, 0.9], junk: 0.06, hidden: [[['rain'], MILD]] },
  { id: 'garden', name: 'Botanical Garden pond', kind: 'pond', fresh: true, a: [-452, 736], b: [-428, 736], r: 30, tiers: [54.7, 28, 12, 4.4, 0.9], junk: 0.14, hidden: [[['night', 'summer'], STRONG]] },
];

export const SECTIONS = [
  { id: 'spanish', name: 'Spanish Banks', area: 'Spanish Banks Beach', at: [1330, -1934], kind: 'sand', tiers: [58.3, 27.1, 10, 4, 0.6], junk: 0.15, hidden: [[['lowTide'], MILD]] },
  { id: 'acadia', name: 'Acadia Beach', area: ['Acadia Beach', 'Acada Beach'], at: [-480, -1830], kind: 'sand', tiers: [56.3, 27.2, 11.1, 4.8, 0.6], junk: 0.14, hidden: [[['highTide', 'dawn'], STRONG]] },
  { id: 'tower', name: 'Tower Beach', area: 'Tower Beach', at: [-1337, -821], kind: 'rock', tiers: [46.7, 29.4, 16.2, 7.1, 0.6], junk: 0.1, hidden: [[['fog', 'dawn'], STRONG], [['snow'], MILD]] },
  { id: 'tip', name: 'Point Grey', tip: true, kind: 'rock', bottom: 'kelp', tiers: [48.4, 29.3, 15.1, 6.6, 0.6], junk: 0.1, hidden: [[['highTide', 'dusk'], STRONG]] },
  { id: 'wreck', name: 'Wreck Beach', area: 'Wreck Beach', at: [-1236, 20], kind: 'sand', tiers: [52.4, 28.3, 13.1, 5.6, 0.6], junk: 0.12, hidden: [[['dusk', 'summer'], STRONG]] },
  { id: 'southwest', name: 'Southwest beaches', area: 'Gay Beach', at: [-848, 452], kind: 'sand', tiers: [54.3, 28.1, 12, 5, 0.6], junk: 0.12, hidden: [[['night', 'rain'], STRONG]] },
  { id: 'fraser', name: 'Fraser foreshore', at: [420, 1650], kind: 'sand', tiers: [54.3, 28.1, 12, 5, 0.6], junk: 0.13, hidden: [[['night', 'fall'], STRONG], [['lowTide', 'spring'], STRONG]] },
];

export const ZONES = Object.fromEntries([...PONDS, ...SECTIONS].map((z) => [z.id, z]));
