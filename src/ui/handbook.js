import { LOOT } from '../activities/fishing/fishloot.js';
import { TRIALS } from '../activities/trials/trialroutes.js';
import { BOOKSTORE } from '../activities/venues/venuedata.js';
import { balance, owns, money } from '../economy/wallet.js';
import { bindings as K } from '../core/bindings.js';
import { INTERIORS } from '../interiors/interiors.js';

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
const dateFmt = new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric' });
const day = (t) => (t ? dateFmt.format(t) : '');

const svg = (d) => '<svg viewBox="0 0 24 24" aria-hidden="true">' + d + '</svg>';
const ICON = {
  building: svg('<path d="M4 20V8l8-4 8 4v12M4 20h16M9 20v-5h6v5M8 10h2M14 10h2"/>'),
  landmark: svg('<path d="M12 3l2.5 5 5.5.8-4 3.9 1 5.5-5-2.7-5 2.7 1-5.5-4-3.9 5.5-.8z"/>'),
  viewpoint: svg('<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/>'),
  garden: svg('<path d="M12 21v-8M12 13c-4 0-6-3-6-7 4 0 6 3 6 7zM12 11c0-4 2.5-6 6-6 0 4-2.5 6-6 6z"/>'),
  shop: svg('<path d="M4 9l1.5-5h13L20 9M4 9h16v11H4zM4 9c0 2 3.2 2 4 0 .8 2 3.2 2 4 0 .8 2 3.2 2 4 0 .8 2 4 2 4 0M10 20v-5h4v5"/>'),
  venue: svg('<path d="M5 21V4M5 4h12l-2.5 4L17 12H5"/>'),
  activity: svg('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/>'),
  move: svg('<path d="M5.2 15.5A7.5 7.5 0 1 0 6 7.2"/><path d="M5 3.5v4h4"/>'),
  item: svg('<path d="M4 8l8-4 8 4-8 4zM4 8v8l8 4 8-4V8M12 12v8"/>'),
  record: svg('<path d="M7 4h10v4a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 13v4M8 20h8"/>'),
};

const LANDMARKS = new Set(['fountain', 'sculpture', 'totem_pole', 'installation', 'monument', 'statue', 'cairn', 'flagpole', 'artwork', 'bust', 'stone', 'plaque', 'museum', 'attraction']);
const typeOf = (p) => (p.kind === 'building' ? 'building' : LANDMARKS.has(p.kind) ? 'landmark' : p.kind === 'viewpoint' ? 'viewpoint' : p.kind === 'shop' ? 'shop' : p.kind === 'club' || p.kind === 'trial' ? 'venue' : 'garden');
const TYPES = [['all', 'All'], ['building', 'Buildings'], ['landmark', 'Landmarks'], ['viewpoint', 'Views'], ['garden', 'Outdoors'], ['shop', 'Shops'], ['venue', 'Venues']];
const KIND_LABEL = { building: 'Building', landmark: 'Landmark', viewpoint: 'Viewpoint', garden: 'Outdoors', shop: 'Shop', venue: 'Club or venue' };

const AREAS = [
  ['North Campus', -950, -1050],
  ['Main Mall', -700, -720],
  ['University Boulevard', -380, -760],
  ['West Mall and Marine Drive', -850, -300],
  ['East Mall and Health Sciences', -120, -330],
  ['South Main Mall', -330, -30],
  ['Totem Park and Vanier', -640, 150],
  ['Thunderbird and Acadia', 380, -80],
  ['Botanical Garden', -250, 680],
  ['Wesbrook Village', 680, 620],
  ['South Campus and the Farm', 520, 1250],
];
const BEACHES = 'The beaches';
const areaFor = (p) => {
  if (p.kind === 'sand' || /beach/i.test(p.name)) return BEACHES;
  let best = AREAS[0][0], bd = Infinity;
  for (const [name, x, z] of AREAS) {
    const d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < bd) { bd = d; best = name; }
  }
  return best;
};
const AREA_ORDER = [...AREAS.map((a) => a[0]), BEACHES];

const MOVES = ['Sprint', 'Jump', 'Double jump', 'Crouch', 'Slide', 'Roll', 'Frontflip', 'Double frontflip', 'Triple frontflip', 'Quad frontflip', 'Bike frontflip', 'Wall jump', 'Climb', 'Mantle', 'Web swing', 'Swim', 'Ride the bike', 'Drive'];

