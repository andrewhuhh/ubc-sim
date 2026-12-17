import * as THREE from 'three';
import { PAINT } from './paint.js';
import { GROUNDED } from '../buildings/facade.js';
import { QUALITY } from '../core/quality.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

export const LOOKS = {
  grounded: {
    label: 'Grounded',
    tone: THREE.ACESFilmicToneMapping,
    paint: { brush: 0, band: [0, 0, 0, 0], rim: 0, shade: [1, 1, 1], tex: 1, surf: 1 },
    post: { uInkAmt: 0, uDiffusion: 0.05, uBloom: 0.35, uThreshold: 0.85, uSat: 1.0, uVignette: 0.22, uContrast: 0.12, uLift: V3(0, 0, 0.01), uGain: V3(0.01, 0.005, -0.01), uAO: 0.8 },
    sky: { sat: 0.95, fog: 0.45, sun: 1.2, hemi: 0.9, exposure: 1.08, warm: 0.05 },
  },
  ink: {
    label: 'Ink',
    tone: THREE.ACESFilmicToneMapping,
    paint: { brush: 1, band: [-0.04, 0.14, 0.42, 1], rim: 0, shade: [0.93, 0.97, 1.08], tex: 0, surf: 0.8 },
    post: { uInkAmt: 0.7, uDiffusion: 0.1, uBloom: 0.55, uThreshold: 0.75, uSat: 1.06, uVignette: 0.42, uContrast: 0.32, uLift: V3(-0.01, 0, 0.03), uGain: V3(0.02, 0.008, -0.022), uAO: 0 },
    sky: { sat: 1, fog: 1, sun: 1, hemi: 1, exposure: 1, warm: 0 },
  },
  clean: {
    label: 'Clean stylized',
    tone: THREE.ACESFilmicToneMapping,
    paint: { brush: 0, band: [0.02, 0.1, 0.62, 1], rim: 0.8, shade: [0.82, 0.92, 1.3], tex: 0, surf: 0.55 },
    post: { uInkAmt: 0, uDiffusion: 0.1, uBloom: 0.5, uThreshold: 0.8, uSat: 1.35, uVignette: 0.15, uContrast: 0.25, uLift: V3(-0.01, 0.0, 0.03), uGain: V3(0.015, 0.01, -0.01), uAO: 1.6 },
    sky: { sat: 1.4, fog: 1.4, sun: 1.05, hemi: 1.15, exposure: 1.08, warm: 0.1 },
  },
};

export const LOOK = { name: 'grounded', sky: LOOKS.grounded.sky };

export function lookName(name) {
  return name in LOOKS ? name : 'grounded';
}

export function setTextures(tex) {
  PAINT.uCobbleTex.value = tex.cobble.tex;
  PAINT.uCobbleTile.value.copy(tex.cobble.tile);
  PAINT.uGroundTex.value = tex.ground.tex;
  PAINT.uWearTex.value = tex.wear.tex;
  GROUNDED.uCurtainTex.value = tex.curtain.tex;
  GROUNDED.uCurtainTile.value.copy(tex.curtain.tile);
}

export function applyLook(name, renderer, post) {
  const L = LOOKS[lookName(name)];
  LOOK.name = lookName(name);
  LOOK.sky = L.sky;
  renderer.toneMapping = L.tone;
  PAINT.uBrush.value = L.paint.brush;
  PAINT.uBand.value.set(...L.paint.band);
  PAINT.uRim.value = L.paint.rim;
  PAINT.uShadeTint.value.setRGB(...L.paint.shade);
  PAINT.uTexOn.value = L.paint.tex;
  PAINT.uSurf.value = L.paint.surf;
  post.ssao = L.post.uAO;
  post.bloom = L.post.uBloom;
  const U = post.final.uniforms;
  for (const [k, v] of Object.entries(L.post)) {
    if (v.isVector3) U[k].value.copy(v);
    else U[k].value = v;
  }
}

/** The screen pass for every look's tone mapping, and the glow passes (drawn into `post.a`) when the preset has post. */
export function lookScreen(post) {
  post.quad.material = post.final;
  const glow = QUALITY.post ? [post.down, post.blur].map((m) => new THREE.Mesh(post.quad.geometry, m)) : [];
  return { scene: post.quadScene, camera: post.quadCam, toneMappings: [...new Set(Object.values(LOOKS).map((L) => L.tone))], glow, glowTarget: post.a };
}
