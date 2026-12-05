// The name gate: once the player is in the world, a locked dialog asks for a name whenever theirs is still a
// stand-in ('Player' or none), and stays up until one saves. Same rules as the onboarding's name step:
// the client filter and the server's check through ctx.rename.
import { placeholderName } from '../../net/protocol.js';
import { unlockPointer } from '../../core/escape.js';
import { TOUCH } from '../../core/quality.js';
import { dialog } from '../kit/overlay.js';
import { nameError } from './namefield.js';

/** ctx: { name() (the name others see), rename(v) resolving { ok, error? }, ready() (true once in play) }. Returns check(), safe to call on any change. */
export function nameGate(ctx) {
  let up = false;
  const scrim = document.createElement('div');
  scrim.className = 'ui-scrim';
  scrim.hidden = true;
  scrim.innerHTML = '<div class="ui-dialog" role="dialog" aria-modal="true" aria-labelledby="name-gate-h">' +
    '<div class="ui-dialog-head"><h2 id="name-gate-h">Pick a name</h2></div>' +
    '<div class="ui-dialog-body"><label class="ui-field"><input class="ui-input lg" maxlength="18" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="done" aria-label="Name" placeholder="Your name"><small aria-live="polite"></small></label></div>' +
    '<div class="ui-dialog-foot"><button type="button" class="ui-btn primary" data-close="save">Save</button></div></div>';
  document.body.append(scrim);
  const input = scrim.querySelector('input'), field = scrim.querySelector('.ui-field'), hint = scrim.querySelector('small'), save = scrim.querySelector('button');
  const say = (text) => {
    hint.textContent = text;
    field.classList.toggle('bad', !!text);
  };
  const confirm = async () => {
    const v = input.value.trim();
    if (!v || placeholderName(v)) {
      say(v ? nameError({ error: 'name_blocked' }) : 'Type a name to continue');
      if (!TOUCH) input.focus();
      return false;
    }
    save.disabled = true;
    const r = await ctx.rename(v);
    save.disabled = false;
    say(r.ok ? '' : nameError(r));
    return r.ok;
  };
  const onKey = (e) => {
    e.stopImmediatePropagation();
    if (e.key === 'Enter' && !e.repeat && e.target === input) {
      e.preventDefault();
      save.click();
    }
  };
  input.addEventListener('input', () => say(''));
  scrim.addEventListener('pointerdown', (e) => { if (e.target === scrim && !TOUCH) requestAnimationFrame(() => input.focus()); });
  const check = async () => {
    if (up || !ctx.ready() || !placeholderName(ctx.name())) return;
    up = true;
    input.value = '';
    say('');
    unlockPointer();
    addEventListener('keydown', onKey, true);
    const shown = dialog(scrim, { locked: true, confirm });
    if (!TOUCH) requestAnimationFrame(() => input.focus({ preventScroll: true }));
    await shown;
    removeEventListener('keydown', onKey, true);
    up = false;
    check();
  };
  return check;
}
