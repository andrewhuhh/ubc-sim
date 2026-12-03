// Just enough browser for the world planners to run in Node (tools/bake-map.mjs): `three` from vendor/, canvases from
// @napi-rs/canvas, fetch of relative paths from disk, and empty storage and location.
import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createCanvas } from '@napi-rs/canvas';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const THREE = pathToFileURL(path.join(ROOT, 'vendor/three.module.min.js')).href;
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, next) { return s === 'three' ? { url: '${THREE}', shortCircuit: true } : next(s, c); }`));

const store = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear(), key: () => null, length: 0 };
};
const element = () => ({ style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, append() {}, appendChild() {}, addEventListener() {}, removeEventListener() {}, setAttribute() {}, querySelector: () => null, querySelectorAll: () => [] });
Object.assign(globalThis, {
  window: globalThis,
  self: globalThis,
  devicePixelRatio: 1,
  innerWidth: 1280,
  innerHeight: 720,
  location: new URL('http://localhost/'),
  localStorage: store(),
  sessionStorage: store(),
  addEventListener() {},
  removeEventListener() {},
  matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  requestAnimationFrame: () => 0,
  document: {
    createElement: (tag) => (tag === 'canvas' ? createCanvas(1, 1) : element()),
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {},
    body: element(),
    documentElement: element(),
  },
});
if (!globalThis.navigator?.userAgent) Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'node', maxTouchPoints: 0, hardwareConcurrency: 4 }, configurable: true });
const netFetch = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  if (/^[a-z]+:/i.test(String(url))) return netFetch(url, opts);
  return new Response(fs.readFileSync(path.join(ROOT, String(url))));
};
