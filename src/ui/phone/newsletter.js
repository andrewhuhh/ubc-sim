// The Newsletter app: the latest weekly issue, this week's midweek tally, past issues and a Live tab (the week so far),
// all snapshots the server froze (server/tops.js, net/newsletter.js). Photos of the week (the picked newsletter photos,
// server/newsphotos.js) load their images as the board scrolls into view, and each can be reported. Also owns the notice posted when an issue or tally
// comes out (once per snapshot per device) and the Settings switch that keeps the player off the boards.
import { BOARDS, weekLabel, raceTime, courseName, fishName, fishTier, valueOf, lossWho, shown, headline } from '../../activities/newsletter/newsdata.js';
import { TIER_COLORS } from '../../activities/fishing/fishloot.js';
import { weekStart, weekEnd } from '../../net/topsclock.js';
import { newsletter, latest, onNewsletter, fetchIssue, fetchLive, fetchHidden, saveHidden } from '../../net/newsletter.js';
import { serverNow, onAccount, account } from '../../net/account.js';
import { store } from '../../core/store.js';
import { openNote } from '../notices.js';
import { icon } from '../kit/icons.js';
import { NW } from '../kit/worth.js';
import { ICONS } from './icons.js';
import { photoUrl, reportPhoto } from '../../net/newsphotos.js';
import { reportDialog } from './reportpick.js';
import { TOUCH } from '../../core/quality.js';
import { phoneShortcutAttr, setPhoneShortcut } from './shortcuts.js';

/** ubcsim.newsletter.seen: the publish time of the newest snapshot this device has had a notice for. */
const SEEN = 'newsletter.seen';
/** A snapshot older than this at page load gets no notice. */
const FRESH_MS = 4 * 86400e3;
const LIVE_MS = 60e3;
const TABS = [['issue', 'Issue', 'weapon1'], ['midweek', 'Midweek', 'weapon2'], ['past', 'Past', 'weapon3'], ['live', 'Live', '4']];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const when = (ms) => new Date(ms).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' });

/** A board value (newsdata valueOf) as HTML: in its intent colour when signed, then its NW mark or icon. */
const valueHtml = (v) => (v.tone ? '<span class="ui-int ' + v.tone + '">' + esc(v.text) + '</span>' : esc(v.text)) + (v.mark === 'nw' ? NW : v.mark ? icon(v.mark, 'sm') : '');

function rowsHtml(s) {
  const fish = s.id === 'big' || s.id === 'small' || s.id === 'rare';
  const rows = s.rows.map((r) => '<li class="ui-row"><span>' + (s.id === 'grads' ? '' : '<i>' + r.rank + '</i>') + esc(r.name)
    + (fish ? ' <small style="--tier: ' + TIER_COLORS[fishTier(r.item)] + '">' + esc(fishName(r.item)) + (r.shiny ? ' ' + icon('sparkles', 'sm') : '') + '</small>' : '')
    + (r.fresh ? ' <em class="nl-new">New</em>' : '') + '</span><b>' + valueHtml(valueOf(fish ? 'big' : s.id, r)) + '</b></li>').join('');
  return rows + (s.more ? '<li class="ui-row nl-more"><span>+' + s.more + ' tied</span></li>' : '');
}

/** Photos this page reported, so their Report stays done. */
const reported = new Set();

/** The week's picked photos (server/newsphotos.js), each credited to its player, with Report. */
const photosHtml = (s) => '<div class="nl-photos">' + s.rows.map((r) => '<figure class="nl-photo"><img src="' + esc(photoUrl(r.id)) + '" alt="" loading="lazy" decoding="async">'
  + '<figcaption><span>' + icon('camera', 'sm') + esc(r.name) + '</span>' + (r.caption ? '<small>' + esc(r.caption) + '</small>' : '')
  + '<button type="button" class="ui-btn sm ghost" data-report="' + esc(r.id) + '"' + (reported.has(r.id) ? ' disabled>Reported' : '>Report') + '</button></figcaption></figure>').join('') + '</div>';

