// The account block in the phone's Settings (Online tab). A guest sees their name, sync status and the email form,
// whose one-time link saves the guest's progress to that email or signs in to the account that already has it.
// While online a guest's sync status reads "This browser only" (their session lives in this browser's cookie).
// A signed-in player sees their email, sync status and Sign out, which starts this device over as a new guest.
import { account, onAccount, requestLink } from '../../net/account.js';
import { sync, onSync, signOut } from '../../net/saves.js';
import { allowLeave } from '../../core/keyguard.js';
import { formatDuration, MINUTE, HOUR } from '../../core/realtime.js';
import { nameField } from './namefield.js';

const NOTES = {
  sent: "Link sent. If that email has an account, signing in replaces this guest's progress.",
  bad_email: "That email doesn't look right.",
  rate_limited: 'Too many tries. Try again later.',
  failed: "Couldn't send the link. Try again later.",
  unsynced: 'Not synced yet. Try again in a moment.',
  out_failed: "Couldn't sign out. Try again later.",
};
const HINT = 'Works on any device.';

const ago = (t) => {
  const d = Date.now() - t;
  return d < MINUTE ? 'just now' : d < 24 * HOUR ? formatDuration(d) + ' ago' : new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric' }).format(t);
};

const synced = () => {
  if (!sync.live) return sync.pending ? 'Offline · saved here' : 'Offline';
  if (sync.pending) return sync.error ? 'Waiting to sync' : 'Syncing…';
  return sync.at ? 'Synced ' + ago(sync.at) : 'Synced';
};

/** ctx: { name() (the current name), rename(v) }, as for the Closet app's name field. */
export function mountAccount(pane, ctx) {
  const el = document.createElement('div');
  el.className = 'acct';
  el.innerHTML =
    '<h3 class="ui-h">Account</h3>' +
    '<div class="ui-group">' +
    '<div class="ui-row acct-form"><label for="acct-name">Name</label><input id="acct-name" class="ui-input" maxlength="18" autocomplete="off" spellcheck="false" enterkeyhint="done"><button class="ui-btn" type="button">Save</button></div>' +
    '<p class="name-note" hidden></p>' +
    '<div class="ui-row acct-on"><b class="acct-email"></b><span class="acct-sync"></span></div>' +
    '<div class="ui-row acct-guest"><span>Save progress or sign in</span></div>' +
    '<form class="ui-row acct-form"><input class="ui-input" type="email" name="email" placeholder="Email" autocomplete="email" spellcheck="false" required aria-label="Email"><button class="ui-btn" type="submit">Send link</button></form>' +
    '</div><p class="acct-note" hidden></p>' +
    '<div class="ui-btns acct-out"><button class="ui-btn" type="button" data-out="ask">Sign out</button></div>' +
    '<div class="ui-btns acct-out acct-ask" hidden><span>Sign out? You\'ll play as a new guest.</span><button class="ui-btn" type="button" data-out="cancel">Cancel</button><button class="ui-btn danger" type="button" data-out="go">Sign out</button></div>';
  pane.append(el);
  const form = el.querySelector('form'), input = form.elements.email, button = form.querySelector('button'), note = el.querySelector('.acct-note');
  const who = el.querySelector('.acct-email'), when = el.querySelector('.acct-sync'), guest = el.querySelector('.acct-guest');
  const out = el.querySelector('.acct-out'), ask = el.querySelector('.acct-ask'), go = ask.querySelector('[data-out="go"]');
  const nameRow = el.querySelector('#acct-name').parentNode;
  const syncName = nameField(nameRow.querySelector('input'), nameRow.querySelector('button'), el.querySelector('.name-note'), ctx);
  let said = null, asking = false;
  const show = (text) => {
    said = text;
    render();
  };
  const render = () => {
    const signedIn = !!account.email, offerLink = account.online && !signedIn;
    form.hidden = guest.hidden = !offerLink;
    who.textContent = account.email || 'Guest';
    when.textContent = offerLink && sync.live ? 'This browser only' : synced();
    when.classList.toggle('local', offerLink && sync.live);
    out.hidden = !signedIn || asking;
    ask.hidden = !signedIn || !asking;
    const text = said || (offerLink ? HINT : '');
    note.textContent = text;
    note.hidden = !text;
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
  el.addEventListener('click', async (e) => {
    const step = e.target.closest('[data-out]')?.dataset.out;
    if (!step) return;
    if (step !== 'go') {
      asking = step === 'ask';
      return show(null);
    }
    go.disabled = true;
    const result = await signOut();
    if (result === 'ok') {
      allowLeave();
      return location.reload();
    }
    go.disabled = false;
    asking = false;
    show(NOTES[result === 'unsynced' ? 'unsynced' : 'out_failed']);
  });
  onAccount(render);
  onSync(render);
  setInterval(() => { if (pane.offsetParent) render(); }, 30000);
  render();
}
