const param = new URLSearchParams(location.search).get('touch');
const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

export const TOUCH = param != null ? param !== '0' : coarse && navigator.maxTouchPoints > 0;

export const QUALITY = TOUCH
  ? { antialias: false, maxPixelRatio: 1.5, pixelBudget: 1.1e6, shadowMap: 1024, msaa: 0, grassStep: 1, grassBlades: 4, crowd: 40, visitors: 22, npcNear: 30, treeNear: 45, treeFar: 130, lampNear: 60, lampFar: 250, yardCells: 1, lights: 6, terrainError: 0.45, defaults: { shadows: false, paint: false } }
  : { antialias: true, maxPixelRatio: 2, pixelBudget: Infinity, shadowMap: 2048, msaa: 4, grassStep: 0.5, grassBlades: 5, crowd: 90, visitors: 56, npcNear: 50, treeNear: 70, treeFar: 180, lampNear: 90, lampFar: 400, yardCells: 2, lights: 12, terrainError: 0.2, defaults: {} };

export function pixelRatio() {
  const budget = Math.sqrt(QUALITY.pixelBudget / Math.max(1, innerWidth * innerHeight));
  return Math.min(devicePixelRatio || 1, QUALITY.maxPixelRatio, Math.max(1, budget));
}
