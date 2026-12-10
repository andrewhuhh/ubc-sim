// The staff print review page (mod/print.html, served at /mod/print/<listing id>; the logs channel's "Print for review"
// line links it, server/alerts.js printAlert). It loads no game: it reads the staff session the game keeps on this
// origin (the session cookie), asks GET /api/admin/market/prints?id= for the listing (staff only, server/printqueue.js)
// and shows the art, the seller, the price, the poster's reports, the seller's history and the state. Approve and
// Reject (a PRINTQ.reasons reason first) are the Mod app's POST /api/admin/market/prints, with its checks and audit;
// nothing acts without a press. Signed out or not staff it shows one line and a link to the game, and nothing else.
import { PRINTQ, API, POSTERS, PROTOCOL } from '../net/protocol.js';
import { money } from '../economy/format.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const ERRORS = { forbidden: 'Not allowed.', staff: "Staff can't be moderated.", cap: 'Hourly action limit reached.', not_open: 'Already decided.', self: "That's your own listing.",
  linked: 'That player shares a device with you.', gone: 'That poster is gone.', rank: 'Not allowed.', busy: 'Busy. Try again.' };
const STATES = { open: 'Approved', sold: 'Approved and sold', paid: 'Approved and sold', rejected: 'Rejected', expired: 'Expired', closed: 'Closed', returning: 'Closed', revoked: 'Approval revoked', poster: 'Poster taken down' };
export const SIGN_IN = 'Sign in to the game as staff on this device first';

/** "5m ago", "3h ago", "2d ago". */
const ago = (t, now = Date.now()) => {
  const s = Math.max(0, Math.round((now - t) / 1000));
  return s < 60 ? 'now' : s < 3600 ? Math.floor(s / 60) + 'm ago' : s < 86400 ? Math.floor(s / 3600) + 'h ago' : Math.floor(s / 86400) + 'd ago';
};
const who = (name, code) => '<b>' + esc(name || 'Player') + '</b>' + (code ? ' <span class="mpr-code">' + esc(code) + '</span>' : '');

/** Mounts the review of listing `id` in `root`. `fetch` and `art` (the image URL of a poster) are the page's own unless a capture passes stand-ins. */
export function mountPrintReview(root, id, { fetch: get = (...a) => window.fetch(...a), art = (poster) => API + POSTERS.path + '/' + poster } = {}) {
  let p = null, rejecting = false, busy = false, note = '';
  const call = async (method, body) => {
    const res = await get(API + '/admin/market/prints' + (method === 'GET' ? '?id=' + encodeURIComponent(id) : ''), {
      method, credentials: 'same-origin', headers: { 'X-UBCSim-Protocol': String(PROTOCOL), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined,
    }).catch(() => null);
    const data = res && /json/.test(res.headers.get('Content-Type') || '') ? await res.json().catch(() => null) : null;
    return { status: res?.status || 0, ok: !!res?.ok && !!data, data };
  };
  const line = (text) => {
    root.innerHTML = '<div class="mpr-out"><p class="mpr-line">' + esc(text) + '</p>' + (text === SIGN_IN ? '<a class="ui-btn primary" href="/">Open the game</a>' : '') + '</div>';
  };
  const decided = () => {
    if (p.state === 'pending') return '';
    const by = p.by ? ' by ' + who(p.by.name, p.by.code) : '';
    const when = p.reviewed_at ? ' · ' + ago(p.reviewed_at) : '';
    const why = p.state === 'rejected' && p.why ? ' · ' + esc(PRINTQ.reasons[p.why] || p.why) : '';
    return '<p class="mpr-state">' + esc(STATES[p.state] || 'Decided') + by + when + why + '</p>';
  };
  const render = () => {
    const facts = [['Poster reports', p.reports || 0], ['Rejected in 30 d', p.rejected || 0], ['Also listed', p.others?.open || 0], ['Also in review', p.others?.pending || 0]];
    const acts = p.state !== 'pending' ? ''
      : rejecting ? '<div class="mpr-reasons">' + Object.entries(PRINTQ.reasons).map(([why, label]) => '<button type="button" class="ui-btn ghost" data-why="' + esc(why) + '"' + (busy ? ' disabled' : '') + '>' + esc(label) + '</button>').join('') +
        '<button type="button" class="ui-btn ghost" data-act="cancel">Cancel</button></div>'
      : '<div class="mpr-acts"><button type="button" class="ui-btn ghost" data-act="reject"' + (busy ? ' disabled' : '') + '>Reject</button><button type="button" class="ui-btn primary" data-act="approve"' + (busy ? ' disabled' : '') + '>Approve</button></div>';
    root.innerHTML = '<article class="ui-card mpr">' +
      '<header class="mpr-head"><h1>' + who(p.name, p.code) + '</h1><span class="mpr-price">' + money(p.c) + '</span></header>' +
      '<small class="mpr-sub">Print for review · listed ' + ago(p.created_at) + '</small>' +
      '<img class="mpr-art" src="' + esc(art(p.poster)) + '" alt="The print\'s art" width="384" height="512">' +
      decided() +
      '<ul class="ui-group mpr-facts">' + facts.map(([k, v]) => '<li class="ui-row"><span>' + k + '</span><b>' + v + '</b></li>').join('') + '</ul>' +
      (note ? '<p class="mpr-note" role="status">' + esc(note) + '</p>' : '') + acts + '</article>';
  };
  const load = async () => {
    const r = await call('GET');
    if (r.status === 404 && r.data?.error === 'no_listing') return line('No such print listing.');
    if (r.status === 401 || r.status === 403 || r.status === 404) return line(SIGN_IN);
    if (!r.ok || !r.data?.print) return line("Couldn't load this listing. Try again.");
    p = r.data.print;
    render();
  };
  const decide = async (body) => {
    busy = true;
    note = '';
    render();
    const r = await call('POST', body);
    busy = false;
    rejecting = false;
    if (!r.ok) note = ERRORS[r.data?.error] || "Couldn't do that.";
    if (r.status === 401 || (r.status === 404 && r.data?.error === 'not_found')) return line(SIGN_IN);
    await load();
    if (note) render();
  };
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || busy || !p) return;
    if (b.dataset.act === 'approve') decide({ action: 'approve', id: p.id });
    else if (b.dataset.act === 'reject') (rejecting = true), render();
    else if (b.dataset.act === 'cancel') (rejecting = false), render();
    else if (b.dataset.why) decide({ action: 'reject', id: p.id, why: b.dataset.why });
  });
  if (!/^[0-9a-f]{16}$/.test(id || '')) line('No such print listing.');
  else load();
  return { load };
}
