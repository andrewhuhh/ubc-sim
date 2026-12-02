import * as THREE from 'three';
import { bindings as K } from '../core/bindings.js';
import { TOUCH } from '../core/quality.js';

const TIME = 0.45;
const FADE_AT = 0.6;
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
  for (const g of [book, phone]) g.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  return { book, phone };
}

export class Held {
  constructor(ctx) {
    this.ctx = ctx;
    this.objs = new Map();
    this.goal = null;
    this.cur = null;
    this.flat = false;
    this.t = 0;
    this.stowed = false;
    this.props = makeProps();
    this.out = { eye: new THREE.Vector3(), at: new THREE.Vector3(), k: 0 };
  }

  register(obj) {
    this.objs.set(obj.id, obj);
    obj.root.hidden = true;
    obj.root.classList.add('held-obj');
  }

  get active() {
    return this.goal;
  }

  get k() {
    return this.t;
  }

  get focus() {
    if (!this.cur || this.flat || this.t <= 0) return null;
    const { avatar } = this.ctx, o = this.out;
    avatar.body.localToWorld(o.eye.set(-RIGHT, EYE_Y, -BACK));
    avatar.body.localToWorld(o.at.copy(avatar.carryAt));
    o.k = this.t;
    return o;
  }

  open(id) {
    const obj = this.objs.get(id);
    if (!obj || this.ctx.blocked(obj)) return false;
    if (this.goal === id) return true;
    if (this.goal) return this.swap(id);
    const P = this.ctx.player;
    this.flat = TOUCH || !!(P.driving || P.riding || P.swimming);
    this.goal = id;
    this.show(obj, true);
    this.ctx.release();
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
    return true;
  }

  setPose(pose) {
    const obj = this.objs.get(this.goal);
    if (obj) obj.pose = pose;
  }

  show(obj, on) {
    obj.root.hidden = !on;
    obj.root.classList.remove('held-in');
    document.body.classList.toggle('held-open', on);
    if (on) obj.onOpen?.();
    else obj.onClose?.();
  }

  keydown(e) {
    const obj = this.objs.get(this.goal);
    if (!obj) return false;
    if (e.code === 'Escape' || (obj.key && K.is(e, obj.key))) {
      if (!e.repeat) this.close();
      return true;
    }
    return !!obj.onKey?.(e);
  }

  update(dt) {
    const { avatar } = this.ctx;
    if (this.goal && this.ctx.blocked(this.objs.get(this.goal))) this.close();
    if (this.cur !== this.goal) {
      this.t = this.flat ? 0 : Math.max(0, this.t - dt / TIME);
      if (this.t <= 0) this.cur = this.goal;
    } else if (this.cur) this.t = this.flat ? 1 : Math.min(1, this.t + dt / TIME);
    const stow = !!(this.goal || this.cur);
    if (stow !== this.stowed) this.ctx.stow?.(this.stowed = stow);
    const obj = this.objs.get(this.cur);
    if (!obj) return Object.values(this.props).includes(avatar.prop) && avatar.detachFromHands();
    avatar.attachToHands(this.props[obj.prop], obj.pose, this.flat ? 0 : this.t);
    if (this.cur === this.goal) obj.root.classList.toggle('held-in', this.t > FADE_AT);
  }
}
