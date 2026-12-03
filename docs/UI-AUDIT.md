# UI audit

A snapshot of every UI surface and the CSS behind it, taken on main at the start of the design-system work (AGA-140). It measures how far the UI has drifted from the tokens in `ui.css` and sets the targets for the foundations (`src/ui/kit/tokens.css`) and the component kit. Screenshots are in Dean's drive under `renders/UBCS-134/audit/` (desktop 1280 px wide and phone 390×844).

## Headline numbers

Counted with a script over `ui.css`, `style.css`, `touch.css`, `src/ui/phone/tipsguide.css` and the inline `style=` / `cssText` strings in `src/` (1,611 lines of CSS, 30 inline style strings).

| Property | Distinct values | Tokenised uses | Target |
| --- | --- | --- | --- |
| Font sizes | 36 (31 raw values, 13 of them used once) | 56 of 286 declarations | 9 sizes |
| Spacing (padding, margin and gap atoms) | 31 px values: 1, 2, 3, 5, 6, 7, 9, 10, 11, 13, 14, 18, 22, 33 px and more off a 4 px grid | ~40 | 4 px scale, 8 steps |
| Border radii | 39 (13 px values from 1 to 54 px, plus 10 asymmetric combinations) | 33 | 6 radii plus the inner = outer − padding rule |
| Border widths | 8 (1, 1.5, 2, 3, 4, 5, 6, 8 px) | the `--ui-border` shorthand only | 4 |
| Box shadows | 83 | 12 | 4 elevations plus a focus ring |
| Z-index values | 15 (raw 1 to 6, 50, -1, plus 5 layer tokens and calc offsets) | 18 | 8 named layers |
| Colours (hex, rgb, rgba) | 350 | 672 raw colour literals, against 698 `var(--…)` uses of any token | one palette with checked text pairs |
| Durations | 30 (0.06 s to 4.2 s, plus 40 s) | 0 | 5 durations |
| Easings | 11 (linear, ease, ease-in, ease-out, ease-in-out and 6 hand-tuned cubic-beziers) | 0 | 4 curves |
| Font weights | 10 (450 to 900) | 0 | 4 |
| Line heights | 19 | 0 | 4 |
| Backdrop blurs | 8 | 0 | 2 |
| Media queries | 11 different breakpoint sets (600, 640, 760, 900 px wide; 480, 500, 560 px tall; orientation) | – | 3 named breakpoints |

Other counts:

