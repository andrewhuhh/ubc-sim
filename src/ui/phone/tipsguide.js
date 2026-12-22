import { bindings as K } from '../../core/bindings.js';
import { TOUCH } from '../../core/quality.js';
import { BALLFIGHT_OPEN, MASTERY_OPEN, POSTERS_OPEN } from '../../core/flags.js';
import { SKETCH } from '../notebook/sketches.js';
import { ICONS } from './icons.js';
import { icon } from '../kit/icons.js';
import { money } from '../../economy/format.js';
import { FARE, HOTPOT, gradeBonus } from '../../economy/prices.js';
import { formatDuration } from '../../core/realtime.js';
import { shownTips, unlocked } from '../tipshown.js';
import { markTerms } from '../kit/terms.js';

const styles = document.createElement('link');
styles.rel = 'stylesheet';
styles.href = new URL('src/ui/phone/tipsguide.css', document.baseURI).href;
document.head.append(styles);

const potTerms = 'Within ' + HOTPOT.guess[0][0] + '¢ the bowl’s free, and within ' + HOTPOT.guess.at(-1)[0] + '¢ it’s cheaper.';

export const groups = [
  {
    title: 'Campus essentials', sample: 'Phone, backpack & friends', icon: 'map', color: 'sage',
    topics: [
      ['phone', 'Use your phone', 'phone', 'Home screen', 'Map · People · Settings',
        TOUCH ? 'Open the phone from the HUD.' : 'Open your phone with {phone}.',
        TOUCH ? 'Pick an app. Tap outside the phone to put it away.' : 'Pick an app. Press Esc to back out.'],
      ['map', 'Place a waypoint', 'map', 'Map', 'Drop a waypoint',
        TOUCH ? 'Tap the minimap or open Map on the phone.' : 'Open Map on the phone or press {map}.',
        (TOUCH ? 'Tap your destination on the map to drop a waypoint; it snaps to the place nearby. Hold to ping it.' : 'Click your destination on the map to drop a waypoint; it snaps to the place nearby. Right-click to ping it.')],
      ['notebook', 'Read the student handbook', 'book', 'Handbook', 'Activities · Specimens',
        'Open the handbook to see the catches, finds and activities you’ve discovered.',
        TOUCH ? 'Swipe across the pages to turn them.' : 'Use the left and right arrows to turn pages, or a number key to jump to a section.'],
      ['inventory', 'Inspect your backpack', 'pack', 'Backpack', 'Hold · Sell',
        TOUCH ? 'Tap Inventory, then pick an item to see its value and actions.' : 'Open your backpack with {book} and pick an item to see its value and actions.',
        TOUCH ? 'Choose Hold to carry an item. Sell appears when a nearby shopkeeper buys it.' : 'Use {hold} to carry your last item. Sell from the backpack near a shopkeeper who buys it.'],
      ['poster', 'Pin a poster', 'poster', 'Posters app', 'New > Place > Hold',
        'Draw a poster in the Posters app. It stays a draft you can edit until you place it.',
        TOUCH ? 'Tap Place, aim at a wall, a stump or the ground and hold Place to pin it. It fades over a week.' : 'Choose Place, aim at a wall, a stump or the ground and hold the left mouse button to pin it. It fades over a week.'],
      ['decorbox', 'Decorate your room', 'carton', 'Decor box', 'Pick > Place',
        'Use {interact} at the decor box in your room. Your packed pieces come first, then the shop.',
        TOUCH ? 'Tap a piece to hold it, then tap Place. A new piece is paid for when it goes down.' : 'Hold {quickCursor} and click a piece to hold it, then {decorPlace} to put it down. A new piece is paid for when it goes down.'],
      ['decoredit', 'Arrange your room', 'carton', 'Decor box', 'Turn · Nudge · Resize',
        TOUCH ? 'With a piece in hand, the buttons under the tray turn it, nudge it and resize it.' : 'With a piece in hand, {decorTurn} and {decorTurnBack} turn it, {decorUp} {decorLeft} {decorDown} {decorRight} nudge it and {decorSmaller} {decorBigger} resize it.',
        'A piece stands on a shelf or the fridge under it. Aim at a chair that came with the room to put it away, and at its spot to put it back.'],
      ['prints', 'Hang your posters', 'poster', 'Decor box', 'Prints > Poster > Place',
        'Open the prints shelf in the decor box. Each poster of yours that is up on campus can hang as a print, up to four on your walls.',
        'A ticked poster is in your room already: pick it again to take the print down.'],
      ['visithost', 'Have friends over', 'house', 'Friends', 'Invite > Go',
        'In your room, Invite a friend from People › Friends. They get a notice with Go.',
        'Guests can sit and look around. Ask one to leave from People › Nearby.'],
      ['shop', 'Buy and sell at a stall', 'stall', 'Shop counter', 'Parcel > Buy / Tray > Sell',
        'Face the parcel you want and use {interact} to buy it.',
        'Face the tray to sell, or pick a specific item in your backpack.'],
      ['near', 'Find a friend', 'map', 'Nearby', 'Friend > Track',
        'Open People on the phone, then Nearby. Friends appear in green, even beyond sight.',
        'Choose a friend to track in Friends and follow their arrow.'],
      ['party', 'Play as a party', 'phone', 'Party', 'Invite > Join',
        'Open People on the phone, then Party, and invite players near you. Up to four can join.',
        (TOUCH ? 'Tap the pin button to ping a spot for them' : 'Use {ping} to ping a spot for them') + '. Start a chat line with /p to talk only to your party.'],
      ['chatcmds', 'Use chat commands', 'phone', 'Chat', '/msg · /pay · /who',
        (TOUCH ? 'Type / in chat for the list. Tap one' : '{command} opens chat with the list. Tab or a tap') + ' fills it in. /help lists them all.',
        '/pay and /flip open the Bank or the coin flip for you to confirm.'],
      ['pings', 'Ping and mark', 'map', 'Ping wheel', 'Tap · Hold > Pick',
        TOUCH ? 'Tap the pin button to ping where you look. Hold it and drag to pick a kind of ping or a waypoint.' : 'Tap {ping} to ping where you look. Hold it and move the mouse to pick a kind of ping or a waypoint.',
        'Out of a party only you see your pings. Ping a waypoint’s beam to clear it.'],
      ['emotes', 'Emote', 'dance', 'Emote wheel', TOUCH ? 'Tap > Pick' : 'Hold > Pick > Let go',
        TOUCH ? 'Tap the smile button, then tap an emote. Tap the centre to cancel.' : 'Hold {emote} and move the mouse to pick an emote, then let go. Tap {emote} to wave.',
        'Sit lasts until you move. Moving also ends a dance.'],
      ['quickCursor', 'Use the quick cursor', 'cursor', 'Quick cursor', 'Point > Select',
        TOUCH ? 'Tap a HUD control directly; you don’t need a cursor.' : 'Hold {quickCursor} to point at the HUD without looking around.',
        TOUCH ? 'Drag on the right side of the world to look around.' : 'Tap {quickCursor} to leave the cursor free. Click the world to look around again.'],
      ['flashlight', 'Light the path', 'beam', 'On foot', 'Flashlight',
        'Your flashlight points where you look while you’re on foot.',
        TOUCH ? 'With a connected keyboard, use {flashlight} to switch it on or off.' : 'Press {flashlight} to switch it on or off.'],
      ['kick', 'Kick a ball around', 'ball', 'Pickup soccer', 'Tap · Hold',
        'Balls lie on the centre spots at MacInnes Field, South Turf and the Totem Park pitch. Run into one to dribble it.',
        TOUCH ? 'Tap the ball button to kick where you look, and hold it to kick harder. Jump into a high ball to head it.' : 'Use {kick} to kick where you look, and hold it to kick harder. Jump into a high ball to head it.'],
      ['shoot', 'Shoot a basket', 'ball', 'Pickup basketball', 'Hold · Release',
        'Basketballs lie on the free-throw lines at the Nest court and the Totem Park court. Use {interact} to pick one up or put it down. On the court you dribble it.',
        (TOUCH ? 'Look at the hoop and hold the ball button' : 'Look at the hoop and hold {kick}') + '. Let go on the white mark; it sits higher the further out you are. Run into a player with the ball to steal it, or jump at a shot to block it.'],
    ],
  },
  {
    title: 'Getting around', sample: 'Transit, scooters & movement', icon: 'bus', color: 'clay',
    topics: [
      ['views', 'Change your view', 'camera', 'Camera', 'Close · Wide · Drone · First person',
        TOUCH ? 'Tap the eye button to cycle between POVs.' : 'Press {view} to cycle between POVs.',
        'Indoors you always see in first person.'],
      ['funmode', 'Fun movement mode', 'tumble', 'Fun mode', 'Web sling · Double jump',
        TOUCH ? 'Turn on fun mode in Settings.' : 'Press {fun} or use Settings to turn on fun mode.',
        TOUCH ? 'Hold the web button to swing.' : 'Hold {swing} or the right mouse button to swing.'],
      ['busStops', 'Choose a bus stop', 'bus', 'Route board', 'Fare ' + money(FARE.cents) + ' · ' + formatDuration(FARE.pass),
        'Walk past a stop to add it to your route board.',
        'Use {interact} at a stop and pick a destination. One fare covers every ride for ' + formatDuration(FARE.pass) + '. A Compass card pays first.'],
      ['busWait', 'Wait for the bus', 'bus', 'Bus stop', 'Bus on its way',
        'Stay near the stop after choosing your destination.',
        TOUCH ? 'Walk away if you change your mind.' : 'Walk away or press Esc to stop waiting.'],
      ['scooter', 'Ride a Lyme scooter', 'scooter', 'Lyme rack', 'Free · Kick · Dock',
        'Scooters are free and beat the bike on pavement, but slow down on grass and hills.',
        TOUCH ? 'Push the stick past its ring to sprint and tap the kick button for a burst; its ring refills each kick. Get off beside any Lyme rack to dock it.' : 'Hold {sprint} to sprint and use {scootKick} to kick for a burst; the ring by the speedometer refills each kick. Get off beside a Lyme rack to dock it.'],
      ['scooterwall', 'Ride a scooter up a wall', 'wall', 'Wall ride', 'Fast > Wall > Roof',
        TOUCH ? 'Ride fast straight into a tall wall, holding the stick forward, to ride up it.' : 'Ride fast straight into a tall wall, holding {forward}, to ride up it.',
        TOUCH ? 'Steer to carve across it, ride over the top onto the roof, or jump to leap off. In fun mode the web button swings the scooter too.' : 'Steer to carve across it, ride over the top onto the roof, or use {jump} to leap off. In fun mode {swing} swings the scooter too.'],
      ['carmeet', 'Race at a car meet', 'car', 'Coupe class', 'Ready · 0:10',
        'Talk to the marshal at the meet, then take a club coupe or your own. Use {ready} from the driver’s seat.',
        'Once everyone is ready the countdown drops to ten seconds. Marshals with orange flags mark each checkpoint.'],
      ['clubrace', 'Race with a club', 'bike', 'Club meetup', 'Ready · 0:10',
        'Talk to the club at its meetup. Rides need your own bike, runs are on foot. Use {ready} when set.',
        'Club races are first person in Standard mode. Your view and mode come back after.'],
      ['swim', 'Swim to shore', 'swim', 'Sprint stroke', 'Faster',
        TOUCH ? 'Push the stick past its ring to swim faster.' : 'Hold {sprint} to swim faster.',
        'Swim into the edge to climb out.'],
      ['wallrun', 'Run along a wall', 'wall', 'Wall run', 'Look > Run > Kick off',
        TOUCH ? 'Jump at a wall side-on and hold the stick forward to run along it.' : 'Jump at a wall side-on and hold {forward} to run along it.',
        'Look up or down to run that way. Use {jump} to kick off with a boost.'],
      ['tumble', 'Steer a tumble', 'tumble', 'In the air', 'Tuck > Spin',
        TOUCH ? 'While tumbling, hold the down arrow to tuck and spin faster.' : 'While tumbling, hold {crouch} to tuck and spin faster.',
        TOUCH ? 'Use the movement stick to steer your spin.' : 'Steer the spin with {forward} {left} {back} {right}.'],
      ['stall', 'Leave a stalled vehicle', 'car', 'Deep water', 'Engine stalled',
        'If the water gets too deep, the engine stalls.',
        'Use {interact} to get out, then swim to shore.'],
    ],
  },
  {
    title: 'On the water', sample: 'Casting, catches & boating', icon: 'fishing', color: 'sea',
    topics: [
      ['cast', 'Make a perfect cast', 'fishing', 'Cast', 'Power',
        'At a fishing spot, take out your rod with {rod}. Hold {cast} to fill the cast meter.',
        'Release at full power for a perfect cast: rarer fish, less junk, and deep-water fish bite. Further out, the fish run rarer and bigger.'],
      ['reel', 'Land a running fish', 'fishing', 'Reel', 'Ease off!',
        'Hold {cast} to lift the catch zone; release to lower it. Keep the fish inside.',
        'When the fish runs, let go so the tension drops before the line snaps.'],
      ['ambush', 'Survive an ambush', 'fishing', 'Ambush', 'Something took your catch!',
        'A bigger predator can snatch the fish you just fought: an Epic takes small fish, a Legendary anything up to Epic.',
        'Land the ambusher to keep it. If the line breaks, both fish are gone.', { lock: ['legend', 'fabled'] }],
      ['fabled', 'Fight a Fabled', 'fishing', 'Fabled', 'Five stages',
        'A Fabled can take a Legendary you just won, or treasure on the Dredge Rod; the Bin Eel takes junk. It fights in five stages: keep it in the bar and do what the line under each call says.',
        'Hooked is a plain fight. Sounding: hold the tension in the band. Then its own move: sweep the way the arrow points against Coils or Ink, or let go when it thrashes. Breach, then a Final pull once it tires. Off the Predator Rig, tension in the red frays the line (half as fast on the Heavy-Line Rod), and a frayed line can give way as a stage ends.', { lock: true }],
      ['surf', 'Throw the Long-Cast Surf Rod', 'fishing', 'Surf Rod', 'Slack',
        'The power bar runs faster and a perfect cast needs a fuller bar. Perfect casts fly furthest, skip junk and land heavier fish.',
        'The tide drags the pyramid sinker along the bottom. Tap {cast} to keep the line tight or it rolls into a snag. Sand snags least.'],
      ['jig', 'Work the Hair-Trigger Jig Rod', 'fishing', 'Jig Rod', 'Depth',
        'Tap {cast} to lift the jig. Fish take it only while it falls through the green, and taps never strike a nibble. When the ! shows, tap to hook: the window is about half as long.',
        'Let it sink into the red and it snags, fastest on rock. Hook within a fifth of a second for a head start.'],
      ['redline', 'Ride the Redline Braid Rod', 'fishing', 'Redline Rod', 'In the red',
        'The catch bar is narrower. Tension rises faster on runs. Between 70% and 95% the bar fills faster and the fish tires.',
        'The lead sinker snags now and then on rock. Hold {cast} in the red band to rip the braid free. No other rod can.'],
      ['predator', 'Hunt with the Predator Rig', 'fishing', 'Predator Rig', 'Ambush',
        'Salt water only, and every cast flies half again as far. A live baitfish swims free on the line and never snags.',
        'Ambushes come far more often, mostly Legendaries, and start with the line tight. Small fish come in smaller.'],
      ['mastery', 'Master the Predator Rig', 'fishing', 'Predator Rig', 'Mastery',
        'Fish you land on the Predator Rig earn rod XP: a rod point at 300 XP and another at 1,200. Every level past the first gives two account points.',
        (TOUCH ? 'Pick the rig in your backpack, tap Mastery' : 'Open your backpack with {book}, pick the rig, choose Mastery') + ' and follow one path: Risk, Comfort or Momentum. Its first two skills cost a rod point each, the last two account points. A free reset once a week refunds them.'],
      ['heavy', 'Haul with the Heavy-Line Rod', 'fishing', 'Heavy-Line Rod', 'Strain',
        'The thick line takes twice the strain before it snaps, and tension drains faster between runs.',
        'Legendaries take it three times as often. Other fish shy away from it: bites come slower and casts fall shorter.'],
      ['twin', 'Double up with the Twin Rig', 'fishing', 'Twin Rig', 'Pairs',
        'Two hooks on one line. Half the fish you land come up with a second of the same fish.',
        'The catch bar is narrower and fish slip away faster. Junk and treasure never come in pairs.'],
      ['deep', 'Go offshore with the Deep-Sea Rod', 'fishing', 'Deep-Sea Rod', 'Offshore',
        'It only casts from a boat at least 250 m from shore. Slow the boat to a drift, then cast.',
        'Fish run heavier, up to 30% over the record size, and deep-water fish bite without a perfect cast. Fights last longer.'],
      ['birds', 'Fish under the birds', 'fishing', 'Bird pile', 'Deep sea',
        'Out past 250 m, gulls and shearwaters gather over a bait ball. The map marks each pile while it lasts, 15 to 30 minutes.',
        'Cast into the pile with any rod: Rare, Epic and Legendary fish bite more often, and shinies twice as often.'],
      ['dredge', 'Drag the harbour with the Dredge Rod', 'fishing', 'Dredge Rod', 'Salvage',
        'The grapnel catches no fish: only junk, fast, and treasure far more often.',
        'Bites come four times as fast, and the hook window is longer.'],
      ['glass', 'Chase a streak with the Glass Rod', 'fishing', 'Glass Rod', 'Hot hand',
        'Tap {cast} in a steady beat to work the spoon. Fill the hot hand before a bite: the fight starts half won, adds one more to your streak and lands at least a Great.',
        'A streak raises your shiny odds, a Legendary\'s most, and steeply from 6 in a row. A jerky beat empties the hand and can snag. Any catch under Great, a lost fish or a missed hook resets your streak.'],
      ['streak', 'Keep a catch streak', 'fishing', 'Streak', 'In a row',
        'Each catch of Great or better adds one. A longer streak draws rarer fish on every rod but the Dredge Rod, and the count has no limit. The boost tops out at 5 in a row.',
        'A weaker catch or a lost fish resets it, and on the Glass Rod a missed hook too. The Glass Rod counts to 8, and from 3 its shiny odds climb.'],
      ['rodswap', 'Swap rods', 'fishing', 'Rods', 'Quickswap',
        TOUCH ? 'With more than one rod, tap Switch beside your rod’s name between casts.' : 'Hold {rod} to see every rod you own. Move the mouse or scroll to pick one, then let go to equip it.',
        TOUCH ? 'Tap a rod to equip it. The check marks the one in hand.' : 'Press a rod\'s number while holding {rod} to equip it at once. Esc cancels.'],
      ['snag', 'Free a snagged lure', 'fishing', 'Snag', 'Snagged',
        'Jig, surf, redline and glass lures can catch the bottom. Rock snags most, then kelp, ponds and sand.',
        TOUCH ? 'Drag the view side to side to pull free, or put the rod away to cut the line and tie on a new lure.' : 'Sweep the view side to side to pull free, or press {rod} to cut the line and tie on a new lure.'],
      ['grade', 'Land a better catch', 'fishing', 'Catch grade', 'Great · ' + gradeBonus(2),
        'Each catch is graded on how fast you hook it, how long it stays in the bar and how quickly you land it. Near-snaps cost points.',
        'A better grade sells for more: Nice ' + gradeBonus(1) + ', Great ' + gradeBonus(2) + ', Excellent ' + gradeBonus(3) + '.'],
      ['research', 'Sell a release photo', 'fishing', 'Fish photo', 'Released',
        'Some fish must go back. You keep a photo, and fish buyers and the curio shop buy it.',
        'Researchers visit fishing spots for a while and pay the most for Epic and Legendary photos.'],
      ['boat', 'Handle a boat in the shallows', 'boat', 'At the helm', 'Shallow water',
        'Ease off before your turn or stop. The boat keeps drifting.',
        TOUCH ? 'If the hull runs aground, pull the stick back to reverse.' : 'If the hull runs aground, hold {back} to reverse.'],
      ['boatFish', 'Cast from a boat', 'boat', 'Offshore', 'Motor off · Rod out',
        'Slow the boat to a stop, then use {rod} to take out the fishing rod. The motor stays off while you fish.',
        TOUCH ? 'Push the stick forward to put the rod away and move off.' : 'Press {forward} to put the rod away and move off.'],
    ],
  },
  {
    title: 'Work & study', sample: 'Farm, shifts, study & deliveries', icon: 'study', color: 'amber',
    topics: [
      ['study', 'Finish a study session', 'book', 'Study timer', '04:59',
        'Pick a duration in Study and start the timer. Other activities lock until it ends.',
        'Finish the session to earn a parcel. Open it in Parcels.'],
      ['planting', 'Tend the farm', 'farm', 'Farm plot', 'Seed > Tend > Harvest',
        'Aim at a cabinet drawer to take a seed. Hold a packet, find open ground at the farm and use {plant}.',
        'Tend and harvest with {interact}, then fill the market board\u2019s orders for a bonus.'],
      ['shift', 'Work a counter shift', 'cookie', 'Counter shift', 'Order · Cookie',
        'Stand behind the till at Blue Chip in the Nest or DaBao in IKB and use {interact} to start. Read the order on the ticket.',
        TOUCH ? 'Tap each item on the order before the customer gives up. Faster service earns bigger tips.' : 'Press each item\u2019s key, such as {weapon1}, before the customer gives up. Faster service earns bigger tips.'],
      ['courierhand', 'Run a delivery', 'bike', 'Courier app', 'Pick up > Deliver',
        'Take a job in Courier, find the sender at the pin and talk to them to collect the order.',
        'Hand it to the recipient at the next pin before the clock runs out for full pay. Late drops pay less. Longer routes open at Levels 3 and 5.'],
    ],
  },
  {
    title: 'At the clubs', sample: 'Targets, paint & the beat', icon: 'archery', color: 'fern',
    topics: [
      ['rhythm', 'Keep the beat', 'dance', 'Dance · Spin · Choir', 'Step on the line',
        'Stand on the mark at the Dance Club, ARC Spin or the Chan Centre podium and use {interact} to start.',
        TOUCH ? 'Tap the matching lane as each arrow reaches the line. On time builds a combo.' : 'Hit each arrow\u2019s key as it reaches the line: {forward} {back} {left} {right}. On time builds a combo.'],
      ['archery', 'Draw and loose an arrow', 'archery', 'UBC Archers', 'Draw',
        TOUCH ? 'Tap the scope to aim. Hold the fire button to draw.' : 'Use {aim} to aim. Hold the left mouse button to draw.',
        'Release to loose the arrow. A full draw flies flatter than a short one.'],
      ['cairn', 'Repaint the cairn', 'cairn', 'Engineering Cairn', 'Paint coverage',
        'Move close enough for your paint to reach the face you’re looking at.',
        'Hold fire and move around the cairn. Cover every face in red before Security arrives.'],
      ['ballfight', 'Join a ball fight', 'paintball', 'Ball fight', 'Throw · Swing',
        TOUCH ? 'In a fight zone, tap the fight button to join. Hold fire to wind up a throw.' : 'In a fight zone, press {fight} to join. Hold the left mouse button to wind up a throw.',
        TOUCH ? 'Tap aim to swing at someone close. Three hits knock a player out.' : 'Right click swings at someone close. Three hits knock a player out.'],
    ],
  },
  {
    title: 'Games & wagers', sample: 'Tables, derby & coin flips', icon: 'cards', color: 'berry',
    topics: [
      ['casino', 'Place a table bet', 'cards', 'Table rail', 'Chip > Bet',
        'Join a table at the night market and choose a chip.',
        TOUCH ? 'Bet from the rail or tap a spot on the felt. Use the leave control to step away.' : 'Bet from the rail or click a spot on the felt. Use {interact} or Esc to step away.'],
      ['liars', 'Bid at liar’s dice', 'dice', 'Liar’s dice', 'Bid: three fours',
        '“Three fours” means at least three dice under all the cups show four, counting ones as wild.',
        'Raise the count, keep it and raise the face, or call Liar with {tableLiar}. Whoever was wrong loses a die.'],
      ['hotpot', 'Guess the pot', 'hotpot', 'Big Way Hot Pot', 'Called · Weighed',
        'Take a bowl upstairs at Big Way in University Village. Aim at an ingredient and use {interact} to add a tongful.',
        TOUCH ? 'Set the bowl on the scale and tap the price up or down to call it. ' + potTerms : 'Set the bowl on the scale and call its price: {left} {right} for cents, {back} {forward} for dollars. ' + potTerms],
      ['horseRace', 'Read a derby ticket', 'derby', 'Wreck Beach Derby', 'Win 1st / Place ≤2 / Show ≤3',
        'Pick a horse. Win needs first place; Place pays for the top two and Show for the top three.',
        'Check the odds before betting. Your ticket keeps those odds even if they change later.'],
      ['coinflip', 'Challenge a friend', 'coin', 'Coin flip', 'Your stake + Their stake',
        'Open your friend’s profile, choose Coin flip and set a wager.',
        'Send the challenge. If they accept, the winner takes both stakes.'],
      ['coinflipAsk', 'Answer a coin flip', 'coin', 'Incoming challenge', 'Decline / Accept',
        'Check the stake before you answer. Decline if you don’t want to bet.',
        'Accept to match their stake. The winner takes both.'],
    ],
  },
  {
    title: 'Parcels & camera', sample: 'Parcels, photos & previews', icon: 'camera', color: 'slate',
    topics: [
      ['parcels', 'Open a parcel', 'box', 'Parcels', 'Select > Open',
        TOUCH ? 'Open Parcels and select a parcel to see what it can hold.' : 'Open Parcels with {parcels} and select a parcel to see what it can hold.',
        TOUCH ? 'Tap Open, then tap or swipe the parcel to open it.' : 'Select Open, then click the parcel to open it.'],
      ['copies', 'Sell a duplicate', 'shirt', 'Inventory', 'Copies x2',
        'Matching pieces stack in your inventory. Check the copy count on the piece.',
        'Visit a shopkeeper to sell your spare copies.'],
      ['locks', 'Lock what you keep', 'box', 'Inventory', 'Locked',
        'Locked items never sell, one at a time or with Sell all. Some trophies lock on their own.',
        'Pick rarities and categories under the lock at the top of the inventory to lock them as they arrive.'],
      ['gear', 'Dress for stats', 'shirt', 'Clothing stats', 'Set 2 · Set 4',
        'Every worn piece adds its own stats. Cleaner copies roll higher.',
        'Two pieces of one set from Uncommon add a bonus; four from Rare add a perk. A Legendary outfit works only when worn alone.'],
      ['stage', 'Preview your look', 'shirt', 'Dressing room', 'Pose · Light',
        'Drag across the preview to turn your character.',
        'Switch poses or change the light to see how a piece looks.'],
      ['drone', 'Fly the phone camera', 'camera', 'Camera', 'Range · 32 m',
        TOUCH ? 'Use your left thumb to fly; use the arrows to lift and drop the camera.' : 'Fly with {forward} {left} {back} {right}. Use {jump} to rise, {crouch} to descend and {sprint} to speed up.',
        'Stay within 32 metres of your character. Press the shutter; the shot appears in Photos and your handbook.' + (TOUCH ? ' Tap the thumbnail to open Photos.' : ' Press {photos} to open Photos.')],
    ],
  },
];

