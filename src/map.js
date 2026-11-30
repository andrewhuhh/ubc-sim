const MAP_AREA = {
  farm: '#d8deb2', grass: '#c3daa4', park: '#b9d59a', garden: '#b0d292', scrub: '#a9c38e', wood: '#97b882',
  dirt: '#dccfb7', sand: '#f1e6c4', pitch: '#a9d78f', track: '#dc9e8a', parking: '#d6d6d4', plaza: '#eee9df',
  pool: '#94d5eb', water: '#90c3e0',
};

function tracePath(g, flat, tx, tz) {
  g.moveTo(tx(flat[0]), tz(flat[1]));
  for (let i = 2; i < flat.length; i += 2) g.lineTo(tx(flat[i]), tz(flat[i + 1]));
  g.closePath();
}

export function polyPath(g, poly, tx, tz) {
  g.beginPath();
  tracePath(g, poly.p, tx, tz);
  for (const h of poly.h || []) tracePath(g, h, tx, tz);
}

export function drawMap(data, scale) {
  const [minx, minz, maxx, maxz] = data.bounds;
  const cv = document.createElement('canvas');
  cv.width = Math.ceil((maxx - minx) * scale);
  cv.height = Math.ceil((maxz - minz) * scale);
  const g = cv.getContext('2d');
  const tx = (x) => (x - minx) * scale;
  const tz = (z) => (z - minz) * scale;
  g.fillStyle = '#9cc5dc';
  g.fillRect(0, 0, cv.width, cv.height);
  g.fillStyle = '#e3e8d6';
  polyPath(g, data.land, tx, tz);
  g.fill('evenodd');
  for (const a of data.areas) {
    g.fillStyle = MAP_AREA[a.t];
    polyPath(g, a, tx, tz);
    g.fill('evenodd');
  }
  g.lineCap = g.lineJoin = 'round';
  const stroke = (road, color, extra) => {
    g.strokeStyle = color;
    g.lineWidth = Math.max(1, road.w * scale + extra);
    g.beginPath();
    g.moveTo(tx(road.p[0]), tz(road.p[1]));
    for (let i = 2; i < road.p.length; i += 2) g.lineTo(tx(road.p[i]), tz(road.p[i + 1]));
    g.stroke();
  };
  for (const r of data.roads) if (r.t !== 'road') stroke(r, '#ffffff', 0);
  for (const r of data.roads) if (r.t === 'road') stroke(r, '#b8b2a6', 2);
  for (const r of data.roads) if (r.t === 'road') stroke(r, '#fdfbf6', 0);
  for (const b of data.buildings) {
    g.fillStyle = b.n ? '#a79d90' : '#bdb6ab';
    g.strokeStyle = '#8b8277';
    g.lineWidth = 0.8;
    polyPath(g, b, tx, tz);
    g.fill('evenodd');
    g.stroke();
  }
  return { canvas: cv, scale, minx, minz, maxx, maxz };
}

function arrow(g, x, y, angle, size, fill) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.beginPath();
  g.moveTo(0, -size);
  g.lineTo(size * 0.72, size * 0.75);
  g.lineTo(0, size * 0.35);
  g.lineTo(-size * 0.72, size * 0.75);
  g.closePath();
  g.fillStyle = fill;
  g.strokeStyle = '#ffffff';
  g.lineWidth = 2;
  g.fill();
  g.stroke();
  g.restore();
}

function dot(g, x, y, r, fill, ring = '#ffffff') {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = ring;
  g.stroke();
}

export class Minimap {
  constructor(canvas, img) {
    this.cv = canvas;
    this.g = canvas.getContext('2d');
    this.img = img;
    this.northUp = false;
    this.k = 0.6;
  }

