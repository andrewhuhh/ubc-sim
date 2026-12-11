// The chat word lists, shared by the server (server/region.js and server/social.js drop slurs) and the client, which
// masks profanity in what other players say unless the Unfiltered chat setting is on.
// Matching is per word: a word counts only as a whole (the WHOLE lists) or, for a few stems that never sit inside an
// ordinary word, anywhere in it once the ALLOWED words are taken out. So class, assess, cocktail and Scunthorpe pass.
// Words are read through net/textfold.js, the folding the name filter uses too. The harass rule reads whole phrases
// (bullying and harassment aimed at someone); the solicit rule reads sexual solicitation aimed at the room ("who wanna fuk", "dtf");
// a line with a slur, a harass or a solicit hit is replaced on the server.
import { foldChar, foldWord, plainWords, loose, squeeze, swapSlur, swapPlain, NAMES } from './textfold.js';

/** Hate terms. A message carrying one is dropped and never reaches anyone. */
export const SLURS = {
  inside: ['nigger', 'nigga', 'faggot', 'retard', 'wetback', 'raghead', 'towelhead', 'zipperhead', 'golliwog', 'jigaboo', 'porchmonkey', 'ngger', 'nggr', 'foid'],
  whole: ['niggas', 'niggaz', 'nig', 'nigs', 'fag', 'fags', 'faggy', 'kike', 'kikes', 'kyke', 'spic', 'spics', 'gook', 'gooks', 'beaner', 'beaners',
    'coon', 'coons', 'darkie', 'darkies', 'paki', 'pakis', 'tranny', 'trannies', 'tard', 'tards'],
};
/** Swearing. Masked on the receiving client (f***) by default. */
export const PROFANITY = {
  inside: ['fuck', 'phuck', 'fcuk', 'shit', 'cunt', 'bitch', 'biatch', 'wank', 'twat', 'bollock', 'asshole', 'arsehole', 'dickhead', 'dumbass', 'jackass', 'cocksuck', 'motherfuck'],
  whole: ['fuks', 'fck', 'fcks', 'fk', 'fking', 'fkn', 'fkin', 'ass', 'arse', 'arses', 'dick', 'dicks', 'cock', 'cocks', 'piss', 'pissed', 'pissing', 'crap', 'crappy',
    'damn', 'damned', 'goddamn', 'bastard', 'bastards', 'slut', 'sluts', 'slutty', 'whore', 'whores', 'prick', 'pricks', 'tit', 'tits', 'titty', 'titties', 'boob', 'boobs',
    'pussy', 'pussies', 'cum', 'dildo', 'dildos', 'douche', 'douchebag', 'wtf', 'stfu', 'hoe', 'hoes', 'chink', 'chinks'],
};
/** Ordinary words and place names that hold an `inside` stem. */
const ALLOWED = ['scunthorpe', 'shiitake', 'shitake', 'twatt', 'swank', 'snigger', 'niggard', 'retardant', 'retardation'];

