import assert from 'node:assert/strict';
import '../tools/browserish.mjs';
const { BOOT,QUALITY,graphicsSave,saveGraphics,resolveQuality,applyGraphics,setProbedTier,needsReload,pixelRatio } = await import('../src/core/quality.js');
Object.assign(globalThis, {innerWidth:1440,innerHeight:900,devicePixelRatio:1});
const save = preset=>saveGraphics({preset,over:{},bench:null});
for(const preset of ['eco','low','medium','high','ultra','auto']) {
  save(preset);
  setProbedTier('medium');
  const tier = preset==='eco' ? 'low' : preset==='auto' ? 'medium' : preset;
  assert.equal(graphicsSave().preset,preset);
  assert.equal(QUALITY.tier,tier);
  assert.equal(BOOT.lean,preset==='eco');
  assert.equal(QUALITY.lean,BOOT.lean);
  assert(!needsReload());
  if (tier==='low') {
    assert(Math.abs(pixelRatio()**2*innerWidth*innerHeight-QUALITY.pixelBudget)<1);
    assert.equal(QUALITY.post+QUALITY.shadows,0);
  }
}
save('eco');
applyGraphics();
assert(needsReload());
assert(!QUALITY.lean);
setProbedTier('high');
assert(QUALITY.lean);
assert.equal(resolveQuality({...graphicsSave(),over:{scale:'75'}}).scale,'75');
save('low');
assert(needsReload());
setProbedTier('high');
assert(!QUALITY.lean);
console.log('OK · six presets, pixel budgets, reloads, overrides');