  draw(m, yaw) {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const size = this.cv.clientWidth || 180;
    if (this.cv.width !== Math.round(size * dpr)) this.cv.width = this.cv.height = Math.round(size * dpr);
    const g = this.g, img = this.img, c = size / 2;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, size, size);
    g.save();
    g.beginPath();
    g.arc(c, c, c, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = '#9cc5dc';
    g.fillRect(0, 0, size, size);
    const rot = this.northUp ? 0 : yaw;
    g.translate(c, c);
    g.rotate(rot);
    g.scale(this.k / img.scale, this.k / img.scale);
    g.translate(-(m.player.x - img.minx) * img.scale, -(m.player.z - img.minz) * img.scale);
    g.drawImage(img.canvas, 0, 0);
    g.restore();
    const toScreen = (x, z) => {
      const dx = (x - m.player.x) * this.k, dz = (z - m.player.z) * this.k;
      const cs = Math.cos(rot), sn = Math.sin(rot);
      return [c + dx * cs - dz * sn, c + dx * sn + dz * cs];
    };
    const clampEdge = ([x, y]) => {
      const dx = x - c, dy = y - c, d = Math.hypot(dx, dy), max = c - 8;
      return d > max ? [c + (dx / d) * max, c + (dy / d) * max] : [x, y];
    };
    for (const cp of m.checkpoints) {
      if (cp.done) continue;
      const [x, y] = clampEdge(toScreen(cp.x, cp.z));
      dot(g, x, y, 5, '#f2a900');
    }
    if (m.bike) {
      const [x, y] = clampEdge(toScreen(m.bike.x, m.bike.z));
      dot(g, x, y, 4.5, '#0055b7');
    }
    arrow(g, c, c, rot + Math.atan2(Math.sin(m.player.heading), -Math.cos(m.player.heading)), 9, '#002145');
    if (!this.northUp) {
      const [nx, ny] = clampEdge(toScreen(m.player.x, m.player.z - 10000));
      g.fillStyle = '#002145';
      g.font = '700 11px system-ui, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('N', nx, ny);
    }
  }
}

