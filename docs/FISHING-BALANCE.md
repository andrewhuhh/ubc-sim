# Fishing balance sim

`node tools/fishsim.mjs` measures every rod on the same spots and server clock windows. Run it before changing a rod, an
ambush or a Fabled rule, and put its before and after in the PR.

## What it runs

- The server's own rules, `economy/actions.js` `apply` (cast, hook, reelin, land), on a fake clock with seeded rolls,
  so bites, ambushes, Fabled, shinies, streaks, snags, twin pairs and the Fabled line tests all come from the server code.
- A bot plays the client's part: the power bar, the lure's work taps, the strike, and the fight through `stepFight` and
  `stepFabled`. It reports the fight the way `fishing.js` does (share in the bar, near-snaps, slack, missed coils, wear).
- Four skills (`SKILLS`; `field` is the novice fight with hook times from live grades, AGA-398): reaction, aim noise and lag, the chance to hold on into a run (until the tension reads
  `limit`), strike a nibble, miss a coil or thrash, follow a faked pull in ink, and the spread of casts and taps. The
  streak comes from the grades the bot's play earns, unless `--streak` holds it.

## Assumptions

- Spots: Tower Beach, Wreck Beach and Spanish Banks, sessions of 2 h every 11.37 h of server clock, so weather, tides,
  day and night, seasons and sky events land the same for every rod. The deep-sea rod fishes its offshore mark for the
  same hours, with no junk out there (roddata.js deep.junk). Salt water only, since the Predator rig can't fish the ponds.
- No frenzies or breaches (the bot sends no landing point). A veteran notebook, so ambushes are on from the first cast. The
  bag is sold after every catch at base prices, with no clothing perks.
- The bots strike 0.18 s (skilled), 0.3 s (average) and 0.45 s (novice) after a bite. Live grades are slower: on held Commons
  (Dec 2026) about half the landed hooks came in the last 30% of the bite window, so read the streak and shiny
  numbers of the average and skilled bots as upper bounds.
- Live play to check the bots against: `ADMIN_KEY=<key> node tools/fishstats.mjs` (server/fishstats.js) gives per tier the
  grade rates and the quartiles of the hook, fight and reel parts and their inputs over the last 30 days of real lands.
- The bot recasts about 2.5 s after a landing, so its casts per hour run above a person's: compare rods, not absolutes.
- Fabled survival is measured apart (`duel`): a Fabled put on the line by the server's ambush, fought to the end, `--duels`
  times for each creature, rod and skill. A third table pools the four creatures by rod and skill: the share that clears
  each stage of those that reach it, and the mean fight length.
- "over record" counts catches heavier than the species' heaviest (only the deep-sea rod rolls them; they sell by weight).
- Twin pairs count as bag extras, not landings. The dredge rod's Legendaries are all the Bin Eel taking junk.

## Options

`--hours` per rod and skill (600 for a release call), `--duels` per Fabled, `--rods` and `--skills` (comma lists,
`starter` for the starter rod), `--streak <n>` to hold the streak at `n` every cast (sustained max-streak play),
`--open` to cast every shore session from an open-water mark in that spot's zone (`OPEN`) instead of its shore,
`--deep` to cast every rod from a stopped boat at a deep-sea mark off each spot (`DEEP`),
`--perfect <share>` to make that share of casts perfect instead of the bot's power bar (the table's perfect column
is the share each run threw), and
`--json <file>` for the raw counts.

Open water (a boat deck, the North Arm jetty, a rock offshore, a stopped boat) fishes as the nearest named coast spot
(`offshore.js` `offshoreZone`), with its pool and conditions, so `--open` matches the shore run rod for rod; frenzies and
breaches sit near the named spots, so far out they never boost a line and open water can't out-earn a spot.

The deep sea (`offshore.js` `deepSea`, 250 m and more from the coast) borrows the nearest spot's pool like open water
but rolls no junk, and refuses the dredge rod. Removing junk lifts income 3 to 6% over the named spots for every other
rod (Predator rig, skilled: $4,549/h ashore, $4,713/h in the deep sea), and the deep-sea rod gains about 2 to 6%,
still below the Predator rig.
