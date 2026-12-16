// The home key's recall: the key (its inventory page), the recall key (Home by default) or the house button on the HUD's
// top bar takes a live key holder home. They stand still while a countdown runs (RECALL.channel s, the bottom-middle
// pill; rapture.js lifts them in a column of light, for peers too); moving, being hit, getting busy with anything
// (`blocked()`), Esc, holding Leave or pressing the key again cancels it. Meanwhile the room is built a slice a frame
// (units.js prepare), so going in builds nothing. On completion the Worker stamps the recall ('recall' in
// economy/actions.js: a live key, once per RECALL.cooldown) and the player goes in at the door; the room's door then lets
// them out where they stood, or at the kit if that spot is no longer open ground (units.js enter's `from`).
import { RECALL, homeSite } from './homedata.js';
import { FADE } from './realm.js';
import { keyLive } from '../../economy/actions.js';
import { economy } from '../../net/ledger.js';
import { now, clock, formatDuration } from '../../core/realtime.js';
import { bindings as K, keyHtml } from '../../core/bindings.js';
import { pushEsc, popEsc } from '../../core/escape.js';
import { TOUCH } from '../../core/quality.js';

/** How far (m) the player may drift while channelling, and the speed (m/s) that counts as moving. */
const DRIFT = 0.35, MOVING = 0.8;
/** How long (s) the column takes the player up before the fade, so the lift reads before the screen goes black. */
const GONE = 0.45;

const HOUSE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 11 12 4l8.5 7"/><path d="M6 9.5V20h12V9.5"/><path d="M10 20v-5h4v5"/></svg>';
const typing = (e) => !!e.target?.closest?.('input, textarea, select, [contenteditable="true"]');

export class Recall {
  /**
   * ctx: { units, player, rapture, request(action) => Promise (net/ledger.js), blocked() => why not now (a short line)
   * or null, hits() => a count that rises when the player is hit (optional: a knock by a car or a rider is a move),
   * playing(), atEase(), toast, tips, sound, hud (#hud), bar (#hud-btns) }
   */
  constructor(ctx) {
    this.ctx = ctx;
    this.ch = null;
    this.going = null;
    this.esc = () => (this.ch ? (this.cancel(), true) : false);
    this.pill = document.createElement('button');
    this.pill.type = 'button';
    this.pill.id = 'recall';
    this.pill.className = 'ui-prompt recall-pill';
    this.pill.hidden = true;
    this.pill.addEventListener('click', () => this.cancel());
    this.pill.innerHTML = '<span class="rc-ring" aria-hidden="true"></span><span class="rc-text"></span>' + (TOUCH ? '' : '<kbd class="ui-key sm" data-act="recall" hidden></kbd>');
    this.text = this.pill.querySelector('.rc-text');
    this.pillKey = this.pill.querySelector('kbd');
    ctx.hud?.append(this.pill);
    this.btn = document.createElement('button');
    this.btn.type = 'button';
    this.btn.id = 'home-btn';
    this.btn.className = 'hud-btn';
    this.btn.hidden = true;
    this.btn.innerHTML = HOUSE + '<span class="hb-wait" hidden></span>' + (TOUCH ? '' : '<kbd class="ui-key xs ink hud-key" data-act="recall" hidden></kbd>');
    this.wait = this.btn.querySelector('.hb-wait');
    this.key = this.btn.querySelector('kbd');
    this.btn.addEventListener('click', () => this.toggle());
    ctx.bar?.prepend(this.btn);
    addEventListener('keydown', (e) => {
      if (!K.is(e, 'recall') || e.repeat || typing(e) || !this.ctx.playing()) return;
      e.preventDefault();
      this.toggle();
    });
  }

  get home() {
    return economy().home;
  }

  /** The unit whose live key is in the backpack, or null. */
  get unit() {
    const h = this.home, unit = homeSite(h);
    return unit && keyLive(h, now()) && economy().backpack.items.some((e) => e.k === 'key' && e.id === unit.id) ? unit : null;
  }

  /** ms until the key can recall again (0 when it can). */
  get cooling() {
    const at = this.home?.recall;
    return at ? Math.max(0, at + RECALL.cooldown - now()) : 0;
  }

  get channeling() {
    return !!this.ch;
  }

  /** Why the recall can't start now (a short line), or null; `bag` asks from the open inventory, which closes first. */
  why(bag = false) {
    if (!this.unit) return 'No live key';
    if (this.ctx.units.inside) return 'You\u2019re home';
    if (this.going) return 'Going home';
    const wait = this.cooling;
    if (wait) return 'Ready in ' + formatDuration(wait, Math.ceil);
    const P = this.ctx.player;
    if (P.riding || P.driving || P.swimming || P.climbing || P.seat) return 'Stand on the ground first';
    return this.ctx.blocked?.(bag) || null;
  }

  toggle() {
    if (this.ch) this.cancel();
    else this.start();
  }

