import { store } from './store.js';

const query = new URLSearchParams(location.search);
const param = query.get('touch');
const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

export const TOUCH = param != null ? param !== '0' : coarse && navigator.maxTouchPoints > 0;

/**
 * The iPhone and iPad boot profile (`?ios=1` forces it on any device, `?ios=0` turns it off), settled before anything
 * loads: WebKit ends a page on its peak memory, so the load there links its shaders a few at a time instead of all at
 * once and uploads the warm-up draw a small slice a task (core/perf.js). Everything still loads before Play.
 */
const iosParam = query.get('ios');
export const IOS_BOOT = iosParam != null ? iosParam !== '0' : /\b(iPhone|iPad|iPod)\b/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/**
 * The canvas-release trial (AGA-294): on the iOS boot profile half of browsers free static canvases after upload
 * (core/perf.js) and half keep them, picked once per browser and kept in localStorage, so the load, crash and play
 * rows can be read per arm. 'fc1' frees, 'fc0' keeps, '' off the profile; `?freecanvas=1|0` forces an arm. Boot
 * reports and play samples carry it after the GPU's name, load failures at the end of their detail.
 */
const armParam = query.get('freecanvas');
function canvasArm() {
  if (armParam != null) return armParam !== '0' ? 'fc1' : 'fc0';
  let arm = store.get('fc', null);
  if (arm !== 'fc1' && arm !== 'fc0') store.set('fc', (arm = Math.random() < 0.5 ? 'fc1' : 'fc0'));
  return arm;
}
export const CANVAS_ARM = IOS_BOOT ? canvasArm() : armParam != null && armParam !== '0' ? 'fc1' : '';

export const TIERS = ['low', 'medium', 'high', 'ultra'];

/**
 * Every graphics knob per preset; QUALITY is one of these plus the player's overrides. `level` is the preset's index
 * in TIERS. Effects scale with `ao`, `atmosphere`, `decals` and `ambient` (0 off, 1 to 3 rising cost) rather than guessing from
 * the device. `decor` scales build-time dressing (canopy-map trees, shrubs, understory, yard clutter) and `traffic` the
 * scheduled cars, both as fractions of High. `shadows` 0 turns the sun's shadow off; `post` 0 skips the paint
 * post-process's bloom and AO passes. `farDraw` is the distance in metres past which the far building shell and the
 * landmarks fade out and stop drawing. `art` scales the resolution of build-time canvas art (sign and pylon atlases,
 * stall papers). The fields in BAKED only change on a reload.
 */
export const PRESETS = {
  low: {
    antialias: false, msaa: 0, maxPixelRatio: 1, pixelBudget: 0.8e6, shadows: 0, shadowMap: 1024, post: 0, lights: 4,
    treeNear: 35, treeFar: 100, lampNear: 45, lampFar: 180, yardCells: 1, markRange: 140, fernFar: 20,
    grassStep: 1.4, grassBlades: 3, grassNearBlades: 2, crowd: 24, visitors: 12, npcNear: 22, traffic: 0.5, decor: 0.4,
    farDraw: 700, terrainError: 0.7, scale: 'auto', ao: 0, atmosphere: 0, decals: 0, ambient: 0, art: 0.5,
  },
  medium: {
    antialias: false, msaa: 0, maxPixelRatio: 1.5, pixelBudget: 1.1e6, shadows: 0, shadowMap: 1024, post: 1, lights: 6,
    treeNear: 45, treeFar: 130, lampNear: 60, lampFar: 250, yardCells: 1, markRange: 170, fernFar: 28,
    grassStep: 1, grassBlades: 4, grassNearBlades: 3, crowd: 40, visitors: 22, npcNear: 30, traffic: 0.7, decor: 0.6,
    farDraw: 1000, terrainError: 0.45, scale: 'auto', ao: 1, atmosphere: 1, decals: 1, ambient: 1, art: 1,
  },
  high: {
    antialias: true, msaa: 4, maxPixelRatio: 2, pixelBudget: 3.7e6, shadows: 1, shadowMap: 2048, post: 1, lights: 12,
    treeNear: 70, treeFar: 180, lampNear: 90, lampFar: 400, yardCells: 2, markRange: 280, fernFar: 46,
    grassStep: 0.5, grassBlades: 5, grassNearBlades: 5, crowd: 90, visitors: 56, npcNear: 50, traffic: 1, decor: 1,
    farDraw: 1400, terrainError: 0.2, scale: 'auto', ao: 2, atmosphere: 2, decals: 2, ambient: 2, art: 1,
  },
  ultra: {
    antialias: true, msaa: 2, maxPixelRatio: 2, pixelBudget: 3.7e6, shadows: 1, shadowMap: 4096, post: 1, lights: 16,
    treeNear: 100, treeFar: 260, lampNear: 120, lampFar: 550, yardCells: 3, markRange: 380, fernFar: 64,
    grassStep: 0.4, grassBlades: 6, grassNearBlades: 6, crowd: 120, visitors: 72, npcNear: 70, traffic: 1, decor: 1.25,
    farDraw: 2000, terrainError: 0.12, scale: 'auto', ao: 3, atmosphere: 3, decals: 3, ambient: 3, art: 1,
  },
};

