// Pins the page to one release so a deploy never mixes modules from two builds: copies everything index.html loads by a
// relative URL into r/<sha>/ (served immutable, see _headers) and adds <base href="/r/<sha>/"> to index.html, so every
// module, import-map target, stylesheet, image and data file the page asks for comes from the build that served the page.
// A request for an older release's file reaches the Worker (server/index.js). Workers Builds runs this last in the
// wrangler.jsonc build (WORKERS_CI_COMMIT_SHA is set there); locally it does nothing unless PIN_RELEASE=1, and --clean
// undoes it. node tools/pin-check.mjs checks it.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const PINNED = ['src', 'data', 'assets', 'vendor', 'style.css', 'ui.css', 'touch.css'];
const BASE = /\n\s*<base href="\/r\/[^"]*">/;
const CHARSET = '<meta charset="utf-8">';

export function unpin(root) {
  fs.rmSync(path.join(root, 'r'), { recursive: true, force: true });
  const html = path.join(root, 'index.html');
  fs.writeFileSync(html, fs.readFileSync(html, 'utf8').replace(BASE, ''));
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
    console.log('pin-release: page pinned to r/' + sha + '/');
  }
}
