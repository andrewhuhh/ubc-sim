// The Homecoming conversation's wiring and lines (activities/quests/talk.js, quests.js). main.js must hand Quests the
// ctx tools/capture-talk.js stands in for (so tools/talk-test.mjs tests the real paths): held keys and touches cleared,
// the pointer asked back, and the interruptions it reports (a held object such as the phone, the fight's knock
// screen); count a conversation as a focused view (prompt, E and world labels held); and hand CameraRig its focus pose.
// Every step's conversation is 1 to 3 short lines, the giver's text or [who, text] for a known speaker, and ends on the
// giver's line naming what to do. node tools/talk-check.mjs
import fs from 'node:fs';
import { QUEST } from '../src/activities/quests/questdata.js';

let failed = 0;
const check = (ok, what) => { if (!ok) failed++; console.log((ok ? 'ok   ' : 'FAIL ') + what); };
const main = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const cap = fs.readFileSync(new URL('./capture-talk.js', import.meta.url), 'utf8');
const ctxOf = (src) => src.match(/new Quests\(\{([\s\S]*?)\}, (?:interiors|\{ riders: \[\] \})\)/)?.[1] || '';
const m = ctxOf(main), c = ctxOf(cap);
check(/release: \(\) => \{ keys\.clear\(\); touch\?\.reset\(\); \}/.test(m) && /release: \(\) => \{ keys\.clear\(\); tc\?\.reset\(\); \}/.test(c), 'Quests release clears held keys and touches, in main.js and the stand-in');
check(/lock: lockPointer/.test(m), 'Quests asks the pointer back through lockPointer');
check(/interrupts: \(\) => \(held\.active \? 'held' : knockcam\.active \? 'knock' : null\)/.test(m) && /interrupts: \(\) => \(game\.held\.active \? 'held' : game\.knock \? 'knock' : null\)/.test(c), 'interruptions: a held object (the phone too) and the knock screen, the same in main.js and the stand-in');
check(/state: \(\) => state/.test(m) && /hud: \$\('hud'\)/.test(m) && /touch: TOUCH/.test(m) && /look: myLook/.test(m), 'Quests gets the game state, the HUD, touch and the player\'s look');
check(/const focused = \(\) => [^\n]*\|\| quests\.talking;/.test(main), 'a conversation is a focused view (focused())');
check(/held: \(\) => [^,\n]*\|\| quests\.focus,/.test(main), 'CameraRig blends to the conversation\'s focus pose');

const Q = QUEST.homecoming, who = new Set(['giver', 'me']);
for (const s of Q.steps) {
  for (const k of ['talk', 'again']) {
    const lines = s[k];
    if (!lines) continue;
    const ok = Array.isArray(lines) && lines.length >= 1 && lines.length <= 3 && lines.every((l) => typeof l === 'string' ? l.length > 0 : Array.isArray(l) && who.has(l[0]) && typeof l[1] === 'string' && l[1].length > 0);
    const last = lines.at(-1);
    check(ok && (typeof last === 'string' || last[0] === 'giver'), s.id + '.' + k + ': 1 to 3 lines, ending on the giver\'s');
  }
}
check(!!Q.steps.find((s) => s.id === 'fish')?.talk && !!Q.steps.find((s) => s.id === 'deliver')?.talk, 'meeting (onto fish) and handing in the fish (onto deliver) each have a conversation');
console.log(failed ? failed + ' failed' : 'all pass');
process.exit(failed ? 1 : 0);
