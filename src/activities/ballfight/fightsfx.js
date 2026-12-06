// The ball fight's sounds by skin, on the game's sound graph (audio/audio.js grain and thump): a balloon bursts with a
// slap and a spill of water, a leaf ball crackles, a snowball lands with a soft crunch, a petal puff with a breathy pop.
// The throw is a short whoosh whose pitch rises with the windup. The skin passed in switches at the middle of the season blend.
const ok = (s) => s?.ctx && s.ctx.state === 'running' && s.white && s.sfx && (s.live ? s.live() : true);

export class FightSfx {
  constructor(sound) {
    this.s = sound;
  }

  /** A ball landing (skin id from fightdata.js SKINS) at volume 0 to 1, panned -1 to 1. */
  hit(skin, volume = 1, pan = 0) {
    const s = this.s;
    if (!ok(s)) return;
    const t = s.ctx.currentTime, out = s.out(pan), v = volume;
    if (skin === 'balloon') {
      s.thump(t, 220, 0.25 * v, 0.06, out);
      s.grain(t, { f: 1800, sweep: 500, q: 0.8, gain: 0.35 * v, decay: 0.12 }, out);
      for (let i = 0; i < 6; i++) s.grain(t + 0.04 + i * 0.03 + Math.random() * 0.02, { f: 900 + Math.random() * 1400, q: 4, gain: 0.06 * v, decay: 0.05 }, out);
    } else if (skin === 'leaf') {
      for (let i = 0; i < 9; i++) s.grain(t + i * 0.018 + Math.random() * 0.012, { f: 2600 + Math.random() * 2400, q: 1.5, gain: 0.08 * v, attack: 0.001, decay: 0.03 }, out);
      s.thump(t, 140, 0.12 * v, 0.07, out);
    } else if (skin === 'snow') {
      s.grain(t, { type: 'lowpass', f: 1400, sweep: 300, gain: 0.32 * v, decay: 0.16, rate: 0.6 }, out);
      for (let i = 0; i < 4; i++) s.grain(t + 0.01 + i * 0.025, { f: 3200 + Math.random() * 1200, q: 2, gain: 0.05 * v, attack: 0.001, decay: 0.025 }, out);
      s.thump(t, 110, 0.18 * v, 0.08, out);
    } else {
      s.grain(t, { f: 1200, sweep: 3200, q: 0.6, gain: 0.22 * v, decay: 0.14 }, out);
      s.thump(t, 300, 0.08 * v, 0.05, out);
    }
  }

  /** The throw leaving the hand, `k` the windup share. */
  whoosh(volume = 1, k = 1) {
    const s = this.s;
    if (!ok(s)) return;
    const t = s.ctx.currentTime;
    s.grain(t, { f: 500 + 900 * k, sweep: 1400 + 1800 * k, q: 1.2, gain: 0.14 * volume, attack: 0.03, decay: 0.12 + 0.08 * (1 - k) }, s.out(0));
  }
}
