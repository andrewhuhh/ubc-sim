// Key rebinding round trip: changes made through bindings.js survive a reload of the v2 save.
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.document = { querySelectorAll: () => [] };

let n = 0;
const boot = async () => (await import('../src/core/bindings.js?' + ++n)).bindings;
const saved = () => JSON.parse(mem.get('ubcsim.keys'));

let K = await boot();
assert.deepEqual(K.keys('jump'), ['Space', null]);
assert.ok(!mem.has('ubcsim.keys'));

K.set('jump', 1, 'F2');
assert.ok(K.is({ code: 'F2' }, 'jump'));
assert.equal(saved().v, 2);
assert.deepEqual(saved().keys, { jump: ['Space', 'F2'] });
K = await boot();
assert.deepEqual(K.keys('jump'), ['Space', 'F2']);

K.set('sprint', 0, 'ShiftRight');
K = await boot();
assert.ok(K.is({ code: 'ShiftLeft' }, 'sprint'));

K.swap('jump', 0, 'KeyE');
K = await boot();
assert.deepEqual(K.keys('jump'), ['KeyE', 'F2']);
assert.deepEqual(K.keys('interact'), ['Space', null]);
assert.ok(!K.is({ code: 'KeyE' }, 'interact'));

K.set('jump', 1, null);
K = await boot();
assert.deepEqual(K.keys('jump'), ['KeyE', null]);

K.reset();
assert.deepEqual(saved().keys, {});
K = await boot();
assert.deepEqual(K.keys('interact'), ['KeyE', null]);
assert.deepEqual(K.bound('swing'), ['KeyX']);
assert.deepEqual(K.bound('shoulder'), []);

// Layers: defaults never clash, and only live layers fire.
const { ACTIONS, clash } = await import('../src/core/bindings.js?' + ++n);
for (const a of ACTIONS) for (const b of ACTIONS) {
  if (a.id < b.id && clash(a.id, b.id) && a.keys.some((k) => b.keys.includes(k))) assert.fail(a.id + ' and ' + b.id + ' clash by default');
}
assert.ok(!clash('jump', 'tableGo') && !clash('reload', 'rod') && clash('chat', 'tableGo') && clash('jump', 'reload'));
const { BALLFIGHT_OPEN } = await import('../src/core/flags.js');
assert.equal(ACTIONS.some((a) => a.id === 'fight'), BALLFIGHT_OPEN);
assert.deepEqual(K.users('Space', 'tableGo'), []);
assert.deepEqual(K.users('Space', 'chat'), ['jump', 'tableGo']);

const ctx = { table: false, gear: false };
K.context(() => ctx);
const down = (code) => ({ code, type: 'keydown' });
assert.ok(K.is(down('Space'), 'jump') && !K.is(down('Space'), 'tableGo'));
assert.ok(K.is(down('KeyR'), 'rod') && !K.is(down('KeyR'), 'reload'));
assert.equal(K.is(down('KeyP'), 'fight'), BALLFIGHT_OPEN);
ctx.gear = true;
assert.ok(K.is(down('KeyR'), 'reload') && !K.is(down('KeyR'), 'rod'));
ctx.table = true;
assert.ok(K.is(down('Space'), 'tableGo') && !K.is(down('Space'), 'jump') && !K.is(down('KeyR'), 'reload'));
assert.ok(K.is(down('KeyT'), 'chat') && K.is(down('KeyE'), 'interact'));
assert.ok(!K.held(new Set(['KeyW']), 'forward'));
assert.ok(K.is({ code: 'Space', type: 'keyup' }, 'jump'));
ctx.table = false;
ctx.study = true;
assert.ok(K.is(down('KeyN'), 'studyClock') && !K.is(down('KeyN'), 'phone') && !K.is(down('KeyE'), 'interact') && !K.is(down('KeyT'), 'chat') && !K.held(new Set(['KeyW']), 'forward'));
ctx.study = false;
assert.ok(!K.is(down('KeyN'), 'studyClock') && K.is(down('KeyN'), 'phone'));
ctx.camera = true;
assert.ok(K.held(new Set(['KeyW']), 'forward') && K.is(down('Space'), 'jump') && K.is(down('KeyO'), 'camera') && K.is(down('KeyR'), 'pose') && K.is(down('Enter'), 'shutter'));
assert.ok(!K.is(down('KeyE'), 'interact') && !K.is(down('Enter'), 'chat') && !K.is(down('KeyF'), 'view') && !K.is(down('KeyR'), 'rod') && !K.is(down('KeyN'), 'phone'));
assert.ok(clash('jump', 'pose') && !clash('chat', 'shutter') && !clash('view', 'droneHome'));
ctx.camera = false;
assert.ok(!K.is(down('KeyR'), 'pose') && K.is(down('KeyR'), 'reload'));

