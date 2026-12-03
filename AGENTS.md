# Agent notes

- Every new collectible or resource type (anything that can land in the backpack via `src/economy/inventory.js`) must have an entry or a derivation in the central price table, `src/economy/prices.js`, and its registry must be a pure data module the check can import.
- `node tools/prices-check.mjs` must pass. Run it with the `Syntax check` (`find src -name '*.js' -print0 | xargs -0 -n1 node --check`).
- Read `docs/ARCHITECTURE.md` before adding a feature: it says which folder owns what and lists the places where features meet (the `engaged`/`busyWith` table, the E-key order, the prompt priority in `updatePrompt`, shared keys). New modules go in the folder that owns them, not the root of `src/`.
- `node tools/arch-check.mjs` must pass. After adding, moving or rewiring a module, or adding a key binding, saved-state key or multiplayer message, run `node tools/arch-check.mjs --write` and commit the regenerated `docs/MODULES.md`.
- UI: take sizes, colours, layers and timings from `src/ui/kit/tokens.css` (UI rules in `docs/ARCHITECTURE.md`); `node tools/ui-check.mjs` must pass.
- No unnecessary descriptions or decorative explainer text in the UI. Keep copy short and necessary, and use tutorial-style guided tips the first time a player meets a complex mechanic.
- `node tools/verify.mjs` runs every check above plus the API tests and is the `verify` job CI runs on pull requests and the merge queue; run it before opening a PR. Changes to `src/main.js` and `src/world/world.js` stay wiring-only (Review boundaries in `docs/ARCHITECTURE.md`).
- Every PR adds a line to `CHANGELOG.md` under `## Unreleased`, in the matching `### Added`, `### Changed` or `### Fixed` subheading (create the subheading if it is missing). One concise player- or developer-facing line per change.
