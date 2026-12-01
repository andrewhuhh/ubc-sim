import { LOOT } from './fishloot.js';
import { TRIALS } from './trialroutes.js';
import { BOOKSTORE } from './venuedata.js';
import { balance, owns, money } from './wallet.js';
import { bindings as K } from './bindings.js';

const KEY = 'ubcsim.handbook';
const VERSION = 1;
const POI_R = 14;
const SAVE_EVERY = 5;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const read = (key) => { try { return JSON.parse(localStorage.getItem(key)) ?? null; } catch { return null; } };
const kmh = (v) => Math.round(v * 3.6) + ' km/h';
const km = (m) => (m / 1000).toFixed(m < 10000 ? 2 : 1) + ' km';
const clock = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
const areaOf = (f) => { let a = 0; for (let i = 0; i < f.length; i += 2) { const j = (i + 2) % f.length; a += f[i] * f[j + 1] - f[j] * f[i + 1]; } return Math.abs(a / 2); };
const hours = (s) => (s < 3600 ? Math.round(s / 60) + ' min' : (s / 3600).toFixed(1) + ' h');

const LANDMARKS = new Set(['fountain', 'sculpture', 'totem_pole', 'installation', 'monument', 'statue', 'cairn', 'flagpole', 'artwork', 'bust', 'stone', 'plaque', 'museum', 'attraction']);
const SECTIONS = [
  ['Buildings', (p) => p.kind === 'building'],
  ['Landmarks and art', (p) => LANDMARKS.has(p.kind)],
  ['Viewpoints', (p) => p.kind === 'viewpoint'],
  ['Gardens, parks and beaches', (p) => !['building', 'shop', 'club', 'trial', 'viewpoint'].includes(p.kind) && !LANDMARKS.has(p.kind)],
  ['Food and shops', (p) => p.kind === 'shop'],
  ['Clubs, venues and races', (p) => p.kind === 'club' || p.kind === 'trial'],
];

const MOVES = ['Sprint', 'Jump', 'Double jump', 'Crouch', 'Slide', 'Roll', 'Frontflip', 'Double frontflip', 'Triple frontflip', 'Quad frontflip', 'Bike frontflip', 'Wall jump', 'Climb', 'Mantle', 'Web swing', 'Swim', 'Ride the bike', 'Drive'];

const ACTIVITIES = [
  ['Archery Club', 'ubcsim.archery', (b) => b.total != null && b.total + ' points'],
  ['Sport Shooting Club', 'ubcsim.gunclub', (b) => b.total != null && b.total.toFixed(1) + ' s'],
  ['Engineering Cairn repaint', 'ubcsim.cairn', (b) => b.score != null && b.score + ' points · ' + Math.round((b.cov || 0) * 100) + '% red'],
  ['ICICS Hack Night', 'ubcsim.hackathon', (b) => b.score != null && b.score + ' points · ' + (b.fixed || 0) + ' fixed'],
  ['UBC Dance Club', 'ubcsim.dance', (b) => b.score != null && b.score + (b.grade ? ' · grade ' + b.grade : '')],
  ['Blue Chip Cookies shift', 'ubcsim.bluechip', (b) => b.tips != null && money(b.tips) + ' tips · ' + (b.served || 0) + ' served'],
  ['Totem Park ping-pong', 'ubcsim.totempong', (b) => b.played && (b.wins || 0) + ' of ' + b.played + ' won · rally ' + (b.rally || 0)],
  ['Storm the Wall', 'ubcsim.stormwall', (b) => b.t != null && clock(b.t)],
  ['Wreck Beach Trail 6', 'ubcsim.trail6', (b) => b.times?.length && clock(b.times[0].t)],
  ...TRIALS.map((t) => [t.name, 'ubcsim.trials', (b) => b?.[t.id]?.t != null && clock(b[t.id].t / 1000)]),
  ['Fountain hop', 'ubcsim.hopBest', (b) => typeof b === 'number' && (b / 1000).toFixed(1) + ' s'],
  ['UBC Farm harvest', 'ubcsim.farm', (b) => b.best && b.best + ' harvested'],
];

const RECORDS = [
  ['foot', 'Top speed on foot', kmh],
  ['bike', 'Top speed on a bike', kmh],
  ['drive', 'Top speed driving', kmh],
  ['fall', 'Fastest fall', kmh],
  ['air', 'Longest airtime', (v) => v.toFixed(1) + ' s'],
  ['drop', 'Biggest drop', (v) => v.toFixed(1) + ' m'],
  ['high', 'Highest point', (v) => Math.round(v) + ' m above sea level'],
  ['slide', 'Longest slide', (v) => v.toFixed(1) + ' m'],
  ['combo', 'Biggest trick combo', (v) => Math.round(v) + ' points'],
];
const TOTALS = [['foot', 'On foot', km], ['bike', 'Biked', km], ['drive', 'Driven', km], ['swim', 'Swum', km], ['time', 'Time on campus', hours]];

