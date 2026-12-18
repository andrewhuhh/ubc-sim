import * as THREE from 'three';
import { Avatar, makeBike } from '../player/avatar.js';
import { unpackTumble, wrap } from '../player/tumble.js';
import { FLOOR_BYTE, peerPose } from '../player/posedata.js';
import { heightAt, GROUND } from '../world/terrain.js';
import { Beam, BEAM_MATERIALS } from '../player/flashlight.js';
import { baseOf, drawnBase } from '../player/vehiclelights.js';
import { avatarMaterial } from '../render/wear.js';
import { kitMaterial, kitShader, kitIndoors } from '../render/avatarlight.js';
import { BIKE } from '../player/movedata.js';
import { DIVE_OPEN } from '../core/flags.js';
import { diveWeight } from '../player/divedata.js';
import { leadChip, levelOnLabel } from './levelrule.js';
import { isContributor, contribMark } from '../ui/badges.js';
import { account } from './account.js';
import { CONTRIBUTOR } from './protocol.js';

const MAX_RENDERED = 8;
const RANGE = 220;
const SHADOW_RANGE = 45;
const TAG_RANGE = 160;
const VEIL_TIME = 0.4;
/** Modes an away player stays in (dozing in its pose) instead of standing idle. */
const SEATED = new Set(['sit', 'ride', 'drive']);
/** A tabletop's height over a seated avatar's root when a studying peer's table isn't known. */
const DESK = 0.75;

const proj = new THREE.Vector3();
const moved = new THREE.Vector3();

function place(el, x, y, lift) {
  el.style.display = 'block';
  el.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0) translate(-50%, calc(-100% - ' + lift + 'px))';
}

function dispose(root) {
  root.traverse((o) => {
    if (o.userData.shared) return;
    o.geometry?.dispose();
    for (const m of [o.material].flat()) {
      m?.map?.dispose();
      m?.dispose();
    }
  });
  root.removeFromParent();
}

export class RemotePlayers {
  constructor(scene, net, layer) {
    this.scene = scene;
    this.net = net;
    this.layer = layer;
    this.entries = new Map();
    this.picked = [];
    this.pickAt = 0;
    this.said = new Map();
    this.drawn = new THREE.Vector3();
    this.hidden = null;
    this.veil = false;
    this.isFriend = () => false;
    this.muted = () => false;
    this.seatOf = null;
    /** A craft seat's body targets for a movement state's drive (player/cabin.js seatOf), set by main.js. */
    this.cabinOf = null;
    /** (x, y, z) to whether that point is inside a building (main.js: Interiors.stateAt), so a peer indoors takes the indoor light. */
    this.indoors = null;
    this.carOf = null;
    this.deskOf = null;
    net.on('leave', (peer) => this.remove(peer.id));
    net.on('emote', (data, from) => {
      if (typeof data === 'string' && !this.muted(from)) this.entries.get(from)?.avatar.emote(data);
    });
    net.on('profile', (peer) => {
      const e = this.entries.get(peer.id);
      if (!e) return;
      e.avatar.setLook(peer.look);
      e.avatar.tag.visible = false;
      e.shadow = null;
      e.nameEl.textContent = peer.name;
    });
  }

  setTalking(id, on) {
    const tag = this.entries.get(id)?.tag;
    if (tag && tag.classList.contains('talking') !== on) tag.classList.toggle('talking', on);
  }

  avatarOf(id) {
    const e = this.entries.get(id);
    return e?.avatar.root.visible && (e.fade ?? 1) > 0 ? e.avatar : null;
  }

  remove(id) {
    const e = this.entries.get(id);
    if (!e) return;
    dispose(e.avatar.root);
    if (e.bike) dispose(e.bike);
    e.beam.remove();
    e.tag.remove();
    this.entries.delete(id);
    this.said.get(id)?.el.remove();
    this.said.delete(id);
  }

  /** Takes down a player's speech bubble at once. */
  hush(id) {
    const b = this.said.get(id);
    if (b) b.until = 0;
  }

