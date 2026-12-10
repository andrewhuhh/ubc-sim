// Study (pomodoro) mode: the player sits cross-legged with a laptop or book for a focus session the server times
// (server/study.js). While it runs, the study key layer (core/bindings.js) suspends every other key, an Esc entry
// swallows Esc, and main.js keeps movement, held objects, the pointer and prompts out. Closing or reloading the tab
// doesn't end it: load() picks the running session back up. The client sends a heartbeat every STUDY.beat ms and asks
// the server to finish at the end; the server alone decides the reward.
import * as THREE from 'three';
import { STUDY } from '../../net/protocol.js';
import { call, serverNow } from '../../net/account.js';
import { sync } from '../../net/ledger.js';
import { pushEsc, popEsc, unlockPointer } from '../../core/escape.js';
import { bindings as K } from '../../core/bindings.js';
import { BOX } from '../../player/cosmeticdata.js';
import { clock } from '../../core/realtime.js';
import { FULL } from '../../economy/inventory.js';

/** Camera framing while studying, in the avatar's space: eye and look-at point, and seconds to ease in or out. */
const FRAME = { eye: new THREE.Vector3(1.5, 1.35, 2.4), at: new THREE.Vector3(0, 0.5, 0.15), ease: 1.6 };
const RETRY = [2000, 5000, 15000];
const UP = new THREE.Vector3(0, 1, 0);

export class Study {
  constructor(ctx) {
    this.ctx = ctx;
    this.session = null;
    this.left = STUDY.cap;
    this.k = 0;
    this.focus = null;
    this.beatAt = 0;
    this.fails = 0;
    this.busy = false;
    this.root = document.createElement('div');
    this.root.id = 'study';
    this.root.hidden = true;
    this.root.innerHTML = '<b class="study-time"></b><small class="study-note" hidden></small><small class="study-clock" hidden></small>';
    this.timeEl = this.root.querySelector('.study-time');
    this.noteEl = this.root.querySelector('.study-note');
    this.clockEl = this.root.querySelector('.study-clock');
    this.card = document.createElement('div');
    this.card.id = 'study-reward';
    this.card.hidden = true;
    this.card.innerHTML = '<span class="study-swatches"></span><span><small>Session done</small><b></b></span>';
    document.body.append(this.root, this.card);
    this.esc = () => true;
    addEventListener('keydown', (e) => {
      if (!this.session || e.repeat || !K.is(e, 'studyClock')) return;
      this.clockEl.textContent = ctx.clock();
      this.clockEl.hidden = false;
      clearTimeout(this.clockTimer);
      this.clockTimer = setTimeout(() => { this.clockEl.hidden = true; }, 4000);
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden && this.session) this.tick(true); });
  }

  get active() {
    return !!this.session;
  }

  /** Picks up a session that is still running on the server (after a reload), or finishes one that ran out meanwhile. */
  async load() {
    const r = await call('GET', STUDY.path).catch(() => null);
    if (!r?.ok) return;
    this.left = r.data.left;
    const s = r.data.session;
    if (!s) return;
    if (s.end > serverNow()) return this.enter(s, true);
    this.session = s;
    this.finish();
  }

  /** Starts a session of `mins` minutes. Resolves with null, or a short reason it can't start. */
  async start(mins) {
    const why = this.ctx.refuse();
    if (why) return why;
    if (this.busy) return 'One moment';
    this.busy = true;
    const r = await call('POST', STUDY.path, { action: 'start', mins }).catch(() => null);
    this.busy = false;
    if (r?.data?.session && (r.ok || r.data.error === 'active')) {
      this.left = r.data.left;
      this.enter(r.data.session, false);
      return null;
    }
    return 'Offline, try again';
  }

  enter(session, resumed) {
    const fresh = !this.session;
    this.session = session;
    this.beatAt = Date.now();
    this.fails = 0;
    if (!fresh) return;
    const kind = Math.floor(session.start / 1000) % 2 ? 'book' : 'laptop';
    const desk = this.ctx.desk?.() ?? null;
    this.ctx.player.study = kind;
    this.ctx.player.studyDesk = desk != null;
    this.ctx.player.vel.set(0, 0, 0);
    this.ctx.avatar.studyProp(kind, desk);
    this.ctx.begin(resumed);
    unlockPointer();
    pushEsc(this.esc);
    document.body.classList.add('studying');
    this.root.hidden = false;
    this.tick();
    clearInterval(this.timer);
    this.timer = setInterval(() => this.tick(), 1000);
  }

  tick(beatNow = false) {
    const s = this.session;
    if (!s) return;
    const left = s.end - serverNow();
    this.timeEl.textContent = clock(left);
    const note = this.left <= 0 ? 'No reward today' : s.missed ? 'No reward this time' : '';
    this.noteEl.textContent = note;
    this.noteEl.hidden = !note;
    if (left <= 0) return void this.finish();
    if (beatNow || Date.now() - this.beatAt >= STUDY.beat) this.beat();
  }

  async beat() {
    this.beatAt = Date.now();
    const r = await call('POST', STUDY.path, { action: 'beat' }).catch(() => null);
    if (r?.ok && r.data.session && this.session) Object.assign(this.session, r.data.session);
    else if (r?.data?.error === 'none') this.exit();
  }

  async finish() {
    if (this.busy) return;
    this.busy = true;
    const r = await call('POST', STUDY.path, { action: 'finish' }).catch(() => null);
    this.busy = false;
    if (!this.session) return;
    if (r?.ok) {
      this.left = r.data.left;
      this.exit();
      const boxes = r.data.reward?.boxes.map((id) => BOX[id]).filter(Boolean);
      if (boxes?.length) {
        sync();
        this.reveal(boxes);
      } else this.ctx.toast(r.data.why === 'cap' ? 'Session done · no reward today' : r.data.why === 'full' ? ['Session done · ', ...FULL] : 'Session done', 3200);
      return;
    }
    if (r?.data?.error === 'too_early' && r.data.session) {
      this.session.end = r.data.session.end;
      return;
    }
    if (r?.data?.error === 'none' || this.fails >= RETRY.length) return this.exit();
    this.busy = true;
    setTimeout(() => { this.busy = false; }, RETRY[this.fails++]);
  }

