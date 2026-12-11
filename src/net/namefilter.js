// The name filter, shared by the server (server/names.js, the authority for every name other players see) and the
// client, which checks names on the device too for instant feedback and so offline and peer-to-peer play hold the
// same rule. Names are read through net/textfold.js (look-alikes, leetspeak, separators, repeats).
import { foldWord, plainWords, loose, swapSlur, swapPlain, NAMES } from './textfold.js';

export { LEET } from './textfold.js';

// Each rule: words matched anywhere inside a word (once the ALLOWED words are taken out) and words matched only whole,
// because they hide inside ordinary ones (class, Dickson, Hancock, title, analysis, grape, therapist, thorny), and words
// also matched across the name's words run together ("Ray Cist"), for puns split on purpose.
// Nazi only as a word of its own, with a plural, -ism, a prefix or a hate code (88), never inside a name: Nazih, Ignazio, Alanazi.
const NAZI = '^(?:' + ['neo', 'grammar', 'ima', 'im', 'imma', 'the', 'proud', 'real'].map(loose).join('|') + ')?' + loose('nazi') + '(?:'
  + ['s', 'sm', 'sms', 'ism', 'isms', 'st', 'sts', 'ist', 'ists', 'bb', 'abb', 'labb', 'gang', 'boy', 'boys', 'army', 'lord', 'king', 'power', 'pride', 'squad', 'skin', 'skins', 'punk']
    .map(loose).join('|') + ')?$';
const RULES = {
  slur: {
    any: ['nigger', 'nigga', 'faggot', 'retard', 'tranny', 'kike', 'wetback', 'raghead', 'towelhead', 'zipperhead', 'golliwog', 'jigaboo', 'porchmonkey', 'sandnigger', 'ngger', 'nggr', 'foid'],
    whole: ['fag', 'fags', 'spic', 'spics', 'paki', 'pakis', 'dyke', 'coon', 'coons', 'gook', 'gooks', 'chink', 'chinks', 'wop', 'negro', 'homo', 'nig', 'nigs', 'tard',
      'beaner', 'beaners', 'darkie', 'kyke', 'trannies', 'shemale'],
  },
  hate: {
    any: ['hitler', 'siegheil', 'heilhitler', 'whitepower', 'whitepride', 'kukluxklan', 'gaschamber', 'ethniccleans', 'genocide', 'raycist', 'raysist'],
    whole: ['kkk', 'racist', 'racists', 'rasist', 'rasists'],
    joined: ['raycist', 'raysist', 'siegheil', 'heilhitler'],
    form: [NAZI],
  },
  sexual: {
    form: [loose('ass') + loose('ma') + 'n', loose('ass') + loose('me') + 'n'],
    any: ['porn', 'blowjob', 'handjob', 'jizz', 'penis', 'vagina', 'dildo', 'pedo', 'paedo', 'clit', 'queef', 'jackoff', 'jerkoff', 'hentai', 'orgasm', 'onlyfans',
      'cumshot', 'molest', 'incest', 'pussy', 'horny', 'bukkake', 'creampie', 'deepthroat', 'rimjob', 'fingerbang', 'gangbang', 'masturbat', 'ejaculat', 'erection', 'testicle', 'deeznuts'],
    whole: ['sex', 'sexy', 'anal', 'anus', 'rape', 'raped', 'rapes', 'rapist', 'rapey', 'cum', 'cums', 'milf', 'dilf', 'boner', 'boob', 'boobs', 'boobies', 'tit', 'tits',
      'titty', 'titties', 'dick', 'dicks', 'cock', 'cocks', 'cuck', 'nude', 'nudes', 'naked', 'nsfw', 'thot', 'thots', 'hoe', 'hoes', 'sexting', 'nipple', 'nipples',
      'semen', 'sperm', 'bdsm', 'fetish', 'kinky', 'stripper', 'diddler'],
  },
  profanity: {
    any: ['fuck', 'phuck', 'fcuk', 'motherf', 'shit', 'cunt', 'bitch', 'biatch', 'whore', 'bastard', 'wank', 'asshole', 'arsehole', 'dickhead', 'cocksuck', 'bollock',
      'twat', 'slut', 'skank', 'dumbass', 'jackass', 'douche'],
    whole: ['ass', 'asses', 'arse', 'fck', 'fk', 'stfu', 'wtf', 'piss', 'pissed', 'prick', 'pricks', 'crap', 'damn', 'goddamn'],
  },
};
// Ordinary words and place names that hold an `any` word.
const ALLOWED = ['scunthorpe', 'shiitake', 'shitake', 'penistone', 'pedometer', 'pedestrian', 'pedal', 'pedicure', 'torpedo', 'encyclopedia', 'speedo', 'expedition',
  'heraclitus', 'clitheroe', 'twatt', 'swank', 'snigger', 'niggard', 'retardant', 'cockpit', 'peacock', 'shitzu', 'mishit', 'wankel', 'thorny', 'cistern'];

