import './render/instancecolor.js';
import './render/lightloop.js';
import { note, prof, programOwner, sampleEvery, gpuName, gpuFamily, heap, countUploads } from './core/diag.js';
import { guardUpdates, keepAlive } from './core/guard.js';
import { setEscBase, unlockPointer, WORLD_ESC } from './core/escape.js';
import * as THREE from 'three';
import { buildWorld } from './world/world.js';
import { keepClear } from './world/clear.js';
import { stormKeep } from './activities/rec/stormrules.js';
import { plantRealTrees } from './world/vegetation.js';
import { Physics } from './world/physics.js';
import { drawnColliders, pumpDrawn } from './world/drawn.js';
import { placeIndex, addMapPlaces, addShopPlaces, SPAWN_POINTS, FIRST_SPAWN } from './world/places.js';
import { groundQueries, pickSpawn, nearestOpen } from './world/ground.js';
import { Bounds } from './world/bounds.js';
import { HARD, SAFE, RETURN, within, clampInto } from './world/bounddata.js';
import { BoundsHud } from './ui/boundshud.js';
import { Avatar, makeBike } from './player/avatar.js';
import { randomLook, starterLook } from './player/look.js';
import { placeholderName } from './net/protocol.js';
import { Flashlight, Beam } from './player/flashlight.js';
import { bikeRide } from './player/vehiclelights.js';
import { weatherMix, blend } from './render/weathermix.js';
import { guardKeys } from './core/keyguard.js';
import { Sky } from './render/sky.js';
import { SkyEvents } from './render/skyevents.js';
import { IntroCam } from './render/introcam.js';
import { LightPool } from './render/lightpool.js';
import { clockLabel, weatherAt } from './core/gametime.js';
import { serverClock } from './core/realtime.js';
import { gameNow } from './net/clock.js';
import { drawMap, Minimap, FullMap } from './ui/map.js';
import { MapTiles, MAP_SCALE, loadMap } from './ui/maptiles.js';
import { loadTerrain, heightAt, slopeAt, GROUND, WATER_LEVEL } from './world/terrain.js';
import { Surface, SURFACES } from './world/surface.js';
import { Splash } from './render/splash.js';
import { Wake } from './render/wake.js';
import { veilPaint } from './render/decals.js';
import { PAINT, PaintPost } from './render/paint.js';
import { Underwater } from './render/underwater.js';
import { DIVE_OPEN } from './core/flags.js';
import { updateFoliage, parseSeason } from './render/foliage.js';
import { SpeedFx } from './render/speedfx.js';
import { KickMeter } from './ui/kickmeter.js';
import { Highlight } from './render/highlight.js';
import { pick, facing, BODY, PressHold, stackPrompt } from './core/interact.js';
import { applyLook, setTextures, lookScreen, lookName } from './render/looks.js';
import { bakeTextures } from './render/bake.js';
import { Quality, precompile, warmUp, warmLate, warmRest, lazyWarm, nearTo, WARM_NEAR, benchmark, benchTier, rewarmOnRestore } from './core/perf.js';
import { warmRoom } from './render/roomwarm.js';
import { RingLight } from './render/ringlight.js';
import { Backdrop } from './render/backdrop.js';
import { updateKit, kitIndoors } from './render/avatarlight.js';
import { host as hostRoom } from './render/dressroom.js';
import { faceShot } from './ui/face.js';
import { tabIcon } from './ui/tabicon.js';
import { Soundscape } from './audio/audio.js';
import { CLOCK } from './landmarks/landmarks.js';
import { ClubGear } from './activities/clubs/clubgear.js';
import { BallFight } from './activities/ballfight/ballfight.js';
import { DiscordShout } from './ui/discordshout.js';
import { Multiplayer } from './net/multiplayer.js';
import { Voice } from './net/voice.js';
import { Interiors } from './interiors/interiors.js';
import { useStorefronts } from './interiors/types/shops.js';
import { ShopStaff } from './interiors/shopstaff.js';
import { HubFolk } from './npc/hubfolk.js';
import { Quests } from './activities/quests/quests.js';
import { CameraRig, nextView, startView, BASE_FOV, migrateFov } from './player/camera.js';
import { Drone } from './player/drone.js';
import { GAIT } from './player/posedata.js';
import { Held } from './player/held.js';
import { Inventory } from './ui/inventory/inventory.js';
import { Hud } from './ui/hud.js';
import { Cinematic } from './ui/cinematic.js';
import { Cash } from './ui/cash.js';
import { fareChip } from './ui/farechip.js';
import { FriendMarks } from './ui/friendmarks.js';
import { watchKicks } from './ui/kicked.js';
import { Social } from './net/social.js';
import { chatMenu } from './ui/chatmenu.js';
import { chatCommands } from './ui/chatcmds.js';
import { chatDms } from './ui/chatdms.js';
import { Fishing } from './activities/fishing/fishing.js';
import { Fungi } from './activities/foraging/fungi.js';
import { Farming } from './activities/farm/farming.js';
import { Clubs } from './activities/clubs/clubs.js';
import { CLUB_PLACES, prepareArchery } from './activities/clubs/clubdata.js';
import { VENUE_PLACES, VENUES_OPEN, FESTIVAL_PLACES, FEST, DERBY_KEEP } from './activities/venues/venuedata.js';
import { Farm, prepareFarm } from './activities/farm/farm.js';
import { REC_PLACES, TRAIL6 } from './activities/rec/recdata.js';
import { Meets } from './activities/races/meets.js';
import { raceBeam } from './activities/races/beam.js';
import { ClearCourse } from './activities/races/clearcourse.js';
import { MEET_PLACES } from './activities/races/coursedata.js';
import { ParkourLines } from './activities/races/lines.js';
import { Valet } from './activities/garage/valet.js';
import { Garage } from './activities/garage/garage.js';
import { RaceMode } from './activities/races/racemode.js';
import { RaceHud } from './ui/racehud.js';
import { LeaveNudge } from './ui/leave.js';
import { QuestTracker } from './ui/tracker.js';
import { nearLine, raceKeep } from './activities/races/racerules.js';
import { ZONES } from './activities/fishing/fishzones.js';
import { RODS } from './activities/fishing/roddata.js';
import { rodCard } from './activities/fishing/rodcard.js';
import { SHOPS, CARTS } from './activities/shops/shopdata.js';
import { addBeaches } from './world/beach.js';
import { addNorthShore } from './landmarks/northshore.js';
import { addSouthShore } from './world/southshore.js';
import { Footprints } from './render/footprints.js';
import { wetLine } from './render/water.js';
import { autoTier, DEFAULT_PRESET } from './core/device.js';
import { TOUCH, QUALITY, IOS_BOOT, PINNED, TIERS, graphicsSave, saveGraphics, applyGraphics, resolveQuality, BOOT, resolvedTier, floorView, LEAN } from './core/quality.js';
import { watchLongFrames } from './core/longframes.js';
import { playSampler } from './core/playsample.js';
import { progress as bootProgress } from './net/bootbeacon.js';
import { GraphicsPanel } from './ui/graphics.js';
import { TouchControls } from './ui/touch.js';
import { pushPastHosts } from './npc/bystander.js';
import { QuickCursor } from './ui/quickcursor.js';
import { Traverse, CROUCH_SPEED, SWIM } from './player/traverse.js';
import { Dive } from './player/dive.js';
import { BIKE } from './player/movedata.js';
import { waterDrag } from './player/wading.js';
import { loaded, reveal, takeResume, guardContext, reloadAt } from './core/loading.js';
import { bootMark, bootStep, breathe, bootFrame, bootGL, bootFinish } from './core/bootperf.js';
import { loadWorldData } from './world/tileload.js';
import { build, loadVersion, watchVersion, versionLabel } from './core/version.js';
import { Seats } from './world/furniture.js';
import { Props } from './world/props.js';
import { Driving, authority } from './player/driving.js';
import { bindings as K, norm, refresh as refreshKeys, notices as keyNotices, mouseKeys } from './core/bindings.js';
import { opensChat, chatText } from './core/chatkey.js';
import { dismissable, dismiss, dismissedAt, autoclose, setNight, syncClose } from './ui/ui.js';
import { fillToast } from './ui/toast.js';
import { ControlsPanel } from './ui/controls.js';
import { lookSettings } from './ui/looksettings.js';
import { lookDelta, sensitivity } from './player/lookinput.js';
import { Wildlife } from './world/wildlife.js';
import { Seascape } from './world/seascape.js';
import { Charters } from './world/charters.js';
import { Ships } from './world/ships.js';
import { MOOR } from './world/charterdata.js';
import { Aboard } from './player/aboard.js';
import { Helm } from './player/helm.js';
import { Sonar } from './activities/fishing/sonar.js';
import { Restore } from './player/restore.js';
import { Aircraft } from './world/aircraft.js';
import { Crafts } from './world/crafts.js';
import { CraftWorld } from './world/craftworld.js';
import { Pilot } from './player/pilot.js';
import { Cabin } from './player/cabin.js';
import { CABIN } from './world/craftdata.js';
import { onWallet, owns } from './economy/wallet.js';
import { Shops } from './activities/shops/shops.js';
import { Notebook } from './ui/notebook/notebook.js';
import { available } from './ui/kit/shortcut.js';
import { Carry } from './activities/carry/carry.js';
import { Emotes } from './player/emotes.js';
import { Sports } from './activities/sports/sports.js';
import { KnockCam } from './activities/ballfight/knockcam.js';
import { Marks } from './ui/marks/marks.js';
import { PingWheel } from './ui/marks/pingwheel.js';
import { snapper, allDoors } from './ui/marks/snap.js';
import { TrackOffer } from './ui/marks/track.js';
import { FightNudge, zoneSnap } from './activities/ballfight/fightnudge.js';
import { Notices, joinNote, waveNote, friendNote, partyNote, messageNote, callNote, flipNote, whoNote, openNote, visitNote, visitAskNote } from './ui/notices.js';
import { PERSON, RIDER, boxContact, impulse } from './player/impact.js';
import { district } from './core/district.js';
import { BALLFIGHT_OPEN, RESIDENCES_OPEN, POSTERS_OPEN, SHOP_OPEN, CRAFT_OPEN, LAZY_WARM, CHECKIN_OPEN } from './core/flags.js';
import { Checkin } from './net/checkin.js';
import { checkinWidget, checkinNote } from './ui/phone/checkin.js';
import { Lobbies } from './activities/residences/lobby.js';
import { Units, homeSpawn } from './activities/residences/units.js';
import { Realm } from './activities/residences/realm.js';
import { Hubs, NO_HUBS } from './activities/hubs/hubs.js';
import { hubViewHook, hubViewData } from './activities/hubs/hubview.js';
import { HomeNudge } from './activities/residences/homenudge.js';
import { Recall } from './activities/residences/recall.js';
import { Furnish } from './activities/residences/furnish.js';
import { Rapture } from './activities/residences/rapture.js';
import { Decor } from './activities/residences/decor.js';
import { Painter } from './activities/residences/painting.js';
import { decorApp } from './ui/phone/decor.js';
import { shopApp } from './ui/phone/shop.js';
import { marketApp } from './ui/phone/market.js';
import { Market } from './net/market.js';
import { UNIT } from './activities/residences/homedata.js';
import { home, keyOpens } from './economy/home.js';
import { paintSettled } from './world/painttiles.js';
import { loadChunkIndex, pruneChunks, endPrefetch } from './world/chunks.js';
import { closeOffThread } from './core/offthread.js';
import { Traffic, primeTraffic } from './world/traffic.js';
import { busyAt } from './world/trafficdensity.js';
import { BusStops } from './world/busstops.js';
import { store } from './core/store.js';
import { FixedStep, Track, STEP as TICK } from './core/fixedstep.js';
import { connect, needsOnboarding, saveProfile, rename as renameAccount, account, onAccount } from './net/account.js';
import { trackFunnel, funnelLoaded, mark as funnelMark, onboardPath } from './net/funnel.js';
import { saves, startSaves } from './net/saves.js';
import { items, onBag } from './economy/inventory.js';
import { mountAccount } from './ui/phone/account.js';
import { NO_LOBBIES, NO_UNITS, NO_REALM, NO_DECOR, NO_PAINTER, NO_POSTERS, NO_CABIN } from './activities/absent.js';
import { Visits } from './activities/residences/visits.js';
import { Posters } from './activities/posters/posters.js';
import { postersApp } from './ui/phone/posters.js';
import { openPosterEditor } from './ui/posters/editor.js';
import { Labels } from './ui/labels.js';
import { Locator } from './ui/location.js';
import { DevPanel } from './ui/devpanel.js';
import { Phone } from './ui/phone/phone.js';
import { nameGate } from './ui/phone/namegate.js';
import { Feedback, greetFixed } from './ui/feedback.js';
import { IntroVolume } from './ui/volume.js';
import { shellName, gate, ungate, settle } from './ui/shell.js';
import { onLoaderText } from './ui/loader.js';
import { GpuTime } from './core/gputime.js';
import { FrameBench } from './core/framebench.js';
import { gpuProbe } from './core/gpuprobe.js';
import { graphicsNudge } from './ui/gfxnudge.js';
import { updateBanner } from './ui/updatebanner.js';
import { ICONS } from './ui/phone/icons.js';
import { settingsApp } from './ui/phone/settings.js';
import { SaveNudge } from './ui/phone/savenudge.js';
import { whoAsk } from './ui/phone/whoask.js';
import { Tips } from './ui/tips.js';
import { loadEvents, onEvents, refreshEvents } from './net/events.js';
import { eventShouts } from './activities/events/shouts.js';
import { POSTERS } from './activities/events/eventdata.js';
import { DerbyProps } from './activities/events/derbyprops.js';
import { derbyApp, greetDerby } from './ui/phone/derby.js';
import { loadNewsletter } from './net/newsletter.js';
import { NewsBoard } from './activities/newsletter/board.js';
import { newsletterApp, newsNotes, bindHidden } from './ui/phone/newsletter.js';
import { Parcels } from './ui/parcels/parcels.js';
import { ParcelNudge, SEEN_KEY, showDots } from './ui/parcels/unseen.js';
import { lookApp } from './ui/phone/look.js';
import { Wardrobe } from './player/wardrobe.js';
import { wornOutfit } from './player/outfitdata.js';
import { economy, onEconomy, setRoom, setGear, setPosters, request, sync as syncEconomy } from './net/ledger.js';
import { Courier } from './activities/courier/courier.js';
import { courierApp } from './ui/phone/courier.js';
import { transcriptApp } from './ui/phone/transcript.js';
import { gearOf } from './economy/gear.js';
import { fitFromCloset, wearPiece } from './economy/closet.js';
import { pieceModel, displayMaterial } from './player/garments.js';
import { fitPiece, pieceView } from './ui/parcels/pieceshot.js';
import { bagItemModel } from './ui/inventory/itemmodel.js';
import { PIECE } from './player/cosmeticdata.js';
import { friendsApp } from './ui/phone/friends.js';
import { nearApp } from './ui/phone/near.js';
import { shareInvite, warm as warmInvite, InviteLanding } from './net/invite.js';
import { people as knownPeople } from './ui/phone/people.js';
import { roomList } from './net/everyone.js';
import { messagesApp } from './ui/phone/messages.js';
import { callApp, callState } from './ui/phone/call.js';
import { Calls } from './net/call.js';
import { Party } from './net/party.js';
import { PartyCall } from './net/partycall.js';
import { partyApp } from './ui/phone/party.js';
import { VisitCrew } from './activities/residences/visitcrew.js';
import { partyVisit } from './net/visit.js';
import { PartyHud } from './ui/partyhud.js';
import { SocialLines } from './ui/sociallines.js';
import { PhoneCamera } from './ui/phone/camera.js';
import { photosApp, linkNotebook } from './ui/phone/roll.js';
import { aboutApp } from './ui/phone/about.js';
import { studyApp } from './ui/phone/study.js';
import { profileApp } from './ui/phone/profile.js';
import { boothApp } from './ui/phone/booth.js';
import { modPanelApp } from './ui/phone/modpanel.js';
import { flipApp } from './ui/phone/flip.js';
import { bankApp, bankLine } from './ui/phone/bank.js';
import { phoneUnlocks } from './ui/phone/unlocks.js';
import { Transfers } from './net/transfers.js';
import { MarketNotes } from './net/marketnotes.js';
import { CoinFlip } from './activities/duel/coinflip.js';
import { Study } from './activities/study/study.js';

bootMark('code');
const $ = (id) => document.getElementById(id);
const AUDIO = ['sound', 'volume', 'music', 'sfx', 'env'];
const settings = { fun: false, shadows: true, paint: true, sound: true, fps: false, multiplayer: true, chat: true, unfiltered: false, announce: true, feed: true, fov: BASE_FOV, aim: 'hold', volume: 70, music: 40, sfx: 80, env: 70, voice: 100, voiceMute: false, voiceMode: 'hold', speedFx: 'full', fpsCap: 0, shake: false, shakeAmt: 50, lookSens: 1, touchSens: sensitivity(localStorage.getItem('ubcsim.touchLook')), invertY: false, ...store.get('settings', {}) };
const raceMode = new RaceMode({ settings, save: (on) => setOption('fun', on), sync: () => syncMenu(), toast: (t, ms) => toast(t, ms) });
settings.fov = Math.max(60, Math.min(110, Math.round(Number(settings.fov)) || BASE_FOV));
if (migrateFov(settings) && store.get('settings', null)) store.set('settings', settings);
settings.aim = settings.aim === 'toggle' ? 'toggle' : 'hold';
settings.lookSens = sensitivity(settings.lookSens);
settings.touchSens = sensitivity(settings.touchSens);
settings.invertY = settings.invertY === true;
const syncLook = lookSettings(document, { settings, set: setOption, touch: TOUCH });
settings.voiceMode = settings.voiceMode === 'toggle' ? 'toggle' : 'hold';
settings.fps = settings.fps === true ? 1 : Math.max(0, Math.min(2, Number(settings.fps) | 0));
settings.fpsCap = [0, 30, 60, 90, 120].includes(Number(settings.fpsCap)) ? Number(settings.fpsCap) : 0;
if (!settings.shakeOff) {
  settings.shake = false;
  settings.shakeOff = true;
  if (store.get('settings', null)) store.set('settings', settings);
}
if (!settings.fpsDisplay) {
  if (settings.fpsCap === 60) settings.fpsCap = 0;
  settings.fpsDisplay = true;
  if (store.get('settings', null)) store.set('settings', settings);
}
const versionReady = loadVersion();
if (!store.get('graphics', null)) {
  const over = {};
  if (settings.resolution && settings.resolution !== 'auto') over.scale = String(settings.resolution);
  if (settings.shadows === false && QUALITY.shadows) over.shadows = 'off';
  saveGraphics({ preset: DEFAULT_PRESET, over, bench: null });
  Object.assign(BOOT, resolveQuality());
  applyGraphics();
}
let graphics = graphicsSave();
if (!settings.lookGrounded) {
  if (settings.look === 'ink' || settings.look === 'painterly') settings.look = 'grounded';
  settings.lookGrounded = true;
  if (store.get('settings', null)) store.set('settings', settings);
}
settings.look = lookName(settings.look ?? (settings.paint === false ? 'clean' : 'grounded'));
const sound = new Soundscape();
sound.enabled = settings.sound;
sound.setVolumes(levels());
const introVolume = new IntroVolume({ get: () => settings, set: setSound });
gate(introVolume.el);
addEventListener('keydown', () => sound.start());
mouseKeys();
addEventListener('pointerdown', () => sound.start());
const savedLook = store.get('look', null);
const remoteLook = connect();
trackFunnel(remoteLook);
const cloudSave = remoteLook.then(startSaves);
const firstRun = needsOnboarding(savedLook);
let draft = { ...(savedLook || randomLook()), name: shellName() || savedLook?.name || '' };
let drafted = false, booted = false, selfie = false, started = false;
const myLook = () => (booted ? avatar.look : draft);
const tips = new Tips(openGuide);
const phone = new Phone({
  root: $('phone'),
  place: 'UBC',
  name: () => myLook().name,
  look: myLook,
  rename,
  setFun: (on) => raceMode.set(on),
  pov: () => !!VIEWS[cam.view].fp,
  setPov: (fp) => setOption('view', fp ? VIEWS.findIndex((v) => v.fp) : VIEWS[cam.view].fp ? nextView(VIEWS, cam.view, TOUCH) : cam.view),
  dressRandom: () => updateLook(starterLook(myLook().name)),
  onboardPath,
  play: () => start(true),
  isOut: () => held?.active === 'phone',
  shortcutBusy: () => mp.chat.isOpen || focused() || clubs.busy,
  putAway: () => held.close(),
  noted: tabIcon.waiting,
  buzz: (n) => {
    const b = $('phone-btn');
    b.querySelector('.hud-dot').hidden = !n;
    if (!n) return;
    b.classList.remove('buzz');
    void b.offsetWidth;
    b.classList.add('buzz');
  },
});
const notices = new Notices({ phone, el: $('toast'), toast, out: () => held?.active === 'phone', phoneEsc: () => held.esc, open: (app, topic) => (openPhone(app, false, topic), held.active === 'phone'), ready: () => state === 'play', hudFree: () => state === 'play' && !document.hidden && hud.uiOn && atEase() && !notices.live && $('toast').hidden && $('hud').checkVisibility({ visibilityProperty: true }) });
const shownName = () => (account.online && account.name) || myLook().name;
const askNameInPlay = nameGate({ name: shownName, rename, ready: () => started });
onAccount(askNameInPlay);
phone.setClock(clockLabel(gameNow().hour), weatherAt(serverClock.now()), '', gameNow().hour);
const wardrobe = new Wardrobe({ load: () => saves.get('wardrobe', null), save: (d) => saves.set('wardrobe', d), unlocked: (o) => { notices.post({ icon: 'shirt', label: 'Outfit unlocked', text: o.name, line: ['Outfit unlocked: ', { text: o.name, intent: 'prize' }], open: ['look'], acts: [{ label: 'Closet', open: ['look'] }] }); charLook.sync(); } });
const ring = new RingLight();
let backdrop = null;
const charLook = lookApp({ look: myLook, update: updateLook, rename, selfie: (on) => { selfie = on; }, wardrobe, closet: () => economy().closet, wearLocal: (L) => booted && avatar.setLook(L), light: (k) => ring.set(k), drop: (c) => backdrop?.set(c) });
phone.addApp(charLook);
$('phone').hidden = false;
if (firstRun) phone.onboard(!!shellName());
else phone.lockscreen();
new ControlsPanel($('keybinds'));
onLoaderText((t) => phone.setStatus(t, false));
await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, logarithmicDepthBuffer: true, powerPreference: 'high-performance' });
hostRoom(renderer);
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.info.autoReset = false;
bootGL(renderer);
countUploads(renderer.getContext());
const post = new PaintPost(renderer);
const resizePost = (scale = quality.scale) => {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  post.setSize(size.x, size.y, scale);
};
const quality = new Quality(renderer, resizePost, QUALITY.scale);
const frameBench = new FrameBench(renderer), gpuTime = new GpuTime(renderer);
quality.setCap(settings.fpsCap);
quality.onFloor = () => Object.assign(QUALITY, floorView(QUALITY), { rev: QUALITY.rev + 1 });
resizePost();
setTextures(bakeTextures(renderer));
await breathe();
applyLook(settings.look, renderer, post);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(BASE_FOV, innerWidth / innerHeight, 0.1, 7000);

