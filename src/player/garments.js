// Cosmetic pieces on the body: geometry for every base garment in player/cosmeticdata.js (BASES), its trims, and
// legendary outfits built from their parts plus a few generic extras. Pieces are built from primitives the same
// way look.js builds the free hoodie and jacket, skinned to the avatar rig, and carry the wear attributes that
// render/wear.js reads (secondary colour, pattern, wear, seed, hem flag, effect). Everything is read from the
// catalog, so a lineup change in boxdata.js needs no change here.
//
// Hooks for Parcels:
// - pieceModel(piece, { c, w, s }) returns one piece as a standalone, centred THREE.Object3D for display.
// - main.js tryOn(entry) / endTryOn(keep) wear a resolved fit entry on the local avatar for a while.
import * as THREE from 'three';
import { PIECE, PATTERNS, SLOTS, CAST } from './cosmeticdata.js';
import { FASHION_TOPS, FASHION_BOTTOMS, FASHION_SHOES, FASHION_BAGS, FASHION_ACCS } from './fashiongarments.js';
import { EYEWEAR_EYES, arms as frameArms } from './eyeweargarments.js';
import { COSTUME_HEADS, COSTUME_EYES, COSTUME_BAGS, COSTUME_TOPS, COSTUME_BOTTOMS, COSTUME_EXTRAS } from './costumegarments.js';
import { MERCH_TOPS, MERCH_HEADS, MERCH_EXTRAS, HOMECOMING_ACCS, HOMECOMING_TOPS, HOMECOMING_EXTRAS } from './merchgarments.js';
import { WEAR_FX, avatarMaterial, tickWear } from '../render/wear.js';
import { GFX } from '../render/gfxdata.js';
import { normalizeFit, fitKey, FIT_SLOTS } from '../economy/closet.js';

export const BONE_GROUP = [0, 0, 0, 0, 1, 4, 4, 4, 2, 2, 2, 2, 5, 5, 5, 3, 3, 3, 3];

/**
 * Merges [geometry, bone index, colour, style?] parts into one skinned geometry. style (garments only):
 * { c2, pat, sc, w, s, hem, fx, gfx } fills the wear attributes (gfx: a graphic's atlas cell, on a quad whose uv spans it); parts without it get zeros, which the wear shader skips.
 */
export function mergeParts(parts) {
  const pos = [], nor = [], col = [], idx = [], wgt = [], part = [], col2 = [], pat = [], wear = [];
  const c = new THREE.Color(), c2 = new THREE.Color();
  for (const [g0, bone, hex, st] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    c.set(hex);
    c2.set(st?.c2 ?? 0);
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    const cell = st?.gfx ?? -1, uv = cell >= 0 ? g.attributes.uv : null;
    for (let i = 0; i < g.attributes.position.count; i++) {
      col.push(c.r, c.g, c.b);
      idx.push(bone, 0, 0, 0);
      wgt.push(1, 0, 0, 0);
      part.push(BONE_GROUP[bone] ?? 0);
      col2.push(c2.r, c2.g, c2.b);
      if (uv) pat.push(uv.getX(i), 1 - uv.getY(i));
      else pat.push(st?.pat ?? 0, st?.sc ?? 1);
      wear.push(uv ? cell + 1 : 0, st?.s ?? 0, st?.hem ? 1 : 0, st?.fx ?? 0);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4));
  out.setAttribute('skinWeight', new THREE.Float32BufferAttribute(wgt, 4));
  out.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  out.setAttribute('aCol2', new THREE.Float32BufferAttribute(col2, 3));
  out.setAttribute('aPat', new THREE.Float32BufferAttribute(pat, 2));
  out.setAttribute('aWear', new THREE.Float32BufferAttribute(wear, 4));
  return out;
}

/** Pattern scale per slot, so small pieces get a finer pattern. */
const SCALE = { top: 1, bottom: 1, shoes: 2.2, head: 1.8, eyes: 3, bag: 1.4, acc: 2 };
const SHADE = (hex, k) => '#' + new THREE.Color(hex).multiplyScalar(k).getHexString();
const REFLECT = '#d8dee4';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const cyl = (rt, rb, h, seg, x, y, z, sz = 1, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open).scale(1, 1, sz).translate(x, y, z);
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const ball = (r, ws, hs, x, y, z) => new THREE.SphereGeometry(r, ws, hs).translate(x, y, z);
const ring = (r, t, x, y, z, sz = 1) => new THREE.TorusGeometry(r, t, 4, 14).rotateX(Math.PI / 2).scale(1, 1, sz).translate(x, y, z);
function bar(x0, y0, z0, x1, y1, z1, t) {
  _a.set(x0, y0, z0);
  _b.set(x1, y1, z1).sub(_a);
  const g = new THREE.BoxGeometry(t, _b.length(), t * 0.6);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, _b.clone().normalize()));
  return g.translate(x0 + _b.x / 2, y0 + _b.y / 2, z0 + _b.z / 2);
}

/** A piece's style: its colours, pattern, trim and effect, plus the copy's wear and seed. */
function style(slot, base, pattern, c1, c2, trim, fx, w, s, gfx = null) {
  return { slot, base, gfx, c1, c2, pat: PATTERNS[pattern]?.[0] ?? 0, ringer: pattern === 'ringer', sc: SCALE[slot] ?? 1, trim: trim || null, fx: WEAR_FX[fx] || 0, w, s };
}

const num = (v, lo, hi, d) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);

/** A legendary part's colour in a chromatic variant: the outfit's first colourway maps onto the chosen one. */
function chromaColour(p, c, hex) {
  if (!p.chroma || !Number.isInteger(c) || !p.chroma[c]) return hex;
  const k = [1, 2].find((i) => p.chroma[0][i].toLowerCase() === hex.toLowerCase());
  return k ? p.chroma[c][k] : hex;
}

/**
 * Sorts a look's fit ({ slot: [id, c, w, s] }) into the styles each slot draws: a worn legendary fills every slot
 * its parts list and brings its extras; other slots take their own piece. Unknown or misplaced entries are skipped.
 */