function boardHtml(s) {
  const h = '<h3 class="ui-h">' + BOARDS[s.id] + '</h3>';
  if (s.id === 'photos') return h + photosHtml(s);
  if (s.id === 'loss') return h + '<div class="ui-group"><div class="ui-row nl-loss"><span>' + lossWho(s) + '</span><b>' + valueHtml(valueOf('loss', s)) + '</b></div></div>';
  if (s.id === 'race') {
    return h + '<ol class="ui-group nl-rows">' + s.routes.map((r) => '<li class="ui-row nl-race"><span>' + esc(courseName(r.route)) + '<small>' + esc(r.rows.map((x) => x.name).join(', ')) + '</small></span><b>' + raceTime(r.ms) + '</b></li>').join('') + '</ol>';
  }
  return h + '<ol class="ui-group nl-rows">' + rowsHtml(s) + '</ol>';
}

/** A snapshot's page: its masthead line and every board with something on it. */
export function issueHtml(snap, kind = snap?.kind) {
  if (!snap) return '';
  const label = kind === 'tally' ? 'Midweek' : kind === 'live' ? 'So far' : 'No. ' + snap.n;
  const boards = shown(snap);
  return '<header class="nl-head"><small>' + label + '</small><b>The Weekly Tops</b><span>' + esc(weekLabel(snap.week)) + '</span></header>'
    + (boards.length ? boards.map(boardHtml).join('') : '<p class="nl-empty">Quiet week</p>');
}

/** The notice for a published snapshot. */
export const issueNote = (snap) => openNote({
  icon: 'newspaper', label: snap.kind === 'tally' ? 'Midweek tally' : 'Newsletter No. ' + snap.n, text: headline(snap) || weekLabel(snap.week),
  open: ['news', snap.kind === 'tally' ? 'midweek' : 'issue'],
});

/**
 * Posts the notice for the newest snapshot once per device: now, when the page loaded one this device hasn't noticed
 * that came out in the last FRESH_MS, and whenever a newer one arrives while playing.
 */
export function newsNotes(post) {
  const note = (snap) => {
    if (!snap || snap.at <= (Number(store.get(SEEN, 0)) || 0)) return;
    store.set(SEEN, snap.at);
    post(issueNote(snap));
  };
  const now = latest();
  if (now && serverNow() - now.at < FRESH_MS) note(now);
  onNewsletter((snap) => note(snap));
}

/** Binds the Settings switch (checked: on the boards) to the account's choice, once the account is online. */
export function bindHidden(input) {
  input.disabled = true;
  let asked = false;
  const load = async () => {
    if (asked || !account.online) return;
    asked = true;
    const hidden = await fetchHidden();
    if (hidden == null) return void (asked = false);
    input.checked = !hidden;
    input.disabled = false;
  };
  onAccount(load);
  load();
  input.addEventListener('change', async () => {
    input.disabled = true;
    const got = await saveHidden(!input.checked);
    if (got != null) input.checked = !got;
    else input.checked = !input.checked;
    input.disabled = false;
  });
}

