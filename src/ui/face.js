// Player portraits: a small head-and-shoulders render of a look next to names in the phone apps. One shared
// thumbnail queue (render/dressroom.js Thumbs) draws them, cached by the parts of the look that show (faceLook).
import * as THREE from 'three';
import { Thumbs } from '../render/dressroom.js';
import { Avatar } from '../player/avatar.js';
import { faceLook } from '../net/protocol.js';

const thumbs = new Thumbs({ size: 64, cap: 300 });
const looks = new Map();
const BOX = new THREE.Box3(new THREE.Vector3(-0.3, 1.35, -0.2), new THREE.Vector3(0.3, 1.98, 0.2));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');

function hash(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

/** HTML for a portrait of look, filled in by paintFaces; without a look, the name's initial on the top colour. cls adds a size class. */
export function face(look, name = '', cls = '') {
  const f = faceLook(look);
  if (!f) return '<i class="face none' + cls + '">' + esc(Array.from(String(name || '?'))[0].toUpperCase()) + '</i>';
  const key = 'face:' + hash(JSON.stringify(f));
  looks.delete(key);
  looks.set(key, f);
  if (looks.size > 500) looks.delete(looks.keys().next().value);
  return '<canvas class="face' + cls + '" width="64" height="64" data-face="' + key + '"' + (f.topColor ? ' style="--c:' + f.topColor + '"' : '') + '></canvas>';
}

/** Draws every portrait under root that face() wrote; cached ones are drawn at once, the rest a few per frame. */
export function paintFaces(root) {
  for (const cv of root.querySelectorAll('canvas[data-face]')) {
    const key = cv.dataset.face, f = looks.get(key);
    if (f && cv.dataset.thumb !== key) thumbs.want(cv, key, () => shot(f));
  }
}

/** For warmRoom: a portrait of look. */
export const faceShot = (look) => () => {
  const f = faceLook(look);
  return f && shot(f);
};

function shot(L) {
  const av = new Avatar(L);
  av.tag.visible = false;
  av.animate(0.016, 'idle', 0);
  av.root.userData.dispose = () => {
    av.mesh.geometry.dispose();
    av.pack?.geometry.dispose();
    av.mesh.material.dispose();
    av.skeleton.dispose();
    av.tag.material.map.dispose();
    av.tag.material.dispose();
  };
  return { object: av.root, box: BOX, view: { yaw: 0.3, elev: 0.06, pad: 1.02 } };
}
