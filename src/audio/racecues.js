// Short race cues on the sound effects bus of the Soundscape (audio/audio.js), shared by every race (activities/races/
// meets.js, lines.js, rec/stormwall.js): joining a lobby, ready and not ready, the countdown beeps, the go (a marshal's
// air horn, or a crew whistle for runs and lines), each checkpoint, the last one, the finish with the crew's cheer, a
// personal best and quitting. Each lasts under two seconds.

const tone = (s, f, at, len, { type = 'triangle', vol = 0.12, to = f } = {}) => {
  const ctx = s.ctx, o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at;
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
  g.gain.setValueAtTime(vol, t + Math.max(0.02, len - 0.08));
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(s.sfx);
  o.start(t);
  o.stop(t + len + 0.05);
  return o;
};

let noiseBuf = null;
const noise = (s, at, len, freq, q, vol, swell = 0.25) => {
  const ctx = s.ctx;
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime + at;
  src.buffer = noiseBuf;
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = q;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + swell);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  src.connect(f).connect(g).connect(s.sfx);
  src.start(t, Math.random());
  src.stop(t + len + 0.05);
};

/** A crowd's cheer: a swell of voiced noise with a few whoops on top. */
const cheer = (s, at = 0) => {
  noise(s, at, 1.6, 900, 0.7, 0.09, 0.3);
  noise(s, at + 0.05, 1.4, 2200, 1.4, 0.05, 0.25);
  for (const [d, f] of [[0.15, 620], [0.4, 780], [0.7, 690]]) tone(s, f, at + d, 0.28, { type: 'sawtooth', vol: 0.018, to: f * 1.5 });
};

const CUES = {
  join: (s) => { tone(s, 523, 0, 0.12); tone(s, 784, 0.08, 0.18); },
  ready: (s) => { tone(s, 659, 0, 0.1, { vol: 0.1 }); tone(s, 988, 0.07, 0.16, { vol: 0.1 }); },
  unready: (s) => { tone(s, 659, 0, 0.1, { vol: 0.08 }); tone(s, 494, 0.07, 0.14, { vol: 0.08 }); },
  beep: (s) => tone(s, 660, 0, 0.14, { type: 'square', vol: 0.05 }),
  horn: (s) => { for (const f of [233, 294, 349]) tone(s, f, 0, 0.75, { type: 'sawtooth', vol: 0.04 }); tone(s, 1320, 0, 0.18, { type: 'square', vol: 0.04 }); },
  whistle: (s) => {
    const o = tone(s, 2900, 0, 0.6, { type: 'sine', vol: 0.07 }), lfo = s.ctx.createOscillator(), depth = s.ctx.createGain();
    lfo.frequency.value = 28;
    depth.gain.value = 120;
    lfo.connect(depth).connect(o.frequency);
    lfo.start();
    lfo.stop(s.ctx.currentTime + 0.65);
    tone(s, 1320, 0, 0.18, { type: 'square', vol: 0.04 });
  },
  gate: (s) => { tone(s, 784, 0, 0.1); tone(s, 1175, 0.06, 0.16); },
  last: (s) => { tone(s, 784, 0, 0.1); tone(s, 988, 0.07, 0.1); tone(s, 1319, 0.14, 0.26); },
  finish: (s) => { for (const [i, f] of [523, 659, 784, 1047].entries()) tone(s, f, i * 0.09, 0.4); cheer(s, 0.1); },
  best: (s) => { for (const [i, f] of [1047, 1319, 1568, 2093].entries()) tone(s, f, 0.45 + i * 0.07, 0.3, { type: 'sine', vol: 0.07 }); },
  quit: (s) => { tone(s, 494, 0, 0.14, { vol: 0.09 }); tone(s, 330, 0.1, 0.24, { vol: 0.09 }); },
};

/** Plays a race cue (a key of CUES) on `sound`, the Soundscape. */
export function raceCue(sound, kind) {
  if (!sound?.live?.() || !CUES[kind]) return;
  CUES[kind](sound);
}
