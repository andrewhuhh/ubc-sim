// The Homecoming conversation's wiring and lines (activities/quests/talk.js, quests.js). main.js must hand Quests a ctx
// that clears held keys and touches, asks the pointer back and reports what interrupts it (a held object such as the
// phone, the fight's knock screen); count a conversation as a focused view (prompt, E and world labels held); and hand CameraRig its focus pose.
// Every step's conversation is 1 to 3 short lines, the giver's text or [who, text] for a known speaker, and ends on the
// giver's line naming what to do. tools/capture-talk.js must run main.js's own wiring (tools/talk-test.mjs drives it).
// node tools/talk-check.mjs
import './browserish.mjs';
import fs from 'node:fs';
import { QUEST } from '../src/activities/quests/questdata.js';

let failed = 0;
const check = (ok, what) => { if (!ok) failed++; console.log((ok ? 'ok   ' : 'FAIL ') + what); };
const main = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const cap = fs.readFileSync(new URL('./capture-talk.js', import.meta.url), 'utf8');
const ctxOf = (src) => src.match(/new Quests\(\{([\s\S]*?)\}, (?:interiors|\{ riders: \[\] \})\)/)?.[1] || '';
const m = ctxOf(main), c = ctxOf(cap);
check(/release: \(\) => \{ keys\.clear\(\); touch\?\.reset\(\); \}/.test(m), 'Quests release clears held keys and touches');
check(/lock: lockPointer/.test(m), 'Quests asks the pointer back through lockPointer');
check(/sees: \(a, b\) => physics\.segmentBlocked\(a, b\) >= 0\.98/.test(m), 'the framing checks its line of sight against the game\'s physics');
check(/busy: \(\) => focused\(\) \|\| mp\.chat\.isOpen/.test(m), 'a late server reply never opens it over a focused view or open chat');
check(/interrupts: \(\) => \(held\.active \? 'held' : knockcam\.active \? 'knock' : null\)/.test(m), 'interruptions: a held object (the phone too) and the knock screen');
check(/release: expr\(release\), interrupts: expr\(interrupts\), sees: expr\(sees\), busy: expr\(busy\)/.test(c) && cap.includes("cut('const isTyping = (e) =>', 'function right(h)')") && cap.includes("cut('canvas.addEventListener(\\'click\\'', 'function droneInput(')") && cap.includes("cut('const focused = () => '"), 'tools/capture-talk.js runs main.js\'s own release, interrupts, sees, busy, focused(), look listeners and key block');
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
// The framing: the near shoulder when nothing is in the way, the other shoulder or closer in where something is, and
// no framing when every one is blocked.
const F = await import('../src/activities/quests/talk.js');
const sp = { x: 0, y: 0, z: 0 }, pl = { x: 0, y: 0, z: 2 };
const near = F.frameOf(sp, pl, false, 1, 1), other = F.frameOf(sp, pl, false, -1, 1);
check(F.frameFor(sp, pl, false).eye.distanceTo(near.eye) < 1e-9, 'framing: over the near shoulder when nothing is in the way');
check(F.frameFor(sp, pl, false, (a) => a.distanceTo(near.eye) > 1e-6).eye.distanceTo(other.eye) < 1e-9, 'framing: the other shoulder when the near one is blocked');
check(F.frameFor(sp, pl, false, () => false) === null, 'framing: none (the camera stays) when every framing is blocked');
console.log(failed ? failed + ' failed' : 'all pass');
process.exit(failed ? 1 : 0);
