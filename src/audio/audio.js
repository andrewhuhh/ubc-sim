import { Music } from './music.js';
import { lastChimeAt, CHIME_GAP_MS } from '../core/gametime.js';
import { now } from '../core/realtime.js';

const MASTER = 0.8;
const INTRO_MUSIC = 0.35;
const ENV_FADE = 1.5;
const CAP = { bell: 0.12, fountain: 0.07, wave: 0.05, horn: 0.035 };

const STEPS = {
  pave: { lp: 850, body: 95, gain: 0.022, decay: 0.07 },
  indoor: { lp: 1000, body: 105, gain: 0.018, decay: 0.06, echo: 0.22 },
  grass: { lp: 480, body: 80, gain: 0.016, decay: 0.1, swish: 0.003 },
  dirt: { lp: 650, body: 85, gain: 0.02, decay: 0.08, grit: 0.002 },
  sand: { lp: 400, body: 70, gain: 0.015, decay: 0.13, swish: 0.002 },
  wetsand: { lp: 560, body: 60, gain: 0.017, decay: 0.08, splash: 0.004 },
  water: { lp: 700, body: 0, gain: 0.012, decay: 0.16, splash: 0.012 },
};
const TYRES = {
  pave: { hum: 1, surf: 0, f: 0 },
  indoor: { hum: 0.8, surf: 0, f: 0 },
  grass: { hum: 0.7, surf: 0.012, f: 1100, swish: true },
  dirt: { hum: 0.9, surf: 0.006, f: 900, crunch: 0.012 },
  sand: { hum: 0.5, surf: 0.012, f: 700 },
  wetsand: { hum: 0.6, surf: 0.01, f: 900, splash: 0.006 },
  water: { hum: 0.4, surf: 0.016, f: 800, splash: 0.02 },
};

export class Soundscape {
  constructor() {
    this.ctx = null;
    this.stepClock = 0;
    this.chirpClock = 3;
    this.lastHour = null;
    this.enabled = true;
    this.musicLevel = 0.4;
    this.sfxLevel = 1;
    this.volume = 0.7;
    this.envLevel = 0.7;
    this.inWorld = false;
    this.cap = CAP;
    this.listener = null;
    this.foot = 1;
    this.gaitStep = null;
    this.tickAt = 0;
    this.chainClock = 2;
    this.grainClock = 0;
    this.strokeClock = 0;
    this.started = false;
  }

  /** Starts the sound on a user gesture: builds the graph if `prepare` hasn't, then resumes the context. */
  start() {
    this.started = true;
    this.prepare();
    if (this.ctx && this.ctx.state !== 'running' && !document.hidden) this.ctx.resume();
  }

