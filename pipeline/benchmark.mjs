import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { chromium } from 'playwright';

// Use the upstream benchmark loop, including its GPU and draw accounting. Only the
// camera list and an after-sample screenshot hook change in the served copy.
const variant = process.argv[2] || 'survey';
const relief = variant.startsWith('relief-');
const mall = relief || variant.startsWith('mall-');
const tier = ['low','medium','ultra','eco'].find(t => variant === 'relief-'+t) || 'high';
const views = (relief ? [
  ['terraces', [-704,13,-733.5], [-688,.5,-749.8]],
  ['steps', [-696,1.7,-739.4], [-686,.65,-751.8]],
  ['ikb', [-657.64,2.15,-741.40], [-624.55,9.6,-760.07]],
  ['koerner', [-734.42,2.4,-698.61], [-765.51,8.5,-682.55]],
  ['canopy', [-648,30,-542], [-732,7,-705]],
  ['avenue', [-679,1.75,-606], [-755,7,-755]],
  ['roof', [-645,65,-733], [-598,12,-785]],
  ['outline', [-576,88,-666], [-601,3,-588]],
] : mall ? [
  ['axis', [-707, 2, -668], [-753, 4, -755]],
  ['library', [-703, 25, -736], [-633, 5, -766]],
  ['walk', [-679, 1.75, -615], [-632, 2.4, -525]],
  ['plaza', [-789, 37, -817], [-745, 1, -749]],
  ['aerial', [-690, 97, -661], [-660, 0, -761]],
  ['quadrangle', [-690, 66, -730], [-682, 2, -745]],
] : [
  ['main-mall', [-652, 1.8, -749], [-617, 9, -769]],
  ['nest', [-460, 1.85, -650], [-398, 11, -677]],
  ['shrum', [-225, 2, -631], [-209, 13, -565]],
  ['campus', [-540, 155, -365], [-582, 3, -709]],
]).map(([name, eye, look]) => ({ name, eye, look, at: [eye[0] - 8, eye[2] - 8] }));
const root = path.resolve(process.argv[3] || '.');
const locked = mall && !variant.endsWith('-before') ?
  JSON.parse(fs.readFileSync('captures/'+(relief?'relief':'mall')+'-before/report.json')).cameras : null;
const out = path.resolve('captures', process.argv[2] || 'survey');
fs.mkdirSync(out, { recursive: true });
const types = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json', '.woff2':'font/woff2', '.webp':'image/webp', '.png':'image/png', '.svg':'image/svg+xml', '.wasm':'application/wasm' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  const base = variant === 'relief-before' && root.endsWith('relief-base') && /^\/(assets|vendor|data)\//.test(url) ? path.resolve('.') : root;
  const file = path.join(base, url === '/' ? 'index.html' : url);
  if (!file.startsWith(base + path.sep) || !fs.statSync(file, { throwIfNoEntry:false })?.isFile()) return res.writeHead(404).end();
  let data = fs.readFileSync(file);
  if (url === '/src/core/bootperf.js') data = data.toString()
    .replace("MODE === 'bench' && VANTAGES", "MODE === 'bench' && " + JSON.stringify(views))
    .replace('measure(ctx, v, 5000, 5000)', relief ? 'measure(ctx, v, 2200, 3000)' : 'measure(ctx, v, 4000, 5000)');
  // Take the shot after counters are read and before restoring the game camera.
  if (url === '/src/core/bootperf.js') data = data.toString().replace('then((counts) => {', 'then(async (counts) => { await window.takeShot(v.name);');
  if (mall && url === '/src/core/bootperf.js') data = data.toString().replace('const begin = quality.begin,',
    'const fixed = (' + JSON.stringify(locked) + ')?.[v.name];' +
    'if(fixed){eye[1]=fixed.eye[1];look[1]=fixed.look[1];}' +
    '(window.mallCameras ??= {})[v.name]={eye,look}; const begin = quality.begin,');
  res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' }).end(data);
}).listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome', args: ['--enable-precise-memory-info', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({viewport: mall ? {width:1440, height:900} : {width:1280, height:720}});
  const errors = [];
  page.on('pageerror', e => { errors.push(e.message); console.error(e); });
  page.on('console', m => { if (m.text().includes('Shader Error')) errors.push(m.text().slice(0,750)); if (m.text().startsWith('[perf] boot')) console.log('Booted'); else if (m.type() === 'error' && !m.text().includes('404')) console.error(m.text().slice(0,300)); });
  await page.exposeFunction('takeShot', async name => {
    await page.screenshot({path:path.join(out, name+'.jpg'), quality:93, style:'body > *:not(#scene) { visibility:hidden!important } #scene { visibility:visible!important }'});
    console.log('Captured',name);
  });
  await page.addInitScript(() => addEventListener('ubc-perf', e => { window.campusResult = e.detail; }));
  const survey = '&mall=' + (mall && variant !== 'mall-before' ? '1' : '0') + '&relief=' + (relief && variant !== 'relief-before' ? '1' : '0');
  await page.goto('http://127.0.0.1:'+server.address().port+'/?perf=bench&autostart&quality='+tier+'&weather=clear&time=14&season=summer&net=local&baked=0'+survey, {waitUntil:'domcontentloaded', timeout:120000});
  if (await page.locator('#shell input').isVisible()) {
    await page.fill('#shell input', 'Campus Survey');
    await page.evaluate(() => document.getElementById('shell').requestSubmit());
  }
  await page.waitForFunction(() => window.campusResult, null, {timeout:360000});
  const report = await page.evaluate(() => window.campusResult);
  if (mall) {
    report.cameras = await page.evaluate(() => window.mallCameras);
    if (Object.keys(report.cameras).length !== views.length) throw new Error('Missing world cameras');
    report.surface = await page.evaluate(() => performance.getEntriesByType('resource')
      .filter(e => e.name.includes('/mainmall/surface-')).map(e => ({ name:new URL(e.name).pathname,bytes:e.decodedBodySize })));
    if (locked && ((!report.surface.length && tier !== 'eco') || JSON.stringify(locked) !== JSON.stringify(report.cameras))) throw new Error('Surface or camera mismatch');
  }
  console.table(report.vantages.map(({name,fps,calls,tris})=>({name,fps,calls,tris})));
  fs.writeFileSync(path.join(out,'report.json'), JSON.stringify({...report, views, errors},null,2)+'\n');
  if (errors.length || report.vantages.some(v=>!v.frames)) process.exitCode=1;
} finally {
  await browser.close();
  server.close();
}