/** The app. */
export function newsletterApp() {
  let el = null, pane = null, tabs = null, tab = 'issue', open = false, live = null, liveAt = 0, reading = null, asked = 0, sel = null, selAt = 0;
  const draw = () => {
    if (!el) return;
    const { issue, tally, issues } = newsletter();
    for (const b of tabs.querySelectorAll('[data-tab]')) {
      b.classList.toggle('on', b.dataset.tab === tab);
      if (b.dataset.tab === 'midweek') b.hidden = !tally;
      setPhoneShortcut(b, TABS.find(([id]) => id === b.dataset.tab)[2]);
    }
    if (tab === 'midweek' && !tally) tab = 'issue';
    if (tab === 'issue') pane.innerHTML = issue ? issueHtml(issue) : '<p class="nl-empty">First issue ' + esc(when(weekEnd(weekStart(serverNow())))) + '</p>';
    else if (tab === 'midweek') pane.innerHTML = issueHtml(tally);
    else if (tab === 'live') pane.innerHTML = live ? issueHtml(live, 'live') : '<p class="nl-empty">' + (live === null ? 'Offline' : '') + '</p>';
    else if (reading) pane.innerHTML = '<button type="button" class="ui-btn nl-back"' + phoneShortcutAttr('5') + '>' + icon('chevron-left', 'sm') + 'Past</button>' + issueHtml(reading);
    else {
      pane.innerHTML = issues.length ? steps(issues.length) + '<ul class="ui-group nl-past">' + issues.map(([n, week]) => '<li><button type="button" class="ui-row" data-n="' + n + '"><span>No. ' + n + '</span><small>' + esc(weekLabel(week)) + '</small></button></li>').join('') + '</ul>' : '<p class="nl-empty">No issues yet</p>';
      mark(issues);
    }
  };
  const steps = (n) => (TOUCH || n < 2 ? '' : '<div class="nl-steps"><span>' + ['Previous', 'Next'].map((dir, i) =>
    '<button type="button" data-step="' + (i ? 1 : -1) + '" aria-label="' + dir + ' issue"' + phoneShortcutAttr(i ? 'PageDown' : 'PageUp') + '></button>').join('') + 'Issue</span></div>');
  const mark = (issues) => {
    if (sel != null && !issues.some(([n]) => n === sel)) sel = issues[Math.min(selAt, issues.length - 1)]?.[0] ?? null;
    selAt = Math.max(0, issues.findIndex(([n]) => n === sel));
    for (const b of pane.querySelectorAll('[data-n]')) {
      const on = Number(b.dataset.n) === sel;
      b.classList.toggle('nl-sel', on);
      setPhoneShortcut(b, on ? '5' : '');
    }
  };
  const pickRow = (d) => {
    const issues = newsletter().issues;
    if (!issues.length) return;
    const i = issues.findIndex(([n]) => n === sel);
    sel = issues[i < 0 ? (d < 0 ? issues.length - 1 : 0) : (i + d + issues.length) % issues.length][0];
    mark(issues);
    pane.querySelector('.nl-sel')?.scrollIntoView({ block: 'nearest' });
  };
  const loadLive = async () => {
    if (live && Date.now() - liveAt < LIVE_MS) return;
    const id = ++asked, got = await fetchLive();
    if (id !== asked) return;
    live = got;
    liveAt = got ? Date.now() : 0;
    if (open && tab === 'live') draw();
  };
  const pick = (id) => {
    tab = id;
    reading = null;
    if (id === 'live') {
      if (!live) live = undefined;
      loadLive();
    }
    draw();
    pane.scrollTop = 0;
  };
  onNewsletter(() => { if (open) draw(); });
  return {
    id: 'news', name: 'Newsletter', icon: ICONS.news,
    shortcutRoot: () => el,
    shortcutSelection: () => pane?.querySelector('.nl-sel'),
    render(root) {
      el = root;
      root.innerHTML = '<div class="nl"><div class="ui-tabs nl-tabs" role="tablist">' + TABS.map(([id, name]) => '<button type="button" role="tab" data-tab="' + id + '">' + name + '</button>').join('') + '</div><div class="nl-pane"></div></div>';
      tabs = root.querySelector('.nl-tabs');
      pane = root.querySelector('.nl-pane');
      tabs.addEventListener('click', (e) => {
        const b = e.target.closest('[data-tab]');
        if (b) pick(b.dataset.tab);
      });
      pane.addEventListener('error', (e) => {
        const fig = e.target.closest?.('.nl-photo');
        if (fig) fig.hidden = true;
      }, true);
      pane.addEventListener('click', async (e) => {
        const st = e.target.closest('[data-step]');
        if (st) return pickRow(Number(st.dataset.step));
        if (e.target.closest('.nl-back')) return pick('past');
        const rep = e.target.closest('[data-report]');
        if (rep) {
          const id = rep.dataset.report, got = await reportDialog('photo');
          if (got && (await reportPhoto(id, got.reason, got.note))) {
            reported.add(id);
            for (const b of pane.querySelectorAll('[data-report="' + id + '"]')) (b.disabled = true), (b.textContent = 'Reported');
          }
          return;
        }
        const n = e.target.closest('[data-n]')?.dataset.n;
        if (!n) return;
        const id = ++asked, got = await fetchIssue(n);
        if (id !== asked || !got || tab !== 'past') return;
        reading = got;
        draw();
        pane.scrollTop = 0;
      });
    },
    onOpen(topic) {
      open = true;
      pick(TABS.some(([id]) => id === topic) ? topic : tab);
    },
    onLeave() {
      open = false;
    },
  };
}