/**
 * The memory floor for a phone that crashed loading (the shell sets the `lean` key), for an iPhone or iPad on Auto (the
 * iOS boot profile: picking a preset in Display leaves it from the next load) or `?lean=1` (`?lean=0` turns it off): Low with sparser
 * crowds and grass, shorter draw distances, a smaller render target and lower-resolution canvas art. Settled at boot,
 * before the renderer and world exist (again in setProbedTier, after the shell's crash check), never mid-session; it
 * keeps Low's baked fields (`terrainError`, `decor`) so the baked world chunks still apply. On the iOS boot profile it
 * is also `lite` (IOS_LITE_FIELDS; the far facade arrays at half size, buildings/buildings.js).
 */
const leanKey = (preset = store.get('graphics', null)?.preset ?? 'auto') => {
  const p = query.get('lean');
  if (p != null) return p === '1';
  return store.get('lean', false) === true || (IOS_BOOT && !TIERS.includes(query.get('quality')) && preset === 'auto');
};
export let LEAN = leanKey();
/**
 * On top of LEAN_FIELDS for the iOS boot profile on Lean (QUALITY.lite): canvas art drawn smaller still, and Low's
 * pixel budget, since a phone's render targets are small beside its geometry and textures (about 21 bytes a pixel).
 */
const IOS_LITE_FIELDS = { art: 0.25, pixelBudget: 0.8e6 };
const LEAN_FIELDS = {
  pixelBudget: 0.45e6, treeNear: 25, treeFar: 70, lampNear: 30, lampFar: 120, markRange: 90, fernFar: 12, farDraw: 450,
  grassStep: 2, grassBlades: 2, grassNearBlades: 1, crowd: 10, visitors: 6, npcNear: 16, traffic: 0.3, art: 0.35,
};

/** The preset Auto uses until the device has a benchmark result, when the GPU probe knows nothing better. */
export const FALLBACK = TOUCH ? 'medium' : 'high';

const tierOf = (fields) => (q) => TIERS.find((t) => fields.every((k) => PRESETS[t][k] === q[k])) || q.tier;
const tierItem = (fields) => ({ options: TIERS, value: tierOf(fields), fields: (t) => Object.fromEntries(fields.map((k) => [k, PRESETS[t][k]])) });
const SHADOW_MAPS = { low: 1024, high: 2048, ultra: 4096 };

/**
 * The Advanced items: each sets a group of QUALITY fields. A save's `over` maps an item to an option, and choosing a
 * preset clears them. `reload` items set BAKED fields.
 */
/** The draw distances (the view item). */
const VIEW = ['treeNear', 'treeFar', 'lampNear', 'lampFar', 'fernFar', 'markRange', 'farDraw'];
/** Auto's floor below Low (core/perf.js onFloor) keeps this share of each draw distance for the rest of the session. */
export const FLOOR_VIEW = 0.6;

/** The draw distances of q at Auto's floor. */
export function floorView(q) {
  return Object.fromEntries(VIEW.map((k) => [k, q[k] * FLOOR_VIEW]));
}

export const ITEMS = {
  scale: { options: ['auto', '100', '75', '50'], value: (q) => q.scale, fields: (v) => ({ scale: v }) },
  aa: { reload: true, options: ['off', 'on'], value: (q) => (q.msaa ? 'on' : 'off'), fields: (v) => ({ antialias: v === 'on', msaa: v === 'on' ? 4 : 0 }) },
  shadows: { reload: true, options: ['off', 'low', 'high', 'ultra'], value: (q) => (q.shadows ? Object.keys(SHADOW_MAPS).find((k) => SHADOW_MAPS[k] === q.shadowMap) || 'high' : 'off'), fields: (v) => (v === 'off' ? { shadows: 0 } : { shadows: 1, shadowMap: SHADOW_MAPS[v] }) },
  post: { reload: true, options: ['off', 'on'], value: (q) => (q.post ? 'on' : 'off'), fields: (v) => ({ post: v === 'on' ? 1 : 0 }) },
  lights: { reload: true, options: ['4', '6', '12', '16'], value: (q) => String(q.lights), fields: (v) => ({ lights: Number(v) }) },
  view: tierItem(VIEW),
  grass: { reload: true, ...tierItem(['grassStep', 'grassBlades', 'grassNearBlades']) },
  crowd: tierItem(['crowd', 'visitors', 'npcNear']),
  traffic: tierItem(['traffic']),
  decor: { reload: true, ...tierItem(['decor']) },
};

