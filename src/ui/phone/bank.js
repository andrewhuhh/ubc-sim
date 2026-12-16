// The Bank app: e-transfers between friends (net/transfers.js). Home lists what waits on you (Accept or Pay, Decline),
// what you sent or asked for (Cancel) and the latest finished ones; Send and Request open the form, which a profile's
// Send money opens on that friend. A send takes a second tap to confirm.
import { ICONS } from './icons.js';
import { CONFIRM } from '../kit/confirm.js';
import { face, paintFaces } from '../face.js';
import { XFER } from '../../net/protocol.js';
import { shownBalance, onBalance, money } from '../../economy/wallet.js';
import { formatDuration } from '../../core/realtime.js';
import { phoneShortcutAttr, setPhoneShortcut } from './shortcuts.js';
import { moneyKeys, moneySteps } from './moneykeys.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const dayFmt = new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric' });
const ERRORS = {
  funds: 'Not enough money.', verify: 'Add your email to send money.', friends: 'Friends only.', not_found: "Can't send to this player.",
  bad_amount: money(XFER.min) + ' to ' + money(XFER.max) + '.', day_cap: 'Daily send limit reached.', their_day_cap: "They've hit today's limit.",
  too_many: 'Too many waiting. Try later.', rate_limited: 'Too many. Try later.', pending: 'You already asked them.', not_sent: 'Memo not allowed.',
  cap: 'Your wallet is full.', their_cap: 'Their wallet is full.', gone: 'Already closed.',
};
const err = (e) => ERRORS[e] || "Couldn't reach the bank.";
const keys = { send: 'weapon1', request: 'weapon2', decline: '4', cancel: '4', accept: '5', pay: '9' };
const btn = (act, id, text, cls = 'sm', attrs = '') => '<button type="button" class="ui-btn ' + cls + '" data-act="' + act + '" data-id="' + esc(id) + '"' + attrs + phoneShortcutAttr(keys[act === 'new' ? id : act]) + '>' + text + '</button>';
const OPEN_LABEL = { sending: 'Sending…', accepting: 'Depositing…', returning: 'Returning…', paying: 'Paying…' };

/** What a finished row was, from this player's side, and its signed amount. */
function past(t) {
  const got = t.kind === 'send' ? !t.mine : t.mine;
  if (t.state === 'done' || t.state === 'paid') return [got ? 'Received' : 'Sent', got ? 1 : -1];
  if (t.state === 'returned') return [t.why === 'declined' ? 'Declined' : t.why === 'expired' ? 'Expired' : 'Cancelled', 0];
  return [(t.kind === 'request' ? 'Request ' : '') + (t.why || 'closed'), 0];
}

/** The balance widget's line: what waits on you, else the latest finished transfer, else nothing yet. */
export function bankLine(transfers) {
  if (!transfers.loaded) return '';
  const n = transfers.waiting.length, last = transfers.history[0];
  if (n) return n === 1 ? 'Transfer waiting' : n + ' transfers waiting';
  if (!last) return 'No transfers yet';
  const [what, sign] = past(last);
  return what + ' ' + (sign > 0 ? '+' : sign < 0 ? '−' : '') + money(last.c);
}

