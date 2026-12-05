// Mute, Timeout and Ban for staff (account.role 'admin'; the server checks again on every call), in place of Mute,
// Report and Block on a player's profile and in the chat-name menu. Mute and Timeout open their lengths (BAN.mutes,
// BAN.timeouts); Ban takes a second tap.
import { BAN } from '../../net/protocol.js';
import { account, call } from '../../net/account.js';

const ERRORS = { self: "That's you.", staff: "Staff can't be moderated.", not_found: 'Player not found.', forbidden: 'Not allowed.' };
const H = 3600000, D = 24 * H;
const span = (ms) => (ms % D === 0 && ms > D ? ms / D + 'd' : ms % H === 0 ? ms / H + 'h' : ms / 60000 + 'm');
const LENGTHS = { smute: BAN.mutes, timeout: BAN.timeouts };

export const isStaff = () => account.role === 'admin';

/** One player's controls at a time: buttons draws them with the app's own `btn(act, code, text, cls, extra)`. */
export function modActs({ toast }) {
  let open = null;
  return {
    reset() { open = null; },
    buttons(code, btn) {
      const on = open?.code === code ? open.act : null;
      if (LENGTHS[on]) return LENGTHS[on].map((ms) => btn(on, code, span(ms), ' ghost', ' data-ms="' + ms + '"')).join('') + btn('modback', code, 'Cancel', ' ghost');
      return btn('smute', code, 'Mute', ' ghost') + btn('timeout', code, 'Timeout', ' ghost') + btn('ban', code, on === 'ban' ? 'Confirm' : 'Ban', on === 'ban' ? ' danger' : ' ghost');
    },
    /** Runs one of those buttons (ms from its data-ms). Resolves 'redraw' or 'done' when it was one of them, else null. */
    async act(act, code, ms, name) {
      if (act === 'modback') {
        open = null;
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
