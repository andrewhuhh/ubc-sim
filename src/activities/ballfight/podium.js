import * as THREE from 'three';
import { Avatar } from '../../player/avatar.js';
import { ZONES, ROUND } from './fightdata.js';
import { liveCanvas } from '../../render/canvasart.js';

// The round's podium: when a round ends with a winner, a 1-2-3 podium stands at the zone's spot (fightzones.js
// `podium`: [x, y, z, facing]) in the season's skin (snow blocks, leaf piles, crates, crates with petals), the top 3
// stand on it as stand-ins wearing their looks (the winner cheering with both arms, 2nd and 3rd pumping a fist), and
// everyone in the zone watches a low three-quarter shot push in over the results under letterbox bars, with each
// name and KOs over their head, your own pay beside your name and the next round's countdown in the lower bar. Then
// first person comes back and the podium goes. Nothing compiles: one standard material per skin and the numbers'
// material are warmed in the loader (`materials`), and the stand-ins share the avatars' programs.

/** Steps: width and depth, heights of 1st, 2nd and 3rd, and their x along the podium (2nd on the left as you face it). */
const STEP = { w: 1.5, d: 1.5, h: [1.0, 0.66, 0.38], x: [0, -1.56, 1.56], turn: [0, 0.25, -0.25] };
/**
 * The shot: `off` radians round from the front, pushing in from `far` to `near` m with an ease over the results,
 * the eye `eye` m up, looking at `look` m over the podium's foot (rising by `rise`), at `fov` degrees. Labels sit `head` m
 * over each stand-in's feet. A cheer repeats every `cheer` s.
 */
export const PODIUM = { off: 0.52, far: 8.2, near: 5.6, eye: 0.7, look: 1.7, rise: 0.1, fov: 50, head: 2.15, cheer: [1.7, 1.25, 1.4] };

/** Each fight skin's podium: how it's built, its texture colours and the numbers' ink. */
const LOOKS = {
  snow: { kind: 'snow', base: '#eef4fb', spots: ['#ffffff', '#cfdced', '#dde8f5'], ink: 'rgba(120,150,190,0.85)', rough: 0.9, bevel: 0.12 },
  leaf: { kind: 'leaf', base: '#a4531f', spots: ['#d07a2a', '#8a3c16', '#e0a040', '#6b4a22', '#c2452a'], ink: 'rgba(255,232,190,0.9)', rough: 1 },
  balloon: { kind: 'crate', base: '#b98a55', spots: ['#c99a62', '#b08050', '#d0a870'], ink: 'rgba(60,35,15,0.85)', rough: 0.85 },
  petal: { kind: 'crate', base: '#b98a55', spots: ['#c99a62', '#b08050', '#d0a870'], petals: ['#f6b8cf', '#ffe0ec'], ink: 'rgba(60,35,15,0.85)', rough: 0.85 },
};

const STILL = { vel: new THREE.Vector3(), vy: 0 };
const ease = (t) => t * t * (3 - 2 * t);

function canvas(n) {
  const c = document.createElement('canvas');
  c.width = c.height = n;
  return c;
}

