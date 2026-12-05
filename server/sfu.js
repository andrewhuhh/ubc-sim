// Calls on Cloudflare Realtime SFU. The Worker holds the app secret, so only the server can create a pull: a tab sends
// its own offer to publish its call line, and the object that owns the call (the region for a party, Presence for a
// friend call) decides whose line each tab receives. SfuApi is the HTTPS API; SfuLinks keeps each tab's pulls equal to
// what its owner allows, one mutation at a time per session, and asks the tab to answer each SFU offer.
//
// Mode (sfuMode): 0 off, 1 only for tabs that ask (?voice=sfu), 2 every call. It needs VOICE_SFU ('1' for every call,
// 'test' for tabs that ask) and both secrets, REALTIME_APP_ID and REALTIME_APP_TOKEN.
//
// Messages to a tab, { t: 'sfu', ... }: { n, a } the answer to its publish attempt n (or { n, err: 1 }), { q, o, m }
// an offer to answer with m mapping each new mid to the caller it carries, { x: [mid] } pulls that closed, and
// { reset: 1 } when the tab must start a new session. From a tab: ['sfu', 'pub', n, sdp, mid], ['sfu', 'up', n] once
// connected, ['sfu', 'ans', q, sdp].
import { SFU } from '../src/net/protocol.js';

const BASE = 'https://rtc.live.cloudflare.com/v1/apps/';
const PUB_GAP = 1500;
const RETRIES = 5;

export function sfuMode(env) {
  if (!env.REALTIME_APP_ID || !env.REALTIME_APP_TOKEN) return 0;
  const v = String(env.VOICE_SFU ?? '');
  return v === '1' ? 2 : v === 'test' ? 1 : 0;
}

export class SfuError extends Error {
  constructor(code, status = 0) {
    super('sfu ' + code);
    this.code = code;
    this.status = status;
  }
}

export class SfuApi {
  constructor(env, fetcher = (...a) => fetch(...a)) {
    this.base = BASE + env.REALTIME_APP_ID;
    this.token = env.REALTIME_APP_TOKEN;
    this.fetch = fetcher;
  }

