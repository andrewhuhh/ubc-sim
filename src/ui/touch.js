import { BALLFIGHT_OPEN } from '../core/flags.js';
import { bindings as K } from '../core/bindings.js';

const $ = (id) => document.getElementById(id);
export const press = (b, on) => {
  b.classList.toggle('on', on);
  b.setAttribute('aria-pressed', String(on));
};
const R = 56;
const DEAD = 0.12;
const SPRINT = 1.2;
const LOOK = 0.0055;
const svg = (d, extra = '') => '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"' + extra + '>' + d + '</svg>';
const ICONS = {
  jump: svg('<path d="M12 19V6M6 11l6-6 6 6"/>', ' class="t-up"') + svg('<path d="M6 3v11a4 4 0 0 0 8 0v-2M6 3l12 4M18 7v6"/><circle cx="18" cy="15" r="2"/>', ' class="t-fish"'),
  fire: svg('<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>'),
  aim: svg('<circle cx="12" cy="12" r="8"/><path d="M12 7v10M7 12h10"/>'),
  reload: svg('<path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v5h-5"/>'),
  swap: svg('<path d="M4 8h13l-3-3M20 16H7l3 3"/>'),
  view: svg('<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/>'),
  home: svg('<path d="M3.5 11 12 4l8.5 7"/><path d="M6 9.5V20h12V9.5"/><path d="M10 20v-5h4v5"/>'),
  decor: svg('<path d="M19 9V6a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v3"/><path d="M3 16a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5a2 2 0 0 0-4 0v1.5a.5.5 0 0 1-.5.5h-9a.5.5 0 0 1-.5-.5V11a2 2 0 0 0-4 0z"/><path d="M5 18v2M19 18v2"/>'),
  lights: svg('<path d="M10 6.5h1.5a5.5 5.5 0 0 1 0 11H10z"/><path d="M6.5 8H3M6.5 12H3M6.5 16H3"/>'),
  bike: svg('<circle cx="6" cy="16" r="3.6"/><circle cx="18" cy="16" r="3.6"/><path d="M6 16l4-7h5l3 7M10 9l2 7h-6M14 6h2.5"/>'),
  throw: svg('<circle cx="15" cy="12" r="5.5"/><path d="M2.5 9h5M2 12h5M2.5 15h5"/>'),
  swing: svg('<path d="M4 18a12 12 0 0 1 14-14"/><path d="M13.5 3.5 18 4l-.5 4.5"/><circle cx="16" cy="16" r="4"/>'),
  leave: svg('<path d="M14 4h5v16h-5"/><path d="M10 8l-4 4 4 4M6 12h10"/>'),
  chat: svg('<path d="M4 5h16v11H9l-5 4z"/>'),
  bag: svg('<path d="M6 9a6 6 0 0 1 12 0v10a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2z"/><path d="M9.5 4.6V3.5h5v1.1M9 14h6v3.5H9z"/>'),
  sling: svg('<path d="M5 20L17 8"/><circle cx="18.5" cy="6.5" r="2.2"/><path d="M15 4.5c-2 .4-3.5 2-3.8 4M20.5 9c-.4 2-2 3.5-4 3.8"/>'),
  emote: svg('<circle cx="12" cy="12" r="9"/><path d="M8 14q4 5 8 0M9 9h.01M15 9h.01"/>'),
  crouch: svg('<path d="M12 4v10M7 9l5 5 5-5M5 20h14"/>'),
  voice: svg('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>'),
  ping: svg('<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/>'),
  kick: svg('<circle cx="12" cy="12" r="8"/><path d="m12 8.5 3.3 2.4-1.3 3.9h-4l-1.3-3.9zM12 4v4.5M15.3 10.9l4.3-1.4M14 14.8l2.7 3.6M10 14.8l-2.7 3.6M8.7 10.9l-4.3-1.4"/>'),
};

function label(el, text) {
  const i = text.indexOf(' · ');
  if (i < 0) return (el.textContent = text);
  el.innerHTML = '<span class="t-name"></span><span class="t-tail"></span>';
  el.firstChild.textContent = text.slice(0, i);
  el.lastChild.textContent = text.slice(i);
}