  start() {
    if (this.ch) return true;
    const no = this.why();
    if (no) {
      this.ctx.toast?.(no, 1600);
      return false;
    }
    const P = this.ctx.player, unit = this.unit;
    this.ch = { t: 0, unit, x: P.pos.x, z: P.pos.z, heading: P.heading, hits: this.ctx.hits?.() ?? 0 };
    this.ctx.units.prepare(unit);
    this.ctx.rapture.play('me', 'c');
    this.ctx.sound?.tick?.();
    pushEsc(this.esc);
    this.btn.classList.add('on');
    return true;
  }

  /** Stops a channel without recalling (moving, a hit, getting busy, Esc, Leave, the key again), with a toast saying why. */
  cancel(why = null) {
    if (!this.ch) return;
    this.ch = null;
    popEsc(this.esc);
    this.ctx.units.unprep();
    this.ctx.rapture.play('me', 'x');
    this.btn.classList.remove('on');
    if (why) this.ctx.toast?.(why, 1400);
  }

  /** Why a running channel breaks this frame, or null. */
  broken() {
    const c = this.ch, P = this.ctx.player;
    if (Math.hypot(P.pos.x - c.x, P.pos.z - c.z) > DRIFT || Math.hypot(P.vel.x, P.vel.z) > MOVING || P.riding || P.driving || P.swimming || P.climbing) return 'Moved';
    if ((this.ctx.hits?.() ?? 0) !== c.hits) return 'Hit';
    if (this.ctx.units.inside || !this.unit || this.ctx.blocked?.()) return 'Cancelled';
    return null;
  }

  finish() {
    const c = this.ch;
    this.ch = null;
    popEsc(this.esc);
    this.btn.classList.remove('on');
    this.going = { t: 0, c, sent: false, ok: null };
    this.ctx.rapture.play('me', 'g');
    this.ctx.request({ t: 'recall' }).then((r) => {
      if (this.going?.c === c) this.going.ok = r;
    });
  }

  /** Called as the room's door lets the player out where the recall started (units.js `landed`): they come down there. */
  landed() {
    this.arrive = FADE;
  }

  update(dt) {
    const c = this.ch;
    if (c) {
      const why = this.broken();
      if (why) this.cancel(why === 'Cancelled' ? null : why);
      else if ((c.t += dt) >= RECALL.channel) this.finish();
    }
    const g = this.going;
    if (g) {
      g.t += dt;
      if (g.ok && g.t >= GONE && !g.sent) {
        g.sent = true;
        const r = g.ok;
        if (!r.ok || !this.ctx.units.enter(g.c.unit, 'entry', false, { x: g.c.x, z: g.c.z, heading: g.c.heading })) {
          this.ctx.units.unprep();
          this.ctx.rapture.play('me', 'a');
          this.ctx.toast?.(r.err === 'cooldown' ? 'Ready in ' + formatDuration(r.wait || 0, Math.ceil) : 'Couldn\u2019t go home', 1800);
          this.going = null;
        } else this.arrive = FADE;
      }
      if (g.sent && this.going === g && g.t >= GONE + 2 * FADE) this.going = null;
    }
    if (this.arrive != null && (this.arrive -= dt) <= 0) {
      this.arrive = null;
      this.ctx.rapture.play('me', 'a', !this.ctx.units.inside);
    }
    this.draw();
  }

  /** Shows the recall key's live binding on `kbd` while pressing it would act, refreshed on a remap (bindings refresh). */
  cap(kbd, on) {
    if (!kbd) return;
    const code = on && K.live('recall') && K.bound('recall')[0], t = code && keyHtml(code);
    if (t && kbd.dataset.h !== t) {
      kbd.innerHTML = t;
      kbd.dataset.h = t;
    }
    if (kbd.hidden === !!code) kbd.hidden = !code;
  }

  draw() {
    const c = this.ch, show = !!c && this.ctx.playing();
    if (this.pill.hidden === show) this.pill.hidden = !show;
    this.cap(this.pillKey, show);
    if (show) {
      const left = Math.max(0, RECALL.channel - c.t);
      const label = 'Home in ' + Math.ceil(left);
      if (this.text.textContent !== label) this.text.textContent = label;
      this.pill.style.setProperty('--k', (c.t / RECALL.channel).toFixed(3));
    }
    const holds = !!this.unit && this.ctx.playing();
    if (this.btn.hidden === holds) this.btn.hidden = !holds;
    if (!holds) return;
    const wait = this.cooling, home = this.ctx.units.inside;
    this.btn.disabled = home;
    this.cap(this.key, !home && (!wait || !!c));
    this.wait.hidden = !wait || home;
    if (wait && !home) {
      const s = clock(wait);
      if (this.wait.textContent !== s) this.wait.textContent = s;
    }
    const title = home ? 'Home' : 'Go home' + (K.bound('recall').length ? ' (' + K.text('recall') + ')' : '');
    if (this.btn.title !== title) {
      this.btn.title = title;
      this.btn.setAttribute('aria-label', title);
    }
    if (!wait && !home && !this.ch && !this.going && !this.ctx.units.glowing && this.ctx.atEase?.()) this.ctx.tips?.show('recall');
  }
}
