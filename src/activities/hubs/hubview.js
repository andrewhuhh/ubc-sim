import * as THREE from 'three';
import { YEAR_DAYS } from '../../core/gametime.js';
import { HUBS } from '../../interiors/hubdata.js';
import { EYE, BANDS, FACES, hubCentre } from './hubviewdata.js';

/** The season a view is baked in (0 spring, 1 summer, 2 fall, 3 winter): late summer, before the leaves turn and fall. */
const SEASON = 1.6;

// A hub's window view: what its glass looks out on while it is a realm of its own (the campus put away). Baked from the
// game by tools/bake-hubview.mjs as a cube map from inside the shut building (its shell is one-sided, so the campus
// shows through it), one per time band, and drawn as the scene's background while the hub is shown.

/**
 * Where a face of a hub's view is baked from, so none of the hub itself is in it: a side face from just past the
 * footprint's furthest corner in the direction it looks (every part of the hub then stands behind the camera), the top
 * from over the roof, the bottom from the middle.
 */
export function facePoint(hub, face) {
  const [x, z] = hubCentre(hub), [d] = FACES[face];
  if (d[1] > 0) return new THREE.Vector3(x, hub.y + hub.top + 2, z);
  if (d[1] < 0) return new THREE.Vector3(x, hub.y + EYE, z);
  let far = -Infinity;
  for (let i = 0; i < hub.ring.length; i += 2) far = Math.max(far, (hub.ring[i] - x) * d[0] + (hub.ring[i + 1] - z) * d[2]);
  return new THREE.Vector3(x + d[0] * (far + 1), hub.y + EYE, z + d[2] * (far + 1));
}

/**
 * Bake only (localhost, ?hubview=<key>&band=day|night): holds the title camera inside the hub, square and 90° wide, on
 * the face window.ubcHubFace(face) last named, at the band's hour on a clear day, for tools/bake-hubview.mjs to read;
 * window.ubcHubShown() counts the frames placed on that face since.
 */
export function hubViewHook(intro) {
  if (typeof location === 'undefined' || !['localhost', '127.0.0.1'].includes(location.hostname)) return;
  const q = new URLSearchParams(location.search), key = q.get('hubview'), hub = HUBS[key];
  if (!hub) return;
  const band = BANDS[q.get('band')] != null ? q.get('band') : 'day', hour = BANDS[band], [cx, cz] = hubCentre(hub);
  let face = 'px', shown = 0;
  const day = (SEASON / 4) * YEAR_DAYS;
  intro.fixed({ focus: new THREE.Vector3(cx, hub.y, cz), hour, day: day + hour / 24, weather: 'clear', season: SEASON, snow: 0 }, (camera) => {
    const [d, up] = FACES[face], at = facePoint(hub, face);
    shown++;
    camera.position.copy(at);
    camera.up.set(...up);
    camera.lookAt(at.x + d[0], at.y + d[1], at.z + d[2]);
    if (camera.fov !== 90) {
      camera.fov = 90;
      camera.updateProjectionMatrix();
    }
  });
  window.ubcHubFace = (f) => {
    if (FACES[f]) face = f;
    shown = 0;
  };
  window.ubcHubShown = () => shown;
}
