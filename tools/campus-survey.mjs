import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../data/', import.meta.url));
const read = file => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const keyOf = b => b.id + '@' + b.p[0] + ',' + b.p[1];

// Survey files are build inputs. Only ship geometry for accepted buildings in
// their ordinary 512 m tiles. An id by itself is ambiguous in campus.json.
export function attachSurvey(campus, heights = read('building-survey.json'), roofs = read('roof-survey.json'),
  models = fs.existsSync(path.join(root, 'landmark-overrides.json')) ? read('landmark-overrides.json') : {}) {
  const unused = new Set(Object.keys(models));
  let count = 0, stepped = 0, parts = 0;
  for (const b of campus.buildings) {
    const row = heights[b.id];
    if (!row?.applyHeight || row.gameName !== (b.n || '') || row.anchor[0] !== b.p[0] ||
        row.anchor[1] !== b.p[1] || row.anchor[2] !== b.p.length) continue;
    const key = keyOf(b), h = row.height;
    if (!Number.isFinite(h) || h < 3.5 || h > 90) throw new Error('Invalid survey height for ' + key);
    const survey = b.survey = { h, code: row.code, original: b.H };
    count++;
    if (Object.hasOwn(models, key)) {
      survey.model = models[key];
      unused.delete(key);
      continue;
    }
    const profile = roofs.profiles[key], tiers = roofs.buildings[key];
    // A different era or a neighbouring building can have the same footprint.
    // Reject incompatible vertical profiles. Never add risers to a maximum height.
    if (!profile || !tiers?.length || Math.abs(profile.top - h) > Math.max(3, h * 0.15)) continue;
    const rise = Math.max(...tiers.map(t => t[0]));
    if (h - rise < Math.max(3.5, (b.l || 1) * 2.35)) continue;
    for (const [r, p] of tiers) {
      if (!Number.isFinite(r) || r <= 0 || p.length < 6 || p.length % 2 || !p.every(Number.isFinite))
        throw new Error('Invalid roof tier for ' + key);
    }
    survey.tiers = tiers;
    stepped++;
    parts += tiers.length;
  }
  if (unused.size) throw new Error('Unmatched landmark overrides: ' + [...unused].join(', '));
  return { count, stepped, parts };
}
