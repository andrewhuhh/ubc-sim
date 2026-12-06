// The profile's Stats (ui/phone/profile.js): fishing, web-sling distance, races and the casino, drawn from the
// `stats` GET /api/player sends with the records (server/stats.js statsOf). Casino rows come only for you and friends.
import { TIERS, TIER_COLORS } from '../../activities/fishing/fishloot.js';
import { ZONES } from '../../activities/fishing/fishzones.js';
import { ROD } from '../../activities/fishing/roddata.js';
import { NEWS } from '../../net/protocol.js';
import { money, signed } from '../../economy/format.js';

const styles = document.createElement('link');
styles.rel = 'stylesheet';
styles.href = new URL('src/ui/phone/profilestats.css', document.baseURI).href;
document.head.append(styles);

const GAMES = { ...NEWS.games, race: 'Derby' };
const NUM = new Intl.NumberFormat('en-US');
const pct = (n, of) => Math.round((100 * n) / of) + '%';
const dist = (m) => (m < 1000 ? NUM.format(m) + ' m' : (m / 1000).toFixed(m < 1e5 ? 1 : 0) + ' km');
const row = (k, v) => '<li class="ui-row"><span>' + k + '</span><b>' + v + '</b></li>';

/** The fish row: total, then a bar and pips by rarity tier (TIERS), only the tiers caught. */
function fishRows(fish) {
  const total = fish.reduce((a, n) => a + n, 0);
  if (!total) return '';
  const tiers = fish.map((n, t) => [n, t]).filter(([n]) => n > 0);
  return row('Fish caught', NUM.format(total)) +
    '<li class="ui-row pst-tiers"><span class="pst-bar">' + tiers.map(([n, t]) => '<i style="flex-grow:' + n + ';background:' + TIER_COLORS[t] + '"></i>').join('') + '</span>' +
    '<span class="pst-pips">' + tiers.map(([n, t]) => '<span title="' + TIERS[t] + '" aria-label="' + TIERS[t] + ' ' + n + '"><i style="background:' + TIER_COLORS[t] + '"></i>' + NUM.format(n) + '</span>').join('') + '</span></li>';
}

/** The casino grid: one line per game played, with rounds, share won and net, then the biggest single win. */
function casinoRows(casino) {
  if (!casino?.length) return '';
  const games = [...casino].sort((a, b) => b[1] - a[1]);
  const best = games.reduce((a, g) => (g[4] > (a?.[4] || 0) ? g : a), null);
  return '<h3 class="ui-h">Casino</h3><div class="ui-group pst-casino"><div class="pst-head"><span></span><span>Played</span><span>Won</span><span>Net</span></div>' +
    games.map(([g, n, w, net]) => {
      const s = signed(net);
      return '<div class="pst-game"><span>' + GAMES[g] + '</span><span>' + NUM.format(n) + '</span><span>' + pct(w, n) + '</span><b class="' + (net ? s.intent : '') + '">' + (net ? s.text : money(0)) + '</b></div>';
    }).join('') +
    (best ? '<div class="pst-game pst-best"><span>Biggest win</span><b>+' + money(best[4]) + ' · ' + GAMES[best[0]] + '</b></div>' : '') + '</div>';
}

/** The Stats section's HTML for a `stats` object, or '' when there is nothing to show yet. */
export function statsSection(stats) {
  if (!stats) return '';
  const [races, vs, wins] = stats.races || [0, 0, 0];
  const rows = (stats.fish ? fishRows(stats.fish) : '') +
    (stats.rod ? row('Favourite rod', stats.rod === 'starter' ? 'Starter Rod' : ROD[stats.rod]?.short || '') : '') +
    (ZONES[stats.spot] ? row('Favourite spot', ZONES[stats.spot].name) : '') +
    (stats.sling > 0 ? row('Web-sling distance', dist(stats.sling)) : '') +
    (races ? row('Races', NUM.format(races)) : '') +
    (vs ? row('Race wins', NUM.format(wins) + ' · ' + pct(wins, vs)) : '');
  return (rows ? '<h3 class="ui-h">Stats</h3><ul class="ui-group pf-recs pst">' + rows + '</ul>' : '') + casinoRows(stats.casino);
}
