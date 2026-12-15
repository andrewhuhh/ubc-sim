// The Courier phone app (activities/courier/courier.js): the board by tier and the open job with its clock.
import { TIERS, STOPS } from '../../activities/courier/courierdata.js';
import { COURIER } from '../../economy/prices.js';
import { money } from '../../economy/format.js';
import { serverNow } from '../../net/account.js';
import { clock, formatDuration } from '../../core/realtime.js';
import { bindings as K } from '../../core/bindings.js';
import { icon } from '../kit/icons.js';
import { canShortcut } from '../kit/shortcut.js';
import { ICONS } from './icons.js';
import { phoneShortcutAttr, phoneShortcutReserved } from './shortcuts.js';

const MODE = { near: 'footprints', mid: 'bike', far: 'bus' };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const km = (m) => (m < 1000 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(1) + ' km');
const timer = (ms) => (ms < 0 ? '-' + clock(-ms, Math.floor) : clock(ms));

function jobRow(b, n) {
  const key = n ? phoneShortcutAttr(n <= 3 ? 'weapon' + n : String(n)) : ' disabled';
  return '<li><button type="button" class="ui-row cx-job" data-take="' + b.id + '"' + key + '><span><b>' + esc(STOPS[b.from].name) + ' ' + icon('arrow-right', 'sm') + ' ' + esc(STOPS[b.to].name) + '</b>'
    + '<small>Pickup <span data-pickup="' + b.from + '">' + km(b.pickup) + '</span></small>'
    + '<small>' + icon(MODE[b.tier], 'sm') + km(b.dist) + ' · ' + clock(b.par) + '</small></span>'
    + (b.lock ? '<b class="cx-lock">' + icon('lock', 'sm') + 'Level ' + b.lock + '</b>' : '<b>' + money(b.pay) + '</b>') + '</button></li>';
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
        + '<div class="cx-foot"><span class="cx-timer' + (left < 0 ? ' late' : '') + '">' + icon('timer') + '<span data-clock>' + timer(left) + '</span></span><b>' + money(j.pay) + '</b></div>'
        + '<div class="ui-btns"><button type="button" class="ui-btn" data-cancel' + phoneShortcutAttr('9') + '>Drop</button><button type="button" class="ui-btn primary" data-track' + phoneShortcutAttr('track') + '>Track</button></div></div>';
      return;
    }
    const d = courier.data;
    if (!d) {
      pane.innerHTML = '<p class="ui-empty">Offline</p>';
      return;
    }
    if (!j && d.today >= COURIER.max) {
      pane.innerHTML = '<p class="ui-empty">No more jobs today</p>';
      return;
    }
    const rows = d.board.filter((b) => !b.taken && b.id !== j?.id)
      .map((b) => ({ ...b, pickup: courier.pickupDistance(b.from) }))
      .sort((a, b) => a.pickup - b.pickup);
    let n = 0;
    pane.innerHTML = Object.keys(TIERS).map((t) => {
      const list = rows.filter((b) => b.tier === t);
      return list.length ? '<h3 class="ui-h">' + TIERS[t].name + '</h3><ul class="ui-group cx-job-list">' + list.map((b) => jobRow(b, b.lock ? 0 : ++n)).join('') + '</ul>' : '';
    }).join('') || '<p class="ui-empty">New jobs in ' + formatDuration(d.next - serverNow(), Math.ceil) + '</p>';
  };
  const tick = () => {
    for (const s of el.querySelectorAll('[data-pickup]')) {
      const distance = km(courier.pickupDistance(s.dataset.pickup));
      if (s.textContent !== distance) s.textContent = distance;
    }
    const c = el?.querySelector('[data-clock]');
    if (c) c.textContent = timer(courier.left());
  };
  courier.onChange(() => {
    if (open && tab === 'jobs' && courier.job) tab = 'active';
    if (open) draw();
  });
  return {
    id: 'courier', name: 'Courier', icon: ICONS.courier,
    shortcutRoot: () => el,
    onShortcut(e, escOwner) {
      if (tab !== 'jobs' || !['PageDown', 'PageUp'].includes(e.code)) return false;
      const body = el.parentElement;
      if (body.scrollHeight <= body.clientHeight || !canShortcut(e, el, escOwner) || phoneShortcutReserved(e.code).some((id) => K.is(e, id))) return false;
      body.scrollTop += e.code === 'PageDown' ? body.clientHeight : -body.clientHeight;
      return true;
    },
    render(root) {
      el = root;
      root.innerHTML = '<div class="cx"><div class="ui-tabs cx-tabs" role="tablist"><button type="button" role="tab" data-tab="jobs"' + phoneShortcutAttr('7') + '>Jobs</button><button type="button" role="tab" data-tab="active"' + phoneShortcutAttr('8') + '>Active</button></div><div class="cx-pane"></div></div>';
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
