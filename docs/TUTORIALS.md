# Tips and tutorials

A new player learns a mechanic in one of three places. Use the lightest one that works.

| Kind | Where | Shows | Lifetime |
| --- | --- | --- | --- |
| Nudge | `nudges` in `ui/tips.js`, raised with `tips.show(id, frame?)` by the activity (frame: the open device or panel it is about, which the tip keeps clear of) | One line the first time the player meets a mechanic that the control alone doesn't explain (first cast, reel tension, planting, wall-run, inventory locks, Liar's Dice bidding) | Once per browser |
| Passive tip | `PASSIVE` in `ui/tipdata.js`, run by `tips.watch` | A short toast when its `when` conditions hold (seconds played, an unused key, an item held, a live fact such as `carNear`); `skip` retires it once the player already did the thing | Once per browser, at most one at a time, `paced` ones at least 120 s apart |
| Tips guidebook | `ui/phone/tipsguide.js` (the phone's Tips app, `F2` by default) | Illustrated articles for everything else | Always available |

The cinematic mode nudge (`ui/cinematic.js`, when in `ui/cinetrigger.js`) is a one-off of its own: once in total, after 15 s airborne, 10 s driving or the second cast of a fishing session, and never once the player has hidden the UI. On desktop it names the hide UI key; on touch it is a pill that turns the mode on.

A nudge or passive tip names keys through `bindings`, so it shows the player's own binding, and returns `null` when the action is unbound or on touch where the copy has no touch equivalent. A nudge links to its guidebook topic.

## Rules

- **Prompts aren't tips.** An interaction prompt, a key label, a tension gauge, a race countdown, the notebook's unread dot and a failed-action toast reflect the current state every time. The name and look flow and the Settings control list are separate from Tips too.
- **Seen on show.** A nudge is saved as seen (`ubcsim.tips`) when it appears, not when it's dismissed, so reloading or meeting the mechanic again never replays it. It closes when its 8 s countdown (`READ_MS`) runs out, on dismiss, when the player opens the guidebook, or when the owner calls `hide` on leaving the activity. Nothing queues behind it. Settings → Reset tips is the only way to rearm one; reading a guidebook topic doesn't.
- **Inline labels for repeated aiming.** Fun mode's web-sling target keeps an inline key label until the player has attached `SLING_LESSONS` (3) times (`ubcsim.slingUses`). Looking at a target, switching targets or missing doesn't count.
- **Short-lived feedback.** A perfect cast from shore on a specialty rod toasts "Perfect cast · no Commons" for the first `NO_COMMON_TOASTS` (3) such casts (`ubcsim.noCommons`, `commonsToast` in `activities/fishing/offshore.js`), then only the ring and tones remain. From a boat or the deep sea it never toasts.
- **Startup budget.** The guidebook and its stylesheet are imported behind the loader (`warming` in `main.js`), and the Closet app builds itself, draws its avatar thumbnails and decodes a new player's first closet page there too (`warm()` in `ui/phone/look.js`; the page is its own small baked sheet, `data/thumbs/look-first/`). The Decor app's two thumbnail sheets (`data/thumbs/decor*`, about 50 KB) are decoded there as well (`warm()` in `ui/phone/decor.js`). Later closet pages and an owner's own pieces load their theme sheets on demand. Illustrations are inline SVG: no second renderer, image downloads or running preview loops.

