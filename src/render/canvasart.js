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
