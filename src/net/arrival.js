// Where this page came from, for the inbound funnel (FUNNEL in net/protocol.js, server/funnel.js): the referring site's
// host (never its path or query), the utm_source, utm_medium and utm_campaign tags, whether it is an invite (?near) or
// private room (?room) link, which in-app browser opened it, and the device class. Sent with POST /api/session, and
// kept by the server only for the account that request creates.
import { FUNNEL } from './protocol.js';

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

/** The arrival as POST /api/session takes it. */
export function arrivalOf({ search = '', referrer = '', host = '', ua = '', coarse = false, w = 0, h = 0 } = {}) {
  const q = new URLSearchParams(search);
  const link = q.has('near') ? 'invite' : q.has('room') ? 'room' : null;
  const out = { ref: refHost(referrer, host), src: tag(q.get('utm_source')), med: tag(q.get('utm_medium')), camp: tag(q.get('utm_campaign')), link, app: appOf(ua), dev: devOf(coarse, w, h) };
  return Object.fromEntries(Object.entries(out).filter(([k, v]) => v != null && (k !== 'link' || FUNNEL.links.includes(v))));
}

/** This page's arrival. Read when the session starts, not at import, so tools that import the game in Node don't touch the page. */
export const pageArrival = () => arrivalOf({
  search: location.search,
  referrer: document.referrer,
  host: location.host,
  ua: navigator.userAgent,
  coarse: matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0,
  w: screen.width,
  h: screen.height,
});
