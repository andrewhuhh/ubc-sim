# Tutorial audit

The old tip registry contained 39 messages under 38 unique IDs. The horse-betting and time-trial messages both used `race`, so the latter overwrote the former. Outside the registry, the full map had its own waypoint banner (closing the map without placing a waypoint armed it again), and the camera showed a first-shot toast explaining where photos go. Both lessons belong in the guide.

Only four situations now interrupt play. Each asks for a decision that a new player cannot easily infer from the control itself. The rest are available in the phone’s **Tips** app.

| Situation | Show once in play | Read on demand instead |
| --- | --- | --- |
| Phone and menus | — | Phone, notebook, inventory, nearby friends, quick cursor, turning the character preview, drone camera, placing a map waypoint |
| Moving around | The first wall-run | Wall-running, swimming, aerial tumbles, flashlight, stalled vehicles, handling boats, docking rental scooters, discovering bus stops and waiting for the bus |
| Fishing | Charging and releasing the first cast | Fishing from a boat, reeling and line tension, legendary ambushes, catch grades and streaks |
| Farming, shopping and rewards | Taking a packet from a seed cabinet and planting it at the farm | Buying and selling at a stall, study rewards, opening boxes in the sewing kit, selling spare copies |
| Tables and wagers | Bidding or calling in Liar’s Dice | Table controls, horse bet types, challenging a friend and accepting a coin flip |
| Clubs, venues and races | — | Archery, gun club, painting the cairn, hackathon jobs, café orders, dance timing, and readying up for a time trial |
| Paintball | — | Desktop and touch marker controls; standalone paintball is currently disabled, so it should not be advertised as available |

**Boundary.** An interaction prompt answers “what can I do here *now*?” Its key label, a reel’s tension gauge, a race countdown, notebook unread dot, and a failed-action toast still need to reflect the current state every time. They are not tutorial popups. The skippable name/look flow and the control listings in Settings stay separate from Tips.

Fun mode’s yellow web-sling target carries an inline control label until the player has attached three times on this browser. Looking at a target, changing targets or missing does not use up a hint.

**Lifecycle.** Save a remaining nudge as seen when it appears, not when the player acknowledges it. It closes when its eight-second gold countdown ends, or immediately if the player dismisses it, opens the guide or leaves the activity. Nothing queues behind it. Returning to the same mechanic or reloading on this browser does not replay it. Settings → Reset tips is the explicit exception. Looking up a topic never rearms a nudge.

**Startup budget.** Keep the guide’s articles, illustrations and stylesheet off the startup request path. Model examples inside the phone without a second game renderer, image downloads or continuously running preview loops. Build the Look app’s stage and wardrobe thumbnails only when someone actually visits Look, including during setup.

On five fresh desktop Chromium profiles per version, the median time spent registering Look before the name screen went from 24.0 ms to 0.7 ms, with 66 thumbnail requests deferred until first use. The old tip positioner scanned the document 61 times across 60 idle animation frames; the new nudge needed no placement scans. A separate software-rendered full-world boot took about 59 seconds on each version (one run each). These are local component improvements, not a measured reduction in total time to play.
