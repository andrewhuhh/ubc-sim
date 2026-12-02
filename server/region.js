import { DurableObject } from 'cloudflare:workers';
import { RT, stateSizeAt } from '../src/net/protocol.js';

const GLOBAL = new Set(RT.global);
const HELLO_MAX = 1500;
const PENDING_MAX = 4;
const REVIEW_EVERY = 4;
const FRESH_MS = 5000;
const BOUND = 1e5;
const BURST = 80;
const RATE = 40;

// One region of the world: every player in it holds a WebSocket here (hibernation API). Movement arrives as
// binary states and goes out once per tick to the players who can see the sender (interest management);
// events go to the players who can see the sender, to one target, or to the whole region (chat).
export class Region extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.conns = new Map();
    this.byWs = new WeakMap();
    this.nextTid = 1;
    this.timer = null;
    this.ticks = 0;
    this.reviewSoon = false;
    this.population = 0;
    for (const ws of ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (a?.tid) this.add(ws, a);
    }
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(request) {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('websocket only', { status: 426 });
    if (this.conns.size >= RT.regionMax) return new Response('region full', { status: 503 });
    const [client, server] = Object.values(new WebSocketPair());
    const att = { tid: this.allocTid(), account: request.headers.get('X-Account') || '', code: request.headers.get('X-Code') || '', at: Date.now(), hello: null };
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(att);
    this.add(server, att);
    server.send(JSON.stringify(['w', att.tid]));
    return new Response(null, { status: 101, webSocket: client });
  }

  allocTid() {
    for (let i = 0; i < 65535; i++) {
      const tid = this.nextTid;
      this.nextTid = (this.nextTid % 65535) + 1;
      if (!this.conns.has(tid)) return tid;
    }
    return 0;
  }

  add(ws, a) {
    const c = { ws, tid: a.tid, account: a.account, code: a.code || '', at: a.at, hello: null, id: '', name: '', pos: null, pending: [], view: new Set(), seenBy: new Set(), tokens: BURST, filled: Date.now() };
    this.conns.set(c.tid, c);
    this.byWs.set(ws, c);
    if (a.hello) this.setHello(c, a.hello);
    this.nextTid = Math.max(this.nextTid, (a.tid % 65535) + 1);
  }

  setHello(c, msg) {
    c.hello = msg;
    c.id = String(msg[1] || '').slice(0, 24);
    c.name = String(msg[2] || '').slice(0, 18);
    const s = msg[4];
    if (Array.isArray(s) && [s[1], s[2], s[3]].every((v) => Number.isFinite(v) && Math.abs(v) < BOUND)) c.pos = { x: s[1], y: s[2], z: s[3] };
  }

  send(c, data) {
    try { c.ws.send(data); } catch {}
  }

  text(c, m) {
    this.send(c, JSON.stringify(m));
  }

  take(c) {
    const now = Date.now();
    c.tokens = Math.min(BURST, c.tokens + ((now - c.filled) / 1000) * RATE);
    c.filled = now;
    if (c.tokens < 1) return false;
    c.tokens -= 1;
    return true;
  }

  schedule() {
    if (!this.timer) this.timer = setTimeout(() => this.tick(), RT.tick);
  }

  webSocketMessage(ws, data) {
    const c = this.byWs.get(ws);
    if (!c || !this.take(c)) return;
    if (typeof data !== 'string') return this.state(c, data);
    if (data.length > RT.textMax) return;
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (!Array.isArray(m) || !Array.isArray(m[1])) return;
    const to = Number.isInteger(m[0]) ? m[0] : 0;
    const msg = m[1];
    const kind = msg[0];
    if (kind === 'h') {
      if (to || data.length > HELLO_MAX) return;
      const first = !c.hello;
      this.setHello(c, msg);
      try { ws.serializeAttachment({ tid: c.tid, account: c.account, code: c.code, at: c.at, hello: msg }); } catch {}
      if (first) {
        this.reviewSoon = true;
        this.schedule();
      } else this.fanout(c, JSON.stringify([c.tid, msg]));
      return;
    }
    if (!c.hello) return;
    const target = to ? this.conns.get(to) : null;
    if (to && !target?.hello) return;
    if (kind === 'q') {
      if (target) this.text(c, [to, target.hello]);
    } else if (kind === 'a') {
      this.fanout(c, JSON.stringify([c.tid, ['a', msg[1] ? 1 : 0]]));
    } else if (kind === 'e') {
      if (target) this.text(target, [c.tid, msg]);
      else if (GLOBAL.has(msg[1])) {
        const out = JSON.stringify([c.tid, msg, [c.id, c.name]]);
        for (const o of this.conns.values()) if (o !== c && o.hello) this.send(o, out);
      } else this.fanout(c, JSON.stringify([c.tid, msg]));
    } else if (kind === 'v') {
      if (target && c.pos && target.pos && dist2(c.pos, target.pos) < RT.voice * RT.voice) this.text(target, [c.tid, msg]);
    }
  }

  fanout(c, out) {
    for (const tid of c.seenBy) {
      const o = this.conns.get(tid);
      if (o) this.send(o, out);
    }
  }

  state(c, data) {
    const dv = new DataView(data);
    if (dv.byteLength < 2 || dv.getUint8(0) !== 1) return;
    const size = stateSizeAt(dv, 1);
    if (!size || size !== dv.byteLength - 1) return;
    const x = dv.getFloat32(5, true), y = dv.getFloat32(9, true), z = dv.getFloat32(13, true);
    if (![x, y, z].every((v) => Number.isFinite(v) && Math.abs(v) < BOUND)) return;
    c.pos = { x, y, z };
    c.pending.push(new Uint8Array(data, 1, size));
    if (c.pending.length > PENDING_MAX) c.pending.shift();
    this.schedule();
  }

  review() {
    const count = [...this.conns.values()].filter((c) => c.hello).length;
    if (count !== this.population) {
      this.population = count;
      const out = JSON.stringify(['n', count]);
      for (const c of this.conns.values()) if (c.hello) this.send(c, out);
    }
    const enter = RT.view * RT.view, leave = RT.viewLeave * RT.viewLeave, now = Date.now();
    const placed = [...this.conns.values()].filter((c) => c.hello && c.pos);
    for (const a of this.conns.values()) {
      if (!a.hello) continue;
      let near = [];
      if (a.pos) {
        for (const b of placed) {
          if (b === a) continue;
          const d = dist2(a.pos, b.pos);
          if (d < (a.view.has(b.tid) ? leave : enter)) near.push([d, b]);
        }
        if (near.length > RT.viewMax) near = near.sort((p, q) => p[0] - q[0]).slice(0, RT.viewMax);
      }
      const next = new Set(near.map((p) => p[1].tid));
      for (const tid of a.view) {
        if (next.has(tid)) continue;
        this.text(a, ['-', tid, 0]);
        this.conns.get(tid)?.seenBy.delete(a.tid);
      }
      for (const [, b] of near) {
        if (a.view.has(b.tid)) continue;
        this.text(a, ['+', b.tid, b.hello, now - b.at < FRESH_MS ? 1 : 0, b.code]);
        b.seenBy.add(a.tid);
      }
      a.view = next;
    }
  }

  tick() {
    this.timer = null;
    let busy = false;
    if (this.reviewSoon || ++this.ticks % REVIEW_EVERY === 0) {
      this.reviewSoon = false;
      this.review();
    }
    const parts = new Map();
    for (const c of this.conns.values()) {
      if (!c.pending.length) continue;
      let n = 0;
      for (const s of c.pending) n += 2 + s.byteLength;
      const out = new Uint8Array(n);
      const dv = new DataView(out.buffer);
      let o = 0;
      for (const s of c.pending) {
        dv.setUint16(o, c.tid, true);
        out.set(s, o + 2);
        o += 2 + s.byteLength;
      }
      parts.set(c.tid, out);
      c.pending = [];
    }
    if (parts.size) {
      busy = true;
      for (const r of this.conns.values()) {
        let n = 1;
        const mine = [];
        for (const tid of r.view) {
          const p = parts.get(tid);
          if (p) { mine.push(p); n += p.byteLength; }
        }
        if (!mine.length) continue;
        const out = new Uint8Array(n);
        out[0] = 1;
        let o = 1;
        for (const p of mine) { out.set(p, o); o += p.byteLength; }
        this.send(r, out);
      }
    }
    if (busy || this.ticks % REVIEW_EVERY) this.schedule();
  }

  drop(ws) {
    const c = this.byWs.get(ws);
    if (!c || this.conns.get(c.tid) !== c) return;
    this.conns.delete(c.tid);
    const out = JSON.stringify(['-', c.tid, 1]);
    for (const tid of c.seenBy) {
      const o = this.conns.get(tid);
      if (!o) continue;
      o.view.delete(c.tid);
      this.send(o, out);
    }
    for (const tid of c.view) this.conns.get(tid)?.seenBy.delete(c.tid);
    this.schedule();
  }

  webSocketClose(ws, code) {
    this.drop(ws);
    try { ws.close(code === 1005 || code === 1006 ? 1000 : code, 'bye'); } catch {}
  }

  webSocketError(ws) {
    this.drop(ws);
  }
}

function dist2(a, b) {
  const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
}
