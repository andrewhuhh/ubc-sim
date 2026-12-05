// Phone calls between friends. The ring, answer and WebRTC signalling go through the Presence object
// (net/social.js, server/presence.js); audio is peer-to-peer with ICE servers from /api/rt/ice. The friend's voice
// plays without position, like a phone at your ear. Your side is the call line of net/voice.js: a clone of the mic
// track that only this call carries, so players near you hear nothing unless you press the proximity key.
//
// Signals (['c', code, signal] on the presence socket): { t: 'ring', id } calls, { t: 'ok' | 'no' | 'busy' | 'end', id }
// answers or hangs up, { t: 'sdp', id, d } and { t: 'ice', id, c } carry WebRTC, and the server adds { t: 'taken', id }
// for the callee's other tabs once one of them answers, and { t: 'end', id: '*' } to end any call with a player it muted.
//
// With the calls' SFU on (net/sfu.js), the ring and the ok carry sfu: 1 when that side wants it; when both do, the call
// runs on one SfuLine per side instead of a pc, and Presence pulls each side's line into the other's session. The call
// is live while this side is connected and hears the friend.
import { watchPeer } from './rtcwatch.js';
import { iceServers } from './ice.js';
import { SfuLine, wantSfu } from './sfu.js';

const RING_FOR = 30000;
const DROP_AFTER = 20000;
const rid = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, '0')).join('');

export class Calls {
  /** ctx: { social, voice, sound, settings, toast, notify, changed, engaged?: () => bool (on the party call) } */
  constructor(ctx) {
    this.ctx = ctx;
    this.call = null;
    this.tone = null;
    this.queue = Promise.resolve();
    ctx.social.listen('signal', (code, s) => { this.queue = this.queue.then(() => this.signal(code, s)).catch(() => {}); });
    ctx.social.listen('sfu', (id, m) => { if (this.call?.id === id) this.call.line?.message(m); });
    ctx.social.listen('friends', () => { if (this.call && !ctx.social.isFriend(this.call.code)) this.end('', true); });
    addEventListener('pagehide', () => this.hangUp());
  }

  get busy() {
    return !!this.call;
  }

  name(code) {
    return this.ctx.social.name(code) || 'Friend';
  }

  tell(t, extra = {}) {
    if (this.call) this.ctx.social.signal(this.call.code, { t, id: this.call.id, ...extra });
  }

  set(phase) {
    if (!this.call) return;
    this.call.phase = phase;
    if (phase === 'live' && !this.call.since) this.call.since = Date.now();
    this.ring(phase === 'ringing' ? this.call.dir : null);
    this.ctx.changed();
  }

  /** Calls a friend. */
  async start(code) {
    if (this.call || this.ctx.engaged?.()) return this.ctx.toast('Already on a call', 1400);
    if (!this.ctx.social.online.has(code)) return this.ctx.toast(this.name(code) + ' is offline', 1600);
    if (!(await this.ctx.voice.ready())) return;
    const sfu = await wantSfu();
    if (this.call) return;
    this.call = { code, id: rid(), dir: 'out', phase: 'ringing', since: 0, muted: false, pc: null, play: null, timer: 0, sfu };
    if (!this.ctx.social.signal(code, { t: 'ring', id: this.call.id, ...(sfu ? { sfu: 1 } : {}) })) return this.end("Can't call right now");
    this.call.timer = setTimeout(() => { this.tell('end'); this.end('No answer'); }, RING_FOR);
    this.set('ringing');
  }

  async accept() {
    const c = this.call;
    if (!c || c.dir !== 'in' || c.phase !== 'ringing') return;
    clearTimeout(c.timer);
    this.set('connecting');
    if (!(await this.ctx.voice.ready())) {
      this.tell('no');
      return this.end('');
    }
    c.sfu = c.sfu && (await wantSfu());
    if (this.call !== c) return;
    this.tell('ok', c.sfu ? { sfu: 1 } : {});
    await this.connect(c);
  }

