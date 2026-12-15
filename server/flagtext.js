// Plain sentences for the anomalies the logs channel is told of (server/alerts.js flagAlert, kinds in ALERTS.flags):
// what happened in words, where, and only the numbers that matter, built from the detail each writer logs (server/econ.js
// refused and clipped acts with castSpot, server/region.js flag, server/courier.js, server/save.js owned_put,
// server/offences.js names and evasion). flagText returns raw words; alerts.js makes each part safe for Discord. A
// shape it doesn't know returns null, and alerts.js falls back to the detail as text.
import { ZONES } from '../src/activities/fishing/fishzones.js';

/** Act names (economy/actions.js `t`) as words. */
const ACT = { cast: 'cast', hook: 'hook', land: 'land', reelin: 'reel in', stash: 'stash', earn: 'earn', sell: 'sell', piecesell: 'clothes sale', order: 'order', fare: 'bus fare', forage: 'forage', harvest: 'harvest', plant: 'plant', buy: 'buy', pay: 'pay' };
/** Refusal codes (`err`) as the words after the act: "cast too fast", "land with no line out". */
const WHY = {
  too_fast: 'too fast', no_line: 'with no line out', bad_spot: 'from a bad spot', early: 'too early', late: 'too late', bad_item: "with an item they don't have",
  stale_ref: 'with a stale item', far_coast: 'too far from the coast', shallow: 'too shallow for the rod', deep_sea: 'in the deep sea without a sea rod', bad_shop: 'at an unknown shop',
  bad_zone: 'in an unknown zone', blocked: 'while blocked', expired: 'after it expired', server_only: 'that only the server pays', bad_amount: 'with a bad amount', bad_source: 'from an unknown source',
  rate: 'too often', cap: 'over the wallet cap', not_owned: "on something they don't own", worn: 'while wearing it', closed: 'while closed', no_hook: 'with nothing hooked', snapped: 'after the line snapped',
};
/** Movement modes (protocol.js MODES) as words. */
const MODE = { idle: 'standing', walk: 'walking', air: 'in the air', climb: 'climbing', ride: 'riding', swim: 'swimming', sit: 'sitting', drive: 'driving', study: 'studying', wallrun: 'wall running', ready: 'at a start line', stance: 'posing' };
/** Offence kinds (server/offences.js): red automod lines, not grey flags. */
export const OFFENCES = new Set(['name_evasion', 'chat_evasion']);

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const words = (s) => String(s).replace(/_/g, ' ');
export const usd = (c) => '$' + (c / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const metres = (m) => (m >= 1000 ? (m / 1000).toFixed(1) + ' km' : Math.round(m) + ' m');
const secs = (ms) => (ms >= 120e3 ? Math.round(ms / 60e3) + ' min' : Math.round(ms / 1000) + ' s');
const zone = (id) => (typeof id === 'string' && id ? ZONES[id]?.name || id : '');
const act = (t) => ACT[t] || words(t);
const why = (err) => WHY[err] || 'refused: ' + words(err);

/** One econ item's sentence, its repeat key and its parts, or null when it isn't a shape econ.js writes. */
function econItem(it) {
  if (!it || typeof it !== 'object' || typeof it.t !== 'string') return null;
  if (it.src === 'table') {
    if (num(it.big)) return { key: it.t + '.big', what: 'big table win', parts: [words(it.t), usd(it.big)], money: true };
    if (it.clipped && num(it.want)) return { key: it.t + '.clipped', what: 'table payout clipped', parts: [words(it.t), 'won ' + usd(it.want) + (num(it.got) ? ', paid ' + usd(it.got) : '')], money: true };
    return null;
  }
  if (!it.err) {
    if (!num(it.want)) return null;
    return { key: it.t + '.cap', what: act(it.t) + ' over cap', parts: [it.src ? words(it.src) : '', 'asked ' + usd(it.want) + (num(it.got) ? ', paid ' + usd(it.got) : '')], money: true };
  }
  if (typeof it.err !== 'string') return null;
  const parts = [it.src ? words(it.src) : ''];
  if (it.t === 'drop' && it.err === 'early' && num(it.attempts)) parts.push(it.attempts + ' refused on one cast, no recovery recorded');
  if (it.zone !== undefined || it.fix !== undefined) {
    const mode = it.fix?.mode ? MODE[it.fix.mode] || words(it.fix.mode) : '';
    parts.push([zone(it.zone), it.boat ? 'on a boat' : 'from shore', mode].filter(Boolean).join(', '));
    const p = it.p, f = it.fix;
    if (Array.isArray(p) && f && num(p[0]) && num(p[1]) && num(f.x) && num(f.z)) {
      const off = Math.hypot(p[0] - f.x, p[1] - f.z);
      if (off >= 10) parts.push('thrown ' + metres(off) + ' from where the server last saw them');
    }
  }
  return { key: it.t + '.' + it.err, what: act(it.t) + ' ' + why(it.err), parts, spot: parts.length > 1 };
}

/** The econ batch (server/econ.js `odd`): the lead item's sentence (money first, then the most repeated), the rest under "also". */
function econ(detail) {
  if (!Array.isArray(detail) || !detail.length) return null;
  const groups = new Map();
  for (const it of detail) {
    const one = econItem(it);
    if (!one) return null;
    const g = groups.get(one.key);
    if (g) g.n++;
    else groups.set(one.key, { ...one, n: 1 });
  }
  const all = [...groups.values()];
  const lead = all.find((g) => g.money) || [...all].sort((a, b) => b.n - a.n || (b.spot ? 1 : 0) - (a.spot ? 1 : 0))[0];
  const rest = all.filter((g) => g !== lead);
  return {
    what: lead.what, sig: lead.key,
    parts: [...lead.parts, lead.n > 1 ? '×' + lead.n + ' in one batch' : '', rest.length ? 'also ' + rest.map((g) => g.what + (g.n > 1 ? ' ×' + g.n : '')).join(', ') : ''],
  };
}

const RT = { rt_speed: 'moving too fast', rt_teleport: 'teleported', rt_jumps: 'too many jumps' };
/** A refused movement (server/region.js move): the mode, how far it went in one update, the mode's top speed. */
function moved(kind, d) {
  if (!d || typeof d !== 'object' || !num(d.h)) return null;
  return {
    what: RT[kind], sig: '',
    parts: [d.mode ? MODE[d.mode] || words(d.mode) : '', metres(d.h) + ' in one update' + (num(d.v) && d.v >= 3 ? ', ' + metres(d.v) + ' up or down' : ''), num(d.top) ? 'top ' + d.top + ' m/s' : '', num(d.n) && d.n > 1 ? d.n + ' moves refused' : ''],
  };
}

/** The names of a refused-name anomaly as [label, text, rule?]: the one tried, and the one the account had at the time (never the same thing). alerts.js masks the tried one by rule. */
const nameParts = (d) => [typeof d.text === 'string' && d.text ? ['tried', d.text, d.rule] : null, typeof d.assigned === 'string' && d.assigned ? ['assigned', d.assigned] : null].filter(Boolean);
const KINDS = {
  econ,
  rt_speed: (d) => moved('rt_speed', d),
  rt_teleport: (d) => moved('rt_teleport', d),
  rt_jumps: (d) => moved('rt_jumps', d),
  courier: (d) => (num(d?.dist) && num(d?.ms) && d.ms > 0
    ? { what: 'courier delivery too fast', sig: '', parts: [metres(d.dist) + ' in ' + secs(d.ms), Math.round((d.dist / d.ms) * 3600) + ' km/h'] } : null),
  owned_put: (d) => (Array.isArray(d?.keys) && d.keys.length && d.keys.every((k) => typeof k === 'string')
    ? { what: 'save tried to write server-owned data', sig: [...d.keys].sort().join(','), parts: [d.keys.join(', ')] } : null),
  name_rejected: (d) => (typeof d?.rule === 'string' ? { what: 'name refused', sig: d.rule, parts: [words(d.rule)], names: nameParts(d) } : null),
  name_evasion: (d) => (typeof d?.rule === 'string'
    ? { what: d.why === 'retries' ? 'kept retrying refused names' : 'disguised a blocked name', sig: (d.why || '') + '.' + d.rule, parts: [words(d.rule), d.why === 'retries' && num(d.n) ? d.n + ' tries' : ''], names: nameParts(d) } : null),
  chat_evasion: (d) => (typeof d?.rule === 'string'
    ? { what: 'disguised a blocked word in chat', sig: d.rule, parts: [words(d.rule), d.where ? 'in ' + words(d.where) : '', num(d.n) && d.n > 1 ? d.n + ' times' : ''] } : null),
};

/**
 * The sentence for one flagged anomaly: { what, sig, parts }, with `sig` the err that keys repeats (with the kind and
 * account), or null for a kind or shape this doesn't know. Chat text is never part of it.
 */
export function flagText(kind, detail) {
  const f = Object.hasOwn(KINDS, kind) ? KINDS[kind] : null;
  const out = f ? f(detail) : null;
  return out ? { ...out, parts: out.parts.filter(Boolean) } : null;
}

/** The sentence a repeat summary names, from the kind and the sig its key kept (econ sigs are "<t>.<err>"). */
export function flagWhat(kind, sig) {
  if (kind === 'econ') {
    const [t, err = ''] = sig.split('.');
    return err === 'big' ? 'big table win' : err === 'clipped' ? 'table payout clipped' : err === 'cap' ? act(t) + ' over cap' : act(t) + ' ' + why(err);
  }
  if (RT[kind]) return RT[kind];
  if (kind === 'courier') return 'courier delivery too fast';
  if (kind === 'owned_put') return 'save tried to write server-owned data';
  if (kind === 'name_rejected') return 'name refused';
  if (kind === 'name_evasion') return sig.startsWith('retries.') ? 'kept retrying refused names' : 'disguised a blocked name';
  if (kind === 'chat_evasion') return 'disguised a blocked word in chat';
  return words(kind);
}
