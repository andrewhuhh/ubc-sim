import { FIGHT } from './fightdata.js';

// The ball fight's crosshair HUD, the "Halo": health as FIGHT.pips arcs left of the charge ring and the charges as
// FIGHT.charges arcs right of it, at --ui-halo-r from the crosshair. Segments count from the top down, and each one
// fills from its bottom end as it comes back (a charge over its own reload, a pip over its regen). Full and idle, the
// halo rests dim. A knockout you score shows KO and the name above the crosshair.

/** Degrees each side spans, the gap between its segments, and the KO callout's time on screen in seconds. */
const HALO = { span: 76, gap: { hp: 10, ammo: 8 }, ko: 1.6 };
const pt = (r, a) => (r * Math.sin((a * Math.PI) / 180)).toFixed(2) + ' ' + (-r * Math.cos((a * Math.PI) / 180)).toFixed(2);

/** One side's segments from the top down, as arc paths from each segment's bottom end to its top end. */
function side(r, n, top, dir, gap) {
  const seg = (HALO.span - gap * (n - 1)) / n;
  return Array.from({ length: n }, (_, i) => {
    const a1 = top + dir * i * (seg + gap), a0 = a1 + dir * seg;
    const d = 'M' + pt(r, a0) + 'A' + r + ' ' + r + ' 0 0 ' + (a1 > a0 ? 1 : 0) + ' ' + pt(r, a1);
    return '<g><path class="t" d="' + d + '"/><path class="f" pathLength="1" d="' + d + '"/></g>';
  }).join('');
}

export class FightHud {
  constructor(parent = document.getElementById('hud')) {
    const css = getComputedStyle(document.documentElement);
    const r = parseFloat(css.getPropertyValue('--ui-halo-r')) || 34, box = (parseFloat(css.getPropertyValue('--ui-halo')) || 80) / 2;
    const root = (this.root = document.createElement('div'));
    root.id = 'bf';
    root.hidden = true;
    const half = HALO.span / 2;
    root.innerHTML = '<svg viewBox="' + -box + ' ' + -box + ' ' + 2 * box + ' ' + 2 * box + '"><g class="hp">' + side(r, FIGHT.pips, 270 + half, -1, HALO.gap.hp) + '</g><g class="ammo">' + side(r, FIGHT.charges, 90 - half, 1, HALO.gap.ammo) + '</g></svg>';
    const ko = (this.koEl = document.createElement('div'));
    ko.id = 'bf-ko';
    ko.className = 'ui-hudtext';
    ko.hidden = true;
    ko.innerHTML = '<b>KO</b><span></span>';
    parent.append(root, ko);
    this.hp = [...root.querySelectorAll('.hp > g')];
    this.ammo = [...root.querySelectorAll('.ammo > g')];
    this.ammoEl = root.querySelector('.ammo');
    this.koT = 0;
    this.key = '';
  }

  show(on) {
    this.root.hidden = !on;
    if (!on) this.koT = 0, (this.koEl.hidden = true);
  }

  /** Health pips with `regen` (0 to 1) of the next one back, the charges' fills (1 ready) in any order, shielded, and whether a throw winds up. */
  draw(pips, regen, charges, shield, winding) {
    const ammo = Array.from(charges).sort((a, b) => b - a);
    const hp = this.hp.map((_, i) => (i < pips ? 1 : i === pips ? regen : 0));
    const key = hp.map((v) => v.toFixed(2)).join() + '|' + ammo.map((v) => v.toFixed(2)).join() + '|' + shield + winding;
    if (key === this.key) return;
    this.key = key;
    const fill = (g, v) => {
      const f = g.lastChild;
      f.style.strokeDasharray = v.toFixed(3) + ' 2';
      f.classList.toggle('part', v < 1);
    };
    this.hp.forEach((g, i) => fill(g, hp[i]));
    this.ammo.forEach((g, i) => fill(g, ammo[i]));
    this.root.classList.toggle('shield', shield);
    this.root.classList.toggle('rest', pips >= FIGHT.pips && ammo.every((v) => v >= 1) && !shield && !winding);
  }

  /** The pip just lost flashes red. */
  lost(i) {
    const g = this.hp[i];
    if (!g) return;
    g.classList.remove('lost');
    void this.root.offsetWidth;
    g.classList.add('lost');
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
    this.koT = HALO.ko;
  }

  update(dt) {
    if (this.koT <= 0) return;
    this.koT -= dt;
    if (this.koT <= 0) this.koEl.hidden = true;
  }
}