const ACTIVITIES = [
  ['Archery Club', 'UBC Archery Club', 'ubcsim.archery', (b) => b.total != null && b.total + ' points'],
  ['Sport Shooting Club', 'UBC Sport Shooting Club', 'ubcsim.gunclub', (b) => b.total != null && b.total.toFixed(1) + ' s'],
  ['Engineering Cairn', 'Engineering Cairn', 'ubcsim.cairn', (b) => b.score != null && b.score + ' points · ' + Math.round((b.cov || 0) * 100) + '% red'],
  ['ICICS Hack Night', 'ICICS Hack Night', 'ubcsim.hackathon', (b) => b.score != null && b.score + ' points · ' + (b.fixed || 0) + ' fixed'],
  ...(INTERIORS ? [
    ['UBC Dance Club', 'UBC Dance Club', 'ubcsim.dance', (b) => b.score != null && b.score + (b.grade ? ' · grade ' + b.grade : '')],
    ['Blue Chip Cookies', 'Blue Chip Cookies', 'ubcsim.bluechip', (b) => b.tips != null && money(b.tips) + ' tips · ' + (b.served || 0) + ' served'],
  ] : []),
  ['Totem Park ping-pong', 'Totem Park Residence', 'ubcsim.totempong', (b) => b.played && (b.wins || 0) + ' of ' + b.played + ' won'],
  ['Storm the Wall', 'Storm the Wall', 'ubcsim.stormwall', (b) => b.t != null && clock(b.t)],
  ['Wreck Beach Trail 6', 'Wreck Beach Trail 6', 'ubcsim.trail6', (b) => b.times?.length && clock(b.times[0].t)],
  ...TRIALS.map((t) => [t.name, t.name, 'ubcsim.trials', (b) => b?.[t.id]?.t != null && clock(b[t.id].t / 1000)]),
  ['Fountain hop', 'Martha Piper Fountain', 'ubcsim.hopBest', (b) => typeof b === 'number' && (b / 1000).toFixed(1) + ' s'],
  ['UBC Farm harvest', 'UBC Farm', 'ubcsim.farm', (b) => b.best && b.best + ' harvested'],
];

const RECORDS = [
  ['foot', 'Top speed on foot', kmh],
  ['bike', 'Top speed on a bike', kmh],
  ['drive', 'Top speed driving', kmh],
  ['fall', 'Fastest fall', kmh],
  ['air', 'Longest airtime', (v) => v.toFixed(1) + ' s'],
  ['drop', 'Biggest drop', (v) => v.toFixed(1) + ' m'],
  ['high', 'Highest point', (v) => Math.round(v) + ' m'],
  ['slide', 'Longest slide', (v) => v.toFixed(1) + ' m'],
];
const FUN = [['speed', 'Fun mode top speed', kmh], ['air', 'Fun mode longest airtime', (v) => v.toFixed(1) + ' s']];
const TOTALS = [['foot', 'On foot', km], ['bike', 'Biked', km], ['drive', 'Driven', km], ['swim', 'Swum', km], ['time', 'Time on campus', hours]];

export class Handbook {
  constructor({ places, player, bike, trav, close, toast, locate }) {
    this.P = player;
    this.bike = bike;
    this.trav = trav;
    this.close = close;
    this.toast = toast;
    this.locate = locate;
    this.places = places.map((p) => ({ ...p, type: typeOf(p), area: areaFor(p), r: p.kind === 'building' ? Math.sqrt((p.size || 0) / Math.PI) + 6 : p.poly ? Math.max(POI_R, Math.sqrt(areaOf(p.poly) / Math.PI)) : POI_R }))
      .sort((a, b) => AREA_ORDER.indexOf(a.area) - AREA_ORDER.indexOf(b.area) || a.name.localeCompare(b.name));
    this.places.forEach((p, i) => { p.no = String(i + 1).padStart(3, '0'); });
    this.byName = new Map(this.places.map((p) => [p.name, p]));
    this.data = this.load();
    this.tab = 'places';
    this.filter = 'all';
    this.showMap = false;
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
    const d = { v: VERSION, seen: {}, moves: {}, rec: {}, recAt: {}, tot: {} };
    if (v && v.v === VERSION) for (const k of ['seen', 'moves', 'rec', 'recAt', 'tot']) d[k] = v[k] || {};
    return d;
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
    this.data.recAt[key] = Date.now();
    this.dirty = true;
  }

  add(key, v) {
    if (!(v > 0)) return;
    this.data.tot[key] = (this.data.tot[key] || 0) + v;
    this.dirty = true;
  }

