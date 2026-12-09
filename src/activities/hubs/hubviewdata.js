// A hub's window view (hubview.js): the baked cube map's bands, faces, sizes and files. Pure, so tools can load it.

/** The eye height (m over Level 1) a view is baked from: about Level 2's, between the hub's lower and upper glass. */
export const EYE = 7.5;
/** The time bands a view is baked for, with the hour each is baked at. */
export const BANDS = { day: 13, night: 22.5 };
/** A cube map's faces, each with the world direction it is baked looking along and its up. */
export const FACES = {
  px: [[1, 0, 0], [0, 1, 0]],
  nx: [[-1, 0, 0], [0, 1, 0]],
  py: [[0, 1, 0], [0, 0, -1]],
  ny: [[0, -1, 0], [0, 0, 1]],
  pz: [[0, 0, 1], [0, 1, 0]],
  nz: [[0, 0, -1], [0, 1, 0]],
};
/**
 * The faces in the order a THREE.CubeTexture takes its images: three mirrors x for a loaded cube map, so the face baked
 * looking along +x goes in its -x slot and the -x face in its +x slot.
 */
export const CUBE = ['nx', 'px', 'py', 'ny', 'pz', 'nz'];
/** Face sizes: Low takes the small one. */
export const VIEW_SIZE = { low: 512, high: 1024 };

/** The band a game hour falls in. */
export const bandAt = (hour) => (hour >= 6.5 && hour < 19.5 ? 'day' : 'night');

/** A baked face's file. */
export const viewUrl = (key, band, face, size) => `assets/hubs/${key}-${band}-${face}-${size}.webp`;

/** The middle of a hub's footprint (the mean of its ring's corners). */
export function hubCentre(hub) {
  let x = 0, z = 0;
  const n = hub.ring.length / 2;
  for (let i = 0; i < hub.ring.length; i += 2) {
    x += hub.ring[i];
    z += hub.ring[i + 1];
  }
  return [x / n, z / n];
}

