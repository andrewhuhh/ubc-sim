import * as THREE from 'three';
import { bindings as K } from '../core/bindings.js';
import { TOUCH } from '../core/quality.js';
import { pushEsc, popEsc } from '../core/escape.js';

const TIME = 0.45, TAP = 0.18;
const FADE_AT = 0.6;
/** How long the holding arm takes to let go when a preview pose takes the body (ctx.posing), and to come back (s). */
const LET_GO = 0.25;
const BACK = 0.7, RIGHT = 0.55, EYE_Y = 2.1;

function makeProps() {
  const book = new THREE.Group();
  const cover = new THREE.MeshStandardMaterial({ color: '#1c2f52', roughness: 0.75 });
  const pages = new THREE.MeshStandardMaterial({ color: '#efe6d2', roughness: 0.9 });
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.032, 0.302), new THREE.MeshStandardMaterial({ color: '#f2a900', roughness: 0.6 }));
  band.position.x = 0.075;
  book.add(new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.03, 0.3), [pages, cover, cover, cover, pages, pages]), band);
  const phone = new THREE.Group();
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.067, 0.145).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#0e1622', emissive: '#28466e', emissiveIntensity: 0.6, roughness: 0.15 }));
  glass.position.y = 0.0052;
  phone.add(new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.01, 0.155), new THREE.MeshStandardMaterial({ color: '#1d1d22', roughness: 0.35, metalness: 0.4 })), glass);
  const bag = makeBag();
  for (const g of [book, phone, bag]) g.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  return { book, phone, bag };
}

const BAG = { w: 0.44, d: 0.3, h: 0.24, fill: -0.075 };

function makeBag() {
  const bag = new THREE.Group();
  const mat = (color, roughness = 0.9) => new THREE.MeshStandardMaterial({ color, roughness });
  const canvas = mat('#3d4654'), lining = mat('#2a303b'), trim = mat('#262b33'), pocket = mat('#56627a'), ice = mat('#dcecf4', 0.35), cooler = mat('#8fb8cc', 0.6), floor = mat('#4a5262');
  const add = (m, w, h, d, x, y, z, rx = 0) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    o.position.set(x, y, z);
    o.rotation.x = rx;
    bag.add(o);
    return o;
  };
  const { w, d, h, fill } = BAG, t = 0.014;
  add(canvas, w, t, d, 0, -h, 0);
  add(canvas, w, h, t, 0, -h / 2, d / 2);
  add(canvas, w, h, t, 0, -h / 2, -d / 2);
  add(canvas, t, h, d, w / 2, -h / 2, 0);
  add(canvas, t, h, d, -w / 2, -h / 2, 0);
  add(trim, w + 0.01, 0.018, 0.022, 0, 0, d / 2);
  add(trim, w + 0.01, 0.018, 0.022, 0, 0, -d / 2);
  add(trim, 0.022, 0.018, d, w / 2, 0, 0);
  add(trim, 0.022, 0.018, d, -w / 2, 0, 0);
  add(floor, w - t, 0.01, d - t, 0, fill - 0.006, 0);
  add(lining, w - t, h + fill, 0.004, 0, (fill - h) / 2 + 0.001, d / 2 - t);
  add(cooler, 0.15, 0.03, d - 0.04, -w / 2 + 0.09, fill - 0.004, 0);
  for (let i = 0; i < 14; i++) add(ice, 0.022, 0.016, 0.022, -w / 2 + 0.03 + (i % 3) * 0.05 + (i % 2) * 0.01, fill + 0.014, -d / 2 + 0.035 + Math.floor(i / 3) * 0.05).rotation.y = i * 0.7;
  add(cooler, 0.008, 0.05, d - 0.04, -w / 2 + 0.165, fill + 0.01, 0);
  add(pocket, w - 0.22, 0.05, 0.05, 0.08, fill + 0.012, d / 2 - 0.04);
  const flap = add(canvas, w, 0.012, 0.2, 0, 0.02, -d / 2 - 0.09, 0.5);
  for (const sx of [-1, 1]) {
    add(trim, 0.035, 0.016, 0.2, sx * 0.1, 0.03, -d / 2 - 0.09, 0.5);
    add(trim, 0.035, 0.012, 0.24, sx * 0.1, -0.05, -d / 2 - 0.02, 1.4);
  }
  add(pocket, w - 0.12, h * 0.55, 0.05, 0, -h * 0.6, d / 2 + 0.03);
  flap.name = 'flap';
  return bag;
}

