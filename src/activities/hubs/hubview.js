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
 * Where a hub's view is baked from: every face from one point, the footprint's middle at EYE over Level 1, so the realm
 * can project the view back onto the ground from that same point (hubsky.js). The bake leaves the hub's own building out
 * of the world (hubViewData), so nothing of it stands between that point and the campus.
 */
export function facePoint(hub) {
  const [x, z] = hubCentre(hub);
  return new THREE.Vector3(x, hub.y + EYE, z);
}

/** The hub a bake asks for (localhost, ?hubview=<key>), else null. */
function baking() {
  if (typeof location === 'undefined' || !['localhost', '127.0.0.1'].includes(location.hostname)) return null;
  return HUBS[new URLSearchParams(location.search).get('hubview')] ?? null;
}

/** Bake only: takes the hub's own building parts (those standing over its footprint) out of the world's data before it is built. */
export function hubViewData(data) {
  const hub = baking();
  if (!hub) return;
  data.buildings = data.buildings.filter((b) => {
    let x = 0, z = 0;
    for (let i = 0; i < b.p.length; i += 2) [x, z] = [x + b.p[i], z + b.p[i + 1]];
    return !inRing(hub.ring, (x * 2) / b.p.length, (z * 2) / b.p.length);
  });
}

function inRing(r, x, z) {
  let s = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if ((r[i + 1] > z) !== (r[j + 1] > z) && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) s = !s;
  return s;
}

/**
 * Bake only (localhost, ?hubview=<key>&band=day|night): holds the title camera inside the hub, square and 90° wide, on
 * the face window.ubcHubFace(face) last named, at the band's hour on a clear day, for tools/bake-hubview.mjs to read;
 * window.ubcHubShown() counts the frames placed on that face since.
 */
export function hubViewHook(intro) {
  const hub = baking(), q = new URLSearchParams(location.search);
  if (!hub) return;
  const band = BANDS[q.get('band')] != null ? q.get('band') : 'day', hour = BANDS[band], [cx, cz] = hubCentre(hub);
  let face = 'px', shown = 0;
  const day = (SEASON / 4) * YEAR_DAYS;
  intro.fixed({ focus: new THREE.Vector3(cx, hub.y, cz), hour, day: day + hour / 24, weather: 'clear', season: SEASON, snow: 0 }, (camera) => {
    const [d, up] = FACES[face], at = facePoint(hub);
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
