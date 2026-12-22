import { ACTIVITIES, SECTIONS, DEX, DEX_NO, dexOf, dexHint, dexLearned, FUNGI_HABITAT } from './notebookdata.js';
import { SKETCH, fishSketch, fungusSketch } from './sketches.js';
import { BY_ID, TIERS, GRADES, fmtKg, starsOf } from '../../activities/fishing/fishloot.js';
import { FUNGI } from '../../activities/foraging/fungiloot.js';
import { CROPS, TIERS as GROWN_TIERS, formatMeasure } from '../../activities/farm/farmloot.js';
import { onBag } from '../../economy/inventory.js';
import { stats, stat, best, onStat } from '../../core/stats.js';
import { ACTIONS, bindings as K, keyHtml, keyName, norm } from '../../core/bindings.js';
import { ownsEsc, WORLD_ESC } from '../../core/escape.js';
import { TOUCH } from '../../core/quality.js';
import { BookKeys, restoreBookFocus } from './bookkeys.js';
import { icon } from '../kit/icons.js';
import { available } from '../kit/shortcut.js';
import { worthHtml } from '../kit/worth.js';
import { single, onPagesChange, closeOnOutside, leaf } from '../kit/book.js';
import { BALLFIGHT_OPEN } from '../../core/flags.js';
import { VENUES_OPEN } from '../../activities/venues/venuedata.js';
import { saves } from '../../net/saves.js';
import { netWorth } from '../../net/worth.js';
import { store } from '../../core/store.js';
import { hand as kitHand, dressHand } from '../kit/hand.js';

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
const hand = (cls) => kitHand('nb-hand ' + cls);
const acts = (S) => ACTIVITIES.filter((a) => (!a.venues || VENUES_OPEN) && (!a.ballfight || BALLFIGHT_OPEN) && (!a.shown || (S && a.shown(S))));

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
  constructor({ player, bike, sound, close, name, look, photo, quests }) {
    this.quests = quests;
    this.cueOwner = () => WORLD_ESC;
    if (quests) quests.onChange = () => this.refreshQuests();
    this.P = player;
    this.look = look;
    this.bike = bike;
    this.sound = sound;
    this.close = close;
    this.name = name;
    this.photo = photo;
    this.develop = [];
    this.data = load();
    this.open = false;
    this.page = 0;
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
    return {
      st: stats(),
      fish: read('ubcsim.fishbook') || { total: 0, species: {} },
      fungi: read('ubcsim.fungi') || { count: 0, best: {} },
      farming: read('ubcsim.farming') || {},
      farm: read('ubcsim.farm') || {},
      archers: read('ubcsim.archers') || {},
      cairn: read('ubcsim.cairn') || {},
      totem: read('ubcsim.totempong') || {},
      wall: read('ubcsim.stormwall') || {},
      iron: read('ubcsim.stormiron') || {},
      team: read('ubcsim.stormteam') || {},
      trail6: read('ubcsim.trail6') || {},
      trials: read('ubcsim.trials') || {},
      lines: read('ubcsim.lines')?.found || [],
      bigway: read('ubcsim.bigway') || {},
      bluechip: read('ubcsim.bluechip') || {},
      dabao: read('ubcsim.dabao') || {},
      dance: read('ubcsim.dance') || {},
      spin: read('ubcsim.spin') || {},
      choir: read('ubcsim.choir') || {},
    };
  }

  evaluate(quiet) {
    const S = this.snapshot(), now = Date.now(), fresh = [];
    for (const a of acts(S)) {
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
    this.playing = playing;
    if (this.open) this.keys.sync();
    else if (!TOUCH && this.cueCode !== this.openCode()) this.cueSync();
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
    if (this.scanAt <= 0) {
      this.scanAt = 0.5;
      for (const a of acts(this.S)) {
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
    return acts(this.S).find((a) => a.at && (a.at[0] - pos.x) ** 2 + (a.at[1] - pos.z) ** 2 < (a.r || r) ** 2)?.id ?? null;
  }

  build() {
    const root = (this.root = document.createElement('div'));
    root.id = 'notebook';
    root.className = 'ui-print';
    root.hidden = true;
    root.innerHTML = '<div class="nb-book" role="dialog" aria-label="Notebook"><div class="nb-tabs">' + SECTIONS.map(([id, label, color]) => '<button type="button" data-sec="' + id + '" style="--tab:' + color + '">' + label + '<i class="hud-dot" hidden></i></button>').join('') + '</div>'
      + '<div class="nb-page l"></div><div class="nb-page r"></div><button type="button" class="nb-turn prev" aria-label="Previous page"></button><button type="button" class="nb-turn next" aria-label="Next page"></button></div>'
      + '<div class="nb-hands" aria-hidden="true">' + hand('l') + hand('r') + '</div><div class="nb-hint"></div>';
    document.body.append(root);
    this.book = root.querySelector('.nb-book');
    this.left = root.querySelector('.nb-page.l');
    this.right = root.querySelector('.nb-page.r');
    this.hands = root.querySelector('.nb-hands');
    this.keys = new BookKeys(this, 'handbook');
    root.querySelector('.prev').addEventListener('click', () => this.flip(-1));
    root.querySelector('.next').addEventListener('click', () => this.flip(1));
    for (const b of root.querySelectorAll('[data-sec]')) b.addEventListener('click', () => { b.blur(); this.goSection(b.dataset.sec); });
    root.addEventListener('click', (e) => {
      const quest = e.target.closest('[data-quest]');
      if (quest && !this.turning) this.quests.toggle(quest.dataset.quest);
      const g = e.target.closest('[data-go]');
      if (g) this.goPage(this.pages.findIndex((p) => p.key === g.dataset.go));
      const f = e.target.closest('[data-finish]');
      if (f) {
        store.set('rodFinish', store.get('rodFinish', null) === f.dataset.finish ? null : f.dataset.finish);
        this.render();
      }
    });
    closeOnOutside(root, () => this.close());
    onPagesChange(() => { if (this.open && !this.turning) this.render(); });
    let sx = null;
    root.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
    root.addEventListener('touchend', (e) => { if (sx != null) { const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 50) this.flip(dx < 0 ? 1 : -1); } sx = null; });
    const cue = (this.cue = document.createElement('button'));
    cue.id = 'nb-cue';
    cue.type = 'button';
    cue.className = 'hud-btn';
    cue.setAttribute('aria-label', 'Notebook');
    cue.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h11a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6z"/><path d="M9 3v18"/></svg><i></i><kbd class="hud-key"></kbd>';
    cue.addEventListener('click', () => {
      cue.blur();
      this.toQuests = true;
      this.onCue?.();
      this.toQuests = false;
    });
    cue.addEventListener('keydown', (e) => {
      if (['Enter', 'Space'].includes(norm(e.code)) && (e.repeat || e.isComposing || !ownsEsc(this.cueOwner()))) e.preventDefault();
    });
    (document.getElementById('hud-btns') || document.body).append(cue);
    this.dock(null);
    const rebind = () => {
      this.cueCodes = K.bound('handbook').filter((c) => !['Shift', 'Alt', 'Meta', 'Ctrl'].includes(c)).map((code) => ({
        code, conflicts: ACTIONS.filter((a) => a.id !== 'handbook' && K.keys(a.id).includes(code)).map((a) => a.id),
      }));
      this.cueSync();
    };
    rebind();
    K.on(rebind);
  }

  /** Desktop: puts the button beside the quest group the tracker draws (el), or right after Inventory in the top row. */
  dock(el) {
    if (TOUCH) return;
    const cue = this.cue, inv = document.getElementById('inv-btn');
    if (el) {
      if (cue.parentElement !== el) el.append(cue);
    } else if (inv) {
      if (inv.nextElementSibling !== cue) inv.after(cue);
    } else if (cue.parentElement?.id !== 'hud-btns') (document.getElementById('hud-btns') || document.body).append(cue);
  }

  openCode(code) {
    if (!this.playing || this.open || !K.live('handbook') || !this.cueOwner()) return;
    return this.cueCodes.find((c) => (!code || c.code === code) && !c.conflicts.some(K.live))?.code;
  }

  openKey(e) {
    const focus = document.activeElement;
    if (e.type !== 'keydown' || e.repeat || e.isComposing || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || focus?.isContentEditable
      || focus?.matches?.('input, textarea, select') || !this.openCode(norm(e.code)) || !available(this.cue)) return false;
    this.toQuests = true;
    queueMicrotask(() => { this.toQuests = false; });
    return true;
  }

  cueSync() {
    this.cue.classList.toggle('on', this.data.unread.length > 0);
    const code = this.cueCode = !TOUCH && this.openCode(), cap = this.cue.querySelector('kbd');
    cap.hidden = !code;
    cap.innerHTML = code ? keyHtml(code) : '';
    this.cue.title = 'Notebook' + (code ? ' (' + keyName(code) + ')' : '') + (this.data.unread.length ? ' · something new' : '');
  }

  layout() {
    const S = this.S, pages = [], pad = () => { if (pages.length % 2) pages.push({ key: 'blank', sec: pages[pages.length - 1].sec, html: '' }); };
    const list = acts(S);
    pages.push({ key: 'contents', sec: 'todo', html: this.contents(list) });
    pages.push({ key: 'quests', sec: 'quests', html: this.questPage() });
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

  questPage() {
    const entries = this.quests?.entries || [];
    return '<h1>Active quests</h1>' + (entries.length ? entries.map((q) => {
      const on = this.quests.selected === q.id;
      return '<section class="nb-quest"><h2 class="nb-group">' + esc(q.name) + '</h2>'
        + '<p class="nb-note">' + esc(q.step) + '</p>'
        + (q.detail ? '<p class="nb-note">' + esc(q.detail) + (q.at ? ' · ' + esc(q.at) : '') + '</p>' : '')
        + '<div><span>Step ' + (q.index + 1) + ' of ' + q.total + '</span>'
        + '<button type="button" data-quest="' + esc(q.id) + '" class="nb-finish' + (on ? ' on' : '') + '">' + (on ? 'Untrack' : 'Track') + '</button></div></section>';
    }).join('') : '<p class="nb-note">No active quests</p>');
  }

  refreshQuests() {
    if (!this.open || this.turning) return;
    const page = this.pages.find((p) => p.key === 'quests');
    page.html = this.questPage();
    const el = this.pages[this.page] === page ? this.left : !single() && this.pages[this.page + 1] === page ? this.right : null;
    if (!el) return;
    const focus = document.activeElement;
    el.innerHTML = page.html;
    restoreBookFocus(el, focus);
    this.keys.refresh();
  }

  contents(list) {
    const f = this.data.found, n = list.filter((a) => f[a.id]).length;
    return '<p class="nb-owner">Property of<b>' + esc(this.name?.() || 'a UBC student') + '</b></p><p class="nb-worth">' + this.worthLine() + '</p><h1>Things to do</h1><p class="nb-where">' + (n ? 'Plenty more out there.' : 'Nothing written down yet. Go explore.') + '</p><ol class="nb-index">'
      + list.map((a) => '<li class="' + (f[a.id] ? 'on' : '') + '"><button type="button" data-go="a:' + a.id + '" title="' + esc(f[a.id] ? a.name : a.rumour) + '">' + (f[a.id] ? esc(a.name) : '???') + '</button>' + (f[a.id] ? '<em>' + a.stamps.filter((s) => this.data.stamps[s.id]).map(() => icon('star', 'sm')).join('') + '</em>' : '') + '</li>').join('') + '</ol>';
  }

  worthLine() {
    const w = this.worth;
    return w ? 'Net worth <b>' + worthHtml(w.worth) + '</b> · Highest <b>' + worthHtml(w.peak) + '</b>' : '';
  }

  stamp(s, a) {
    const t = this.data.stamps[s.id];
    const tag = a ? 'button' : 'div';
    return '<' + tag + ' class="nb-stamp' + (t ? ' got' : '') + (this.wet.has(s.id) ? ' wet' : '') + '" style="--r:' + ((s.id.length * 37) % 22 - 11) + 'deg"' + (a ? ' type="button" data-item="stamp:' + s.id + '" data-go="a:' + a.id + '"' : '') + '><b>' + esc(s.label) + '</b>' + (t ? '<small>' + day(t) + '</small>' : '') + '</' + tag + '>';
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
      + dexOf(S).map(([name, list]) => '<h2 class="nb-group">' + name + '</h2><div class="nb-dexidx">' + list.map((it) => '<button type="button" class="' + (sp[it.id] ? 'on' : '') + (sp[it.id]?.s ? ' shiny' : '') + '" data-item="fish:' + it.id + '" data-go="' + page.get(it.id) + '" title="' + esc(sp[it.id] ? it.name : '???') + '">' + DEX_NO.get(it.id) + '</button>').join('') + '</div>').join('')
      + '<h2 class="nb-group">Fungi</h2><div class="nb-dexidx">' + FUNGI.map((f, i) => '<button type="button" class="' + (Number.isFinite(fb[f.id]) ? 'on' : '') + '" data-item="fungi:' + f.id + '" data-go="fungi' + Math.floor(i / PER_DEX_PAGE) * PER_DEX_PAGE + '" title="' + esc(Number.isFinite(fb[f.id]) ? f.name : '???') + '">M' + String(i + 1).padStart(2, '0') + '</button>').join('') + '</div>';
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
          (it.kind === 'fish' || it.kind === 'crab' ? 'Caught' : 'Found') + ' <b>' + icon('x', 'sm') + e.n + '</b>' + (e.kg ? ' · best <b>' + fmtKg(e.kg) + '</b>' + (e.cm ? ', ' + e.cm + ' cm' : '') : '') + (e.g ? ' ·\u00a0<span class="nb-cond c' + e.g + '">' + GRADES[e.g] + '</span>' : ''),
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
    const focus = document.activeElement;
    this.layout();
    this.page = this.pageAt(this.page);
    const one = single(), L = this.pages[this.page], R = one ? null : this.pages[this.page + 1];
    this.left.innerHTML = L?.html || '';
    this.right.innerHTML = R?.html || '';
    this.develop = [...new Set([...this.root.querySelectorAll('img[data-photo]')].map((el) => el.dataset.photo))];
    const real = this.pages.filter((p) => p.key !== 'blank');
    this.left.dataset.no = one ? real.indexOf(L) + 1 + ' / ' + real.length : this.page + 1;
    this.right.dataset.no = this.page + 2;
    const sec = L?.sec;
    for (const b of this.root.querySelectorAll('[data-sec]')) b.classList.toggle('on', b.dataset.sec === sec || b.dataset.sec === R?.sec);
    this.root.querySelector('.prev').disabled = this.step(-1) < 0;
    this.root.querySelector('.next').disabled = this.step(1) < 0;
    restoreBookFocus(this.book, focus);
    this.keys.refresh();
    this.seen([L, R]);
  }

  /** Marks the unread entries on the shown pages as read; the tabs keep a dot for sections with unread entries left. */
  seen(shown) {
    const ids = new Set(shown.flatMap((p) => p?.ids || []));
    const left = this.data.unread.filter((id) => !ids.has(id));
    if (left.length !== this.data.unread.length) {
      this.data.unread = left;
      this.save();
    }
    this.cueSync();
    const secs = new Set(this.pages.filter((p) => p.ids?.some((id) => left.includes(id))).map((p) => p.sec));
    for (const b of this.root.querySelectorAll('[data-sec]')) b.querySelector('.hud-dot').hidden = !secs.has(b.dataset.sec);
  }

  /** The first page shown for page i: the left page of its spread, or on one page the nearest written page. */
  pageAt(i) {
    i = Math.max(0, Math.min(this.pages.length - 1, i));
    if (!single()) return i - (i % 2);
    while (i > 0 && this.pages[i]?.key === 'blank') i--;
    return i;
  }

  /** The first page shown after turning one leaf in dir, or -1 at the end of the book. */
  step(dir) {
    let i = this.page + (single() ? dir : 2 * dir);
    while (single() && this.pages[i]?.key === 'blank') i += dir;
    return i >= 0 && i < this.pages.length ? i : -1;
  }

  goPage(i) {
    if (i < 0) return;
    const to = this.pageAt(i);
    if (to === this.page) return;
    this.turn(to > this.page ? 1 : -1, to);
  }

  goSection(id) {
    const fresh = this.pages.findIndex((p) => p.sec === id && p.ids?.some((x) => this.data.unread.includes(x)));
    this.goPage(fresh >= 0 ? fresh : this.pages.findIndex((p) => p.sec === id));
  }

  flip(dir) {
    const to = this.step(dir);
    if (to >= 0) this.turn(dir, to);
  }

  turn(dir, to) {
    if (this.turning) return;
    this.turning = true;
    this.keys.refresh();
    const one = single(), html = (i) => this.pages[i]?.html || '';
    const turn = one ? leaf(dir, dir > 0 ? this.left.innerHTML : html(to)) : leaf(dir, (dir > 0 ? this.right : this.left).innerHTML, html(to + (dir > 0 ? 0 : 1)));
    this.book.append(turn);
    if (!one) {
      this.hands.insertAdjacentHTML('beforeend', hand('sweep ' + (dir > 0 ? 'r' : 'l')));
      this.hands.classList.add(dir > 0 ? 'turn-r' : 'turn-l');
    }
    this.sound?.tick?.();
    this.page = to;
    if (!one) (dir > 0 ? this.right : this.left).innerHTML = html(to + (dir > 0 ? 1 : 0));
    else if (dir > 0) this.left.innerHTML = html(to);
    setTimeout(() => { turn.remove(); this.hands.querySelector('.sweep')?.remove(); this.hands.classList.remove('turn-r', 'turn-l'); this.turning = false; this.render(); }, FLIP_MS);
  }

  onKey(e) {
    return this.keys.onKey(e);
  }

  dress() {
    const L = this.look?.();
    if (L) dressHand(this.root, L);
  }

  show(on, escOwner) {
    if (on === this.open) return;
    this.open = on;
    this.esc = escOwner;
    this.root.hidden = !on;
    if (!on) {
      if (this.root.contains(document.activeElement)) document.activeElement.blur();
      this.wet.clear();
      this.cueSync();
      return;
    }
    this.evaluate(false);
    this.dress();
    this.wet = new Set(this.data.unread);
    this.layout();
    const listed = new Set(this.pages.flatMap((p) => p.ids || []));
    this.data.unread = this.data.unread.filter((id) => listed.has(id));
    const i = this.data.unread.length ? this.pages.findIndex((p) => p.ids?.some((id) => this.wet.has(id))) : -1;
    if (this.toQuests) this.page = this.pageAt(this.pages.findIndex((p) => p.key === 'quests'));
    else if (i >= 0) this.page = this.pageAt(i);
    this.save();
    this.render();
    if (this.wet.size) setTimeout(() => this.sound?.stamp?.(), 350);
    netWorth().then((w) => {
      if (!w) return;
      this.worth = w;
      for (const el of this.root.querySelectorAll('.nb-worth')) el.innerHTML = this.worthLine();
    });
  }
}