export class TouchControls {
  constructor(ctx) {
    this.ctx = ctx;
    this.move = { x: 0, y: 0, sprint: false };
    this.stick = null;
    this.looks = new Map();
    this.ctxKey = null;
    document.body.classList.add('touch');
    document.documentElement.classList.add('touch');
    this.build();
    this.bind();
  }

  build() {
    const root = (this.root = document.createElement('div'));
    root.id = 'touch';
    root.hidden = true;
    const btn = (act, label, cls = '') => '<button type="button" class="t-btn ' + cls + '" data-act="' + act + '" aria-label="' + label + '">' + ICONS[act] + '</button>';
    root.innerHTML = [
      '<div class="t-zone"></div>',
      '<div class="t-stick"><i></i></div>',
      '<div class="t-ctx"></div>',
      '<div class="t-top">', btn('view', 'Next view'), btn('bike', 'Call bike or vehicle'), btn('lights', 'Lights'), btn('home', 'Go home'), btn('decor', 'Decorate'), BALLFIGHT_OPEN ? btn('leave', 'Leave the ball fight') : '', btn('chat', 'Chat'), btn('ping', 'Ping'), '</div>',
      btn('voice', 'Voice chat', 't-voice'),
      '<div class="t-pad">',
      btn('jump', 'Jump or climb', 't-big t-jump'),
      btn('sling', 'Web sling (hold)', 't-sling t-fun'),
      btn('kick', 'Kick or shoot (hold for more)', 't-kick'),
      btn('emote', 'Emote wheel', 't-emote t-mv'),
      btn('crouch', 'Crouch, or slide while sprinting (hold)', 't-crouch t-mv'),
      btn('fire', 'Fire', 't-big t-fire t-pb'),
      btn('throw', 'Throw', 't-big t-fire t-fb'),
      btn('swing', 'Swing', 't-aim t-fb'),
      btn('aim', 'Aim', 't-aim t-pb'),
      btn('reload', 'Reload', 't-reload t-pb'),
      '<button type="button" class="t-btn t-swap t-pb" data-act="swap" aria-label="Next marker">' + ICONS.swap + '<span></span></button>',
      '</div>',
    ].join('');
    document.body.insertBefore(root, $('hud'));
    const bag = document.createElement('button');
    bag.type = 'button';
    bag.id = 't-bag';
    bag.className = 'hud-btn';
    bag.setAttribute('aria-label', 'Inventory');
    bag.innerHTML = ICONS.bag + '<i class="hud-dot" hidden></i>';
    bag.addEventListener('click', () => { if (this.playing()) this.key(K.code('book')); });
    $('hud-btns').prepend(bag);
    this.chips = document.createElement('div');
    this.chips.id = 't-chips';
    this.chips.append(...['call-chip', 'voice-me', 'fare-chip'].map($).filter(Boolean));
    $('hud').append(this.chips);
    this.zone = root.querySelector('.t-zone');
    this.stickEl = root.querySelector('.t-stick');
    this.knob = this.stickEl.firstElementChild;
    this.ctxEl = root.querySelector('.t-ctx');
    this.swapLabel = root.querySelector('.t-swap span');
    this.btns = Object.fromEntries([...root.querySelectorAll('[data-act]')].map((b) => [b.dataset.act, b]));
    press(this.btns.lights, false);
    const keysHint = document.querySelector('.ph-lock .ph-keys');
    if (keysHint) {
      keysHint.textContent = 'Left thumb to move · drag right side to look · tap the minimap for the map';
      const hint = document.createElement('p');
      hint.className = 'ph-keys t-rotate';
      hint.textContent = 'Turn your phone sideways for the best view.';
      keysHint.after(hint);
    }
    this.buildGuide();
    $('chat-input')?.setAttribute('enterkeyhint', 'send');
  }

