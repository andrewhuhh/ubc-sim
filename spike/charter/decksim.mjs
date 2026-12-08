// Deck-slip simulation: helmsman H steers a hull, walker W paces its deck, observer O watches. The send side, the
// region's 80 ms batching and the receive side (push/sample) copy src/net/net.js and server/region.js.
const SEND_HZ = 12, IDLE_HZ = 2, DELAY = 150, TELEPORT = 15, TICK = 80, FRAME = 1000 / 60;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const r2 = (v) => Math.round(v * 100) / 100;
let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const expo = (m) => -Math.log(1 - rnd() * 0.999) * m;

function push(track, s, now) {
  const d = now - s.t;
  track.off = track.off == null ? d : Math.min(d, track.off + 0.5);
  const prev = track.buf[track.buf.length - 1];
  if (prev && s.t <= prev.t) return;
  if (prev && (s.tp !== prev.tp || Math.hypot(s.x - prev.x, s.z - prev.z) > TELEPORT * 2)) { track.buf.length = 0; track.snap = true; }
  track.buf.push(s);
  if (track.buf.length > 40) track.buf.splice(0, track.buf.length - 40);
}
function sample(track, now) {
  const buf = track.buf;
  if (!buf.length) return null;
  const rt = now - track.off - DELAY;
  let a = buf[0], b = null;
  for (let i = 1; i < buf.length; i++) { if (buf[i].t > rt) { b = buf[i]; break; } a = buf[i]; }
  while (buf.length > 2 && buf[1].t < rt - 500) buf.shift();
  const s = {};
  if (b && rt >= a.t) {
    const k = (rt - a.t) / Math.max(1, b.t - a.t);
    for (const f of ['x', 'z', 'lx', 'lz']) s[f] = a[f] + (b[f] - a[f]) * k;
    s.heading = wrap(a.heading + wrap(b.heading - a.heading) * k);
  } else {
    const p = buf[buf.length - 2], q = b ? a : buf[buf.length - 1];
    const ahead = Math.min(250, Math.max(0, rt - q.t));
    const v = p && !b && q.t > p.t ? 1 / (q.t - p.t) : 0;
    for (const f of ['x', 'z', 'lx', 'lz']) s[f] = q[f] + (q[f] - (p?.[f] ?? q[f])) * v * ahead;
    s.heading = q.heading;
  }
  s.rt = rt;
  return s;
}
const toWorld = (h, lx, lz) => ({ x: h.x + Math.cos(h.heading) * lx + Math.sin(h.heading) * lz, z: h.z - Math.sin(h.heading) * lx + Math.cos(h.heading) * lz });
const toLocal = (h, x, z) => { const dx = x - h.x, dz = z - h.z, c = Math.cos(h.heading), s = Math.sin(h.heading); return { lx: dx * c - dz * s, lz: dx * s + dz * c }; };

// Hull track: speed v (m/s), 12 s straight, 20 s turning at yaw rate w, 8 s straight; deck length 14 m, beam 4.4 m. Here
// lz runs along the hull (bow +) and lx across, matching vehicles.js (z forward).
function hullAt(t, v, w) {
  let x = 0, z = 0, a = 0;
  const T1 = 12, T2 = 32;
  if (t <= T1) return { x: 0, z: v * t, heading: 0 };
  z = v * T1;
  const tt = Math.min(t, T2) - T1;
  if (w) { a = w * tt; x += (v / w) * (1 - Math.cos(a)); z += (v / w) * Math.sin(a); }
  else z += v * tt;
  if (t > T2) { x += Math.sin(a) * v * (t - T2); z += Math.cos(a) * v * (t - T2); }
  return { x, z, heading: a };
}
// Walker paces the centreline fore and aft at 3 m/s between lz -5 and +5, slightly off centre.
const walkerLocal = (t) => { const p = (t * 3) % 20; return { lx: 0.8, lz: p < 10 ? -5 + p : 5 - (p - 10) }; };

function link(profile) {
  let last = 0;
  return (t) => { let d = profile.base + expo(profile.jit); if (rnd() < profile.loss) d += 200; return (last = Math.max(last, t + d)); };
}