export class Handbook {
  constructor({ places, player, bike, trav, close, toast }) {
    this.P = player;
    this.bike = bike;
    this.trav = trav;
    this.close = close;
    this.toast = toast;
    this.places = places.map((p) => ({ ...p, r: p.kind === 'building' ? Math.sqrt((p.size || 0) / Math.PI) + 6 : p.poly ? Math.max(POI_R, Math.sqrt(areaOf(p.poly) / Math.PI)) : POI_R }));
    this.data = this.load();
    this.tab = 'campus';
    this.open = false;
    this.scanAt = 0;
    this.saveAt = 0;
    this.dirty = false;
    this.peak = null;
    this.slideFrom = null;
    this.last = null;
    this.build();
    addEventListener('pagehide', () => this.save());
  }

  load() {
    const v = read(KEY);
    if (v && v.v === VERSION) return { v: VERSION, seen: v.seen || {}, moves: v.moves || {}, rec: v.rec || {}, tot: v.tot || {} };
    return { v: VERSION, seen: {}, moves: {}, rec: {}, tot: {} };
  }

  save() {
    if (!this.dirty) return;
    this.dirty = false;
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch {}
  }

  move(name) {
    if (this.data.moves[name]) return;
    this.data.moves[name] = Date.now();
    this.dirty = true;
    if (MOVES.includes(name)) this.toast('Handbook · new move: ' + name, 1800);
    if (this.open) this.render();
  }

  best(key, v) {
    if (!(v > (this.data.rec[key] ?? -Infinity))) return;
    this.data.rec[key] = v;
    this.dirty = true;
  }

  add(key, v) {
    if (!(v > 0)) return;
    this.data.tot[key] = (this.data.tot[key] || 0) + v;
    this.dirty = true;
  }

  update(dt, playing) {
    if (!playing) return;
    const { P, bike, trav } = this, D = P.driving;
    const hs = Math.hypot(P.vel.x, P.vel.z), pos = P.pos;
    const step = this.last ? Math.min(30 * dt, Math.hypot(pos.x - this.last.x, pos.z - this.last.z)) : 0;
    this.last = { x: pos.x, z: pos.z };
    this.add('time', dt);
    if (D) {
      this.best('drive', Math.abs(D.speed));
      this.add('drive', step);
      this.move('Drive');
    } else if (P.riding) {
      this.best('bike', Math.abs(bike.speed));
      this.add('bike', step);
      this.move('Ride the bike');
    } else if (P.swimming) {
      this.add('swim', step);
      this.move('Swim');
    } else {
      this.best('foot', hs);
      this.add('foot', step);
    }
    this.best('fall', -P.vel.y);
    this.best('high', pos.y);
    this.best('combo', trav.combo.score);
    if (!P.grounded && !P.swimming && !D) {
      this.best('air', P.air || 0);
      this.peak = Math.max(this.peak ?? pos.y, pos.y);
      if ((P.air || 0) > 0.12) this.move('Jump');
    } else if (this.peak != null) {
      this.best('drop', this.peak - pos.y);
      this.peak = null;
    }
    if (P.slide > 0.5) {
      this.slideFrom ??= { x: pos.x, z: pos.z };
      this.best('slide', Math.hypot(pos.x - this.slideFrom.x, pos.z - this.slideFrom.z));
      this.move('Slide');
    } else this.slideFrom = null;
    if (P.crouch > 0.5 && !(P.slide > 0.5)) this.move('Crouch');
    if (P.climbing) this.move('Climb');
    if (trav.mantle) this.move('Mantle');
    if (trav.rope) this.move('Web swing');
    if (trav.jumps === 0 && !P.grounded && this.P.air > 0.3) this.move('Double jump');
    if (!P.riding && !D && P.grounded && hs > 6.5) this.move('Sprint');

    this.scanAt -= dt;
    if (this.scanAt <= 0) {
      this.scanAt = 0.5;
      for (const p of this.places) {
        if (this.data.seen[p.name]) continue;
        const dx = p.x - pos.x, dz = p.z - pos.z;
        if (dx * dx + dz * dz > p.r * p.r) continue;
        this.data.seen[p.name] = Date.now();
        this.dirty = true;
        this.toast('Handbook · visited ' + p.name, 1800);
        if (this.open) this.render();
      }
    }
    this.saveAt -= dt;
    if (this.saveAt <= 0) {
      this.saveAt = SAVE_EVERY;
      this.save();
    }
  }

