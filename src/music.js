const ROOT = 146.83;
const HARMONY = {
  day: { beat: 0.8, scale: [0, 2, 4, 7, 9], chords: [[0, 4, 7, 11, 14], [-3, 4, 7, 12, 14], [-7, 0, 4, 9, 14], [-5, 2, 7, 11, 14]] },
  night: { beat: 1.1, scale: [0, 3, 5, 7, 10], chords: [[0, 3, 7, 10, 14], [-4, 3, 7, 12, 14], [-7, 0, 3, 8, 12], [-5, 2, 5, 10, 14]] },
};
const STYLES = {
  campus: { pad: { oct: 0, wave: 'triangle', gain: 0.075, cut: 900, attack: 2.5 }, melody: 0.32, bright: 2200 },
  interior: { pad: { oct: 0, wave: 'triangle', gain: 0.06, cut: 700, attack: 3 }, melody: 0.18, bright: 1600 },
  forest: { pad: { oct: 1, wave: 'sine', gain: 0.045, cut: 1400, attack: 4, open: true }, drone: true, bell: 0.14, wood: 0.07 },
  beach: { pad: { oct: 0, wave: 'sine', gain: 0.1, cut: 800, attack: 4.5, wide: true }, melody: 0.08, bright: 1800 },
  plaza: { pad: { oct: 1, wave: 'triangle', gain: 0.055, cut: 1300, attack: 1.5 }, pulse: true, melody: 0.12, bright: 2600 },
};
const MAX_VOICES = 40;
const FADE = 6;
const SETTLE = 4;

const hz = (semi) => ROOT * 2 ** (semi / 12);

export class Music {
  constructor(ctx, out) {
    this.ctx = ctx;
    this.voices = 0;
    this.layers = [];
    this.zone = null;
    this.pending = null;
    this.pendingSince = 0;
    this.night = false;
    this.n = 0;
    this.at = 0;
    this.melody = 7;
    this.bus = ctx.createGain();
    this.bus.gain.value = 3;
    this.duck = ctx.createGain();
    this.muffle = ctx.createBiquadFilter();
    this.muffle.type = 'lowpass';
    this.muffle.frequency.value = 5000;
    this.muffle.Q.value = 0.5;
    const reverb = ctx.createConvolver();
    reverb.buffer = this.impulse(2.8);
    const wet = ctx.createGain();
    wet.gain.value = 0.45;
    this.bus.connect(this.muffle).connect(this.duck).connect(out);
    this.muffle.connect(reverb).connect(wet).connect(this.duck);
  }

