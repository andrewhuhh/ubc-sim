import * as THREE from 'three';
import { PAINT } from './paint.js';
import { GROUNDED } from '../buildings/facade.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

export const LOOKS = {
  ink: {
    label: 'Ink',
    tone: THREE.ACESFilmicToneMapping,
    paint: { brush: 1, band: [-0.04, 0.14, 0.42, 1], rim: 0, shade: [0.93, 0.97, 1.08], tex: 0, surf: 0.8 },
    post: { uInkAmt: 0.7, uDiffusion: 0.1, uBloom: 0.55, uThreshold: 0.75, uSat: 1.06, uVignette: 0.42, uContrast: 0.32, uLift: V3(-0.01, 0, 0.03), uGain: V3(0.02, 0.008, -0.022), uAO: 0, uPigment: 0, uPaper: 0, uWash: 0 },
    sky: { sat: 1, fog: 1, sun: 1, hemi: 1, exposure: 1, warm: 0 },
  },
  painterly: {
    label: 'Painterly',
    tone: THREE.NeutralToneMapping,
    paint: { brush: 1.6, band: [-0.2, 0.35, 0.55, 1], rim: 0.05, shade: [0.88, 0.94, 1.15], tex: 0, surf: 0.6 },
    post: { uInkAmt: 0, uDiffusion: 0.28, uBloom: 0.35, uThreshold: 0.8, uSat: 0.95, uVignette: 0.3, uContrast: 0.05, uLift: V3(0.025, 0.022, 0.03), uGain: V3(0.02, 0.015, 0), uAO: 0.5, uPigment: 1.6, uPaper: 1.6, uWash: 0.6 },
    sky: { sat: 0.88, fog: 0.85, sun: 0.95, hemi: 1.08, exposure: 1.02, warm: 0.15 },
  },
  clean: {
    label: 'Clean stylized',
    tone: THREE.ACESFilmicToneMapping,
    paint: { brush: 0, band: [0.02, 0.1, 0.62, 1], rim: 0.8, shade: [0.82, 0.92, 1.3], tex: 0, surf: 0.55 },
    post: { uInkAmt: 0, uDiffusion: 0.1, uBloom: 0.5, uThreshold: 0.8, uSat: 1.35, uVignette: 0.15, uContrast: 0.25, uLift: V3(-0.01, 0.0, 0.03), uGain: V3(0.015, 0.01, -0.01), uAO: 1.6, uPigment: 0, uPaper: 0, uWash: 0 },
    sky: { sat: 1.4, fog: 1.4, sun: 1.05, hemi: 1.15, exposure: 1.08, warm: 0.1 },
  },
  grounded: {
    label: 'Grounded',
    tone: THREE.ACESFilmicToneMapping,
    paint: { brush: 0, band: [0, 0, 0, 0], rim: 0, shade: [1, 1, 1], tex: 1, surf: 1 },
    post: { uInkAmt: 0, uDiffusion: 0.05, uBloom: 0.35, uThreshold: 0.85, uSat: 1.0, uVignette: 0.22, uContrast: 0.12, uLift: V3(0, 0, 0.01), uGain: V3(0.01, 0.005, -0.01), uAO: 0.8, uPigment: 0, uPaper: 0, uWash: 0 },
    sky: { sat: 0.95, fog: 0.45, sun: 1.2, hemi: 0.9, exposure: 1.08, warm: 0.05 },
  },
};

export const LOOK = { name: 'ink', sky: LOOKS.ink.sky };

export function lookName(name) {
  return name in LOOKS ? name : 'ink';
}

export function setTextures(tex, post) {
  PAINT.uCobbleTex.value = tex.cobble.tex;
  PAINT.uCobbleTile.value.copy(tex.cobble.tile);
  PAINT.uGroundTex.value = tex.ground.tex;
  PAINT.uWearTex.value = tex.wear.tex;
  GROUNDED.uBrickTex.value = tex.brick.tex;
  GROUNDED.uBrickTile.value.copy(tex.brick.tile);
  GROUNDED.uCurtainTex.value = tex.curtain.tex;
  GROUNDED.uCurtainTile.value.copy(tex.curtain.tile);
  post.final.uniforms.tPaper.value = tex.paper.tex;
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
  const U = post.final.uniforms;
  for (const [k, v] of Object.entries(L.post)) {
    if (v.isVector3) U[k].value.copy(v);
    else U[k].value = v;
  }
}

export function lookScreen(post) {
  post.quad.material = post.final;
  return { scene: post.quadScene, camera: post.quadCam, toneMappings: [...new Set(Object.values(LOOKS).map((L) => L.tone))] };
}
