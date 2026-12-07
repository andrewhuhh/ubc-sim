import * as THREE from 'three';
import { QUALITY } from '../core/quality.js';
import { SKY, SKY_LOOK } from '../core/skydata.js';
import { skyEventsAt, skyStarting } from '../core/gametime.js';
import { now as serverNow } from '../core/realtime.js';
import { blend } from './weathermix.js';
import { WATER } from './water.js';

// The look of the rare sky events (core/gametime.js skyEventsAt): the aurora and shooting stars in the sky dome
// (render/sky.js), bioluminescent water (render/water.js uBio) and a thunderstorm's lightning with its thunder. Every
// shooting star and flash is drawn from the server clock, so players see the same ones. Nothing is built after the
// constructor and prepareSound(): the dome and water programs carry the effects from boot and only uniforms change, and
// the constructor rolls yesterday's to tomorrow's schedule, so play never pays for a day's first roll.

const M = SKY_LOOK.meteors, L = SKY_LOOK.lightning;
/** How much of the night sky each weather lets through, and how calm the sea is for the glow. */
const CLEAR = { clear: 1, cloudy: 0.12 };
const CALM = { clear: 1, cloudy: 1, fog: 0.8 };
const BIO_EASE = 4;

const rnd = (a, b) => {
  let h = Math.imul(a ^ 0x2545f491, 0x9e3779b1) ^ Math.imul(b + 0x7f4a7c15, 0x85ebca77);
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
};
const edge = (ms, w) => {
  const k = Math.max(0, Math.min(1, (ms - w.start) / SKY.fade, (w.end - ms) / SKY.fade));
  return k * k * (3 - 2 * k);
};
/** Lightning's envelope t s after a strike: a leader and two return strokes, each a quick flare. */
const strike = (t, a) => (t < 0 || t > 0.7 ? 0 : Math.exp(-t / 0.045) * 0.7 + (t > 0.09 ? Math.exp(-(t - 0.09) / 0.05) * a : 0) + (t > 0.23 ? Math.exp(-(t - 0.23) / 0.08) * 0.6 * a : 0));

export class SkyEvents {
  /**
   * `sky` is the Sky (render/sky.js: its dome uniforms and hemisphere light), `sound` the Soundscape, whose context
   * prepareSound() builds the thunder on. Off entirely under ?lean / the lean memory floor; on Low half the
   * shooting stars fly, the aurora skips its fine rays and the glowing sea its sparks.
   */
  constructor({ sky, sound = null }) {
    this.sky = sky;
    this.sound = sound;
    this.on = !QUALITY.lean;
    this.time = 0;
    this.look = { meteors: 0, aurora: 0, bioglow: 0 };
    this.flash = 0;
    this.heard = -1;
    this.stats = { meteors: 0, flash: 0 };
    this.radiant = new THREE.Vector3(...M.radiant).normalize();
    this.a = new THREE.Vector3();
    this.t = new THREE.Vector3();
    this.h = new THREE.Vector3();
    const at = serverNow();
    if (this.on) skyStarting(at - SKY.slot, at + SKY.slot);
  }

  /** Builds the thunder clap on the Soundscape's context, behind the loading screen; after this only new one-shot sources play it. */
  prepareSound() {
    const ctx = this.sound?.ctx;
    if (!this.on || !ctx || this.thunder) return;
    const rate = ctx.sampleRate, n = Math.floor(rate * 5), buf = ctx.createBuffer(1, n, rate), d = buf.getChannelData(0);
    let brown = 0, swell = 1, peak = 0;
    for (let i = 0; i < n; i++) {
      const t = i / rate, white = Math.random() * 2 - 1;
      brown = (brown + 0.02 * white) / 1.02;
      if (i % 2048 === 0) swell = 0.55 + Math.random() * 0.9;
      const v = brown * 3.5 * Math.exp(-t / 1.6) * swell * Math.min(1, t / 0.03) + white * Math.exp(-t / 0.07) * 0.35;
      d[i] = v;
      peak = Math.max(peak, Math.abs(v));
    }
    for (let i = 0; i < n; i++) d[i] /= peak || 1;
    this.thunder = buf;
  }

  /** The strike in lightning slot `k` (ms on the server clock), or null; on Low the same strikes. */
  bolt(k) {
    return rnd(k, 11) < L.p ? { at: k * L.slot + rnd(k, 12) * L.slot * 0.8, a: 0.5 + rnd(k, 13) * 0.8, far: rnd(k, 14), az: rnd(k, 15) * Math.PI * 2 } : null;
  }

