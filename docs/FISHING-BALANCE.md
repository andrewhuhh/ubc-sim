# Fishing balance sim

`node tools/fishsim.mjs` measures every rod on the same spots and server clock windows. Run it before changing a rod, an
ambush or a Fabled rule, and put its before and after in the PR.

## What it runs

- The server's own rules, `economy/actions.js` `apply` (cast, hook, reelin, land), on a fake clock with seeded rolls,
  so bites, ambushes, Fabled, shinies, streaks, snags, twin pairs and the Fabled line tests all come from the server code.
- A bot plays the client's part: the power bar, the lure's work taps, the strike, and the fight through `stepFight` and
  `stepFabled`. It reports the fight the way `fishing.js` does (share in the bar, near-snaps, slack, missed coils, wear).
- A beatmap rod (the jig, `fishing/beatmap.js`) plays its map first: the bot taps each note with skill `note` (spread in ms,
  the chance it lets a note go), ends the map with the server's 'beat' 40-120 ms after it ends, and the map's time counts
  in the hour. The rhythm table gives maps an hour, seconds of map a cast and the grade mix.
- Three skills (`SKILLS`): reaction, aim noise and lag, the chance to hold on into a run (until the tension reads
  `limit`), strike a nibble, miss a coil or thrash, follow a faked pull in ink, and the spread of casts and taps. The
  streak comes from the grades the bot's play earns, unless `--streak` holds it.

## Assumptions

- Spots: Tower Beach, Wreck Beach and Spanish Banks, sessions of 2 h every 11.37 h of server clock, so weather, tides,
  day and night, seasons and sky events land the same for every rod. The deep-sea rod fishes its offshore mark for the
  same hours. Salt water only, since the Predator rig can't fish the ponds.
- No frenzies or breaches (the bot sends no landing point). A veteran notebook, so ambushes are on from the first cast. The
  bag is sold after every catch at base prices, with no clothing perks.
- The bot recasts about 2.5 s after a landing, so its casts per hour run above a person's: compare rods, not absolutes.
- Fabled survival is measured apart (`duel`): a Fabled put on the line by the server's ambush, fought to the end, `--duels`
  times for each creature, rod and skill.
- Twin pairs count as bag extras, not landings. The dredge rod's Legendaries are all the Bin Eel taking junk.

## Options

`--hours` per rod and skill (600 for a release call), `--duels` per Fabled, `--rods` and `--skills` (comma lists,
`starter` for the starter rod), `--streak <n>` to hold the streak at `n` every cast (sustained max-streak play) and
`--json <file>` for the raw counts. `--jig fail` leaves the jig's beatmap untapped, and `--jig legacy` casts it as a
client from before the beatmap (no `bm`), to check neither beats playing the map.
