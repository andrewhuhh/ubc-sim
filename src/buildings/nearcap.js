// Vertices preallocated per near-building pool (buildings.js), written by node tools/near-cells-check.mjs --write: the
// largest 6 x 6 block of cells on any quality tier plus 10%.
export const NEAR_CAP = {
  'wall:standard': 26112,
  'wall:modern': 20736,
  'wall:glass': 6144,
  'wall:gothic': 1536,
  'wall:timber': 768,
  'wall:house': 17664,
  trim: 360192,
  shingle: 6912,
  leaf: 126720,
  rail: 30720,
};
