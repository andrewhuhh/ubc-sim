// Pings and waypoints, one system (docs/ARCHITECTURE.md, Pings and waypoints). A ping marks a world point for 8 s: out of a
// party only you see it, in one it also goes to the party (server/party.js checks reach and rate). A waypoint is
// personal and saved: a beam in the world, an arrow on screen and a dot on both maps, named after the place it snapped
// to (ui/marks/snap.js), until you reach it, ping its beam or pick it again on the map. Setting one in a party also
// sends a Waypoint ping. The newest waypoint is the tracked one: the quest tracker (ui/tracker.js) shows its name,
// distance and direction. Pings and waypoint arrows are DOM markers; the beams share one geometry and one material.
import * as THREE from 'three';
import { PARTY } from '../../net/protocol.js';
import { TOUCH } from '../../core/quality.js';
import { bindings as K } from '../../core/bindings.js';
import { icon } from '../kit/icons.js';
import { PING, PINGS, WAYPOINT, SNAP } from './markdata.js';
import { hubPin } from '../../interiors/hubdata.js';

const LIFT = 0.4;
const EDGE = 40;
const ARROW_EDGE = 56;
const ARROW_RIGHT = TOUCH ? 96 : ARROW_EDGE;
const OUT_MS = 600;
const FLOOR_MS = 500;
let floor = { at: -Infinity, y: Infinity };

/** On touch, the top of the lowest touch controls (the button pad, the voice button and the stick's base, from their real layout), re-read every FLOOR_MS; elsewhere H. */
function touchFloor(H) {
  if (!TOUCH) return H;
  const now = performance.now();
  if (now - floor.at < FLOOR_MS) return Math.min(H, floor.y);
  let y = Infinity;
  const root = document.getElementById('touch');
  if (root && !root.hidden) {
    for (const b of root.querySelectorAll('.t-pad .t-btn, .t-voice')) {
      const r = b.getBoundingClientRect();
      if (r.width && r.top > H / 2) y = Math.min(y, r.top);
    }
    const stick = root.querySelector('.t-stick');
    if (stick) {
      const r = stick.getBoundingClientRect(), base = parseFloat(getComputedStyle(stick, '::before').height) || 0;
      if (r.top > H / 2) y = Math.min(y, r.top - base / 2);
    }
  }
  floor = { at: now, y };
  return Math.min(H, y);
}
const fmtDist = (d) => (d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km');
const v = new THREE.Vector3();

/** Puts a waypoint arrow (`.pin-arrow`) over view-space point v, or pinned to the screen edge pointing at it, with distance d. */
function pinArrow(el, cam, d, W = innerWidth, H = innerHeight) {
  const ahead = v.z < 0, ndcX = ahead ? (v.x * cam.projectionMatrix.elements[0]) / -v.z : 0, ndcY = ahead ? (v.y * cam.projectionMatrix.elements[5]) / -v.z : 0;
  let x = (ndcX + 1) * W / 2, y = (1 - ndcY) * H / 2, angle = Math.PI / 2;
  const bottom = Math.min(H - ARROW_EDGE, touchFloor(H) - ARROW_EDGE / 2);
  const onScreen = ahead && x > ARROW_EDGE && x < W - ARROW_RIGHT && Math.abs(ndcY) < 0.88 && y < bottom;
  if (!onScreen) {
    const len = Math.hypot(v.x, v.y) || 1, dx = v.x / len || 0, dy = -v.y / len || 1;
    const half = dx > 0 ? W / 2 - ARROW_RIGHT : W / 2 - ARROW_EDGE, halfY = dy > 0 ? bottom - H / 2 : H / 2 - ARROW_EDGE;
    const t = Math.min(half / Math.max(1e-3, Math.abs(dx)), Math.max(0, halfY) / Math.max(1e-3, Math.abs(dy)));
    x = W / 2 + dx * t;
    y = H / 2 + dy * t;
    angle = Math.atan2(dy, dx);
  }
  el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) translate(-50%, -50%)';
  el.firstChild.style.transform = 'rotate(' + angle.toFixed(3) + 'rad)';
  el.lastChild.textContent = fmtDist(d);
}

/** The nearest waypoint beam the ray o + t·d (d a unit vector) enters before `far`, or null. A beam is a
 * vertical cylinder of WAYPOINT.radius from w.y to w.y + WAYPOINT.height; the pick widens with distance by WAYPOINT.cone. */
