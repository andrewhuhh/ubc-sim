import * as THREE from 'three';
import { heightAt, GROUND } from '../../world/terrain.js';
import { paintMaterial, readable } from '../../render/paint.js';

const ground = (x, z) => heightAt(x, z) + GROUND;
const ink = '#234843', chalk = '#eee9d8', orange = '#c76a38';

export class Meetups {
  constructor(scene, routes) {
    this.routes = routes;
    this.materials = [];
    const material = (color) => {
      const m = paintMaterial(new THREE.MeshStandardMaterial({ color, roughness: 0.95 }));
      this.materials.push(m);
      return m;
    };
    const paint = material(chalk), wood = material(ink), cone = material(orange);
    this.ringMat = new THREE.MeshBasicMaterial({ color: chalk, transparent: true, opacity: 0.85, side: THREE.DoubleSide });
    this.materials.push(this.ringMat);
    const box = (group, w, h, d, x, y, z, mat) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      mesh.position.set(x, y, z);
      group.add(mesh);
      return mesh;
    };
    for (const route of routes) {
      const start = route.gates[0], hidden = route.def.hidden;
      const group = new THREE.Group();
      group.position.copy(start.p);
      group.rotation.y = start.h;
      scene.add(group);
      const width = hidden ? 1.2 : route.def.vehicle === 'car' ? 7 : 3;
      box(group, width, 0.035, 0.18, 0, 0.045, 0, paint);
      const sx = hidden ? 1 : width / 2 + 1.1;
      const sy = ground(start.p.x + start.R.x * sx, start.p.z + start.R.z * sx) - start.p.y;
      const scale = hidden ? 0.55 : 1;
      const stand = new THREE.Group();
      stand.position.set(sx, sy, -1.2);
      if (route.def.meetup) {
        const [x, z] = route.def.meetup;
        const dx = x - start.p.x, dz = z - start.p.z;
        stand.position.set(dx * start.R.x + dz * start.R.z, ground(x, z) - start.p.y, dx * start.F.x + dz * start.F.z);
      }
      stand.rotation.y = Math.PI;
      stand.scale.setScalar(scale);
      group.add(stand);
      for (const x of [-0.5, 0.5]) {
        const leg = box(stand, 0.07, 1.5, 0.07, x, 0.7, 0, wood);
        leg.rotation.x = -0.13;
        const back = box(stand, 0.07, 1.5, 0.07, x, 0.7, -0.35, wood);
        back.rotation.x = 0.25;
      }
      const canvas = document.createElement('canvas');
      canvas.width = 768;
      canvas.height = 640;
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      const mat = readable(paintMaterial(new THREE.MeshStandardMaterial({ map: texture, roughness: 0.9 })));
      this.materials.push(mat);
      box(stand, 1.22, 1.02, 0.07, 0, 1.03, 0.03, mat);
      route.board = { canvas, texture };
      this.board(route);
      route.markers = [];
      route.gates.forEach((gate, i) => {
        if (hidden) {
          const marker = new THREE.Mesh(new THREE.TorusGeometry(route.def.radius || 2.4, 0.045, 5, 32), this.ringMat);
          marker.position.copy(gate.p);
          marker.rotation.y = gate.h;
          marker.visible = false;
          scene.add(marker);
          route.markers.push(marker);
          return;
        }
        const shape = new THREE.Shape();
        shape.moveTo(0, 1.8);
        shape.lineTo(-0.75, 0.45);
        shape.lineTo(-0.25, 0.45);
        shape.lineTo(-0.25, -1.1);
        shape.lineTo(0.25, -1.1);
        shape.lineTo(0.25, 0.45);
        shape.lineTo(0.75, 0.45);
        shape.closePath();
        const geometry = new THREE.ShapeGeometry(shape);
        const pos = geometry.attributes.position;
        const next = route.gates[i + 1] || (route.def.loop ? start : null);
        const forward = next ? next.p.clone().sub(gate.p).setY(0).normalize() : gate.F;
        const right = new THREE.Vector3(forward.z, 0, -forward.x);
        for (let j = 0; j < pos.count; j++) {
          const across = pos.getX(j), along = pos.getY(j);
          const x = gate.p.x + right.x * across + forward.x * along;
          const z = gate.p.z + right.z * across + forward.z * along;
          pos.setXYZ(j, x, ground(x, z) + 0.055, z);
        }
        geometry.computeVertexNormals();
        const arrow = new THREE.Mesh(geometry, paint);
        arrow.material.side = THREE.DoubleSide;
        scene.add(arrow);
        for (const side of [-1, 1]) {
          const x = gate.p.x + gate.R.x * width * side / 2;
          const z = gate.p.z + gate.R.z * width * side / 2;
          box(scene, 0.16, 0.06, 0.3, x, ground(x, z) + 0.05, z, paint).rotation.y = gate.h;
        }
      });
      if (route.def.vehicle === 'car') {
        for (const side of [-1, 1]) for (const behind of [0, 5, 10]) {
          const x = start.p.x + start.R.x * side * 4.7 - start.F.x * behind;
          const z = start.p.z + start.R.z * side * 4.7 - start.F.z * behind;
          const marker = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.48, 8), cone);
          marker.position.set(x, ground(x, z) + 0.24, z);
          scene.add(marker);
        }
      }
    }
  }

  board(route, entries = null, format = String) {
    const { canvas, texture } = route.board, g = canvas.getContext('2d');
    g.fillStyle = ink;
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.strokeStyle = chalk;
    g.lineWidth = 3;
    g.strokeRect(25, 25, 718, 590);
    g.fillStyle = chalk;
    g.textAlign = 'left';
    g.font = '600 27px sans-serif';
    g.fillText(route.def.hidden ? 'FOLLOW THE MARKS' : route.def.vehicle === 'car' ? 'MARINE MOTOR CLUB' : route.def.vehicle === 'bike' ? 'CAMPUS CYCLING CLUB' : 'CAMPUS RUN CLUB', 53, 82);
    g.font = '700 46px sans-serif';
    const words = route.name.split(' ');
    let line = '', y = 155;
    for (const word of words) {
      if (line && g.measureText(line + ' ' + word).width > 660) {
        g.fillText(line, 53, y);
        y += 55;
        line = word;
      } else line += (line ? ' ' : '') + word;
    }
    g.fillText(line, 53, y);
    g.font = '500 26px sans-serif';
    g.fillText(route.def.hidden ? 'PARKOUR / FUN MODE' : 'MEET HERE / READY TOGETHER', 53, 293);
    g.fillText(route.def.firstPerson ? (route.def.mode === 'fun' ? 'FUN MODE' : 'STANDARD') + ' / FIRST PERSON' : route.def.hidden ? 'START AT THE CHALK LINE' : 'START AT THE ROAD MARKS / CARS ONLY', 53, 335);
    g.font = '600 23px sans-serif';
    g.fillText('ALL-TIME / SERVER TIMES', 53, 402);
    g.font = '500 25px sans-serif';
    if (entries?.length) entries.slice(0, 3).forEach((entry, i) => {
      g.fillText((i + 1) + '  ' + String(entry.name).slice(0, 20), 53, 451 + i * 48);
      g.textAlign = 'right';
      g.fillText(format(entry.ms), 710, 451 + i * 48);
      g.textAlign = 'left';
    });
    else g.fillText(entries ? 'BE THE FIRST TO FINISH' : 'CHECK TIMES AT THE MEETUP', 53, 470);
    texture.needsUpdate = true;
  }

  update(run) {
    for (const route of this.routes) {
      if (!route.def.hidden) continue;
      route.markers.forEach((marker, i) => {
        const k = route.seq.indexOf(i);
        marker.visible = run?.route === route && run.phase !== 'wait' && k >= run.k && k < run.k + 3;
        marker.scale.setScalar(k === run?.k ? 1 : 0.85);
      });
    }
  }
}
