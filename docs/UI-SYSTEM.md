# UI system: Varsity

The game UI's primitives and the rules for using them. Every value named here is a token in `src/ui/kit/tokens.css`; the kit components are in `ui.css` and `src/ui/kit/kit.css`, and `ui-kit.html` renders them. If you need something that isn't here, add a token and a line to this file in the same PR.

Varsity: night-navy surfaces with a light hairline edge, UBC gold for actions and state, and condensed display type. It should read like a scoreboard, not a web page.

## Spacing

4 px base. Use only these steps.

| Token | px | Name |
| --- | --- | --- |
| `--ui-s0` | 2 | nudge: only between a title and its own subtitle, or for a key cap's optical offset |
| `--ui-s1` | 4 | xs |
| `--ui-s2` | 8 | sm |
| `--ui-s3` | 12 | md |
| `--ui-s4` | 16 | lg |
| `--ui-s5` | 24 | xl |
| `--ui-s6` | 32 | 2xl |
| `--ui-s7` | 48 | 3xl |

Spacing has three jobs, and each has role tokens. Use a role token when one fits; fall back to a step only for layout offsets.

| Role | Token | px | Used for |
| --- | --- | --- | --- |
| Inset | `--ui-inset-xs` | 4 | key caps, badges, pills (top and bottom) |
| | `--ui-inset-sm` | 8 | pills and chips (sides), compact rows, toasts (top and bottom) |
| | `--ui-inset` | 12 | cards, list rows, toasts (sides), HUD widgets |
| | `--ui-inset-lg` | 16 | panels, phone app screens |
| | `--ui-inset-xl` | 24 | dialogs |
| Gap | `--ui-gap-xs` | 4 | an icon and its label, a stacked label and value |
| | `--ui-gap-sm` | 8 | controls in a row, buttons in a group, the HUD stack |
| | `--ui-gap` | 12 | tiles in a grid, rows in a list without dividers |
| | `--ui-gap-lg` | 16 | columns |
| Section | `--ui-section` | 24 | between groups in a panel |
| | `--ui-section-lg` | 32 | between screen-level blocks |

Rules:
1. A surface's inset is at least as large as the largest gap inside it.
2. The left and right inset equals the top and bottom inset or is one step larger, never smaller.
3. Only 0 and 1 px (hairlines) may be written raw.

## Type

Two families, both OFL and self-hosted from `vendor/fonts/` (latin and latin-ext subsets, woff2), declared in `tokens.css`:
- **Barlow Condensed** (`--ui-font-display`) at 600, 700 and 800: titles, labels, buttons, tabs and numbers.
- **Barlow** (`--ui-font`) at 500, 600 and 700: body text, row labels, hints, messages, and anything a player reads as a sentence.

Scale: `--ui-t-2xs` 11, `-xs` 12, `-sm` 13, `-md` 14, `-ml` 16, `-lg` 18, `-h` 22, `-xl` 28, `-3xl` 36.

| Role | Family | Weight | Size | Line | Tracking | Case |
| --- | --- | --- | --- | --- | --- | --- |
| Display (hero numbers, big money) | Condensed | 800 | 3xl | 1 | 0 | as written |
| Title (panel, dialog, app) | Condensed | 700 | xl on dialogs, h on panels and phone sheets | 1.2 | 0.01em | as written |
| Heading (section in a panel) | Condensed | 700 | sm | 1.2 | 0.08em | UPPER |
| Label (kicker, tab, pill, `.ui-btn`) | Condensed | 700 | sm to ml | 1 | 0.06em at sm, 0.04em at ml | UPPER |
| Prompt (HUD action prompts, cues) | Condensed | 700 | lg (ml in the world) | 1 | 0.01em | as written |
| Body | Barlow | 500 | md (ml on touch) | 1.4 | 0 | as written |
| Body strong (row titles, item names) | Barlow | 600 | md | 1.2 | 0 | as written |
| Small (hints, meta) | Barlow | 500 | xs | 1.35 | 0 | as written |
| Numeric (money, counts, timers) | Condensed | 700 | any | 1 | 0.01em | tabular-nums |

