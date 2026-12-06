// The charge ring: a thin ring around the crosshair while a shot, kick or throw charges, in the colours of the
// fishing cast meter. Every charged action aims at the screen's centre in any view, so the ring sits there. It fills
// clockwise from the top and shows the best release as a bright arc when there is one. On release it flashes (gold
// on the mark, plain otherwise) and fades. Four ticks around it flash white on a hit and gold on a knockout or a
// basket made. Shared by every pickup sport (sports.js) and the ball fight.

/** Flash, fade and tick flash in seconds. */
const RING = { flash: 0.18, fade: 0.3, ticks: 0.6 };

export class ChargeRing {
  constructor(parent = document.getElementById('hud')) {
    const el = (this.el = document.createElement('div'));
    el.className = 'charge-ring';
    el.innerHTML = '<div><i></i><b></b></div>';
    el.style.opacity = '0';
    const ticks = (this.ticksEl = document.createElement('div'));
    ticks.className = 'charge-ticks';
    ticks.innerHTML = '<i></i>'.repeat(4);
    ticks.style.opacity = '0';
    parent.append(el, ticks);
    this.ticksT = 0;
    this.flashEl = el.querySelector('b');
    this.live = false;
    this.alpha = 0;
    this.flashT = 0;
    this.fadeT = 0;
    this.key = '';
  }

  /** Call each frame while charging: the fill (0 to 1) and the best release `{ at, tol }` or null. */
  show(fill, mark) {
    this.live = true;
    this.flashT = this.fadeT = 0;
    this.alpha = 1;
    this.flashEl.style.opacity = '0';
    this.set(fill, mark ? mark.at - mark.tol : 0, mark ? mark.at + mark.tol : 0);
  }

  /** The release: a short flash, gold when it was on the mark, then a fade. */
  flash(onMark) {
    if (this.alpha <= 0.01) return;
    this.el.classList.toggle('gold', onMark);
    this.flashT = RING.flash;
    this.fadeT = RING.fade;
    this.live = false;
  }

  /** The ticks around the ring: white on a hit, gold on a knockout or a make (a white one never dims a gold one in flight). */
  tick(gold) {
    if (!gold && this.ticksT > 0 && this.ticksEl.classList.contains('gold')) return;
    this.ticksEl.classList.toggle('gold', !!gold);
    this.ticksT = RING.ticks;
  }

  update(dt) {
    if (this.ticksT > 0) {
      this.ticksT = Math.max(0, this.ticksT - dt);
      this.ticksEl.style.opacity = Math.min(1, (2 * this.ticksT) / RING.ticks).toFixed(3);
    }
    if (!this.live) {
      let flash = 0;
      if (this.flashT > 0) this.flashT = Math.max(0, this.flashT - dt);
      else if (this.fadeT > 0) this.fadeT = Math.max(0, this.fadeT - dt);
      else this.alpha = Math.max(0, this.alpha - dt / RING.fade);
      if (this.fadeT > 0 || this.flashT > 0) flash = this.alpha = this.flashT > 0 ? 1 : this.fadeT / RING.fade;
      this.flashEl.style.opacity = flash.toFixed(3);
    }
    this.live = false;
    this.el.style.opacity = this.alpha > 0.01 ? this.alpha.toFixed(3) : '0';
  }

  set(fill, m0, m1) {
    const key = fill.toFixed(3) + m0.toFixed(3) + m1.toFixed(3);
    if (key === this.key) return;
    this.key = key;
    const s = this.el.style;
    s.setProperty('--f', fill.toFixed(4));
    s.setProperty('--m0', m1 > m0 ? m0.toFixed(4) : '0');
    s.setProperty('--m1', m1 > m0 ? m1.toFixed(4) : '0');
  }
}