  say(id, text) {
    const key = id ?? 'self';
    let b = this.said.get(key);
    if (!b) {
      const el = document.createElement('div');
      el.className = 'label bubble';
      el.style.display = 'none';
      el.append(document.createElement('span'));
      this.layer.appendChild(el);
      this.said.set(key, (b = { el }));
    }
    b.el.firstChild.textContent = text;
    b.until = performance.now() + Math.min(10000, 5000 + text.length * 60);
  }

  clearBubbles() {
    for (const b of this.said.values()) b.el.remove();
    this.said.clear();
  }

  /** What the warm-up compiles (main.js warmMaterials): a peer's flashlight beam. */
  get materials() {
    return BEAM_MATERIALS;
  }

  /** [mesh, material] for the warm-up: a peer fading in or out (avatar.fade) draws transparent, its own program. */
  fadePairs(avatar) {
    if (!avatar.mesh) return [];
    this.fadeMat ??= Object.assign(kitShader(avatarMaterial(avatar.paintUniforms)), { transparent: true, opacity: 0.5 });
    return [[avatar.mesh, this.fadeMat]];
  }

  entry(peer) {
    let e = this.entries.get(peer.id);
    if (e) return e;
    const avatar = new Avatar(peer.look);
    kitMaterial(avatar.material);
    avatar.tag.visible = false;
    avatar.floorAt = (x, z) => heightAt(x, z);
    this.scene.add(avatar.root);
    const tag = document.createElement('div');
    tag.className = 'label player';
    const lvEl = Object.assign(document.createElement('span'), { className: 'lv', hidden: true }), nameEl = Object.assign(document.createElement('span'), { className: 'nm', textContent: peer.name });
    const ctEl = Object.assign(document.createElement('span'), { className: 'ct', hidden: true, title: CONTRIBUTOR.badge, innerHTML: contribMark() });
    ctEl.setAttribute('aria-label', CONTRIBUTOR.badge);
    tag.append(lvEl, ctEl, nameEl);
    this.layer.appendChild(tag);
    e = { avatar, tag, lvEl, ctEl, nameEl, lvOn: false, ctOn: false, lv: '', beam: new Beam(this.scene), bike: null, riding: false, lean: 0, heading: 0, shadow: null, last: null, vel: new THREE.Vector3() };
    this.entries.set(peer.id, e);
    return e;
  }

  pick(focus) {
    const list = [];
    for (const peer of this.net.peers.values()) {
      const s = peer.state;
      if (!s) continue;
      const d = Math.hypot(s.x - focus.x, s.y - focus.y, s.z - focus.z);
      if (d < RANGE) list.push({ peer, d });
    }
    list.sort((a, b) => a.d - b.d);
    this.picked = list.slice(0, MAX_RENDERED).map((p) => p.peer.id);
  }

