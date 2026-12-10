// The light kit every player's avatar carries in the world: a rim on the silhouette and a lift on the front, so a
// player reads against the campus at any hour, and the indoor ambient while the player stands inside a building
// (render/indoorlight.js), so they are lit as the room and the people round them are. It adds no light and no program:
// an avatar material that takes the kit (kitMaterial) reads these copies of paint's rim uniforms (uRim, uSkyTint), which
// feed the rim term every paint material already has, and shares one colour for the lift. The indoor term is in every
// avatar's shader (kitShader, from Avatar), at 0 until kitIndoors raises it, so all avatars keep one program. The
// dressing room's avatars never take the kit or the indoor light, so portraits, thumbnails and the Photobooth draw as
// before. Each client lights what it draws; nothing is sent.
import * as THREE from 'three';
import { PAINT } from './paint.js';
import { INDOOR } from './indoorlight.js';

/** How much rim the kit adds over the look's own, how far it lifts the front, and the rim's colour by day and by night. */
export const KIT_LIGHT = { rim: 1.8, lift: 1.22, day: '#ffffff', night: '#b9c8ff' };

/** The uniforms and the colour a kitted material draws with. */
export const KIT = { uRim: { value: KIT_LIGHT.rim }, uSkyTint: { value: new THREE.Color(KIT_LIGHT.day) }, lift: new THREE.Color().setScalar(KIT_LIGHT.lift) };

const DAY = new THREE.Color(KIT_LIGHT.day), NIGHT = new THREE.Color(KIT_LIGHT.night);

/** How fast (1/s) a player's indoor light comes up and goes down as they cross a doorway. */
const DOOR_RATE = 6;

/**
 * Gives an avatar material the kit's indoor term: its own colour times the indoor ambient, scaled by how far indoors
 * its player is (userData.indoors, set by kitIndoors). Every Avatar's material takes it as it is made (and the peers'
 * fade pair), so they all share one program; it stays at 0 for an avatar nobody calls kitIndoors for.
 */
export function kitShader(mat) {
  if (mat.userData.indoors) return mat;
  const base = mat.onBeforeCompile, key = mat.customProgramCacheKey.call(mat), indoors = (mat.userData.indoors = { value: 0 });
  mat.onBeforeCompile = (shader, renderer) => {
    base?.(shader, renderer);
    shader.uniforms.uIndoor = INDOOR;
    shader.uniforms.uIndoors = indoors;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uIndoor;\nuniform float uIndoors;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uIndoor * uIndoors;');
  };
  mat.customProgramCacheKey = () => key + '-kit';
  return mat;
}

/** Says whether a kitted avatar's player stands inside a building: its indoor light eases in or out over dt s (at once without dt). */
export function kitIndoors(mat, inside, dt = Infinity) {
  const u = mat?.userData.indoors;
  if (u) u.value += ((inside ? 1 : 0) - u.value) * Math.min(1, dt * DOOR_RATE);
}

/** Gives an avatar material the kit; call before it first compiles. Its cache key and shader stay the same. */
export function kitMaterial(mat) {
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    base?.(shader, renderer);
    shader.uniforms.uRim = KIT.uRim;
    shader.uniforms.uSkyTint = KIT.uSkyTint;
  };
  mat.color = KIT.lift;
  return mat;
}

/** Follows the look's rim and the hour (day: 0 at night to 1 by day); call once PAINT is set for the frame. */
export function updateKit(day) {
  KIT.uRim.value = PAINT.uRim.value + KIT_LIGHT.rim;
  KIT.uSkyTint.value.copy(NIGHT).lerp(DAY, day);
}
