// Moderation buttons for staff (account.role, STAFF in net/protocol.js; the server checks again on every call), in
// place of Mute, Report and Block on a player's profile and in the chat-name menu, for players ranked below you, and in
// the Mod app's rows. They sit in their own section (modacts.css: a divider, then a row of tools, then a row of the
// actions on the player), never in an everyday button's place. Each role sees only what it may do: Track (mods and
// admins; net/locate.js, drawn like a tracked friend) and, on the profile, an admin's Role (Player, Helper, Mod) in the
// tools row; Mute, Kick, Timeout and Ban, least to most severe, in the actions row. Kick, a mute or timeout under LONG and a role
// arm first (ui/kit/arm.js: "Kick Sam?", a second press within ARM_MS acts); Mute and Timeout open the lengths the role is
// allowed (BAN.mutes, BAN.timeouts), and Ban or a length of LONG or more opens a confirm (kit confirmSheet) with the
// action, its length and an optional reason (the server's reason, BAN.reasonMax). For a role that may see ids
// (STAFF.can ids; the server sends \`id\` only then), a muted line above the tools shows the account id and friend code,
// each copied on a press.
import { BAN, STAFF, staffCan, staffRank } from '../../net/protocol.js';
import { account, call } from '../../net/account.js';
import { staffTrack } from '../../net/locate.js';
import { armAttr, confirmSheet, sheetReason } from '../kit/arm.js';

const styles = document.createElement('link');
styles.rel = 'stylesheet';
styles.href = new URL('src/ui/phone/modacts.css', document.baseURI).href;
document.head.append(styles);

const ERRORS = { self: "That's you.", staff: "Staff can't be moderated.", not_found: 'Player not found.', forbidden: 'Not allowed.', cap: 'Hourly action limit reached.', offline: 'Not online.', cooldown: 'Kicked recently.' };
const H = 3600000, D = 24 * H;
/** From this length on, a mute or timeout takes the confirm instead of arming. */
export const LONG = D;
export const span = (ms) => (ms == null ? 'permanent' : ms % D === 0 && ms > D ? ms / D + 'd' : ms % H === 0 ? ms / H + 'h' : ms / 60000 + 'm');
const spell = (ms) => (ms == null ? 'Permanent' : ms % D === 0 ? ms / D + (ms === D ? ' day' : ' days') : ms % H === 0 ? ms / H + (ms === H ? ' hour' : ' hours') : ms / 60000 + ' minutes');
const LENGTHS = { smute: ['mute', BAN.mutes], timeout: ['timeout', BAN.timeouts] };
const VERB = { smute: 'Mute', timeout: 'Time out', ban: 'Ban' };
const ROLE_NAMES = { '': 'Player', helper: 'Helper', mod: 'Mod', admin: 'Admin' };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const copy = (label, value, code) => '<button type="button" class="ms-id" data-act="copyid" data-code="' + esc(code) + '" data-copy="' + esc(value) + '" aria-label="Copy ' + label + ' ' + esc(value) + '">' + label + ' <span>' + esc(value) + '</span></button>';
const short = (name) => { const n = name || 'player'; return n.length > 14 ? n.slice(0, 13) + '…' : n; };

export const isStaff = () => staffRank(account.role) >= 0;
/** A player's staff role from the server's list, or null. */
export const roleOf = (code) => account.roles.get(code) ?? null;
/** Whether you may moderate this player: you are staff and they rank below you. */
export const canModerate = (code) => isStaff() && !!code && staffRank(roleOf(code)) < staffRank(account.role);
const lengths = (act) => LENGTHS[act][1].filter((ms) => staffCan(account.role, LENGTHS[act][0], ms));

