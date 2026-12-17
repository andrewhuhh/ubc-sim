import * as THREE from 'three';
import { bodyAxis } from '../core/interact.js';

const UP = new THREE.Vector3(0, 1, 0), axis = new THREE.Vector3(), turn = new THREE.Quaternion(), at = new THREE.Vector3(), size = new THREE.Vector3(), body = {};

/**
 * The pick's outline: a gold line `px` wide at `alpha`, over a dark under-stroke `edge` px wider all round (`under`, the
 * kit's --ui-navy, at `underAlpha`), so it reads on a light wall, on warm wood and on a dark frame alike.
 */
export const OUTLINE = { color: '#ffd86b', alpha: 0.9, px: 2.5, under: '#002145', underAlpha: 0.5, edge: 1 };

const color = { value: new THREE.Color(OUTLINE.color) };
const pulse = { value: 1 };
const px = { value: 0.006 }, pxUnder = { value: 0.008 };

/** One hull program for both passes: each material has its own colour, strength and width. */
const hull = (uniforms) => new THREE.ShaderMaterial({
  uniforms: { ...uniforms, pulse },
  vertexShader: `
    #include <common>
    #include <logdepthbuf_pars_vertex>
    uniform float px;
    void main() {
      vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      vec2 n = (projectionMatrix * vec4(normalMatrix * normal, 0.0)).xy;
      if (dot(n, n) > 1e-8) p.xy += normalize(n) * px * p.w;
      gl_Position = p;
      #include <logdepthbuf_vertex>
    }`,
  fragmentShader: `
    #include <logdepthbuf_pars_fragment>
    uniform vec3 color;
    uniform float alpha;
    uniform float pulse;
    void main() {
      #include <logdepthbuf_fragment>
      gl_FragColor = vec4(color, alpha * pulse);
    }`,
  side: THREE.BackSide,
  transparent: true,
  depthWrite: false,
});
const hullMat = hull({ color, alpha: { value: OUTLINE.alpha }, px });
const underMat = hull({ color: { value: new THREE.Color(OUTLINE.under) }, alpha: { value: OUTLINE.underAlpha }, px: pxUnder });

/** The two hull passes on mesh m as its children, the under-stroke drawn first: [under, line]. */
function hullPair(m, visible = true) {
  return [[underMat, 3], [hullMat, 4]].map(([mat, order]) => {
    const h = new THREE.Mesh(m.geometry, mat);
    h.userData.hull = true;
    h.renderOrder = order;
    h.visible = visible;
    m.add(h);
    return h;
  });
}

const rimMat = new THREE.ShaderMaterial({
  uniforms: { color, pulse },
  vertexShader: `
    #include <common>
    #include <logdepthbuf_pars_vertex>
    varying vec3 vN;
    varying vec3 vV;
    void main() {
      vec4 p = modelViewMatrix * vec4(position, 1.0);
      vN = normalize(normalMatrix * normal);
      vV = normalize(-p.xyz);
      gl_Position = projectionMatrix * p;
      #include <logdepthbuf_vertex>
    }`,
  fragmentShader: `
    #include <logdepthbuf_pars_fragment>
    uniform vec3 color;
    uniform float pulse;
    varying vec3 vN;
    varying vec3 vV;
    void main() {
      #include <logdepthbuf_fragment>
      float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 3.0);
      gl_FragColor = vec4(color, f * 0.7 * pulse);
    }`,
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});

/**
 * A standing outline on every mesh of `object`, in the faced pick's hull material (so it compiles nothing the warm-up
 * missed) and pulsing with it. Returns a function that takes it off.
 */
export function outline(object) {
  const hulls = [];
  object.traverse((m) => {
    if (!m.isMesh || m.isSkinnedMesh || m.isInstancedMesh || m.isBatchedMesh || m.userData.hull || !m.geometry.attributes.normal) return;
    hulls.push(m);
  });
  const list = hulls.flatMap((m) => hullPair(m));
  return () => { for (const h of list) h.removeFromParent(); };
}

export class Highlight {
  constructor(scene) {
    this.hulls = new WeakMap();
    this.on = null;
    this.rim = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 1.2, 4, 12), rimMat);
    this.shape = new THREE.Mesh(new THREE.BufferGeometry(), hullMat);
    for (const m of [this.rim, this.shape]) {
      m.visible = false;
      m.frustumCulled = false;
      m.renderOrder = 3;
      m.matrixAutoUpdate = false;
      scene.add(m);
    }
    this.shape.renderOrder = 4;
    this.under = new THREE.Mesh(this.shape.geometry, underMat);
    this.under.frustumCulled = false;
    this.under.renderOrder = 3;
    this.shape.add(this.under);
    this.time = 0;
  }

  /** What the loader's warm-up compiles (main.js warmMaterials), so the first outline compiles nothing. */
  get materials() {
    for (const m of [hullMat, underMat, rimMat]) m.userData.plain = true;
    return [hullMat, underMat, rimMat];
  }

  hullsOf(object) {
    let list = this.hulls.get(object);
    if (list) return list;
    list = [];
    object.traverse((m) => {
      if (!m.isMesh || m.isSkinnedMesh || m.isInstancedMesh || m.isBatchedMesh || m.userData.hull || !m.geometry.attributes.normal) return;
      list.push(m);
    });
    list = list.flatMap((m) => hullPair(m, false));
    this.hulls.set(object, list);
    return list;
  }

  show(spec, dt = 0) {
    this.time += dt;
    pulse.value = 0.8 + 0.2 * Math.sin(this.time * 3);
    px.value = (2 * OUTLINE.px) / Math.max(1, innerHeight);
    pxUnder.value = (2 * (OUTLINE.px + OUTLINE.edge)) / Math.max(1, innerHeight);
    if (this.on && this.on !== spec?.object) for (const h of this.hullsOf(this.on)) h.visible = false;
    this.on = spec?.object ?? null;
    if (this.on) for (const h of this.hullsOf(this.on)) h.visible = true;
    this.shape.visible = !!spec?.geometry;
    if (spec?.geometry) {
      this.shape.geometry = this.under.geometry = spec.geometry;
      this.shape.matrix.copy(spec.matrix);
      this.shape.matrixWorldNeedsUpdate = true;
    }
    this.rim.visible = !!spec?.person;
    if (spec?.person) {
      const n = spec.person, s = (n.scale || 1) * 1.05, b = bodyAxis(n, body);
      turn.setFromUnitVectors(UP, axis.set(b.ax, b.ay, b.az));
      this.rim.matrix.compose(at.set(b.x, b.y, b.z), turn, size.set(s, b.len / 1.88, s));
      this.rim.matrixWorldNeedsUpdate = true;
    }
  }
}