- Two parallel palettes: the paper-and-ink `--ui-*` tokens and the phone's iOS-like `--ph-*` set (`--ph-ink`, `--ph-ink-2`, `--ph-bg`, `--ph-card`, `--ph-line`, `--ph-blue`), plus a third private set for the notebook (`--nb-*`).
- 10 key-badge styles: `kbd`, `.ui-key`, `.hud-key`, `.vk-key`, `.kb-slot`, `.fr-keys`, `.sew-keys`, `.vf-keys`, `.ph-keys`, `.ph-keylist`.
- About 17 rules undo the global `button` look (`border: 0; background: none; box-shadow: none`) to make a link or tile. The tip-card link (fixed in #214) was one that missed the shadow.
- `prefers-reduced-motion` is honoured in 2 places (the title backdrop pan and the Tips guide illustrations) out of 39 animations and 28 transitions.
- Scrollbars: 8 rules hide them (`scrollbar-width: none`), 1 styles them thin, the rest are the platform default.
- Safe-area insets are read in 5 rules, all in `touch.css` and the phone.
- `style.css` is 1,128 lines with 1,695 raw px values and 575 raw colours against 432 token uses; `ui.css` itself has 168 raw px values.

## Contrast (WCAG 2.2, text on its usual surface)

| Pair | Ratio | AA body text (4.5) |
| --- | --- | --- |
| `--ui-ink` on `--ui-paper` | 13.5 | pass |
| `--ui-navy` on `--ui-paper` | 15.1 | pass |
| `--ui-ink-2` on `--ui-paper` | 5.6 | pass |
| `--ui-ink-2` on `--ui-paper-2` | 4.95 | pass |
| `--ui-ink-3` on `--ui-paper` | 3.0 | **fail** (used for faint text: done checklist rows, offline dots, hints) |
| `--ui-ink-3` on `--ui-paper-2` | 2.7 | **fail** |
| `--ui-gold-ink` on `--ui-paper` | 5.4 | pass |
| `--ui-green` on `--ui-paper` | 3.8 | **fail** for text (fine for fills and meters) |
| `--ui-red` on `--ui-paper` | 5.5 | pass |
| `--ui-gold` on `--ui-paper` | 1.9 | fill only, never text |
| `--ui-navy` on `--ui-gold` | 8.0 | pass (active segments) |
| `--ui-on-shade` on `--ui-shade` over a mid-grey world | about 11 | pass |
| `--ph-ink-2` (#6e6e73) on `--ph-bg` | 4.50 | at the limit |

## Surfaces

| Surface | Code | Styles | Captured | Notes |
| --- | --- | --- | --- | --- |
| HUD corners (minimap, wallet, location, HUD buttons, speedo) | `ui/hud.js`, `ui/cash.js`, `ui/location.js` | `style.css` (`#cash`, `#speedo`, `.hud-*`) | desktop, phone | Each corner positions itself with its own px offsets; there is no shared edge inset or safe-area variable. World labels (`labels.js`) draw under the top-right HUD buttons. |
| Interact prompt, toasts, `#trick` lines | `main.js`, `ui/ui.js` | `.ui-prompt`, `.ui-toast` | desktop | Prompt is a pill; toast a 10 px card; club flashes and trick lines are `.ui-hudtext`. |
| Tips and nudges | `ui/tips.js`, `ui/ui.js` (`dismissable`, `autoclose`) | `.ui-guide`, `[data-timed]`, `.ui-x` | harness | The countdown bar is a pseudo-element on any `[data-timed]` card. `.ui-x` sits at −9 px on the corner of every dismissable card except the tip card (#214). |
| Phone shell and home | `ui/phone/phone.js` | `.ph-*` (140 rules) | desktop, phone | Own palette, own radii (54/42/26/22/16/14 px), own type (30/20/16/15/13 px). The device frame radius (54) minus its 12 px padding is the screen radius (42): the one place the inner-radius rule already holds. |
| Phone apps: Settings, Look, Map, Near me, Friends, Messages, Photos, Study, About, Tips, Call, Coin flip, Profile, Camera | `ui/phone/*.js` | `.ph-*`, `.lk-*`, `.ms-*`, `.pf-*`, `.cl-*`, `#viewfinder`, `tipsguide.css` | desktop (most), phone | Settings reuses `.ui-group`/`.ui-row` re-skinned by 12 `.ph-device` overrides. Its four tabs overflow the phone width (the last tab is clipped). Empty states use three different classes (`.ph-empty`, `.lk-empty`, `.ms-none`). |
| Settings keybinds and the keybind popover (#194) | `ui/controls.js` | `.kb-*` | desktop | `.kb-pop` has its own radius (16), shadow and fallbacks for `--ph-*`. |
| Name field (#191) | `ui/phone/namefield.js` | `.ph-input`, `.ui-input` | phone onboarding | Two input styles: `.ph-input` (56 px, 16 px radius, 2 px border) and `.ui-input` (10 px radius, 1.5 px border). |
| Onboarding | `ui/phone/phone.js` | `.ph-onboard`, `.ph-form`, `.ph-lock` | desktop, phone | |
| Full map and minimap | `ui/map.js` | `#map`, `.map-*`, `.pin-*` | desktop, phone | Map controls reuse the phone palette. |
| Chat | `net/chat.js` | `#chat*`, `.ch-*` | desktop | Dark `.ui-ink` lines. |
| Inventory (I) | `ui/inventory/inventory.js` | `.inv-*` (59 rules) | code only | Own animations (`inv-in`, `inv-up`) and asymmetric radii. |
| Notebook / handbook (J) | `ui/notebook/*` | `.nb-*` (101 rules), `--nb-*` palette | code only | Deliberately skeuomorphic; keep its paper look but take timing and type from tokens. |
| Sewing kit (K) | `ui/sewing/*` | `.sew-*` (52 rules) | code only | Being reworked into Parcels by UBCS-135. |
| Casino rails and tables | `activities/casino/rail.js` | `.tr-*` (39 rules) | code only | Wood/felt skin with its own chip, plaque and timer styles. |
| Fishing UI (charge, reel, catch card, frenzy) | `activities/fishing/*` | `#fish-*`, `.fc-*`, `.fr-*` (96 rules) | code only | Four spring cubic-beziers that differ only slightly. |
| Shops, clubs, venues, trials | `activities/shops`, `kit/clubkit.js` | `ClubUI` panels on `.ui-card`, `.t-*`, `.cc-*`, `.sb-*`, `#club-*` | code only | Closest to the kit already. |
| Touch controls | `ui/touch.js` | `touch.css` | phone | |
| Update banner, credits, FPS / resource view | `core/version.js`, `ui/devpanel.js` | `#update` (`.ui-card`), `#devpanel` | desktop | |

"Code only" surfaces need the player at a location or in a held-item pose that headless runs don't reach (`held.open` waits for the play state). Their numbers are in the counts above.

## Inconsistencies worth fixing first

1. **Close buttons on the corner.** `.ui-x` hangs 9 px outside every dismissable card and draws its own shadow, so it reads as a separate object and collides with whatever is next to the card. Close buttons should sit inside the card's padding box.
2. **Global `button` styles leak.** Every link-style or tile button has to reset four properties. The kit should make the base `button` neutral and put the look on `.ui-btn` variants.
3. **Radii don't follow padding.** Nested surfaces use the same radius as their parent (groups inside panels, chips inside cards), so inner corners look thicker than outer ones. Inner radius = outer radius − padding, with a floor.
4. **Two type ramps.** HUD and panels use 11.5/12.5/14/17/26; the phone uses 10.5/11/12/13/13.5/15/16/20/30. Nine sizes cover both.
5. **No shared motion.** 30 durations and 11 easings, with no token, and reduced motion is honoured in 2 of 67 places.
6. **Faint text fails contrast.** `--ui-ink-3` is 3.0:1 on paper; `--ui-green` text is 3.8:1.
7. **Scrollbars** are the platform default almost everywhere and hidden in 8 places; there is no house style.
8. **Z-index** mixes raw 1 to 6 and 50 with the layer tokens; the bus-stop transition veil is a raw 50 in JS.
9. **Breakpoints** come in 11 flavours; the phone layout and touch layout disagree on where "small" starts (600 vs 640 vs 760 vs 900 px).
10. **Key badges** have 10 styles for one idea.

## Targets

The foundations PR adds `src/ui/kit/tokens.css` with these scales; later PRs move surfaces onto them and delete the one-off rules. The UI rules in `docs/ARCHITECTURE.md` and a lint (`node tools/ui-check.mjs`) keep new CSS on the tokens.

- Spacing: 2, 4, 8, 12, 16, 24, 32, 48 px.
- Type: 10, 11.5, 12.5, 14, 15.5, 17, 20, 26, 32 px; line heights 1, 1.2, 1.35, 1.5; weights 500, 600, 700, 800.
- Radii: 4, 6, 10, 14, 20 px, pill; nested surfaces use `--ui-r-inner`.
- Borders: 1, 1.5, 2 and 3 px (key caps).
- Elevation: flat, raised (cards, chips), floating (panels, popovers), modal (phone, dialogs), plus the gold focus ring.
- Scrims: 3 strengths plus 2 blurs.
- Z layers: world, HUD, HUD overlay, panel, overlay, toast, top, debug.
- Motion: 80, 150, 220, 350, 500 ms; out, in, in-out and a spring; all collapse under reduced motion.
- Breakpoints: phone ≤ 600 px wide, compact ≤ 900 px wide, short ≤ 500 px tall.
- Touch targets: 44 px on touch, 32 px with a mouse.