export function resolveFit(raw) {
  const out = { extra: [], outfit: null, covers: [] };
  if (!raw || typeof raw !== 'object') return out;
  const fit = normalizeFit(raw);
  const entry = (e) => (Array.isArray(e) ? [PIECE[e[0]], Number.isInteger(e[1]) ? e[1] : null, num(e[2], 0, 1, 0), Math.round(num(e[3], 0, 999, 0))] : [null]);
  const [lp0, lc, lw, ls] = entry(fit.outfit), lp = lp0 || (Array.isArray(fit.outfit) ? CAST[fit.outfit[0]] : null);
  if (lp?.slot === 'outfit') {
    out.outfit = lp;
    const prism = lp.chroma && lc === lp.chroma.length - 1 && lp.chroma[lc][0] === 'Prismatic' ? 'prism' : null;
    for (const [slot, part] of Object.entries(lp.parts)) {
      if (slot === 'extra' || !SLOTS.includes(slot)) continue;
      const [base, pattern, c1, c2, trim] = part;
      out[slot] = style(slot, base, pattern, chromaColour(lp, lc, c1), chromaColour(lp, lc, c2), trim, prism, lw, ls);
    }
    const sig = lp.chroma ? (Number.isInteger(lc) && lp.chroma[lc] ? lp.chroma[lc] : lp.chroma[0]).slice(1) : Object.values(lp.parts).find((x) => Array.isArray(x)).slice(2, 4);
    out.extra = (lp.parts.extra || []).map((name) => [name, style('acc', name, 'solid', sig[0], sig[1], null, prism, lw, ls)]);
  }
  for (const key of FIT_SLOTS) {
    if (key === 'outfit' || out[key]) continue;
    const [p, c, w, s] = entry(fit[key]), way = p?.ways?.[c];
    if (!p || fitKey(p) !== key) continue;
    out[key] = style(p.slot, p.base, way?.[4] || p.pattern, way ? way[1] : p.c[0], way ? way[2] : p.c[1], p.trim, p.fx, w, s, way?.[3] || p.gfx);
    for (const f of p.fills || []) if (SLOTS.includes(f) && !out.covers.includes(f)) out.covers.push(f);
  }
  for (const f of out.covers) delete out[f];
  return out;
}

/**
 * The builder kit for one piece: add() places a cloth part with the piece's wear attributes. Part options:
 * col (a colour, 'c2' or 'dark'), hem (a hem strip: frays, takes ringer and contrast-hem colours), plain (no pattern),
 * fx (an effect for this part only). Skin parts are drawn only on the body (pieceModel has no skin, and its kit says
 * so as k.solo: a hood fills its empty head there).
 */
function kit(av, st, list, skin) {
  const D = av.dims, B = av.B ?? av;
  const hemCol = st.trim === 'hem' ? st.c2 : SHADE(st.c1, 0.72);
  const glow = st.fx === WEAR_FX.glow;
  const add = (g, bone, o = {}) => {
    let hex = o.col === 'c2' ? st.c2 : o.col === 'dark' ? SHADE(st.c1, 0.72) : o.col || st.c1;
    if (o.hem) hex = glow ? st.c2 : hemCol;
    const hardware = o.col && o.col !== 'c2' && o.col !== 'dark';
    const fx = o.fx ?? (glow ? (o.hem || o.col === 'c2' ? st.fx : 0) : hardware && st.fx !== WEAR_FX.prism ? 0 : st.fx);
    list.push([g, av.bones.indexOf(bone), hex, { c2: st.c2, pat: o.hem ? (st.ringer ? PATTERNS.ringer[0] : 0) : o.plain || o.col ? 0 : st.pat, sc: st.sc, w: st.w, s: st.s, hem: !!o.hem, fx }]);
  };
  const flesh = (g, bone) => skin && list.push([g, av.bones.indexOf(bone), skin]);
  return { D, B, st, add, flesh, list, av, hy: 1.68, front: D.chest * 0.62, solo: !skin };
}

const side = (D, i) => [i ? 1 : -1, (i ? 1 : -1) * D.sh, (i ? 1 : -1) * D.hip];

function sleeves(k, kind, col) {
  const { D, B, add, flesh } = k;
  k.sleeve = { kind, col };
  for (let i = 0; i < 2; i++) {
    const [, ax] = side(D, i), o = col ? { col, plain: true } : {};
    if (kind === 'none') flesh(ball(0.064, 7, 5, ax, 1.42, 0), B.arms[i]);
    else add(ball(0.066, 7, 5, ax, 1.42, 0), B.arms[i], o);
    if (kind === 'long') {
      add(cyl(0.058, 0.05, 0.28, 7, ax, 1.28, 0), B.uppers[i], o);
      add(ball(0.05, 6, 4, ax, 1.14, 0), B.elbows[i], o);
      add(cyl(0.05, 0.043, 0.25, 7, ax, 1.015, 0), B.elbows[i], o);
      add(cyl(0.047, 0.047, 0.035, 7, ax, 0.905, 0, 1, true), B.elbows[i], col ? o : { hem: true });
      continue;
    }
    if (kind === 'short') {
      add(cyl(0.064, 0.06, 0.14, 7, ax, 1.35, 0), B.uppers[i]);
      add(cyl(0.062, 0.062, 0.03, 7, ax, 1.28, 0, 1, true), B.uppers[i], { hem: true });
      flesh(cyl(0.047, 0.044, 0.16, 7, ax, 1.21, 0), B.uppers[i]);
    } else flesh(cyl(0.05, 0.044, 0.28, 7, ax, 1.28, 0), B.uppers[i]);
    flesh(ball(0.044, 6, 4, ax, 1.14, 0), B.elbows[i]);
    flesh(cyl(0.044, 0.038, 0.25, 7, ax, 1.015, 0), B.elbows[i]);
  }
}

function torso(k, { flare = 0, band = 0.04 } = {}) {
  const { D, B, add } = k;
  add(cyl(D.waist + 0.012, D.waist + 0.002, 0.25, 8, 0, 1.1, 0, 0.72), B.spine);
  add(cyl(D.chest, D.waist + 0.012, 0.28, 8, 0, 1.35, 0, 0.66), B.chest);
  if (flare) {
    add(cyl(D.waist + 0.03, D.waist + 0.06, flare, 8, 0, 0.99 - flare / 2, 0, 0.78, true), B.hips);
    add(cyl(D.waist + 0.064, D.waist + 0.064, 0.03, 8, 0, 0.99 - flare, 0, 0.78, true), B.hips, { hem: true });
  } else add(cyl(D.waist + 0.016, D.waist + 0.016, band, 8, 0, 0.98 + band / 2, 0, 0.74, true), B.spine, { hem: true });
}