bootMark('startup');
const [[data, lots], , bakedMap] = await Promise.all([loadWorldData(district), loadTerrain(district.terrain), loadMap(district.map, { overview: !LEAN && !IOS_BOOT }), loadChunkIndex(district)]);
hubViewData(data);
data.lots = lots;
const trafficPlanned = primeTraffic(data);
bootMark('fetch+parse');
await new Promise((r) => setTimeout(r, 30));

plantRealTrees(data, nearLine);
prepareArchery(data);
const farmPlan = prepareFarm(data);
await bootStep('prepare data');
keepClear([...stormKeep(), ...raceKeep()]);
const world = await buildWorld(data, renderer);
scene.add(world.group);
const underwater = DIVE_OPEN ? new Underwater({ scene, post, dry: () => rig.mode === 'fp' && (!!P.driving || !!cabin.view()) }) : null;
const physics = new Physics(data);
await bootStep('physics');
for (const run = drawnColliders(world.drawn, physics); pumpDrawn(run, 12); ) await breathe();
await bootStep('drawn colliders');
if (world.fountain) physics.extra.push(world.fountain);
physics.extra.push(world.pools);
const wake = new Wake(scene);
const charters = new Charters({ scene, wake });
physics.extra.push(charters);
const ships = new Ships({ scene, wake });
physics.extra.push(ships);
const devQuery = new URLSearchParams(['localhost', '127.0.0.1'].includes(location.hostname) ? location.search : '');
const crafts = CRAFT_OPEN || devQuery.has('craft') ? new Crafts({ scene }) : null;
if (crafts) physics.extra.push(crafts);
const surface = new Surface(data);
const splash = new Splash(scene);
useStorefronts(world.storefronts);
const interiors = new Interiors(data, world, physics, scene);
await interiors.loadTextures(renderer);
await bootStep('interiors');
const sky = new Sky(scene);
const skyEvents = new SkyEvents({ sky, sound });
const lightPool = new LightPool(scene);
const intro = new IntroCam({ reveal });
hubViewHook(intro);
const shore = addNorthShore({ data, scene, ridge: sky.ridgeUniforms });
await bootStep('sky/shore');
const mapTiles = new MapTiles(bakedMap ? { baked: bakedMap } : { whole: drawMap(data, MAP_SCALE) });
await bootStep('map image');
const minimap = new Minimap($('minimap'), mapTiles);
minimap.northUp = store.get('northUp', false);
new Cash($('cash'));

const places = placeIndex();
for (const p of farmPlan?.places || []) places.add(p);
addMapPlaces(places, data, world);
for (const list of [CLUB_PLACES, VENUES_OPEN ? VENUE_PLACES : [], REC_PLACES, FESTIVAL_PLACES, MEET_PLACES]) for (const p of list) places.add(p);
addShopPlaces(places, world, physics);
places.sort();
const [FOUNTAIN] = places.resolve([['Martha Piper Fountain', 'Martha Piper Fountain']]);
const SPAWNS = places.resolve(SPAWN_POINTS);
const { waterAt, inWater, openGround } = groundQueries(data, physics);
const spawnPoint = (list = SPAWNS) => pickSpawn(list, { x: busStops.hub.x, z: busStops.hub.z, label: busStops.hub.name }, physics, openGround);
const feedback = new Feedback({
  can: () => state === 'play' && phone.screen !== 'onboard' && !knockcam.active,
  context: () => ({
    tier: resolvedTier(graphics),
    gpu: gpuName(renderer.getContext()),
    state: [state, P.driving ? 'drive' : P.riding ? 'ride' : P.swimming ? 'swim' : 'foot', interiors.inside && 'interior', held.active].filter(Boolean).join(' '),
    place: [$('location-name').textContent, $('location-sub').textContent].filter(Boolean).join(', '),
    room: mp.net.room,
    pos: [P.pos.x, P.pos.y, P.pos.z],
  }),
  opened: () => keys.clear(),
  closed: () => lockIfFree(),
  toast: (text) => toast(text),
});
const engaged = {
  indoors: () => !!interiors.inside,
  fishing: () => !!fishing.equipped,
  club: () => !!clubs.busy,
  seated: () => !!seats.sitting || cabin.seated,
  craft: () => cabin.seated,
  seatNear: () => !!seats.prompt,
  gear: () => !!clubGear.active,
  fight: () => fight.active,
  driving: () => !!P.driving,
  helm: () => helm.on != null,
  vehicleNear: () => vehicleFirst(),
  table: () => !!clubs.table,
  held: () => !!held?.active && !held.free,
  parcel: () => !!parcels?.busy,
  study: () => !!study.active,
  sport: () => !!sports.held,
  poster: () => posters.busy,
  realm: () => (!!realm.inside || !!realm.fading || !!realm.pending) && !hubs.busy,
  hub: () => hubs.busy,
  feedback: () => feedback.open,
  paint: () => painter.busy,
  lift: () => interiors.riding,
};
const busyWith = (...ids) => () => ids.some((id) => engaged[id]());
const focused = () => engaged.feedback() || engaged.paint() || engaged.table() || engaged.held() || engaged.parcel() || busStops.open || knockcam.active || fishing.state === 'reel' || fishing.board.open || lobbies.open || !!posters.viewing || quests.talking;
let focusView = false;

const busStops = new BusStops({
  scene, player: null, sound, toast, open: openGround, stops: data.stops, trees: data.trees, roads: data.roads,
  load: saves.get('busstops', []), save: (list) => saves.set('busstops', list), onReplace: (fn) => saves.onReplace('busstops', fn),
  shortcutBusy: () => mp.chat.isOpen,
  busy: busyWith('indoors', 'fishing', 'club', 'seated', 'table', 'held', 'parcel', 'gear', 'fight', 'driving', 'study', 'sport', 'realm', 'hub'),
  resume: () => lockPointer(),
  arrive: (at) => { teleport(at.x, at.z, true); P.heading = at.heading; cam.yaw = at.heading + Math.PI; },
});
for (const p of busStops.places) places.add(p);
places.sort();
const MAX_MOVE = 0.3;
const savedAt = store.get(district.spot, null);
const recovered = takeResume();
const resumeAt = recovered || (savedAt && [savedAt.x, savedAt.z, savedAt.heading].every(Number.isFinite) ? savedAt : null);
const residencesOn = RESIDENCES_OPEN || devQuery.has('residences');
const postersOn = POSTERS_OPEN || devQuery.has('posters');
const fightZone = () => fight.area;
setPosters(postersOn);
const spawnAt = (residencesOn && homeSpawn(recovered)) || (resumeAt && openGround(resumeAt.x, resumeAt.z) ? resumeAt : (resumeAt && inWater(resumeAt.x, resumeAt.z) && nearestOpen(resumeAt.x, resumeAt.z, openGround)) || spawnPoint(places.resolve(FIRST_SPAWN)));
const P = {
  pos: new THREE.Vector3(spawnAt.x, heightAt(spawnAt.x, spawnAt.z) + GROUND, spawnAt.z),
  vel: new THREE.Vector3(),
  heading: spawnAt.heading,
  grounded: true,
  crouch: 0,
  slide: 0,
  riding: false,
  climbing: false,
  climbSide: 0,
  wallrun: 0,
  swimming: false,
  air: 0,
  groundY: 0,
  onTerrain: true,
  kind: 'pave',
  water: null,
  vis: 0,
  dip: 0,
  dipV: 0,
  splashClock: 0,
  posed: null,
};
busStops.ctx.player = P;
const posters = postersOn ? new Posters({ scene, camera, player: P, trace: (a, b) => clubGear.world.trace(a, b), room: () => mp.net.room, editor: openPosterEditor, toast, tips, sound, busy: () => P.riding || P.swimming || busyWith('indoors', 'fishing', 'club', 'seated', 'gear', 'fight', 'driving', 'table', 'held', 'parcel', 'study', 'sport', 'realm', 'hub')(), seen: () => phoneEarned.grant('posters'), shortcutBusy: () => mp.chat.isOpen }) : NO_POSTERS;
const CAM_PITCH = 0.28;
const cam = { yaw: spawnAt.heading + Math.PI, pitch: CAM_PITCH, view: 0, shoulder: 1, fpView: false, ads: 0, lastMouse: 0 };
const aboard = new Aboard({ charters, ships, player: P, turn: (d) => { cam.yaw += d; } });
const drone = new Drone({ player: P, rig: () => rig });
const VIEWS = [
  { name: 'Close', dist: 4.2, side: 0.55, noTouch: true },
  { name: 'Wide', dist: 8.5, side: 0.2 },
  { name: 'Drone', dist: 32, side: 0, minPitch: 0.75 },
  { name: 'First person', fp: true },
];
cam.view = startView(VIEWS, Math.max(0, Math.min(VIEWS.length - 1, settings.view | 0)), TOUCH);

const remote = await Promise.race([remoteLook, new Promise((r) => setTimeout(r, 2000, null))]);
await breathe();
if (remote) {
  store.set('look', remote);
  if (!drafted) draft = shellName() ? { ...remote, name: shellName() } : remote;
  if (account.confirmedLook) {
    store.set('profile', { ...store.get('profile', null), onboarded: store.get('profile', null)?.onboarded ?? Date.now() });
    if (firstRun) phone.lockscreen();
  }
}
const askName = () => { if (!started && phone.screen === 'lock' && placeholderName(shownName())) phone.askName(); };
askName();
remoteLook.then(askName).then(askNameInPlay);
const avatar = new Avatar(draft);
ring.attach(avatar);
backdrop = new Backdrop(scene);
avatar.floorAt = (x, z, y) => {
  const h = heightAt(x, z), g = physics.groundAt(x, z, y + 0.4, h);
  return g === h ? g + surface.at(x, z).y : g;
};
if (savedLook && avatar.look.name !== savedLook.name) store.set('look', avatar.look);
booted = true;
scene.add(avatar.root);
const bikeMesh = makeBike();
scene.add(bikeMesh);
bikeMesh.rotation.order = 'YXZ';
const flashlight = new Flashlight(scene);
precompile(renderer, scene, camera, { shadows: !!QUALITY.shadows, target: post.scene });
await breathe();
guardKeys({ canvas, inWorld: () => state !== 'intro' });
const lookDir = new THREE.Vector3();
const bike = { pos: new THREE.Vector3(spawnAt.x, 0, spawnAt.z).addScaledVector(right(spawnAt.heading), 1.6), heading: spawnAt.heading, speed: 0, lean: 0, pitch: 0, out: false };
bike.pos.y = heightAt(bike.pos.x, bike.pos.z) + GROUND;
physics.resolve(bike.pos, 0.6, 1.2);
const clubGear = new ClubGear({
  scene, camera, canvas, cam, player: P, avatar, physics, buildings: world.buildings, sound, toast,
  look: () => avatar.look,
  aimMode: () => settings.aim,
  state: () => state,
});
const fight = new BallFight({
  scene, camera, canvas, cam, player: P, avatar, physics, buildings: world.buildings, sound, toast, tips,
  state: () => state,
  busy: () => engaged.realm() || engaged.hub() || engaged.club() || engaged.table() || engaged.study(),
  inside: () => !!interiors.inside,
  teleport: (x, z) => teleport(x, z, true),
  track: (place) => marks.track(place),
});
world.crowd.attach({ gear: clubGear, physics, sound });