export function bankApp({ transfers, social, mask, open }) {
  let el = null, timer = 0, html = '', form = null, note = '', flash = '', busy = false;
  const nav = moneyKeys();
  const answering = new Set();
  const name = (t) => t.name || social.name(t.code) || 'Player';
  const look = (t) => t.look || social.friends.get(t.code)?.look;
  const memo = (t) => (t.memo ? ' · ' + esc(t.mine ? t.memo : mask(t.memo)) : '');
  const row = (t, sub, right, acts = '') =>
    '<li class="ui-row">' + face(look(t), name(t)) + '<span class="fr-name"><b>' + esc(name(t)) + '</b><small>' + sub + '</small></span>' +
    right + (acts ? '<span class="fr-acts">' + acts + '</span>' : '') + '</li>';
  const amt = (c, sign = 0) => '<em class="bk-amt' + (sign > 0 ? ' in' : sign < 0 ? ' out' : '') + '">' + (sign > 0 ? '+' : sign < 0 ? '−' : '') + money(c) + '</em>';

  const home = () => {
    if (!social.ready || !transfers.loaded) return '<p class="ui-empty">The bank needs a connection.</p>';
    const now = Date.now(), out = [];
    out.push('<div class="bk-top"><span><small>Balance</small><b>' + money(shownBalance()) + '</b></span><span class="bk-go">' +
      btn('new', 'send', 'Send', 'sm primary') + btn('new', 'request', 'Request') + '</span></div>');
    if (flash) out.push('<p class="bk-note">' + esc(flash) + '</p>');
    const wait = transfers.waiting, mine = transfers.open.filter((t) => !wait.includes(t));
    out.push(moneySteps(wait.length || mine.some((t) => t.state === 'pending' && t.mine)));
    if (wait.length) {
      out.push('<h3 class="ui-h">For you</h3><ul class="ui-group fr-list bk-list">' + wait.map((t) => row(t, (t.kind === 'send' ? 'Sent you ' : 'Requests ') + money(t.c) + memo(t), '',
        btn('decline', t.id, 'Decline') + (t.kind === 'send' ? btn('accept', t.id, 'Accept', 'sm primary')
          : btn('pay', t.id, 'Pay', 'sm primary', ' data-recipient="' + esc(t.code) + '" data-money-ask="Pay ' + esc(name(t)) + ' · ' + money(t.c) + '"')))).join('') + '</ul>');
    }
    if (mine.length) {
      out.push('<h3 class="ui-h">Waiting</h3><ul class="ui-group fr-list bk-list">' + mine.map((t) => {
        const label = OPEN_LABEL[t.state] || (t.kind === 'send' ? 'Sent' : 'Asked') + ' · ' + formatDuration(t.until - now, Math.ceil) + ' left';
        return row(t, esc(label) + memo(t), amt(t.c), t.state === 'pending' && t.mine ? btn('cancel', t.id, 'Cancel') : '');
      }).join('') + '</ul>');
    }
    if (transfers.history.length) {
      out.push('<h3 class="ui-h">History</h3><ul class="ui-group fr-list bk-list">' + transfers.history.map((t) => {
        const [what, sign] = past(t);
        return row(t, esc(what) + ' · ' + dayFmt.format(t.done || t.at) + memo(t), amt(t.c, sign));
      }).join('') + '</ul>');
    }
    if (!wait.length && !mine.length && !transfers.history.length) out.push('<p class="ui-empty">No transfers yet.</p>');
    return out.join('');
  };

  const compose = () => {
    const friends = [...social.friends.values()].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    if (!friends.length) return '<p class="ui-empty">Add a friend to send money.</p>';
    if (!form.code || !social.friends.has(form.code)) {
      form.code = friends[0].code;
      form.confirm = false;
      note = '';
    }
    const send = form.kind === 'send';
    const gated = send && !transfers.verified;
    const label = !send ? 'Request' : form.confirm ? CONFIRM : 'Send';
    return '<form class="bk-form ui-group" autocomplete="off">' +
      '<div class="ui-tabs bk-kind"><button type="button" data-kind="send"' + phoneShortcutAttr(keys.send) + (send ? ' class="on"' : '') + '>Send</button><button type="button" data-kind="request"' + phoneShortcutAttr(keys.request) + (!send ? ' class="on"' : '') + '>Request</button></div>' +
      '<label class="bk-field"><span>' + (send ? 'To' : 'From') + '</span><select class="ui-select" name="to">' + friends.map((f) => '<option value="' + esc(f.code) + '"' + (f.code === form.code ? ' selected' : '') + '>' + esc(f.name || 'Player') + '</option>').join('') + '</select></label>' +
      '<label class="bk-field"><span>$</span><input class="ui-input" name="c" type="number" min="' + XFER.min / 100 + '" max="' + XFER.max / 100 + '" step="0.01" inputmode="decimal" placeholder="0.00" value="' + (form.c ? form.c / 100 : '') + '" aria-label="Amount"></label>' +
      '<input class="ui-input" name="memo" maxlength="' + XFER.memo + '" placeholder="Memo (optional)" value="' + esc(form.memo) + '">' +
      (gated ? '<button type="button" class="ui-btn primary" data-act="email"' + phoneShortcutAttr('4') + '>Add email to send</button>'
        : '<button type="submit" class="ui-btn primary' + (form.confirm ? ' on armed' : '') + '"' + phoneShortcutAttr(!send ? '6' : form.confirm ? '9' : '5') + (form.confirm ? ' aria-description="' + esc(note) + '"' : '') + (busy ? ' disabled' : '') + '>' + label + '</button>') +
      '<small class="bk-note">' + esc(note || (send ? 'Returns in 24 h unless accepted.' : '')) + '</small></form>';
  };

  const draw = () => {
    if (!el || el.hidden) return;
    const next = form ? compose() : home();
    if (next === html) return;
    if (el.contains(document.activeElement) && document.activeElement.matches('input')) return;
    el.innerHTML = html = next;
    for (const b of el.querySelectorAll('.bk-list button')) b.disabled = answering.has(b.dataset.id);
    paintFaces(el);
  };
  const redraw = () => { html = ''; draw(); };
  const start = (kind, code = null, fill = {}) => {
    form = { kind, code, c: fill.c || 0, memo: fill.memo || '', confirm: false };
    note = '';
  };

  const submit = async () => {
    const f = form;
    if (!f || busy) return;
    if (!Number.isSafeInteger(f.c) || f.c < XFER.min || f.c > XFER.max) {
      note = ERRORS.bad_amount;
      return redraw();
    }
    if (f.kind === 'send' && !f.confirm) {
      f.confirm = true;
      note = 'Send ' + money(f.c) + ' to ' + (social.name(f.code) || 'Player') + (f.c > transfers.left ? ' · over today\'s limit' : '');
      return redraw();
    }
    busy = true;
    redraw();
    const e = await (f.kind === 'send' ? transfers.send(f.code, f.c, f.memo) : transfers.ask(f.code, f.c, f.memo));
    busy = false;
    if (form !== f) return;
    if (e) {
      f.confirm = false;
      note = err(e);
      return redraw();
    }
    form = null;
    note = '';
    redraw();
  };

  return {
    id: 'bank',
    name: 'Bank',
    icon: ICONS.bank,
    shortcutRoot: nav.shortcutRoot,
    onShortcut: nav.onShortcut,
    draw,
    /** Opens the form on friend \`code\` the next time the app opens, with { c, memo } filled in; the player still sends and confirms. */
    compose: (code, kind = 'send', fill) => start(kind, code, fill),
    back() {
      if (!form) return false;
      form = null;
      note = '';
      redraw();
      return true;
    },
    up: () => (form ? 'Bank' : null),
    render(root) {
      el = root;
      nav.bind(el);
      el.addEventListener('input', (e) => {
        if (!form) return;
        const t = e.target;
        if (t.name === 'c') form.c = Math.round(Number(t.value) * 100) || 0;
        else if (t.name === 'memo') form.memo = t.value;
        else return;
        if (form.confirm) {
          form.confirm = false;
          note = '';
          const b = el.querySelector('button[type="submit"]');
          if (b) { b.textContent = 'Send'; b.classList.remove('on', 'armed'); b.removeAttribute('aria-description'); setPhoneShortcut(b, '5'); }
          el.querySelector('.bk-note').textContent = 'Returns in 24 h unless accepted.';
        }
        html = '';
      });
      el.addEventListener('change', (e) => {
        if (form && e.target.name === 'to') {
          form.code = e.target.value;
          form.confirm = false;
          note = '';
          redraw();
        }
      });
      el.addEventListener('submit', (e) => {
        e.preventDefault();
        document.activeElement?.blur?.();
        submit();
      });
      el.addEventListener('click', async (e) => {
        const step = e.target.closest('[data-step]');
        if (step) return nav.step(step);
        const k = e.target.closest('[data-kind]');
        if (k && form) {
          form.kind = k.dataset.kind;
          form.confirm = false;
          note = '';
          return redraw();
        }
        const b = e.target.closest('[data-act]');
        if (!b) return;
        const act = b.dataset.act;
        if (act === 'new') {
          start(b.dataset.id);
          return redraw();
        }
        if (act === 'email') return open('settings', 'account');
        const id = b.dataset.id;
        if (answering.has(id)) return;
        answering.add(id);
        b.disabled = true;
        const fail = await transfers.answer(act, b.dataset.id);
        answering.delete(id);
        flash = fail ? err(fail) : '';
        redraw();
        if (fail) setTimeout(() => { flash = ''; redraw(); }, 2400);
      });
      transfers.listen('change', draw);
      onBalance(draw);
      social.listen('friends', draw);
    },
    onOpen() {
      redraw();
      transfers.refresh();
      clearInterval(timer);
      timer = setInterval(draw, 30000);
    },
    onLeave() {
      nav.clear();
      if (form?.confirm) {
        form.confirm = false;
        note = '';
      }
      clearInterval(timer);
    },
  };
}
