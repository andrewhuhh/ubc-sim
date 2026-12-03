import * as THREE from 'three';
import { CEDAR_DECKS, MEET_CARS, TRIALS } from './trialroutes.js';
import { heightAt } from '../../world/terrain.js';
import { colliders, ARCH, POST } from '../../world/colliders.js';
import { merge } from '../kit/clubkit.js';
import { paintMaterial } from '../../render/paint.js';

export function prepareRaces(data) {
  const line = TRIALS.find((r) => r.id === 'canopy');
  const clearings = [...MEET_CARS.map((c) => [c.x, c.z, 3]), ...line.gates.map(([x, z]) => [x, z, 3.5])];
  data.clearings = [...(data.clearings || []), ...clearings];
  data.trees = data.trees.filter(([x, z]) => !clearings.some(([cx, cz, r]) => Math.hypot(x - cx, z - cz) < r));
  data.vehicles.loan = MEET_CARS;
  const cars = data.vehicles.car;
  data.vehicles.car = cars.flatMap((_, i) => i % 3 ? [] : MEET_CARS.some((c) => Math.hypot(c.x - cars[i], c.z - cars[i + 1]) < 4) ? [] : cars.slice(i, i + 3));
}

export function buildRaceWorld(scene) {
  const parts = [];
  for (const [x, z, top] of CEDAR_DECKS) {
    for (let i = 0; i < 8; i++) parts.push([new THREE.BoxGeometry(0.49, 0.22, 4).translate(x - 1.75 + i * 0.5, top - 0.11, z), i % 2 ? '#846748' : '#957858']);
    colliders.box(x, z, 2, 2, top - 0.22, top, ARCH);
    for (const sx of [-1.6, 1.6]) for (const sz of [-1.6, 1.6]) {
      const y = heightAt(x + sx, z + sz), h = top - y;
      parts.push([new THREE.BoxGeometry(0.24, h, 0.24).translate(x + sx, y + h / 2, z + sz), '#69513b']);
      colliders.box(x + sx, z + sz, 0.12, 0.12, y, top - 0.22, POST);
    }
    parts.push([new THREE.BoxGeometry(4, 0.2, 0.2).translate(x, top - 0.5, z - 1.6), '#69513b']);
    parts.push([new THREE.BoxGeometry(4, 0.2, 0.2).translate(x, top - 0.5, z + 1.6), '#69513b']);
  }
  const material = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
  const decks = new THREE.Mesh(merge(parts), material);
  decks.name = 'cedar-practice-decks';
  decks.castShadow = decks.receiveShadow = true;
  scene.add(decks);
  return material;
}
