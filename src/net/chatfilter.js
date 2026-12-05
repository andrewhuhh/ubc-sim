// The chat word lists, shared by the server (server/region.js and server/social.js drop slurs) and the client, which
// masks profanity in what other players say unless the Unfiltered chat setting is on.
// Matching is per word: a word counts only as a whole (the WHOLE lists) or, for a few stems that never sit inside an
// ordinary word, anywhere in it once the ALLOWED words are taken out. So class, assess, cocktail and Scunthorpe pass.
import { LEET } from './namefilter.js';

/** Hate terms. A message carrying one is dropped and never reaches anyone. */
export const SLURS = {
  inside: ['nigger', 'nigga', 'faggot', 'retard', 'wetback', 'raghead', 'towelhead', 'zipperhead', 'golliwog', 'jigaboo', 'porchmonkey'],
  whole: ['niggas', 'niggaz', 'nig', 'nigs', 'fag', 'fags', 'faggy', 'kike', 'kikes', 'kyke', 'spic', 'spics', 'gook', 'gooks', 'beaner', 'beaners',
    'coon', 'coons', 'darkie', 'darkies', 'paki', 'pakis', 'tranny', 'trannies', 'tard', 'tards'],
};
/** Swearing. Masked on the receiving client (f***) by default. */
export const PROFANITY = {
  inside: ['fuck', 'phuck', 'fcuk', 'shit', 'cunt', 'bitch', 'biatch', 'wank', 'twat', 'bollock', 'asshole', 'arsehole', 'dickhead', 'dumbass', 'jackass', 'cocksuck', 'motherfuck'],
  whole: ['fuk', 'fuks', 'fck', 'fcks', 'fk', 'fking', 'fkn', 'fkin', 'ass', 'arse', 'arses', 'dick', 'dicks', 'cock', 'cocks', 'piss', 'pissed', 'pissing', 'crap', 'crappy',
    'damn', 'damned', 'goddamn', 'bastard', 'bastards', 'slut', 'sluts', 'slutty', 'whore', 'whores', 'prick', 'pricks', 'tit', 'tits', 'titty', 'titties', 'boob', 'boobs',
    'pussy', 'pussies', 'cum', 'dildo', 'dildos', 'douche', 'douchebag', 'wtf', 'stfu', 'hoe', 'hoes', 'chink', 'chinks'],
};
/** Ordinary words and place names that hold an `inside` stem. */
const ALLOWED = ['scunthorpe', 'shiitake', 'shitake', 'twatt', 'swank', 'snigger', 'niggard', 'retardant', 'retardation'];

const loose = (w) => [...w].map((ch) => ch + '+').join('');
const compile = (list) => ({ inside: new RegExp(list.inside.map(loose).join('|')), whole: new RegExp('^(?:' + list.whole.map(loose).join('|') + ')$') });
const LISTS = { slurs: compile(SLURS), profanity: compile(PROFANITY) };
const ALLOWED_RE = new RegExp(ALLOWED.map(loose).join('|'), 'g');
const LEAD = /^["'“‘(\[{<]+/;
const TRAIL = /["'”’)\]}>!?.,;:~]+$/;
const SINGLES = 24;

/** A character read as a letter: lower case, accents and look-alikes folded, leetspeak read as letters (1 as i, or as l when ell is 'l'). Anything else reads as ''. */
function letter(ch, ell) {
  const c = ch.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
  const f = c === '1' || c === '|' ? ell : LEET[c] ?? c;
  return /^[a-z]$/.test(f) ? f : '';
}

/** The words of a message with where each sits: [start, end) of the word without its surrounding punctuation, and its letters for both readings of 1. */
function words(text) {
  const out = [];
  for (const m of text.matchAll(/\S+/g)) {
    const lead = m[0].match(LEAD)?.[0].length ?? 0;
    const core = m[0].slice(lead).replace(TRAIL, '') || m[0];
    const start = m.index + (core === m[0] ? 0 : lead), end = start + core.length;
    const read = (ell) => [...core].map((ch) => letter(ch, ell)).join('');
    out.push({ start, end, i: read('i'), l: read('l') });
  }
  return out;
}

const hits = (re, w) => re.whole.test(w) || re.inside.test(w.replace(ALLOWED_RE, ' '));
const matches = (re, a, b) => hits(re, a) || (b !== a && hits(re, b));

/**
 * The spans [start, end) of the words on a list. Single letters spaced out ("f u c k") are read together: every run
 * of them is tried as a word.
 */
function scan(text, re) {
  const ws = words(text), spans = [];
  for (let k = 0; k < ws.length; k++) {
    const w = ws[k];
    if (w.i.length > 1) {
      if (matches(re, w.i, w.l)) spans.push([w.start, w.end]);
      continue;
    }
    let j = k;
    while (j < ws.length && ws[j].i.length === 1 && j - k < SINGLES) j++;
    for (let a = k; a < j; a++) {
      for (let b = j; b > a + 1; b--) {
        const run = ws.slice(a, b);
        if (matches(re, run.map((r) => r.i).join(''), run.map((r) => r.l).join(''))) {
          spans.push([run[0].start, run.at(-1).end]);
          a = b - 1;
          break;
        }
      }
    }
    k = j - 1;
  }
  return spans;
}

/** True when the text carries a slur in any spelling the normalisation catches. */
export const hasSlur = (text) => typeof text === 'string' && scan(text, LISTS.slurs).length > 0;

const TLD = 'com|net|org|gg|io|ly|me|ca|co|uk|us|xyz|tv|to|link|app|dev|ru|cn|info|biz|site|shop|club|top|online|live|store|lol|sh|cc|tk|ml|ga|cf|gq|ws|su|onion';
const LINK = new RegExp('(?:https?|hxxps?):|://|\\bwww\\s*\\.|\\b[a-z0-9-]+(?:\\.|\\s*[(\\[{]\\s*(?:dot|\\.)\\s*[)\\]}]\\s*|\\s+dot\\s+)(?:' + TLD + ')(?![a-z0-9])', 'i');

/** Whether a line carries a link or a web address, spelled out (example dot com, example(.)com) or not. */
export const hasLink = (text) => typeof text === 'string' && LINK.test(text.normalize('NFKC'));

/** A line reduced to its letters and digits, lower case, so repeats compare equal whatever the spacing or punctuation. */
export const sameKey = (text) => String(text ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** The text with each swear word (and any slur) masked after its first character: "f***". */
export function maskProfanity(text) {
  if (typeof text !== 'string' || !text) return text;
  const spans = [...scan(text, LISTS.profanity), ...scan(text, LISTS.slurs)].sort((a, b) => a[0] - b[0]);
  if (!spans.length) return text;
  const chars = [...text];
  let out = '', at = 0, span = 0;
  for (const ch of chars) {
    while (span < spans.length && spans[span][1] <= at) span++;
    const s = spans[span];
    out += s && at > s[0] && at < s[1] && /\S/.test(ch) ? '*' : ch;
    at += ch.length;
  }
  return out;
}
