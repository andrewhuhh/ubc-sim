// A bowl at Big Way Hot Pot played through in its interior (tools/capture.js interior=bigway&hotpot=<stage>): the real
// venue (activities/venues/hotpot.js) on the layout's spots, a player stood where each step happens and E and the call
// keys pressed as a player presses them, stopping at <stage>: bowls, fill, full, call, weigh, verdict, broth, cook, ready,
// carry, eat or done. &call=<cents> off the real price is the call made (0: free); 'none' makes no call. The bill is the
// offline prediction's (net/ledger.js). Throws when a step doesn't lead to the next. The camera is the player's eyes.
import * as THREE from 'three';
import { VENUES, BIGWAY } from '../src/activities/venues/venuedata.js';
import { venues } from '../src/activities/venues/venues.js';
import { ClubUI } from '../src/activities/kit/clubkit.js';
import { earn, balance } from '../src/economy/wallet.js';
import { bowlPrice } from '../src/economy/prices.js';
import { INGREDIENT } from '../src/activities/venues/bigwaydata.js';
import { bindings as K } from '../src/core/bindings.js';

const STAGES = ['bowls', 'fill', 'full', 'call', 'weigh', 'verdict', 'broth', 'cook', 'ready', 'carry', 'eat', 'done'];
const BOWL = ['bokchoy', 'beef', 'enoki', 'lotus', 'corn', 'shrimp', 'fishball', 'puff', 'beef', 'quailegg', 'udon', 'kelp'];

/** What the venue uses of world/furniture.js Seats, which loads the world's trees: sit on a spot, and E there. */
const chair = (player) => ({
  seat: null,
  get sitting() { return !!this.seat; },
  get prompt() { return K.hint('interact') + ' ' + (this.seat.use?.prompt() || 'Stand up'); },
  sit(s) { this.seat = { ...s }; player.pos.set(s.x + Math.sin(s.h) * 0.06, s.y - 0.45, s.z + Math.cos(s.h) * 0.06); },
  press() { if (!this.seat.use?.press()) this.seat = null; },
});