  async req(method, path, body) {
    const res = await this.fetch(this.base + path, { method, headers: { Authorization: 'Bearer ' + this.token, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    let data = null;
    try { data = await res.json(); } catch {}
    if (!res.ok || data?.errorCode) throw new SfuError(data?.errorCode || 'http_' + res.status, res.status);
    return data || {};
  }

  async session() {
    const d = await this.req('POST', '/sessions/new');
    if (!d.sessionId) throw new SfuError('no_session');
    return d.sessionId;
  }

  /** Publishes the offer's mid as track; resolves with the SFU's answer SDP. */
  async publish(sid, sdp, mid, track) {
    const d = await this.req('POST', '/sessions/' + sid + '/tracks/new', { sessionDescription: { type: 'offer', sdp }, tracks: [{ location: 'local', mid, trackName: track }] });
    const t = d.tracks?.[0];
    if (!t || t.errorCode || d.sessionDescription?.type !== 'answer') throw new SfuError(t?.errorCode || 'no_answer');
    return d.sessionDescription.sdp;
  }

  /** Pulls each { sessionId, trackName } into sid: { offer (SDP or null), tracks: [{ sessionId, trackName, mid, errorCode? }] }. */
  async pull(sid, list) {
    const d = await this.req('POST', '/sessions/' + sid + '/tracks/new', { tracks: list.map((t) => ({ location: 'remote', sessionId: t.sessionId, trackName: t.trackName })) });
    const offer = d.requiresImmediateRenegotiation && d.sessionDescription?.type === 'offer' ? d.sessionDescription.sdp : null;
    return { offer, tracks: d.tracks || [] };
  }

  renegotiate(sid, sdp) {
    return this.req('PUT', '/sessions/' + sid + '/renegotiate', { sessionDescription: { type: 'answer', sdp } });
  }

  /** Stops forwarding these mids into sid without a new offer. */
  close(sid, mids) {
    return this.req('PUT', '/sessions/' + sid + '/tracks/close', { tracks: mids.map((mid) => ({ mid })), force: true });
  }
}

const sdpOk = (s) => typeof s === 'string' && s.length > 10 && s.length <= SFU.sdpMax;

export class SfuLinks {
  /**
   * send(ep, msg) reaches the tab behind ep; group(ep) lists the endpoints on ep's call (ep included), and tag(ep) the
   * caller's id its peers see. The owner calls close(ep) when a tab leaves its call, then touch() for every endpoint
   * left on a call whose members changed. keep(ep) is called whenever ep's session or pulls change, so the owner can
   * store snap(ep) and reopen it with open(owner, snap) after the object wakes from hibernation.
   */
  constructor(env, { send, group, tag, keep = () => {}, api = new SfuApi(env), pulls = SFU.pulls, answerMs = SFU.answer, retryMs = SFU.retry }) {
    Object.assign(this, { send, group, tag, keep, api, pulls, answerMs, retryMs });
    this.q = Date.now() % 1e6;
  }

  open(owner, snap = null) {
    const ep = { owner, n: -1, sid: '', up: false, pulls: new Map(), waits: new Map(), busy: null, dirty: false, closed: false, pubAt: 0, tries: 0, timer: 0 };
    if (snap && typeof snap.sid === 'string') {
      Object.assign(ep, { n: snap.n | 0, sid: snap.sid, up: !!snap.up });
      for (const [from, mid, tag] of snap.pulls || []) ep.pulls.set(from, { mid, tag });
    }
    return ep;
  }

  /** What keep() stores: the attempt, session, whether it connected and its pulls. */
  snap(ep) {
    return { n: ep.n, sid: ep.sid, up: ep.up, pulls: [...ep.pulls].map(([from, p]) => [from, p.mid, p.tag]) };
  }

  /** A tab's message, ['sfu', ...] without the 'sfu'. */
  message(ep, m) {
    if (!ep || ep.closed || !Array.isArray(m)) return;
    const [op, a, b, c] = m;
    if (op === 'pub' && Number.isInteger(a) && sdpOk(b) && typeof c === 'string' && c.length <= 8) return this.publish(ep, a, b, c);
    if (op === 'up' && a === ep.n && ep.sid && !ep.up) {
      ep.up = true;
      this.keep(ep);
      for (const o of this.group(ep)) this.touch(o);
      return;
    }
    if (op === 'ans' && Number.isInteger(a)) ep.waits.get(a)?.(sdpOk(b) ? b : null);
  }

  /** A new session for the tab, publishing its offer; the old session's pulls are dropped (the tab closes it). */
  async publish(ep, n, sdp, mid) {
    const now = Date.now();
    if (n <= ep.n || now - ep.pubAt < PUB_GAP) return;
    ep.pubAt = now;
    const was = !!ep.sid;
    this.forget(ep);
    ep.n = n;
    if (was) for (const o of this.group(ep)) if (o !== ep) this.touch(o);
    try {
      const sid = await this.api.session();
      const answer = await this.api.publish(sid, sdp, mid, SFU.track);
      if (ep.closed || ep.n !== n) return;
      ep.sid = sid;
      this.keep(ep);
      this.send(ep, { t: 'sfu', n, a: answer });
    } catch (err) {
      console.error('sfu publish', err.code || err);
      if (!ep.closed && ep.n === n) this.send(ep, { t: 'sfu', n, err: 1 });
    }
  }

  forget(ep) {
    ep.sid = '';
    ep.up = false;
    ep.pulls.clear();
    ep.tries = 0;
    clearTimeout(ep.timer);
    for (const w of ep.waits.values()) w(null);
    ep.waits.clear();
    if (!ep.closed) this.keep(ep);
  }

  /** The tab left its call: nothing more is done for it (the tab closes its session). Its owner touches the peers. */
  close(ep) {
    if (!ep || ep.closed) return;
    ep.closed = true;
    this.forget(ep);
  }

  /** Tells the tab to start over with a new session, and its peers to drop it. */
  reset(ep) {
    if (ep.closed) return;
    this.forget(ep);
    this.send(ep, { t: 'sfu', reset: 1 });
    for (const o of this.group(ep)) if (o !== ep) this.touch(o);
  }

  /** Brings ep's pulls up to date, after whatever it is doing now. Resolves when ep is idle. */
  touch(ep) {
    if (!ep || ep.closed) return Promise.resolve();
    ep.dirty = true;
    ep.busy ??= (async () => {
      try {
        while (ep.dirty && !ep.closed) {
          ep.dirty = false;
          await this.step(ep);
        }
      } finally {
        ep.busy = null;
      }
    })();
    return ep.busy;
  }

  want(ep) {
    const out = new Map();
    for (const o of this.group(ep)) {
      if (o === ep || o.closed || !o.up || !o.sid || out.size >= this.pulls) continue;
      out.set(o.sid, this.tag(o));
    }
    return out;
  }

  async step(ep) {
    if (!ep.up || !ep.sid) return;
    const sid = ep.sid, want = this.want(ep);
    const same = () => !ep.closed && ep.sid === sid;
    try {
      const gone = [...ep.pulls].filter(([from]) => !want.has(from));
      if (gone.length) {
        const mids = gone.map(([, p]) => p.mid);
        for (const [from] of gone) ep.pulls.delete(from);
        this.keep(ep);
        this.send(ep, { t: 'sfu', x: mids });
        await this.api.close(sid, mids);
        if (!same()) return;
      }
      const add = [...want.keys()].filter((from) => !ep.pulls.has(from));
      if (!add.length) return;
      const r = await this.api.pull(sid, add.map((from) => ({ sessionId: from, trackName: SFU.track })));
      if (!same()) return;
      const ok = r.tracks.filter((t) => !t.errorCode && t.mid != null && want.has(t.sessionId));
      if (r.offer) {
        const q = ++this.q;
        const m = Object.fromEntries(ok.map((t) => [t.mid, want.get(t.sessionId)]));
        const answer = await new Promise((resolve) => {
          const timer = setTimeout(() => resolve(null), this.answerMs);
          ep.waits.set(q, (v) => { clearTimeout(timer); ep.waits.delete(q); resolve(v); });
          this.send(ep, { t: 'sfu', q, o: r.offer, m });
        });
        if (!same()) return;
        if (!answer || !(await this.api.renegotiate(sid, answer).then(() => true, () => false))) return same() && this.reset(ep);
        if (!same()) return;
      }
      for (const t of ok) ep.pulls.set(t.sessionId, { mid: t.mid, tag: want.get(t.sessionId) });
      if (ok.length) this.keep(ep);
      if (ok.length < add.length) this.later(ep);
      else ep.tries = 0;
    } catch (err) {
      console.error('sfu step', err.code || err);
      if (same()) this.later(ep);
    }
  }

  /** Tries ep again soon; after RETRIES failures in a row the tab starts a new session. */
  later(ep) {
    if (++ep.tries > RETRIES) return this.reset(ep);
    clearTimeout(ep.timer);
    ep.timer = setTimeout(() => this.touch(ep), this.retryMs * ep.tries);
  }
}
