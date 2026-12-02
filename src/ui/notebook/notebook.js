import { ACTIVITIES, CREATURES, MUSHROOMS, SECTIONS } from './notebookdata.js';
import { SKETCH, fishSketch, fungusSketch } from './sketches.js';
import { stats, stat, best, onStat } from '../../core/stats.js';
import { bindings as K } from '../../core/bindings.js';
import { INTERIORS } from '../../interiors/interiors.js';
import { districtOpen } from '../../core/district.js';

const KEY = 'ubcsim.handbook';
const VERSION = 2;
const SITE_R = 30;
const FLIP_MS = 420;
const PER_SPECIMEN_PAGE = 12;
const PER_FEAT_PAGE = 20;
const PER_PHOTO_PAGE = 4;
const V1_MOVES = { 'Ride the bike': 'bike', Drive: 'drive', Swim: 'swim' };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const read = (key) => { try { return JSON.parse(localStorage.getItem(key)) ?? null; } catch { return null; } };
const day = (t) => (t ? new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric' }).format(t) : '');
const acts = () => ACTIVITIES.filter((a) => (!a.interiors || INTERIORS) && (!a.downtown || districtOpen('downtown')));

function load() {
  const v = read(KEY), d = { v: VERSION, found: {}, stamps: {}, unread: [] };
  if (v?.v === VERSION) return { ...d, found: v.found || {}, stamps: v.stamps || {}, unread: Array.isArray(v.unread) ? v.unread : [] };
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
  constructor({ player, bike, sound, close, name, ubc }) {
    this.P = player;
    this.bike = bike;
    this.sound = sound;
    this.close = close;
    this.name = name;
    this.ubc = ubc;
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
    addEventListener('pagehide', () => this.save());
  }

  save() {
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch {}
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
    root.hidden = true;
    root.innerHTML = '<div class="nb-book" role="dialog" aria-label="Notebook"><div class="nb-tabs">' + SECTIONS.map(([id, label, color]) => '<button type="button" data-sec="' + id + '" style="--tab:' + color + '">' + label + '</button>').join('') + '</div>'
      + '<div class="nb-page l"></div><div class="nb-page r"></div><button type="button" class="nb-turn prev" aria-label="Previous page"></button><button type="button" class="nb-turn next" aria-label="Next page"></button></div>'
      + '<div class="nb-hint"></div>';
    document.body.append(root);
    this.book = root.querySelector('.nb-book');
    this.left = root.querySelector('.nb-page.l');
    this.right = root.querySelector('.nb-page.r');
    this.hint = root.querySelector('.nb-hint');
    root.querySelector('.prev').addEventListener('click', () => this.flip(-1));
    root.querySelector('.next').addEventListener('click', () => this.flip(1));
    for (const b of root.querySelectorAll('[data-sec]')) b.addEventListener('click', () => { b.blur(); this.goSection(b.dataset.sec); });
    root.addEventListener('click', (e) => {
      const g = e.target.closest('[data-go]');
      if (g) this.goPage(this.pages.findIndex((p) => p.key === g.dataset.go));
    });
    let sx = null;
    root.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
    root.addEventListener('touchend', (e) => { if (sx != null) { const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 50) this.flip(dx < 0 ? 1 : -1); } sx = null; });
    const cue = (this.cue = document.createElement('button'));
    cue.id = 'nb-cue';
    cue.type = 'button';
    cue.className = 'ui-btn icon';
    cue.setAttribute('aria-label', 'Notebook');
    cue.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h11a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6z"/><path d="M9 3v18"/></svg><i></i>';
    cue.addEventListener('click', () => this.onCue?.());
    (document.getElementById('hud') || document.body).append(cue);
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
    for (let i = 0; i < CREATURES.length; i += PER_SPECIMEN_PAGE) pages.push({ key: 'fish' + i, sec: 'specimens', html: this.specimens(CREATURES.slice(i, i + PER_SPECIMEN_PAGE), i === 0, S) });
    pages.push({ key: 'fungi', sec: 'specimens', html: this.fungi(S) });
    pad();
    const shots = this.photos;
    for (let i = 0; i < Math.max(1, shots.length); i += PER_PHOTO_PAGE) pages.push({ key: 'photos' + i, sec: 'photos', html: this.photoPage(shots.slice(i, i + PER_PHOTO_PAGE), i, shots.length) });
    pad();
    this.pages = pages;
  }

  contents(list) {
    const f = this.data.found, n = list.filter((a) => f[a.id]).length;
    return '<p class="nb-owner">Property of<b>' + esc(this.name?.() || 'a UBC student') + '</b></p><h1>Things to do</h1><p class="nb-where">' + (n ? 'Plenty more out there.' : 'Nothing written down yet. Go explore.') + '</p><ol class="nb-index">'
      + list.map((a) => '<li class="' + (f[a.id] ? 'on' : '') + '"><button type="button" data-go="a:' + a.id + '" title="' + esc(f[a.id] ? a.name : a.rumour) + '">' + (f[a.id] ? esc(a.name) : '???') + '</button>' + (f[a.id] ? '<em>' + a.stamps.filter((s) => this.data.stamps[s.id]).map(() => '★').join('') + '</em>' : '') + '</li>').join('') + '</ol>';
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

  specimens(items, first, S) {
    const sp = S.fish.species || {};
    return (first ? '<h1>Specimens</h1><p class="nb-where">Sketched the first time you catch one. Shadows are still out there.</p>' : '')
      + '<div class="nb-specimens">' + items.map((it) => { const e = sp[it.id]; return '<figure class="' + (e ? 'on' : '') + '">' + fishSketch(it) + '<figcaption>' + (e ? esc(it.name) + (e.kg ? '<small>' + e.kg.toFixed(1) + ' kg</small>' : '') : '???') + '</figcaption></figure>'; }).join('') + '</div>';
  }

  fungi(S) {
    const b = S.fungi.best || {};
    return '<h1>&hellip; and fungi</h1><p class="nb-where">Picked in the woods, mostly after rain.</p><div class="nb-specimens fungi">' + MUSHROOMS.map((f) => '<figure class="' + (b[f.id] ? 'on' : '') + '">' + fungusSketch(f) + '<figcaption>' + (b[f.id] ? esc(f.name) : '???') + '</figcaption></figure>').join('') + '</div>';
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
    this.turning = true;
    this.sound?.tick?.();
    this.spread = to;
    const under = dir > 0 ? this.right : this.left;
    under.innerHTML = this.pages[to * 2 + (dir > 0 ? 1 : 0)]?.html || '';
    setTimeout(() => { leaf.remove(); this.turning = false; this.render(); }, FLIP_MS);
  }

  onKey(e) {
    if (e.code === 'ArrowRight' || K.is(e, 'right')) { this.flip(1); return true; }
    if (e.code === 'ArrowLeft' || K.is(e, 'left')) { this.flip(-1); return true; }
    const n = Number(e.key);
    if (n >= 1 && n <= SECTIONS.length) { this.goSection(SECTIONS[n - 1][0]); return true; }
    return false;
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
