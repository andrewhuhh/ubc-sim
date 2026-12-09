// The room's player list from the region ('everyone' events, server/region.js). It is asked for while anything watches
// it (the phone is out, Nearby is open) and kept current by the region's deltas; rows stay cached after the last
// watcher leaves, so the next look starts from them. Until a full list arrives a small summary (others in the room and up to
// three names) is polled every RT.census.sumEvery ms while the tab is visible, so Nearby can draw a skeleton at once.
// Positions are coarse (RT.census.grid) and rows are keyed by connection id.
import { cleanName, cleanLook, RT } from './protocol.js';

const num = (v) => (Number.isFinite(v) ? v : null);

export function roomList(net) {
  const rows = new Map(), watchers = new Set(), subs = new Set();
  let listing = false, fresh = false, summary = null, polled = -Infinity, asked = 0, release = 0;
  const live = () => net.kind === 'relay' && net.status === 'online';
  const changed = () => { for (const f of subs) f(); };
  const place = (o, x, z, f, hub) => Object.assign(o, { x: num(x), z: num(z), busy: !!(f & 1), away: !!(f & 2), hub: typeof hub === 'string' ? hub : null });
  const listen = (on) => {
    if (on === listing) return;
    listing = on;
    if (!on) fresh = false;
    if (live()) net.send('everyone', on ? 1 : 0);
    asked = performance.now();
  };
  const poll = (force) => {
    const now = performance.now();
    if (listing && !fresh && live() && now - asked > RT.census.retry) {
      asked = now;
      net.send('everyone', 1);
    }
    if (fresh || !live() || document.hidden || (!force && now - polled < RT.census.sumEvery)) return;
    polled = now;
    net.send('everyone', 2);
  };
  net.on('everyone', (d, id) => {
    if (id || !d || typeof d !== 'object') return;
    if (Array.isArray(d.sum)) {
      summary = { n: Number.isInteger(d.sum[0]) ? d.sum[0] : 0, names: (Array.isArray(d.sum[1]) ? d.sum[1] : []).slice(0, 3).map((n) => cleanName(n) || 'Player') };
      return changed();
    }
    if (!listing) return;
    if (d.all) {
      rows.clear();
      fresh = true;
    }
    for (const r of Array.isArray(d.add) ? d.add : []) {
      if (!Array.isArray(r) || !Number.isInteger(r[0])) continue;
      rows.set(r[0], place({ tid: r[0], name: cleanName(r[1]) || 'Player', code: typeof r[2] === 'string' && r[2] ? r[2] : null, look: cleanLook(r[3]) }, r[4], r[5], r[6], r[7]));
    }
    for (const r of Array.isArray(d.move) ? d.move : []) if (Array.isArray(r) && rows.has(r[0])) place(rows.get(r[0]), r[1], r[2], r[3], r[4]);
    for (const tid of Array.isArray(d.gone) ? d.gone : []) rows.delete(tid);
    if (fresh) summary = { n: rows.size, names: [...rows.values()].slice(0, 3).map((r) => r.name) };
    changed();
  });
  net.on('up', () => {
    rows.clear();
    summary = null;
    fresh = false;
    if (listing) {
      asked = performance.now();
      net.send('everyone', 1);
    }
    poll(true);
    changed();
  });
  net.on('status', (s) => {
    if (s !== 'online') {
      rows.clear();
      summary = null;
      fresh = false;
      changed();
    }
  });
  setInterval(poll, 1000);
  document.addEventListener('visibilitychange', () => poll());
  return {
    rows,
    /** True once the region's full list has arrived since the last subscribe; until then `rows` is the cached list. */
    get fresh() { return fresh; },
    /** { n: others in the room, names: up to three of them } from the last summary or list, or null. */
    get summary() { return summary; },
    /** Whether the list can be had at all (the server relay is up). */
    get live() { return live(); },
    /** Starts (on) or ends a watch by `who`; the region list is asked for while any watch is on and dropped a little after the last ends. */
    watch(who, on) {
      if (on) watchers.add(who);
      else watchers.delete(who);
      clearTimeout(release);
      if (watchers.size) listen(true);
      else release = setTimeout(() => listen(false), RT.census.linger);
    },
    /** fn() runs whenever the rows or the summary change. */
    listen(fn) {
      subs.add(fn);
    },
  };
}
