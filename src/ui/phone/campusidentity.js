import { FACULTY, PROGRAM, PRONOUNS, STANDINGS, programLabel, pronounTag } from '../../player/campusidentity.js';
import { campusIdentity } from '../../net/campusidentity.js';
import { serverNow } from '../../net/account.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
/** The program title and the standing, faculty and pronoun chips, without their row ('' with no identity; Other pronouns never show). */
export function identityParts(identity) {
  const p = PROGRAM[identity?.program], status = STANDINGS[identity?.standing], pronouns = pronounTag(identity?.pronouns);
  if (!p && !status && !pronouns) return '';
  const parents = (p?.facultyIds || []).map((id) => FACULTY[id]).filter(Boolean);
  const color = parents.length === 1 && ['red', 'green', 'gold', 'navy'].includes(parents[0].color) ? parents[0].color : '';
  const badge = (name, c = '') => '<span class="ui-badge ' + c + '">' + esc(name) + '</span>';
  return (p ? '<span class="identity-program">' + esc(programLabel(p)) + '</span>' : '') + (status ? badge(status) : '') + (parents.length ? badge(parents.map((f) => f.short).join(' / '), color) : '') + (pronouns ? badge(pronouns) : '');
}
export function identityChips(identity) {
  const parts = identityParts(identity);
  return parts && '<div class="identity-tags" aria-label="Campus identity">' + parts + '</div>';
}

const when = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
export function identityFields(draft, original = {}) {
  const locked = original.nextChange > serverNow();
  const option = (key, v, text) => '<option value="' + v + '"' + (v === draft[key] ? ' selected' : '') + '>' + text + '</option>';
  const standingGroup = (label, undergrad) => '<optgroup label="' + label + '">' + Object.entries(STANDINGS).filter(([v]) => v.startsWith('year') === undergrad)
    .map(([v, text]) => option('standing', v, text)).join('') + '</optgroup>';
  const select = (key, label, values, bit, none = 'Not shown') => '<label>' + label + '<select class="ui-select" aria-label="' + label + '" data-identity="' + key + '"' +
    (locked && (original.chosen & bit) ? ' disabled' : '') + '><option value="">' + none + '</option>' +
    values + '</select></label>';
  const program = '<div class="program-field" data-identity="program" data-value="' + esc(draft.program || '') + '"><label>Program</label>' +
    '<input type="text" class="ui-input" role="combobox" aria-label="Program" aria-autocomplete="list" aria-expanded="false" autocomplete="off" spellcheck="false" placeholder="Not shown"' +
    (locked && (original.chosen & 2) ? ' disabled' : '') + '><div class="program-list" role="listbox" aria-label="Programs" hidden></div><small role="status"></small></div>';
  return '<div class="identity-fields"><small>Optional tags on your public profile.</small>' + program +
    select('standing', 'Year / status', standingGroup('Undergraduates', true) + standingGroup('Other campus connections', false), 1) +
    (locked ? '<small>Next change: ' + when.format(original.nextChange) + '</small>' :
    original.chosen ? '<small>' + (original.nextChange ? 'Changes are limited to once a week.' : 'One correction now, then once a week.') + '</small>' : '') +
    select('pronouns', 'Pronouns', Object.entries(PRONOUNS).map(([v, text]) => option('pronouns', v, text)).join(''), 0, 'None') + '</div>';
}

export function identityEditor(redraw, saved) {
  let session;
  return {
    get active() { return !!session; },
    close() { session = null; },
    async open() {
      const s = session = { busy: true };
      redraw();
      const r = await campusIdentity();
      if (s !== session) return;
      if (r?.ok) { s.original = r.data; s.draft = { ...r.data }; }
      else s.error = 'Couldn’t load campus identity.';
      s.busy = false;
      redraw();
    },
    change(key, value) { if (session?.draft) session.draft[key] = value || null; },
    html() {
      if (!session) return '';
      const { original, draft, busy, error } = session;
      return '<section class="ui-group"><h3 class="ui-h">Campus identity</h3>' +
        (draft ? identityFields(draft, original) : '') + (error ? '<p role="status">' + error + '</p>' : '') +
        '<div class="pf-btns pf-save"><button class="ui-btn sm" data-act="identityClose">Cancel</button>' +
        (draft ? '<button class="ui-btn sm primary" data-act="identitySave"' + (busy ? ' disabled' : '') + '>Save</button>' : busy ? 'Loading…' : '') + '</div></section>';
    },
    async save() {
      const s = session;
      if (!s?.draft || s.busy) return;
      s.busy = true;
      redraw();
      const { revision, standing, program, pronouns } = s.draft;
      const r = await campusIdentity({ revision, standing, program, pronouns });
      if (s !== session) return;
      s.busy = false;
      if (r?.ok) { session = null; saved(r.data); }
      else if (r?.data?.identity) {
        s.original = r.data.identity;
        s.draft = { ...s.original };
        s.error = 'Your tags changed. Review them and try again.';
      } else s.error = 'Couldn’t save. Try again.';
      redraw();
    },
  };
}
