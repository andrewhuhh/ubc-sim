import { BY_ID, lengthOf } from './fishloot.js';

const KEY = 'ubcsim.fishbook';
const VERSION = 1;
const LEARN = ['day', 'night', 'twilight', 'rain', 'fog', 'snow', 'lowTide', 'highTide', 'spring', 'summer', 'fall', 'winter', 'sand', 'rock', 'perfect'];

export class FishBook {
  constructor() {
    this.data = this.load();
  }

  load() {
    try {
      const v = JSON.parse(localStorage.getItem(KEY));
      if (v && v.v === VERSION && v.species && typeof v.species === 'object') return { v: VERSION, total: Number(v.total) || 0, species: v.species };
    } catch {}
    const data = { v: VERSION, total: 0, species: {} };
    try {
      const old = JSON.parse(localStorage.getItem('ubcsim.fishing'));
      if (old && typeof old === 'object') {
        data.total = Number(old.count) || 0;
        for (const [id, kg] of Object.entries(old.best || {})) {
          const it = BY_ID[id];
          if (it && Number.isFinite(kg)) data.species[id] = { n: 1, s: 0, kg, cm: lengthOf(it, kg), first: null, at: null };
        }
      }
    } catch {}
    return data;
  }

  save() {
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch {}
  }

  get total() {
    return this.data.total;
  }

  record(c, at, tags) {
    const it = c.item, prev = this.data.species[it.id];
    const e = prev || { n: 0, s: 0, kg: 0, cm: null, first: Date.now(), at };
    const prevKg = prev ? e.kg : null;
    e.n++;
    if (c.shiny) e.s++;
    if (tags?.has('perfect')) e.p = (e.p || 0) + 1;
    e.w = [...new Set([...(e.w || (e.at ? [e.at] : [])), at])];
    e.c = [...new Set([...(e.c || []), ...LEARN.filter((t) => tags?.has(t))])];
    if (c.kg > e.kg) e.kg = c.kg;
    if (c.cm && c.cm > (e.cm || 0)) e.cm = c.cm;
    this.data.species[it.id] = e;
    this.data.total++;
    this.save();
    return { first: !prev, record: !!prev && c.kg > prevKg, prevKg };
  }
}