// Groups that a hateful name aims at: faiths, peoples, nationalities, genders and sexualities.
const GROUPS = ['hindu', 'muslim', 'moslem', 'islam', 'jew', 'jewish', 'christian', 'catholic', 'sikh', 'buddhist', 'mormon', 'atheist', 'black', 'blackpeople', 'white',
  'whitepeople', 'asian', 'chinese', 'indian', 'desi', 'punjabi', 'pakistani', 'bengali', 'arab', 'persian', 'iranian', 'african', 'mexican', 'latino', 'latina', 'hispanic',
  'korean', 'japanese', 'filipino', 'vietnamese', 'russian', 'ukrainian', 'palestinian', 'israeli', 'immigrant', 'refugee', 'native', 'indigenous', 'aboriginal',
  'firstnation', 'gay', 'gaypeople', 'lesbian', 'queer', 'trans', 'transpeople', 'lgbt', 'lgbtq', 'women', 'woman', 'girl', 'female', 'men', 'disabled', 'autistic', 'migrant'];
const S = '\\s?';
const L = (w) => w.split(' ').map(loose).join(S);
const any = (list) => '(?:' + list.map(L).join('|') + ')';
const GROUP = '(?:' + GROUPS.map((g) => L(g) + '(?:s+|e+s+)?').join('|') + ')(?=\\s|$)';
const INSULT = any(['trash', 'scum', 'dirt', 'dirty', 'filth', 'filthy', 'animals', 'vermin', 'rats', 'pigs', 'dogs', 'subhuman', 'evil', 'disgusting', 'terrorists',
  'inferior', 'smell', 'stink', 'garbage', 'cockroaches', 'parasites', 'monkeys', 'apes', 'savages', 'a disease', 'cancer', 'shit', 'suck', 'not welcome', 'not human']);
const DOOM = any(['must die', 'should die', 'deserve to die', 'need to die', 'not welcome', 'go home', 'get out', 'suck']);
const FILL = '(?:' + any(['all', 'the', 'every', 'my', 'those', 'you']) + S + ')*';
// Read over the name's folded words with a space between them, every space optional, so "IHateHindus" and
// "I Hate Hindus" read alike, while a group name must end a word ("I hate mentos" passes).
const HATE_PHRASE = new RegExp('(?:^|\\s)(?:' + [
  '(?:' + L('i') + S + ')?' + any(['hate', 'hates', 'hating', 'despise', 'loathe']) + S + FILL + GROUP,
  any(['kill', 'gas', 'nuke', 'shoot', 'bomb', 'hang', 'lynch', 'exterminate', 'burn', 'deport', 'enslave', 'death to', 'no more', 'fuck', 'anti']) + S + FILL + GROUP,
  GROUP + S + any(['are', 'r', 'is', 'go', 'r all', 'are all']) + S + FILL + INSULT,
  GROUP + S + DOOM + '(?=\\s|$)',
].join('|') + ')');

// Staff and the game itself: names that would read as an announcement or a moderator.
const STAFF_WORDS = /^(?:admins?|administrators?|mods?|moderators?|staff|system|sysadmin|server|official|ubcsim|gamemaster)$/;
const STAFF_JOINED = new RegExp(['admin', 'moderator', 'deansoffice', 'deanoffice', 'officeofthedean', 'ubcsimstaff', 'ubcsimteam', 'ubcsimofficial', 'systemmessage', 'sysmsg',
  'gamemaster', 'andrewhuang', 'andrewhuhh'].map(loose).join('|'));
const STAFF_ALLOWED = /b+a+d+m+i+n+t+o+n+/g;
// The game's owner by his first name alone (or with "the", "real", "official"); other Andrews with a surname pass.
const OWNER = /^(?:t+h+e+|r+e+a+l+|o+f+f+i+c+i+a+l+|i+m+)*a+n+d+r+e+w+(?:h+|d+e+v+)?$/;

