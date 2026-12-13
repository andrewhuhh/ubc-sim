// Where each Discord message goes. Every sender in server/ posts through postDiscord with a message kind; KINDS maps
// the kind to a channel and HOOKS the channel to the Worker secret holding its webhook URL. A channel whose secret is
// unset falls back along FALLBACK (ending at DISCORD_WEBHOOK_URL, the one webhook there was before channels), so a
// missing secret moves a message and never silences it. Lines that need a staff action (server/alerts.js, class needs)
// go to the private #ops channel (OPS_WEBHOOK_URL), else to the logs channel. The chat mirror alone never leaves its own webhooks: its system
// lines (kind activity) go to ACTIVITY_LOG_WEBHOOK_URL or nowhere, and its player lines (kind chatplayer) go to
// PLAYER_MESSAGES_WEBHOOK_URL, else CHAT_WEBHOOK_URL, else nowhere, so in-game chat never lands in another channel.
// The public game events channel (kinds event, sky, frenzy and weather: timed event steps, sky-event forecasts, notable frenzies and weather) is its own
// webhook, EVENTS_WEBHOOK_URL, with no fallback: unset, those posts go nowhere and never to another channel.
// Every body goes out with allowed_mentions that parse nothing, and a webhook URL is never logged.

/** Channel -> the secret that holds its webhook URL. */
export const HOOKS = {
  automations: 'AUTOMATIONS_WEBHOOK_URL',
  events: 'EVENTS_WEBHOOK_URL',
  feedback: 'FEEDBACK_WEBHOOK_URL',
  kudos: 'KUDOS_WEBHOOK_URL',
  logs: 'LOGS_WEBHOOK_URL',
  ops: 'OPS_WEBHOOK_URL',
  activity: 'ACTIVITY_LOG_WEBHOOK_URL',
  players: 'PLAYER_MESSAGES_WEBHOOK_URL',
};

/** Message kind -> channel. */
export const KINDS = {
  digest: 'automations',
  newsletter: 'automations',
  event: 'events',
  sky: 'events',
  frenzy: 'events',
  weather: 'events',
  summary: 'automations',
  feedback: 'feedback',
  kudos: 'kudos',
  mod: 'logs',
  report: 'logs',
  automod: 'logs',
  admin: 'logs',
  market: 'logs',
  ops: 'ops',
  activity: 'activity',
  chatplayer: 'players',
};

/** Channel -> the secrets tried in order when its own is unset. */
export const FALLBACK = {
  automations: ['DISCORD_WEBHOOK_URL', 'FEEDBACK_WEBHOOK_URL'],
  events: [],
  feedback: ['DISCORD_WEBHOOK_URL'],
  kudos: ['FEEDBACK_WEBHOOK_URL', 'DISCORD_WEBHOOK_URL'],
  logs: ['DISCORD_WEBHOOK_URL'],
  ops: ['LOGS_WEBHOOK_URL', 'DISCORD_WEBHOOK_URL'],
  activity: [],
  players: ['CHAT_WEBHOOK_URL'],
};

const url = (v) => (typeof v === 'string' && /^https:\/\//.test(v.trim()) ? v.trim() : '');

/** The webhook URL a message of `kind` goes to, or '' when neither its channel's secret nor a fallback is set. */
export function hookFor(env, kind) {
  const channel = KINDS[kind];
  if (!channel) return '';
  for (const name of [HOOKS[channel], ...FALLBACK[channel]]) {
    const u = url(env?.[name]);
    if (u) return u;
  }
  return '';
}

/**
 * Text that renders as typed in Discord: markdown characters are backslash-escaped (so no bold, headings, quotes or
 * [masked](links)), and a zero-width space after every @ and < keeps @everyone, @here and <@id> inert.
 */
export function escapeDiscord(s) {
  return String(s).replace(/[\\*_~`|>#\-[\]()]/g, '\\$&').replace(/([@<])/g, '$1\u200b');
}

/**
 * Posts one webhook body for a message of `kind`, with allowed_mentions forced to parse nothing. Never throws:
 * resolves { ok, status, retryAfter } (retryAfter in ms when Discord rate-limits; status 0 when no webhook is set or
 * the call failed). `label` names the sender in the error log.
 */
export async function postDiscord(env, kind, body, { ms = 5000, label = kind } = {}) {
  const to = hookFor(env, kind);
  if (!to) return { ok: false, status: 0, retryAfter: 0 };
  try {
    const res = await fetch(to, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, allowed_mentions: { parse: [] } }), signal: AbortSignal.timeout(ms) });
    if (res.ok) return { ok: true, status: res.status, retryAfter: 0 };
    let retryAfter = 0;
    if (res.status === 429) {
      const head = Number(res.headers.get('Retry-After'));
      const said = await res.json().then((j) => Number(j?.retry_after), () => NaN);
      retryAfter = Math.ceil((Number.isFinite(said) && said > 0 ? said : Number.isFinite(head) && head > 0 ? head : 1) * 1000);
    }
    console.error(label + ' webhook', res.status);
    return { ok: false, status: res.status, retryAfter };
  } catch (err) {
    console.error(label + ' webhook', err?.name === 'TimeoutError' ? 'timeout' : 'failed');
    return { ok: false, status: 0, retryAfter: 0 };
  }
}
