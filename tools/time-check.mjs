// Keeps the two clocks apart (docs/TIME.md): modules that time real waits never read the decorative game clock, and
// real durations are formatted only by core/realtime.js. Run: node tools/time-check.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REAL = [
  'src/core/realtime.js',
  'src/activities/casino/',
  'src/activities/study/',
  'src/activities/races/',
  'src/activities/farm/farming.js',
  'src/activities/farm/farmloot.js',
  'src/activities/foraging/fungiloot.js',
  'src/activities/fishing/frenzy.js',
  'src/activities/fishing/frenzyview.js',
  'src/world/traffic.js',
  'src/world/trafficplan.js',
  'src/world/trafficyield.js',
  'src/world/signals.js',
  'src/world/trafficlights.js',
  'src/net/casino.js',
  'src/net/race.js',
  'src/net/ledger.js',
  'src/net/saves.js',
  'src/ui/phone/call.js',
  'src/ui/phone/account.js',
  'src/ui/phone/messages.js',
  'server/casino.js',
  'server/race.js',
  'server/poker.js',
  'server/blackjack.js',
  'server/duel.js',
  'server/study.js',
  'server/social.js',
  'server/magic.js',
  'server/session.js',
];
const GAME = /from '[^']*(core\/gametime|net\/clock)\.js'/;
const MMSS = /\b60(000)?\b.*':'.*padStart\(2, '0'\)|padStart\(2, '0'\).*':'.*\b60(000)?\b/;
const FORMATTERS = new Set(['src/core/realtime.js', 'src/core/gametime.js']);

const walk = (dir) => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
  const rel = dir + '/' + e.name;
  return e.isDirectory() ? (e.name === 'test' || e.name === 'node_modules' ? [] : walk(rel)) : e.name.endsWith('.js') ? [rel] : [];
});

const errors = [];
const files = [...walk('src'), ...walk('server')];
for (const rel of REAL) if (!files.some((f) => f === rel || f.startsWith(rel))) errors.push(rel + ' is listed as real time but does not exist');
for (const f of files) {
  const lines = fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n');
  const real = REAL.some((r) => f === r || f.startsWith(r));
  lines.forEach((line, i) => {
    if (real && GAME.test(line)) errors.push(f + ':' + (i + 1) + ' times real waits but imports the game clock');
    if (!FORMATTERS.has(f) && MMSS.test(line)) errors.push(f + ':' + (i + 1) + ' formats a duration by hand; use clock() or formatDuration() from core/realtime.js');
  });
}

if (errors.length) {
  for (const e of errors) console.error('✗ ' + e);
  process.exit(1);
}
console.log('time-check: ' + files.length + ' modules, ' + REAL.length + ' real-time entries: OK');
