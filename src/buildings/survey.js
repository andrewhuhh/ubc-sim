import { RELIEF } from '../core/relief.js';
import { ROOFS } from './reliefdata.js';
import * as THREE from 'three';
import { box, fillRing, normalOf, toRing } from './buildkit.js';

// Run after authored landmarks have adjusted their footprints and heights.
// The survey height is a local rise from grade, never an absolute elevation.
export const SURVEY_ENABLED = new URLSearchParams(location.search).get('survey') !== '0';

export function prepareSurvey(data, enabled = SURVEY_ENABLED) {
  if (!enabled) return;
  for (const b of data.buildings) {
    // Do not change the door footprint, library core or a deployed override.
    const roof = RELIEF && ROOFS[b.id];
    // IDs can be reassigned during a map rebuild. Require the source polygon too.
    if (roof && !b.survey && !b.skip && !b.shell && !b.m && !b.pt &&
        roof[2].length === b.p.length && roof[2].every((v, i) => v === b.p[i])) {
      [b.H, b.roofTiers] = roof;
      b.lh = b.H + Math.max(0, ...b.roofTiers.map(t => t[0]));
      b.lidarRoof = true;
      continue;
    }
    const s = b.survey;
    if (!s || b.H !== s.original || b.skip || b.shell || b.st || b.finned || b.m || b.pt || b.a === 'parking') continue;
    b.H = s.h;
    b.surveyed = true;
    if (s.model) b.customModel = s.model;
    else if (s.tiers) {
      b.roofTiers = s.tiers;
      b.H -= Math.max(...s.tiers.map(([rise]) => rise));
      b.lh = s.h;
    }
    if (s.code === 'SHRM') {
      b.l = 5;
      b.st = 'glass';
      b.finned = true;
      b.c = '#e6e9e7';
      b.rc = '#a3a9ab';
    }
  }
}

// The far pass and streamed trim share the same contour and lift. The shell
// stays underneath as a continuous deck, including around courtyards.
export function drawTiers(acc, b, roof) {
  const side = new THREE.Color('#9ba0a0');
  for (const [rise, flat] of b.roofTiers) {
    const ring = toRing(flat), y = b.H + rise;
    for (let i = 0; i < ring.length; i++) {
      const [x,z] = ring[i], [u,v] = ring[(i + 1) % ring.length];
      const len = Math.hypot(u - x, v - z);
      if (len < 0.02) continue;
      acc.quad([x,b.H,z], [u,b.H,v], [u,y,v], [x,y,z], [(v-z)/len,0,(x-u)/len], side);
    }
    fillRing(acc, ring, [], y, roof);
  }
}

// Static, pre-transformed glTF colours and indexed triangles. Use the regular
// near-cell pool (including its BVH, disposal, budgets and ground lift).
export function* drawOverride(acc, {vertices, faces}) {
  const palette = new Map();
  for (let i = 0; i < faces.length; i++) {
    const [a,b,c,hex] = faces[i], p = vertices[a], q = vertices[b], r = vertices[c];
    if (!palette.has(hex)) palette.set(hex, new THREE.Color(hex));
    acc.tri(p, q, r, normalOf(p,q,r), palette.get(hex));
    if (i % 128 === 127) yield;
  }
}

// Gordon B. Shrum Building, University Boulevard. The five storeys, north
// glass screen and bright metal fins are documented. Spacing, blade depth,
// spandrels and cladding layout are architectural approximations.
export function* shrumEnvelope(T, ring, H, gh, fh) {
  const porcelain = new THREE.Color('#f3f2ec'), frame = new THREE.Color('#bec8cb');
  const soffit = new THREE.Color('#596266'), silver = new THREE.Color('#e3e8e7');
  for (let i = 0; i < ring.length; i++) {
    const [x,z] = ring[i], [u,v] = ring[(i + 1) % ring.length];
    const length = Math.hypot(u - x, v - z);
    if (length < 0.25) continue;
    const dx = (u - x) / length, dz = (v - z) / length;
    const panel = (s, d, y0, y1, width, depth, color) =>
      box(T, x + dx*s + dz*d, z + dz*s - dx*d, dx, dz, y0, y1, width/2, depth/2, color);
    const north = dx > 0.83 && length > 30;
    panel(length/2, 0.13, H-1.05, H+0.08, length, 0.32, porcelain);
    panel(length/2, 0.14, gh-0.35, gh, length, 0.34, soffit);
    for (let f = 0; f < 4; f++) {
      const y = gh + f*fh;
      panel(length/2, 0.1, y, y + (north ? 0.48 : 1.18), length, 0.24, north ? frame : porcelain);
    }
    if (north) {
      const n = Math.round(length / 1.32);
      for (let j = 0; j <= n; j++) {
        const s = (j + 0.5) * length / (n+1);
        panel(s, 0.44, gh-0.3, H-0.1, 0.16, 0.9, j%3 ? silver : porcelain);
        if (j%12 === 11) yield;
      }
      panel(length/2, 0.64, gh-0.44, gh-0.28, length, 1.32, porcelain);
    } else {
      const cols = Math.max(1, Math.round(length / 5.4));
      for (let j = 0; j < cols; j++)
        panel((j + 0.5)*length/cols, 0.13, gh, H-1.05, Math.min(1.35, length/cols*0.75), 0.32, porcelain);
    }
    yield;
  }
}
