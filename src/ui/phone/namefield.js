// The name field in the Closet app and in Settings (Online tab): edits commit on blur, Enter or Save (never per keystroke)
// through ctx.rename, which the server can refuse (filter) or hold back (cooldown). Both show inline under the field.
import { account, serverNow } from '../../net/account.js';
import { formatDuration } from '../../core/realtime.js';

const ERRORS = { name_blocked: "That name isn't allowed.", bad_name: 'Use 1 to 18 characters.', failed: "Couldn't save. Try again." };

export const cooldownNote = () => {
  const left = account.renameAt - serverNow();
  return left > 0 ? 'You can change your name again in ' + formatDuration(left, Math.ceil) + '.' : '';
};

/** The line to show for a refused rename result. */
export const nameError = (r) => (r.error === 'name_cooldown' ? cooldownNote() : ERRORS[r.error] || ERRORS.failed);

/** Wires input, save button and note to { name() (the current name), rename(v) returning Promise<{ ok, error?, retryAt? }> }. Returns sync(), which refreshes all three. */
export function nameField(input, save, note, ctx) {
  let error = '', busy = false;
  const sync = () => {
    if (document.activeElement !== input && !busy) input.value = ctx.name();
    save.disabled = busy || !input.value.trim() || input.value.trim() === ctx.name();
    note.textContent = error || cooldownNote();
    note.hidden = !note.textContent;
  };
  const commit = async () => {
    const v = input.value.trim();
    if (busy || !v || v === ctx.name()) {
      if (!v) input.value = ctx.name();
      return sync();
    }
    busy = true;
    sync();
    const r = await ctx.rename(v);
    busy = false;
    error = r.ok || r.error === 'name_cooldown' ? '' : nameError(r);
    if (!r.ok && document.activeElement !== input) input.value = ctx.name();
    sync();
  };
  input.addEventListener('input', () => {
    error = '';
    sync();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    input.blur();
  });
  input.addEventListener('blur', commit);
  save.addEventListener('pointerdown', (e) => e.preventDefault());
  save.addEventListener('click', commit);
  sync();
  return sync;
}
