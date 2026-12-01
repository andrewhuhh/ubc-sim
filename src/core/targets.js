// Everything a paintball can hit besides players. A source registers once and returns its live targets each frame;
// each target carries a position, radius and height, and a hit(info) that reacts to the hit. A source may also
// define near(point) to react to a ball that lands close by.
const sources = new Set();

export const hitTargets = {
  add(source) {
    sources.add(source);
    return () => sources.delete(source);
  },
  each(fn) {
    for (const s of sources) for (const t of s.targets()) fn(t);
  },
  near(point) {
    for (const s of sources) s.near?.(point);
  },
};