// A save from before layers keeps its custom keys, and a chip moved onto a world key stays there.
mem.set('ubcsim.keys', JSON.stringify({ v: 2, base: Object.fromEntries(ACTIONS.map((a) => [a.id, a.keys])), keys: { chip4: ['KeyW', null], jump: ['KeyE', null] } }));
K = await boot();
assert.deepEqual(K.keys('chip4'), ['KeyW', null]);
assert.deepEqual(K.keys('forward'), ['KeyW', 'ArrowUp']);
assert.deepEqual(K.keys('jump'), ['KeyE', null]);
assert.deepEqual(K.users('KeyW', 'chip4'), []);

// A switched-off feature's actions keep their saved keys through other changes, so switching it back on restores them.
if (!BALLFIGHT_OPEN) {
  mem.set('ubcsim.keys', JSON.stringify({ v: 2, base: Object.fromEntries(ACTIONS.map((a) => [a.id, a.keys])), keys: { fight: ['KeyO', null] } }));
  K = await boot();
  assert.deepEqual(K.keys('fight'), []);
  K.set('jump', 1, 'F2');
  assert.deepEqual(saved().keys, { fight: ['KeyO', null], jump: ['Space', 'F2'] });
  assert.deepEqual(saved().base.fight, ['KeyP']);
  K = await boot();
  assert.deepEqual(saved().keys.fight, ['KeyO', null]);
}


// Crouch went from Ctrl to C and the flashlight moved from C (to H, then R): untouched saves follow, custom binds are kept.
const OLD = { ...Object.fromEntries(ACTIONS.map((a) => [a.id, a.keys])), crouch: ['Ctrl'], flashlight: ['KeyC'] };
mem.set('ubcsim.keys', JSON.stringify({ v: 2, base: OLD, keys: {} }));
K = await boot();
assert.deepEqual(K.keys('crouch'), ['KeyC', null]);
assert.deepEqual(K.keys('flashlight'), ['KeyR', null]);
assert.ok(!K.is({ code: 'ControlRight' }, 'crouch') && K.is({ code: 'KeyC' }, 'crouch'));
mem.set('ubcsim.keys', JSON.stringify({ v: 2, base: OLD, keys: { crouch: ['Ctrl', 'KeyZ'] } }));
K = await boot();
assert.deepEqual(K.keys('crouch'), ['Ctrl', 'KeyZ']);
assert.deepEqual(K.keys('flashlight'), ['KeyR', null]);
mem.set('ubcsim.keys', JSON.stringify({ v: 2, base: OLD, keys: { flashlight: ['KeyG', null] } }));
K = await boot();
assert.deepEqual(K.keys('flashlight'), ['KeyG', null]);
assert.deepEqual(K.keys('crouch'), ['KeyC', null]);

