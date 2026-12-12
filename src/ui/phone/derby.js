// The Fish Derby app: the shown derby's board (GET /api/events/board), its state and countdown on the server's clock,
// each species' top rows with yours marked, and your catches. The board is fetched when the app opens and, while the
// derby is live, every POLL_MS until it closes. Also owns the login notice, posted once per event on this device.
import { BY_ID as FISH, TIER_COLORS, fmtKg } from '../../activities/fishing/fishloot.js';
import { countdown } from '../../activities/events/eventdata.js';
import { clock } from '../../core/realtime.js';
import { store } from '../../core/store.js';
import { serverNow } from '../../net/account.js';
import { events, onEvents, fetchBoard, noteDue } from '../../net/events.js';
import { openNote } from '../notices.js';
import { icon } from '../kit/icons.js';
import { ICONS } from './icons.js';

const POLL_MS = 20e3;
/** ubcsim.events.seen: the ids of the events whose login notice this device has shown. */
const SEEN = 'events.seen';
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const when = (ms) => new Date(ms).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const place = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

/** The derby shown now, or null. */
export const shownDerby = () => events().find((e) => e.kind === 'derby' && e.state === 'live') || events().find((e) => e.kind === 'derby') || null;

/** The board's clock line for ev at now: [label, value]. */
export function clockOf(ev, now) {
  if (ev.state === 'soon') return ['Starts in', ev.start - now < 3600e3 ? clock(ev.start - now) : countdown(ev.start - now)];
  if (ev.state === 'live') return ['Ends in', clock(ev.end - now)];
  return ['Final', ''];
}

/** The board's HTML for ev and the board answer (or null while it loads or offline). */
export function boardHtml(ev, data, now) {
  const [label, value] = clockOf(ev, now), b = data?.board;
  const head = '<div class="db-top ' + ev.state + '"><small>' + esc(ev.title) + '</small><span class="db-clock"><span>' + label + '</span>' + (value ? '<b>' + esc(value) + '</b>' : '') + '</span>'
    + (ev.state === 'soon' ? '<span class="db-when">' + esc(when(ev.start)) + '</span>' : '') + '</div>';
  if (!b) return head + (data === null ? '<p class="db-empty">Offline</p>' : '');
  const sum = '<ul class="ui-group db-sum"><li class="ui-row"><span>Your catches</span><b>' + b.mine.catches + '</b></li><li class="ui-row"><span>Players</span><b>' + b.n + '</b></li></ul>';
  const mine = new Map(b.mine.best.map(([sp, kg, rank]) => [sp, { kg, rank }]));
  const row = (rank, name, kg, me, shiny) => '<li class="ui-row' + (me ? ' me' : '') + '"><span><i>' + rank + '</i>' + esc(name) + (shiny ? ' ' + icon('sparkles', 'sm') : '') + '</span><b>' + fmtKg(kg) + '</b></li>';
  const species = b.species.filter((s) => FISH[s.id]).map((s) => {
    const f = FISH[s.id], you = mine.get(s.id);
    const rows = s.rows.map((r, i) => row(i + 1, r.name, r.kg, r.me, r.shiny)).join('') + (you && !s.rows.some((r) => r.me) ? row(place(you.rank), 'You', you.kg, true) : '');
    return '<h3 class="ui-h db-sp" style="--tier: ' + TIER_COLORS[f.tier] + '">' + esc(f.name) + '</h3><ol class="ui-group db-rows">' + rows + '</ol>';
  }).join('');
  return head + (ev.state === 'soon' ? '' : sum + (species || '<p class="db-empty">No catches yet</p>'));
}

/** The app. ctx: { tips } (the first open shows the derby nudge). */
export function derbyApp({ tips }) {
  let el = null, phone = null, ev = null, data, poll = 0, tick = 0, open = false, asked = 0;
  const draw = () => {
    if (!el || !ev) return;
    el.innerHTML = '<div class="db">' + boardHtml(ev, data, serverNow()) + '</div>';
  };
  const clockTick = () => {
    const c = el?.querySelector('.db-clock b');
    if (c && ev) c.textContent = clockOf(ev, serverNow())[1];
  };
  const load = async () => {
    clearTimeout(poll);
    if (!ev) return;
    const id = ++asked, r = await fetchBoard(ev.id);
    if (id !== asked || !open) return;
    data = r;
    if (r?.event) ev = r.event;
    draw();
    if (ev.state === 'live') poll = setTimeout(load, POLL_MS);
  };
  onEvents(() => {
    phone?.showApp('derby', !!shownDerby());
    if (!open) return;
    const next = shownDerby();
    if (ev && next && ev.id === next.id && ev.state === next.state && ev.start === next.start && ev.end === next.end && ev.name === next.name) return;
    ev = next;
    if (ev) load();
  });
  return {
    id: 'derby', name: 'Fish Derby', icon: ICONS.derby, hidden: !shownDerby(),
    render(root, p) {
      el = root;
      phone = p;
    },
    onOpen() {
      open = true;
      ev = shownDerby();
      data = undefined;
      draw();
      load();
      clearInterval(tick);
      tick = setInterval(clockTick, 1000);
      tips?.show('derby', el.closest('.ph-device'));
    },
    onLeave() {
      open = false;
      clearTimeout(poll);
      clearInterval(tick);
    },
  };
}

/** The login notice (posted through Notices.post): once per event per device, when the server says it is due and the derby is coming or live. */
export function greetDerby(post) {
  const ev = shownDerby();
  if (!ev || ev.state === 'over' || !noteDue()) return;
  const seen = store.get(SEEN, []);
  if (Array.isArray(seen) && seen.includes(ev.id)) return;
  store.set(SEEN, [...(Array.isArray(seen) ? seen.slice(-7) : []), ev.id]);
  post(openNote({ icon: 'trophy', label: ev.title + (ev.state === 'live' ? ' is live' : ' starts in ' + countdown(ev.start - serverNow())), open: ['derby'] }));
}
