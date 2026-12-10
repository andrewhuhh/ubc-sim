// Checks coming back after a reload on a charter (player/restore.js, server/hulls.js BACK, AGA-548) on the real
// Charters, Physics and Aboard: a restore aboard waits for play, puts the rod away and lands on the cockpit of the
// charter that still runs; with her gone, a player from each anchorage lands on dry, walkable ground near it; and a
// socket that reconnects mid-game is not moved. Run: node tools/reboard-check.mjs
import './browserish.mjs';

const T = await import('../src/world/terrain.js');
await T.loadTerrain('data/terrain.bin');
const THREE = await import('three');
const D = await import('../src/world/charterdata.js');
const { Charters } = await import('../src/world/charters.js');
const { Physics } = await import('../src/world/physics.js');
const { Aboard } = await import('../src/player/aboard.js');
const { Restore, LANDING } = await import('../src/player/restore.js');
const { groundQueries, SHORE } = await import('../src/world/ground.js');

const fails = [];
const fail = (msg) => fails.push(msg);
const C = D.CHARTER;
const ch = new Charters({ scene: new THREE.Scene() });
ch.update(1234500, { x: 0, z: 0 });
const physics = new Physics({ buildings: [] });
physics.extra.push(ch);
const { openGround } = groundQueries({ areas: [] }, physics);
const P = { pos: new THREE.Vector3(), vel: new THREE.Vector3() };
const aboard = new Aboard({ charters: ch, player: P });
const land = (x, z, outside) => P.pos.set(x, physics.groundAt(x, z, outside ? T.WATER_LEVEL : 1e4, T.heightAt(x, z)), z);

for (let i = 0; i < D.ANCHORAGES.length; i++) {
  let stowed = 0, faced = null;
  const r = new Restore({ charters: ch, openGround, face: (h) => { faced = h; }, fishing: { equipped: true, toggle: (on) => { if (!on) stowed++; } }, teleport: land });
  r.heard([i]);
  if (r.frame(false, 0.1)) fail('charter ' + i + ': a restore aboard landed before the game plays');
  if (!r.frame(true, 0.1)) fail('charter ' + i + ': a restore aboard did not land');
  aboard.update();
  const on = aboard.on;
  if (on?.i !== i || Math.abs(on.ly - D.deckAt(LANDING.lz)) > 0.05 || Math.hypot(on.lx - LANDING.lx, on.lz - LANDING.lz) > 0.05) fail('charter ' + i + ': a restore aboard did not land on her cockpit (' + JSON.stringify(on) + ')');
  if (!stowed) fail('charter ' + i + ': a restore aboard left the rod out');
  if (Math.abs(faced - ch.poses[i].a) > 1e-9) fail('charter ' + i + ': a restore aboard does not face her bow');
}
if (LANDING.lz > C.cabin[0] - 0.5 || Math.abs(LANDING.lx) > D.halfWidth(LANDING.lz) - C.inset - 0.5) fail('LANDING is not clear of the cabin and the rails');

for (const An of D.ANCHORAGES) {
  const r = new Restore({ charters: ch, openGround, face() {}, fishing: { equipped: false }, teleport: (x, z) => land(x, z, true) });
  r.heard([-1, An.x, An.z]);
  const t = performance.now(), at = r.frame(true, 0.1), ms = performance.now() - t;
  if (!at || at.deck !== -1) {
    fail(An.id + ': no shore found for a player whose charter is gone');
    continue;
  }
  const far = Math.hypot(at.x - An.x, at.z - An.z);
  if (T.heightAt(at.x, at.z) < T.WATER_LEVEL + 0.3 || !openGround(at.x, at.z, 1.2)) fail(An.id + ': the shore found is in the water or inside a collider');
  if (far > SHORE.max || far > 700) fail(An.id + ': the shore found is ' + Math.round(far) + ' m from the anchorage');
  if (ms > 500) fail(An.id + ': the shore search took ' + Math.round(ms) + ' ms');
}

const late = new Restore({ charters: ch, openGround, face() {}, fishing: { equipped: false }, teleport() { fail('a socket that reconnected mid-game was restored'); } });
late.frame(true, 20);
late.heard([0]);
late.frame(true, 0.1);

if (fails.length) {
  console.error(fails.join('\n'));
  process.exit(1);
}
console.log('reboard-check: ' + D.ANCHORAGES.length + ' charters, restore aboard and to the shore: OK');