/** The short reveal of the boxes a session earned: their wrapping colours and names. */
  reveal(boxes) {
    this.card.querySelector('.study-swatches').replaceChildren(...boxes.map((box) => {
      const swatch = document.createElement('i');
      swatch.style.background = box.paper;
      swatch.style.borderColor = box.string;
      return swatch;
    }));
    this.card.querySelector('b').textContent = boxes.map((box) => box.name.trim()).join('\n');
    this.card.hidden = false;
    this.card.classList.remove('in');
    void this.card.offsetWidth;
    this.card.classList.add('in');
    clearTimeout(this.cardTimer);
    this.cardTimer = setTimeout(() => { this.card.hidden = true; }, 4200);
  }

  /** Ends the session early with no reward (the Leave activity action). */
  async stop() {
    if (!this.session || this.busy) return;
    this.busy = true;
    const r = await call('POST', STUDY.path, { action: 'stop' }).catch(() => null);
    this.busy = false;
    if (!this.session) return;
    if (r?.data?.error === 'ended') return this.finish();
    if (!r?.ok && r?.data?.error !== 'none') return this.ctx.toast('Could not stop the session', 2000);
    this.exit();
    this.ctx.toast('Session stopped · no reward', 2400);
  }

  exit() {
    if (!this.session) return;
    this.session = null;
    clearInterval(this.timer);
    this.ctx.player.study = null;
    this.ctx.player.studyDesk = false;
    this.ctx.avatar.studyProp(null);
    popEsc(this.esc);
    document.body.classList.remove('studying');
    this.root.hidden = true;
    this.clockEl.hidden = true;
    this.ctx.end();
  }

  /** Eases the camera to the study framing and back; `focus` is read by the camera rig like a held object's. */
  update(dt) {
    this.k = Math.max(0, Math.min(1, this.k + (this.session ? dt : -dt) / FRAME.ease));
    if (!this.k) return void (this.focus = null);
    const P = this.ctx.player, f = (this.focus ||= { eye: new THREE.Vector3(), at: new THREE.Vector3(), k: 0 });
    f.eye.copy(FRAME.eye).applyAxisAngle(UP, P.heading).add(P.pos);
    f.at.copy(FRAME.at).applyAxisAngle(UP, P.heading).add(P.pos);
    f.k = this.k;
  }
}
