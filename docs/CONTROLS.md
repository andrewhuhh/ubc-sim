# Controls

Every key below is a default. Settings → Controls lists each action with two key slots: click a slot and press a key to bind it (Esc cancels, Backspace clears), and a key already used elsewhere offers to swap. Bindings are saved in the browser (localStorage `ubcsim.keys`, versioned) and prompts show whatever is bound. Mouse buttons, the wheel and Esc are fixed, and Ctrl and Cmd can't be bound because browser shortcuts like Ctrl+W would close the tab.

| Action | Key |
| --- | --- |
| Move | W A S D |
| Sprint | Shift |
| Jump / climb | Space; run straight at a wall to climb it, Space again to wall jump; you pull yourself up onto ledges within 2 m automatically |
| Crouch / slide | C (hold to crouch at walking pace; press it while sprinting to slide) |
| Emotes | Ctrl (tap to wave, hold for the emote wheel) |
| Flip or roll | V or Alt |
| Web sling (fun mode) | Hold X or the right mouse button |
| Unstuck | Settings → World → Unstuck (no key by default; bind one in Settings → Controls) |
| Get on / off bike | E |
| Drive a parked car or bus / get out | E (at the driver door, left side); W/S throttle, brake and reverse, A/D steer, Space handbrake, H horn |
| Enter / leave a building, take the elevator | E (at a door or inside the elevator) |
| Harvest a fungi cluster | E (near fungi) |
| Open the seed picker / plant | V on open grass or dirt |
| Browse seeds / tend / harvest | E at a seed station or plant |
| Call bike | B |
| Next view (close, wide, drone, first person; first person only indoors) / swap shoulder | F / unbound (assign a key in Settings → Controls) |
| Map / minimap north-up | M / Y |
| Talk to a student, visitor or activity host | E (face the person) |
| Wave | G |
| Chat | T or Enter (Enter sends, Esc cancels) |
| Voice chat with players nearby | Hold Q (or toggle, set in Settings → Display → Audio) |
| Paintball mode | P |
| Fire / reload (in paintball mode) | Left mouse / R |
| Aim down sights (in paintball mode) | Right mouse or Z (hold or toggle, set in Settings) |
| Pick a marker | 1 to 4 or mouse wheel (1 to 4 also start paintball mode) |
| Take out / put away the fishing rod | R (at a fishing spot; Esc also puts it away; R only reloads while a gun is out) |
| Cast / hook / reel | Hold left mouse or Space (while fishing) |
| Pick produce / pack your basket or see what is in season | E (in UBC Farm fields / at the farm market stand) |
| Inventory, catches and fish dex | I or K (or click the meal plan readout) |
| Sell to a shopkeeper | E (at a shopkeeper's stall) |
| Settings panel (including field of view) | Esc or the gear button (the first Esc closes a result card if one is showing) |
| Show FPS, render scale and refresh rate | Backtick |
| Player list | Tab (hold) |
| Hide the UI for screenshots | F1 |
| Player name and reroll, multiplayer and chat on/off, invite link | Esc, then the Online tab |

## Phones and tablets

On a touch screen (a coarse pointer with touch points; add `?touch=1` or `?touch=0` to the URL to force it) the game shows touch controls from `src/ui/touch.js` and `touch.css`, and desktop is unchanged:

- Put your left thumb anywhere on the left half for a joystick; push past the ring to sprint. Drag on the right half to look (Settings → Controls has a look speed slider).
- The arrow button jumps (or casts and reels while fishing), the spin button above it rolls and flips, the down-arrow button crouches while held (and slides if you press it while sprinting), and in fun mode a web button beside it swings while held. The column under the gear has next view, call bike, paintball, chat and the fish book, and tapping the minimap opens the map as a side panel (a bottom sheet in portrait), where you pinch to zoom, drag to pan and tap to set or remove a waypoint while the stick keeps working.
- Buttons for the current prompt (Ride bike, Enter a building, Elevator, Say hi, Fish, pick produce, the farm market and shopkeepers) appear at the bottom centre. Tap the meal plan readout under the location to open the inventory.
- In paintball mode: fire (hold it and drag to aim while firing), aim (toggles), reload and a button that switches markers.
- The HUD moves out of the bottom corners, settings open as a bottom sheet on narrow screens, and the page never scrolls or zooms.

Touch devices use a lighter preset from `src/core/quality.js`: pixel ratio capped at 1.5 (lower on big tablets), no MSAA, a 1024 shadow map, shadows and the painted look off by default (both can be turned back on in Settings), sparser grass, at most 40 active students, a shorter 3D tree and lamp range and a coarser terrain mesh. Show FPS also reports draw calls and triangles. If the browser drops the WebGL context (iOS does this under memory pressure), the game offers a reload that puts you back where you were.