function run({ v, w, profile, scheme, dur = 40000 }) {
  const up = { H: link(profile), W: link(profile) }, down = { O: link(profile), W: link(profile), H: link(profile) };
  const pendingUp = [], inbox = { O: [], W: [], H: [] };
  const tracks = { O: { H: { buf: [], off: null }, W: { buf: [], off: null } }, W: { H: { buf: [], off: null } }, H: { W: { buf: [], off: null } } };
  const sent = { H: { at: -1e9, last: null }, W: { at: -1e9, last: null } };
  let nextTick = TICK;
  const err = { O: [], H: [] }, off = { O: 0, H: 0 }, frames = { O: 0, H: 0 };
  const L = 7, B = 2.2;
  for (let now = 0; now < dur; now += FRAME) {
    const t = now / 1000;
    // deliveries
    for (const who of ['O', 'W', 'H']) {
      const q = inbox[who];
      while (q.length && q[0].at <= now) { const m = q.shift(); if (tracks[who][m.from]) push(tracks[who][m.from], { ...m.s }, now); }
    }
    // helmsman sends true hull
    const hs = hullAt(t, v, w);
    const sendFrom = (who, st) => {
      const S = sent[who];
      const moved = !S.last || Math.hypot(st.x - S.last.x, st.z - S.last.z) > 0.02 || Math.abs(wrap(st.heading - S.last.heading)) > 0.02 || (st.lx != null && Math.hypot(st.lx - S.last.lx, st.lz - S.last.lz) > 0.02);
      if (now - S.at < 1000 / (moved ? SEND_HZ : IDLE_HZ)) return;
      S.at = now; S.last = st;
      pendingUp.push({ from: who, at: up[who](now), s: { t: Math.round(now), x: r2(st.x), z: r2(st.z), heading: r2(wrap(st.heading)), lx: r2(st.lx ?? 0), lz: r2(st.lz ?? 0), tp: 0 } });
    };
    sendFrom('H', hs);
    // walker: places itself on the hull as its own client draws it
    const wl = walkerLocal(t), hullW = sample(tracks.W.H, now);
    if (hullW) { const p = toWorld(hullW, wl.lx, wl.lz); sendFrom('W', { ...p, heading: hullW.heading, lx: wl.lx, lz: wl.lz }); }
    // region tick
    if (now >= nextTick) {
      nextTick += TICK;
      const due = pendingUp.filter((m) => m.at <= now);
      for (const m of due) {
        pendingUp.splice(pendingUp.indexOf(m), 1);
        for (const r of ['O', 'W', 'H']) if (r !== m.from) inbox[r].push({ from: m.from, at: down[r](now), s: m.s });
      }
      for (const r of ['O', 'W', 'H']) inbox[r].sort((a, b) => a.at - b.at);
    }
    if (t < 3) continue;
    // observer and helmsman views: walker drawn relative to the hull each draws
    for (const who of ['O', 'H']) {
      const hull = who === 'H' ? hs : sample(tracks.O.H, now);
      const ws = sample(tracks[who].W, now);
      if (!hull || !ws) continue;
      const shown = scheme === 'world' ? toLocal(hull, ws.x, ws.z) : { lx: ws.lx, lz: ws.lz };
      const truth = walkerLocal(ws.rt / 1000);
      const e = Math.hypot(shown.lx - truth.lx, shown.lz - truth.lz);
      err[who].push(e);
      frames[who]++;
      if (Math.abs(shown.lz) > L || Math.abs(shown.lx) > B) off[who]++;
    }
  }
  const stat = (a) => { const s = [...a].sort((x, y) => x - y); return { p50: s[Math.floor(s.length * 0.5)], p95: s[Math.floor(s.length * 0.95)], max: s[s.length - 1] }; };
  return { O: { ...stat(err.O), offDeck: off.O / frames.O }, H: { ...stat(err.H), offDeck: off.H / frames.H } };
}

const PROFILES = { good: { base: 20, jit: 6, loss: 0 }, typical: { base: 45, jit: 20, loss: 0.005 }, poor: { base: 90, jit: 45, loss: 0.02 } };
const rows = [];
for (const [pname, profile] of Object.entries(PROFILES)) for (const v of [0.5, 3, 6, 10, 15]) for (const scheme of ['world', 'deck']) {
  seed = 7;
  const w = v > 1 ? Math.min(0.25, v / 40) : 0.02;
  const r = run({ v, w, profile, scheme });
  rows.push({ net: pname, hull: v, scheme, 'O p50': r.O.p50.toFixed(2), 'O p95': r.O.p95.toFixed(2), 'O max': r.O.max.toFixed(2), 'O off-deck%': (100 * r.O.offDeck).toFixed(1), 'H p95': r.H.p95.toFixed(2), 'H off-deck%': (100 * r.H.offDeck).toFixed(1) });
}
console.table(rows);
