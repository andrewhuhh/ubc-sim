# Controls

Defaults from `ALL_ACTIONS` in `src/core/bindings.js`. Every keyboard action can be rebound in Settings → Controls (two slots each; Esc cancels, Backspace clears, a key in use offers to swap). Bindings save to `ubcsim.keys` and every prompt shows the current key. The mouse buttons, the wheel and Esc are fixed, and Meta (Cmd) can't be bound.

## Anywhere

| Action | Key |
| --- | --- |
| Use: doors, bike, cars, seats, hosts, shops | E (where the prompt shows a second label, hold E for it) |
| Chat | T or Enter (Enter sends, Esc cancels) |
| Phone (Esc opens its settings) | N |
| Map / minimap north-up | M / Y |
| Chat command (opens chat with / typed) | / |
| Tips guidebook | F2 |
| Nearby (players around you) | Tab |
| Phone camera | O |
| Voice chat with players within 40 m | Hold Q (toggle in Settings) |
| Quick cursor | Hold Alt, or tap to keep it |
| Hide UI / show FPS | F1 / Backtick |

## In the world

| Action | Key |
| --- | --- |
| Move / sprint | WASD or arrows / Shift |
| Jump / climb | Space. Run at a wall to climb it, Space again to wall-jump |
| Crouch, slide when sprinting | C |
| Emotes | Ctrl (tap for the first emote, hold for the wheel) |
| Wave | G |
| Flip or roll | Unbound |
| Fun mode on/off | Z |
| Web sling (fun mode) | Hold X or right mouse |
| Call bike | B |
| Go home with your residence key (stand still) | Home or 0 |
| Ride along / switch seat | U |
| Flashlight (on foot or on the bike) / horn (driving) | R |
| Close popups | H |
| Next view / swap shoulder | F / unbound |
| Inventory / Parcels / Student handbook | I / K / J |
| Plant seeds | V |
| Hold last item / put it away | L |
| Vehicle or bike lights on/off (automatic after dark until you switch them; driver's seat or the bike) | L |
| Choice 1–3 (counter shift orders at Blue Chip and DaBao) | 1–3 |
| Unstuck | Unbound; also Settings → World |

Driving: W/S throttle, brake and reverse, A/D steer, Space handbrake. On a Lyme scooter Space hops, Shift sprints and left mouse kicks (Kick a Lyme scooter, unbound by default); riding into a tall wall fast with W held rides up it, Space leaps off, and in fun mode X or right mouse swings the scooter on the web.

## Activities

| Context | Keys |
| --- | --- |
| Fishing | R takes out or puts away the rod (hold to swap rods); hold left mouse to cast, hook and reel |
| Ball sports | Left mouse kicks or shoots (hold for more power) |
| Race lobby / race | H ready up / hold Backspace to quit |
| Casino table | 1–8 chips, Space deal/spin/sit/check/call/bid, C clear, R rebet, H hit, V stand, B double, X split, F fold, G bet or raise, U all-in, L call liar |
| Studying | N clock |
| Phone camera | Enter photo, = / - zoom, Z / X roll, R next pose, F back to start (drone) |

## Phones and tablets

A coarse pointer with touch points gets touch controls (`src/ui/touch.js`, `touch.css`); `?touch=1` or `?touch=0` forces it either way. The left half is a joystick (push past the ring to sprint) and dragging the right half looks around. Tap the smile button to open the emote wheel, then tap an emote to play it or the centre to cancel. Other buttons cover jump, crouch, the web sling, view, bike, vehicle lights (while driving or riding), chat, inventory and handbook, and the current prompt shows as a button at the bottom centre. Touch defaults to the Medium graphics preset (`FALLBACK` in `src/core/quality.js`).