export function beamHit(o, d, list, far = Infinity) {
  let best = null, bt = far;
  const h2 = d.x * d.x + d.z * d.z;
  for (const w of list) {
    let t, gap;
    if (h2 < 1e-6) {
      gap = Math.hypot(w.x - o.x, w.z - o.z);
      const y = Math.max(w.y, Math.min(w.y + WAYPOINT.height, o.y));
      t = d.y ? (y - o.y) / d.y : 0;
    } else {
      t = ((w.x - o.x) * d.x + (w.z - o.z) * d.z) / h2;
      gap = Math.hypot(o.x + t * d.x - w.x, o.z + t * d.z - w.z);
      const y = o.y + t * d.y;
      if (y < w.y || y > w.y + WAYPOINT.height) continue;
    }
    const r = Math.max(WAYPOINT.radius, WAYPOINT.cone * t);
    if (t < 0 || gap > r) continue;
    const enter = h2 < 1e-6 ? t : t - Math.sqrt(r * r - gap * gap) / Math.sqrt(h2);
    if (enter >= bt) continue;
    bt = enter;
    best = w;
  }
  return best;
}

export class Marks {
  /** ctx: { tracker, scene, camera, player, ground(x, z), physics, sound, toast, party, trace(a, b) => { point } | null, labels,
   * hud, snap(x, z, r) => { x, z, name, building }, load, save(list), can() => bool } */
  constructor(ctx) {
    this.ctx = ctx;
    this.mat = new THREE.MeshBasicMaterial({ color: '#35c4ff', transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide });
    this.geo = new THREE.CylinderGeometry(WAYPOINT.radius, WAYPOINT.radius, WAYPOINT.height, 16, 1, true).translate(0, WAYPOINT.height / 2, 0);
    this.group = new THREE.Group();
    ctx.scene.add(this.group);
    this.layer = document.createElement('div');
    this.layer.id = 'waypoints';
    ctx.hud.appendChild(this.layer);
    this.list = [];
    this.pings = new Map();
    this.bucket = { at: performance.now(), left: PARTY.pings.burst };
    this.a = new THREE.Vector3();
    this.d = new THREE.Vector3();
    this.b = new THREE.Vector3();
    this.tracked = null;
    for (const [x, z, name] of ctx.load || []) this.add(x, z, { name, quiet: true });
    ctx.party.listen('ping', (code, p, k, h) => {
      const pin = h && h !== ctx.zone?.() ? hubPin(h) : null;
      this.show(code, pin ? [pin.x, pin.y - LIFT, pin.z] : p, PINGS[k]?.id || 'go', null);
    });
    ctx.party.listen('change', () => { if (!ctx.party.id) this.clear(true); });
  }

  /** The beam material, compiled with the rest before Play (main.js warmUp). */
  get materials() {
    return [this.mat];
  }

  /** What the crosshair is on: the world point it hits within ping reach and the waypoint beam in front of that, if any. */
  aim() {
    const { camera, trace } = this.ctx;
    camera.getWorldPosition(this.a);
    camera.getWorldDirection(this.d);
    this.b.copy(this.d).multiplyScalar(PARTY.pings.reach - 10).add(this.a);
    const hit = trace(this.a, this.b);
    const far = hit?.point ? this.a.distanceTo(hit.point) : Infinity;
    return { point: hit?.point || null, beam: beamHit(this.a, this.d, this.list, far) };
  }

  /** Spends one ping from the bucket (PARTY.pings burst and rate), in or out of a party. */
  spend() {
    const now = performance.now(), b = this.bucket;
    b.left = Math.min(PARTY.pings.burst, b.left + (now - b.at) / PARTY.pings.ms);
    b.at = now;
    if (b.left < 1) return false;
    b.left -= 1;
    return true;
  }

  /** Pings what the crosshair is on with a kind from PINGS. Go here or Waypoint on a beam clears that waypoint. */
  ping(kind = 'go') {
    if (!this.ctx.can()) return false;
    const { point, beam } = this.aim();
    if (beam && (kind === 'go' || kind === 'waypoint')) {
      this.remove(beam);
      return true;
    }
    if (!point) {
      this.ctx.toast('Too far to ping', 1000);
      return false;
    }
    return this.mark(point.x, point.y, point.z, kind);
  }

  /** Pings a spot picked on the map (the ground under it). */
  pingAt(x, z, kind = 'go') {
    return this.ctx.can() && this.mark(x, this.ctx.ground(x, z), z, kind);
  }

  mark(x, y, z, kind) {
    if (!this.spend()) return false;
    const place = this.ctx.snap(x, z, SNAP.world);
    if (kind === 'waypoint') this.add(x, z, { name: place.name, building: place.building });
    else this.show(this.ctx.party.me, [x, y, z], kind, place.name);
    const { party } = this.ctx;
    if (party.id) party.ping(x, y, z, PINGS.findIndex((p) => p.id === kind));
    return true;
  }

