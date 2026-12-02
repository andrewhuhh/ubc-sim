import { BY_ID, lengthOf } from './fishloot.js';
import { bindings as K } from '../../core/bindings.js';
import { items, onBag } from '../../economy/inventory.js';
import { CATEGORIES, category, nameOf, detailOf, price, itemOf } from '../../economy/prices.js';
import { money } from '../../economy/wallet.js';

const CAT_ICON = { fish: '🐟', shellfish: '🦀', junk: '🥾', treasure: '💎', produce: '🥕', flowers: '🌼', basket: '🧺', fungi: '🍄', seeds: '🌱' };

const KEY = 'ubcsim.fishbook';
const VERSION = 1;
const LEARN = ['day', 'night', 'twilight', 'rain', 'fog', 'snow', 'lowTide', 'highTide', 'spring', 'summer', 'fall', 'winter', 'sand', 'rock', 'perfect'];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');

export class FishBook {
  constructor({ models, close }) {
    this.models = models;
    this.close = close;
    this.data = this.load();
    this.open = false;
    this.queue = [];
    this.build();
    onBag(() => { if (this.open) this.render(); });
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
    if (this.open) this.render();
    return { first: !prev, record: !!prev && c.kg > prevKg, prevKg };
  }

  build() {
    const root = (this.root = document.createElement('div'));
    root.id = 'fishbook';
    root.hidden = true;
    root.innerHTML = '<aside class="ui-panel fb-panel" aria-label="Inventory"><header class="ui-panel-head"><h2>Inventory</h2><button class="ui-btn icon ghost" type="button" title="Close" aria-label="Close inventory">&times;</button></header><div class="fb-stats"></div><div class="ui-panel-body"><div class="fb-list"></div></div></aside>';
    document.body.append(root);
    this.statsEl = root.querySelector('.fb-stats');
    this.list = root.querySelector('.fb-list');
    root.querySelector('.ui-panel-head button').addEventListener('click', () => this.close());
    this.list.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-hold]');
      if (!b || !this.carry) return;
      const u = Number(b.dataset.hold);
      if (this.carry.entry?.u === u) {
        this.carry.putAway();
        this.render();
        return;
      }
      const e = items().find((it) => it.u === u);
      if (e && this.carry.hold(e)) this.close();
    });
  }

  show(on) {
    if (on === this.open) return;
    this.open = on;
    this.root.hidden = !on;
    if (on) this.render();
    else this.queue.length = 0;
  }

  img(it, opts) {
    const key = it.id + (opts.shiny ? '*' : '');
    const url = this.models.icons.get(key);
    if (url) return '<img src="' + url + '" alt="">';
    this.queue.push([key, it, opts]);
    return '<img data-icon="' + key + '" alt="">';
  }

  render() {
    const sp = this.data.species;
    const kinds = Object.keys(sp).filter((id) => BY_ID[id]).length;
    const shinies = Object.values(sp).reduce((n, e) => n + (e.s || 0), 0);
    this.statsEl.innerHTML = '<span><b>' + this.data.total + '</b> caught</span><span><b>' + kinds + '</b> species</span>' + (shinies ? '<span class="fb-shiny">✦ <b>' + shinies + '</b> shiny</span>' : '') + '<span>Dex in your notebook (' + K.text('handbook') + ')</span>';
    this.queue.length = 0;
    const groups = new Map();
    for (const e of items()) {
      const key = e.k + ':' + e.id + (e.shiny ? '*' : '');
      const g = groups.get(key) || groups.set(key, { e, cat: category(e), list: [] }).get(key);
      g.list.push(e);
    }
    const rows = [...groups.values()].sort((a, b) => a.cat.localeCompare(b.cat) || nameOf(a.e).localeCompare(nameOf(b.e)));
    const worth = items().reduce((s, e) => s + price(e), 0);
    this.list.innerHTML = rows.length
      ? '<p class="fb-empty">' + items().length + ' items · worth about ' + money(worth) + ' at base prices. Shopkeepers pay more or less.</p>' + rows.map(({ e, cat, list }) => {
        const it = itemOf(e), icon = e.k === 'catch' && BY_ID[e.id] ? this.img(BY_ID[e.id], { shiny: e.shiny }) : '<span class="fb-emoji">' + (it?.icon || CAT_ICON[cat] || '📦') + '</span>';
        const msg = e.k === 'catch' && BY_ID[e.id]?.msgs ? list.map((x) => '<q>' + esc(BY_ID[e.id].msgs[x.m] ?? BY_ID[e.id].msgs[0]) + '</q>').join('') : '';
        const held = list.find((x) => x.u === this.carry?.entry?.u), best = held || list.reduce((a, b) => (price(b) > price(a) ? b : a));
        const hold = this.carry ? '<button class="ui-btn sm' + (held ? ' primary' : '') + '" type="button" data-hold="' + best.u + '" title="' + (held ? 'Put it back in your bag' : 'Hold the best one in your hands') + '">' + (held ? 'Put away' : 'Hold') + '</button>' : '';
        return '<div class="fb-row' + (e.k === 'catch' && BY_ID[e.id] ? ' t' + BY_ID[e.id].tier : '') + '">' + icon + '<div class="fb-main"><b>' + esc(nameOf(e)) + (e.shiny ? ' ✦' : '') + '</b><span>' + CATEGORIES[cat] + (detailOf(e) ? ' · ' + esc(detailOf(e)) : '') + '</span>' + msg + '</div><div class="fb-side"><span class="fb-n">×' + list.length + '</span><span class="fb-n">' + money(price(e)) + '</span>' + hold + '</div></div>';
      }).join('')
      : '<p class="fb-empty">Your inventory is empty. Catch, pick, harvest or forage something, then sell it to a shopkeeper ($ on the map).</p>';
  }

  update() {
    if (!this.open || !this.queue.length) return;
    const t0 = performance.now();
    while (this.queue.length && performance.now() - t0 < 10) {
      const [key, it, opts] = this.queue.shift();
      const url = this.models.icon(it, opts);
      for (const el of this.root.querySelectorAll('img[data-icon="' + key + '"]')) {
        el.src = url;
        el.removeAttribute('data-icon');
      }
    }
  }
}