const collar = (k, r = 0.066) => k.add(cyl(r - 0.006, r + 0.004, 0.035, 8, 0, 1.5, 0, 0.95, true), k.B.chest, { hem: true });
const flaps = (k) => {
  for (const sx of [-1, 1]) k.add(new THREE.BoxGeometry(0.06, 0.03, 0.015).rotateZ(sx * 0.3).translate(sx * 0.038, 1.5, k.front + 0.01), k.B.chest, { hem: true });
};
const hood = (k) => k.add(new THREE.TorusGeometry(0.105, 0.045, 5, 9, Math.PI).rotateX(-Math.PI / 2).scale(1.05, 1, 0.95).translate(0, 1.475, -0.035), k.B.chest, { col: 'dark' });
const zipper = (k) => {
  k.add(box(0.018, 0.27, 0.02, 0, 1.35, k.front), k.B.chest, { col: '#d9d6cf' });
  k.add(box(0.018, 0.25, 0.02, 0, 1.1, k.D.waist * 0.72 + 0.006), k.B.spine, { col: '#d9d6cf' });
};

/** Top garments: torso, sleeves and details. Each returns the anchor its trims sit on. */
const TOPS = {
  tee: (k) => { torso(k); sleeves(k, 'short'); collar(k); },
  longsleeve: (k) => { torso(k); sleeves(k, 'long'); collar(k); },
  tank: (k) => {
    torso(k);
    sleeves(k, 'none');
    k.add(cyl(0.09, 0.1, 0.03, 8, 0, 1.49, 0, 0.9, true), k.B.chest, { hem: true });
  },
  polo: (k) => {
    torso(k);
    sleeves(k, 'short');
    collar(k);
    flaps(k);
    k.add(box(0.026, 0.08, 0.012, 0, 1.44, k.front + 0.005), k.B.chest, { col: 'dark' });
  },
  crewneck: (k) => { torso(k, { band: 0.07 }); sleeves(k, 'long'); collar(k, 0.07); },
  hoodie: (k) => {
    torso(k, { band: 0.05 });
    sleeves(k, 'long');
    hood(k);
    k.add(box(k.D.waist * 1.25, 0.1, 0.03, 0, 1.06, k.D.waist * 0.72), k.B.spine, { col: 'dark' });
    for (const sx of [-1, 1]) k.add(box(0.014, 0.12, 0.014, sx * 0.035, 1.39, k.front + 0.004), k.B.chest, { col: '#f1f0ec' });
  },
  zip: (k) => {
    torso(k, { band: 0.05 });
    sleeves(k, 'long');
    k.add(cyl(0.088, 0.072, 0.08, 8, 0, 1.5, 0, 0.95, true), k.B.chest, { col: 'dark' });
    zipper(k);
    for (const sx of [-1, 1]) k.add(box(0.06, 0.04, 0.02, sx * 0.08, 1.05, k.D.waist * 0.72), k.B.spine, { col: 'dark' });
  },
  flannel: (k) => {
    torso(k);
    sleeves(k, 'long');
    flaps(k);
    for (let j = 0; j < 4; j++) k.add(box(0.014, 0.014, 0.012, 0, 1.44 - j * 0.09, (j < 2 ? k.front : k.D.waist * 0.72) + 0.008), j < 2 ? k.B.chest : k.B.spine, { col: 'c2' });
    for (const sx of [-1, 1]) k.add(box(0.06, 0.06, 0.012, sx * 0.08, 1.38, k.front + 0.004), k.B.chest, { col: 'dark' });
  },
  windbreaker: (k) => { torso(k, { flare: 0.2 }); sleeves(k, 'long'); hood(k); zipper(k); },
  vest: (k) => {
    torso(k);
    sleeves(k, 'long', '#3a3f47');
    const { D, B, add } = k;
    for (const [y, r, b, sz] of [[1.42, D.chest * 0.98, B.chest, 0.66], [1.28, D.chest * 0.86 + D.waist * 0.14, B.chest, 0.66], [1.14, D.waist + 0.014, B.spine, 0.72], [1.02, D.waist + 0.014, B.spine, 0.72]]) {
      add(new THREE.TorusGeometry(r, 0.022, 5, 14).rotateX(Math.PI / 2).scale(1, 1, sz).translate(0, y, 0), b);
    }
    add(cyl(0.088, 0.075, 0.07, 8, 0, 1.5, 0, 0.95, true), B.chest, { col: 'dark' });
  },
};

function legs(k, { r = 1, cuff = 0.035, cuffR = 0.058, shorts = false, skirt = false } = {}) {
  const { D, B, add, flesh } = k;
  add(cyl(D.waist, D.waist + 0.006, 0.19, 8, 0, 0.905, 0, 0.74), B.hips);
  if (skirt) {
    add(cyl(D.waist + 0.008, D.waist + 0.11, 0.4, 10, 0, 0.78, 0, 0.82, true), B.hips);
    add(cyl(D.waist + 0.112, D.waist + 0.115, 0.03, 10, 0, 0.58, 0, 0.82, true), B.hips, { hem: true });
  }
  for (let i = 0; i < 2; i++) {
    const [, , lx] = side(D, i);
    if (skirt) {
      flesh(cyl(0.078, 0.064, 0.44, 8, lx, 0.67, 0), B.legs[i]);
    } else if (shorts) {
      add(cyl(0.09, 0.082, 0.26, 8, lx, 0.76, 0), B.legs[i]);
      add(cyl(0.084, 0.084, 0.03, 8, lx, 0.635, 0, 1, true), B.legs[i], { hem: true });
      flesh(cyl(0.078, 0.066, 0.22, 8, lx, 0.54, 0), B.legs[i]);
    } else add(cyl(0.088 * r, 0.07 * r, 0.44, 8, lx, 0.67, 0), B.legs[i]);
    if (skirt || shorts) {
      flesh(ball(0.062, 6, 4, lx, 0.46, 0), B.shins[i]);
      flesh(cyl(0.06, 0.048, 0.38, 8, lx, 0.27, 0), B.shins[i]);
      continue;
    }
    add(ball(0.068 * r, 6, 4, lx, 0.46, 0), B.shins[i]);
    add(cyl(0.067 * r, 0.054 * r, 0.38, 8, lx, 0.27, 0), B.shins[i]);
    add(cyl(cuffR * r, cuffR * r, cuff, 8, lx, 0.08 + cuff / 2, 0, 1, true), B.shins[i], { hem: true });
  }
}

