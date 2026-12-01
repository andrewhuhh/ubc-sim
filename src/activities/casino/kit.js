import * as THREE from 'three';
import { RANKS, SUITS, rankOf, suitOf, isRed } from './rules.js';
import { money } from '../../economy/wallet.js';
import { canvasTex } from '../kit/clubkit.js';
import { paintMaterial } from '../../render/paint.js';

export const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
export const cardHtml = (c, hide = false) => (c == null || hide ? '<i class="pc back"></i>' : '<i class="pc' + (isRed(c) ? ' red' : '') + '"><b>' + RANKS[rankOf(c)] + '</b>' + SUITS[suitOf(c)] + '</i>');
export const handHtml = (cs, hideFrom = 99) => '<span class="pcs">' + cs.map((c, i) => cardHtml(c, i >= hideFrom)).join('') + '</span>';
export const btn = (a, text, on = true, cls = '') => '<button type="button" class="ui-btn sm ' + cls + '" data-a="' + a + '"' + (on ? '' : ' disabled') + '>' + text + '</button>';
export const FACES = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

const STEPS = [50, 100, 150, 200, 250, 300, 400, 500, 750, 1000, 1250, 1500, 2000, 2500, 3000, 4000, 5000];
export function step(v, dir, min, max) {
  const list = STEPS.filter((s) => s >= min && s <= max);
  return (dir > 0 ? list.find((s) => s > v) : list.findLast((s) => s < v)) ?? v;
}

export const stepper = (key, label, v, min, max) => '<div class="fc-bet"><span>' + label + '</span>' + btn(key + '-', '−', v > min) + '<b>' + money(v) + '</b>' + btn(key + '+', '+', v < max) + '</div>';
export const chips = (sel, list = [50, 100, 500]) => '<div class="ui-seg fc-chips">' + list.map((v) => '<button type="button" data-a="chip" data-v="' + v + '" class="' + (v === sel ? 'on' : '') + '">' + money(v) + '</button>').join('') + '</div>';

const textures = new Map();
function cardTexture(c) {
  if (textures.has(c)) return textures.get(c);
  const t = canvasTex(96, 134, (g, w, h) => {
    g.fillStyle = c == null ? '#0b2d5c' : '#fbf8f1';
    g.beginPath();
    g.roundRect(2, 2, w - 4, h - 4, 10);
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = c == null ? '#f2a900' : '#9aa1ad';
    g.stroke();
    if (c == null) {
      g.strokeStyle = 'rgba(242,169,0,0.55)';
      g.lineWidth = 2;
      for (let k = -h; k < w + h; k += 12) { g.beginPath(); g.moveTo(k, 8); g.lineTo(k + h, h - 8); g.moveTo(k + h, 8); g.lineTo(k, h - 8); g.stroke(); }
      return;
    }
    g.fillStyle = isRed(c) ? '#c8102e' : '#1a2a44';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '800 40px system-ui, sans-serif';
    g.fillText(RANKS[rankOf(c)], w / 2, 42);
    g.font = '700 46px system-ui, sans-serif';
    g.fillText(SUITS[suitOf(c)], w / 2, 94);
  });
  textures.set(c, t);
  return t;
}

const mats = new Map();
export function cardMaterial(c) {
  if (!mats.has(c)) mats.set(c, paintMaterial(new THREE.MeshStandardMaterial({ map: cardTexture(c), roughness: 0.6 })));
  return mats.get(c);
}

const CARD = new THREE.PlaneGeometry(0.1, 0.14).rotateX(-Math.PI / 2);

export class CardRow {
  constructor(scene, slots) {
    this.meshes = slots.map(([p, yaw]) => {
      const m = new THREE.Mesh(CARD, cardMaterial(null));
      m.position.copy(p);
      m.rotation.y = yaw;
      m.visible = false;
      scene.add(m);
      return m;
    });
  }

  set(cards, hideFrom = 99) {
    this.meshes.forEach((m, i) => {
      m.visible = i < cards.length;
      if (m.visible) m.material = cardMaterial(i >= hideFrom || cards[i] == null ? null : cards[i]);
    });
  }
}
