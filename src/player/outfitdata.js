// Outfits for the Look app's wardrobe. Pure data: net.js, protocol checks and tools can load it.
// An outfit with `unlock` is earned from a record in fun mode: `stat` is a key of the traverse bests
// (funbest: air in seconds, speed in m/s) and `at` the value that unlocks it.
export const OUTFITS = [
  { id: 'none', name: 'Casual' },
  { id: 'track', name: 'Tracksuit' },
  { id: 'varsity', name: 'Varsity' },
  { id: 'rain', name: 'Rain shell' },
  { id: 'web', name: 'Web Slinger', unlock: { stat: 'air', at: 120, label: '2 min airtime' } },
  { id: 'bolt', name: 'Bolt', unlock: { stat: 'speed', at: 300 / 3.6, label: '300 km/h' } },
];

export const OUTFIT_IDS = OUTFITS.map((o) => o.id);
export const outfitById = (id) => OUTFITS.find((o) => o.id === id) || OUTFITS[0];