  /** Thunder for a strike `far` (0 near to 1 far) away, after its delay, quieter and duller the further off. */
  rumble(far, ms) {
    const ctx = this.sound?.ctx, s = this.sound;
    if (!ctx || !this.thunder || ctx.state !== 'running') return;
    const delay = L.thunder[0] + far * (L.thunder[1] - L.thunder[0]) - ms / 1000;
    if (delay < -0.5) return;
    const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
    src.buffer = this.thunder;
    src.playbackRate.value = 0.85 + (1 - far) * 0.3;
    filter.type = 'lowpass';
    filter.frequency.value = 1400 - far * 1100;
    gain.gain.value = 0.9 - far * 0.6;
    src.connect(filter).connect(gain).connect(s.env);
    src.start(ctx.currentTime + Math.max(0, delay));
  }

  /**
   * Once a frame after the sky: `now` the server clock (ms), `day` the daylight (Sky.update's lit.day), `weather` the
   * weather mix, `storm` whether the weather is a thunderstorm.
   */
  update(dt, { now, day, weather, storm = false }) {
    if (!this.on) return;
    this.time += dt;
    const U = this.sky.uniforms, low = QUALITY.level === 0, dark = 1 - day, look = this.look;
    let meteors = 0, aurora = 0, bioglow = 0;
    for (const w of skyEventsAt(now)) {
      const k = edge(now, w), clear = w.forced ? 1 : blend(weather, CLEAR, 0), calm = w.forced ? 1 : blend(weather, CALM, 0);
      if (w.id === 'meteors') meteors = Math.max(meteors, k * clear);
      else if (w.id === 'aurora') aurora = Math.max(aurora, k * clear);
      else if (w.id === 'bioglow') bioglow = Math.max(bioglow, k * calm);
    }
    look.meteors = meteors * dark;
    look.aurora = aurora * dark;
    look.bioglow += (bioglow * dark - look.bioglow) * Math.min(1, dt / BIO_EASE);
    U.auroraVis.value = look.aurora;
    U.auroraTime.value = this.time % 10000;
    U.auroraFine.value = WATER.uBioSpark.value = low ? 0 : 1;
    U.meteorVis.value = look.meteors;
    WATER.uBio.value = look.bioglow;
    this.stats.meteors = look.meteors > 0.003 ? this.shower(now, low) : this.shower(-1, low);

    const rain = storm ? blend(weather, { rain: 1 }, 0) : 0;
    let flash = 0;
    if (rain > 0.02) {
      const k = Math.floor(now / L.slot);
      for (let j = k - 1; j <= k; j++) {
        const b = this.bolt(j);
        if (!b) continue;
        const f = strike((now - b.at) / 1000, b.a);
        if (f > flash) U.flashDir.value.set(Math.sin(b.az) * 0.92, 0.38 + b.far * 0.1, -Math.cos(b.az) * 0.92).normalize();
        flash += f;
        if (now >= b.at && j > this.heard) {
          this.heard = j;
          this.rumble(b.far, now - b.at);
        }
      }
      flash *= rain * (low ? 0.8 : 1);
    }
    this.flash = flash;
    this.stats.flash = flash;
    U.flash.value = flash;
    if (flash > 0) this.sky.hemi.intensity += flash * 0.5;
  }

  /**
   * Fills the dome's shooting stars at `now` (or clears them for -1): each M.slot ms may hold one, radiating from
   * M.radiant, so a shower looks like one. Returns how many fly.
   */
  shower(now, low) {
    const A = this.sky.uniforms.meteorA.value, B = this.sky.uniforms.meteorB.value;
    let n = 0;
    if (now >= 0) {
      const k = Math.floor(now / M.slot), back = Math.ceil((M.life[1] * 1000) / M.slot);
      for (let j = k; j >= k - back && n < M.pool; j--) {
        if (rnd(j, 1) >= (low ? M.lowP : M.p)) continue;
        const life = (M.life[0] + rnd(j, 2) * (M.life[1] - M.life[0])) * 1000, born = j * M.slot + rnd(j, 3) * M.slot, p = (now - born) / life;
        if (p <= 0 || p >= 1) continue;
        const az = rnd(j, 4) * Math.PI * 2, el = Math.asin(0.2 + rnd(j, 5) * 0.75), a = this.a.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
        const t = this.t.copy(a).addScaledVector(this.radiant, -a.dot(this.radiant));
        if (t.lengthSq() < 1e-4) continue;
        const fire = rnd(j, 6) < M.fireball, len = M.len[0] + rnd(j, 7) * (M.len[1] - M.len[0]);
        t.normalize().multiplyScalar(len * (fire ? 1.4 : 1)).add(a).normalize();
        const bright = fire ? 2.2 : 0.7 + rnd(j, 8) * 0.6, fade = Math.min(1, p / 0.08) * Math.min(1, (1 - p) / 0.25);
        const head = this.h.copy(a).lerp(t, p).normalize(), tail = a.lerp(t, Math.max(0, p - 0.5)).normalize();
        A[n].set(tail.x, tail.y, tail.z, bright);
        B[n].set(head.x, head.y, head.z, bright * fade * fade * (3 - 2 * fade));
        n++;
      }
    }
    for (let i = n; i < M.pool; i++) B[i].w = 0;
    return n;
  }
}