const touchActions = { interact: 'the action prompt', ready: 'Ready', rod: 'the rod prompt', cast: 'the rod button', plant: 'the plant prompt', reload: 'the reload button', tableLiar: 'Liar' };
function controls(text) {
  return text.replace(/\{(\w+)\}/g, (_, id) => {
    if (TOUCH && touchActions[id]) return '<b>' + touchActions[id] + '</b>';
    if (id === 'cast' || id === 'kick' || id === 'scootKick') return 'the left mouse button' + (K.bound(id).length ? ' or ' + K.hint(id) : '');
    return K.bound(id).length ? K.hint(id) : '<b>' + K.label(id) + ' (unbound)</b>';
  });
}

const indexable = ([id]) => (BALLFIGHT_OPEN || id !== 'ballfight') && (POSTERS_OPEN || id !== 'poster') && (MASTERY_OPEN || id !== 'mastery');
const number = (n) => String(n + 1).padStart(2, '0');
const readable = (row, shown) => unlocked(row[0], row[7]?.lock, shown);
const svg = (body, view = '0 0 240 120') => '<svg viewBox="' + view + '" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">' + body + '</svg>';
const figures = {
  carton: '<path d="M70 40l50-20 50 20v50l-50 20-50-20zM70 40l50 20 50-20M120 60v50M95 30l50 20"/>',
  house: '<path d="M75 60l45-38 45 38M85 52v56h70V52M108 108V80h24v28"/>',
  poster: '<rect x="92" y="14" width="56" height="78" rx="2"/><circle cx="100" cy="22" r="3"/><circle cx="140" cy="22" r="3"/><path d="M102 40h36M102 52h28M102 64h32"/>',
  ball: '<circle cx="120" cy="60" r="40"/><path d="m120 42 17 12-6 20h-22l-6-20zM120 20v22M137 54l25-8M131 74l14 20M109 74l-14 20M103 54l-25-8"/>',
  phone: '<rect x="95" y="9" width="50" height="100" rx="8"/><path d="M110 15h20M111 101h18"/><rect x="103" y="35" width="12" height="12" rx="3"/><rect x="125" y="35" width="12" height="12" rx="3"/><rect x="103" y="56" width="12" height="12" rx="3"/><rect x="125" y="56" width="12" height="12" rx="3"/>',
  book: '<path d="M40 28q36-10 80 10 40-20 80-10v66q-40-9-80 10-40-19-80-10zM120 38v66M54 43q26-5 51 7M54 57q26-5 51 7M54 72q20-4 37 2M137 50q18-9 42-8M137 65q18-9 42-8"/>',
  pack: '<rect x="82" y="30" width="76" height="73" rx="15"/><path d="M104 29v-7q0-17 16-17t16 17v7M88 59h63M91 72h57v20H91zM138 61v7"/>',
  map: '<path d="m40 32 48-14 64 15 48-13v66l-48 14-64-15-48 13zM88 18v67M152 33v67M58 70q15-30 40-18t45-7" stroke-dasharray="0"/><path d="m147 51 9-19 6 19-8-3z" fill="currentColor"/>',
  cursor: '<rect x="44" y="19" width="150" height="75" rx="7"/><path d="M44 36h150M61 28h1m8 0h1m8 0h1M104 50l6 43 10-14 16 20 8-6-16-20 17-2z" fill="currentColor"/>',
  beam: '<path d="m57 83 37-17 4-9 19-9 11 24-20 8-9-2-37 17z"/><path d="m117 48 65-39 27 70-81-7" fill="currentColor" opacity=".22"/>',
  scooter: '<circle cx="66" cy="87" r="11"/><circle cx="172" cy="87" r="11"/><path d="m66 87 8-12h57l31-41 10 53m-98-8h59l26-31M164 42l-6-25h-21"/>',
  tumble: '<g transform="rotate(28 125 60)"><circle cx="125" cy="39" r="9"/><path d="m125 49-8 27 19 5 6-16-13 3m-6-13 20 12"/></g><path d="M86 72a39 39 0 1 1 58 19m-2-13-1 15 16-1" stroke-dasharray="5 4"/>',
  boat: '<path d="m28 70 38 24h112l34-28-92 6zM83 72l17-30h47l12 25M127 42v26M24 102q12 6 23 0t24 0t24 0m45 0q12 6 24 0t24 0t24 0"/>',
  dice: '<g transform="rotate(-12 97 66)"><rect x="62" y="35" width="66" height="65" rx="8"/><path d="M79 52h.1m32 0h.1M79 83h.1m32 0h.1" stroke-width="8"/></g><path d="M132 81h65l-8-55q-25-9-50 0zM133 74q29 6 63 0"/>',
  derby: '<rect x="31" y="27" width="177" height="68" rx="34"/><rect x="51" y="44" width="137" height="34" rx="17"/><path d="M119 28v17M114 28v17" stroke-dasharray="4 3"/><circle cx="85" cy="36" r="5" fill="currentColor"/><circle cx="67" cy="39" r="4"/><circle cx="54" cy="46" r="4"/>',
  coin: '<ellipse cx="120" cy="57" rx="34" ry="38"/><ellipse cx="120" cy="57" rx="27" ry="31"/><path d="m120 38 5 11 12 2-9 8 2 13-10-6-11 6 2-13-9-8 13-2zM71 42l-10-6m9 24H55m113-18 10-6m-8 24h14"/>',
  box: '<path d="m74 44 45-21 49 21-48 24zM74 44v42l46 20 48-22V44M120 68v38M97 33l48 22v15l-10 5V60L87 38"/>',
  shirt: '<path d="m99 23-34 19 15 24 15-8v42h51V58l15 8 15-24-34-19q-20 20-43 0zM104 26q15 28 33 0"/>',
};
function illustration(name) {
  return SKETCH[name] || (figures[name] ? svg(figures[name]) : ICONS[name]);
}

