import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { hashRelease, pin, PINNED } from './pin-release.mjs';

const root = path.resolve(import.meta.dirname, '..');
const bench = path.join(import.meta.dirname, 'ios-bench');
const sha = execFileSync('git', ['rev-parse', '--short=12', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
const build = process.argv[2] === '--build';
const dir = build ? path.resolve(process.argv[3]) : fs.mkdtempSync(path.join(os.tmpdir(), 'ios-bench-'));
if (build) fs.mkdirSync(dir);
const out = (file) => path.join(dir, file);
function replace(file, needle, value) {
  const source = fs.readFileSync(out(file), 'utf8');
  if (!source.includes(needle)) throw new Error(`Missing benchmark insertion point: ${needle}`);
  fs.writeFileSync(out(file), source.replace(needle, () => value));
}

async function prepare() {
  for (const file of ['data/world/ubc/chunks.json', 'data/map/ubc', 'data/world/split']) fs.accessSync(path.join(root, file));
  for (const file of [...PINNED, 'index.html', 'icons', 'favicon.ico', 'site.webmanifest']) fs.cpSync(path.join(root, file), out(file), { recursive: true });
  fs.writeFileSync(out('version.json'), JSON.stringify({ sha }));
  fs.copyFileSync(path.join(bench, 'sample.js'), out('src/sample.js'));
  replace('src/main.js', "['localhost', '127.0.0.1'].includes(location.hostname) ? location.search : ''", "'autostart&time=12&weather=clear'");
  replace('src/main.js', 'prof.end(renderer.info.programs);', `prof.end(renderer.info.programs);
  if (!booting && state === 'play') sample(renderer, prof);`);
  replace('src/main.js', "bootMark('code');", "import { sample } from './sample.js';\nbootMark('code');");
  replace('src/ui/shell.js', "stageEnd('shell');", "import '../sample.js';\nstageEnd('shell');");
  pin(dir, sha);
  const { main } = await hashRelease(dir);
  replace('index.html', '<meta charset="utf-8">', '<meta charset="utf-8"><script src="/setup.js"></script>');
  replace('index.html', `<script type="module" src="${main}" onerror="bootRetry()"></script>`,
    `<script type="module">if (window.benchRun) import('${main}').catch(() => window.benchStop('module error'));</script>`);
  fs.renameSync(out('index.html'), out('run.html'));
  for (const f of ['index.html', 'setup.js', '_headers']) fs.copyFileSync(path.join(bench, f), out(f));
  for (const f of PINNED) fs.rmSync(out(f), { force: true, recursive: true });
  fs.copyFileSync(path.join(root, 'ui.css'), out('ui.css'));
  fs.cpSync(path.join(root, 'src/ui/kit'), out('src/ui/kit'), { recursive: true });
  fs.cpSync(path.join(root, 'vendor/fonts'), out('vendor/fonts'), { recursive: true });
}

async function emulate() {
  const { chromium, devices } = await import('playwright');
  const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.webp': 'image/webp', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
  const headers = Object.fromEntries(fs.readFileSync(out('_headers'), 'utf8').trim().split('\n').slice(1).map((line) => line.trim().split(/: (.*)/)));
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost').pathname;
    const file = out(url === '/' ? 'index.html' : url);
    if (req.method !== 'GET' || !file.startsWith(dir + path.sep) || !fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return res.writeHead(404).end();
    res.writeHead(200, { ...headers, 'Cache-Control': /^\/[hr]\//.test(url) ? 'public, max-age=3600' : 'no-store', 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.BOOT_CHROMIUM || undefined, channel: process.env.BOOT_CHROMIUM ? undefined : 'chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const page = await browser.newPage({ ...devices['iPhone 15 Pro'] });
    let unexpected = 0;
    page.on('request', (r) => {
      if (/^https?:/.test(r.url()) && (new URL(r.url()).origin !== origin || r.method() !== 'GET' || new URL(r.url()).pathname.startsWith('/api/'))) unexpected++;
    });
    page.on('pageerror', () => { unexpected++; });
    await page.goto(origin);
    for (const pass of ['cold', 'warm']) {
      await page.click('button#start');
      await page.waitForURL('**/run.html*');
      await page.waitForURL(origin + '/', { timeout: 420000 });
      const result = await page.evaluate(() => JSON.parse(localStorage.getItem('bench.result')));
      console.log(JSON.stringify({ platform: 'Chromium SwiftShader emulation', pass, ...result, unexpected }));
      if (unexpected || result?.outcome !== 'complete' || result.latePrograms) throw new Error('Benchmark did not finish cleanly');
    }
  } finally {
    await browser?.close();
    server.close();
  }
}

try {
  await prepare();
  if (build) console.log('Private static bundle (not served):', dir);
  else await emulate();
} finally {
  if (!build) fs.rmSync(dir, { recursive: true, force: true });
}
