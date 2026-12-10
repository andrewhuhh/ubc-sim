// A client-only ring light on the local avatar for the Closet app. It adds no light to the scene and no program: the
// avatar's own material gets its own copies of paint's rim uniforms (uRim, uSkyTint), which feed the rim term every
// paint material already has, and its colour uniform lifts the front. Off, the copies follow the light kit every
// player's avatar carries (render/avatarlight.js), so the avatar draws as peers do. Peers never see the ring.
import * as THREE from 'three';
import { KIT } from './avatarlight.js';

/** Each preset: front lift (material colour, per channel), rim colour and how much rim it adds. */
export const RING = {
  off: null,
  ring: { lift: [1.45, 1.45, 1.45], rim: '#ffffff', amt: 0.9 },
  warm: { lift: [1.55, 1.35, 1.12], rim: '#ffb46b', amt: 1.1 },
  cool: { lift: [1.12, 1.28, 1.52], rim: '#8fb8ff', amt: 1.1 },
};

export class RingLight {
  constructor() {
    this.avatar = null;
    this.preset = 'off';
    this.k = 0;
    this.mat = null;
    this.u = { uRim: { value: 0 }, uSkyTint: { value: new THREE.Color() } };
    this.lift = new THREE.Color(1, 1, 1);
    this.rim = new THREE.Color(1, 1, 1);
  }

  /** Lights avatar from now on; call before its material first compiles. */
  attach(avatar) {
    this.avatar = avatar;
    this.patch();
  }

  /** Gives the avatar's material the light's uniforms before it compiles: its cache key and shader stay the same. */
  patch() {
    const m = this.avatar?.mesh?.material;
    if (!m || m === this.mat) return;
    this.mat = m;
    const base = m.onBeforeCompile, u = this.u;
    m.onBeforeCompile = (shader, renderer) => {
      base?.(shader, renderer);
      shader.uniforms.uRim = u.uRim;
      shader.uniforms.uSkyTint = u.uSkyTint;
    };
    m.color = new THREE.Color().copy(KIT.lift);
  }

  set(preset) {
    this.preset = RING[preset] ? preset : 'off';
  }

  /** Eases toward the preset over the light kit's values; call once the kit is set for the frame (updateKit). */
  update(dt) {
    this.patch();
    if (!this.mat) return;
    const P = RING[this.preset];
    if (P) {
      this.lift.setRGB(...P.lift);
      this.rim.set(P.rim);
      this.amt = P.amt;
    }
    this.k += ((P ? 1 : 0) - this.k) * (1 - Math.exp(-8 * dt));
    if (this.k < 0.002) this.k = 0;
    const k = this.k, u = this.u;
    u.uRim.value = KIT.uRim.value + k * (this.amt || 0);
    u.uSkyTint.value.copy(KIT.uSkyTint.value).lerp(this.rim, k);
    this.mat.color.copy(KIT.lift).lerp(this.lift, k);
  }
}
