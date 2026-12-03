// The account block in the phone's Settings (Online tab): the player's name, who is signed in, when progress last
// synced, and "Save your progress", which attaches an email to the guest account with a magic link.
import { account, onAccount, requestLink } from '../../net/account.js';
import { sync, onSync } from '../../net/saves.js';
import { formatDuration, MINUTE, HOUR } from '../../core/realtime.js';
import { nameField } from './namefield.js';

const NOTES = {
  sent: 'Check your email for the link.',
  bad_email: "That email doesn't look right.",
  rate_limited: 'Too many tries. Try again later.',
  failed: "Couldn't send the link. Try again later.",
};

const ago = (t) => {
  const d = Date.now() - t;
  return d < MINUTE ? 'just now' : d < 24 * HOUR ? formatDuration(d) + ' ago' : new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric' }).format(t);
};

const synced = () => {
  if (!sync.live) return sync.pending ? 'Offline · saved here' : 'Offline';
  if (sync.pending) return sync.error ? 'Waiting to sync' : 'Syncing…';
  return sync.at ? 'Synced ' + ago(sync.at) : 'Synced';
};

/** ctx: { name() (the current name), rename(v) }, as for the Look app's name field. */
export function mountAccount(pane, ctx) {
  const el = document.createElement('div');
  el.className = 'acct';
  el.innerHTML =
    '<h3 class="ui-h">Account</h3>' +
    '<div class="ui-group">' +
    '<div class="ui-row acct-form"><label for="acct-name">Name</label><input id="acct-name" class="ui-input" maxlength="18" autocomplete="off" spellcheck="false" enterkeyhint="done"><button class="ui-btn" type="button">Save</button></div>' +
    '<p class="name-note" hidden></p>' +
    '<div class="ui-row acct-on"><b class="acct-email"></b><span class="acct-sync"></span></div>' +
    '<form class="ui-row acct-form"><input class="ui-input" type="email" name="email" placeholder="Email to save progress" autocomplete="email" spellcheck="false" required aria-label="Email"><button class="ui-btn" type="submit">Send link</button></form>' +
    '</div><p class="acct-note" hidden></p>';
  pane.append(el);
  const form = el.querySelector('form'), input = form.elements.email, button = form.querySelector('button'), note = el.querySelector('.acct-note');
  const who = el.querySelector('.acct-email'), when = el.querySelector('.acct-sync');
  const nameRow = el.querySelector('#acct-name').parentNode;
  const syncName = nameField(nameRow.querySelector('input'), nameRow.querySelector('button'), el.querySelector('.name-note'), ctx);
  const show = (text) => {
    note.textContent = text || '';
    note.hidden = !text;
  };
  const render = () => {
    form.hidden = !account.online || !!account.email;
    who.textContent = account.email || 'Guest';
    when.textContent = synced();
    syncName();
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
