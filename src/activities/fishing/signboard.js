import { LOOT, BY_ID, TIERS, TIER_COLORS, conditions, fmtKg } from './fishloot.js';
import { fishRecords } from '../../net/fishrecords.js';
import { serverNow } from '../../net/account.js';
import { bindings as K } from '../../core/bindings.js';
import { pushEsc, popEsc, unlockPointer } from '../../core/escape.js';
import { icon } from '../../ui/kit/icons.js';

// The signboard at a fishing spot: E at a sign opens it over the world with the spot's live conditions, its
// records (largest, smallest and rarest catch, server/fishboard.js), the bonuses that shift its odds (its hidden
// windows from fishzones.js and the rules every spot shares, tierWeights in fishloot.js) and every species that
// can bite there, with the conditions it favours or needs.

/** Walking this far (m) from the sign closes the board. */
const LEAVE = 4;
const BOOST = 1.5;
const TAG = { day: 'Day', night: 'Night', twilight: 'Dawn and dusk', dawn: 'Dawn', dusk: 'Dusk', rain: 'Rain', fog: 'Fog', snow: 'Snow', clear: 'Clear', cloudy: 'Overcast', lowTide: 'Low tide', highTide: 'High tide', spring: 'Spring', summer: 'Summer', fall: 'Fall', winter: 'Winter', oddYear: 'Odd years' };
const KIND = { pond: 'Freshwater pond', sand: 'Sandy beach', rock: 'Rocky shore' };
const SHARED = [
  [['night'], 'More Epic and Legendary bites'],
  [['twilight'], 'More Rare and Epic, quicker bites'],
  [['rain'], 'Quicker bites, more Uncommon and junk'],
  [['perfect'], 'Rarer bites, less junk, deep-water fish', 'Long cast'],
];
const RECORDS = [['big', 'Largest'], ['small', 'Smallest'], ['rare', 'Rarest']];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const label = (when) => when.map((t) => TAG[t] || t).join(' + ');
const tier = (t) => ' style="--tier: ' + TIER_COLORS[t] + '"';

/** Every species that can ever bite at the spot, whatever the hour or weather: no junk, treasure, trash or Fabled. */
export const speciesAt = (zone) => LOOT.filter((it) => it.kind !== 'junk' && it.kind !== 'treasure' && !it.trash && (it.water === 'both' || it.water === (zone.fresh ? 'fresh' : 'sea')) && (!it.where || it.where.includes(zone.id)));

