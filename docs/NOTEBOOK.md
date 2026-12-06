# Notebook

The notebook (`ui/notebook/`, J by default, bound as "Student handbook") is the player's record of what they've done. It is a held object (`player/held.js`) with four sections from `SECTIONS` in `notebookdata.js`: Things to do, Feats, Specimens and Photos.

It owns almost no data. Each activity keeps its own bests under its own key, and `snapshot()` reads them, along with `core/stats.js` counters and the fish and fungi logs, into one object `S` that every page is computed from. The notebook saves only what nobody else tracks, under `ubcsim.handbook` (version 2, in the `notebook` save section in `net/protocol.js`):

```json
{ "v": 2,
  "found":  { "fishing": 1733030400000 },
  "stamps": { "fish1": 1733030400000 },
  "dex":    { "fish:chinook": 1733030400000 },
  "unread": ["fish1"] }
```

`found` dates each activity the player has done, `stamps` each stamp earned, `dex` each fish and fungus first logged, and `unread` lights the cue dot until the notebook is next opened, which turns to the first new page. A version 1 save (the old Handbook's `seen` and `moves`) is migrated on load.

## Adding an activity page

Add an entry to `ACTIVITIES` in `notebookdata.js`:

| Field | Meaning |
| --- | --- |
| `id`, `name`, `sketch` | Page id, title and the sketch from `sketches.js` |
| `at`, `r` | Map position and radius (default 30 m); walking within it marks the page found |
| `where`, `rumour` | Where it is, and the hint shown on the `???` entry before it's found |
| `did(S)` | Whether the player has done it |
| `bests(S)` | `[label, value]` rows; falsy rows are skipped |
| `stamps` | `{ id, label, got(S) }` milestones |
| `shown(S)`, `interiors`, `downtown`, `ballfight` | Hide the page until a condition holds or while its feature flag is off |

`evaluate()` runs the checks, dates anything new and marks it unread. If the activity saves a new key the notebook reads, add the key to the `notebook` section in `protocol.js` so it syncs with the account.
