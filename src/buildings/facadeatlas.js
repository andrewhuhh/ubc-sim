import { rng } from './buildkit.js';

/** The baked atlas (tools/bake-facades.mjs) and its layer size. */
export const FACADES = 'data/facades/atlas.bin', FACADE_SIZE = 512;

/** The facade styles, in atlas layer order. */
export const STYLES = ['standard', 'modern', 'glass', 'gothic', 'timber'];

function facadeTextures(style) {
  const S = FACADE_SIZE, N = 8, c = S / N;
  const make = () => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = S;
    return [cv, cv.getContext('2d')];
  };
  const [baseCv, base] = make();
  const [litCv, lit] = make();
  const r = rng(style.length * 977 + 3);
  const warm = () => ['#ffd58c', '#ffe2a8', '#fff1d0', '#ffc878', '#d6e6ff'][Math.floor(r() * 5)];
  const light = (x, y, w, h, p = 0.4) => {
    if (r() >= p) return;
    lit.fillStyle = warm();
    lit.globalAlpha = 0.6 + r() * 0.4;
    lit.fillRect(x, y, w, h);
    lit.globalAlpha = 1;
  };
  const glassFill = (x, y, w, h, top, bottom) => {
    const g = base.createLinearGradient(x, y, x + w * 0.4, y + h);
    g.addColorStop(0, top);
    g.addColorStop(1, bottom);
    base.fillStyle = g;
    base.fillRect(x, y, w, h);
  };
  base.fillStyle = '#ffffff';
  base.fillRect(0, 0, S, S);
  lit.fillStyle = '#000000';
  lit.fillRect(0, 0, S, S);

  if (style === 'standard' || style === 'house') {
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const x = i * c + 8, y = j * c + 12, w = c - 16, h = c - 26;
      base.fillStyle = '#eeeeee';
      base.fillRect(x - 2, y - 2, w + 4, h + 4);
      glassFill(x, y, w, h, '#6d8294', '#43535f');
      base.fillStyle = 'rgba(255,255,255,0.18)';
      base.fillRect(x + w / 2 - 1, y, 2, h);
      light(x, y, w, h, 0.42);
    }
  } else if (style === 'modern') {
    for (let j = 0; j < N; j++) {
      const y = j * c + 18, h = 26;
      glassFill(0, y, S, h, '#687e91', '#3d4c59');
      for (let k = 0; k < N * 2; k++) {
        base.fillStyle = '#e4e4e2';
        base.fillRect(k * (c / 2), y, 3, h);
        light(k * (c / 2) + 3, y, c / 2 - 3, h, 0.38);
      }
      base.fillStyle = 'rgba(0,0,0,0.08)';
      base.fillRect(0, y + h, S, 3);
    }
  } else if (style === 'glass') {
    for (let i = 0; i < N * 2; i++) for (let j = 0; j < N; j++) {
      const x = i * (c / 2), y = j * c, w = c / 2, h = c;
      const t = r() * 0.08;
      glassFill(x, y, w, h, 'rgb(' + Math.round(104 + t * 200) + ',146,156)', '#34566a');
      light(x + 2, y + 8, w - 4, h - 10, 0.36);
    }
    base.fillStyle = 'rgba(255,255,255,0.12)';
    for (let k = 0; k < 9; k++) {
      const x0 = r() * S;
      base.beginPath();
      base.moveTo(x0, 0);
      base.lineTo(x0 + 26, 0);
      base.lineTo(x0 - 90, S);
      base.lineTo(x0 - 116, S);
      base.fill();
    }
    base.fillStyle = '#d7dcdf';
    for (let i = 0; i <= N * 2; i++) base.fillRect(i * (c / 2) - 1.5, 0, 3, S);
    for (let j = 0; j < N; j++) {
      base.fillStyle = '#2d3a44';
      base.fillRect(0, j * c, S, 7);
      base.fillStyle = '#d7dcdf';
      base.fillRect(0, j * c + 7, S, 2);
    }
  } else if (style === 'gothic') {
    base.fillStyle = '#a9a69f';
    base.fillRect(0, 0, S, S);
    for (let y = 0, row = 0; y < S; y += 8, row++) {
      for (let x = (row % 2) * 9 - 9; x < S; x += 18) {
        const v = 166 + Math.floor(r() * 40);
        base.fillStyle = 'rgb(' + v + ',' + (v - 1) + ',' + (v - 5) + ')';
        base.fillRect(x + 1, y + 1, 16, 6);
      }
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const cx = i * c + c / 2, top = j * c + 10, bottom = j * c + 52, w = 16;
      base.fillStyle = '#b9b2a4';
      base.fillRect(cx - w / 2 - 3, bottom, w + 6, 3);
      base.beginPath();
      base.moveTo(cx - w / 2, bottom);
      base.lineTo(cx - w / 2, top + 10);
      base.quadraticCurveTo(cx - w / 2, top, cx, top - 3);
      base.quadraticCurveTo(cx + w / 2, top, cx + w / 2, top + 10);
      base.lineTo(cx + w / 2, bottom);
      base.closePath();
      base.fillStyle = '#2f363e';
      base.fill();
      base.fillStyle = '#cfc8ba';
      base.fillRect(cx - 1, top + 4, 2, bottom - top - 4);
      base.fillRect(cx - w / 2, top + 22, w, 2);
      if (r() < 0.38) {
        lit.fillStyle = warm();
        lit.globalAlpha = 0.6 + r() * 0.4;
        lit.fillRect(cx - w / 2, top + 4, w, bottom - top - 4);
        lit.globalAlpha = 1;
      }
    }
  } else if (style === 'timber') {
    base.fillStyle = '#c99c64';
    base.fillRect(0, 0, S, S);
    for (let k = 0; k < 260; k++) {
      base.fillStyle = r() < 0.5 ? 'rgba(120,80,40,0.18)' : 'rgba(255,230,190,0.16)';
      base.fillRect(r() * S, 0, 1 + r() * 2, S);
    }
    for (let j = 0; j <= N; j++) {
      base.fillStyle = 'rgba(80,55,30,0.35)';
      base.fillRect(0, j * c, S, 2);
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const x = i * c + c / 2 - 10, y = j * c + 5;
      base.fillStyle = '#1f2429';
      base.fillRect(x, y, 20, c - 9);
      base.fillStyle = '#3a4048';
      base.fillRect(x + 9, y, 2, c - 9);
      light(x, y, 20, c - 9, 0.4);
    }
  }
  return { map: baseCv, lit: litCv };
}

/**
 * The far-shell facade atlas: each style's window pattern and its lit-window mask as one layer of two SxS RGBA texture
 * arrays, rows bottom-up, plus a last layer that is plain white (maps) or black (lits) for roofs.
 */
export function drawFacades() {
  const faces = STYLES.map((s) => facadeTextures(s));
  const S = faces[0].map.width, n = faces.length + 1, row = S * 4;
  const pack = (canvases, blank) => {
    const data = new Uint8Array(S * S * 4 * n).fill(blank);
    canvases.forEach((cv, i) => {
      const px = cv.getContext('2d').getImageData(0, 0, S, S).data;
      for (let y = 0; y < S; y++) data.set(px.subarray((S - 1 - y) * row, (S - y) * row), (i * S + y) * row);
    });
    return data;
  };
  return { S, n, maps: pack(faces.map((f) => f.map), 255), lits: pack(faces.map((f) => f.lit), 0) };
}
