import * as THREE from 'three';
import { canvasTex, merge } from '../kit/clubkit.js';
import { liveCanvas } from '../../render/canvasart.js';
import { money } from '../../economy/format.js';
import { HOTPOT } from '../../economy/prices.js';
import { INGREDIENTS, BROTHS } from './bigwaydata.js';

/**
 * Big Way Hot Pot's printed and lit surfaces, off its designer's photos: one sheet of lightboxes, menu screens, shelf
 * labels and the sauce bar's sign, the neon, the jungle paper and the scale's live display. Drawn once at load.
 */

const THIN = '"Century Gothic", Futura, "Avenir Next", system-ui, sans-serif', SANS = 'system-ui, sans-serif';
const SHEET = 1024, LABEL = [256, 40];
/** Regions of the sheet, [x, y, w, h]. */
export const REGION = {
  steps: [0, 0, 1024, 150], menu0: [0, 152, 510, 230], menu1: [514, 152, 510, 230], sauce: [0, 386, 320, 64],
  label: (i) => [(i % 4) * LABEL[0], 456 + Math.floor(i / 4) * (LABEL[1] + 2), ...LABEL],
};
export const SCREEN = [320, 224];
const cents = (c) => (c < 100 ? c + '¢' : money(c));

function steps(g, [x, y, w, h]) {
  g.fillStyle = '#1b1c1e';
  g.fillRect(x, y, w, h);
  ['GRAB/YOUR/BOWL', 'SELECT/INGRE-/DIENTS', 'WEIGH/YOUR/BOWL', 'CHOOSE/BROTH'].forEach((text, i) => {
    const px = x + i * (w / 4) + 4;
    g.fillStyle = '#f7f9fb';
    g.fillRect(px, y + 4, w / 4 - 8, h - 8);
    g.fillStyle = '#17181a';
    g.font = '300 33px ' + THIN;
    text.split('/').forEach((l, k) => g.fillText(l, px + 22, y + 36 + k * 39));
  });
}

function broths(g, [x, y, w, h]) {
  g.fillStyle = '#f6f3ea';
  g.fillRect(x, y, w, h);
  g.fillStyle = '#b8402c';
  g.font = '700 26px ' + SANS;
  g.fillText('BROTHS', x + 22, y + 32);
  BROTHS.forEach((b, i) => {
    const cx = x + 40 + (i % 2) * 246, cy = y + 82 + Math.floor(i / 2) * 52;
    g.fillStyle = '#2a2c2f';
    g.beginPath(); g.arc(cx, cy, 20, 0, 7); g.fill();
    g.fillStyle = b.soup;
    g.beginPath(); g.arc(cx, cy, 16, 0, 7); g.fill();
    g.fillStyle = '#26282b';
    g.font = '600 20px ' + SANS;
    g.fillText(b.name, cx + 30, cy, 180);
  });
}

function pot(g, [x, y, w, h]) {
  g.fillStyle = '#a8331f';
  g.fillRect(x, y, w, h);
  g.fillStyle = '#fff3dc';
  g.font = '800 40px ' + SANS;
  g.fillText('GUESS THE POT', x + 22, y + 42);
  g.font = '700 25px ' + SANS;
  HOTPOT.guess.forEach(([off, cut], i) => {
    g.fillStyle = i ? '#ffdcae' : '#ffd34d';
    g.fillText('within ' + cents(off), x + 24, y + 92 + i * 36);
    g.fillText(cut === 1 ? 'FREE' : cut * 100 + '% off', x + 210, y + 92 + i * 36);
  });
  g.fillStyle = '#fff3dc';
  g.font = '600 21px ' + SANS;
  g.fillText(money(HOTPOT.per100) + ' / 100 g · ' + HOTPOT.min + ' g minimum', x + 24, y + h - 24);
}

function label(g, [x, y, w, h], it) {
  g.fillStyle = '#f4f2ec';
  g.fillRect(x, y, w, h);
  g.fillStyle = it.colors[0];
  g.fillRect(x, y, 14, h);
  g.fillStyle = '#1d1f22';
  g.font = '700 26px ' + SANS;
  g.fillText(it.name, x + 26, y + h / 2 + 1, w - 34);
}

export const sheetTexture = () => canvasTex(SHEET, SHEET, (g) => {
  g.textBaseline = 'middle';
  steps(g, REGION.steps);
  broths(g, REGION.menu0);
  pot(g, REGION.menu1);
  const [x, y, w, h] = REGION.sauce;
  g.fillStyle = '#f7f9fb';
  g.fillRect(x, y, w, h);
  g.fillStyle = '#17181a';
  g.font = '300 36px ' + THIN;
  g.textAlign = 'center';
  g.fillText('SAUCE BAR', x + w / 2, y + h / 2 + 2);
  g.textAlign = 'left';
  INGREDIENTS.forEach((it, i) => label(g, REGION.label(i), it));
});

/** The counter's white neon script, on clear. */
export const neonTexture = () => canvasTex(512, 170, (g, w) => {
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = g.lineCap = 'round';
  g.font = 'italic 600 74px "Brush Script MT", "Segoe Script", "Snell Roundhand", cursive';
  for (const [text, x, y] of [['Your Drink', w * 0.42, 48], ['Your Way', w * 0.6, 122]]) {
    g.shadowColor = '#bfe4ff';
    g.shadowBlur = 16;
    g.strokeStyle = 'rgba(214, 238, 255, 0.55)';
    g.lineWidth = 7;
    g.strokeText(text, x, y);
    g.shadowBlur = 0;
    g.fillStyle = '#ffffff';
    g.fillText(text, x, y);
  }
});

