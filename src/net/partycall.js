// The party call: a voice mesh between the members who joined it (PARTY.max is small, so each tab keeps one
// RTCPeerConnection per other caller; no media server). The region (server/party.js) holds the seats, one tab per
// account, and relays the offers, answers and ICE candidates only between seated tabs of one party. Audio is peer to
// peer with ICE servers from /api/rt/ice (TURN when configured). Your side is the call line of net/voice.js, a mic
// track separate from proximity, so players nearby hear nothing unless you press the proximity key; members' voices
// play without position at the voice volume, and a member who is also near you is muted on the proximity path so you
// don't hear them twice.
//
// With the calls' SFU on (net/sfu.js), a seat taken with ['call', 1, 1] uses one SFU session instead of the mesh: the
// region pulls every other SFU seat's line into it, and each caller it receives is a link without its own pc.
import { watchPeer } from './rtcwatch.js';
import { iceServers } from './ice.js';
import { SfuLine, wantSfu } from './sfu.js';

const LEVEL_EVERY = 100;
const TALK_LEVEL = 0.02;
const TALK_HOLD = 400;

export class PartyCall {
  /** ctx: { party, voice, sound, settings, toast, busy: () => bool (a friend call), changed } */
  constructor(ctx) {
    this.ctx = ctx;
    this.want = false;
    this.muted = false;
    this.held = false;
    this.links = new Map();
    this.sfu = false;
    this.line = null;
    const { party } = ctx;
    party.listen('change', () => this.sync());
    party.listen('sig', (from, s) => this.signal(from, s));
    party.listen('sfu', (m) => this.sfuMessage(m));
    party.listen('up', () => {
      if (!this.want) return;
      party.op('call', 1, this.sfu ? 1 : 0);
      this.line?.start();
    });
    ctx.voice.quiet = (id) => this.hears(id);
    addEventListener('pagehide', () => this.leave());
    setInterval(() => this.update(), LEVEL_EVERY);
  }

  /** Whether this tab holds a seat in the party call. */
  get on() {
    const { party } = this.ctx;
    return !!party.you && [...party.call.values()].includes(party.you);
  }

  get count() {
    return this.ctx.party.call.size;
  }

  async join() {
    const { party, voice, toast } = this.ctx;
    if (!party.id || this.on) return;
    if (this.ctx.busy()) return toast('End your call first', 1600);
    if (!(await voice.ready())) return;
    this.sfu = await wantSfu();
    if (!party.id || this.on) return;
    this.want = true;
    this.muted = false;
    party.op('call', 1, this.sfu ? 1 : 0);
  }

  leave() {
    if (!this.want && !this.on) return;
    this.want = false;
    this.ctx.party.op('call', 0);
    this.teardown();
  }

  mute(on = !this.muted) {
    this.muted = on;
    if (this.on) this.ctx.voice.hold(!on, 'Party');
    this.ctx.changed();
  }

  /** Whether a proximity peer (by net id) is someone you already hear on the party call. */
  hears(id) {
    if (!this.on) return false;
    const { party } = this.ctx;
    for (const l of this.links.values()) if (l.play && party.peerOf(l.code)?.id === id) return true;
    return false;
  }

  /** A caller's connection, by friend code: 'live', 'lost' (reconnecting), 'new' (connecting) or null when not on the call. */
  linkState(code) {
    if (!this.on) return null;
    for (const l of this.links.values()) if (l.code === code) return l.watch?.state || 'new';
    if (this.line && this.ctx.party.call.has(code)) return this.line.state === 'live' ? 'new' : this.line.state;
    return null;
  }

  /** Talking, by friend code: a caller whose audio is above TALK_LEVEL, or you while your mic is open on the call. */
  talking(code) {
    if (!this.on) return false;
    if (code === this.ctx.party.me) return !this.muted && this.ctx.voice.onCall;
    for (const l of this.links.values()) if (l.code === code) return performance.now() - l.loud < TALK_HOLD;
    return false;
  }

  /** Matches the peer connections to the seats the region lists, and leaves when this tab lost its seat. */
  sync() {
    const { party, voice } = this.ctx;
    if (this.want && !party.id && party.ready) this.want = false;
    if (!this.on) {
      if (this.links.size || this.held) this.teardown();
      return this.ctx.changed();
    }
    this.want = true;
    this.held = true;
    voice.hold(!this.muted, 'Party');
    if (party.sfuSeats.has(party.me)) {
      for (const [tid, l] of [...this.links]) if (!l.sfu) this.drop(tid);
      this.line ||= new SfuLine({
        kind: 'party',
        voice,
        post: (...m) => party.op('sfu', ...m),
        hear: (mid, code, stream) => this.sfuHear(mid, code, stream),
        gone: (mid) => this.drop('m' + mid),
        changed: () => this.ctx.changed(),
      });
      return this.ctx.changed();
    }
    this.closeLine();
    const seats = new Map([...party.call].filter(([code, tid]) => tid !== party.you && !party.sfuSeats.has(code)).map(([code, tid]) => [tid, code]));
    for (const tid of [...this.links.keys()]) if (!seats.has(tid)) this.drop(tid);
    for (const [tid, code] of seats) if (!this.links.has(tid)) this.link(tid, code);
    this.ctx.changed();
  }

