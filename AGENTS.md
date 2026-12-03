# Agent notes

- Every new collectible or resource type (anything that can land in the backpack via `src/economy/inventory.js`) must have an entry or a derivation in the central price table, `src/economy/prices.js`, and its registry must be a pure data module the check can import.
- `node tools/prices-check.mjs` must pass. Run it with the `Syntax check` (`find src -name '*.js' -print0 | xargs -0 -n1 node --check`).
- Read `docs/ARCHITECTURE.md` before adding a feature: it says which folder owns what and lists the places where features meet (the `engaged`/`busyWith` table, the E-key order, the prompt priority in `updatePrompt`, shared keys). New modules go in the folder that owns them, not the root of `src/`.
- `node tools/arch-check.mjs` must pass. `docs/MODULES.md` is generated and gitignored: run `node tools/arch-check.mjs --write` for a current copy before reading it, and never commit it.
- UI: take sizes, colours, layers and timings from `src/ui/kit/tokens.css` (UI rules in `docs/ARCHITECTURE.md`); `node tools/ui-check.mjs` must pass.
- No unnecessary descriptions or decorative explainer text in the UI. Keep copy short and necessary, and use tutorial-style guided tips the first time a player meets a complex mechanic.
- `node tools/verify.mjs` runs every check above plus the API tests and is the `verify` job CI runs on pull requests and the merge queue; run it before opening a PR. Changes to `src/main.js` and `src/world/world.js` stay wiring-only (Review boundaries in `docs/ARCHITECTURE.md`).
- Every PR adds a changelog fragment, `changes/<branch>.md`, with front matter `type: added|changed|fixed` and one concise player- or developer-facing line; `node tools/changelog.mjs --new added "<line>"` writes it (`changes/README.md`). Never edit `CHANGELOG.md` directly; a PR with nothing worth a line takes the `skip-changelog` label. `node tools/changelog.mjs --check` (in verify) enforces both.
