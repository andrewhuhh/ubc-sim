// Fishing spots: the two ponds and the coast sections, with each spot's tier odds and junk rate. A pure
// registry, so the Worker rolls catches from the same table (economy/actions.js).
export const PONDS = [
  { id: 'nitobe', name: 'Nitobe Garden pond', kind: 'pond', fresh: true, a: [-1102, -664], b: [-1102, -592], r: 34, tiers: [40, 34, 17, 7, 2], junk: 0.06 },
  { id: 'garden', name: 'Botanical Garden pond', kind: 'pond', fresh: true, a: [-452, 736], b: [-428, 736], r: 30, tiers: [55, 28, 12, 4.4, 0.6], junk: 0.14 },
];

export const SECTIONS = [
  { id: 'spanish', name: 'Spanish Banks', area: 'Spanish Banks Beach', at: [1330, -1934], kind: 'sand', tiers: [58, 27, 10, 4, 1], junk: 0.15 },
  { id: 'acadia', name: 'Acadia Beach', area: ['Acadia Beach', 'Acada Beach'], at: [-480, -1830], kind: 'sand', tiers: [56, 27, 11, 4.8, 1.2], junk: 0.14 },
  { id: 'tower', name: 'Tower Beach', area: 'Tower Beach', at: [-1337, -821], kind: 'rock', tiers: [46, 29, 16, 7, 2], junk: 0.1 },
  { id: 'tip', name: 'Point Grey', tip: true, kind: 'rock', tiers: [48, 29, 15, 6.5, 1.5], junk: 0.1 },
  { id: 'wreck', name: 'Wreck Beach', area: 'Wreck Beach', at: [-1236, 20], kind: 'sand', tiers: [52, 28, 13, 5.5, 1.5], junk: 0.12 },
  { id: 'southwest', name: 'Southwest beaches', area: 'Gay Beach', at: [-848, 452], kind: 'sand', tiers: [54, 28, 12, 5, 1.2], junk: 0.12 },
  { id: 'fraser', name: 'Fraser foreshore', at: [420, 1650], kind: 'sand', tiers: [54, 28, 12, 5, 1.2], junk: 0.13 },
];

export const ZONES = Object.fromEntries([...PONDS, ...SECTIONS].map((z) => [z.id, z]));
