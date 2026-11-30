const STEPS = {
  pave: { f: 950, spread: 300, q: 1.2, gain: 0.2, decay: 0.085 },
  indoor: { f: 1250, spread: 200, q: 1.5, gain: 0.13, decay: 0.06, echo: true },
  grass: { f: 480, spread: 120, q: 0.8, gain: 0.13, decay: 0.14 },
  dirt: { f: 700, spread: 260, q: 1, gain: 0.15, decay: 0.1, grit: true },
  sand: { f: 1700, spread: 400, q: 0.5, gain: 0.07, decay: 0.17 },
  water: { f: 1100, spread: 500, q: 0.6, gain: 0.1, decay: 0.2, splash: true },
};
const TYRES = {
  pave: { rumble: 0.05, hiss: 0.008, f: 2600 },
  indoor: { rumble: 0.04, hiss: 0.006, f: 2600 },
  grass: { rumble: 0.03, hiss: 0.02, f: 1100 },
  dirt: { rumble: 0.055, hiss: 0.022, f: 1600, grit: true },
  sand: { rumble: 0.02, hiss: 0.03, f: 900 },
  water: { rumble: 0.02, hiss: 0.04, f: 1300, splash: true },
};

const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Vancouver', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' });

function liveHour() {
  const parts = Object.fromEntries(fmt.formatToParts(new Date()).map((p) => [p.type, p.value]));
  return Number(parts.hour) + Number(parts.minute) / 60;
}

export class Soundscape {
  constructor() {
    this.ctx = null;
    this.stepClock = 0;
    this.chirpClock = 3;
    this.lastHour = null;
    this.enabled = true;
  }