const BOTTOMS = {
  jeans: (k) => { legs(k); k.add(cyl(k.D.waist + 0.008, k.D.waist + 0.008, 0.03, 8, 0, 0.985, 0, 0.75, true), k.B.hips, { col: '#3a2a22' }); },
  chinos: (k) => legs(k, { r: 0.96 }),
  shorts: (k) => legs(k, { shorts: true }),
  joggers: (k) => { legs(k, { r: 1.05, cuff: 0.06, cuffR: 0.05 }); k.add(cyl(k.D.waist + 0.01, k.D.waist + 0.01, 0.04, 8, 0, 0.98, 0, 0.75, true), k.B.hips, { hem: true }); },
  cargo: (k) => {
    legs(k, { r: 1.08 });
    for (let i = 0; i < 2; i++) {
      const [sx, , lx] = side(k.D, i);
      k.add(box(0.03, 0.11, 0.09, lx + sx * 0.088, 0.62, 0.005), k.B.legs[i], { col: 'dark' });
    }
  },
  skirt: (k) => legs(k, { skirt: true }),
  overalls: (k) => {
    legs(k);
    const { D, B, add, front } = k;
    add(box(0.2, 0.26, 0.02, 0, 1.13, D.waist * 0.72 + 0.014), B.spine);
    add(box(0.17, 0.1, 0.02, 0, 1.3, front + 0.012), B.chest);
    for (const sx of [-1, 1]) {
      add(bar(sx * 0.075, 1.33, front + 0.012, sx * 0.1, 1.5, 0.02, 0.03), B.chest, { hem: true });
      add(bar(sx * 0.1, 1.5, 0.02, sx * 0.08, 1.25, -D.chest * 0.66, 0.03), B.chest, { hem: true });
      add(box(0.02, 0.02, 0.012, sx * 0.075, 1.33, front + 0.026), B.chest, { col: '#c9c9c9' });
    }
  },
};

/** Shoes: each base builds one foot; [sx, lx, i] place it. */
const SHOES = {
  sneakers: (k, f, i) => {
    const { add, B } = k;
    add(box(0.115, 0.08, 0.25, f, 0.05, 0.045), B.feet[i]);
    add(box(0.12, 0.028, 0.262, f, 0.014, 0.045), B.feet[i], { col: '#f4f2ec' });
    add(box(0.11, 0.045, 0.06, f, 0.04, 0.16), B.feet[i], { col: 'c2' });
    add(box(0.045, 0.012, 0.1, f, 0.093, 0.06), B.feet[i], { col: '#f4f2ec' });
  },
  hightops: (k, f, i) => {
    SHOES.sneakers(k, f, i);
    k.add(cyl(0.068, 0.07, 0.12, 8, f, 0.13, 0), k.B.feet[i]);
    k.add(cyl(0.07, 0.07, 0.025, 8, f, 0.2, 0, 1, true), k.B.feet[i], { hem: true });
  },
  boots: (k, f, i) => {
    const { add, B } = k;
    add(box(0.12, 0.1, 0.26, f, 0.055, 0.045), B.feet[i]);
    add(box(0.126, 0.03, 0.27, f, 0.015, 0.045), B.feet[i], { col: '#2b2b2f' });
    add(cyl(0.072, 0.07, 0.18, 8, f, 0.17, 0), B.shins[i]);
    add(cyl(0.074, 0.074, 0.025, 8, f, 0.26, 0, 1, true), B.shins[i], { hem: true });
  },
  sandals: (k, f, i) => {
    const { add, flesh, B } = k;
    flesh(box(0.1, 0.05, 0.24, f, 0.055, 0.045), B.feet[i]);
    add(box(0.12, 0.03, 0.262, f, 0.015, 0.045), B.feet[i]);
    for (const z of [0.12, 0.0]) add(box(0.112, 0.016, 0.03, f, 0.07, z), B.feet[i], { col: 'c2' });
  },
  gumboots: (k, f, i) => {
    const { add, B } = k;
    add(box(0.124, 0.1, 0.27, f, 0.055, 0.05), B.feet[i]);
    add(box(0.13, 0.03, 0.28, f, 0.015, 0.05), B.feet[i], { col: '#2b2b2f' });
    add(cyl(0.076, 0.072, 0.32, 8, f, 0.24, 0), B.shins[i]);
    add(cyl(0.078, 0.078, 0.03, 8, f, 0.4, 0, 1, true), B.shins[i], { hem: true });
  },
  clogs: (k, f, i) => {
    const { add, B } = k;
    add(new THREE.SphereGeometry(0.066, 8, 6).scale(0.95, 0.75, 2).translate(f, 0.06, 0.06), B.feet[i]);
    add(box(0.12, 0.04, 0.27, f, 0.02, 0.045), B.feet[i], { col: 'c2' });
  },
};