export class FullMap {
  constructor(root, img, { physics, places, onTeleport, markers }) {
    this.root = root;
    this.cv = root.querySelector('canvas');
    this.g = this.cv.getContext('2d');
    this.img = img;
    this.physics = physics;
    this.places = places;
    this.onTeleport = onTeleport;
    this.markers = markers;
    this.tip = root.querySelector('#map-tip');
    this.view = { x: 0, z: 0, k: 1 };
    this.pin = null;
    let drag = null, pinch = null;
    const touches = new Map();
    const local = (e) => {
      const r = this.cv.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };
    const pair = () => {
      const [a, b] = [...touches.values()];
      return { d: Math.hypot(a[0] - b[0], a[1] - b[1]), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 };
    };
    this.cv.addEventListener('pointerdown', (e) => {
      touches.set(e.pointerId, local(e));
      this.cv.setPointerCapture(e.pointerId);
      if (touches.size === 2) {
        const p = pair();
        const [wx, wz] = this.toWorld(p.x, p.y);
        pinch = { d: p.d, k: this.view.k, wx, wz };
        if (drag) drag.moved = true;
        return;
      }
      drag = { x: e.clientX, y: e.clientY, vx: this.view.x, vz: this.view.z, moved: false, slop: e.pointerType === 'touch' ? 10 : 4 };
    });
    this.cv.addEventListener('pointermove', (e) => {
      if (touches.has(e.pointerId)) touches.set(e.pointerId, local(e));
      if (pinch && touches.size >= 2) {
        const p = pair();
        const k = Math.max(0.15, Math.min(6, pinch.k * p.d / Math.max(1, pinch.d)));
        this.view.k = k;
        this.view.x = pinch.wx - (p.x - this.cv.clientWidth / 2) / k;
        this.view.z = pinch.wz - (p.y - this.cv.clientHeight / 2) / k;
        this.draw();
        return;
      }
      if (drag) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (Math.hypot(dx, dy) > drag.slop) drag.moved = true;
        if (drag.moved) {
          this.view.x = drag.vx - dx / this.view.k;
          this.view.z = drag.vz - dy / this.view.k;
          this.draw();
        }
        return;
      }
      if (e.pointerType === 'mouse') this.hover(...local(e));
    });
    const end = (e) => {
      if (!touches.delete(e.pointerId)) return;
      if (pinch) {
        if (touches.size < 2) pinch = null;
        if (touches.size === 1) {
          const [id] = touches.keys(), [sx, sy] = touches.get(id), r = this.cv.getBoundingClientRect();
          drag = { x: sx + r.left, y: sy + r.top, vx: this.view.x, vz: this.view.z, moved: true, slop: 10 };
        } else drag = null;
        return;
      }
      if (e.type === 'pointerup' && drag && !drag.moved) {
        const [x, z] = this.toWorld(...local(e));
        this.onTeleport(x, z, false);
      }
      drag = null;
    };
    this.cv.addEventListener('pointerup', end);
    this.cv.addEventListener('pointercancel', end);
    this.cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      const [sx, sy] = local(e);
      const [wx, wz] = this.toWorld(sx, sy);
      const k = Math.max(0.15, Math.min(6, this.view.k * Math.exp(-e.deltaY * 0.0015)));
      this.view.k = k;
      this.view.x = wx - (sx - this.cv.clientWidth / 2) / k;
      this.view.z = wz - (sy - this.cv.clientHeight / 2) / k;
      this.draw();
    }, { passive: false });
  }

  open(center) {
    this.view = { x: center.x, z: center.z, k: 1.1 };
    this.draw();
  }

  focus(place) {
    this.pin = place;
    this.view.x = place.x;
    this.view.z = place.z;
    this.view.k = Math.max(this.view.k, 1.8);
    this.draw();
  }

  toWorld(sx, sy) {
    return [this.view.x + (sx - this.cv.clientWidth / 2) / this.view.k, this.view.z + (sy - this.cv.clientHeight / 2) / this.view.k];
  }

  toScreen(x, z) {
    return [(x - this.view.x) * this.view.k + this.cv.clientWidth / 2, (z - this.view.z) * this.view.k + this.cv.clientHeight / 2];
  }

  hover(sx, sy) {
    const [x, z] = this.toWorld(sx, sy);
    const b = this.physics.buildingAt(x, z);
    let name = b?.name;
    if (!name) {
      let best = 14 / this.view.k;
      for (const p of this.places) {
        if (p.kind === 'building') continue;
        const d = Math.hypot(p.x - x, p.z - z);
        if (d < best) { best = d; name = p.name; }
      }
    }
    this.tip.hidden = !name;
    if (name) {
      this.tip.textContent = name;
      this.tip.style.transform = 'translate(' + (sx + 14) + 'px,' + (sy + 12) + 'px)';
    }
  }

  draw() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const W = this.cv.clientWidth, H = this.cv.clientHeight;
    if (this.cv.width !== Math.round(W * dpr) || this.cv.height !== Math.round(H * dpr)) {
      this.cv.width = Math.round(W * dpr);
      this.cv.height = Math.round(H * dpr);
    }
    const g = this.g, img = this.img, v = this.view;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#9cc5dc';
    g.fillRect(0, 0, W, H);
    g.save();
    g.translate(W / 2, H / 2);
    g.scale(v.k / img.scale, v.k / img.scale);
    g.translate(-(v.x - img.minx) * img.scale, -(v.z - img.minz) * img.scale);
    g.imageSmoothingQuality = 'high';
    g.drawImage(img.canvas, 0, 0);
    g.restore();
    if (v.k >= 1.4) {
      g.font = '600 11px system-ui, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      for (const p of this.places) {
        if (p.kind !== 'building' || p.size < 900 / v.k) continue;
        const [x, y] = this.toScreen(p.x, p.z);
        if (x < -100 || y < -20 || x > W + 100 || y > H + 20) continue;
        g.lineWidth = 3;
        g.strokeStyle = 'rgba(255,255,255,0.85)';
        g.strokeText(p.name, x, y);
        g.fillStyle = '#2d2a26';
        g.fillText(p.name, x, y);
      }
    }
    const m = this.markers();
    for (const cp of m.checkpoints) {
      const [x, y] = this.toScreen(cp.x, cp.z);
      dot(g, x, y, 6, cp.done ? '#7a8a99' : '#f2a900');
    }
    if (m.bike) {
      const [x, y] = this.toScreen(m.bike.x, m.bike.z);
      dot(g, x, y, 6, '#0055b7');
    }
    if (this.pin) {
      const [x, y] = this.toScreen(this.pin.x, this.pin.z);
      dot(g, x, y, 8, '#c8102e');
    }
    const [px, py] = this.toScreen(m.player.x, m.player.z);
    arrow(g, px, py, Math.atan2(Math.sin(m.player.heading), -Math.cos(m.player.heading)), 11, '#002145');
  }
}