  unvisited() {
    return this.showMap ? this.places.filter((p) => !this.data.seen[p.name] && (this.filter === 'all' || p.type === this.filter)) : [];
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
    if (trav.jumps === 0 && !P.grounded && P.air > 0.3) this.move('Double jump');
    if (!P.riding && !D && P.grounded && P.sprinting && hs > trav.gait.walk) this.move('Sprint');

    this.scanAt -= dt;
    if (this.scanAt <= 0) {
      this.scanAt = 0.5;
      for (const p of this.places) {
        if (this.data.seen[p.name]) continue;
        const dx = p.x - pos.x, dz = p.z - pos.z;
        if (dx * dx + dz * dz > p.r * p.r) continue;
        this.data.seen[p.name] = Date.now();
        this.dirty = true;
        this.toast('Handbook · #' + p.no + ' ' + p.name, 1800);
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
    const tabs = [['places', 'Places'], ['activities', 'Activities'], ['items', 'Items'], ['moves', 'Moves'], ['records', 'Records']];
    root.innerHTML = '<aside class="ui-panel hb-panel" aria-label="Student handbook"><header class="ui-panel-head"><h2>Student handbook</h2><button class="ui-btn icon ghost" type="button" title="Close" aria-label="Close handbook">&times;</button></header>'
      + '<div class="hb-head"></div><div class="ui-tabs">' + tabs.map(([id, label]) => '<button type="button" data-tab="' + id + '">' + label + '</button>').join('') + '</div>'
      + '<div class="ui-panel-body hb-body"></div></aside>';
    document.body.append(root);
    this.head = root.querySelector('.hb-head');
    this.body = root.querySelector('.hb-body');
    this.tabs = [...root.querySelectorAll('[data-tab]')];
    root.querySelector('.ui-panel-head button').addEventListener('click', () => this.close());
    for (const b of this.tabs) b.addEventListener('click', () => { b.blur(); this.tab = b.dataset.tab; this.body.scrollTop = 0; this.render(); });
    this.body.addEventListener('click', (e) => {
      const f = e.target.closest('[data-filter]');
      if (f) { this.filter = f.dataset.filter; this.render(); return; }
      if (e.target.closest('[data-showmap]')) { this.showMap = !this.showMap; this.render(); return; }
      const c = e.target.closest('[data-at]');
      if (c) {
        const p = this.byName.get(c.dataset.at) || this.places.find((x) => x.name.startsWith(c.dataset.at));
        if (p) this.locate(p);
      }
    });
    this.body.addEventListener('toggle', (e) => {
      const d = e.target.closest?.('details[data-area]');
      if (d) (this.opened ??= new Set())[d.open ? 'add' : 'delete'](d.dataset.area);
    }, true);
  }

  show(on) {
    if (on === this.open) return;
    this.open = on;
    this.root.hidden = !on;
    if (on) {
      this.here = areaFor({ x: this.P.pos.x, z: this.P.pos.z, name: '', kind: '' });
      this.render();
    }
  }

  activities() {
    return ACTIVITIES.map(([name, at, key, fmt]) => {
      const b = read(key);
      return { name, at, best: b == null ? false : fmt(b) };
    });
  }

  render() {
    const d = this.data, acts = this.activities();
    const visited = this.places.filter((p) => d.seen[p.name]).length, done = acts.filter((a) => a.best).length, moves = MOVES.filter((m) => d.moves[m]).length;
    const total = this.places.length + acts.length + MOVES.length, pct = Math.floor(((visited + done + moves) / Math.max(1, total)) * 100);
    this.head.innerHTML = '<div class="hb-ring" style="--p:' + pct + '"><b>' + pct + '%</b></div><div class="hb-stats">'
      + '<span><b>' + visited + '</b> / ' + this.places.length + ' places</span><span><b>' + done + '</b> / ' + acts.length + ' activities</span><span><b>' + moves + '</b> / ' + MOVES.length + ' moves</span></div>';
    for (const b of this.tabs) b.classList.toggle('on', b.dataset.tab === this.tab);
    const bar = (n, of) => '<span class="hb-bar"><i style="width:' + ((n / Math.max(1, of)) * 100).toFixed(1) + '%"></i></span>';
    const cell = ({ type, on, no, title, sub, at, tip }) => '<button type="button" class="hb-cell k-' + type + (on ? '' : ' unk') + '"' + (at ? ' data-at="' + esc(at) + '"' : '') + ' title="' + esc(tip || '') + '">'
      + (no ? '<span class="hb-no">#' + no + '</span>' : '') + '<span class="hb-ico">' + ICON[type] + '</span><b>' + (on ? esc(title) : '???') + '</b><small>' + esc(sub || '') + '</small></button>';
    let html = '';
    if (this.tab === 'places') {
      html = '<div class="hb-filters">' + TYPES.map(([id, label]) => '<button type="button" class="ui-chip' + (this.filter === id ? ' on' : '') + '" data-filter="' + id + '">' + label + '</button>').join('')
        + '<button type="button" class="ui-chip hb-map' + (this.showMap ? ' on' : '') + '" data-showmap>' + (this.showMap ? 'Unvisited on map ✓' : 'Show unvisited on map') + '</button></div>';
      const list = this.places.filter((p) => this.filter === 'all' || p.type === this.filter);
      for (const area of AREA_ORDER) {
        const ps = list.filter((p) => p.area === area);
        if (!ps.length) continue;
        const n = ps.filter((p) => d.seen[p.name]).length, open = this.opened ? this.opened.has(area) : area === this.here;
        html += '<details class="hb-area" data-area="' + esc(area) + '"' + (open ? ' open' : '') + '><summary><b>' + esc(area) + (area === this.here ? ' <em>you are here</em>' : '') + '</b><span>' + n + ' / ' + ps.length + '</span>' + bar(n, ps.length) + '</summary><div class="hb-grid">'
          + ps.map((p) => cell({ type: p.type, on: d.seen[p.name], no: p.no, title: p.name, sub: d.seen[p.name] ? day(d.seen[p.name]) : KIND_LABEL[p.type], at: p.name, tip: d.seen[p.name] ? p.name + ' · first visited ' + day(d.seen[p.name]) : 'Not visited yet · click to show on the map' })).join('')
          + '</div></details>';
      }
    } else if (this.tab === 'activities') {
      html = '<div class="hb-grid wide">' + acts.map((a) => cell({ type: 'activity', on: true, title: a.name, sub: a.best || 'Not yet', at: a.at, tip: 'Show on the map' }).replace('hb-cell', 'hb-cell' + (a.best ? '' : ' todo'))).join('') + '</div>';
    } else if (this.tab === 'items') {
      const fb = read('ubcsim.fishbook'), fungi = read('ubcsim.fungi') || {}, merch = BOOKSTORE.items || [];
      const fish = Object.keys(fb?.species || {}).length, owned = merch.filter((m) => owns(m.id));
      html = '<div class="hb-tiles">'
        + '<div class="hb-tile"><span class="hb-ico">' + ICON.item + '</span><b>' + fish + ' / ' + LOOT.length + '</b><span>Fish dex</span><small>' + (fb?.total || 0) + ' caught · ' + K.hint('book') + '</small></div>'
        + '<div class="hb-tile"><span class="hb-ico">' + ICON.garden + '</span><b>' + Object.keys(fungi.best || {}).length + '</b><span>Fungi species</span><small>' + (fungi.count || 0) + ' harvested</small></div>'
        + (INTERIORS ? '<div class="hb-tile"><span class="hb-ico">' + ICON.shop + '</span><b>' + owned.length + ' / ' + merch.length + '</b><span>Bookstore merch</span><small>' + esc(owned.map((m) => m.name).join(', ') || 'Nothing yet') + '</small></div>' : '')
        + '<div class="hb-tile"><span class="hb-ico">' + ICON.record + '</span><b>' + money(balance()) + '</b><span>Meal plan</span><small>Earn it at clubs and by selling to shopkeepers</small></div></div>';
    } else if (this.tab === 'moves') {
      html = '<div class="hb-grid">' + MOVES.map((m, i) => cell({ type: 'move', on: d.moves[m], no: String(i + 1).padStart(2, '0'), title: m, sub: d.moves[m] ? day(d.moves[m]) : 'Not landed yet', tip: d.moves[m] ? 'First landed ' + day(d.moves[m]) : m })).join('') + '</div>';
    } else {
      const B = this.trav.bests, recs = [...RECORDS.map(([k, name, fmt]) => [d.rec[k], d.recAt[k], name, fmt]), ...FUN.map(([k, name, fmt]) => [B[k], B[k + 'At'], name, fmt])];
      html = '<div class="hb-tiles">' + recs.map(([v, at, name, fmt]) => '<div class="hb-tile' + (v > 0 ? '' : ' unk') + '"><b>' + (v > 0 ? fmt(v) : '—') + '</b><span>' + name + '</span><small>' + (v > 0 ? 'Set ' + day(at) : 'Not set yet') + '</small></div>').join('') + '</div><h3 class="ui-h">Lifetime</h3><div class="hb-tiles">' + TOTALS.map(([k, name, fmt]) => '<div class="hb-tile"><b>' + fmt(d.tot[k] || 0) + '</b><span>' + name + '</span></div>').join('') + '</div>';
    }
    this.body.innerHTML = html;
  }
}
