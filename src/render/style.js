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
  /**
   * Sky and bounce light (the hemisphere ambient; no extra lights). `level` scales it at day, dusk and night; `follow`
   * is how far its sky colour takes the live sky's hue; `bounce` is the ground albedo that throws sunlight back up onto
   * walls and undersides; `glow` is the city's sky glow at night, which cloud reflects down (`glowCloud`) and the
   * ground returns (`glowGround`); `snow` raises the ground's bounce under snow; `lamp` is the share of street-lamp
   * light bounced onto any face within `lampReach` metres of the ground.
   */
  ambient: {
    level: { day: 1.05, dusk: 1.2, night: 1.6 }, follow: 0.5, bounce: 0.1,
    glow: C('#383242'), glowCloud: 2, glowGround: 0.35, snow: 1.5, lamp: 0.35, lampReach: 10,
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
  /**
   * Atmosphere: aerial perspective (e-folding distance in metres, how far it pulls toward the air colour, and how much
   * saturation it takes away), the sun-side glow of the air, low mist (top height in world metres, how fast it thins
   * above that, its distance scale, and its amount at dawn, at night, in fog and in rain), golden-hour light shafts
   * and the night bloom boost on lamps and lit windows.
   */
  atmosphere: {
    aerial: 900, aerialMix: 0.45, desat: 0.3, sunGlow: 0.5,
    mistTop: 8, mistFogTop: 90, mistFall: 6, mistDist: 180, mist: { dawn: 0.35, night: 0.15, fog: 0.55, rain: 0.12 },
    shafts: 0.5, nightBloom: 0.5,
  },
  /**
   * Colour grading after tone mapping: a channel gain and a saturation for each time of day and season. Gains are
   * normalised to keep luminance, so grading shifts hue and never darkens nights.
   */
  grade: {
    day: [[1, 1, 1], 1], golden: [[1.06, 1.0, 0.9], 1.08], night: [[0.93, 0.98, 1.08], 0.88],
    spring: [[0.99, 1.02, 0.99], 1.03], summer: [[1.03, 1.01, 0.96], 1.04], fall: [[1.04, 0.99, 0.93], 1.03], winter: [[0.97, 0.99, 1.05], 0.92],
  },
};
