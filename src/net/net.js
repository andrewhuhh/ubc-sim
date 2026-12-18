import { relayTransport } from './relay.js';
import { MODES, cleanFit } from './protocol.js';
import { OUTFIT_IDS } from '../player/outfitdata.js';
import { hiddenName } from './namefilter.js';
import { HAIR } from '../player/hairdata.js';

const APP_ID = 'andrewhuhh/ubc-simulator';
const SEND_HZ = 12;
const IDLE_HZ = 2;
const DELAY = 150;
const TIMEOUT = 9000;
const AWAY_TIMEOUT = 180000;
const TELEPORT = 15;
const MAX_PEERS = 64;
const driveOf = (d) => (Array.isArray(d) && d.length >= 5 && d.slice(0, 5).every(Number.isFinite) ? d.slice(0, Number.isFinite(d[5]) ? 6 : 5) : null);
const SYSTEM = new Set(['join', 'leave', 'profile', 'status', 'stream', 'up', 'caps', 'level', 'closed']);
const ENUMS = { build: ['broad', 'slim'], top: ['hoodie', 'tee', 'jacket'], hair: Object.keys(HAIR), bag: ['none', 'backpack'], outfit: OUTFIT_IDS };
const COLORS = ['topColor', 'pantsColor', 'skin', 'hairColor'];

const rid = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => (b % 36).toString(36)).join('');
const r2 = (v) => Math.round(v * 100) / 100;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function roomFromUrl(search = location.search) {
  const code = new URLSearchParams(search).get('room');
  return code ? code.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32) || null : null;
}

/** A name as peers see it: a name the filter hides (a peer-to-peer client can claim any) shows as 'Player'. Staff look-alikes still show: that rule only stops picking one. */
function cleanName(v) {
  const s = String(v ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 18);
  return s && !hiddenName(s) ? s : 'Player';
}

