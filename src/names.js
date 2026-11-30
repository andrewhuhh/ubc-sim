const ADJECTIVES = [
  'Sleepy', 'Rainy', 'Caffeinated', 'Soggy', 'Foggy', 'Mossy', 'Drizzly', 'Misty', 'Damp', 'Cozy',
  'Sneaky', 'Speedy', 'Grumpy', 'Jolly', 'Plucky', 'Curious', 'Studious', 'Hungry', 'Late', 'Cheery',
  'Fuzzy', 'Breezy', 'Chill', 'Brave', 'Lost', 'Tired', 'Zesty', 'Mellow', 'Nerdy', 'Lucky',
  'Cranky', 'Bold', 'Quiet', 'Witty', 'Frosty', 'Salty', 'Sunny', 'Dewy', 'Spry', 'Snacky',
];
const NOUNS = [
  'Raccoon', 'Heron', 'Crow', 'Squirrel', 'Seagull', 'Goose', 'Eagle', 'Salmon', 'Orca', 'Otter',
  'Slug', 'Coyote', 'Bunny', 'Owl', 'Duck', 'Beaver', 'Seal', 'Crab', 'Moose', 'Marmot',
  'Cedar', 'Fern', 'Moss', 'Puddle', 'Umbrella', 'Latte', 'Bike', 'Bus', 'Kayak', 'Dumpling',
  'Banana Slug', 'Clock Tower', 'Rose', 'Bookworm', 'Hoodie', 'Bagel', 'Pigeon', 'Jay', 'Wren', 'Robin',
];
const MAX = 16;

const pick = (list) => list[Math.floor(Math.random() * list.length)];

export function randomName() {
  for (;;) {
    const name = pick(ADJECTIVES) + ' ' + pick(NOUNS);
    if (name.length <= MAX) return name;
  }
}
