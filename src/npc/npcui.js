import * as THREE from 'three';
import { dismissable, autoclose, expired } from '../ui/ui.js';

const proj = new THREE.Vector3();
/** How close (px) a speech bubble comes to the viewport's side edges. */
const EDGE = 8;
/**
 * HUD text kept readable over the world's tags: a name crossing one of these (when shown) fades to FADE; a speech bubble
 * moves just under it instead (the side columns hold touch buttons), so the line being said stays readable, and a
 * name the moved bubble then covers fades too.
 */
const CLEAR = ['tracker'], FADE = 0.1, PAD = 6;
/** Each shown NpcHud's speech bubble rects; a waypoint arrow (ui/marks) crossing one hides until they part, as the tracker already gives its bearing and distance. */
const speech = new Map();
function clearArrows() {
  const said = [...speech.values()].flat();
  for (const el of document.querySelectorAll('#waypoints .pin-arrow.waypoint')) {
    const r = !el.hidden && said.length && el.getBoundingClientRect();
    const hide = !!r && said.some((b) => r.right > b.left && r.left < b.right && r.bottom > b.top && r.top < b.bottom);
    if (hide !== (el.style.visibility === 'hidden')) el.style.visibility = hide ? 'hidden' : '';
  }
}
let clearAt = -1, clearKey = '', clearRects = [];
/** The shown CLEAR elements' rects, read once a frame however many casts render (again at once if one shows or hides). */
function keepClear() {
  const now = performance.now(), els = CLEAR.map((id) => document.getElementById(id)), key = els.map((el) => (el && !el.hidden ? 1 : 0)).join('');
  if (now - clearAt < 8 && key === clearKey) return clearRects;
  clearAt = now;
  clearKey = key;
  clearRects = [];
  for (const el of els) {
    if (!el || el.hidden) continue;
    const r = el.getBoundingClientRect();
    if (r.width) clearRects.push(r);
  }
  return clearRects;
}

export class NpcHud {
  constructor() {
    this.layer = document.createElement('div');
    this.layer.id = 'npc-tags';
    document.body.insertBefore(this.layer, document.getElementById('hud'));
    this.pool = [];
    this.card = document.createElement('div');
    this.card.id = 'npc-card';
    this.card.className = 'ui-card';
    this.card.hidden = true;
    document.getElementById('hud').appendChild(dismissable(this.card));
    this.cardUntil = 0;
  }

  render(items, camera, show) {
    const W = innerWidth, H = innerHeight, clear = show ? keepClear() : [], placed = [], moved = [], said = [];
    let used = 0;
    if (show) {
      for (const it of items) {
        proj.set(it.x, it.y, it.z).project(camera);
        if (proj.z > 1 || Math.abs(proj.x) > 1.05 || Math.abs(proj.y) > 1.05) continue;
        if (used === this.pool.length) {
          const el = document.createElement('div');
          this.layer.appendChild(el);
          this.pool.push({ el, html: '', cls: '' });
        }
        const slot = this.pool[used++];
        const cls = 'npc-tag ' + it.kind;
        if (slot.cls !== cls) { slot.el.className = cls; slot.cls = cls; slot.html = null; }
        slot.el.style.display = 'block';
        if (slot.html !== it.html) {
          slot.el.innerHTML = it.html;
          slot.html = it.html;
          slot.w = slot.el.offsetWidth;
          slot.h = slot.el.offsetHeight;
        }
        const half = slot.w / 2, sx = (proj.x + 1) / 2 * W, say = it.kind === 'say';
        let x = say ? Math.min(W - EDGE - half, Math.max(EDGE + half, sx)) : sx, y = (1 - proj.y) / 2 * H;
        const under = clear.find((r) => x + half > r.left - PAD && x - half < r.right + PAD && y > r.top - PAD && y - slot.h < r.bottom + PAD);
        if (under && say) {
          y = under.bottom + PAD + slot.h;
          moved.push({ left: x - half, right: x + half, top: y - slot.h, bottom: y });
        }
        if (say) said.push({ left: x - half, right: x + half, top: y - slot.h, bottom: y });
        placed.push([slot, x, y, (it.opacity ?? 1) * (under && !say ? FADE : 1), say]);
      }
    }
    for (const [slot, x, y, op, say] of placed) {
      const half = slot.w / 2, cover = !say && moved.some((r) => x + half > r.left && x - half < r.right && y > r.top && y - slot.h < r.bottom);
      slot.el.style.opacity = String(cover ? op * FADE : op);
      slot.el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) translate(-50%,-100%)';
    }
    for (let i = used; i < this.pool.length; i++) this.pool[i].el.style.display = 'none';
    if (said.length || speech.has(this)) {
      if (said.length) speech.set(this, said);
      else speech.delete(this);
      clearArrows();
    }
    if (!this.card.hidden && (!show || expired(this.card))) this.card.hidden = true;
  }

  showCard(html, ms = 6000) {
    this.card.innerHTML = html;
    this.card.hidden = false;
    this.cardUntil = performance.now() + ms;
    autoclose(this.card, this.cardUntil - performance.now());
  }
}
