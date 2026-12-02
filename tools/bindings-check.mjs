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

console.log('bindings-check: ok');