Rules:
1. Uppercase only words the UI itself supplies: labels, buttons, tabs, kickers and headings. Never uppercase names that come from data: places, people, items, crops or player text. hən̓q̓əmin̓əm̓ names are lowercase by design and stay as written.
2. Uppercase text is 16 px or smaller and always tracked.
3. Nothing is smaller than 11 px, and 11 px is only for key-cap glyphs and badges. Body text is at least 13 px.
4. Text over the world (location, labels, speed) uses `--ui-hud-ink` with `--ui-hud-shadow`, never a surface colour.

## Radii

Pick a radius by the component's height.

| Token | px | Use |
| --- | --- | --- |
| `--ui-r-xs` | 2 | under 20 px tall: key caps, badges, tags, meter tracks |
| `--ui-r-sm` | 4 | 20–40 px tall: buttons, inputs, pills, chips, tabs, close buttons, HUD buttons |
| `--ui-r` | 6 | 40–80 px tall: list rows, tiles, cards inside a panel, prompts, groups |
| `--ui-r-lg` | 8 | panels, HUD cards, toasts, popovers |
| `--ui-r-xl` | 12 | dialogs, sheets, phone app icons, phone widgets |
| `--ui-r-pill` | full | only round things: status dots, switch knobs, the touch minimap |

Nested corners stay concentric: a container sets `--ui-r-outer` and `--ui-pad`, and children inside its padding use `--ui-r-inner`.

## Surfaces and elevation

| Level | Token | Value | Used for |
| --- | --- | --- | --- |
| World | none | | text and marks drawn on the 3D scene; tips and tutorial hints (`.ui-nudge` in `#tip-stack`, a layer above every panel: bottom-right above the speedo and race counter, the centre lane on touch, clear of the frame a tip is about) as bare text over a soft dark glow (`--ui-nudge-glow`) |
| HUD | `--ui-surface-hud` | navy at 84% with a 12 px blur (`--ui-blur`) | prompts, toasts, HUD cards and buttons |
| Panel | `--ui-surface` | navy at 94% with a 16 px blur (`--ui-blur-lg`) | panels, dialogs, sheets, the phone screen |
| Sunken | `--ui-sunken` | darker navy | inputs, key caps, tracks, preview wells |
| Raised | `--ui-raised` | lighter navy | buttons, tiles and rows you can act on |
| Tint | `--ui-tint` | white at 5% | a quiet card on a surface: groups, tiles, phone cards |
| Deep | `--ui-deep` | darkest navy | a full-screen backdrop: the phone screen |
| Print | `.ui-print` | light paper | in-world printed material only: the notebook, the inventory book, the bus-stop board, the tips guidebook |

Every surface has a 1 px edge (`--ui-line`) and a 1 px inner top highlight (`--ui-lip`). Shadows go by level: `--ui-shadow-sm` for HUD, `--ui-shadow` for panels, and `--ui-shadow-lg` for dialogs and the phone. Shadows are soft and dark; there are no hard offset drops.

`.ui-print` is a scope, not a colour: it resets the surface and text tokens to light paper and navy ink for everything inside it, so components there keep working unchanged. Don't use it for new screens.

Scrims: `--ui-scrim-1` behind a sheet that leaves the world playable, `--ui-scrim-2` behind a dialog, and `--ui-scrim-3` behind full-screen overlays.

**Night.** When the sky's daylight drops below 0.35, the game sets `.ui-night` on `<html>`, and it clears again above 0.45. Night makes `--ui-surface-hud` a lighter navy, brightens `--ui-line` and adds `--ui-halo`, a faint cool rim, so HUD surfaces stand out against a dark sky while keeping the same look. Components never test for night themselves; they just read the tokens.

### Gold

