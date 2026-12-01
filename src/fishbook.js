import { LOOT, BY_ID, TIERS, fmtKg, lengthOf } from './fishloot.js';
import { bindings as K } from './bindings.js';

const KEY = 'ubcsim.fishbook';
const VERSION = 1;
export const SPOTS = { wreck: 'Wreck Beach', tower: 'Tower Beach', acadia: 'Acadia Beach', nitobe: 'Nitobe Garden', garden: 'Botanical Garden' };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const dateFmt = new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric', year: 'numeric' });
const GROUPS = [
  ['Salt water', (it) => it.kind !== 'junk' && it.kind !== 'treasure' && it.water !== 'fresh'],
  ['Fresh water', (it) => it.kind !== 'junk' && it.kind !== 'treasure' && it.water === 'fresh'],
  ['Finds', (it) => it.kind === 'junk' || it.kind === 'treasure'],
];
const DEX = GROUPS.map(([name, test]) => [name, LOOT.filter(test).sort((a, b) => a.tier - b.tier)]);
const NUMBER = new Map(DEX.flatMap(([, list]) => list).map((it, i) => [it.id, String(i + 1).padStart(2, '0')]));

function hint(it) {
  const where = it.where ? it.where.map((z) => SPOTS[z]).join(', ') : it.water === 'fresh' ? 'Garden ponds' : it.water === 'sea' ? 'The beaches' : 'Anywhere';
  const when = it.req ? '' : (it.mod.night || 0) >= 2 ? ', after dark' : (it.mod.twilight || 0) >= 1.4 ? ', dawn and dusk' : it.mod.fall >= 2 ? ', in the fall' : it.mod.summer >= 2 ? ', in summer' : '';
  const REQ = { night: 'after dark', fog: 'in fog', rain: 'in rain', snow: 'in snow', winter: 'in winter' };
  const need = it.req ? ', only ' + it.req.map((t) => REQ[t] || t).join(' and ') : '';
  return where + when + need + (it.deep ? ', perfect cast only' : '');
}

export class FishBook {
  constructor({ models, close }) {
    this.models = models;
    this.close = close;
    this.data = this.load();
    this.tab = 'catches';
    this.open = false;
    this.queue = [];
    this.build();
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

  record(c, at) {
    const it = c.item, prev = this.data.species[it.id];
    const e = prev || { n: 0, s: 0, kg: 0, cm: null, first: Date.now(), at };
    const prevKg = prev ? e.kg : null;
    e.n++;
    if (c.shiny) e.s++;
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
    root.innerHTML = '<aside class="ui-panel fb-panel" aria-label="Fish book"><header class="ui-panel-head"><h2>Fish book</h2><button class="ui-btn icon ghost" type="button" title="Close" aria-label="Close fish book">&times;</button></header><div class="ui-tabs"><button type="button" data-tab="catches" class="on">Catches</button><button type="button" data-tab="dex">Dex</button></div><div class="fb-stats"></div><div class="ui-panel-body"><div class="fb-list" data-pane="catches"></div><div class="fb-dex" data-pane="dex" hidden></div></div></aside>';
    document.body.append(root);
    this.statsEl = root.querySelector('.fb-stats');
    this.panes = Object.fromEntries([...root.querySelectorAll('[data-pane]')].map((p) => [p.dataset.pane, p]));
    this.tabs = [...root.querySelectorAll('[data-tab]')];
    root.querySelector('.ui-panel-head button').addEventListener('click', () => this.close());
    for (const b of this.tabs) {
      b.addEventListener('click', () => {
        b.blur();
        this.tab = b.dataset.tab;
        this.render();
      });
    }
  }

  show(on) {
    if (on === this.open) return;
    this.open = on;
    this.root.hidden = !on;
    if (on) this.render();
    else this.queue.length = 0;
  }

  img(it, opts) {
    const key = it.id + (opts.sil ? '?' : '');
    const url = this.models.icons.get(it.id + (opts.shiny ? '*' : '') + (opts.sil ? '?' : ''));
    if (url) return '<img src="' + url + '" alt="">';
    this.queue.push([key, it, opts]);
    return '<img data-icon="' + key + '" alt="">';
  }

  render() {
    const sp = this.data.species;
    const ids = Object.keys(sp).filter((id) => BY_ID[id]);
    const shinies = ids.reduce((n, id) => n + (sp[id].s || 0), 0);
    this.statsEl.innerHTML = '<span><b>' + this.data.total + '</b> caught</span><span><b>' + ids.length + '</b> / ' + LOOT.length + ' in the dex</span>' + (shinies ? '<span class="fb-shiny">✦ <b>' + shinies + '</b> shiny</span>' : '');
    for (const b of this.tabs) b.classList.toggle('on', b.dataset.tab === this.tab);
    for (const [k, p] of Object.entries(this.panes)) p.hidden = k !== this.tab;
    this.queue.length = 0;
    if (this.tab === 'catches') {
      const list = ids.map((id) => [BY_ID[id], sp[id]]).sort((a, b) => b[0].tier - a[0].tier || (b[1].first || 0) - (a[1].first || 0));
      this.panes.catches.innerHTML = list.length
        ? list.map(([it, e]) => {
          const meta = 'Best ' + fmtKg(e.kg) + (e.cm ? ' · ' + e.cm + ' cm' : '') + (e.first ? ' · first ' + dateFmt.format(e.first) + (e.at ? ', ' + esc(e.at) : '') : '');
          return '<div class="fb-row t' + it.tier + (it.kind === 'junk' ? ' junk' : '') + '">' + this.img(it, {}) + '<div class="fb-main"><b>' + esc(it.name) + '</b><span>' + meta + '</span></div><div class="fb-side"><span class="fb-tier">' + (it.kind === 'junk' ? 'Junk' : TIERS[it.tier]) + '</span><span class="fb-n">×' + e.n + (e.s ? ' <i class="fb-shiny" title="Shiny">✦' + e.s + '</i>' : '') + '</span></div></div>';
        }).join('')
        : '<p class="fb-empty">Nothing yet. Find a fish sign at Wreck Beach, Tower Beach, Acadia Beach, the Nitobe Garden pond or the Botanical Garden pond and press ' + K.hint('rod') + '.</p>';
    } else {
      this.panes.dex.innerHTML = DEX.map(([name, list]) => '<h3 class="ui-h">' + name + '</h3><div class="fb-grid">' + list.map((it) => {
        const e = sp[it.id];
        return '<div class="fb-cell t' + it.tier + (e ? '' : ' unk') + '" title="' + esc(e ? it.name + ' · ' + it.note : 'Not caught yet · ' + hint(it)) + '">' + this.img(it, { sil: !e }) + '<span class="fb-no">#' + NUMBER.get(it.id) + (e?.s ? ' <i class="fb-shiny">✦</i>' : '') + '</span><b>' + (e ? esc(it.name) : '???') + '</b><small>' + (e ? (it.kind === 'junk' ? 'Junk' : TIERS[it.tier]) + ' · ×' + e.n : esc(hint(it))) + '</small></div>';
      }).join('') + '</div>').join('');
    }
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
