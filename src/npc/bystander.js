import * as THREE from 'three';
import { PaintMarks } from '../render/bodypaint.js';
import { hitTargets } from '../core/targets.js';

const LINES = ['Hey! A little space?', 'Is there paint on my back?', 'Was that meant for me?', 'Do you mind?', 'Watch it!', 'Ow. Rude.', 'I liked this shirt.', 'Seriously?'];
const FLINCH = 0.5, GLARE = 2.4, QUIET = 2500;
const axis = new THREE.Vector3(), T = new THREE.Matrix4(), R = new THREE.Matrix4();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
let seq = 0;
const casts = [];

export function registerBystanders(activePeople) {
  casts.push(activePeople);
  hitTargets.add({ targets: () => (activePeople() || []).filter((n) => n.shown !== false).map((n) => n.target) });
}

export function pushPastHosts(pos, radius) {
  for (const activePeople of casts) {
    const people = activePeople();
    if (!people) continue;
    for (const n of people) {
      if (n.shown === false) continue;
      const t = n.target, p = t.position;
      if (Math.abs(pos.y - p.y) > 1.6) continue;
      const dx = pos.x - p.x, dz = pos.z - p.z, reach = radius + t.radius * n.scale;
      if (Math.abs(dx) >= reach || Math.abs(dz) >= reach) continue;
      const d = Math.hypot(dx, dz);
      if (d >= reach) continue;
      const depth = (reach - d) * 0.5;
      pos.x += depth * (d ? dx / d : Math.sin(t.heading));
      pos.z += depth * (d ? dz / d : Math.cos(t.heading));
    }
  }
}

// A paintball target for a scripted NPC that stays at its post (shopkeepers, dealers, venue and event crews):
// a hit tips it away from the shot, leaves paint, turns its head toward the shooter and gets one annoyed line.
export function bystander(say) {
  const t = {
    id: 'cast-' + ++seq, position: new THREE.Vector3(0, -2000, 0), radius: 0.32, height: 1.75, heading: 0,
    matrix: new THREE.Matrix4(), pose: new Float32Array(7), st: 0, paint: new PaintMarks(),
    flinch: 0, glare: 0, hx: 0, hz: 0, sx: 0, sz: 0, quiet: 0,
    hit(info) {
      const dx = info.dir?.x ?? 0, dz = info.dir?.z ?? 0, d = Math.hypot(dx, dz) || 1;
      t.hx = dx / d;
      t.hz = dz / d;
      t.sx = info.point.x - t.hx * 10;
      t.sz = info.point.z - t.hz * 10;
      t.flinch = FLINCH;
      t.glare = GLARE;
      const now = performance.now();
      if (now > t.quiet) {
        say(LINES[Math.floor(Math.random() * LINES.length)]);
        t.quiet = now + QUIET;
      }
      return 'hit';
    },
  };
  return t;
}

// Tips the composed body matrix in place while a flinch runs and returns the pose to draw (the caller's pose with
// the head turned toward the shooter while it glares), recording both as the world pose the paintball ray test reads.
// heading is the world heading; toWorld is the parent group's world matrix when the matrix is local to a group.
export function flinchPose(t, m4, pose, look, heading, scale, dt, toWorld = null) {
  if (t.flinch > 0) {
    const k = Math.sin((1 - t.flinch / FLINCH) * Math.PI) * 0.3;
    const x = m4.elements[12], y = m4.elements[13], z = m4.elements[14];
    R.makeRotationAxis(axis.set(t.hz, 0, -t.hx), k);
    m4.premultiply(T.makeTranslation(-x, -y, -z)).premultiply(R).premultiply(T.makeTranslation(x, y, z));
    t.flinch = Math.max(0, t.flinch - dt);
  }
  t.pose.set(pose);
  if (t.glare > 0) {
    const p = t.matrix.elements, a = Math.atan2(t.sx - p[12], t.sz - p[14]) - heading;
    t.pose[5] += (clamp(Math.atan2(Math.sin(a), Math.cos(a)), -1.1, 1.1) - t.pose[5]) * Math.min(1, t.glare / 0.5);
    t.glare = Math.max(0, t.glare - dt);
  }
  t.matrix.copy(m4);
  if (toWorld) t.matrix.premultiply(toWorld);
  t.position.setFromMatrixPosition(t.matrix);
  t.height = 1.75 * scale;
  t.heading = heading;
  t.st = look.style | 0;
  return t.pose;
}
