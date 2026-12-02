// The account block in the phone's Settings (Online tab): who is signed in, when progress last synced, and
// "Save your progress", which attaches an email to the guest account with a magic link.
import { account, onAccount, requestLink } from '../../net/account.js';
import { sync, onSync } from '../../net/saves.js';

const NOTES = {
  sent: 'Check your email for the link.',
  bad_email: "That email doesn't look right.",
  rate_limited: 'Too many tries. Try again later.',
  failed: "Couldn't send the link. Try again later.",
};

const ago = (t) => {
  const m = Math.floor((Date.now() - t) / 60000);
  return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.floor(m / 60) + ' h ago' : new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric' }).format(t);
};

const synced = () => {
  if (!sync.live) return sync.pending ? 'Offline · saved here' : 'Offline';
  if (sync.pending) return sync.error ? 'Waiting to sync' : 'Syncing…';
  return sync.at ? 'Synced ' + ago(sync.at) : 'Synced';
};

export function mountAccount(pane) {
  const el = document.createElement('div');
  el.className = 'acct';
  el.innerHTML =
    '<h3 class="ui-h">Account</h3>' +
    '<div class="ui-group">' +
    '<div class="ui-row acct-on"><b class="acct-email"></b><span class="acct-sync"></span></div>' +
    '<form class="ui-row acct-form"><input class="ui-input" type="email" name="email" placeholder="Email to save progress" autocomplete="email" spellcheck="false" required aria-label="Email"><button class="ui-btn" type="submit">Send link</button></form>' +
    '</div><p class="acct-note" hidden></p>';
  pane.append(el);
  const form = el.querySelector('form'), input = form.elements.email, button = form.querySelector('button'), note = el.querySelector('.acct-note');
  const who = el.querySelector('.acct-email'), when = el.querySelector('.acct-sync');
  const show = (text) => {
    note.textContent = text || '';
    note.hidden = !text;
  };
  const render = () => {
    form.hidden = !account.online || !!account.email;
    who.textContent = account.email || 'Guest';
    when.textContent = synced();
  };
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    button.disabled = true;
    const result = await requestLink(input.value);
    button.disabled = false;
    show(NOTES[result]);
    if (result === 'sent') input.value = '';
  });
  onAccount(render);
  onSync(render);
  setInterval(() => { if (pane.offsetParent) render(); }, 30000);
  render();
}