const beaconMat = new THREE.MeshBasicMaterial({ color: '#f2a900', transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
let state = 'intro', booting = true;
let handbook = null, held = null, parcels = null, painter = NO_PAINTER;
const keys = new Set();
let jumpPressed = false;
let crouchPressed = false;
const devHour = devQuery.has('time') ? Number(devQuery.get('time')) : null, devWeather = devQuery.get('weather'), devSeason = parseSeason(devQuery.get('season')), devSnow = devQuery.has('snow') ? Number(devQuery.get('snow')) : devWeather ? +(devWeather === 'snow') : null;
function toast(text, ms = 2600, intent, track) {
  const el = $('toast');
  fillToast(el, text, intent);
  if (track) trackOffer.attach(el, track, () => { el.hidden = true; });
  el.hidden = false;
  autoclose(el, ms, () => { el.hidden = true; });
}

const study = new Study({
  player: P, avatar, toast,
  clock: () => phone.el.clock.textContent,
  refuse: () => state !== 'play' ? 'Not now'
    : P.driving || P.riding ? 'Get off first'
    : P.swimming || P.water != null || inWater(P.pos.x, P.pos.z) ? 'Not in the water'
    : (P.seat || seats.sitting) && P.seat?.desk == null ? 'Stand up first'
    : !P.grounded || P.climbing ? 'Find solid ground'
    : !P.onTerrain && !interiors.inside ? 'Sit on the ground'
    : clubs.table || clubs.busy || fishing.equipped || clubGear.active || fight.active || parcels?.busy || busStops.open ? 'Finish what you are doing first' : null,
  desk: () => (P.seat?.desk != null ? P.seat.desk - P.pos.y : null),
  begin: (resumed) => {
    held.close();
    keys.clear();
    if (resumed && state === 'intro') start();
  },
  end: () => lockIfFree(),
});

if (account.signedIn) phone.notify(account.email ? 'Signed in as ' + account.email : 'Signed in');
else if (account.linkError) phone.notify('That sign-in link has expired or was already used.');

onWallet((cents, gain, source) => { if (gain > 0) phone.paid(gain, source); });

await versionReady;
await Promise.race([cloudSave, new Promise((r) => setTimeout(r, 3000))]);
await breathe();
const mp = new Multiplayer({ build: build.sha ? [build.sha, build.built] : null, scene, look: avatar.look, enabled: settings.multiplayer, chat: settings.chat, unfiltered: settings.unfiltered, announce: settings.announce, feed: settings.feed, notify: (t) => phone.notify(t), toast, joined: (t, friends) => notices.show(joinNote(social, t, friends)), tips, onChatClose: lockIfFree });
const net = mp.net;
const helm = new Helm({ charters, ships, aboard, player: P, avatar, net, clock: () => serverClock.now(), toast, tips, hint: () => K.hint('interact') });
net.on('hull', (d, from) => { if (!from) helm.heard(d, serverClock.now()); });
const sonar = new Sonar({ corner: $('corner'), holding: () => helm.on != null, tips, touch: TOUCH });
net.on('sonar', (d, from) => { if (!from) sonar.heard(d); });
net.on('wall', (at, from) => { if (!from && Array.isArray(at)) teleport(at[0], at[2], true); });
net.on('hulls', (d, from) => { if (!from && Array.isArray(d)) for (const r of d) helm.heard(r, serverClock.now()); });
net.on('up', () => helm.reset());
const cabin = crafts ? new Cabin({ crafts, world: crafts.env = new CraftWorld({ trees: data.trees, physics, poses: crafts.poses, players: () => craftBodies() }), pilot: null, player: P, avatar, net, clock: () => serverClock.now(), toast, tips, hint: () => K.hint('interact'), swapHint: () => K.hint('passenger'), teleport, openGround, nearestOpen, turn: (d) => { cam.yaw += d; } }) : NO_CABIN;
if (crafts) cabin.ctx.pilot = new Pilot({ crafts, world: crafts.env, net, clock: () => serverClock.now() });
cabin.warm();
net.on('craft', (d, from) => { if (!from && Array.isArray(d)) cabin.heardCraft(d, serverClock.now()); });
net.on('crafts', (d, from) => { if (!from && Array.isArray(d)) for (const r of d) cabin.heardCraft(r, serverClock.now()); });
net.on('crew', (d, from) => { if (!from) cabin.heardCrew(d, serverClock.now()); });
net.on('cabin', (d, from) => { if (!from) cabin.heardBack(d); });
net.on('up', () => cabin.reset());
function craftBodies() {
  const out = (craftBodies.list ||= []);
  out.length = 0;
  for (const p of mp.net.peers.values()) if (p.state && p.state.drive?.[1] !== CABIN) out.push(p.state);
  if (!cabin.seated) out.push(P.pos);
  return out;
}
const rapture = residencesOn ? new Rapture({ scene, net, self: () => avatar, avatarOf: (id) => mp.players.avatarOf(id) }) : null;
const realm = residencesOn ? new Realm({ scene, player: P, cam, physics, net, toast, ready: () => state === 'play', keep: () => [avatar.root, lightPool.halos, lightPool.pools, highlight.rim, highlight.shape, ...(rapture?.objects ?? []), ...(hubs.busy ? interiors.riders : [])], teleport: (x, z) => teleport(x, z, true), spot: (at) => { spot = at; saveSpot(); } }) : NO_REALM;
const hubs = residencesOn ? new Hubs({ interiors, realm, net, renderer, scene, camera, player: P, glass: world.nestGlass, get seats() { return seats; }, toast, tips, teleport: (x, z) => teleport(x, z, true), hour: hourSetting, busy: busyWith('fishing', 'club', 'seated', 'gear', 'fight', 'driving', 'table', 'held', 'parcel', 'study', 'sport') }) : NO_HUBS;
interiors.shut = (id) => !!hubs.hubOn(id);
const voice = new Voice({ net, players: mp.players, sound, settings, toast, me: $('voice-me') });
fight.attachNet(net, mp.players);
const inviteLanding = new InviteLanding({ room: () => net.room, at: () => [P.pos.x, P.pos.z], toast, land: (at) => { teleport(at.x, at.z, true); P.heading = at.heading; cam.yaw = at.heading + Math.PI; } });
const hud = new Hud({ mp, player: P, avatar, settings, save: () => store.set('settings', settings), state: () => state, mark: markPeer, onUi: (on) => cinematic.changed(on) });
const social = new Social({ where: () => (state === 'intro' ? null : { room: net.status === 'off' ? null : net.room, x: P.pos.x, z: P.pos.z, away: document.hidden, hub: hubs.zone }) });
social.listen('events', refreshEvents);
const roster = roomList(net);
const whois = knownPeople({ net, social, list: roster, me: () => P.pos });
const friendMarks = new FriendMarks({ social, net, player: P, camera, ground: heightAt, layer: $('labels'), hud: $('hud'), state: () => state });
mp.players.isFriend = (code) => social.isFriend(code);
mp.me = () => social.code;
setRoom(mp.net.room);
const lobbies = residencesOn ? new Lobbies({ scene, player: P, toast, sound, mapTiles, resume: () => lockPointer() }) : NO_LOBBIES;
const fishing = new Fishing({ renderer, scene, camera, canvas, cam, player: P, deck: () => (aboard.on ? { speed: aboard.speed() } : null), hull: (x, z) => ships.topAt(x, z), avatar, interiors, clubGear, sound, toast, tips, net, chat: mp.chat, players: mp.players, mapTiles, areas: data.areas, coast: data.bounds, ambush: devQuery.has('ambush'), fabled: devQuery.has('fabled'), state: () => state, look: () => avatar.look, weather: weatherKind, resume: () => lockPointer() });
const restore = new Restore({ charters, fishing, teleport, openGround, face: (h) => { P.heading = h; cam.yaw = h + Math.PI; } });
net.on('aboard', (d, from) => { if (!from) restore.heard(d); });
await breathe();
const fungi = new Fungi({ renderer, scene, player: P, interiors, physics, surface, sound, toast, net, chat: mp.chat, areas: data.areas, roads: data.roads, trees: data.trees, weather: weatherKind });
const farming = new Farming({ renderer, scene, camera, player: P, interiors, physics, surface, trees: data.trees, farmRing: farmPlan?.ring ?? [], open: openGround, sound, toast, tips, net, chat: mp.chat, weather: weatherKind, busy: busyWith('club', 'fishing', 'gear', 'fight', 'seated', 'seatNear', 'driving', 'vehicleNear', 'table', 'held', 'parcel', 'study', 'sport', 'realm', 'hub'), spawnWine: (spawn) => fungi.spawnCultivated(spawn), held: () => carry.entry, interactHint: () => K.hint('interact'), plantHint: () => K.hint('plant') });
const seats = new Seats({ player: P, avatar, physics, interiors, sound, state: () => state, get clubs() { return clubs; }, get fishing() { return fishing; }, vehicleDist: () => drive.dist, bikeNear: () => bike.out && Math.hypot(bike.pos.x - P.pos.x, bike.pos.z - P.pos.z) < 2.8 && Math.abs(bike.pos.y - P.pos.y) < 1.5 });
const tracker = new QuestTracker();
const raceHud = new RaceHud({ tracker, camera });
const clubs = new Clubs({ raceHud, raceMode, scene, camera, player: P, physics, clubGear, fishing, sound, toast, tips, net, chat: mp.chat, mapTiles, state: () => state, phoneEsc: () => held?.active === 'phone' ? held.esc : null, yields: () => !!P.driving, avatar, cam, interiors, seats, hour: hourSetting, dress: updateLook });
const farm = new Farm({ plan: farmPlan, world, scene, camera, player: P, interiors, sound, toast, state: () => state, busy: busyWith('club', 'fishing', 'gear', 'fight', 'seated', 'seatNear', 'driving', 'vehicleNear', 'table', 'held', 'parcel', 'study', 'sport', 'realm', 'hub'), bikeNear: () => bike.out && !P.riding && Math.hypot(bike.pos.x - P.pos.x, bike.pos.z - P.pos.z) < 2.8 && Math.abs(bike.pos.y - P.pos.y) < 1.5 });
const shops = new Shops({ scene, camera, player: P, open: openGround, mapTiles, sound, tips, weather: weatherKind, state: () => state, rodBought: (rod) => fishing.bought(rod), busy: busyWith('club', 'fishing', 'gear', 'fight', 'seated', 'driving', 'table', 'held', 'parcel', 'study', 'sport', 'realm') });
const shopStaff = new ShopStaff({ scene, camera, player: P, talk: () => !!hubs.inside, state: () => state }, interiors);
const hubFolk = new HubFolk({ scene, camera, player: P, held: (i) => !!hubs.seating?.held(i), state: () => state }, interiors);
const quests = new Quests({ scene, camera, player: P, toast, tips, tracker, job: () => courier.job, inside: () => !!hubs.inside, state: () => state, hud: $('hud'), touch: TOUCH, look: myLook, release: () => { keys.clear(); touch?.reset(); }, lock: lockPointer, sees: (a, b) => physics.segmentBlocked(a, b) >= 0.98, interrupts: () => (held.active ? 'held' : knockcam.active ? 'knock' : null), busy: () => focused() || mp.chat.isOpen }, interiors);
const carry = new Carry({ avatar, models: fishing.models, net, players: mp.players, toast, busy: () => P.riding || P.swimming || busyWith('driving', 'gear', 'fight', 'table', 'fishing', 'club', 'held', 'parcel', 'study', 'sport')() });
const sports = new Sports({ scene, camera, canvas, venues: world.venues, mapTiles, player: P, avatar, avatarOf: (id) => mp.players.avatarOf(id), clearHands: () => carry.putAway(), net, selfId: net.selfId, peers: () => mp.net.peers.values(), sound, toast, tips, nearbyScores: () => !study.active && !notices.live, water: inWater, state: () => state, busy: busyWith('indoors', 'fishing', 'club', 'seated', 'gear', 'fight', 'driving', 'table', 'held', 'parcel', 'study', 'realm', 'hub') });
const emotes = new Emotes({ hud: $('hud'), avatar, net, tips, playing: () => state === 'play', busy: () => P.riding || P.swimming || P.climbing || busyWith('driving', 'fishing', 'club', 'seated', 'gear', 'fight', 'table', 'held', 'parcel', 'study', 'sport', 'lift')() });
for (const p of [...shops.places, ...sports.places]) places.add(p);
places.sort();
const shoreKeep = [
  ...Object.values(ZONES).filter((z) => z.at).map((z) => [...z.at, 10]), ...[...SHOPS, ...CARTS].map((s) => [...s.at, 9]), [...FEST.at, 36], ...DERBY_KEEP,
  [...TRAIL6.fire, 12], [...TRAIL6.path[0], 16], ...TRAIL6.path.map((p) => [...p, 3]),
], southKeep = shops.list.map((s) => [s.x, s.z, 9]);
const shoreDressing = new THREE.Group();
scene.add(shoreDressing);
let beaches = null, southShore = null;
function dressShore() {
  if (beaches) return;
  beaches = addBeaches(data, shoreDressing, shoreKeep);
  southShore = addSouthShore(shoreDressing, southKeep);
  if (renderer.extensions.has('KHR_parallel_shader_compile')) renderer.compileAsync(shoreDressing, camera, scene);
}
const prints = new Footprints(scene);
tips.watch({ playing: () => state === 'play', quiet: () => focused() || !!held?.active || mp.chat.isOpen || clubs.busy || drone.on || !!study.active, hold: () => raceHud.racing || !!cinematic.el, onFoot: () => !P.driving && !P.riding, pos: () => P.pos, settings, now: { running: () => P.sprinting && P.grounded && !P.driving && !P.riding, sliding: () => !!trav.slide, carNear: () => engaged.vehicleNear(), home: () => units.inside, scooting: () => !!drive.scoot, scootFast: () => !!drive.scoot && drive.speed > drive.scoot.C.wall.enter, bikeCallable: () => !TOUCH || bikeCallable(), software: () => !TOUCH && !!gpuProbe()?.software }, host: () => $('tip-stack') });
const meets = new Meets({ raceHud, raceMode, scene, data, player: P, physics, bike, cam, views: VIEWS, sound, toast, tips, net, mapTiles, state: () => state });
const valet = new Valet({ scene, camera, player: P, toast, sound, tips });
const lines = new ParkourLines({ raceHud, raceMode, scene, physics, player: P, cam, sound, toast, tips, net, mapTiles, places, fun: () => settings.fun, state: () => state });
K.context(() => ({ table: engaged.table(), driving: !!P.driving, gear: !!clubGear.active, rod: engaged.fishing(), study: study.active, camera: drone.on, wheel: emotes.open, pingwheel: pingWheel.open, lobby: !!meets.lobby || !!lines.lobby, poster: !!posters.placing, decor: decor.editing, home: units.keyed }));
dismissable($('toast'), undefined, false);
dismissable($('race-card'), () => raceHud.close());
const props = new Props({ scene, camera, sound });
const drive = new Driving({
  props,
  player: P, avatar, physics, clubGear, sound, toast, bail: () => trav.bail(), vehicles: world.vehicles, water: waterAt, splash, wake, open: (x, z) => !inWater(x, z), surface: (x, z) => surface.at(x, z).kind,
  busy: busyWith('indoors', 'fishing', 'club', 'seated', 'table', 'held', 'parcel', 'study', 'sport', 'realm', 'hub'),
  rod: () => (fishing.equipped ? { yaw: cam.yaw + Math.PI } : null),
  riders,
  players: mp.players,
  view: () => facing(camera, aim),
  selfId: net.selfId,
  send: (type, data, to) => net.send(type, data, to),
  moored: (x, z) => charters.near(x, z, MOOR) || ships.near(x, z, MOOR),
  locked: () => meets.seatLocked,
});
const clearCourse = new ClearCourse({ vehicles: world.vehicles, racers: () => meets.racers(), mine: () => drive.it });
await trafficPlanned;
await breathe();
const traffic = new Traffic({ scene, data, vehicles: world.vehicles, busy: busyAt, riders, sound, ghost: () => meets.ghost() || lines.ghost() });
drive.ctx.kinematic = () => traffic.moving();
busStops.ctx.next = (x, z) => traffic.next(x, z, serverClock.now());
net.on('veh', (d) => drive.placed(d));
net.on('sunk', (d) => drive.sunk(d));
mp.players.seatOf = (d) => drive.seatOf(d);
mp.players.cabinOf = (d) => cabin.seatOf(d);
mp.players.indoors = (x, y, z) => !!interiors.stateAt(x, y, z);
mp.players.carOf = (id) => drive.driven(id);
mp.players.deskOf = (s) => hubs.seating?.deskAt(s.x, s.y, s.z) ?? null;
net.on('seat', (d, from) => drive.claim(d, from));
const garage = new Garage({ net, hud: $('hud'), vehicles: world.vehicles, drive, player: P, toast, sound, roads: () => data.roads, callBike: () => callBike(), indoors: () => engaged.realm() || !!interiors.inside });
let spot = null;
const saveSpot = () => { if (spot) store.set(district.spot, spot); };
setInterval(() => {
  if (state === 'play' && P.grounded && !P.driving && !P.seat && !P.swimming && !interiors.inside && !engaged.realm() && !engaged.hub() && openGround(P.pos.x, P.pos.z)) spot = { x: Math.round(P.pos.x * 10) / 10, z: Math.round(P.pos.z * 10) / 10, heading: Math.round(P.heading * 100) / 100 };
  saveSpot();
}, 2000);
addEventListener('pagehide', saveSpot);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveSpot(); });
const bikeDist = () => bike.out ? Math.hypot(bike.pos.x - P.pos.x, bike.pos.z - P.pos.z) : Infinity;
const vehicleFirst = () => !P.riding && drive.dist < Infinity && !(bikeDist() < 2.8 && bikeDist() < drive.dist);

function setState(next) {
  if (next !== state) keys.clear();
  state = next;
  if (next !== 'play') held?.close();
  $('hud').hidden = next === 'intro';
  document.body.classList.toggle('intro', next === 'intro');
  if (next === 'play') tabIcon.play();
  if (next === 'play' && !busStops.open && !held?.active) lockPointer();
  else unlockPointer();
}

function lockIfFree() {
  if (state === 'play' && !busStops.open && !held?.active && !engaged.table()) lockPointer();
}

function openPhone(app, direct = false, topic) {
  if (state !== 'play') return;
  if (!app && calls.call) app = 'call';
  else if (!app && coinFlip.cur?.dir === 'in' && coinFlip.cur.phase === 'ask') app = 'flip';
  else if (!app && party.invites.size && !party.id) app = 'party';
  if (app) phone.openApp(app, topic, direct);
  else if (!phone.follow()) phone.home();
  if (held.open('phone')) phone.seen();
}

/** onboarded: called by the phone once the player has a name, or by tools; anything else waits while the onboarding is up. */
function start(onboarded = false) {
  if (state !== 'intro' || (phone.screen === 'onboard' && !onboarded)) return;
  started = true;
  dressShore();
  store.set('profile', { ...store.get('profile', null), onboarded: store.get('profile', null)?.onboarded ?? Date.now() });
  store.set('look', avatar.look);
  saveProfile(avatar.look);
  if (phone.screen === 'onboard') phone.saveStarterIdentity();
  net.setPlaying(true);
  onEvents(eventShouts(mp.chat, notices));
  refreshEvents();
  touch?.fullscreen();
  held.close();
  if (phone.screen === 'onboard') phone.lockscreen();
  world.near.settle(P.pos);
  setState('play');
  fitView();
  $('backdrop').classList.add('gone');
  setTimeout(() => $('backdrop').remove(), 1200);
  fadeCredits(5000);
  sound.enterWorld();
  const notes = keyNotices.splice(0);
  if (notes.length) toast(notes.join(' '), 6000);
  askNameInPlay();
}

function openGuide(topic = tips.active) {
  if (state !== 'play' || study.active || knockcam.active || photo.active || mp.chat.isOpen) return;
  if (!held.open('phone')) return;
  if (busStops.open) busStops.close(true);
  tips.hide();
  phone.openApp('tips', topic);
  phone.seen();
}

function lockPointer() {
  if (TOUCH || study.active) return;
  try {
    const r = canvas.requestPointerLock?.();
    r?.catch?.(() => {});
  } catch {}
}

document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement && held?.active) held.close();
});
setEscBase(() => { if (state === 'play') openPhone('settings', true); });
let worldDown = null;
addEventListener('mousedown', (e) => {
  if (state !== 'play' || !held?.active || e.target !== canvas || held.objs.get(held.active).clicks) return;
  e.stopPropagation();
  if (held.free) worldDown = { x: e.clientX, y: e.clientY };
  else held.close();
}, true);
addEventListener('mouseup', (e) => {
  if (worldDown && held.free && Math.hypot(e.clientX - worldDown.x, e.clientY - worldDown.y) < 5) held.close();
  worldDown = null;
});

const quick = new QuickCursor({ lock: lockPointer, canLock: () => state === 'play' && !study.active && !held?.active && !busStops.open && !mp.chat.isOpen && !knockcam.active && !engaged.table() });

canvas.addEventListener('click', () => {
  if (state !== 'play' || busStops.open || engaged.table() || held.active || document.pointerLockElement) return;
  quick.free = false;
  quick.relock();
});

let dragLook = null;
canvas.addEventListener('pointerdown', (e) => { if (state === 'play' && !study.active && !document.pointerLockElement && !engaged.table() && (!held.active || held.free)) dragLook = { x: e.clientX, y: e.clientY }; });
addEventListener('pointerup', () => { dragLook = null; });
addEventListener('mousemove', (e) => {
  if (state !== 'play') return;
  let dx = 0, dy = 0;
  if (document.pointerLockElement === canvas) {
    dx = e.movementX; dy = e.movementY;
  } else if (dragLook) {
    dx = e.clientX - dragLook.x; dy = e.clientY - dragLook.y;
    dragLook = { x: e.clientX, y: e.clientY };
  } else return;
  turnCamera(dx, dy, 0.0024, settings.lookSens);
});

function droneInput() {
  const s = touch ? touch.move : { x: 0, y: 0, sprint: false }, on = (id) => (K.held(keys, id) ? 1 : 0), unit = (v) => THREE.MathUtils.clamp(v, -1, 1);
  return { fwd: unit(on('forward') - on('back') + s.y), side: unit(on('right') - on('left') + s.x), up: on('jump') - on('crouch'), fast: !!(on('sprint') || s.sprint), roll: on('rollLeft') - on('rollRight'), zoom: on('zoomIn') - on('zoomOut') };
}

function turnCamera(dx, dy, k, sens) {
  const { yaw, pitch } = lookDelta(dx, dy, k, sens, settings.invertY);
  if (drone.on) return drone.turn(yaw, pitch, 1);
  const mag = rig.firstPerson ? Math.max(1, Math.tan((settings.fov * Math.PI) / 360) / Math.tan((camera.fov * Math.PI) / 360)) : 1;
  const zoom = 1 / (1 + 0.8 * (mag - 1));
  cam.yaw -= yaw * zoom;
  cam.pitch = Math.max(clubGear.active || fight.active || rig.firstPerson ? -1.35 : -0.45, Math.min(1.35, cam.pitch + pitch * zoom));
  cam.lastMouse = performance.now();
}

let partyHud = null;
const isTyping = (e) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target?.tagName);
const dismissFree = () => state === 'play' && !held.active && !busStops.open && !knockcam.active;

addEventListener('keydown', (e) => {
  if (mp.chat.menuKey?.(e)) return e.stopImmediatePropagation();
  if (!opensChat(e, state === 'play' && phone.screen !== 'onboard') || !mp.openChat(chatText(e))) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  keys.clear();
}, true);

addEventListener('keydown', (e) => {
  if (isTyping(e) || !held.active || state !== 'play') return;
  if (phone.app === 'tips' && held.active === 'phone' && (e.code === 'Tab' || (e.target.closest?.('#phone button, #phone summary') && ['Space', 'Enter'].includes(e.code)))) {
    phone.preventButtonRepeat(e);
    e.stopImmediatePropagation();
    return;
  }
  const used = held.keydown(e);
  if (used || e.code === 'Tab') e.preventDefault();
  if (used || !held.free) e.stopImmediatePropagation();
}, true);

const press = new PressHold();
addEventListener('keydown', (e) => {
  if (isTyping(e) || state !== 'play' || focused()) return;
  if (notices.onKey(e, target)) return e.stopImmediatePropagation();
  if (e.repeat || !K.is(e, 'interact') || !target?.act) return;
  e.stopImmediatePropagation();
  if (target.hold) press.down(target, performance.now(), !!e.touch);
  else target.act();
}, true);

addEventListener('keydown', (e) => {
  if (!K.is(e, 'dismiss') || e.repeat || isTyping(e) || !dismissFree()) return;
  if (performance.now() - dismissedAt() < 400 || dismiss() || tips.dismiss()) e.stopImmediatePropagation();
}, true);

