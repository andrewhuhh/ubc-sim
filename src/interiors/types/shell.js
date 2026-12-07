import { template } from '../templates.js';

// The bare layout: perimeter walls with windows, floor plates, a stair between levels and a grid of ceiling lights.
// Used by ?interiors=all on localhost, and as the starting point for real templates.
template('shell', function* (room) {
  const { ring } = room;
  let s0 = Infinity, s1 = -Infinity, t0 = Infinity, t1 = -Infinity;
  for (let i = 0; i < ring.length; i += 2) {
    s0 = Math.min(s0, ring[i]); s1 = Math.max(s1, ring[i]);
    t0 = Math.min(t0, ring[i + 1]); t1 = Math.max(t1, ring[i + 1]);
  }
  yield* room.shelling();
  yield;
  const len = Math.min(7.5, room.levels.length > 1 ? (room.levels[1] - room.levels[0]) * 1.7 : 0);
  if (room.levels.length > 1) {
    const rect = [-len / 2, len / 2, 0.4, 1.8];
    const fits = [[rect[0] - 1.5, rect[2] - 1], [rect[1] + 1.5, rect[2] - 1], [rect[0] - 1.5, rect[3] + 1], [rect[1] + 1.5, rect[3] + 1]].every(([s, t]) => room.inside(s, t));
    if (fits) for (let i = 0; i + 1 < room.levels.length; i++) room.stairs(i, rect, i % 2 ? '-s' : '+s');
  }
  for (let i = 0; i < room.levels.length; i++) {
    yield;
    for (let s = s0 + 3; s < s1 - 2; s += 6) {
      for (let t = t0 + 3; t < t1 - 2; t += 6) if (room.inside(s, t)) room.light(s, t, i, { power: (Math.round(s / 6) + Math.round(t / 6)) % 2 ? 0 : 0.5 });
    }
  }
});