const skyline = '<svg class="tg-sky" viewBox="0 0 330 108" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><circle cx="267" cy="30" r="14" fill="#e8bd78"/><path d="m0 73 34-13 28 9 47-26 30 19 37-15 21 9 43-37 41 34 20-9 29 17v47H0z" fill="#608c8d"/><path d="m226 31 14-12 24 20-14-6-9-8-8 8 1-5z" fill="#b5cebe"/><path d="m0 78 43-12 30 9 28-7 44 9 28-15 60 12 52-12 45 6v40H0z" fill="#335c59"/><g fill="#183e3b"><path d="m0 93 22-12 21 5 42-7 51 6 46-6 42 9 31-6 24 4 31-9 20 6v25H0z"/><path d="M215 88V45h11v43zM212 44l9-11 8 11zM217 38v-7h7v7zM176 85V67h25v18zM173 67l15-9 16 9zM232 84V65h36v19zM230 65l20-8 21 8z"/></g><g fill="#c8d8ba"><circle cx="220.5" cy="50" r="2.5"/><path d="M180 72h3v6h-3zm7 0h3v6h-3zm7 0h3v6h-3zm44-1h3v6h-3zm8 0h3v6h-3zm8 0h3v6h-3z"/></g><path d="m289 91 9-17h-4l8-15 8 15h-4l8 17zm23 0 6-11h-3l6-12 6 12h-3l6 11z" fill="#173331"/><path d="m200 108 15-13 31-6-26 9-8 10z" fill="#688780"/></svg>';