// The horn and the flashlight left H for R so H is only for the interface: an untouched save follows, a custom horn stays.
const ONH = { ...Object.fromEntries(ACTIONS.map((a) => [a.id, a.keys])), horn: ['KeyH'], flashlight: ['KeyH'] };
mem.set('ubcsim.keys', JSON.stringify({ v: 2, base: ONH, keys: {} }));
K = await boot();
assert.deepEqual(K.keys('horn'), ['KeyR', null]);
assert.deepEqual(K.keys('flashlight'), ['KeyR', null]);
assert.deepEqual(K.keys('dismiss'), ['KeyH', null]);
mem.set('ubcsim.keys', JSON.stringify({ v: 2, base: ONH, keys: { horn: ['KeyH', 'KeyB'] } }));
K = await boot();
assert.deepEqual(K.keys('horn'), ['KeyH', 'KeyB']);
assert.deepEqual(K.keys('flashlight'), ['KeyR', null]);
K.context(() => ({ driving: true }));
assert.ok(K.live('horn') && !K.live('flashlight'));
K.context(() => ({}));
assert.ok(!K.live('horn') && K.live('flashlight'));
K.context(null);

// Ctrl left crouch for the emote wheel. A save on the old Ctrl-or-C default moves over once, with a notice; a custom
// crouch on Ctrl stays, and the emote key then waits unbound with its own notice.
const CTRL = { ...Object.fromEntries(ACTIONS.filter((a) => a.id !== 'emote').map((a) => [a.id, a.keys])), crouch: ['Ctrl', 'KeyC'] };
mem.set('ubcsim.keys', JSON.stringify({ v: 2, base: CTRL, keys: {} }));
let notes = (await import('../src/core/bindings.js?' + ++n));
K = notes.bindings;
assert.deepEqual(K.keys('crouch'), ['KeyC', null]);
assert.deepEqual(K.keys('emote'), ['Ctrl', null]);
assert.ok(K.is({ code: 'ControlLeft' }, 'emote'));
assert.deepEqual(notes.notices, ['Ctrl is now Emotes; Crouch is C.']);
assert.deepEqual(saved().base.crouch, ['KeyC']);
notes = (await import('../src/core/bindings.js?' + ++n));
assert.deepEqual(notes.notices, [], 'the move is announced once');
mem.set('ubcsim.keys', JSON.stringify({ v: 2, base: CTRL, keys: { crouch: ['Ctrl', 'KeyX'] } }));
notes = (await import('../src/core/bindings.js?' + ++n));
assert.deepEqual(notes.bindings.keys('crouch'), ['Ctrl', 'KeyX']);
assert.deepEqual(notes.bindings.keys('emote'), [null, null]);
assert.deepEqual(notes.notices, ['Emotes is unbound because Ctrl is your Crouch; set it in Settings.']);

// While the emote wheel is up only the emote key (and held voice) stays live, so movement keys do nothing.
K.context(() => ({ wheel: true }));
assert.ok(!K.live('forward') && !K.live('interact') && K.live('emote') && K.live('voice'));
K.context(() => ({ driving: true }));
assert.ok(!K.live('emote'));
K.context(null);
assert.ok(!clash('flashlight', 'tableClear') && clash('flashlight', 'crouch'));

// A key reports only the actions that can be live with the one being bound: an Always key also fires at the table.
assert.equal(new Set(ACTIONS.map((a) => a.id)).size, ACTIONS.length);
mem.set('ubcsim.keys', JSON.stringify({ v: 2, base: OLD, keys: { crouch: ['KeyC', null] } }));
K = await boot();
assert.deepEqual(K.users('KeyC', 'bike'), ['crouch']);
assert.deepEqual(K.users('KeyC', 'tableGo'), ['tableClear']);
assert.deepEqual(K.users('KeyC', 'fps'), ['crouch', 'tableClear']);

