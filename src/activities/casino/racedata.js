// The races at the Wreck Beach night market: the field, each race's odds and the race script every client plays.
// server/casino.js deals them as table 'hr' on RACE in net/protocol.js and draws the finishing order with
// raceOrder(); activities/casino/derby.js shows them. Everything else follows from the race number, so every client
// sees the same odds, the same NPC bets and the same race. Pure apart from rand() (crypto) for the server's draw.
import { rand } from './rules.js';

/** The field, in gate order (horse i wears number i + 1). rating sets how often it wins before the day's condition. */
export const HORSES = [
  { name: 'Thunderbird', rating: 1.75, silk: '#002145', trim: '#f2a900', coat: '#4a2f1c' },
  { name: 'Point Grey', rating: 1.45, silk: '#c8102e', trim: '#fbf7ee', coat: '#9a9a94' },
  { name: "Koerner's Ghost", rating: 1.25, silk: '#f1ece2', trim: '#1d2026', coat: '#d9d4c8' },
  { name: 'Nitobe Garden', rating: 1.1, silk: '#2e7d4f', trim: '#fbf7ee', coat: '#7a4a26' },
  { name: 'Totem Flyer', rating: 0.95, silk: '#f2a900', trim: '#1d2026', coat: '#1f1a17' },
  { name: 'Sea Wall Sally', rating: 0.85, silk: '#0055b7', trim: '#fbf7ee', coat: '#a8642e' },
  { name: 'Blue Chip', rating: 0.75, silk: '#6b4fa0', trim: '#f2d27a', coat: '#5e3b22' },
  { name: 'Wreck Diver', rating: 0.65, silk: '#e86a33', trim: '#1d2026', coat: '#2c2420' },
];

/** The house keeps the same share as single-zero roulette; odds are rounded down to the cent, never up. */
export const RACE_EDGE = 1 / 37;
export const RACE_MIN = 50;
/** Bet kinds and the places each pays on: win (1st), place (top 2), show (top 3). */
export const KINDS = { w: 1, p: 2, s: 3 };
export const KIND_NAMES = { w: 'win', p: 'place', s: 'show' };
/** The race in laps of the oval, and the script's timings in seconds from the off. */
export const RACE = { laps: 2, lead: [25, 26.5], gap: [0.12, 0.8], warm: 1.4, out: 0.07 };
/** How long (ms) after the off the third horse is home at the latest: the race's reveal, for the client's gate and the room news. */
export const RACE_REVEAL = Math.ceil((RACE.lead[1] + 2 * RACE.gap[1]) * 1000) + 500;

export const raceSpot = (k) => /^[wps][1-8]$/.test(k);

/** A seeded generator in [0, 1) from any integers (mulberry32 over a mixed seed). */
export function seeded(...keys) {
  let a = 0x9e3779b9;
  for (const k of keys) a = Math.imul(a ^ (k | 0) ^ Math.floor(k / 0x100000000), 0x85ebca6b) ^ (a >>> 13);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const gauss = (g) => Math.sqrt(-2 * Math.log(1 - g())) * Math.cos(2 * Math.PI * g());

/** Each horse's strength in race r: its rating times the day's condition. */
export function field(r) {
  const g = seeded(r, 1);
  return HORSES.map((h) => h.rating * Math.exp(0.3 * gauss(g)));
}

/** The chance of each horse finishing 1st, top 2 and top 3 when places are drawn in turn in proportion to strength. */
export function chances(w) {
  const W = w.reduce((a, v) => a + v, 0), n = w.length;
  const win = w.map((v) => v / W), place = [...win], show = [...win];
  for (let j = 0; j < n; j++) {
    const Wj = W - w[j];
    for (let i = 0; i < n; i++) {
      if (i === j) continue;
      const pji = win[j] * (w[i] / Wj);
      place[i] += pji;
      show[i] += pji;
      for (let k = 0; k < n; k++) if (k !== i && k !== j) show[i] += win[j] * (w[k] / Wj) * (w[i] / (Wj - w[k]));
    }
  }
  return { w: win, p: place, s: show };
}

/** Race r's odds per bet kind and horse, in hundredths of the stake returned (stake included): 350 pays $3.50 on $1. */
export function odds(r) {
  const c = chances(field(r)), out = {};
  for (const k of Object.keys(KINDS)) out[k] = c[k].map((p) => Math.max(101, Math.floor((100 * (1 - RACE_EDGE)) / p)));
  return out;
}

/** The finishing order of race r (horse indices, winner first): places drawn in turn in proportion to strength. */
export function raceOrder(r, pick = rand) {
  const w = field(r).map((v) => Math.max(1, Math.round(v * 1e6)));
  const left = w.map((_, i) => i), order = [];
  while (left.length) {
    let x = pick(left.reduce((a, i) => a + w[i], 0)), k = 0;
    while (x >= w[left[k]]) x -= w[left[k++]];
    order.push(left.splice(k, 1)[0]);
  }
  return order;
}

/** What race r returns on bets { spot: cents } for a finishing order, in whole cents. */
export function raceReturn(bets, order, r) {
  const o = odds(r);
  let pay = 0;
  for (const [spot, amt] of Object.entries(bets)) {
    const k = spot[0], i = Number(spot.slice(1)) - 1;
    if (order.indexOf(i) < KINDS[k]) pay += Math.floor((amt * o[k][i]) / 100);
  }
  return pay;
}

/** Form: each horse's finishing places in the given past orders (newest first), at most n. */
export const form = (orders, n = 5) => HORSES.map((_, i) => orders.slice(0, n).map((o) => o.indexOf(i) + 1).filter((p) => p > 0));

/**
 * The race every client plays for race r and its drawn order: each horse's finishing time (the order decides them, so
 * the line is crossed in that order) and a few seeded surges and fades on the way.
 */
export function script(r, order) {
  const g = seeded(r, 2), T = Array(HORSES.length).fill(0);
  let t = RACE.lead[0] + (RACE.lead[1] - RACE.lead[0]) * g();
  for (const i of order) {
    T[i] = t;
    t += RACE.gap[0] + (RACE.gap[1] - RACE.gap[0]) * g() ** 1.5;
  }
  const waves = HORSES.map(() => [1, 2, 3].map((j) => [j, (g() - 0.5) * (j === 1 ? 0.7 : 0.35)]));
  return { T, waves, end: Math.max(...T) };
}

/** How far horse i is through the race at t seconds from the off: 0 at the gate, 1 on the line, a little past after. */
export function progress(sc, i, t) {
  if (t <= 0) return 0;
  const T = sc.T[i];
  if (t >= T) return 1 + RACE.out * (1 - Math.exp(-(t - T) / 1.5));
  const s = (x) => x - RACE.warm * (1 - Math.exp(-x / RACE.warm)), x = s(t) / s(T);
  let f = x;
  for (const [j, a] of sc.waves[i]) f += (a * Math.sin(j * Math.PI * x)) / (j * Math.PI);
  return f;
}
