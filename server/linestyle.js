// How lines look in Discord, shared by the logs channel (server/alerts.js) and the chat mirror (server/chatmirror.js)
// so the two read as one product: each kind's leading mark and its embed colour. A kind with no colour is a plain
// content line (a player's chat message), so a conversation reads as text.
import { TIER_COLORS } from '../src/activities/fishing/fishloot.js';

const GREY = 0x8a8f98;
const hex = (c) => parseInt(c.slice(1), 16);

/**
 * Log line classes (server/alerts.js). needs: someone has to act (a print to review, a permanent ban to confirm,
 * reports, a cap hit); staff: a staff or admin action; automod: offences and autoban steps; flag: anomalies worth a look.
 */
export const CLASSES = {
  needs: { mark: '⚠', color: 0xf0a020 },
  staff: { mark: '🛡', color: 0x3b82f6 },
  automod: { mark: '⛔', color: 0xe03131 },
  flag: { mark: '⚑', color: GREY },
};

/**
 * Chat mirror kinds (server/chatmirror.js). join: players who joined a room, grey with a muted arrow; catch: a routine
 * catch shout, grey; notable: a Legendary or Fabled catch (its tier colour) or one in the top weight percentile (gold),
 * marked; player: a player's chat line, plain content with no colour bar.
 */
export const CHAT_KINDS = {
  join: { mark: '→', color: GREY },
  catch: { mark: '🎣', color: GREY },
  notable: { mark: '★', color: hex(TIER_COLORS[4]) },
  player: { mark: '', color: null },
};

/** A notable catch's colour: its tier's (Legendary gold, Fabled red), else the notable gold. */
export const tierColor = (tier) => (tier >= 4 && TIER_COLORS[tier] ? hex(TIER_COLORS[tier]) : CHAT_KINDS.notable.color);

/** Server line kinds that never reach the Discord chat mirror or D1's chat_log: the invite would echo its own link into the server it invites to. */
export const UNMIRRORED = new Set(['invite']);