  impulse(seconds) {
    const ctx = this.ctx, len = Math.floor(ctx.sampleRate * seconds), buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        lp += (Math.random() * 2 - 1 - lp) * 0.25;
        d[i] = lp * Math.pow(1 - i / len, 3) * 0.6;
      }
    }
    return buf;
  }

  update(t, s) {
    const day = s.day ?? 1;
    if (this.night ? day > 0.35 : day < 0.2) this.night = !this.night;
    const zone = s.zone || 'campus';
    if (zone !== this.zone) {
      if (zone !== this.pending) {
        this.pending = zone;
        this.pendingSince = t;
      }
      if (this.zone == null || t - this.pendingSince >= SETTLE) this.switchTo(zone, t);
    } else this.pending = null;
    this.muffle.frequency.setTargetAtTime(zone === 'interior' ? 700 : this.night ? 3000 : 5000, t, 1.5);
    this.duck.gain.setTargetAtTime(s.tension ? 0.3 : zone === 'interior' ? 0.6 : 1, t, s.tension ? 0.6 : 2);
    if (this.at < t) {
      this.at = t + 0.1;
      this.n = Math.ceil(this.n / 8) * 8;
    }
    const H = this.night ? HARMONY.night : HARMONY.day;
    while (this.at < t + 1.2) {
      for (const layer of this.layers) if (!layer.done) this.beat(layer, this.at, H);
      this.n++;
      this.at += H.beat;
    }
    this.layers = this.layers.filter((l) => !l.done || t < l.until);
  }

  switchTo(zone, t) {
    for (const l of this.layers) {
      if (l.done) continue;
      l.gain.gain.cancelScheduledValues(t);
      l.gain.gain.setValueAtTime(l.gain.gain.value, t);
      l.gain.gain.linearRampToValueAtTime(0, t + FADE);
      l.done = true;
      l.until = t + FADE + 8;
    }
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(1, t + (this.zone == null ? SETTLE : FADE));
    gain.connect(this.bus);
    this.layers.push({ style: STYLES[zone] || STYLES.campus, gain, done: false, until: 0, padUntil: 0 });
    this.zone = zone;
    this.pending = null;
  }

  beat(layer, at, H) {
    const S = layer.style, chord = H.chords[Math.floor(this.n / 8) % H.chords.length], bar = this.n % 8, dur = H.beat * 8;
    if (bar === 0 || at > layer.padUntil) {
      this.pad(at, dur - bar * H.beat, chord, S.pad, layer.gain);
      layer.padUntil = at + dur - bar * H.beat - 0.05;
    }
    if (S.drone && bar === 0 && this.n % 16 === 0) this.drone(at, dur * 2, layer.gain);
    const dark = this.night ? 0.6 : 1;
    if (S.melody && Math.random() < S.melody * (this.night ? 0.7 : 1)) {
      this.melody = Math.max(0, Math.min(9, this.melody + [-2, -1, -1, 1, 1, 2, 0][Math.floor(Math.random() * 7)]));
      const deg = H.scale[this.melody % 5] + 12 * Math.floor(this.melody / 5) + 12;
      this.pluck(at + (Math.random() < 0.2 ? H.beat / 2 : 0), hz(deg), 0.05, 1.8, S.bright * dark, layer.gain);
    }
    if (S.pulse) {
      const tones = chord.slice(1, 5);
      for (let h = 0; h < 2; h++) {
        if (Math.random() < 0.15) continue;
        const k = (bar * 2 + h) % tones.length;
        this.pluck(at + (h * H.beat) / 2, hz(tones[k] + 12), h ? 0.03 : 0.045, 0.5, 1700 * dark, layer.gain, h ? 0.25 : -0.25);
      }
    }
    if (S.bell && Math.random() < S.bell) this.bell(at + Math.random() * H.beat * 0.5, hz(H.scale[Math.floor(Math.random() * 5)] + 24), layer.gain);
    if (S.wood && Math.random() < S.wood) {
      const f = hz(H.scale[Math.floor(Math.random() * 5)] + 12);
      this.wood(at + H.beat / 2, f, layer.gain);
      if (Math.random() < 0.5) this.wood(at + H.beat * 0.75, f * 1.5, layer.gain);
    }
  }

  voice(o, end) {
    this.voices++;
    o.onended = () => { this.voices--; };
    o.stop(end);
  }

  pad(at, dur, chord, P, dest) {
    const ctx = this.ctx, release = 3, end = at + dur + release;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = P.cut * (this.night ? 0.7 : 1);
    f.Q.value = 0.3;
    f.connect(dest);
    const notes = P.open ? [chord[0], chord[0] + 7, chord[2] + 12] : chord.slice(0, 4);
    for (const semi of notes) {
      for (const det of P.wide ? [-0.8, 0.8] : [0]) {
        if (this.voices > MAX_VOICES) return;
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = P.wave;
        o.frequency.value = hz(semi + 12 * P.oct);
        o.detune.value = det ? det * 7 : (Math.random() - 0.5) * 8;
        const v = P.gain / notes.length / (P.wide ? 1.4 : 1);
        g.gain.setValueAtTime(0, at);
        g.gain.linearRampToValueAtTime(v, at + Math.min(P.attack, dur * 0.6));
        g.gain.setValueAtTime(v, at + dur);
        g.gain.linearRampToValueAtTime(0, end);
        let node = g;
        if (det) {
          const p = ctx.createStereoPanner();
          p.pan.value = det;
          node = g.connect(p);
        }
        o.connect(g);
        node.connect(f);
        o.start(at);
        this.voice(o, end + 0.05);
      }
    }
  }

  drone(at, dur, dest) {
    const ctx = this.ctx;
    for (const [semi, v] of [[-12, 0.03], [-5, 0.018]]) {
      if (this.voices > MAX_VOICES) return;
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = hz(semi);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(v, at + 5);
      g.gain.setValueAtTime(v, at + dur);
      g.gain.linearRampToValueAtTime(0, at + dur + 5);
      o.connect(g).connect(dest);
      o.start(at);
      this.voice(o, at + dur + 5.1);
    }
  }

  pluck(at, freq, v, decay, bright, dest, pan = (Math.random() - 0.5) * 0.6) {
    if (this.voices > MAX_VOICES - 6) return;
    const ctx = this.ctx, f = ctx.createBiquadFilter(), g = ctx.createGain(), p = ctx.createStereoPanner();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(bright, at);
    f.frequency.exponentialRampToValueAtTime(Math.max(200, bright * 0.25), at + decay);
    p.pan.value = pan;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(v, at + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, at + decay);
    f.connect(g).connect(p).connect(dest);
    for (const [type, mult, amp] of [['triangle', 1, 1], ['sine', 2, 0.25]]) {
      const o = ctx.createOscillator(), a = ctx.createGain();
      o.type = type;
      o.frequency.value = freq * mult;
      a.gain.value = amp;
      o.connect(a).connect(f);
      o.start(at);
      this.voice(o, at + decay + 0.05);
    }
  }

  bell(at, freq, dest) {
    if (this.voices > MAX_VOICES - 4) return;
    const ctx = this.ctx, o = ctx.createOscillator(), m = ctx.createOscillator(), mg = ctx.createGain(), g = ctx.createGain(), p = ctx.createStereoPanner();
    o.frequency.value = freq;
    m.frequency.value = freq * 3.5;
    mg.gain.setValueAtTime(freq * 0.8, at);
    mg.gain.exponentialRampToValueAtTime(1, at + 2.5);
    p.pan.value = (Math.random() - 0.5) * 1.2;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(0.022, at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 4);
    m.connect(mg).connect(o.frequency);
    o.connect(g).connect(p).connect(dest);
    o.start(at);
    m.start(at);
    this.voice(o, at + 4.05);
    this.voice(m, at + 4.05);
  }

  wood(at, freq, dest) {
    if (this.voices > MAX_VOICES - 2) return;
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner();
    o.type = 'sine';
    o.frequency.setValueAtTime(freq * 1.15, at);
    o.frequency.exponentialRampToValueAtTime(freq, at + 0.03);
    p.pan.value = (Math.random() - 0.5) * 1.4;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(0.03, at + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
    o.connect(g).connect(p).connect(dest);
    o.start(at);
    this.voice(o, at + 0.25);
  }
}
