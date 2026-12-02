// "Save your progress" in the phone's Settings (Online tab): attach an email to the guest account with a magic link.
import { account, onAccount, requestLink } from '../../net/account.js';

const NOTES = {
  sent: 'Check your email for the link.',
  bad_email: "That email doesn't look right.",
  rate_limited: 'Too many tries. Try again later.',
  failed: "Couldn't send the link. Try again later.",
};

export function mountAccount(pane) {
  const el = document.createElement('div');
  el.className = 'acct';
  el.hidden = true;
  el.innerHTML =
    '<h3 class="ui-h">Save your progress</h3>' +
    '<div class="ui-group">' +
    '<form class="ui-row acct-form"><input class="ui-input" type="email" name="email" placeholder="Email" autocomplete="email" spellcheck="false" required aria-label="Email"><button class="ui-btn" type="submit">Send link</button></form>' +
    '<div class="ui-row acct-on" hidden><span>Signed in</span><b class="acct-email"></b></div>' +
    '</div><p class="acct-note" hidden></p>';
  pane.append(el);
  const form = el.querySelector('form'), input = form.elements.email, button = form.querySelector('button'), note = el.querySelector('.acct-note');
  const show = (text) => {
    note.textContent = text || '';
    note.hidden = !text;
  };
  const sync = () => {
    el.hidden = !account.online;
    form.hidden = !!account.email;
    el.querySelector('.acct-on').hidden = !account.email;
    el.querySelector('.acct-email').textContent = account.email || '';
  };
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    button.disabled = true;
    const result = await requestLink(input.value);
    button.disabled = false;
    show(NOTES[result]);
    if (result === 'sent') input.value = '';
  });
  onAccount(sync);
  sync();
}
