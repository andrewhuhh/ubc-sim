// Mute, Report and Block for another player, shared by Nearby, Friends and Messages. Mute lasts the session and
// hides their room chat, bubbles and emotes; Report asks for a reason (phone/reportpick.js) and sends it with their
// last room lines and your messages with them; Block also mutes.
import { reportDialog } from './reportpick.js';

const REPORT_ERRORS = { rate_limited: 'Too many reports. Try later.', not_found: "Couldn't find that player." };

/** The buttons, made by the app's own `btn(act, code, text, cls)`. */
export const safetyButtons = (safety, code, btn) =>
  btn('mute', code, safety.isMuted(code) ? 'Unmute' : 'Mute', ' ghost') + btn('report', code, safety.reported.has(code) ? 'Reported' : 'Report', ' ghost') + btn('block', code, 'Block', ' ghost');

/**
 * Runs one of those buttons. Resolves true when it was one of them. Report takes its reason from `pick()` (resolving
 * { reason, note } or null), else from the report dialog titled with `name`.
 */
export async function safetyAct(act, code, { safety, social, toast, pick, name }) {
  if (act === 'mute') {
    safety.mute(code);
    return true;
  }
  if (act === 'report') {
    if (safety.reported.has(code)) return true;
    const why = await (pick ? pick() : reportDialog(name));
    if (!why) return true;
    const err = await safety.report(code, why);
    toast(err ? REPORT_ERRORS[err] || "Couldn't send the report." : 'Reported', 1800);
    return true;
  }
  if (act === 'block') {
    const err = await social.act('block', code);
    if (err) toast("Couldn't block. Try again.", 1800);
    else safety.mute(code, true);
    return true;
  }
  return false;
}
