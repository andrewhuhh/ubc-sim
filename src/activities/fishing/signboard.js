import { LOOT, BY_ID, TIERS, TIER_COLORS, conditions, fmtKg } from './fishloot.js';
import { SKETCH, fishSketch } from '../../ui/notebook/sketches.js';
import { fishRecords } from '../../net/fishrecords.js';
import { serverNow } from '../../net/account.js';
import { bindings as K } from '../../core/bindings.js';
import { pushEsc, popEsc, unlockPointer } from '../../core/escape.js';
import { icon } from '../../ui/kit/icons.js';
import { single, onPagesChange, closeOnOutside, leaf } from '../../ui/kit/book.js';

// The field guide at a fishing spot: a booklet on the sign post, opened with E into a paged book drawn like the
// notebook (style.css .nb-*). Spread one is the spot (its conditions now, how many of its species you have caught)
// and its records (server/fishboard.js); then its best times (the spot's hidden windows from fishzones.js and the
// shared rules of tierWeights in fishloot.js, as boosted tiers); then every species that bites there, sketched,
// with the conditions it needs or favours. Icons stand in for words; titles name them. It reads as a printed manual
// someone has written in: the fixed content is printed (serif, header bands, rules), and what changes (records,
// your caught count and ticks, today's conditions, what holds now) is in handwriting (.fg-hand).

/** Walking this far (m) from the sign closes the guide. */
const LEAVE = 4;
const BOOST = 1.5;
const PER_FISH_PAGE = 9;
const COND = {
  day: ['sun', 'Day'], night: ['moon', 'Night'], twilight: ['cloud-sun', 'Dawn and dusk'], dawn: ['cloud-sun', 'Dawn'], dusk: ['cloud-moon', 'Dusk'],
  clear: ['sun', 'Clear'], cloudy: ['cloud', 'Overcast'], rain: ['cloud-rain', 'Rain'], fog: ['cloud-fog', 'Fog'], snow: ['cloud-snow', 'Snow'],
  lowTide: ['waves', 'Low tide'], highTide: ['waves', 'High tide'], spring: ['sprout', 'Spring'], summer: ['flame', 'Summer'], fall: ['leaf', 'Fall'], winter: ['cloud-snow', 'Winter'],
  oddYear: ['hourglass', 'Odd years'], perfect: ['target', 'Long cast'],
  meteors: ['moon-star', 'Meteor shower'], aurora: ['sparkles', 'Aurora'], bioglow: ['waves', 'Glowing water'], snowfall: ['cloud-snow', 'Snowfall'],
};
const KIND = { pond: 'Freshwater pond', sand: 'Sandy beach', rock: 'Rocky shore' };
/** The rules every spot shares (tierWeights, bitePlan): the tiers each raises, and whether bites come sooner. */
const SHARED = [[['night'], [3, 4]], [['twilight'], [2, 3], true], [['rain'], [1], true], [['perfect'], [2, 3, 4]]];
const RECORDS = [['big', 'trophy', 'Largest'], ['small', 'search', 'Smallest'], ['rare', 'crown', 'Rarest']];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const cond = (t, cls = '') => '<i class="fg-c ' + cls + '" title="' + COND[t][1] + '">' + icon(COND[t][0], 'sm') + (t === 'lowTide' ? icon('arrow-down', 'sm') : t === 'highTide' ? icon('arrow-up', 'sm') : '') + '</i>';
const pips = (tiers) => '<span class="fg-pips">' + tiers.map((t) => '<b style="--tier: ' + TIER_COLORS[t] + '" title="More ' + TIERS[t] + '"></b>').join('') + '</span>';
const sketch = (it) => '<div class="nb-drawing inked">' + fishSketch(it) + '</div>';
const band = (title) => '<header class="fg-band"><span>UBC Angling</span><b>' + title + '</b></header>';

/** Every species that can ever bite at the spot, whatever the hour or weather: no junk, treasure, trash or Fabled. */
export const speciesAt = (zone) => LOOT.filter((it) => it.kind !== 'junk' && it.kind !== 'treasure' && !it.trash && !it.band && (it.water === 'both' || it.water === (zone.fresh ? 'fresh' : 'sea')) && (!it.where || it.where.includes(zone.id)));

