// Starter world (?starter=1, docs/STREAMING.md): the parts of the world that build after Play. Each step is a generator
// run from the frame loop, at most STREAM_MS of work a frame. What a step makes waits in its own group, outside the
// scene, until its programs are compiled and linked and its textures uploaded; then it joins the world a few objects a
// frame, at most UPLOAD_BYTES of geometry and textures a frame, so no frame compiles a program or uploads a burst.
import * as THREE from 'three';
import { colliders } from './colliders.js';

export const STARTER = new URLSearchParams(location.search).get('starter') === '1';
export const STREAM_MS = 4;
const UPLOAD_BYTES = 4 << 20;
const DRAWN = (o) => o.isMesh || o.isPoints || o.isLine || o.isSprite;

const bytesOf = (o) => {
  let n = 0;
  const g = o.geometry;
  if (g) {
    for (const a of Object.values(g.attributes)) n += a.array.byteLength;
    if (g.index) n += g.index.array.byteLength;
  }
  if (o.instanceMatrix) n += o.instanceMatrix.array.byteLength;
  if (o.instanceColor) n += o.instanceColor.array.byteLength;
  return n;
};

const texturesOf = (o, out) => {
  for (const m of [o.material].flat()) for (const v of Object.values(m || {})) if (v?.isTexture && !v.isRenderTargetTexture) out.add(v);
};

/**
 * A queue of build steps for after Play. add(name, fn) queues fn(group), a generator function that adds what it makes to
 * group and yields between units of work; its return value resolves add's promise. start() lets it run; tick() spends
 * the frame's budget; done settles when every step has joined the world.
 */
export class Stream {
  /** focus: the starter spot { x, z } buildWorld was given, for steps that build nearest first. */
  constructor(renderer, parent, focus = null) {
    this.jobs = [];
    this.base = { renderer, parent };
    this.focus = focus;
    this.ctx = null;
    this.done = new Promise((r) => (this.finish = r));
  }

  add(name, fn) {
    const group = new THREE.Group();
    group.remove = (...objs) => {
      for (const o of objs) if (o.parent) THREE.Object3D.prototype.remove.call(o.parent, o);
      return group;
    };
    return new Promise((resolve) => this.jobs.push({ name, fn, resolve, it: null, group, units: [], pending: [], mark: 0, phase: 'build', objects: null, textures: null, materials: null }));
  }

  /** Called at Play. scene defaults to the root the world group is in; camera only feeds renderer.compile. */
  start(ctx = {}) {
    let scene = this.base.parent;
    while (scene.parent) scene = scene.parent;
    this.ctx = { scene, camera: new THREE.PerspectiveCamera(), ...this.base, ...ctx };
    if (!this.jobs.length) this.finish();
  }

  get running() {
    return !!this.ctx && this.jobs.length > 0;
  }

  tick(budget = STREAM_MS) {
    if (!this.running) return;
    const end = performance.now() + budget;
    let uploads = 0;
    while (this.jobs.length && performance.now() < end) {
      const job = this.jobs[0];
      if (job.phase === 'build') this.build(job);
      else if (job.phase === 'compile') this.compile(job);
      else if (job.phase === 'link') {
        if (!this.linked(job)) break;
      } else if (job.phase === 'attach') {
        uploads = this.attach(job, uploads);
        if (uploads >= UPLOAD_BYTES) break;
      }
      if (job.phase === 'joined') this.jobs.shift();
    }
    if (!this.jobs.length) this.finish();
  }

  build(job) {
    job.it ??= job.fn(job.group);
    colliders.hold = job.pending;
    let r;
    try {
      r = job.it.next();
    } finally {
      colliders.hold = null;
    }
    if (r.done || r.value === null) {
      const kids = job.group.children;
      if (job.pending.length) job.units.push({ first: kids[Math.min(job.mark, kids.length - 1)] ?? null, last: kids.at(-1) ?? null, list: job.pending });
      job.pending = [];
      job.mark = kids.length;
    }
    if (!r.done) return;
    job.resolve(r.value);
    job.objects = [];
    job.textures = new Set();
    job.group.traverse((o) => {
      if (!DRAWN(o)) return;
      job.objects.push(o);
      texturesOf(o, job.textures);
    });
    job.textures = [...job.textures];
    job.materials = new Set();
    job.phase = 'compile';
  }

  compile(job) {
    const { renderer, scene, camera } = this.ctx;
    const slice = job.objects.splice(0, 16);
    job.done ??= [];
    job.done.push(...slice);
    for (const m of renderer.compile({ traverse: (fn) => slice.forEach(fn), traverseVisible() {} }, camera, scene)) job.materials.add(m);
    if (!job.objects.length) {
      job.objects = job.done;
      job.done = null;
      job.phase = 'link';
    }
  }

  linked(job) {
    const { renderer } = this.ctx;
    for (const m of job.materials) {
      const p = renderer.properties.get(m).currentProgram;
      if (p && !p.isReady()) return false;
    }
    job.phase = 'attach';
    return true;
  }

  attach(job, uploads) {
    const { renderer, parent } = this.ctx;
    while (job.textures.length && uploads < UPLOAD_BYTES) {
      const t = job.textures.pop(), img = t.image;
      renderer.initTexture(t);
      uploads += (img?.width || 0) * (img?.height || 0) * (img?.depth || 1) * 4;
    }
    const release = (u) => u.list.forEach((s) => colliders.release(s));
    while (job.group.children.length && uploads < UPLOAD_BYTES) {
      while (job.units.length && job.units[0].last?.parent !== job.group) release(job.units.shift());
      const u = job.units[0], whole = u && job.group.children[0] === u.first;
      let o;
      do {
        o = job.group.children[0];
        o.traverse((c) => { if (DRAWN(c)) uploads += bytesOf(c); });
        parent.add(o);
      } while (whole && o !== u.last);
      if (u && o === u.last) release(job.units.shift());
    }
    if (!job.textures.length && !job.group.children.length) {
      job.units.forEach(release);
      job.group.add = (...objs) => {
        parent.add(...objs);
        return job.group;
      };
      job.phase = 'joined';
    }
    return uploads;
  }
}

/** Runs a build generator to the end at once: the path without ?starter=1, where nothing waits between its steps. */
export function drain(gen) {
  let r = gen.next();
  while (!r.done) r = gen.next();
  return r.value;
}