addEventListener('keydown', (e) => {
  if (isTyping(e) || state !== 'play') return;
  if (K.is(e, 'tips')) {
    e.preventDefault();
    if (!e.repeat) openGuide();
    return;
  }
  if (busStops.open) return;
  if (K.is(e, 'handbook') && handbook.openKey(e) && held.open('notebook')) {
    e.preventDefault();
    return setState('play');
  }
  if (partyHud?.onKey(e)) return e.preventDefault();
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'AltLeft', 'AltRight'].includes(e.code) || e.altKey) e.preventDefault();
  keys.add(norm(e.code));
  if (e.repeat) return;
  if (K.is(e, 'phone')) return openPhone();
  if (K.is(e, 'players')) {
    e.preventDefault();
    return openPhone('near');
  }
  if (K.is(e, 'jump')) fishing.busy ? fishing.refuseJump() : (jumpPressed = true);
  if (K.is(e, 'crouch')) crouchPressed = true;
  if (K.is(e, 'interact')) {
    if (engaged.lift()) return;
    if (P.driving || vehicleFirst()) drive.press();
    else if (!P.riding && busStops.act()) return;
    else if (P.riding || bikeDist() < 2.8) toggleBike();
    else if (!interiors.act() && !shops.act()) farming.act();
  }
  if (K.is(e, 'plant') && !P.driving && !fishing.busy && !clubs.busy && !clubs.table && !seats.sitting && !clubGear.active && !fight.active) farming.plantSeed();
  if (K.is(e, 'passenger')) {
    if (cabin.seated) cabin.swap();
    else if (P.driving) drive.swap();
    else if (!P.riding && state === 'play') drive.ride();
  }
  if (K.is(e, 'bike') && !engaged.realm() && !engaged.hub()) garage.down();
  if (K.is(e, 'view')) {
    if (rig.indoors) toast('Indoors: first person only', 1200);
    else if (meets.locked) toast('First person for the race', 1200);
    else if (fight.active) toast('First person in fights', 1200);
    else {
      setOption('view', nextView(VIEWS, cam.view, TOUCH));
    }
  }
  if (K.is(e, 'shoulder')) cam.shoulder *= -1;
  if (K.is(e, 'fun') && !clubGear.active && raceMode.set(!settings.fun)) toast('Fun mode ' + (settings.fun ? 'on' : 'off'), 1200);
  if (K.is(e, 'voice')) voice.press();
  if (K.is(e, 'map')) openMap();
  if (K.is(e, 'book') && held.open('inventory')) setState('play');
  if (K.is(e, 'parcels') && held.open('parcels')) setState('play');
  if (K.is(e, 'north')) {
    minimap.northUp = !minimap.northUp;
    store.set('northUp', minimap.northUp);
  }
  if (K.is(e, 'fps')) {
    setOption('fps', (settings.fps + 1) % 3);
    toast('Resource view: ' + devPanel.name, 1000);
  }
  if (K.is(e, 'unstuck') && !engaged.realm() && !engaged.hub()) trav.unstuck();
  if (K.is(e, 'lights') && flashlight.lights()) return;
  if (K.is(e, 'hold') && !P.driving && !P.riding) carry.toggle();
  if (K.is(e, 'ready') && toggleReady()) return;
  if (K.is(e, 'flashlight') && !clubGear.active) flashlight.toggle();
  if (P.driving && K.is(e, 'horn')) drive.horn(true);
});
addEventListener('keyup', (e) => {
  keys.delete(norm(e.code));
  if (e.code === 'AltLeft' || e.code === 'AltRight') e.preventDefault();
  if (K.is(e, 'horn')) drive.horn(false);
  if (K.is(e, 'bike')) garage.up();
  if (K.is(e, 'voice')) voice.release();
  if (K.is(e, 'interact')) press.up(target, performance.now(), e.touchCancelled)?.();
});
let windowFocused = document.hasFocus();
addEventListener('focus', () => { windowFocused = true; });
addEventListener('blur', () => {
  windowFocused = false;
  keys.clear();
  press.cancel();
});

function right(h) {
  return new THREE.Vector3(-Math.cos(h), 0, Math.sin(h));
}

function toggleBike() {
  if (P.riding) {
    P.riding = false;
    bike.out = true;
    bike.pos.copy(P.pos);
    bike.heading = P.heading;
    bike.speed = 0;
    scene.add(avatar.root);
    P.pos.addScaledVector(right(P.heading), -0.9);
    physics.resolve(P.pos, 0.4, 1.7);
    return;
  }
  if (P.swimming) return;
  if (bikeDist() > 2.8 || Math.abs(bike.pos.y - P.pos.y) > 1.5) return;
  P.riding = true;
  P.pos.copy(bike.pos);
  P.heading = bike.heading;
  bike.speed = 0;
  bikeMesh.add(avatar.root);
  avatar.root.position.set(0, 0.11, -0.2);
  avatar.root.rotation.set(0, 0, 0);
}

function callBike() {
  if (P.riding || P.swimming) return;
  bike.out = true;
  bike.pos.copy(P.pos).addScaledVector(right(P.heading), 1.4);
  physics.resolve(bike.pos, 0.6, 1.2);
  bike.pos.y = physics.groundAt(bike.pos.x, bike.pos.z, P.pos.y + 0.5, heightAt(bike.pos.x, bike.pos.z) + GROUND);
  bike.heading = P.heading;
}

function teleport(x, z, outside) {
  hubs.drop();
  if (P.driving) drive.exit();
  const pos = new THREE.Vector3(x, heightAt(x, z) + GROUND, z);
  if (outside) {
    for (let i = 0; i < 4; i++) physics.resolve(pos, 2.5, 1.7);
  }
  const floor = Math.max(heightAt(pos.x, pos.z) + GROUND, SWIM.y);
  pos.y = physics.groundAt(pos.x, pos.z, outside ? floor : 1e4, floor);
  P.pos.copy(pos);
  P.vel.set(0, 0, 0);
  if (P.riding) bike.speed = 0;
  net.travel(pos.x, pos.z);
  setState('play');
}

const lerpAngle = (a, b, t) => {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + d * t;
};

function riders(fn) {
  for (const [id, p] of mp.net.peers) {
    const s = p.state;
    if (!s || s.mode === 'drive' || s.mode === 'sit' || !clearCourse.touches(id)) continue;
    const body = s.mode === 'ride' ? RIDER : PERSON;
    fn(s.x, s.y, s.z, s.vx || 0, s.vz || 0, body.r, body.mass);
  }
}

const struck = new Set();
/** Running into a student faster than this (m/s) knocks them back; slower, you just push past each other. */
const BUMP_KNOCK = 4;
function knocks() {
  if (P.driving || P.seat) return;
  const body = P.riding ? RIDER : PERSON, me = { m: body.mass, vx: P.vel.x, vz: P.vel.z };
  pushPastHosts(P.pos, body.r);
  struck.clear();
  traffic.near(P.pos.x, P.pos.z, 2, (it) => {
    if (P.pos.y < it.y - 1 || P.pos.y > it.y + it.T.H) return;
    const c = boxContact(it, P.pos.x, P.pos.z, body.r + 0.08);
    if (c) impulse(me, { m: it.push, vx: it.vx, vz: it.vz }, c.nx, c.nz, 0.3);
  });
  world.vehicles.near(P.pos.x, P.pos.z, (it) => {
    if (struck.has(it) || P.pos.y < it.y - 1 || P.pos.y > it.y + it.T.H) return;
    struck.add(it);
    const loose = drive.loose.get(it.slot);
    if (!loose && !it.driver) return;
    const c = boxContact(it, P.pos.x, P.pos.z, body.r + 0.08);
    if (!c) return;
    const car = { m: it.T.mass, I: it.T.inertia, vx: loose ? loose.vx : it.vx || 0, vz: loose ? loose.vz : it.vz || 0, w: loose ? loose.spin : 0, rx: c.cx - it.x, rz: c.cz - it.z };
    impulse(me, car, c.nx, c.nz, 0.1);
    if (loose) Object.assign(loose, { vx: car.vx, vz: car.vz, spin: car.w });
  });
  riders((x, y, z, vx, vz, r, m) => {
    const dx = P.pos.x - x, dz = P.pos.z - z, d = Math.hypot(dx, dz), depth = body.r + r - d;
    if (depth <= 0 || d < 1e-4 || Math.abs(P.pos.y - y) > 1.6) return;
    const nx = dx / d, nz = dz / d, share = m / (m + body.mass);
    P.pos.x += nx * depth * share;
    P.pos.z += nz * depth * share;
    impulse(me, { m, vx, vz }, nx, nz, 0.1);
  });
  world.crowd.each((x, y, z, c, kx, kz, r) => {
    const dx = P.pos.x - x, dz = P.pos.z - z, d = Math.hypot(dx, dz), depth = body.r + r - d;
    if (depth <= 0 || d < 1e-4 || Math.abs(P.pos.y - y) > 1.6) return;
    const nx = dx / d, nz = dz / d;
    P.pos.x += nx * depth * 0.5;
    P.pos.z += nz * depth * 0.5;
    world.crowd.shove(c, -nx * depth * 0.5, -nz * depth * 0.5);
    if ((me.vx - kx) * nx + (me.vz - kz) * nz > -BUMP_KNOCK) return;
    const npc = { m: PERSON.mass, vx: kx, vz: kz };
    impulse(me, npc, nx, nz, 0.1);
    world.crowd.knock(c, npc.vx, npc.vz);
  });
  const dx = me.vx - P.vel.x, dz = me.vz - P.vel.z, dv = Math.hypot(dx, dz);
  if (dv < 0.05) return;
  if (P.riding) {
    if (dv < 5) {
      bike.speed += dx * Math.sin(P.heading) + dz * Math.cos(P.heading);
      return;
    }
    trav.bail();
    trav.stun = 0;
  }
  P.vel.x += dx;
  P.vel.z += dz;
  if (dv < 3) return;
  P.vel.y = Math.max(P.vel.y, Math.min(7, dv * 0.4));
  P.pos.y += 0.05;
  P.grounded = false;
  P.air = Math.max(P.air, 0.15);
  sound.land?.(Math.min(1, dv / 10), 'indoor');
}

const slopeN = new THREE.Vector3();
/** On the bike, breakable props the rider is fast enough to snap get knocked over instead of stopping the bike. */
const smash = (s) => {
  if (!props.through(s, 'bike', P.pos.x, P.pos.z, P.vel)) return false;
  bike.speed = Math.sign(bike.speed || 1) * Math.hypot(P.vel.x, P.vel.z);
  return true;
};
function step(dt) {
  P.posed = null;
  if (study.active) {
    P.vel.set(0, 0, 0);
    jumpPressed = crouchPressed = false;
    avatar.queue('study');
    avatar.root.position.copy(P.pos);
    avatar.root.position.y += P.vis;
    avatar.root.rotation.set(0, P.heading, 0);
    return;
  }
  if (fishing.equipped && P.driving && !P.driving.idx && state === 'play' && !engaged.held() && (K.held(keys, 'forward') || K.held(keys, 'back') || Math.abs(touch?.move.y || 0) > 0.3)) fishing.toggle(false);
  const playing = state === 'play' && !engaged.held() && !fishing.busy && !busStops.open && !knockcam.active && !drone.on;
  const steering = playing && !(P.driving && fishing.equipped);
  if (drone.on) jumpPressed = crouchPressed = false;
  const k = keys;
  const stick = playing && touch ? touch.move : { x: 0, y: 0, sprint: false };
  const fwdIn = steering ? THREE.MathUtils.clamp((K.held(k, 'forward') ? 1 : 0) - (K.held(k, 'back') ? 1 : 0) + stick.y, -1, 1) : 0;
  const sideIn = steering ? THREE.MathUtils.clamp((K.held(k, 'right') ? 1 : 0) - (K.held(k, 'left') ? 1 : 0) + stick.x, -1, 1) : 0;
  const sprint = playing && (K.held(k, 'sprint') || stick.sprint);
  const jumpHeld = playing && K.held(k, 'jump');
  const crouchHeld = playing && K.held(k, 'crouch');
  const prevX = P.pos.x, prevZ = P.pos.z, prevY = P.pos.y;
  const onTerrain = P.grounded && P.onTerrain && !interiors.inside;
  const feel = SURFACES[P.kind] || SURFACES.pave;
  const steep = (onTerrain && slopeAt(P.pos.x, P.pos.z, slopeN).y < 0.74) || (P.grounded && !P.onTerrain && !interiors.inside && (physics.roofNormal(P.pos.x, P.pos.z, P.pos.y, slopeN)?.y ?? 1) < 0.71);
  trav.posture(dt, crouchPressed && playing, crouchHeld);
  crouchPressed = false;
  dive?.step(dt, crouchHeld, jumpHeld, fwdIn !== 0 || sideIn !== 0);
  if (seats.hold(fwdIn !== 0 || sideIn !== 0 || jumpPressed)) return;
  if (interiors.hold(P, avatar, dt)) return;
  if (helm.hold(fwdIn, sideIn, jumpPressed)) return;
  if (cabin.hold(fwdIn, sideIn, playing && K.held(k, 'sprint'), jumpHeld, crouchHeld)) {
    jumpPressed = false;
    return;
  }
  if (drive.step(dt, fwdIn, sideIn, jumpHeld, sprint, steering && jumpPressed, false, steering && trav.on && trav.slingHeld(playing), () => trav.anchor())) {
    const car = drive.it;
    if (car && !drive.idx) {
      const keep = props.brush('car', car.x, car.y, car.z, car.T.W / 2, Math.hypot(drive.vx, drive.vz), dt);
      drive.vx *= keep;
      drive.vz *= keep;
    }
    jumpPressed = false;
    splash.update(dt);
    return;
  }

  const bikeWater = P.riding ? waterAt(P.pos.x, P.pos.z) : null, wade = bikeWater && P.pos.y < bikeWater.level + 0.05 ? bikeWater : null;
  const stalled = !!wade && wade.depth >= BIKE.ford;
  if (P.riding) {
    P.sprinting = false;
    const fx = Math.sin(P.heading), fz = Math.cos(P.heading);
    const grade = onTerrain ? (heightAt(P.pos.x + fx, P.pos.z + fz) - heightAt(P.pos.x - fx, P.pos.z - fz)) / 2 : 0;
    const max = (sprint ? BIKE.sprint : BIKE.cruise) * BIKE.boost * THREE.MathUtils.clamp(1 - grade * 2.5, steep && grade > 0 ? 0 : 0.3, BIKE.downhill) * feel.bike;
    const gap = P.grounded ? 0 : P.pos.y - physics.groundAt(P.pos.x, P.pos.z, P.pos.y, heightAt(P.pos.x, P.pos.z));
    const hold = stalled ? 0 : P.grounded ? 1 : authority(P.air, gap, 0), was = bike.speed;
    if (hold > 0) {
      if (fwdIn > 0) bike.speed = Math.min(Math.max(bike.speed, max), bike.speed + 7.5 * dt);
      else if (fwdIn < 0) bike.speed = Math.max(-3, bike.speed - 14 * dt);
      else bike.speed *= Math.exp(-feel.roll * dt);
      bike.speed -= 7.8 * (grade / Math.hypot(1, grade)) * dt;
      if (bike.speed > max) bike.speed = Math.max(max, bike.speed - 6 * dt);
      bike.speed = was + (bike.speed - was) * hold;
    }
    if (wade) bike.speed *= waterDrag(Math.abs(bike.speed), wade.depth, BIKE.ford, dt);
    const turn = 1.9 * Math.min(1, 0.35 + Math.abs(bike.speed) / 6) * (bike.speed < -0.1 ? -1 : 1) * (P.grounded ? 1 : authority(P.air, gap, 0.3));
    P.heading -= sideIn * turn * dt;
    P.vel.x = Math.sin(P.heading) * bike.speed;
    P.vel.z = Math.cos(P.heading) * bike.speed;
    bike.lean += (sideIn * Math.min(1, Math.abs(bike.speed) / 8) * 0.32 - bike.lean) * (1 - Math.exp(-6 * dt));
  } else {
    const sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw);
    let wx = -sy * fwdIn + cy * sideIn, wz = -cy * fwdIn - sy * sideIn;
    const len = Math.hypot(wx, wz), push = Math.min(1, len);
    if (len > 0) { wx /= len; wz /= len; }
    const grade = onTerrain && len > 0 ? (heightAt(P.pos.x + wx, P.pos.z + wz) - heightAt(P.pos.x - wx, P.pos.z - wz)) / 2 : 0;
    const slope = grade > 1.2 ? 0 : grade > 0 ? 1 / (1 + grade * 1.6) : 1 + Math.min(0.15, -grade * 0.4);
    const speed = (trav.crouched ? CROUCH_SPEED : sprint ? trav.gait.sprint : trav.gait.walk) * slope * feel.walk;
    let tx = wx * speed * push, tz = wz * speed * push;
    P.sprinting = sprint && len > 0 && !P.swimming && !trav.crouched;
    if (steep && !P.swimming && !trav.slide) {
      const hl = Math.hypot(slopeN.x, slopeN.z), dx = slopeN.x / hl, dz = slopeN.z / hl;
      const up = Math.min(0, tx * dx + tz * dz), pull = 22 * (hl - 0.3 * slopeN.y) * slopeN.y * dt;
      tx -= up * dx;
      tz -= up * dz;
      P.vel.x += dx * pull;
      P.vel.z += dz * pull;
    }
    if (P.swimming) trav.swimStep(dt, wx, wz, push, sprint);
    else if (trav.slide && (P.grounded || P.air < 0.12)) trav.slideStep(dt, wx, wz, len > 0, onTerrain ? slopeN : null);
    else if (trav.rolling && P.grounded && !P.swimming && !P.riding) trav.rollStep(dt);
    else if (!P.grounded && !P.swimming && !P.climbing) {
      if (!trav.run) trav.steer(dt, tx, tz, len > 0);
    }
    else trav.groundStep(dt, tx, tz, P.climbing ? 14 : steep ? 2 : feel.grip, P.climbing || steep ? null : trav.gait.walk * slope * feel.walk * push, P.sprinting);
    const face = parcels?.face(P.heading, !held.focus && !rig.firstPerson, len > 0);
    if ((clubGear.active || fishing.equipped || (rig.firstPerson && !P.climbing && !trav.slide && !trav.rolling)) && !trav.mantle) P.heading = lerpAngle(P.heading, cam.yaw + Math.PI, 1 - Math.exp(-18 * dt));
    else if (len > 0 && !trav.slide && !trav.mantle) P.heading = lerpAngle(P.heading, Math.atan2(wx, wz), 1 - Math.exp(-12 * dt));
    else if (face != null) P.heading = lerpAngle(P.heading, face, 1 - Math.exp(-10 * dt));
  }

  trav.aim(cam.yaw, rig.firstPerson ? -cam.pitch : (CAM_PITCH - cam.pitch) * 2);
  if (trav.mantleStep(dt)) jumpPressed = false;
  else trav.move(dt, jumpPressed, jumpHeld, playing, fwdIn, sideIn);
  jumpPressed = false;

  const radius = P.riding ? 0.5 : 0.36, sub = Math.min(8, Math.ceil((Math.hypot(P.vel.x, P.vel.z) * dt) / MAX_MOVE) || 1);
  let hit = null;
  for (let i = 0; i < sub; i++) {
    const fromY = P.pos.y;
    P.pos.x += (P.vel.x * dt) / sub;
    P.pos.z += (P.vel.z * dt) / sub;
    P.pos.y += (P.vel.y * dt) / sub;
    clampInto(HARD, P.pos, 5);
    trav.headroom(fromY);
    if (!trav.mantle) hit = physics.resolve(P.pos, radius, P.riding ? 1.7 : trav.height(), P.riding ? smash : null) || hit;
  }
  const brushed = props.brush(P.riding ? 'bike' : 'foot', P.pos.x, P.pos.y, P.pos.z, radius, Math.hypot(P.vel.x, P.vel.z), dt);
  if (brushed < 1) {
    P.vel.x *= brushed;
    P.vel.z *= brushed;
    if (P.riding) bike.speed *= brushed;
  }
  knocks();
  trav.contact(dt, hit, fwdIn);
  if (hit && P.riding) {
    const px = P.pos.x - prevX - P.vel.x * dt, pz = P.pos.z - prevZ - P.vel.z * dt, d = Math.hypot(px, pz), vn = d > 1e-6 ? (P.vel.x * px + P.vel.z * pz) / d : 0;
    const prop = vn < 0 && hit.shape?.c && props.contact(hit.shape, 'bike', P.vel.x, P.vel.z, px / d, pz / d);
    if (prop) {
      P.vel.x = prop.vx;
      P.vel.z = prop.vz;
      bike.speed = P.vel.x * Math.sin(P.heading) + P.vel.z * Math.cos(P.heading);
    } else if (vn < 0) {
      P.vel.x -= (vn * px) / d;
      P.vel.z -= (vn * pz) / d;
      const s = Math.hypot(P.vel.x, P.vel.z);
      if (s > 0.1) P.heading = Math.atan2(P.vel.x, P.vel.z) + (bike.speed < 0 ? Math.PI : 0);
      bike.speed = Math.sign(bike.speed) * Math.max(0, s + BIKE.scrape * vn);
    }
  }

  let ground = physics.groundAt(P.pos.x, P.pos.z, Math.max(P.pos.y, prevY), heightAt(P.pos.x, P.pos.z));
  const bikeFloat = P.riding ? waterAt(P.pos.x, P.pos.z) : null;
  if (bikeFloat) ground = Math.max(ground, bikeFloat.level - BIKE.draft);
  const wasGrounded = P.grounded;
  const terrain = ground === heightAt(P.pos.x, P.pos.z);
  let landed = 0;
  if (ground > SWIM.y) {
    P.swimming = false;
    const gap = P.pos.y - ground;
    if (gap <= 0 || (wasGrounded && gap < 0.03 && P.vel.y < 1)) {
      const soft = !wasGrounded && trav.touchdown(terrain ? slopeAt(P.pos.x, P.pos.z, slopeN) : null);
      const hs = Math.hypot(P.vel.x, P.vel.z);
      if (!wasGrounded && P.vel.y < -3) {
        landed = -P.vel.y;
        if (!soft) P.dipV += Math.min(3, landed * 0.2);
        if (P.riding && landed > 9) bike.speed *= 0.85;
      }
      let vy = 0;
      if (terrain) {
        slopeAt(P.pos.x, P.pos.z, slopeN);
        vy = -(slopeN.x * P.vel.x + slopeN.z * P.vel.z) / slopeN.y;
      } else if (wasGrounded && !P.onTerrain) {
        const dh = ground - P.groundY;
        if (dh < 0 && -dh <= Math.min(0.2, Math.hypot(P.pos.x - prevX, P.pos.z - prevZ) * 1.2)) vy = dh / dt;
      }
      P.vel.y = THREE.MathUtils.clamp(vy, -3 * hs, 3 * hs);
      P.pos.y = ground;
      P.grounded = true;
      P.air = 0;
    } else {
      P.grounded = false;
    }
  } else {
    P.grounded = false;
    if (!P.swimming && P.pos.y <= SWIM.y) {
      const v = P.vel.length();
      P.vel.y = Math.max(P.vel.y, -SWIM.plunge);
      P.pos.y = Math.max(P.pos.y, SWIM.y - 1);
      P.dipV += Math.min(3, v * 0.12);
      if (P.splashClock <= 0 || v > 4) {
        P.splashClock = 0.4;
        sound.land(Math.min(1, v / 14), 'water');
        splash.burst(P.pos.x, WATER_LEVEL, P.pos.z, Math.round(10 + Math.min(30, v * 1.5)), Math.min(2.5, 0.6 + v * 0.08));
      }
    }
    if (P.pos.y <= SWIM.y || (P.swimming && !trav.mantle && P.vel.y < SWIM.hop * 0.5)) {
      if (P.pos.y > SWIM.y) {
        P.pos.y = SWIM.y;
        P.vel.y = 0;
      }
      if (P.pos.y < ground) {
        P.pos.y = ground;
        P.vel.y = Math.max(0, P.vel.y);
      }
      P.swimming = true;
    } else {
      P.swimming = false;
    }
  }
  if (P.grounded) {
    P.groundY = ground;
    P.onTerrain = terrain;
  } else {
    P.air += dt;
    P.onTerrain = false;
  }

  if (P.grounded || P.swimming) {
    const pool = physics.waterAt(P.pos.x, P.pos.z);
    let vis = 0;
    P.water = null;
    if (P.swimming) {
      P.kind = 'water';
      P.water = WATER_LEVEL;
    } else if (bikeFloat && P.pos.y < bikeFloat.level + 0.05) {
      P.kind = 'water';
      P.water = bikeFloat.level;
    } else if (interiors.inside) P.kind = 'indoor';
    else if (pool != null && P.pos.y < pool) {
      P.kind = 'water';
      P.water = pool;
    } else if (P.onTerrain) {
      const c = surface.at(P.pos.x, P.pos.z);
      P.kind = c.kind;
      vis = c.y;
      if (c.kind === 'water') P.water = c.top;
    } else P.kind = 'pave';
    P.vis += (vis - P.vis) * (1 - Math.exp(-12 * dt));
  }
  P.dipV += (-90 * P.dip - 16 * P.dipV) * dt;
  P.dip += P.dipV * dt;
  const hs = Math.hypot(P.vel.x, P.vel.z);
  if (landed) {
    sound.land(Math.min(1, landed / 14), P.kind);
    if (P.water != null) splash.burst(P.pos.x, P.water, P.pos.z, 18, Math.min(2, 0.8 + landed * 0.08));
  }
  P.splashClock -= dt;
  if (P.water != null && P.grounded && hs > 0.8 && P.splashClock <= 0) {
    P.splashClock = P.riding ? 0.09 : Math.max(0.27, 0.72 / hs);
    splash.burst(P.pos.x, P.water, P.pos.z, P.riding ? 5 : 9, 0.5 + Math.min(hs, 14) * 0.08);
  }
  splash.update(dt);
  trav.guard();
  trav.spin(dt, wasGrounded);

  const mode = P.riding ? 'ride' : P.wallrun ? 'wallrun' : P.climbing || trav.mantle ? 'climb' : P.swimming ? 'swim' : !P.grounded && P.air > 0.12 ? 'air' : hs > 0.3 ? 'walk' : 'idle';
  if (drone.on && mode === 'idle' && photo.pose !== 'idle') P.posed = photo.pose;
  else if (selfie && mode === 'idle' && charLook.pose !== 'idle') P.posed = charLook.pose;
  else if (meets.prep || lines.prep) P.posed = 'ready';
  else P.posed = emotes.pose(mode);
  const G = P.posed && GAIT[P.posed];
  if (P.posed === 'wave' && avatar.waveT > 2.6) {
    avatar.wave();
    net.send('emote', 'wave');
  }
  avatar.queue(G ? G[0] : mode, G ? G[1] : P.riding ? Math.abs(bike.speed) : trav.slide ? 0 : P.wallrun ? P.vel.length() : P.climbing ? Math.abs(P.climbSide) : hs, { wall: P.wallrun, wallUp: trav.run?.up ?? 0, stance: G?.[2] || null, crouch: P.crouch, slide: P.slide, flip: trav.bodyFlip, tuck: P.riding ? 0 : trav.tuck, mantle: trav.mantle ? Math.max(0.01, trav.mantle.k) : 0, lip: !!trav.lip, trick: trav.kind, kick: Math.max(0, 1 - trav.kickT / 0.5), dbl: Math.max(0, 1 - trav.dblT / 0.45), rope: !!trav.rope, tumble: trav.tumble, vy: P.vel.y, vel: P.vel, hold: clubGear.held?.hold || 0, bike: P.riding ? bikeMesh : null, lean: bike.lean, dive: dive?.pose ?? 0, pedal: P.riding ? fwdIn > 0 && bike.speed > 0.3 : undefined, still: P.riding && !fwdIn && !sideIn && Math.abs(bike.speed) < 0.2 });

  if (P.riding) {
    bike.pos.copy(P.pos);
    bike.heading = P.heading;
  } else {
    avatar.root.position.copy(P.pos);
    avatar.root.position.y += P.vis;
    avatar.root.rotation.set(0, P.heading, 0);
    bike.lean *= Math.exp(-6 * dt);
    bike.pos.y = Math.max(bike.pos.y - 9 * dt, physics.groundAt(bike.pos.x, bike.pos.z, bike.pos.y, Math.max(heightAt(bike.pos.x, bike.pos.z), WATER_LEVEL - 0.3)));
  }
  const bx = Math.sin(bike.heading), bz = Math.cos(bike.heading);
  let pitch, by = bike.pos.y + (P.riding ? P.vis : 0);
  if (!P.riding || P.grounded) {
    const top = bike.pos.y + 0.4, low = bike.pos.y - 0.45;
    const wheelY = (x, z) => {
      const h = heightAt(x, z), g = physics.groundAt(x, z, top, h);
      return Math.max(low, g === h ? g + surface.at(x, z).y : g);
    };
    const yf = wheelY(bike.pos.x + bx * 0.52, bike.pos.z + bz * 0.52), yr = wheelY(bike.pos.x - bx * 0.52, bike.pos.z - bz * 0.52);
    pitch = -Math.atan2(yf - yr, 1.04);
    by = P.riding ? Math.max(by, (yf + yr) / 2) : (yf + yr) / 2;
  } else {
    pitch = THREE.MathUtils.clamp(-Math.atan2(P.vel.y, Math.max(2, Math.abs(bike.speed))) * 0.7, -0.6, 0.6);
  }
  bike.pitch += (pitch - bike.pitch) * (1 - Math.exp(-(P.riding && !P.grounded ? 5 : 20) * dt));
  bikeMesh.visible = bike.out || P.riding;
  bikeMesh.position.set(bike.pos.x, by + 0.015, bike.pos.z);
  bikeMesh.rotation.set(bike.pitch + trav.bikeFlip, bike.heading, P.riding ? bike.lean - BIKE.footLean * avatar.footDown : 0.12);
  trav.pivot(bikeMesh);
  for (const w of bikeMesh.userData.wheels) w.rotation.x += (P.riding ? bike.speed : 0) * dt / 0.34;
}