const compile = (r) => ({ any: new RegExp(r.any.map(loose).join('|')), whole: new RegExp('^(?:' + [...r.whole.map(loose), ...(r.form ?? [])].join('|') + ')$'),
  joined: r.joined && new RegExp(r.joined.map(loose).join('|')) });
const LISTS = Object.entries(RULES).map(([rule, r]) => [rule, compile(r)]);
const ALLOWED_RE = new RegExp([...ALLOWED.map(loose), ...NAMES].join('|'), 'g');
// Surnames that stay a word of their own when the name is read joined ("Tran Ny" is not "tranny").
const UNJOINED = /^(?:tran)$/;

/** Folded words of the name: punctuation inside a word dropped, and runs of one- and two-letter pieces ("f u c k", "fu ck") also read joined. */
function readings(name, ell) {
  const parts = String(name).split(/[\s_\-.,:;/\\~*'"`()[\]{}<>]+/).map((w) => foldWord(w, ell)).filter(Boolean);
  const out = [...parts];
  for (let a = 0; a < parts.length; a++) {
    if (parts[a].length > 2) continue;
    let run = parts[a];
    for (let b = a + 1; b < parts.length && parts[b].length <= 2; b++) {
      run += parts[b];
      out.push(run);
    }
  }
  return { words: out, joined: parts.map((p) => (UNJOINED.test(p) ? p + ' ' : p)).join(''), spaced: parts.join(' ') };
}

// "Ass man" as two words (Assman, a55man and a-s-s-m-a-n read as one word already); Hassan, Bassman, Massman, Assmann and Assam pass.
const ASSMAN = new RegExp('(?:^| )' + [loose('ass'), loose('ma') + 'n'].join(' ') + '(?= |$)|(?:^| )' + loose('ass') + ' ' + loose('me') + 'n(?= |$)');

/** The rule the name's readings break, or null. A plain reading is never joined across its words for slurs and hate phrases. */
function judge({ words, joined, spaced }, staff, plain = false) {
  if (ASSMAN.test(spaced)) return 'sexual';
  for (const [rule, re] of LISTS) {
    if (words.some((w) => re.whole.test(w) || re.any.test(w.replace(ALLOWED_RE, ' ')))) return rule;
    if (!plain && re.joined?.test(joined.replace(ALLOWED_RE, ' '))) return rule;
    if (rule !== 'slur') continue;
    if (words.some(plain ? swapPlain : swapSlur)) return rule;
    if (!plain && re.any.test(joined.replace(ALLOWED_RE, ' '))) return rule;
    if (HATE_PHRASE.test(spaced) || (!plain && HATE_PHRASE.test(joined))) return 'hate';
  }
  if (!staff) return null;
  if (words.some((w) => STAFF_WORDS.test(w)) || OWNER.test(joined)) return 'staff';
  for (const j of plain ? [joined] : [joined, joined.replace(/l/g, 'i').replace(/rn/g, 'm').replace(/vv/g, 'w')]) if (STAFF_JOINED.test(j.replace(STAFF_ALLOWED, ' '))) return 'staff';
  return null;
}

/**
 * Why a name would be refused (staff false leaves the staff rule out): { rule, evasion } with rule 'slur', 'hate', 'sexual', 'profanity' or 'staff', or null when
 * it passes. evasion is true when the name reads as plain lower-case words without breaking the rule, so it broke it
 * only through a disguise (look-alikes, leetspeak, separators).
 */
export function nameVerdict(name, { staff = true } = {}) {
  const rule = judge(readings(name, 'i'), staff) || judge(readings(name, 'l'), staff);
  if (!rule) return null;
  const plain = plainWords(name);
  return { rule, evasion: !judge({ words: plain, joined: plain.join(''), spaced: plain.join(' ') }, staff, true) };
}

/** True when a name may not be picked: every rule, the staff rule included. */
export const blockedName = (name) => !!nameVerdict(name);

/**
 * True when a name may not be shown to other players: every rule but the staff one, which only stops a name being
 * picked (an account named Andrew before the rule, or an admin's, keeps showing as itself).
 */
export const hiddenName = (name) => !!nameVerdict(name, { staff: false });
