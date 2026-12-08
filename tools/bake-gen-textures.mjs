// AGA-418 spike: turns the generated source images (tools/texgen/raw, from tools/gen-textures.mjs) into the files the
// game ships, assets/gen/<id>-<width>.<webp|avif>. Deterministic: same raw image in, same bytes out. No network.
//   node tools/bake-gen-textures.mjs [--bench <dir>]   (--bench also writes every raw image at 256/512/1024 in WebP and AVIF)
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const RAW = 'tools/texgen/raw', OUT = 'assets/gen';
fs.mkdirSync(OUT, { recursive: true });

/** The shelf strip: book spines cropped clear of the shelf rails, over a white band the untextured faces sample (v < WHITE). */
async function shelf(src, id, crop) {
  const meta = await sharp(path.join(RAW, src)).metadata();
  const top = Math.round(meta.height * crop[0]), h = Math.round(meta.height * crop[1]) - top;
  for (const [w, hh] of [[1024, 256], [512, 128]]) {
    const band = hh / 8, books = await sharp(path.join(RAW, src)).extract({ left: 0, top, width: meta.width, height: h }).resize(w, hh - band, { fit: 'fill' }).toBuffer();
    const img = sharp({ create: { width: w, height: hh, channels: 3, background: '#ffffff' } }).composite([{ input: books, top: 0, left: 0 }]);
    await img.clone().webp({ quality: 82 }).toFile(path.join(OUT, id + '-' + w + '.webp'));
    await img.clone().avif({ quality: 60 }).toFile(path.join(OUT, id + '-' + w + '.avif'));
  }
}

/** A hand-rolled control strip with no model behind it: flat spines in the bookcase's own colours, seeded. */
async function controlStrip(id) {
  const SPINES = ['#8c2f2f', '#2f4f8c', '#3f7a4a', '#c9a24a', '#6b3f7a', '#d8d2c0', '#a0522d', '#2c6e7a', '#b8473a', '#44506b', '#e7e1d3', '#1f2a44'];
  let s = 418, r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const W = 1024, H = 224;
  let svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '"><rect width="100%" height="100%" fill="#3a2c20"/>';
  for (let x = 0; x < W; ) {
    const w = Math.min(W - x, 22 + Math.floor(r() * 26)), h = Math.round(H * (0.74 + r() * 0.24)), c = SPINES[Math.floor(r() * SPINES.length)], band = SPINES[Math.floor(r() * SPINES.length)];
    svg += '<rect x="' + x + '" y="' + (H - h) + '" width="' + (w - 2) + '" height="' + h + '" fill="' + c + '"/>';
    if (r() < 0.6) svg += '<rect x="' + x + '" y="' + (H - h + Math.round(h * 0.15)) + '" width="' + (w - 2) + '" height="' + Math.round(h * 0.08) + '" fill="' + band + '"/>';
    x += w;
  }
  svg += '</svg>';
  for (const [w, hh] of [[1024, 256], [512, 128]]) {
    const books = await sharp(Buffer.from(svg)).resize(w, hh - hh / 8, { fit: 'fill' }).toBuffer();
    await sharp({ create: { width: w, height: hh, channels: 3, background: '#ffffff' } }).composite([{ input: books, top: 0, left: 0 }]).webp({ quality: 82 }).toFile(path.join(OUT, id + '-' + w + '.webp'));
  }
}

await shelf('spines-a.jpg', 'spines', [0.07, 0.965]);
await shelf('spines-flat.jpg', 'spines-flat', [0, 1]);
await controlStrip('spines-control');

const bi = process.argv.indexOf('--bench');
if (bi >= 0) {
  const dir = process.argv[bi + 1], rows = [];
  fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(RAW).filter((f) => !/normal|repeat/.test(f))) {
    const id = f.replace(/\.\w+$/, '');
    for (const size of [256, 512, 1024]) {
      const img = sharp(path.join(RAW, f)).resize(size, size, { fit: 'fill' }), row = { id, size };
      for (const [ext, enc] of [['webp', (i) => i.webp({ quality: 82 })], ['avif', (i) => i.avif({ quality: 60 })], ['png', (i) => i.png({ compressionLevel: 9 })]]) {
        const t0 = performance.now(), file = path.join(dir, id + '-' + size + '.' + ext);
        await enc(img.clone()).toFile(file);
        row[ext] = fs.statSync(file).size;
        row[ext + 'EncodeMs'] = Math.round(performance.now() - t0);
      }
      rows.push(row);
    }
  }
  fs.writeFileSync(path.join(dir, 'sizes.json'), JSON.stringify(rows, null, 1));
  for (const size of [256, 512, 1024]) {
    const r = rows.filter((x) => x.size === size), mean = (k) => Math.round(r.reduce((s, x) => s + x[k], 0) / r.length / 102.4) / 10;
    console.log(size + ' px, ' + r.length + ' images: mean KB webp ' + mean('webp') + ', avif ' + mean('avif') + ', png ' + mean('png') + '; range webp ' + Math.round(Math.min(...r.map((x) => x.webp)) / 1024) + '-' + Math.round(Math.max(...r.map((x) => x.webp)) / 1024));
  }
}
for (const f of fs.readdirSync(OUT)) console.log(f + ' ' + fs.statSync(path.join(OUT, f)).size + ' B');
