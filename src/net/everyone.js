// The room's player list from the region ('everyone' events, server/region.js): asked for while Near me is open and
// kept current by the region's deltas. Positions are coarse (RT.census.grid) and rows are keyed by connection id.
import { cleanName, cleanLook } from './protocol.js';

const num = (v) => (Number.isFinite(v) ? v : null);

export function roomList(net) {
  const rows = new Map();
  let open = false;
  const place = (o, x, z, f) => Object.assign(o, { x: num(x), z: num(z), busy: !!(f & 1), away: !!(f & 2) });
  const ask = () => {
    rows.clear();
    if (open && net.kind === 'relay') net.send('everyone', 1);
  };
  net.on('everyone', (d, id) => {
    if (id || !open || !d || typeof d !== 'object') return;
    if (d.all) rows.clear();
    for (const r of Array.isArray(d.add) ? d.add : []) {
      if (!Array.isArray(r) || !Number.isInteger(r[0])) continue;
      rows.set(r[0], place({ tid: r[0], name: cleanName(r[1]) || 'Player', code: typeof r[2] === 'string' && r[2] ? r[2] : null, look: cleanLook(r[3]) }, r[4], r[5], r[6]));
    }
    for (const r of Array.isArray(d.move) ? d.move : []) if (Array.isArray(r) && rows.has(r[0])) place(rows.get(r[0]), r[1], r[2], r[3]);
    for (const tid of Array.isArray(d.gone) ? d.gone : []) rows.delete(tid);
  });
  net.on('up', ask);
  net.on('status', (s) => { if (s !== 'online') rows.clear(); });
  return {
    rows,
    open() {
      if (open) return;
      open = true;
      ask();
    },
    close() {
      if (!open) return;
      open = false;
      rows.clear();
      if (net.kind === 'relay') net.send('everyone', 0);
    },
  };
}