/** A skin's surface: packed snow, a heap of leaves, or crate planks (with fallen petals in spring). Seeded, so every client draws the same. */
function surface(k, n = 256) {
  const c = canvas(n), g = c.getContext('2d');
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  g.fillStyle = k.base;
  g.fillRect(0, 0, n, n);
  if (k.kind === 'crate') {
    for (let i = 0; i < 6; i++) {
      g.fillStyle = k.spots[i % k.spots.length];
      g.fillRect(0, (i * n) / 6 + 2, n, n / 6 - 4);
    }
    g.fillStyle = '#5a3a1e';
    for (let i = 0; i <= 6; i++) g.fillRect(0, (i * n) / 6 - 2, n, 4);
    g.fillRect(0, 0, 14, n);
    g.fillRect(n - 14, 0, 14, n);
    if (k.petals) for (let i = 0; i < 160; i++) {
      g.fillStyle = k.petals[i % 2];
      g.beginPath();
      g.ellipse(rnd() * n, rnd() * n, 3.5, 2.2, rnd() * 6, 0, 7);
      g.fill();
    }
  } else for (let i = 0; i < (k.kind === 'leaf' ? 900 : 500); i++) {
    g.fillStyle = k.spots[i % k.spots.length];
    const x = rnd() * n, y = rnd() * n;
    if (k.kind === 'leaf') {
      g.save();
      g.translate(x, y);
      g.rotate(rnd() * 6);
      g.beginPath();
      g.ellipse(0, 0, 7, 3.5, 0, 0, 7);
      g.fill();
      g.restore();
    } else {
      g.globalAlpha = 0.35;
      g.beginPath();
      g.arc(x, y, 2 + rnd() * 6, 0, 7);
      g.fill();
      g.globalAlpha = 1;
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A block with rounded top edges (packed snow). */
function rounded(w, h, d, r) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(w / 2, 0);
  s.lineTo(w / 2, h - r);
  s.quadraticCurveTo(w / 2, h, w / 2 - r, h);
  s.lineTo(-w / 2 + r, h);
  s.quadraticCurveTo(-w / 2, h, -w / 2, h - r);
  s.lineTo(-w / 2, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * r, bevelEnabled: true, bevelThickness: r, bevelSize: r * 0.6, bevelSegments: 3, curveSegments: 4 });
  return g.translate(0, 0, -(d - 2 * r) / 2);
}

/** One step of skin k, `i` its place - 1. */
function step(k, i) {
  const h = STEP.h[i];
  if (k.kind === 'crate') return new THREE.BoxGeometry(STEP.w, h, STEP.d).translate(0, h / 2, 0);
  const geo = k.kind === 'leaf' ? new THREE.BoxGeometry(STEP.w, h, STEP.d, 10, 4, 10).translate(0, h / 2, 0) : rounded(STEP.w, h, STEP.d, k.bevel);
  const p = geo.attributes.position;
  for (let v = 0; v < p.count; v++) {
    const y = p.getY(v);
    if (k.kind === 'leaf') {
      const sq = 1 - 0.12 * (y / h) ** 2;
      p.setX(v, p.getX(v) * sq);
      p.setZ(v, p.getZ(v) * sq);
    }
    if (y > h * 0.7) p.setY(v, y + Math.sin(p.getX(v) * 7 + i) * Math.cos(p.getZ(v) * 5) * (k.kind === 'leaf' ? 0.08 : 0.03));
  }
  geo.computeVertexNormals();
  return geo;
}

export class Podium {
  /** ctx: { scene, camera, avatar (yours), look(id) (a fighter's look, or null), settings ({ fov }), selfId() }. */
  constructor(ctx) {
    this.ctx = ctx;
    this.active = false;
    this.t = 0;
    this.dur = ROUND.results;
    this.root = new THREE.Group();
    this.root.visible = false;
    this.mats = {};
    this.builds = {};
    this.digits = canvas(128);
    this.digits.width = 384;
    this.numTex = liveCanvas(new THREE.CanvasTexture(this.digits));
    this.numTex.colorSpace = THREE.SRGBColorSpace;
    this.numMat = new THREE.MeshBasicMaterial({ map: this.numTex, transparent: true, depthWrite: false });
    for (const [id, k] of Object.entries(LOOKS)) this.mats[id] = new THREE.MeshStandardMaterial({ map: surface(k), roughness: k.rough });
    for (const m of [...Object.values(this.mats), this.numMat]) m.userData.plain = true;
    this.people = [0, 1, 2].map(() => {
      const a = new Avatar({});
      a.root.visible = false;
      this.root.add(a.root);
      return { a, id: null, cheer: 0 };
    });
    ctx.scene.add(this.root);
    this.eye = new THREE.Vector3();
    this.at = new THREE.Vector3();
    this.buildHud();
  }

  /** Warmed in the loader with the fight's other materials. */
  get materials() {
    return [...Object.values(this.mats), this.numMat];
  }

  buildHud() {
    const el = document.createElement('div');
    el.id = 'bf-podium';
    el.hidden = true;
    el.innerHTML = '<i class="bar top"></i><i class="bar low"><b></b></i>';
    this.labels = [0, 1, 2].map(() => {
      const l = document.createElement('div');
      l.className = 'bf-pod-tag';
      l.innerHTML = '<span></span><b></b><em></em>';
      el.appendChild(l);
      return l;
    });
    document.body.appendChild(el);
    this.el = el;
    this.next = el.querySelector('.low b');
  }

  /** The numbers on the steps' fronts, in the skin's ink, drawn once the display font is in. */
  ink(k) {
    if (this.inked === k.ink) return;
    this.inked = k.ink;
    const g = this.digits.getContext('2d');
    g.clearRect(0, 0, 384, 128);
    g.fillStyle = k.ink;
    g.font = '800 92px "Barlow Condensed", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let i = 0; i < 3; i++) g.fillText(String(i + 1), 64 + i * 128, 70);
    this.numTex.needsUpdate = true;
  }

  /** Skin `id`'s podium, built on first use. */
  build(id) {
    if (this.builds[id]) return this.builds[id];
    const k = LOOKS[id], grp = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(step(k, i), this.mats[id]);
      m.position.x = STEP.x[i];
      m.castShadow = m.receiveShadow = true;
      const plane = new THREE.PlaneGeometry(0.62, 0.62), uv = plane.attributes.uv;
      for (let v = 0; v < uv.count; v++) uv.setX(v, (uv.getX(v) + i) / 3);
      const label = new THREE.Mesh(plane, this.numMat);
      label.position.set(STEP.x[i], Math.min(STEP.h[i] * 0.55, STEP.h[i] - 0.22), STEP.d / 2 + 0.02 + (k.bevel ?? 0) * 0.4);
      grp.add(m, label);
    }
    grp.visible = false;
    this.root.add(grp);
    return (this.builds[id] = grp);
  }

  /**
   * Starts the results at zone `zone` in skin `skin` (fightdata.js SKINS id): `top` the placed fighters in order ([{ id, name, kos }]),
   * `next` whether a next round follows, `left` the ms the results run. False when there's nobody to stand on it.
   */
  show(zone, skin, top, next, left) {
    const z = ZONES[zone];
    if (!z?.podium || !top.length) return false;
    const [x, y, sz, yaw] = z.podium;
    const k = LOOKS[skin] || LOOKS.snow;
    this.ink(k);
    for (const [id, g] of Object.entries(this.builds)) g.visible = id === skin;
    this.build(skin in LOOKS ? skin : 'snow').visible = true;
    this.root.position.set(x, y, sz);
    this.root.rotation.set(0, yaw, 0);
    this.root.visible = true;
    this.root.updateMatrixWorld(true);
    const self = this.ctx.selfId();
    this.people.forEach((p, i) => {
      const f = top[i];
      p.id = f?.id ?? null;
      p.a.root.visible = !!f;
      this.labels[i].hidden = !f;
      if (!f) return;
      p.a.setLook(this.ctx.look(f.id) || {});
      if (p.a.tag) p.a.tag.visible = false;
      p.a.root.position.set(STEP.x[i], STEP.h[i] + (k.kind === 'crate' ? 0 : 0.02), 0);
      p.a.root.rotation.set(0, STEP.turn[i], 0);
      p.cheer = 0.2 * i;
      const l = this.labels[i];
      l.querySelector('span').textContent = f.id === self ? 'You' : f.name;
      l.querySelector('b').textContent = f.kos;
      l.querySelector('em').textContent = '';
      l.classList.toggle('you', f.id === self);
      l.classList.toggle('win', i === 0);
    });
    this.mine = top.slice(0, 3).some((f) => f.id === self);
    if (this.mine) this.ctx.avatar.root.visible = false;
    this.yaw = yaw;
    this.base = new THREE.Vector3(x, y, sz);
    this.dur = Math.max(1, left / 1000);
    this.t = 0;
    this.nextOn = next;
    this.next.textContent = '';
    this.el.hidden = false;
    document.body.classList.add('podium');
    this.active = true;
    this.step(0);
    return true;
  }

  /** Your pay for the round, by your name. */
  paid(cents) {
    const i = this.people.findIndex((p) => p.id && p.id === this.ctx.selfId());
    if (i < 0 || !this.active) return;
    this.labels[i].querySelector('em').textContent = '+$' + (cents / 100).toFixed(cents % 100 ? 2 : 0);
  }

  hide() {
    if (!this.root.visible && !this.active) return;
    this.active = false;
    this.root.visible = false;
    for (const p of this.people) p.id = null;
    if (this.mine) this.ctx.avatar.root.visible = true;
    this.mine = false;
    this.el.hidden = true;
    document.body.classList.remove('podium');
  }

  update(dt) {
    if (!this.active) return;
    this.t += dt;
    if (this.t >= this.dur) return this.hide();
    this.step(dt);
  }

  step(dt) {
    const u = ease(Math.min(1, this.t / this.dur));
    const a = this.yaw + PODIUM.off, d = PODIUM.far + (PODIUM.near - PODIUM.far) * u;
    this.eye.set(this.base.x + Math.sin(a) * d, this.base.y + PODIUM.eye, this.base.z + Math.cos(a) * d);
    this.at.set(this.base.x, this.base.y + PODIUM.look + PODIUM.rise * u, this.base.z);
    this.people.forEach((p, i) => {
      if (!p.id) return;
      p.cheer -= dt;
      if (p.cheer <= 0) {
        p.cheer = PODIUM.cheer[i];
        if (i === 0) p.a.emote('cheer');
        else p.a.cheer();
      }
      p.a.animate(dt, 'ground', 0, STILL);
    });
    const left = Math.max(0, Math.ceil(this.dur - this.t));
    const text = this.nextOn ? 'Next round in ' + left : '';
    if (this.next.textContent !== text) this.next.textContent = text;
  }

  /** Points the camera for this frame (the camera rig hands over while active) and places the labels over the heads. */
  aim(camera) {
    camera.position.copy(this.eye);
    if (Math.abs(camera.fov - PODIUM.fov) > 0.001) {
      camera.fov = PODIUM.fov;
      camera.updateProjectionMatrix();
    }
    camera.up.set(0, 1, 0);
    camera.lookAt(this.at);
    camera.updateMatrixWorld();
    const W = innerWidth, H = innerHeight, v = (this.v ||= new THREE.Vector3());
    this.people.forEach((p, i) => {
      if (!p.id) return;
      v.set(STEP.x[i], STEP.h[i] + PODIUM.head, 0).applyMatrix4(this.root.matrixWorld).project(camera);
      this.labels[i].style.transform = 'translate(' + (((v.x + 1) / 2) * W).toFixed(1) + 'px,' + (((1 - v.y) / 2) * H).toFixed(1) + 'px) translate(-50%,-100%)';
    });
  }
}
