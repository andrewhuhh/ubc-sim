// Checks the release pinning in tools/pin-release.mjs: everything index.html loads by a relative URL is copied into
// r/<sha>/, pinning adds exactly one <base> and --clean restores index.html byte for byte, and _headers makes r/*
// immutable. It also runs hashRelease: the bundle, three.js and every data file land under h/ named by content, and
// index.html points at them. Run: node tools/pin-check.mjs
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PINNED, pin, unpin, hashRelease } from './pin-release.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bad = [];
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

if (/<base\b/i.test(html)) bad.push('index.html has a <base> tag: run node tools/pin-release.mjs --clean before committing');
const found = [...html.matchAll(/\b(?:href|src)="([^"]*)"/g)].map((m) => m[1]);
const map = /<script type="importmap">([\s\S]*?)<\/script>/.exec(html);
if (map) found.push(...Object.values(JSON.parse(map[1]).imports));
found.push(...[...html.matchAll(/'((?:assets|data|vendor|src)\/[^']*)'/g)].map((m) => m[1]));
const urls = found.filter((u) => u && !/^(?:[a-z]+:|#|\/\/)/i.test(u)).map((u) => u.replace(/^\.\//, ''));
for (const u of urls) if (u.startsWith('/') || !PINNED.includes(u.split('/')[0])) bad.push('index.html loads ' + u + ', outside the pinned set ' + PINNED.join(', '));

const headers = fs.readFileSync(path.join(ROOT, '_headers'), 'utf8');
if (!/\/r\/\*\n\s+! Cache-Control\n\s+Cache-Control: public, max-age=31536000, immutable/.test(headers)) bad.push('_headers: /r/* must detach Cache-Control and set it immutable');
if (headers.indexOf('/r/*') < headers.indexOf('/*.css')) bad.push('_headers: /r/* must come after /*.css so its detach applies');
if (!/\/h\/\*\n\s+! Cache-Control\n\s+Cache-Control: public, max-age=31536000, immutable/.test(headers)) bad.push('_headers: /h/* must detach Cache-Control and set it immutable');
const build = fs.readFileSync(path.join(ROOT, 'wrangler.jsonc'), 'utf8');
if (!/"command":\s*"[^"]* && node tools\/pin-release\.mjs"/.test(build)) bad.push('wrangler.jsonc: the build must run tools/pin-release.mjs last');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pin-'));
try {
  fs.copyFileSync(path.join(ROOT, 'index.html'), path.join(tmp, 'index.html'));
  for (const p of PINNED) fs.cpSync(path.join(ROOT, p), path.join(tmp, p), { recursive: true });
  const sha = 'abc1234def5678abc1234def5678abc1234def56';
  pin(tmp, 'deadbee');
  pin(tmp, sha);
  const out = fs.readFileSync(path.join(tmp, 'index.html'), 'utf8');
  if ((out.match(/<base /g) || []).length !== 1 || !out.includes('<base href="/r/' + sha + '/">')) bad.push('pin: index.html must hold exactly one <base href="/r/' + sha + '/">');
  if (out.indexOf('<base ') > out.indexOf('<link ')) bad.push('pin: <base> must come before the first <link>');
  if (fs.existsSync(path.join(tmp, 'r', 'deadbee'))) bad.push('pin: an earlier r/<sha>/ is left behind');
  for (const u of urls) if (fs.existsSync(path.join(ROOT, u)) && !fs.existsSync(path.join(tmp, 'r', sha, u))) bad.push('pin: r/<sha>/' + u + ' is missing');
  let threw = false;
  try { pin(tmp, 'not-a-sha'); } catch { threw = true; }
  if (!threw) bad.push('pin: a missing or malformed sha must fail the build');
  await hashRelease(tmp);
  const built = fs.readFileSync(path.join(tmp, 'index.html'), 'utf8');
  const main = /<script type="module" src="(\/h\/shell\.[0-9A-Za-z]+\.js)"/.exec(built)?.[1];
  const three = JSON.parse(/<script type="importmap">([\s\S]*?)<\/script>/.exec(built)[1]).imports.three;
  const files = JSON.parse(/<script type="application\/json" id="release-files">([\s\S]*?)<\/script>/.exec(built)?.[1] || '{}');
  if (!main || !fs.existsSync(path.join(tmp, main))) bad.push('hash: index.html must load the shell bundle from h/');
  if (!/^\/h\//.test(three) || !fs.existsSync(path.join(tmp, three))) bad.push('hash: the import map must point three at h/');
  if (!files['data/terrain.bin']) bad.push('hash: index.html must list the hashed data files');
  if (files['data/campus.json']) bad.push('hash: the source data (data/campus.json) must not be listed: the client loads the tiles');
  const workers = JSON.parse(/<script type="application\/json" id="release-workers">([\s\S]*?)<\/script>/.exec(built)?.[1] || '{}');
  if (!workers['src/core/bootworker.js'] || !fs.existsSync(path.join(tmp, workers['src/core/bootworker.js']))) bad.push('hash: index.html must list the bundled boot worker under h/');
  for (const [from, to] of Object.entries(files)) {
    let expected = fs.readFileSync(path.join(tmp, 'r', sha, from));
    // A baked manifest pins each relative c/ file to its content hash. Verify
    // the rewritten references AND each binary, including after a terrain bake.
    if (/^data\/world\/[^/]+\/chunks\.json$/.test(from)) {
      expected = Buffer.from(JSON.stringify(JSON.parse(expected), (_, v) => {
        if (typeof v !== 'string' || !v.startsWith('c/')) return v;
        const rel = path.posix.join(path.posix.dirname(from), v);
        const data = fs.readFileSync(path.join(tmp, 'r', sha, rel));
        const hash = createHash('sha256').update(data).digest('hex').slice(0, 12);
        const url = '/h/' + rel.replace(/(\.[^.]+)$/, '.' + hash + '$1');
        if (!fs.existsSync(path.join(tmp, url)) || !fs.readFileSync(path.join(tmp, url)).equals(data)) bad.push('hash: missing or changed ' + rel);
        return url;
      }));
    }
    if (!fs.existsSync(path.join(tmp, to)) || !fs.readFileSync(path.join(tmp, to)).equals(expected)) bad.push('hash: ' + to + ' must hold ' + from);
  }
  if (built.indexOf('<script type="importmap">') > built.indexOf('<link rel="modulepreload"')) bad.push('hash: the modulepreloads must follow the import map, or "three" fails to resolve');
  unpin(tmp);
  if (fs.readFileSync(path.join(tmp, 'index.html'), 'utf8') !== html) bad.push('--clean must restore index.html exactly');
  if (fs.existsSync(path.join(tmp, 'r'))) bad.push('--clean must remove r/');
  if (fs.existsSync(path.join(tmp, 'h'))) bad.push('--clean must remove h/');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

if (bad.length) {
  console.error(bad.join('\n'));
  process.exit(1);
}
console.log('pin-check: ok (' + urls.length + ' page URLs under ' + PINNED.join(', ') + ')');
