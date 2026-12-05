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
 * Discord alerts (server/alerts.js): chat reports about one player go out at most once per `reportMs` (the reports in
 * between are summed up in one message after it), a role's action cap at most once per actor per `capMs`, and a
 * webhook call gives up after `sendMs`. Reasons and lines are cut to `textMax` characters.
 */
export const ALERTS = { reportMs: 10 * 60e3, capMs: 60 * 60e3, sendMs: 5000, textMax: 80 };
