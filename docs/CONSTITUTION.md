# Constitution

What UBC Simulator is for and the rules every player-facing change answers to. Read it before designing anything players see. When a design and this page disagree, change the design or bring the conflict to Andrew; don't quietly bend the rule.

## Goals

- A living UBC campus you can walk, ride and play in with friends, true to the real place.
- Games worth coming back to: short loops with real stakes, from fishing to the casino.
- Smooth on the slowest phone in the busiest moment, not only on a desktop GPU in a quiet corner.

## Principles

### 1. Diegetic first

UI lives in the world or on things in it. A HUD element is the fallback, used only where the diegetic version would fail.

- Menus are objects the player holds or meets: the phone, the notebook, signs, speech bubbles over players.
- The Closet app dresses your real avatar, framed beside the phone as a selfie, not a separate preview model.
- No explainer text. A complex mechanic gets one guided tip the first time a player meets it (docs/TUTORIALS.md); labels stay short.

### 2. Good UX under the worst congestion, on the slowest device

Design for the busiest screen on the lowest tier, then let better hardware enjoy the headroom.

- Design and test the busiest state first: chat, the party list, pings, toasts, a tracked waypoint and touch controls on screen together, on a phone at the lowest tier.
- Hitch-free beats fidelity. A frame drop costs more than the detail it bought.
- Nothing loads, builds, compiles or decodes after the loader unlocks play: heavy work goes behind the loader. No progressive streaming during play and no mid-session tier switch (tier changes apply on reload).
- An interactive element turns on only once the system behind it is stable, never in a half-loaded state.

### 3. Risk and reward through skill and luck

Minigames and main games are built and balanced as a trade between what the player controls and what they don't.

- Every game states its skill lever, its luck lever and what is at stake. Fishing: line tension is skill, the bite roll is luck, a snapped line costs the catch. Styleboxes: pure luck, bounded by pity.
- Balance by moving those levers, not by adding rules.
- Every price comes from the central table, `src/economy/prices.js`.

### Truth

Real UBC places, names and geography. No copy, doc or tip claims a mechanic the code doesn't have.

## Testing standard

Don't load the full map to test or show a change; it is large and slow.

- To check or share a UI component, model, garment, material or effect, capture it in isolation with the capture harness (`tools/capture.html`, `node tools/capture.mjs`; docs/DEVELOPMENT.md). It renders only that thing and fails if the capture pulls in the world build, campus data or terrain.
- Cover the rest with code review, the checks in `node tools/verify.mjs` and the API tests. No full browser tests.
- The only full-map loads are CI's boot jobs and a perf or timing run a brief explicitly asks for.