const trav = new Traverse({ scene, data, physics, interiors, sound, avatar, clubGear, fight, settings, keys, canvas, player: P, tips, dismount: toggleBike, indoors: () => interiors.inside, home: () => !!realm.inside && !hubs.busy, teleport: (x, z) => teleport(x, z, true), state: () => state, outfit: () => wornOutfit(avatar.look), deck: () => aboard.away(), statFree: () => fight.active || raceHud.racing || raceHud.live || !!clubs.competitive });
const dive = DIVE_OPEN ? new Dive({ player: P, physics, trav, tips, indoors: () => !!interiors.inside, playing: () => state === 'play' }) : null;
handbook = new Notebook({ quests: quests.book, player: P, bike, sound, close: () => held.close(), name: () => avatar.look.name, look: () => avatar.look, photo: (kind, it, make) => kind === 'fish' ? (make || fishing.models.photos.has(it.id) ? fishing.models.photo(it) : undefined) : (make || fungi.photos?.has(it.id) ? fungi.photo(it) : undefined) });
handbook.onCue = () => { if (held.active === 'notebook') held.close(); else if (held.open('notebook')) setState('play'); };
tracker.onQuest = (el) => handbook.dock(el);
handbook.dock(tracker.quest);
Object.assign(clubs.ctx, { bike, trav, keys, shops, hour: hourSetting, lock: lockPointer });
Object.assign(drive.ctx, { fun: () => trav.on, doubled: (p) => trav.doubled(p), thwip: () => trav.playThwip(), fling: () => trav.playFling(), kicked: () => speedFx.burst() });
const knockcam = new KnockCam({
  cam, player: P, physics, net, settings,
  allowed: () => state === 'play' && !P.driving && !clubs.busy && !engaged.table() && !clubGear.loan,
  done: () => fight.comeBack(),
});
fight.knockcam = knockcam;
held = new Held({
  avatar, player: P, cam,
  lock: lockIfFree,
  release: (obj) => { tips.hide(); if (!obj.free) keys.clear(); unlockPointer(); },
  blocked: (obj) => (engaged.table() && !obj.free) || study.active || knockcam.active || (state !== 'play' && !obj.anyState),
  stow: (on) => { clubGear.stowed = fight.stowed = fishing.stowed = on; },
  posing: () => !!selfie,
});
handbook.cueOwner = () => !mp.chat.isOpen && !busStops.open && !knockcam.active && (held.free ? held.esc : !held.active && WORLD_ESC);
held.register({ id: 'notebook', prop: 'book', pose: 'read', root: handbook.root, onKey: (e) => handbook.onKey(e), onOpen: () => handbook.show(true, held.esc), onClose: () => handbook.show(false) });
held.register({ id: 'phone', key: 'phone', prop: 'phone', pose: 'phone', taps: true, free: true, anyState: true, root: $('phone'), onKey: (e) => {
  const app = K.is(e, 'map') ? 'map' : K.is(e, 'players') ? 'near' : K.is(e, 'tips') ? 'tips' : null;
  if (!app) return phone.onKey(e);
  if (e.repeat) return true;
  if (phone.app === app) held.close();
  else phone.openApp(app);
  return true;
}, onEsc: () => phone.back(), onOpen: () => roster.watch('phone', true), onClose: () => { phone.onClose(); roster.watch('phone', false); } });
const itemModel = (e) => bagItemModel(e, fishing.models);
const units = residencesOn ? new Units({ scene, player: P, physics, realm, seats, toast, claim: (key, go) => visits.claim(key, go), taken: (key, x, z) => visits.taken(key, x, z), model: itemModel, hour: hourSetting, ok: (x, z) => openGround(x, z), landed: () => recall?.landed(), decorate: () => decor.start(), paint: () => painter.start(), closetOpen: () => held.active === 'inventory', busy: busyWith('fishing', 'club', 'seated', 'gear', 'fight', 'driving', 'table', 'held', 'parcel', 'study', 'sport') }) : NO_UNITS;
const visits = residencesOn ? new Visits({ net, social, units, realm, seats, tips, toast, sent: (kind, code) => socialLines.visited(kind, code), post: (n) => notices.post(n.kind === 'invite' ? visitNote(visits, n.inv) : visitAskNote(visits, n.code, n.name)), busy: busyWith('fishing', 'club', 'seated', 'gear', 'fight', 'driving', 'table', 'parcel', 'study', 'sport') }) : null;
const decor = residencesOn ? new Decor({ units, camera, player: P, toast, sound, tips }) : NO_DECOR;
if (residencesOn) painter = new Painter({ units, avatar, toast, release: () => { keys.clear(); unlockPointer(); }, lock: lockIfFree });
units.resume(spawnAt);
const openLocker = () => held.open('inventory', { still: true }) && (inventory.setTab('locker'), true);
const openSell = () => { if (held.open('inventory')) inventory.sellHere(); };
Object.assign(shops.ctx, { avatar, canvas, net, players: mp.players, model: itemModel, held: () => carry.entry, sellAt: openSell, toast });
Object.assign(farm.ctx, { avatar, canvas, model: itemModel, held: () => carry.entry, hold: (e) => carry.hold(e) });
Object.assign(farming.ctx, { canvas, model: itemModel });
shops.attachNet?.(net);
let trying = null;
parcels = new Parcels({
  scene, camera, avatar, sound, toast, tips, net, settings, chat: mp.chat, players: mp.players,
  pieceModel: (p, got) => fitPiece(pieceModel(p, got)),
  tryOn: (p, got) => tryOn([got.id, got.c ?? null, 0, got.s, got.u]),
  endTryOn,
  shop: SHOP_OPEN || devQuery.has('shop') ? () => openPhone('shop', false, 'boxes') : null,
});
held.props.parcels = parcels.prop;
const parcelNudge = new ParcelNudge({ items, next: () => economy().backpack.next, get: (k) => saves.get(k), set: (k, v) => saves.set(k, v), show: (on) => showDots(document, on) });
onBag(() => parcelNudge.refresh());
saves.onReplace(SEEN_KEY, () => parcelNudge.refresh());
held.register({ id: 'parcels', key: 'parcels', prop: 'parcels', pose: 'showTwo', view: new THREE.Vector3(-0.7, 1.9, 2.8), root: parcels.root, onKey: (e) => parcels.onKey(e, held.esc), onEsc: () => parcels.onEsc(), onOpen: () => { parcels.show(true); parcelNudge.open(true); }, onClose: () => { parcels.show(false); parcelNudge.open(false); } });
const handsBusy = () => (P.driving ? 'Not while driving' : P.riding ? 'Get off the bike first' : P.swimming ? 'Not while swimming' : null);
const fishWhy = () => fishing.rodWhy() || (engaged.realm() ? 'Not in your room' : null);
const toolShot = (make, view = { yaw: 0.6, elev: 0.5, pad: 1.05 }) => () => ({ object: Object.assign(make(), { visible: true }), view });
const ROD_VIEW = { yaw: 0, elev: 0.15, pad: 1 };
const inventory = new Inventory({
  sound, toast, tips, escOwner: held.esc, parcelNew: () => parcelNudge.on,
  model: itemModel,
  pieceShot: (id, c, w, s) => {
    const m = pieceModel(PIECE[id], { c, w, s });
    return m && { object: m, view: pieceView(PIECE[id]) };
  },
  close: () => held.close(),
  fit: () => avatar.look.fit || {},
  wear: (fit) => updateLook({ fit }),
  canHold: handsBusy,
  hold: (e) => { held.close(); carry.hold(e); },
  canOpen: () => handsBusy() || (parcels.busy ? 'Already opening one' : null),
  openBox: (id) => { if (held.swap('parcels')) parcels.prepare(id); },
  quote: (list) => shops.bagQuote?.(list) ?? null,
  sell: (key, all) => shops.sellFromBag?.(key, all),
  sellBatch: (sale) => shops.sellBatch?.(sale),
  market: () => (shops.near && !shops.near.cart ? { shop: shops.near } : null),
  locker: () => (units.inside && keyOpens() ? { items: home().items, cap: UNIT[home().unit].locker } : null),
  recall: () => recall && { why: () => recall.why(true), go: () => { held.close(); recall.start(); } },
  tools: () => [
    { id: 'rod', name: 'Fishing rod', verb: 'Equip', shot: toolShot(() => fishing.rodModel(null), ROD_VIEW), card: rodCard(null), why: fishWhy, use: () => { held.close(); fishing.useRod(null); } },
    ...RODS.filter((r) => owns(r.id)).map((r) => ({ id: 'rod-' + r.id, name: r.name, verb: 'Equip', shot: toolShot(() => fishing.rodModel(r.id), ROD_VIEW), card: rodCard(r), why: fishWhy, use: () => { held.close(); fishing.useRod(r.id); } })),
    { id: 'parcels', name: 'Parcels', verb: 'Open', shot: toolShot(() => parcels.prop.clone()), use: () => held.swap('parcels') },
    { id: 'notebook', name: 'Notebook', verb: 'Open', shot: toolShot(() => held.props.book.clone()), use: () => held.swap('notebook') },
  ],
});
held.register({ id: 'inventory', key: 'book', prop: 'bag', pose: 'bag', view: new THREE.Vector3(-0.3, 1.5, 2.8), at: new THREE.Vector3(-1.45, 1.1, 0), root: inventory.root, onKey: (e) => !mp.chat.isOpen && inventory.onKey(e), onEsc: () => inventory.onEsc(), onOpen: () => inventory.show(true, held.flat), onClose: () => inventory.show(false) });
parcelNudge.watch(() => inventory.dots());
held.open("phone");
onEconomy((s) => {
  if (trying) return;
  const fit = fitFromCloset(avatar.look.fit, s.closet);
  if (JSON.stringify(fit) !== JSON.stringify(avatar.look.fit || {})) updateLook({ fit });
  else charLook.sync();
});
setGear(() => gearOf((trying ?? myLook()).fit));
saves.onReplace('wardrobe', (d) => { wardrobe.reload(d); charLook.sync(); });
if (!wardrobe.owns(avatar.look.outfit)) updateLook({ outfit: 'none' });
phone.addApp(settingsApp({ sync: syncMenu }));
const atEase = () => !focused() && !held.active && !raceHud.live && !raceHud.racing && !drone.on && !mp.chat.isOpen && !busyWith('driving', 'fishing', 'club', 'gear', 'fight', 'study', 'sport', 'table', 'parcel')();
const recallBlocked = (bag = false) => (fight.active ? 'Not during a ball fight' : !within(SAFE, P.pos.x, P.pos.z) ? 'Out of bounds' : raceHud.live || raceHud.racing || meets.lobby || lines.lobby || study.active || drone.on || knockcam.active || decor.editing || posters.placing || busyWith('fishing', 'club', 'seated', 'gear', 'table', 'parcel', 'sport', 'feedback', 'paint', 'realm', 'hub', 'lift')() || (!bag && engaged.held()) ? 'Not now' : null);
const recall = residencesOn ? new Recall({ units, player: P, rapture, request, blocked: recallBlocked, playing: () => state === 'play', atEase, toast, tips, sound, hud: $('hud'), bar: $('hud-btns') }) : null;
const furnish = residencesOn ? new Furnish({ units, decor, busy: () => painter.busy || busyWith('fishing', 'club', 'seated', 'gear', 'fight', 'driving', 'table', 'held', 'parcel', 'study', 'sport')(), playing: () => state === 'play', toast, bar: $('hud-btns'), after: recall?.btn }) : null;
const saveNudge = new SaveNudge({ playing: () => state === 'play', free: () => atEase() && !notices.live, send: (note) => notices.post(openNote(note, 'Add email')) });
whoAsk(remoteLook, { playing: () => state === 'play', free: () => atEase() && !notices.live, send: (keys, answer) => notices.post(whoNote(keys, answer)) });
mountAccount(document.querySelector('[data-app="settings"] [data-pane="online"]'), { name: () => myLook().name, rename });
const photo = new PhoneCamera({
  canvas, camera, drone, held, sound, lock: lockPointer,
  busy: () => state !== 'play' || busStops.open || mp.chat.isOpen || knockcam.active || engaged.table() || engaged.driving(),
  where: () => ({ name: $('location-name').textContent, x: P.pos.x, z: P.pos.z }),
  site: () => handbook.near(),
  photos: () => openPhone('photos'),
});
phone.addApp({ id: 'camera', name: 'Camera', icon: ICONS.camera, onOpen: () => { if (!photo.open()) { phone.home(); toast('The camera is not available right now', 1800); } } });
phone.addApp(photosApp());
linkNotebook(handbook);
phone.addApp({ id: 'map', name: 'Map', icon: ICONS.map, onOpen: () => fullMap.open(P.pos) });
const messages = messagesApp({ social, safety: mp.safety, toast, tips, isOpen: () => held.active === 'phone' && phone.app === 'messages' });
const openThread = (code) => {
  openPhone('messages');
  messages.open(code);
};
const calls = new Calls({ social, voice, sound, settings, toast, notify: (t) => notices.post(callNote(calls, t)), changed: callChanged, engaged: () => partyCall.on });
const callChip = $('call-chip');
const callScreen = callApp({ calls, chip: callChip, look: (code) => social.friends.get(code)?.look, done: () => { if (phone.app === 'call') phone.home(); } });
fareChip($('hud'));
function callChanged() {
  const c = calls.call;
  callChip.hidden = !c;
  callChip.classList.toggle('ringing', c?.phase === 'ringing');
  if (c) {
    callChip.children[1].textContent = calls.name(c.code);
    callChip.lastChild.textContent = callState(c);
  }
  if (!c && held.active === 'phone' && phone.app === 'call') phone.home();
  else if (c?.dir === 'in' && c.phase === 'ringing' && held.active === 'phone') phone.openApp('call');
  callScreen.draw();
}
setInterval(() => { if (calls.call) callChanged(); }, 500);
callChip.addEventListener('click', () => openPhone('call'));
const callFriend = (code) => { calls.start(code).then(() => { if (calls.call) openPhone('call'); }); };
const inviteFriend = Object.assign(() => shareInvite({ toast, room: mp.code }), { warm: warmInvite });
const friends = friendsApp({ invite: inviteFriend, social, wave: social, visits, me: () => avatar.look, marks: friendMarks, message: openThread, toast, where: () => (net.status === 'off' ? null : { room: net.room, x: P.pos.x, z: P.pos.z }), ping: pingFriend, call: callFriend, profile: (code, from) => openProfile(code ? { code } : { self: true }, from) });
phone.addApp(callScreen);
const peerBy = (code) => {
  for (const p of mp.net.peers.values()) if (p.code === code) return p;
  return null;
};
const coinFlip = new CoinFlip({
  social, scene,
  me: () => P.pos,
  avatarAt: (code) => { const p = peerBy(code); return (p && mp.players.avatarOf(p.id)?.root.position) || null; },
  name: (code) => social.name(code) || peerBy(code)?.name,
  changed: () => flipScreen.draw(),
  show: () => { if (held.active === 'phone') phone.openApp('flip'); },
  notify: (t) => notices.post(flipNote(coinFlip, t)),
});
const flipScreen = flipApp({ flip: coinFlip, look: (code) => social.friends.get(code)?.look || peerBy(code)?.look, done: () => { if (phone.app === 'flip') phone.home(); } });
phone.addApp(flipScreen);
const profile = profileApp({ social, wave: social, safety: mp.safety, flip: coinFlip, people: whois, message: openThread, call: callFriend, marks: friendMarks, ping: pingFriend, toast, done: () => phone.openApp('flip'), open: (id) => phone.openApp(id), me: () => avatar.look, transcript: () => (phone.shown('transcript') ? phone.apps.get('transcript').summary() : null) });
phone.addApp(profile);
phone.addApp({ id: 'me', name: 'My profile', icon: ICONS.me, onOpen: () => { profile.show({ self: true }); phone.openApp('profile'); } });
phone.addApp(boothApp({ look: () => avatar.look, toast, open: (id) => phone.openApp(id) }));
phone.addApp(modPanelApp({ toast }));
function openProfile(p, from = null) {
  profile.show(p.self ? { self: true } : { code: p.code, name: p.name, look: p.look, wager: p.wager }, from);
  if (from) phone.openApp('profile');
  else openPhone('profile');
}
chatMenu({ chat: mp.chat, social, safety: mp.safety, toast, profile: (code) => openProfile({ code }), message: openThread });
phone.addApp(nearApp({ invite: inviteFriend, mp, social, visits, list: roster, people: whois, profile: (code, from) => openProfile(code ? { code } : { self: true }, from), message: openThread, toast, me: () => avatar.look }));
phone.addApp(friends);
const party = new Party({ net, me: () => social.code });
profile.addAction({ id: 'party', label: 'Invite to party', show: (code, { here }) => here && party.canInvite && !party.has(code), run: (code) => party.invite(code) });
const partyCall = new PartyCall({ party, voice, sound, settings, toast, busy: () => !!calls.call, changed: () => partyScreen.draw() });
const partyScreen = partyApp({ invite: inviteFriend, party, call: partyCall, net, social, player: P, me: () => social.code, look: (code) => social.friends.get(code)?.look || peerBy(code)?.look, visits, crew: visits ? new VisitCrew({ read: partyVisit }) : null, toast });
phone.addApp(partyScreen);
party.listen('change', () => phone.badge('party', party.invites.size > 0 && !party.id));
const snap = snapper({ places: places.list, physics, stops: (x, z, r) => busStops.snap(x, z, r), zones: zoneSnap, doors: allDoors(data.entrances) });
const marks = new Marks({ tracker, scene, camera, player: P, ground: heightAt, physics, sound, toast, party, zone: () => hubs.zone, snap, trace: (a, b) => clubGear.world.trace(a, b), labels: $('labels'), hud: $('hud'), load: saves.get('waypoints', []), save: (list) => saves.set('waypoints', list), can: () => state === 'play' && !held.active && !mp.chat.isOpen });
const trackOffer = new TrackOffer({ marks, ready: () => marks.ctx.can() && !focused() && !clubGear.active && !fight.active, resolve: (t) => {
  const p = t.x != null ? t : places.find(t.name) || places.list.find((o) => o.name.startsWith(t.name + ' '));
  return p ? { name: t.name, x: p.x, z: p.z } : null;
} });
const fightNudge = new FightNudge({ playing: () => state === 'play', free: () => atEase() && !notices.live, quiet: () => !!(tips.toast || tips.active), pos: () => P.pos, skin: () => fight.skin.name, host: () => $('tip-stack'), track: trackOffer });
const homeNudge = residencesOn ? new HomeNudge({ units, tips, playing: () => state === 'play', free: () => atEase() && !notices.live, quiet: () => !!(tips.toast || tips.active), pos: () => P.pos, host: () => $('tip-stack'), track: trackOffer }) : null;
const cinematic = new Cinematic({ hud, tips, player: P, fishing, drone, playing: () => state === 'play', busy: () => focused() || !!held.active || mp.chat.isOpen || !!notices.live || raceHud.racing, host: () => $('tip-stack'), close: () => held.close() });
const pingWheel = new PingWheel({ hud: $('hud'), marks, tips, ready: () => marks.ctx.can() && !emotes.open });
partyHud = new PartyHud({ share: inviteFriend, warm: warmInvite, party, call: partyCall, chat: mp.chat, safety: mp.safety, toast, invite: (code, name) => notices.post(partyNote(party, code, name)), tips, root: $('party-hud'), me: () => social.code, talking: (code) => partyCall.talking(code) || (code === social.code ? voice.talking : voice.talkers.has(peerBy(code)?.id)), open: () => openPhone('party'), free: () => state === 'play' && atEase() });
const discordShout = new DiscordShout({ chat: mp.chat, store, playing: () => state === 'play' && phone.screen !== 'onboard' && !document.hidden, busy: () => state !== 'play' || phone.screen === 'onboard' || focused() || raceHud.live || raceHud.racing || meets.lobby || lines.lobby || !!clubs.competitive || busyWith('club', 'gear', 'fight', 'table', 'study', 'sport', 'held', 'hub')() });
mp.onInvite = () => discordShout.offer();
const socialLines = new SocialLines({ chat: mp.chat, social, party, safety: mp.safety, flip: coinFlip, visits });
phone.addApp(messages);
social.listen('message', (m) => { if (!messages.viewing(m.from) && !mp.chat.shows()) notices.post(messageNote(m.from, m.name, mp.safety.show(m.body))); });
social.listen('threads', () => phone.badge('messages', social.unread > 0));
social.listen('wave', (code) => { if (!mp.safety.isMuted(code)) notices.post(waveNote(social, code)); });
social.listen('waved', () => { if (emotes.ready()) emotes.play('wave'); });
social.listen('notice', (n) => mp.chat.moderation(n));
watchKicks();
social.listen('global', (from, text, named) => mp.chat.global(from, text, named));
social.listen('fightcall', (d) => mp.chat.fightCall(d, d.code === social.code));
social.listen('fightgo', (d) => mp.chat.fightGo(d, d.code === social.code));
mp.chat.onGo = (go, v) => (go === 'who' ? openProfile({ code: v }) : go === 'rsvp' ? fight.rsvp(v) : v && marks.track(v));
const transfers = new Transfers({ social });
const bank = bankApp({ transfers, social, mask: (t) => mp.safety.show(t), open: (id, topic) => phone.openApp(id, topic) });
phone.addApp(bank);
profile.addAction({ id: 'bank', label: 'Send money', show: (code, { rel }) => rel === 'friend', run: (code) => { bank.compose(code); phone.openApp('bank'); } });
chatCommands({ chat: mp.chat, social, safety: mp.safety, net, dms: chatDms({ chat: mp.chat, social, tips }), people: whois, party, flip: coinFlip, bank, emotes, call: callFriend, ping: () => pingWheel.ready() && marks.ping('go'), profile: (p) => openProfile(p), phone: (app) => openPhone(app), omw: () => fight.rsvp(mp.chat.openCall()), toast, tips });
transfers.listen('change', () => {
  phone.badge('bank', transfers.waiting.length > 0);
  phone.balanceNote(bankLine(transfers));
});
transfers.listen('note', (n) => notices.post(openNote({ icon: 'wallet', from: n.name, text: n.text, open: ['bank'] })));
new MarketNotes({ social }).listen((n) => notices.post(openNote({ icon: 'store', from: 'Marketplace', text: n.text, open: ['market'] })));
social.listen('friends', (fresh) => {
  phone.badge('friends', social.incoming.length > 0);
  for (const f of fresh) notices.post(friendNote(social, f));
});
phone.moveApp('look');
phone.addApp(studyApp({ study, close: () => held.close() }));
const decorPhone = residencesOn ? decorApp({ decor, units, close: () => held.close(), toast, sound, goHome: (p) => { held.close(); marks.track(p); } }) : null;
if (decorPhone) phone.addApp(decorPhone);
const marketPhone = residencesOn ? marketApp({ market: new Market(), toast, sound, tips, at: () => [P.pos.x, P.pos.z], mark: (x, z, name) => marks.add(x, z, { name }), showMap: (x, z) => { openMap(); fullMap.center(x, z); }, clothesOn: SHOP_OPEN || devQuery.has('shop'), fit: () => avatar.look.fit || {} }) : null;
if (marketPhone) phone.addApp(marketPhone);
const shopPhone = SHOP_OPEN || devQuery.has('shop') ? shopApp({ toast, sound, tryOn: (list) => tryOn(...list), endTryOn, selfie: (f) => { selfie = f; } }) : null;
if (shopPhone) phone.addApp(shopPhone);
if (postersOn) phone.addApp(postersApp({ posters, phone, close: () => held.close(), open: () => openPhone('posters') }));
phone.addApp(derbyApp({ tips }));
phone.addApp(newsletterApp());
const courier = new Courier({ player: P, marks, tracker, toast, tips, sync: syncEconomy, mark: funnelMark, scene, camera, avatar, net, players: mp.players, stowed: busyWith('gear', 'fight', 'table', 'study'), play: () => state === 'play', delivered: () => quests.delivered(), hud: $('hud'), touch: TOUCH, lock: lockPointer, busy: () => focused() || mp.chat.isOpen || !!held.active });
phone.addApp(courierApp({ courier }));
const checkinCard = CHECKIN_OPEN || devQuery.has('checkin') ? checkinWidget({ relayout: () => phone.relayout() }) : null;
const checkin = checkinCard && new Checkin({ playing: () => state === 'play', changed: (view, why) => checkinCard.draw(view, why), got: (got, view) => notices.post(checkinNote(got, view)) });
if (checkinCard) phone.addWidget(checkinCard.el);
const transcript = transcriptApp({ phone, hud: (n, shown) => notices.hud(n, shown), loaded: (t) => checkin?.level(t) });
phone.addApp(transcript);
courier.refresh();
bindHidden($('opt-tops'));
phone.addApp(aboutApp({ version: versionLabel, toast }));
const phoneEarned = phoneUnlocks({ phone });
let loadedGuide, checkVersion = () => {};
phone.addApp({
  id: 'tips', name: 'Tips', icon: ICONS.tips,
  render: (el) => phoneEarned.watchGuide(el),
  async onOpen(topic) {
    const { el } = phone.apps.get('tips');
    if (!loadedGuide) el.textContent = 'Opening tips…';
    try {
      loadedGuide ??= await import('./ui/phone/tipsguide.js');
      if (phone.app === 'tips') loadedGuide.mountGuide(el, topic);
    } catch {
      el.textContent = 'Tips could not load. Close and reopen to try again.';
      checkVersion();
    }
  },
  back: () => loadedGuide?.guideBack(phone.apps.get('tips').el),
  up: () => loadedGuide?.guideUp(phone.apps.get('tips').el),
});
const speedFx = new SpeedFx();
const rig = new CameraRig({ camera, cam, speedFov: () => speedFx.fov, views: VIEWS, player: P, bike, avatar, vehicles: world.vehicles, physics, interiors, clubGear, fight, knockcam, settings, baseFov: BASE_FOV, state: () => state, selfie: () => selfie, drone: () => drone, focus: () => clubs.focus, held: () => study.focus || posters.focus || held.focus || quests.focus, flip: () => trav.bodyFlip, rolling: () => trav.kind === 'roll', tumble: () => trav.tumble, speed: () => speedFx.amt, surge: () => trav.surge, fpArms: () => clubGear.viewmodel.root.visible || fishing.fp.visible, craft: () => cabin.view() });
refreshKeys();
const leave = new LeaveNudge([
  () => recall?.channeling && { name: 'going home', go: () => recall.cancel(), quiet: true },
  () => fight.active && !fight.down && { name: 'the ball fight', go: () => fight.toggle(), lock: () => fight.locked, button: true },
  () => clubs.leaving,
  () => study.active && { name: 'studying', go: () => study.stop() },
  () => decor.editing && { name: 'decorating', go: () => decor.stop(), button: true },
  () => painter.picking && { name: 'painting', go: () => painter.cancel(), button: true },
  () => posters.placing && { name: 'the poster', go: () => posters.cancel() },
  () => fishing.equipped && { name: 'fishing', go: () => fishing.toggle(false) },
  () => sports.held && { name: 'the ball', go: () => sports.putDown(), quiet: true },
]);
const bounds = new Bounds({
  player: P, hud: new BoundsHud($('hud')), tips, net, toast,
  live: () => !booting && state !== 'intro', held: () => fight.active || !!interiors.inside || engaged.realm() || engaged.hub() || knockcam.active,
  alone: () => drive.alone, relay: () => net.kind === 'relay',
  stop: () => { leave.leaveAll(); raceHud.quit?.(); helm.home(); },
  park: () => drive.abandon(),
  land: () => { const at = spawnPoint([{ x: RETURN.x, z: RETURN.z, label: 'Martha Piper Fountain' }]); teleport(at.x, at.z, true); P.heading = at.heading; cam.yaw = at.heading + Math.PI; },
});
const toggleReady = () => meets.toggleReady() || lines.toggleReady();
const bikeCallable = () => !clubGear.active && !fight.active && ((garage.any && !P.driving) || !P.riding && !P.swimming && !(bikeDist() < 2.8) && !bikeBusy());
const touch = TOUCH ? new TouchControls({ ready: toggleReady, leaving: () => leave.visible, lights: flashlight, recall, recallHidden: () => units.inside, furnish, emotes, pingAim: (dx, dy) => pingWheel.aim(dx, dy), cam, sling: (on) => { trav.touchSling = on; }, clubGear, fight, fishing, sound, toast, fun: () => settings.fun, look: (dx, dy, k) => turnCamera(dx, dy, k, settings.touchSens), sports, state: () => state, phoneOut: () => !!held.active, putAway: () => held.close(), openMap, driving: engaged.driving, bikeCallable, chatOpen: () => mp.chat.isOpen, closeChat: () => mp.chat.close(), chatty: () => mp.chat.enabled && (mp.net.status === 'online' || mp.net.status === 'local'), sea: () => !!dive?.sea }) : null;
const kickMeter = new KickMeter({ drive, canvas, touchRoot: touch?.root, live: () => state === 'play', playing: () => state === 'play' && !engaged.held() && !busStops.open && !drone.on });
parcelNudge.refresh();
const bikeBusy = busyWith('indoors', 'fishing', 'club', 'seated', 'driving', 'table', 'held', 'parcel', 'study', 'sport', 'realm', 'hub');
const labels = new Labels({ container: $('labels'), world, data, camera, cam, player: P });
const locator = new Locator({ player: P, physics, interiors, surface, world, district, nameEl: $('location-name'), subEl: $('location-sub') });