const water = '<path fill="#accfd0" d="M0 0h320v104H0z"/><circle cx="255" cy="20" r="10" fill="#f7dfac"/><path fill="#779da0" d="m0 35 26-9 28 6 45-18 25 13 38-15 37 19 21-8 46 8 30-12 24 9v25H0z"/><path fill="#476e68" d="m0 39 21-8 33 9 32-9 41 11 37-8 43 6 43-6 31 8 39-10v19H0z"/><path fill="#528b96" d="M0 46h320v64H0z"/><path stroke="#9cbfc0" stroke-width="1.5" d="M12 56h38m14 5h25m52-9h26m12 24h26m23-22h30m-19 10h58M23 83h47m28 12h40m142-12h29"/><path fill="#6a5541" d="m0 85 62-12 54 22-68 15H0z"/><path stroke="#c6af86" stroke-width="2" d="m14 83 52 23m-26-29 54 23"/><path fill="#272f32" d="m64 108 21-30 35-27-31 31-17 26z"/><path fill="none" stroke="#333e3a" stroke-width="2.5" d="M87 80q42-45 94-54"/><path fill="none" stroke="#e7e8d3" d="M181 26q-4 21 12 35"/><ellipse cx="193" cy="63" rx="9" ry="2" fill="none" stroke="#b8d9d5"/><path fill="#ef9270" d="M191 58h4v5h-4z"/>';
const farm = '<path fill="#c5d8bb" d="M0 0h320v108H0z"/><path fill="#8ba58b" d="m0 34 40-18 34 13 40-16 61 24 45-21 56 8 44-12v50H0z"/><path fill="#91a86a" d="M0 42h320v66H0z"/><path fill="#985e47" d="M34 45V24l24-12 25 12v21z"/><path fill="#5b5146" d="m29 26 29-18 30 17-5 4-25-14-25 14zM52 29h14v16H52z"/><path fill="#a08157" d="m0 87 162-35h67L44 108H0zm91 21 161-56h27l-126 56zm112 0 99-56h18v10l-57 46z"/><g fill="#33583b" stroke="#33583b" stroke-width="2"><path d="M138 80v-9q-9 0-10-8 9-1 10 8 0-11 12-12-1 10-12 12zm60 0v-5q-7-1-7-6 6 0 7 6 2-7 8-8 0 6-8 8zm20-15v-5q-5 0-6-4 5-1 6 4 1-5 6-6 0 5-6 6z"/></g><g fill="none" stroke="#fff8d7" stroke-width="1.5"><path d="M125 62v-5h6m19 0h5v5m0 14v6h-5m-19 0h-6v-5"/></g>';
const felt = '<path fill="#553c3b" d="M0 0h320v108H0z"/><path fill="#b48363" d="M0 20q160-35 320 0v88H0z"/><path fill="#305b52" d="M0 27q160-32 320 0v81H0z"/><path fill="none" stroke="#a5ad86" stroke-width="1.5" d="M0 37q160-32 320 0M18 95q142-45 284 0"/><ellipse cx="235" cy="53" rx="30" ry="9" fill="#29453c"/><path fill="#9e7253" d="m213 47 6-30h32l6 30q-23 11-44 0z"/><ellipse cx="235" cy="17" rx="16" ry="4" fill="#c0936a"/><path fill="#644732" d="m214 43-1 5q21 11 44 0l-1-5q-21 9-42 0z"/>' +
  [[68, 61, -8, 4], [104, 69, 12, 1], [140, 55, 4, 4], [174, 70, -9, 2], [204, 62, 14, 3]].map(([x, y, r, face]) => '<g transform="translate(' + x + ' ' + y + ') rotate(' + r + ')"><rect width="22" height="23" y="2" rx="3" fill="#a79170"/><rect width="22" height="21" rx="3" fill="#f6eacb"/><g fill="' + (face === 1 ? '#a34238' : '#36413c') + '">' +
    ({1:[[11,10]],2:[[6,5],[16,15]],3:[[6,5],[11,10],[16,15]],4:[[6,5],[16,5],[6,15],[16,15]]})[face].map(([cx,cy]) => '<circle cx="' + cx + '" cy="' + cy + '" r="2"/>').join('') + '</g></g>').join('');

