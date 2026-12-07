import { describe, it, expect } from 'vitest';
import { appOf } from '../../src/net/arrival.js';
import { browserUrl } from '../../src/ui/loadgate.js';

// User agents seen on ubcsim.ca (Workers logs, Dec 2026) and the in-app browsers' published forms.
const UA = {
  safari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.6.1 Mobile/15E148 Safari/604.1',
  chromeIos: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/158.0.0.0 Mobile/15E148 Safari/604.1',
  chromeAndroid: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36',
  desktop: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.6.2 Safari/605.1.15',
  instagramIos: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 412.0.0.27.81 (iPhone15,3; iOS 18_7; en_CA; en; scale=3.00; 1290x2796; 123456789)',
  facebookIos: 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/530.0.0.41.95;FBDV/iPhone16,2;FBMD/iPhone;FBSN/iOS;FBSV/27.2.1]',
  facebookAndroid: 'Mozilla/5.0 (Linux; Android 12; moto g 5G (2022) Build/S1SA32.38; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/158.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/530.0.0.47.70;]',
  instagramAndroid: 'Mozilla/5.0 (Linux; Android 15; CPH2653 Build/AP3A.240617.008; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/158.0.0.0 Mobile Safari/537.36 Instagram 412.0.0.35.87 Android',
  messengerIos: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/MessengerForiOS;FBAV/530.0.0.30.104]',
  tiktok: 'Mozilla/5.0 (Linux; Android 14; SM-S918W Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/158.0.0.0 Mobile Safari/537.36 musical_ly_2024',
  wechat: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.60(0x18003c2f) NetType/WIFI Language/zh_CN',
  androidWebview: 'Mozilla/5.0 (Linux; Android 16; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/158.0.0.0 Mobile Safari/537.36',
  iosWebview: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
};

describe('in-app browsers', () => {
  it('names each in-app browser and leaves real browsers alone', () => {
    const got = Object.fromEntries(Object.entries(UA).map(([k, v]) => [k, appOf(v)]));
    expect(got).toEqual({
      safari: null, chromeIos: null, chromeAndroid: null, desktop: null,
      instagramIos: 'instagram', facebookIos: 'facebook', facebookAndroid: 'facebook', instagramAndroid: 'instagram', messengerIos: 'messenger',
      tiktok: 'tiktok', wechat: 'wechat', androidWebview: 'webview', iosWebview: 'webview',
    });
  });

  it('hands the page to Safari on iOS and to the default browser on Android, keeping the link', () => {
    expect(browserUrl('https://ubcsim.ca/?near=ab12', true)).toBe('x-safari-https://ubcsim.ca/?near=ab12');
    expect(browserUrl('https://ubcsim.ca/?near=ab12', false)).toBe('intent://ubcsim.ca/?near=ab12#Intent;scheme=https;S.browser_fallback_url=https%3A%2F%2Fubcsim.ca%2F%3Fnear%3Dab12;end');
  });
});