const highlight = new Highlight(scene);
const PLAYER_REACH = 3;
const escHtml = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const aim = { x: 0, z: -1 };
let target = null, newsBoard = null;

function resolveTarget() {
  if (state !== 'play' || busStops.open || focused() || study.active || drone.on) return null;
  const hint = K.hint('interact');
  if (engaged.realm()) {
    if (decor.editing) return decor.target();
    const home = units.target(hint, { locker: openLocker }) || [];
    return home.length ? pick(home, P.pos, facing(camera, aim), target?.key) : notices.target();
  }
  if (P.driving) return meets.seatTarget() || { prompt: meets.prompt || (fishing.equipped ? fishing.prompt : [drive.prompt, fishing.prompt].filter(Boolean).join(' · ')), act: () => drive.press() };
  if (P.riding) return { prompt: [meets.prompt, hint + ' Get off'].filter(Boolean).join(' · '), act: toggleBike };
  if (seats.sitting) return { prompt: seats.prompt, act: () => seats.press() };
  if (engaged.lift()) return { prompt: interiors.prompt };
  if (engaged.helm()) return { prompt: helm.prompt, act: () => helm.act() };
  if (engaged.craft()) return { prompt: cabin.prompt, act: () => cabin.act() };
  if (fishing.equipped) return helm.rodTarget(fishing.prompt, () => fishing.toggle(false)) || { prompt: fishing.prompt };
  if (clubs.busy) return clubs.target;
  if (sports.held) return sports.target(hint);
  if (posters.placing) return posters.placeTarget(hint);
  const near = [];
  if (drive.dist < Infinity) {
    const it = drive.cand, k = drive.dist / Math.max(0.01, Math.hypot(it.x - P.pos.x, it.z - P.pos.z));
    near.push({ key: it, x: P.pos.x + (it.x - P.pos.x) * k, z: P.pos.z + (it.z - P.pos.z) * k, r: it.T.W / 2, prompt: drive.prompt, act: () => drive.press(), hl: it.T.L < 2.6 ? world.vehicles.shape(it) : null });
  }
  if (bikeDist() < 2.8 && Math.abs(bike.pos.y - P.pos.y) < 1.5) near.push({ key: bike, x: bike.pos.x, z: bike.pos.z, r: 0.9, prompt: hint + ' Ride bike', act: toggleBike, hl: { object: bikeMesh } });
  const club = clubs.target;
  if (club?.person) near.push({ ...club, hl: { person: club.person } });
  for (const p of mp.net.peers.values()) {
    const q = p.code && p.code !== social.code && mp.players.avatarOf(p.id)?.root.position;
    if (!q || Math.hypot(q.x - P.pos.x, q.z - P.pos.z) > PLAYER_REACH || Math.abs(q.y - P.pos.y) > 2) continue;
    near.push({ key: 'p:' + p.code, x: q.x, z: q.z, r: BODY, tight: true, yields: true, prompt: hint + ' ' + escHtml(p.name || 'Player'), act: () => openProfile(p), hl: { person: { x: q.x, y: q.y, z: q.z } } });
  }
  const shop = shops.target;
  if (shop) near.push(shop);
  const ball = sports.target(hint);
  if (ball) near.push(ball);
  const wheel = helm.target();
  if (wheel) near.push(wheel);
  const craftDoor = cabin.target();
  if (craftDoor) near.push(craftDoor);
  const poster = posters.target(hint);
  if (poster) near.push(poster);
  const sign = fishing.signTarget(hint);
  if (sign) near.push(sign);
  const news = newsBoard?.target(hint);
  if (news) near.push(news);
  const lobby = lobbies.target(hint);
  if (lobby) near.push(lobby);
  const attendant = valet.target(hint);
  if (attendant) near.push(attendant);
  const staff = shopStaff.target(hint);
  if (staff) near.push(staff);
  const student = hubFolk.target(hint);
  if (student) near.push(student);
  const giver = quests.target(hint);
  if (giver) near.push(giver);
  const handoff = courier.target(hint);
  if (handoff) near.push(handoff);
  const door = hubs.target();
  if (door) near.push(door);
  for (const c of units.target(hint, { locker: openLocker }) || []) near.push(c);
  for (const c of fungi.target(hint)) near.push(c);
  if (!club?.counter) for (const npc of world.crowd.talkTargets(P.pos)) near.push({ ...npc, r: BODY, tight: true, prompt: hint + ' ' + npc.label });
  const got = near.length ? pick(near, P.pos, facing(camera, aim), target?.key) : null;
  if (got && !got.yields) return got;
  const place = placeTarget();
  const best = place?.act || !got ? place : fight.prompt ? { ...got, prompt: place.prompt + ' · ' + got.prompt } : got;
  return best?.act || best?.prompt ? best : notices.target();
}

