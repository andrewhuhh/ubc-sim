import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const PIXEL = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';
const LINUX = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const setup = (ua, platform) => {
  Object.defineProperty(globalThis, 'navigator', { value: { userAgent: ua, userAgentData: platform ? { platform } : undefined, maxTouchPoints: 5 }, configurable: true });
  globalThis.location = { search: '' };
  globalThis.matchMedia = () => ({ matches: true });
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
};
const mode = process.argv[2];
if (mode === 'ios') {
  setup(IPHONE);
  const ios = await import('../src/core/device.js');
  assert.equal(ios.DEFAULT_PRESET, 'auto');
  assert.equal(ios.autoTier('high'), 'high');
  process.exit(0);
}
setup(PIXEL, 'Android');
const { isAndroid } = await import('../src/core/device.js');
assert.equal(isAndroid(PIXEL), true);
assert.equal(isAndroid(PIXEL, 'Android'), true);
assert.equal(isAndroid(LINUX, 'Android'), true, 'UA-CH wins over a frozen UA');
assert.equal(isAndroid(PIXEL, 'Linux'), false);
assert.equal(isAndroid(IPHONE), false);
assert.equal(isAndroid(IPAD), false);
assert.equal(isAndroid(LINUX), false);
assert.equal(isAndroid(''), false);

const droid = await import('../src/core/device.js');
assert.equal(droid.DEFAULT_PRESET, 'low');
assert.equal(droid.autoTier('ultra'), 'low');
execFileSync(process.execPath, [process.argv[1], 'ios'], { stdio: 'inherit' });
console.log('device-check ok');