  decline() {
    if (this.call?.dir !== 'in' || this.call.phase !== 'ringing') return;
    this.tell('no');
    this.end('');
  }

  hangUp() {
    if (!this.call) return;
    this.tell(this.call.dir === 'in' && this.call.phase === 'ringing' ? 'no' : 'end');
    this.end('Call ended');
  }

  mute(on = !this.call?.muted) {
    if (!this.call) return;
    this.call.muted = on;
    this.ctx.voice.hold(!on, 'Call');
    this.ctx.changed();
  }

  /** Sets up the call's peer connection once; the caller then sends the offer. */
  connect(c) {
    c.ready ??= c.sfu ? this.sfuLink(c) : this.link(c);
    return c.ready;
  }

  /** The call on the SFU: live while connected and hearing the friend, else Reconnecting… and dropped after DROP_AFTER. */
  async sfuLink(c) {
    const { voice, social } = this.ctx;
    voice.hold(!c.muted, 'Call');
    let was = false;
    const fail = () => {
      if (this.call !== c) return;
      this.tell('end');
      this.end(c.since ? 'Call dropped' : 'Call failed');
    };
    const update = () => {
      if (this.call !== c) return;
      const live = c.line?.state === 'live' && !!c.play;
      if (live === was) return;
      was = live;
      clearTimeout(c.drop);
      if (live) return this.set('live');
      this.set('reconnecting');
      c.drop = setTimeout(fail, DROP_AFTER);
    };
    c.drop = setTimeout(fail, DROP_AFTER);
    const line = (c.line = new SfuLine({
      kind: 'call',
      voice,
      post: (...m) => social.sfu(c.id, ...m),
      hear: (mid, code, stream) => {
        this.unhear(c);
        this.hear(stream);
        update();
      },
      gone: () => {
        this.unhear(c);
        update();
      },
      changed: update,
    }));
    c.watch = { stop: () => line.close() };
  }

  async link(c) {
    const pc = new RTCPeerConnection({ iceServers: await iceServers() });
    if (this.call !== c) return pc.close();
    c.pc = pc;
    const { lineStream, line } = this.ctx.voice;
    if (line) pc.addTrack(line, lineStream);
    this.ctx.voice.hold(!c.muted, 'Call');
    pc.onicecandidate = ({ candidate }) => { if (candidate) this.tell('ice', { c: candidate.toJSON() }); };
    pc.ontrack = ({ track, streams }) => this.hear(streams[0] || new MediaStream([track]));
    pc.onnegotiationneeded = async () => {
      if (this.call !== c || c.phase !== 'reconnecting' || c.dir !== 'out') return;
      try {
        await pc.setLocalDescription();
        this.tell('sdp', { d: pc.localDescription });
      } catch {}
    };
    c.watch = watchPeer(pc, (s) => {
      if (this.call !== c) return;
      clearTimeout(c.drop);
      if (s === 'live') return this.set('live');
      if (!c.since) {
        this.tell('end');
        return this.end('Call failed');
      }
      this.set('reconnecting');
      c.drop = setTimeout(() => {
        if (this.call !== c) return;
        this.tell('end');
        this.end('Call dropped');
      }, DROP_AFTER);
    }, { kind: 'call', lead: c.dir === 'out', beat: true });
    if (c.dir === 'out') {
      await pc.setLocalDescription();
      this.tell('sdp', { d: pc.localDescription });
    }
  }