/** One repeat of the jungle paper: teal and rose fronds on near black, and gold monkeys. */
export const paperTexture = () => {
  const tex = canvasTex(512, 512, (g, w, h) => {
    let n = 7;
    const r = () => ((n = (n * 16807) % 2147483647) / 2147483647);
    /** Draws at (x, y) and again past each edge it crosses, so the tile repeats. */
    const tile = (x, y, reach, fn) => {
      for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) {
        if (x + dx < -reach || x + dx > w + reach || y + dy < -reach || y + dy > h + reach) continue;
        g.save();
        g.translate(x + dx, y + dy);
        fn();
        g.restore();
      }
    };
    g.fillStyle = '#2a2624';
    g.fillRect(0, 0, w, h);
    g.lineCap = 'round';
    for (let i = 0; i < 74; i++) {
      const x = r() * w, y = r() * h, a = (r() - 0.5) * 1.8, len = 46 + r() * 38, color = ['#2f6b62', '#3b7f72', '#24524d', '#8c5650', '#a26a60', '#e3dac6'][Math.floor(r() * (i % 9 ? 5 : 6))];
      tile(x, y, 100, () => {
        g.rotate(a);
        g.strokeStyle = color;
        g.lineWidth = 3;
        g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(8, -len / 2, 0, -len); g.stroke();
        g.lineWidth = 4;
        for (let k = 1; k < 8; k++) for (const s of [-1, 1]) {
          const q = k / 8, l = 24 * Math.sin(Math.PI * (0.25 + q * 0.7));
          g.beginPath(); g.moveTo(6 * Math.sin(Math.PI * q), -len * q); g.quadraticCurveTo(s * l * 0.6, -len * q - 8, s * l, -len * q - 2); g.stroke();
        }
      });
    }
    for (const [x, y, s, flip] of [[120, 130, 1, 1], [370, 90, 0.9, -1], [250, 300, 1.05, 1], [450, 350, 0.95, -1], [90, 420, 0.9, -1]]) tile(x, y, 110, () => {
      g.scale(s * flip, s);
      g.strokeStyle = g.fillStyle = '#c79a45';
      const limb = (lw, ...p) => { g.lineWidth = lw; g.beginPath(); g.moveTo(p[0], p[1]); g.quadraticCurveTo(...p.slice(2)); g.stroke(); };
      g.beginPath(); g.ellipse(0, 0, 32, 17, -0.25, 0, 7); g.fill();
      g.beginPath(); g.arc(36, -19, 13, 0, 7); g.fill();
      limb(9, 22, 4, 30, 26, 24, 48);
      limb(9, 12, 8, 14, 30, 4, 50);
      limb(10, -22, 6, -10, 28, -26, 48);
      limb(10, -26, 4, -38, 24, -44, 44);
      limb(5, -30, -4, -66, -20, -50, -56);
      g.fillStyle = '#efe3c8';
      g.beginPath(); g.ellipse(41, -17, 7, 8, 0, 0, 7); g.fill();
    });
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
};

/** The pole display over the scale: redraw(fn) draws it again. */
export function screenTexture() {
  const tex = liveCanvas(canvasTex(...SCREEN, () => {}));
  return { tex, redraw(fn) { fn(tex.image.getContext('2d'), ...SCREEN); tex.needsUpdate = true; } };
}

/** The display's face: a small heading over one big figure, and a line under it. */
export function drawScreen(g, w, h, { top = '', big = '', low = '', ink = '#ffffff', bg = '#14181c' }) {
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = ink;
  g.font = '700 28px ' + SANS;
  g.fillText(top, w / 2, 38, w - 20);
  g.font = '800 74px ' + SANS;
  g.fillText(big, w / 2, h / 2 + 4, w - 20);
  g.font = '600 28px ' + SANS;
  g.fillText(low, w / 2, h - 34, w - 20);
}

/** A soft round puff of steam, on clear. */
export const steamTexture = () => canvasTex(64, 64, (g) => {
  const f = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  f.addColorStop(0, 'rgba(255, 255, 255, 0.55)');
  f.addColorStop(1, 'rgba(255, 255, 255, 0)');
  g.fillStyle = f;
  g.fillRect(0, 0, 64, 64);
});

/** One geometry of flat signs in the store's frame: each { s, y, t, yaw, tilt, w, h, uv: [u0, v0, u1, v1] }. */
export function panels(list) {
  return merge(list.map(({ s, y, t, yaw, tilt = 0, w, h, uv: [u0, v0, u1, v1] }) => {
    const g = new THREE.PlaneGeometry(w, h), a = g.attributes.uv;
    for (let i = 0; i < a.count; i++) a.setXY(i, u0 + a.getX(i) * (u1 - u0), v0 + a.getY(i) * (v1 - v0));
    return [g.rotateX(tilt).rotateY(yaw).translate(s, y, t), '#ffffff'];
  }));
}

/** A sheet region as a panel's uv. */
export const region = ([x, y, w, h]) => [x / SHEET, 1 - (y + h) / SHEET, (x + w) / SHEET, 1 - y / SHEET];
