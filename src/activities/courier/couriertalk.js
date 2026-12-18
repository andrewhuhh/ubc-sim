import { bindings as K } from '../../core/bindings.js';
import { pushEsc, popEsc, unlockPointer } from '../../core/escape.js';
import { face, paintFaces } from '../../ui/face.js';
import { style as talkStyle, GUARD_MS } from '../quests/talk.js';

// Courier's panel over the world (courier.js): the walk-up order and the receipt after a drop, in the Homecoming
// conversation's panel (talk.css: the speaker's portrait and name over its top edge, the buttons under it) with a few
// Courier rows (couriertalk.css). It never owns play: the camera stays, movement and every other key reach the game,
// and only these reach the panel: the interact key for the button it labels, Esc (through the Esc stack) for the one
// labelled Esc (or to close), and a fresh move key, which closes it and still moves. Each step forward wants its own
// press: key repeats are ignored, and for GUARD_MS after the panel opens or changes a press of the action (key, click
// or tap) does nothing, so a double press never confirms the next step; the Esc button (Decline, Done) always acts. Typing in a field, and anything courier.js reports (the phone, chat,
// another view, leaving play, walking off) ends it. Desktop buttons show the live keycap; touch shows none.

const MOVE = ['forward', 'back', 'left', 'right'];
/** Ends after which the pointer is taken back, when the panel let it go: the player is going back to play. */
const KEEP = new Set(['busy', 'hidden', 'state']);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const typing = (t) => t?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t?.tagName);

/** The panel's buttons: the live interact keycap or Esc before each label on desktop, none on touch. */
export function buttonsHtml(buttons, touch) {
  return buttons.map((b) => '<button type="button" class="talk-btn' + (b.key === 'interact' ? ' talk-next ct-go' : ' talk-skip') + '" data-id="' + esc(b.id) + '">'
    + (touch ? '' : (b.key === 'interact' ? K.hint('interact') : '<kbd class="ui-key">Esc</kbd>') + ' ') + esc(b.label) + '</button>').join('');
}

let styled = false, current = null;
function style() {
  talkStyle();
  if (styled || !document.baseURI) return;
  styled = true;
  document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: new URL('src/activities/courier/couriertalk.css', document.baseURI).href }));
}

/** Registered at import, ahead of the game's own listeners (main.js), so the press the panel takes never reaches play. */
addEventListener('keydown', (e) => current?.key(e), true);
addEventListener('pointerdown', (e) => current?.pointer(e), true);

export class CourierTalk {
  /** ctx: { host (the HUD element the panel goes in), touch: boolean, lock() (asks for the pointer back) } */
  constructor(ctx) {
    style();
    this.ctx = ctx;
    this.active = false;
    this.view = null;
    this.guard = 0;
    this.waiting = false;
    this.left = 0;
    this.el = null;
    this.onEsc = () => (this.press('esc'), true);
    K.on(() => this.active && this.draw());
  }

  /**
   * Opens the panel on `view`: { who: { name, look }, line, body (HTML rows), buttons: [{ id, label, key: 'interact' |
   * 'esc' }], s (closes itself after this many seconds), free (play's touch controls stay: a panel the player didn't
   * open, like the receipt) }. `pick(id)` hears each button; `end(reason)` once it closes.
   */
  open(view, pick, end = () => {}) {
    if (this.active || document.hidden) return false;
    this.active = true;
    current = this;
    this.pick = pick;
    this.onEnd = end;
    this.locked = !!document.pointerLockElement;
    if (this.locked) unlockPointer();
    pushEsc(this.onEsc);
    this.show(view);
    return true;
  }

  /** Shows `view` (a new step, or new terms): a fresh press is needed before any button acts. */
  show(view) {
    if (!this.active) return;
    this.view = view;
    this.left = view.s || 0;
    this.guard = performance.now() + GUARD_MS;
    this.draw();
  }

  /** While a request is out, the buttons are held. */
  wait(on) {
    this.waiting = on;
    this.el?.classList.toggle('ct-wait', on);
  }

  /** Closes synchronously for `reason`; the HUD and the pointer are back before it returns. */
  end(reason) {
    if (!this.active) return;
    this.active = false;
    if (current === this) current = null;
    popEsc(this.onEsc);
    this.wait(false);
    if (this.el) this.el.hidden = true;
    document.body.classList.remove('ctalk-on', 'ctalk-free');
    if (this.locked && !KEEP.has(reason)) this.ctx.lock?.();
    const cb = this.onEnd;
    this.onEnd = this.pick = null;
    cb?.(reason);
  }

  /** Button `which` ('interact', 'esc' or a button id) was pressed. */
  press(which) {
    if (!this.active) return;
    const b = this.view.buttons.find((x) => x.id === which || x.key === which);
    if (!b) return void (which === 'esc' && this.end('esc'));
    if (b.key === 'esc' && !this.waiting) return void this.pick?.(b.id);
    if (this.waiting || performance.now() < this.guard) return;
    this.guard = performance.now() + GUARD_MS;
    this.pick?.(b.id);
  }

  key(e) {
    if (!this.active || e.type !== 'keydown' || typing(e.target)) return;
    if (MOVE.some((id) => K.is(e, id))) return void (!e.repeat && this.end('move'));
    if (!K.is(e, 'interact') || !this.view.buttons.some((b) => b.key === 'interact')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!e.repeat) this.press('interact');
  }

  /** A press on the panel stays on it (no camera drag, no shot); everything else reaches play. */
  pointer(e) {
    if (this.active && this.el?.contains(e.target)) e.stopPropagation();
  }

  /** Each frame while open: counts down a panel that closes itself. */
  update(dt) {
    if (this.active && this.left && !this.waiting && (this.left -= dt) <= 0) this.end('timeout');
  }

  draw() {
    const el = (this.el ||= document.createElement('div'));
    if (!el.isConnected) {
      el.className = 'talk-focus ctalk';
      el.innerHTML = '<div class="talk-panel" role="dialog" aria-live="polite"><span class="talk-face"></span><b class="talk-who"></b><p class="talk-line"></p><div class="ct-body"></div></div><div class="talk-ctl"></div>';
      el.onclick = (e) => {
        const b = e.target.closest('button[data-id]');
        if (b) this.press(b.dataset.id);
      };
      this.ctx.host.append(el);
    }
    el.hidden = false;
    document.body.classList.add('ctalk-on');
    document.body.classList.toggle('ctalk-free', !!this.view.free);
    const v = this.view, panel = el.querySelector('.talk-panel');
    const who = v.who.name + '|' + JSON.stringify(v.who.look || null);
    if (panel.dataset.who !== who) {
      panel.dataset.who = who;
      panel.querySelector('.talk-face').innerHTML = face(v.who.look, v.who.name);
      panel.querySelector('.talk-who').textContent = v.who.name;
      paintFaces(panel);
    }
    panel.querySelector('.talk-line').textContent = v.line;
    panel.querySelector('.ct-body').innerHTML = v.body || '';
    el.querySelector('.talk-ctl').innerHTML = buttonsHtml(v.buttons, this.ctx.touch);
  }
}
