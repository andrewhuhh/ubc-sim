// Pins the page to one release so a deploy never mixes modules from two builds: copies everything index.html loads by a
// relative URL into r/<sha>/ (served immutable, see _headers) and adds <base href="/r/<sha>/"> to index.html, so every
// module, import-map target, stylesheet, image and data file the page asks for comes from the build that served the page.
// A request for an older release's file reaches the Worker (server/index.js). Workers Builds runs this last in the
// wrangler.jsonc build (WORKERS_CI_COMMIT_SHA is set there); locally it does nothing unless PIN_RELEASE=1, and --clean
// undoes it. node tools/pin-check.mjs checks it.
// hashRelease then bundles src/ from the shell (src/ui/shell.js) with code splitting: the shell's own small chunks, which
// index.html loads and modulepreloads, and the game (main.js and the rest) in chunks the shell imports after the name
// step, which index.html only prefetches (HTTP, no parse) along with three.js. It copies three.js and every data file to
// h/<name>.<hash>, named by content and served immutable, so a deploy only re-downloads what changed, preloads the
// UBC tile index, its tiles and the terrain, and carries the data names for fetchRelease (src/core/loading.js). The
// source data the tiles are cut from (SOURCES in world/tiledata.js) is not hashed: the client never loads it.
// Each module worker in WORKERS is bundled on its own to h/ and listed by source path for releaseUrl. Baked world chunks
// (data/world/<district>/c/, tools/bake-chunks.mjs) are not listed: their chunks.json is rewritten to name the hashed files.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SOURCES } from '../src/world/tiledata.js';

export const PINNED = ['src', 'data', 'assets', 'vendor', 'style.css', 'ui.css', 'touch.css'];
const BASE = /\n\s*<base href="\/r\/[^"]*">/;
const CHARSET = '<meta charset="utf-8">';
const ENTRY = '<script type="module" src="src/ui/shell.js"';
const THREE = '"three": "./vendor/three.module.min.js"';
const RELEASE = /\n\s*<!--release-->[\s\S]*?<!--\/release-->/;
const PRELOAD = ['data/world/ubc/index.json', 'data/terrain.bin'];
const WORKERS = ['src/core/bootworker.js'];

export function unpin(root) {
  fs.rmSync(path.join(root, 'r'), { recursive: true, force: true });
  fs.rmSync(path.join(root, 'h'), { recursive: true, force: true });
  const html = path.join(root, 'index.html');
  fs.writeFileSync(html, fs.readFileSync(html, 'utf8').replace(BASE, '').replace(RELEASE, '')
    .replace(/<script type="module" src="\/h\/shell\.[0-9A-Za-z]+\.js"/, ENTRY)
    .replace(/"three": "\/h\/three\.module\.min\.[0-9a-f]+\.js"/, THREE));
}

const digest = (buf) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 12);

/** Copies `buf` to h/<dir>/<name>.<hash><ext> under `root` and returns its site path. */
function hashed(root, rel, buf) {
  const ext = path.extname(rel), out = 'h/' + rel.slice(0, -ext.length) + '.' + digest(buf) + ext;
  fs.mkdirSync(path.dirname(path.join(root, out)), { recursive: true });
  fs.writeFileSync(path.join(root, out), buf);
  return '/' + out;
}

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));

/** The UBC tile files the index lists, preloaded with it so the tiles don't wait for the index. */
function ubcTiles(root) {
  const dir = 'data/world/ubc/', index = path.join(root, dir, 'index.json');
  return fs.existsSync(index) ? Object.values(JSON.parse(fs.readFileSync(index, 'utf8')).tiles).map((f) => dir + f) : [];
}