function placeTarget() {
  const club = clubs.target;
  if (busStops.prompt) return { prompt: busStops.prompt, act: () => busStops.act() };
  if (interiors.prompt) return { prompt: interiors.prompt, act: () => interiors.act() };
  if (club) return club;
  if (fight.call) return fight.call;
  const under = spotTarget();
  return fight.prompt ? { ...under, prompt: [fight.prompt, under?.prompt].filter(Boolean).join(' · ') } : under;
}

function spotTarget() {
  if (farm.prompt) return { prompt: farm.prompt, act: () => farm.act() };
  if (fishing.prompt) return { prompt: fishing.prompt };
  if (seats.prompt) return { prompt: seats.prompt, act: () => seats.find() && seats.sit() };
  if (meets.prompt) return { prompt: meets.prompt, act: () => meets.act() };
  if (lines.prompt) return { prompt: lines.prompt, act: () => lines.act() };
  if (farming.prompt) return { prompt: farming.prompt, act: () => farming.act() };
  return null;
}

function updatePrompt() {
  const el = $('prompt');
  const html = stackPrompt(target?.prompt || '', target?.hold?.label);
  el.hidden = !html;
  if (el.innerHTML !== html) el.innerHTML = html;
  el.classList.toggle('hold', !!target?.hold);
  const held = target?.press || press;
  el.style.setProperty('--hold', held.step(target, performance.now()).toFixed(3));
  el.classList.toggle('intent', held.intent);
  notices.update();
  notices.arm(target?.notice);
}

function hourSetting() {
  return devHour ?? gameNow().hour;
}
function weatherKind() {
  return devWeather || weatherAt(serverClock.now()).kind;
}
function weatherLook() {
  return devWeather || weatherMix(serverClock.now());
}
function updateClock() {
  phone.setClock(clockLabel(hourSetting()), weatherAt(serverClock.now()), mp.net.status === 'off' ? '' : mp.net.population, hourSetting());
}

const mapOpen = () => held?.active === 'phone' && phone.app === 'map';

function openMap() {
  openPhone('map');
}

function pingFriend(code) {
  const f = friendMarks.find(code);
  if (!f || state !== 'play') return;
  if (!mapOpen()) openMap();
  fullMap.center(f.x, f.z);
  fullMap.ping(f.x, f.z, f.color);
}

function markPeer(peer) {
  marks.add(peer.state.x, peer.state.z, { quiet: true });
  toast('Waypoint set', 1400);
}

const markers = () => ({
  player: { x: P.pos.x, z: P.pos.z, heading: P.heading },
  players: [...mp.net.peers.values()].filter((p) => p.state).map((p) => ({ x: p.state.x, z: p.state.z, name: p.name, color: p.look?.topColor, friend: social.isFriend(p.code), pinned: friendMarks.pinned(p.code) })).concat(friendMarks.markers()),
  ...farming.markers(),
  ...fishing.markers(),
  waypoints: marks.markers(),
  pings: marks.dots(),
  checkpoints: meets.checkpoints() || lines.checkpoints() || [],
  fight: fightZone(),
  fightZones: fight.zones(),
  ...units.markers(),
});

const fullMap = new FullMap($('map'), mapTiles, {
  physics,
  places: places.list,
  markers: () => ({ ...markers(), stops: busStops.markers() }),
  onPick: (x, z, reach, pull) => marks.toggle(x, z, reach, pull),
  onPing: (x, z) => marks.pingAt(x, z),
  snap,
  locate: () => P.pos,
});
function fitView() {
  renderer.setSize(innerWidth, innerHeight);
  quality.apply();
  resizePost();
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  if (mapOpen()) fullMap.draw();
}
addEventListener('resize', fitView);
fitView();

function setOption(key, value) {
  if (AUDIO.includes(key)) return setSound(key, value);
  settings[key] = value;
  store.set('settings', settings);
  if (key === 'view') cam.view = value;
  if (key === 'fps') devPanel.setMode(value);
  if (key === 'fpsCap') quality.setCap(value);
  if (key === 'voice' || key === 'voiceMute') {
    calls.volume();
    partyCall.volume();
  }
  if (key === 'look') applyLook(value, renderer, post);
  if (key === 'multiplayer') mp.setEnabled(value);
  if (key === 'chat') mp.setChat(value);
  if (key === 'unfiltered') mp.safety.unfiltered = value;
  if (key === 'announce') mp.setAnnounce(value);
  if (key === 'feed') mp.setFeed(value);
  syncMenu();
  updateClock();
}

function levels() {
  return { volume: settings.volume / 100, music: settings.music / 100, sfx: settings.sfx / 100, env: settings.env / 100 };
}

function setSound(key, value) {
  settings[key] = value;
  store.set('settings', settings);
  sound.setEnabled(settings.sound);
  sound.setVolumes(levels());
  introVolume.sync();
  syncMenu();
}

function syncMenu() {
  $('opt-fun').checked = settings.fun;
  $('opt-look').value = settings.look;
  $('opt-sound').checked = settings.sound;
  $('opt-fps').value = String(settings.fps);
  $('opt-fpscap').value = String(settings.fpsCap);
  $('opt-multiplayer').checked = settings.multiplayer;
  $('opt-fov').value = settings.fov;
  $('opt-fov-val').textContent = settings.fov + '°';
  $('opt-chat').checked = settings.chat;
  $('opt-unfiltered').checked = settings.unfiltered;
  $('opt-announce').checked = settings.announce;
  $('opt-feed').checked = settings.feed;
  $('opt-aim').value = settings.aim;
  $('opt-speedfx').value = settings.speedFx;
  $('opt-shake').checked = settings.shake;
  $('opt-shake-amt').value = settings.shakeAmt;
  $('opt-shake-val').textContent = settings.shakeAmt + '%';
  $('opt-shake-row').hidden = !settings.shake;
  for (const k of ['volume', 'music', 'sfx', 'env']) {
    $('opt-' + k).value = settings[k];
    $('opt-' + k + '-val').textContent = settings[k] + '%';
  }
  $('opt-voice').value = settings.voice;
  $('opt-voice-val').textContent = settings.voice + '%';
  $('opt-voice-mute').checked = settings.voiceMute;
  $('opt-voice-mode').value = settings.voiceMode;
  syncLook();
}
$('opt-fun').addEventListener('change', (e) => raceMode.set(e.target.checked));
$('opt-look').addEventListener('change', (e) => setOption('look', lookName(e.target.value)));
$('opt-sound').addEventListener('change', (e) => setOption('sound', e.target.checked));
$('opt-fps').addEventListener('change', (e) => setOption('fps', Number(e.target.value)));
$('opt-fpscap').addEventListener('change', (e) => setOption('fpsCap', Number(e.target.value)));
$('btn-export-log').addEventListener('click', () => devPanel.exportLog());
$('btn-reset-tips').addEventListener('click', () => { tips.reset(); toast('Tips reset', 1400); });
$('btn-copy-summary').addEventListener('click', () => devPanel.copySummary());
$('opt-multiplayer').addEventListener('change', (e) => setOption('multiplayer', e.target.checked));
$('opt-fov').addEventListener('input', (e) => setOption('fov', Number(e.target.value)));
$('opt-chat').addEventListener('change', (e) => setOption('chat', e.target.checked));
$('opt-unfiltered').addEventListener('change', (e) => setOption('unfiltered', e.target.checked));
$('opt-announce').addEventListener('change', (e) => setOption('announce', e.target.checked));
$('opt-feed').addEventListener('change', (e) => setOption('feed', e.target.checked));
$('opt-aim').addEventListener('change', (e) => setOption('aim', e.target.value));
$('opt-speedfx').addEventListener('change', (e) => setOption('speedFx', e.target.value));
$('opt-shake').addEventListener('change', (e) => setOption('shake', e.target.checked));
$('opt-shake-amt').addEventListener('input', (e) => setOption('shakeAmt', Number(e.target.value)));
for (const k of ['volume', 'music', 'sfx', 'env']) $('opt-' + k).addEventListener('input', (e) => setOption(k, Number(e.target.value)));
$('opt-voice').addEventListener('input', (e) => setOption('voice', Number(e.target.value)));
$('opt-voice-mute').addEventListener('change', (e) => setOption('voiceMute', e.target.checked));
$('opt-voice-mode').addEventListener('change', (e) => { setOption('voiceMode', e.target.value); voice.release(true); });
$('btn-map').addEventListener('click', openMap);
$('btn-unstuck').addEventListener('click', () => trav.unstuck());
$('phone-btn').addEventListener('click', () => (held.active === 'phone' ? held.close() : openPhone()));
$('tips-btn').addEventListener('click', () => openGuide());
$('feedback-btn').addEventListener('click', () => feedback.show());
$('btn-feedback').addEventListener('click', () => feedback.show());
$('parcels-btn').addEventListener('click', () => (held.active === 'parcels' ? held.close() : held.open('parcels') && setState('play')));
$('inv-btn').addEventListener('click', (e) => available(e.currentTarget) && (held.active === 'inventory' ? held.close() : held.open('inventory') && setState('play')));

let creditsTimer = 0;
function fadeCredits(ms) {
  clearTimeout(creditsTimer);
  creditsTimer = setTimeout(() => $('credits').classList.add('gone'), ms);
}
for (const ev of ['keydown', 'pointerdown', 'wheel']) addEventListener(ev, (e) => { if (state === 'play' && !e.target.closest?.('#credits')) fadeCredits(0); }, { capture: true, passive: true });

/**
 * Commits a new name through the server's filter and cooldown, then wears it. Before Play a new account saves it as a
 * draft name (others see it; changing it stays free) that becomes the account's first name when the player starts.
 */
async function rename(v) {
  const r = await renameAccount(v, !started && !account.name);
  if (r.ok) updateLook({ name: r.name });
  return r;
}

function updateLook(patch) {
  if (!booted) {
    draft = { ...draft, ...patch };
    drafted = true;
    return charLook.sync();
  }
  trying = null;
  avatar.setLook({ ...avatar.look, ...patch });
  if (state !== 'intro') {
    store.set('look', avatar.look);
    saveProfile(avatar.look);
  }
  mp.setLook(avatar.look);
  charLook.sync();
}

/**
 * Try-on hook for Parcels and the Shop: wears resolved fit entries [id, c, w, s, u] on the local avatar, seen by peers too,
 * without saving it. endTryOn() puts the look back; endTryOn(true) keeps the piece on and saves the look.
 */
function tryOn(...entries) {
  trying ??= avatar.look;
  avatar.setLook({ ...trying, fit: entries.reduce(wearPiece, trying.fit) });
  mp.setLook(avatar.look);
}
function endTryOn(keep = false) {
  if (!trying) return;
  if (keep) return updateLook({ fit: avatar.look.fit });
  avatar.setLook(trying);
  trying = null;
  mp.setLook(avatar.look);
}

syncMenu();
const systemInfo = () => ({
  version: versionLabel(), sha: build.sha,
  browser: navigator.userAgent,
  gpu: gpuName(renderer.getContext()),
  screen: screen.width + 'x' + screen.height + ' @' + devicePixelRatio + 'x, window ' + innerWidth + 'x' + innerHeight,
  cores: navigator.hardwareConcurrency, deviceMemory: navigator.deviceMemory, touch: TOUCH,
  room: mp.net.room, quality: { tier: QUALITY.tier, mode: quality.mode, scale: quality.scale, hz: quality.hz, shadows: QUALITY.shadows, over: graphics.over, floor: quality.floored, software: gpuProbe()?.software, fill: gpuProbe()?.fill },
  settings,
});
const worldInfo = () => {
  let vehiclesShown = 0, driven = 0;
  for (const it of world.vehicles.items) { if (it.on) vehiclesShown++; if (it.driver) driven++; }
  return { crowd: world.crowd.count, visitors: world.crowd.visitors.count, dogs: world.crowd.visitors.dogs, wildlife: wildlife.agents.filter((a) => a.on).length, vehicles: world.vehicles.items.length, vehiclesShown, driven, remote: drive.remote.size, version: versionLabel() };
};
const devPanel = new DevPanel({ renderer, scene, net: mp.net, quality, world: worldInfo, system: systemInfo, toast, close: () => setOption('fps', 0) });
devPanel.setMode(settings.fps);
canvas.addEventListener('webglcontextlost', () => note('error', 'WebGL context lost'));
canvas.addEventListener('webglcontextrestored', () => note('page', 'WebGL context restored'));
sampleEvery(10000, () => {
  const s = prof.stats(10000);
  const r = (v) => Math.round(v * 10) / 10;
  return { fps: r(s.fps), p50: r(s.p50), p95: r(s.p95), max: r(s.max), hitches: s.hitches, draws: renderer.info.render.calls, tris: renderer.info.render.triangles, programs: renderer.info.programs?.length, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, heap: heap(), peers: mp.net.peers.size, state, x: Math.round(P.pos.x), z: Math.round(P.pos.z) };
});
setInterval(updateClock, 1000);
updateClock();

const wildlife = new Wildlife({ scene, data, physics, sound, frenzies: () => fishing.frenzies?.live });
const seascape = new Seascape({ scene, sound, ships });
const aircraft = new Aircraft({ scene, sound, sky: sky.uniforms });
await Promise.race([Promise.all([loadEvents(), loadNewsletter()]), new Promise((r) => setTimeout(r, 2500))]);
new DerbyProps({ scene, ground: heightAt, signs: fishing.spotSigns, spots: places.resolve(POSTERS.map((n) => [n, n])), open: openGround });
newsBoard = new NewsBoard({ scene, ground: heightAt, open: openGround, player: P, read: () => openPhone('news') });
bootMark('systems');
const gpuTag = ((gpuProbe()?.software ? 'software ' : gpuProbe()?.slowFill ? 'slowfill ' : '') + gpuFamily(gpuName(renderer.getContext()))).slice(0, 60);
watchLongFrames({
  dev: TOUCH ? 'touch' : 'desktop',
  tier: () => resolvedTier(graphics),
  hitch: (t0, t1) => prof.hitchIn(t0, t1),
  gpuMs: (t0, t1) => gpuTime.max(t0, t1),
  canvas,
  lastFrame: () => prof.start,
  span: () => { const w = prof.takeSpan(); return quality.paceMs >= 50 ? null : w; },
  gpu: gpuTag,
  par: renderer.extensions.has('KHR_parallel_shader_compile'),
  state: () => (state !== 'play' ? [booting ? 'load' : 'menu'] : [P.driving ? 'drive' : P.riding ? 'ride' : Math.hypot(P.vel.x, P.vel.z) > 0.5 ? 'walk' : 'still', ...(interiors.inside ? ['interior'] : []), ...(held.active ? ['ui'] : [])]),
});
const playSample = playSampler({ renderer, gpuTime, dev: TOUCH ? 'touch' : 'desktop', gpu: gpuTag, tier: () => resolvedTier(graphics), playing: () => state === 'play' && quality.paceMs < 50, mode: () => (P.driving ? 'drive' : P.riding ? 'ride' : held.active ? 'ui' : Math.hypot(P.vel.x, P.vel.z) > 0.5 ? 'walk' : 'still'), where: () => interiors.inside?.id, scale: () => quality.scale, crowd: () => world.crowd.count + world.crowd.visitors.count + mp.net.peers.size });
const warmMaterials = [...highlight.materials, ...(rapture?.materials ?? []), ...interiors.materials, ...shopStaff.materials, ...hubFolk.materials, ...quests.materials, ...clubs.materials, ...farm.materials, ...shops.materials, ...busStops.materials, ...trav.materials, ...meets.materials, ...lines.materials, ...valet.materials, ...hubs.materials, ...world.furniture.materials, ...world.poolMaterials, ...world.trafficLightMaterials, ...world.vehicles.materials, ...traffic.materials, ...fishing.materials, ...parcels.materials, ...wildlife.materials, ...fungi.materials, ...seascape.materials, ...charters.materials, ...ships.materials, ...(crafts?.materials ?? []), ...aircraft.materials, ...posters.materials, ...marks.materials, ...units.materials, ...sky.clouds.materials, ...fight.materials, ...mp.players.materials, ...carry.materials, ...courier.materials, displayMaterial(), backdrop.material].filter(Boolean);
const lookWarm = warmRoom([faceShot(avatar.look), ...inventory.warmShots()]).then(() => inventory.primeTools()).then(() => charLook.warm()).then(() => shopPhone?.warm()).catch(() => {});
const warmArgs = () => ({ shadows: !!QUALITY.shadows, materials: warmMaterials, pairs: () => mp.players.fadePairs(avatar), screen: lookScreen(post), sceneTarget: post.scene });
const lazy = lazyWarm(renderer, LAZY_WARM), warmNear = lazy ? nearTo([P.pos, camera.position], WARM_NEAR) : null;
const restoring = rewarmOnRestore(canvas, () => warmUp(renderer, scene, camera, warmArgs()).then(() => prof.absorb(renderer.info.programs)));
const warming = Promise.all([
  warmUp(renderer, scene, camera, { ...warmArgs(), near: warmNear }).then(() => sky.clouds.prime(renderer)),
  lookWarm,
  import('./ui/phone/tipsguide.js').then((m) => { loadedGuide ??= m; }).catch(() => {}),
  decorPhone?.warm().catch(() => {}),
  marketPhone?.warm().catch(() => {}),
]);
pruneChunks();
if (firstRun) lookWarm.then(() => state === 'intro' && !phone.risen && (ungate($('phone')), phone.rise()));
let last = performance.now();
let wetReady = false;
let warmed = false, drawn = null;
let benching = false, graphicsPanel = null;