function cleanLook(look) {
  const L = look && typeof look === 'object' ? look : {};
  const out = { name: cleanName(L.name) };
  for (const [k, vals] of Object.entries(ENUMS)) if (vals.includes(L[k])) out[k] = L[k];
  for (const k of COLORS) if (/^#[0-9a-f]{6}$/i.test(L[k])) out[k] = L[k];
  const fit = cleanFit(L.fit);
  if (fit) out.fit = fit;
  return out;
}

function packState(s, t, tp) {
  const a = [Math.round(t), r2(s.x), r2(s.y), r2(s.z), r2(wrap(s.heading)), Math.max(0, MODES.indexOf(s.mode)), Math.round((s.speed || 0) * 10) / 10, tp];
  const pose = (s.pose & 3) | ((s.act & 63) << 2) | (s.light ? 256 : 0), tilt = s.tilt & 65535;
  if (s.drive || pose || tilt) a.push(s.drive || null);
  if (pose || tilt) a.push(pose);
  if (tilt) a.push(tilt);
  return a;
}

function unpackState(a) {
  if (!Array.isArray(a) || a.length < 8 || !a.slice(0, 5).every(Number.isFinite)) return null;
  return { t: a[0], x: a[1], y: a[2], z: a[3], heading: a[4], mode: MODES[a[5]] || 'idle', speed: Number(a[6]) || 0, tp: a[7] | 0, drive: driveOf(a[8]), pose: a[9] & 3, act: (a[9] >> 2) & 63, light: !!(a[9] & 256), tilt: a[10] & 65535 };
}

async function trysteroTransport(roomId, h) {
  const { joinRoom } = await import('trystero');
  const room = joinRoom({ appId: APP_ID, identity: 'none', relayConfig: { warnOnRelayFailure: false } }, roomId);
  const action = room.makeAction('ubc');
  action.onMessage((data, ctx) => h.message(data, ctx.peerId));
  room.onPeerJoin((ctx) => h.join(ctx.peerId));
  room.onPeerLeave((ctx) => h.leave(ctx.peerId));
  room.onError((e) => h.error(e?.code || 'error'));
  room.onPeerStream((stream, ctx) => h.stream(stream, ctx.peerId));
  return {
    kind: 'p2p',
    send: (m, to) => { action.send(m, to ? { target: to } : undefined).catch(() => {}); },
    addStream: (s, to) => { room.addStream(s, { target: to }).catch(() => {}); },
    removeStream: (s, to) => { try { room.removeStream(s, { target: to }); } catch {} },
    stop: () => room.leave().catch(() => {}),
  };
}

function localTransport(roomId, h) {
  const self = rid();
  const bc = new BroadcastChannel('ubcsim.net.' + roomId);
  const known = new Set();
  const post = (msg) => { try { bc.postMessage({ f: self, ...msg }); } catch {} };
  bc.onmessage = ({ data }) => {
    if (!data || data.f === self || (data.to && data.to !== self)) return;
    if (data.l) {
      if (known.delete(data.f)) h.leave(data.f);
      return;
    }
    if (!known.has(data.f)) {
      known.add(data.f);
      h.join(data.f);
    }
    if (data.m !== undefined) h.message(data.m, data.f);
  };
  post({ j: 1 });
  return {
    kind: 'local',
    send: (m, to) => post({ m, to }),
    stop: () => { post({ l: 1 }); bc.close(); },
  };
}

/**
 * A boat or car's pitch and roll (drive[3], [4]) blended between two packets on the same seat, so a remote hull sways at
 * display rate instead of 12 Hz; a deck walker's hull-local place (a negative kind, drive[1]: player/aboard.js) blends
 * drive[2] to [5] on the same deck. Fills one array per track.
 */
function tilted(track, d, a, b, k) {
  const deck = a && b && a[1] < 0 && a[1] === b[1];
  if (!d || !a || !b || a[0] !== b[0] || (!deck && a[5] !== b[5])) return d;
  const out = (track.drive ||= []);
  out.length = d.length;
  for (let i = 0; i < d.length; i++) out[i] = d[i];
  for (let i = deck ? 2 : 3; i <= 4; i++) out[i] = a[i] + (b[i] - a[i]) * k;
  if (deck) out[5] = a[5] + wrap(b[5] - a[5]) * k;
  return out;
}

/** Fills a peer's shown state from its buffered packets, DELAY ms behind their clock: blended between the two around that time, or extrapolated a little past the last. */
export function sample(peer, track, now) {
  const buf = track.buf;
  if (!buf.length) return;
  const rt = now - track.off - DELAY;
  let a = buf[0], b = null;
  for (let i = 1; i < buf.length; i++) {
    if (buf[i].t > rt) { b = buf[i]; break; }
    a = buf[i];
  }
  while (buf.length > 2 && buf[1].t < rt - 500) buf.shift();
  const s = peer.state || (peer.state = { x: a.x, y: a.y, z: a.z, heading: a.heading, mode: a.mode, speed: a.speed, drive: a.drive, pose: a.pose, act: a.act, light: a.light, tilt: a.tilt });
  if (b && rt >= a.t) {
    const k = (rt - a.t) / Math.max(1, b.t - a.t);
    s.x = a.x + (b.x - a.x) * k;
    s.y = a.y + (b.y - a.y) * k;
    s.z = a.z + (b.z - a.z) * k;
    s.vx = ((b.x - a.x) * 1000) / Math.max(1, b.t - a.t);
    s.vz = ((b.z - a.z) * 1000) / Math.max(1, b.t - a.t);
    s.heading = wrap(a.heading + wrap(b.heading - a.heading) * k);
    s.speed = a.speed + (b.speed - a.speed) * k;
    s.mode = k < 0.5 ? a.mode : b.mode;
    s.drive = tilted(track, k < 0.5 ? a.drive : b.drive, a.drive, b.drive, k);
    s.pose = k < 0.5 ? a.pose : b.pose;
    s.act = k < 0.5 ? a.act : b.act;
    s.light = k < 0.5 ? a.light : b.light;
    s.tilt = k < 0.5 ? a.tilt : b.tilt;
  } else {
    const p = buf[buf.length - 2], q = b ? a : buf[buf.length - 1];
    const ahead = Math.min(250, Math.max(0, rt - q.t));
    const v = p && !b && q.t > p.t && q.mode !== 'idle' ? 1 / (q.t - p.t) : 0;
    s.x = q.x + (q.x - (p?.x ?? q.x)) * v * ahead;
    s.y = q.y + (q.y - (p?.y ?? q.y)) * v * ahead;
    s.z = q.z + (q.z - (p?.z ?? q.z)) * v * ahead;
    s.vx = (q.x - (p?.x ?? q.x)) * v * 1000;
    s.vz = (q.z - (p?.z ?? q.z)) * v * 1000;
    s.heading = q.heading;
    s.speed = q.speed;
    s.mode = q.mode;
    s.drive = q.drive;
    s.pose = q.pose;
    s.act = q.act;
    s.light = q.light;
    s.tilt = q.tilt;
  }
  s.snapped = track.snap;
  track.snap = false;
}

export function createNet(opts = {}) {
  const selfId = rid();
  let room = opts.room || 'world';
  const forced = opts.transport || new URLSearchParams(location.search).get('net') || 'auto';
  const peers = new Map();
  const tracks = new Map();
  const byTid = new Map();
  const handlers = new Map();
  const pending = new Map();
  let profile = { name: cleanName(opts.name ?? opts.look?.name), look: cleanLook({ ...opts.look, name: opts.name ?? opts.look?.name }) };
  const build = opts.build || null;
  let transport = null;
  let selfLevel = 0, caps = {};
  let leaving = null;
  let session = 0;
  let status = 'off';
  let last = null;
  let lastSent = null;
  let sentMoving = false;
  let sentAt = -1e9;
  const asked = new Map();
  let tp = 0;
  let away = document.hidden, playing = false;
  let profileTimer = 0;
  const stats = { in: 0, out: 0, inB: 0, outB: 0, bytes: false };

  const emit = (type, ...args) => {
    for (const cb of handlers.get(type) || []) {
      try { cb(...args); } catch (e) { console.error(e); }
    }
  };
  const setStatus = (s) => {
    if (s === status) return;
    status = s;
    emit('status', s);
  };
  const raw = (m, tid) => {
    if (!transport) return;
    if (!tid) sentAt = performance.now();
    stats.out++;
    if (stats.bytes) stats.outB += JSON.stringify(m).length;
    transport.send(m, tid);
  };
  const hello = () => ['h', selfId, profile.name, profile.look, last ? packState(last, performance.now(), tp) : null, away ? 1 : 0, build, playing ? 1 : 0];

  function drop(tid, why) {
    const id = byTid.get(tid);
    byTid.delete(tid);
    pending.delete(tid);
    if (!id) return;
    const peer = peers.get(id);
    peers.delete(id);
    tracks.delete(id);
    if (peer) emit('leave', peer, why);
  }

  function push(track, s, now) {
    const d = now - s.t;
    track.off = track.off == null ? d : Math.min(d, track.off + 0.5);
    const prev = track.buf[track.buf.length - 1];
    if (prev && s.t <= prev.t) return;
    if (prev && (s.tp !== prev.tp || Math.hypot(s.x - prev.x, s.y - prev.y, s.z - prev.z) > TELEPORT * 2)) {
      track.buf.length = 0;
      track.snap = true;
    }
    track.buf.push(s);
    if (track.buf.length > 40) track.buf.splice(0, track.buf.length - 40);
  }

  /** Asks the region who a connection is (its hello with code and level comes back as a join), at most every 2 s. */
  function ask(tid, now) {
    if (now - (asked.get(tid) || -1e9) < 2000) return;
    asked.set(tid, now);
    raw(['q'], tid);
  }

  function receive(msg, tid, meta) {
    if (!Array.isArray(msg)) return;
    stats.in++;
    if (stats.bytes) stats.inB += JSON.stringify(msg).length;
    const now = performance.now();
    const kind = msg[0];
    if (kind === 'h') {
      const id = String(msg[1] || '').slice(0, 24);
      if (!id || id === selfId) return;
      const prevId = byTid.get(tid);
      if (prevId && prevId !== id) drop(tid, 'replaced');
      let peer = peers.get(id);
      const look = cleanLook({ ...msg[3], name: msg[2] });
      const b = Array.isArray(msg[6]) && typeof msg[6][0] === 'string' ? { sha: msg[6][0].slice(0, 40), built: String(msg[6][1] || '').slice(0, 32) } : null;
      if (!peer) {
        if (peers.size >= MAX_PEERS) return;
        if (transport?.kind === 'relay' && !meta) return ask(tid, now);
        const s = unpackState(msg[4]);
        peer = { id, code: meta?.code || null, level: meta?.level | 0, name: look.name, look, build: b, state: s ? { x: s.x, y: s.y, z: s.z, heading: s.heading, mode: s.mode, speed: s.speed, drive: s.drive, pose: s.pose, act: s.act, light: s.light, tilt: s.tilt } : null, away: !!msg[5] };
        peers.set(id, peer);
        tracks.set(id, { tid, buf: s ? [s] : [], off: s ? now - s.t : null, seen: now, snap: true });
        byTid.set(tid, id);
        if (status === 'offline') setStatus('online');
        emit('join', peer, meta?.why);
        if (transport?.kind !== 'relay') raw(hello(), tid);
        const stream = pending.get(tid);
        pending.delete(tid);
        if (stream) emit('stream', stream, id);
      } else {
        const track = tracks.get(id);
        if (meta?.code) peer.code = meta.code;
        if (meta && 'level' in meta) peer.level = meta.level | 0;
        track.tid = tid;
        track.seen = now;
        byTid.set(tid, id);
        peer.away = !!msg[5];
        if (peer.name !== look.name || JSON.stringify(peer.look) !== JSON.stringify(look)) {
          peer.name = look.name;
          peer.look = look;
          emit('profile', peer);
        }
      }
      return;
    }
    if (kind === 'q') {
      raw(hello(), tid);
      return;
    }
    if (tid === 0 && kind === 'e') {
      const type = String(msg[1]);
      if (!SYSTEM.has(type)) emit(type, msg[2], null, null, msg[3]);
      return;
    }
    const id = byTid.get(tid);
    if (!id && kind === 'e' && Array.isArray(meta?.from)) {
      const type = String(msg[1]);
      const from = String(meta.from[0] || '').slice(0, 24);
      if (from && from !== selfId && !SYSTEM.has(type)) emit(type, msg[2], from, { id: from, name: cleanName(meta.from[1]), code: typeof meta.from[2] === 'string' ? meta.from[2].slice(0, 12) : null, level: meta.from[3] | 0, far: true }, msg[3]);
      return;
    }
    if (!id) return ask(tid, now);
    const peer = peers.get(id);
    const track = tracks.get(id);
    track.seen = now;
    if (kind === 'l') {
      peer.level = msg[1] | 0;
      return;
    }
    if (kind === 's') {
      const s = unpackState(msg[1]);
      if (s) push(track, s, now);
      peer.away = false;
    } else if (kind === 'a') {
      peer.away = !!msg[1];
    } else if (kind === 'e') {
      const type = String(msg[1]);
      if (!SYSTEM.has(type)) emit(type, msg[2], id, peer, msg[3]);
    } else if (kind === 'b') {
      drop(tid, 'left');
    }
  }

  const link = {
    message: (m, tid, meta) => receive(m, tid, meta),
    level: (n) => { selfLevel = n; emit('level', n); },
    caps: (c) => { caps = c; emit('caps', c); },
    closed: (code) => emit('closed', code),
    join: (tid) => raw(hello(), tid),
    leave: (tid, why) => drop(tid, why || 'left'),
    up: () => {
      raw(hello());
      setStatus('online');
      emit('up');
    },
    stream: (stream, tid) => {
      const id = byTid.get(tid);
      if (id) emit('stream', stream, id);
      else pending.set(tid, stream);
    },
    error: (code) => { if (code === 'relay-failed' && !peers.size) setStatus('offline'); },
  };

  function clearPeers() {
    for (const tid of [...byTid.keys()]) drop(tid, 'disconnected');
  }

  async function connect() {
    const mine = ++session;
    setStatus('connecting');
    let t = null;
    await leaving;
    if (forced === 'p2p') {
      try {
        t = await trysteroTransport(room, link);
      } catch (e) {
        console.warn('Multiplayer: peer-to-peer unavailable, using this browser only', e?.message || e);
      }
    } else if (forced !== 'local') t = relayTransport(room, link);
    if (!t && typeof BroadcastChannel === 'function') {
      try { t = localTransport(room, link); } catch {}
    }
    if (mine !== session) {
      t?.stop();
      return;
    }
    transport = t;
    setStatus(!t ? 'offline' : t.kind === 'local' ? 'local' : t.kind === 'relay' && !t.up ? 'connecting' : 'online');
  }

  function disconnect() {
    session++;
    if (transport) {
      transport.send(['b']);
      leaving = transport.stop();
    }
    transport = null;
    clearPeers();
    setStatus('off');
  }

  function sweep(now) {
    for (const [id, track] of tracks) {
      if (now - track.seen > (peers.get(id)?.away ? AWAY_TIMEOUT : TIMEOUT)) drop(track.tid, 'timeout');
    }
  }

  function update(dt, localState) {
    const now = performance.now();
    if (localState) {
      last = { x: localState.x, y: localState.y, z: localState.z, heading: localState.heading || 0, mode: localState.mode || 'idle', speed: localState.speed || 0, drive: localState.drive ? [...localState.drive] : null, pose: localState.pose || 0, act: localState.act || 0, light: !!localState.light, tilt: localState.tilt || 0 };
      if (!Number.isFinite(last.x + last.y + last.z)) last = null;
    }
    for (const [id, peer] of peers) {
      sample(peer, tracks.get(id), now);
      const fresher = peer.state && steers.get(id)?.();
      if (fresher) Object.assign(peer.state, fresher);
    }
    sweep(now);
    if (!transport || !last) return;
    const moved = !lastSent || Math.hypot(last.x - lastSent.x, last.y - lastSent.y, last.z - lastSent.z) > 0.02 || Math.abs(wrap(last.heading - lastSent.heading)) > 0.02 || last.mode !== lastSent.mode || last.pose !== lastSent.pose || last.act !== lastSent.act || last.light !== lastSent.light || last.tilt !== lastSent.tilt;
    if (now - sentAt < 1000 / (moved ? SEND_HZ : IDLE_HZ)) return;
    if (lastSent && Math.hypot(last.x - lastSent.x, last.y - lastSent.y, last.z - lastSent.z) > TELEPORT) tp = (tp + 1) % 1000;
    else if (moved && !sentMoving && lastSent) raw(['s', packState(lastSent, now - 1000 / SEND_HZ, tp)]);
    sentMoving = moved;
    lastSent = { ...last };
    raw(['s', packState(last, now, tp)]);
  }

  setInterval(() => {
    const now = performance.now();
    sweep(now);
    if (now - sentAt > 1900) raw(['a', away ? 1 : 0]);
  }, 2000);
  document.addEventListener('visibilitychange', () => {
    away = document.hidden;
    raw(['a', away ? 1 : 0]);
    if (!away) sentAt = -1e9;
  });
  addEventListener('pagehide', () => raw(['b']));

  const steers = new Map();
  const net = {
    selfId,
    peers,
    get room() { return room; },
    stats,
    get status() { return status; },
    get kind() { return transport?.kind || null; },
    /** This connection's tid in the region (0 off the relay or before its welcome). */
    get tid() { return transport?.self || 0; },
    /** Your own public level (0 when none is shown yet), from the relay. */
    get level() { return selfLevel; },
    /** What the region has switched on, from its welcome: { visits: 1 } while dorm visits are on (VISIT). */
    get caps() { return caps; },
    get population() { return transport?.population || peers.size + 1; },
    /** Sends an event; `more` and `extra`, when given, ride after the data (a chat line's channel and the players it mentions). */
    send(type, data, to, more, extra) {
      if (SYSTEM.has(type)) return;
      const tid = to ? tracks.get(to)?.tid : undefined;
      if (to && !tid) return;
      const m = ['e', String(type), data ?? null];
      if (more !== undefined || extra !== undefined) m.push(more ?? null);
      if (extra !== undefined) m.push(extra);
      raw(m, tid);
    },
    on(type, cb) {
      if (!handlers.has(type)) handlers.set(type, new Set());
      handlers.get(type).add(cb);
      return () => handlers.get(type).delete(cb);
    },
    addStream(stream, to) {
      const tid = tracks.get(to)?.tid;
      if (!tid || !transport?.addStream) return false;
      transport.addStream(stream, tid);
      return true;
    },
    removeStream(stream, to) {
      const tid = tracks.get(to)?.tid;
      if (tid) transport?.removeStream?.(stream, tid);
    },
    update,
    /** Lets fn() override a peer's interpolated x, y, z and heading with fresher ones (a race instance's), or stops with null. */
    steer(id, fn) {
      if (fn) steers.set(id, fn);
      else steers.delete(id);
    },
    /** Announces a jump to x, z before the game makes it, so the relay's movement checks allow it. */
    travel(x, z) {
      if (transport?.kind === 'relay' && Number.isFinite(x + z)) raw(['t', r2(x), r2(z)]);
    },
    /** Marks the player as in play (the game has started, not loading): the relay announces their join only from then. */
    setPlaying(on) {
      if (playing === !!on) return;
      playing = !!on;
      raw(hello());
    },
    setProfile(look) {
      profile = { name: cleanName(look?.name), look: cleanLook(look) };
      clearTimeout(profileTimer);
      profileTimer = setTimeout(() => raw(hello()), 400);
    },
    /** Moves to another room (a residence realm and back): everyone here sees this player leave, as on a disconnect. */
    join(next) {
      if (next === room) return;
      const on = status !== 'off';
      if (on) disconnect();
      room = next;
      if (on) connect();
    },
    setEnabled(on) {
      if (on && status === 'off') connect();
      else if (!on && status !== 'off') disconnect();
    },
  };
  if (opts.enabled !== false) connect();
  return net;
}