  buildGuide() {
    const pane = document.querySelector('[data-pane="controls"]');
    if (!pane) return;
    const row = (a, b) => '<li class="ui-row"><span>' + a + '</span><span>' + b + '</span></li>';
    const guide = document.createElement('div');
    guide.className = 't-guide';
    guide.innerHTML = [
      '<h3 class="ui-h">Touch</h3><ul class="ui-group">',
      row('Move', 'Left thumb anywhere'), row('Sprint', 'Push past the ring'), row('Look', 'Drag on the right half'),
      row('Jump / climb', 'Arrow button; run at a wall to climb'), row('Bike, doors, elevator, fishing', 'Tap the button that appears'),
      row('Vehicle or bike lights', 'Lamp button while driving or riding'), row('Map', 'Tap the minimap'), row('Voice chat', 'Hold the mic button, or tap it in toggle mode'), BALLFIGHT_OPEN ? row('Ball fight', 'Throw button to throw, swing button to bonk up close') : '',
      row('Kick or shoot a ball', 'Ball button by a ball; hold for power'), row('Emote', 'Tap the smile, then an emote'), row('Crouch / slide', 'Hold the down arrow; while sprinting it slides'), row('Fun mode', 'Hold the web button to swing'),
      '</ul>',
    ].join('');
    pane.prepend(guide);
  }

  key(code, type = 'tap', touchCancelled = false) {
    if (type !== 'keyup') dispatchEvent(Object.assign(new KeyboardEvent('keydown', { code, key: code, bubbles: true }), { touch: true }));
    if (type !== 'keydown') dispatchEvent(Object.assign(new KeyboardEvent('keyup', { code, key: code, bubbles: true }), { touchCancelled }));
  }

