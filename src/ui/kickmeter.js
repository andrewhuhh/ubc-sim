import { bindings as K, keyName } from '../core/bindings.js';
import { TOUCH } from '../core/quality.js';

// The Lyme scooter's kick meter (player/scoot.js): a ring of one segment per stored kick, full segments ready and the
// next filling as it refills. On desktop it sits in the corner stack above the speedometer with the kick's live key
// (left mouse unless the scootKick action is bound); on touch it is the kick button itself, in the action pad. It takes
// the kick from the key, left mouse on the locked canvas or the touch button, and hands it to Driving.pressKick.

const R = 16, GAP = 0.5;
const C = 2 * Math.PI * R;
const $ = (id) => document.getElementById(id);
const KICK = '<path d="M9 4.5 11 9l-3.5 4.5 3 5.5M11 9l4.5 1.5 2 3M4.5 19.5h7"/><circle cx="12.5" cy="3.5" r="1.5"/>';

export class KickMeter {
  /** ctx: drive (Driving), canvas, playing() (play state with nothing holding the controls), touchRoot (#touch on touch). */
  constructor(ctx) {
    this.ctx = ctx;
    this.shown = '';
    this.kicks = 0;
    const el = (this.el = document.createElement(TOUCH ? 'button' : 'div'));
    el.id = TOUCH ? 'kick-btn' : 'kick-meter';
    el.hidden = true;
    if (TOUCH) {
      el.type = 'button';
      el.className = 't-btn t-boost';
      el.setAttribute('aria-label', 'Kick');
    } else el.className = 'ui-hudtext';
    el.innerHTML = '<span class="km-ring"><svg viewBox="0 0 40 40" aria-hidden="true"></svg>' + (TOUCH ? '<svg class="km-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + KICK + '</svg>' : '<kbd></kbd>') + '</span>' + (TOUCH ? '' : '<span class="ui-hudcap">Kick</span>');
    this.ring = el.querySelector('svg');
    this.key = el.querySelector('kbd');
    if (TOUCH) ctx.touchRoot?.querySelector('.t-pad')?.append(el);
    else $('corner')?.insertBefore(el, $('speedo'));
    this.bind();
  }

  bind() {
    const { ctx } = this, go = () => ctx.playing() && ctx.drive.pressKick();
    ctx.canvas.addEventListener('mousedown', (e) => { if (e.button === 0 && document.pointerLockElement) go(); });
    addEventListener('keydown', (e) => { if (!e.repeat && K.is(e, 'scootKick')) go(); });
    if (TOUCH) this.el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      go();
    });
  }

  /** Builds the ring for `max` kicks: a dim track and a fill per segment. */
  build(max) {
    const seg = C / max - GAP * 2, arc = (cls, i) => '<circle class="' + cls + '" cx="20" cy="20" r="' + R + '" stroke-dasharray="' + seg.toFixed(2) + ' ' + C.toFixed(2) + '" transform="rotate(' + (-90 + (360 * i) / max + (GAP / C) * 360).toFixed(2) + ' 20 20)"/>';
    this.ring.innerHTML = Array.from({ length: max }, (_, i) => arc('km-track', i)).join('') + Array.from({ length: max }, (_, i) => arc('km-fill', i)).join('');
    this.fills = [...this.ring.querySelectorAll('.km-fill')];
    this.seg = seg;
    this.max = max;
  }

  update() {
    const C0 = this.ctx.drive.scoot, m = C0 && this.ctx.live() ? C0.meter : null;
    this.el.hidden = !m;
    this.ctx.touchRoot?.classList.toggle('scoot', !!m);
    if (!m) return;
    if (m.max !== this.max) this.build(m.max);
    const sig = m.n + ':' + Math.round(m.next * 40);
    if (sig !== this.shown) {
      this.shown = sig;
      this.fills.forEach((f, i) => {
        const k = i < m.n ? 1 : i === m.n ? m.next : 0;
        f.style.strokeDasharray = (this.seg * k).toFixed(2) + ' ' + C.toFixed(2);
        f.classList.toggle('full', k >= 1);
      });
      this.el.classList.toggle('empty', m.n < 1);
    }
    if (C0.kicks !== this.kicks) {
      this.kicks = C0.kicks;
      this.el.classList.remove('pop');
      void this.el.offsetWidth;
      this.el.classList.add('pop');
    }
    if (this.key) {
      const code = K.bound('scootKick')[0], label = code ? keyName(code) : 'LMB';
      if (this.key.textContent !== label) this.key.textContent = label;
    }
  }
}
