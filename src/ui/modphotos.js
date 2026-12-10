// The staff newsletter photo gallery (mod/photos.html, served at /mod/photos and /mod/photos/<photo id>; #ops lines link
// it, server/alerts.js photoAlert). It loads no game: it reads the staff session the game keeps on this origin, asks
// GET /api/admin/photos (helpers and up, server/newsphotos.js) for this week's photos or this week's picks, and shows
// each with its player, caption, state and reports. Pick and Unpick (admins) and Reject with a reason (helpers and up)
// are POST /api/admin/photos, audited; nothing acts without a press. Opened on one photo, that photo leads the page.
// Signed out or not staff it shows one line and a link to the game, and nothing else.
import { NEWSPHOTO, API, PROTOCOL } from '../net/protocol.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const ERRORS = { forbidden: 'Not allowed.', staff: "Staff can't be moderated.", cap: 'Hourly action limit reached.', not_open: 'Already decided.', self: "That's your own photo.",
  linked: 'That player shares a device with you.', old_week: 'That week is over.', note: 'Add a note.', bad_reason: 'Pick a reason.' };
const STATES = { pending: 'New', picked: 'Picked', rejected: 'Rejected', removed: 'Removed', withdrawn: 'Withdrawn' };
const TABS = [['week', 'This week'], ['picked', 'Picked this week']];
export const SIGN_IN = 'Sign in to the game as staff on this device first';
const PICK_FULL = 'cap';

const ago = (t, now = Date.now()) => {
  const s = Math.max(0, Math.round((now - t) / 1000));
  return s < 60 ? 'now' : s < 3600 ? Math.floor(s / 60) + 'm ago' : s < 86400 ? Math.floor(s / 3600) + 'h ago' : Math.floor(s / 86400) + 'd ago';
};