/** One player's controls at a time: buttons draws them with the app's own `btn(act, code, text, cls, extra)`. */
export function modActs({ toast }) {
  let open = null;
  const send = async (act, code, ms, name, reason) => {
    const r = await call('POST', '/admin/bans', { action: act === 'smute' ? 'mute' : act, code, ...(act === 'ban' ? {} : { ms }), ...(reason ? { reason } : {}) }).catch(() => null);
    toast(r?.ok ? (act === 'smute' ? 'Muted ' : act === 'timeout' ? 'Timed out ' : 'Banned ') + (name || 'player') + (act === 'ban' ? '' : ' for ' + span(ms)) : ERRORS[r?.data?.error] || "Couldn't do that.", 2000);
    return 'done';
  };
  return {
    reset() { open = null; },
    can: canModerate,
    /** The staff section for `code`, whose name the armed buttons ask with; `roles` adds an admin's Role picker, `id` the id line. */
    buttons(code, btn, { roles = false, name = '', id = null } = {}) {
      const on = open?.code === code ? open : null, role = account.role, who = short(name);
      let tools, acts;
      if (on?.act === 'role') {
        const now = roleOf(code) ?? '';
        tools = ['', ...STAFF.roles.filter((r) => staffRank(r) < staffRank(role))].map((r) => btn('setrole', code, ROLE_NAMES[r], r === now ? ' on' : ' ghost', ' data-role="' + r + '"' + (r === now ? '' : armAttr('Make ' + who + ' ' + (r ? (r === 'admin' ? 'an ' : 'a ') + ROLE_NAMES[r] : 'a player') + '?')))).join('') + btn('modback', code, 'Cancel', ' ghost');
      } else {
        const tracking = staffTrack.tracking(code);
        tools = (staffCan(role, 'locate') ? btn('locate', code, tracking ? 'Tracking' : 'Track', tracking ? ' on' : ' ghost') : '') +
          (roles && staffCan(role, 'roles') ? btn('role', code, 'Role', ' ghost') : '');
      }
      if (on?.sheet) {
        acts = confirmSheet({ title: VERB[on.act] + ' ' + (name || 'player'), detail: spell(on.ms), reasonMax: BAN.reasonMax,
          cancel: btn('modback', code, 'Cancel', ' ghost'), confirm: btn('modgo', code, VERB[on.act], ' danger') });
      } else if (LENGTHS[on?.act]) {
        acts = lengths(on.act).map((ms) => btn(on.act, code, span(ms), '', ' data-ms="' + ms + '"' + (ms < LONG ? armAttr(VERB[on.act] + ' ' + who + ' ' + span(ms) + '?') : ''))).join('') + btn('modback', code, 'Cancel', ' ghost');
      } else {
        acts = (lengths('smute').length ? btn('smute', code, 'Mute') : '') +
          (staffCan(role, 'kick') ? btn('kick', code, 'Kick', '', armAttr('Kick ' + who + '?')) : '') +
          (lengths('timeout').length ? btn('timeout', code, 'Timeout') : '') +
          (staffCan(role, 'ban') ? btn('ban', code, 'Ban') : '');
      }
      const ids = id && staffCan(role, 'ids') ? '<div class="ms-ids">' + copy('ID', id, code) + copy('Code', code, code) + '</div>' : '';
      return '<div class="ms">' + ids + (tools ? '<div class="ms-row">' + tools + '</div>' : '') + (acts ? '<div class="ms-row ms-acts">' + acts + '</div>' : '') + '</div>';
    },
    /**
     * Runs one of those buttons (ms from its data-ms, role from data-role, the reason from the confirm `b` sits in).
     * Resolves 'redraw' or 'done' when it was one of them, else null.
     */
    async act(act, code, ms, name, pick, b) {
      if (act === 'copyid') {
        const ok = await navigator.clipboard?.writeText(b?.dataset.copy || '').then(() => true, () => false);
        toast(ok ? 'Copied' : "Couldn't copy", 1200);
        return 'redraw';
      }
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
      if (act === 'locate') {
        open = null;
        if (staffTrack.tracking(code)) {
          staffTrack.stop();
          return 'redraw';
        }
        const r = await staffTrack.start(code, name);
        if (r.error !== 'stale') toast(r.ok ? 'Tracking ' + (name || 'player') + (r.room && r.room !== 'world' ? ' · ' + r.room : '') : ERRORS[r.error] || "Couldn't do that.", 2000);
        return 'redraw';
      }
      if (act === 'kick') {
        open = null;
        const r = await call('POST', '/admin/kick', { code }).catch(() => null);
        toast(r?.ok ? 'Kicked ' + (name || 'player') : ERRORS[r?.data?.error] || "Couldn't do that.", 2000);
        return 'done';
      }
      if (act === 'modgo') {
        if (!open?.sheet || open.code !== code) return null;
        const { act: what, ms: len } = open;
        open = null;
        return send(what, code, len, name, sheetReason(b));
      }
      if (!LENGTHS[act] && act !== 'ban') return null;
      if (act === 'ban' || ms >= LONG) {
        open = { code, act, ms: act === 'ban' ? null : ms, sheet: true };
        return 'redraw';
      }
      if (!ms) {
        open = { code, act };
        return 'redraw';
      }
      open = null;
      return send(act, code, ms, name);
    },
  };
}
