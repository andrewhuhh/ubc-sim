import * as THREE from 'three';
import { propGeometry, FOOT } from '../interior-props.js';

const tint = new THREE.Color();

export function bake(room, kind, s, t, level = 0, { rot = 0, y = 0, color = null, solid = true } = {}) {
  const g = propGeometry(kind).clone();
  if (color) {
    tint.set(color);
    const c = g.attributes.color;
    for (let i = 0; i < c.count; i++) c.setXYZ(i, c.getX(i) * tint.r, c.getY(i) * tint.g, c.getZ(i) * tint.b);
  }
  if (rot) g.rotateY(rot);
  g.translate(s, room.ly(level) + y, t);
  room.parts.paint.push(g);
  const f = FOOT[kind];
  if (solid && f && f[2] > 0) room.solid(s, t, room.ly(level) + y, room.ly(level) + y + f[2], f[0], f[1], rot);
}

export function partition(room, level, s0, t0, s1, t1, { doors = [], ...o } = {}) {
  const len = Math.hypot(s1 - s0, t1 - t0), es = (s1 - s0) / len, et = (t1 - t0) / len;
  const gaps = doors.map(([s, t, w = 1.8]) => [(s - s0) * es + (t - t0) * et, w]);
  room.wall(level, s0, t0, s1, t1, { ...o, gaps });
}

export function floor(room, level, color) {
  room.slab(level, null, { color, y: room.ly(level) + 0.02 });
}
