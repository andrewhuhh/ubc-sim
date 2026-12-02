// The character stage: a large preview of a look on its own avatar, drawn by the dressing room (render/dressroom.js).
// Drag or swipe turns the character; pose and light presets and the light angle show how pieces, wear and chromatic
// effects read in different light. Used by the Look app and the sewing kit's try-on.
import * as THREE from 'three';
import { Avatar } from '../player/avatar.js';
import { LIGHTS, LightRig, draw } from '../render/dressroom.js';

const POSES = { idle: 'Idle', walk: 'Walk', run: 'Run', sit: 'Sit', hero: 'Hero', wave: 'Wave' };
/** Pose keys laid over the idle animation: fists on hips, feet apart, chin up. */
const HERO = { spX: -0.06, chX: -0.08, hdX: -0.12, hdY: 0.15, thX0: 0.02, thX1: 0.02, thZ0: -0.16, thZ1: 0.16, kn0: 0.04, kn1: 0.04, ft0: -0.06, ft1: -0.06, shX0: 0, shX1: 0, shY0: 0, shY1: 0, shZ0: -0.75, shZ1: 0.75, elX0: 0, elX1: 0, elZ0: 1.6, elZ1: -1.6, haX0: 0, haX1: 0 };
const ICON = {
  day: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  night: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>',
  studio: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 9l7-4 2 4-7 4zM10 11l3 10M7 13l-2 8"/></svg>',
  golden: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M2 18h20M5 14a7 7 0 0 1 14 0M12 3v3M4.2 7.2l1.6 1.6M19.8 7.2l-1.6 1.6"/></svg>',
};

function blob() {
  const cv = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
  const g = cv.getContext('2d'), grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.45)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(cv);
  return new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
}

