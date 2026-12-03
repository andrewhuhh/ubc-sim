import assert from 'node:assert/strict';
import { register } from 'node:module';

const three = new URL('../vendor/three.module.min.js', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent('export function resolve(s,c,n){return n(s==="three"?' + JSON.stringify(three) + ':s,c)}'));
globalThis.location = { search: '' };
const { bystander, pushPastHosts, registerBystanders } = await import('../src/npc/bystander.js');
const host = { shown: true, scale: 1, target: bystander(() => {}) };
host.target.position.set(2, 7, 4);
let live = true;
registerBystanders(() => live && [host]);
const player = { x: 2, y: 7, z: 4 };
pushPastHosts(player, 0.3);
assert(player.z > 4 && player.z < 4.62, 'overlapping the host separates the walker gently');
assert.deepEqual(host.target.position.toArray(), [2, 7, 4], 'service NPC stays at their post');
for (const [active, shown, y] of [[false, true, 7], [true, false, 7], [true, true, 10]]) {
  live = active;
  host.shown = shown;
  const other = { x: 2, y, z: 4 };
  pushPastHosts(other, 0.3);
  assert.deepEqual(other, { x: 2, y, z: 4 }, 'inactive, hidden and other-floor hosts do not block the player');
}
console.log('hosts-check: OK');
