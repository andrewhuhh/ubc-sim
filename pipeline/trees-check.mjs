// Isolated planting check. Run in separate module contexts for the original and surveyed planners.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

if (!process.argv[2]) {
  for (const tier of ['low', 'medium', 'high', 'ultra']) {
    const run = (survey) => JSON.parse(execFileSync(process.execPath, [fileURLToPath(import.meta.url), tier, survey], { encoding: 'utf8' }).trim().split('\n').at(-1));
    const base = run('0'), after = run('1');
    assert.equal(base.surveyed, 0);
    assert.equal(base.existing, after.existing);
    assert.equal(base.positionHash, after.positionHash, 'Original tree IDs or positions changed');
    assert.ok(after.matched > 0 && after.appended > 0);
    console.log(tier, after);
  }
  process.exit(0);
}
await import('../tools/browserish.mjs');
location.search = '?baked=0&quality=' + process.argv[2] + '&survey=' + process.argv[3];
const src = (p) => import('../src/' + p + '.js');
const { loadTerrain } = await src('world/terrain');
const { plantRealTrees, pruneRealTrees } = await src('world/vegetation');
const { treeSpec, plantCampus, SPECIES } = await src('world/trees');
const { GPS_TREES } = await src('world/treeinventory');
const { initClearance, isClear, keepClear } = await src('world/clear');
const { nearLine, raceKeep } = await src('activities/races/racerules');
const { stormKeep } = await src('activities/rec/stormrules');
const { Group } = await import('three');
await loadTerrain();
const data = JSON.parse(readFileSync(new URL('../data/campus.json', import.meta.url)));
plantRealTrees(data, nearLine);
(await src('activities/clubs/clubdata')).prepareArchery(data);
(await src('activities/farm/farm')).prepareFarm(data);
keepClear([...stormKeep(), ...raceKeep()]);
(await src('world/pools')).addPools(data, new Group());
(await src('world/streets')).planStreets(data);
pruneRealTrees(data);
(await src('landmarks/landmarks')).addLandmarks.prepare(data);
(await src('landmarks/northshore')).prepareNorthShore(data);
(await src('landmarks/macinnes')).prepareMacInnes(data);
initClearance(data);
const before = data.trees.length;
plantCampus(data);
const gps = new Set(GPS_TREES.map(([x, z]) => [x / 10, z / 10].join(',')));
let appended = 0, matched = 0;
for (const [i, t] of data.trees.entries()) {
  const { sp, s, sy, surveyed } = treeSpec(t);
  if (!surveyed) continue;
  assert.ok(s > 0 && sy > 0 && Number.isFinite(s + sy));
  assert.ok(!nearLine(t[0], t[1]));
  if (t[5][1]) assert.ok(Math.abs(SPECIES[sp].H * sy - t[5][1] / 10) < 1e-6);
  if (i < before) { matched++; continue; }
  appended++;
  const [x, z] = t;
  assert.ok(gps.has([x, z].join(',')) && t[5][1] && t[5][2]);
  assert.ok(isClear(x, z, 2, new Set()));
  for (let j = 0; j < i; j++) {
    const prev = data.trees[j];
    assert.ok((x - prev[0]) ** 2 + (z - prev[1]) ** 2 >= 36 - 1e-9, 'Duplicate crown at ' + x + ',' + z);
  }
}
const existing = data.trees.length - appended;
const positionHash = createHash('sha256').update(JSON.stringify(data.trees.slice(0, existing).map((t) => t.slice(0, 2)))).digest('hex');
console.log(JSON.stringify({ existing, matched, appended, surveyed: matched + appended, positionHash }));
