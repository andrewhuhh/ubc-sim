/** Whether a user agent (and its UA-CH platform, when given) is an Android device. iPadOS and desktop Linux never match. */
export function isAndroid(ua = '', platform = '') {
  if (platform) return platform === 'Android';
  return /\bAndroid\b/i.test(ua) && !/\b(iPhone|iPad|iPod)\b/i.test(ua);
}

export const ANDROID = typeof navigator !== 'undefined' && isAndroid(navigator.userAgent, navigator.userAgentData?.platform);

/** Android never lets Auto or a benchmark raise the tier; only the player's own choice does. */
export const autoTier = (tier) => (ANDROID ? 'low' : tier);

/** The preset a fresh save starts on: Low on Android, else Auto. */
export const DEFAULT_PRESET = ANDROID ? 'low' : 'auto';
