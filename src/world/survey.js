// The area UBC's tree survey covers (data.veg.survey, tools/survey_trees.py): there data.trees holds the surveyed trees, and
// nothing generates more (the canopy-map trees in world/vegetation.js, street and avenue trees and lawn scatter in
// world/trees.js and world/streets.js).

const cache = new WeakMap();

/** Whether (x, z) lies in the area UBC's tree survey covers; false everywhere without data.veg.survey. */
export function surveyed(data, x, z) {
  const map = data.veg?.survey;
  if (!map) return false;
  let bits = cache.get(map);
  if (!bits) cache.set(map, (bits = Uint8Array.from(atob(map.bits), (c) => c.charCodeAt(0))));
  const i = Math.floor((x - map.x0) / map.cell), j = Math.floor((z - map.z0) / map.cell);
  if (i < 0 || j < 0 || i >= map.w || j >= map.h) return false;
  const k = j * map.w + i;
  return ((bits[k >> 3] >> (k & 7)) & 1) === 1;
}
