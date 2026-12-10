// The photobooth's shot: a look in a pose, drawn by the dressing room (render/dressroom.js) under its studio rig onto a
// transparent canvas. The card is larger than the dressing room's target, so it is drawn in pieces no larger than the
// size that target is warmed at: the target never grows, and the shot uses the avatar program the loader compiled.
import * as THREE from 'three';
import { draw, frame, LightRig, LIGHTS } from './dressroom.js';
import { Avatar } from '../player/avatar.js';

const STEP = 1 / 60;
/** The part of the avatar the card frames: the thighs up, with room for a raised arm and a hat. */
const BOX = new THREE.Box3(new THREE.Vector3(-0.5, 0.9, -0.3), new THREE.Vector3(0.5, 2.06, 0.3));

/** An avatar of look, held in pose (a player/boothdata.js BOOTH_POSES entry). */
function posed(look, pose) {
  const av = new Avatar(look), o = pose.stance ? { stance: pose.stance } : {};
  av.tag.visible = false;
  av.blink = false;
  for (let i = 0; i < 30; i++) av.animate(STEP, 'idle', 0, o);
  if (pose.wave) av.wave();
  if (pose.emote) av.emote(pose.emote);
  for (let i = Math.round(pose.t / STEP); i > 0; i--) av.animate(STEP, 'idle', 0, o);
  av.root.updateMatrixWorld(true);
  return av;
}

function dispose(av) {
  av.mesh.geometry.dispose();
  av.pack?.geometry.dispose();
  av.mesh.material.dispose();
  av.skeleton.dispose();
  av.tag.material.map.dispose();
  av.tag.material.dispose();
}

/** Draws look in pose into out (a canvas at the card's pixel size), in pieces at most tile px a side. Resolves when it is filled. */
export async function boothShot(out, look, pose, tile) {
  const w = out.width, h = out.height, av = posed(look, pose);
  const scene = new THREE.Scene(), rig = new LightRig(), cam = new THREE.PerspectiveCamera(24, w / h, 0.05, 50);
  rig.aim(0.7);
  scene.add(rig.group, av.root);
  frame(cam, BOX, { yaw: pose.yaw, elev: 0.03, pad: pose.pad ?? 0.86 });
  const cols = Math.ceil(w / tile), rows = Math.ceil(h / tile), tw = Math.ceil(w / cols), th = Math.ceil(h / rows);
  const piece = Object.assign(document.createElement('canvas'), { width: tw, height: th }), g = out.getContext('2d');
  g.clearRect(0, 0, w, h);
  try {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        cam.setViewOffset(cols * tw, rows * th, c * tw, r * th, tw, th);
        await draw(piece, scene, cam, LIGHTS.studio);
        g.drawImage(piece, c * tw, r * th);
      }
    }
  } finally {
    dispose(av);
  }
}
