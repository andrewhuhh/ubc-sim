import { BOOT } from '../core/quality.js';

/**
 * A 2D canvas for build-time art drawn in w×h logical pixels and stored at `scale` of that (QUALITY's `art` by
 * default): the context is pre-scaled, so drawing code and UVs keep using w and h. Code that resets the canvas size or
 * transform, or reads pixels back, can't use it.
 */
export function artCanvas(w, h, scale = BOOT.art) {
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(w * scale));
  cv.height = Math.max(1, Math.round(h * scale));
  const g = cv.getContext('2d');
  g.scale(cv.width / w, cv.height / h);
  return { cv, g };
}

/**
 * Frees a static texture's source once it is on the GPU: a canvas is shrunk to nothing (its pixels are freed at once
 * rather than at the next GC) and a data texture drops its array, so the art isn't held twice. Only for textures that
 * are never redrawn and whose canvas nothing else draws or reads. A lost context reloads the page, so nothing
 * re-uploads them.
 */
export function uploadOnce(tex) {
  tex.onUpdate = () => {
    tex.onUpdate = null;
    const src = tex.image;
    if (!src) return;
    const { width, height } = src;
    if (typeof src.getContext === 'function') src.width = src.height = 0;
    tex.image = { width, height, data: null };
  };
  return tex;
}

/**
 * Marks a canvas texture as live: its canvas is drawn again after it is first shown (a scoreboard, a price card, a
 * board that fills in), so releaseCanvases leaves it alone. Call it where the texture is made.
 */
export function liveCanvas(tex) {
  tex.userData.liveCanvas = true;
  return tex;
}

/** Draws to a released canvas since load, as { what, at }: a texture that was never marked live (liveCanvas). The unlock check fails on any. */
export const lateCanvasDraws = [];
/** How many canvases releaseCanvases has freed and their bytes (4 a pixel). */
export const released = { canvases: 0, bytes: 0 };
const TRACKED = new WeakSet(), GROUPS = new WeakMap();
/** What a kept 2D context is watched for after its canvas is released. */
const DRAWS = ['fillRect', 'clearRect', 'fillText', 'strokeText', 'drawImage', 'putImageData', 'fill', 'stroke'];
const isCanvas = (im) => !!im && typeof im.getContext === 'function';

function late(tex, how) {
  if (tex.userData.lateCanvas) return;
  tex.userData.lateCanvas = true;
  const at = (new Error().stack || '').split('\n').slice(3, 7).map((l) => l.trim().replace(/^at\s+/, '').replace(/\(?https?:\/\/[^/]+\//, '(')).join(' < ');
  lateCanvasDraws.push({ what: how + ' ' + (tex.name || tex.image?.width + 'x' + tex.image?.height), at });
  console.warn('[canvas] a released canvas was used again (' + how + '): mark its texture liveCanvas. ' + at);
}

function release(group) {
  const cv = group.cv, { width, height } = cv;
  released.canvases++;
  released.bytes += width * height * 4;
  let held = null;
  try { held = cv.getContext('2d'); } catch {}
  if (held) for (const k of DRAWS) {
    const f = held[k];
    if (typeof f === 'function') held[k] = function (...a) { late(group.all[0], k); return f.apply(this, a); };
  }
  cv.width = cv.height = 0;
  let spare = null;
  cv.getContext = (...a) => {
    late(group.all[0], 'getContext');
    spare ??= Object.assign(document.createElement('canvas'), { width: 1, height: 1 });
    return spare.getContext(...a);
  };
  for (const tex of group.all) {
    tex.image = { width, height, data: null, getContext: cv.getContext };
    Object.defineProperty(tex, 'needsUpdate', { configurable: true, set(v) { if (v) late(tex, 'needsUpdate'); } });
  }
}

/**
 * Frees the 2D canvas behind each of `textures` once every texture drawn from that canvas is on the GPU (uploadOnce,
 * for a whole scene): the canvas shrinks to nothing, so the art isn't held twice. Not a texture marked liveCanvas, nor
 * any canvas one of those shares. A released texture ignores a later `needsUpdate`, its canvas hands out a spare
 * context and a context kept from before is watched, each use reported once (lateCanvasDraws), so a canvas that should have been live keeps its first picture
 * instead of breaking. A lost context can't re-upload them: the caller reloads on one (core/loading.js guardContext).
 */
export function releaseCanvases(renderer, textures) {
  for (const tex of textures) {
    const cv = tex.image;
    if (TRACKED.has(tex) || !isCanvas(cv) || !cv.width || tex.isVideoTexture) continue;
    TRACKED.add(tex);
    let group = GROUPS.get(cv);
    if (!group) GROUPS.set(cv, (group = { cv, all: [], left: new Set(), live: false, done: false }));
    if (group.done) continue;
    group.all.push(tex);
    if (tex.userData.liveCanvas) group.live = true;
    const p = renderer.properties.get(tex);
    if (p.__webglTexture && p.__version === tex.version) continue;
    group.left.add(tex);
    const then = tex.onUpdate;
    tex.onUpdate = (...a) => {
      tex.onUpdate = then;
      then?.(...a);
      group.left.delete(tex);
      if (group.left.size || group.live || group.done || tex.image !== cv) return;
      group.done = true;
      release(group);
    };
  }
}
