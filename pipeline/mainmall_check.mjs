import { ROOT } from '../tools/browserish.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const dir = path.join(ROOT,'data/mainmall');
const read = name => fs.readFileSync(path.join(dir,name));
const info = JSON.parse(read('surface.json'));
const enabled = process.argv[2];
if (!enabled) {
  const runs = ['0','1'].map(flag => JSON.parse(execFileSync(process.execPath, [fileURLToPath(import.meta.url),flag],{encoding:'utf8'})));
  const [before,after] = runs;
  assert.equal(before.n, after.n);
  assert.deepEqual(before.control, after.control);
  assert.equal(before.grade,'');
  assert.equal(after.grade, info.ground.patchVersion);
  assert(after.mae < before.mae && before.n > 50000);
  console.log(JSON.stringify({before,after},null,2));
} else {
  location.search = '?quality=high&mall='+enabled;
  const {loadTerrain,buildTerrain,heightAt} = await import('../src/world/terrain.js');
  const {GRADE} = await import('../src/world/mainmallgrade.js');
  await loadTerrain();
  const world=buildTerrain(()=>{});
  const z0=-990,x0=-850;
  const ground=read('lidar-ground.bin'), flags=read('lidar-flags.bin');
  const [l,t,r,b]=info.boundsXZ;
  const errors=[];
  for(let i=0;i<flags.length;i++) {
    const x=x0+i%400+.5,z=z0+Math.floor(i/400)+.5;
    if (!(flags[i]&1) || x<l+12 || x>r-12 || z<t+12 || z>b-12) continue;
    const y=ground.readInt16LE(i*2)/100-info.ground.biasMetres;
    errors.push(Math.abs(y-heightAt(x,z)));
  }
  errors.sort((a,b)=>a-b);
  const n=errors.length;
  const result={grade:GRADE,n,mae:errors.reduce((s,x)=>s+x,0)/n,median:errors[Math.floor(n*.5)],p95:errors[Math.floor(n*.95)],triangles:world.geometry.index.count/3,control:[[0,0],[500,500],[-910,-800],[-350,-740]].map(([x,z])=>heightAt(x,z))};
  assert(Number.isFinite(result.mae));
  console.log(JSON.stringify(result));
}
