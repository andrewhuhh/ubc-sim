// The Courier phone app (activities/courier/courier.js): the board by tier and the open job with its clock.
import { TIERS, STOPS, medalAt } from '../../activities/courier/courierdata.js';
import { COURIER } from '../../economy/prices.js';
import { money } from '../../economy/format.js';
import { serverNow } from '../../net/account.js';
import { clock, formatDuration } from '../../core/realtime.js';
import { icon } from '../kit/icons.js';
import { ICONS } from './icons.js';

const MODE = { near: 'footprints', mid: 'bike', far: 'bus' };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const km = (m) => (m < 1000 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(1) + ' km');
const timer = (ms) => (ms < 0 ? '-' + clock(-ms, Math.floor) : clock(ms));

/**
 * The pay a row offers: a quoted row's guaranteed on-time, Gold and late pay; a quote the pay limit cut (`full`) shows
 * the normal amount beside it (and its late pay when that is lower), or that the limit is reached when it funds
 * nothing; the listed pay otherwise.
 */
export function payOf(b) {
  const q = b.quote;
  if (!q) return '<b>' + money(b.pay) + '</b>';
  if (q.full == null) return '<span class="cx-pay"><b>' + money(q.on) + '</b><small>Gold ' + money(q.gold) + '</small><small>Late ' + money(q.late) + '</small></span>';
  return '<span class="cx-pay cut"><b>' + money(q.on) + '</b><small>' + (q.on > 0 ? 'Pay limit' : 'Pay limit reached') + '</small><small>Normally ' + money(q.full) + '</small>'
    + (q.late < q.on ? '<small>Late ' + money(q.late) + '</small>' : '') + '</span>';
}

/** A quoted job's pay by when it lands, the open one marked, each with the time left to reach it once picked up. */
function medals(j, now) {
  const q = j.quote, ms = j.state === 'picked' ? now - j.picked : 0, at = medalAt(q, ms, j.par);
  const row = (k, name, pay, cut) => '<li class="' + (k === at ? 'on' : MEDAL_ORDER.indexOf(k) < MEDAL_ORDER.indexOf(at) ? 'past' : '') + '"><span>' + name + '</span>'
    + (cut == null ? '' : '<small data-cut="' + cut + '">' + (j.state === 'picked' ? clock(Math.max(0, cut - ms)) : clock(cut)) + '</small>') + '<b>' + money(pay) + '</b></li>';
  return '<ul class="cx-medals">' + row('gold', 'Gold', q.gold, q.goldMs) + row('silver', 'Silver', q.silver, q.silverMs) + row('on', 'On time', q.on, j.par) + row('late', 'Late', q.late, null) + '</ul>';
}
const MEDAL_ORDER = ['gold', 'silver', 'on', 'late'];

function jobRow(b) {
  return '<li><button type="button" class="ui-row cx-job" data-take="' + b.id + '"' + (b.lock ? ' disabled' : '') + '><span><b>' + esc(STOPS[b.from].name) + ' ' + icon('arrow-right', 'sm') + ' ' + esc(STOPS[b.to].name) + '</b>'
    + '<small>Pickup <span data-pickup="' + b.from + '">' + km(b.pickup) + '</span></small>'
    + '<small>' + icon(MODE[b.tier], 'sm') + km(b.dist) + ' · ' + clock(b.par) + '</small></span>'
    + (b.lock ? '<b class="cx-lock">' + icon('lock', 'sm') + 'Level ' + b.lock + '</b>' : payOf(b)) + '</button></li>';
}

