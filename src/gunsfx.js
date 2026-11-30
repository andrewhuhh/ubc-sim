const ok = (s) => s?.ctx && s.ctx.state === 'running' && s.white && s.sfx && (s.live ? s.live() : true);

export class GunSfx {
  constructor(sound) {
    this.s = sound;
    this.hitAt = 0;
    this.whine = null;
  }

  dest(pan = 0, far = 0) {
    const s = this.s;
    const out = s.out(pan);
    if (far <= 0.02) return out;
    const lp = s.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 600 + 9000 * (1 - far) ** 2;
    lp.connect(out);
    return lp;
  }

  noise(out, t, { type = 'bandpass', f = 1500, f1 = 0, q = 0.8, gain = 0.3, dur = 0.07, rate = 1 }) {
    const ctx = this.s.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.s.white;
    src.playbackRate.value = rate;
    const flt = ctx.createBiquadFilter();
    flt.type = type;
    flt.frequency.setValueAtTime(f, t);
    if (f1) flt.frequency.exponentialRampToValueAtTime(f1, t + dur);
    flt.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(flt).connect(g).connect(out);
    src.start(t, Math.random() * 1.5, dur + 0.02);
  }

  tone(out, t, { type = 'sine', f = 120, f1 = 0, gain = 0.3, dur = 0.08 }) {
    const ctx = this.s.ctx;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.8);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  shot(id, { volume = 1, pan = 0, far = 0, charge = 1, local = true } = {}) {
    if (!ok(this.s)) return;
    const t = this.s.ctx.currentTime, out = this.dest(pan, far), v = volume;
    const j = 0.92 + Math.random() * 0.16;
    if (id === 'pistol') {
      this.noise(out, t, { f: 2300 * j, q: 1.2, gain: 0.26 * v, dur: 0.045 });
      this.tone(out, t, { type: 'triangle', f: 190 * j, f1: 70, gain: 0.22 * v, dur: 0.05 });
      this.tone(out, t, { type: 'square', f: 3400, gain: 0.02 * v, dur: 0.012 });
    } else if (id === 'scatter') {
      this.noise(out, t, { type: 'lowpass', f: 1300 * j, f1: 300, gain: 0.4 * v, dur: 0.16, rate: 0.7 });
      this.tone(out, t, { f: 95 * j, f1: 34, gain: 0.42 * v, dur: 0.16 });
      if (local) {
        this.noise(out, t + 0.24, { f: 2600, q: 2, gain: 0.11 * v, dur: 0.03 });
        this.noise(out, t + 0.37, { f: 1900, q: 2, gain: 0.13 * v, dur: 0.035 });
      }
    } else if (id === 'club') {
      this.noise(out, t, { type: 'highpass', f: 1800 * j, gain: 0.34 * v, dur: 0.03 });
      this.tone(out, t, { type: 'square', f: 140 * j, f1: 45, gain: 0.24 * v, dur: 0.09 });
      this.noise(out, t + 0.005, { type: 'lowpass', f: 2600, f1: 220, gain: 0.32 * v, dur: 0.28, rate: 0.8 });
      this.noise(out, t + 0.11, { type: 'lowpass', f: 900, f1: 160, gain: 0.08 * v, dur: 0.5, rate: 0.6 });
    } else if (id === 'bow') {
      this.tone(out, t, { type: 'triangle', f: 118 * j, f1: 92, gain: 0.3 * v * (0.5 + 0.5 * charge), dur: 0.16 });
      this.tone(out, t, { f: 236 * j, f1: 180, gain: 0.08 * v, dur: 0.1 });
      this.noise(out, t + 0.02, { f: 900, f1: 2600, q: 0.7, gain: 0.1 * v * charge, dur: 0.22 });
    } else if (id === 'longshot') {
      const c = 0.6 + 0.4 * charge;
      this.noise(out, t, { type: 'highpass', f: 2500, gain: 0.2 * v * c, dur: 0.05 });
      this.tone(out, t, { f: 150 * j, f1: 40, gain: 0.4 * v * c, dur: 0.12 });
      this.noise(out, t + 0.01, { f: 4000, f1: 700, q: 1.5, gain: 0.15 * v * c, dur: 0.15 });
    } else {
      this.noise(out, t, { f: 1500 * j, q: 0.9, gain: 0.3 * v, dur: 0.07 });
      this.tone(out, t, { f: 125 * j, f1: 45, gain: 0.32 * v, dur: 0.08 });
      this.noise(out, t, { type: 'highpass', f: 5000, gain: 0.05 * v, dur: 0.025 });
    }
  }

  hit(out = false) {
    if (!ok(this.s)) return;
    const now = this.s.ctx.currentTime;
    if (!out && now - this.hitAt < 0.06) return;
    this.hitAt = now;
    const dst = this.dest(0, 0);
    if (out) {
      [880, 1320, 1760].forEach((f, i) => this.tone(dst, now + i * 0.06, { type: 'triangle', f, gain: 0.1, dur: 0.16 }));
      return;
    }
    this.tone(dst, now, { type: 'triangle', f: 1750, gain: 0.085, dur: 0.05 });
    this.tone(dst, now + 0.035, { f: 1180, gain: 0.06, dur: 0.07 });
  }

  dry() {
    if (!ok(this.s)) return;
    this.tone(this.dest(), this.s.ctx.currentTime, { type: 'square', f: 2400, gain: 0.03, dur: 0.015 });
  }

  reload(done) {
    if (!ok(this.s)) return;
    const t = this.s.ctx.currentTime, out = this.dest();
    this.noise(out, t, { f: done ? 2400 : 1600, q: 2, gain: 0.08, dur: 0.03 });
    if (done) this.noise(out, t + 0.07, { f: 1800, q: 2, gain: 0.09, dur: 0.035 });
  }

  swap() {
    if (!ok(this.s)) return;
    const t = this.s.ctx.currentTime, out = this.dest();
    this.noise(out, t, { f: 2200, q: 1.5, gain: 0.06, dur: 0.025 });
    this.noise(out, t + 0.09, { f: 1500, q: 1.5, gain: 0.07, dur: 0.03 });
  }

  charge(level) {
    const s = this.s;
    if (!ok(s) || level <= 0) {
      if (this.whine) {
        const w = this.whine;
        this.whine = null;
        try {
          w.g.gain.setTargetAtTime(0, w.ctx.currentTime, 0.02);
          w.o.stop(w.ctx.currentTime + 0.1);
        } catch {}
      }
      return;
    }
    const t = s.ctx.currentTime;
    if (!this.whine) {
      const o = s.ctx.createOscillator(), g = s.ctx.createGain();
      o.type = 'sine';
      g.gain.value = 0;
      o.connect(g).connect(s.sfx);
      o.start(t);
      this.whine = { o, g, ctx: s.ctx };
    }
    this.whine.o.frequency.setTargetAtTime(260 + 620 * level, t, 0.03);
    this.whine.g.gain.setTargetAtTime(0.012 + 0.018 * level, t, 0.05);
  }
}
