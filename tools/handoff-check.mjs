// The in-app hand-off on the client (src/net/arrival.js, src/ui/loadgate.js): the token an in-app page sends and puts on
// its "Open in browser" link, the arrival that carries it back, and the tag coming off the address once read.
// node tools/handoff-check.mjs
import './browserish.mjs';

let failed = 0;
const check = (ok, what) => { if (!ok) failed++; console.log((ok ? 'ok   ' : 'FAIL ') + what); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const { arrivalOf, handoffUrl, handoffToken, pageArrival } = await import('../src/net/arrival.js');
const { browserUrl } = await import('../src/ui/loadgate.js');

const t = 'abcdefgh12345678', IG = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 410.0';
check(same(arrivalOf({ ua: IG, token: t, coarse: true, w: 390, h: 844 }), { app: 'instagram', dev: 'phone', out: t }), 'an in-app arrival sends its token');
check(same(arrivalOf({ ua: 'Mozilla/5.0 Version/26.0 Safari/604.1', token: t }), { dev: 'desktop' }), 'a real browser sends none');
check(same(arrivalOf({ search: '?ho=' + t + '&utm_source=ig' }), { src: 'ig', dev: 'desktop', ho: t }), 'the opened page sends the token back');
check(same(arrivalOf({ search: '?ho=NOPE' }), { dev: 'desktop' }), 'a malformed token is dropped');
check(same(arrivalOf({ auto: true }), { dev: 'desktop', auto: true }) && same(arrivalOf({ auto: 'yes' }), { dev: 'desktop' }), 'auto is sent only when the browser says it is automated');
check(handoffUrl('https://ubcsim.ca/?near=AB12', t) === 'https://ubcsim.ca/?near=AB12&ho=' + t, 'the link keeps its query and gains the token');
check(handoffUrl('https://ubcsim.ca/?ho=' + t, 'zyxwvuts87654321') === 'https://ubcsim.ca/?ho=zyxwvuts87654321', 'and replaces an older one');
check(handoffUrl('https://ubcsim.ca/', 'nope') === 'https://ubcsim.ca/', 'a bad token is never put on a link');
check(browserUrl(handoffUrl('https://ubcsim.ca/', t), true) === 'x-safari-https://ubcsim.ca/?ho=' + t, 'the Safari link carries it');
check(browserUrl(handoffUrl('https://ubcsim.ca/', t), false).startsWith('intent://ubcsim.ca/?ho=' + t + '#Intent;') && browserUrl(handoffUrl('https://ubcsim.ca/', t), false).includes(encodeURIComponent('?ho=' + t)), 'the Android intent and its fallback carry it');

const mine = handoffToken();
check(/^[a-z0-9]{16}$/.test(mine) && handoffToken() === mine, 'the page token is 16 characters and stable');

const bag = new Map();
globalThis.sessionStorage = { getItem: (k) => bag.get(k) ?? null, setItem: (k, v) => bag.set(k, String(v)) };
globalThis.matchMedia = () => ({ matches: false });
globalThis.screen = { width: 1280, height: 720 };
let href = 'https://ubcsim.ca/?utm_source=ig&ho=' + t;
Object.defineProperty(globalThis, 'location', { configurable: true, get: () => ({ href, search: new URL(href).search, host: 'ubcsim.ca' }) });
Object.defineProperty(globalThis, 'document', { configurable: true, value: { referrer: '' } });
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'Mozilla/5.0 Version/26.0 Safari/604.1', maxTouchPoints: 0, webdriver: false } });
globalThis.history = { state: null, replaceState: (_s, _t, url) => { href = url; } };
const first = pageArrival();
check(first.ho === t && first.src === 'ig' && !('out' in first) && !('auto' in first), 'the page reads its token');
check(href === 'https://ubcsim.ca/?utm_source=ig', 'and takes it off the address');
check(pageArrival().ho === t, 'a retried session start still carries it');

process.exit(failed ? 1 : 0);