  fullscreen() {
    const el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen && innerWidth < 1100) el.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
  }

  playing() {
    return this.ctx.state() === 'play';
  }

  bind() {
    const { ctx } = this;
    const unlock = () => ctx.sound.start();
    addEventListener('touchend', unlock, { passive: true });
    addEventListener('click', unlock);
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('dblclick', (e) => e.preventDefault());
    addEventListener('focusout', () => setTimeout(() => { if (!document.activeElement || document.activeElement === document.body) scrollTo(0, 0); }, 50));
    addEventListener('blur', () => this.reset());
    document.addEventListener('visibilitychange', () => this.reset());
    for (const id of ['minimap', 'cash']) $(id).addEventListener('click', () => { if (this.playing()) ctx.openMap(); });
    const zone = this.zone;
    zone.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (!this.playing()) return;
      if (ctx.phoneOut()) return ctx.putAway();
      zone.setPointerCapture?.(e.pointerId);
      if (e.clientX < innerWidth * 0.5 && !this.stick) this.startStick(e);
      else this.looks.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    zone.addEventListener('pointermove', (e) => this.pointerMove(e));
    const end = (e) => this.pointerEnd(e);
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);
    zone.addEventListener('lostpointercapture', end);

    const hold = { jump: 'jump', crouch: 'crouch', ping: 'ping', voice: 'voice', bike: 'bike' };
    const tap = { view: 'view', lights: 'lights', reload: 'reload' };
    for (const [act, b] of Object.entries(this.btns)) {
      if (act === 'emote') {
        ctx.emotes?.bindTouch(b);
        continue;
      }
      if (act === 'chat') {
        let wasOpen = false;
        b.addEventListener('pointerdown', () => { wasOpen = !!this.ctx.chatOpen?.(); });
        b.addEventListener('click', () => {
          if (wasOpen) this.ctx.closeChat();
          else if (this.playing()) this.key(K.code('chat'), 'keydown');
          wasOpen = false;
        });
        continue;
      }
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!this.playing() || b.classList.contains('down')) return;
        b.classList.add('down');
        b.setPointerCapture?.(e.pointerId);
        if (act === 'jump' && this.root.classList.contains('fish')) {
          this.rodPointer = e.pointerId;
          ctx.fishing.touchRod(true);
        } else if (act === 'sling') ctx.sling(true);
        else if (hold[act]) this.key(K.code(hold[act]), 'keydown');
        else if (tap[act]) this.key(K.code(tap[act]));
        else if (act === 'leave') ctx.fight.toggle();
        else if (act === 'home') ctx.recall?.toggle();
        else if (act === 'decor') ctx.furnish?.toggle();
        else if (act === 'throw') this.throw(e);
        else if (act === 'swing') ctx.fight.swing();
        else if (act === 'fire') this.fire(e);
        else if (act === 'aim') this.aim();
        else if (act === 'swap') ctx.clubGear.select(ctx.clubGear.slot + 1);
        else if (act === 'kick') ctx.sports.press();
      });
      const up = (e) => {
        if (!b.classList.contains('down')) return;
        if (act === 'jump' && this.rodPointer != null && e.pointerId !== this.rodPointer) return;
        b.classList.remove('down');
        if (act === 'jump' && this.rodPointer != null) {
          this.rodPointer = null;
          ctx.fishing.touchRod(false, e.type !== 'pointerup');
        } else if (act === 'sling') ctx.sling(false);
        else if (hold[act]) this.key(K.code(hold[act]), 'keyup');
        else if (act === 'kick') ctx.sports.release();
        if (act === 'fire') ctx.clubGear.releaseFire();
        if (act === 'fire' || act === 'throw') this.looks.delete(e.pointerId);
      };
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      b.addEventListener('lostpointercapture', up);
      if (act === 'fire' || act === 'throw') b.addEventListener('pointermove', (e) => this.pointerMove(e));
      if (act === 'ping') {
        let last = null;
        b.addEventListener('pointerdown', (e) => { last = [e.clientX, e.clientY]; });
        b.addEventListener('pointermove', (e) => {
          if (!last || !b.classList.contains('down')) return;
          ctx.pingAim?.(e.clientX - last[0], e.clientY - last[1]);
          last = [e.clientX, e.clientY];
        });
      }
    }
    $('hud').addEventListener('pointerdown', (e) => {
      const lane = e.target.closest('#club-hud:not([hidden]) .dz-lane');
      if (!lane || !this.playing()) return;
      e.preventDefault();
      this.key(lane.querySelector('[data-touch]').dataset.touch);
    });
    this.ctxEl.addEventListener('pointerdown', (e) => {
      const pill = e.target.closest('button');
      e.preventDefault();
      e.stopPropagation();
      if (!pill || !this.playing()) return;
      if (pill.dataset.hold) {
        if (this.held) return;
        this.ctxEl.setPointerCapture(e.pointerId);
        this.held = { id: e.pointerId, key: pill.dataset.key };
        this.key(this.held.key, 'keydown');
      } else if (pill.dataset.key === K.code('ready') && K.live('ready')) ctx.ready();
      else this.key(pill.dataset.key);
    });
    const release = (e) => {
      if (this.held?.id === e.pointerId) this.releasePill(e.type !== 'pointerup');
    };
    this.ctxEl.addEventListener('pointerup', release);
    this.ctxEl.addEventListener('pointercancel', release);
    this.ctxEl.addEventListener('lostpointercapture', release);
  }

  releasePill(cancelled) {
    if (!this.held) return;
    const { key } = this.held;
    this.held = null;
    this.key(key, 'keyup', cancelled);
  }

  show(act, on) {
    const b = this.btns[act];
    if (b && b.hidden === on) b.hidden = !on;
  }

  /**
   * Stacks the touch HUD's separate boxes without overlap: each box's height (plus a gap, or 0 while it is hidden) goes
   * into a --t-*-h variable on <body> that touch.css adds up into the next box's offset.
   */
  measure() {
    if (!this.sizes) {
      this.sizes = { cash: [$('cash')], chips: [this.chips], party: [$('party-hud')], corner: [$('corner')], card: [$('race-card')], run: [$('tracker')], ban: [$('banners')], ctx: [this.ctxEl], toast: [$('toast')] };
      this.heights = new Map();
      this.watch = new ResizeObserver(() => this.relayout());
      for (const els of Object.values(this.sizes)) for (const el of els) if (el) this.watch.observe(el);
    }
    const club = $('club-hud');
    if (club && !this.sizes.card.includes(club)) {
      this.sizes.card.push(club);
      this.watch.observe(club);
    }
  }

  relayout() {
    const gap = parseFloat(getComputedStyle(document.body).getPropertyValue('--ui-s2')) || 8;
    for (const [name, els] of Object.entries(this.sizes)) {
      const h = Math.max(0, ...els.map((el) => el?.offsetHeight || 0));
      const v = h ? Math.ceil(h + gap) + 'px' : '0px';
      if (this.heights.get(name) === v) continue;
      this.heights.set(name, v);
      document.body.style.setProperty('--t-' + name + '-h', v);
    }
  }

  /**
   * The movement fade (touch.css): .t-moving on <body> while the stick is held hides the buttons a stray thumb could hit;
   * when it lets go they stay hidden for --ui-dur-2, then fade in over --ui-dur-3 as .t-restoring, still taking no
   * touches, so the first press they answer is one made after they show. Grabbing the stick again hides them at once.
   */
  moving(on) {
    const body = document.body.classList;
    clearTimeout(this.fadeTimer);
    this.fadeTimer = 0;
    if (on) {
      body.remove('t-restoring');
      body.add('t-moving');
      return;
    }
    if (!body.contains('t-moving')) return;
    const css = getComputedStyle(document.documentElement), ms = (v) => parseFloat(css.getPropertyValue(v)) || 0;
    this.fadeTimer = setTimeout(() => {
      body.replace('t-moving', 't-restoring');
      this.fadeTimer = setTimeout(() => {
        body.remove('t-restoring');
        this.fadeTimer = 0;
      }, ms('--ui-dur-3'));
    }, ms('--ui-dur-2'));
  }

  startStick(e) {
    this.stick = { id: e.pointerId, ox: e.clientX, oy: e.clientY };
    this.moving(true);
    this.stickEl.classList.add('on');
    this.stickEl.style.left = e.clientX + 'px';
    this.stickEl.style.top = e.clientY + 'px';
    this.stickEl.style.bottom = this.stickEl.style.right = 'auto';
    this.knob.style.transform = '';
  }

  pointerMove(e) {
    if (this.stick?.id === e.pointerId) {
      const dx = e.clientX - this.stick.ox, dy = e.clientY - this.stick.oy, d = Math.hypot(dx, dy);
      const mag = Math.min(1, d / R), k = d > 0 ? mag / (d / R) : 0;
      const live = mag > DEAD;
      this.move.x = live ? (dx / R) * k : 0;
      this.move.y = live ? (-dy / R) * k : 0;
      this.move.sprint = d > R * SPRINT;
      this.stickEl.classList.toggle('sprint', this.move.sprint);
      const c = Math.min(d, R) / (d || 1);
      this.knob.style.transform = 'translate(' + (dx * c).toFixed(1) + 'px,' + (dy * c).toFixed(1) + 'px)';
      return;
    }
    const l = this.looks.get(e.pointerId);
    if (!l) return;
    const dx = e.clientX - l.x, dy = e.clientY - l.y;
    l.x = e.clientX;
    l.y = e.clientY;
    if (this.playing()) this.ctx.look(dx, dy, LOOK);
  }

  pointerEnd(e) {
    if (this.stick?.id === e.pointerId) {
      this.stick = null;
      this.move.x = this.move.y = 0;
      this.move.sprint = false;
      this.stickEl.classList.remove('on', 'sprint');
      this.stickEl.style.left = this.stickEl.style.top = this.stickEl.style.bottom = this.stickEl.style.right = '';
      this.knob.style.transform = '';
      this.moving(false);
    }
    this.looks.delete(e.pointerId);
  }

  reset() {
    this.ctx.emotes?.dismiss();
    if (this.btns.sling?.classList.contains('down')) this.ctx.sling(false);
    if (this.stick) this.pointerEnd({ pointerId: this.stick.id });
    this.looks.clear();
    for (const b of Object.values(this.btns)) b.classList.remove('down');
    if (this.rodPointer != null) {
      this.rodPointer = null;
      this.ctx.fishing.touchRod(false, true);
    } else this.key(K.code('jump'), 'keyup');
    this.key(K.code('crouch'), 'keyup');
    this.releasePill(true);
    this.ctx.clubGear.releaseFire();
    this.ctx.sports?.release();
  }

  fire(e) {
    const pb = this.ctx.clubGear;
    if (!pb.active) return;
    this.looks.set(e.pointerId, { x: e.clientX, y: e.clientY });
    pb.pressFire();
  }

  /** The ball fight's throw: a throw per tap, and a drag from the button keeps looking. */
  throw(e) {
    if (!this.ctx.fight.active) return;
    this.looks.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.ctx.fight.throw();
  }

  aim() {
    const pb = this.ctx.clubGear;
    if (!pb.active) return;
    if (pb.toggleAim) pb.pressAds('touch');
    else if (pb.adsHeld.has('touch')) pb.releaseAds('touch');
    else pb.pressAds('touch');
  }

  contextual() {
    const out = [];
    const prompt = $('prompt');
    const KBD = /<kbd(?: data-k="(\w+)")?>([^<]+)<\/kbd>/g, GONE = /\s*<kbd[^>]*>.*?<\/kbd>(?:\s+or\s+<kbd[^>]*>.*?<\/kbd>)*/g;
    const add = (html, hold) => {
      const jump = K.code('jump'), parts = (html || '').split(' · ');
      let lead = '';
      for (const part of parts) {
        const m = [...part.matchAll(KBD)].find((x) => (x[1] || (/^\w$/.test(x[2]) ? 'Key' + x[2].toUpperCase() : null)) && (x[1] || 'Key' + x[2].toUpperCase()) !== jump);
        const text = part.replace(GONE, '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
        if (!m) {
          if (!text) continue;
          if (out.length) out[out.length - 1].text += ' · ' + text;
          else lead = lead ? lead + ' · ' + text : text;
          continue;
        }
        if (!text) continue;
        out.push({ key: m[1] || 'Key' + m[2].toUpperCase(), text: lead ? lead + ' · ' + text : text.charAt(0).toUpperCase() + text.slice(1), hold, prog: $('prompt') });
        lead = '';
      }
    };
    if (!prompt.hidden) add(prompt.innerHTML, prompt.classList.contains('hold'));
    if (this.ctx.fishing?.equipped && this.ctx.fishing.state === 'idle') {
      const swap = out.find((item) => item.key === K.code('rod'));
      if (swap) swap.icon = 'swap';
    }
    const stack = !prompt.hidden && out.length && prompt.querySelector('.ui-prompt-stack');
    if (stack) Object.assign(out[0], { text: stack.querySelector('.tap').textContent, sub: stack.querySelector('.hold').textContent });
    for (const k of document.querySelectorAll('#club-hud:not([hidden]) .vk-row [data-touch]')) out.push({ key: k.dataset.touch, text: k.dataset.label });
    const card = $('race-card'), lobby = !card.hidden && card.dataset.lobby;
    if ((lobby === 'wait' || lobby === 'ready') && !out.some((i) => i.key === K.code('ready'))) out.push({ key: K.code('ready'), text: lobby === 'ready' ? 'Not ready' : 'Ready' });
    if ([card, $('tracker')].some((el) => !el.hidden && 'quit' in el.dataset)) out.push({ key: K.code('leave'), text: 'Hold to quit', hold: true, prog: $('rc-quit') });
    const lv = this.ctx.leaving?.();
    if (lv && !lv.button && !lv.quiet) out.push({ key: K.code('leave'), text: 'Hold to leave', hold: true, leave: true, prog: $('leave'), icon: lv.name === 'fishing' ? 'leave' : null });
    return out;
  }

  update() {
    const playing = this.playing();
    const emotes = this.ctx.emotes;
    const canEmote = playing && !!emotes?.touchReady() && !this.ctx.phoneOut() && !this.ctx.chatOpen?.() && !document.body.classList.contains('ui-off');
    if (!canEmote && emotes?.open) emotes.dismiss();
    this.show('emote', canEmote);
    this.root.hidden = !playing;
    if (!playing) {
      if (this.held || this.stick || this.looks.size || this.rodPointer != null || this.btns.sling.classList.contains('down')) this.reset();
      return;
    }
    const pb = this.ctx.clubGear, fighting = this.ctx.fight.active, armed = pb.active || fighting;
    this.root.classList.toggle('pb', pb.active);
    this.root.classList.toggle('fight', fighting);
    const rod = !armed && !!this.ctx.fishing?.equipped;
    if (rod) this.ctx.fishing.touchSweep = this.move.x;
    if (this.root.classList.contains('fish') !== rod) {
      this.root.classList.toggle('fish', rod);
      this.btns.jump.setAttribute('aria-label', rod ? 'Cast or reel' : 'Jump or climb');
    }
    const free = !armed && !this.ctx.fishing?.equipped;
    this.root.classList.toggle('mv', free);
    this.root.classList.toggle('fun', free && !!this.ctx.fun?.());
    this.root.classList.toggle('ball', free && !!this.ctx.sports?.ready());
    this.root.classList.toggle('car', !!this.ctx.driving?.());
    const sea = free && !!this.ctx.sea?.();
    if (this.root.classList.contains('sea') !== sea) {
      this.root.classList.toggle('sea', sea);
      this.btns.crouch.setAttribute('aria-label', sea ? 'Dive (hold)' : 'Crouch, or slide while sprinting (hold)');
      this.btns.jump.setAttribute('aria-label', sea ? 'Rise (hold)' : rod ? 'Cast or reel' : 'Jump or climb');
    }
    this.show('bike', !armed && !!this.ctx.bikeCallable?.());
    const lamps = this.ctx.lights;
    this.show('lights', !armed && !!lamps?.mine);
    press(this.btns.lights, !!lamps?.lit);
    const home = this.ctx.recall;
    this.show('home', !armed && !!home?.unit && !home.going && !this.ctx.recallHidden?.());
    this.btns.home.classList.toggle('on', !!home?.channeling);
    this.show('decor', !armed && !!this.ctx.furnish?.shown);
    this.btns.decor.classList.toggle('on', !!this.ctx.furnish?.ctx.decor.editing);
    this.show('chat', !!this.ctx.chatty?.());
    const extras = ['bike', 'lights', 'home', 'decor', 'leave'].map((act) => this.btns[act]).filter((b) => b && !b.hidden);
    extras.forEach((b, k) => { if (b.style.getPropertyValue('--k') !== String(k)) b.style.setProperty('--k', k); });
    this.measure();
    this.btns.aim.classList.toggle('on', pb.ads);
    if (this.btns.leave) this.show('leave', fighting);
    this.show('view', !fighting);
    this.btns.swap.hidden = pb.list.length < 2;
    if (this.swapLabel.textContent !== pb.weapon.name) this.swapLabel.textContent = pb.weapon.name;
    const items = this.contextual();
    const sig = items.map((i) => i.key + i.text + (i.sub ?? '') + !!i.hold + (i.icon ?? '')).join('|');
    if (sig !== this.ctxKey) {
      this.ctxKey = sig;
      this.ctxEl.innerHTML = items.map((i) => '<button type="button" class="ui-prompt t-pill" data-key="' + i.key + '"' + (i.hold ? ' data-hold="1"' : '') + '></button>').join('');
      [...this.ctxEl.children].forEach((b, n) => {
        const { text, sub, leave, icon } = items[n];
        if (leave) b.dataset.leave = '';
        if (icon) {
          b.className = 't-pill t-btn t-rod';
          b.setAttribute('aria-label', leave ? 'Hold to leave fishing' : 'Switch rod');
          if (!leave) b.setAttribute('aria-haspopup', 'dialog');
          b.innerHTML = ICONS[icon];
          return;
        }
        if (!sub) return label(b, text);
        b.innerHTML = '<span class="ui-prompt-stack"><span class="tap"></span><span class="hold"></span></span>';
        label(b.querySelector('.tap'), text);
        b.querySelector('.hold').textContent = sub;
      });
    }
    items.forEach((it, n) => {
      const pill = this.ctxEl.children[n];
      if (!pill || !it.hold) return;
      pill.style.setProperty('--hold', it.prog?.style.getPropertyValue('--hold') || '0');
      pill.classList.toggle('intent', !!it.prog?.classList.contains('intent'));
    });
  }
}
