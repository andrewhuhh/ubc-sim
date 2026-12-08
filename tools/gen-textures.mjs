// Generates texture source images with Google Gemini image generation from a committed manifest (docs/MATERIALS.md).
// Build-time only: the game never calls this API. Usage:
//   GEMINI_API_KEY=... node tools/gen-textures.mjs [id ...] [--force] [--manifest tools/texgen/manifest.json]
// Each manifest entry: { id, prompt, seed, aspect?, size?, input? (path of an image sent with the prompt) }.
// Writes tools/texgen/raw/<id>.<ext> and records model, seed, prompt hash and the response's sha256 in
// tools/texgen/lock.json; an entry whose lock matches is skipped, so a rerun never re-rolls committed art.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const MODEL = 'gemini-nano-banana-3';
const URL_ = 'https://generativelanguage.googleapis.com/v1beta/models/' + MODEL + ':generateContent';
const args = process.argv.slice(2), force = args.includes('--force');
const mi = args.indexOf('--manifest'), MANIFEST = mi >= 0 ? args[mi + 1] : 'tools/texgen/manifest.json';
const only = args.filter((a, i) => !a.startsWith('--') && i !== mi + 1 || (mi < 0 && !a.startsWith('--')));
const dir = path.dirname(MANIFEST), RAW = path.join(dir, 'raw'), LOCK = path.join(dir, 'lock.json');
const key = process.env.GEMINI_API_KEY;
if (!key) { console.error('gen-textures: set GEMINI_API_KEY'); process.exit(1); }
const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
const lock = fs.existsSync(LOCK) ? JSON.parse(fs.readFileSync(LOCK, 'utf8')) : {};
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
fs.mkdirSync(RAW, { recursive: true });

for (const e of manifest.textures) {
  if (only.length && !only.includes(e.id)) continue;
  const prompt = (manifest.style ? manifest.style + ' ' : '') + e.prompt;
  const want = sha(JSON.stringify([MODEL, prompt, e.seed, e.aspect, e.size, e.input ? sha(fs.readFileSync(e.input)) : null]));
  if (!force && lock[e.id]?.request === want && fs.existsSync(path.join(RAW, lock[e.id].file))) { console.log('skip ' + e.id); continue; }
  const parts = [{ text: prompt }];
  if (e.input) parts.push({ inlineData: { mimeType: 'image/png', data: fs.readFileSync(e.input).toString('base64') } });
  const body = { contents: [{ role: 'user', parts }], generationConfig: { responseModalities: ['IMAGE'], seed: e.seed, imageConfig: { aspectRatio: e.aspect || '1:1', imageSize: e.size || '1K' } } };
  const t0 = Date.now();
  const res = await fetch(URL_, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body) });
  const json = await res.json();
  if (!res.ok) { console.error('fail ' + e.id + ': ' + res.status + ' ' + JSON.stringify(json.error || json).slice(0, 600)); process.exitCode = 1; continue; }
  const img = json.candidates?.[0]?.content?.parts?.find((p) => p.inlineData);
  if (!img) { console.error('fail ' + e.id + ': no image: ' + JSON.stringify(json).slice(0, 600)); process.exitCode = 1; continue; }
  const buf = Buffer.from(img.inlineData.data, 'base64'), ext = img.inlineData.mimeType === 'image/jpeg' ? 'jpg' : 'png', file = e.id + '.' + ext;
  fs.writeFileSync(path.join(RAW, file), buf);
  lock[e.id] = { request: want, model: json.modelVersion || MODEL, seed: e.seed, file, sha256: sha(buf), bytes: buf.length, usage: json.usageMetadata, at: new Date().toISOString() };
  fs.writeFileSync(LOCK, JSON.stringify(lock, null, 2) + '\n');
  console.log('ok ' + e.id + ' ' + buf.length + ' B ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s ' + JSON.stringify(json.usageMetadata || {}));
}