function setGraphics(g) {
  saveGraphics((graphics = g));
  applyGraphics(g);
  quality.setMode(QUALITY.scale);
  resizePost();
  graphicsPanel?.sync(graphics);
}

/** Auto's first benchmark, timed on the game's own draws in play: it only stores the tier, for the next load, and nudges when that differs. */
function benchOnce() {
  Promise.resolve(world.stream?.done).then(() => frameBench.start(QUALITY.tier));
  frameBench.result.then((r) => {
    const g = graphicsSave();
    if (!r || g.preset !== 'auto' || g.bench) return;
    const { ms } = r, tier = autoTier(r.tier);
    saveGraphics((graphics = { ...g, bench: { tier, ms: Math.round(ms * 10) / 10, at: Date.now() } }));
    graphicsPanel?.sync(graphics);
    if (tier !== QUALITY.tier) graphicsNudge($('gfx-nudge'), TIERS.indexOf(tier) > QUALITY.level, () => { saveSpot(); reloadAt(here()); });
  });
}

async function runBench(abort) {
  benching = true;
  graphicsPanel?.sync(graphics, true);
  const { x, z } = busStops.hub, y = heightAt(x, z), d = Math.hypot(x, z) || 1;
  const view = new THREE.PerspectiveCamera(BASE_FOV, innerWidth / innerHeight, 0.1, 7000);
  view.position.set(x, y + 6, z);
  view.lookAt(x - (x / d) * 120, heightAt(x - (x / d) * 120, z - (z / d) * 120) + 2, z - (z / d) * 120);
  world.update(0, performance.now() / 1000, hourSetting(), new THREE.Vector3(x, y, z), weatherKind(), weatherLook());
  const ms = await benchmark(renderer, () => post.render(scene, view), 3, abort);
  benching = false;
  if (ms == null) return graphicsPanel?.sync(graphics);
  setGraphics({ ...graphics, bench: { tier: autoTier(benchTier(ms, QUALITY.tier)), ms: Math.round(ms * 10) / 10, at: Date.now() } });
}

const clock = new FixedStep();
const transform = (o) => new Track((v) => {
  v.length = 0;
  v.push(o.position.x, o.position.y, o.position.z, o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w);
}, (v) => {
  o.position.set(v[0], v[1], v[2]);
  o.quaternion.set(v[3], v[4], v[5], v[6]);
}, { quat: 3 });
const carFields = (it) => new Track((v) => {
  v.length = 0;
  v.push(it.x, it.y, it.z, it.a, it.pitch, it.roll);
}, (v) => {
  [it.x, it.y, it.z, it.a, it.pitch, it.roll] = v;
}, { angles: [3, 4, 5] });
const shown = [transform(avatar.root), transform(bikeMesh)];
const view = new Track((v) => {
  v.length = 0;
  v.push(P.pos.x, P.pos.y, P.pos.z, P.heading, P.vis, P.dip);
}, (v) => {
  P.pos.set(v[0], v[1], v[2]);
  [, , , P.heading, P.vis, P.dip] = v;
}, { angles: [3] });
const cars = new Map();
const moving = () => {
  const list = [...drive.loose.values()].map((b) => b.it);
  if (P.driving) list.push(P.driving.it);
  return drive.moving(list);
};
function simulate(h) {
  step(h);
  drive.tick(h);
  fight.physics(h);
  sports.physics(h);
}
function frame(now) {
  if (benching || restoring()) {
    last = now;
    return requestAnimationFrame(loop);
  }
  if (!quality.due(now, !windowFocused || (state === 'intro' && intro.idle) || handbook.open)) return requestAnimationFrame(loop);
  prof.frame(now, quality.paceMs);
  quality.begin(now);
  const elapsed = (now - last) / 1000, dt = Math.max(0, Math.min(0.05, elapsed));
  last = now;
  renderer.info.reset();
  for (const t of shown) t.restore();
  for (const it of cars.keys()) world.vehicles.place(it);
  if (!realm.inside) traffic.update(serverClock.now(), P.pos);
  prof.lap('traffic');
  drive.syncRemote(mp.net.peers);
  helm.frame(serverClock.now());
  charters.update(serverClock.now(), P.pos, realm.inside);
  ships.update(serverClock.now(), P.pos, realm.inside);
  restore.frame(state === 'play', dt);
  aboard.carry(shown[0], view);
  aboard.sync(mp.net);
  prof.lap('charters');
  const n = clock.advance(elapsed), posed = avatar.queued;
  for (let i = 0; i < n; i++) {
    if (i === n - 1) {
      for (const t of shown) t.begin();
      view.begin();
      const live = moving();
      for (const it of cars.keys()) if (!live.includes(it)) cars.delete(it);
      for (const it of live) (cars.get(it) || cars.set(it, carFields(it)).get(it)).begin();
    }
    simulate(TICK);
  }
  aboard.update();
  if (n) {
    for (const t of shown) t.end();
    view.end();
    for (const t of cars.values()) t.end();
  }
  const alpha = clock.alpha;
  for (const t of shown) t.show(alpha);
  for (const [it, t] of cars) t.lend(alpha, () => world.vehicles.place(it));
  if (n && avatar.queued === posed) avatar.queued = avatar.last = null;
  if (avatar.queued) avatar.draw(dt, alpha);
  prof.lap('step');
  cabin.frame(serverClock.now(), dt, state === 'play', mp.net.peers, P.pos, realm.inside, alpha);
  cabin.sync(mp.net);
  prof.lap('crafts');
  knockcam.update(dt);
  prof.lap('knockcam');
  held.update(dt);
  partyHud?.syncShortcut();
  syncClose(dismissFree());
  study.update(dt);
  prof.lap('held');
  courier.update(dt);
  prof.lap('courier');
  speedFx.update(dt, P.pos, {
    on: state === 'play' && !knockcam.active && !photo.active && !held.focus && !clubs.focus,
    level: settings.speedFx,
  });
  const ride = P.driving && cars.get(P.driving.it);
  drone.fly(dt, droneInput());
  view.lend(alpha, () => {
    if (ride) ride.lend(alpha, () => rig.update(dt));
    else rig.update(dt);
    mp.players.drawn.copy(P.pos);
  });
  const shot = intro.update(dt, now, camera, state === 'intro');
  camera.updateMatrixWorld();
  const focus = shot?.focus ?? P.pos, near = intro.near(P.pos), hour = shot?.hour ?? hourSetting(), look = shot?.weather ?? weatherLook(), kind = shot?.weather ?? weatherKind();
  prof.lap('camera');
  trav.update(dt, camera);
  if (state === 'play') wardrobe.update(trav.bests);
  prof.lap('traverse');
  const veil = focusView && !knockcam.active;
  veilPaint(dt, veil);
  mp.players.veil = veil || (clubs.playing && !knockcam.active);
  mp.update(dt, camera, P, Math.abs(bike.speed), state, avatar.act, trav.tumble.pack(), flashlight.shining(P));
  discordShout.update(dt);
  prof.lap('multiplayer');
  voice.update(camera, P.pos);
  prof.lap('voice');
  drive.attach();
  cabin.attach(mp.players);
  drive.audio(dt, state === 'play' && (K.held(keys, 'forward') || (touch?.move.y || 0) > 0.3) ? 1 : 0);
  prof.lap('driving');
  const lit = sky.update(dt, camera, focus, renderer, { hour, day: shot?.day ?? gameNow().dayOfYear + hour / 24, weather: look, shadows: !!QUALITY.shadows, storm: weatherAt(serverClock.now()).event === 'storm' });
  world.setWindowGlow(lit.glow, lit.day);
  setNight(lit.day);
  traffic.light(lit.day);
  ships.light(lit.day);
  lightPool.update(dt, realm.inside && !hubs.busy ? 1 : lit.glow, focus, camera);
  prof.lap('sky');
  skyEvents.update(dt, { now: serverClock.now(), day: lit.day, weather: look, storm: weatherAt(serverClock.now()).event === 'storm' });
  prof.lap('skyevents');
  flashlight.update(P, drone.on || study.focus || held.focus || clubs.focus ? null : camera.getWorldDirection(lookDir), drive.lamps() ?? (P.riding ? bikeRide(bikeMesh, bike.heading) : null), 1 - lit.day);
  Beam.dark(Math.min(1, Math.max(0, (0.75 - lit.day) / 0.5)));
  prof.lap('flashlight');
  clubGear.update(dt, lit.day);
  fight.update(dt, lit.day, alpha);
  prof.lap('gear');
  fishing.update(dt);
  prof.lap('fishing');
  lobbies.update();
  units.update(dt);
  visits?.update();
  decor.update();
  painter.update(dt);
  realm.update(dt);
  recall?.update(dt);
  furnish?.update();
  rapture?.update(dt);
  prof.lap('residences');
  carry.update(dt);
  prof.lap('carry');
  sports.update(dt, alpha);
  prof.lap('sports');
  coinFlip.update(dt);
  prof.lap('coinflip');
  parcels.update(dt);
  prof.lap('parcels');
  handbook.update(dt, state === 'play');
  prof.lap('handbook');
  photo.update(dt);
  prof.lap('photo');
  fungi.update(now);
  prof.lap('fungi');
  farming.update(now);
  prof.lap('farming');
  clubs.update(dt);
  prof.lap('clubs');
  farm.update(dt);
  prof.lap('farm');
  shops.update(dt);
  prof.lap('shops');
  posters.update(dt);
  prof.lap('posters');
  busStops.update();
  prof.lap('transit');
  raceMode.indoors(interiors.inside);
  meets.update(dt);
  clearCourse.update();
  lines.update(dt);
  valet.update(dt, state === 'play' && !realm.inside && !interiors.inside);
  const leaveHeld = state === 'play' && K.held(keys, 'leave');
  raceHud.update(leaveHeld);
  leave.update(state === 'play' && !raceHud.live, leaveHeld);
  prof.lap('races');
  bounds.update(dt);
  prof.lap('bounds');
  if (!realm.inside) wildlife.update(dt, P.pos, lit.day, interiors.inside);
  prof.lap('wildlife');
  if (!realm.inside) seascape.update(dt, { pos: P.pos, camera, day: lit.day, inside: interiors.inside });
  prof.lap('seascape');
  if (!realm.inside) aircraft.update(dt, { now: serverClock.now(), camera, day: lit.day, weather: look, inside: interiors.inside });
  prof.lap('aircraft');
  if (!realm.inside) {
    world.update(dt, now / 1000, hour, focus, kind, look, near);
    props.update(dt, focus);
    beaches?.update(focus);
    shore.update(focus, camera);
    southShore?.update(P.pos, 1 - lit.day, now / 1000);
  }
  prof.lap('world');
  if (!realm.inside) {
    interiors.update(dt, P.pos, lit.glow);
    shopStaff.update(dt);
  } else if (hubs.busy) shopStaff.update(dt);
  hubFolk.update(dt);
  quests.update(dt);
  hubs.update(dt, lit.glow);
  prof.lap('interiors');
  PAINT.uFocus.value.set(P.pos.x, P.pos.y + 1.2, P.pos.z);
  PAINT.uTime.value = now / 1000;
  PAINT.uCloud.value = lit.cover;
  const speed = Math.hypot(P.vel.x, P.vel.z);
  const walking = state === 'play' && (((P.grounded || P.air < 0.12) && !P.riding && !P.driving && !P.swimming && speed > 0.6) || !!P.wallrun);
  const wet = (x, z) => heightAt(x, z) < wetLine();
  prints.update(dt, { pos: P.pos, heading: P.heading, step: Math.floor((avatar.phase - Math.PI / 2) / Math.PI), on: walking && P.kind === 'sand', ground: heightAt, wet });
  sound.update(dt, {
    weather: weatherKind(), hour: hourSetting(), day: lit.day, height: P.pos.y - heightAt(P.pos.x, P.pos.z),
    walking, speed, swimming: state === 'play' && P.swimming, swim: P.swimming ? speed : 0, wade: P.water != null && P.grounded && !P.swimming ? speed : 0,
    surface: P.wallrun ? 'pave' : P.kind === 'sand' && wet(P.pos.x, P.pos.z) ? 'wetsand' : P.kind, tyre: state === 'play' && P.riding && P.grounded ? Math.abs(bike.speed) : 0, gait: avatar.phase,
    pedal: state === 'play' && P.riding && K.held(keys, 'forward'), rush: P.riding ? Math.abs(bike.speed) : P.grounded ? 0 : Math.hypot(P.vel.x, P.vel.y, P.vel.z),
    listener: camera, pos: P.pos, clock: CLOCK, fountain: FOUNTAIN, zone: locator.zone, tension: fight.active,
  });
  prof.lap('sound');
  const wetTarget = blend(look, { rain: 1, snow: 0.4 });
  PAINT.uWet.value = wetReady ? PAINT.uWet.value + (wetTarget - PAINT.uWet.value) * Math.min(1, dt * 0.25) : wetTarget;
  wetReady = true;
  updateFoliage(serverClock.now(), shot?.season ?? devSeason, shot?.snow ?? devSnow);
  PAINT.uSkyTint.value.copy(sky.uniforms.horizon.value);
  updateKit(lit.day);
  kitIndoors(avatar.material, !!interiors.inside, dt);
  ring.update(dt);
  backdrop.update(dt, camera, P.pos);
  PAINT.uWind.value.set(now / 1000 * 5, now / 1000 * 1.6);
  renderer.shadowMap.enabled = !!QUALITY.shadows;
  post.final.uniforms.uSpeed.value = speedFx.amt;
  post.final.uniforms.uTime.value = (now / 1000) % 1000;
  post.fightZone(fightZone(), dt);
  underwater?.update(dt, camera);
  quality.beforeRender();
  target = state === 'intro' ? null : resolveTarget();
  highlight.show(target?.hl, dt);
  if (warmed && !realm.inside) world.far.update(camera.position);
  prof.lap('uniforms');
  if (warmed) {
    if (state !== 'intro' || !intro.idle) {
      const draw = () => post.render(scene, camera);
      if (frameBench.on) frameBench.draw(draw, state === 'play' && windowFocused);
      else gpuTime.draw(draw, prof.start);
    }
    prof.lap('render');
    photo.capture();
    prof.lap('photo capture');
    drawn?.();
  }
  if (focused() !== focusView) document.body.classList.toggle('focus-view', (hud.focus = focusView = !focusView));
  if (state !== 'intro') {
    minimap.draw(markers(), cam.yaw);
    labels.update(now, state === 'intro' || interiors.inside || clubs.indoors || !!realm.inside);
    locator.update(now);
    updatePrompt();
    hud.update(dt);
    kickMeter.update();
    if (calls.call) callScreen.syncChip(state === 'play' && !held.active && !mp.chat.isOpen && !focused());
    sonar.frame();
    inviteLanding.update(state === 'play' && !interiors.inside && !realm.inside);
    tips.tick(dt);
    saveNudge.tick(dt);
    fightNudge.tick(dt);
    homeNudge?.tick(dt);
    cinematic.update(dt);
    friendMarks.update(state !== 'intro' && !interiors.inside && !realm.inside);
    marks.update(state === 'play', raceBeam(), trackOffer.sync());
    touch?.update();
    world.crowd.hud(camera, state === 'play' && !realm.inside);
    if (mapOpen()) fullMap.draw();
  }
  prof.lap('hud');
  quality.end();
  devPanel.update(now);
  prof.lap('devpanel');
  prof.end(renderer.info.programs);
  playSample?.tick();
  bootProgress?.frame(now, !booting && state === 'play' && windowFocused);
  frameBench.end();
  requestAnimationFrame(loop);
}


guardUpdates({ skyEvents, knockcam, held, study, trav, wardrobe, mp, voice, lightPool, clubGear, fight, fishing, lobbies, units, decor, painter, realm, recall, rapture, carry, sports, coinFlip, parcels, handbook, photo, fungi, farming, clubs, farm, shops, posters, busStops, meets, clearCourse, lines, raceHud, wildlife, seascape, aircraft, world, props, shore, interiors, shopStaff, hubFolk, quests, prints, sound, ring, labels, locator, hud, friendMarks, marks, touch, devPanel, traffic, flashlight, rig, speedFx });
const loop = keepAlive(frame);
requestAnimationFrame(loop);

await warming;
await paintSettled();
warmed = true;
bootFrame('first frame');
await Promise.race([new Promise((r) => { drawn = r; }), new Promise((r) => setTimeout(r, 1000))]);
drawn = null;
bootMark('shaders');
const benchFirst = graphics.preset === 'auto' && !graphics.bench && !PINNED && !devQuery.has('perf');
sound.prepare();
aircraft.prepareSound();
skyEvents.prepareSound();
const dressed = new Promise((r) => (window.requestIdleCallback || ((fn) => setTimeout(fn, 300)))(() => r(dressShore()), { timeout: 3000 }));
await settle(Promise.all([dressed, bootFinish({ renderer, scene, camera, world, quality, heightAt, teleport, start: () => start(true) })]).then(endPrefetch).then(closeOffThread));
hubs.prime();
await warmLate(renderer, scene, camera, { shadows: !!QUALITY.shadows, sceneTarget: post.scene, near: warmNear });
world.near.settle(intro.near(P.pos));
post.render(scene, camera);
prof.absorb(renderer.info.programs);
prof.ownerOf = programOwner(renderer, scene);
phone.setStatus('', true);
loaded();
booting = false;
if (lazy) warmRest(renderer, scene, camera, { shadows: !!QUALITY.shadows, materials: warmMaterials, sceneTarget: post.scene, from: P.pos, built: () => prof.absorb(renderer.info.programs) }).catch((e) => console.warn('[warm] the rest of the warm-up failed: ' + e.message));
funnelLoaded({
  where: () => (state === 'intro' ? (phone.screen === 'onboard' ? 'onboard' + (phone.step | 0) : 'title') : state !== 'play' ? 'menu' : held.active === 'phone' ? 'phone' : held.active ? 'menu' : focused() ? 'busy' : 'play'),
  probe: () => ({ x: P.pos.x, z: P.pos.z, chat: mp.chat.saidAt > -Infinity, peers: mp.net.peers.size, near: !!hud.nearId && mp.net.peers.has(hud.nearId), tier: resolvedTier(graphics), busy: (id) => engaged[id]() }),
});
intro.ready(QUALITY.level > 0);
if (state === 'intro' && !phone.risen) phone.rise();
greetDerby((n) => notices.post(n));
newsNotes((n) => notices.post(n));
if (devQuery.has('autostart')) start(true);
if (devQuery.has('probe')) window.__probe = { P, helm, aboard, charters, fishing, teleport, engaged, net, cam, trav, settings, serverClock, target: () => target, prompt: () => document.getElementById('prompt')?.textContent };
if (benchFirst) benchOnce();
remoteLook.then(() => {
  if (!account.online) return;
  study.load();
  transcript.load();
  checkin?.start();
  quests.load();
  greetFixed((n) => notices.post(n));
});
const here = () => ({ x: P.pos.x, z: P.pos.z, heading: P.heading, label: 'where you were' });
graphicsPanel = new GraphicsPanel({
  preset: $('opt-graphics'),
  bench: { button: $('btn-bench'), value: $('opt-bench-val') },
  advanced: $('opt-advanced'),
  toggle: $('opt-advanced-on'),
  reload: { row: $('opt-reload-row'), button: $('btn-gfx-reload') },
  change: setGraphics,
  run: () => { if (!benching) runBench(); },
  restart: () => {
    saveSpot();
    reloadAt(here());
  },
});
graphicsPanel.sync(graphics);
guardContext(canvas, here);
const updateShow = updateBanner($('update'), () => {
  saveSpot();
  reloadAt(here());
});
const showUpdate = () => updateShow([...mp.net.peers.values()].some((p) => p.build && p.build.sha !== build.sha));
checkVersion = watchVersion(showUpdate);
net.on('join', (p) => {
  if (!p.build || !build.sha || p.build.sha === build.sha) return;
  note('net', p.name + ' is on build ' + p.build.sha.slice(0, 7) + ' (' + p.build.built + '), this tab runs ' + build.short + '; messages may not match');
  if (p.build.built > (build.built || '')) checkVersion();
  else if (!$('update').hidden) showUpdate();
});
