import { appOf } from './arrival.js';
import { BOOT } from './protocol.js';

export function iosBrowser(ua) {
  const app = appOf(ua);
  if (app) return app === 'instagram' ? app : 'other-app';
  if (/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua)) return 'other-browser';
  return /Version\/[\d.]+.*Safari\//.test(ua) ? 'safari-like' : 'unknown';
}

export function bootProgress(ua, navigation, send) {
  const ios_browser = iosBrowser(ua);
  let retry = navigation === 'reload' ? 'reload' : navigation === 'navigate' ? 'navigation' : 'unknown';
  let prev = null, elapsed = 0, next = 0, pulse = 0, fault = null, vis = null;
  const report = (hidden) => {
    vis = hidden ? 'hidden' : 'visible';
    send({ ios_browser, retry, pulse: ++pulse, vis, play_s: BOOT.beats[next - 1] ?? null, fault });
  };
  return {
    retry(crash) {
      retry = crash.lost ? 'after-loss' : crash.play != null ? 'after-play' : 'after-load';
    },
    checkpoint(hidden) {
      if (!fault) report(hidden);
    },
    visibility(hidden) {
      prev = null;
      if (!fault && next < BOOT.beats.length && vis !== (hidden ? 'hidden' : 'visible')) report(hidden);
    },
    fail(kind, hidden) {
      if (fault || next >= BOOT.beats.length) return;
      fault = kind;
      report(hidden);
    },
    frame(now, playing) {
      if (fault || next >= BOOT.beats.length) return;
      if (!playing || vis === 'hidden') {
        prev = null;
        return;
      }
      if (prev != null && now - prev <= 1000) elapsed += now - prev;
      prev = now;
      if (elapsed >= BOOT.beats[next] * 1000) {
        next++;
        report(false);
      }
    },
  };
}
