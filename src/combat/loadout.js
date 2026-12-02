import { weaponParts } from './weapons.js';

const SHOW_FOR = 1.5;

function silhouette(spec, h = 40) {
  const tris = [];
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [g] of weaponParts(spec)) {
    const p = g.attributes.position, idx = g.index;
    const n = idx ? idx.count : p.count;
    for (let i = 0; i < n; i++) {
      const v = idx ? idx.getX(i) : i;
      const x = -p.getZ(v), y = -p.getY(v);
      tris.push(x, y);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
  }
  const s = (h - 4) / (y1 - y0), w = Math.ceil((x1 - x0) * s) + 4;
  const c = document.createElement('canvas');
  c.width = w * 2;
  c.height = h * 2;
  const g = c.getContext('2d');
  g.scale(2, 2);
  g.fillStyle = '#fff';
  g.beginPath();
  const at = (i) => [2 + (tris[i] - x0) * s, 2 + (tris[i + 1] - y0) * s];
  for (let i = 0; i < tris.length; i += 6) {
    const a = at(i), b = at(i + 2), d = at(i + 4);
    const [p, q] = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]) < 0 ? [d, b] : [b, d];
    g.moveTo(a[0], a[1]);
    g.lineTo(p[0], p[1]);
    g.lineTo(q[0], q[1]);
    g.closePath();
  }
  g.fill();
  c.style.width = w + 'px';
  c.style.height = h + 'px';
  return c;
}

export class Loadout {
  constructor(parent) {
    this.root = document.createElement('div');
    this.root.id = 'pb-loadout';
    parent.append(this.root);
    this.list = null;
    this.rows = [];
    this.until = 0;
  }

  show(list, slot, keyText, now) {
    if (list !== this.list) {
      this.list = list;
      this.root.replaceChildren(...list.map((w, i) => {
        const row = document.createElement('div');
        row.className = 'pb-lw';
        const name = document.createElement('span');
        name.innerHTML = '<kbd>' + keyText(i) + '</kbd>' + w.name;
        row.append(name, silhouette(w));
        return row;
      }));
      this.rows = [...this.root.children];
    }
    this.rows.forEach((r, i) => r.classList.toggle('on', i === slot));
    this.root.classList.add('show');
    this.until = now + SHOW_FOR;
  }

  update(now) {
    if (this.until && now > this.until) {
      this.until = 0;
      this.root.classList.remove('show');
    }
  }

  hide() {
    this.until = 0;
    this.root.classList.remove('show');
  }
}