  /**
   * Builds the context and the whole graph, suspended until `start`. Called behind the loading screen: the context,
   * the noise buffers and the music's reverb cost about 100-150 ms, a freeze on the first key or click of play. The
   * context is suspended at once, since a browser that allows autoplay starts it running, which would render the whole
   * graph (the reverb and the noise loops) on the CPU during loading.
   */
  prepare() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    if (!this.started) ctx.suspend();
    this.master = ctx.createGain();
    this.master.gain.value = this.masterGain();
    this.master.connect(ctx.destination);
    this.env = ctx.createGain();
    this.env.gain.value = this.envGain();
    this.env.connect(this.master);
    this.sfx = ctx.createGain();
    this.sfx.gain.value = this.sfxLevel ** 2;
    this.sfx.connect(this.master);
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = this.musicGain();
    this.musicBus.connect(this.master);
    this.music = new Music(ctx, this.musicBus);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) ctx.suspend();
      else if (this.started) ctx.resume();
    });
    const len = ctx.sampleRate * 2;
    const white = ctx.createBuffer(1, len, ctx.sampleRate);
    const brown = ctx.createBuffer(1, len, ctx.sampleRate);
    const pink = ctx.createBuffer(1, len * 2, ctx.sampleRate);
    const w = white.getChannelData(0), b = brown.getChannelData(0), pk = pink.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      w[i] = Math.random() * 2 - 1;
      last = (last + 0.02 * w[i]) / 1.02;
      b[i] = last * 3.5;
    }
    let p0 = 0, p1 = 0, p2 = 0;
    for (let i = 0; i < pk.length; i++) {
      const n = Math.random() * 2 - 1;
      p0 = 0.99765 * p0 + n * 0.099046;
      p1 = 0.963 * p1 + n * 0.2965164;
      p2 = 0.57 * p2 + n * 1.0526913;
      pk[i] = (p0 + p1 + p2 + n * 0.1848) * 0.2;
    }
    this.white = white;
    this.pink = pink;
    this.brown = brown;
    const loop = (buffer, filterType, freq, q, out = this.sfx) => {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = filterType;
      f.frequency.value = freq;
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(f).connect(g).connect(out);
      src.start(0, Math.random() * buffer.duration);
      g.filter = f;
      return g;
    };
    this.wind = loop(brown, 'lowpass', 500, 0.7, this.env);
    this.rain = ctx.createGain();
    this.rain.gain.value = 0;
    const rainHp = ctx.createBiquadFilter();
    rainHp.type = 'highpass';
    rainHp.frequency.value = 350;
    const rainLp = ctx.createBiquadFilter();
    rainLp.type = 'lowpass';
    rainLp.frequency.value = 2800;
    rainLp.Q.value = 0.5;
    rainHp.connect(rainLp).connect(this.rain).connect(this.env);
    for (const [pan, offset] of [[-0.75, 0], [0.75, 1.9]]) {
      const src = ctx.createBufferSource();
      src.buffer = pink;
      src.loop = true;
      const panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      src.connect(panner).connect(rainHp);
      src.start(0, offset);
    }
    this.dropClock = 0;
    this.fountainPan = ctx.createStereoPanner();
    this.fountainPan.connect(this.env);
    this.splash = loop(white, 'bandpass', 1500, 0.4, this.fountainPan);
    this.churn = loop(brown, 'lowpass', 420, 0.6, this.fountainPan);
    this.tread = ctx.createGain();
    this.tread.connect(this.sfx);
    const lfo = ctx.createOscillator(), depth = ctx.createGain();
    lfo.frequency.value = 4;
    depth.gain.value = 0.3;
    lfo.connect(depth).connect(this.tread.gain);
    lfo.start();
    this.treadRate = lfo.frequency;
    this.hum = loop(brown, 'lowpass', 160, 0.5, this.tread);
    this.surf = loop(pink, 'bandpass', 900, 0.7);
    this.rush = loop(pink, 'bandpass', 400, 0.5);
    this.slosh = loop(pink, 'bandpass', 600, 0.8);
  }

  live() {
    return this.ctx && this.ctx.state === 'running' && this.enabled;
  }

  masterGain() {
    return this.enabled ? MASTER * this.volume ** 2 : 0;
  }

  envGain() {
    return this.inWorld ? this.envLevel ** 2 : 0;
  }

  musicGain() {
    return this.musicLevel ** 2 * (this.inWorld ? 1 : INTRO_MUSIC);
  }

  setEnabled(on) {
    this.enabled = on;
    if (this.master) this.master.gain.setTargetAtTime(this.masterGain(), this.ctx.currentTime, 0.1);
  }

  /** Levels from 0 to 1: the master volume, music, effects and the environment (weather, water, wildlife, traffic, chimes). */
  setVolumes({ volume = this.volume, music = this.musicLevel, sfx = this.sfxLevel, env = this.envLevel }) {
    Object.assign(this, { volume, musicLevel: music, sfxLevel: sfx, envLevel: env });
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.masterGain(), t, 0.1);
    this.musicBus.gain.setTargetAtTime(this.musicGain(), t, 0.1);
    this.sfx.gain.setTargetAtTime(sfx ** 2, t, 0.1);
    this.env.gain.setTargetAtTime(this.envGain(), t, 0.1);
  }

  /** Off the loading screen and onboarding the environment is silent and the music soft; in the world both fade up. */
  enterWorld(on = true) {
    this.inWorld = on;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.env.gain.setTargetAtTime(this.envGain(), t, on ? ENV_FADE : 0.1);
    this.musicBus.gain.setTargetAtTime(this.musicGain(), t, on ? ENV_FADE : 0.1);
  }

  /** A panned input to the effects bus, or with env to the environment bus. */
  out(pan, env = false) {
    const node = this.ctx.createStereoPanner();
    node.pan.value = pan;
    node.connect(env ? this.env : this.sfx);
    return node;
  }

  panTo(x, z) {
    const L = this.listener;
    if (!L) return 0;
    const e = L.matrixWorld.elements, dx = x - L.position.x, dz = z - L.position.z, d = Math.hypot(dx, dz);
    return d < 1 ? 0 : Math.max(-1, Math.min(1, (dx * e[0] + dz * e[2]) / d / Math.hypot(e[0], e[2]))) * 0.8;
  }

  grain(at, o, out) {
    const ctx = this.ctx, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = o.buffer || this.white;
    src.playbackRate.value = o.rate || 1;
    f.type = o.type || 'bandpass';
    f.frequency.setValueAtTime(o.f, at);
    if (o.sweep) f.frequency.exponentialRampToValueAtTime(o.sweep, at + o.decay);
    f.Q.value = o.q ?? 0.7;
    const attack = o.attack ?? 0.004;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(o.gain, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + o.decay);
    src.connect(f).connect(g).connect(out || this.sfx);
    src.start(at, Math.random() * 1.5, attack + o.decay + 0.05);
  }

  thump(at, freq, gain, decay, out) {
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(freq, at);
    o.frequency.exponentialRampToValueAtTime(freq * 0.6, at + decay);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, at + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, at + decay);
    o.connect(g).connect(out || this.sfx);
    o.start(at);
    o.stop(at + decay + 0.02);
  }

  step(kind, volume = 1) {
    if (!this.live()) return;
    const S = STEPS[kind] || STEPS[kind === true ? 'grass' : 'pave'];
    const t = this.ctx.currentTime + 0.005, v = S.gain * volume * (0.75 + Math.random() * 0.4);
    this.foot = -this.foot;
    const out = this.out(this.foot * 0.12);
    const lp = S.lp * (0.85 + Math.random() * 0.3);
    this.grain(t, { buffer: this.pink, type: 'lowpass', f: lp, q: 0.5, gain: v, attack: 0.008, decay: S.decay, rate: 0.8 + Math.random() * 0.3 }, out);
    if (S.body) this.thump(t, S.body * (0.9 + Math.random() * 0.2), v * 0.7, 0.07, out);
    if (S.echo) this.grain(t + 0.065, { buffer: this.pink, type: 'lowpass', f: lp * 0.8, q: 0.5, gain: v * S.echo, attack: 0.01, decay: S.decay }, out);
    if (S.swish) this.grain(t + 0.01, { buffer: this.pink, f: 1500 + Math.random() * 500, q: 0.6, gain: S.swish * volume, attack: 0.03, decay: 0.12 }, out);
    if (S.grit) for (let i = 0; i < 2; i++) this.grain(t + 0.01 + Math.random() * 0.05, { f: 1800 + Math.random() * 900, q: 1.5, gain: S.grit * volume, decay: 0.02 }, out);
    if (S.splash) {
      this.grain(t, { buffer: this.pink, f: 1800, sweep: 450, q: 0.6, gain: S.splash * volume, attack: 0.012, decay: 0.22 }, out);
      this.thump(t + 0.02, 300 + Math.random() * 120, S.splash * volume * 0.35, 0.1, out);
    }
  }

  land(volume, kind) {
    if (!this.live()) return;
    const t = this.ctx.currentTime;
    this.step(kind, 0.6 + volume);
    this.thump(t, 90, 0.07 * volume, 0.16);
  }

  drop() {
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.white;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 900 + Math.random() * 1400;
    f.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.035 + Math.random() * 0.045, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.05 + Math.random() * 0.04);
    src.connect(f).connect(g).connect(this.out(Math.random() * 1.6 - 0.8, true));
    src.start(t, Math.random() * 1.5, 0.1);
  }

  bell(when, volume, pan = 0) {
    const ctx = this.ctx, out = this.out(pan, true);
    for (const [ratio, amp, decay] of [[1, 1, 4.5], [2, 0.5, 3], [2.4, 0.35, 2.4], [3, 0.25, 2], [4.2, 0.15, 1.4], [0.5, 0.3, 5]]) {
      const o = ctx.createOscillator();
      o.frequency.value = 196 * ratio;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(volume * amp * CAP.bell, when + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, when + decay);
      o.connect(g).connect(out);
      o.start(when);
      o.stop(when + decay + 0.1);
    }
  }

  chirp() {
    const ctx = this.ctx, t = ctx.currentTime, out = this.out(Math.random() * 1.4 - 0.7, true);
    const notes = 2 + Math.floor(Math.random() * 3), base = 2600 + Math.random() * 1800;
    for (let i = 0; i < notes; i++) {
      const s = t + i * (0.09 + Math.random() * 0.05);
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(base, s);
      o.frequency.exponentialRampToValueAtTime(base * (1.2 + Math.random() * 0.4), s + 0.07);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, s);
      g.gain.linearRampToValueAtTime(0.025, s + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, s + 0.08);
      o.connect(g).connect(out);
      o.start(s);
      o.stop(s + 0.1);
    }
  }

  chime(notes) {
    if (!this.live()) return;
    const ctx = this.ctx, t0 = ctx.currentTime;
    notes.forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0 + i * 0.09);
      g.gain.exponentialRampToValueAtTime(0.14, t0 + i * 0.09 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.09 + 0.4);
      o.connect(g).connect(this.sfx);
      o.start(t0 + i * 0.09);
      o.stop(t0 + i * 0.09 + 0.45);
    });
  }

  freewheel(at, rate) {
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = 1900 + Math.random() * 300;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(0.012 / Math.sqrt(Math.max(1, rate / 6)), at + 0.001);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.012);
    o.connect(g).connect(this.sfx);
    o.start(at);
    o.stop(at + 0.02);
  }

  chain(at) {
    for (let i = 0; i < 5; i++) this.grain(at + i * 0.025 + Math.random() * 0.01, { f: 2400 + Math.random() * 800, q: 3, gain: 0.006, attack: 0.001, decay: 0.015 });
    this.thump(at, 180, 0.01, 0.05);
  }

  splat(volume = 1, pan = 0) {
    if (!this.live()) return;
    const ctx = this.ctx, t = ctx.currentTime, out = this.out(pan);
    const src = ctx.createBufferSource();
    src.buffer = this.white;
    src.playbackRate.value = 0.5 + Math.random() * 0.3;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(2600, t);
    f.frequency.exponentialRampToValueAtTime(320, t + 0.12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.45 * volume, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
    src.connect(f).connect(g).connect(out);
    src.start(t, Math.random() * 1.5, 0.2);
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(190, t);
    o.frequency.exponentialRampToValueAtTime(60, t + 0.09);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.28 * volume, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    o.connect(og).connect(out);
    o.start(t);
    o.stop(t + 0.13);
  }

  pop() {
    if (!this.live()) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.white;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1400 + Math.random() * 300;
    f.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.32, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    src.connect(f).connect(g).connect(this.sfx);
    src.start(t, Math.random() * 1.5, 0.08);
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.06);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.35, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    o.connect(og).connect(this.sfx);
    o.start(t);
    o.stop(t + 0.1);
  }

  pickup() {
    if (!this.live()) return;
    const ctx = this.ctx, t = ctx.currentTime;
    [660, 880, 1320].forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t + i * 0.06);
      g.gain.exponentialRampToValueAtTime(0.16, t + i * 0.06 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.06 + 0.22);
      o.connect(g).connect(this.sfx);
      o.start(t + i * 0.06);
      o.stop(t + i * 0.06 + 0.25);
    });
  }

  scribble() {
    if (!this.live()) return;
    const t = this.ctx.currentTime;
    for (let i = 0; i < 7; i++) this.grain(t + i * 0.07 + Math.random() * 0.03, { f: 2600 + Math.random() * 1800, sweep: 1800 + Math.random() * 900, q: 2.2, gain: 0.05, decay: 0.05 + Math.random() * 0.04, attack: 0.01 });
  }

  stamp() {
    if (!this.live()) return;
    const t = this.ctx.currentTime;
    this.thump(t, 130, 0.35, 0.12);
    this.grain(t, { f: 900, q: 0.8, gain: 0.12, decay: 0.08 });
  }

  shutter() {
    if (!this.live()) return;
    const t = this.ctx.currentTime;
    this.grain(t, { f: 3200, q: 1.4, gain: 0.16, decay: 0.025 });
    this.grain(t + 0.07, { f: 2100, q: 1.2, gain: 0.12, decay: 0.04 });
  }

  tick() {
    if (!this.live()) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = 1900;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    o.connect(g).connect(this.sfx);
    o.start(t);
    o.stop(t + 0.07);
  }

  update(dt, s) {
    const chime = lastChimeAt(now());
    const chimed = this.chime != null && chime.at !== this.chime.at && chime.at - this.chime.at >= CHIME_GAP_MS;
    if (this.chime == null || chimed) this.chime = chime;
    if (!this.live()) return;
    const t = this.ctx.currentTime;
    if (s.listener) this.listener = s.listener;
    const rain = s.weather === 'rain' ? 1 : 0;
    const windy = 0.03 + 0.02 * Math.sin(t * 0.13) + (s.weather === 'rain' || s.weather === 'snow' ? 0.04 : 0) + Math.min(0.08, Math.max(0, s.height - 10) * 0.002);
    this.wind.gain.setTargetAtTime(windy, t, 0.5);
    this.rain.gain.setTargetAtTime(rain * (0.08 + 0.012 * Math.sin(t * 0.23) + 0.006 * Math.sin(t * 0.61)), t, 0.8);
    if (rain) {
      this.dropClock -= dt;
      if (this.dropClock <= 0) {
        this.dropClock = 0.06 + Math.random() * 0.3;
        this.drop();
      }
    }
    const fd = s.fountain && s.pos ? Math.hypot(s.pos.x - s.fountain.x, s.pos.z - s.fountain.z) : Infinity;
    const near = Math.max(0, 1 - fd / 70) ** 2;
    this.splash.gain.setTargetAtTime(near * CAP.fountain * (0.92 + 0.2 * Math.sin(t * 1.7) + 0.12 * Math.sin(t * 4.3)), t, 0.3);
    this.churn.gain.setTargetAtTime(near * CAP.fountain, t, 0.5);
    if (near > 0) this.fountainPan.pan.setTargetAtTime(this.panTo(s.fountain.x, s.fountain.z) * Math.min(1, fd / 12), t, 0.15);
    const surface = s.surface || (s.soft ? 'grass' : 'pave');
    if (s.walking) {
      if (s.gait != null) {
        const k = Math.floor((s.gait - Math.PI / 2) / Math.PI);
        if (this.gaitStep != null && k !== this.gaitStep) this.step(surface);
        this.gaitStep = k;
      } else {
        this.stepClock -= dt;
        if (this.stepClock <= 0) {
          this.stepClock = Math.PI / (2.2 + 1.35 * s.speed);
          this.step(surface);
        }
      }
    } else {
      this.gaitStep = null;
      this.stepClock = 0.15;
    }
    this.cycle(dt, t, s, surface);
    this.water(dt, t, s);
    if (s.day > 0.6 && !rain) {
      this.chirpClock -= dt;
      if (this.chirpClock <= 0) {
        this.chirpClock = 2 + Math.random() * 7;
        this.chirp();
      }
    }
    if (chimed && s.clock && s.pos) {
      const d = Math.hypot(s.pos.x - s.clock[0], s.pos.z - s.clock[1]);
      if (d < 700) {
        const strikes = chime.strikes, vol = Math.max(0.15, 1 - d / 700), pan = this.panTo(s.clock[0], s.clock[1]) * Math.min(1, d / 30);
        for (let i = 0; i < strikes; i++) this.bell(t + 0.2 + i * 2.2, vol, pan);
      }
    }
    if (this.musicLevel > 0) this.music.update(t, s);
  }

  /** Water around the legs while wading (s.wade, m/s) and soft strokes while swimming (s.swim, m/s). */
  water(dt, t, s) {
    const wade = s.wade || 0, swim = s.swim || 0;
    this.slosh.gain.setTargetAtTime((0.02 * Math.min(1, wade / 3) + 0.012 * Math.min(1, swim / 2)) * (0.7 + 0.3 * Math.sin(t * 4.1)), t, 0.2);
    this.slosh.filter.frequency.setTargetAtTime(500 + Math.min(4, wade + swim) * 120, t, 0.3);
    if (!s.swimming) {
      this.strokeClock = 0.3;
      return;
    }
    if ((this.strokeClock -= dt) > 0) return;
    const moving = swim > 0.4, v = moving ? Math.min(1, 0.4 + swim / 2.5) : 0.35, at = t + 0.01, out = this.out((this.foot = -this.foot) * 0.15);
    this.strokeClock = moving ? 0.6 + Math.random() * 0.15 : 1.4 + Math.random() * 1.6;
    this.grain(at, { buffer: this.pink, f: 1300, sweep: 480, q: 0.6, gain: 0.016 * v, attack: 0.03, decay: 0.3 }, out);
    this.grain(at + 0.14, { buffer: this.pink, f: 2400, sweep: 1500, q: 0.8, gain: 0.006 * v, attack: 0.01, decay: 0.14 }, out);
  }

  cycle(dt, t, s, surface) {
    const speed = s.tyre || 0, roll = Math.min(1, speed / 14), T = TYRES[surface] || TYRES.pave;
    this.hum.gain.setTargetAtTime(0.05 * T.hum * roll ** 1.3, t, 0.12);
    this.hum.filter.frequency.setTargetAtTime(110 + speed * 22, t, 0.2);
    this.treadRate.setTargetAtTime(Math.max(0.5, speed / 2.1), t, 0.2);
    this.surf.gain.setTargetAtTime(T.surf * roll, t, 0.15);
    if (T.f) this.surf.filter.frequency.setTargetAtTime(T.f * (0.8 + roll * 0.4), t, 0.3);
    const rush = Math.min(1, (s.rush || 0) / 22);
    this.rush.gain.setTargetAtTime(0.03 * rush * rush, t, 0.3);
    this.rush.filter.frequency.setTargetAtTime(250 + rush * 650, t, 0.3);
    if (speed < 0.4) {
      this.tickAt = 0;
      return;
    }
    if (!s.pedal) {
      const rate = Math.max(1.5, Math.min(28, speed * 2.2));
      if (this.tickAt < t) this.tickAt = t + 0.02;
      while (this.tickAt < t + 0.1) {
        this.freewheel(this.tickAt, rate);
        this.tickAt += (1 / rate) * (0.92 + Math.random() * 0.16);
      }
    } else {
      this.tickAt = 0;
      this.chainClock -= dt;
      if (this.chainClock <= 0) {
        this.chainClock = 2.5 + Math.random() * 4;
        this.chain(t + 0.02);
      }
    }
    const grains = T.crunch || T.splash;
    if (grains) {
      this.grainClock -= dt;
      if (this.grainClock <= 0) {
        this.grainClock = (0.08 + Math.random() * 0.2) / Math.max(0.3, roll);
        if (T.crunch) this.grain(t + 0.01, { buffer: this.pink, f: 1200 + Math.random() * 900, q: 1.2, gain: T.crunch * (0.5 + roll), decay: 0.03 });
        else this.grain(t + 0.01, { buffer: this.pink, f: 1600, sweep: 500, q: 0.6, gain: T.splash * (0.5 + roll), attack: 0.01, decay: 0.15 });
      }
    }
  }
}
