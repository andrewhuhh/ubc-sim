// Turns the generated source images (tools/texgen/raw, written by tools/gen-textures.mjs) into the texture files the
// game ships under assets/gen/. Offline and deterministic: it fails if a raw image no longer matches the sha256 in
// tools/texgen/lock.json, and the same raw image gives the same bytes on the same machine.
//   node tools/bake-gen-textures.mjs [--check]   --check fails when a shipped file differs from a fresh bake
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createCanvas, loadImage } from '@napi-rs/canvas';

const RAW = 'tools/texgen/raw', OUT = 'assets/gen', CHECK = process.argv.includes('--check');
const lock = JSON.parse(fs.readFileSync('tools/texgen/lock.json', 'utf8'));

function raw(id) {
  const file = path.join(RAW, lock[id].file), buf = fs.readFileSync(file);
  if (crypto.createHash('sha256').update(buf).digest('hex') !== lock[id].sha256) throw new Error(file + ' does not match tools/texgen/lock.json');
  return buf;
}

/**
 * The prop texture: the book-spine strip over a band an eighth of its height, white in its lower half, which a textured
 * prop's plain faces sample (WHITE_UV and BAND in src/interiors/interior-props.js). 1024 x 256, and 512 x 128 for Low.
 */
async function spines() {
  const src = await loadImage(raw('spines-flat')), out = [];
  for (const [w, h] of [[1024, 256], [512, 128]]) {
    const c = createCanvas(w, h), g = c.getContext('2d');
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, w, h);
    g.imageSmoothingQuality = 'high';
    g.drawImage(src, 0, 0, w, h - h / 8);
    // The upper half of the band repeats the spines' bottom row, so filtering at a row's foot never reaches the white.
    g.drawImage(c, 0, h - h / 8 - 1, w, 1, 0, h - h / 8, w, h / 16);
    out.push([path.join(OUT, 'spines-' + w + '.webp'), await c.encode('webp', 82)]);
  }
  return out;
}

let stale = 0;
fs.mkdirSync(OUT, { recursive: true });
for (const [file, buf] of await spines()) {
  if (CHECK) {
    const same = fs.existsSync(file) && fs.readFileSync(file).equals(buf);
    if (!same) stale++;
    console.log((same ? 'ok ' : 'stale ') + file);
  } else {
    fs.writeFileSync(file, buf);
    console.log(file + ' ' + buf.length + ' B');
  }
}
if (stale) { console.error('bake-gen-textures: run node tools/bake-gen-textures.mjs'); process.exit(1); }