export class SignBoard {
  /** ctx: { player, weather(): kind, book(): fishbook, resume(), sound } */
  constructor(ctx) {
    this.ctx = ctx;
    this.open = false;
    this.sign = null;
    this.page = 0;
    this.esc = () => this.close();
    const root = (this.root = document.createElement('div'));
    root.id = 'fish-guide';
    root.className = 'ui-print';
    root.hidden = true;
    root.innerHTML = '<div class="nb-book" role="dialog" aria-label="Field guide"><div class="nb-page l"></div><div class="nb-page r"></div><button type="button" class="nb-turn prev" aria-label="Previous page"></button><button type="button" class="nb-turn next" aria-label="Next page"></button></div><div class="nb-hint"></div>';
    document.body.append(root);
    this.book = root.querySelector('.nb-book');
    this.left = root.querySelector('.nb-page.l');
    this.right = root.querySelector('.nb-page.r');
    root.querySelector('.prev').addEventListener('click', () => this.flip(-1));
    root.querySelector('.next').addEventListener('click', () => this.flip(1));
    closeOnOutside(root, () => this.close());
    onPagesChange(() => { if (this.open && !this.turning) this.render(); });
    let sx = null;
    root.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
    root.addEventListener('touchend', (e) => { if (sx != null) { const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 50) this.flip(dx < 0 ? 1 : -1); } sx = null; });
    addEventListener('keydown', (e) => {
      if (!this.open || ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target?.tagName)) return;
      const dir = e.code === 'ArrowRight' || K.is(e, 'right') ? 1 : e.code === 'ArrowLeft' || K.is(e, 'left') ? -1 : 0;
      if (!dir && !K.is(e, 'interact')) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      if (e.repeat) return;
      if (dir) this.flip(dir);
      else this.close();
    }, true);
  }

  show(sign) {
    this.sign = sign;
    this.open = true;
    this.page = 0;
    this.records = undefined;
    this.root.hidden = false;
    pushEsc(this.esc);
    unlockPointer();
    this.render();
    fishRecords(sign.zone.id).then((r) => {
      if (this.sign !== sign) return;
      this.records = r;
      if (this.open && !this.turning) this.render();
    });
  }

  close(quiet) {
    if (!this.open) return;
    this.open = false;
    this.sign = null;
    this.root.hidden = true;
    this.book.querySelector('.nb-leaf')?.remove();
    this.turning = false;
    popEsc(this.esc);
    if (!quiet) this.ctx.resume?.();
  }

  update() {
    if (!this.open) return;
    const P = this.ctx.player.pos;
    if (Math.hypot(P.x - this.sign.x, P.z - this.sign.z) > LEAVE) this.close(true);
  }

  pages() {
    const zone = this.sign.zone, now = conditions(zone, this.ctx.weather(), serverNow());
    const list = speciesAt(zone).sort((a, b) => a.tier - b.tier || a.name.localeCompare(b.name));
    const book = this.ctx.book()?.species || {}, here = (it) => !!book[it.id]?.w?.includes(zone.name);
    const pages = [this.spotPage(zone, now, list.filter(here).length, list.length), this.recordsPage(), this.timesPage(zone, now)];
    const n = Math.ceil(list.length / PER_FISH_PAGE);
    for (let i = 0; i < n; i++) pages.push(this.fishPage(list.slice(i * PER_FISH_PAGE, (i + 1) * PER_FISH_PAGE), now, here, n > 1 ? i + 1 + ' of ' + n : ''));
    return pages;
  }

  spotPage(zone, now, caught, total) {
    const time = ['dawn', 'dusk', 'night', 'day'].find((t) => now.has(t)), season = ['spring', 'summer', 'fall', 'winter'].find((t) => now.has(t));
    const tide = zone.fresh ? null : ['lowTide', 'highTide'].find((t) => now.has(t));
    const today = [time, tide, this.ctx.weather(), season].filter((t) => COND[t]).map((t) => COND[t][1].toLowerCase()).join(', ');
    return band('Field guide') + '<h1>' + esc(zone.name) + '</h1><p class="fg-kind">' + [KIND[zone.kind], zone.bottom === 'kelp' ? 'kelp beds' : ''].filter(Boolean).join(' · ') + '</p>'
      + '<figure class="fg-fig"><div class="nb-sketch">' + SKETCH.fishing + '</div><figcaption>Fig. 1. Casting from the shore.</figcaption></figure>'
      + '<dl class="fg-form"><dt>Caught here</dt><dd><span class="fg-hand red">' + caught + '</span> / ' + total + '</dd><dt>Today</dt><dd><span class="fg-hand pencil">' + esc(today) + '</span></dd></dl>';
  }

  recordsPage() {
    const r = this.records;
    const rows = RECORDS.map(([k, ic, name]) => {
      const x = r?.[k], it = x && BY_ID[x.id];
      const head = '<dt>' + icon(ic, 'sm') + name + '</dt>';
      if (!it) return head + '<dd class="fg-slot">' + (r === null ? '<span class="fg-hand pencil">offline</span>' : '') + '</dd>';
      return head + '<dd class="fg-slot' + (x.me ? ' me' : '') + '">' + sketch(it) + '<span class="fg-hand">' + (x.shiny ? icon('sparkles', 'sm') : '') + esc(it.name) + '<small>' + fmtKg(x.kg) + (x.cm ? ' · ' + x.cm + ' cm' : '') + '</small></span><span class="fg-hand by">' + esc(x.name) + '</span></dd>';
    });
    return band(esc(this.sign.zone.name)) + '<h2 class="fg-h">Records</h2><dl class="fg-recs">' + rows.join('') + '</dl>';
  }

  timesPage(zone, now) {
    const row = (when, tiers, here, quick) => {
      const on = when.every((t) => now.has(t));
      return '<li>' + when.map((t) => cond(t)).join('<small>+</small>') + '<span class="fg-what">' + when.map((t) => COND[t][1]).join(' + ') + (on ? '<span class="fg-hand red now">now!</span>' : '') + '</span>' + pips(tiers) + (quick ? '<i class="fg-c" title="Quicker bites">' + icon('timer', 'sm') + '</i>' : '') + (here ? '<i class="fg-c" title="This spot only">' + icon('map-pin', 'sm') + '</i>' : '') + '</li>';
    };
    const rows = new Map();
    for (const [when, k] of zone.hidden || []) rows.set(when.join('+'), [when, [1, 2, 3, 4].filter((t) => k[t] >= 1.5), true, false]);
    for (const [when, tiers, quick] of SHARED) {
      const r = rows.get(when.join('+'));
      if (r) rows.set(when.join('+'), [when, [...new Set([...r[1], ...tiers])].sort(), true, !!quick]);
      else rows.set(when.join('+'), [when, tiers, false, !!quick]);
    }
    const key = '<p class="fg-key">' + pips([1, 2, 3, 4]) + ' rarer bites <i class="fg-c">' + icon('timer', 'sm') + '</i> quicker <i class="fg-c">' + icon('map-pin', 'sm') + '</i> this spot</p>';
    return band(esc(zone.name)) + '<h2 class="fg-h">Best times</h2><ul class="fg-times">' + [...rows.values()].map((r) => row(...r)).join('') + '</ul>' + key;
  }

  fishPage(list, now, here, part) {
    return band(esc(this.sign.zone.name)) + '<h2 class="fg-h">Fish' + (part ? ' <small>' + part + '</small>' : '') + '</h2><ul class="fg-fish">' + list.map((it) => {
      const need = [...(it.req || []), ...(it.deep ? ['perfect'] : [])];
      const likes = Object.entries(it.mod).filter(([t, m]) => m >= BOOST && COND[t]).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([t]) => t);
      const icons = need.map((t) => cond(t, 'need' + (now.has(t) ? ' on' : ''))).concat(likes.map((t) => cond(t, now.has(t) ? 'on' : ''))).join('');
      const off = (it.req || []).some((t) => !now.has(t));
      return '<li class="' + (off ? 'off' : '') + '" style="--tier: ' + TIER_COLORS[it.tier] + '" title="' + TIERS[it.tier] + '">' + sketch(it) + (here(it) ? '<span class="fg-tick">' + icon('check') + '</span>' : '') + '<b>' + esc(it.name) + '</b><small>' + TIERS[it.tier] + '</small><span>' + icons + '</span></li>';
    }).join('') + '</ul>';
  }

  render() {
    const pages = this.pages(), step = single() ? 1 : 2;
    this.page = Math.max(0, Math.min(this.page - (this.page % step), pages.length - 1));
    this.left.innerHTML = pages[this.page] || '';
    this.right.innerHTML = step === 2 ? pages[this.page + 1] || '' : '';
    this.left.dataset.no = step === 1 ? this.page + 1 + ' / ' + pages.length : this.page + 1;
    this.right.dataset.no = this.page + 2;
    this.root.querySelector('.prev').disabled = this.page === 0;
    this.root.querySelector('.next').disabled = this.page + step >= pages.length;
    this.root.querySelector('.nb-hint').innerHTML = '<span><kbd>' + K.text('left') + '</kbd><kbd>' + K.text('right') + '</kbd> flip</span><span><kbd>' + K.text('interact') + '</kbd> close</span>';
  }

  flip(dir) {
    if (this.turning) return;
    const pages = this.pages(), step = single() ? 1 : 2, to = this.page + dir * step;
    if (to < 0 || to >= pages.length) return;
    this.ctx.sound?.tick?.();
    const one = step === 1;
    const turn = one ? leaf(dir, dir > 0 ? this.left.innerHTML : pages[to]) : leaf(dir, (dir > 0 ? this.right : this.left).innerHTML, pages[to + (dir > 0 ? 0 : 1)] || '');
    this.book.append(turn);
    this.turning = true;
    this.page = to;
    if (!one) (dir > 0 ? this.right : this.left).innerHTML = pages[to + (dir > 0 ? 1 : 0)] || '';
    else if (dir > 0) this.left.innerHTML = pages[to];
    const done = () => { turn.remove(); this.turning = false; if (this.open) this.render(); };
    turn.addEventListener('animationend', done, { once: true });
    turn.addEventListener('animationcancel', done, { once: true });
  }
}
