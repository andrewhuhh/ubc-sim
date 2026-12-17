// The quest tracker's Homecoming step (activities/quests/quests.js view(), ui/tracker.js `quest`): nothing before the
// giver is met, the current step from then until the quest is done, the Courier step following the open job (take
// one, collect it, hand it over), the step under a tracked waypoint without repeating the place it names (but naming
// it under an unrelated one), and nothing while a race holds the slot.
// node tools/questtrack-check.mjs
import './browserish.mjs';

let failed = 0;
const check = (ok, what, got) => { if (!ok) failed++; console.log((ok ? 'ok   ' : 'FAIL ') + what + (ok || got === undefined ? '' : '  ' + JSON.stringify(got))); };
const THREE = await import('three');
const els = {};
const el = (id) => (els[id] ||= { id, hidden: true, dataset: {}, style: { setProperty() {}, transform: '' }, innerHTML: '', textContent: '', offsetHeight: 0, querySelector: () => null });
globalThis.document.getElementById = el;
const { QuestTracker } = await import('../src/ui/tracker.js');
const { Quests } = await import('../src/activities/quests/quests.js');
const { QUEST } = await import('../src/activities/quests/questdata.js');
const Q = QUEST.homecoming;

const tracker = new QuestTracker();
let job = null;
const quests = new Quests({ scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), player: { pos: new THREE.Vector3() }, toast() {}, tips: { show() {} }, tracker, job: () => job, inside: () => false, state: () => 'menu' }, { riders: [] });
const shown = () => (el('tracker').hidden ? null : { by: el('tracker').dataset.by, name: el('tk-name').innerHTML.replace(/<[^>]+>/g, ''), rows: [...el('tk-list').innerHTML.matchAll(/<li[^>]*><span>([^<]*)<\/span>/g)].map((m) => m[1]) });
const at = (step) => { quests.set(step); quests.update(0); return shown(); };

check(at(0) === null, 'nothing before the giver is met');
let s = at(1);
check(s?.by === 'quest' && s.name === Q.name && s.rows[0] === Q.steps[1].name, 'after meeting, the fish step shows on its own', s);
s = at(2);
check(s?.rows.join(' | ') === Q.steps[2].name + ' | Take a job in Courier on your phone', 'the Courier step says where to take a job', s);
job = { state: 'taken', from: 'bluechip', to: 'totem' };
s = at(2);
check(s?.rows[1] === 'Collect the order · Blue Chip Cafe', 'a taken job: collect it at the sender', s);
tracker.show('track', { name: 'Blue Chip Cafe', icon: 'target', value: '120 m', dir: 0.3 });
s = shown();
check(s?.by === 'track' && s.name === 'Blue Chip Cafe' && s.rows.join(' | ') === Q.name + ' | ' + Q.steps[2].name + ' | Collect the order', 'under the tracked sender: the step without repeating the place', s);
job = { state: 'picked', from: 'bluechip', to: 'totem' };
tracker.show('track', { name: 'Totem Park', icon: 'target', value: '640 m', dir: -0.4 });
quests.update(0);
check(shown()?.rows[2] === 'Hand over the order', 'picked up, tracking the recipient: hand it over', shown());
tracker.show('track', { name: 'Rose Garden', icon: 'target', value: '900 m', dir: 1 });
check(shown()?.name === 'Rose Garden' && shown().rows[2] === 'Hand over the order · Totem Park', 'under an unrelated waypoint, the recipient is still named', shown());
tracker.clear('track');
check(shown()?.rows[1] === 'Hand over the order · Totem Park', 'with nothing tracked, the recipient is named', shown());
tracker.show('race', { name: 'Grand Loop', value: '1:02', rows: [{ text: 'Gate 2' }] });
check(shown()?.by === 'race' && !shown().rows.includes(Q.steps[2].name), 'a race holds the slot alone', shown());
tracker.clear('race');
job = null;
s = at(6);
check(s?.rows.join(' | ') === Q.steps[6].name + ' | Then talk to the Thunderbird', 'the crew step says to talk to the Thunderbird', s);
check(at(Q.steps.length) === null, 'cleared once the quest is done');
const { Courier } = await import('../src/activities/courier/courier.js');
const { handOf, RULES } = await import('../src/activities/courier/courierdata.js');
const h = handOf('bluechip');
const courier = new Courier({ player: { pos: { x: h.x + 3, z: h.z + 4 } }, tracker });
check(courier.pickupDistance('bluechip') === 5, 'pickup distance is to the sender, not the storefront centre');
courier.job = { state: 'taken', from: 'bluechip', to: 'totem', took: 0 };
courier.countdown(RULES.pickMs - 60001);
check(shown()?.name === 'Blue Chip Cafe' && el('tk-list').innerHTML.includes('1:01'), 'pickup countdown rounds up');
job = courier.job = { ...courier.job, state: 'picked', picked: 0, par: 120000 };
at(2);
tracker.show('track', { name: 'Totem Park', value: '125 m' });
courier.countdown(119999);
check(shown()?.rows.join('|') === 'Due in|' + Q.name + '|' + Q.steps[2].name + '|Hand over the order' && el('tk-list').innerHTML.includes('0:01'), 'one waypoint, deadline and Homecoming action', shown());
tracker.clear('track');
courier.countdown(120001);
check(shown()?.by === 'courier' && shown().rows[0] === 'Late · Expires in' && el('tk-list').innerHTML.includes('2:00'), 'late countdown remains after reaching a pin');
tracker.show('race', { name: 'Race' });
check(shown()?.rows.length === 0, 'race still takes priority');
tracker.clear('race');
courier.job = null;
courier.countdown();
check(shown()?.by === 'quest', 'handoff clears the timer without clearing the quest');
process.exit(failed ? 1 : 0);
