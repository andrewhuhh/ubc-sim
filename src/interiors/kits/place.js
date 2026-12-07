import { propGeometry, propBuilding, FOOT } from '../interior-props.js';
import { placedPart } from '../room.js';

export function bake(room, kind, s, t, level = 0, { rot = 0, y = 0, color = null, solid = true } = {}) {
  const ly = room.ly(level) + y;
  if (room.draws) {
    room.warm('prop:' + kind, () => propBuilding(kind));
    room.parts.paint.push(() => placedPart(propGeometry(kind), s, ly, t, rot, color));
  }
  const f = FOOT[kind];
  if (solid && f && f[2] > 0) room.solid(s, t, ly, ly + f[2], f[0], f[1], rot);
}

export function partition(room, level, s0, t0, s1, t1, { doors = [], ...o } = {}) {
  const len = Math.hypot(s1 - s0, t1 - t0), es = (s1 - s0) / len, et = (t1 - t0) / len;
  const gaps = doors.map(([s, t, w = 1.8]) => [(s - s0) * es + (t - t0) * et, w]);
  room.wall(level, s0, t0, s1, t1, { ...o, gaps });
}

export function floor(room, level, color) {
  room.slab(level, null, { color, y: room.ly(level) + 0.02 });
}