export function courierApp({ courier }) {
  let el = null, pane = null, tab = 'jobs', open = false, ticker = 0;
  const draw = () => {
    if (!el) return;
    const j = courier.job;
    for (const b of el.querySelectorAll('[data-tab]')) b.classList.toggle('on', b.dataset.tab === tab);
    if (tab === 'active') {
      if (!j) {
        pane.innerHTML = '<p class="ui-empty">No job</p>';
        return;
      }
      const picked = j.state === 'picked', left = courier.left();
      pane.innerHTML = '<div class="cx-active">'
        + '<div class="cx-leg' + (picked ? ' done' : '') + '">' + icon(picked ? 'circle-check' : 'map-pin') + '<span><small>' + (picked ? 'Picked up' : 'Pick up') + '</small><b>' + esc(STOPS[j.from].name) + '</b></span></div>'
        + '<div class="cx-leg' + (picked ? '' : ' dim') + '">' + icon('map-pin') + '<span><small>Deliver to</small><b>' + esc(STOPS[j.to].name) + '</b></span></div>'
        + '<div class="cx-foot"><span class="cx-timer' + (left < 0 ? ' late' : '') + '">' + icon('timer') + '<span data-clock>' + timer(left) + '</span></span>' + (j.quote ? '' : '<b>' + money(j.pay) + '</b>') + '</div>'
        + (j.quote ? medals(j, serverNow()) : '')
        + '<div class="ui-btns"><button type="button" class="ui-btn" data-cancel>Drop</button><button type="button" class="ui-btn primary" data-track>Track</button></div></div>';
      return;
    }
    const d = courier.data;
    if (!d) {
      pane.innerHTML = '<p class="ui-empty">Offline</p>';
      return;
    }
    const owed = d.pending > 0 ? '<p class="cx-owed"><span>Pending pay</span><b>' + money(d.pending) + '</b></p>' : '';
    if (!j && d.today >= (d.max ?? COURIER.max)) {
      pane.innerHTML = owed + '<p class="ui-empty">No more jobs today</p>';
      return;
    }
    const rows = d.board.filter((b) => !b.taken && b.id !== j?.id)
      .map((b) => ({ ...b, pickup: courier.pickupDistance(b.from) }))
      .sort((a, b) => a.pickup - b.pickup);
    pane.innerHTML = owed + (Object.keys(TIERS).map((t) => {
      const list = rows.filter((b) => b.tier === t);
      return list.length ? '<h3 class="ui-h">' + TIERS[t].name + '</h3><ul class="ui-group cx-job-list">' + list.map(jobRow).join('') + '</ul>' : '';
    }).join('') || '<p class="ui-empty">New jobs in ' + formatDuration(d.next - serverNow(), Math.ceil) + '</p>');
  };
  const tick = () => {
    for (const s of el.querySelectorAll('[data-pickup]')) {
      const distance = km(courier.pickupDistance(s.dataset.pickup));
      if (s.textContent !== distance) s.textContent = distance;
    }
    const c = el?.querySelector('[data-clock]');
    if (c) c.textContent = timer(courier.left());
    const j = courier.job, list = j?.quote && el.querySelector('.cx-medals');
    if (list) {
      const at = MEDAL_ORDER[[...list.children].findIndex((li) => li.classList.contains('on'))];
      if (j.state === 'picked' && at !== medalAt(j.quote, serverNow() - j.picked, j.par)) return draw();
      for (const s of list.querySelectorAll('[data-cut]')) s.textContent = j.state === 'picked' ? clock(Math.max(0, +s.dataset.cut - (serverNow() - j.picked))) : clock(+s.dataset.cut);
    }
  };
  courier.onChange(() => {
    if (open && tab === 'jobs' && courier.job) tab = 'active';
    if (open) draw();
  });
  return {
    id: 'courier', name: 'Courier', icon: ICONS.courier,
    render(root) {
      el = root;
      root.innerHTML = '<div class="cx"><div class="ui-tabs cx-tabs" role="tablist"><button type="button" role="tab" data-tab="jobs">Jobs</button><button type="button" role="tab" data-tab="active">Active</button></div><div class="cx-pane"></div></div>';
      pane = root.querySelector('.cx-pane');
      root.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b || b.disabled) return;
        if (b.dataset.tab) {
          tab = b.dataset.tab;
          draw();
        } else if (b.dataset.take) courier.take(b.dataset.take);
        else if ('cancel' in b.dataset) courier.cancel();
        else if ('track' in b.dataset) courier.track();
      });
    },
    onOpen() {
      open = true;
      tab = courier.job ? 'active' : 'jobs';
      draw();
      courier.refresh();
      clearInterval(ticker);
      ticker = setInterval(tick, 1000);
    },
    onLeave() {
      open = false;
      clearInterval(ticker);
    },
  };
}