  update(dt, camera, focus, showTags, self) {
    const now = performance.now();
    const spoke = new Set();
    if (now - this.pickAt > 300) {
      this.pickAt = now;
      this.pick(focus);
    }
    const shown = new Set(this.picked);
    for (const [id, e] of this.entries) {
      if (shown.has(id) && id !== this.hidden && this.net.peers.has(id)) continue;
      e.avatar.root.visible = false;
      if (e.bike) e.bike.visible = false;
      e.beam.show(false);
      e.tag.style.display = 'none';
      if (!this.net.peers.has(id)) this.remove(id);
    }
    const W = innerWidth, H = innerHeight;
    for (const id of this.picked) {
      const peer = this.net.peers.get(id);
      if (!peer?.state || id === this.hidden) continue;
      const s = peer.state;
      const e = this.entry(peer);
      const riding = s.mode === 'ride', study = s.mode === 'study', seat = s.mode === 'drive' ? this.seatOf?.(s.drive) : s.drive ? this.cabinOf?.(s.drive) ?? null : null;
      const turn = Math.atan2(Math.sin(s.heading - e.heading), Math.cos(s.heading - e.heading));
      e.heading = s.heading;
      if (riding && !e.bike) {
        e.bike = makeBike();
        e.bike.rotation.order = 'YXZ';
        this.scene.add(e.bike);
      }
      if (riding !== e.riding || s.snapped) {
        e.riding = riding;
        e.lean = 0;
        if (riding) {
          e.bike.add(e.avatar.root);
          e.avatar.root.position.set(0, 0.11, -0.2);
          e.avatar.root.rotation.set(0, 0, 0);
        } else {
          this.scene.add(e.avatar.root);
        }
      }
      e.fade = Math.max(0, Math.min(1, (e.fade ?? 1) + (this.veil ? -dt : dt) / VEIL_TIME));
      e.avatar.fade(e.fade);
      e.avatar.root.visible = true;
      kitIndoors(e.avatar.material, !!this.indoors?.(s.x, s.y, s.z), dt);
      if (e.bike) e.bike.visible = riding && e.fade > 0;
      if (riding) {
        const target = dt > 0 ? Math.max(-0.32, Math.min(0.32, (-turn / dt) * Math.min(1, s.speed / 8) * 0.17)) : e.lean;
        e.lean += (target - e.lean) * (1 - Math.exp(-6 * dt));
        const bx = Math.sin(s.heading), bz = Math.cos(s.heading);
        const pitch = s.y - heightAt(s.x, s.z) - GROUND < 0.3 ? -Math.atan((heightAt(s.x + bx, s.z + bz) - heightAt(s.x - bx, s.z - bz)) / 2) : 0;
        e.bike.position.set(s.x, s.y, s.z);
        e.bike.rotation.set(pitch, s.heading, e.lean - BIKE.footLean * e.avatar.footDown);
        for (const w of e.bike.userData.wheels) w.rotation.x += (peer.away ? 0 : s.speed) * dt / 0.34;
      } else {
        e.avatar.root.position.set(s.x, s.y, s.z);
        if (seat?.tilt) e.avatar.root.rotation.set(Number(s.drive[3]) || 0, s.heading, Number(s.drive[4]) || 0, 'YXZ');
        else e.avatar.root.rotation.set(0, s.heading, 0);
      }
      if (e.last && !s.snapped && dt > 0) {
        e.vel.lerp(moved.set(s.x - e.last.x, s.y - e.last.y, s.z - e.last.z).divideScalar(dt), 1 - Math.exp(-10 * dt));
      } else {
        e.vel.set(0, 0, 0);
      }
      e.last = (e.last || new THREE.Vector3()).set(s.x, s.y, s.z);
      if (seat?.lamps) {
        const car = this.carOf?.(id);
        e.beam.car(s.light && !peer.away && e.fade > 0.5, car ? drawnBase(car.drawn) : baseOf(s, seat.at), seat.lamps);
      }
      else e.beam.show(s.light && !peer.away && s.mode !== 'drive' && e.fade > 0.5, s.x, s.y, s.z, s.heading, s.mode === 'swim');
      const ease = 1 - Math.exp(-12 * dt);
      const body = peerPose(s.mode, s.pose);
      e.crouch = (e.crouch || 0) + ((body.crouch ? 1 : 0) - (e.crouch || 0)) * ease;
      e.slide = (e.slide || 0) + ((body.slide ? 1 : 0) - (e.slide || 0)) * ease;
      e.avatar.studyProp(study ? (s.pose & 1 ? 'book' : 'laptop') : null, study && s.pose & 2 ? this.deskOf?.(s) ?? DESK : null);
      const fx = e.avatar.remote(dt, peer.away ? 0 : s.act);
      const tilt = unpackTumble(peer.away ? 0 : s.tilt || 0), T = (e.tumble ||= { pitch: 0, roll: 0, tuck: 0, dive: 0, spread: 0 }), spin = 1 - Math.exp(-14 * dt), blend = 1 - Math.exp(-8 * dt);
      T.pitch += wrap(tilt.pitch - T.pitch) * spin;
      T.roll += wrap(tilt.roll - T.roll) * spin;
      for (const k of ['tuck', 'dive', 'spread']) T[k] += (tilt[k] - T[k]) * blend;
      const away = !!peer.away, speed = away ? 0 : s.speed;
      e.avatar.animate(dt, away && !study && !SEATED.has(s.mode) ? 'idle' : s.mode === 'drive' ? seat?.pose ?? 'sit' : fx.climb ? 'climb' : s.mode === 'sit' && s.pose === FLOOR_BYTE ? 'floorSit' : s.mode, s.pose === 2 ? 0 : speed, { ...fx, bench: s.mode === 'sit' && s.pose === 1 && !seat?.craft, craft: seat?.craft, tumble: T, vy: e.vel.y, vel: e.vel, bike: riding ? e.bike : null, lean: e.lean, crouch: e.crouch, slide: e.slide, wall: body.wall, wallUp: s.mode === 'wallrun' ? Math.max(-1, Math.min(1, e.vel.y / Math.max(1, s.speed))) : 0, stance: away ? null : body.stance, doze: away, dive: DIVE_OPEN && s.mode === 'swim' ? diveWeight(s.y) : 0, floor: seat?.floor, lean: seat?.lean, still: (riding || !!seat?.foot) && Math.abs(speed) < 0.2 });
      const d = Math.hypot(s.x - focus.x, s.y - focus.y, s.z - focus.z);
      const shadow = d < SHADOW_RANGE;
      if (shadow !== e.shadow) {
        e.shadow = shadow;
        e.avatar.body.traverse((o) => { if (o.isMesh) o.castShadow = shadow; });
        e.bike?.traverse((o) => { if (o.isMesh) o.castShadow = shadow; });
      }
      proj.set(s.x, s.y + (riding ? 2.55 : 2.2), s.z).project(camera);
      if (!showTags || e.fade <= 0 || d > TAG_RANGE || proj.z > 1 || Math.abs(proj.x) > 1.1 || Math.abs(proj.y) > 1.1) {
        e.tag.style.display = 'none';
        continue;
      }
      const text = peer.away ? peer.name + ' (away)' : peer.name;
      if (e.nameEl.textContent !== text) e.nameEl.textContent = text;
      const chip = leadChip(peer.level | 0, account.roles.get(peer.code)), on = !!chip && levelOnLabel(e.lvOn, d);
      if (on !== e.lvOn || (on && chip.text !== e.lv)) {
        e.lvOn = on;
        e.lvEl.hidden = !on;
        if (on) {
          e.lv = chip.text;
          e.lvEl.textContent = chip.text;
          e.lvEl.classList.toggle('staff', chip.staff);
        }
      }
      const ct = isContributor(peer.code) && levelOnLabel(e.ctOn, d);
      if (ct !== e.ctOn) e.ctEl.hidden = !(e.ctOn = ct);
      const friend = this.isFriend(peer.code);
      if (e.tag.classList.contains('friend') !== friend) e.tag.classList.toggle('friend', friend);
      e.tag.style.display = 'block';
      e.tag.style.transform = 'translate3d(' + ((proj.x + 1) / 2 * W).toFixed(1) + 'px,' + ((1 - proj.y) / 2 * H).toFixed(1) + 'px,0) translate(-50%,-100%)';
      e.tag.style.opacity = String(Math.max(0.35, 1 - d / TAG_RANGE));
      const b = this.said.get(id);
      if (b) {
        place(b.el, (proj.x + 1) / 2 * W, (1 - proj.y) / 2 * H, 30);
        spoke.add(id);
      }
    }
    const mine = this.said.get('self');
    if (mine && self && showTags) {
      proj.set(this.drawn.x, this.drawn.y + (self.riding ? 2.5 : 2.4), this.drawn.z);
      if (camera.position.distanceTo(proj) > 1.6 && proj.project(camera).z < 1 && Math.abs(proj.x) < 1.1 && Math.abs(proj.y) < 1.1) {
        place(mine.el, (proj.x + 1) / 2 * W, (1 - proj.y) / 2 * H, 6);
        spoke.add('self');
      }
    }
    for (const [id, b] of this.said) {
      if (now > b.until) {
        b.el.remove();
        this.said.delete(id);
      } else if (!spoke.has(id)) {
        b.el.style.display = 'none';
      }
    }
  }

  stats() {
    let meshes = 0, triangles = 0;
    for (const e of this.entries.values()) {
      for (const root of [e.riding ? e.bike : e.avatar.root]) {
        if (!root?.visible) continue;
        root.traverse((o) => {
          if (!o.isMesh || !o.visible) return;
          meshes++;
          const g = o.geometry;
          triangles += (g.index ? g.index.count : g.attributes.position.count) / 3;
        });
      }
    }
    return { rendered: this.picked.length, meshes, triangles };
  }
}
