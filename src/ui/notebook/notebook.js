import { ACTIVITIES, SECTIONS, DEX, DEX_NO, dexOf, dexHint, dexLearned, FUNGI_HABITAT } from './notebookdata.js';
import { SKETCH, fishSketch, fungusSketch } from './sketches.js';
import { BY_ID, TIERS, CONDITIONS, fmtKg, starsOf } from '../../activities/fishing/fishloot.js';
import { FUNGI } from '../../activities/foraging/fungiloot.js';
import { CROPS, TIERS as GROWN_TIERS, formatMeasure } from '../../activities/farm/farmloot.js';
import { onBag } from '../../economy/inventory.js';
import { stats, stat, best, onStat } from '../../core/stats.js';
import { bindings as K } from '../../core/bindings.js';
import { icon } from '../kit/icons.js';
import { INTERIORS } from '../../interiors/interiors.js';
import { districtOpen } from '../../core/district.js';
import { PAINTBALL_OPEN } from '../../core/flags.js';
import { saves } from '../../net/saves.js';
import { store } from '../../core/store.js';
import { armLook } from '../../player/look.js';

const VERSION = 2;
const SITE_R = 30;
const FLIP_MS = 420;
const PER_DEX_PAGE = 4;
const PER_PLANT_PAGE = 16;
const PER_FEAT_PAGE = 20;
const PER_PHOTO_PAGE = 4;
const V1_MOVES = { 'Ride the bike': 'bike', Drive: 'drive', Swim: 'swim' };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const read = (key) => saves.get(key.replace(/^ubcsim\./, ''), null);
const day = (t) => (t ? new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric' }).format(t) : '');
const date = (t) => new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric', year: 'numeric' }).format(t);
const FUNGUS = Object.fromEntries(FUNGI.map((f) => [f.id, f]));
const tilt = (id) => ((id.length * 37 + id.charCodeAt(0)) % 7) - 3;
const HAND = '<path class="sl" d="M0 320 4 150Q8 122 26 112L58 118Q60 160 66 320Z"/><path class="ss" d="M0 320 4 150Q8 122 26 112L30 113Q16 130 18 320Z"/><path class="cf" d="M24 104 60 110 59 124 21 118Z"/>'
  + '<path class="sk" d="M24 108C21 96 22 86 25 78Q20 70 27 60Q22 50 31 42Q28 30 40 22Q46 13 60 12V110Z"/><path class="sh" d="M24 108C21 96 22 86 25 78Q20 70 27 60Q22 50 31 42Q28 30 40 22L44 22Q34 30 37 42Q30 50 33 60Q28 70 32 78Q30 92 34 109Z"/>'
  + '<path class="sh" d="M31 42Q44 38 60 40V43Q44 41 33 45ZM27 60Q44 56 60 58V61Q44 59 29 63ZM25 78Q44 74 60 76V79Q44 77 27 81Z"/>'
  + '<g transform="translate(52 78) rotate(-38)"><rect class="sk" x="-10" y="-10" width="46" height="20" rx="10"/><rect class="sh" x="-10" y="3" width="46" height="7" rx="3.5"/><ellipse class="nl" cx="27" cy="-2" rx="6.5" ry="5"/></g>';
const hand = (cls) => '<svg class="nb-hand ' + cls + '" viewBox="0 0 100 220">' + HAND + '</svg>';
const acts = () => ACTIVITIES.filter((a) => (!a.interiors || INTERIORS) && (!a.downtown || districtOpen('downtown')) && (!a.paintball || PAINTBALL_OPEN));

function load() {
  const v = saves.get('handbook', null), d = { v: VERSION, found: {}, stamps: {}, dex: {}, unread: [] };
  if (v?.v === VERSION) return { ...d, found: v.found || {}, stamps: v.stamps || {}, dex: v.dex || {}, unread: Array.isArray(v.unread) ? v.unread : [] };
  if (v?.v !== 1) return d;
  const seen = Object.keys(v.seen || {}), at = (n) => v.seen[n];
  for (const a of acts()) {
    const hit = seen.find((n) => n.startsWith(a.name) || (a.id === 'market' && n.startsWith('Wreck Beach Night Market')) || (a.id === 'totem' && n.startsWith('Totem Park')));
    if (hit) d.found[a.id] = at(hit);
  }
  for (const [move, id] of Object.entries(V1_MOVES)) if (v.moves?.[move]) d.found[id] ??= v.moves[move];
  const rec = v.rec || {}, tot = v.tot || {};
  best('bike.top', rec.bike);
  best('drive.top', rec.drive);
  best('air.top', rec.air);
  for (const k of ['bike', 'drive', 'swim']) if (!stats()[k + '.m']) stat(k + '.m', tot[k]);
  return d;
}

export class Notebook {
  constructor({ player, bike, sound, close, name, look, ubc, photo }) {
    this.P = player;
    this.look = look;
    this.bike = bike;
    this.sound = sound;
    this.close = close;
    this.name = name;
    this.ubc = ubc;
    this.photo = photo;
    this.develop = [];
    this.data = load();
    this.open = false;
    this.spread = 0;
    this.photos = [];
    this.siteShots = {};
    this.wet = new Set();
    this.last = null;
    this.scanAt = 0;
    this.evalAt = 0;
    this.dirty = true;
    this.build();
    this.evaluate(true);
    this.save();
    onStat(() => { this.dirty = true; });
    saves.onReplace('handbook', () => { this.data = load(); this.dirty = true; });
    onBag(() => { this.dirty = true; });
    addEventListener('pagehide', () => this.save());
  }

  save() {
    saves.set('handbook', this.data);
  }

  snapshot() {
    const trials = read('ubcsim.trials') || {};
    return {
      st: stats(),
      fish: read('ubcsim.fishbook') || { total: 0, species: {} },
      fungi: read('ubcsim.fungi') || { count: 0, best: {} },
      farming: read('ubcsim.farming') || {},
      farm: read('ubcsim.farm') || {},
      archery: read('ubcsim.archery') || {},
      gunclub: read('ubcsim.gunclub') || {},
      cairn: read('ubcsim.cairn') || {},
      hackathon: read('ubcsim.hackathon') || {},
      totem: read('ubcsim.totempong') || {},
      wall: read('ubcsim.stormwall') || {},
      trail6: read('ubcsim.trail6') || {},
      dance: read('ubcsim.dance') || {},
      bluechip: read('ubcsim.bluechip') || {},
      trials,
      hop: trials.hop?.t ?? read('ubcsim.hopBest'),
    };
  }

  evaluate(quiet) {
    const S = this.snapshot(), now = Date.now(), fresh = [];
    for (const a of acts()) {
      if (!this.data.found[a.id] && a.did(S)) { this.data.found[a.id] = now; fresh.push(a.id); }
      for (const s of a.stamps) if (!this.data.stamps[s.id] && s.got(S)) { this.data.stamps[s.id] = now; this.data.found[a.id] ??= now; fresh.push(s.id); }
    }
    const met = [...Object.keys(S.fish.species || {}).filter((id) => BY_ID[id]).map((id) => 'fish:' + id), ...Object.keys(S.fungi.best || {}).filter((id) => FUNGUS[id]).map((id) => 'fungi:' + id)];
    for (const k of met) if (!this.data.dex[k]) { this.data.dex[k] = now; fresh.push(k); }
    this.S = S;
    if (!fresh.length) return;
    if (quiet) return;
    this.mark(fresh);
  }

  find(id) {
    if (this.data.found[id]) return;
    this.data.found[id] = Date.now();
    this.mark([id]);
  }

  mark(ids) {
    this.data.unread = [...new Set([...this.data.unread, ...ids])];
    this.save();
    this.sound?.scribble?.();
    this.cueSync();
    if (this.open) this.render();
  }

  update(dt, playing) {
    if (this.open && this.develop.length) this.developPhotos();
    if (!playing) return;
    const { P, bike } = this, D = P.driving, pos = P.pos;
    const step = this.last ? Math.min(30 * dt, Math.hypot(pos.x - this.last.x, pos.z - this.last.z)) : 0;
    this.last = { x: pos.x, z: pos.z };
    if (D) { best('drive.top', Math.abs(D.speed)); stat('drive.m', step); }
    else if (P.riding) { best('bike.top', Math.abs(bike.speed)); stat('bike.m', step); }
    else if (P.swimming) stat('swim.m', step);
    if (!P.grounded && !P.swimming && !D) best('air.top', P.air || 0);
    this.scanAt -= dt;
    if (this.scanAt <= 0 && this.ubc) {
      this.scanAt = 0.5;
      for (const a of acts()) {
        if (!a.at || this.data.found[a.id]) continue;
        const r = a.r || SITE_R;
        if ((a.at[0] - pos.x) ** 2 + (a.at[1] - pos.z) ** 2 < r * r) this.find(a.id);
      }
    }
    this.evalAt -= dt;
    if (this.dirty && this.evalAt <= 0) {
      this.evalAt = 2;
      this.dirty = false;
      this.evaluate(false);
    }
  }

  near(r = SITE_R) {
    const { pos } = this.P;
    return acts().find((a) => a.at && (a.at[0] - pos.x) ** 2 + (a.at[1] - pos.z) ** 2 < (a.r || r) ** 2)?.id ?? null;
  }

  build() {
    const root = (this.root = document.createElement('div'));
    root.id = 'notebook';
    root.className = 'ui-print';
    root.hidden = true;
    root.innerHTML = '<div class="nb-book" role="dialog" aria-label="Notebook"><div class="nb-tabs">' + SECTIONS.map(([id, label, color]) => '<button type="button" data-sec="' + id + '" style="--tab:' + color + '">' + label + '</button>').join('') + '</div>'
      + '<div class="nb-page l"></div><div class="nb-page r"></div><button type="button" class="nb-turn prev" aria-label="Previous page"></button><button type="button" class="nb-turn next" aria-label="Next page"></button></div>'
      + '<div class="nb-hands" aria-hidden="true">' + hand('l') + hand('r') + '</div><div class="nb-hint"></div>';
    document.body.append(root);
    this.book = root.querySelector('.nb-book');
    this.left = root.querySelector('.nb-page.l');
    this.right = root.querySelector('.nb-page.r');
    this.hint = root.querySelector('.nb-hint');
    this.hands = root.querySelector('.nb-hands');
    root.querySelector('.prev').addEventListener('click', () => this.flip(-1));
    root.querySelector('.next').addEventListener('click', () => this.flip(1));
    for (const b of root.querySelectorAll('[data-sec]')) b.addEventListener('click', () => { b.blur(); this.goSection(b.dataset.sec); });
    root.addEventListener('click', (e) => {
      const g = e.target.closest('[data-go]');
      if (g) this.goPage(this.pages.findIndex((p) => p.key === g.dataset.go));
      const f = e.target.closest('[data-finish]');
      if (f) {
        store.set('rodFinish', store.get('rodFinish', null) === f.dataset.finish ? null : f.dataset.finish);
        this.render();
      }
    });
    let sx = null;
    root.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
    root.addEventListener('touchend', (e) => { if (sx != null) { const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 50) this.flip(dx < 0 ? 1 : -1); } sx = null; });
    const cue = (this.cue = document.createElement('button'));
    cue.id = 'nb-cue';
    cue.type = 'button';
    cue.className = 'hud-btn';
    cue.setAttribute('aria-label', 'Notebook');
    cue.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h11a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6z"/><path d="M9 3v18"/></svg><i></i><kbd class="hud-key" data-act="handbook"></kbd>';
    cue.addEventListener('click', () => this.onCue?.());
    (document.getElementById('hud-btns') || document.body).append(cue);
    this.cueSync();
  }

  cueSync() {
    this.cue.classList.toggle('on', this.data.unread.length > 0);
    this.cue.title = 'Notebook (' + K.text('handbook') + ')' + (this.data.unread.length ? ' · something new' : '');
  }

  layout() {
    const S = this.S, pages = [], pad = () => { if (pages.length % 2) pages.push({ key: 'blank', sec: pages[pages.length - 1].sec, html: '' }); };
    const list = acts();
    pages.push({ key: 'contents', sec: 'todo', html: this.contents(list) });
    for (const a of list) pages.push({ key: 'a:' + a.id, sec: 'todo', ids: [a.id, ...a.stamps.map((s) => s.id)], html: this.activity(a, S) });
    pad();
    const feats = list.flatMap((a) => a.stamps.map((s) => ({ a, s })));
    for (let i = 0; i < feats.length; i += PER_FEAT_PAGE) pages.push({ key: 'feats' + i, sec: 'feats', html: this.feats(feats.slice(i, i + PER_FEAT_PAGE), i === 0, feats) });
    pad();
    const dex = dexOf(S).flatMap(([group, list]) => list.map((it, i) => ({ it, group: i === 0 && group })));
    const dexPages = [];
    for (let i = 0; i < dex.length; i += PER_DEX_PAGE) dexPages.push(dex.slice(i, i + PER_DEX_PAGE));
    pages.push({ key: 'dex', sec: 'specimens', html: this.dexIndex(dexPages, S) });
    dexPages.forEach((list, i) => pages.push({ key: 'dex' + i, sec: 'specimens', ids: list.map(({ it }) => 'fish:' + it.id), html: list.find((x) => x.group) ? '<h2 class="nb-group">' + list.find((x) => x.group).group + '</h2>' + this.dexPage(list, S) : this.dexPage(list, S) }));
    for (let i = 0; i < FUNGI.length; i += PER_DEX_PAGE) pages.push({ key: 'fungi' + i, sec: 'specimens', ids: FUNGI.slice(i, i + PER_DEX_PAGE).map((f) => 'fungi:' + f.id), html: (i === 0 ? '<h2 class="nb-group">Fungi</h2>' : '') + this.fungiPage(FUNGI.slice(i, i + PER_DEX_PAGE), S) });
    for (let i = 0; i < CROPS.length; i += PER_PLANT_PAGE) pages.push({ key: 'plants' + i, sec: 'specimens', html: this.plants(CROPS.slice(i, i + PER_PLANT_PAGE), i === 0, S) });
    pad();
    const shots = this.photos;
    for (let i = 0; i < Math.max(1, shots.length); i += PER_PHOTO_PAGE) pages.push({ key: 'photos' + i, sec: 'photos', html: this.photoPage(shots.slice(i, i + PER_PHOTO_PAGE), i, shots.length) });
    pad();
    this.pages = pages;
  }

  contents(list) {
    const f = this.data.found, n = list.filter((a) => f[a.id]).length;
    return '<p class="nb-owner">Property of<b>' + esc(this.name?.() || 'a UBC student') + '</b></p><h1>Things to do</h1><p class="nb-where">' + (n ? 'Plenty more out there.' : 'Nothing written down yet. Go explore.') + '</p><ol class="nb-index">'
      + list.map((a) => '<li class="' + (f[a.id] ? 'on' : '') + '"><button type="button" data-go="a:' + a.id + '" title="' + esc(f[a.id] ? a.name : a.rumour) + '">' + (f[a.id] ? esc(a.name) : '???') + '</button>' + (f[a.id] ? '<em>' + a.stamps.filter((s) => this.data.stamps[s.id]).map(() => icon('star', 'sm')).join('') + '</em>' : '') + '</li>').join('') + '</ol>';
  }

  stamp(s, a) {
    const t = this.data.stamps[s.id];
    return '<div class="nb-stamp' + (t ? ' got' : '') + (this.wet.has(s.id) ? ' wet' : '') + '" style="--r:' + ((s.id.length * 37) % 22 - 11) + 'deg"' + (a ? ' data-go="a:' + a.id + '"' : '') + '><b>' + esc(s.label) + '</b>' + (t ? '<small>' + day(t) + '</small>' : '') + '</div>';
  }

  activity(a, S) {
    const on = !!this.data.found[a.id], shot = this.siteShots[a.id];
    if (!on) return '<div class="nb-act unk"><h1>???</h1><p class="nb-where">' + esc(a.rumour) + '</p><div class="nb-sketch pencil">' + SKETCH[a.sketch] + '</div><p class="nb-note">Go and see for yourself. The page fills in when you find it.</p><div class="nb-stamps">' + a.stamps.map(() => '<div class="nb-stamp"><b>?</b></div>').join('') + '</div></div>';
    const bests = a.bests(S).filter(Boolean);
    return '<div class="nb-act' + (this.wet.has(a.id) ? ' wet' : '') + '"><h1>' + esc(a.name) + '</h1><p class="nb-where">' + esc(a.where) + '</p>'
      + (shot ? '<div class="nb-polaroid site"><img src="' + shot + '" alt=""><i class="nb-tape"></i></div>' : '<div class="nb-sketch">' + SKETCH[a.sketch] + '</div>')
      + '<p class="nb-note">' + (bests.length ? bests.map(([k, v]) => esc(k) + ': <b>' + esc(v) + '</b>').join('<br>') : 'Nothing worth writing down yet.') + '</p>'
      + '<div class="nb-stamps">' + a.stamps.map((s) => this.stamp(s)).join('') + '</div></div>';
  }

  feats(items, first, all) {
    const got = all.filter(({ s }) => this.data.stamps[s.id]).length;
    return (first ? '<h1>Feats</h1><p class="nb-where">' + (got ? 'Each one earned the hard way.' : 'No stamps yet. They show up here as you earn them.') + '</p>' : '')
      + '<div class="nb-sheet">' + items.map(({ a, s }) => this.data.found[a.id] ? this.stamp(s, a) : '<div class="nb-stamp"><b>?</b></div>').join('') + '</div>';
  }

  dexIndex(pages, S) {
    const sp = S.fish.species || {}, fb = S.fungi.best || {}, all = DEX.flatMap(([, l]) => l);
    const got = all.filter((it) => sp[it.id]).length, fungi = FUNGI.filter((f) => Number.isFinite(fb[f.id])).length;
    const shiny = Object.values(sp).reduce((n, e) => n + (e.s || 0), 0);
    const page = new Map(pages.flatMap((list, i) => list.map(({ it }) => [it.id, 'dex' + i])));
    return '<h1>Specimens</h1><p class="nb-where">' + (got ? got + ' of ' + all.length + ' from the water, ' + fungi + ' of ' + FUNGI.length + ' fungi' + (shiny ? ', ' + shiny + ' shiny' : '') + '. ' + (S.fish.total || 0) + ' caught in all.' : 'Every catch gets its photo taped in. The rest are only rumours so far.') + '</p>'
      + dexOf(S).map(([name, list]) => '<h2 class="nb-group">' + name + '</h2><div class="nb-dexidx">' + list.map((it) => '<button type="button" class="' + (sp[it.id] ? 'on' : '') + (sp[it.id]?.s ? ' shiny' : '') + '" data-go="' + page.get(it.id) + '" title="' + esc(sp[it.id] ? it.name : '???') + '">' + DEX_NO.get(it.id) + '</button>').join('') + '</div>').join('')
      + '<h2 class="nb-group">Fungi</h2><div class="nb-dexidx">' + FUNGI.map((f, i) => '<button type="button" class="' + (Number.isFinite(fb[f.id]) ? 'on' : '') + '" data-go="fungi' + Math.floor(i / PER_DEX_PAGE) * PER_DEX_PAGE + '" title="' + esc(Number.isFinite(fb[f.id]) ? f.name : '???') + '">M' + String(i + 1).padStart(2, '0') + '</button>').join('') + '</div>';
  }

  snap(kind, it) {
    const key = kind + ':' + it.id, url = this.photo?.(kind, it, false);
    if (url) return '<img src="' + url + '" alt="">';
    if (url === null) return '';
    return '<img data-photo="' + key + '" alt="">';
  }

  entry({ key, no, name, wet, snap, sketch, lines, hint, cls = '' }) {
    if (!lines) return '<article class="nb-dex unk ' + cls + '"><div class="nb-drawing">' + sketch + '</div><h3><small>' + no + '</small> ???</h3><p class="nb-hint-l">' + esc(hint) + '</p></article>';
    return '<article class="nb-dex on ' + cls + (wet ? ' wet' : '') + '">' + (snap ? '<figure class="nb-polaroid dex" style="--r:' + tilt(key) + 'deg"><i class="nb-tape"></i>' + snap + '</figure>' : '<div class="nb-drawing inked">' + sketch + '</div>') + '<h3><small>' + no + '</small> ' + esc(name) + '</h3>' + lines.filter(Boolean).map((l) => '<p>' + l + '</p>').join('') + '</article>';
  }

  dexPage(list, S) {
    const sp = S.fish.species || {};
    return '<div class="nb-dexpage">' + list.map(({ it }) => {
      const e = sp[it.id], key = 'fish:' + it.id, no = '#' + DEX_NO.get(it.id);
      if (!e) return this.entry({ key, no, sketch: fishSketch(it), hint: dexHint(it) });
      const learned = dexLearned(it, e), tier = it.kind === 'junk' ? 'Junk' : TIERS[it.tier];
      const stars = starsOf(e), rod = store.get('rodFinish', null) === it.id;
      const flags = (e.s ? ' <i class="nb-flag shiny" title="Shiny">' + icon('sparkles', 'sm') + (e.s > 1 ? e.s : '') + '</i>' : '') + (e.p ? ' <i class="nb-flag perfect" title="Caught on a perfect cast">' + icon('target', 'sm') + (e.p > 1 ? e.p : '') + '</i>' : '') + (stars ? ' <i class="nb-flag star" title="Mastery">' + icon('star', 'sm on') + icon('star', stars === 2 ? 'sm on' : 'sm') + '</i>' : '');
      return this.entry({
        key, no, name: it.name, wet: this.wet.has(key), snap: this.snap('fish', it), sketch: fishSketch(it), cls: 't' + it.tier,
        lines: [
          '<span class="nb-rar">' + tier + '</span>' + flags,
          (it.kind === 'fish' || it.kind === 'crab' ? 'Caught' : 'Found') + ' <b>' + icon('x', 'sm') + e.n + '</b>' + (e.kg ? ' · best <b>' + fmtKg(e.kg) + '</b>' + (e.cm ? ', ' + e.cm + ' cm' : '') : '') + (e.g ? ' · <span class="nb-cond c' + e.g + '">' + CONDITIONS[e.g] + '</span>' : ''),
          stars === 2 ? '<button type="button" class="nb-finish' + (rod ? ' on' : '') + '" data-finish="' + it.id + '">' + (rod ? 'On your rod' : 'Rod finish') + '</button>' : null,
          it.fabled ? '<em>' + esc(it.note) + '</em>' : null,
          e.first ? 'First ' + date(e.first) + (e.at ? ', ' + esc(e.at) : '') : null,
          !it.fabled && (learned.where || learned.when) ? 'Bites ' + [learned.where && 'at ' + esc(learned.where), learned.when && esc(learned.when)].filter(Boolean).join(', ') : null,
        ],
      });
    }).join('') + '</div>';
  }

  fungiPage(list, S) {
    const best = S.fungi.best || {};
    return '<div class="nb-dexpage">' + list.map((f) => {
      const kg = best[f.id], key = 'fungi:' + f.id, no = 'M' + String(FUNGI.indexOf(f) + 1).padStart(2, '0');
      const where = FUNGI_HABITAT[f.habitat] + (f.rainOnly ? ', only in rain' : '');
      if (!Number.isFinite(kg)) return this.entry({ key, no, sketch: fungusSketch(f), hint: where, cls: 'fungi' });
      return this.entry({ key, no, name: f.name, wet: this.wet.has(key), snap: this.snap('fungi', f), sketch: fungusSketch(f), cls: 'fungi t' + f.tier, lines: ['<span class="nb-rar">' + GROWN_TIERS[f.tier] + '</span>' + (f.toxic ? ' <i class="nb-flag">toxic</i>' : ''), 'Best <b>' + fmtKg(kg) + '</b>', esc(where)] });
    }).join('') + '</div>';
  }

  plants(list, first, S) {
    const rec = S.farming.records || {};
    return (first ? '<h2 class="nb-group">Grown at the farm</h2>' : '') + '<div class="nb-specimens plants">' + list.map((c) => {
      const v = rec[c.id], on = Number.isFinite(v);
      return '<figure class="' + (on ? 'on' : '') + '"><span class="nb-emoji">' + (on ? icon(c.icon, 'xl') : '?') + '</span><figcaption>' + (on ? esc(c.name) + '<small>' + GROWN_TIERS[c.tier] + ' · best ' + esc(formatMeasure(c, v)) + '</small>' : '???') + '</figcaption></figure>';
    }).join('') + '</div>';
  }

  developPhotos() {
    const t0 = performance.now();
    while (this.develop.length && performance.now() - t0 < 12) {
      const key = this.develop.shift(), [kind, id] = key.split(':'), it = kind === 'fish' ? BY_ID[id] : FUNGUS[id];
      const url = it && this.photo?.(kind, it, true);
      for (const el of this.root.querySelectorAll('img[data-photo="' + key + '"]')) {
        if (url) { el.src = url; el.removeAttribute('data-photo'); } else el.closest('.nb-polaroid')?.remove();
      }
    }
  }

  photoPage(shots, from, total) {
    const pages = Math.ceil(total / PER_PHOTO_PAGE);
    return (from ? '' : '<h1>Photos</h1>' + (total ? '<p class="nb-where">' + total + (total === 1 ? ' photo' : ' photos') + ', newest first.</p>' : ''))
      + (pages > 1 ? '<p class="nb-pageof">' + (from / PER_PHOTO_PAGE + 1) + ' of ' + pages + '</p>' : '') + '<div class="nb-photos">' + shots.map((p, i) => '<figure class="nb-polaroid" style="--r:' + ((i * 47) % 9 - 4) + 'deg"><i class="nb-tape"></i><img src="' + p.thumbUrl + '" alt=""><figcaption>' + esc(p.where || 'Somewhere on campus') + '<small>' + day(p.at) + '</small></figcaption></figure>').join('')
      + (total < PER_PHOTO_PAGE ? '<div class="nb-slot">' + (this.photosHint || 'Photos you keep end up here.') + '</div>' : '') + '</div>';
  }

  setPhotos(list, siteShots) {
    this.photos = list;
    this.siteShots = siteShots;
    if (this.open && !this.turning) this.render();
  }

  render() {
    this.layout();
    const max = Math.ceil(this.pages.length / 2) - 1;
    this.spread = Math.max(0, Math.min(max, this.spread));
    const L = this.pages[this.spread * 2], R = this.pages[this.spread * 2 + 1];
    this.left.innerHTML = L?.html || '';
    this.right.innerHTML = R?.html || '';
    this.develop = [...new Set([...this.root.querySelectorAll('img[data-photo]')].map((el) => el.dataset.photo))];
    this.left.dataset.no = this.spread * 2 + 1;
    this.right.dataset.no = this.spread * 2 + 2;
    const sec = L?.sec;
    for (const b of this.root.querySelectorAll('[data-sec]')) b.classList.toggle('on', b.dataset.sec === sec);
    this.root.querySelector('.prev').disabled = this.spread === 0;
    this.root.querySelector('.next').disabled = this.spread === max;
    this.hint.innerHTML = '<span><kbd>' + K.text('left') + '</kbd><kbd>' + K.text('right') + '</kbd> flip</span><span><kbd>1</kbd>–<kbd>' + SECTIONS.length + '</kbd> tabs</span><span><kbd>' + K.text('handbook') + '</kbd> put away</span>';
  }

  goPage(i) {
    if (i < 0) return;
    const to = Math.floor(i / 2);
    if (to === this.spread) return;
    this.turn(to > this.spread ? 1 : -1, to);
  }

  goSection(id) {
    this.goPage(this.pages.findIndex((p) => p.sec === id));
  }

  flip(dir) {
    const to = this.spread + dir;
    if (to < 0 || to * 2 >= this.pages.length) return;
    this.turn(dir, to);
  }

  turn(dir, to) {
    if (this.turning) return;
    const from = dir > 0 ? this.right : this.left, leaf = document.createElement('div');
    leaf.className = 'nb-leaf ' + (dir > 0 ? 'fwd' : 'back');
    leaf.innerHTML = '<div class="nb-page face">' + from.innerHTML + '</div><div class="nb-page backface">' + (this.pages[to * 2 + (dir > 0 ? 0 : 1)]?.html || '') + '</div>';
    this.book.append(leaf);
    this.hands.insertAdjacentHTML('beforeend', hand('sweep ' + (dir > 0 ? 'r' : 'l')));
    this.hands.classList.add(dir > 0 ? 'turn-r' : 'turn-l');
    this.turning = true;
    this.sound?.tick?.();
    this.spread = to;
    const under = dir > 0 ? this.right : this.left;
    under.innerHTML = this.pages[to * 2 + (dir > 0 ? 1 : 0)]?.html || '';
    setTimeout(() => { leaf.remove(); this.hands.querySelector('.sweep').remove(); this.hands.classList.remove('turn-r', 'turn-l'); this.turning = false; this.render(); }, FLIP_MS);
  }

  onKey(e) {
    if (e.code === 'ArrowRight' || K.is(e, 'right')) { this.flip(1); return true; }
    if (e.code === 'ArrowLeft' || K.is(e, 'left')) { this.flip(-1); return true; }
    const n = Number(e.key);
    if (n >= 1 && n <= SECTIONS.length) { this.goSection(SECTIONS[n - 1][0]); return true; }
    return false;
  }

  dress() {
    const L = this.look?.();
    if (!L) return;
    const a = armLook(L), bare = a.kind !== 'long';
    this.root.style.setProperty('--nb-hand', a.hand);
    this.root.style.setProperty('--nb-sleeve', bare ? a.skin : a.sleeve);
    this.root.style.setProperty('--nb-cuff', bare ? a.skin : a.cuff);
  }

  show(on) {
    if (on === this.open) return;
    this.open = on;
    this.root.hidden = !on;
    if (!on) {
      this.wet.clear();
      return;
    }
    this.evaluate(false);
    this.dress();
    this.wet = new Set(this.data.unread);
    this.layout();
    const i = this.data.unread.length ? this.pages.findIndex((p) => p.ids?.some((id) => this.wet.has(id))) : -1;
    if (i >= 0) this.spread = Math.floor(i / 2);
    this.data.unread = [];
    this.save();
    this.cueSync();
    this.render();
    if (this.wet.size) setTimeout(() => this.sound?.stamp?.(), 350);
  }
}
