// The lines a replaced chat line becomes (server/region.js chat, server/party.js say, server/social.js postMessage): a
// slur or harassment never reaches anyone, and everyone, the sender too, sees one of these under the sender's name.
// Pure data and a picker, so tools and tests can list every line.

/** Fills for the {slots} in TEMPLATES. */
export const SILLY_WORDS = {
  animal: ['duck', 'raccoon', 'capybara', 'crow', 'squirrel', 'otter', 'seal', 'hamster', 'goose', 'frog', 'snail', 'corgi', 'bunny', 'hedgehog', 'penguin', 'axolotl', 'beaver', 'salmon', 'heron', 'chipmunk', 'orca', 'slug', 'moth', 'pigeon'],
  clothing: ['scarf', 'beret', 'raincoat', 'bow tie', 'sweater vest', 'toque', 'pair of rain boots', 'UBC hoodie', 'monocle', 'cardigan', 'cowboy hat', 'backpack', 'graduation cap', 'pair of mittens', 'bucket hat', 'lab coat'],
  cute: ['sleepy capybaras', 'warm cinnamon buns', 'tiny frogs', 'the rain on Main Mall', 'my rice cooker', 'raccoons with little hands', 'fresh socks', 'a perfectly ripe mango', 'jumping in puddles', 'the Rose Garden in June', 'bubble tea with extra pearls', 'moss', 'ducks walking in a line', 'crunchy leaves', 'my houseplant Gerald', 'the smell of new books', 'otters holding hands', 'blanket forts', 'the first sip of hot chocolate', 'sunsets over the mountains', 'a nap after a midterm', 'crows that remember faces'],
  place: ['the Nest', 'Koerner Library', 'IKB', 'the Rose Garden', 'Main Mall', 'Buchanan', 'the Bookstore', 'the Bus Loop', 'Nitobe Garden', 'the Chem building', 'Sauder', 'the Aquatic Centre', 'Thunderbird Stadium', 'the Beaty museum', 'Totem Park', 'Place Vanier', 'Orchard Commons', 'the clock tower', 'Marine Drive', 'the Life building'],
  food: ['cinnamon buns', 'warm pancakes', 'fresh bread', 'popcorn', 'banana bread', 'maple syrup', 'dumplings', 'grilled cheese', 'cookies', 'waffles', 'toast', 'strawberries', 'hot chocolate', 'ramen', 'blueberry muffins', 'butter chicken', 'french fries', 'pumpkin pie'],
  band: ['The Soggy Socks', 'Midterm Panic', 'Bus Loop Blues', 'The Rainy Tuesdays', 'Lost in Buchanan', 'The Library Whisperers', 'Free Pizza Friday', 'The Sleepy Toques'],
  feeling: ['so proud of you', 'kind of in awe', 'emotionally attached', 'very calm', 'inspired', 'deeply honoured', 'a little teary'],
};

/** Line shapes. Every {slot} is a key of SILLY_WORDS. */
export const TEMPLATES = [
  'I love {cute} so much',
  "Has anyone seen my {animal}? He's wearing a tiny {clothing}",
  "{place} smells like {food} today and I'm not mad",
  'I just told a {animal} my deepest secret 🥺',
  'Today I will be a {animal} in a {clothing}. Respectfully.',
  'Hot take: {food} is better than sleep',
  "I'm saving all my coins for a {clothing} for my {animal}",
  'Brb, a {animal} at {place} needs me',
  'Every day I think about {cute}',
  'If you see a {animal} near {place}, tell it I said hi 👋',
  'My {animal} and I are starting a band called {band}',
  'A {animal} looked at me near {place} and I feel {feeling}',
  'Petition to replace every vending machine at {place} with {food}',
  'Wait, is that a {animal} in a {clothing}?? Best day ever',
  'Sharing my {food} with a {animal}. We are friends now',
  'Nothing beats {cute}. Nothing.',
];

const article = (line) => line.replace(/\b([Aa]) (?=[aeiou])/g, '$1n ');
const fill = (template, pick) => article(template.replace(/\{(\w+)\}/g, (_, k) => pick(SILLY_WORDS[k])));

/** Every line the templates can make, in order. */
export function* sillyLines() {
  for (const t of TEMPLATES) {
    const slots = [...t.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
    const at = slots.map(() => 0);
    for (;;) {
      let i = 0;
      yield article(t.replace(/\{(\w+)\}/g, (_, k) => SILLY_WORDS[k][at[i++]]));
      let j = at.length - 1;
      while (j >= 0 && ++at[j] === SILLY_WORDS[slots[j]].length) at[j--] = 0;
      if (j < 0) break;
    }
  }
}

/** A line at random, never the same as `last` (the sender's previous one). `rand` returns [0, 1). */
export function sillyLine(last = null, rand = Math.random) {
  const pick = (list) => list[Math.floor(rand() * list.length) % list.length];
  for (let tries = 0; tries < 8; tries++) {
    const line = fill(pick(TEMPLATES), pick);
    if (line !== last) return line;
  }
  const [a, b] = TEMPLATES.slice(0, 2).map((t) => fill(t, (l) => l[0]));
  return a !== last ? a : b;
}
