// A call on Cloudflare Realtime SFU (server/sfu.js): one RTCPeerConnection per call, which publishes the call line of
// net/voice.js once and receives the callers the server pulls into it. The tab never names whom it hears; the server
// sends an offer listing which caller each new mid carries, and the tab answers it. A connection lost for LOST ms, or
// one that fails, is replaced by a new session (attempt n), and the server pulls everyone in again. Its state, like
// net/rtcwatch.js, is 'new', 'live' or 'lost'.
import { watchPeer } from './rtcwatch.js';
import { iceServers, sfuMode } from './ice.js';

const GATHER = 1500;
const CONNECT = 10000;
const LOST = 6000;
const BACKOFF = [1000, 2000, 4000, 8000, 15000];

/** Whether this tab's calls use the SFU: when the server says every call does (unless ?voice=mesh), or only on ?voice=sfu. */
export async function wantSfu() {
  const mode = await sfuMode();
  const ask = new URLSearchParams(location.search).get('voice');
  return mode === 2 ? ask !== 'mesh' : mode === 1 && ask === 'sfu';
}

/** Turns on Opus DTX in an SFU answer, so a quiet or muted line sends almost nothing. */
export function dtx(sdp) {
  const pt = /a=rtpmap:(\d+) opus\/48000/i.exec(sdp)?.[1];
  if (!pt) return sdp;
  return sdp.replace(new RegExp('(a=fmtp:' + pt + ' [^\r\n]*)', 'g'), (line) => (/usedtx=/.test(line) ? line : line + ';usedtx=1'));
}

function gathered(pc) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      pc.removeEventListener('icegatheringstatechange', check);
      resolve();
    };
    const check = () => { if (pc.iceGatheringState === 'complete') done(); };
    const timer = setTimeout(done, GATHER);
    pc.addEventListener('icegatheringstatechange', check);
  });
}

export class SfuLine {
  /**
   * o: { post(...m) (a message to the server, after 'sfu'), voice (net/voice.js), kind ('party' or 'call', for
   * telemetry), hear(mid, tag, stream), gone(mid, tag), changed() }.
   */
  constructor(o) {
    this.o = o;
    this.n = -1;
    this.pc = null;
    this.watch = null;
    this.tags = new Map();
    this.queue = Promise.resolve();
    this.closed = false;
    this.tries = 0;
    this.timer = 0;
    this.lost = 0;
    this.was = false;
    this.start();
  }

  /** 'live', 'lost' (reconnecting, also on a new session after it was live) or 'new'. */
  get state() {
    const s = this.watch?.state || 'new';
    return s !== 'live' && this.was ? 'lost' : s;
  }

  /** Starts a new session, dropping the old one and everything it received. */
  async start() {
    if (this.closed) return;
    const n = ++this.n;
    this.teardown();
    const servers = await iceServers();
    const line = this.o.voice.line;
    if (this.closed || n !== this.n) return;
    if (!line) return this.retry(n);
    const pc = (this.pc = new RTCPeerConnection({ iceServers: servers, bundlePolicy: 'max-bundle' }));
    const tx = pc.addTransceiver(line, { direction: 'sendonly', streams: [this.o.voice.lineStream] });
    pc.ontrack = ({ transceiver, track }) => {
      const tag = this.tags.get(transceiver.mid);
      if (tag != null) this.o.hear(transceiver.mid, tag, new MediaStream([track]));
    };
    this.watch = watchPeer(pc, (s) => this.change(s), { kind: this.o.kind, lead: false, beat: true });
    pc.addEventListener('connectionstatechange', () => {
      if (pc !== this.pc) return;
      if (pc.connectionState === 'connected' && !this.up) {
        this.up = this.was = true;
        this.tries = 0;
        clearTimeout(this.timer);
        this.o.post('up', n);
      } else if (pc.connectionState === 'failed') this.retry(n);
    });
    try {
      await pc.setLocalDescription(await pc.createOffer());
      await gathered(pc);
      if (pc !== this.pc) return;
      this.o.post('pub', n, pc.localDescription.sdp, tx.mid);
    } catch {
      return this.retry(n);
    }
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { if (!this.up) this.retry(n); }, CONNECT);
    this.o.changed();
  }

  change(s) {
    clearTimeout(this.lost);
    if (s === 'lost') {
      const n = this.n;
      this.lost = setTimeout(() => { if (this.n === n && this.state === 'lost') this.start(); }, LOST);
    }
    this.o.changed();
  }

  /** Tries attempt n again after a backoff. */
  retry(n) {
    if (this.closed || n !== this.n) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.start(), BACKOFF[Math.min(this.tries++, BACKOFF.length - 1)]);
    this.o.changed();
  }

  /** A message from the server (server/sfu.js). */
  message(m) {
    if (this.closed || !m) return;
    if (m.reset) return this.start();
    if (Number.isInteger(m.n)) {
      if (m.n !== this.n || !this.pc) return;
      if (m.err || typeof m.a !== 'string') return this.retry(m.n);
      const pc = this.pc;
      this.queue = this.queue.then(() => pc.setRemoteDescription({ type: 'answer', sdp: dtx(m.a) })).catch(() => this.retry(m.n));
      return;
    }
    if (Array.isArray(m.x)) {
      for (const mid of m.x) {
        const tag = this.tags.get(mid);
        this.tags.delete(mid);
        if (tag != null) this.o.gone(mid, tag);
      }
      return this.o.changed();
    }
    if (typeof m.o === 'string' && Number.isInteger(m.q)) {
      const pc = this.pc, n = this.n;
      this.queue = this.queue.then(async () => {
        if (pc !== this.pc) return;
        for (const [mid, tag] of Object.entries(m.m || {})) this.tags.set(mid, tag);
        await pc.setRemoteDescription({ type: 'offer', sdp: m.o });
        await pc.setLocalDescription(await pc.createAnswer());
        if (pc === this.pc) this.o.post('ans', m.q, pc.localDescription.sdp);
      }).catch(() => { if (pc === this.pc) this.retry(n); });
    }
  }

  teardown() {
    clearTimeout(this.timer);
    clearTimeout(this.lost);
    this.up = false;
    this.watch?.stop();
    this.watch = null;
    this.pc?.close();
    this.pc = null;
    for (const [mid, tag] of this.tags) this.o.gone(mid, tag);
    this.tags.clear();
    this.queue = Promise.resolve();
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.teardown();
  }
}