/** Mounts the gallery in `root`, opened on photo `focus` when it is an id. `fetch` and `image` are the page's own unless a capture passes stand-ins. */
export function mountPhotoGallery(root, focus, { fetch: get = (...a) => window.fetch(...a), image = (id) => API + '/admin/photos/image?id=' + id } = {}) {
  let data = null, one = null, tab = 'week', rejecting = null, busy = false, note = '', msg = '';
  const call = async (method, query, body) => {
    const res = await get(API + '/admin/photos' + (query || ''), {
      method, credentials: 'same-origin', headers: { 'X-UBCSim-Protocol': String(PROTOCOL), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined,
    }).catch(() => null);
    const json = res && /json/.test(res.headers.get('Content-Type') || '') ? await res.json().catch(() => null) : null;
    return { status: res?.status || 0, ok: !!res?.ok && !!json, data: json };
  };
  const line = (text) => {
    root.innerHTML = '<div class="mph-out"><p class="mph-line">' + esc(text) + '</p>' + (text === SIGN_IN ? '<a class="ui-btn primary" href="/">Open the game</a>' : '') + '</div>';
  };

  const state = (p) => {
    const bits = ['<span class="ui-badge' + (p.state === 'picked' ? ' gold' : p.state === 'removed' ? ' red' : '') + '">' + esc(STATES[p.state] || p.state) + '</span>'];
    if (p.unpick) bits.push('<span class="ui-badge red">Withdrawal asked</span>');
    if (p.reports) bits.push('<span class="ui-badge">' + p.reports + (p.reports === 1 ? ' report' : ' reports') + '</span>');
    return bits.join('');
  };
  const acts = (p) => {
    const off = busy ? ' disabled' : '';
    if (rejecting === p.id) {
      return '<div class="mph-reasons">' + Object.entries(NEWSPHOTO.reasons).map(([why, label]) => '<button type="button" class="ui-btn sm ghost" data-why="' + why + '"' + off + '>' + esc(label) + '</button>').join('')
        + '<input class="ui-input" data-note maxlength="' + NEWSPHOTO.noteMax + '" placeholder="Note (needed for Other)" aria-label="Note" value="' + esc(note) + '"></div>'
        + '<div class="mph-cancel"><button type="button" class="ui-btn sm ghost" data-act="cancel">Cancel</button></div>';
    }
    if (p.state === 'pending') {
      return '<div class="mph-acts"><button type="button" class="ui-btn sm ghost" data-act="reject"' + off + '>Reject</button>'
        + (data.pick ? '<button type="button" class="ui-btn sm primary" data-act="pick"' + (busy || data.picked >= data.cap ? ' disabled' : '') + '>Pick</button>' : '') + '</div>';
    }
    if (p.state === 'picked' && data.pick) return '<div class="mph-acts"><button type="button" class="ui-btn sm' + (p.unpick ? ' primary' : ' ghost') + '" data-act="unpick"' + off + '>Unpick</button></div>';
    return '';
  };
  const card = (p, lead = false) => '<article class="ui-card mph-card' + (lead ? ' lead' : '') + '" data-id="' + esc(p.id) + '">'
    + (p.image ? '<img class="mph-img" src="' + esc(image(p.id)) + '" alt="" loading="lazy" decoding="async" width="' + p.w + '" height="' + p.h + '">' : '<div class="mph-img gone">No image</div>')
    + '<div class="mph-who"><b>' + esc(p.name || 'Player') + '</b>' + (p.code ? ' <span class="mph-code">' + esc(p.code) + '</span>' : '') + '<small>' + ago(p.created_at) + '</small></div>'
    + (p.caption ? '<p class="mph-cap">' + esc(p.caption) + '</p>' : '')
    + '<div class="mph-state">' + state(p) + '</div>'
    + (p.why ? '<small class="mph-why">' + esc(NEWSPHOTO.reasons[p.why] || p.why) + (p.note ? ' · ' + esc(p.note) : '') + (p.by ? ' · ' + esc(p.by.name || 'staff') : '') + '</small>' : '')
    + acts(p) + '</article>';

  const render = () => {
    const list = data.photos.filter((p) => !one || p.id !== one.id);
    root.innerHTML = '<div class="mph">'
      + '<header class="mph-head"><h1>Newsletter photos</h1><span class="mph-count">' + data.picked + ' / ' + data.cap + ' picked</span></header>'
      + (msg ? '<p class="mph-note" role="status">' + esc(msg) + '</p>' : '')
      + (one ? card(one, true) : '')
      + '<div class="ui-tabs mph-tabs" role="tablist">' + TABS.map(([id, name]) => '<button type="button" role="tab" data-tab="' + id + '" aria-selected="' + (id === tab) + '"' + (id === tab ? ' class="on"' : '') + '>' + name + '</button>').join('') + '</div>'
      + (list.length ? '<div class="mph-grid">' + list.map((p) => card(p)).join('') + '</div>' : '<p class="mph-line">' + (tab === 'picked' ? 'Nothing picked yet' : 'No photos this week') + '</p>')
      + '</div>';
  };

  const load = async () => {
    const [r, f] = await Promise.all([call('GET', '?tab=' + tab), focus ? call('GET', '?id=' + encodeURIComponent(focus)) : null]);
    if (r.status === 401 || r.status === 403 || r.status === 404) return line(SIGN_IN);
    if (!r.ok) return line("Couldn't load the photos. Try again.");
    data = r.data;
    one = f?.ok ? f.data.photo : null;
    if (focus && !one && f?.status === 404) msg = 'No such photo.';
    render();
  };
  const decide = async (body) => {
    busy = true;
    msg = '';
    render();
    const r = await call('POST', '', body);
    busy = false;
    if (r.status === 401 || (r.status === 404 && r.data?.error === 'not_found' && !data)) return line(SIGN_IN);
    if (!r.ok) msg = r.data?.error === PICK_FULL ? 'This week has ' + data.cap + ' picks.' : ERRORS[r.data?.error] || "Couldn't do that.";
    else rejecting = null;
    note = '';
    await load();
  };
  root.addEventListener('input', (e) => { if (e.target.matches?.('[data-note]')) note = e.target.value; });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || busy || !data) return;
    if (b.dataset.tab) {
      tab = b.dataset.tab;
      rejecting = null;
      return void load();
    }
    const id = b.closest('[data-id]')?.dataset.id;
    if (!id) return;
    if (b.dataset.act === 'pick' || b.dataset.act === 'unpick') decide({ action: b.dataset.act, id });
    else if (b.dataset.act === 'reject') (rejecting = id), (note = ''), render();
    else if (b.dataset.act === 'cancel') (rejecting = null), render();
    else if (b.dataset.why) {
      if (b.dataset.why === 'other' && !note.trim()) return (msg = ERRORS.note), render();
      decide({ action: 'reject', id, why: b.dataset.why, ...(note.trim() ? { note: note.trim() } : {}) });
    }
  });
  if (focus && !/^[0-9a-f]{16}$/.test(focus)) focus = null;
  load();
  return { load };
}