/** The per-device save: { preset: 'auto' or a tier, over: { item: option } (see ITEMS), bench: { tier, ms, at } }. */
export function graphicsSave() {
  const g = store.get('graphics', null) || {};
  return {
    preset: g.preset === 'auto' || TIERS.includes(g.preset) ? g.preset : 'auto',
    over: g.over && typeof g.over === 'object' ? g.over : {},
    bench: TIERS.includes(g.bench?.tier) ? g.bench : null,
  };
}

/** ?quality=<tier> pins a preset with no overrides, for profiling. */
export const PINNED = TIERS.includes(query.get('quality')) ? query.get('quality') : null;

/** The tier a save resolves to: the chosen preset, else Auto's benchmark result, else the GPU probe's tier, else the device fallback. */
let probed = null;

export function resolvedTier(g = graphicsSave(), lean = LEAN) {
  if (lean) return 'low';
  return PINNED || (g.preset !== 'auto' ? g.preset : g.bench?.tier || probed || FALLBACK);
}

/**
 * Sets the tier Auto uses before the device has a benchmark (core/gpuprobe.js, from the shell) and re-resolves
 * QUALITY and BOOT in place. Only before the renderer and world exist: nothing has read the baked fields yet.
 */
export function setProbedTier(tier) {
  probed = TIERS.includes(tier) ? tier : null;
  LEAN = leanKey();
  const q = resolveQuality();
  Object.assign(QUALITY, q);
  Object.assign(BOOT, q);
}

/**
 * The QUALITY a save resolves to: its tier's preset with the save's overrides on top. `lean` is the memory floor this
 * page booted with; needsReload passes the one the save's next load would take.
 */
export function resolveQuality(g = graphicsSave(), lean = LEAN) {
  const tier = resolvedTier(g, lean);
  const q = { ...PRESETS[tier], tier, level: TIERS.indexOf(tier), rev: 0, lean };
  q.lite = lean && IOS_BOOT;
  if (lean) return Object.assign(q, LEAN_FIELDS, q.lite ? IOS_LITE_FIELDS : null);
  if (!PINNED) for (const [k, v] of Object.entries(g.over)) if (ITEMS[k]?.options.includes(v)) Object.assign(q, ITEMS[k].fields(v));
  return q;
}

/** What every system reads. Live changes mutate this object in place, so read QUALITY.x when it's needed, not a copy. */
export const QUALITY = resolveQuality();

/**
 * The canvas's pixel ratio: the display's, under the tier's cap and pixel budget. The iOS boot profile caps at 2 or
 * more on every tier, so the budget sets it: a phone's screen is few CSS pixels, and a ratio of 1 on it reads as blocks.
 */
export function pixelRatio() {
  const budget = Math.sqrt(QUALITY.pixelBudget / Math.max(1, innerWidth * innerHeight));
  return Math.min(devicePixelRatio || 1, IOS_BOOT ? Math.max(2, QUALITY.maxPixelRatio) : QUALITY.maxPixelRatio, Math.max(1, budget));
}

/** The values QUALITY booted with. Fields the renderer or the world bakes in at boot only change on a reload. */
export const BOOT = { ...QUALITY };
/**
 * Fields a live change would recompile shaders or rebuild render targets or world content for, so they apply on reload
 * only, through the loader's warm-up: the tier (clouds pick a material per tier), shadows and their map size (every
 * lit program), the post chain and contact AO (passes and targets), ambient motes, the context's antialiasing and MSAA,
 * the light count and the build-time grass, decoration, yards and terrain. The rest are uniforms, the render scale or
 * draw distances, and apply at once.
 */
const BAKED = ['tier', 'level', 'lean', 'lite', 'art', 'shadows', 'shadowMap', 'post', 'ao', 'ambient', 'antialias', 'msaa', 'lights', 'grassStep', 'grassBlades', 'grassNearBlades', 'decor', 'yardCells', 'terrainError'];
const POOLED = ['crowd', 'visitors'];

export function saveGraphics(g) {
  store.set('graphics', g);
}

/** Puts a save into QUALITY in place, bumping `rev` so distance-based systems refill. Baked fields keep their boot value. */
export function applyGraphics(g = graphicsSave()) {
  const next = resolveQuality(g);
  for (const k of BAKED) next[k] = BOOT[k];
  Object.assign(QUALITY, next, { rev: QUALITY.rev + 1 });
}

/** Whether the save differs from what this page booted with in anything that only a reload applies. */
export function needsReload(g = graphicsSave()) {
  const next = resolveQuality(g, leanKey(g.preset));
  return BAKED.some((k) => next[k] !== BOOT[k]) || POOLED.some((k) => next[k] > BOOT[k]);
}