  build() {
    const root = (this.root = document.createElement('div'));
    root.id = 'handbook';
    root.hidden = true;
    const tabs = [['campus', 'Places'], ['activities', 'Activities'], ['collections', 'Items'], ['moves', 'Moves'], ['records', 'Records']];
    root.innerHTML = '<aside class="ui-panel hb-panel" aria-label="Student handbook"><header class="ui-panel-head"><h2>Student handbook</h2><button class="ui-btn icon ghost" type="button" title="Close" aria-label="Close handbook">&times;</button></header>'
      + '<div class="hb-total"></div><div class="ui-tabs">' + tabs.map(([id, label]) => '<button type="button" data-tab="' + id + '">' + label + '</button>').join('') + '</div>'
      + '<div class="ui-panel-body hb-body"></div></aside>';
    document.body.append(root);
    this.totalEl = root.querySelector('.hb-total');
    this.body = root.querySelector('.hb-body');
    this.tabs = [...root.querySelectorAll('[data-tab]')];
    root.querySelector('.ui-panel-head button').addEventListener('click', () => this.close());
    for (const b of this.tabs) b.addEventListener('click', () => { b.blur(); this.tab = b.dataset.tab; this.render(); });
  }

  show(on) {
    if (on === this.open) return;
    this.open = on;
    this.root.hidden = !on;
    if (on) this.render();
  }

  chapters() {
    const seen = this.data.seen;
    const campus = SECTIONS.map(([name, test]) => {
      const list = this.places.filter(test);
      return { name, list, n: list.filter((p) => seen[p.name]).length };
    });
    const activities = ACTIVITIES.map(([name, key, fmt]) => {
      const b = read(key);
      const best = b == null ? false : fmt(b);
      return { name, best };
    });
    const fish = read('ubcsim.fishbook')?.species || {}, fungi = read('ubcsim.fungi') || {};
    const merch = BOOKSTORE.items || [];
    const collections = [
      { name: 'Fish dex', n: Object.keys(fish).length, of: LOOT.length, note: (read('ubcsim.fishbook')?.total || 0) + ' caught · open with ' + K.hint('book') },
      { name: 'Fungi', n: Object.keys(fungi.best || {}).length, of: null, note: (fungi.count || 0) + ' harvested' },
      { name: 'Bookstore merch', n: merch.filter((m) => owns(m.id)).length, of: merch.length, note: merch.filter((m) => owns(m.id)).map((m) => m.name).join(', ') || 'Nothing yet' },
    ];
    return { campus, activities, collections };
  }

  render() {
    const c = this.chapters(), d = this.data;
    const places = c.campus.reduce((s, x) => s + x.list.length, 0), visited = c.campus.reduce((s, x) => s + x.n, 0);
    const done = c.activities.filter((a) => a.best).length, moves = MOVES.filter((m) => d.moves[m]).length;
    const total = places + c.activities.length + MOVES.length, have = visited + done + moves;
    this.totalEl.innerHTML = '<b>' + Math.floor((have / Math.max(1, total)) * 100) + '%</b> complete<span>' + visited + ' / ' + places + ' places</span><span>' + done + ' / ' + c.activities.length + ' activities</span><span>' + moves + ' / ' + MOVES.length + ' moves</span>';
    for (const b of this.tabs) b.classList.toggle('on', b.dataset.tab === this.tab);
    const bar = (n, of) => '<span class="hb-bar"><i style="width:' + ((n / Math.max(1, of)) * 100).toFixed(1) + '%"></i></span>';
    const row = (name, side, on = true, note = '') => '<div class="hb-row' + (on ? '' : ' off') + '"><div class="hb-main"><b>' + name + '</b>' + (note ? '<span>' + note + '</span>' : '') + '</div><div class="hb-side">' + side + '</div></div>';
    let html = '';
    if (this.tab === 'campus') {
      html = c.campus.map((s) => '<details class="hb-sec"><summary><b>' + s.name + '</b><span>' + s.n + ' / ' + s.list.length + '</span>' + bar(s.n, s.list.length) + '</summary>'
        + s.list.map((p) => (d.seen[p.name] ? row(esc(p.name), '✓') : row('???', '', false, esc(p.kind.replace('_', ' '))))).join('') + '</details>').join('');
    } else if (this.tab === 'activities') {
      html = c.activities.map((a) => row(esc(a.name), a.best ? esc(a.best) : 'Not yet', !!a.best)).join('');
    } else if (this.tab === 'collections') {
      html = c.collections.map((x) => row(x.name, x.n + (x.of ? ' / ' + x.of : ''), x.n > 0, esc(x.note))).join('') + row('UBCcard', money(balance()));
    } else if (this.tab === 'moves') {
      html = MOVES.map((m) => (d.moves[m] ? row(m, '✓') : row('???', '', false, 'Not landed yet'))).join('');
    } else {
      html = '<h3 class="ui-h">Records</h3>' + RECORDS.map(([k, name, fmt]) => row(name, d.rec[k] != null && d.rec[k] > 0 ? fmt(d.rec[k]) : '—', d.rec[k] > 0)).join('')
        + '<h3 class="ui-h">Lifetime</h3>' + TOTALS.map(([k, name, fmt]) => row(name, fmt(d.tot[k] || 0))).join('');
    }
    this.body.innerHTML = html;
  }
}