const compile = (list) => ({ inside: new RegExp(list.inside.map(loose).join('|')), whole: new RegExp('^(?:' + list.whole.map(loose).join('|') + ')$') });
const LISTS = { slurs: { ...compile(SLURS), swap: true }, profanity: compile(PROFANITY) };
const ALLOWED_RE = new RegExp([...ALLOWED.map(loose), ...NAMES].join('|'), 'g');
const LEAD = /^["'“‘(\[{<]+/;
const TRAIL = /["'”’)\]}>!?.,;:~]+$/;
const SINGLES = 24;

/** The words of a message with where each sits: [start, end) of the word without its surrounding punctuation, and its letters for both readings of 1. */
function words(text) {
  const out = [];
  for (const m of text.matchAll(/\S+/g)) {
    const lead = m[0].match(LEAD)?.[0].length ?? 0;
    const core = m[0].slice(lead).replace(TRAIL, '') || m[0];
    const start = m.index + (core === m[0] ? 0 : lead), end = start + core.length;
    const read = (ell) => [...core].map((ch) => foldChar(ch, ell)).join('');
    out.push({ start, end, i: read('i'), l: read('l') });
  }
  return out;
}

// A plain reading takes only jigga and bigga of the swapped-letter n-word (textfold swapSlur), so a line caught by any other is an evasion.
const hits = (re, w, plain = false) => re.whole.test(w) || re.inside.test(w.replace(ALLOWED_RE, ' ')) || (!!re.swap && (plain ? swapPlain : swapSlur)(w));
const matches = (re, a, b) => hits(re, a) || (b !== a && hits(re, b));

/**
 * The spans [start, end) of the words on a list. Single letters spaced out ("f u c k") are read together: every run
 * of them is tried as a word.
 */
function scan(text, re) {
  const ws = words(text), spans = [];
  for (let k = 0; k < ws.length; k++) {
    const w = ws[k];
    if (w.i.length !== 1) {
      if (w.i.length > 1 && matches(re, w.i, w.l)) spans.push([w.start, w.end]);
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

/** True when the text carries a slur only in disguise: no plain lower-case word of it is one (net/textfold.js plainWords). */
export const slurEvasion = (text) => hasSlur(text) && !plainWords(text).some((w) => hits(LISTS.slurs, w, true));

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

const FILL = '(?:(?:so|such|really|very|just|literally|actually|totally|kinda|super|the most|most|fucking|fking|absolutely|absolute|complete|completely|total|actual|big|little|a|an) )*';
const INSULT = '(?:ugly|fat|stupid|dumb|retarded|worthless|useless|pathetic|disgusting|hideous|trash|garbage|loser|idiot|moron|failure|braindead|brain dead|subhuman|waste of space|waste of oxygen|waste of air)';
const NOUN = '(?:loser|idiot|moron|failure|waste of space|waste of oxygen|piece of trash|piece of garbage)';
const NOT = '(?<!(?:^| )(?:dont|do not|never|not|wont|didnt|shouldnt|cant|can not|cannot))';
const END = '(?= |$)';
const YOURSELF = '(?:yourself|urself|your self|ur self|yourselves|youself|yoself|yaself)';
const TAIL = '(?=$| (?:irl|in real life|for real|fr|i swear|and your family|and ur family))';

/** Phrases by kind: self-harm incitement, insults aimed at "you", sexual remarks aimed at someone, threats. */
const HARASS = {
  selfharm: [
    '(?:^| )kys' + END,
    NOT + '(?:^| )(?:kil|neck|hang|unalive|end) ' + YOURSELF + END,
    '(?:^| )(?:kilyourself|neckyourself|hangyourself|unaliveyourself)' + END,
    '(?<!(?:^| )(?:gonna|going to|to|ill|i|lets|wanna|gotta|will|wont|dont|imma|might|should|can|could|would|must|we|they|he|she|and|or))(?:^| )go die' + END,
    '(?:^| )drink (?:some )?bleach' + END,
    '(?:^| )(?:i )?hope (?:you|u) die' + END,
    '(?:^| )(?:you|u) should (?:just )?die' + END,
  ],
  threat: [
    '(?:^| )(?:ill|i will|i wil|im gonna|im going to|imma|i am going to|i am gonna) (?:kill|find|hunt down|track down|hurt|beat up|stab|shoot|choke) (?:you|u|ya)' + TAIL,
    '(?:^| )(?:ill|i will|i wil|im gonna|im going to|imma|i am going to|i am gonna) (?:dox|doxx|rape|murder|strangle|kidnap) (?:you|u|ya)' + END,
    '(?:^| )i know where (?:you|u) (?:live|lives|sleep)' + END,
    '(?:^| )i (?:know|have|got) (?:your|ur) (?:address|home address|ip|ip address)' + END,
  ],
  insult: [
    '(?:^| )(?:youre|you are|u are|u r|you r|ure) ' + FILL + INSULT + END,
    '(?:^| )(?:ur|your|yur) ' + FILL + INSULT + '$',
    '(?:^| )(?:you|u) ' + FILL + NOUN + END,
    '(?:^| )(?:nobody|no one|noone|no body) (?:likes|loves|cares about|wants) (?:you|u)' + END,
    '(?:^| )(?:everyone|everybody|every one|evryone) (?:hates|hate) (?:you|u)' + END,
  ],
  sexual: [
    '(?:^| )send (?:me )?(?:your |ur |some )?(?:nudes|noods|nudies|nude pics|nude)' + END,
    '(?:^| )(?:rape|molest|grope|finger|fondle|lick|spank) (?:you|u|ya)' + END,
    '(?:^| )(?:eat|suck) (?:you|u) out' + END,
    '(?:^| )(?:wanna|want to|lets|let me|gonna|imma) (?:fuck|have sex with|sleep with|hook up with) (?:you|u|ya)' + END,
    '(?:^| )show me (?:your|ur) (?:boobs|tits|titties|body|pussy|dick|cock|ass|butt|nudes)' + END,
    '(?:^| )(?:touch|grab|lick|squeeze|feel) (?:your|ur) (?:boobs|tits|titties|ass|butt|pussy|dick|cock|thighs|body)' + END,
    '(?:^| )(?:jerk off|jerking off|cum|cumming) (?:to|on) (?:you|u|ur|your)' + END,
    '(?:^| )sit on (?:my|your|ur) face' + END,
  ],
};
const WHO = '(?:who|whos|who is|anyone|anybody|any one|someone|somebody|anyone else|who else|ne1|any1)(?: here)?';
const HORNY = '(?:horny|hornay|hrny)';
const ROOM = '(?: (?:here|rn|now|tonight|today|too|af|posting|in|the|da|chat|global|lol|ladies|girls|boys|guys|dms?|out|there|me|us|for me|for us))*';
const TAIL_SEX = '(?: (?:me|us|tonight|rn|now|later|today|someone|anyone|here|ya|u|you|lol|ngl|pls|plz|please))*';
const ACT = '(?:fuck|fuk|fck|phuck|fcuk|fking|bang|hook up|nut)';
/** Sexual solicitation aimed at the room or at someone, by phrase. A bare "horny", "wanna bang the drum" and "wanna hook up the router" are not solicitation. */
const SOLICIT = [
  '(?:^| )' + WHO + ' (?:is |r |are )?' + HORNY + ROOM + '$',
  '(?:^| )' + HORNY + ' (?:posting|chat|girls|boys|ladies|guys|singles)' + ROOM + END,
  '(?:^| )' + WHO + ' (?:(?:wants? to|wanna|want to|want 2|down to|tryna|trying to|dtf|up to) )?' + ACT + '(?: with)?' + TAIL_SEX + '$',
  '(?:^| )(?:u |you |ya |do you |do u )?(?:wanna|want to|wana) ' + ACT + '(?: with)?' + TAIL_SEX + '$',
  '(?:^| )dtf' + END,
  '(?:^| )send (?:me |us )?(?:some |ur |your )?(?:nudes|noods|nudies|nude pics|nude|pics|pic|titty pics|tit pics|feet pics)' + TAIL_SEX + '$',
  '(?:^| )(?:show|lemme see|let me see|gimme)(?: me)? (?:ur|your|those|ya|dem) (?:tits|boobs|ass|pussy|titties|butt)' + TAIL_SEX + '$',
];
/** How a name aims an insult: "<name> is so ugly". */
const NAMED = '^ (?:is|s) ' + FILL + INSULT + END;

/** Regex sources are written in plain words and squeezed like the readings, so repeated letters never dodge a phrase. */
const squeezed = (src) => src.replace(/[a-z]+/g, squeeze);
const HARASS_RE = Object.entries(HARASS).flatMap(([kind, list]) => list.map((src) => [kind, new RegExp(squeezed(src))]));
const NAMED_RE = new RegExp(squeezed(NAMED));
const SOLICIT_RE = SOLICIT.map((src) => new RegExp(squeezed(src)));

/** The readings of a line, word by word and squeezed: folded both ways (and with runs of single letters read together), or plain. */
function readings(text, plain) {
  if (plain) return [String(text).normalize('NFC').toLowerCase().replace(/['\u2019]/g, '').split(/[^a-z]+/).filter(Boolean).map(squeeze).join(' ')];
  const out = new Set();
  const tokens = String(text).split(/\s+/);
  for (const ell of ['i', 'l']) {
    const ws = tokens.map((t) => squeeze(foldWord(t, ell))).filter(Boolean);
    out.add(ws.join(' '));
    const merged = [];
    for (const w of ws) {
      if (w.length === 1 && merged.length && merged.at(-1).single) merged.at(-1).w += w;
      else merged.push({ w, single: w.length === 1 });
    }
    out.add(merged.map((m) => squeeze(m.w)).join(' '));
  }
  return [...out];
}


const nameKeys = (names) => (Array.isArray(names) ? names : []).map((n) => String(n ?? '').split(/\s+/).map((w) => foldWord(w)).filter(Boolean).join(' '))
  .filter((n) => n.length >= 3).map((n) => n.split(' ').map(squeeze).join(' '));

function harassIn(lines, names) {
  for (const line of lines) {
    for (const [kind, re] of HARASS_RE) if (re.test(line)) return kind;
    for (const n of names) {
      const at = line.indexOf(n);
      if (at >= 0 && (at === 0 || line[at - 1] === ' ') && NAMED_RE.test(line.slice(at + n.length))) return 'insult';
    }
  }
  return null;
}

/**
 * Bullying and harassment in a chat line: 'selfharm' | 'insult' | 'sexual' | 'threat', or null. An insult counts only
 * aimed at someone: at "you", or at one of `names` (the players who can read the line). Disguised spellings count.
 */
export function harass(text, names = []) {
  if (typeof text !== 'string' || !text) return null;
  return harassIn(readings(text), nameKeys(names));
}

/** True when the line is harassment only in disguise: the plain reading (no folding) carries none. */
export const harassEvasion = (text, names = []) => !!harass(text, names) && !harassIn(readings(text, true), nameKeys(names));

/** True when the line solicits sex from the room or from someone, in any spelling the folding catches. */
export const solicit = (text) => typeof text === 'string' && !!text && readings(text).some((line) => SOLICIT_RE.some((re) => re.test(line)));

/** True when the line solicits only in disguise: the plain reading (no folding) carries none. */
export const solicitEvasion = (text) => solicit(text) && !readings(text, true).some((line) => SOLICIT_RE.some((re) => re.test(line)));

/** Whether the server replaces this line with a generated one (server/region.js chat): a slur, harassment or solicitation. */
export const replaced = (text, names) => hasSlur(text) || !!harass(text, names) || solicit(text);

/** A line reduced for repeat checks: letters and digits only, repeated letters squeezed, so "who horny!!" and "Who  hornyyy" compare equal. */
export const repeatKey = (text) => sameKey(text).replace(/(.)\1+/gu, '$1');

/** Whether two repeatKeys are the same line or near-identical (a few characters apart, at most a sixth of the longer). */
export function nearSame(a, b) {
  if (a === b) return !!a;
  const max = Math.max(a.length, b.length);
  if (max < 12 || Math.abs(a.length - b.length) > max / 6) return false;
  const limit = Math.floor(max / 6);
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (Math.min(...next) > limit) return false;
    row = next;
  }
  return row[b.length] <= limit;
}
