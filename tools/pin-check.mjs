// Checks the release pinning in tools/pin-release.mjs: everything index.html loads by a relative URL is copied into
// r/<sha>/, pinning adds exactly one <base> and --clean restores index.html byte for byte, and _headers makes r/*
// immutable. Run: node tools/pin-check.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PINNED, pin, unpin } from './pin-release.mjs';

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
const build = fs.readFileSync(path.join(ROOT, 'wrangler.jsonc'), 'utf8');
if (!/"command":\s*"[^"]*bake-world\.mjs && node tools\/pin-release\.mjs"/.test(build)) bad.push('wrangler.jsonc: the build must run tools/pin-release.mjs last');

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
  unpin(tmp);
  if (fs.readFileSync(path.join(tmp, 'index.html'), 'utf8') !== html) bad.push('--clean must restore index.html exactly');
  if (fs.existsSync(path.join(tmp, 'r'))) bad.push('--clean must remove r/');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

if (bad.length) {
  console.error(bad.join('\n'));
  process.exit(1);
}
console.log('pin-check: ok (' + urls.length + ' page URLs under ' + PINNED.join(', ') + ')');