export class Held {
  constructor(ctx) {
    this.ctx = ctx;
    this.objs = new Map();
    this.goal = null;
    this.cur = null;
    this.flat = false;
    this.still = false;
    this.t = 0;
    this.stowed = false;
    this.tapT = TAP;
    /** How far a preview pose has taken the arms from the held object (0 holding, 1 let go), and the weight the avatar holds it with. */
    this.clear = 0;
    this.grip = 0;
    this.props = makeProps();
    this.out = { eye: new THREE.Vector3(), at: new THREE.Vector3(), k: 0 };
    this.esc = () => { if (!this.objs.get(this.goal)?.onEsc?.()) this.close(); };
  }

  register(obj) {
    this.objs.set(obj.id, obj);
    obj.root.hidden = true;
    obj.root.classList.add('held-obj');
    if (obj.taps) obj.root.addEventListener('pointerdown', () => this.tap());
  }

  get active() {
    return this.goal;
  }

  get k() {
    return this.t;
  }

  get free() {
    return !!this.objs.get(this.goal)?.free;
  }

  get focus() {
    if (!this.cur || this.flat || this.still || this.t <= 0 || this.objs.get(this.cur).free) return null;
    const { avatar } = this.ctx, o = this.out, view = this.objs.get(this.cur).view;
    avatar.body.localToWorld(view ? o.eye.copy(view) : o.eye.set(-RIGHT, EYE_Y, -BACK));
    avatar.body.localToWorld(o.at.copy(this.objs.get(this.cur).at || avatar.carryAt));
    o.k = this.t;
    return o;
  }

  /** Opens object id in hand; { still: true } keeps the camera where it is (the UI opens over the current view). */
  open(id, { still = false } = {}) {
    const obj = this.objs.get(id);
    if (!obj || this.ctx.blocked(obj)) return false;
    if (this.goal === id) return true;
    this.still = still;
    if (this.goal) return this.swap(id);
    const P = this.ctx.player;
    this.flat = TOUCH || !!(P.driving || P.riding || P.swimming);
    this.goal = id;
    this.show(obj, true);
    this.ctx.release(obj);
    return true;
  }

  close() {
    if (!this.goal) return;
    this.show(this.objs.get(this.goal), false);
    this.goal = null;
    this.ctx.lock();
  }

  toggle(id) {
    if (this.goal !== id) return this.open(id);
    this.close();
    return false;
  }

  swap(id) {
    const obj = this.objs.get(id);
    if (!obj || !this.goal || this.goal === id) return this.open(id);
    this.show(this.objs.get(this.goal), false);
    this.goal = id;
    this.show(obj, true);
    this.ctx.release(obj);
    return true;
  }

  tap() {
    if (this.objs.get(this.goal)?.taps) this.tapT = this.tapT < TAP ? Math.min(this.tapT, TAP - this.tapT) : 0;
  }

  setPose(pose) {
    const obj = this.objs.get(this.goal);
    if (obj) obj.pose = pose;
  }

  show(obj, on) {
    obj.root.hidden = !on;
    obj.root.classList.remove('held-in');
    document.body.classList.toggle(obj.free ? 'phone-up' : 'held-open', on);
    if (on) pushEsc(this.esc);
    else popEsc(this.esc);
    if (on) obj.onOpen?.();
    else obj.onClose?.();
  }

  keydown(e) {
    const obj = this.objs.get(this.goal);
    if (!obj) return false;
    if (obj.key && K.is(e, obj.key)) {
      if (!e.repeat) this.close();
      return true;
    }
    const used = !!obj.onKey?.(e);
    if (!e.repeat && (used || !obj.free)) this.tap();
    return used;
  }

  update(dt) {
    const { avatar } = this.ctx;
    this.tapT += dt;
    if (this.goal && this.ctx.blocked(this.objs.get(this.goal))) this.close();
    if (this.cur !== this.goal) {
      this.t = this.flat ? 0 : Math.max(0, this.t - dt / TIME);
      if (this.t <= 0) this.cur = this.goal;
    } else if (this.cur) this.t = this.flat ? 1 : Math.min(1, this.t + dt / TIME);
    const stow = !!(this.goal || this.cur);
    if (stow !== this.stowed) this.ctx.stow?.(this.stowed = stow);
    const obj = this.objs.get(this.cur);
    avatar.wearPack?.(!(obj?.prop === 'bag' && this.t > 0.2));
    if (!obj) return Object.values(this.props).includes(avatar.prop) && avatar.detachFromHands();
    if (!this.goal && avatar.prop && avatar.prop !== this.props[obj.prop]) return avatar.wearPack?.(true);
    this.clear = Math.max(0, Math.min(1, this.clear + (this.ctx.posing?.() ? dt : -dt) / LET_GO));
    this.grip = this.flat ? 0 : this.t * (1 - this.clear);
    avatar.attachToHands(this.props[obj.prop], obj.pose, this.grip, obj.taps ? Math.sin(Math.PI * Math.min(1, this.tapT / TAP)) : undefined);
    if (this.cur === this.goal) obj.root.classList.toggle('held-in', this.t > FADE_AT);
  }
}
