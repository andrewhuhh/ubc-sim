// Networks a ban or timeout never IP-blocks (server/session.js ipBlockable): their addresses are shared by many
// players at once, so a block would refuse strangers. Keyed by the ASN Cloudflare reports (request.cf.asn).
// UBC's own network (ubcsecure, eduroam, residences) and BCNET, which carries it; then mobile carriers, whose
// phones sit behind shared carrier-grade NAT. Rogers and TELUS carry mobile on the same ASNs as their home lines.
export const SAFE_ASNS = new Map([
  [393249, 'UBC'],
  [271, 'BCNET'],
  [812, 'Rogers'],
  [852, 'TELUS'],
  [14663, 'TELUS Mobility'],
  [36522, 'Bell Mobility'],
  [20365, 'Freedom Mobile'],
  [5769, 'Videotron'],
  [21928, 'T-Mobile US'],
  [22394, 'Verizon Wireless'],
  [6167, 'Verizon Wireless'],
  [20057, 'AT&T Mobility'],
]);

/**
 * Discord alerts (server/alerts.js), all to the logs channel (server/discord.js): chat reports about one player go out
 * at most once per `reportMs` (the reports in between are summed up in one message after it), a role's action cap at
 * most once per actor per `capMs`, and a webhook call gives up after `sendMs`. Reasons and lines are cut to `textMax`
 * characters, an action's or a flag's detail to `detailMax`. An anomaly whose kind is in `flags` is told at most once
 * per account and kind per `flagMs`, and at most one flag of any kind goes out per `flagGapMs`.
 */
export const ALERTS = {
  origin: 'https://ubcsim.ca', reportsQuery: 'mod=reports',
  reportMs: 10 * 60e3, capMs: 60 * 60e3, sendMs: 5000, textMax: 80, detailMax: 300, flagMs: 10 * 60e3, flagGapMs: 5000,
  flags: ['rt_speed', 'rt_teleport', 'rt_jumps', 'far_coast', 'econ', 'owned_put', 'courier', 'name_rejected', 'name_evasion', 'chat_evasion'],
};

/**
 * The chat mirror (server/chatmirror.js): each Region holds the lines it mirrors and posts them as one Discord message
 * every `flushMs`, or at once past `lines`; a message carries at most `max` characters and the rest waits, up to
 * `queue` lines (older ones are dropped and counted). A refused or failed post is dropped and the next waits
 * `backoffMs`, doubling to `backoffMax`, or as long as Discord's rate limit says. A call gives up after `sendMs`.
 * System lines ride as embeds, at most `embeds` per message and `embedChars` of text; a join line names `names`
 * players and counts the rest. A catch is notable in the top `top` of its species' weight rolls (fishloot.js SIZE_ROLL).
 */
export const CHATMIRROR = { flushMs: 4000, lines: 20, max: 1900, queue: 200, sendMs: 5000, backoffMs: 5000, backoffMax: 300e3, embeds: 10, embedChars: 5500, names: 8, top: 0.99 };
