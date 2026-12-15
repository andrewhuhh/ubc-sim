import * as THREE from 'three';
import { Cast } from '../../npc/cast.js';
import { Avatar } from '../../player/avatar.js';
import { bodyAxis } from '../../core/interact.js';
import { store } from '../../core/store.js';
import { fetchQuests, questAct } from '../../net/quests.js';
import { QUEST, giverAt, placeOf } from './questdata.js';
import { SPOTS } from './spots.js';
import { STOPS } from '../courier/courierdata.js';
import { Talk } from './talk.js';

// The Thunderbird Homecoming quest in the world (questdata.js, server/quests.js). Two hosts are built at boot and
// stay hidden until the server says the quest is open to this account: one outside (nest-door), one in the Nest's realm
// (nest-in), each an avatar in the giver's look (the cast-only bird costume and the quest's scarf) with a bodyless cast
// entry for its name tag, speech and talk pick. The giver shows at the spot its current step names. Talking asks the
// server to settle the step, then starts a conversation (talk.js) about where that leaves the player: the step it
// moved them onto (its `talk`), or the current one (its `again`); while a fact or place step is current the server is
// asked again now and then. The server alone decides, and the conversation never moves a step. A step passed away from
// the host shows in the quest tracker, and is a toast too only when the next step has a place (its Track chip). The
// game reports what interrupts a conversation (ctx.interrupts) and reads its camera pose (`focus`). Once the player has met the giver,
// the current step stays in the quest tracker (ui/tracker.js, its `quest` view) until the quest is done; on the Courier
// step it follows the open job.

const Q = QUEST.homecoming;
/** Seconds between checks while a fact step is current, and while near a place step's point. */
const FACT_S = 30, PLACE_S = 4;
/** How high (m over the feet) the giver's name tag sits. */
const TAG_Y = 2.25;
/** The device's note that the quest was offered (store key 'quests'). */
const OFFERED = 'quests';
/** How far (m) the player can be from the giver before a conversation counts the giver gone. */
const HEAR_M = 4;
/** The host's motion as Avatar.animate takes it: standing still. */
const STILL = { vel: new THREE.Vector3(), vy: 0 };

export class Quests {
  /**
   * ctx: { scene, camera, player, toast(text, ms, intent, track), tips, inside: () => boolean, state: () => string,
   * tracker: the quest tracker, job: () => the open Courier job or null, hud: the HUD element, touch: boolean,
   * look: () => the player's look, release() (clears held keys and touches), lock() (asks for the pointer back),
   * sees(a, b) (nothing solid between two points, for the conversation's framing),
   * interrupts: () => why a conversation must end now ('held', 'knock') or null, busy: () => something else took the
   * player while the server answered (a focused view, chat), so the conversation doesn't start }, interiors: the Interiors system.
   */
  constructor(ctx, interiors) {
    this.ctx = ctx;
    this.out = new Cast(ctx, 1);
    this.in = new Cast(ctx, 1);
    this.in.indoor = true;
    const stand = (cast, key) => {
      const s = SPOTS[key];
      const n = cast.add({ name: Q.giver.name, x: s.x, z: s.z, heading: s.face, shown: false, tagY: TAG_Y, bodyless: true });
      if (s.y != null) n.y = s.y;
      n.target.name = n.name;
      const host = new Avatar({ ...Q.giver.look, name: '' });
      host.setVisible(true);
      host.tag.visible = false;
      host.root.visible = false;
      host.root.position.set(n.x, n.y, n.z);
      host.root.rotation.set(0, s.face, 0);
      ctx.scene.add(host.root);
      if (s.realm) interiors.riders.push(host.root);
      return [cast, n, host];
    };
    this.npcs = { 'nest-door': stand(this.out, 'nest-door'), 'nest-in': stand(this.in, 'nest-in') };
    this.step = null;
    this.busy = false;
    this.t = 0;
    this.talk = new Talk({
      host: ctx.hud, touch: ctx.touch, release: () => ctx.release?.(), lock: () => ctx.lock?.(), sees: (a, b) => ctx.sees?.(a, b) ?? true,
      speakers: { giver: () => ({ name: Q.giver.name, look: Q.giver.look }), me: () => ({ name: 'You', look: ctx.look?.() }) },
    });
  }

  /** The camera's pose while a conversation runs ({ eye, at, k }, for CameraRig), else null. */
  get focus() {
    return this.talk.focus;
  }

  /** A conversation is up. */
  get talking() {
    return this.talk.active;
  }

  get materials() {
    return [...this.out.materials, ...this.in.materials, ...Object.values(this.npcs).map(([, , host]) => host.material)];
  }

  /** Fetches the account's state; nothing shows while the quest is shut. */
  async load() {
    const r = await fetchQuests();
    const q = r?.quests?.find((x) => x.id === Q.id);
    if (!q) return;
    this.set(q.step);
    if (q.step === 0 && !store.get(OFFERED, null)) {
      store.set(OFFERED, 1);
      this.ctx.toast('Someone at the Nest needs a hand.', 6000, null, this.trackOf(0));
    }
  }

  set(step) {
    this.step = step;
    const at = giverAt(Q, step), line = step < Q.steps.length ? Q.steps[step].say : Q.done;
    for (const [key, [, n]] of Object.entries(this.npcs)) {
      n.shown = key === at;
      n.lines = n.shown ? [line] : null;
    }
  }

  /** Where the Track chip points for step i: its own track, else its spot, else nothing. */
  trackOf(i) {
    const s = Q.steps[i];
    if (!s) return null;
    if (s.track) return s.track;
    const p = placeOf(s);
    return p ? { name: Q.giver.name, x: p.x, z: p.z } : null;
  }