export class SignBoard {
  /** ctx: { player, weather(): kind, book(): fishbook, resume() } */
  constructor(ctx) {
    this.ctx = ctx;
    this.open = false;
    this.sign = null;
    this.esc = () => this.close();
    const panel = document.createElement('div');
    panel.id = 'fish-sign';
    panel.className = 'ui-panel';
    panel.hidden = true;
    panel.innerHTML = '<div class="fs-head"><div class="fs-title"><b></b><span></span></div><button type="button" class="ui-x" aria-label="Close">' + icon('x') + '</button></div><div class="fs-body"></div>';
    document.body.append(panel);
    panel.querySelector('.ui-x').addEventListener('click', () => this.close());
    this.panel = panel;
    this.body = panel.querySelector('.fs-body');
    addEventListener('keydown', (e) => {
      if (!this.open || !K.is(e, 'interact') || ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target?.tagName)) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      if (!e.repeat) this.close();
    }, true);
  }

  show(sign) {
    this.sign = sign;
    this.open = true;
    this.records = undefined;
    this.panel.hidden = false;
    pushEsc(this.esc);
    unlockPointer();
    this.render();
    this.body.scrollTop = 0;
    const zone = sign.zone;
    fishRecords(zone.id).then((r) => {
      if (this.sign !== sign) return;
      this.records = r;
      if (this.open) this.render();
    });
  }

  close(quiet) {
    if (!this.open) return;
    this.open = false;
    this.sign = null;
    this.panel.hidden = true;
    popEsc(this.esc);
    if (!quiet) this.ctx.resume?.();
  }

  update() {
    if (!this.open) return;
    const P = this.ctx.player.pos;
    if (Math.hypot(P.x - this.sign.x, P.z - this.sign.z) > LEAVE) this.close(true);
  }

  render() {
    const zone = this.sign.zone, now = conditions(zone, this.ctx.weather(), serverNow());
    const head = this.panel.querySelector('.fs-title');
    head.querySelector('b').textContent = zone.name;
    head.querySelector('span').textContent = [KIND[zone.kind], zone.bottom === 'kelp' ? 'Kelp beds' : ''].filter(Boolean).join(' · ');
    const time = ['dawn', 'dusk', 'night', 'day'].find((t) => now.has(t));
    const tide = zone.fresh ? '' : now.has('lowTide') ? 'Low tide' : now.has('highTide') ? 'High tide' : 'Mid tide';
    const chips = [TAG[time], tide, TAG[this.ctx.weather()], TAG[[...now].find((t) => ['spring', 'summer', 'fall', 'winter'].includes(t))]].filter(Boolean);
    this.body.innerHTML = '<div class="fs-now">' + chips.map((c) => '<span class="ui-chip sm">' + c + '</span>').join('') + '</div>'
      + '<h3 class="ui-h">Records</h3>' + this.recordsHtml()
      + '<h3 class="ui-h">Bonuses</h3>' + this.bonusesHtml(zone, now)
      + this.fishHtml(zone, now);
  }

  recordsHtml() {
    const r = this.records;
    if (r === null) return '<p class="fs-empty">Records load when you are online.</p>';
    return '<div class="fs-recs">' + RECORDS.map(([k, name]) => {
      const x = r?.[k], it = x && BY_ID[x.id];
      if (!it) return '<div class="fs-rec"><small>' + name + '</small><span class="fs-none">' + (r ? 'None yet' : '') + '</span></div>';
      return '<div class="fs-rec' + (x.me ? ' me' : '') + '"><small>' + name + '</small><b' + tier(it.tier) + '>' + (x.shiny ? icon('sparkles', 'sm') : '') + esc(it.name) + '</b><span>' + fmtKg(x.kg) + (x.cm ? ' · ' + x.cm + ' cm' : '') + '</span><em>' + esc(x.me ? 'You' : x.name) + '</em></div>';
    }).join('') + '</div>';
  }

  bonusesHtml(zone, now) {
    const rows = new Map();
    for (const [when, k] of zone.hidden || []) rows.set(when.join('+'), [when, [k[4] >= 2.5 ? 'Much rarer bites here' : 'Rarer bites here']]);
    for (const [when, text, name] of SHARED) {
      const key = when.join('+');
      if (rows.has(key)) rows.get(key)[1].push(text.charAt(0).toLowerCase() + text.slice(1));
      else rows.set(key, [when, [text], name]);
    }
    return '<ul class="fs-bonus">' + [...rows.values()].map(([when, text, name = label(when)]) => '<li class="' + (when.every((t) => now.has(t)) ? 'on' : '') + '"><b>' + name + '</b><span>' + text.join('; ') + '</span></li>').join('') + '</ul>';
  }

  fishHtml(zone, now) {
    const list = speciesAt(zone), book = this.ctx.book()?.species || {};
    const here = (it) => book[it.id]?.w?.includes(zone.name);
    const caught = list.filter(here).length;
    let html = '<h3 class="ui-h">Fish here <small>' + caught + ' of ' + list.length + ' caught</small></h3>';
    for (let t = 0; t < TIERS.length; t++) {
      const group = list.filter((it) => it.tier === t).sort((a, b) => a.name.localeCompare(b.name));
      if (!group.length) continue;
      html += '<h4 class="fs-tier"' + tier(t) + '>' + TIERS[t] + '</h4><ul class="fs-fish">' + group.map((it) => {
        const need = [...(it.req || []).map((t) => [t, TAG[t]]), ...(it.deep ? [['perfect', 'Long cast']] : [])];
        const likes = Object.entries(it.mod).filter(([t, m]) => m >= BOOST && TAG[t]).sort((a, b) => b[1] - a[1]).slice(0, 3);
        const chips = need.map(([t, l]) => '<em class="need' + (now.has(t) ? ' on' : '') + '">' + l + ' only</em>').concat(likes.map(([t]) => '<em class="' + (now.has(t) ? 'on' : '') + '">' + icon('arrow-up', 'sm') + TAG[t] + '</em>'));
        const off = (it.req || []).some((t) => !now.has(t));
        return '<li class="' + (off ? 'off' : '') + '"' + tier(t) + '><i></i><b>' + esc(it.name) + '</b>' + (here(it) ? icon('check', 'sm') : '') + (chips.length ? '<span>' + chips.join('') + '</span>' : '') + '</li>';
      }).join('') + '</ul>';
    }
    return html;
  }
}
