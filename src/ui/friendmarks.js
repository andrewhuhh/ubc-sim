// Friends in the world: a name label over every online friend in your room at any distance (players out of the
// region's view come from presence), an edge-of-screen arrow for the friends you track, and their map dots. A player
// staff track (net/locate.js) is drawn the same way, as a tracked friend.
import * as THREE from 'three';
import { store } from '../core/store.js';
import { HOME_ROOM } from '../net/protocol.js';
import { atHome } from '../activities/residences/homedata.js';
import { hubPin } from '../interiors/hubdata.js';
import { staffTrack } from '../net/locate.js';

const MAX_PINS = 2;
const NEAR_TAG = 160;
const LIFT = 2.2;
const fmtDist = (d) => (d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km');
const colour = (c) => (/^#[0-9a-f]{6}$/i.test(c) ? c : '');
const v = new THREE.Vector3();

export class FriendMarks {
  constructor({ social, net, player, camera, ground, layer, hud, state }) {
    this.ctx = { social, net, player, camera, ground, state };
    this.layer = layer;
    this.pins = new Set(store.get('friendPins', []).slice(0, MAX_PINS));
    this.tags = new Map();
    this.arrows = new Map();
    this.box = document.createElement('div');
    this.box.id = 'pins';
    hud.appendChild(this.box);
  }

  pinned(code) {
    return this.pins.has(code) || staffTrack.tracking(code);
  }

  toggle(code) {
    if (this.pins.has(code)) this.pins.delete(code);
    else {
      if (this.pins.size >= MAX_PINS) this.pins.delete(this.pins.values().next().value);
      this.pins.add(code);
    }
    store.set('friendPins', [...this.pins]);
  }

  /** Online friends in your room: { code, name, color, x, y, z, lift, peer } with y from the peer or the ground, and a
   *  friend inside a hub at its pin (hubPin: y is where the label sits, so no lift). */
  list() {
    const { social, net, ground } = this.ctx;
    if (net.status === 'off') return [];
    const peers = new Map();
    for (const p of net.peers.values()) if (p.code && p.state) peers.set(p.code, p);
    const out = [], t = staffTrack.target;
    const seen = [...social.online].filter(([code]) => social.friends.has(code));
    if (t && !seen.some(([code]) => code === t.code)) seen.push([t.code, t]);
    for (const [code, o] of seen) {
      const f = social.friends.get(code) || { name: o.name };
      const peer = peers.get(code);
      const inn = !peer && o.room === net.room ? hubPin(o.hub) : null;
      const home = !peer && o.room === HOME_ROOM && !net.room.startsWith(HOME_ROOM) ? atHome(o.x, o.z) : inn ? 'In ' + inn.name : null;
      if (!peer && !home && o.room !== net.room) continue;
      const at = peer?.state || inn;
      out.push({ code, name: peer?.name || f.name || 'Player', color: colour(peer?.look?.topColor || f.look?.topColor), x: at ? at.x : o.x, y: at ? at.y : ground(o.x, o.z), z: at ? at.z : o.z, lift: inn ? 0 : LIFT, peer, away: o.away, home });
    }
    return out;
  }

  /** Map dots for friends the region doesn't send (in-view players are already drawn from net.peers). */
  markers() {
    return this.list().filter((f) => !f.peer).map((f) => ({ x: f.x, z: f.z, name: f.name, color: f.color, friend: true, pinned: this.pinned(f.code) }));
  }

  /** Where a friend is, for the map, or null. */
  find(code) {
    return this.list().find((f) => f.code === code) || null;
  }

  update(show) {
    const { camera, player } = this.ctx;
    const me = player.pos, W = innerWidth, H = innerHeight;
    const live = new Set();
    for (const f of show ? this.list() : []) {
      live.add(f.code);
      const d = Math.hypot(f.x - me.x, f.z - me.z);
      v.set(f.x, f.y + f.lift, f.z).applyMatrix4(camera.matrixWorldInverse);
      const ahead = v.z < 0, ndcX = ahead ? (v.x * camera.projectionMatrix.elements[0]) / -v.z : 0, ndcY = ahead ? (v.y * camera.projectionMatrix.elements[5]) / -v.z : 0;
      const onScreen = ahead && Math.abs(ndcX) < 0.95 && Math.abs(ndcY) < 0.92;
      let tag = this.tags.get(f.code);
      const own = !(f.peer && d < NEAR_TAG);
      if (own && onScreen) {
        if (!tag) {
          tag = document.createElement('div');
          tag.className = 'label player friend far';
          tag.innerHTML = '<b></b><span></span>';
          this.layer.appendChild(tag);
          this.tags.set(f.code, tag);
        }
        if (tag.firstChild.textContent !== f.name) tag.firstChild.textContent = f.name;
        tag.lastChild.textContent = f.home || fmtDist(d);
        tag.style.display = 'block';
        tag.style.transform = 'translate(' + ((ndcX + 1) * W / 2).toFixed(1) + 'px,' + ((1 - ndcY) * H / 2).toFixed(1) + 'px) translate(-50%,-100%)';
      } else if (tag) tag.style.display = 'none';
      this.arrow(f, d, onScreen, ndcX, ndcY, W, H);
    }
    for (const [code, tag] of this.tags) if (!live.has(code)) { tag.remove(); this.tags.delete(code); }
    for (const [code, el] of this.arrows) if (!live.has(code) || !this.pinned(code)) { el.remove(); this.arrows.delete(code); }
  }

  arrow(f, d, onScreen, ndcX, ndcY, W, H) {
    let el = this.arrows.get(f.code);
    if (!this.pinned(f.code) || onScreen) {
      if (el) el.hidden = true;
      return;
    }
    if (!el) {
      el = document.createElement('div');
      el.className = 'pin-arrow';
      el.innerHTML = '<i></i><b></b><span></span>';
      this.box.appendChild(el);
      this.arrows.set(f.code, el);
    }
    el.hidden = false;
    const len = Math.hypot(v.x, v.y) || 1, dx = v.x / len || 0, dy = -v.y / len || 1;
    const t = Math.min((W / 2 - 56) / Math.max(1e-3, Math.abs(dx)), (H / 2 - 56) / Math.max(1e-3, Math.abs(dy)));
    el.style.setProperty('--c', f.color);
    el.style.transform = 'translate(' + (W / 2 + dx * t).toFixed(1) + 'px,' + (H / 2 + dy * t).toFixed(1) + 'px) translate(-50%, -50%)';
    el.firstChild.style.transform = 'rotate(' + Math.atan2(dy, dx).toFixed(3) + 'rad)';
    if (el.children[1].textContent !== f.name) el.children[1].textContent = f.name;
    el.children[2].textContent = f.home || fmtDist(d);
  }
}