Gold (`--ui-gold` for fills, `--ui-gold-ink` for text on dark, `--ui-gold-hi` over the world) means "act here" or "this is on". It is allowed only for:
- the one primary action on a surface (a gold button with navy text);
- the selected or on state: the active tab, a switch that's on, a selected tile's outline, a slider's fill and thumb. A switch that's on keeps a muted navy thumb (`--ui-on-gold`, the navy the off track reads as) on its gold track, 8.0:1;
- the accent edge: a 1 px gold ring (`--ui-accent-edge`) on prompts, toasts and dialogs. A single gold edge (`--ui-accent-top`, 2 px on top) is only for square-cornered bars;
- key caps (gold edge and glyph);
- a prize in a toast (an unlocked item's name, `--ui-intent-prize`);
- money and currency amounts, and progress fills;
- section headings in a panel (gold-ink text).

Gold is never used for body text, for more than one gold fill per surface, for container borders (other than the accent edge), for decorative icons, for warnings or errors (use `--ui-red`), or as a background behind long text.

### Intent colours

Toasts colour only the part of the message that carries meaning, and the rest of the sentence stays neutral. Build the message as parts: `toast([signed(1800), ' meal plan'])`, `toast(['Outfit unlocked: ', hl(name, 'prize')])` (`hl()` and `signed()` from `economy/format.js`; `signed()` emits +$18.00 or -$49.00 with its intent). Colour only is the default. A third `intent` argument adds a small leading icon; spec C-26 in `ui-kit.html` shows both.

| Token | Means | Contrast on the toast, day / night |
|---|---|---|
| `--ui-intent-pos` | money in, a gain | 6.0 / 7.4 |
| `--ui-intent-neg` | money out, a loss | 4.8 / 5.9 |
| `--ui-intent-warn` | a blocker, such as Backpack full | 6.1 / 7.5 |
| `--ui-intent-info` | a neutral fact worth spotting, such as a time | 6.0 / 7.4 |
| `--ui-intent-prize` | an unlock or achievement name | 7.9 / 9.7 |

Each has a `.ui-print` value for paper. Spans are bold, so colour is never the only cue.

### Game terms

Copy that names a grade, a rarity tier or a named mechanic marks it, so a word the player meets in the HUD reads the same everywhere: tips, the Tips guidebook and toasts. The words are a registry (`src/ui/kit/termdata.js`: `TERM_TIERS`, `TERM_GRADES`, `TERM_STAGES`, `TERM_MECHANICS`), and `markTerms(root)` (`src/ui/kit/terms.js`) wraps them as `.ui-term` from text nodes once the copy is in the DOM. A term is bold, never underlined (underline means a link) and never colour alone:

| Kind | `data-term` | Colour |
|---|---|---|
| Tier (Common to Fabled, plural too) | `tier`, with `data-tier` 0 to 5 | `--ui-tier-0` to `--ui-tier-5` |
| Grade (Nice, Great, Excellent) | `grade` | `--ui-term-grade`, the catch card's `--ui-gold-hi` |
| Mechanic (streak, hot hand, perfect cast, snag, tension, Fabled stage names) | `mech` | the surrounding ink, bold only |

The tier colours are text tints: lighter than the catch card's fill colours (`TIER_COLORS`, which stay for fills and glows) so they pass over a bright sky, and `.ui-print` swaps them for an ink set that passes on paper (each at least 4.5:1, which `tools/terms-check.mjs` measures). Over the world `.ui-nudge .ui-term` carries the dense HUD shadow. Bold is shared with controls in the guidebook (`the rod button`), and a grade and the Legendary tier are both gold; the word tells them apart.

## Icons, hit targets and insets

| Token | px | Use |
| --- | --- | --- |
| `--ui-icon-sm` | 16 | inline with text, in pills and rows |
| `--ui-icon` | 20 | in buttons and tabs |
| `--ui-icon-lg` | 24 | HUD buttons, phone bars |
| `--ui-icon-xl` | 32 | leading icons in list rows |
| `--ui-icon-2xl` | 48 | phone app tiles, empty states |

Icons come from one set, `src/ui/kit/icons.js` (Lucide, ISC), drawn on a 24 px grid at a 1.75 stroke (`--ui-icon-stroke`) and scaled, never stretched. Use `icon(name, cls)` in JS or `<i data-icon="name">` with `mountIcons(root)` in static HTML; `.sm`, `.lg`, `.xl` and `.xxl` pick the sizes above. Settings is a gear.

Hit targets: `--ui-hit` is 32 px with a mouse and 44 px on touch, and nothing tappable is smaller. HUD buttons are `--ui-hud-btn` (40 px, 44 px on touch).

Safe area: HUD corners sit at `--ui-edge` (16 px, 12 px on phones) plus `--ui-safe-t/r/b/l`.

## Two-press actions

An armed button says **Click to confirm** on every device. `ui/kit/arm.js` owns `button[data-arm]` page-wide. Use `armAttr` or `armButton` with a readable description, never a local action key or a second click guard. The kit shows the description next to the button and links it with `aria-describedby`. Give each target and variant distinct data attributes: only the same action in the same view should survive a redraw. Held Enter is not a second press.

- Kit: Marketplace Buy and Delist, Shop pieces, outfits and boxes (one or ten), invite link reset, staff kick, short mutes/timeouts and role changes. Night Tide Learn and Reset already display the cost or refund inline, so the kit does not repeat the confirmation in a popover.
- Inventory's direct Sell buttons arm on keyboard use only. An ordinary click or tap stays single-press; a click on an already armed sale goes through the same guard as a second key. `node tools/inventory-keys-test.mjs` exercises these paths with in-memory action spies.
- Local state, same `ui/kit/confirm.js` wording: Bank Send (editing cancels), inventory Drop one, photo and poster draft deletion, poster Take down, Nearby Ask to leave and touch cancellation of outgoing friend requests. Mouse cancellation of a friend request is still one click.
- Separate review steps (including bulk Sell, Sign out and staff reason sheets), single actions, gameplay holds and notification key hints are not armed buttons.

## Motion

| Role | Duration | Easing |
| --- | --- | --- |
| Press | `--ui-dur-1` 70 ms | `--ui-ease-out` |
| Hover, toggle, focus | `--ui-dur-2` 120 ms | `--ui-ease-out` |
| Small enter (prompt, toast, popover, pill) | `--ui-dur-3` 180 ms | `--ui-ease-out` |
| Panel, sheet or dialog enter | `--ui-dur-4` 260 ms | `--ui-ease-out` |
| Screen change, phone raise, large move | `--ui-dur-5` 400 ms | `--ui-ease-in-out` |
| Reward pop (catch, unlock, money gain) | `--ui-dur-4` | `--ui-ease-spring` |
| Exit (any) | 75% of its enter | `--ui-ease-in` |

Rules: an element entering fades in and moves at most 8 px (or scales up from 0.96). Navigation never bounces; the spring is only for rewards. All durations drop to 0 under reduced motion, so nothing needs its own media query. Countdown bars that show real time keep their own duration.

`ui/kit/press.js` adds `--ui-press-scale` to enabled buttons on pointer down, without taking capture or handling clicks. The owner keeps its own transforms, pointer capture and hold timing. Test with `node tools/buttonpress-test.mjs` and `node tools/marketbuy-test.mjs --browser chromium` (isolated fixtures).

## Components

**Panel** (`.ui-panel`): `--ui-surface`, `--ui-r-lg`, inset `--ui-inset-lg`. The header row (`.ui-panel-head`) is at least 48 px with the title (Title role) on the left; the close button sits over the panel's top-right corner (see Hard rules). Body sections are `--ui-section` apart, and each starts with a Heading. Footer actions are right-aligned and `--ui-gap-sm` apart, with at most one primary.

**Card** (`.ui-card`): `--ui-surface-hud`, `--ui-r-lg`, inset `--ui-inset`, edge line, `--ui-shadow-sm`. It has no accent edge unless it carries an action.

**List row** (`.ui-row`, `.ui-item`): minimum height `--ui-hit`, left and right inset `--ui-inset`, gap `--ui-gap`. The leading icon is `--ui-icon-xl` with `--ui-r` corners; the title uses Body strong, the meta line uses Small in `--ui-text-2`, and a control or value trails. Rows in a group are divided by a 1 px `--ui-line-soft` line.

**Button** (`.ui-btn`): 32 px tall (`.sm` 28, `.lg` 44), left and right inset `--ui-inset` (`--ui-inset-lg` for `.lg`), `--ui-r-sm`, Label type. The default is `--ui-raised` with an edge line and lip. Primary is a gold fill with navy text and no edge. Ghost has no fill and no edge. An icon-only button is square at its height. A bare `<button>` without `.ui-btn` gets the same shape in Body strong and keeps its case, because bare buttons often carry names from data (items, people, places).

**Pill** (`.ui-chip`, `.ui-badge`): 24 px tall (`.sm` 20), left and right inset `--ui-inset-sm`, `--ui-r-sm`, Label type at xs. Counts use the Numeric role. Status dots are 8 px circles. A badge inside a line of text (a chat name's Lv chip and staff badge) is `.ui-badge.inline`: `--ui-chip-line` minus an `--ui-s0` above and below, aligned to the line top at 2xs, so it fits the line box and a line with chips keeps a plain line's padding and baseline.

**Strip** (`.ui-strip`, `ui/kit/strip.js`): a row of tabs or chips that may not fit scrolls sideways with no scrollbar: a mouse wheel, a drag, a trackpad or a swipe moves it, a `--ui-strip-fade` fade marks each side with more, and the selected `.on` scrolls clear of the fades when it is picked or the row comes into view.

**Toast** (`.ui-toast`): `--ui-surface-hud`, `--ui-r-lg`, inset `--ui-inset-sm` (top and bottom) and `--ui-inset` (sides), accent edge, Body strong, at most 420 px wide. It uses the small enter and exits when its timer runs out.

**Prompt** (`.ui-prompt`): `--ui-surface-hud`, `--ui-r`, 36 px tall, accent edge. A 24 px key cap comes first, with 6 px of inset before it, then the action in Prompt type, with `--ui-inset` after it. Prompts keep their case because they often name a person, place or item. The world interaction prompt (`#prompt`, from `updatePrompt`) is `.ui-prompt.bare`: no surface, edge or shadow, just the key caps and hud-ink label over `--ui-nudge-glow`, and like every backgroundless surface it never shows a close chip.

**Dialog** (`.ui-scrim > .ui-dialog`, `dialog()` in `src/ui/kit/overlay.js`): `--ui-surface`, `--ui-r-xl`, accent edge, `--ui-shadow-lg`, at most 420 px wide, over `--ui-scrim-2`. Its `--ui-pad` is `--ui-inset-xl`: `.ui-dialog-head` takes it on top and the sides with `--ui-s2` below, holding the title (Title role) with the close button over the top-right corner; `.ui-dialog-body` takes it on the sides; `.ui-dialog-foot` right-aligns its actions.

## Hard rules

1. **A single-edge accent means square corners.** An accent line on one side only (a coloured `border-left`, `border-top` or any other side, `--ui-accent-top`, a one-sided inset shadow, or a thin `::before`/`::after` bar on an edge) goes on an element with `border-radius: 0`, at least on that side's corners and preferably on all of them. A rounded element gets the full ring (`--ui-accent-edge`) instead. Hairline dividers and white lips are not accents.
2. **Close buttons sit on the top-right corner.** Every card, panel, popover, dialog, tip and toast puts its close button in the same place: a small gold chip (`--ui-x-chip`, 22 px, `--ui-r-sm` corners, `--ui-gold` fill, `--ui-shadow-sm`) holding a 14 px navy glyph (`--ui-x-glyph`, `--ui-on-gold`). Its centre sits `--ui-x-in` (6 px) inside the container's top-right corner, so it straddles the edge with most of the chip over the container. On desktop the glyph is the live `dismiss` key label (H by default; the tooltip reads "Close (H)") on popups that key closes, and `icon('x')` elsewhere, on touch, while dismiss is unbound and whenever the key would not close it (a held phone or notebook, the bus board, a pause, or a mode such as studying or placing a poster that suspends dismiss); `dismissable()` picks it and swaps it when the binding or that state changes (`syncClose`). The chip is centred in an invisible `--ui-x-size` hit area (`--ui-hit`: 32 px with a mouse, 44 px on touch), placed by `--ui-x-off`. The container reserves no padding for it. Hover lightens the chip to `--ui-gold-hi`, and keyboard focus adds a navy and gold ring. It is the same on every surface, the bus board's blue header and paper included. Auto-dismissing tips, toasts and cards (`[data-timed]`, `autoclose()`) show their countdown outside the box: a `--ui-meter-h` (3 px) gold bar, the box's full width, `--ui-meter-gap` (4 px) below its bottom edge. It is absolutely positioned, so it never changes layout, and anything stacked under a timed box keeps at least `--ui-gap-sm` (8 px) of space so the bar never touches it. A surface with no background (a bare tip, `.ui-nudge`) never shows a close chip: the dismiss key and a click or tap still put it away. The one exception is the find card (`.find-card`, a catch, lost catch or mushroom over the hotbar): on desktop its key chip sits inline after the price, so the result says how to clear it; on touch, or with dismiss unbound, it has none. Its bar is right-aligned under the text at two thirds of its width. Stacked nudges keep `--ui-nudge-gap` below each one but the last, so a bar sits well clear (28 px) of the next tip's text.
3. **Icon-only buttons are square.** Width equals height at every size (`.ui-btn.icon`, `.ui-x`, HUD buttons). Only a button with a text label grows wider.
4. **No system glyphs or emoji.** Every symbol is an SVG from the icon set, including arrows, ticks, stars, close marks, dice, suits and phone app icons. Canvas art draws the same paths with `Path2D`. Prose punctuation (·, ©, an en dash) is fine.
5. **One number format.** Money goes through `money(cents)` in `src/economy/format.js`: `$2,984.00`, `-$5.00`, always with thousands commas. Other counts use `toLocaleString('en-CA')`. The HUD wallet shortens to `$123.4K` and `$1.25M` only from $100,000 up, because it has to fit a corner.
6. **Popover text shares gridlines.** In a popover or tooltip, the label, value and action columns line up across rows: use one grid (`grid-template-columns` on the container with `subgrid` or shared column widths), not per-row flex with its own gaps. Text starts on the container's inset line.
7. **Holders are sized for their largest child.** A shaded holder (pill, chip, row, prompt, input) is as tall as the largest thing it can hold (a 24 px key cap or a `.sm` button) plus `--ui-s1` above and below, and keeps at least `--ui-inset-sm` on each side, even when it currently holds only text.

## Contrast

Every text pair passes WCAG AA (4.5:1) on `--ui-surface` and `--ui-surface-hud` over a white, grey or black scene. Worst cases (on the HUD surface over white): `--ui-text` 10.1, `--ui-text-2` 5.9, `--ui-gold-ink` 6.8, `--ui-green-ink` 5.8, `--ui-blue` 5.9, `--ui-red` 4.7. Navy on gold is 8.0. `--ui-text-3` is only for disabled text and marks.

`--ui-red` and `--ui-blue` are text colours. For a filled background with white text, use `--ui-red-fill` and `--ui-blue-fill`.

Text on a light fill is navy, never white: `--ui-on-gold` on `--ui-gold`, `--ui-gold-hi` and `--ui-gold-ink` (the gold DM bubble), `--ui-on-green` on `--ui-green-ink`.
