import * as THREE from 'three';
import { dismissable, autoclose, expired } from '../ui/ui.js';

const proj = new THREE.Vector3();
/** How close (px) a speech bubble comes to the viewport's side edges. */
const EDGE = 8;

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
    const W = innerWidth, H = innerHeight;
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
          slot.w = it.kind === 'say' ? slot.el.offsetWidth : 0;
        }
        slot.el.style.opacity = String(it.opacity ?? 1);
        const half = slot.w / 2, sx = (proj.x + 1) / 2 * W;
        const x = half ? Math.min(W - EDGE - half, Math.max(EDGE + half, sx)) : sx;
        slot.el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + ((1 - proj.y) / 2 * H).toFixed(1) + 'px) translate(-50%,-100%)';
      }
    }
    for (let i = used; i < this.pool.length; i++) this.pool[i].el.style.display = 'none';
    if (!this.card.hidden && (!show || expired(this.card))) this.card.hidden = true;
  }

  showCard(html, ms = 6000) {
    this.card.innerHTML = html;
    this.card.hidden = false;
    this.cardUntil = performance.now() + ms;
    autoclose(this.card, this.cardUntil - performance.now());
  }
}
