// The name filter, shared by the server (server/names.js, the authority for every name other players see) and the
// client, which checks names on the device too so offline and peer-to-peer play hold the same rule.

export const LEET = { 0: 'o', 1: 'i', 2: 'z', 3: 'e', 4: 'a', 5: 's', 6: 'g', 7: 't', 8: 'b', 9: 'g', '@': 'a', $: 's', '!': 'i', '|': 'i', '+': 't', '€': 'e', '£': 'l', '¡': 'i',
  а: 'a', в: 'b', е: 'e', к: 'k', м: 'm', н: 'h', о: 'o', р: 'p', с: 'c', т: 't', у: 'y', х: 'x', і: 'i', ј: 'j', ѕ: 's' };

// Matched anywhere inside a word, once the allowed words below are taken out of it.
const ANYWHERE = ['fuck', 'phuck', 'fcuk', 'motherf', 'shit', 'cunt', 'bitch', 'biatch', 'whore', 'bastard', 'wank', 'asshole', 'arsehole', 'dickhead',
  'cocksuck', 'blowjob', 'handjob', 'jizz', 'porn', 'pussy', 'penis', 'vagina', 'dildo', 'nigger', 'nigga', 'faggot', 'retard', 'tranny', 'kike',
  'pedo', 'paedo', 'nazi', 'hitler', 'bollock', 'twat', 'slut', 'skank', 'clit', 'queef', 'jackoff', 'jerkoff'];
// Matched only as a whole word, because they hide inside ordinary ones (class, Dickson, Hancock, title, analysis, grape).
const WHOLE = ['ass', 'asses', 'arse', 'cum', 'cums', 'tit', 'tits', 'titty', 'titties', 'dick', 'dicks', 'cock', 'cocks', 'fag', 'fags', 'fuk', 'fck', 'stfu', 'wtf',
  'hoe', 'hoes', 'sex', 'sexy', 'anal', 'anus', 'rape', 'raped', 'rapist', 'spic', 'paki', 'dyke', 'coon', 'gook', 'chink', 'wop', 'negro', 'homo', 'kkk', 'nig', 'nigs',
  'cuck', 'piss', 'pissed', 'milf', 'boner', 'boob', 'boobs', 'tard', 'prick'];
// Ordinary words and place names that contain an ANYWHERE word.
const ALLOWED = ['scunthorpe', 'shiitake', 'shitake', 'penistone', 'pedometer', 'pedestrian', 'torpedo', 'encyclopedia', 'speedo', 'heraclitus', 'clitheroe',
  'nazir', 'twatt', 'swank', 'snigger', 'retardant'];

const loose = (w) => [...w].map((ch) => ch + '+').join('');
const ANY_RE = new RegExp(ANYWHERE.map(loose).join('|'));
const WHOLE_RE = new RegExp('^(?:' + WHOLE.map(loose).join('|') + ')$');
const ALLOWED_RE = new RegExp(ALLOWED.map(loose).join('|'), 'g');

/** Words of the name for matching: lower case, accents and look-alikes folded, leetspeak read as letters (1 as i, or as l when ell is 'l'), punctuation inside a word dropped, and runs of single letters ("f u c k") joined. */
function words(name, ell) {
  const s = name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
  let folded = '';
  for (const ch of s) folded += ch === '1' || ch === '|' ? ell : LEET[ch] ?? ch;
  const out = [];
  let run = '';
  for (const raw of folded.split(/[\s_\-.,]+/)) {
    const w = raw.replace(/[^a-z]/g, '');
    if (w.length === 1) { run += w; continue; }
    if (run) out.push(run);
    run = '';
    if (w) out.push(w);
  }
  if (run) out.push(run);
  return out;
}

/** True when a name would be refused: a slur or swear word in any spelling the normalisation catches. */
export function blockedName(name) {
  for (const ell of ['i', 'l']) {
    if (words(name, ell).some((w) => WHOLE_RE.test(w) || ANY_RE.test(w.replace(ALLOWED_RE, ' ')))) return true;
  }
  return false;
}