  /** A caller the region pulled into this tab's SFU session, on its own mid. */
  sfuHear(mid, code, stream) {
    const tid = 'm' + mid;
    this.drop(tid);
    const l = { tid, code, pc: null, play: null, loud: 0, watch: this.line, sfu: true };
    this.links.set(tid, l);
    this.hear(l, stream);
    this.ctx.changed();
  }

  sfuMessage(m) {
    if (!this.line) return;
    if (m.reset && this.want) this.ctx.party.op('call', 1, 1);
    this.line.message(m);
  }

  closeLine() {
    const line = this.line;
    this.line = null;
    line?.close();
  }

  teardown() {
    this.closeLine();
    for (const tid of [...this.links.keys()]) this.drop(tid);
    if (this.held) this.ctx.voice.hold(false);
    this.held = false;
  }

  async link(tid, code) {
    const l = { tid, code, pc: null, making: false, ignore: false, play: null, loud: 0, watch: null };
    this.links.set(tid, l);
    const servers = await iceServers();
    if (this.links.get(tid) !== l) return;
    const pc = (l.pc = new RTCPeerConnection({ iceServers: servers }));
    const { party, voice } = this.ctx;
    pc.onicecandidate = ({ candidate }) => { if (candidate) party.op('sig', tid, { c: candidate.toJSON() }); };
    pc.onnegotiationneeded = async () => {
      try {
        l.making = true;
        await pc.setLocalDescription();
        party.op('sig', tid, { d: pc.localDescription });
      } catch {} finally {
        l.making = false;
      }
    };
    pc.ontrack = ({ track, streams }) => this.hear(l, streams[0] || new MediaStream([track]));
    l.watch = watchPeer(pc, () => this.ctx.changed(), { kind: 'party', beat: true });
    if (voice.line) pc.addTrack(voice.line, voice.lineStream);
    for (const s of l.early ?? []) await this.signal(tid, s);
  }

  async signal(tid, s) {
    const l = this.links.get(tid);
    if (!l || !s || typeof s !== 'object') return;
    if (!l.pc) return void (l.early ||= []).push(s);
    const { pc } = l;
    try {
      if (s.d) {
        const collision = s.d.type === 'offer' && (l.making || pc.signalingState !== 'stable');
        l.ignore = this.ctx.party.you > tid && collision;
        if (l.ignore) return;
        await pc.setRemoteDescription(s.d);
        if (s.d.type === 'offer') {
          await pc.setLocalDescription();
          this.ctx.party.op('sig', tid, { d: pc.localDescription });
        }
      } else if (s.c) await pc.addIceCandidate(s.c).catch((e) => { if (!l.ignore) throw e; });
    } catch {}
  }

  hear(l, stream) {
    const ac = this.ctx.sound.ctx;
    this.unplay(l);
    const el = new Audio();
    el.srcObject = stream;
    el.muted = !!ac;
    el.play().catch(() => {});
    l.play = { el, src: null, gain: null, meter: null, buf: null };
    if (!ac) return;
    const p = l.play;
    p.src = ac.createMediaStreamSource(stream);
    p.gain = ac.createGain();
    p.meter = ac.createAnalyser();
    p.meter.fftSize = 512;
    p.buf = new Float32Array(p.meter.fftSize);
    p.src.connect(p.meter);
    p.src.connect(p.gain).connect(this.ctx.sound.master);
    this.volume();
  }

  unplay(l) {
    const p = l.play;
    if (!p) return;
    p.src?.disconnect();
    p.gain?.disconnect();
    p.el.srcObject = null;
    l.play = null;
  }

  drop(tid) {
    const l = this.links.get(tid);
    if (!l) return;
    this.links.delete(tid);
    this.unplay(l);
    if (l.sfu) return;
    l.watch?.stop();
    l.pc?.close();
  }

  volume() {
    const ac = this.ctx.sound.ctx, { settings } = this.ctx;
    const v = settings.voiceMute ? 0 : (settings.voice / 100) ** 2;
    for (const l of this.links.values()) l.play?.gain?.gain.setTargetAtTime(v, ac.currentTime, 0.05);
  }

  /** Reads each caller's level for the talking dots. */
  update() {
    const now = performance.now();
    if (!this.links.size) return;
    for (const l of this.links.values()) {
      const p = l.play;
      if (!p?.meter) continue;
      p.meter.getFloatTimeDomainData(p.buf);
      let sum = 0;
      for (const v of p.buf) sum += v * v;
      if (Math.sqrt(sum / p.buf.length) > TALK_LEVEL) l.loud = now;
    }
  }
}