function scene(group, [id, , art, label, readout]) {
  const model = art === 'fishing' ? water : id === 'planting' ? farm : id === 'liars' ? felt : null;
  const read = readout.replaceAll(' > ', icon('arrow-right', 'sm'));
  let widget = '<b>' + read + '</b>';
  if (['cast', 'archery', 'swim', 'cairn'].includes(id)) widget += '<i class="tg-meter"><i></i></i>';
  if (id === 'reel') widget = '<span class="tg-reel"><i></i></span><b>' + read + '</b>';
  if (id === 'rhythm') widget += '<span class="tg-beat"><i>' + icon('arrow-left', 'sm') + '</i></span>';
  if (id === 'drone') widget += '<i class="tg-shutter"></i>';
  const picture = model ? '<svg class="tg-model" viewBox="0 0 320 108" preserveAspectRatio="xMidYMid slice">' + model + '</svg>' : '<span class="tg-art">' + illustration(art) + '</span>';
  return '<figure class="tg-scene tg-' + group.color + '" data-scene="' + id + '" aria-hidden="true"><span class="tg-viewfinder"></span>' + picture + '<div class="tg-hud"><small>' + label + '</small>' + widget + '</div></figure>';
}

function browse(el, selected) {
  const shown = shownTips();
  const locked = (group) => group.topics.filter((row) => indexable(row) && !readable(row, shown)).length;
  el.innerHTML = '<header class="tg-cover">' + skyline + '<div><small>UBC SIMULATOR</small><h3 tabindex="-1">Campus field guide</h3></div></header>' +
    '<div class="tg-index-label"><b>By situation</b><span>' + groups.length + ' chapters</span></div>' +
    groups.map((group, i) => '<details class="tg-group tg-' + group.color + '"' + (group === selected ? ' open' : '') + '><summary><span class="tg-icon">' + illustration(group.icon) + '</span><span><strong>' + group.title + '</strong><small>' + group.sample + '</small></span><i aria-hidden="true"></i></summary><div class="tg-topics">' +
      group.topics.filter((row) => indexable(row) && readable(row, shown)).map(([id, title], j) => '<button type="button" data-topic="' + id + '"><small>' + number(i) + '.' + number(j) + '</small><span>' + title + '</span><i aria-hidden="true">' + icon('chevron-right', 'sm') + '</i></button>').join('') +
      (locked(group) ? '<p class="tg-locked">' + icon('lock', 'sm') + '<span>' + locked(group) + ' locked</span></p>' : '') + '</div></details>').join('');
  for (const button of el.querySelectorAll('[data-topic]')) button.onclick = () => mountGuide(el, button.dataset.topic);
}