// Clashes follow the contexts that can hold together, not the layer tree: fishing and on foot are siblings that are
// both live on foot, while club gear and fishing, or the world and a table, exclude each other.
assert.ok(clash('kick', 'rod') && clash('rod', 'kick') && clash('kick', 'aim') && clash('rod', 'ready'));
assert.ok(!clash('rod', 'reload') && !clash('aim', 'cast') && !clash('kick', 'tableHit') && !clash('ready', 'tableHit'));
assert.ok(!clash('kick', 'horn') && !clash('flashlight', 'rod') && !clash('horn', 'rod') && !clash('dismiss', 'ready'));
assert.ok(!clash('studyClock', 'phone') && !clash('pose', 'rod') && clash('pose', 'jump'));
// In your home reuses Call bike's B: the bike is never live in your own room, and Decorating keeps the key that ends it.
assert.ok(!clash('furnish', 'bike') && !clash('furnish', 'tableDouble') && clash('furnish', 'view') && clash('furnish', 'recall'));
{
  const home = { home: true };
  K.context(() => home);
  assert.ok(K.is(down('KeyB'), 'furnish') && !K.is(down('KeyB'), 'bike'));
  home.decor = true;
  assert.ok(K.is(down('KeyB'), 'furnish') && !K.is(down('KeyF'), 'view'));
  home.home = false;
  home.decor = false;
  assert.ok(!K.is(down('KeyB'), 'furnish') && K.is(down('KeyB'), 'bike'));
  home.driving = true;
  assert.ok(!K.is(down('KeyB'), 'furnish'));
}
mem.delete('ubcsim.keys');
K = await boot();
assert.deepEqual(K.users('KeyR', 'flashlight'), []);
assert.deepEqual(K.users('KeyR', 'dismiss'), ['flashlight', 'horn', 'reload', 'rod', 'pose']);
assert.deepEqual(K.users('KeyH', 'rod'), ['dismiss', 'ready']);
K.swap('dismiss', 0, 'KeyR');
assert.deepEqual(K.bound('rod'), ['KeyH']);
assert.deepEqual(K.bound('flashlight'), ['KeyH']);
assert.deepEqual(K.bound('horn'), ['KeyH']);
assert.deepEqual(K.bound('dismiss'), ['KeyR']);
const foot = { table: false, gear: false, driving: false };
K.context(() => foot);
assert.ok(K.is(down('KeyR'), 'dismiss') && !K.is(down('KeyR'), 'flashlight'));
mem.set('ubcsim.keys', JSON.stringify({ v: 2, base: { ...OLD, rod: ['KeyT'] }, keys: { dismiss: ['KeyR', null] } }));
K = await boot();
assert.deepEqual(K.keys('rod'), [null, null]);
assert.deepEqual(K.keys('reload'), ['KeyR', null]);
K.reset();

const beforeSling = { ...saved().base, swing: [], shoulder: ['KeyX'] };
for (const [keys, swing, shoulder] of [
  [{}, ['KeyX'], []],
  [{ shoulder: ['KeyX', 'F2'] }, [], ['KeyX', 'F2']],
  [{ swing: ['KeyP', 'KeyZ'], shoulder: ['F2', null] }, ['KeyP', 'KeyZ'], ['F2']],
]) {
  mem.set('ubcsim.keys', JSON.stringify({ v: 2, base: beforeSling, keys }));
  K = await boot();
  assert.deepEqual(K.bound('swing'), swing);
  assert.deepEqual(K.bound('shoulder'), shoulder);
}

