// The two screens the first-load shell (ui/shell.js) can show in the backdrop's title before the game loads: the way out
// of an in-app browser (Instagram, Facebook, TikTok and other webviews), and the note after a load that ran out of
// memory. DOM only, so it costs the shell nothing.

/** The URL that hands this page to the real browser: Safari's scheme on iOS (iOS 17 and later), a packageless intent on Android (the default browser). */
export function browserUrl(href, ios) {
  const u = new URL(href);
  if (ios) return 'x-safari-' + u.href;
  return 'intent://' + u.host + u.pathname + u.search + '#Intent;scheme=https;S.browser_fallback_url=' + encodeURIComponent(u.href) + ';end';
}

function note(lines, buttons) {
  const el = document.createElement('div');
  el.className = 'bd-note';
  for (const [cls, text] of lines) el.append(Object.assign(document.createElement('p'), { className: cls, textContent: text }));
  const row = document.createElement('div');
  row.className = 'bd-field';
  for (const [label, cls, onClick] of buttons) {
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'ui-btn ' + cls, textContent: label });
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

/** The in-app browser screen: open in Safari or the default browser, or play here anyway. Resolves on Play here. */
export function inAppGate(ios) {
  return new Promise((done) => {
    const out = () => {
      const href = location.href;
      if (ios) copy(href).then((ok) => { n.hint.textContent = ok ? 'Link copied. If Safari didn\'t open, paste it there.' : 'Open this page in Safari.'; });
      location.href = browserUrl(href, ios);
    };
    const n = note([], [[ios ? 'Open in Safari' : 'Open in browser', 'primary', out], ['Play here', '', () => {
      n.el.remove();
      done();
    }]]);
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
