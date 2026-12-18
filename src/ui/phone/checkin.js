// The weekly check-in on the phone's home screen (net/checkin.js keeps the week): the week's seven visits in a row,
// the fifth (the week's best) in gold, the ones taken checked and the ones the week can no longer reach faded, with the
// Sunday reset as the week's edge. Hidden until the account's shown level is 1. A paid visit is a phone note (note()).
import { CHECKIN } from '../../economy/prices.js';
import { TIERS } from '../../player/boxdata.js';
import { BOX } from '../../player/cosmeticdata.js';
import { money } from '../../economy/format.js';
import { icon } from '../kit/icons.js';

const BEST = 5;
const tierName = (key) => TIERS.find((t) => t.key === key)?.name.trim() ?? '';
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');

/** A reward's short name: '$10', 'Stylebox', 'Reserve Stylebox + $20'. */
export const rewardLabel = (r) => [r.box ? tierName(r.box) : null, r.c ? money(r.c) : null].filter(Boolean).join(' + ');

/** What a paid visit gave: 'Reserve Stylebox + $20.00'. */
const paidLabel = (reward) => [...(reward.boxes || []).map((id) => tierName(BOX[id]?.tier)).filter(Boolean), reward.c ? money(reward.c) : null].filter(Boolean).join(' + ');

/** The phone note for a paid visit (ui/notices.js post). */
export const checkinNote = (got) => ({ icon: 'gift', label: 'Visit ' + got.visit + ' · ' + paidLabel(got.reward) });

/** The line under the row. */
function lineOf(view, why) {
  if (why === 'device') return 'Already collected on this device today';
  if (why === 'full') return 'Backpack full';
  const next = view.taken + 1;
  if (view.today) return next <= view.reachable ? 'Next: ' + rewardLabel(CHECKIN[next - 1]) + ' tomorrow' : 'Done this week';
  return next <= view.reachable ? 'Next: ' + rewardLabel(CHECKIN[next - 1]) : 'Done this week';
}

/** The slot of visit n: taken, next, out of reach this week, or ahead; the fifth is marked best. */
function slot(n, view) {
  const r = CHECKIN[n - 1], state = n <= view.taken ? 'got' : n > view.reachable ? 'lost' : n === view.taken + 1 && !view.today ? 'next' : 'ahead';
  const face = n <= view.taken ? icon('check', 'sm') : r.box ? icon(n === BEST ? 'gift' : 'package', 'sm') : '<b>' + money(r.c).replace('.00', '') + '</b>';
  return '<li class="ck-slot ' + state + (n === BEST ? ' best' : '') + '" title="' + esc('Visit ' + n + ': ' + rewardLabel(r)) + '">' + face + '<small>' + n + '</small></li>';
}

/** The widget: { el, draw(view, why) }. draw hides it until the view says the account may check in. */
export function checkinWidget({ relayout }) {
  const el = document.createElement('div');
  el.className = 'ph-wid ph-checkin';
  el.hidden = true;
  el.innerHTML = '<small><span>This week</span><span class="ck-reset">Resets Sun</span></small><ol class="ck-row"></ol><span class="ck-line"></span>';
  const row = el.querySelector('.ck-row'), line = el.querySelector('.ck-line');
  return {
    el,
    draw(view, why) {
      const show = !!view?.level;
      if (show) {
        row.innerHTML = Array.from({ length: view.visits }, (_, i) => slot(i + 1, view)).join('');
        line.textContent = lineOf(view, why);
      }
      if (el.hidden === show) {
        el.hidden = !show;
        relayout();
      }
    },
  };
}