  /** A ping marker: `name` is the place it named (yours) or null; another player's ping shows their name. */
  show(code, p, kind, name) {
    const { party, labels } = this.ctx;
    const mine = code === party.me || !party.id, k = PING[kind] || PING.go;
    const key = mine ? 'me' : code;
    this.pings.get(key)?.el.remove();
    const el = document.createElement('div');
    el.className = 'ping-mark' + (mine ? ' mine' : '');
    if (k.tone) el.dataset.tone = k.tone;
    el.innerHTML = '<i>' + icon(k.icon) + '</i><b></b><span></span>';
    el.children[1].textContent = mine ? (name ? k.short + ' · ' + name : k.name) : (party.name(code) || 'Party') + ' · ' + k.short;
    labels.append(el);
    this.pings.set(key, { el, x: p[0], y: p[1], z: p[2], kind, mine, at: performance.now() });
    this.cue(mine);
  }

  /** Drops the pings: every one, or only the party's (`party`, when you leave it). */
  clear(party = false) {
    for (const [key, m] of this.pings) {
      if (party && m.mine) continue;
      m.el.remove();
      this.pings.delete(key);
    }
  }

  /** Two short rising notes on the effects bus; your own ping is quieter. */
  cue(mine) {
    const { sound } = this.ctx, ac = sound.ctx;
    if (!ac || !sound.sfx) return;
    const t = ac.currentTime;
    for (const [f, at] of [[880, 0], [1320, 0.09]]) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0, t + at);
      g.gain.linearRampToValueAtTime(mine ? 0.06 : 0.14, t + at + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + at + 0.22);
      o.connect(g).connect(sound.sfx);
      o.start(t + at);
      o.stop(t + at + 0.25);
    }
  }

  /** Adds a waypoint (the oldest goes past WAYPOINT.max). `building` makes arriving inside it count. */
  add(x, z, { name = null, building = null, quiet = false } = {}) {
    if (this.list.length >= WAYPOINT.max) this.remove(this.list[0], true);
    const { physics } = this.ctx;
    if (name && !building) {
      const b = physics.buildingAt(x, z) || physics.nearestNamed(x, z, SNAP.door);
      if (b?.name === name) building = b;
    }
    const el = document.createElement('div');
    el.className = 'pin-arrow waypoint';
    el.innerHTML = '<i></i><b></b><span></span>';
    el.children[1].textContent = name || 'Waypoint';
    this.layer.appendChild(el);
    const w = { x, z, y: this.ctx.ground(x, z), name: name || null, building, mesh: new THREE.Mesh(this.geo, this.mat), el };
    w.mesh.position.set(x, w.y, z);
    this.group.add(w.mesh);
    this.list.push(w);
    this.tracked = w;
    this.save(quiet ? '' : name ? 'Waypoint · ' + name : 'Waypoint set');
    return w;
  }

  remove(w, quiet) {
    this.list = this.list.filter((o) => o !== w);
    if (this.tracked === w) this.tracked = this.list.at(-1) || null;
    this.group.remove(w.mesh);
    w.el.remove();
    this.save(quiet ? '' : 'Waypoint removed');
  }

  save(msg) {
    this.ctx.save(this.list.map((w) => {
      const e = [Math.round(w.x * 10) / 10, Math.round(w.z * 10) / 10];
      return w.name ? [...e, w.name] : e;
    }));
    if (msg) this.ctx.toast(msg, 1200);
  }

  /** Tracks a place ({ name, x, z }): the waypoint already there, else a new one. */
  track(p) {
    const w = this.list.find((o) => Math.hypot(o.x - p.x, o.z - p.z) < SNAP.door + 2);
    if (w) {
      this.tracked = w;
      this.ctx.toast('Tracking · ' + (w.name || p.name || 'Waypoint'), 1200);
    } else this.add(p.x, p.z, { name: p.name || null });
  }

  /** Stops tracking: the tracked waypoint goes. */
  untrack() {
    if (this.tracked) this.remove(this.tracked);
  }

  /** A map pick: removes the waypoint within `reach` of (x, z), else adds one where it snaps within `pull` and, in a party, pings it. */
  toggle(x, z, reach, pull = reach) {
    let hit = null, best = reach;
    for (const w of this.list) {
      const d = Math.hypot(w.x - x, w.z - z);
      if (d < best) { best = d; hit = w; }
    }
    if (hit) return this.remove(hit);
    const s = this.ctx.snap(x, z, pull);
    this.add(s.x, s.z, s);
    const { party } = this.ctx;
    if (party.id && this.spend()) party.ping(s.x, this.ctx.ground(s.x, s.z), s.z, PINGS.findIndex((p) => p.id === 'waypoint'));
  }

  markers() {
    return this.list.map((w) => ({ x: w.x, z: w.z }));
  }

  /** Live pings for the maps: { x, z, kind, mine, fade } with fade from 1 down to 0. */
  dots() {
    const now = performance.now(), out = [];
    for (const m of this.pings.values()) out.push({ x: m.x, z: m.z, kind: m.kind, mine: m.mine, fade: Math.max(0, 1 - (now - m.at) / PARTY.pings.fade) });
    return out;
  }

  /** Each frame; `race` is the beam on a race's next checkpoint ({ x, z, base, color }, activities/races/beam.js raceBeam) or null. */
  update(playing, race = null) {
    this.updateWaypoints(playing);
    this.updateRace(playing && race);
    this.updatePings();
  }

  /** The race's next checkpoint gets a waypoint's arrow (over its beam, or at the screen edge pointing to it) and distance, in the race's colour. */
  updateRace(beam) {
    const el = this.raceEl;
    if (!beam) {
      if (el) el.hidden = true;
      return;
    }
    if (!el) {
      this.raceEl = document.createElement('div');
      this.raceEl.className = 'pin-arrow waypoint';
      this.raceEl.innerHTML = '<i></i><b></b><span></span>';
      this.layer.appendChild(this.raceEl);
      return this.updateRace(beam);
    }
    el.hidden = false;
    if (el.dataset.c !== beam.color) el.style.setProperty('--c', (el.dataset.c = beam.color));
    const { camera: cam, player: P } = this.ctx;
    v.set(beam.x, beam.base + 3, beam.z).applyMatrix4(cam.matrixWorldInverse);
    pinArrow(el, cam, Math.hypot(beam.x - P.pos.x, beam.z - P.pos.z));
  }

  updateWaypoints(playing) {
    const { camera: cam, player: P, physics, tracker } = this.ctx, W = innerWidth, H = innerHeight, me = P.pos;
    let view = null;
    const reach = P.driving ? WAYPOINT.reach.car : P.riding ? WAYPOINT.reach.bike : WAYPOINT.reach.foot;
    for (const w of this.list) {
      const d = Math.hypot(w.x - me.x, w.z - me.z);
      if (playing && Math.abs(me.y - w.y) < 12 && (d < reach || (w.building && physics.contains(w.building, me.x, me.z)))) {
        this.remove(w, true);
        this.ctx.sound.chime([784, 1047, 1319]);
        this.ctx.toast('Waypoint reached', 1600);
        continue;
      }
      const el = w.el;
      el.hidden = !playing;
      if (!playing) continue;
      v.set(w.x, w.y + 3, w.z).applyMatrix4(cam.matrixWorldInverse);
      if (w === this.tracked) view = { name: w.name || 'Waypoint', icon: 'target', value: fmtDist(d), dir: Math.atan2(v.x, -v.z), foot: TOUCH || !K.bound('track').length ? '' : K.hint('track') + ' Untrack' };
      pinArrow(el, cam, d, W, H);
    }
    if (view) tracker.show('track', view);
    else tracker.clear('track');
  }

  updatePings() {
    if (!this.pings.size) return;
    const { camera, player } = this.ctx;
    const now = performance.now(), W = innerWidth, H = innerHeight, me = player.pos;
    const sx = camera.projectionMatrix.elements[0], sy = camera.projectionMatrix.elements[5];
    for (const [key, m] of this.pings) {
      const age = now - m.at;
      if (age > PARTY.pings.fade) {
        m.el.remove();
        this.pings.delete(key);
        continue;
      }
      v.set(m.x, m.y + LIFT, m.z).applyMatrix4(camera.matrixWorldInverse);
      const ahead = v.z < -0.1;
      let x = ahead ? ((v.x * sx) / -v.z + 1) * W / 2 : 0, y = ahead ? (1 - (v.y * sy) / -v.z) * H / 2 : 0;
      const right = TOUCH ? ARROW_RIGHT : EDGE;
      const inside = ahead && x > EDGE && x < W - right && y > EDGE && y < H - EDGE;
      if (!inside) {
        const len = Math.hypot(v.x, v.y) || 1, dx = v.x / len, dy = -v.y / len;
        const half = dx > 0 ? W / 2 - right : W / 2 - EDGE;
        const t = Math.min(half / Math.max(1e-3, Math.abs(dx)), (H / 2 - EDGE) / Math.max(1e-3, Math.abs(dy)));
        x = W / 2 + dx * t;
        y = H / 2 + dy * t;
      }
      m.el.classList.toggle('edge', !inside);
      m.el.style.opacity = String(Math.min(1, (PARTY.pings.fade - age) / OUT_MS));
      m.el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) translate(-50%,-100%)';
      m.el.lastChild.textContent = fmtDist(Math.hypot(m.x - me.x, m.y - me.y, m.z - me.z));
    }
  }
}
