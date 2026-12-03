import * as THREE from 'three';

const C = (h) => new THREE.Color(h);

/**
 * The look's shared constants, one place for every effect (see docs/LOOK.md). Sky, fog, contact occlusion and surface
 * variation read these instead of picking their own numbers. The per-look post-process values (bloom threshold,
 * contrast, saturation, vignette) live with each look in `looks.js`.
 */
export const STYLE = {
  /** Sky and light colours by time of day; `sky.js` blends them from the sun's elevation and the weather. */
  palette: {
    dayTop: C('#3a6a9c'), dayHor: C('#b4c3cd'), nightTop: C('#0b1430'), nightHor: C('#243352'),
    sunset: C('#e8875a'), greyDay: C('#9aa3ab'), greyNight: C('#1f2633'),
    sunLow: C('#ff9d5c'), sunHigh: C('#fff0dc'), moon: C('#b4c6ec'), moonDisc: C('#e8edf7'),
    hemiDay: C('#c3d3e2'), hemiNight: C('#52668f'), groundDay: C('#59654a'), groundNight: C('#2b3328'),
    cloudDay: C('#eef0ef'), cloudDayDark: C('#77818c'), cloudDusk: C('#f5b48a'), cloudNight: C('#3d4862'), cloudNightDark: C('#161c29'),
  },
  /** Fog start and end distances in metres per weather; blended in log space. */
  fog: { clear: [220, 1900], cloudy: [190, 1600], fog: [15, 240], rain: [190, 1650], snow: [180, 1550] },
  /**
   * Contact occlusion: strength per QUALITY.ao, the weights of the ground-contact, inner-corner and underside terms,
   * how much of it darkens direct light (the rest darkens sky light only), and the darkest it gets.
   */
  ao: { strength: [0, 0.85, 1, 1.1], contact: 1.15, corner: 0.4, under: 0.45, direct: 0.55, max: 0.8 },
  /**
   * Surface variation: world-space noise at a broad (metres per cycle) and a fine scale, the value swing (fraction of
   * albedo), the warm/cool hue swing, and the roughness swing. Kept small so nothing reads as a flat tile without
   * looking dirty.
   */
  vary: { broad: 23, fine: 4.7, value: 0.06, hue: 0.025, rough: 0.08 },
};
