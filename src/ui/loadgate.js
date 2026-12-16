// The screens the first-load shell (ui/shell.js) can show in the backdrop's title before the game loads: the way out
// of an in-app browser (Instagram, Facebook, TikTok and other webviews), the note after a load that ran out of
// memory, the sign-in a browser gets when it had an email's account and its session is gone, and the sign-in a new
// player opens from the name step. DOM only, so it costs the shell nothing.

/** The URL that hands this page to the real browser: Safari's scheme on iOS (iOS 17 and later), a packageless intent on Android (the default browser). */
export function browserUrl(href, ios) {
  const u = new URL(href);
  if (ios) return 'x-safari-' + u.href;
  return 'intent://' + u.host + u.pathname + u.search + '#Intent;scheme=https;S.browser_fallback_url=' + encodeURIComponent(u.href) + ';end';
}

function note(lines, buttons, keys = false) {
  const el = document.createElement('div');
  el.className = 'bd-note';
  for (const [cls, text] of lines) el.append(Object.assign(document.createElement('p'), { className: cls, textContent: text }));
  const row = document.createElement('div');
  row.className = 'bd-field';
  for (const [label, cls, onClick, cap] of buttons) {
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'ui-btn ' + cls, textContent: label });
    if (cap && keys) b.prepend(Object.assign(document.createElement('kbd'), { className: 'ui-key sm', textContent: cap }), ' ');
    b.addEventListener('click', onClick);
    row.append(b);
  }
  if (buttons.length) el.append(row);
  const hint = Object.assign(document.createElement('small'), { className: 'bd-hint' });
  el.append(hint);
  const title = document.querySelector('#backdrop .bd-title');
  title.insertBefore(el, title.querySelector('.bd-load'));
  return { el, hint };
}

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const t = Object.assign(document.createElement('textarea'), { value: text });
    document.body.append(t);
    t.select();
    const ok = document.execCommand?.('copy');
    t.remove();
    return !!ok;
  }
}

/** The in-app browser screen: open in Safari or the default browser, or play here anyway. `link(href)` tags the link that leaves (the funnel's hand-off token). Resolves on Play here. */
export function inAppGate(ios, link = (href) => href) {
  return new Promise((done) => {
    const out = () => {
      const href = link(location.href);
      if (ios) copy(href).then((ok) => { n.hint.textContent = ok ? 'Link copied. If Safari didn\'t open, paste it there.' : 'Open this page in Safari.'; });
      location.href = browserUrl(href, ios);
    };
    const n = note([], [[ios ? 'Open in Safari' : 'Open in browser', 'primary', out], ['Play here', '', () => {
      n.el.remove();
      done();
    }]]);
  });
}

const LINK = {
  sent: 'Link sent. Open it on this device.',
  bad_email: "That email doesn't look right.",
  rate_limited: 'Too many tries. Try again later.',
  failed: "Couldn't send the link. Try again later.",
};
let linkSent = false;

/** The email field and Send link above a note's buttons; `send(email)` mails the link. Returns the input. */
function linkForm(n, send) {
  const form = Object.assign(document.createElement('form'), { className: 'bd-field', noValidate: true });
  const input = Object.assign(document.createElement('input'), { className: 'ui-input', type: 'email', name: 'email', autocomplete: 'email', placeholder: 'Email', enterKeyHint: 'send' });
  input.setAttribute('aria-label', 'Email');
  const button = Object.assign(document.createElement('button'), { type: 'submit', className: 'ui-btn primary', textContent: 'Send link' });
  form.append(input, button);
  n.el.insertBefore(form, n.el.querySelector('.bd-field'));
  n.hint.setAttribute('aria-live', 'polite');
  if (linkSent) n.hint.textContent = LINK.sent;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    button.disabled = true;
    const result = await send(input.value);
    button.disabled = false;
    n.hint.textContent = LINK[result] || LINK.failed;
    if (result === 'sent') linkSent = true;
  });
  return input;
}

/**
 * The sign-in for a browser whose account's session is gone (net/account.js onSessionLost): an email field whose link
 * signs back in, and Play as a new guest. `send(email)` mails the link and resolves 'sent', 'bad_email', 'rate_limited' or
 * 'failed'. Resolves 'retry' when the player comes back to this tab after a link was sent, or 'fresh' on Play as a new guest.
 */
export function signInGate(send) {
  return new Promise((done) => {
    const root = document.documentElement;
    const n = note([['bd-note-head', 'Sign in with your email'], ['', "This browser was signed in. We'll email a link to pick up where you left off."]], [['Play as a new guest', 'link', () => close('fresh')]]);
    linkForm(n, send);
    const back = () => { if (linkSent && !document.hidden) close('retry'); };
    function close(how) {
      removeEventListener('focus', back);
      document.removeEventListener('visibilitychange', back);
      n.el.remove();
      delete root.dataset.gate;
      done(how);
    }
    addEventListener('focus', back);
    document.addEventListener('visibilitychange', back);
    root.dataset.gate = 'signin';
  });
}

/**
 * The sign-in a new player opens from the name step (ui/shell.js): the same email link (`send`, as for signInGate) and
 * Back, or Esc, to the name step, which keeps its draft. focus: put the caret in the email field. keys: show Back's Esc key (desktop). Resolves on Back, or
 * once `signal` aborts.
 */
export function signInStep(send, { signal, focus = false, keys = false } = {}) {
  return new Promise((done) => {
    const root = document.documentElement;
    const n = note([['bd-note-head', 'Sign in with your email']], [['Back', 'link', () => close(), 'Esc']], keys);
    const input = linkForm(n, send);
    let closed = false;
    const esc = (e) => {
      if (e.key !== 'Escape' || e.repeat || e.isComposing) return;
      e.preventDefault();
      close();
    };
    function close() {
      if (closed) return;
      closed = true;
      removeEventListener('keydown', esc, true);
      signal?.removeEventListener('abort', close);
      n.el.remove();
      delete root.dataset.gate;
      done();
    }
    addEventListener('keydown', esc, true);
    signal?.addEventListener('abort', close);
    root.dataset.gate = 'signin';
    if (focus) input.focus({ preventScroll: true });
  });
}

/** Wires the name step's Sign in (index.html #shell) to signInStep, with the same options; Back puts the caret back in the name. */
export function nameSignIn(form, send, { signal, focus = false, keys = false } = {}) {
  const input = form.querySelector('input');
  form.querySelector('.bd-signin').addEventListener('click', async () => {
    await signInStep(send, { signal, focus, keys });
    if (focus && !signal?.aborted) input.focus({ preventScroll: true });
  });
}

/**
 * The note after the last load ran out of memory. Resolves at once (this load retries on the memory floor), or with
 * `hold` (the floor ran out too) only when the player picks Keep trying. The note stays up while the game loads.
 */
export function lowMemory(hold) {
  return new Promise((done) => {
    const n = note([['bd-note-head', 'Your phone ran low on memory'], ['', (hold ? '' : 'Retrying with lighter graphics. ') + 'Closing other tabs helps, and it plays best on a computer.']],
      hold ? [['Keep trying', 'primary', () => {
        n.el.querySelector('.bd-field')?.remove();
        done();
      }]] : []);
    if (!hold) done();
  });
}
