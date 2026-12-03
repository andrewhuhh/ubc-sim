import * as THREE from 'three';
import { frame, merge, block, post, solid, signTexture } from '../activities/kit/clubkit.js';
import { mapIcon } from '../ui/maptiles.js';
import { paintMaterial, readable } from '../render/paint.js';
import { addEmitter } from '../render/emitters.js';
import { slopeAt } from './terrain.js';
import { isClear, nearestPath } from './clear.js';
import { propMaterial } from '../activities/kit/socialkit.js';
import { bindings as K } from '../core/bindings.js';
import { DISTRICT, DISTRICTS, districtOpen, travel, takeArrival } from '../core/district.js';
import { stat } from '../core/stats.js';

export const STOPS = {
  ubc: { id: 'ubc-exchange', name: 'UBC Exchange', at: [-300, -585], to: 'downtown', line: '99 B-Line', dest: 'Downtown Vancouver', ride: 'Granville Station' },
  downtown: { id: 'granville-station', name: 'Granville Station', at: [145, -409], to: 'ubc', line: '99 B-Line', dest: 'UBC Point Grey', ride: 'UBC Exchange' },
};

const _n = new THREE.Vector3();
const REACH = 3.2;

export class Transit {
  constructor(ctx) {
    this.ctx = ctx;
    this.stop = STOPS[DISTRICT];
    this.running = districtOpen(this.stop.to);
    this.near = false;
    this.riding = false;
    const [x, z] = this.spot(this.stop.at);
    const path = nearestPath(x, z, 40);
    const heading = path ? Math.atan2(path.px - x, path.pz - z) : 0;
    const f = frame([x, z], (heading * 180) / Math.PI), y = f.o.y;
    const parts = [
      [block(f, 0, 0, 0.28, 0.12, 0.28, y), '#5c6065'],
      [post(f.o.x, y, y + 3.1, f.o.z, 0.05), '#002145'],
      [block(f, 0, 0, 0.5, 0.5, 0.06, y + 2.65), '#0b6bb5'],
      [block(f, -2.1, 0.6, 3.2, 0.1, 1.5, y + 2.5), '#e8eef3'],
      ...[-3.6, -0.6].map((dx) => [post(f.pt(dx, 1.3).x, y, y + 2.5, f.pt(dx, 1.3).z, 0.05), '#002145']),
      ...[-3.6, -0.6].map((dx) => [post(f.pt(dx, -0.1).x, y, y + 2.5, f.pt(dx, -0.1).z, 0.05), '#002145']),
      [block(f, -2.1, -0.1, 3.0, 1.1, 0.05, y + 0.1), '#b5d3e6'],
      [block(f, -2.1, 0.4, 2.4, 0.08, 0.5, y + 0.45), '#8a6440'],
    ];
    const lamp = f.pt(-2.1, 0.6);
    addEmitter({ x: lamp.x, y: y + 2.35, z: lamp.z, color: '#e8f0ff', power: 0.9, range: 7, floor: y, pool: 2.6, halo: 0.6, rank: 1.2 });
    this.stand = f;
    this.at = [x, z];
    solid(f, 0, 0, 0.3, 0.3, y - 0.2, y + 3);
    const mesh = new THREE.Mesh(merge(parts), propMaterial());
    mesh.castShadow = mesh.receiveShadow = true;
    ctx.scene.add(mesh);
    const dest = DISTRICTS[this.stop.to].name;
    const mat = readable(paintMaterial(new THREE.MeshStandardMaterial({ map: signTexture('#0b6bb5', '#ffffff', '#ffffff', [[this.stop.line, 44], this.running ? ['to ' + dest, 24] : ['Service suspended', 24], ['Bus stop', 22, '#cfe6f6']]), roughness: 0.8 })));
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.875), mat);
    const sp = f.pt(0, 0.06), bp = f.pt(0, -0.06);
    sign.position.set(sp.x, y + 3.55, sp.z);
    sign.rotation.y = heading;
    ctx.scene.add(sign);
    const back = sign.clone();
    back.position.set(bp.x, y + 3.55, bp.z);
    back.rotation.y = heading + Math.PI;
    ctx.scene.add(back);
    this.materials = [mesh.material, mat];
    mapIcon(ctx.mapTiles, x, z, (g, ix, iy) => {
      g.fillStyle = '#0b6bb5';
      g.font = '800 11px system-ui, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('B', ix, iy + 0.5);
    });
    this.place = { name: this.stop.name + ' bus stop', x, z, kind: 'transit' };
    this.veil = document.createElement('div');
    this.veil.id = 'transit-veil';
    this.veil.hidden = true;
    this.veil.style.cssText = 'position:fixed;inset:0;z-index:50;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;background:#0b6bb5;color:#fff;font:700 22px system-ui,sans-serif;opacity:0;transition:opacity .6s';
    document.body.append(this.veil);
  }

  spot([ax, az]) {
    const ok = (x, z) => isClear(x, z, 2.6) && this.ctx.open(x, z, 1.8) && this.ctx.open(x - 2, z, 1.2) && slopeAt(x, z, _n).y > 0.93;
    for (let d = 0; d <= 90; d += 1) {
      const n = Math.max(1, Math.ceil(d * 3));
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2, x = ax + Math.cos(a) * d, z = az + Math.sin(a) * d;
        if (ok(x, z)) return [x, z];
      }
    }
    return [ax, az];
  }

  get front() {
    const f = this.stand, p = f.pt(-2.1, 2.6);
    return { x: p.x, z: p.z, heading: f.h + Math.PI };
  }

  arrival() {
    return takeArrival() === STOPS[DISTRICT].id ? this.front : null;
  }

  get prompt() {
    if (!this.near || this.riding || this.ctx.board) return '';
    return this.running ? K.hint('interact') + ' Take the ' + this.stop.line + ' to ' + this.stop.dest : 'The ' + this.stop.line + ' to ' + this.stop.dest + ' is suspended for now';
  }

  act() {
    if (this.ctx.board || !this.near || this.ctx.busy?.()) return false;
    return this.ride();
  }

  ride() {
    if (!this.running || this.riding) return false;
    this.riding = true;
    stat('bus.ride');
    this.ctx.sound.chime?.([523, 659, 784]);
    this.veil.innerHTML = '<div>' + this.stop.line + ' to ' + this.stop.dest + '</div><div style="font-size:14px;font-weight:500;opacity:.8">Next stop: ' + this.stop.ride + '</div>';
    this.veil.hidden = false;
    requestAnimationFrame(() => { this.veil.style.opacity = '1'; });
    setTimeout(() => travel(this.stop.to, STOPS[this.stop.to].id), 2600);
    return true;
  }

  update() {
    const P = this.ctx.player;
    const d = Math.hypot(this.at[0] - P.pos.x, this.at[1] - P.pos.z);
    this.near = d < REACH + 2 && Math.abs(P.pos.y - this.stand.o.y) < 2.5 && !P.riding && !P.driving && !P.swimming;
  }
}
