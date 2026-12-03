import * as THREE from 'three';
import { QUALITY } from '../core/quality.js';

const AMOUNT = [0, 0.7, 1, 1];

/** How much weathering (wall grime and rain streaks, gum and oil spots) to draw: 0 on Low, set from the sky each frame. */
export const WEATHERING = { uWeather: { value: new THREE.Vector2() } };

export const WEATHER_DECL = '#ifndef UBC_WEATHER\n#define UBC_WEATHER\nuniform vec2 uWeather;\n#endif';

export function updateWeathering() {
  WEATHERING.uWeather.value.x = AMOUNT[QUALITY.decals || 0] ?? 1;
}
