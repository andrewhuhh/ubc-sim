import * as THREE from 'three';

// The light inside a building. Interior paint (interiors/interiors.js indoorMaterial) swaps most sunlight for an
// ambient term, uIndoor: surfaces give off their own colour times it, so a room reads lit with no real light in it.
// People standing in a room have to take the same term or they are lit by the sun, the moon and the sky alone, dimmer
// than the room by day and near black against it at dusk and at night: the instanced NPC bodies (npc/npcbody.js) carry it per instance and a player's
// avatar through the light kit (render/avatarlight.js).

/** The indoor ambient for the hour (uIndoor): shared by every interior material and everyone indoors. */
export const INDOOR = { value: new THREE.Vector3(0.3, 0.3, 0.3) };
const DAY = new THREE.Vector3(0.38, 0.38, 0.39), NIGHT = new THREE.Vector3(0.5, 0.44, 0.34);

/** Sets the indoor ambient for the hour: glow 0 by day to 1 at night (the sky's, main.js). */
export function setIndoor(glow) {
  INDOOR.value.copy(DAY).lerp(NIGHT, glow);
}