  /** Asks the server to settle the current step; `talked` when the player asked in conversation, which then says what is next. Answers whether the step moved. */
  async ask(op, talked = false) {
    if (this.busy || this.step == null || this.step >= Q.steps.length) return false;
    this.busy = true;
    const r = await questAct(Q.id, op);
    this.busy = false;
    if (!r || r.step === this.step) return false;
    this.set(r.step);
    if (r.done) this.ctx.toast('Homecoming complete · Scarf added to your Closet', 5000, 'good');
    else if (r.passed != null && !talked && this.trackOf(r.step)) this.ctx.toast(Q.steps[r.step].name, 4000, null, this.trackOf(r.step));
    return true;
  }

  /** The conversation for the current step: the one moving onto it (`moved`), or talking while it is current. */
  lines(moved) {
    const s = Q.steps[this.step];
    if (!s) return [Q.done];
    return (moved ? s.talk : s.again || s.talk) || [s.say];
  }

  /** Talking to giver n of `cast`: settles the step with the server, then the conversation starts if the player is still there to hear it and nothing else took them meanwhile. */
  async converse(cast, n) {
    if (this.pending || this.talk.active) return;
    this.pending = true;
    cast.say(n, '', 0);
    const moved = await this.ask('talk', true);
    this.pending = false;
    if (this.ctx.state() !== 'play' || this.ctx.interrupts?.() || this.ctx.busy?.() || this.gone(n) || document.hidden) return;
    this.ended = null;
    this.talk.start(n, this.ctx.player.pos, this.lines(moved), (why) => {
      this.talker = null;
      this.ended = why;
    });
    this.talker = [cast, n];
  }

  /** The [cast, npc] showing now, if any. */
  shown() {
    return Object.values(this.npcs).find(([, n]) => n.shown) || null;
  }

  /** The giver in reach, as a target for the E pick. */
  target(hint) {
    const s = this.shown();
    if (!s) return null;
    const [cast] = s, n = cast.nearest;
    if (!n) return null;
    this.ctx.tips?.show('quest');
    const b = bodyAxis(n);
    return { key: n, x: b.x, z: b.z, prompt: hint + ' Talk to ' + n.name, act: () => (this.ctx.tips?.hide?.('quest'), this.converse(cast, n), true), hl: { person: n } };
  }

  /** The quest tracker's view of the current step: from the first step after meeting the giver until the quest is done. */
  view() {
    const s = this.step >= 1 && Q.steps[this.step];
    if (!s) return null;
    const v = { name: Q.name, step: s.name };
    if (s.id === 'deliver') {
      const j = this.ctx.job?.();
      if (!j) v.detail = 'Take a job in Courier on your phone';
      else if (j.state === 'taken') Object.assign(v, { detail: 'Collect the order', at: STOPS[j.from]?.name });
      else Object.assign(v, { detail: 'Hand over the order', at: STOPS[j.to]?.name });
    } else if (s.kind === 'crew') v.detail = 'Then talk to the Thunderbird';
    return v;
  }

  /** Shows the current step in the quest tracker when it changes, and clears it once the quest is done. */
  track() {
    const t = this.ctx.tracker;
    if (!t) return;
    const v = this.view(), key = v && JSON.stringify(v);
    if (key === this.tracked) return;
    this.tracked = key;
    if (v) t.show('quest', v);
    else t.clear('quest');
  }

  /** Giver n is out of the conversation: hidden, or the player rode, drove, swam or walked off out of earshot. */
  gone(n) {
    const P = this.ctx.player;
    return !n?.shown || P.riding || P.driving || P.swimming || Math.hypot(P.pos.x - n.x, P.pos.z - n.z) > HEAR_M || Math.abs(P.pos.y - n.y) > 2.5;
  }

  /** Each frame while a conversation runs: ends it for whatever the game reports, keeps the giver's bubble clear and eases the camera in. */
  converseUpdate(dt) {
    if (!this.talk.active) return;
    const [cast, n] = this.talker || [];
    const why = this.ctx.state() !== 'play' ? 'state' : this.ctx.interrupts?.() || (this.gone(n) ? 'gone' : null);
    if (why) return void this.talk.end(why);
    cast.say(n, '', 0);
    this.talk.update(dt);
  }

  update(dt) {
    this.track();
    const inside = !!this.ctx.inside(), play = this.ctx.state() === 'play';
    for (const [, n, host] of Object.values(this.npcs)) {
      host.root.visible = n.shown && (n === this.npcs['nest-in'][1]) === inside;
      if (host.root.visible) host.animate(dt, 'idle', 0, STILL);
    }
    this.out.update(dt, !inside && this.npcs['nest-door'][1].shown);
    this.out.hud(!inside && play && this.npcs['nest-door'][1].shown);
    this.in.update(dt, inside && this.npcs['nest-in'][1].shown);
    this.in.hud(inside && play && this.npcs['nest-in'][1].shown);
    this.converseUpdate(dt);
    const s = this.step != null && Q.steps[this.step];
    if (!s || !play || (this.t += dt) < PLACE_S) return;
    const p = this.ctx.player.pos;
    const at = s.kind === 'reach' && placeOf(s);
    if (at && Math.hypot(p.x - at.x, p.z - at.z) <= at.r && p.y >= (s.floor ?? -Infinity)) {
      this.t = 0;
      this.ask('check');
    } else if (s.kind === 'fact' && this.t >= FACT_S && !document.hidden) {
      this.t = 0;
      this.ask('check');
    }
  }
}
