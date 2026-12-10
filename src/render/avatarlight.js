// The light kit every player's avatar carries in the world: a rim on the silhouette and a lift on the front, so a
// player reads against the campus at any hour. It adds no light and no program: an avatar material that takes the kit
// (kitMaterial) reads these copies of paint's rim uniforms (uRim, uSkyTint), which feed the rim term every paint
// material already has, and shares one colour for the lift. The dressing room's avatars never take it, so portraits,
// thumbnails and the Photobooth draw as before. Each client lights what it draws; nothing is sent.
import * as THREE from 'three';
import { PAINT } from './paint.js';

/** How much rim the kit adds over the look's own, how far it lifts the front, and the rim's colour by day and by night. */
export const KIT_LIGHT = { rim: 1.8, lift: 1.22, day: '#ffffff', night: '#b9c8ff' };

/** The uniforms and the colour a kitted material draws with. */
export const KIT = { uRim: { value: KIT_LIGHT.rim }, uSkyTint: { value: new THREE.Color(KIT_LIGHT.day) }, lift: new THREE.Color().setScalar(KIT_LIGHT.lift) };

const DAY = new THREE.Color(KIT_LIGHT.day), NIGHT = new THREE.Color(KIT_LIGHT.night);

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
