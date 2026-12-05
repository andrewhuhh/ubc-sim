// Outfits for the Look app's wardrobe. Pure data: net.js, protocol checks and tools can load it.
// An outfit with `unlock` is earned from a record in fun mode: `stat` is a key of the traverse bests
// (funbest: air in seconds, speed in m/s) and `at` the value that unlocks it. `perk` is the outfit's movement passive
// while worn (player/traverse.js), off in competitive modes: `top` multiplies walk and sprint speed, `air` the air control.
export const OUTFITS = [
  { id: 'none', name: 'Casual' },
  { id: 'track', name: 'Tracksuit' },
  { id: 'varsity', name: 'Varsity' },
  { id: 'rain', name: 'Rain shell' },
  { id: 'web', name: 'Web Slinger', unlock: { stat: 'air', at: 120, label: '2 min airtime' }, perk: { top: 1.2, air: 1.4 } },
  { id: 'bolt', name: 'Bolt', unlock: { stat: 'speed', at: 300 / 3.6, label: '300 km/h' }, perk: { top: 1.6 } },
];

export const OUTFIT_IDS = OUTFITS.map((o) => o.id);
export const outfitById = (id) => OUTFITS.find((o) => o.id === id) || OUTFITS[0];

export const NO_PERK = { top: 1, air: 1 };
/** The outfit a look shows: a worn legendary covers the wardrobe outfit. */
export const wornOutfit = (look) => (look?.fit?.outfit ? 'none' : look?.outfit || 'none');
export const perkOf = (id) => ({ ...NO_PERK, ...outfitById(id).perk });
/** The fastest top speed any outfit allows, for the Region's movement checks. */
export const PERK_TOP = Math.max(...OUTFITS.map((o) => perkOf(o.id).top));
const pct = (k) => '+' + Math.round((k - 1) * 100) + '%';
/** The perk's line on its outfit card, or ''. */
export const perkLabel = (id) => {
  const p = perkOf(id);
  return [p.top > 1 && pct(p.top) + ' top speed', p.air > 1 && pct(p.air) + ' air accel'].filter(Boolean).join(' · ');
};
