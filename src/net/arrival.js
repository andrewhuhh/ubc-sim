// Where this page came from, for the inbound funnel (FUNNEL in net/protocol.js, server/funnel.js): the referring site's
// host (never its path or query), the utm_source, utm_medium and utm_campaign tags, whether it is an invite (?i, its
// token sent as `inv`, or the older ?near) or private room (?room) link, which in-app browser opened it, and the device
// class. Sent with POST /api/session, and kept by the server only for the account that request creates. An in-app page
// also sends the random token its "Open in browser" link will carry (`out`), and the page that link opens sends it back
// (`ho`), so the server can tell a hand-off from a lost player; `auto` is the browser saying it is automated (navigator.webdriver).
import { FUNNEL } from './protocol.js';
import { inviteToken } from './invitelink.js';

const tag = (v) => (v ? String(v).toLowerCase().replace(/[^a-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || null : null);

/** The referrer's host without www., m. or l. in front, or null for none or this site. */
export function refHost(referrer, here) {
  try {
    const u = new URL(referrer);
    const host = u.host.toLowerCase().replace(/^(www|m|l|lm|old)\./, '');
    return host && u.host !== here ? host.slice(0, 80) : null;
  } catch {
    return null;
  }
}

/**
 * The in-app browser that opened the page (FUNNEL.apps), from its user agent, or null. Named apps by their token; any
 * other Android WebView by its "; wv)" marker, and any other iOS WebKit view by a missing "Safari/" token (Safari and
 * Safari views keep it; Chrome, Firefox and Edge on iOS carry CriOS, FxiOS or EdgiOS).
 */
export function appOf(ua) {
  if (/musical_ly|BytedanceWebview|TikTok/i.test(ua)) return 'tiktok';
  if (/Instagram/.test(ua)) return 'instagram';
  if (/MessengerForiOS|MessengerLite|Orca-Android|FB_IAB\/MESSENGER/.test(ua)) return 'messenger';
  if (/FBAN|FBAV|FB_IAB/.test(ua)) return 'facebook';
  if (/Snapchat/i.test(ua)) return 'snapchat';
  if (/LinkedInApp/i.test(ua)) return 'linkedin';
  if (/MicroMessenger/i.test(ua)) return 'wechat';
  if (/\bLine\//.test(ua)) return 'line';
  if (/; wv\)/.test(ua) && /Android/.test(ua)) return 'webview';
  if (/\b(iPhone|iPad|iPod)\b/.test(ua) && !/Safari\/|CriOS|FxiOS|EdgiOS|OPiOS/.test(ua)) return 'webview';
  return null;
}

/** 'phone' or 'tablet' for a coarse pointer by its shorter screen side, else 'desktop'. */
export function devOf(coarse, w, h) {
  return !coarse ? 'desktop' : Math.min(w, h) < 600 ? 'phone' : 'tablet';
}

const TOKEN = /^[a-z0-9]{16}$/;

/** `href` with the hand-off token as its ?ho= tag, for the "Open in browser" link. */
export function handoffUrl(href, token) {
  const u = new URL(href);
  if (TOKEN.test(token || '')) u.searchParams.set('ho', token);
  return u.href;
}

/** The arrival as POST /api/session takes it. `out` is kept only in an in-app browser. */
export function arrivalOf({ search = '', referrer = '', host = '', ua = '', coarse = false, w = 0, h = 0, token = null, auto = false } = {}) {
  const q = new URLSearchParams(search);
  const inv = inviteToken(search);
  const link = q.has('i') || q.has('near') ? 'invite' : q.has('room') ? 'room' : null;
  const out = { ref: refHost(referrer, host), src: tag(q.get('utm_source')), med: tag(q.get('utm_medium')), camp: tag(q.get('utm_campaign')), link, app: appOf(ua), dev: devOf(coarse, w, h), ho: TOKEN.test(q.get('ho') || '') ? q.get('ho') : null, inv, auto: auto === true ? true : null };
  if (out.app && TOKEN.test(token || '')) out.out = token;
  return Object.fromEntries(Object.entries(out).filter(([k, v]) => v != null && (k !== 'link' || FUNNEL.links.includes(v))));
}

let mine = null, search = null;

/** This in-app page's hand-off token: random, kept for the tab so a reload hands on the same one. */
export function handoffToken() {
  if (mine) return mine;
  try { mine = sessionStorage.getItem('ubcsim.ho'); } catch {}
  if (!TOKEN.test(mine || '')) {
    mine = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => (b % 36).toString(36)).join('');
    try { sessionStorage.setItem('ubcsim.ho', mine); } catch {}
  }
  return mine;
}

/** The page's query as it arrived. The ?ho= tag is then taken off the address, so a shared or reloaded link never carries it. */
function arrivedWith() {
  if (search != null) return search;
  search = location.search;
  const u = new URL(location.href);
  if (u.searchParams.has('ho')) {
    u.searchParams.delete('ho');
    try { history.replaceState(history.state, '', u.href); } catch {}
  }
  return search;
}

/** This page's arrival. Read when the session starts, not at import, so tools that import the game in Node don't touch the page. */
export const pageArrival = () => arrivalOf({
  token: appOf(navigator.userAgent) ? handoffToken() : null,
  auto: navigator.webdriver === true,
  search: arrivedWith(),
  referrer: document.referrer,
  host: location.host,
  ua: navigator.userAgent,
  coarse: matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0,
  w: screen.width,
  h: screen.height,
});
