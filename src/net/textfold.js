// Text folding for the word filters (net/namefilter.js for names, net/chatfilter.js for chat): one place that reads
// what a player typed the way a reader would, so disguised spellings meet the same lists as plain ones.

/** Leetspeak read as letters. 1 and | are read both as i and as l (see foldChar). */
export const LEET = { 0: 'o', 2: 'z', 3: 'e', 4: 'a', 5: 's', 6: 'g', 7: 't', 8: 'b', 9: 'g', '@': 'a', $: 's', '!': 'i', '+': 't', '\u20ac': 'e', '\u00a3': 'l', '\u00a1': 'i', '\u00a2': 'c', '\u00a9': 'c', '\u00ae': 'r' };

/** Look-alike letters that NFKD leaves alone: Cyrillic, Greek and a few Latin ones, read as the Latin letter they mimic. */
export const LOOKALIKE = {
  '\u0430': 'a', '\u0432': 'b', '\u0433': 'r', '\u0434': 'd', '\u0435': 'e', '\u0451': 'e', '\u0437': 'e', '\u043a': 'k', '\u043c': 'm', '\u043d': 'h', '\u043e': 'o', '\u043f': 'n', '\u0440': 'p', '\u0441': 'c', '\u0442': 't', '\u0443': 'y', '\u0445': 'x', '\u0446': 'u', '\u0448': 'w', '\u044c': 'b',
  '\u0456': 'i', '\u0457': 'i', '\u0458': 'j', '\u0455': 's', '\u0501': 'd', '\u051b': 'q', '\u051d': 'w', '\u04af': 'y', '\u04bb': 'h', '\u04cf': 'l',
  '\u03b1': 'a', '\u03b2': 'b', '\u03b3': 'y', '\u03b4': 'd', '\u03b5': 'e', '\u03b6': 'z', '\u03b7': 'n', '\u03b9': 'i', '\u03ba': 'k', '\u03bc': 'u', '\u03bd': 'v', '\u03bf': 'o', '\u03c0': 'n', '\u03c1': 'p', '\u03c3': 'o', '\u03c2': 'c', '\u03c4': 't', '\u03c5': 'u', '\u03c7': 'x', '\u03c9': 'w',
  '\u0131': 'i', '\u0142': 'l', '\u00f8': 'o', '\u0111': 'd', '\u0127': 'h', '\u0167': 't', '\u0261': 'g', '\u0251': 'a', '\u0280': 'r', '\u1d00': 'a', '\u0299': 'b', '\u1d04': 'c', '\u1d05': 'd', '\u1d07': 'e', '\u0262': 'g', '\u029c': 'h', '\u026a': 'i', '\u1d0a': 'j', '\u1d0b': 'k', '\u029f': 'l',
  '\u1d0d': 'm', '\u0274': 'n', '\u1d0f': 'o', '\u1d18': 'p', '\u01eb': 'q', '\ua731': 's', '\u1d1b': 't', '\u1d1c': 'u', '\u1d20': 'v', '\u1d21': 'w', '\u028f': 'y', '\u1d22': 'z',
};

/**
 * One character read as a letter a-z, or '' when it reads as none (punctuation, zero-width and format characters,
 * emoji). Compatibility forms (fullwidth, maths letters) and accents fold away (NFKD without marks), look-alikes and
 * leetspeak read as letters, and 1 or | read as ell ('i' or 'l').
 */
export function foldChar(ch, ell = 'i') {
  const c = ch.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
  if (c.length !== 1) return [...c].length > 1 ? [...c].map((x) => foldChar(x, ell)).join('') : '';
  const f = c === '1' || c === '|' ? ell : LEET[c] ?? LOOKALIKE[c] ?? c;
  return /^[a-z]$/.test(f) ? f : '';
}

/** The letters of a word, folded (foldChar). */
export const foldWord = (word, ell = 'i') => [...word].map((ch) => foldChar(ch, ell)).join('');

/**
 * The words of a text as a plain reader sees them, with no folding: lower case, and anything but a-z between words.
 * A filter that matches the folded reading but not this one was dodged on purpose (evasion).
 */
export const plainWords = (text) => String(text).normalize('NFC').toLowerCase().split(/[^a-z]+/).filter(Boolean);

/**
 * Real names that hold a listed stem, as regex sources over one folded word: Japanese -shita surnames, South Asian
 * names (Kshitij, Shital, Dikshit, Wankhede) and Thai names built on porn (blessing). Both filters take them out of a
 * word before matching stems inside it.
 */
export const NAMES = ['[aeiou]shita$', 'kshiti', '^shitala?$', '^shitole$', '^shitanshu', '^dikshit$', '^ashit$', '^shitao$', 'wankhede',
  '^porn(?:chai|thip|tip|sak|pimol|pimon|pan|sawan|siri|thep|wilai|nipa|phan|pen)', '(?:siri|supa|jira|kanok|wan|kula|chuti|sasi|duang|kamon|pattara|ratana|rattana|natta|thida|aree)porn$'];

/** Runs of a repeated letter squeezed to one ("fuuuck" to "fuck"). */
export const squeeze = (s) => s.replace(/(.)\1+/g, '$1');

// The n-word with its first letter swapped (gigger, kigga, miggah), dropped (igga) or a letter slipped in after the i
// (gilgger), read only as a whole folded word. Real words of that shape (squeezed) pass: bigger, digger, jigger, ligger, rigger, tigger,
// and German digga (bro). Jigga and bigga are slang in their own right, so they count as a plain spelling rather than a disguise.
const SWAP = /^(?:([a-z])\1*)?i+(?:([a-z])\2*)?g{2,}(?:e+r+|a+h*|u+h+)[sz]*$/;
const SWAP_WORDS = /^(?:[bdjlrt]igers?|digas?)$/;
const SWAP_PLAIN = /^[bj]iga[sz]?$/;

/** True when one folded word is a deliberate n-word substitution (gigger, gilgger, jigga). */
export const swapSlur = (w) => SWAP.test(w) && !SWAP_WORDS.test(squeeze(w));

/** True for the substitutions that are a plain spelling, not a disguise (jigga, bigga): any other swapSlur hit is an evasion. */
export const swapPlain = (w) => swapSlur(w) && SWAP_PLAIN.test(squeeze(w));

/** A regex source that matches the word with any letter repeated ("f+u+c+k+"), so repeats never dodge a list. */
export const loose = (w) => [...w].map((ch) => ch + '+').join('');