  async signal(code, s) {
    const c = this.call;
    if (s.t === 'ring') {
      if (!this.ctx.social.isFriend(code)) return;
      if (c || this.ctx.engaged?.()) return this.ctx.social.signal(code, { t: 'busy', id: s.id });
      this.call = { code, id: String(s.id).slice(0, 32), dir: 'in', phase: 'ringing', since: 0, muted: false, pc: null, play: null, timer: 0, sfu: s.sfu === 1 };
      this.call.timer = setTimeout(() => this.end('Missed call from ' + this.name(code)), RING_FOR);
      this.ctx.notify(this.name(code) + ' is calling');
      return this.set('ringing');
    }
    if (!c || c.code !== code || (c.id !== s.id && !(s.t === 'end' && s.id === '*'))) return;
    if (s.t === 'ok' && c.dir === 'out' && c.phase === 'ringing') {
      clearTimeout(c.timer);
      c.sfu = c.sfu && s.sfu === 1;
      this.set('connecting');
      await this.connect(c);
    } else if (s.t === 'no' || s.t === 'busy') {
      if (c.dir === 'out') this.end(s.t === 'busy' ? this.name(code) + ' is busy' : 'Declined');
    } else if (s.t === 'taken') {
      if (c.dir === 'in' && c.phase === 'ringing') this.end('');
    } else if (s.t === 'end') {
      this.end(c.phase === 'ringing' && c.dir === 'in' ? 'Missed call from ' + this.name(code) : 'Call ended');
    } else if (s.t === 'sdp' && s.d) {
      try {
        await this.connect(c);
        if (!c.pc) return;
        await c.pc.setRemoteDescription(s.d);
        if (s.d.type === 'offer') {
          await c.pc.setLocalDescription();
          this.tell('sdp', { d: c.pc.localDescription });
        }
      } catch {
        this.tell('end');
        this.end('Call failed');
      }
    } else if (s.t === 'ice' && s.c) {
      await this.connect(c);
      await c.pc?.addIceCandidate(s.c).catch(() => {});
    }
  }

  hear(stream) {
    const c = this.call, ac = this.ctx.sound.ctx;
    if (!c) return;
    const el = new Audio();
    el.srcObject = stream;
    el.muted = !!ac;
    el.play().catch(() => {});
    c.play = { el, src: null, gain: null };
    if (!ac) return;
    c.play.src = ac.createMediaStreamSource(stream);
    c.play.gain = ac.createGain();
    c.play.src.connect(c.play.gain).connect(this.ctx.sound.master);
    this.volume();
  }

  unhear(c) {
    if (!c.play) return;
    c.play.src?.disconnect();
    c.play.gain?.disconnect();
    c.play.el.srcObject = null;
    c.play = null;
  }

  volume() {
    const p = this.call?.play, ac = this.ctx.sound.ctx;
    if (p?.gain) p.gain.gain.setTargetAtTime((this.ctx.settings.voice / 100) ** 2, ac.currentTime, 0.05);
  }

  end(text) {
    const c = this.call;
    if (!c) return;
    this.call = null;
    clearTimeout(c.timer);
    clearTimeout(c.drop);
    this.ring(null);
    c.watch?.stop();
    c.pc?.close();
    this.unhear(c);
    this.ctx.voice.hold(false);
    if (text) this.ctx.toast(text, 1800);
    this.ctx.changed();
  }

  /** A ringtone for an incoming call, a quieter ringback while calling out, or silence. */
  ring(kind) {
    clearInterval(this.tone);
    this.tone = null;
    const ac = this.ctx.sound.ctx;
    if (!kind || !ac) return;
    const beep = () => {
      const t = ac.currentTime;
      const tones = kind === 'in' ? [[880, 0], [660, 0.18], [880, 0.5], [660, 0.68]] : [[440, 0]];
      for (const [f, at] of tones) {
        const o = ac.createOscillator(), g = ac.createGain();
        o.frequency.value = f;
        g.gain.setValueAtTime(0, t + at);
        g.gain.linearRampToValueAtTime(kind === 'in' ? 0.12 : 0.05, t + at + 0.02);
        g.gain.linearRampToValueAtTime(0, t + at + (kind === 'in' ? 0.16 : 0.9));
        o.connect(g).connect(this.ctx.sound.master);
        o.start(t + at);
        o.stop(t + at + 1);
      }
    };
    beep();
    this.tone = setInterval(beep, kind === 'in' ? 2000 : 3000);
  }
}
