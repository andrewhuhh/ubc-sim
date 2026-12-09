// The badges after a player's level chip, by their name in chat, on their name label, in their profile, in Nearby and
// in the chat-name menu: a staff role's badge first (STAFF.badge), then the Contributor badge (CONTRIBUTOR, from the
// session's contributors list; your own from account.contributor), its icon alone in chat and on a name label and with its
// label elsewhere. The Contributor badge is recognition only.
import { STAFF, CONTRIBUTOR } from '../net/protocol.js';
import { account } from '../net/account.js';
import { icon } from './kit/icons.js';

/** Whether the player with this friend code (or you, with self) has the Contributor badge. */
export const isContributor = (code, self = false) => (self ? !!account.contributor : !!code && account.contributors.has(code));

/** The Contributor badge's markup: its icon and label. */
export const contribBadge = () => '<span class="ui-badge contrib">' + icon(CONTRIBUTOR.icon, 'sm') + CONTRIBUTOR.badge + '</span>';

/** The Contributor badge as an element for a chat line: the icon alone, labelled. */
export function contribChip() {
  const s = document.createElement('span');
  s.className = 'ui-badge contrib inline';
  s.title = CONTRIBUTOR.badge;
  s.setAttribute('role', 'img');
  s.setAttribute('aria-label', CONTRIBUTOR.badge);
  s.innerHTML = icon(CONTRIBUTOR.icon, 'sm');
  return s;
}

/** The icon-only Contributor mark a name label carries (its label in the title). */
export const contribMark = () => icon(CONTRIBUTOR.icon, 'sm');

/** A name's badges as markup: its staff role's badge (role, else the session's roles), then the Contributor badge. */
export function nameBadges(code, role = code ? account.roles.get(code) : null) {
  return (STAFF.badge[role] ? '<span class="ui-badge gold">' + STAFF.badge[role] + '</span>' : '') + (isContributor(code) ? contribBadge() : '');
}
