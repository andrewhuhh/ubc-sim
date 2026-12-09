// Server-relayed realtime transport for net.js: one WebSocket to the region's Durable Object (server/region.js).
// The server decides who is in view and sends their hellos and movement; proximity voice stays peer-to-peer
// over WebRTC, signalled through the server only between players it says are within range.
import { RT, VISIT, stateBytes, writeState, stateSizeAt, readState } from './protocol.js';
import { account, onAccount, kicked } from './account.js';
import { staffKicked, holdOpen } from './kick.js';
import { watchPeer } from './rtcwatch.js';
import { iceServers } from './ice.js';

const PING_EVERY = 30000;
const PING = 'ping', PONG = 'pong';
const BACKOFF_MAX = 15000;
const BUFFER_MAX = 256 * 1024;

export function relayTransport(room, h) {
  let ws = null, self = 0, up = false, population = 0, stopped = false, backoff = 1000, retry = 0, ping = 0;
  const known = new Set();
  const calls = new Map();

  const sendText = (m) => { if (up && ws.readyState === 1) ws.send(JSON.stringify(m)); };

  function hangUp(tid) {
    calls.get(tid)?.watch.stop();
    calls.get(tid)?.pc.close();
    calls.delete(tid);
  }

  async function call(tid) {
    const servers = await iceServers();
    let c = calls.get(tid);
    if (c) return c;
    const pc = new RTCPeerConnection({ iceServers: servers });
    c = { pc, making: false, ignore: false, senders: new Map(), watch: watchPeer(pc) };
    calls.set(tid, c);
    pc.onicecandidate = ({ candidate }) => { if (candidate) sendText([tid, ['v', { c: candidate.toJSON() }]]); };
    pc.onnegotiationneeded = async () => {
      try {
        c.making = true;
        await pc.setLocalDescription();
        sendText([tid, ['v', { d: pc.localDescription }]]);
      } catch {} finally {
        c.making = false;
      }
    };
    pc.ontrack = ({ track, streams }) => h.stream(streams[0] || new MediaStream([track]), tid);
    return c;
  }

  async function signal(tid, s) {
    if (!known.has(tid) || !s || typeof s !== 'object') return;
    if (s.x) return hangUp(tid);
    const c = await call(tid);
    const { pc } = c;
    try {
      if (s.d) {
        const collision = s.d.type === 'offer' && (c.making || pc.signalingState !== 'stable');
        c.ignore = self > tid && collision;
        if (c.ignore) return;
        await pc.setRemoteDescription(s.d);
        if (s.d.type === 'offer') {
          await pc.setLocalDescription();
          sendText([tid, ['v', { d: pc.localDescription }]]);
        }
      } else if (s.c) await pc.addIceCandidate(s.c).catch((e) => { if (!c.ignore) throw e; });
    } catch {}
  }

  function lost() {
    up = false;
    clearInterval(ping);
    for (const tid of [...calls.keys()]) hangUp(tid);
    for (const tid of known) h.leave(tid, 'disconnected');
    known.clear();
  }

  function receive(data) {
    if (typeof data !== 'string') {
      const dv = new DataView(data);
      if (dv.getUint8(0) !== 1) return;
      for (let o = 1; o + 2 < dv.byteLength; ) {
        const tid = dv.getUint16(o, true), size = stateSizeAt(dv, o + 2);
        if (!size) return;
        if (known.has(tid)) h.message(['s', readState(dv, o + 2)], tid);
        o += 2 + size;
      }
      return;
    }
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (!Array.isArray(m)) return;
    const tag = m[0];
    if (tag === 'w') {
      self = m[1];
      h.level?.(m[2] | 0);
      h.caps?.(m[3] && typeof m[3] === 'object' ? m[3] : {});
      up = true;
      backoff = 1000;
      clearInterval(ping);
      ping = setInterval(() => { if (ws.readyState === 1) ws.send(PING); }, PING_EVERY);
      h.up();
    } else if (tag === 'n') {
      population = m[1] | 0;
    } else if (tag === '+') {
      known.add(m[1]);
      h.message(m[2], m[1], { why: m[3] ? 'joined' : 'near', code: typeof m[4] === 'string' ? m[4] : null, level: m[5] | 0 });
    } else if (tag === 'l') {
      if (m[1] === self) h.level?.(m[2] | 0);
      else h.message(['l', m[2] | 0], m[1]);
    } else if (tag === '-') {
      known.delete(m[1]);
      hangUp(m[1]);
      h.leave(m[1], m[2] ? 'left' : 'far');
    } else if (Number.isInteger(tag) && Array.isArray(m[1])) {
      if (m[1][0] === 'v') signal(tag, m[1][1]);
      else h.message(m[1], tag, m[2] ? { from: m[2] } : undefined);
    }
  }

  function open() {
    if (stopped || holdOpen(open)) return;
    const url = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + RT.path + '?room=' + encodeURIComponent(room);
    ws = new WebSocket(url);
    ws.binaryType = 'arraybuffer';
    ws.onmessage = (e) => { if (e.data !== PONG) receive(e.data); };
    ws.onclose = (e) => {
      const was = up;
      lost();
      if (stopped || kicked(e.code) || staffKicked(e.code, open)) return;
      if (e.code === VISIT.close) {
        stopped = true;
        return h.closed?.(e.code);
      }
      if (!was) h.error('relay-failed');
      retry = setTimeout(open, backoff);
      backoff = Math.min(BACKOFF_MAX, backoff * 2);
    };
  }

  if (account.online) open();
  else {
    const off = onAccount(() => { off(); clearTimeout(retry); open(); });
    retry = setTimeout(() => { off(); open(); }, 4000);
  }

  return {
    kind: 'relay',
    get up() { return up; },
    /** The region's tid for this connection, from its welcome (0 before one). */
    get self() { return up ? self : 0; },
    get population() { return up ? population : 0; },
    send(m, to) {
      if (!up || ws.readyState !== 1) return;
      if (m[0] === 's' && !to) {
        if (ws.bufferedAmount > BUFFER_MAX) return;
        const buf = new ArrayBuffer(1 + stateBytes(m[1]));
        const dv = new DataView(buf);
        dv.setUint8(0, 1);
        writeState(dv, 1, m[1]);
        ws.send(buf);
      } else if (m[0] !== 'b') ws.send(JSON.stringify([to || 0, m]));
    },
    async addStream(stream, tid) {
      const c = await call(tid);
      for (const track of stream.getAudioTracks()) if (!c.senders.has(track)) c.senders.set(track, c.pc.addTrack(track, stream));
    },
    removeStream(stream, tid) {
      const c = calls.get(tid);
      if (!c) return;
      for (const track of stream.getAudioTracks()) {
        const sender = c.senders.get(track);
        c.senders.delete(track);
        if (sender) try { c.pc.removeTrack(sender); } catch {}
      }
    },
    stop() {
      stopped = true;
      clearTimeout(retry);
      lost();
      ws?.close(1000);
    },
  };
}
