import { FIGHT } from './fightdata.js';

// The ball fight's HUD. Your charges are FIGHT.charges dots on a short arc under the crosshair, at --ui-ammo-r, inside
// a curved pill: a spent dot goes hollow and fills from its centre as it reloads, a ready one is --ui-gold-hi, and the
// arc rests dim when every charge is ready. Your health is FIGHT.pips thin pills at the bottom centre, each filling
// from the left as it regenerates; they turn from --ui-hp-hi toward --ui-hp-lo as health drops, and the pill coming
// back is --ui-hp-regen.
// A knockout you score shows KO and the name above the crosshair. peerStack() makes the vertical pip
// stack drawn beside other fighters.

/** Degrees between the dots, the pill's reach past the end dots, the dot radius and the pill's width (px), and the KO callout's time on screen in seconds. */
const ARC = { step: 17, pad: 10, dot: 2.6, pill: 11, ko: 1.6 };
const pt = (r, a) => [r * Math.sin((a * Math.PI) / 180), -r * Math.cos((a * Math.PI) / 180)].map((v) => v.toFixed(2));

/** The charges' arc: the pill behind, then one dot per charge from left to right (angles from the top, 180 straight down). */
function arc(r, n) {
  const half = (ARC.step * (n - 1)) / 2;
  const [x0, y0] = pt(r, 180 + half + ARC.pad), [x1, y1] = pt(r, 180 - half - ARC.pad);
  const d = 'M' + x0 + ' ' + y0 + 'A' + r + ' ' + r + ' 0 0 0 ' + x1 + ' ' + y1;
  const dots = Array.from({ length: n }, (_, i) => {
    const [x, y] = pt(r, 180 + half - i * ARC.step);
    return '<g><circle class="t" cx="' + x + '" cy="' + y + '" r="' + ARC.dot + '"/><circle class="f" cx="' + x + '" cy="' + y + '" r="' + ARC.dot + '"/></g>';
  }).join('');
  return '<path class="pill" d="' + d + '" stroke-width="' + ARC.pill + '"/><path class="pill-in" d="' + d + '" stroke-width="' + (ARC.pill - 2) + '"/>' + dots;
}

/** A vertical stack of FIGHT.pips pips for a fighter seen in the world, top pip last to go. */
export function peerStack() {
  const el = document.createElement('div');
  el.className = 'bf-stack';
  el.innerHTML = '<i></i>'.repeat(FIGHT.pips);
  return el;
}

/** Shows `pips` on a peerStack (its colour by how many are left), the next one coming back tinted while `regen`, `shield` shimmering; full and unshielded rests at FIGHT.labelIdle. */
export function setStack(el, pips, shield, regen = false) {
  [...el.children].forEach((i, n) => {
    const from = FIGHT.pips - 1 - n;
    i.classList.toggle('on', from < pips);
    i.classList.toggle('next', regen && from === pips);
  });
  el.dataset.hp = String(pips);
  el.classList.toggle('shield', shield);
  el.style.opacity = pips >= FIGHT.pips && !shield ? String(FIGHT.labelIdle) : '1';
}

export class FightHud {
  constructor(parent = document.getElementById('hud')) {
    const css = getComputedStyle(document.documentElement);
    const r = parseFloat(css.getPropertyValue('--ui-ammo-r')) || 30, box = (parseFloat(css.getPropertyValue('--ui-halo')) || 80) / 2;
    const root = (this.root = document.createElement('div'));
    root.id = 'bf';
    root.hidden = true;
    root.innerHTML = '<svg viewBox="' + -box + ' ' + -box + ' ' + 2 * box + ' ' + 2 * box + '"><g class="ammo">' + arc(r, FIGHT.charges) + '</g></svg>';
    const hp = (this.hpEl = document.createElement('div'));
    hp.id = 'bf-hp';
    hp.hidden = true;
    hp.innerHTML = '<i><b></b></i>'.repeat(FIGHT.pips);
    const ko = (this.koEl = document.createElement('div'));
    ko.id = 'bf-ko';
    ko.className = 'ui-hudtext ui-crit';
    ko.hidden = true;
    ko.innerHTML = '<b>KO</b><span></span>';
    parent.append(root, hp, ko);
    this.hp = [...hp.children];
    this.ammo = [...root.querySelectorAll('.ammo > g')];
    this.ammoEl = root.querySelector('.ammo');
    this.koT = 0;
    this.key = '';
  }

  show(on) {
    this.root.hidden = this.hpEl.hidden = !on;
    if (!on) this.koT = 0, (this.koEl.hidden = true);
  }

  /** Health pips with `regen` (0 to 1) of the next one back, the charges' fills (1 ready) in any order, and shielded. */
  draw(pips, regen, charges, shield) {
    const ammo = Array.from(charges).sort((a, b) => b - a);
    const hp = this.hp.map((_, i) => (i < pips ? 1 : i === pips ? regen : 0));
    const key = hp.map((v) => v.toFixed(2)).join() + '|' + ammo.map((v) => v.toFixed(2)).join() + '|' + shield;
    if (key === this.key) return;
    this.key = key;
    this.hp.forEach((el, i) => {
      el.firstChild.style.width = (hp[i] * 100).toFixed(1) + '%';
      el.classList.toggle('part', hp[i] < 1);
    });
    this.ammo.forEach((g, i) => {
      const f = g.lastChild, v = ammo[i];
      f.setAttribute('r', (ARC.dot * Math.sqrt(v)).toFixed(2));
      g.classList.toggle('part', v < 1);
    });
    this.hpEl.dataset.hp = String(pips);
    this.hpEl.classList.toggle('shield', shield);
    const rest = pips >= FIGHT.pips && ammo.every((v) => v >= 1) && !shield;
    this.root.classList.toggle('rest', rest);
    this.hpEl.classList.toggle('rest', rest);
  }

  /** The pip just lost flashes red. */
  lost(i) {
    const el = this.hp[i];
    if (!el) return;
    el.classList.remove('lost');
    void this.hpEl.offsetWidth;
    el.classList.add('lost');
  }

  /** A throw with no charge ready shakes the charges. */
  empty() {
    const el = this.ammoEl;
    el.classList.remove('empty');
    void this.root.offsetWidth;
    el.classList.add('empty');
  }

  /** You knocked `name` out. */
  ko(name) {
    this.koEl.lastChild.textContent = name || '';
    this.koEl.hidden = false;
    this.koEl.classList.remove('on');
    void this.koEl.offsetWidth;
    this.koEl.classList.add('on');
    this.koT = ARC.ko;
  }

  update(dt) {
    if (this.koT <= 0) return;
    this.koT -= dt;
    if (this.koT <= 0) this.koEl.hidden = true;
  }
}