// V is planting on foot and cast / reel back with a rod out: one context at a time, never both. A save from before
// cast had a default keeps a custom V elsewhere and leaves cast unbound with a notice.
assert.ok(!clash('plant', 'cast') && clash('cast', 'map') && clash('plant', 'map') && clash('cast', 'kick') && clash('plant', 'kick'));
mem.delete('ubcsim.keys');
K = await boot();
assert.deepEqual(K.bound('cast'), ['KeyV']);
assert.deepEqual(K.bound('plant'), ['KeyV']);
assert.deepEqual(K.users('KeyV', 'cast'), []);
assert.deepEqual(K.users('KeyV', 'map'), ['plant', 'cast', 'tableStand']);
for (const rod of [false, true]) {
  K.context(() => ({ table: false, gear: false, driving: false, rod }));
  assert.equal(K.is(down('KeyV'), 'cast'), rod);
  assert.equal(K.is(down('KeyV'), 'plant'), !rod);
}
K.context(() => ({ table: true, rod: false }));
assert.ok(K.is(down('KeyV'), 'tableStand') && !K.is(down('KeyV'), 'plant') && !K.is(down('KeyV'), 'cast'));
K.context(() => null);
K.reset();
const beforeCast = { ...saved().base, cast: [] };
mem.set('ubcsim.keys', JSON.stringify({ v: 2, base: beforeCast, keys: {} }));
K = await boot();
assert.deepEqual(K.bound('cast'), ['KeyV']);
mem.set('ubcsim.keys', JSON.stringify({ v: 2, base: beforeCast, keys: { map: ['KeyV', null], plant: ['KeyP', null] } }));
const before = (await import('../src/core/bindings.js?' + (n + 1))).notices;
K = await boot();
assert.deepEqual(K.bound('cast'), []);
assert.deepEqual(K.bound('map'), ['KeyV']);
assert.ok(before.some((t) => t.startsWith('Cast / reel back is unbound because V is your Map')));
mem.set('ubcsim.keys', JSON.stringify({ v: 2, base: beforeCast, keys: { plant: ['KeyV', 'KeyP'] } }));
K = await boot();
assert.deepEqual(K.bound('cast'), ['KeyV']);
K.reset();

// / became the chat command key and the Tips guidebook moved to F2, which nothing else uses in any layer. A save on the
// old default follows once, with a notice; a custom Tips keeps its keys, and a custom / anywhere keeps / from the command.
mem.delete('ubcsim.keys');
K = await boot();
assert.deepEqual(K.bound('tips'), ['F2']);
assert.deepEqual(K.bound('command'), ['Slash']);
assert.deepEqual(ACTIONS.filter((a) => a.keys.includes('F2')).map((a) => a.id), ['tips']);
assert.deepEqual(K.users('F2', 'tips'), []);
assert.deepEqual(K.users('Slash', 'command'), []);
const beforeSlash = { ...Object.fromEntries(ACTIONS.map((a) => [a.id, a.keys])), tips: ['Slash'] };
delete beforeSlash.command;
const slashSave = (keys) => mem.set('ubcsim.keys', JSON.stringify({ v: 2, base: beforeSlash, keys }));
const slashBoot = async () => (await import('../src/core/bindings.js?' + ++n));
slashSave({});
notes = await slashBoot();
assert.deepEqual(notes.bindings.bound('tips'), ['F2']);
assert.deepEqual(notes.bindings.bound('command'), ['Slash']);
assert.deepEqual(notes.notices, ['/ is now Chat command; Tips guidebook is F2.']);
assert.deepEqual(saved().keys, {});
notes = await slashBoot();
assert.deepEqual(notes.notices, [], 'the move is announced once');
slashSave({ tips: ['F3', null] });
notes = await slashBoot();
assert.deepEqual(notes.bindings.bound('tips'), ['F3']);
assert.deepEqual(notes.bindings.bound('command'), ['Slash']);
assert.deepEqual(notes.notices, []);
slashSave({ tips: ['Slash', 'F3'] });
notes = await slashBoot();
assert.deepEqual(notes.bindings.bound('tips'), ['Slash', 'F3']);
assert.deepEqual(notes.bindings.bound('command'), []);
assert.deepEqual(notes.notices, ['Chat command is unbound because / is your Tips guidebook; set it in Settings.']);
slashSave({ map: ['Slash', null] });
notes = await slashBoot();
assert.deepEqual(notes.bindings.bound('map'), ['Slash']);
assert.deepEqual(notes.bindings.bound('command'), []);
assert.deepEqual(notes.bindings.bound('tips'), ['F2']);
assert.ok(notes.notices.includes('Chat command is unbound because / is your Map; set it in Settings.'));
mem.delete('ubcsim.keys');

console.log('bindings-check: ok');