export class Stage {
  constructor({ tip = null } = {}) {
    this.tip = tip;
    this.pose = 'idle';
    this.light = 'day';
    this.yaw = 0.35;
    this.spin = 0;
    this.on = false;
    this.raf = 0;
    this.last = 0;
    this.key = '';
    this.av = null;
    const el = (this.el = document.createElement('div'));
    el.className = 'stage';
    el.innerHTML = '<canvas class="stage-cv"></canvas><button type="button" class="stage-tag" hidden></button>'
      + '<div class="stage-lights">' + Object.entries(LIGHTS).map(([k, L]) => '<button type="button" data-light="' + k + '" title="' + L.name + '" aria-label="' + L.name + '">' + ICON[k] + '</button>').join('')
      + '<input type="range" class="stage-angle" min="-180" max="180" step="5" value="35" title="Light angle" aria-label="Light angle"></div>'
      + '<div class="stage-poses">' + Object.entries(POSES).map(([k, n]) => '<button type="button" data-pose="' + k + '">' + n + '</button>').join('') + '</div>';
    this.cv = el.querySelector('canvas');
    this.tagEl = el.querySelector('.stage-tag');
    this.scene = new THREE.Scene();
    this.rig = new LightRig();
    this.rig.angle = (35 * Math.PI) / 180;
    this.floor = new THREE.Mesh(new THREE.CircleGeometry(0.85, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ roughness: 0.95 }));
    this.shadow = blob();
    this.shadow.position.y = 0.002;
    this.seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.44, 0.4).translate(0, 0.22, -0.07), new THREE.MeshStandardMaterial({ color: '#6b5a48', roughness: 0.9 }));
    this.scene.add(this.rig.group, this.floor, this.shadow, this.seat);
    this.cam = new THREE.PerspectiveCamera(28, 1, 0.05, 30);
    this.setLight(this.light);
    this.setPose(this.pose);
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b?.dataset.pose) this.setPose(b.dataset.pose);
      if (b?.dataset.light) this.setLight(b.dataset.light);
    });
    el.querySelector('.stage-angle').addEventListener('input', (e) => this.rig.aim((Number(e.target.value) * Math.PI) / 180));
    let drag = null;
    this.cv.addEventListener('pointerdown', (e) => {
      drag = { x: e.clientX, t: performance.now() };
      this.spin = 0;
      this.cv.setPointerCapture(e.pointerId);
    });
    this.cv.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x, now = performance.now();
      this.yaw += dx * 0.012;
      this.spin = (dx * 0.012) / Math.max(0.008, (now - drag.t) / 1000);
      drag.x = e.clientX;
      drag.t = now;
    });
    const up = () => {
      if (drag && performance.now() - drag.t > 80) this.spin = 0;
      drag = null;
    };
    this.cv.addEventListener('pointerup', up);
    this.cv.addEventListener('pointercancel', up);
  }

  setPose(k) {
    this.pose = k;
    for (const b of this.el.querySelectorAll('[data-pose]')) b.classList.toggle('on', b.dataset.pose === k);
    this.seat.visible = k === 'sit';
    if (k === 'wave') this.av?.wave();
  }

  setLight(k) {
    const L = LIGHTS[k];
    this.light = k;
    this.rig.set(L);
    this.floor.material.color.set(L.floor);
    this.el.style.setProperty('--bg0', L.bg[0]);
    this.el.style.setProperty('--bg1', L.bg[1]);
    this.el.classList.toggle('dark', k === 'night');
    for (const b of this.el.querySelectorAll('[data-light]')) b.classList.toggle('on', b.dataset.light === k);
  }

  /** Shows look L on the stage; tag is an optional label over it (a previewed piece's name). */
  setLook(L, tag = '') {
    this.tagEl.hidden = !tag;
    this.tagEl.textContent = tag;
    const key = JSON.stringify(L);
    if (key === this.key) return;
    this.key = key;
    const old = this.av;
    this.av = new Avatar(L);
    this.av.tag.visible = false;
    if (old) {
      this.av.t = old.t;
      this.av.phase = old.phase;
      this.scene.remove(old.root);
      old.mesh.geometry.dispose();
      old.pack?.geometry.dispose();
      old.mesh.material.dispose();
      old.skeleton.dispose();
      old.tag.material.map.dispose();
      old.tag.material.dispose();
    }
    this.scene.add(this.av.root);
    if (this.on) this.render(0);
  }

  mount(parent) {
    if (this.el.parentNode !== parent) parent.append(this.el);
  }

  show(on) {
    if (on === this.on) return;
    this.on = on;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (!on) return;
    this.last = performance.now();
    this.tip?.('stage');
    const loop = (now) => {
      this.raf = requestAnimationFrame(loop);
      this.render(Math.min(0.1, (now - this.last) / 1000));
      this.last = now;
    };
    this.raf = requestAnimationFrame(loop);
  }

  render(dt) {
    const av = this.av, cv = this.cv;
    if (!av || !cv.isConnected) return;
    const w = Math.round(cv.clientWidth * Math.min(2, devicePixelRatio)), h = Math.round(cv.clientHeight * Math.min(2, devicePixelRatio));
    if (!w || !h) return;
    if (cv.width !== w || cv.height !== h) Object.assign(cv, { width: w, height: h });
    const P = this.pose;
    this.yaw += this.spin * dt;
    this.spin *= Math.exp(-3 * dt);
    av.root.rotation.y = this.yaw;
    av.animate(dt, P === 'sit' ? 'sit' : 'idle', P === 'walk' ? 1.4 : P === 'run' ? 5.5 : 0, { vy: 0 });
    if (P === 'wave' && av.waveT > 2.6) av.wave();
    if (P === 'hero') {
      Object.assign(av.p, HERO);
      av.pose();
    }
    const sit = P === 'sit';
    this.cam.aspect = w / h;
    this.cam.fov = 26;
    this.cam.position.set(0, sit ? 1.0 : 1.2, sit ? 5 : 5.8);
    this.cam.lookAt(0, sit ? 0.78 : 0.97, 0);
    this.cam.updateProjectionMatrix();
    draw(cv, this.scene, this.cam, this.rig.L);
  }
}