export function guideBack(el) {
  const current = el?.querySelector('[data-scene]')?.dataset.scene;
  if (!current) return false;
  const group = groups.find((g) => g.topics.some(([id]) => id === current));
  browse(el, group);
  const button = el.querySelector('[data-topic="' + current + '"]') || el.querySelector('details[open] summary');
  button.focus({ preventScroll: true });
  button.scrollIntoView({ block: 'nearest' });
  return true;
}

export const guideUp = (el) => (el?.querySelector('[data-scene]') ? 'Tips' : null);

export function mountGuide(el, topic) {
  el.classList.add('tg');
  const group = groups.find((g) => g.topics.some(([id]) => id === topic));
  const row = group?.topics.find(([id]) => id === topic);
  if (!group || !readable(row)) {
    browse(el, group);
  } else {
    const [, title, , , , a, b] = row;
    el.innerHTML = '<article class="tg-detail tg-' + group.color + '"><div class="tg-kicker">Chapter ' + number(groups.indexOf(group)) + ' <span>/</span> ' + group.title + '</div><h3 tabindex="-1">' + title + '</h3>' +
      scene(group, row) + (!indexable(row) ? '<p>Ball fights are currently closed.</p>' : '') + '<ol class="tg-steps"><li>' + controls(a) + '</li><li>' + controls(b) + '</li></ol></article>';
    markTerms(el.querySelector('.tg-steps'));
  }
  const body = el.closest('.ph-app-body');
  if (body) body.scrollTop = 0;
  el.querySelector('h3').focus({ preventScroll: true });
  if (group && readable(row)) el.dispatchEvent(new CustomEvent('guidetopic', { detail: topic }));
}
