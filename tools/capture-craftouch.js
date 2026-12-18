import { bindings as K, norm } from '../src/core/bindings.js';
import { CRAFTS, SHAPE } from '../src/world/craftdata.js';
import { buildCraft, craftMaterials } from '../src/world/craftmodels.js';
import { Cabin } from '../src/player/cabin.js';

// The flight controls on a touch phone (player/cabin.js), in isolation: the game's touch HUD (capture.js cinematic
// 'hud'), the seated prompt as resolveTarget gives it, and a Cabin seated at the controls of craft `arg` (0 floatplane,
// 1 helicopter) with its pilot recording the inputs main.js's step hands cabin.hold. No world, terrain or campus data.
export async function craftouch(arg, touch) {
  if (touch) touch.ctx.driving = () => false;
  const i = Number(arg) || 0, kind = CRAFTS[i].kind, keys = new Set(), got = [], acts = { out: 0, swap: 0 };
  addEventListener('keydown', (e) => {
    if (K.is(e, 'interact')) acts.out++;
    else if (K.is(e, 'passenger')) acts.swap++;
    else keys.add(norm(e.code));
  });
  addEventListener('keyup', (e) => keys.delete(norm(e.code)));
  const model = buildCraft(i, craftMaterials()), pose = { x: 0, y: 0, z: 0, a: 0, pitch: 0, roll: 0 };
  const crafts = { poses: [pose, pose], models: [model, model] };
  const pilot = { on: i, s: pose, shown: { c0: 0, c1: 0, c2: 0 }, tick: (c0, c1, c2) => got.push([c0, c1, c2]), resting: () => true, start() {}, stop() {} };
  const P = { pos: { set() {} }, vel: { set() {} } };
  const cabin = new Cabin({ crafts, world: null, pilot, player: P, avatar: { queue() {} }, net: { tid: 0 }, clock: () => 0, hint: () => K.hint('interact'), swapHint: () => K.hint('passenger') });
  cabin.on = { i, seat: 0 };
  cabin.crew[i] = SHAPE[kind].seats.map((s, k) => (k === 0 ? -1 : 0));
  const prompt = document.getElementById('prompt');
  prompt.hidden = false;
  prompt.innerHTML = cabin.prompt;
  /** One step as main.js runs it: the stick and keys into fwd and side, Shift or the stick's push for sprint, Space and C held. */
  function step() {
    const stick = touch?.move || { x: 0, y: 0, sprint: false };
    const clamp = (v) => Math.max(-1, Math.min(1, v));
    const fwd = clamp((K.held(keys, 'forward') ? 1 : 0) - (K.held(keys, 'back') ? 1 : 0) + stick.y);
    const side = clamp((K.held(keys, 'right') ? 1 : 0) - (K.held(keys, 'left') ? 1 : 0) + stick.x);
    cabin.hold(fwd, side, K.held(keys, 'sprint') || stick.sprint, K.held(keys, 'jump'), K.held(keys, 'crouch'));
    touch?.update();
    return { input: got[got.length - 1], acts: { ...acts }, keys: [...keys] };
  }
  touch?.update();
  window.__craft = { step, cabin };
  return step();
}