export async function playHotpot(stage, call, room, scene, camera) {
  if (!STAGES.includes(stage)) throw new Error('hotpot: ' + STAGES.join(', '));
  document.getElementById('hud')?.remove();
  document.body.insertAdjacentHTML('beforeend', '<div id="hud"></div>');
  const it = { frame: { x: 0, z: 0, a: 0 } }, opened = [], player = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), grounded: true, heading: 0 }, cam = { yaw: 0, pitch: 0 }, ui = new ClubUI(), log = [];
  const interiors = { find: (m) => (m.id === BIGWAY.place.id ? it : null), on: (k, fn) => k === 'open' && opened.push(fn), inside: it, riders: [] };
  const seats = chair(player);
  const ctx = { scene, camera, player, cam, interiors, seats, state: () => 'play', toast: (t) => log.push(t), tips: { show: (id) => log.push('tip:' + id), hide() {} }, net: { send: (...a) => log.push(a.join(':')) } };
  const v = venues(ctx, ui).find((x) => x.V === VENUES.find((V) => V.id === 'bigway'));
  const spots = room.spots.map((sp) => ({ ...sp, x: sp.s, z: sp.t, y: sp.y - room.y, heading: sp.heading + room.o.a }));
  for (const fn of opened) fn(it, { spots });
  const S = v.site, eye = () => {
    camera.position.set(player.pos.x, player.pos.y + 1.6, player.pos.z);
    camera.rotation.set(-cam.pitch, cam.yaw, 0, 'YXZ');
    camera.fov = 70;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
  };
  const run = (s) => { for (let t = 0; t < s; t += 1 / 60) { eye(); v.update(1 / 60); } };
  const real = (ms) => new Promise((r) => setTimeout(r, ms));
  const stand = (s, t, at) => {
    player.pos.set(s, S.y, t);
    const dx = at[0] - s, dz = at[2] - t, d = Math.hypot(dx, dz);
    cam.yaw = Math.atan2(-dx, -dz);
    cam.pitch = Math.atan2(S.y + 1.6 - at[1], d);
    run(0.1);
  };
  const need = (ok, what) => { if (!ok) throw new Error('hotpot: ' + what + ' (' + v.run?.state + ', prompt "' + v.prompt.replace(/<[^>]*>/g, '') + '")'); };
  const e = (label) => { need(v.prompt.includes(label), 'no "' + label + '"'); if (seats.sitting) seats.press(); else v.press(); };
  const key = (id) => dispatchEvent(new KeyboardEvent('keydown', { code: K.code(id), cancelable: true }));
  const end = () => {
    ui.setHud(v.hud());
    const prompt = seats.sitting ? seats.prompt : v.prompt;
    if (prompt) document.getElementById('hud').insertAdjacentHTML('beforeend', '<div id="prompt" class="ui-prompt bare">' + prompt + '</div>');
    v.cast.tags(camera, true);
    return { stage, state: v.run?.state ?? null, prompt: prompt.replace(/<[^>]*>/g, ''), picks: v.run?.picks.length ?? 0, best: v.best, cents: balance(), log };
  };
  const [bowls, scale, order, pass] = ['bowls', 'scale', 'order', 'pass'].map((r) => S.spot(r));
  earn(60, 'cairn');
  run(1);
  stand(bowls.s - 0.2, bowls.t - 0.2, [bowls.s, S.y + 0.95, bowls.t + 0.7]);
  if (stage === 'bowls') return end();
  e('Grab a bowl');
  const add = (id) => {
    const pan = v.pans.find((p) => p.id === id);
    stand(17.9, pan.sp.t + 0.15, [pan.sp.s, pan.sp.y, pan.sp.t]);
    need(v.focus?.id === id, 'aim at ' + id + ' focuses ' + v.focus?.id);
    e('Add ' + INGREDIENT[id].name);
  };
  for (const id of BOWL.slice(0, 6)) { add(id); run(0.6); }
  if (stage === 'fill') { add('fishball'); run(0.16); return end(); }
  for (const id of BOWL.slice(6)) { add(id); run(0.6); }
  while (v.prompt.includes('Add')) { v.press(); run(0.5); }
  need(v.prompt === 'Bowl is full', 'the bowl never fills');
  if (stage === 'full') return end();
  stand(scale.s, scale.t, [scale.s + 0.35, S.y + 1.45, scale.t + 1]);
  e('Put it on the scale');
  run(0.4);
  cam.yaw -= 0.24;
  if (call !== 'none') {
    const mean = bowlPrice(v.run.picks.reduce((g, id) => g + INGREDIENT[id].g, 0));
    key('right');
    need(v.run.guess === 1500, 'the first press starts the call');
    for (let i = 0; i < 90 && Math.abs(v.run.guess - mean) >= 50; i++) key(v.run.guess < mean ? 'forward' : 'back');
    for (let i = 0; i < 20 && Math.abs(v.run.guess - mean) > 5; i++) key(v.run.guess < mean ? 'right' : 'left');
    run(0.05);
  }
  if (stage === 'call') return end();
  const before = balance();
  e(call === 'none' ? 'Weigh it' : 'Call');
  await real(30);
  need(v.run.result?.ok, 'the scale refused: ' + v.run.result?.err);
  if (call !== 'none' && call != null) {
    // The capture makes its own luck: what the player called, set &call cents off what the bowl weighed in at.
    const x = v.run.result;
    v.run.guess = x.price + Number(call);
    Object.assign(x, Math.abs(call) <= 10 ? { off: 1, c: 0 } : Math.abs(call) <= 20 ? { off: 0.2, c: Math.round(x.price * 0.8) } : { off: 0, c: x.price });
  }
  need(balance() === before || call !== 'none' || before - balance() === v.run.result.c, 'the bill was not paid');
  run(stage === 'weigh' ? 1.3 : 2.6);
  if (stage === 'weigh' || stage === 'verdict') return end();
  need(v.run.state === 'broth', 'no broth to choose');
  const pot = v.pots[0].sp;
  stand(order.s - 1.2, order.t - 0.1, [pot.s, pot.y, pot.t]);
  if (stage === 'broth') return end();
  e('Signature mala');
  run(2.2);
  if (stage === 'cook') return end();
  run(4);
  stand(pass.s + 0.1, pass.t - 0.1, [pass.tag.at[0], S.y + 1.15, pass.tag.at[1]]);
  if (stage === 'ready') return end();
  e('Take your bowl');
  const seat = v.seats.find((x) => !x.taken && x.sp.s > 9 && x.sp.t < 8 && x.sp.t > 3).sp, [ds, dt] = S.dir(seat);
  stand(seat.s - ds * 0.7, seat.t - dt * 0.7, [seat.s + ds, S.y + 1.0, seat.t + dt]);
  if (stage === 'carry') return end();
  e('Sit and eat');
  need(seats.sitting, 'not seated');
  need(seats.prompt.includes('Eat'), 'no Eat while seated');
  const bites = stage === 'eat' ? 3 : 8;
  for (let i = 0; i < bites; i++) { run(0.7); need(v.eat(v.run), 'a bite refused'); }
  if (stage === 'eat') { run(0.24); return end(); }
  run(0.8);
  need(!v.run && seats.prompt.includes('Stand up'), 'the meal never ends');
  seats.press();
  need(!seats.sitting, 'still seated');
  return end();
}
