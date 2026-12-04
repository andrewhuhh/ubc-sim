# UI audit: open findings

The audit (AGA-140) that led to the design tokens measured 36 font sizes, 31 spacing values, 39 radii, 83 shadows, 30 durations and 350 colours across the UI. Most of it is resolved: `src/ui/kit/tokens.css` and the kit in `ui.css` and `src/ui/kit/kit.css` now supply the scales (see [UI-SYSTEM.md](UI-SYSTEM.md)), `--ph-*` aliases the `--ui-*` tokens, nested radii use `--ui-r-inner`, reduced motion zeroes `--ui-dur-1` to `-5`, visible scrollbars share one style in `tokens.css`, and `tools/ui-contrast.mjs` fails text under WCAG AA. Close buttons sit on the corner by design (UI-SYSTEM.md, Hard rule 2), not inside the padding as the audit proposed.

What is still open on main:

- **Raw values left in feature CSS.** `tools/ui-baseline.json` holds the per-file counts `node tools/ui-check.mjs` lets through; they can only go down. Totals: 257 colours, 143 sizes, 51 offsets, 31 spacings, 22 durations, 19 font sizes, 13 radii, 3 z-indexes, 3 font families, 3 glyphs. Run `node tools/ui-check.mjs --write` after migrating a surface to lock in the drop.
- **Inline styles the ratchet can't see.** The bus-stop veil in `src/world/transit.js` sets `z-index:50`, a raw blue, `gap:8px` and `700 22px system-ui` in `cssText`, outside the layer and type tokens.
- **Notebook palette.** `#notebook`, `#fish-guide` and `#lease-sheet` (`style.css`) still define private `--nb-*` colours, some raw (`--nb-ink`, `--nb-paper`, `--nb-pencil`) instead of the `--ui-paper` / `--ui-ink` materials.
- **Parallel components.** Empty states use `.ph-empty` and `.ms-none` beside `.ui-empty`; the phone name field uses `.ph-input` beside `.ui-input`; `.hud-key` and `.kb-slot` (a raw 58 px minimum width) are their own key caps beside `.ui-key`.
- **Breakpoints.** `style.css` still has two `max-height: 560px` queries beside the three named breakpoints (phone 600 wide, compact 900 wide, short 500 tall).