/** Head pieces, on the head bone. */
const HEADS = {
  cap: ({ add, B, hy }) => {
    add(new THREE.SphereGeometry(0.158, 10, 4, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(1, 0.9, 1.06).translate(0, hy + 0.03, -0.005), B.head);
    add(box(0.2, 0.016, 0.13, 0, hy + 0.035, 0.19), B.head, { hem: true });
    add(ball(0.018, 5, 3, 0, hy + 0.175, 0), B.head, { col: 'c2' });
  },
  beanie: ({ add, B, hy }) => {
    add(new THREE.SphereGeometry(0.162, 10, 5, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(1, 1.22, 1.06).translate(0, hy + 0.02, -0.005), B.head);
    add(cyl(0.166, 0.166, 0.06, 10, 0, hy + 0.04, -0.005, 1.06, true), B.head, { hem: true });
  },
  bucket: ({ add, B, hy }) => {
    add(cyl(0.148, 0.164, 0.11, 12, 0, hy + 0.11, -0.005, 1.04), B.head);
    add(cyl(0.17, 0.25, 0.03, 14, 0, hy + 0.05, -0.005, 1.04), B.head, { hem: true });
  },
  sunhat: ({ add, B, hy }) => {
    add(new THREE.SphereGeometry(0.156, 10, 5, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(1, 0.85, 1.05).translate(0, hy + 0.06, -0.005), B.head);
    add(cyl(0.31, 0.32, 0.014, 18, 0, hy + 0.065, -0.005), B.head);
    add(cyl(0.16, 0.16, 0.03, 12, 0, hy + 0.085, -0.005, 1.05, true), B.head, { hem: true });
  },
  beret: ({ add, B, hy }) => {
    add(new THREE.SphereGeometry(0.17, 12, 6).scale(1.08, 0.36, 1.08).rotateZ(-0.18).translate(0.02, hy + 0.11, -0.01), B.head);
    add(cyl(0.15, 0.152, 0.025, 12, 0, hy + 0.075, -0.005, 1.05, true), B.head, { hem: true });
    add(cyl(0.006, 0.006, 0.03, 4, 0.03, hy + 0.17, -0.01), B.head, { col: 'dark' });
  },
  headband: ({ add, B, hy }) => {
    add(new THREE.TorusGeometry(0.152, 0.02, 5, 16).rotateX(Math.PI / 2).scale(1, 1, 1.06).translate(0, hy + 0.06, 0.003), B.head, { hem: true });
  },
  visor: ({ add, B, hy }) => {
    add(new THREE.TorusGeometry(0.152, 0.018, 5, 16).rotateX(Math.PI / 2).scale(1, 1, 1.06).translate(0, hy + 0.06, 0.003), B.head);
    add(box(0.2, 0.014, 0.12, 0, hy + 0.055, 0.2), B.head, { hem: true });
  },
};

/** Glasses and goggles, on the head bone in front of the eyes. */
const EYES = {
  roundglasses: (k) => {
    const { add, B, hy } = k;
    for (const sx of [-1, 1]) add(new THREE.TorusGeometry(0.032, 0.006, 4, 14).translate(sx * 0.052, hy + 0.012, 0.152), B.head);
    frameArms(k, {}, 0.02, 0.088);
    add(box(0.04, 0.007, 0.007, 0, hy + 0.02, 0.152), B.head, { col: 'c2' });
  },
  squareglasses: (k) => {
    const { add, B, hy } = k;
    for (const sx of [-1, 1]) {
      const x = sx * 0.052;
      for (const dy of [-0.024, 0.024]) add(box(0.07, 0.009, 0.008, x, hy + 0.012 + dy, 0.152), B.head);
      for (const dx of [-0.031, 0.031]) add(box(0.009, 0.05, 0.008, x + dx, hy + 0.012, 0.152), B.head);
    }
    frameArms(k, {}, 0.025, 0.087);
    add(box(0.03, 0.008, 0.008, 0, hy + 0.02, 0.152), B.head, { col: 'c2' });
  },
  sunglasses: (k) => {
    const { add, B, hy } = k;
    for (const sx of [-1, 1]) add(box(0.066, 0.042, 0.01, sx * 0.052, hy + 0.01, 0.152), B.head, { plain: true });
    frameArms(k, { col: 'c2' }, 0.033, 0.085);
    add(box(0.17, 0.01, 0.012, 0, hy + 0.033, 0.153), B.head, { col: 'c2' });
  },
  goggles: ({ add, B, hy }) => {
    add(new THREE.TorusGeometry(0.152, 0.012, 4, 18).rotateX(Math.PI / 2).scale(1, 1, 1.06).translate(0, hy + 0.015, 0.003), B.head, { col: 'c2' });
    for (const sx of [-1, 1]) {
      add(new THREE.TorusGeometry(0.036, 0.01, 5, 14).translate(sx * 0.054, hy + 0.012, 0.15), B.head);
      add(cyl(0.033, 0.033, 0.01, 12, 0, 0, 0).rotateX(Math.PI / 2).translate(sx * 0.054, hy + 0.012, 0.152), B.head, { col: 'c2', fx: WEAR_FX.reflect });
    }
  },
};

/** Bags, drawn into the pack mesh so the held bag can hide them. */
const BAGS = {
  backpack: ({ add, B, front }) => {
    add(box(0.27, 0.34, 0.13, 0, 1.25, -0.2), B.chest);
    add(cyl(0.065, 0.065, 0.27, 8, 0, 0, 0).rotateZ(Math.PI / 2).translate(0, 1.42, -0.2), B.chest);
    add(box(0.2, 0.13, 0.04, 0, 1.15, -0.285), B.chest, { col: 'c2' });
    for (const sx of [-1, 1]) {
      add(box(0.035, 0.3, 0.02, sx * 0.09, 1.33, front), B.chest, { col: '#262b33' });
      add(box(0.035, 0.02, 0.3, sx * 0.09, 1.49, -0.05), B.chest, { col: '#262b33' });
    }
  },
  tote: ({ add, B, D, front }) => {
    add(box(0.05, 0.28, 0.26, D.chest + 0.05, 0.98, -0.02), B.chest);
    add(box(0.054, 0.05, 0.264, D.chest + 0.05, 1.1, -0.02), B.chest, { hem: true });
    add(bar(D.chest + 0.05, 1.12, 0.08, 0.1, 1.5, front * 0.4, 0.02), B.chest, { col: 'c2' });
    add(bar(D.chest + 0.05, 1.12, -0.12, 0.1, 1.5, -front * 0.4, 0.02), B.chest, { col: 'c2' });
  },
  sling: ({ add, B, D, front }) => {
    add(bar(-0.15, 1.5, front * 0.5, D.waist + 0.01, 1.08, front * 0.5, 0.03), B.chest, { col: 'c2' });
    add(bar(-0.15, 1.5, -front * 0.9, D.waist + 0.01, 1.08, -front * 0.9, 0.03), B.chest, { col: 'c2' });
    add(box(0.2, 0.13, 0.07, -0.02, 1.25, -D.chest * 0.66 - 0.04), B.chest);
    add(box(0.2, 0.012, 0.074, -0.02, 1.25, -D.chest * 0.66 - 0.04), B.chest, { col: '#d9d6cf' });
  },
  messenger: ({ add, B, D, front }) => {
    add(bar(-0.14, 1.5, front + 0.01, D.waist + 0.03, 0.98, front * 0.6, 0.035), B.chest, { col: 'c2' });
    add(bar(-0.14, 1.5, -front - 0.01, D.waist + 0.03, 0.98, -front, 0.035), B.chest, { col: 'c2' });
    add(box(0.07, 0.22, 0.3, D.chest + 0.05, 0.95, -0.03), B.chest);
    add(box(0.076, 0.1, 0.304, D.chest + 0.052, 1.02, -0.03), B.chest, { hem: true });
  },
  fannypack: ({ add, B, D }) => {
    add(cyl(D.waist + 0.012, D.waist + 0.012, 0.025, 10, 0, 0.99, 0, 0.75, true), B.hips, { col: '#262b33' });
    add(box(0.2, 0.09, 0.06, 0, 0.97, D.waist * 0.75 + 0.03), B.hips);
    add(box(0.18, 0.01, 0.062, 0, 0.99, D.waist * 0.75 + 0.032), B.hips, { col: 'c2' });
  },
};

/** Accessories. */
const ACCS = {
  scarf: ({ add, B, front }) => {
    add(new THREE.TorusGeometry(0.085, 0.038, 5, 10).rotateX(Math.PI / 2).translate(0, 1.49, 0.005), B.chest);
    for (let j = 0; j < 4; j++) add(box(0.075, 0.065, 0.03, 0.07, 1.39 - j * 0.065, front + 0.03), B.chest, j === 3 ? { hem: true } : {});
  },
  bandana: ({ add, B, front }) => {
    add(new THREE.TorusGeometry(0.075, 0.016, 4, 12).rotateX(Math.PI / 2).translate(0, 1.5, 0.005), B.chest);
    add(new THREE.ConeGeometry(0.085, 0.13, 3).rotateZ(Math.PI).scale(1, 1, 0.25).translate(0, 1.43, front + 0.02), B.chest);
  },
  chain: ({ add, B, front }) => {
    add(new THREE.TorusGeometry(0.085, 0.006, 4, 18).rotateX(Math.PI / 2 - 0.55).translate(0, 1.47, 0.02), B.chest, { plain: true });
    add(box(0.03, 0.04, 0.012, 0, 1.4, front + 0.012), B.chest, { col: 'c2' });
  },
  watch: ({ add, B, D }) => {
    const ax = -D.sh;
    add(cyl(0.047, 0.047, 0.025, 8, ax, 0.94, 0, 1, true), B.elbows[0]);
    add(box(0.035, 0.03, 0.03, ax, 0.94, 0.044), B.elbows[0], { col: 'c2' });
  },
  gloves: ({ add, B, D }) => {
    for (let i = 0; i < 2; i++) {
      const [sx, ax] = side(D, i);
      add(box(0.048, 0.09, 0.082, ax, 0.845, 0.004), B.hands[i]);
      add(box(0.03, 0.055, 0.032, ax - sx * 0.012, 0.87, 0.048), B.hands[i]);
      add(cyl(0.05, 0.05, 0.03, 7, ax, 0.9, 0, 1, true), B.hands[i], { hem: true });
    }
  },
};

/** Where each slot's trims sit: a front face [x, y, z] on a bone, and a band [y, radius, z scale] for rings. */
function anchor(slot, k, i = 0) {
  const { D, B, hy, front } = k, [, ax, lx] = side(D, i);
  switch (slot) {
    case 'top': return { bone: B.chest, at: [-0.09, 1.38, front + 0.004], band: [1.3, D.chest * 0.93 + 0.008, 0.66] };
    case 'bottom': return { bone: B.legs[i], at: [lx, 0.72, 0.085], band: [0.6, 0.082, 1] };
    case 'shoes': return { bone: B.feet[i], at: [lx + (i ? 1 : -1) * 0.062, 0.055, 0.04], side: true, band: null };
    case 'head': return { bone: B.head, at: [0, hy + 0.09, 0.16], band: [hy + 0.06, 0.165, 1.06] };
    case 'bag': return { bone: B.chest, at: [0, 1.15, -0.306], back: true, band: null };
    case 'acc': return { bone: B.chest, at: [0.07, 1.33, front + 0.048], band: null };
    default: return { bone: B.head, at: [ax * 0.68, hy + 0.025, 0.09], side: true, band: null };
  }
}

/** Trims on rares and up: piping, chest patch, contrast hem (colour only), embroidered logo, reflective strip. A builder that lights its own parts sets k.lit and takes none. */
function trims(k, slot) {
  const { st, add } = k;
  const t = st.fx === WEAR_FX.glow && !st.trim ? 'piping' : st.trim;
  if (!t || t === 'hem' || k.lit) return;
  const pair = slot === 'shoes' || slot === 'bottom';
  for (let i = 0; i < (pair ? 2 : 1); i++) {
    const a = anchor(slot, k, i), [x, y, z] = a.at, nz = a.back ? -1 : 1;
    const flat = (w, h, d, dz) => (a.side ? box(d, h, w, x + Math.sign(x) * dz, y, z) : box(w, h, d, x, y, z + nz * dz));
    if (t === 'patch') add(flat(0.07, 0.06, 0.014, 0.002), a.bone, { col: 'c2' });
    else if (t === 'logo') {
      add(flat(0.07, 0.08, 0.014, 0.002), a.bone, { col: 'c2' });
      add(flat(0.04, 0.045, 0.016, 0.004), a.bone, { col: 'dark' });
    } else if (a.band) {
      const [by, r, sz] = a.band, bx = slot === 'bottom' ? side(k.D, i)[2] : 0;
      const o = t === 'reflect' ? { col: REFLECT, fx: WEAR_FX.reflect } : { col: 'c2' };
      add(cyl(r, r, t === 'reflect' ? 0.035 : 0.012, 12, bx, by, 0, sz, true), a.bone, o);
      if (t === 'piping') add(cyl(r, r, 0.012, 12, bx, by - 0.08, 0, sz, true), a.bone, o);
    } else add(flat(t === 'reflect' ? 0.1 : 0.12, t === 'reflect' ? 0.025 : 0.01, 0.014, 0.003), a.bone, t === 'reflect' ? { col: REFLECT, fx: WEAR_FX.reflect } : { col: 'c2' });
  }
}

/** Legendary extras by name; an unknown name draws nothing, so the lineup can change freely. */
const EXTRAS = {
  rope: ({ add, B, D, front }) => {
    for (let j = 0; j < 3; j++) add(new THREE.TorusGeometry(0.08, 0.013, 5, 16).translate(0, 0, j * 0.022).rotateY(0.3).translate(0.08, 1.26, -D.chest * 0.66 - 0.04), B.chest, { col: '#c9b98a' });
    add(bar(-0.13, 1.5, front + 0.01, 0.12, 1.12, D.waist * 0.72 + 0.03, 0.022), B.chest, { col: '#c9b98a' });
  },
  lifering: ({ add, B, D }) => {
    for (let j = 0; j < 4; j++) add(new THREE.TorusGeometry(0.13, 0.04, 6, 6, Math.PI / 2).rotateZ((j * Math.PI) / 2).translate(-0.02, 1.2, -D.chest * 0.66 - 0.16), B.chest, { col: j % 2 ? '#f4f2ec' : '#e2572b' });
  },
  straw: ({ add, B, D }) => {
    for (let i = 0; i < 2; i++) {
      const [sx, ax] = side(D, i);
      for (let j = 0; j < 4; j++) add(bar(ax + (j - 1.5) * 0.02, 0.9, 0.01, ax + (j - 1.5) * 0.035, 0.82, 0.02 + (j % 2) * 0.02, 0.008), B.elbows[i], { col: '#e8c860' });
      for (let j = 0; j < 3; j++) add(bar(sx * 0.05 + j * 0.01, 1.52, 0.04, sx * (0.1 + j * 0.02), 1.58, 0.06, 0.008), B.chest, { col: '#e8c860' });
    }
  },
  spores: ({ add, B, hy }) => {
    for (let j = 0; j < 9; j++) {
      const a = j * 2.4, r = 0.17 + (j % 3) * 0.04;
      add(ball(0.014 + (j % 2) * 0.008, 5, 4, Math.cos(a) * r, hy + 0.12 + (j % 4) * 0.05, Math.sin(a) * r), B.head, { col: 'c2' });
    }
  },
  bowtie: ({ add, B, front }) => {
    for (const sx of [-1, 1]) add(new THREE.ConeGeometry(0.03, 0.05, 4).rotateZ((sx * Math.PI) / 2).translate(sx * 0.026, 1.49, front + 0.04), B.chest);
    add(box(0.018, 0.02, 0.02, 0, 1.49, front + 0.045), B.chest, { col: 'c2' });
  },
  whistle: ({ add, B, front }) => {
    add(new THREE.TorusGeometry(0.09, 0.005, 4, 16).rotateX(Math.PI / 2 - 0.6).translate(0, 1.46, 0.03), B.chest, { col: 'c2' });
    add(cyl(0.012, 0.012, 0.05, 8, 0, 0, 0).rotateX(Math.PI / 2).translate(0, 1.38, front + 0.03), B.chest, { col: '#c0c8d0', fx: WEAR_FX.reflect });
  },
  fins: ({ add, B, D }) => {
    for (let i = 0; i < 2; i++) add(box(0.14, 0.012, 0.24, side(D, i)[2], 0.02, 0.25), B.feet[i], { col: 'c2' });
  },
  apron: ({ add, B, D, front }) => {
    add(box(0.2, 0.16, 0.012, 0, 1.38, front + 0.016), B.chest, { col: 'c2' });
    add(box(0.26, 0.24, 0.012, 0, 1.08, D.waist * 0.72 + 0.016), B.spine, { col: 'c2' });
    add(box(0.28, 0.34, 0.012, 0, 0.8, D.waist * 0.74 + 0.03), B.hips, { col: 'c2', hem: true });
    add(cyl(D.waist + 0.02, D.waist + 0.02, 0.02, 8, 0, 0.99, 0, 0.76, true), B.spine, { col: 'c2' });
  },
  toque: ({ add, B, hy }) => {
    add(cyl(0.15, 0.15, 0.1, 12, 0, hy + 0.1, -0.005, 1.05), B.head, { col: '#f8f6f0' });
    add(new THREE.SphereGeometry(0.19, 12, 7).scale(1, 0.6, 1).translate(0, hy + 0.2, -0.005), B.head, { col: '#f8f6f0' });
  },
  wings: ({ add, B, D }) => {
    for (const sx of [-1, 1]) {
      for (let j = 0; j < 3; j++) {
        add(new THREE.BoxGeometry(0.26 - j * 0.05, 0.05, 0.012).rotateZ(sx * (0.35 - j * 0.3)).translate(sx * (0.15 + j * 0.01), 1.34 - j * 0.06, -D.chest * 0.66 - 0.03), B.chest, { col: j ? 'c2' : 'dark' });
      }
    }
  },
  hardhat: ({ add, B, hy }) => {
    add(new THREE.SphereGeometry(0.172, 12, 5, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(1, 0.92, 1.08).translate(0, hy + 0.045, -0.005), B.head, { col: 'c2' });
    add(cyl(0.2, 0.205, 0.016, 16, 0, hy + 0.05, 0.01, 1.12), B.head, { col: 'c2' });
    add(box(0.035, 0.03, 0.3, 0, hy + 0.2, -0.005), B.head, { col: 'c2' });
  },
  patches: ({ add, B, D, front }) => {
    const spots = [[0.07, 1.4, '#f2a900'], [0.1, 1.3, '#0055b7'], [-0.1, 1.3, '#1d1d1f'], [0.04, 1.22, '#f4f2ec'], [-0.06, 1.18, '#2e5a3a']];
    for (const [x, y, col] of spots) add(box(0.055, 0.05, 0.014, x, y, front + 0.006), B.chest, { col });
    add(box(0.24, 0.07, 0.014, 0, 1.36, -D.chest * 0.62 - 0.006), B.chest, { col: '#f4f2ec' });
    add(box(0.2, 0.04, 0.014, 0, 1.27, -D.chest * 0.62 - 0.006), B.chest, { col: '#f4f2ec' });
  },
  labcoat: ({ add, B, D, front }) => {
    const coat = '#f6f4ee', z = D.waist * 0.74 + 0.03;
    for (const sx of [-1, 1]) {
      add(box(0.15, 0.4, 0.012, sx * 0.085, 0.84, z), B.hips, { col: coat });
      add(box(0.012, 0.4, 0.3, sx * (D.waist + 0.03), 0.84, 0), B.hips, { col: coat });
      add(bar(sx * 0.03, 1.5, front + 0.012, sx * 0.09, 1.3, front + 0.012, 0.02), B.chest, { col: 'c2' });
      add(box(0.07, 0.06, 0.014, sx * 0.09, 0.9, z + 0.006), B.hips, { col: coat });
    }
    add(box(0.32, 0.4, 0.012, 0, 0.84, -z), B.hips, { col: coat });
    add(cyl(0.008, 0.008, 0.06, 5, 0.09, 1.33, front + 0.016), B.chest, { col: '#0055b7' });
  },
  letter: ({ add, B, front }) => {
    add(box(0.11, 0.025, 0.014, -0.09, 1.42, front + 0.006), B.chest, { col: 'c2' });
    add(box(0.028, 0.11, 0.014, -0.09, 1.36, front + 0.006), B.chest, { col: 'c2' });
  },
};

Object.assign(TOPS, MERCH_TOPS, HOMECOMING_TOPS, FASHION_TOPS, COSTUME_TOPS);
Object.assign(BOTTOMS, FASHION_BOTTOMS, COSTUME_BOTTOMS);
Object.assign(SHOES, FASHION_SHOES);
Object.assign(BAGS, FASHION_BAGS, COSTUME_BAGS);
Object.assign(HEADS, MERCH_HEADS, COSTUME_HEADS);
Object.assign(EYES, EYEWEAR_EYES, COSTUME_EYES);
Object.assign(ACCS, HOMECOMING_ACCS, FASHION_ACCS);
Object.assign(EXTRAS, MERCH_EXTRAS, HOMECOMING_EXTRAS, COSTUME_EXTRAS);
const BUILDS = { top: TOPS, bottom: BOTTOMS, head: HEADS, eyes: EYES, bag: BAGS, acc: ACCS };

/**
 * A piece's graphic (render/gfxdata.js GFX) as a quad just off the cloth that draws only the mask's ink, in the piece's
 * second colour: across the chest (folded down the middle, where the torso has its ridge; a wider cut says how much wider with k.grow and how deep with k.deep), on the cap's front, down the left
 * thigh, on a tote's or a backpack's face, or on the sleeves.
 */
function decal(k) {
  const g = GFX[k.st.gfx];
  if (!g) return;
  const { D, B, hy, st, list, av } = k, [w, h] = g.size, o = { c2: st.c2, pat: 0, sc: 1, w: 0, s: st.s, hem: false, fx: 0, gfx: g.cell };
  const put = (geo, bone) => list.push([geo, av.bones.indexOf(bone), st.c1, o]);
  const quad = (x, y, z, ry = 0, rx = 0) => new THREE.PlaneGeometry(w, h).rotateX(rx).rotateY(ry).translate(x, y, z);
  if (g.on === 'chest') {
    const r = D.chest * 0.62 + (D.waist + 0.012) * 0.38 + (k.grow || 0), z0 = r * (k.deep || 0.66) + 0.005, slope = (0.66 * r * (1 - Math.SQRT1_2)) / (r * Math.SQRT1_2), geo = new THREE.PlaneGeometry(w, h, 2, 1), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i), p.getY(i) + (st.base === 'hoodie' ? 1.27 : 1.31), z0 - Math.abs(p.getX(i)) * slope);
    geo.computeVertexNormals();
    put(geo, B.chest);
  } else if (g.on === 'cap') put(quad(0, hy + 0.1, 0.166, 0, -0.42), B.head);
  else if (g.on === 'thigh') put(quad(D.hip, 0.66, 0.108), B.legs[1]);
  else if (g.on === 'tote') put(quad(D.chest + 0.077, 0.97, -0.02, Math.PI / 2), B.chest);
  else if (g.on === 'pack') put(quad(0, 1.33, -0.267, Math.PI), B.chest);
  else if (g.on === 'sleeve') put(quad(D.sh + 0.066, 1.3, 0, Math.PI / 2), B.uppers[1]);
  else if (g.on === 'sleeves') for (let i = 0; i < 2; i++) { const sx = i ? 1 : -1; put(new THREE.PlaneGeometry(w, 0.26).rotateY(sx * Math.PI / 2).translate(sx * (D.sh + 0.062), 1.29, 0), B.uppers[i]); put(new THREE.PlaneGeometry(w, 0.22).rotateY(sx * Math.PI / 2).translate(sx * (D.sh + 0.054), 1.02, 0), B.elbows[i]); }
}

/** Draws one slot's piece (its trims and its graphic) into list. */
function drawSlot(av, slot, st, list, skin) {
  const k = kit(av, st, list, skin);
  if (slot === 'shoes') {
    if (!SHOES[st.base]) return;
    for (let i = 0; i < 2; i++) SHOES[st.base](k, side(av.dims, i)[2], i);
  } else BUILDS[slot]?.[st.base]?.(k);
  trims(k, slot);
  decal(k);
}

/** A worn top's sleeves for first-person hands (look.js armLook): sleeve and cuff colours and sleeve length. */
export function topSleeve(st) {
  const k = kit(DISPLAY, st, [], null);
  TOPS[st.base]?.(k);
  const col = k.sleeve?.col;
  return { kind: k.sleeve?.kind ?? 'none', sleeve: col ?? st.c1, cuff: col ?? (st.trim === 'hem' ? st.c2 : SHADE(st.c1, 0.72)) };
}

/** Adds every worn piece of a resolved fit (resolveFit) to the body's parts; bags go to the pack mesh. */
export function dressFit(av, F, skin, parts, pack) {
  for (const slot of SLOTS) if (F[slot]) drawSlot(av, slot, F[slot], slot === 'bag' ? pack : parts, skin);
  for (const key of ['wrist', 'hands']) if (F[key]) drawSlot(av, 'acc', F[key], parts, skin);
  for (const [name, st] of F.extra) EXTRAS[name]?.(kit(av, st, parts, skin));
}

const DISPLAY_DIMS = { sh: 0.215, hip: 0.1, chest: 0.215, waist: 0.168 };
const BONE_NAMES = ['hips', 'spine', 'chest', 'neck', 'head'];
const DISPLAY = (() => {
  const B = Object.fromEntries(BONE_NAMES.map((n) => [n, n]));
  for (const n of ['legs', 'shins', 'feet', 'arms', 'uppers', 'elbows', 'hands']) B[n] = [n + 0, n + 1];
  return { dims: DISPLAY_DIMS, B, bones: [] };
})();

/**
 * The material a piece shows in on its own (pieceModel: the parcel reveal, a nearby player's reveal): the body's wear
 * material on a plain Mesh, a variant the avatars' skinned meshes never compile, so the boot warm-up takes one.
 */
export function displayMaterial() {
  const mat = avatarMaterial({ uBodyPaint: { value: new Float32Array(96) }, uBodyPaintN: { value: 0 } });
  mat.userData.plain = true;
  return mat;
}

/**
 * One piece as a standalone model for display (a garment floating in the air), with the same geometry and wear
 * material as on the body. piece: a catalog piece or its id; c: chromatic variant, w: wear, s: pattern seed.
 * Returns a THREE.Group centred on the origin (userData.size: its bounding size in metres), or null for an
 * unknown piece. Legendaries come out as the whole outfit. Dispose with model.userData.dispose().
 */
export function pieceModel(piece, { c = null, w = 0, s = 0 } = {}) {
  const p = typeof piece === 'string' ? PIECE[piece] : piece;
  if (!p?.id || !PIECE[p.id]) return null;
  const F = resolveFit({ [fitKey(p)]: [p.id, c, w, s] });
  const parts = [];
  dressFit(DISPLAY, F, null, parts, parts);
  if (!parts.length) return null;
  const geo = mergeParts(parts.map(([g, , hex, st]) => [g, 0, hex, st]));
  geo.computeBoundingBox();
  const centre = geo.boundingBox.getCenter(new THREE.Vector3());
  geo.translate(-centre.x, -centre.y, -centre.z);
  const mat = displayMaterial();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.onBeforeRender = tickWear;
  const group = new THREE.Group();
  group.add(mesh);
  group.userData.size = geo.boundingBox.getSize(new THREE.Vector3());
  group.userData.dispose = () => {
    geo.dispose();
    mat.dispose();
  };
  return group;
}