  start() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    this.master.gain.value = this.enabled ? 0.8 : 0;
    this.master.connect(ctx.destination);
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
    const loop = (buffer, filterType, freq, q) => {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = filterType;
      f.frequency.value = freq;
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(f).connect(g).connect(this.master);
      src.start();
      g.filter = f;
      return g;
    };
    this.wind = loop(brown, 'lowpass', 500, 0.7);
    this.rain = ctx.createGain();
    this.rain.gain.value = 0;
    const rainHp = ctx.createBiquadFilter();
    rainHp.type = 'highpass';
    rainHp.frequency.value = 350;
    const rainLp = ctx.createBiquadFilter();
    rainLp.type = 'lowpass';
    rainLp.frequency.value = 2800;
    rainLp.Q.value = 0.5;
    rainHp.connect(rainLp).connect(this.rain).connect(this.master);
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
    this.splash = loop(white, 'bandpass', 1500, 0.4);
    this.churn = loop(brown, 'lowpass', 420, 0.6);
    this.rumble = loop(brown, 'lowpass', 260, 0.7);
    this.hiss = loop(white, 'bandpass', 2600, 0.6);
    this.gritClock = 0;
  }

  setEnabled(on) {
    this.enabled = on;
    if (this.master) this.master.gain.setTargetAtTime(on ? 0.8 : 0, this.ctx.currentTime, 0.1);
  }

  step(kind, volume = 1) {
    const S = STEPS[kind] || STEPS[kind === true ? 'grass' : 'pave'];
    const ctx = this.ctx, t = ctx.currentTime;
    const burst = (at, gain, freq) => {
      const src = ctx.createBufferSource();
      src.buffer = this.white;
      src.playbackRate.value = 0.6 + Math.random() * 0.3;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = freq;
      f.Q.value = S.q;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(gain, at + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, at + S.decay);
      src.connect(f).connect(g).connect(this.master);
      src.start(at, Math.random() * 1.5, S.decay + 0.05);
      return f;
    };
    const f = burst(t, S.gain * volume, S.f + Math.random() * S.spread);
    if (S.echo) burst(t + 0.07, S.gain * volume * 0.3, S.f);
    if (S.grit) for (let i = 0; i < 3; i++) burst(t + 0.01 + Math.random() * 0.06, S.gain * volume * 0.25, 2400 + Math.random() * 1500);
    if (S.splash) {
      f.frequency.setValueAtTime(S.f * 2.2, t);
      f.frequency.exponentialRampToValueAtTime(S.f * 0.5, t + S.decay);
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.setValueAtTime(380 + Math.random() * 160, t + 0.02);
      o.frequency.exponentialRampToValueAtTime(160, t + 0.1);
      g.gain.setValueAtTime(0, t + 0.02);
      g.gain.linearRampToValueAtTime(0.035 * volume, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      o.connect(g).connect(this.master);
      o.start(t + 0.02);
      o.stop(t + 0.14);
    }
  }

  land(volume, kind) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const ctx = this.ctx, t = ctx.currentTime;
    this.step(kind, 0.6 + volume);
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    g.gain.setValueAtTime(0.16 * volume, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.18);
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
    src.connect(f).connect(g).connect(this.out(Math.random() * 1.6 - 0.8));
    src.start(t, Math.random() * 1.5, 0.1);
  }

  bell(when, volume) {
    const ctx = this.ctx;
    for (const [ratio, amp, decay] of [[1, 1, 4.5], [2, 0.5, 3], [2.4, 0.35, 2.4], [3, 0.25, 2], [4.2, 0.15, 1.4], [0.5, 0.3, 5]]) {
      const o = ctx.createOscillator();
      o.frequency.value = 196 * ratio;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(volume * amp * 0.22, when + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, when + decay);
      o.connect(g).connect(this.master);
      o.start(when);
      o.stop(when + decay + 0.1);
    }
  }

  chirp() {
    const ctx = this.ctx, t = ctx.currentTime;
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
      o.connect(g).connect(this.master);
      o.start(s);
      o.stop(s + 0.1);
    }
  }

  out(pan) {
    const node = this.ctx.createStereoPanner();
    node.pan.value = pan;
    node.connect(this.master);
    return node;
  }

  splat(volume = 1, pan = 0) {
    if (!this.ctx || this.ctx.state !== 'running') return;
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
    if (!this.ctx || this.ctx.state !== 'running') return;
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
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random() * 1.5, 0.08);
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.06);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.35, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    o.connect(og).connect(this.master);
    o.start(t);
    o.stop(t + 0.1);
  }

  pickup() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const ctx = this.ctx, t = ctx.currentTime;
    [660, 880, 1320].forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t + i * 0.06);
      g.gain.exponentialRampToValueAtTime(0.16, t + i * 0.06 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.06 + 0.22);
      o.connect(g).connect(this.master);
      o.start(t + i * 0.06);
      o.stop(t + i * 0.06 + 0.25);
    });
  }

  tick() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = 1900;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.07);
  }

  update(dt, s) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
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
    const near = s.fountainDist == null ? 0 : Math.max(0, 1 - s.fountainDist / 70) ** 2;
    this.splash.gain.setTargetAtTime(near * (0.11 + 0.025 * Math.sin(t * 1.7) + 0.015 * Math.sin(t * 4.3)), t, 0.3);
    this.churn.gain.setTargetAtTime(near * 0.12, t, 0.5);
    if (s.walking) {
      this.stepClock -= dt;
      if (this.stepClock <= 0) {
        this.stepClock = Math.max(0.27, 0.72 / s.speed);
        this.step(s.surface || (s.soft ? 'grass' : 'pave'));
      }
    } else {
      this.stepClock = 0.2;
    }
    const roll = Math.min(1, (s.tyre || 0) / 14), T = TYRES[s.surface] || TYRES.pave;
    this.rumble.gain.setTargetAtTime(roll * T.rumble, t, 0.15);
    this.hiss.gain.setTargetAtTime(roll * T.hiss, t, 0.15);
    this.hiss.filter.frequency.setTargetAtTime(T.f, t, 0.2);
    this.gritClock -= dt;
    if (roll > 0.05 && (T.grit || T.splash) && this.gritClock <= 0) {
      this.gritClock = (T.splash ? 0.16 : 0.05) + Math.random() * 0.12 / roll;
      this.step(s.surface, T.splash ? 0.5 + roll * 0.4 : 0.25 * roll);
    }
    if (s.day > 0.6 && !rain) {
      this.chirpClock -= dt;
      if (this.chirpClock <= 0) {
        this.chirpClock = 2 + Math.random() * 7;
        this.chirp();
      }
    }
    const hour = s.hour == null ? liveHour() : s.hour;
    if (this.lastHour != null && Math.floor(hour) !== Math.floor(this.lastHour) && s.clockDist < 700) {
      const strikes = Math.floor(hour) % 12 || 12;
      const vol = Math.max(0.15, 1 - s.clockDist / 700);
      for (let i = 0; i < strikes; i++) this.bell(t + 0.2 + i * 2.2, vol);
    }
    this.lastHour = hour;
  }
}
