# Agent notes

- Every new collectible or resource type (anything that can land in the backpack via `src/inventory.js`) must have an entry or a derivation in the central price table, `src/prices.js`, and its registry must be a pure data module the check can import.
- `node tools/prices-check.mjs` must pass. Run it with the `Syntax check` (`for f in src/*.js; do node --check "$f" || exit 1; done`).
- Every PR adds a line to `CHANGELOG.md` under `## Unreleased`, in the matching `### Added`, `### Changed` or `### Fixed` subheading (create the subheading if it is missing). One concise player- or developer-facing line per change.
