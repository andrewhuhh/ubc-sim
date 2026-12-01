import * as THREE from 'three';

const MAX = 8;
const fmtDist = (d) => (d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km');
const v = new THREE.Vector3();

export class Waypoints {
  constructor({ scene, camera, player, ground, sound, toast, load, save }) {
    this.ctx = { camera, player, ground, sound, toast, save };
    this.mat = new THREE.MeshBasicMaterial({ color: '#35c4ff', transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide });
    this.geo = new THREE.CylinderGeometry(1.4, 1.4, 90, 16, 1, true).translate(0, 45, 0);
    this.group = new THREE.Group();
    scene.add(this.group);
    this.layer = document.createElement('div');
    this.layer.id = 'waypoints';
    document.getElementById('hud').appendChild(this.layer);
    this.list = [];
    for (const [x, z] of load || []) this.add(x, z, true);
  }

  add(x, z, quiet) {
    if (this.list.length >= MAX) this.remove(this.list[0], true);
    const el = document.createElement('div');
    el.className = 'pin-arrow waypoint';
    el.innerHTML = '<i></i><b>Waypoint</b><span></span>';
    this.layer.appendChild(el);
    const w = { x, z, y: this.ctx.ground(x, z), mesh: new THREE.Mesh(this.geo, this.mat), el };
    w.mesh.position.set(x, w.y, z);
    this.group.add(w.mesh);
    this.list.push(w);
    this.save(quiet ? '' : 'Waypoint set');
  }

  remove(w, quiet) {
    this.list = this.list.filter((o) => o !== w);
    this.group.remove(w.mesh);
    w.el.remove();
    this.save(quiet ? '' : 'Waypoint removed');
  }

  save(msg) {
    this.ctx.save(this.list.map((w) => [Math.round(w.x * 10) / 10, Math.round(w.z * 10) / 10]));
    if (msg) this.ctx.toast(msg, 1200);
  }

  toggle(x, z, reach) {
    let hit = null, best = reach;
    for (const w of this.list) {
      const d = Math.hypot(w.x - x, w.z - z);
      if (d < best) { best = d; hit = w; }
    }
    if (hit) this.remove(hit);
    else this.add(x, z);
  }

  markers() {
    return this.list.map((w) => ({ x: w.x, z: w.z }));
  }

  update(playing) {
    const { camera: cam, player: P } = this.ctx, W = innerWidth, H = innerHeight, me = P.pos;
    const reach = P.driving ? 7 : P.riding ? 5 : 3.5;
    for (const w of this.list) {
      const d = Math.hypot(w.x - me.x, w.z - me.z);
      if (playing && d < reach && Math.abs(me.y - w.y) < 12) {
        this.remove(w, true);
        this.ctx.sound.chime([784, 1047, 1319]);
        this.ctx.toast('Waypoint reached', 1600);
        continue;
      }
      const el = w.el;
      el.hidden = !playing;
      if (!playing) continue;
      v.set(w.x, w.y + 3, w.z).applyMatrix4(cam.matrixWorldInverse);
      const ahead = v.z < 0, ndcX = ahead ? (v.x * cam.projectionMatrix.elements[0]) / -v.z : 0, ndcY = ahead ? (v.y * cam.projectionMatrix.elements[5]) / -v.z : 0;
      const onScreen = ahead && Math.abs(ndcX) < 0.92 && Math.abs(ndcY) < 0.88;
      let x, y, angle;
      if (onScreen) {
        x = (ndcX + 1) * W / 2;
        y = (1 - ndcY) * H / 2;
        angle = Math.PI / 2;
      } else {
        const len = Math.hypot(v.x, v.y) || 1, dx = v.x / len || 0, dy = -v.y / len || 1;
        const t = Math.min((W / 2 - 56) / Math.max(1e-3, Math.abs(dx)), (H / 2 - 56) / Math.max(1e-3, Math.abs(dy)));
        x = W / 2 + dx * t;
        y = H / 2 + dy * t;
        angle = Math.atan2(dy, dx);
      }
      el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) translate(-50%, -50%)';
      el.firstChild.style.transform = 'rotate(' + angle.toFixed(3) + 'rad)';
      el.lastChild.textContent = fmtDist(d);
    }
  }
}
