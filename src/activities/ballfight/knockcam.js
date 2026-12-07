import * as THREE from 'three';
import { bindings as K } from '../../core/bindings.js';
import { card, meter, setMeter } from '../../ui/ui.js';
import { TOUCH } from '../../core/quality.js';
import { pushEsc, popEsc } from '../../core/escape.js';
import { FIGHT } from './fightdata.js';

// The knock screen of the ball fight, in first person: for FIGHT.knock s the view drops from the eyes to the grass
// and tips over while the body flops, under "Knocked out by <name>"; then done() respawns. E, Space or a click
// respawns early. No replay.

/** A click within this many ms of the knockout is the trigger finger still firing, not a respawn. */
const CLICK_GUARD = 400;
/** Eye height at the start and on the ground, the share of the knock the fall takes, and the final roll (radians). */
const FALL = { eye: 1.67, ground: 0.32, share: 0.35, roll: 0.55, pitch: -0.25 };
const isTyping = (e) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target?.tagName);
const ease = (t) => 1 - (1 - t) ** 3;

export class KnockCam {
  /** ctx: { cam, player, physics, net, settings, allowed(), done() }. */
  constructor(ctx) {
    this.ctx = ctx;
    this.active = false;
    this.k = 0;
    this.downAt = 0;
    this.yaw = 0;
    this.pitch = 0;
    this.eye = new THREE.Vector3();
    this.at = new THREE.Vector3();
    this.esc = () => this.skip();
    this.buildHud();
    this.bindInput();
  }

  buildHud() {
    const root = document.createElement('div');
    root.id = 'kc';
    root.className = 'knock ui-crit';
    root.hidden = true;
    const info = card('<div class="kc-title"></div>', 'kc-card');
    const bar = meter('thin');
    info.append(bar);
    const skip = document.createElement('div');
    skip.className = 'ui-prompt kc-skip';
    root.append(info, skip);
    document.getElementById('hud').append(root);
    this.el = { root, title: info.firstElementChild, bar, skip };
  }

  bindInput() {
    addEventListener('keydown', (e) => {
      if (!this.active || isTyping(e)) return;
      e.stopImmediatePropagation();
      if (!e.repeat && (K.is(e, 'interact') || e.code === 'Space')) this.skip();
    }, true);
    addEventListener('pointerdown', () => { if (this.active && performance.now() - this.downAt > CLICK_GUARD) this.skip(); }, true);
  }

  /** Starts the knock screen for a knockout by `by` (a player id); false when it can't run now (the fight respawns at once). */
  knock(by) {
    const { ctx } = this;
    if (this.active || !ctx.allowed()) return false;
    this.active = true;
    this.downAt = performance.now();
    this.k = 0;
    this.yaw = ctx.cam.yaw;
    this.pitch = ctx.cam.pitch;
    const name = ctx.net.peers.get(by)?.name || (by ? 'a player' : '');
    const el = this.el;
    el.title.innerHTML = name ? 'Knocked out by <b></b>' : 'Knocked out';
    if (name) el.title.firstElementChild.textContent = name;
    el.skip.innerHTML = TOUCH ? 'Tap to respawn' : K.hint('interact') + ' Respawn';
    setMeter(el.bar, 0);
    el.root.hidden = false;
    document.body.classList.add('knocked');
    pushEsc(this.esc);
    this.step(0);
    return true;
  }

  skip() {
    if (this.active) this.finish();
  }

  update(dt) {
    if (this.active) this.step(dt);
  }

  step(dt) {
    const P = this.ctx.player.pos;
    this.k += dt;
    setMeter(this.el.bar, Math.min(1, this.k / FIGHT.knock));
    const f = ease(Math.min(1, this.k / (FIGHT.knock * FALL.share)));
    this.roll = FALL.roll * f;
    const pitch = this.pitch + (FALL.pitch - this.pitch) * f, c = Math.cos(pitch);
    this.eye.set(P.x, P.y + FALL.eye + (FALL.ground - FALL.eye) * f, P.z);
    const t = this.ctx.physics.segmentBlocked(this.at.set(P.x, P.y + FALL.eye, P.z), this.eye, 0);
    if (t < 1) this.eye.lerpVectors(this.at, this.eye, Math.max(0, t - 0.05));
    this.at.set(-Math.sin(this.yaw) * c, Math.sin(pitch), -Math.cos(this.yaw) * c).add(this.eye);
    if (this.k >= FIGHT.knock) this.finish();
  }

  /** Points the camera for this frame (the camera rig hands over while active), at the player's first-person FOV. */
  aim(camera) {
    camera.position.copy(this.eye);
    const fov = this.ctx.settings.fov;
    if (Math.abs(camera.fov - fov) > 0.001) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.lookAt(this.at);
    camera.rotateZ(this.roll);
  }

  finish() {
    this.active = false;
    popEsc(this.esc);
    this.el.root.hidden = true;
    document.body.classList.remove('knocked');
    this.ctx.done();
  }
}
