import * as THREE from 'three';
import { bindings as K, norm } from '../src/core/bindings.js';
import { PressHold, stackPrompt } from '../src/core/interact.js';
import { LeaveNudge, LEAVE_QUIET } from '../src/ui/leave.js';

export async function touchhold(arg, touch) {
  if (touch) {
    const style = document.documentElement.style;
    style.setProperty(innerWidth < innerHeight ? '--ui-safe-t' : '--ui-safe-l', '40px');
    style.setProperty('--ui-safe-b', '24px');
  }
  const keys = new Set(), press = new PressHold(), prompt = document.getElementById('prompt');
  const calls = { leave: 0, tap: 0, hold: 0 };
  let study, shift, target;
  if (arg === 'shift') {
    const [{ Shift }, { VENUES }, { ClubUI }] = await Promise.all([import('../src/activities/venues/shift.js'), import('../src/activities/venues/venuedata.js'), import('../src/activities/kit/clubkit.js')]);
    const ui = new ClubUI();
    shift = new Shift({ scene: new THREE.Scene(), player: {}, state: () => 'play' }, ui, VENUES.find((v) => v.id === 'bluechip'));
    shift.line = {};
    shift.shift = { left: 48, tray: [], tips: 0, served: 0, streak: 0 };
    shift.finish = () => calls.leave++;
    ui.setHud(shift.hud());
    target = { prompt: shift.prompt, act: () => shift.press() };
  } else if (arg === 'shop') {
    target = { prompt: K.hint('interact') + ' Buy one', act: () => calls.tap++, hold: { label: 'Hold to buy 10', act: () => calls.hold++ } };
  } else {
    const { Study } = await import('../src/activities/study/study.js');
    study = new Study({ player: { vel: new THREE.Vector3() }, avatar: { studyProp() {} }, begin() {}, end() {} });
    study.stop = () => calls.leave++;
    study.enter({ start: Date.now(), end: Date.now() + 25 * 60000 }, true);
    clearInterval(study.timer);
  }
  K.context(() => ({ study: !!study?.active }));
  const leave = new LeaveNudge([() => shift?.leaving, () => study?.active && { name: 'studying', go: () => study.stop() }]);
  if (touch) touch.ctx.leaving = () => leave.visible;
  addEventListener('keydown', (e) => {
    if (K.is(e, 'interact') && target) {
      if (target.hold) press.down(target, performance.now(), !!e.touch);
      else target.act();
    } else keys.add(norm(e.code));
  });
  addEventListener('keyup', (e) => {
    keys.delete(norm(e.code));
    if (K.is(e, 'interact')) press.up(target, performance.now(), e.touchCancelled)?.();
  });
  prompt.hidden = !target;
  prompt.innerHTML = stackPrompt(target?.prompt || '', target?.hold?.label);
  prompt.classList.toggle('hold', !!target?.hold);
  function frame() {
    leave.update(true, K.held(keys, 'leave'));
    prompt.style.setProperty('--hold', press.step(target, performance.now()).toFixed(3));
    prompt.classList.toggle('intent', press.intent);
    touch?.update();
    return { ...calls, held: K.held(keys, 'leave'), pressing: press.at != null };
  }
  window.__hold = { frame, leave, study };
  frame();
  leave.at -= LEAVE_QUIET;
  return frame();
}
