// Moderation buttons for staff (account.role, STAFF in net/protocol.js; the server checks again on every call), in
// place of Mute, Report and Block on a player's profile and in the chat-name menu, for players ranked below you. Each
// role sees only what it may do: Mute and Timeout open the lengths it is allowed (BAN.mutes, BAN.timeouts), Ban takes a
// second tap, and on the profile an admin's Role opens Player, Helper and Mod.
import { BAN, STAFF, staffCan, staffRank } from '../../net/protocol.js';
import { account, call } from '../../net/account.js';

const ERRORS = { self: "That's you.", staff: "Staff can't be moderated.", not_found: 'Player not found.', forbidden: 'Not allowed.', cap: 'Hourly action limit reached.' };
const H = 3600000, D = 24 * H;
export const span = (ms) => (ms == null ? 'permanent' : ms % D === 0 && ms > D ? ms / D + 'd' : ms % H === 0 ? ms / H + 'h' : ms / 60000 + 'm');
const LENGTHS = { smute: ['mute', BAN.mutes], timeout: ['timeout', BAN.timeouts] };
const ROLE_NAMES = { '': 'Player', helper: 'Helper', mod: 'Mod', admin: 'Admin' };

export const isStaff = () => staffRank(account.role) >= 0;
/** A player's staff role from the server's list, or null. */
export const roleOf = (code) => account.roles.get(code) ?? null;
/** Whether you may moderate this player: you are staff and they rank below you. */
export const canModerate = (code) => isStaff() && !!code && staffRank(roleOf(code)) < staffRank(account.role);
const lengths = (act) => LENGTHS[act][1].filter((ms) => staffCan(account.role, LENGTHS[act][0], ms));

/** One player's controls at a time: buttons draws them with the app's own `btn(act, code, text, cls, extra)`. */
export function modActs({ toast }) {
  let open = null;
  return {
    reset() { open = null; },
    can: canModerate,
    /** The row for `code`; `roles` adds an admin's Role picker. */
    buttons(code, btn, { roles = false } = {}) {
      const on = open?.code === code ? open.act : null, role = account.role;
      if (LENGTHS[on]) return lengths(on).map((ms) => btn(on, code, span(ms), ' ghost', ' data-ms="' + ms + '"')).join('') + btn('modback', code, 'Cancel', ' ghost');
      if (on === 'role') {
        const now = roleOf(code) ?? '';
        return ['', ...STAFF.roles.filter((r) => staffRank(r) < staffRank(role))].map((r) => btn('setrole', code, ROLE_NAMES[r], r === now ? ' on' : ' ghost', ' data-role="' + r + '"')).join('') + btn('modback', code, 'Cancel', ' ghost');
      }
      return (lengths('smute').length ? btn('smute', code, 'Mute', ' ghost') : '') + (lengths('timeout').length ? btn('timeout', code, 'Timeout', ' ghost') : '') +
        (staffCan(role, 'ban') ? btn('ban', code, on === 'ban' ? 'Confirm' : 'Ban', on === 'ban' ? ' danger' : ' ghost') : '') +
        (roles && staffCan(role, 'roles') ? btn('role', code, 'Role', ' ghost') : '');
    },
    /** Runs one of those buttons (ms from its data-ms, role from data-role). Resolves 'redraw' or 'done' when it was one of them, else null. */
    async act(act, code, ms, name, pick) {
      if (act === 'modback') {
        open = null;
        return 'redraw';
      }
      if (act === 'role') {
        open = { code, act };
        return 'redraw';
      }
      if (act === 'setrole') {
        open = null;
        const role = pick || null;
        const r = await call('POST', '/admin/role', { code, role }).catch(() => null);
        if (r?.ok) {
          if (role) account.roles.set(code, role);
          else account.roles.delete(code);
        }
        toast(r?.ok ? (name || 'Player') + ' is now ' + ROLE_NAMES[role ?? ''] : ERRORS[r?.data?.error] || "Couldn't do that.", 2000);
        return 'redraw';
      }
      if (!LENGTHS[act] && act !== 'ban') return null;
      if (act === 'ban' ? open?.code !== code || open.act !== 'ban' : !ms) {
        open = { code, act };
        return 'redraw';
      }
      open = null;
      const r = await call('POST', '/admin/bans', { action: act === 'smute' ? 'mute' : act, code, ...(act === 'ban' ? {} : { ms }) }).catch(() => null);
      const did = act === 'smute' ? 'Muted ' : act === 'timeout' ? 'Timed out ' : 'Banned ';
      toast(r?.ok ? did + (name || 'player') + (act === 'ban' ? '' : ' for ' + span(ms)) : ERRORS[r?.data?.error] || "Couldn't do that.", 2000);
      return 'done';
    },
  };
}