export async function hashRelease(root) {
  const html = path.join(root, 'index.html'), src = fs.readFileSync(html, 'utf8');
  if (!src.includes(ENTRY) || !src.includes(THREE)) throw new Error('pin-release: index.html has no ' + ENTRY + ' or ' + THREE);
  const { build } = await import('esbuild');
  const out = await build({
    entryPoints: [path.join(root, 'src/ui/shell.js')], bundle: true, splitting: true, format: 'esm', target: 'es2022', minify: true, keepNames: true,
    external: ['three', 'trystero'], write: false, logLevel: 'error', legalComments: 'none', metafile: true,
    outdir: path.join(root, 'h'), entryNames: '[name].[hash]', chunkNames: 'chunk.[hash]',
  });
  for (const f of out.outputFiles) {
    fs.mkdirSync(path.dirname(f.path), { recursive: true });
    fs.writeFileSync(f.path, f.contents);
  }
  const site = (p) => '/' + path.relative(root, path.resolve(p)).split(path.sep).join('/');
  const outputs = Object.entries(out.metafile.outputs).filter(([p]) => p.endsWith('.js'));
  const [entryOut, entryMeta] = outputs.find(([, o]) => o.entryPoint);
  const main = site(path.resolve(entryOut));
  const deps = (o, kind) => o.imports.filter((i) => i.kind === kind && !i.external).map((i) => i.path);
  const closure = (paths) => {
    const seen = new Set();
    const add = (p) => { if (!seen.has(p)) { seen.add(p); deps(out.metafile.outputs[p], 'import-statement').forEach(add); } };
    paths.forEach(add);
    return [...seen];
  };
  const first = closure([entryOut]);
  const now = first.filter((p) => p !== entryOut).map((p) => site(path.resolve(p)));
  const later = closure(first.flatMap((p) => deps(out.metafile.outputs[p], 'dynamic-import'))).filter((p) => !first.includes(p)).map((p) => site(path.resolve(p)));
  const workers = {};
  for (const entry of WORKERS) {
    const w = await build({ entryPoints: [path.join(root, entry)], bundle: true, format: 'esm', target: 'es2022', minify: true, write: false, logLevel: 'error', legalComments: 'none' });
    workers[entry] = hashed(root, path.basename(entry), Buffer.from(w.outputFiles[0].contents));
  }
  const three = hashed(root, 'three.module.min.js', fs.readFileSync(path.join(root, 'vendor/three.module.min.js')));
  const files = {}, chunks = {}, CHUNK = /^data\/world\/[^/]+\/c\//;
  const sources = new Set(Object.values(SOURCES).flatMap((s) => Object.values(s)));
  const all = walk(path.join(root, 'data')).map((f) => path.relative(root, f).split(path.sep).join('/')).filter((r) => !sources.has(r));
  for (const rel of all.filter((r) => CHUNK.test(r))) chunks[rel] = hashed(root, rel, fs.readFileSync(path.join(root, rel)));
  for (const rel of all.filter((r) => !CHUNK.test(r))) {
    let buf = fs.readFileSync(path.join(root, rel));
    if (/^data\/world\/[^/]+\/chunks\.json$/.test(rel)) {
      const dir = rel.slice(0, -'chunks.json'.length);
      buf = Buffer.from(JSON.stringify(JSON.parse(buf), (k, v) => (typeof v === 'string' && chunks[dir + v] ? chunks[dir + v] : v)));
    }
    files[rel] = hashed(root, rel, buf);
  }
  const tags = [
    '<script type="application/json" id="release-files">' + JSON.stringify(files) + '</script>',
    '<script type="application/json" id="release-workers">' + JSON.stringify(workers) + '</script>',
    ...now.map((u) => '<link rel="modulepreload" href="' + u + '">'),
    ...[...later, three].map((u) => '<link rel="prefetch" href="' + u + '">'),
    ...[...PRELOAD, ...ubcTiles(root)].filter((f) => files[f]).map((f) => '<link rel="preload" as="fetch" crossorigin="anonymous" href="' + files[f] + '">'),
  ];
  fs.writeFileSync(html, src.replace(ENTRY, '<script type="module" src="' + main + '"').replace(THREE, '"three": "' + three + '"')
    .replace(/(<script type="importmap">[\s\S]*?<\/script>)/, '$1\n  <!--release-->' + tags.join('') + '<!--/release-->'));
  return { main, three, files: Object.keys(files).length };
}

export function pin(root, sha) {
  if (!/^[0-9a-f]{7,40}$/.test(sha || '')) throw new Error('pin-release: no build sha in version.json');
  unpin(root);
  for (const p of PINNED) fs.cpSync(path.join(root, p), path.join(root, 'r', sha, p), { recursive: true });
  const html = path.join(root, 'index.html'), src = fs.readFileSync(html, 'utf8');
  if (!src.includes(CHARSET)) throw new Error('pin-release: index.html has no ' + CHARSET);
  fs.writeFileSync(html, src.replace(CHARSET, CHARSET + '\n  <base href="/r/' + sha + '/">'));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  if (process.argv.includes('--clean')) {
    unpin(ROOT);
    console.log('pin-release: removed r/ and the <base> tag');
  } else if (!process.env.WORKERS_CI_COMMIT_SHA && process.env.PIN_RELEASE !== '1') {
    console.log('pin-release: skipped (local build; PIN_RELEASE=1 to pin)');
  } else {
    const { sha } = JSON.parse(fs.readFileSync(path.join(ROOT, 'version.json'), 'utf8'));
    pin(ROOT, sha);
    const { main, files } = await hashRelease(ROOT);
    console.log('pin-release: page pinned to r/' + sha + '/, bundle ' + main + ', ' + files + ' data files hashed');
  }
}
