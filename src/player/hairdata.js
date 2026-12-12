// The hair registry and what each piece of headwear does to hair. Pure data: player/hair.js builds the styles and
// tucks them under headwear by these rules, net/net.js and the Closet read the style list, and
// tools/hairhat-check.mjs walks every style against every piece of headwear.

/** The head's centre in body space (m): the height every hair and headwear builder measures from. */
export const HEAD_Y = 1.68;

/**
 * Hair styles by id. A look names its style by id on the wire and in saved looks (net/net.js), so an id is never
 * renamed or removed. A new style needs an entry here, a place in HAIR_LIST and a builder in player/hair.js. `under` names the shape (hair.js UNDER_BUILD) a style takes under covering headwear when tucking
 * it would lose what makes it that style (a bun becomes a low bun at the nape).
 */
export const HAIR = {
  short: { name: 'Crop' },
  long: { name: 'Long' },
  bun: { name: 'Low bun' },
  curly: { name: 'Curly' },
  ponytail: { name: 'Ponytail' },
  buzz: { name: 'Buzz' },
  none: { name: 'Bald' },
  twoblock: { name: 'Two-block' },
  comma: { name: 'Comma' },
  curtains: { name: 'Curtains' },
  downperm: { name: 'Straight fringe' },
  shadowperm: { name: 'Perm' },
  wolf: { name: 'Wolf cut' },
  hime: { name: 'Hime' },
  bob: { name: 'Bob' },
  ccurl: { name: 'C-curl' },
  clawclip: { name: 'Claw clip' },
  twintails: { name: 'Twin tails' },
  twinbraids: { name: 'Twin braids' },
  fade: { name: 'Fade' },
  cornrows: { name: 'Cornrows' },
  twists: { name: 'Twists' },
  braids: { name: 'Box braids' },
  afro: { name: 'Afro' },
  locs: { name: 'Locs' },
  coils: { name: 'Coils' },
};

/** The order the Closet shows the styles in: shortest to longest, then the tied-up ones. */
export const HAIR_LIST = [
  'none', 'buzz', 'fade', 'short', 'twoblock', 'comma', 'curtains', 'downperm', 'shadowperm', 'curly', 'afro', 'coils', 'cornrows',
  'twists', 'bob', 'wolf', 'ccurl', 'hime', 'long', 'locs', 'braids', 'bun', 'clawclip', 'ponytail', 'twintails', 'twinbraids',
];

/**
 * What each piece of headwear covers, by key: a head-slot base (player/cosmeticdata.js BASES), `extra:<name>` for a
 * legendary's extra that sits on the head, `hat:<id>` for a look's own hat. A covering piece has a crown: `cut` is the
 * height of its lower edge above HEAD_Y, and no hair is drawn above it; `r` is the radius hair is gathered inside at
 * that height (inside the crown, outside the scalp). Hair below the cut stays as it is: the nape, the sides, a
 * ponytail, curls under a brim. `open: true` covers nothing and leaves hair alone. Every piece that reaches the top
 * of the head must have an entry (the check fails without one).
 */
export const HEADWEAR = {
  cap: { cut: 0.03, r: 0.143 },
  beanie: { cut: 0.012, r: 0.148 },
  bucket: { cut: 0.036, r: 0.15 },
  sunhat: { cut: 0.058, r: 0.142 },
  beret: { cut: 0.064, r: 0.136 },
  headband: { open: true },
  visor: { open: true },
  pompom: { cut: 0.012, r: 0.148 },
  catears: { open: true },
  halo: { open: true },
  horns: { open: true },
  'extra:toque': { cut: 0.05, r: 0.134 },
  'extra:hardhat': { cut: 0.045, r: 0.158 },
  'extra:spores': { open: true },
  'extra:mortarboard': { cut: 0.05, r: 0.14 },
  'extra:raccoonhood': { cut: 0.045, r: 0.158 },
  'extra:bunnyhood': { cut: 0.045, r: 0.158 },
  'extra:dinohood': { cut: 0.045, r: 0.158 },
  'extra:crestedhood': { cut: 0.045, r: 0.158 },
  'extra:orbithelmet': { hide: true },
  'hat:cap': { cut: 0.03, r: 0.143 },
  'hat:toque': { cut: 0.012, r: 0.148 },
};

/** How far hair may sit above a cut or outside its radius before the check fails (m), and the crown's depth-to-width ratio. */
export const TUCK = { tol: 0.001, deep: 1.05 };

/**
 * The rule for a set of worn headwear keys: null when nothing covers, { hide: true } when a sealed piece (a helmet)
 * hides all hair, else the lowest cut and the smallest radius among the covering pieces.
 */
export function coverOf(keys) {
  let out = null;
  for (const k of keys) {
    const c = HEADWEAR[k];
    if (!c || c.open) continue;
    if (c.hide) return { hide: true };
    out = out ? { cut: Math.min(out.cut, c.cut), r: Math.min(out.r, c.r) } : { cut: c.cut, r: c.r };
  }
  return out;
}
