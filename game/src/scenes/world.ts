/**
 * The overworld: the map, everything standing on it, and the player walking
 * tile by tile. Walking uses the kernel's own walkable() so the client never
 * lets a player stand where the kernel would refuse a step. The painted
 * walker resolves kit objects at their feet. The pixel walker uses tiles.
 *
 * Everything cosmetic on top of the plain valley sits behind RICH (config.ts):
 * detail (tile variants, tone patches, canopies, edge strips, shadows), motion
 * (frames, sway, ambient life, footstep dust, idles) and light (dusk, glows,
 * dapple, mist, fades).
 * With every group off the scene is the plain valley, object for object.
 */
import * as Phaser from 'phaser';
import {
  DEFAULT_LOG_LIES,
  defaultLogLie,
  type Action,
  type Bundle,
  BURNING_BRANCH,
  type FightOutcome,
  FULL_POWER,
  TOO_YOUNG,
  logLieError,
  type GameEvent,
  type Hazard,
  type Slot,
  appearSlots,
  campTile,
  regionOf,
  coverAt,
  findSlot,
  OWN_FIRE,
  fireBurns,
  fireOf,
  ownFireTakesWood,
  logMsOf,
  hazardsOf,
  lastDusk,
  headingOf,
  hourOf,
  inRect,
  isNight,
  isFireRing,
  KINDLE_FROM,
  noPileAt,
  makeWalkable,
  minuteOfDay,
  npcTile,
  nodeYield,
  resourceGrowthMs,
  clearedKeys,
  nextStage,
  placedAt,
  stageRect,
  predatorAt,
  resourceKind,
  resourceOf,
  riddleSlots,
  slotsAt,
  sees,
  spotOpen,
  frameRect,
  gaitStepMs,
  type Gait,
  sheetGrid,
  skyNumber,
  tagAt,
  treasureKind,
  windowOpen,
  type WorkKind,
  type Tile as KernelTile,
  carriedKind,
  flightRule,
  isGap,
  throwKind,
  lyingAt,
  settled,
  heldTorch,
  isTorch,
  isTownTile,
  type LyingTorch,
} from '@game/kernel';
import { app } from '../app';
import { aimLine, assistAim, chargeAt, preyOf, propImpactSurface, stoneImpact, stoneStop, stoneStopSurface, trembleAt, type ImpactSurface } from '../throw-charge';
import { BurntPlaces } from './burnt-places';
import { FireLogs, Piles, drawFireLies, logLiesKey, pileAt } from './piles';
import { facedPileOffer, fireLogAim, firePlacementPreview, firePlacementTile, firePointerTile, firstFireLog, layLog } from '../fire-laying';
import { StoneLayer } from './stones';
import { type AirTorch, LyingTorches, TORCH_FLAME_SHEET, TORCH_SHEET } from './lying-torches';
import { burningBranchTargetAt, hoopOfferAt, torchTargetAt } from '../torch-target';
import { TORCH_HOOP_SHEET, TorchHoops } from './torch-hoops';
import { ARMS_STONE_KIND, HAND_STONE_KIND, THROW_RELEASE_MS, flightMs } from '../stone-art';
import { sound, type FireHearing, type Heard, type Owner } from '../audio';
import { DISTANCES, type DistanceId } from '../audio/distance';
import { NightBell, atOldLantern, bellDip, dippedLight } from '../audio/night-bell';
import { MusicHold, SONG_OF, crossfadeMs, musicState, signalsOf } from '../audio/state';
import { SNEAK_STEP_LEVEL } from '../audio/steps';
import { DIG_SPOT_SPRITE, RICH, T } from '../config';
import { RANK, type SheetQueue, sheetQueue } from '../sheet-queue';
import { SignBoards } from '../sign-boards';
import { FAR_BELL, SMOKE_PUFFS, farBellDue, nearestChimney, smokeAlpha, smokeAt } from '../hookbridge';
import { castsShadow, kitRest, type Rest, sunTableOf } from '../cast';
import { catchTorch } from '../lain';
import { GroundHalos, HaloPlants, type HaloThing, coverPoints, letsHaloThrough } from '../ground-halo';
import { CastLayer, type Caster } from '../cast-layer';
import { campMarkers } from '../camp-markers';
import { restoreArtShown, slotCovered } from '../restore-art';
import { HeldLightWeather, TORCH_FLAME_FRAMES, TORCH_FLAME_MS, TORCH_PREFIX, torchAhead, torchCopy, torchFlameAt, torchPump, torchWork, untorched } from '../held-torch';
import { type FigureCover, FigureMask } from '../figure-mask';
import { FrameAlpha, NormalMaps, sheetKeyOf } from '../normal-maps';
import { firstRow } from '../map-shift';
import { MomentLight, momentPicture, momentPool } from '../moment-light';
import { POOL_ART, PaintedPool, type PoolCaster, type PoolLight, type UnlitBody } from '../painted-pool';
import { prepareFlameSheet } from '../flame-sheets';
import { FlameOver, type FlameSplit, type LogCovers } from '../flame-over';
import { bandRows, bendShifts } from '../flame-bend';
import { FlameLife, type FlameTint, flameTint } from '../flame-life';
import { easeStrength, FIRE_STRENGTH_LIT, fireStrength } from '../fire-strength';
import { type FlameAir, LIVE_FLAME } from '../flame-outline';
import { FireCracks, type FireAir, type FireCrack } from '../fire-cracks';
import { FIRE_SPARK_KEY, FIRE_SPARKS_FULL, FIRE_SPARKS_LITE, FireSparks, newSparkPlace, sparkPlace, type SparkFire } from '../fire-sparks';
import { type CasterBody, type CasterCover, LYING_PIECES, type SheetMaps, bodiesInReach, bodyInReach, poolLevelAt, restFrameOf, steadyCoverKey } from '../pool-casters';
import { frontCutOf } from '../painted-front';
import { CUT_KEY } from '../painted-cuts-core';
import { perches, roofTiles, shutTiles } from '../painted-wild';
import { herSuns } from '../her-shadow';
import { FLAME_LEVELS, PAINTED_LIGHTS, PAINTED_LIGHT_KINDS, type PaintedLightKind, twinLift } from '../light';
import { BodyTwins } from '../body-twins';
import { BOWL_CRACKLE, type BurningBowl, bowlHiss, burnBowl, stepBowl } from '../bowl-flames';
import { GATES, NIGHT_LAYERS, FIRE_SIDE_TINT, READ, heldLight, poolAt, poolHour, houseWindowLights, lampLights, windowLights, type Lamp, cloudAt, dappleAt, frameAlpha, frameAt, nightAt, shadeAt, tableOf, wearsBodyLight } from '../light';
import { LightLayer, litWindow, type Light } from '../light-layer';
import { frameShown, holdOf, removed, turnSetting } from '../hold-levers';
import { Flame, Sway, installMotion } from '../motion';
import { deviceAt, FOLLOW_PER_FRAME_60, followLerp } from '../free-place';
import { poolLightsUnder } from '../hold-rows';
import { STONE_GLIDE_MS, STONE_STEPS, type StoneView, stoneView } from '../stone';
import { type Clear, mistDensity, startsTool, toolsLying } from '../mist';
import { AIR_DENSITY, cloudBucket } from '../sky';
import { WorldAir, airSources, airZones, rainAir, type Local } from '../world-air';
import { DIRS, type Dir } from '../input';
import { WHISPERS, pickOf } from '../lore';
import { EffectLayer, type LevelPicture } from '../effect-layer';
import { CAMPFIRE_SPLIT, DRAWN_LOG_TURNS, EFFECTS, LAY, LAY_PAINTED, MOMENTS, groundBits, isEarned, landingDust, largerEarned, momentsOf, spawnsOf, turnedLog, type BurstTexture, type Earned, type MomentAt, type MomentId, type MomentSpawn } from '../effects';
import { FIRE_ANSWER_LOOK, fireAnswer, newFireAnswer, type FireAnswer } from '../fire-answer';
import { SMOKE_DRY_MS, type FireSmoke } from '../fire-smoke';
import { FightWordLayer, type FightWordPoint } from '../fight-word-layer';
import { FoeBarLayer, type FoeBarPoint } from '../foe-bar-layer';
import { FIRE_LOOKS, FIRE_RISE, FIRE_SHARE, HAND_FIRE_FLAME_LIFT, OWN_FIRE_FIT, TOO_DARK, type FireSpot, type FireStage, feedTooLate, fireName, fireSpot, fireStage, fireWood, readable, woodToFeed, type FireLook } from '../fires';
import { FIRE_FULL, type FireRise, fireTint, lastGlow, newFireRise, loopGrown, setFireWood, stepFireRise, stepPieces } from '../fire-rise';
import { BASE_FRAME, WAKE_HOLD_MS, bareSheet, figureSheets, isBaseFigure, litSheets, restSheet, walkLookSheet } from '../figure-base';
import { emptyPlaceWords, emptySlots, isVacantPost, slotContent } from '../places';
import { buildingCard, creditCard, makerName, namedBuildings, nameShownAt, type NamedBuilding } from '../building-names';
import { EDGE_PX } from '../pathedge';
import { groundBlender, isOpenWater, type TileBlend } from '../groundblend';
import { deepTile } from '../waterbody';
import { appearPictures, mirroredAt, plantLook, TUFTS } from '../plantlook';
import { airRow, BESIDE_LAG, besideDepth, figureDepth, propDepth, resourceRow, rowRise } from '../prop-depth';
import { canopyGroups, gustAt, hash, remapTone, swayOn, toneField, type Tone } from '../richground';
import { type WildTurn, wildTurnDir } from '../wild-view';
import { windSample, type WindAt, type WindWeatherAt } from '../wind-field';
import { gpuName } from '../device';
import { LONGEST_FRAME_MS, Session } from '../session';
import { noteName } from '../note-name';
import { shownOf, type GameSession } from '../session-surface';
import type { WeatherName } from '@game/schema';
import { StrikeWatch } from '../room-strike';
import { type Outside, type Pane, type PanePoint, hazeOutside } from '../room-window';
import { LANDING, LANDINGS, MARK_LIFE, RAIN_FALL, RAIN_LIFE, RAIN_MAX, RAIN_SLANT, type Landing, dropsAlive, landingsPerSecond, markPixels, streakPixels, washRgb, washVeil } from '../rain';
import { ambientOf } from '../ambient';
import { FrameCounters, countersWanted } from '../counters';
import { DRAWN_EYE, DRAWN_EYE_AT, headLowAt, GLOW_SUB, type Run, type Spot, WOLF_EYES, bangAt, denFacing, denHeading, denMarks, flareAt, glowPixels, huntGround, wolfDrawn, wolfDrawnAt, wolfGlowShown } from '../predator';
import { SUCCESS_LIGHT, edgeAlpha, joltOf, shakeIntensity } from '../jolt';
import { FireFlicker, FlameClock, emberEvery, seedOf, seeded } from '../flicker';
import { campAir, fireAir, type AirSource } from '../air-core';
import { AIR_SOURCE_PAD, drawFireSmoke, newPageFireSmoke, type FireSmokeDraw } from '../painted-air';
import type { AirNow } from '../painted-air';
import { firesideAt, inReach, musicLevel, wolvesAtRest } from '../fireside';
import { natureAt, type Scape, soundscape } from '../soundscape';
import { areaAt } from '../audio/areas';
import { type NatureFrame, type Spot as TileSpot, type ThunderStrike, WOLF_NEAR } from '../audio/nature-schedule';
import { WILD_CARDS, WildCalls, wildReach } from '../audio/wild-calls';
import { Bites, HOWL_LINE, Telegraph, nearestHunter, nextBiteAt, type Threat } from '../telegraph';
import { BITE_EYE, BITE_FRAMES, LAND_HOLD_MS, LEAP_COVERS_MS, TRAIL_MS, airborne, type BitePlan, dropUnstarted, DUST_FROM, holdBite, SINK_PX, SNAP, SNAP_LEAD_MS, WARN_AHEAD_MS, snapAt, biteLead, dueNow, feintAt, leapAt, leapLift, planFor, restBeside, sinkMs, standRow, timingOf, trailShape } from '../bite-plan';
import { FightOn, facingStep } from '../fight-on';
import { blowOf, crouchHeld, lightest, sheetPoint, sinking, streakAlpha, streakRuns, strikeOf, windingUp } from '../fight-feel';
import { hitstopMs } from '../feel';
import { frameTime } from '../frame-time';
import { noticeFall, type PersonSpec, type Sheets } from '../townsfolk';
import { SensesFind } from '../senses';
import { huntingAt } from '../targets';
import { CarcassLayer } from './carcasses';
import { SnareLayer } from './snares';
import { PackLayer, pickup as pickPackDrop } from './packs';
import { WildLife } from './wildlife';
import { passageAt } from '../sea';
import { BIRDS, CUE_LOOK } from '../cues';
import { growthPose, growthSize, growthStep, nodeLook, paintedGrowth } from '../growth';
import { drawingAt, emptyOf, familyOf } from '../nodedrawing';
import { Blooms } from '../bloom';
import { type BodyGround, bodyGroundOf, denShut } from '../body-ground';
import { onUnfinishedWay } from '../unfinished-way';
import { rootedKit } from '../tree-seat-core';
import { nearBy } from '../cover-near';
import { OPEN_MOST, OpenCovers } from '../cover-open';
import { peekOnStep, type Tile } from '../peek';
import { MazePeek } from './peek';
import { GradePass, installGrade } from '../painted-grade';
import { gradeAt } from '../grade-shader';
import { dayGloom, stormGrade, stormShare } from '../storm-light';
import { gloomShare, heldCloud, heldWeather, rainAnswer } from '../air';
import { flashOnTint } from '../lightning';
import type { Fall } from '../wet-core';
import { DayAir, sleptWeather, type UnderSky } from '../day-air';
import { eveningShows } from '../evening';
import { isOvercast } from '../painted-sun';
import { type GradedRow, eveningRowsOf, lightRowsOf } from '../painted-table';
import { FishingView } from './fishing-view';
import { WorkToolView } from './work-tool';
import { FISH_CAST_MS, FISH_REEL_MS, fishScare } from '../fishing';
import { hintDistance, nodeAction, nodeLock, searchableOn } from '../text';
import { ClipPlayer, DEFERRED_CLIPS, PLANTED_STEP, type Stride, VERB_OF_AUTO, WalkWatch, creatureFrame, strideOn, besideNow, besideStand, biteStand, easeBack, clipFor, clipFrame, clipsInTurn, creatureClipFor, creatureOf, creaturePoint, creatureSheets, creatureX, gaitPose, gaitSheets, holdPose, WALK_POSE_STRETCH, type PoseSeen, handAt, handHiddenAt, handWorld, leapSide, loopFrame, raceClips, ROOT_EASE_MS, rootHeld, rootShift, verbOfOutcome, viewOfHeading, type ClipSprite, type ClipSprites, type ClipVerb, type CreatureSprites, type Found, type FoundCreature } from '../clips';
import { STRIDE, POSES, StepAway, beatAt, blowsDue, nextUnit, poseAhead, poseFrame, standingFrame, strideFrame, SWING_MS, WIND_UP } from '../work';
import { FIGHT_NEAR, hammerOf } from '../work-sounds';
import { BobEnds, bobGait, blinking, bob, breath, jogBobAt, walkBob } from '../feel';
import { reportedGait, SpeedRamp } from '../walkfeel';
import { DOOR_BEAT_MS, OPEN_MS } from '../door-leaf';
import { ART_PX, BODY_BOX, FOOT_DRAWN, SOLE_DRAWN, type Facing8, type Open, StandingReports, THROW_AIM_TILES, TurnPace, Walker, agrees, canEnter, driveFor, facedTile, facing8For, facingFor, jumpTarget, landStep, lookVector, poseSheet, setSheetsOn, stepOutTile, throwAim, throwDir, turningFacing, turningTo, walkMs } from '../walking';
import { type Hands, type KeptButton, KeptPress } from '../kept-press';
import { type Flight, type FlightGround, flightAt, hopLanding, offMiddle, planFlight } from '../flight';
import { stopCorrection, stopRemaining } from '../foot-track';
import { WalkContacts } from '../walk-contacts';
import { GroundChunks } from '../groundchunks';
import { ChunkStream, WORLD_CHUNK, idleSlice } from '../stream';
import { STUMP_FACE, breakWindows, rowsOverCut } from '../painted-fall';
import { FALL_BRANCH, FALL_BRANCH_ENDS, FALL_FADE, FALL_HIT, FALL_LEAVES, FALL_LIES, FALL_PIECE_MS, FALL_REST, fallPiecePose, fallPieces, fallPose } from '../tree-fall';
import { baseOf, baseScale, densityOf, drawnDensity, drawScaled, feetBelow, feetBelowSheet, footOrigin, kitImage, kitSprite, lampPoint, lampsOf, layOnGround, rel, retex, selfLit, setRel, showsGait, standingRows, standingTall, takesHour, unitOf } from '../kitart';
import { footOf, kitFeetOf, trunkRef, type Foot } from '../kit-feet';
import { cameraZoom, deviceRatio, pixelRatio, wheelStep, worldToPage, zoomAtStep } from '../view';
import { wordRow } from '../figure-cell';
import { frameBoxShare } from '../painted-scale';
import { AIR_PREFIX, glowsInPainted, keptInPainted, litInPainted, offTheGround } from '../idle-air';
import { MADE_LIGHT_SPAN, madeLight } from '../made-light';
import { FIGURE_ART_H, beforePiece, behindTrunk, footRow } from '../contact';
import { boxesMeet, figureBox, labelBox, type Box } from '../signature';
import { LabelLayer, pageScale } from '../label-layer';
import { RING, type RingAt, TargetRings, liftAt } from '../target-ring';
import { GainFloats } from '../gain-float';
import { opaqueBoxOf, type Box as OpaqueBox } from '../opaque-box';
import { alphaOfRgba, frameRgba } from '../sheet-alpha';
import { ROOM, queueRoomSheets, type RoomScene } from './room';
import { doorOpensFor, doorTileOf, nearDoor } from '../room-doors';
import { Townspeople, type Homebody, type TownspeopleWorld } from './townspeople';

/** px from the view's edge that the smoke marker keeps, so its column fits above the base. */
const SMOKE_INSET = 30;
/** How many frames the lamps' prepared step rests before the view is read again (preparePools). */
const PREPARE_EVERY = 15;
/** Updates the valley needs after a rest behind a room before it shows the hour as it is: the shadows, then the pool, then the shadows it leaves to the pool and their copies on the water and the grass. */
const VALLEY_WAKE = 3;
/** How far up the map a room's window looks, in tiles: past its own house, to the ground the back wall faces. */
const WINDOW_VIEW = 9;
const DEPTH = { ground: 0, restore: 1, flat: 2, shadow: 2.5, dig: 3, puff: 3.5, mist: 8000, fog: 9000, motes: 9100, shade: 9500, glow: NIGHT_LAYERS.pool, fx: 9800 };
/** How far over a body's foot an effect on it lies (units): the painted land's rim of a figure lies 1.5 over her. */
const OVER_BODY = 2;
const NEIGHBOURS: readonly [number, number][] = [
  [0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1],
];
/** the wheel's glide between two zoom steps, and the pause that keeps a trackpad's burst of events to one step (CR-109) */
const WHEEL_GLIDE_MS = 160;
/** How long after a throw begins the stone leaves the hand when the clip names no hand (the arm winds back first; a two-hand push lets go early), ms. With a hand it is the clip's last hand point (`clip.hand`). */
/** How long the figure lies on the ground after its death clip, before the screen fades (the clip's last frame held). */
const DIE_HOLD_MS = 700;
/** how long a frame spends on the torch sheets drawn ahead, ms: each step is one cell of a sheet (held-torch.ts torchPump) */
const TORCH_PUMP_MS = 4;
/** how long a frame spends on the light maps of her sheets fetched ahead, ms (normal-maps.ts `pump`) */
const MAPS_PUMP_MS = 2;
/** the longest she keeps the sheet she shows by night while the next one's light map is on its way, ms */
const KEEP_LIT_MS = 100;
const WHEEL_GAP_MS = 180;
/** what `roomWeather` hands out: one object for its one reader, which takes the numbers out at once */
const ROOM_AIR = { shade: 0, sun: 1, lamp: 0 };
const PALETTE = {
  ink: 0x1b1a2e,
  cream: 0xebd3a2,
  paper: 0xf5f4ef,
  green2: 0x4c9a3f,
  green3: 0x84c450,
  green4: 0xc8e88a,
  wood2: 0x9e6b3c,
  wood: 0x6e4226,
  yellow: 0xf8de62,
  gold: 0xeda83a,
  red2: 0xe2533f,
  grey: 0x5d6177,
  grey2: 0x8f94a8,
};
/** The ground tags whose tiles, props or canopies draw the colours the sway moves (richground.ts `MOVES`). */
const SWAYS = new Set(['meadow', 'grove', 'water', 'riverbank']);

/** Where the smoke leaves house_small: the chimney top, in pixels of the 48x48 sprite (read from the art). */
const CHIMNEY = { x: 37, y: 6 };
/** Edge strips are named by the side of the tile they sit on. */
const SIDES: readonly [string, number, number][] = [['n', 0, -1], ['e', 1, 0], ['s', 0, 1], ['w', -1, 0]];

export interface Target {
  label: string;
  run: () => void;
  /** the tile the ground ring marks, or `ground` (world px) where the thing lies elsewhere than on its tile's foot */
  tile: [number, number];
  ground?: { x: number; y: number };
  /** a node above her level: a thing she can use on any tile in reach is offered before it */
  locked?: boolean;
  /** a tree still growing back: its word is said only where free ground offers nothing */
  young?: boolean;
  mark?: false;
  placingLog?: true;
  turnLog?: () => void;
  branch?: true;
}

interface LogPlacement {
  item: string;
  turns: number;
  input?: { state: GameSession['state']; x: number; y: number; look: Facing8; tileX: number; tileY: number;
    atX: number; atY: number; pointer?: readonly [number, number]; turns: number };
  preview?: { tile: KernelTile; x: number; y: number; turn: number; target: Target };
}

/** Work that runs on after one press: a tree being felled, a spot being dug, a bush picked, a river fished (game/src/work.ts). */
interface Auto {
  node: string;
  kind: WorkKind;
  /** the kernel action that takes the next unit */
  action: Action;
  /** the unit under way began at this tick and lasts `ms` */
  start: number;
  ms: number;
  /** the unit under way (0-based) of the `units` the thing holds, so the lean and the shake grow over the whole of it */
  unit: number;
  units: number;
  /** the next unit has been asked for and the answer has not come */
  pending: boolean;
  /** blows landed so far */
  hits: number;
  /** the float has dipped for this cast */
  bitten?: boolean;
  /** the way the player faces the thing; a different direction held is a step away */
  facing: Dir;
  /** the thing is on the player's own tile, so any direction held is a step away */
  underfoot: boolean;
  onDone?: () => void;
  /** the place this work opens (`restore.work`); `node` is then its restore id, and `spot` the tile of the thing being broken now */
  place?: { id: string; spot: { x: number; y: number } };
}

interface SignSpot {
  slot: string;
  x: number;
  y: number;
  label: HTMLElement;
  /** its label shows now (showSignatures) */
  on?: boolean;
  /** the label's size in page pixels, read once while it shows and again when the page's size or scale changed (a read forces the page's layout) */
  size?: { w: number; h: number; key: string };
}

/** The pack's camp-fire loop standing at a fire's foot, as `campfireFlame` lays it, the wind bends it and the night copies it: a map fire's, or the camp's own in a painted ring (`ringFires`). */
interface LoopFlame {
  /** its light's and flame's way up to its stage (fire-rise.ts): a tended fire's, or the camp's built one */
  stageRise?: FireRise;
  /** the picture the loop stands in for; its foot is the fire's */
  spr: Phaser.GameObjects.Sprite;
  /** the tile's own depth, where the fire sits by day */
  baseDepth: number;
  /** where this fire's flicker starts, so two fires never beat as one */
  phase: number;
  /** the loop's size when it is not the kit ring's width (`campfireFit`) */
  fit?: number;
  /** in a painted ring: the depth just under its stones, where the logs lie so the front stones cover their foot (the flame stands on `baseDepth`, before the back ones) */
  logsUnder?: number;
  /** the pack's camp-fire loop (effects.ts), shown over the hearth, and whether it is up now */
  pv?: Phaser.GameObjects.Sprite;
  /** the same loop's logs, from the split row down: drawn at the frame's own size and level, never answered (the flame above them is `pv`) */
  logs?: Phaser.GameObjects.Sprite;
  /** A kindled fire on painted land keeps this lower cut at one size, even after the flame is gone. */
  fixedLogs?: boolean;
  /** the flame part's upper bands, top first (`pv` is the lowest, on the logs), each moved sideways by `bendShifts` so a lean bends from the logs (flame-bend.ts) */
  bands?: Phaser.GameObjects.Sprite[];
  bendShifts?: number[];
  /** what makes it a living flame (flame-life.ts): made when it first answers the weather */
  life?: FlameLife;
  wild?: {
    air: FlameAir;
    seed: number;
    lastStrengthAt: number;
    picture?: LivePicture;
    sparks: FireSparks;
    images: Phaser.GameObjects.Image[];
    source: SparkFire;
    tear: number;
    tearing: boolean;
  };
  /** the loop's unanswered box in world px, reused each frame for the night copy's cover list */
  flameBox?: Phaser.Geom.Rectangle;
  pvOn?: boolean;
}

type LivePicture = NonNullable<ReturnType<EffectLayer['liveFlame']>>;

function openFire(seed: number): NonNullable<LoopFlame['wild']> {
  return {
    seed, lastStrengthAt: -Infinity, air: { wild: 1, heat: 0.5, wind: 0, rain: 0, flare: 0, burnt: 0, strength: 1 },
    sparks: new FireSparks(seed), images: [], tear: 0, tearing: false,
    source: { x: 0, y: 0, ground: 0, strength: 1, wind: 0, rain: 0, heat: 0.5, fedAt: -Infinity, tear: 0, tipX: 0, tipY: 0, cap: FIRE_SPARKS_FULL },
  };
}

/** A tended fire on the map (NEXT 13): its flame and glow follow the kernel's burn, never a clock of the client's. */
interface Fire extends LoopFlame {
  handAt?: NonNullable<GameSession['state']['player']['own']>;
  handSpot?: FireSpot;
  handWood?: { key: string; images: Phaser.GameObjects.Image[]; night?: boolean };
  sheltered: boolean;
  /** how far over its foot each part starts */
  rise: FireLook['rise'];
  /** a fire drawn as its own piece (FIRE_LOOKS): its flame's sprite and clock */
  own?: { look: FireLook; tongue: Phaser.GameObjects.Sprite; clock?: FlameClock };
  /** the logs and stones, cold when the fire is out, and the kit's own burning look while it is full */
  spr: Phaser.GameObjects.Sprite;
  /** the kit's flame frames, stepping only while the fire is full or steady (with motion on) */
  cycle: Cycle | undefined;
  /** the prop's cold look, and the kit's burning one */
  unlit: string;
  lit: string;
  /** a drawn tongue above the logs while the wood runs low: the kit's flame cannot show less than itself (NEXT 21b) */
  flame: Phaser.GameObjects.Image;
  /** the warm pool the fire puts over the night's shade, so its ring is lit, not only haloed */
  nightLight: Phaser.GameObjects.Image;
  glow: Glow | undefined;
  /** its pool in the light layer (LIGHTING.md): from 16:30, dimming with its last wood */
  light?: Light;
  /** the flame shader on its drawn tongue (with motion on): the outline licks a texel at a time */
  lick?: Flame;
  /** how much wood is left, by quarters of the fire's own log (NEXT 21b) */
  stage: FireStage;
  /** saved expiry of the last burn, and the extra cooling time rain has added since */
  smokeOutAt: number;
  smokeWetAge: number;
  smokeDraw?: FireSmokeDraw;
  /** the stage's size, before the flicker of animate() */
  baseX: number;
  baseY: number;
  /** the tint now on the flame, kept so a change from one tint to another is not missed */
  tint: number | undefined;
  /** a few embers drifting up while it burns (with motion on), and a thin smoke above them */
  sparks: Emitter | undefined;
  smoke: Emitter | undefined;
  /** a spark that pops now and then (with motion on), and when the next one is due on the wall clock (CR-110) */
  pop: Emitter | undefined;
  nextPop: number;
  /** the last pop and how many sparks it threw, and the ms between embers at this burn: read by the painted page's air (`airSources`) */
  popSeq: number;
  popN: number;
  emberEvery: number;
  /** the fire's own breath: its light's strength and radius and its crackle wander together inside a band (CR-110) */
  breath: FireFlicker | undefined;
  /** the fire's own draws, for its sparks */
  rng: () => number;
  air: ReturnType<typeof fireAir>;
  answer: FireAnswer;
  answerAt: number;
  fedAt: number;
  stageRise: FireRise;
}

/** works done on the ground at the player's feet: the body bends to them (`busyPose`) */
const AT_THE_GROUND: ReadonlySet<string> = new Set(['kindle', 'light', 'feed', 'build', 'restore']);
/** The burning look of a fire prop, from the base kit, and the cold look of the fire the player kindles. */
/** The pack's camp fire is 40 art px wide and the kit's ring 51 (`FIRE_SHARE` of 64): the fit that makes the two stand as wide (effects.ts). */
const CAMPFIRE_FIT = (64 * FIRE_SHARE) / 40;
/** The campfire loop's size before the fire's answer: a little smaller as it settles (fire-rise.ts). */
const campfireFit = (fit = CAMPFIRE_FIT, rise?: FireRise): number => (rise ? rise.shown.fit : FIRE_FULL.fit) * fit;
/** The flame's height by the weather, as a share of its wood's own, with the fed log's flare on it. */
const answeredHeight = (a: FireAnswer): number => a.flameHeight * (1 + FIRE_ANSWER_LOOK.feedHeight * a.flare);
/** The loop's frame split into its flame and its logs (effects.ts CAMPFIRE_SPLIT), the rows of the frame the pivot (the foot) lies on. */
const CAMPFIRE_CUT: FlameSplit = { ...CAMPFIRE_SPLIT, foot: EFFECTS.campfire.pivot[1] };
/** How far above the burnt ring's front rim its ash has its middle (row 22.5 of the art's 32): a dying flame and the smoke after it stand there, not on the stones behind. */
const COLD_FOOT = 9.5 * (T / ART_PX);
/** where the smoke begins in the flame, share of the loop's height: inside the lowest of its shapes, or it floated 10 px over it (29.12: 17 to 45 px tall of 63) */
const SMOKE_IN_FLAME = 0.2;
const FIRE_LIT_SPRITE = 'core/base-kit:props/campfire_lit';
const FIRE_UNLIT_SPRITE = 'core/base-kit:props/campfire_unlit';
/** A flame's frame time: the kit's three frames while the fire is full. */
const FLAME_MS = 120;
const FIRE_SPRITE_PAD = 2 * T;
/** The wind on a fire's flame and column at a moment: -1 to 1. */
const fireWind = (time: number): number => Math.sin(time / 1700) * 0.6 + Math.sin(time / 4700 + 1.3) * 0.4;

function fireInView(cameras: { main: Pick<Phaser.Cameras.Scene2D.Camera, 'worldView'> }, x: number, y: number, pad: number): boolean {
  const view = cameras.main.worldView;
  return x >= view.x - pad && x <= view.right + pad && y >= view.y - pad && y <= view.bottom + pad;
}

const tongueBreath = (time: number, phase: number): number => 1 + 0.05 * Math.sin(time / 170 + phase * 1.3);

/** Keep the classic particle fade, with room to brighten the fading pixels of each particle. */
function fireParticleAlpha(peak: number, gain: () => number) {
  const alpha = (t: number) => Math.min(1, peak * (1 - t) * gain());
  return { onEmit: () => alpha(0), onUpdate: (_particle: unknown, _key: string, t: number) => alpha(t) };
}
/** How many embers a fire throws, a share of a full one's, by how high it burns. */
const emberShare = (level: number): number => Math.max(0.3, Math.min(1, level > 0.9 ? 0.7 + 3 * (level - 0.9) : 0.4 + (level - 0.62) * 0.3 / 0.28));

/** the camp's fire and the nearest other as the sound reads them: the same two objects each time */
const CAMP_HEARING: FireHearing = { level: 0, pan: 0 }, NEAR_HEARING: FireHearing = { level: 0, pan: 0 };
const bandTint: FlameTint = { top: 0xffffff, foot: 0xffffff, strong: false };

type Standing = Phaser.GameObjects.Image | Phaser.GameObjects.Sprite;
type Emitter = Phaser.GameObjects.Particles.ParticleEmitter;
const CLASSIC_FIRE_SMOKE_EVERY = 900;
/** The longest step of rain one reading of a smoking fire is charged with. */
const RAIN_STEP_MS = 250;

/** A sprite stepping through its frames on its own clock: sway, flicker, flames. */
interface Cycle {
  spr: Phaser.GameObjects.Sprite;
  min: number;
  max: number;
  next: number;
  frame: number;
  active: boolean;
  /** a flame's own clock (CR-110): its start, frame order and frame times drawn from its seed, in place of min and max */
  clock?: FlameClock;
}

/** A character that closes its eyes now and then (frame 1 of its blink sheet). */
interface Blink {
  spr: Phaser.GameObjects.Sprite;
  id: string;
  closed: boolean;
}

/** A standing figure's chest (feel.ts): its images (the fire's cut-out copy too), its id, its height in art px and the lift now showing. */
interface Breather {
  imgs: Standing[];
  id: string;
  height: number;
  dh: number;
}

/** A soft light that comes up with the night and flickers. */
interface Glow {
  img: Phaser.GameObjects.Image;
  phase: number;
  lit: boolean;
  /** how strongly it shows while lit: a fire's light dims with its last wood (NEXT 21b) */
  strength?: number;
  /** a fire's breath on its strength (CR-110), around 1; the glow's own flicker stands in without it */
  gain?: number;
}

const NO_LIGHTS: readonly { x: number; y: number; radius: number; strength: number }[] = [];

/** Random points over the tiles of one kind that the camera sees now. */
class TileZone {
  private inView: number[] = [];

  constructor(private readonly tiles: readonly number[]) {}

  get count(): number {
    return this.inView.length / 2;
  }

  refresh(view: Phaser.Geom.Rectangle): void {
    const x0 = Math.floor(view.x / T) - 1;
    const x1 = Math.ceil(view.right / T) + 1;
    const y0 = Math.floor(view.y / T) - 1;
    const y1 = Math.ceil(view.bottom / T) + 1;
    this.inView.length = 0;
    for (let i = 0; i < this.tiles.length; i += 2) {
      const x = this.tiles[i]!;
      const y = this.tiles[i + 1]!;
      if (x >= x0 && x <= x1 && y >= y0 && y <= y1) this.inView.push(x, y);
    }
  }

  /** a point over one of the tiles in view, drawn with the caller's own random (the painted page's air keeps its own); never called with none in view */
  pick(rng: () => number): readonly [number, number] {
    const i = Math.floor(rng() * this.count) * 2;
    return [this.inView[i]! * T + rng() * T, this.inView[i + 1]! * T + rng() * T];
  }

  getRandomPoint(point: Phaser.Types.Math.Vector2Like): void {
    const n = this.count;
    if (n === 0) {
      point.x = -T;
      point.y = -T;
      return;
    }
    const i = Math.floor(Math.random() * n) * 2;
    point.x = this.inView[i]! * T + Math.random() * T;
    point.y = this.inView[i + 1]! * T + Math.random() * T;
  }
}

/** How long one task of the build runs before the page gets a turn, in ms: the steps are run back to back up to this. */
const BUILD_SLICE_MS = 8;
/** About how many steps `build` has (its `yield`s), for the bar only: a step more or less moves the bar a hair. */
const BUILD_STEPS = 18;

/** What coversOf reads of a thing near a body that does not depend on the body (world.ts readNear), kept in place for the thing and valid for the gather named by `epoch`. */
interface NearRec {
  o: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite;
  epoch: number;
  /** passed the tests that hold for every body: seen, active, solid, plain, not an air speck, not a fire's flame */
  ok: boolean;
  d: number;
  laidOn: unknown;
  /** the piece whose rectangle it is (painted-stand spriteOf), if any */
  spr: object | undefined;
  bx: number;
  by: number;
  bw: number;
  bh: number;
}

/** How long the answer to whether something covers a wolf's eye is kept while nothing it was asked for has changed, in ms (gazeCovered). */
const GAZE_ASK_MS = 250;

/** No person has a twin (BodyTwins.update): shared, never written. */
const NO_TWINS: ReadonlyMap<Standing, number> = new Map();

/** No torch in the hand or in the air. */
const NO_AIR: readonly AirTorch[] = [];

/** What a walked frame hands to the sound of her steps, kept and written over: it makes no object of its own. */
const STEPS = { from: { x: 0, y: 0, walked: 0 }, to: { x: 0, y: 0, walked: 0 }, body: { id: 'player', race: '', level: 1 } };

export class WorldScene extends Phaser.Scene {
  private b!: Bundle;
  private readonly worldAir = new WorldAir(this, DEPTH);
  private walkable!: ReturnType<typeof makeWalkable>;
  private walkGround!: ReturnType<typeof makeWalkable>;
  /** the shut tiles her body walks on all the same, on a painted land (body-ground.ts) */
  private bodyGround: BodyGround | undefined;
  private kitFeet: ReturnType<typeof kitFeetOf> | undefined;
  /** The lowest row she may sort at now (world units): under the foot of a trunk she stands behind; painted.ts compares with the same row. */
  sortCap = Infinity;
  /** The row (world units) from which she is not drawn behind a kit piece's ragged foot (contact.ts `footRow`); painted.ts crops her there. */
  footCut: number | undefined;
  private session: GameSession | undefined;
  private unbind: (() => void)[] = [];
  private ground: Phaser.GameObjects.Image | undefined;
  /** the ground in chunks, once any ground sprite is at density 4 (groundchunks.ts); `ground` is then unused */
  private chunks: GroundChunks | undefined;
  /** the 3 by 3 world chunks around the player (stream.ts); the valley is one chunk, so it holds that one */
  private stream: ChunkStream<true> | undefined;
  private groundFrames = 2;
  private waterFrame = 0;
  private player!: Phaser.GameObjects.Sprite;
  /** the decided cast shadows, every caster's own alpha sheared away from the sun */
  private cast: CastLayer | undefined;
  private torchHoops?: TorchHoops;
  private readonly noCast = new Set<Phaser.GameObjects.GameObject>();
  /** the plain valley's night: one blue veil (the light layer draws the hour's shade when the light group is on) */
  private shade!: Phaser.GameObjects.Rectangle;
  /** the hour's shade with every light's pool cut out of it, the pools added over it (LIGHTING.md, C) */
  private light: LightLayer | undefined;
  private classicTorch: Light | undefined;
  /** every lamp of the land, painted or a lantern post (addLamp): the night pool lights the ones whose pool reaches the view */
  private readonly lamps: Lamp[] = [];
  /** the night bell's hours, the scene's time it last struck, and the two old lanterns whose flames dip with it (night-bell.ts) */
  private readonly nightBell = new NightBell();
  private bellAt: number | undefined;
  private readonly bellLamps: { lamp: Lamp; glow: ReturnType<LightLayer['add']> | undefined }[] = [];
  /** the kit's lamp posts (a prop whose picture draws a lamp): at night they take the hour as a fire's ring does, their glass lit by its mask (refreshFires, fireCasts) */
  private readonly lampPosts: (Phaser.GameObjects.Image | Phaser.GameObjects.Sprite)[] = [];
  /** the stone fire bowls, whose fire burns while motion is on (bowl-flames.ts) */
  private readonly bowls: BurningBowl[] = [];
  /** the lit windows of a painted land: their pools are the night pool's (windowLights) */
  private readonly windows: Lamp[] = [];
  /** the gust over the meadow's light greens and the water's dashes (motion.ts), with motion on and WebGL */
  private gust: Sway | undefined;
  private bar!: Phaser.GameObjects.Graphics;
  private readonly rings = new TargetRings(this);

  /** The rings on the ground now (painted-blades.ts draws the grass under them). */
  get groundMarks() {
    return this.rings.lying;
  }
  /** the town's chimney tops in world px, and the one column of single puffs that stands for the town's smoke (NEXT 16 d) */
  private chimneys: { x: number; y: number }[] = [];
  private smokeMark: Phaser.GameObjects.Image[] = [];
  /** the gained items that hang over her head (gain-float.ts), and her head as it was read when the last one came */
  private readonly gains = new GainFloats();
  private gainHead = { over: 0, tall: 0 };
  /** the drawn box of each item's frame, read once */
  private readonly gainBoxes = new WeakMap<Phaser.Textures.Frame, OpaqueBox>();
  /** the halos of things on the ground (ground-halo.ts) */
  private readonly halos = new GroundHalos(this);
  /** the mist and the fogs as one layer; the player is cut out of it and of the dark frame (WebGL) */
  private veil!: Phaser.GameObjects.Container;
  /** the player's shape in the stencil that keeps the haze and the frame off the player, a copy of every frame */
  private cutout: Phaser.GameObjects.Sprite | undefined;
  private hazeCut: Phaser.GameObjects.Stencil | undefined;
  private workTool: WorkToolView | undefined;
  /** The tool drawn in her hand now (painted-threads.ts keeps the grass off it). */
  get heldTool(): Phaser.GameObjects.Sprite | undefined {
    return this.workTool?.shown;
  }
  private motes?: Emitter;
  private flies!: Emitter;
  private butterflies: Emitter | undefined;
  private leaves: Emitter | undefined;
  /** the pack's effects (effects.ts): a spark on a hit, a starburst on a critical blow, dust on a landing, the camp fire's flame */
  effects!: EffectLayer;
  private fightWords!: FightWordLayer;
  /** the small health bar under each fighting creature, with its number (#866) */
  private foeBars!: FoeBarLayer;
  /** the old picture's dark frame, drawn under the cut-out instead of as a filter over everything (WebGL) */
  private vignette: Phaser.GameObjects.Image | undefined;
  /** the wound's edge tint (`edgeTint`), made on the first wound */
  private hurtEdge: Phaser.GameObjects.Image | undefined;
  /** the painted valley's one grade pass over the whole frame (painted-grade.ts); none on the classic door */
  private grade: GradePass | undefined;
  /** the land's rows on the day's own evening (evening.ts), with the day, the sky and the clouds they were chosen by */
  private gradeRows: GradedRow[] | undefined;
  private eveningDay = -1;
  private eveningSky: WeatherName | undefined;
  private eveningCloud = -1;
  private eveningMix: number | undefined;
  /** the sky it was chosen by was the day's own: the last state a server answered with may be from the day before */
  private eveningFresh = false;
  private frameLook = { strength: 0.3, radius: 0.8 };
  private frameKey = '';
  /** the zoom the screen's size asks for, and whether the camera is held close on the returners' stone instead */
  private stoneHeld = false;
  /** The clock time until which the camera's follow eases in after the stone's release (0 = not easing). */
  private followEaseUntil = 0;
  /** the wheel's whole steps in from the default view (view.ts wheelStep), and the glide between two of them */
  private wheel = 0;
  private wheelGlide: Phaser.Tweens.Tween | undefined;
  private wheelAt = 0;
  readonly nodes = new Map<string, Phaser.GameObjects.Sprite>();
  /** the trees one can fell among them (told by their stages: a tree to fell has `growth`): the see-through window opens in them as in a painted crown (painted.ts stepSeeTrees) */
  readonly fellTrees = new Set<Phaser.GameObjects.Sprite>();
  private digs = new Map<string, Phaser.GameObjects.Image>();
  private restoreArt = new Map<string, Phaser.GameObjects.Image[]>();
  private campArt = new Map<string, Phaser.GameObjects.Sprite>();
  private campCycles = new Map<string, Cycle>();
  /** the camp's fire on a land that paints its ring whole: `spr` is the mark (logs and flame, half clear) while it is not built, the loop burns in the painted ring once it is */
  private ringFires = new Map<string, LoopFlame>();
  private campGlows = new Map<string, Glow>();
  /** the camp fire's light in the light layer, on a painted land: the night pool lights its ground (fireLights), the layer casts the shadows of what stands in it (nightSun) */
  private campLights = new Map<string, Light>();
  private embers = new Map<string, Emitter>();
  private readonly campFireAir = new Map<string, { sources: ReturnType<typeof campAir>; answer: FireAnswer; answerAt: number; smokeDraw?: FireSmokeDraw }>();
  private fireAnswers = false;
  private fireAnswersPaused = false;
  /** the fires mid-rise, the only ones stepped every frame: a tended fire, or the camp's built one by its id */
  private readonly risingFires = new Set<Fire | string>();
  /** the camp's built fire: out until it is built, then full (fire-rise.ts) */
  private readonly campRises = new Map<string, FireRise>();
  /** the session's fires have been drawn once: from then on a higher stage rises, before it a burning fire is shown at its level */
  private firesShown = false;
  /** the sky's weight today: an index into CLOUD_BUCKETS, and 0 is a clear day with the patches hidden */
  private cloudDay = -1;
  /** the air over the player (day-air.ts): read on `shadeFor`'s beat, and every reader of the weather takes its number here */
  private air!: DayAir;
  private windAir?: DayAir;
  private readonly localWind = windSample();
  private readonly windTile: [number, number] = [0, 0];
  private windTick = 0;
  private windDay = -Infinity;
  private windSky?: UnderSky['state']['sky'];
  private windWord?: ReturnType<GameSession['sky']>;
  private windReading?: { tick: number; pos: readonly number[]; state: UnderSky['state']; sky: UnderSky['sky'] };
  private readonly windWeatherAt: WindWeatherAt = (seconds, out) => {
    const s = this.session;
    const painted = app.painted;
    if (!s || !painted) {
      Object.assign(out, this.air.wind);
      return;
    }
    // a whole tick: the kernel's arithmetic takes nothing else, and seconds * 1000 can land beside one
    this.windTick = Math.max(0, Math.round(seconds * 1000));
    this.windTile[0] = painted.x0 + Math.floor(painted.scene.width / 128);
    this.windTile[1] = painted.y0 + Math.floor(painted.scene.height / 128);
    const day = Math.floor(this.windTick / this.b.params.day_length_ms);
    if (day !== this.windDay || s.state.sky !== this.windSky) {
      this.windDay = day;
      this.windSky = s.state.sky;
      this.windWord = s.skyOn?.(day, this.windTile) ?? s.sky();
    }
    const reading = this.windReading ??= {
      tick: 0,
      pos: this.windTile,
      state: s.state,
      sky: () => this.windWord,
    };
    reading.tick = this.windTick;
    reading.state = s.state;
    const air = this.windAir ??= new DayAir(this.b);
    air.read(reading, this.skyForce, this.cloudForce, this.gloomForce);
    Object.assign(out, air.wind);
    if (this.pushForce !== null) {
      out.strength = Math.abs(this.pushForce);
      if (this.pushForce < 0) out.direction += Math.PI;
    }
  };
  /** a sky picked by `?debug&cloud=0..3`, for a still or a test; unset in play */
  private cloudForce: number | null = null;
  /** a day's weather picked by `?debug&sky=clear|rain|fog`, for a still or a test; unset in play */
  private skyForce: WeatherName | null = null;
  /** a dark storm held by a still, a test or a measure by `?debug&sky=rain&gloom=0..1`; a measure moves it from 0 to 1 by this field; unset in play */
  private gloomForce: number | null = null;
  /** the drawn wind's strength and side, held by `?push=` on the debug door */
  private pushForce: number | null = null;
  /** the rain (issue 581): its streaks, each landing's marks over the tiles it answers, the cool light, and how heavy it falls now */
  private rainDrops: Emitter | undefined;
  private rainMarks: { kind: Landing; zone: TileZone; emitter: Emitter }[] = [];
  private rainTiles = new Map<Landing, number[]>();
  /** the share a dark storm by day lights the lamps, the windows and the fires with (storm-light.ts stormShare) */
  private stormLamps = 0;
  /** a dark storm is coming by day and no lamp burns for it yet: their first step is made ahead (preparePools) */
  private stormAhead = false;
  private rainWash: Phaser.GameObjects.Rectangle | undefined;
  private rainNow = -1;
  /** the live intensity of the painted rain's drops, 0..1, this frame's (painted.ts stepRain), or -1 when nothing feeds it: the rain's sound follows it */
  private rainHeard = -1;
  private rainStrength = -1;
  private rainHeardAt = -1e9;
  /** the ambience bed the player's region card asks now; unset so the next shade asks again */
  private bedNow: string | undefined;
  private dapples: Phaser.GameObjects.TileSprite[] = [];
  private cycles: Cycle[] = [];
  private readonly signBoards = new SignBoards();
  /** the crackle heard now, from the soundscape, and when the breath next moves it (CR-110) */
  private crackle: Scape['crackle'] = { level: 0, pan: 0 };
  private crackleAt = 0;
  private blinks: Blink[] = [];
  private breathers: Breather[] = [];
  /** the recording trial's walker (townwalk.ts, `?debug&walker=<person>`): FOR RECORDING ONLY, off by default, no NPC and no route use it */
  private glows: Glow[] = [];
  private locals: Local[] = [];
  /** the built camp parts that burn (the fire slot's), for the painted page's air */
  private readonly campLit = new Set<string>();
  private viewRect = new Phaser.Geom.Rectangle(0, 0, T, T);
  private meadowZone: TileZone | undefined;
  private groveZone: TileZone | undefined;
  private bankZone?: TileZone;
  private zones: AirNow['zones'];
  private signs = new Map<string, string>();
  /** the tiles of a prop that can be searched, to the searchable's id (docs/design/SEARCH.md) */
  private searches = new Map<string, string>();
  private signSpots: SignSpot[] = [];
  /** the buildings that show a name, and the one whose name shows now (building-names.ts) */
  private named: NamedBuilding[] = [];
  private nameShown: string | undefined;
  private nameNear: string | undefined;
  private notes = new Map<string, { text: string; name: string }>();
  /** tended fires by prop id, the fire on each of their tiles, and the fire each fire-lit tile reads by */
  private fires = new Map<string, Fire>();
  /** people beside a fire prop: a copy of each for the stencil, so that fire's light keeps the night's haze off them while it burns */
  private fireSide: { img: Standing; cut: Phaser.GameObjects.Image; fire: string }[] = [];
  private fireAt = new Map<string, string>();
  private litBy = new Map<string, string>();
  private tops = new Map<string, number>();
  private npcAt = new Map<string, string>();
  private town: Townspeople | undefined;
  private clockMs = 0;
  private thunders = 0;
  private readonly hearThunder = (strike: ThunderStrike): void => {
    if (this.session) this.wild?.thunder(strike.distanceMetres, this.session.tick);
  };
  /** tells whether a thunder is a near strike's */
  private readonly strikeWatch = new StrikeWatch();
  /** The images of the people standing in the world (not the keepers inside a shop): a painted land draws the figure's edge round each (painted.ts). */
  readonly people: Standing[] = [];
  /** the locked door whose line she has just been told, until she stops pushing against it */
  private lockedTold = '';
  /** the shop the player is inside, while they are */
  room: RoomScene | undefined;
  /** a door was pushed and the room is opening: nothing walks meanwhile */
  entering = false;
  /** the room door that is open now (painted-doors.ts): from the push into it until she has come out and stepped off the doorstep */
  private doorOpen: { door: [number, number]; step: [number, number] } | undefined;
  /** her last steps into a room door: to the middle of the drawn opening, in body px, at the walk's pace; `done` starts the fade into the room */
  private doorWalk: { x: number; y: number; done: () => void; total?: number; rate?: number; gait?: Gait } | undefined;
  private impactProps = new Map<string, ImpactSurface>();
  private nodeAt = new Map<string, string>();
  /** the nodes that are trees of the painting, by id: their tile, and where the drawn trunk stands. Their sprite here is the stump and the young tree, hidden while the painted one stands. */
  private readonly paintedNodes = new Map<string, { tile: readonly [number, number]; foot: readonly [number, number] }>();
  private paintedNodeState?: GameSession['state']['nodes'];
  private readonly paintedRegrowing = new Set<string>();
  private paintedSeatsDirty = false;
  private refreshPaintedPerches?: () => void;
  private readonly kitOakFeet = new Map<string, readonly [number, number]>();
  private readonly treePose = { dx: 0, angle: 0 };
  /** nodes a reaction makes appear (docs/design/REACTIONS.md): hidden until their condition holds */
  private appearing = new Set<string>();
  private blooms!: Blooms;
  private empty: Slot[] = [];
  private eyeSpots: [number, number][] = [];
  private eyes = new Set<Phaser.GameObjects.Image>();
  private labels!: HTMLElement;
  /** the page labels at fixed world points (signatures, whispers) ride this one layer, moved by the camera's scroll (label-layer.ts) */
  private labelLayer!: LabelLayer<HTMLElement>;
  /** the signs whose label shows now, in the order of signSpots */
  private signOn: SignSpot[] = [];
  /** the body walking freely between tiles (walking.ts); the session keeps the tile under its feet */
  readonly body = new Walker();
  /** the standard walk's speed ramp (walkfeel.ts) */
  private readonly ramp = new SpeedRamp();
  /** the pace of the drawn facing's turn (walking.ts `TurnPace`) */
  private readonly turnPace = new TurnPace(turnSetting(window.location.search, import.meta.env.DEV || import.meta.env.MODE === 'turn-clip'));
  /** the speed a stop began at, art px a second, while the body is letting go of the stick; 0 otherwise (the pose of the stop, `walkFrame`) */
  private stopV0 = 0;
  /** the last frame's time, ms: a stop plans its distance over the frames it has left */
  private frameMs = 16.7;
  /** the stop's plan: where its distance began, how far it runs, and how far the pose phase runs ahead over it to end on a contact pose */
  private stopPlan: { from: number; dist: number; corr: number } | undefined;
  /** art px the pose phase is ahead of the distance walked, from the stops so far (a pose is distance-locked, so a stop's correction stays) */
  private poseShift = 0;
  /** the contact cells of each walk sheet, read from its pixels once, ahead of the first stop (walk-contacts.ts) */
  private contacts: WalkContacts | undefined;
  /** what the body is drawn facing: one of eight, leaning on the four-way facing the faced tile is read from */
  private look: Facing8 = 'down';
  /** The kernel's step time of the walk at the gait and load of the last frame (gaitStepMs), in ms a tile. */
  private paceMs: number | undefined;
  /** the gait the player moves at this frame, still when the body stands: what the animals hear (HUNTING 4) */
  private gaitNow: Gait | 'still' = 'still';
  /** the valley's animals, stepped by the kernel and drawn from their sheets (public #916) */
  private wild: WildLife | undefined;
  /** what the drawn animals sound like, and the drawn trees the unseen birds call from */
  private readonly wildCalls = new WildCalls();
  private trees: readonly TileSpot[] | undefined;
  private carcasses: CarcassLayer | undefined;
  private snares: SnareLayer | undefined;
  /** The finds a fall scattered around its tile. */
  private packs: PackLayer | undefined;
  private busyFrom = 0;
  private busyMs = 0;
  private readonly stepAway = new StepAway();
  private hammer = hammerOf(undefined);
  private busyBlows: number | undefined;
  /** the line, float and fish shapes of fishing, drawn in code */
  private fishing?: FishingView;
  /** the fishing spots, found once */
  private fishSpots?: string[];
  private auto: Auto | null = null;
  /** nodes whose look the work keeps: a tree stays a tree until it falls */
  private held = new Set<string>();
  private refreshIn = 0;
  /** what the player put down, drawn on its tiles */
  private piles?: Piles;
  private burntPlaces?: BurntPlaces;
  private fireLogs?: FireLogs;
  private layingFire?: LogPlacement;
  /** the pointer's place on the ground, and where the body stood then: a step taken since gives the aim back to the feet */
  private firePointer?: readonly [number, number];
  private firePointerBody?: readonly [number, number];
  /** how far the log that free ground offers was turned, until it is laid */
  private offeredTurns = 0;
  private firePromptPlacing = false;
  private firePromptTurn = false;
  private fireOffer?: { state: GameSession['state']; x: number; y: number; facing: GameSession['facing']; target?: Target; placement?: LogPlacement };
  /** the loose stones, by count, and the flight of a thrown one (DECISIONS 2026-11-22, #831) */
  private stones?: StoneLayer;
  private zoneIn = 0;
  private nextBird = 0;
  private idleSince = 0;
  /** When the standing figure next plays a drawn idle clip (0: not set yet); the figure's moves, public #929. */
  private nextIdleClip = 0;
  private nextBlink = 0;
  private blinkUntil = 0;
  private prompt = '';
  private hinted = new Set<string>();
  /** slots the player stands in now, so a riddle's slot is tried once per entry */
  private inside = new Set<string>();
  /** the peek at a maze's entrance, and the tile the player last arrived on, to tell a step in from outside */
  private peek!: MazePeek;
  private lastAt: Tile | undefined;
  private attractT = 0;
  private night = 0;
  /** updates the valley still owes after a room hid it (VALLEY_WAKE); 0 when nothing was missed */
  private wakeOwed = 0;
  /** the person's night lift by a twin now (light.ts twinLift: 1 while BODY_NIGHT is off) and the twins that draw it (body-twins.ts) */
  private twinLiftNow = 1;
  /** each person's lift now (twinLiftNow faded by the pool's level at his feet): what its twin takes; its caster takes it in steps of 0.05 (a refill of its texels and a pool redraw each change) */
  private twinLifts?: Map<Standing, number>;
  private twins?: BodyTwins;
  /** the hour table from params, read once: the colour the valley is washed in, by the clock */
  /** the hour table, read once the bundle is here: a field initializer would run before it */
  private lightTable: ReturnType<typeof tableOf> = [];
  private wasNight: boolean | undefined;
  private nextEyes = 0;
  private nextWhisper = 0;
  /** the middle of the burning fire that holds the night off her, looked for four times a second (fireside.ts) */
  private fireside: Spot | undefined;
  /**
   * the hazard props (G30-G35): a wolf asleep by day and awake at night, a pit that shows at every hour, a trap that shows only by day;
   * a walking wolf's eyes, their glow and their flare, and its run while it hunts
   */
  private hazards: {
    spr: Phaser.GameObjects.Sprite;
    kind: string;
    rule?: Hazard;
    eyes?: Phaser.GameObjects.Image;
    halo?: Phaser.GameObjects.Image;
    flare?: Phaser.GameObjects.Image;
    /** the drawn wolf's eye as a red point over the dark of night (#847): the sheet's own eye is a pixel or two, and the shade takes it */
    gaze?: Phaser.GameObjects.Image;
    /** the last answer to whether something in front covers that eye, and what it was asked for (`gazeCovered`) */
    over?: { x: number; y: number; depth: number; pieces: number; at: number; yes: boolean };
    run?: Run;
    /** the drawn creature this hazard shows when its sheets loaded (#847): its id, where its feet stand when it stands, and what it plays now */
    creature?: string;
    home?: { x: number; y: number };
    art?: {
      watch: WalkWatch; dir: Dir;
      /** the way it looks when nothing calls it, and the turn its picture is in: a half turn goes through the front (`wildTurnDir`) */
      rest: Dir; turn?: WildTurn;
      verb: 'walk' | 'idle'; start: number; stride?: Stride; key?: string; found?: FoundCreature; foot?: { x: number; y: number };
      /** the bite playing now (its sheet and when it began), and the root shift it left in world units, held until it backs off at `freed` */
      bite?: { found: FoundCreature; start: number; plan: BitePlan; stop: number; warn?: boolean; contact?: boolean; landed?: boolean };
      /** a feint under way before the leap: its crouch, its wait and its circle (bite-plan.ts) */
      feint?: { found: FoundCreature; start: number; plan: BitePlan };
      /** the number of the bite already planned in this hunt, and when the last leap or snap began (the kernel's hurt starts one only when none was planned) */
      planned?: number;
      lastLeap?: number;
      /** a wind-up the wolf draws no crouch for (`crouchHeld`), whether it shows as the side crouch or how far it is lowered instead (`sinking`), and whether a wind-up ran at the last frame */
      held?: boolean;
      sidePose?: boolean;
      sunk?: number;
      winding?: boolean;
      /** the front snap under way, which has no sheet (`snapAt`) */
      snap?: { start: number; stop: number; contact?: boolean };
      /** the hold at the figure's blow: nothing of the wolf moves until then (feel.ts hitstopMs) */
      freezeUntil?: number;
      /** where the leap's eye has been, for its trail: world px and when */
      trail?: { x: number; y: number; t: number }[];
      root?: { shift: number; freed: number };
      /** how far the wolf is held back from the kernel's place while it hunts, so its bite ends at the player's neighbour tile (`biteStand`), easing out after */
      back?: [number, number];
      beside?: boolean;
      /** where it stood beside the player at the hunt's last frame, world px: a leap under way when the hunt ends is finished there */
      stood?: [number, number];
    };
    /** what stays of a predator by day: its den mouth and the prints along its round */
    marks?: Phaser.GameObjects.Image[];
  }[] = [];
  /** the threat telegraph's far and near beats, and its drawn bites (NEXT.md 12 c); made with the session's bundle */
  private telegraph: Telegraph | undefined;
  private bites: Bites | undefined;
  /** the valley's fight on the night wolf: a client-local overlay, nothing it changes is saved or sent (fight-on.ts); none while `combat.enabled` is 0 */
  private fightOn: FightOn | undefined;
  /** the leap's eye trail is drawn on one layer, cleared each frame (`trailEye`) */
  private trailGfx: Phaser.GameObjects.Graphics | undefined;
  /** the shadow casters of the drawn wolves, by their image: a leap raises the body and the shadow stays down (`Caster.lift`) */
  private readonly wolfCast = new Map<Phaser.GameObjects.GameObject, Caster>();
  /** the player's flinch at a bite, in game px, folded into the feet's origin */
  private flinch: [number, number] = [0, 0];
  /** the hit clip a bite started and the way the player faced then (`bittenClip`) */
  private bitten: { found: Found; facing: Dir } | undefined;
  /** the reports a player standing still owes the kernel while a predator watches or a hunt runs */
  private readonly stillReports = new StandingReports();
  /** A painted land's night pool and its passes (painted-pool.ts). */
  private pool: PaintedPool | undefined;
  /** the night pool laid her contact shade in its last drawing: her day's patch is off then (painted.ts stepContact) */
  get herPoolContact(): boolean {
    return this.pool?.herContact === true;
  }
  /** the sprites' normal maps, fetched when a lit sprite first shows its sheet (normal-maps.ts) */
  private normals: NormalMaps | undefined;
  /** the alpha of the frames drawn in front of a lit body, read once each (the pool keeps their ground light, #1204) */
  private frameAlpha: FrameAlpha | undefined;
  /** a measure's lever, `normals=nokit`: the kit's pieces and the fires stand as before #1204's step 4b (no map read, the fire over the pool) */
  private readonly noKitNormals = new URLSearchParams(window.location.search).get('normals') === 'nokit';
  /** the kit's standing pieces in view that carry a normal map, listed again twice a second (kitCasters) */
  private kitInView: { at: number; list: (Phaser.GameObjects.Image | Phaser.GameObjects.Sprite)[] } | undefined;
  /** per lit body (her, an animal): what stands within a few tiles of it, listed again as it goes (coversOf) */
  private readonly coverNear = new WeakMap<Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, { x: number; y: number; at: number; list: NearRec[] }>();
  /** a measuring lever: her shadow is not cast (what her shadows add to a frame is the difference with and without) */
  herShadowOff = false;
  /** while the fall plays: no walking, and the player's sprite belongs to the animation */
  private falling = false;
  /**
   * The jump in the air (DECISIONS 2026-11-22). STAND-IN until the drawn jump clip comes from the anim lane (ANIMATION.md
   * section 2, "the jump row"): the figure holds its standing frame and rises on an arc while its feet, and so the cast
   * shadow, travel the ground from the takeoff to the landing (`from` and `to`, art px; `tile` is the landing's). `gone` is how much of `ms`
   * it has flown, by the walk's own frame time. `runs`: it left from a walk or a run, so she lands where the arc ends and walks on (flight.ts).
   */
  private hop: { from: readonly [number, number]; to: readonly [number, number]; tile: [number, number]; gone: number; ms: number; own?: number; peak: number; harm: number; runs: boolean; caps?: readonly [from: number, to: number]; row?: number } | null = null;
  /** the `busyUntil` of her last jump: past the landing it holds her next act and not her feet */
  private hopBusy = -1;
  /** the speed that jump left with, art px a ms; 0 from standing */
  private hopSpeed = 0;
  /** how fast her body went over the ground in the last walked frame, art px a ms on each axis: a jump keeps it */
  private paceX = 0;
  private paceY = 0;
  /** that frame was the slow walk's: a jump out of it reaches as far as one out of the normal walk (`flight`) */
  private paceSlow = false;
  /** a jump asked of the kernel and not answered yet (a server answers later): the hop's wait stands from now */
  private hopAsked = false;
  /** the last act, jump or throw pressed while her hands were busy (kept-press.ts) */
  private readonly kept = new KeptPress();
  /** a fall that the hop in the air holds back until it lands: where the body fell, and where it wakes */
  private fellAfterHop: { from: [number, number]; to: [number, number]; pack?: number } | null = null;
  /** how high the drawing rides above the body, in art pixels: the hop's arc (the shadow keeps the ground) */
  private lift = 0;
  /** the kit's clip under way on the player's figure (#742): while it plays it owns the frame shown, and the kernel knows nothing of it */
  private readonly figure = new ClipPlayer();
  private restLoop: { key: string; flip: boolean; from: number } | undefined;
  /** the "!" over a predator that has just seen the player */
  private bang!: Phaser.GameObjects.Image;
  /** the figure's last blow while its streak shows (`drawStreak`), and the layer it is drawn on */
  private swing?: { key: string; at: number; stopMs: number; colour: number };
  private streakGfx?: Phaser.GameObjects.Graphics;
  private readonly fists = new Map<string, number>();
  /** until when a blow that moves nothing plays (`tryInVain`) */
  private tryingUntil = 0;
  /** the ground a drawn wolf runs on, and the mends and camp it was worked out for */
  private wolfGround: { key: string; walk: (x: number, y: number) => boolean } | undefined;
  /** the music's state asked for last (audio/state.ts) */
  private readonly musicHold = new MusicHold();

  constructor() {
    super('world');
  }

  /** the scene is built in slices, behind the title (`build`, `drive`): false until the last one has run */
  built = false;
  /** the frame counters (B14 to B16), only on a page that asked for them (`?stats=1`, `?counters=1`) */
  private counters: FrameCounters | undefined;
  private steps: Generator<void> | undefined;
  private stepsRun = 0;
  private priming = false;

  create(): void {
    // the camera shows nothing until the valley is whole: the title's backdrop stays plain until then, never a half-built world
    this.cameras.main.setVisible(false);
    this.steps = this.build();
    this.drive();
  }

  /**
   * Runs the build's steps, as many as fit in a few ms of one task, then lets the page breathe (the title answers, a frame draws)
   * and goes on. A step is the code between two `yield`s of `build`.
   */
  private drive(): void {
    const t0 = performance.now();
    do {
      if (this.steps?.next().done) {
        this.steps = undefined;
        return;
      }
      // the bar of "preparing the valley": the pictures are the first 60 percent (boot.ts), the build's steps the rest
      // (the ground's own yields, one for every few ms of strips, are not steps: the bar waits at the last one)
      if (!this.priming) app.ui.loading(0.6 + 0.4 * Math.min(1, ++this.stepsRun / BUILD_STEPS));
    } while (performance.now() - t0 < BUILD_SLICE_MS);
    setTimeout(() => this.drive(), 0);
  }

  private *build(): Generator<void> {
    performance.mark('boot:world');
    this.b = app.bundle;
    this.air = new DayAir(this.b);
    this.fireAnswers = !holdOf(window.location.search).has('nofireanswer');
    if (countersWanted(window.location.search)) this.counters = this.makeCounters();
    this.lightTable = tableOf(this.b.params.light?.keys ?? []);
    this.walkable = makeWalkable(this.b);
    this.walkGround = app.painted ? makeWalkable(this.b, true) : this.walkable;
    this.bodyGround = app.painted ? bodyGroundOf(this.b, this.walkGround, undefined, () => this.session?.state.player) : undefined;
    yield;
    this.labels = document.createElement('div');
    this.labels.className = 'world-labels';
    app.ui.root.prepend(this.labels);
    const layer = document.createElement('div');
    layer.className = 'label-layer';
    this.labelLayer = new LabelLayer<HTMLElement>(layer);
    this.fightWords = new FightWordLayer(this.labels, (outcome, point) => this.fightWordHead(outcome, point));
    this.foeBars = new FoeBarLayer(this.labels, (id, point) => this.foeBarFeet(id, point));
    this.peek = new MazePeek(this, DEPTH.mist - 1, this.labels);
    // last, as the signatures and whispers always were: they draw over the fight words, the foe bars and the peek
    this.labels.append(layer);
    this.makeFx();
    yield;
    this.effects = new EffectLayer(this, { fx: DEPTH.fx, water: DEPTH.fx - 1 }, T);
    if (app.painted) this.effects.levelLight = (x, foot) => {
      const light = this.levelPicture(foot);
      // at night the level lights the ground through the pool and its picture is not laid (moment-light.ts); with no pool made the picture stays
      if (!light || !this.pool || !(this.night > 0)) return light;
      this.momentGlow.start(x, foot);
      return { ...light, weight: momentPicture(this.night) };
    };
    yield;
    const read = this.b.params.light?.read;
    // the lamps are listed again with the land's props (addLamp), so a scene built again on this instance does not hold them twice
    this.lamps.length = 0;
    this.bellLamps.length = 0;
    this.bellAt = undefined;
    // the 2D world's bell keeps the hours (the 3D page keeps the night's chance ring)
    sound.bellOnTheHours();
    this.lampPosts.length = 0;
    this.bowls.length = 0;
    this.windAir = undefined;
    this.windDay = -Infinity;
    this.windows.length = 0;
    // on a painted land the layer's added light (a lamp's head glow) stands over the night pool and under its fog: the pool lifts the ground, not the glow again (#1204, the lamps)
    this.classicTorch = undefined;
    if (RICH.light) this.light = new LightLayer(this, this.lightTable, { floor: (read?.floor ?? READ.floor) / 100 }, { shade: DEPTH.shade, pools: app.painted ? NIGHT_LAYERS.pool + 0.25 : DEPTH.shade + 0.2 });
    yield;
    this.buildGround();
    yield;
    const props = this.buildProps();
    if (!this.signBoards.empty) {
      this.signBoards.prepareSound();
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.signBoards.clear());
    }
    yield;
    this.buildNodes();
    this.kitFeet = app.painted ? kitFeetOf(this.b, (ref, lying, rise) => {
      const foot = this.readKitFoot(ref, lying, rise);
      if (foot && !lying) this.kitBelow.set(ref, foot.below);
      return foot;
    }, app.painted.hearth(), app.painted.propFeet(), (id) => this.paintedNodes.has(id)) : undefined;
    yield;
    this.townspeople.buildNpcs();
    this.townspeople.buildWalker();
    yield;
    this.buildRestores();
    yield;
    this.buildCamp();
    yield;
    this.empty = emptySlots(this.b);
    this.worldAir.buildFog(this.empty, this.locals);
    yield;
    this.buildSigns();
    yield;
    this.buildAtmosphere();
    yield;
    if (RICH.light) this.buildDapple();
    yield;
    const firstKey = this.playerFrame('down').key;
    this.player = kitSprite(this, 0, 0, firstKey, standingFrame(this.b.sprites[firstKey], 1)).setOrigin(0.5, footOrigin(firstKey)).setVisible(false);
    performance.mark('boot:painted');
    if (app.painted) {
      // the grass's sheet, some 50 ms in one piece: a few ms a task, and its parts are not steps of the bar
      this.priming = true;
      yield* app.painted.grassSheet(this);
      this.priming = false;
    }
    app.painted?.build(this);
    // lamps painted into the ground have no prop to light them: the land's shine data gives each its pool and its head, for the night pool and the light layer alike
    if (app.painted) for (const l of app.painted.lamps()) this.addLamp(l);
    const hoopOrigin = app.painted?.torchHoopOrigin();
    this.torchHoops = hoopOrigin && this.textures.exists(TORCH_HOOP_SHEET)
      ? new TorchHoops(this, hoopOrigin, this.noCast, (lamp) => this.addLamp(lamp))
      : undefined;
    performance.mark('boot:painted-built');
    if (RICH.detail) this.buildCasters();
    app.painted?.afterCasters(props);
    // the animals' images are made as each one is first shown, and each casts as a walking thing
    const drawnFlight = new URLSearchParams(window.location.search).get('birdflight') !== 'off';
    const refreshPerches = (): void => {
      if (!shelter) return;
      this.trees = perches(shelter.birds, kitTrees,
        (at) => areaAt((x, y) => tagAt(this.b.map, x, y), at % this.b.map.width, Math.floor(at / this.b.map.width)));
    };
    const shelter = app.painted?.baseMode ? app.painted.treeShelter(this.b.map.width, () => {
      this.paintedSeatsDirty = true;
    }) : undefined;
    const kitTrees = new Set(Object.entries(this.b.instances).filter(([id]) => this.isTree(id) && !this.paintedNodes.has(id)).map(([, { x, y }]) => y * this.b.map.width + x));
    for (const tile of shelter?.cuttable ?? []) kitTrees.delete(tile);
    const crowns = shelter?.crowns;
    const roofs = app.painted?.baseMode ? roofTiles(app.painted.shelter, app.painted.scene.id, app.painted.scene.cell, app.painted.x0, app.painted.y0, this.b.map.width) : undefined;
    this.wild = new WildLife(this, this.b, (spr) => this.cast?.add(spr, 'standing', 'moving'), drawnFlight, app.painted?.baseMode ? shutTiles(app.painted.scene, app.painted.x0, app.painted.y0, this.b.map.width, this.b.map.height) : undefined,
      app.painted?.baseMode ? () => app.painted!.dryTiles(this.b.map.width, this.b.map.height) : undefined,
      app.painted && RICH.motion ? (x, y, toward) => {
        const at = app.painted!.drinkSpot(x, y, toward);
        if (at) this.effects.ring(at.x, at.y, this.time.now, 'drink');
      } : undefined,
      crowns, roofs, shelter?.birds);
    this.trees = undefined;
    this.refreshPaintedPerches = refreshPerches;
    refreshPerches();
    if (import.meta.env.DEV || import.meta.env.MODE === 'tree-clip') {
      Object.assign(this, {
        setTreeAge: (id: string, share: number): boolean => {
          const s = this.session;
          if (!(s instanceof Session) || !this.paintedNodes.has(id) || this.held.has(id) || !Number.isFinite(share)) return false;
          const resource = this.b.resources[this.b.instances[id]!.source]!;
          const span = resourceGrowthMs(this.b.params, resource);
          const elapsed = Math.round(span * Phaser.Math.Clamp(share, 0, 1));
          const regrowFrom = s.tick - elapsed;
          const draws = s.state.nodes[id]?.draws ?? 0;
          s.state = { ...s.state, nodes: { ...s.state.nodes, [id]: { draws, regrowFrom, readyAt: regrowFrom + span } } };
          this.paintedRegrowing.add(id);
          this.refreshNodes();
          return true;
        },
      });
    }
    yield;
    // the haze is one layer over the valley; addFilters cuts the player out of it, so the mist covers the
    // ground, the props and the other figures but never the player or what the player holds
    this.events.on(Phaser.Scenes.Events.POST_UPDATE, () => {
      if (!this.built) return;
      this.cutPlayer();
      // every move and pose of the update is done, and the display list is not yet sorted: a flash is laid on its body again
      this.effects.settle(this.time.now);
      if (this.gains.any) this.stepGains();
    });
    const syncTwins = (): void => {
      if (!this.built) return;
      this.syncTwins();
      this.stepFigureMask();
    };
    this.events.on(Phaser.Scenes.Events.PRE_RENDER, syncTwins);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.events.off(Phaser.Scenes.Events.PRE_RENDER, syncTwins);
      this.twins?.clear();
      this.twins = undefined;
      this.twinLifts = undefined;
      this.gains.clear();
      this.figureMask?.destroy();
      this.figureMask = undefined;
      this.frameAlpha?.stopAhead();
      this.frameAlpha = undefined;
    });
    this.veil = this.worldAir.buildVeil();
    this.bar = this.add.graphics().setDepth(DEPTH.fx);
    this.fishing = new FishingView(this, { under: DEPTH.flat + 0.1, over: DEPTH.fx - 1 }, this.b.sprites as CreatureSprites, { ink: PALETTE.ink, paper: PALETTE.paper, red: PALETTE.red2, wood: PALETTE.wood }, app.painted ? (x, y) => this.effects.ring(x, y, this.time.now, RICH.motion ? 'splash' : 'still') : undefined);
    this.rings.reset();
    this.bang = this.add.image(0, 0, 'fx-bang').setOrigin(0.5, 1).setDepth(DEPTH.fx).setVisible(false);
    this.shade = this.add.rectangle(0, 0, 10, 10, 0x172a52, 0).setOrigin(0).setScrollFactor(0).setDepth(DEPTH.shade).setVisible(false);
    const cam = this.cameras.main;
    // Phaser keeps submitting completed fades, including a fade-in whose alpha is zero.
    cam.on(Phaser.Cameras.Scene2D.Events.FADE_IN_COMPLETE, () => cam.fadeEffect.reset());
    cam.on(Phaser.Cameras.Scene2D.Events.POST_RENDER, () => {
      const reduced = document.documentElement.dataset.motion === 'reduced';
      if (this.fightWords.active) this.fightWords.update(performance.now(), reduced);
      if (this.foeBars.active) this.foeBars.update(performance.now(), this.fightOn?.foe ?? this.session?.state.player.fight?.foe, reduced);
    });
    cam.setBounds(0, 0, this.b.map.width * T, this.b.map.height * T);
    app.painted?.frame(cam);
    cam.setRoundPixels(true);
    // the sway goes on before the camera's grade, so it reads the palette's own colours
    // the sway goes where WebGL has a graphics chip (richground.ts swayOn): in software its pass costs a third of a frame
    if (RICH.motion && !app.painted && swayOn(gpuName(), window.location.search) && this.motionReady()) {
      this.gust = new Sway(cam);
      cam.filters.internal.add(this.gust);
      for (const f of this.fires.values()) this.lickFlame(f);
    }
    this.addFilters(cam);
    yield;
    this.scale.on('resize', () => {
      if (this.built) this.fit();
    });
    this.input.on('wheel', (_p: unknown, _over: unknown, _dx: number, dy: number) => this.onWheel(dy));
    // the mouse charges the throw too (DECISIONS 2026-11-22): held aims at the pointer, released throws
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => this.mousePress(pointer));
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (!(pointer.event instanceof MouseEvent)) return;
      if (this.layingFire || this.firePromptPlacing) this.aimFirePointer(pointer);
      if (this.kept.waits) {
        const to = this.pointerTile(pointer);
        if (to) this.kept.aim('mouse', to);
      }
      if (this.charge?.source !== 'mouse') return;
      const tile = this.pointerTile(pointer);
      if (tile) this.throwAimTo(tile);
    });
    this.listenOutside();
    this.input.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      if (pointer.event instanceof MouseEvent) {
        if (!pointer.leftButtonReleased()) return;
        this.kept.release('mouse', this.time.now);
        if (this.charge?.source === 'mouse') {
          this.releaseCharge('mouse');
          return;
        }
      }
      if (Math.hypot(pointer.x - pointer.downX, pointer.y - pointer.downY) > 12) return;
      const action = this.packTap(pointer.x, pointer.y);
      const pressed = action && this.packTap(pointer.downX, pointer.downY);
      if (action && pressed?.pack === action.pack && pressed.index === action.index) void app.ui.hunt(action);
    });
    this.fit();
    this.time.addEvent({ delay: 480, loop: true, callback: () => this.flipWater() });
    sound.installUnlock();
    sound.music('valley', 1500);
    const pauseFireAnswers = () => { this.fireAnswersPaused = true; };
    this.game.events.on(Phaser.Core.Events.HIDDEN, pauseFireAnswers);
    // the crackle holds its nodes only while heard: none outlives the world
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.game.events.off(Phaser.Core.Events.HIDDEN, pauseFireAnswers);
      sound.crackle(0);
      sound.bed('fire', 0);
      sound.hiss(0);
      sound.rainOff(0);
      sound.weather(0, 0, false);
      sound.musicLevel(1);
      this.fightWords.clear();
      this.foeBars.clear();
      this.fightOn?.dispose();
      this.labels.remove();
      this.workTool = undefined;
      this.hazeCut = undefined;
    });
    yield;
    // the first frame's work is the last step, so what "ready" says is a valley that draws at once: first the ground under the view
    yield* this.primeGround();
    if (app.painted) {
      // and the first trees' colours, one a slice: under the title's view, and where a new game wakes
      const spawn = this.b.map.spawn;
      this.priming = true;
      yield* app.painted.firstTrees([this.attractAt(), { x: spawn.x * T, y: spawn.y * T }]);
      this.priming = false;
    }
    this.built = true;
    this.update(this.game.loop.time, 16);
    cam.setVisible(true);
    app.world = this;
    if (app.picked) this.askFigure(app.picked.race, app.picked.look);
    performance.mark('boot:title');
    app.ui.worldReady();
  }

  /**
   * The ground under the first view, baked in strips by the build's own slices (groundchunks.ts `bakeView`): the same
   * pages as one call per page, which froze the page for seconds behind the title. The view is the one the attract
   * camera holds before a game starts.
   */
  private *primeGround(): Generator<void> {
    const chunks = this.chunks;
    const cam = this.cameras.main;
    const at = this.attractAt();
    cam.centerOn(at.x, at.y);
    cam.preRender();
    this.priming = true;
    yield* this.worldAir.primeBanks(cam);
    if (!chunks || !this.stream) {
      this.priming = false;
      return;
    }
    this.stream.update(this.player ? Math.floor(this.player.x / T) : 0, this.player ? Math.floor(this.player.y / T) : 0);
    const centre = this.stream.centre;
    chunks.update(cam.worldView, centre ? `${centre.cx},${centre.cy}` : '', true);
    const spawn = this.b.map.spawn;
    // the page under the title's backdrop and the page a new game wakes on: with the second held, the first frame after the
    // wake needs no page baked whole (that was seven seconds at x4)
    while (!chunks.bakeView(BUILD_SLICE_MS / 2, [at, { x: spawn.x * T, y: spawn.y * T }])) yield;
    this.priming = false;
    chunks.resume();
  }

  // ------------------------------------------------------------ building

  /** Tiny pixel textures for dust, sparks, motes, eyes and the target arrow, and the soft ones the rich groups add. */
  private makeFx(): void {
    const g = this.add.graphics();
    const make = (key: string, w: number, hgt: number, draw: () => void) => {
      g.clear();
      draw();
      g.generateTexture(key, w, hgt);
    };
    const px = (color: number, x: number, y: number, w = 1, hh = 1) => g.fillStyle(color, 1).fillRect(x, y, w, hh);
    make('fx-dust', 3, 3, () => {
      px(PALETTE.cream, 1, 0);
      px(PALETTE.cream, 0, 1, 3);
      px(PALETTE.cream, 1, 2);
    });
    make('fx-leaf', 2, 2, () => px(PALETTE.green3, 0, 0, 2, 2));
    make('fx-chip', 2, 1, () => px(PALETTE.wood2, 0, 0, 2));
    make('fx-dirt', 2, 2, () => px(PALETTE.wood, 0, 0, 2, 2));
    // a drop of water thrown up by a fish on the line
    make('fx-drop', 1, 2, () => px(PALETTE.paper, 0, 0, 1, 2));
    make('fx-spark', 1, 1, () => px(PALETTE.yellow, 0, 0));
    make(FIRE_SPARK_KEY, 1, 1, () => px(0xffffff, 0, 0));
    // the flame of a tended fire, drawn so its four stages read by size (NEXT 21b): a red rim, gold body, yellow heart
    make('fx-flame', 7, 15, () => {
      const rows = [
        '...#...', '...#...', '...#...', '..###..', '..###..', '..###..', '.#####.', '.#####.',
        '#######', '##.#.##', '#######', '.#####.', '..###..', '..###..', '...#...',
      ];
      const lit = (x: number, y: number): boolean => rows[y]?.[x] === '#';
      // the body, then a warmer heart low in it, in the kit's own two flame colours
      for (let y = 0; y < rows.length; y++) for (let x = 0; x < 7; x++) if (lit(x, y)) px(PALETTE.gold, x, y);
      for (let y = 5; y < 14; y++) for (let x = 2; x <= 4; x++) if (lit(x, y)) px(PALETTE.yellow, x, y);
      // a rim of darker red around every lit pixel that meets the air
      const rim: [number, number][] = [];
      for (let y = 0; y < rows.length; y++) {
        for (let x = 0; x < 7; x++) {
          if (!lit(x, y)) continue;
          if (!lit(x - 1, y) || !lit(x + 1, y) || !lit(x, y - 1) || !lit(x, y + 1)) rim.push([x, y]);
        }
      }
      for (const [x, y] of rim) px(PALETTE.red2, x, y);
    });
    // a fire's pool of light: a soft warm disc three tiles wide, stepped in eighths so it stays pixel art
    make('fx-firelight', 48, 48, () => {
      const half = 23.5;
      for (let y = 0; y < 48; y++) {
        for (let x = 0; x < 48; x++) {
          const d = Math.hypot(x - half, y - half) / 24;
          if (d >= 1) continue;
          const alpha = Math.round((1 - d) * (1 - d) * 8) / 8 * 0.6;
          if (alpha > 0) g.fillStyle(0xffb060, alpha).fillRect(x, y, 1, 1);
        }
      }
    });
    make('fx-mote', 1, 1, () => px(PALETTE.paper, 0, 0));
    // the rain of 21.10: the streak, and the mark each surface answers with (rain.ts)
    for (const [key, tex] of [['fx-rain', streakPixels()], ...LANDINGS.map((k) => [`fx-land-${k}`, markPixels(k)] as const)] as const) {
      make(key, tex.w, tex.h, () => {
        for (const p of tex.px) g.fillStyle(p.rgb, p.a).fillRect(p.x, p.y, 1, 1);
      });
    }
    make('fx-fly', 2, 2, () => px(PALETTE.green4, 0, 0, 2, 2));
    make('fx-eye', 4, 1, () => {
      px(PALETTE.red2, 0, 0);
      px(PALETTE.red2, 3, 0);
    });
    // the bank wolf's eyes (WOLF_EYES): the pair, its steady glow, and the flare as it sees the player
    const { red, size, gap } = WOLF_EYES;
    // what stays of the wolf by day: the mouth of its den, and a paw print (pad and three toes) along its round
    make('fx-den', 14, 9, () => {
      px(PALETTE.wood, 2, 0, 10);
      px(PALETTE.wood, 0, 1, 14, 6);
      px(PALETTE.wood, 2, 7, 10);
      px(PALETTE.ink, 3, 1, 8, 1);
      px(PALETTE.ink, 2, 2, 10, 5);
      px(PALETTE.ink, 3, 7, 8);
    });
    make('fx-paw', 7, 6, () => {
      for (const x of [0, 2, 4, 6]) px(PALETTE.ink, x, x === 0 || x === 6 ? 1 : 0, 1, 2);
      px(PALETTE.ink, 2, 2, 3);
      px(PALETTE.ink, 1, 3, 5, 3);
    });
    make('fx-wolf-eyes', 2 * size + gap, size, () => {
      px(red, 0, 0, size, size);
      px(red, size + gap, 0, size, size);
    });
    // the drawn wolf (#847) has its own eye in the sheet: the same rings round one point, the pair's are the fallback still's
    // the points themselves, and the larger ones of the moment it sees the player
    for (const [tex, eye, gap] of [['fx-wolf-eye', DRAWN_EYE.size, DRAWN_EYE.frontGap], ['fx-wolf-seen', DRAWN_EYE.seen, DRAWN_EYE.seenGap]] as const) {
      make(`${tex}1`, eye, eye, () => px(red, 0, 0, eye, eye));
      make(`${tex}2`, 2 * eye + gap, eye, () => {
        px(red, 0, 0, eye, eye);
        px(red, eye + gap, 0, eye, eye);
      });
    }
    // the fallback still's glow, in game px
    for (const [tex, rings] of [['fx-wolf-halo', WOLF_EYES.halo], ['fx-wolf-flare', WOLF_EYES.flare]] as const) {
      const glow = glowPixels(rings, 2, size);
      make(tex, glow.w * glow.sub, glow.h * glow.sub, () => {
        for (const p of glow.px) g.fillStyle(red, p.a).fillRect(p.x, p.y, 1, 1);
      });
      // drawn finer than the grid and smoothed, so the light is round: no square edge (the glow's own image sits at 1/sub scale, `glow()`)
      this.textures.get(tex).setFilter(Phaser.Textures.FilterMode.LINEAR);
    }
    // the "!" over a predator that has just seen the player: paper in a dark outline, so it reads by night and by day
    make('fx-bang', 4, 10, () => {
      px(PALETTE.ink, 1, 0, 2);
      px(PALETTE.ink, 0, 1, 1, 4);
      px(PALETTE.paper, 1, 1, 2, 4);
      px(PALETTE.ink, 3, 1, 1, 4);
      px(PALETTE.ink, 1, 5, 2);
      px(PALETTE.ink, 1, 7, 2);
      px(PALETTE.ink, 0, 8);
      px(PALETTE.paper, 1, 8, 2);
      px(PALETTE.ink, 3, 8);
      px(PALETTE.ink, 1, 9, 2);
    });
    // a pale X for each eye of a fallen player (G33): it has to read on a face in the dark
    make('fx-cross', 3, 3, () => {
      px(PALETTE.paper, 0, 0);
      px(PALETTE.paper, 2, 0);
      px(PALETTE.paper, 1, 1);
      px(PALETTE.paper, 0, 2);
      px(PALETTE.paper, 2, 2);
    });
    // a fish rising: one ring on still water, 11x5
    make('fx-ripple', 11, 5, () => {
      px(PALETTE.paper, 3, 0, 5);
      px(PALETTE.paper, 1, 1, 2);
      px(PALETTE.paper, 8, 1, 2);
      px(PALETTE.paper, 0, 2);
      px(PALETTE.paper, 10, 2);
      px(PALETTE.paper, 1, 3, 2);
      px(PALETTE.paper, 8, 3, 2);
      px(PALETTE.paper, 3, 4, 5);
    });
    // three birds lifting, held still: the shape of the cue when nothing moves, 11x6
    make('fx-birds', 11, 6, () => {
      for (const [x, y] of [[0, 3], [4, 0], [8, 2]] as const) {
        px(PALETTE.ink, x, y);
        px(PALETTE.ink, x + 2, y);
        px(PALETTE.ink, x + 1, y + 1);
      }
    });
    make('fx-smoke-mark', 1, 1, () => px(PALETTE.paper, 0, 0, 1, 1));
    if (RICH.motion) {
      make('fx-puff', 2, 2, () => px(PALETTE.cream, 0, 0, 2, 2));
      make('fx-grit', 2, 2, () => px(PALETTE.grey, 0, 0, 2, 2));
      make('fx-smoke', 2, 2, () => {
        px(PALETTE.grey2, 0, 0, 2, 2);
        px(PALETTE.paper, 1, 0);
      });
      make('fx-butterfly', 2, 2, () => {
        px(PALETTE.yellow, 0, 0);
        px(PALETTE.paper, 1, 0);
        px(PALETTE.paper, 0, 1);
        px(PALETTE.yellow, 1, 1);
      });
      make('fx-leaf-fall', 1, 2, () => {
        px(PALETTE.green2, 0, 0);
        px(PALETTE.wood2, 0, 1);
      });
      // two wing poses of a bird seen from below, 3x2
      make('fx-bird-0', 3, 2, () => {
        px(PALETTE.ink, 0, 0);
        px(PALETTE.ink, 2, 0);
        px(PALETTE.ink, 1, 1);
      });
      make('fx-bird-1', 3, 2, () => {
        px(PALETTE.ink, 1, 0);
        px(PALETTE.ink, 0, 1);
        px(PALETTE.ink, 2, 1);
      });
    }
    // Three discs for the glow of a standing light.
    const disc = (r: number, color: number, alpha: number) => {
      g.fillStyle(color, alpha);
      for (let dy = -r; dy <= r; dy++) {
        const half = Math.floor(Math.sqrt(r * r - dy * dy));
        g.fillRect(12 - half, 12 + dy, 2 * half + 1, 1);
      }
    };
    make('fx-glow', 25, 25, () => {
      disc(12, PALETTE.gold, 0.1);
      disc(8, PALETTE.gold, 0.16);
      disc(5, PALETTE.yellow, 0.24);
    });
    if (RICH.light) {
      // specks of light through the leaves, tiled over the groves
      make('fx-dapple', 32, 32, () => {
        for (const [x, y, w, hh] of [[3, 4, 2, 2], [12, 2, 3, 2], [22, 6, 2, 2], [6, 14, 3, 3], [18, 17, 2, 2], [27, 13, 2, 3], [2, 25, 2, 2], [13, 27, 3, 2], [24, 26, 2, 2], [29, 22, 2, 2]] as const) {
          px(PALETTE.paper, x, y, w, hh);
        }
      });
    }
    g.destroy();
  }

  /** A sprite the bundle names and the loader brought in. */
  private has(ref: string): boolean {
    return ref in this.b.sprites && this.textures.exists(ref);
  }

  private buildGround(): void {
    const m = this.b.map;
    const tiles = Object.values(m.legend);
    const most = Math.max(1, ...tiles.map((t) => this.b.sprites[t.sprite]?.frames ?? 1));
    // one full-map canvas per frame; the plain valley keeps its two
    this.groundFrames = RICH.motionFull ? most : 2;
    const variants = new Map<string, string[]>();
    const at = (x: number, y: number) => m.legend[m.ground[y]?.[x] ?? ''];
    // the meadow's shaded and sunlit patches, and the blocks of four forest tiles a canopy covers: both fixed by the map
    const tones = RICH.detail ? toneField(m.width, m.height, (x, y) => at(x, y)?.tag === 'meadow') : undefined;
    const forest = tiles.find((t) => baseName(t.sprite) === 'forest');
    const canopies = RICH.detail && forest ? canopyGroups(m.width, m.height, (x, y) => at(x, y)?.sprite === forest.sprite) : [];
    const canopyKit = forest ? kitOf(forest.sprite) : '';
    if (RICH.detail) {
      for (const t of tiles) variants.set(t.sprite, [1, 2, 3].map((i) => `${t.sprite}_${i}`).filter((ref) => this.has(ref)));
    }
    const meadow: number[] = [];
    const grove: number[] = [];
    const bank: number[] = [];
    for (let y = 0; y < m.height; y++) {
      for (let x = 0; x < m.width; x++) {
        const tag = at(x, y)?.tag;
        if (tag === 'meadow') meadow.push(x, y);
        else if (tag === 'grove') grove.push(x, y);
        else if (tag === 'riverbank') bank.push(x, y);
        const landing = tag === undefined || !RICH.motion ? undefined : LANDING[tag];
        if (landing) {
          if (!this.rainTiles.has(landing)) this.rainTiles.set(landing, []);
          this.rainTiles.get(landing)!.push(x, y);
        }
      }
    }
    // texture pixels per world unit: 1 while every ground sprite is a density-1 one, 4 once one is density 4 (a painted land shows a kit prop at its own density, 16/3: its grid is still 4)
    const gd = Math.max(1, ...Object.entries(this.b.sprites).filter(([ref]) => /(^|:)(tiles\/|props\/canopy_)/.test(ref)).map(([, i]) => (i.density > 1 ? 4 : 1)));
    const put = (tex: Phaser.Textures.CanvasTexture, ref: string, frame: number | undefined, density: number, x: number, y: number) => {
      if (gd === 1) tex.drawFrame(ref, frame, x, y, false);
      else drawScaled(tex, ref, frame, x * gd, y * gd, gd / density);
    };
    const grassTile = tiles.find((t) => t.tag === 'meadow' && baseName(t.sprite) === 'grass');
    const withVariants = (sprite: string): string[] => [sprite, ...(variants.get(sprite) ?? [])];
    const blendGround = RICH.detail && gd === 4 ? groundBlender(
      at, grassTile ? withVariants(grassTile.sprite) : [], withVariants,
      (ref) => this.b.sprites[ref]?.frames ?? 1, (ref, frame) => this.pixelsOf(ref, frame),
    ) : undefined;
    // paints the tiles of a rectangle of the map into a canvas whose corner is that rectangle's; true when any is animated
    const crowns = new Map<number, { ref: string; unit: NonNullable<ReturnType<typeof unitOf>>; density: number }>();
    const paint = (blends: Map<number, TileBlend>, tex: Phaser.Textures.CanvasTexture, frame: number, tx0: number, ty0: number, tw: number, th: number): boolean => {
      let animated = false;
      for (let y = ty0; y < ty0 + th; y++) {
        const row = m.ground[y] ?? '';
        for (let x = tx0; x < tx0 + tw; x++) {
          const tile = m.legend[row[x] ?? ''];
          if (!tile) continue;
          // under a painted scene the painting hides the tile: nothing is painted there (its per-pixel edges were the walk's stutter)
          if (app.painted?.coversTile(x, y)) continue;
          const picks = variants.get(tile.sprite);
          const h = hash(x, y);
          // about two tiles in five take a variant, always the same one for the same tile
          const picked = picks && picks.length > 0 && h % 100 < 40 ? picks[Math.floor(h / 100) % picks.length]! : tile.sprite;
          // the ruin floor's sand keeps the old darker sand; the river's bank was dried to a pale one
          const dark = tile.tag === 'ruin' && baseName(tile.sprite) === 'sand' ? picked.replace(/tiles\/sand(?=_\d|$)/, 'tiles/sand_ruin') : picked;
          const sprite = dark !== picked && this.has(dark) ? dark : picked;
          const info = this.b.sprites[sprite];
          if (!info) continue;
          // a shaded or sunlit meadow tile draws from a toned copy of its sprite
          const tone = tones?.[y * m.width + x] ?? 0;
          const key = tone === 1 || tone === 2 ? (this.toned(sprite, tone) ?? sprite) : sprite;
          if (info.frames > 1) animated = true;
          const pos = y * m.width + x;
          if (frame === 0 && blendGround) {
            const blend = blendGround(x, y, sprite, key);
            if (blend) blends.set(pos, blend);
          }
          const cur = blends.get(pos)?.(frame);
          const blended = !!cur;
          if (cur) tex.putData(new ImageData(cur as Uint8ClampedArray<ArrayBuffer>, EDGE_PX, EDGE_PX), (x - tx0) * T * 4, (y - ty0) * T * 4);
          // open water, and the water under a bridge's deck, is composed from the world's pixel (waterbody.ts): no tile of it repeats
          const water = RICH.detail && gd === 4 && !blended && (isOpenWater(sprite) || baseName(sprite).startsWith('bridge'));
          if (water) {
            const px = new Uint8ClampedArray(EDGE_PX * EDGE_PX * 4);
            deepTile(x, y, frame, px, EDGE_PX);
            tex.putData(new ImageData(px as Uint8ClampedArray<ArrayBuffer>, EDGE_PX, EDGE_PX), (x - tx0) * T * 4, (y - ty0) * T * 4);
          }
          if (!blended && !(water && isOpenWater(sprite))) put(tex, key, info.frames > 1 ? frame % info.frames : undefined, info.density, (x - tx0) * T, (y - ty0) * T);
          if (RICH.detail && this.drawEdges(put, tex, x - tx0, y - ty0, x, y, tile.sprite, tile.tag, frame, blended)) animated = true;
        }
      }
      // one crown over each block of four forest tiles; the eyes still watch from the forest's edge
      for (const c of canopies) {
        // a piece of a page asks this for every crown of the map, so the crown's picture is looked up once, not per piece
        let crown = crowns.get(c.i);
        if (!crown) {
          const ref = `${canopyKit}props/canopy_${c.i + 1}`;
          const unit = unitOf(ref);
          if (!unit || !this.has(ref)) continue;
          crown = { ref, unit, density: densityOf(ref) };
          crowns.set(c.i, crown);
        }
        const unit = crown.unit;
        if (!unit) continue;
        if (c.x * T >= (tx0 + tw) * T || c.y * T >= (ty0 + th) * T || (c.x * T + unit.w) <= tx0 * T || (c.y * T + unit.h) <= ty0 * T) continue;
        put(tex, crown.ref, undefined, crown.density, (c.x - tx0) * T, (c.y - ty0) * T);
      }
      return animated;
    };
    const makePainter = () => paint.bind(null, new Map<number, TileBlend>());
    if (app.painted?.coversGround) {
      // a painted land laid as the whole map (base mode, no way out): the painting covers every tile the camera can see, so the tiles are not painted (V5b: their per-pixel
      // edges cost 44 s of a 4x slower phone's first minute, under a picture that hides them)
    } else if (gd === 1) {
      const paintMap = makePainter();
      for (let frame = 0; frame < this.groundFrames; frame++) {
        const tex = this.textures.createCanvas(`ground-${frame}`, m.width * T, m.height * T);
        if (!tex) continue;
        paintMap(tex, frame, 0, 0, m.width, m.height);
        tex.refresh();
      }
      this.ground = this.add.image(0, 0, 'ground-0').setOrigin(0).setDepth(DEPTH.ground);
    } else {
      // built as the camera moves (update), so nothing is held for the map's far corners
      const stream = new ChunkStream<true>((cx, cy) => (cx >= 0 && cy >= 0 && cx * WORLD_CHUNK < m.width && cy * WORLD_CHUNK < m.height ? true : undefined));
      this.stream = stream;
      this.chunks = new GroundChunks(this, m.width, m.height, gd, T, this.groundFrames, DEPTH.ground, makePainter, (tx, ty) => stream.holds(tx, ty));
    }
    // with motion off too: the fireflies are born over the meadow and the bank there as well
    this.meadowZone = new TileZone(meadow);
    this.groveZone = new TileZone(grove);
    this.bankZone = new TileZone(bank);
    this.zones = airZones(this.meadowZone, this.groveZone, this.bankZone);
    // eyes watch from the edge of the forest and from the rubble, never from open ground
    for (let y = 1; y < m.height - 1; y++) {
      for (let x = 1; x < m.width - 1; x++) {
        const here = m.ground[y]?.[x];
        if (here !== 'T' && here !== '%') continue;
        const open = DIRS_4.some(([dx, dy]) => {
          const t = m.legend[m.ground[y + dy]?.[x + dx] ?? ''];
          return t && !t.solid;
        });
        if (open) this.eyeSpots.push([x, y]);
      }
    }
  }

  /**
   * After first light, never before it, the pixels of the ground sprites are read one sprite a slice: the first read of
   * a sprite is a one-time image decode (190-270 ms), which would otherwise land in the slice of the first walk into a
   * page that meets it (groundchunks.ts, #879).
   */
  private warmed = false;
  private warmGround(): void {
    this.warmed = true;
    if (!RICH.detail) return;
    const jobs = Object.entries(this.b.sprites).filter(([ref]) => /(^|:)tiles\//.test(ref)).flatMap(([ref, i]) => Array.from({ length: i.frames }, (_, f) => [ref, f] as const));
    const next = (): void => {
      const job = jobs.shift();
      if (job) idleSlice(() => (this.pixelsOf(job[0], job[1]), next()));
    };
    next();
  }

  /** The pixels of the first frame of a ground sprite (or of a toned copy of it), cached. */
  private pixelCache = new Map<string, Uint8ClampedArray | null>();
  private pixelsOf(ref: string, frame = 0): Uint8ClampedArray | null {
    const frames = this.b.sprites[ref]?.frames ?? 1;
    const which = frames > 1 ? frame % frames : 0;
    const cacheKey = `${ref}@${which}`;
    const hit = this.pixelCache.get(cacheKey);
    if (hit !== undefined) return hit;
    let out: Uint8ClampedArray | null = null;
    const f = this.textures.exists(ref) ? this.textures.getFrame(ref, frames > 1 ? which : undefined) : null;
    if (f && f.cutWidth === EDGE_PX && f.cutHeight === EDGE_PX) {
      const cut = f.canvasData as { x: number; y: number };
      const c = document.createElement('canvas');
      c.width = EDGE_PX;
      c.height = EDGE_PX;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(f.source.image as CanvasImageSource, cut.x, cut.y, EDGE_PX, EDGE_PX, 0, 0, EDGE_PX, EDGE_PX);
        out = ctx.getImageData(0, 0, EDGE_PX, EDGE_PX).data;
      }
    }
    this.pixelCache.set(cacheKey, out);
    return out;
  }

  /** how far over its tile's lower edge each kit picture's drawn foot stands, art px, as read for the feet's circles; empty off a painted land */
  private readonly kitBelow = new Map<string, number>();

  /** The first kit frame as loaded by Phaser, whether it came loose or from the atlas. */
  private readKitFoot(ref: string, lying = false, rise = 0): Foot | undefined {
    const info = this.b.sprites[ref];
    if (!info || !this.textures.exists(ref)) return undefined;
    const frame = this.textures.getFrame(ref, info.frames > 1 ? 0 : undefined);
    if (!frame) return undefined;
    const { cutWidth: w, cutHeight: h, cutX, cutY } = frame;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return undefined;
    ctx.drawImage(frame.source.image as CanvasImageSource, cutX, cutY, w, h, 0, 0, w, h);
    return footOf(ctx.getImageData(0, 0, w, h).data, w, h, (ART_PX / T) / drawnDensity(ref), lying, rise);
  }

  /**
   * Edge strips over a tile, one per side, read from the four neighbours: a bank
   * where water meets land, a fringe of grass over a path, cobble, sand or ruin floor
   * tile that touches meadow or grove, worn earth reaching into a meadow tile that touches a path,
   * and a shore line where sand meets water. Each
   * strip is a kit sprite named after the side it sits on; a missing one is simply not drawn.
   */
  private drawEdges(
    put: (tex: Phaser.Textures.CanvasTexture, ref: string, frame: number | undefined, density: number, x: number, y: number) => void,
    tex: Phaser.Textures.CanvasTexture,
    lx: number,
    ly: number,
    x: number,
    y: number,
    sprite: string,
    tag: string,
    frame: number,
    blended = false,
  ): boolean {
    const m = this.b.map;
    const kit = kitOf(sprite);
    const floor = tag === 'ruin' && baseName(sprite) === 'ruin_floor';
    const kind = tag === 'water' ? 'bank' : tag === 'path' || tag === 'town' || tag === 'riverbank' || floor ? 'fringe' : tag === 'meadow' ? 'worn' : undefined;
    if (!kind) return false;
    let animated = false;
    for (const [side, dx, dy] of SIDES) {
      const near = m.legend[m.ground[y + dy]?.[x + dx] ?? ''];
      if (!near) continue;
      let ref: string | undefined;
      if (blended && ((kind === 'fringe' && (tag === 'path' || tag === 'riverbank')) || (kind === 'worn' && near.tag === 'path') || (kind === 'bank' && (near.tag === 'meadow' || near.tag === 'riverbank' || near.tag === 'grove' || near.tag === 'path')) || (tag === 'riverbank' && near.tag === 'water'))) continue;
      if (kind === 'bank' && near.tag !== 'water') ref = `${kit}tiles/bank_${side}`;
      else if (kind === 'fringe' && (near.tag === 'meadow' || near.tag === 'grove')) ref = `${kit}tiles/fringe_${side}`;
      else if (kind === 'worn' && near.tag === 'path') ref = `${kit}tiles/worn_${side}`;
      else if (tag === 'riverbank' && near.tag === 'water') ref = `${kit}tiles/shore_${side}`;
      if (!ref || !this.has(ref)) continue;
      const frames = this.b.sprites[ref]?.frames ?? 1;
      if (frames > 1) animated = true;
      put(tex, ref, frames > 1 ? frame % frames : undefined, densityOf(ref), lx * T, ly * T);
    }
    return animated;
  }

  /**
   * A copy of a grass tile's frames remapped to one tone, kept as a canvas texture with
   * the same frame layout and made once per sprite and tone. Nothing when the sprite is
   * not loaded, so the tile falls back to its plain self.
   */
  private toned(ref: string, tone: Tone): string | undefined {
    const key = `${ref}#tone${tone}`;
    if (this.textures.exists(key)) return key;
    const info = this.b.sprites[ref];
    if (!info || !this.textures.exists(ref)) return undefined;
    // the copy keeps the sheet's layout, rows included (`cols`): each frame goes where the kernel's grid rule puts it
    const grid = sheetGrid(info);
    const tex = this.textures.createCanvas(key, grid.width, grid.height);
    if (!tex) return undefined;
    for (let f = 0; f < info.frames; f++) {
      const at = frameRect(info, f);
      tex.drawFrame(ref, info.frames > 1 ? f : undefined, at.x, at.y, false);
    }
    const pixels = tex.getData(0, 0, tex.width, tex.height);
    remapTone(pixels.data, tex.width, tone, info.w);
    tex.putData(pixels, 0, 0);
    tex.refresh();
    if (info.frames > 1) for (let f = 0; f < info.frames; f++) { const at = frameRect(info, f); tex.add(f, 0, at.x, at.y, info.w, info.h); }
    return key;
  }

  private flipWater(): void {
    this.waterFrame = (this.waterFrame + 1) % this.groundFrames;
    if (this.chunks) this.chunks.setFrame(this.waterFrame);
    else this.ground?.setTexture(`ground-${this.waterFrame}`);
  }

  private buildProps(): Standing[] {
    const still: Standing[] = [];
    this.signBoards.clear();
    this.impactProps.clear();
    for (const p of this.b.map.props) {
      const material = p.solid && !p.hazard ? propImpactSurface(p.sprite) : undefined;
      if (material) {
        for (let y = p.y; y < p.y + p.h; y++) {
          for (let x = p.x; x < p.x + p.w; x++) this.impactProps.set(key(x, y), material);
        }
      }
      const unit = unitOf(p.sprite);
      if (!unit) continue;
      const bottom = (p.y + p.h) * T;
      const cx = (p.x + p.w / 2) * T;
      const name = baseName(p.sprite);
      if (p.hazard) {
        // a hazard steps through no cycle: its frame and its showing follow the hour (shadeFor)
        const spr = kitSprite(this, cx, bottom, p.sprite, 0).setOrigin(0.5, 1).setDepth(propDepth(name, p.solid, bottom, DEPTH.flat));
        const rule = p.id === undefined ? undefined : hazardsOf(this.b).find((h) => h.id === p.id);
        // a walking wolf shows only its eyes at night: the pair over its glow, and the flare as it sees the player
        const glow = (tex: string, depth: number) =>
          this.add.image(cx, bottom - unit.h / 2, tex).setOrigin(0.5).setScale(1 / GLOW_SUB).setDepth(depth).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
        // a wolf with all its drawn sheets is drawn from them (#847) and keeps a red point on its own eye; with any sheet missing it stays the 16 px still and its pair
        const creature = p.hazard.kind === 'predator' ? this.drawnCreature(p.sprite) : undefined;
        const eyes = rule?.round && !creature ? this.add.image(cx, bottom - unit.h / 2, 'fx-wolf-eyes').setOrigin(0.5).setDepth(DEPTH.glow).setVisible(false) : undefined;
        const gaze = rule && creature ? this.add.image(cx, bottom - unit.h / 2, 'fx-wolf-eye1').setOrigin(0.5).setScale(DRAWN_EYE.unit).setDepth(NIGHT_LAYERS.eye).setVisible(false) : undefined;
        const halo = rule?.round && !creature ? glow('fx-wolf-halo', DEPTH.glow - 0.5) : undefined;
        const flare = rule?.round && !creature ? glow('fx-wolf-flare', DEPTH.glow - 0.25) : undefined;
        // its den and its tracks stay by day (denMarks): flat on the ground under everything that walks
        const marks: Phaser.GameObjects.Image[] = [];
        if (rule && p.hazard.kind === 'predator') {
          const { den, paws } = denMarks(rule);
          marks.push(this.add.image((den[0] + 0.5) * T, (den[1] + 0.75) * T, 'fx-den').setDepth(DEPTH.flat + 0.2));
          for (const paw of paws) {
            const [hx, hy] = paw.heading;
            // a foot to each side of the path, the toes toward where the wolf was going
            const x = Math.round((paw.at[0] + 0.5) * T - hy * 3 * paw.side);
            const y = Math.round((paw.at[1] + 0.5) * T + hx * 3 * paw.side);
            marks.push(this.add.image(x, y, 'fx-paw').setDepth(DEPTH.flat + 0.2).setAlpha(0.7).setAngle(hx === 0 ? (hy > 0 ? 180 : 0) : hx > 0 ? 90 : -90));
          }
        }
        // a pit and a trap lie in the ground; only the wolf stands and casts
        if (p.hazard.kind !== 'predator') {
          this.noCast.add(spr);
          still.push(spr);
        }
        this.hazards.push({
          spr, kind: p.hazard.kind, rule, eyes, gaze, halo, flare, marks,
          ...(creature ? { creature, home: { x: cx, y: bottom }, art: { watch: new WalkWatch(), dir: denFacing(p.hazard), rest: denFacing(p.hazard), verb: 'idle' as const, start: 0 } } : {}),
        });
        continue;
      }
      if (p.fire === true && p.id !== undefined) {
        this.buildFire(p.id, p, cx, bottom);
      } else if (!app.painted?.paints(p.id)) {
        // (a prop the painting holds keeps its tile, its words and its id below; only the drawing and its light are the picture's)
        const look = !p.solid && p.w === 1 && p.h === 1 && TUFTS.includes(name) ? plantLook(p.x, p.y - firstRow(this.b.map)) : undefined;
        // a tuft stands a little off its tile's foot, and sorts by where it is drawn
        const foot = look ? bottom + look.dy : bottom;
        const img = this.standing(p.sprite, look ? cx + look.dx : cx, foot, hash(p.x, p.y - firstRow(this.b.map)));
        if (look) img.setFlipX(look.flip).setAngle(look.angle);
        else img.setFlipX(mirroredAt(name, p.x, p.y - firstRow(this.b.map)));
        const pivot = this.b.sprites[p.sprite]?.sign_pivot;
        img.setDepth(propDepth(name, p.solid, foot, DEPTH.flat));
        if (pivot) this.signBoards.add(img, pivot, p.id ?? `${this.b.map.id}:${p.sign ?? p.sprite}@${p.x},${p.y}`, p); // the post under it is a prop of its own, and holds the solid tile
        // a picture that draws a lamp gives it to the night pool: the pool at its foot, the glow at its glass (the sprite's `emitters`)
        const lamps = lampsOf(p.sprite);
        for (const lamp of lamps) this.addLamp(lampPoint(lamp, this.b.sprites[p.sprite]!, cx, bottom, img.flipX));
        if (lamps.length > 0) this.lampPosts.push(img);
        const bowl = burnBowl(img, () => this.effects.make('campfire', img.x, img.y, img.depth), hash(p.x, p.y - firstRow(this.b.map)), RICH.motion);
        if (bowl) this.bowls.push(bowl);
        if (!pivot && !bowl) still.push(img);
        // the buildings the player uses light their windows (STYLE 5): a house with a shop's sign at its wall
        if (this.light && name === 'house_small' && this.shopAt(p)) this.lightWindow(img, bottom);
        if (name === 'house_small') this.chimneys.push({ x: cx - unit.w / 2 + CHIMNEY.x, y: bottom - unit.h + CHIMNEY.y });
        if (RICH.motion && name === 'house_small') this.smoke(cx - unit.w / 2 + CHIMNEY.x, bottom - unit.h + CHIMNEY.y, bottom + 1);
      }
      for (let y = p.y; y < p.y + p.h; y++) {
        for (let x = p.x; x < p.x + p.w; x++) {
          if (p.sign) this.signs.set(key(x, y), p.sign);
          if (p.note) this.notes.set(key(x, y), { text: p.note, name: noteName(p.sprite, (ref) => this.b.sprites[ref] !== undefined) });
          const searchable = p.id === undefined ? undefined : searchableOn(this.b, p.id);
          if (searchable) this.searches.set(key(x, y), searchable);
          if (p.lit_by) this.litBy.set(key(x, y), p.lit_by);
          if (p.fire === true && p.id !== undefined) this.fireAt.set(key(x, y), p.id);
          this.tops.set(key(x, y), unit.h);
        }
      }
    }
    return still;
  }

  /** Whether a prop is a building the player uses: a shop's sign stands on its footprint or against its wall. */
  private shopAt(p: { x: number; y: number; w: number; h: number }): boolean {
    return this.b.map.props.some(
      (q) => baseName(q.sprite).startsWith('shop_sign') && q.x >= p.x - 1 && q.x <= p.x + p.w && q.y >= p.y - 1 && q.y <= p.y + p.h,
    );
  }

  /**
   * A building's lit window (STYLE 5), drawn in code over its own sprite and lifted over the hour's shade (as a fire is
   * at night), so it shines through the dark; and its pool on the ground in front of the wall.
   */
  private lightWindow(img: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, bottom: number): void {
    const win = litWindow(this, img.texture.key, img.frame.name);
    if (!win) return;
    const glass = this.add.image(img.x, img.y, win.key).setOrigin(img.originX, img.originY).setScale(img.scaleX, img.scaleY).setDepth(DEPTH.shade + 0.3).setVisible(false);
    const left = img.x - img.displayWidth * img.originX;
    const x = left + (win.box.x + win.box.w / 2) * img.scaleX;
    // on a painted land the night pool lights its ground (windowLights) and the layer shows the glass alone; the light stands at the glass's middle
    const top = img.y - img.displayHeight * img.originY;
    if (app.painted) this.windows.push({ x, y: bottom + 4, head: bottom + 4 - (top + (win.box.y + win.box.h / 2) * img.scaleY) });
    this.light?.add({ kind: 'window', x, y: bottom + 4, glass, ground: !app.painted });
  }

  /**
   * A fire the player feeds by hand: always a sprite, so refreshFires() can swap the cold
   * hearth for the burning one; its flames and glow wait for the kernel's burn.
   */
  private buildFire(id: string, p: { w: number; solid: boolean; sprite: string }, cx: number, bottom: number): void {
    const depth = propDepth(baseName(p.sprite), p.solid, bottom, DEPTH.flat);
    const look = FIRE_LOOKS[p.sprite];
    const foot = bottom + (look?.dy ?? 0);
    const at = look ? propDepth(baseName(p.sprite), p.solid, foot, DEPTH.flat) : depth;
    const spr = kitSprite(this, cx + (look?.dx ?? 0), foot, p.sprite, 0).setOrigin(0.5, 1).setDepth(at);
    this.fires.set(id, this.fireAtTile(spr, p.sprite, at, id));
  }

  /** The kit's burning look, the drawn low flame, the glow and the burn stage over a sprite already on its tile. A fire's light covers its safe ring. */
  private fireAtTile(spr: Phaser.GameObjects.Sprite, unlit: string, depth: number, id: string): Fire {
    const seed = seedOf(id);
    const look = FIRE_LOOKS[unlit];
    const sheltered = look !== undefined;
    const wild = this.fireAnswers && unlit === FIRE_UNLIT_SPRITE ? openFire(seed) : undefined;
    const rise = look?.rise ?? FIRE_RISE;
    const answer = newFireAnswer();
    const plume = this.fireAnswers ? newPageFireSmoke() : undefined;
    let cycle: Cycle | undefined;
    if (RICH.motion && !look) {
      cycle = this.flameCycle(spr, seed, false);
      this.cycles.push(cycle);
    }
    const flame = this.add
      .image(spr.x, spr.y - FIRE_RISE.flame, 'fx-flame')
      .setOrigin(0.5, 1)
      .setDepth(depth + 0.01)
      .setVisible(false);
    // a normal-blend pool above the night's shade: the fire's ring is lit ground, not a halo over the dark
    // three tiles wide: the safe ring, and no bigger
    const ring = ((this.b.params.fire.safe_tiles * 2 + 1) * T) / 48;
    const nightLight = this.add
      .image(spr.x, spr.y - rise.light, 'fx-firelight')
      .setBlendMode(Phaser.BlendModes.NORMAL)
      .setScale(ring)
      .setDepth(DEPTH.shade + 0.5)
      .setAlpha(0);
    let glow: Glow | undefined;
    // the light pools on the ground around the fire, not over the flame: in the light layer, or as a glow in a valley without it. A painted land's night
    // pool lights every fire's ground itself (`fireLights`), and the layer's disc would lie over the flame, which stands at its own row there
    const light = this.light?.add({ kind: 'fire', x: spr.x, y: spr.y - rise.light, on: false, ...(app.painted && { ground: false }) });
    if (RICH.light && !light) {
      glow = this.glow(spr.x, spr.y - rise.light, false, 'fx-firelight', ring * 0.72);
      this.glows.push(glow);
    }
    let sparks: Emitter | undefined;
    let smoke: Emitter | undefined;
    let pop: Emitter | undefined;
    if (RICH.motion) {
      sparks = this.add
        .particles(spr.x, spr.y - rise.sparks, 'fx-spark', {
          speedY: { min: -16, max: -6 },
          speedX: { min: -4, max: 4 },
          lifespan: { min: 450, max: 900 },
          alpha: this.fireAnswers ? fireParticleAlpha(1, () => answer.embers) : { start: 1, end: 0 },
          frequency: 700,
          maxAliveParticles: ambientOf(RICH).fireSparks,
          blendMode: 'ADD',
          emitting: false,
        })
        .setDepth(depth + 0.02);
      if (this.flicker) {
        // embers drift up slowly, wander and fade (CR-110): longer and softer than the old quick sparks
        sparks.setConfig({
          speedY: { min: -11, max: -4 },
          speedX: { min: -5, max: 5 },
          accelerationX: { min: -6, max: 6 },
          lifespan: { min: 1100, max: 2100 },
          alpha: this.fireAnswers ? fireParticleAlpha(0.95, () => answer.embers) : { start: 0.95, end: 0 },
          scale: { start: 1, end: 0.5 },
          tint: [0xffc060, 0xff9040, 0xffe080],
          frequency: emberEvery(this.flicker, 1),
          maxAliveParticles: ambientOf(RICH).fireEmbers,
          blendMode: 'ADD',
          emitting: false,
        });
        // and now and then a spark pops, quick and bright
        pop = this.add
          .particles(spr.x, spr.y - rise.pop, 'fx-spark', {
            speedY: { min: -46, max: -26 },
            speedX: { min: -18, max: 18 },
            gravityY: 40,
            lifespan: { min: 300, max: 560 },
            alpha: { start: 1, end: 0 },
            tint: 0xfff0b0,
            blendMode: 'ADD',
            emitting: false,
          })
          .setDepth(depth + 0.03);
      }
      if (!plume) smoke = this.smokePuffs(spr.x, spr.y - rise.smoke, depth + 0.005, {
        speedY: { min: -9, max: -4 },
        speedX: { min: -3, max: 3 },
        lifespan: { min: 2200, max: 3800 },
        scale: { start: 1, end: 2.5 },
        alpha: { values: [0.7, 0.35, 0] },
        frequency: CLASSIC_FIRE_SMOKE_EVERY,
        maxAliveParticles: ambientOf(RICH).fireSmoke,
      });
    }
    spr.setDepth(depth);
    const amb = ambientOf(RICH);
    const air = fireAir({ id, x: spr.x, y: spr.y, rise, smokes: false, sparks: false, emberEvery: 0, lean: 0, popSeq: 0, popN: 0 }, { fireSmoke: amb.fireSmoke, fireEmbers: this.flicker ? amb.fireEmbers : amb.fireSparks });
    air[0].fireSmoke = plume;
    if (plume) {
      plume.x = spr.x;
      plume.y = spr.y - COLD_FOOT;
      plume.depth = depth + 0.005;
      plume.coolAge = Infinity;
    }
    return {
      spr,
      cycle,
      unlit,
      lit: look?.base ?? (this.has(FIRE_LIT_SPRITE) ? FIRE_LIT_SPRITE : unlit),
      rise,
      own: look && {
        look,
        tongue: kitSprite(this, spr.x, spr.y - look.flame, look.flames[0]!, 0).setOrigin(0.5, 1).setVisible(false),
        clock: this.flicker ? new FlameClock(seed, look.flames.length, this.flicker, FLAME_MS) : undefined,
      },
      flame,
      nightLight,
      glow,
      light,
      stage: 'out',
      smokeOutAt: -Infinity,
      smokeWetAge: 0,
      baseDepth: depth,
      baseX: 0,
      baseY: 0,
      wild,
      sheltered,
      phase: (seed >>> 0) / 0x100000000 * Math.PI * 2,
      tint: undefined,
      sparks,
      smoke,
      pop,
      nextPop: 0,
      popSeq: 0,
      popN: 0,
      emberEvery: 0,
      breath: this.flicker ? new FireFlicker(seed, this.flicker) : undefined,
      rng: seeded(seed ^ 0x5bd1e995),
      air,
      answer,
      answerAt: -Infinity,
      fedAt: -Infinity,
      stageRise: newFireRise(),
    };
  }

  /** A flame's frames (CR-110): on its own clock from its seed when the params carry a fire's flicker, else every FLAME_MS. */
  private flameCycle(spr: Phaser.GameObjects.Sprite, seed: number, active: boolean): Cycle {
    const frames = this.b.sprites[spr.texture.key]?.frames ?? 1;
    const clock = this.flicker ? new FlameClock(seed, Math.max(frames, this.b.sprites[FIRE_LIT_SPRITE]?.frames ?? 1), this.flicker, FLAME_MS) : undefined;
    return { spr, min: FLAME_MS, max: FLAME_MS, next: 0, frame: 0, active, clock };
  }

  /** A living fire's numbers (CR-110), when the content carries them. */
  private get flicker() {
    return this.b.params.fire.flicker;
  }

  /** The pack's loop over a hearth. The burnt ring supplies its own wood. */
  private campfireFlame(f: LoopFlame, on: boolean, stage: FireStage, night: boolean, gone: boolean): void {
    if (on) {
      f.pv ??= this.effects.make('campfire', f.spr.x, f.spr.y, f.baseDepth);
      if (!f.pv) return;
      const wood = this.onItsLogs(f, stage);
      if (wood && !f.fixedLogs) f.logs ??= this.effects.make('campfire', f.spr.x, f.spr.y, f.baseDepth);
      const depth = wood ? (night && !(app.painted && this.pool) ? this.fireNightDepth() + 0.8 : f.baseDepth) : f.spr.depth + 0.01;
      // the flame is turned and scaled about the line the logs begin on, so the wood does not swell or tilt with it (the answer is a transform of this sprite alone)
      // (the lowest band, on the logs, is this sprite; the bands above it are `f.bands`, level pieces of the same frame that a lean moves sideways)
      const nb = CAMPFIRE_CUT.bands - 1;
      const bands = (f.bands ??= []);
      while (bands.length < nb) {
        const band = this.effects.make('campfire', f.spr.x, f.spr.y, f.baseDepth);
        if (!band) break;
        bands.push(band);
      }
      this.dressFlame(f, this.effects.campfireSheet(!wood), RICH.motion ? f.wild?.picture : undefined);
      const live = this.liveOf(f);
      // on a painted land it stands at its own row at every hour, like the painting's pieces: lifted over the night it lay over the house in front of the hearth
      f.pv.setDepth(depth + (f.fixedLogs ? 0.02 : 0)).setVisible(true);
      if (!f.fixedLogs) {
        if (wood && f.logs) {
          this.dressLogs(f.logs, EFFECTS.campfire.texture, live);
          f.logs.setPosition(f.spr.x, f.spr.y - 1).setDepth(f.logsUnder ?? depth + 0.01);
        }
        f.logs?.setVisible(wood);
      }
      f.pvOn = true;
      if (!RICH.motion) {
        f.bendShifts?.fill(0);
        f.wild?.sparks.clear();
        for (const spark of f.wild?.images ?? []) spark?.setVisible(false);
      }
      if (stage !== 'out') {
        this.sizeLoop(f, stage);
        const { alpha, tint } = fireTint(f.stageRise?.shown.loop ?? 1);
        const tints = !f.life && (!wood || f.pv.isTinted);
        for (const sprite of [f.pv, ...bands]) {
          // a live flame cools in its own colours, and its foot on the logs is no more see-through than its body
          sprite.setAlpha(live ? 1 : alpha);
          // a living flame wears its stage's tint within its own colours (colourFlame)
          if (!tints) continue;
          if (tint === undefined) sprite.clearTint();
          else sprite.setTint(tint);
        }
      } else {
        this.placeBands(f);
      }
      if (!RICH.motion) {
        f.pv.setFrame(0);
        if (!f.fixedLogs) f.logs?.setFrame(0);
        for (const band of bands) band.setFrame(0);
      }
      // darkened with a painted night like the land: what the copy over the pool leaves out (flamesOverPool) then takes the ground's light, never the drawn colour lifted again
      const dark = night && !!app.painted?.baseMode && !!this.pool && (wood || f.spr.depth === f.baseDepth);
      f.pv.setLighting(dark);
      if (!f.fixedLogs) f.logs?.setLighting(dark);
      for (const band of bands) band.setLighting(dark);
      f.spr.setVisible(!wood);
    } else if (f.pvOn) {
      f.pv?.setVisible(false);
      if (!f.fixedLogs) f.logs?.setVisible(false);
      for (const band of f.bands ?? []) band.setVisible(false);
      // (the fire the player kindled and then lost has no look to give back)
      if (!gone && !f.fixedLogs) f.spr.setVisible(true);
      f.pvOn = false;
    }
  }

  /** Whether a loop stands on logs of its own: one that is drawn live does to its end, for its wood burns down in its picture; any other shows the burnt ring under its last flames. */
  private onItsLogs(f: LoopFlame, stage: FireStage): boolean {
    return stage === 'full' || stage === 'steady' || (!!f.wild && RICH.motion);
  }

  /** The live picture a fire in the open wears now (flame-outline.ts): its size, its lean, its beat and its colours are the picture's own, so nothing of the sprite answers. */
  private liveOf(f: LoopFlame): LivePicture | undefined {
    const picture = f.wild?.picture;
    return picture && f.pv?.texture.key === picture.key ? picture : undefined;
  }

  /** The flame part in its picture: the sheet's frames in level bands, or the live one whole. */
  private dressFlame(f: LoopFlame, sheet: string, live: LivePicture | undefined): void {
    const [w, h] = live ? [LIVE_FLAME.width, LIVE_FLAME.height] : EFFECTS.campfire.frame;
    const cut = live ? LIVE_FLAME.split : CAMPFIRE_CUT;
    const x = live ? LIVE_FLAME.centre : EFFECTS.campfire.pivot[0];
    const texture = live?.key ?? sheet;
    const dress = (part: Phaser.GameObjects.Sprite, i: number): void => {
      const [from, to] = bandRows(cut, i);
      if (part.texture.key !== texture) part.setTexture(texture, live ? undefined : 0);
      part.setOrigin(x / w, cut.row / h).setCrop(0, from, w, to - from);
    };
    dress(f.pv!, cut.bands - 1);
    if (live) f.pv!.setTintMode(Phaser.TintModes.MULTIPLY).clearTint();
    else f.bands?.forEach(dress);
  }

  /** The logs under it, from the split row down, standing on the same foot. */
  private dressLogs(logs: Phaser.GameObjects.Sprite, sheet: string, live: LivePicture | undefined): void {
    const [w, h] = live ? [LIVE_FLAME.width, LIVE_FLAME.height] : EFFECTS.campfire.frame;
    const cut = live ? LIVE_FLAME.split : CAMPFIRE_CUT;
    const x = live ? LIVE_FLAME.centre : EFFECTS.campfire.pivot[0];
    const texture = live?.key ?? sheet;
    if (logs.texture.key !== texture) logs.setTexture(texture, live ? undefined : 0);
    logs.setOrigin(x / w, cut.foot / h).setCrop(0, cut.row, w, h - cut.row);
  }

  /** The loop's size at rest: a live flame's never changes, for the strength of its wood is in the picture. */
  private loopBase(f: LoopFlame): number {
    return this.effects.scale * campfireFit(f.fit, this.liveOf(f) ? undefined : f.stageRise);
  }

  /** The loop's size on its foot, its flame grown as far as its rise has come, and the bands with it. */
  private sizeLoop(f: LoopFlame, stage: FireStage): void {
    if (!f.pvOn || !f.pv) return;
    const base = this.loopBase(f);
    const line = f.fixedLogs ? HAND_FIRE_FLAME_LIFT : this.onItsLogs(f, stage) ? 1 + (CAMPFIRE_CUT.foot - CAMPFIRE_CUT.row) * base : COLD_FOOT;
    f.pv.setPosition(f.spr.x, f.spr.y - line).setScale(base, this.liveOf(f) ? base : base * loopGrown(f.stageRise));
    if (!f.fixedLogs) f.logs?.setScale(base);
    this.placeBands(f);
  }

  /** The bands above the flame's lowest one stand where it stands, each moved sideways by its own bend shift (zero when the fire is not answering). */
  private placeBands(f: LoopFlame): void {
    const pv = f.pv;
    if (!pv || !f.bands) return;
    const shown = pv.visible && !this.liveOf(f);
    f.bands.forEach((band, i) => {
      band.setVisible(shown);
      if (shown) band.setPosition(pv.x + (f.bendShifts?.[i] ?? 0), pv.y).setScale(pv.scaleX * (f.life?.widths[i] ?? 1), pv.scaleY).setRotation(0).setDepth(pv.depth);
    });
  }

  /**
   * The fire the player kindled (NEXT 21b): one sprite that follows the tile the kernel names, cold until it is
   * lit. It is not a map prop, so nothing builds it at bind time; refreshFires() calls this first.
   */
  private ensureOwnFire(s: GameSession): Fire | undefined {
    const own = shownOf(s).player.own;
    let f = this.fires.get(OWN_FIRE);
    if (own === null) {
      f?.spr.setVisible(false);
      f?.flame.setVisible(false);
      if (f) this.clearKindledLogs(f);
      if (f?.glow) f.glow.lit = false;
      return undefined;
    }
    const at = (f?.handAt === own && f.handSpot) || fireSpot(own.at, T, own.lie);
    if (!f) {
      const spr = kitSprite(this, at.x, at.bottom, FIRE_UNLIT_SPRITE, 0).setOrigin(0.5, 1);
      f = this.fireAtTile(spr, FIRE_UNLIT_SPRITE, at.bottom, OWN_FIRE);
      f.fit = OWN_FIRE_FIT;
      this.fires.set(OWN_FIRE, f);
    }
    // a re-kindled fire moves every part with its tile: the depth it falls back to by day and the smoke's column too
    f.handAt = own;
    f.handSpot = at;
    const dx = at.x - f.spr.x;
    f.baseDepth = at.depth;
    f.spr.setVisible(true).setPosition(at.x, at.bottom).setDepth(at.depth);
    for (const source of f.air) {
      source.x += dx;
      source.y += at.bottom - source.ground;
      source.ground = at.bottom;
    }
    f.flame.setPosition(at.x, at.flameY).setDepth(at.flameDepth);
    f.nightLight.setPosition(at.x, at.lightY);
    f.glow?.img.setPosition(at.x, at.lightY);
    if (f.light) {
      f.light.x = at.x;
      f.light.y = at.lightY;
    }
    f.sparks?.setPosition(at.x, at.sparksY).setDepth(at.sparksDepth);
    f.smoke?.setPosition(at.x, at.smokeY).setDepth(at.smokeDepth);
    f.pop?.setPosition(at.x, at.sparksY - 1);
    return f;
  }

  /**
   * Where a fire's own pieces stand at night: over the night's shade, so the light has a source; on a painted land over the lights' pool too (DEPTH.glow), so a fire's
   * own light falls on its ring and not again on its flame and stones, whose look is already lit (#1204).
   */
  private fireNightDepth(): number {
    return app.painted && this.pool ? DEPTH.glow : DEPTH.shade;
  }

  /**
   * Whether a fire's own sprite (its ring of stones, its wood and its flame) is lit by the night's pool through its normal map, as every standing piece is (#1204 step 4b):
   * on the painted land from the hour its light falls (`fireHour`), once its sheet's map has come: before, from 16:30 to 19:18 the pool lifted it as ground, and its grey stones went white. It then stands under the pool at its own depth and takes the hour's light; the pool turns its stones' inner faces
   * to the flame and shows the flame's own pixels as drawn (pool-casters.ts `glowTexel`). Until the map has come it stands over the pool at its drawn colour by night, and before 19:18 the pool lifts it as ground.
   */
  private fireCasts(spr: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, lit: boolean): boolean {
    const maps = app.painted?.baseMode && this.pool && spr.visible && lit && !this.noKitNormals ? (this.normals ??= new NormalMaps(this.textures, this.b.sprites)).of(spr.texture.key) : undefined;
    // by day a fire is not shaded by the sun: its flame is a light, and it shows as drawn (218 by day had dropped to 171 under the sun, 4b)
    if (!maps?.glow) {
      if (this.firesLit.delete(spr)) {
        spr.setLighting(false);
        this.pool?.invalidateSheetLighting(spr.texture.key);
      }
      return false;
    }
    if (!spr.lighting) {
      spr.setLighting(true);
      this.pool?.invalidateSheetLighting(spr.texture.key);
      this.firesLit.add(spr);
      // it stands under the pool from now: listed at once as a caster, not after the kit's list is next made (the pool would lift it as ground till then)
      this.kitInView = undefined;
    }
    return true;
  }

  /** Whether a fire's light falls on the ground now (light.ts GATES.fire), from just past 16:30: the night's strength passes the 0.15 a fire's other pieces wait for only at 19:18. */
  private fireHour(s: GameSession): boolean {
    return poolAt(minuteOfDay(this.b, s.tick), 'fire', this.stormLamps) > 0;
  }

  /** the fires fireCasts lit, so it takes back only its own lighting */
  private readonly firesLit = new WeakSet<Phaser.GameObjects.GameObject>();

  /** Flames only while the fire burns, and one still being laid does not (`shownOf`); in a burn's last minutes the embers dim and slow. */
  private refreshFires(s: GameSession): void {
    this.ensureOwnFire(s);
    (this.burntPlaces ??= new BurntPlaces(this, this.effects, this.b, DEPTH.flat)).refresh(shownOf(s), s.tick, this.air?.now.rain ?? 0, this.room ? undefined : app.painted);
    const over = this.fireNightDepth();
    // a kit lamp's post takes the hour at night like the painted lamps and a fire's ring: its sheet is a light (`emissive`), so it stood at its drawn colours at midnight and its
    // own lamp lifted it again over its whole shaft (148,84,44 low on the shaft at 22:30 against 103,74,47 at noon; the manager's Q5, 14.12). Lit by the hour, its own light falls
    // off from the glass as on the painted posts and only the glass (the sheet's emissive mask) shows as drawn. By day it shows as drawn, as before, but for a dark storm (storm-light.ts): from its first step, so the pool's prepared frames hold the posts too. `hold=nokitpost`: the measure's before
    const posts = (this.night > 0.15 || this.stormLamps > 0 || this.stormAhead) && !app.painted?.hold.has('nokitpost');
    for (const spr of this.lampPosts) this.fireCasts(spr, posts);
    // the camp's built fire stands over the pool at night as the map's fires do, unless the pool lights it by its map (fireCasts)
    const nightOver = this.night > 0.15 && over !== DEPTH.shade;
    for (const [id, spr] of this.campArt) {
      if (this.b.camps[id]?.slot !== 'fire') continue;
      // a marker of a fire nobody has built is no body and no light: it keeps its row, and by night its copy shows it (flamesOverPool)
      const built = this.campLit.has(id);
      // built by night, its marker was hidden under the copy: shown first, or the pool would not take it as a body until the next refresh
      if (built) spr.setVisible(true);
      // in a painted ring the kit's fire is not drawn (refresh): its stones are the land's and its flame is the loop, which is never a body of the pool (each frame would draw it again, #1307)
      const ring = this.ringFires.get(id);
      const casts = this.fireCasts(spr, built && !ring && this.fireHour(s));
      const rise = this.campRises.get(id);
      if (rise) {
        this.riseTo(id, rise, built ? 1 : 0, s);
        this.showCampRise(id, rise);
      }
      if (ring) this.campfireFlame(ring, built, 'full', this.night > 0.15, false);
      spr.setDepth(built && nightOver && !casts ? over + 0.8 : spr.y);
    }
    for (const [id, f] of this.fires) {
      const stage = fireStage(this.b, shownOf(s), id, s.tick);
      const loop = !f.own && this.effects.has('campfire');
      const paintedLoop = !!app.painted && loop;
      const kindledHere = id === OWN_FIRE;
      const gone = id === OWN_FIRE && !ownFireTakesWood(this.b, shownOf(s), s.tick);
      f.fixedLogs = kindledHere && loop;
      this.riseTo(f, f.stageRise, fireWood(this.b, shownOf(s), id, s.tick), s, paintedLoop);
      const { loop: high, fit } = f.stageRise.shown;
      const l = fireTint(high);
      const full = stage === 'full' || stage === 'steady';
      // by day the kit's own flame shows while the wood is full; at night the shade would hide it, so the drawn tongue
      // carries the flame over the dark at every stage
      const night = this.night > 0.15;
      const pvOn = full ? loop : (paintedLoop || (loop && !!f.wild)) && (stage !== 'out' || (!!f.pvOn && f.stageRise.rising));
      const lastWood = stage === 'low' || stage === 'embers';
      const drawn = !f.own && !pvOn && (lastWood || (night && full));
      const look = full ? f.lit : f.unlit;
      if (f.spr.texture.key !== look) {
        retex(f.spr, look, 0);
        if (f.cycle) f.cycle.frame = 0;
      }
      if (f.cycle) f.cycle.active = full;
      // the full fire is the kit's campfire, a little smaller when it settles; the last wood is a drawn tongue
      setRel(f.spr.setAlpha(1), full ? fit : 1);
      // at night the fire itself, its flame and its sparks are lifted over the shade, so the light has a source
      f.flame.setVisible(drawn);
      const paintedFallback = !!app.painted && drawn && lastWood;
      if (paintedFallback) keptInPainted.add(f.flame);
      else keptInPainted.delete(f.flame);
      if (!paintedFallback && app.painted && f.flame.rotation !== 0) f.flame.setRotation(0);
      f.flame.setAlpha(l.alpha);
      f.baseX = FIRE_SHARE * (night ? 1 + 0.2 * Math.max(0, (high - 0.62) / 0.38) : 1);
      // (a basket that is out takes the hour like any piece; the ring's cold look is drawn over the shade)
      if (paintedLoop && !full && !f.spr.visible) f.spr.setVisible(true);
      f.spr.setDepth(!this.fireCasts(f.spr, this.fireHour(s)) && night && !(f.own && stage === 'out') ? over + 0.8 : f.baseDepth);
      if (f.own) {
        const t = f.own.tongue.setVisible(stage !== 'out').setAlpha(l.alpha).setDepth(night ? over + 1 : f.baseDepth + 0.01);
        if (l.tint === undefined) t.clearTint();
        else t.setTint(l.tint);
      }
      this.campfireFlame(f, pvOn && !gone, stage, night, gone);
      if (f.fixedLogs && !gone) this.showKindledLogs(f, stage, night);
      if (gone) this.clearKindledLogs(f);
      if (gone || (kindledHere && (loop || !full))) f.spr.setVisible(false);
      f.flame.setDepth(night && !paintedFallback ? over + 1 : f.baseDepth + 0.01);
      f.sparks?.setDepth(night ? over + 0.9 : f.baseDepth + 0.02);
      // the last wood cools the tongue; a change from one tint to another (low to embers) is a tint too
      if (f.tint !== l.tint) {
        f.tint = l.tint;
        if (l.tint === undefined) f.flame.clearTint();
        else f.flame.setTint(l.tint);
      }
      if (f.glow) f.glow.lit = stage !== 'out' || pvOn;
      if (f.light) f.light.on = stage !== 'out' || pvOn;
      this.showFireRise(f, stage);
      const throws = stage !== 'out' && high > FIRE_ANSWER_LOOK.coolFrom[0];
      if (f.sparks) {
        f.sparks.emitting = !f.wild && throws;
        const share = emberShare(high);
        f.emberEvery = this.flicker ? emberEvery(this.flicker, share) : 550 / share;
        f.sparks.frequency = f.emberEvery;
      }
      f.pop?.setDepth(night ? over + 0.95 : f.baseDepth + 0.03);
      if (f.smoke) {
        f.smoke.emitting = RICH.motion && throws;
        f.smoke.setDepth(night ? over + 0.7 : f.baseDepth + 0.005);
      }
      if (!RICH.motion) f.smokeDraw?.setVisible(false);
      if (stage === 'out') {
        if (f.wild) {
          f.wild.sparks.clear();
          for (const img of f.wild.images) img.setVisible(false);
        }
        const outAt = fireOf(shownOf(s), id)?.until ?? -Infinity;
        if (outAt !== f.smokeOutAt) {
          f.smokeOutAt = outAt;
          f.smokeWetAge = 0;
          if (f.stage === 'out') f.answerAt = -Infinity;
        }
        if (f.stage !== 'out') {
          const age = this.fireAnswers && RICH.motion ? s.tick - outAt : Infinity;
          fireAnswer(f.answer, 0, 0, 0, 0, 0, age);
          f.fedAt = -Infinity;
        }
      } else if (f.fedAt !== -Infinity) {
        const burn = fireOf(shownOf(s), id);
        // A kindle can replace a fed fire before the busy action delivers its event.
        if (burn && burn.until - burn.lit === logMsOf(this.b, shownOf(s), id)) f.answerAt = f.fedAt = -Infinity;
      }
      if (stage !== 'out') {
        f.smokeOutAt = -Infinity;
        // a fire lit again while the wisps still rose takes its flame and light at once, as one lit later does: they do not climb from nothing under its own rise
        if (f.stage === 'out') f.answerAt = -Infinity;
      }
      f.stage = stage;
    }
    this.firesShown = true;
    // beside a fire burning at night: in its light, cut out of the haze and the frame like the player, and warm
    // a person the night pool lights as a body (townCasters) takes the fire's warmth from it and no tint of their own, as she does on a painted land (review of #1311)
    let pooled: Set<object> | undefined;
    for (const n of this.fireSide) {
      const lit = this.night > 0 && n.img.visible && n.img.x === n.cut.x && n.img.y === n.cut.y && fireBurns(shownOf(s), n.fire, s.tick);
      if (n.cut.visible === lit) continue;
      n.cut.setVisible(lit);
      if (lit && !(pooled ??= new Set<object>(this.townCasters())).has(n.img)) n.img.setTint(FIRE_SIDE_TINT);
      else n.img.clearTint();
    }
  }

  private clearKindledLogs(f: Fire): void {
    if (!f.handWood) return;
    for (const image of f.handWood.images) image.destroy();
    f.handWood = undefined;
  }

  private showKindledLogs(f: Fire, stage: FireStage, night: boolean): void {
    const own = f.handAt;
    if (!own) return;
    // a live picture's wood is charred whole by the time its last glow is gone, so the black logs take its place unseen
    const cold = stage === 'out' && !(f.stageRise.rising && this.liveOf(f));
    const key = `${own.at.join(',')}:${logLiesKey(own.lie)}:${cold}`;
    if (f.handWood?.key !== key) {
      this.clearKindledLogs(f);
      const images = drawFireLies(
        (n, x, y, depth, _ring, turn) => this.effects.laidLogs(n, x, y, depth, campfireFit(OWN_FIRE_FIT), turn, cold),
        own.at, own.lie ?? DEFAULT_LOG_LIES, f.baseDepth + 0.01,
      );
      f.handWood = { key, images };
    }
    const lit = night && !!app.painted?.baseMode && !!this.pool;
    if (f.handWood.night === lit) return;
    f.handWood.night = lit;
    for (const image of f.handWood.images) image.setLighting(lit);
  }

  /** Follows the wood a fire has left, in logs; at once on load or with motion off. */
  private riseTo(key: Fire | string, rise: FireRise, wood: number, s: GameSession, paintedLoop = false): void {
    setFireWood(rise, wood, s.tick, !this.firesShown || (!this.fireAnswers && !paintedLoop) || !RICH.motion);
    if (rise.rising) this.risingFires.add(key);
    else this.risingFires.delete(key);
  }

  /** What of a fire follows its rise (fire-rise.ts). */
  private showFireRise(f: Fire, stage: FireStage): void {
    const { nightLight, glow, size, fit, tall } = f.stageRise.shown;
    // with the light layer on, the fire's pool lights its ring; the old soft disc would light it twice
    f.nightLight.setAlpha(f.light ? 0 : nightLight * this.night);
    if (f.glow) f.glow.strength = glow;
    if (f.light) f.light.strength = glow / FIRE_FULL.glow;
    f.baseY = FIRE_SHARE * (this.night > 0.15 ? tall : size);
    f.flame.setScale(f.baseX, f.baseY);
    if (f.own) setRel(f.own.tongue, size);
    // the kit's own burning look, where the loop does not stand in for it
    if (!f.pvOn && (stage === 'full' || stage === 'steady')) setRel(f.spr, fit);
  }

  /** The camp's built fire: its glow and the light its shadows are cast by; the painted pool reads the rise itself (fireLights). */
  private showCampRise(id: string, rise: FireRise): void {
    const share = rise.shown.glow / FIRE_FULL.glow;
    const glow = this.campGlows.get(id);
    if (glow) glow.strength = share;
    const light = this.campLights.get(id);
    if (light) light.strength = share;
    const ring = this.ringFires.get(id);
    if (ring) this.sizeLoop(ring, 'full');
  }

  private riseFires(tick: number): void {
    for (const key of this.risingFires) {
      const rise = typeof key === 'string' ? this.campRises.get(key)! : key.stageRise;
      const previousHeight = rise.shown.loop;
      if (stepFireRise(rise, tick)) {
        if (typeof key === 'string') this.showCampRise(key, rise);
        else {
          this.showFireRise(key, key.stage);
          if (key.stage !== 'out') this.sizeLoop(key, key.stage);
          else if (key.pv && rise.rising) {
            // Keep the last weather answer as the flame shrinks.
            const share = previousHeight > 0 ? rise.shown.loop / previousHeight : 0;
            const live = this.liveOf(key);
            if (live) {
              const { air } = key.wild!;
              air.strength *= share;
              air.burnt = rise.shown.burnt;
              live.outline.step(tick, key.wild!.air, live.wood, key.life!.frame, live.upload);
            } else {
              key.pv.setScale(key.pv.scaleX * share, key.pv.scaleY * share);
              if (key.bendShifts) for (let i = 0; i < key.bendShifts.length; i++) key.bendShifts[i]! *= share;
              this.placeBands(key);
            }
          } else {
            this.campfireFlame(key, false, 'out', false, false);
            if (key.fixedLogs && key.handWood) this.showKindledLogs(key, 'out', this.night > 0.15);
            if (key.glow) key.glow.lit = false;
            if (key.light) key.light.on = false;
          }
        }
      }
      if (!rise.rising) this.risingFires.delete(key);
    }
  }

  /** A fire's breath now (CR-110), for a test: the factors its light and crackle take, whatever the motion setting. */
  fireBreath(id: string): { gain: number; radius: number } | undefined {
    const f = this.fires.get(id);
    if (!f?.breath || f.stage === 'out') return undefined;
    const b = f.breath.at(this.time.now);
    return { gain: b.gain, radius: b.radius };
  }

  /** How a fire is drawn now, for a test and for the walk-out proof: its sprite, its burn, its wood stage and its strength. */
  fireLook(id: string): { sprite: string; burning: boolean; alpha: number; scale: number; stage: FireStage } | undefined {
    const f = this.fires.get(id);
    if (!f) return undefined;
    const drawn = f.flame.visible;
    const own = f.own?.tongue.visible ? f.own.tongue : undefined;
    return {
      sprite: f.spr.texture.key,
      burning: f.stage !== 'out',
      alpha: own ? own.alpha : drawn ? f.flame.alpha : f.spr.alpha,
      scale: own ? own.scaleY / baseOf(own) : drawn ? f.baseY / FIRE_SHARE : f.spr.scaleX / baseOf(f.spr),
      stage: f.stage,
    };
  }

  /** How a restore's art is drawn now, for a test: whether each piece shows and the texture it wears. On a painted page the before-art is hidden (the painting is the before). */
  restoreLook(id: string): { visible: boolean; ref: string }[] | undefined {
    return this.restoreArt.get(id)?.map((img) => ({ visible: img.visible, ref: img.texture.key }));
  }

  /** The pack's camp fire over a fire's hearth now, for a test: whether it is up, the frame it shows, and whether the kit's own look is hidden under it. */
  campfireLook(id: string): { up: boolean; frame: number; kitHidden: boolean; laidLogs: number } | undefined {
    const f = this.fires.get(id);
    if (!f) return undefined;
    return { up: !!f.pvOn && !!f.pv?.visible, frame: this.liveOf(f)?.outline.revision ?? (f.pv ? Number(f.pv.frame.name) : -1), kitHidden: !f.spr.visible, laidLogs: f.handWood?.images.length ?? 0 };
  }

  /** Whether a rectangle of tiles is on the screen now. */
  sees(r: { x: number; y: number; w: number; h: number }): boolean {
    const v = this.cameras.main.worldView;
    return r.x * T < v.right && (r.x + r.w) * T > v.x && r.y * T < v.bottom && (r.y + r.h) * T > v.y;
  }

  /**
   * A thing at the centre-bottom of its footprint: a plain image, or, with motion on
   * and frames in the kit, a sprite stepping through them - flames every 120 ms,
   * a lantern flickering, everything else swaying on its own slow beat.
   */
  private standing(ref: string, cx: number, bottom: number, seed: number): Standing {
    const frames = this.b.sprites[ref]?.frames ?? 1;
    if (!RICH.motion || frames < 2) return kitImage(this, cx, bottom, ref).setOrigin(0.5, 1);
    const spr = kitSprite(this, cx, bottom, ref, 0).setOrigin(0.5, 1);
    const name = baseName(ref);
    // a lamp's glass flickers; a fire has its own cycle
    if (lampsOf(ref).length > 0) this.cycles.push({ spr, min: 150, max: 250, next: 0, frame: 0, active: true });
    else if (name.startsWith('campfire')) this.cycles.push(this.flameCycle(spr, seed, true));
    else this.cycles.push(this.sway(spr, seed));
    return spr;
  }

  /** A slow 0/1 beat of 700-1100 ms, its phase and period set by where the thing stands. */
  private sway(spr: Phaser.GameObjects.Sprite, seed: number): Cycle {
    const period = 700 + (seed % 401);
    return { spr, min: period, max: period, next: this.time.now + (seed % period), frame: 0, active: true };
  }

  /** The loose stones, made the first time something asks for them; they always cast through the scene's shadow layer (none on Low). */
  private stoneLayer(): StoneLayer {
    return (this.stones ??= new StoneLayer(this, this.b, DEPTH.dig, this.cast));
  }

  /**
   * Registers every thing the scene drew as a caster of the decided shadow (STYLE 4), from its
   * own alpha, so a kind of thing added later casts without a second list. The ground, the flat
   * props, the digs and the overlays are not casters; a thing that lies in the ground is in
   * `noCast`.
   */
  private buildCasters(): void {
    // a density-4 prop casts at the size it is drawn: the layer reads each texture's density
    this.cast = new CastLayer(this, sunTableOf(this.b.params.light?.sun), app.painted ? 4 : 1, (key) => app.painted?.castDensity(key) ?? drawnDensity(key));
    this.cast.smallContact = new URLSearchParams(window.location.search).get('birdcontact') === '1';
    // nothing that changes every frame is painted into a layer (cast-layer.ts): a thing that walks casts
    // through its own image, a thing on a beat (a sway, a flame, a blink) from its first frame
    const walks = new Set<Phaser.GameObjects.GameObject>([...this.hazards.map((h) => h.spr), ...(this.walker ? [this.walker.img] : [])]);
    // (the town's people are on one, whoever they are: one who idles from a sheet shows another frame eight times a second)
    const beats = new Set<Phaser.GameObjects.GameObject>([...this.cycles.map((c) => c.spr), ...this.blinks.map((b) => b.spr), ...this.people]);
    for (const obj of this.children.list) {
      if (!(obj instanceof Phaser.GameObjects.Image) && !(obj instanceof Phaser.GameObjects.Sprite)) continue;
      if (obj === this.player || obj === this.cutout) continue;
      if (obj instanceof Phaser.GameObjects.RenderTexture) continue;
      // what stands in for someone who is at home is hidden until they go in, and casts from then on
      if ((!obj.visible && !this.homes.some((h) => h.left === obj)) || this.noCast.has(obj)) continue;
      const key = obj.texture.key;
      if (!key || key.startsWith('fx-') || key.startsWith('senses-') || key.startsWith('cast-') || key.startsWith('cast:')) continue;
      if (key === '__DEFAULT' || key === '__WHITE' || key.startsWith('ground-')) continue;
      const family = familyOf(this.b, key);
      if (!castsShadow(family)) continue;
      const depth = obj.depth;
      if (depth < DEPTH.flat || depth > 1000) continue;
      // a dig spot and a puff lie at 3 and 3.5; the props and the people stand at their own feet
      if (depth > DEPTH.flat && depth <= DEPTH.puff) continue;
      // the people carry STYLE 4's body light where the player does: in the pixel world, not on a painted land
      // a fallen log lies along the ground and a mossy rock sits sunk in it (cast.ts KIT_RESTS): their shadows hug them (L15, L16)
      const caster = this.cast.add(obj, depth === DEPTH.flat ? 'under' : 'standing', walks.has(obj) ? 'moving' : beats.has(obj) ? 'rest' : 'drawn', wearsBodyLight(key.includes(':chars/'), !!app.painted), kitRest(family));
      const restAt = this.signBoards.restAt.get(obj);
      if (restAt) caster.restAt = restAt;
      if (walks.has(obj)) this.wolfCast.set(obj, caster);
    }
    // the trial's tools (lain.ts): what lies on the ground as an object casts by the hour's light
    for (const img of this.digs.values()) {
      const rest = img.getData('lain') as Rest | undefined;
      if (rest) this.cast.add(img, 'standing', 'drawn', wearsBodyLight(false, !!app.painted), rest);
    }
    const her = this.cast.add(this.player, 'standing', 'moving', wearsBodyLight(true, !!app.painted));
    // on a painted land, by night, every standing light whose pool reaches her casts her shadow away from it (her-shadow.ts); the one she holds casts none
    if (app.painted) {
      // while the pool lays them in its own light (ruling A of 12.12, painted-pool.ts layHer) the cast layer lays none of its own
      her.suns = (x, y) => (this.pool && !this.pool.herShadow ? herSuns(x, y, this.pool.lastLights.map((l) => ({ ...l, wood: undefined })), this.night) : []);
      this.cast.nightTint = (add) => app.painted!.shadowTintOf(add);
      // every other standing thing the night pool lays in the light's own box casts nothing in the plane by night (contact step 3, #1204)
      this.cast.pooled = (img) => this.pool?.laid.has(img) === true;
      // `hold=nopooledalpha` is a measure's lever: the plane's alpha from the shadows it still draws alone, as before the woods' pool (#1342)
      this.cast.pooledAlpha = !app.painted.hold.has('nopooledalpha');
    }
    // by night a body in a light's pool casts from that light, and nothing casts outside every pool (STYLE 4)
    const light = this.light;
    const alpha = (this.b.params.light?.sun?.alpha ?? 30) / 100;
    if (light) this.cast.night = (x, y) => (this.session ? light.nightSun(x, y, minuteOfDay(this.b, this.session.tick), alpha) : undefined);
  }

  private glow(x: number, y: number, lit: boolean, key = 'fx-glow', scale = 1): Glow {
    const img = this.add
      .image(x, y, key)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(DEPTH.glow)
      .setScale(scale)
      .setAlpha(0);
    return { img, phase: Math.random() * Math.PI * 2, lit };
  }

  /** The legacy 'fx-smoke' puff, used by chimneys and the fire-answer comparison. */
  private smokePuffs(x: number, y: number, depth: number, config: Omit<Phaser.Types.GameObjects.Particles.ParticleEmitterConfig, 'emitting'>): Emitter {
    return this.add.particles(x, y, 'fx-smoke', { ...config, emitting: false }).setDepth(depth);
  }

  /** A thin thread of smoke rising from (x, y), only while that chimney is on screen. */
  private smoke(x: number, y: number, depth: number): void {
    const rect = new Phaser.Geom.Rectangle(x - 16, y - 40, 48, 56);
    const emitter = this.smokePuffs(x, y, depth, {
      speedY: { min: -7, max: -3 },
      speedX: { min: 1, max: 3 },
      lifespan: { min: 2500, max: 4000 },
      alpha: { values: [0.7, 0.45, 0] },
      frequency: 420,
      maxAliveParticles: ambientOf(RICH).chimney,
    });
    this.locals.push({ emitter, rect });
  }

  private buildNodes(): void {
    this.haloPlants = new HaloPlants();
    this.kitOakFeet.clear();
    // a new one with the scene: a plant met again simply stands as the hour has it
    this.blooms = new Blooms((ms, run) => this.time.delayedCall(ms, run));
    for (const [id, inst] of Object.entries(this.b.instances)) {
      const cx = inst.x * T + T / 2;
      const bottom = (inst.y + 1) * T;
      if (inst.kind === 'resource') {
        const r = this.b.resources[inst.source];
        if (!r) continue;
        const standing = drawingAt(this.b, id)!;
        const foot = r.painted ? app.painted?.treeFoot(inst.x, inst.y) : undefined;
        if (foot) {
          this.paintedNodes.set(id, { tile: [inst.x, inst.y], foot });
          this.nodeAt.set(key(inst.x, inst.y), id);
          continue;
        }
        // the flip stays through its stages: a stump and a sapling stand the way the tree stood
        const x = r.growth ? app.painted?.kitOakCenter(this.textures, cx, bottom) ?? cx : cx;
        if (x !== cx) this.kitOakFeet.set(id, [x, bottom]);
        const spr = kitSprite(this, x, bottom, standing).setOrigin(0.5, 1).setDepth(bottom).setFlipX(mirroredAt(baseName(r.sprite), inst.x, inst.y - firstRow(this.b.map)));
        this.nodes.set(id, spr);
        if (r.growth) this.fellTrees.add(spr);
        const animated = [standing, emptyOf(r, standing)].some((ref) => ref && (this.b.sprites[ref]?.frames ?? 1) > 1);
        if (RICH.motion && animated) this.cycles.push(this.sway(spr, hash(inst.x, inst.y - firstRow(this.b.map))));
      } else {
        const t = this.b.treasures[inst.source];
        // a find picked up by hand lies half-buried, and the senses lead to it
        const look = t && !t.tool
          ? new SensesFind(this, cx, bottom, this.b.items[t.finds[0]!.item]?.sprite ?? DIG_SPOT_SPRITE, DEPTH.dig, () => this.player, RICH.motion, startsTool(this.b, t)).find
          : kitImage(this, cx, bottom, DIG_SPOT_SPRITE).setOrigin(0.5, 1).setDepth(DEPTH.dig);
        this.digs.set(id, look.setAlpha(0));
      }
      this.nodeAt.set(key(inst.x, inst.y), id);
    }
    // a node a reaction makes appear stands hidden on its own tile until the condition holds
    const pictures = appearPictures(appearSlots(this.b).values(), (ref) => this.b.sprites[ref] !== undefined);
    for (const slot of appearSlots(this.b).values()) {
      const picture = pictures.get(slot.id) ?? slot.def.sprite;
      const bottom = (slot.y + 1) * T;
      const spr = kitSprite(this, slot.x * T + T / 2, bottom, picture).setOrigin(0.5, 1).setDepth(bottom).setFlipX(mirroredAt(baseName(picture), slot.x, slot.y - firstRow(this.b.map))).setAlpha(0);
      layOnGround(spr);
      this.nodes.set(slot.id, spr);
      this.appearing.add(slot.id);
      this.nodeAt.set(key(slot.x, slot.y), slot.id);
    }
  }

  private get townspeople(): Townspeople {
    return this.town ??= new Townspeople(WorldScene.townWorld(this));
  }

  // Read the current scene values both on restart and in rigs that supply a scene prototype.
  private static townWorld(world: WorldScene): TownspeopleWorld {
    return {
      scene: world,
      get b() { return world.b; },
      get session() { return world.session; },
      get player() { return world.player; },
      get time() { return world.time; },
      get cameras() { return world.cameras; },
      get room() { return world.room; },
      get entering() { return world.entering; },
      get clockMs() { return world.clockMs; },
      get cast() { return world.cast; },
      get people() { return world.people; },
      get fireSide() { return world.fireSide; },
      get blinks() { return world.blinks; },
      get breathers() { return world.breathers; },
      get npcAt() { return world.npcAt; },
      get tops() { return world.tops; },
      key,
      has: (ref) => world.has(ref),
      heardAt: (x, y, owner) => world.heardAt(x, y, owner),
      sheetsOf: (spec, prefix) => world.sheetsOf(spec, prefix),
    };
  }

  private get walker(): Townspeople['walker'] { return this.townspeople.walker; }
  private get alive(): Townspeople['alive'] { return this.townspeople.alive; }
  private set alive(value: Townspeople['alive']) { this.townspeople.alive = value; }
  private get homes(): Townspeople['homes'] { return this.townspeople.homes; }
  private set homes(value: Townspeople['homes']) { this.townspeople.homes = value; }
  private set homesMinute(value: Townspeople['homesMinute']) { this.townspeople.homesMinute = value; }
  private set homesTick(value: Townspeople['homesTick']) { this.townspeople.homesTick = value; }
  private get homeDoor(): Townspeople['homeDoor'] { return this.townspeople.homeDoor; }
  private set homeDoor(value: Townspeople['homeDoor']) { this.townspeople.homeDoor = value; }
  private get spokenAt(): Townspeople['spokenAt'] { return this.townspeople.spokenAt; }
  private set spokenAt(value: Townspeople['spokenAt']) { this.townspeople.spokenAt = value; }
  private get talkingTo(): Townspeople['talkingTo'] { return this.townspeople.talkingTo; }
  private set talkingTo(value: Townspeople['talkingTo']) { this.townspeople.talkingTo = value; }
  private get doors(): Townspeople['doors'] { return this.townspeople.doors; }
  private set doors(value: Townspeople['doors']) { this.townspeople.doors = value; }

  sheetsOf(spec: PersonSpec, prefix: string): Sheets {
    return this.townspeople.sheetsOf(spec, prefix);
  }

  private livePeople(time: number): void {
    this.townspeople.livePeople(time);
  }

  private tendHomes(delta: number): void {
    this.townspeople.tendHomes(delta);
  }

  lightHomes(atOnce = true): void {
    this.townspeople.lightHomes(atOnce);
  }

  private castAs(img: Standing, mode: 'moving' | 'rest'): void {
    this.townspeople.castAs(img, mode);
  }

  private placeHome(h: Homebody, inside: boolean): void {
    this.townspeople.placeHome(h, inside);
  }

  settleHome(npcId: string): boolean {
    return this.townspeople.settleHome(npcId);
  }

  /** A restore's sprite on one row of its slot: a slot two rows tall or more takes `_north` on its first row and `_south` on its last when the kit has them (the old bridge, rails on the outer sides only; `_n` would be a normal map's name). */
  private restoreRef(ref: string, side: string): string {
    const part = side === '' ? ref : `${ref}_${side}`;
    return part !== ref && this.has(part) ? part : ref;
  }

  private buildRestores(): void {
    for (const [id, r] of Object.entries(this.b.restores)) {
      const slot = findSlot(this.b.map, r.place.slot);
      const unit = unitOf(r.before);
      if (!slot || !unit) continue;
      const art: Phaser.GameObjects.Image[] = [];
      if (unit.w === T && unit.h === T) {
        for (let y = slot.y; y < slot.y + slot.h; y++) {
          for (let x = slot.x; x < slot.x + slot.w; x++) {
            const side = slot.h > 1 ? (y === slot.y ? 'north' : y === slot.y + slot.h - 1 ? 'south' : '') : '';
            art.push(kitImage(this, x * T, y * T, this.restoreRef(r.before, side)).setOrigin(0).setDepth(DEPTH.restore).setData('side', side));
          }
        }
      } else {
        const bottom = (slot.y + slot.h) * T;
        art.push(kitImage(this, (slot.x + slot.w / 2) * T, bottom, r.before).setOrigin(0.5, 1).setDepth(bottom));
      }
      // where the painting covers the slot it stands for the place, before and after: no pixel tile of the restore is drawn over it (restore-art.ts)
      const covered = slotCovered(slot, app.painted ? (x, y) => app.painted!.coversTile(x, y) : undefined);
      for (const img of art) img.setVisible(restoreArtShown(covered)).setData('covered', covered);
      this.restoreArt.set(id, art);
    }
  }

  private buildCamp(): void {
    for (const [id, c] of Object.entries(this.b.camps)) {
      const t = campTile(this.b, c.slot);
      if (!t) continue;
      // a land that paints its fire ring has the fire stand on the ring, a few art px off the tile (painted-rests.ts)
      const spot = (c.slot === 'fire' ? app.painted?.hearthFoot() : undefined) ?? [t[0] * T + T / 2, (t[1] + 1) * T];
      const row = spot[1];
      // a land that paints the ring whole keeps it: logs and flame stand in its hole, and the light, the smoke and the sparks with them, all on the ring's row
      const ring = this.layRingFire(id, c.slot, row);
      const [cx, bottom] = ring ? [ring.spr.x, ring.spr.y] : spot;
      const spr = kitSprite(this, cx, bottom, c.sprite).setOrigin(0.5, 1).setDepth(row).setAlpha(0);
      this.campArt.set(id, spr);
      if (c.slot === 'fire') prepareFlameSheet(spr.texture);
      // flames step through their frames only while the fire is built; refresh() sets that
      if (RICH.motion && (this.b.sprites[c.sprite]?.frames ?? 1) > 1) {
        const cycle = this.flameCycle(spr, seedOf(id), false);
        this.cycles.push(cycle);
        this.campCycles.set(id, cycle);
      }
      if (c.slot !== 'fire') continue;
      const rise = newFireRise();
      this.campRises.set(id, rise);
      if (ring) ring.stageRise = rise;
      if (RICH.motion) {
        const embers = this.add
          .particles(cx, bottom - 10 * FIRE_SHARE, 'fx-spark', {
            speedY: { min: -14, max: -5 },
            speedX: { min: -4, max: 4 },
            lifespan: { min: 400, max: 800 },
            alpha: { start: 1, end: 0 },
            frequency: 110,
            maxAliveParticles: ambientOf(RICH).campEmbers,
            blendMode: 'ADD',
            emitting: false,
          })
          .setDepth(DEPTH.glow);
        this.embers.set(id, embers);
        const sources = campAir(id, cx, bottom, ambientOf(RICH));
        for (const a of sources) a.ground = row;
        if (this.fireAnswers) {
          const plume = sources[0].fireSmoke = newPageFireSmoke(true);
          plume.x = cx;
          plume.y = bottom - COLD_FOOT;
          plume.depth = row + 0.005;
        }
        this.campFireAir.set(id, { sources, answer: newFireAnswer(), answerAt: -Infinity });
      }
      if (RICH.light) {
        const glow = this.glow(cx, bottom - 8 * FIRE_SHARE, false);
        this.glows.push(glow);
        this.campGlows.set(id, glow);
      }
      const light = app.painted ? this.light?.add({ kind: 'fire', x: cx, y: bottom - FIRE_RISE.light, on: false, ground: false }) : undefined;
      if (light) this.campLights.set(id, light);
    }
  }

  /** The camp fire's place in a ring the land paints whole: a picture nobody sees, for its foot and its size. The ring stands empty until the fire is built. Undefined on any other land, or without the loop's sheet: the kit's fire stands there. */
  private layRingFire(id: string, slot: string, row: number): LoopFlame | undefined {
    const at = slot === 'fire' ? app.painted?.ringFire() : undefined;
    const spr = at && this.effects.make('campfire', at.x, at.y, row);
    if (!spr) return undefined;
    // `campfireFlame` stands the loop one unit over a fire's foot
    const ring: LoopFlame = { wild: this.fireAnswers ? openFire(seedOf(id)) : undefined, spr: spr.setAlpha(0), baseDepth: row, phase: (seedOf(id) % 1000) / 1000, fit: 1, logsUnder: at.under };
    spr.setPosition(at.x, at.y + 1).setOrigin(spr.originX, spr.originY + 1 / spr.displayHeight);
    this.ringFires.set(id, ring);
    return ring;
  }

  /**
   * A name over each building (building-names.ts), shown while she is near it (public #1517). No sign stands at a building;
   * the one sign the map carries is the town's, and it has no label of its own.
   */
  private buildSigns(): void {
    this.named = namedBuildings(this.b);
    for (const bd of this.named) this.signSpots.push({ slot: bd.slot, x: bd.x + bd.w / 2, y: bd.y, label: this.nameEl(bd.name) });
    for (const spot of this.signSpots) this.labelLayer.add(spot.label, spot.x * T, spot.y * T - 2);
  }

  /** The label over a building: its name, in the signature label's own look and fade. */
  private nameEl(name: string): HTMLElement {
    const el = document.createElement('div');
    el.className = 'signature sig-ink';
    el.textContent = name;
    return el;
  }

  /**
   * Mist over the whole valley, dust in the light, fireflies after dark. With
   * motion on, every emitter works only inside the camera's view (refreshZones
   * keeps the zones there) and butterflies, falling leaves and birds join in.
   */
  private buildAtmosphere(): void {
    this.worldAir.buildAir(() => this.readAirOverrides());
    this.worldAir.buildMist();
    // every tier keeps the emitters to the camera's view; the counts are the preset's (ambient.ts), a still valley's two included
    const amb = ambientOf(RICH);
    const area = this.viewRect;
    this.motes = app.painted ? undefined : this.add
      .particles(0, 0, 'fx-mote', {
        emitZone: { type: 'random', source: area, quantity: 1 },
        lifespan: { min: 4000, max: 7000 },
        speedX: { min: -3, max: 3 },
        speedY: { min: -6, max: -2 },
        alpha: { values: [0, 0.65, 0] },
        frequency: amb.motes.every,
        maxAliveParticles: amb.motes.cap,
      })
      .setDepth(DEPTH.motes);
    this.flies = this.add
      .particles(0, 0, 'fx-fly', {
        emitZone: { type: 'random', source: area, quantity: 1 },
        lifespan: { min: 3000, max: 5000 },
        speedX: { min: -5, max: 5 },
        speedY: { min: -5, max: 5 },
        alpha: { values: [0, 1, 0.2, 1, 0] },
        frequency: amb.flies.every,
        blendMode: 'ADD',
        emitting: false,
        maxAliveParticles: amb.flies.cap,
      })
      .setDepth(DEPTH.glow);
    this.buildRain();
    if (!RICH.motion || !this.meadowZone || !this.groveZone) return;
    this.butterflies = this.add
      .particles(0, 0, 'fx-butterfly', {
        emitZone: { type: 'random', source: this.meadowZone, quantity: 1 },
        lifespan: { min: 4000, max: 7000 },
        speedX: { min: -12, max: 12 },
        speedY: { min: -8, max: 8 },
        accelerationX: { min: -6, max: 6 },
        accelerationY: { min: -5, max: 5 },
        maxVelocityX: 16,
        maxVelocityY: 12,
        alpha: { values: [0, 1, 0.5, 1, 0.5, 1, 0] },
        frequency: amb.butterflies.every,
        maxAliveParticles: amb.butterflies.cap,
        emitting: false,
      })
      .setDepth(DEPTH.motes);
    this.leaves = this.add
      .particles(0, 0, 'fx-leaf-fall', {
        emitZone: { type: 'random', source: this.groveZone, quantity: 1 },
        lifespan: { min: 3000, max: 5000 },
        speedX: { min: -5, max: 5 },
        speedY: { min: 5, max: 11 },
        accelerationX: { min: -4, max: 4 },
        maxVelocityX: 8,
        alpha: { values: [0, 1, 1, 0] },
        frequency: amb.leaves.every,
        maxAliveParticles: amb.leaves.cap,
        emitting: false,
      })
      .setDepth(DEPTH.motes);
  }

  private readAirOverrides(): void {
    if (new URLSearchParams(location.search).has('debug')) {
      this.cloudForce = heldCloud(new URLSearchParams(location.search).get('cloud'));
      this.skyForce = heldWeather(new URLSearchParams(location.search).get('sky')) ?? null;
      const gloom = new URLSearchParams(location.search).get('gloom');
      if (gloom !== null && Number(gloom) >= 0 && Number(gloom) <= 1) this.gloomForce = Number(gloom);
      const push = new URLSearchParams(location.search).get('push');
      if (push !== null && Math.abs(Number(push)) <= 3) this.pushForce = Number(push);
    }
  }

  /** Dappled light over the groves by day: one tiled layer of specks per rectangle of grove or forest tiles. */
  private buildDapple(): void {
    for (const r of groveRects(this.b.map)) {
      const d = this.add.tileSprite(r.x, r.y, r.width, r.height, 'fx-dapple').setOrigin(0).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.mist - 1).setAlpha(0.08);
      d.setTilePosition(hash(r.x, r.y) % 32, hash(r.y, r.x) % 32);
      this.dapples.push(d);
    }
  }

  /** Whether the motion shaders are registered (motion.ts): WebGL with filters, once per game. */
  private motionReady(): boolean {
    try {
      return installMotion(this.game);
    } catch {
      // a renderer without custom filters still plays; the valley only holds still
      return false;
    }
  }

  /** Whether the view holds a tile where the moving colours live: meadow, grove (and its canopies), water or its bank. */
  private swaysInView(): boolean {
    const m = this.b.map;
    const v = this.cameras.main.worldView;
    for (let y = Math.max(0, Math.floor(v.y / T)); y <= Math.min(m.height - 1, Math.floor(v.bottom / T)); y++) {
      const row = m.ground[y] ?? '';
      for (let x = Math.max(0, Math.floor(v.x / T)); x <= Math.min(m.width - 1, Math.floor(v.right / T)); x++) {
        const tile = m.legend[row[x] ?? ''];
        if (tile && SWAYS.has(tile.tag)) return true;
      }
    }
    return false;
  }

  /** The flame shader on a fire's drawn tongue. */
  private lickFlame(f: Fire): void {
    if (f.lick || !this.gust) return;
    try {
      f.flame.enableFilters();
      f.lick = new Flame(this.cameras.main, f.phase);
      f.flame.filters?.internal.add(f.lick);
    } catch {
      f.lick = undefined;
    }
  }

  /** An old, worn picture: a little less colour, a dark frame that closes in at night. WebGL only. */
  private addFilters(cam: Phaser.Cameras.Scene2D.Camera): void {
    if (this.renderer.type !== Phaser.WEBGL) return;
    try {
      if (!app.painted) {
        const cm = cam.filters.external.addColorMatrix();
        cm.colorMatrix.saturate(-0.16).contrast(0.07, true);
      }
    } catch {
      // a renderer without filters still plays; it only looks newer
      return;
    }
    // the painted valley's grade is its own try: a renderer that refuses the pass still gets the cutout and the frame below
    if (app.painted && RICH.light) {
      try {
        if (installGrade(this.game)) {
          this.grade = new GradePass(cam);
          this.grade.body = this.player;
          cam.filters.external.add(this.grade);
        }
      } catch {
        this.grade = undefined;
      }
    }
    // the player is cut out of the haze and the frame: a stencil of the player's shape goes down before the
    // mist, and is cleared once the frame is drawn. A filter on the haze layer would do it too, but a filtered
    // see-through layer comes out brighter than it is
    this.cutout = new Phaser.GameObjects.Sprite(this, 0, 0, this.player.texture.key).setOrigin(0.5, 1).setVisible(false);
    this.hazeCut = this.add.stencil(0, 0, [this.cutout, ...this.fireSide.map((f) => f.cut)], { stencilAlphaStrategy: 0.5 }).setDepth(DEPTH.mist - 0.5);
    // `?frame=off` hides the dark frame, for a still or a measurement of the ground's own colour (LIGHTING.md, section 7)
    this.vignette = this.add.image(0, 0, '__DEFAULT').setScrollFactor(0).setDepth(DEPTH.fog + 2).setVisible(frameShown(window.location.search));
    this.add.stencil(0, 0, [], { stencilLayerMode: 'clear' }).setDepth(DEPTH.fog + 3);
    this.add.stencil(0, 0, [], { stencilLayerMode: 'clear' }).setDepth(DEPTH.glow + 1);
  }

  /** The rows whose grade the frame goes through now, the day's own evening's; undefined until the first frame has chosen them. */
  get gradedRows(): readonly GradedRow[] | undefined {
    return this.gradeRows;
  }

  /** The first drop has yet to fall, but the air is already in the storm's hush. */
  get weatherHush(): number {
    return this.air.now.hush;
  }

  /** The grade of the hour now, and where the figure stands in the frame, every frame; `hold=grade` is the engine's own colour (painted-grade.ts). */
  private stepGrade(): void {
    const g = this.grade;
    const m = app.painted;
    if (!g || !m) return;
    const cam = this.cameras.main;
    const rows = (this.gradeRows ??= lightRowsOf(m.scene) as GradedRow[]);
    const row = m.hold.has('grade') ? undefined : stormGrade(gradeAt(rows, Math.floor(m.minuteNow())), m.storm);
    if (!row) return g.set({ ...g.grade, k: 0 }, 0.5, 0.5, 1);
    g.haze = this.room ? 0 : this.air.now.haze;
    const v = cam.worldView;
    g.set(row, (this.player.x - v.x) / v.width, 1 - (this.player.y - v.y) / v.height, cam.width / cam.height);
  }

  /** The stencil's copy of the player takes the player's frame, place, flip and crop, every frame. */
  private cutPlayer(): void {
    const c = this.cutout;
    if (!c) return;
    const p = this.player;
    c.setVisible(p.visible).setTexture(p.texture.key, p.frame.name).setOrigin(p.originX, p.originY).setPosition(p.x, p.y).setFlipX(p.flipX).setAngle(p.angle).setScale(p.scaleX, p.scaleY);
  }

  /**
   * The dark frame closing in from the edges: the Vignette filter's curve (a sine of the distance from the
   * middle, toward ink), drawn at a quarter of the screen and smoothed up. Redrawn only when it changes.
   */
  private drawFrame(): void {
    const img = this.vignette;
    if (!img) return;
    const { strength, radius } = this.frameLook;
    // a quarter of the screen in CSS pixels, so the work does not grow with the device's density
    const w = Math.max(8, Math.ceil(this.scale.width / (4 * pixelRatio())));
    const h = Math.max(8, Math.ceil(this.scale.height / (4 * pixelRatio())));
    // the night kept readable: with the light layer on, the frame keeps out of the ring around the player (the camera
    // holds the player in the middle), as the shade does
    const view = this.cameras.main.worldView;
    const ring = this.light && this.night > 0 && view.width > 0 ? { x: (READ.ring * T) / view.width, y: (READ.ring * T) / view.height } : undefined;
    const night = this.night;
    const key = `${w}x${h}:${strength.toFixed(2)}:${radius.toFixed(2)}:${night.toFixed(2)}:${ring ? `${ring.x.toFixed(3)},${ring.y.toFixed(3)}` : ''}`;
    if (key === this.frameKey) return;
    this.frameKey = key;
    let tex = this.textures.exists('fx-frame') ? (this.textures.get('fx-frame') as Phaser.Textures.CanvasTexture) : undefined;
    if (!tex) {
      tex = this.textures.createCanvas('fx-frame', w, h) ?? undefined;
      if (!tex) return;
      tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
    } else if (tex.width !== w || tex.height !== h) tex.setSize(w, h);
    const ctx = tex.getContext();
    const data = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const d = Math.hypot((x + 0.5) / w - 0.5, (y + 0.5) / h - 0.5);
        const i = 4 * (y * w + x);
        data.data[i] = (PALETTE.ink >> 16) & 255;
        data.data[i + 1] = (PALETTE.ink >> 8) & 255;
        data.data[i + 2] = PALETTE.ink & 255;
        const inRing = ring !== undefined && Math.hypot(((x + 0.5) / w - 0.5) / ring.x, ((y + 0.5) / h - 0.5) / ring.y) <= 1;
        data.data[i + 3] = inRing ? 0 : Math.round(255 * frameAlpha(d, this.frameLook, night));
      }
    }
    ctx.putImageData(data, 0, 0);
    tex.refresh();
    const zoom = this.cameras.main.zoom;
    // a fixed layer is still zoomed about the middle of the screen, so it is sized down by the zoom
    img.setTexture('fx-frame').setPosition(this.scale.width / 2, this.scale.height / 2).setDisplaySize(this.scale.width / zoom, this.scale.height / zoom);
  }

  /** A camera shake of the share of the screen `intensity` names, at any zoom (`shakeIntensity`). */
  private shakeCamera(ms: number, intensity: number): void {
    const cam = this.cameras.main;
    cam.shake(ms, shakeIntensity(intensity, cam.zoom, cam.width));
  }

  /**
   * A wound's red as an edge tint: clear in the middle and at most `HURT_EDGE.peak` at the corners, fading out over `ms` (the camera's own
   * flash covered the whole screen at full strength for its first frame). One screen-sized image on a small gradient texture, made once.
   * It lies over the night's shade and lights: wolves bite at night, and under the shade its red was multiplied to a dim blue.
   */
  private edgeTint(ms: number, rgb: readonly [number, number, number]): void {
    if (!this.textures.exists('fx-hurt-edge')) {
      const w = 64;
      const h = 36;
      const tex = this.textures.createCanvas('fx-hurt-edge', w, h);
      if (!tex) return;
      tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
      const ctx = tex.getContext();
      const data = ctx.createImageData(w, h);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const d = Math.hypot((x + 0.5) / w - 0.5, (y + 0.5) / h - 0.5);
          const i = 4 * (y * w + x);
          data.data[i] = rgb[0];
          data.data[i + 1] = rgb[1];
          data.data[i + 2] = rgb[2];
          data.data[i + 3] = Math.round(255 * edgeAlpha(d));
        }
      }
      ctx.putImageData(data, 0, 0);
      tex.refresh();
    }
    const zoom = this.cameras.main.zoom;
    this.hurtEdge ??= this.add.image(0, 0, 'fx-hurt-edge').setScrollFactor(0).setDepth(DEPTH.fx + 10);
    // a screen-sized gradient at the screen's own resolution, not 16 px air: the painted page's cut (`fx-` keys, painted.ts `hideAir`) keeps its hands off it
    keptInPainted.add(this.hurtEdge);
    this.hurtEdge.setPosition(this.scale.width / 2, this.scale.height / 2).setDisplaySize(this.scale.width / zoom, this.scale.height / zoom).setAlpha(1).setVisible(true);
    this.tweens.killTweensOf(this.hurtEdge);
    this.tweens.add({ targets: this.hurtEdge, alpha: 0, duration: ms, onComplete: () => this.hurtEdge?.setVisible(false) });
  }

  // ------------------------------------------------------------ session

  private resetFireAnswerClocks(resuming = false): void {
    for (const f of this.fires.values()) {
      if (!resuming || f.stage !== 'out') f.answerAt = f.fedAt = -Infinity;
      if (!resuming) {
        f.smokeOutAt = -Infinity;
        if (f.air[0].fireSmoke) f.air[0].fireSmoke.last = -Infinity;
      }
    }
    for (const camp of this.campFireAir.values()) {
      camp.answerAt = -Infinity;
      if (!resuming && camp.sources[0].fireSmoke) camp.sources[0].fireSmoke.last = -Infinity;
    }
    this.fireAnswersPaused = false;
  }

  /** Show this session's world. Called for a new game and for a loaded one. */
  bind(session: GameSession): void {
    for (const off of this.unbind) off();
    if (this.room) {
      this.scene.stop(ROOM);
      this.outside();
    }
    this.cancelLayingFire();
    this.fireOffer = undefined;
    this.session = session;
    this.kept.drop();
    // another valley's clock: whoever has a house is put where this one has them
    this.homesMinute = -1;
    this.homesTick = undefined;
    this.resetFireAnswerClocks();
    this.firesShown = false;
    this.fireside = undefined;
    if (!session.started) {
      sound.rainOff(0);
      sound.weather(0, 0, false);
      sound.musicLevel(1);
    }
    // her own standing and walking sheets first, then every other clip
    if (app.painted) this.askSheets(figureSheets(this.b, session.state, window.location.search));
    this.loadClips(session.state.player.race);
    // and the light maps of the sheets she stands and walks on, a few steps a frame from now (`askNormals`)
    if (app.painted) (this.normals ??= new NormalMaps(this.textures, this.b.sprites)).ahead(litSheets(this.b, session.state, window.location.search));
    // that list took the place of what waited: a wolf's sheets are asked for again when one is seen (`askWolves`)
    this.wolfSheets.clear();
    this.auto = null;
    this.earned = undefined;
    this.held.clear();
    this.look = session.facing;
    this.turnPace.reset();
    this.ramp.reset();
    this.stopV0 = 0;
    this.stopPlan = undefined;
    this.falling = false;
    this.figure.stop();
    this.workTool?.hide();
    this.restLoop = undefined;
    this.stoneHeld = false;
    this.releases = [];
    this.grip = undefined;
    this.charge = undefined;
    this.aimLineGfx?.setVisible(false);
    this.stones?.destroy();
    this.stones = undefined;
    this.lyingTorches?.destroy();
    this.carcasses?.destroy();
    this.carcasses = undefined;
    this.snares?.destroy();
    this.snares = undefined;
    this.burntPlaces?.destroy();
    this.burntPlaces = undefined;
    this.packs?.destroy();
    this.packs = undefined;
    this.effects.clear();
    this.momentGlow.clear();
    this.fightWords.clear();
    this.foeBars.clear();
    this.stillReports.reset();
    for (const h of this.hazards) {
      h.run = undefined;
      // a leap under way in the last game does not hold the wolf where that game had it
      if (h.art) h.art.back = h.art.stood = h.art.beside = undefined;
    }
    this.besideWolf = undefined;
    this.wild?.reset();
    this.wildCalls.reset();
    this.wolfGround = undefined;
    this.musicHold.reset();
    this.hinted.clear();
    this.inside.clear();
    this.peek.end();
    this.lastAt = [...session.pos];
    this.telegraph = new Telegraph(this.b);
    this.bites = new Bites(this.b);
    this.fightOn?.dispose();
    this.fightOn = this.b.params.combat.enabled === 1 ? new FightOn(this.b) : undefined;
    this.busyBlows = undefined;
    this.torchHoops?.reset();
    this.unbind = [
      session.on('busy', ({ verb, ms, what }) => this.startBusy(verb, ms, session.tick, what)),
      session.on('events', (events) => {
        this.biteDrawn(events);
        this.hitBeat(events);
        this.fightClips(events);
        this.fightEffects(events);
        this.momentEffects(events);
        this.fightWords.play(events, performance.now());
        this.foeBars.play(events, performance.now());
        this.celebrate(events);
        for (const event of events) {
          if (event.e === 'cue') this.playCue(event);
          if (event.e === 'torch_taken') this.torchHoops?.take(event.hoop);
          if (event.e === 'torch_hung' && this.torchHoops && app.painted) {
            const hand = heldLight(session.facing, ...app.painted.standingSole(this.player), 4, session.state.player.race);
            const head = this.torchFlame?.visible ? this.torchFlame : { x: hand.x, y: hand.y - hand.hand.high };
            this.torchHoops.hang(event.hoop, event.item !== BURNING_BRANCH, this.time.now, head, hand.y, this.player.depth + 0.001);
            this.torchFlame?.setVisible(false);
          }
        }
      }),
      session.on('change', () => this.refresh()),
    ];
    this.player.setVisible(true);
    app.painted?.bind(session);
    this.placePlayer(session.pos[0], session.pos[1]);
    app.painted?.placesRestored(clearedKeys(this.b.restores, session.state.player));
    // the walker's outline of the land's round feet is made here, before the waking fade, never in a walking frame: tens of milliseconds, once for a land's feet
    if (this.kitFeet) this.body.learn(this.kitFeet(session, app.painted?.trunkDiscs));
    this.stepOutOfBlocks(session);
    this.faceFrame();
    this.idleSince = this.time.now;
    this.blinkUntil = 0;
    this.cameras.main.startFollow(this.player, true);
    this.wakeUp(session);
    this.wasNight = undefined;
    this.bedNow = undefined;
    this.refresh();
    app.painted?.wakeTrees();
  }

  /** The tree the axe works on now (painted.ts: its stump's picture is made before the last blow). */
  felling(): string | undefined {
    return this.auto?.kind === 'fell' ? this.auto.node : undefined;
  }

  queueTreeNormal(key: string): void {
    if (!this.noKitNormals) (this.normals ??= new NormalMaps(this.textures, this.b.sprites)).also([key]);
  }

  treeNormal(key: string, immediate: boolean, waitedMs: number): boolean {
    return this.noKitNormals || (this.normals ??= new NormalMaps(this.textures, this.b.sprites)).warmCopy(key, immediate, waitedMs);
  }

  /** When the waking began to wait in the dark for her own sheets (`wakeUp`), scene ms; undefined when it does not. */
  private wakeHeld: number | undefined;

  /** Waking up: the valley comes out of the dark once her own sheets are here, so neither the first thing seen nor the first step is the race's retired walk sheet (`figureSheets`). */
  private wakeUp(s: GameSession): void {
    performance.mark('wake');
    this.wakeHeld = undefined;
    if (this.figureHere(s)) return this.wakeLight();
    this.wakeHeld = this.time.now;
    this.sheetsInDark(true);
    this.cameras.main.fadeOut(1, 27, 26, 46);
  }

  /** One frame of that wait: it ends when the sheets land, or after `WAKE_HOLD_MS` whatever happened to them. True while it is dark: the world's clock stands, so nothing comes at her unseen. */
  private holdWake(s: GameSession): boolean {
    if (this.wakeHeld === undefined) return false;
    const held = this.time.now - this.wakeHeld;
    if (!this.figureHere(s) && held < WAKE_HOLD_MS) return true;
    this.wakeHeld = undefined;
    this.faceFrame();
    this.wakeLight();
    return false;
  }

  private wakeLight(): void {
    performance.mark('wake:light');
    this.sheetsInDark(false);
    if (RICH.light) this.cameras.main.fadeIn(600, 27, 26, 46);
    else this.cameras.main.resetFX();
  }

  /** Whether every sheet she stands and walks on is here; true where the look has none to wait for, and on the pixel ground, which stands her on the walk sheet. */
  private figureHere(s: GameSession): boolean {
    return !app.painted || figureSheets(this.b, s.state, window.location.search).every((key) => this.textures.exists(key));
  }

  /** The race card picked on the title: her sheets come in while the player reads the cards. */
  askFigure(race: string, look: number): void {
    const own = figureSheets(this.b, { player: { race, look, worn: {} } } as unknown as GameSession['state'], window.location.search);
    // the cards looked at before this one do not hold it up; a game that runs keeps what it waits for (the title's sign-in probe may answer after Continue began it)
    if (!this.session) this.sheets()?.keep(own);
    this.askSheets(own);
  }

  /** Her sheets' own way in, a band a frame (sheet-queue.ts); undefined where the loader brings them. */
  private sheets(): SheetQueue | undefined {
    return sheetQueue(this.textures, (key, info, done) => {
      this.load.spritesheet(key, info.url, { frameWidth: info.w, frameHeight: info.h });
      this.load.once(Phaser.Loader.Events.COMPLETE, done);
      if (!this.load.isLoading()) this.load.start();
    });
  }

  /** Whether the waking is dark and waits for her sheets; the pixel ground never waits (`figureHere`). */
  private sheetsInDark(dark: boolean): void {
    const sheets = app.painted && this.sheets();
    if (sheets) sheets.dark = dark;
  }

  /** Asks for the sheets that are not here yet, ahead of whatever is asked for next. */
  private askSheets(refs: readonly string[]): void {
    const missing = refs.filter((ref) => !this.textures.exists(ref));
    const sheets = this.sheets();
    if (sheets) return sheets.ask(missing.map((ref) => [ref, this.b.sprites[ref]!]), RANK.figure);
    for (const ref of missing) {
      const info = this.b.sprites[ref]!;
      this.load.spritesheet(ref, info.url, { frameWidth: info.w, frameHeight: info.h });
    }
    if (missing.length > 0 && !this.load.isLoading()) this.load.start();
  }

  /**
   * A save made before the valley's drawn foot lines (painted-blocks.ts) can stand inside a fence or a closed ring: the nearest tile she can stand on, outside every ring, is hers
   * (`stepOutTile`: a tile the kernel's own walk reaches, so a server takes the step; she never starts shut in). A tile the session hands back in play is taken the same way
   * (`walk`). Says whether she stepped.
   */
  private stepOutOfBlocks(s: GameSession): boolean {
    const painted = app.painted;
    if (!painted || !painted.inBlock(this.body.x, this.body.y)) return false;
    const discs = this.kitFeet?.(s, painted.trunkDiscs) ?? painted.trunkDiscs;
    const to = stepOutTile(s.pos, (x, y, from) => this.canWalk(s, x, y, from), discs, (x, y) => painted.inBlock(x, y));
    if (!to) return false;
    landStep(s, to);
    // a hazard on that tile may fell her: the fall has the body from there, as after a walked step
    if (!this.falling) this.placePlayer(to[0], to[1]);
    return true;
  }

  private placePlayer(x: number, y: number): void {
    this.body.place([x, y]);
    this.drawBody();
  }

  /**
   * The sprite where the body stands: its PLACE is free at the screen's pixel (the owner, 15.12: free movement, not in pixels), rounded only to a whole device pixel at the camera's zoom
   * (free-place.ts), while its drawing stays on the art grid (DECISIONS 2026-12-12). Standing in a tile's middle, it stands on the tile's foot as before.
   */
  private drawBody(): void {
    const unit = T / ART_PX;
    const zoom = this.cameras.main.zoom;
    const x = deviceAt(this.body.x, unit, zoom);
    const y = deviceAt(this.body.y, unit, zoom) + T / 2;
    this.player.setPosition(x, y);
    this.standOnFeet();
    this.sortPlayer();
    // the cast layer draws the player's shadow (buildCasters); light-cast has no fx-shadow ellipse
  }

  /**
   * The figure's sort row is her drawn feet: what stands with its own foot above them is behind her. From where the body stands, as drawBody places her; the sheet's own
   * ground point stands over the drawn feet (kitart.ts feetBelow), and sorted by it a low thing just before her covered her shin with the foot showing under it.
   * Not rounded: a whole world unit is four art px, and a fence that near her feet is told apart.
   */
  private sortPlayer(): void {
    // against a trunk from the north she stays under its foot (behindTrunk), and never under the body's own row
    const discs = this.session ? (this.kitFeet?.(this.session, app.painted?.trunkDiscs) ?? []) : [];
    const y = this.feetRow(this.body.y);
    this.sortCap = this.capRow(this.body.x, this.body.y, discs);
    const hop = this.hop;
    if (hop) {
      // in the air the row goes from the take-off's to the landing's and never back (prop-depth.ts airRow)
      const feet = feetBelow(this.player);
      hop.caps ??= [this.capRow(hop.from[0], hop.from[1], discs), this.capRow(hop.to[0], hop.to[1], discs)];
      const from = hop.row ?? Math.min(this.feetRow(hop.from[1]) + feet, hop.caps[0]);
      hop.row = airRow(from, Math.min(y + feet, this.sortCap), Math.min(this.feetRow(hop.to[1]) + feet, hop.caps[1]));
      this.sortCap = hop.row;
    }
    this.player.setDepth(figureDepth(y, feetBelow(this.player), this.sortCap));
    this.sortBeside();
    const row = footRow(this.body.x, this.body.y, this.player.depth / (T / ART_PX), discs, SOLE_DRAWN);
    this.footCut = row === undefined ? undefined : row * (T / ART_PX);
  }

  /** the wolf that bites from beside the player now (`biteBack`), sorted with them */
  private besideWolf: (typeof this.hazards)[number] | undefined;
  /** the dust its landing threw up and the row it lies on, sorted with them too while it lasts; no row when the wolf landed elsewhere */
  private besideDust: Phaser.GameObjects.Image | undefined;
  private dustRow: number | undefined;

  /** A wolf beside the player stands on the row of their soles and lies under them. The wolf is placed before the player moves in a frame, so it is asked again each time they are sorted. */
  private sortBeside(): void {
    const h = this.besideWolf;
    if (h?.art?.foot && h.art.beside) h.spr.setDepth(this.underPlayer(h.art.foot.y));
    if (this.dustRow === undefined) return;
    if (this.besideDust?.active) this.besideDust.setDepth(this.underPlayer(this.dustRow));
    else this.besideDust = this.dustRow = undefined;
  }

  private underPlayer(row: number): number {
    return besideDepth(row, this.player.y + feetBelow(this.player), this.player.depth);
  }

  /** The scene's row of a body standing at `y` (art px): its place, not its soles. */
  private feetRow(y: number): number {
    return Math.round(y) * (T / ART_PX) + T / 2;
  }

  /** The scene's row that a body standing at (x, y), art px, may not sort past: a trunk's foot south of it, and still before a thing it stands south of, also with another thing's foot beside it. */
  private capRow(x: number, y: number, discs: ReturnType<NonNullable<WorldScene['kitFeet']>>): number {
    const trunk = behindTrunk(x, y, discs, BODY_BOX.w / 2, FOOT_DRAWN, SOLE_DRAWN);
    const piece = beforePiece(x, y, discs, BODY_BOX.w / 2, FOOT_DRAWN, SOLE_DRAWN);
    return Math.max(this.feetRow(y), (trunk + FOOT_DRAWN) * (T / ART_PX) - 1, piece * (T / ART_PX));
  }

  /**
   * The player's origin: on the feet of the frame shown (a stride sheet has room below them), lifted by the bob of a step
   * (feel.ts). The bob lifts the drawing, not the body: the camera, the light and the shadow keep the ground's y. On a
   * time-based sheet it peaks as the foot lands (STRIDE of the way through a tile); on a stride sheet it follows the
   * sheet's own step (half its cycle) and peaks at pose 0, where the poses hold the head highest, and a sheet whose
   * clip carries its own head travel (`stride.bob` false: the elf, the skeleton) has none (DECISIONS 2026-10-30).
   */
  private standOnFeet(): void {
    const k = this.player.texture.key;
    const info = this.b.sprites[k];
    const st = info?.stride;
    // art px, down is positive: the bob is negative or zero
    const clip = (info as ClipSprite | undefined)?.clip;
    const lift = !st
      ? clip
        ? this.jogBob(k, info as ClipSprite)
        : walkBob(RICH.motion, this.body.moving, this.body.walked, ART_PX, STRIDE)
      : st.bob === false
        ? 0
        : bob(RICH.motion, this.body.moving, this.body.walked, ((info.frames - 1) * st.travel_mpx) / 2000);
    const dy = this.bobEnds.at(this.time.now, bobGait(this.body.moving, this.gaitNow, k), lift) - this.lift;
    // a bite's flinch moves the drawn player only, never where the body stands
    const [fx0, fy0] = this.flinch;
    const fx = fx0;
    const fy = fy0;
    this.player.setOrigin(0.5 - fx / (this.player.displayWidth || 1), footOrigin(k, this.player) - (dy * (T / ART_PX) + fy) / (this.player.displayHeight || 1));
  }

  /**
   * How far under her place the ground lies while a gait's sheet shows, world units: the drawn sole of the sheet she rests on in this view. The walk's bob is
   * not in it; a leap's lift and a bite's flinch are, as they are in the drawing. While a step's lift still runs out after a stop (BobEnds) it is the row of the sheet she
   * stands on already, so the ground does not go up with the body for those frames. undefined on every other sheet, and while her rest sheet is not here yet.
   */
  gaitBelow(): number | undefined {
    const s = this.session;
    if (!s) return undefined;
    const drawn = this.flinch[1] - this.lift * (T / ART_PX);
    if (!showsGait(this.player.texture.key)) return this.bobEnds.running ? feetBelow(this.player) + drawn : undefined;
    // asked once a frame, not kept with the gait's sheet: her idle may arrive in the middle of a walk that began on the base body's sheet
    const frame = this.game.loop.frame;
    if (this.restRow?.frame !== frame || this.restRow.facing !== s.facing) {
      const rest = this.restStand(s);
      this.restRow = { frame, facing: s.facing, below: rest && feetBelowSheet(rest.key, this.textures.get(rest.key)) };
    }
    const { below } = this.restRow;
    return below === undefined ? undefined : below + drawn;
  }

  /** the row she stands on as this frame read it (gaitBelow): the ring, the contact patch, the cast shadow and the night's light all ask for it */
  private restRow: { frame: number; facing: GameSession['facing']; below: number | undefined } | undefined;

  /** the jog's lift as it runs out at a stop and comes in at a start */
  private readonly bobEnds = new BobEnds();

  /** the distance and pose length the walk pose on screen was chosen for (after a stop's correction), read by the bob so it stays in step with it */
  private poseNow: { walked: number; travel: number } | undefined;

  /** the walk on screen: the art px of one round of its poses (two steps) and how far they run ahead of the distance walked. A footstep is heard by it (`hearSteps`) */
  private strideCycle = 2 * ART_PX;
  private strideAhead = 0;

  /** the walk pose last shown, for `holdPose` */
  private poseSeen: PoseSeen | undefined;

  /** the rows of the highest opaque pixel of each frame of a sheet (sheet px from the frame's top), read once */
  private readonly headRows = new Map<string, number[]>();

  /**
   * The bob of the walk's jog clip, art px (zero or negative, `feelJogBob`): the body lifts as the sheet's own head is highest and `FEEL.jogBob` at most, on a sheet whose head
   * travels under `FEEL.jogBobBelow` art px by itself. Distance-locked like the pose (the same stretched stride), so it stays in step with the feet; `?walk=old` has none.
   */
  private jogBob(k: string, info: ClipSprite): number {
    const c = info.clip;
    if (!c || c.verb !== 'jog' || !this.body.moving || this.gaitNow !== 'walk' || this.walkOld()) return 0;
    const travel = c.travel_mpx;
    if (!travel) return 0;
    // a torch copy's first opaque row is the torch's tip, so the head is read from the sheet it was made from
    const head = untorched(k);
    let rows = this.headRows.get(head);
    if (!rows) {
      rows = this.readHeadRows(head, info);
      this.headRows.set(head, rows);
    }
    const art = (Math.abs(this.player.scaleY) * ART_PX) / T;
    const shown = this.poseNow;
    const poseTravel = shown?.travel ?? (travel * (c.fit_permille ?? 1000)) / 1e6 * WALK_POSE_STRETCH;
    return jogBobAt(RICH.motion, true, shown?.walked ?? this.body.walked, poseTravel, rows, art);
  }

  /** The first opaque row of each frame of a sheet, sheet px from the frame's top: one read of the frame's pixels each, once per sheet (not a read per pixel in the frame loop). */
  private readHeadRows(k: string, info: ClipSprite): number[] {
    const rows: number[] = [];
    const tex = this.textures.get(k);
    const cv = document.createElement('canvas');
    cv.width = info.w;
    cv.height = info.h;
    const cx = cv.getContext('2d', { willReadFrequently: true });
    for (let f = 0; f < info.frames; f++) {
      let top = info.h;
      const fr = tex.get(f);
      if (cx) {
        cx.clearRect(0, 0, info.w, info.h);
        cx.drawImage(fr.source.image as CanvasImageSource, fr.cutX, fr.cutY, fr.cutWidth, fr.cutHeight, 0, 0, info.w, info.h);
        const px = cx.getImageData(0, 0, info.w, info.h).data;
        for (let i = 3; i < px.length && top === info.h; i += 4) if (px[i]! > 0) top = Math.floor(i / 4 / info.w);
      }
      rows.push(top);
    }
    return rows;
  }

  private walkOld(): boolean {
    return app.controls.mode === 'old';
  }

  /** The race's sprite for a direction, in the look the player picked (races wear today's sheets until their own art). */
  playerFrame(dir: Dir, pose = 'walk', look?: Facing8): { key: string; flip: boolean } {
    const state = this.session?.state;
    // a complete clothing set is drawn whole on the figure (public #772); the other poses stay the bare figure
    const base = state && pose === 'walk' ? walkLookSheet(this.b, state, window.location.search) : bareSheet(this.b, state?.player);
    return poseSheet(this.b.sprites, base, pose, dir, look);
  }

  /** The first row of a frame that has any solid pixel near its middle, in art pixels: where the figure's head begins in a frame with room above it. */
  private figureTop(k: string, frame: number): number {
    const info = this.b.sprites[k];
    if (!info) return 0;
    const mid = Math.floor(info.w / 2);
    for (let y = 0; y < info.h; y++) {
      for (let x = mid - 6; x <= mid + 6; x++) if ((this.textures.getPixelAlpha(x, y, k, frame) ?? 0) > 0) return y;
    }
    return 0;
  }

  /** The drawn facing, or the four-way one when something else turned the player (a load, a turn in place). */
  private lookOf(s: GameSession): Facing8 {
    return agrees(this.look, s.facing) ? this.look : s.facing;
  }

  /** When each sheet was first held back for its light map (`keepsLit`), scene ms. */
  private readonly heldBack = new Map<string, number>();

  /**
   * By night a standing or walking sheet whose light map is still on its way would show in its day colours: the lit sheet she shows stays instead, `KEEP_LIT_MS` at most
   * and once a sheet. The maps are fetched ahead of her first step (`litSheets`), so this holds only a step taken in the first moments, on a slow line.
   */
  private keepsLit(k: string): boolean {
    const n = this.normals;
    const from = this.player.texture.key;
    // `of` last: it asks for the map now, ahead of its turn
    if (!n || this.night <= 0 || untorched(from) === k || !n.awaited(k) || !n.of(from) || n.of(k)) return false;
    const since = this.heldBack.get(k) ?? this.time.now;
    this.heldBack.set(k, since);
    return this.time.now - since < KEEP_LIT_MS;
  }

  /** Shows a frame of a sheet on the player: the flip, and the origin on the feet (a stride sheet has room below them). */
  private showPlayer(k: string, frame: number | undefined, flip: boolean): void {
    if (this.keepsLit(k)) return this.sortPlayer();
    retex(this.player, k, frame);
    this.player.setFlipX(flip);
    this.standOnFeet();
    this.sortPlayer();
    this.torchDress();
  }

  private get torchHeld(): boolean {
    return this.session !== undefined && heldTorch(this.b, this.session.state, this.session.tick) !== undefined && !isTownTile(this.b, this.session.pos);
  }
  /** The torch in her hand burns: it has its flame, and its light at night. */
  get torchLit(): boolean {
    return this.session !== undefined && heldTorch(this.b, this.session.state, this.session.tick)?.lit === true;
  }
  /** Her torch sheets are queued as soon as she owns a torch, so none is made in the frame it first shows; the pump runs them a few steps a frame (held-torch.ts torchAhead). */
  private warmTorch(): void {
    const race = this.session?.state.player.race;
    if (race && this.torchOwned) torchAhead(this.textures, this.b.sprites, (this.normals ??= new NormalMaps(this.textures, this.b.sprites)), race.split('/').pop()!);
  }
  private get torchOwned(): boolean {
    return this.torchHeld || Object.keys(this.session?.state.player.bag ?? {}).some((id) => isTorch(this.b, id));
  }
  /** she owned a torch at the last refresh, so the first one is seen once */
  private torchWas = false;
  /** her torch sheets still in the making when the pump last ran */
  private torchLeft = false;
  /** she held one at the last refresh */
  private torchShown = false;
  /** the thrown torches that burn on the ground (scenes/lying-torches.ts) */
  private lyingTorches?: LyingTorches;
  /** Whether a thrown torch has come down: its flight is over (stones.ts holds it until then). */
  private readonly torchLanded = (torch: LyingTorch): boolean => !this.stones?.holds(key(torch.at[0], torch.at[1]), torch.item);
  /** The longest step the torch copies' pump ran and how many ran (held-torch.ts torchWork): read by the proof rig, `__game.world.torchWork`, for the <= 8 ms bar of a step. */
  readonly torchWork = torchWork;
  private heldWeather: HeldLightWeather | undefined;
  private torchFlame: Phaser.GameObjects.Sprite | undefined;

  /** With the torch held, the sheet she shows gives way to its torch copy (held-torch.ts), where it has one; once it has left her hand, the copy to the sheet. */
  torchDress(): void {
    if (!this.torchHeld) {
      const own = untorched(this.player.texture.key);
      if (own !== this.player.texture.key) this.player.setTexture(own, this.player.frame.name);
      return;
    }
    this.torchHoops?.reclaim();
    const normals = (this.normals ??= new NormalMaps(this.textures, this.b.sprites));
    const copy = torchCopy(this.textures, this.b.sprites, normals, this.player.texture.key);
    if (copy) this.player.setTexture(copy, this.player.frame.name);
  }

  /** The flame on the torch's head, a sprite of its own that keeps its drawn colours; none while she shows a sheet with no torch. */
  private torchLastX = 0;
  private torchLastAt = -Infinity;

  private placeFlame(time: number): void {
    const p = this.player;
    const elapsed = time - this.torchLastAt;
    const walk = RICH.motion && this.body.moving && elapsed > 0 && elapsed < 100
      ? Math.max(-.08, Math.min(.08, .08 * (p.x - this.torchLastX) / elapsed / .05))
      : 0;
    this.torchLastX = p.x;
    this.torchLastAt = time;
    const at = this.torchLit && p.texture.key.startsWith(TORCH_PREFIX) && p.visible ? torchFlameAt(p.texture.key, Number(p.frame.name)) : undefined;
    if (!at || !this.textures.exists(at.flame)) {
      this.torchFlame?.setVisible(false);
      return;
    }
    if (!this.torchFlame?.active) this.torchFlame = this.add.sprite(0, 0, at.flame, 0).setOrigin(0.5, 1);
    const w = p.frame.cutWidth;
    const across = (p.flipX ? w - at.x : at.x) - p.originX * w;
    const down = at.y - p.originY * p.frame.cutHeight;
    this.torchFlame.setTexture(at.flame, Math.floor(time / TORCH_FLAME_MS) % TORCH_FLAME_FRAMES);
    this.torchFlame.setPosition(p.x + across * p.scaleX, p.y + down * p.scaleY).setScale(p.scaleX, p.scaleY).setFlipX(p.flipX);
    this.torchFlame.setRotation((this.heldWeather?.lean ?? this.windAtFire(this.torchFlame.x, this.torchFlame.y) * FIRE_ANSWER_LOOK.flameLean) - walk);
    this.torchFlame.setDepth(p.depth + 0.001).setAlpha(p.alpha).setVisible(true);
  }

  /**
   * The body at rest, or at `frame` of a time-based sheet. A stride sheet (a race's walk, tools/anim) rests on its
   * last frame, and shows a pose only for the distance walked (`pose`, from `walkFrame`).
   */
  private faceFrame(frame?: number, pose?: number): void {
    const s = this.session;
    if (!s) return;
    if (frame === undefined && pose === undefined && this.carryFigure(false)) return;
    if (frame === undefined && pose === undefined && this.standOnRest(s)) return;
    const { key: k, flip } = this.playerFrame(s.facing, 'walk', this.lookOf(s));
    const info = this.b.sprites[k];
    const frames = info?.frames ?? 1;
    if (info?.stride) this.showPlayer(k, pose ?? frames - 1, flip);
    else if (frames === 1) this.showPlayer(k, undefined, flip);
    else this.showPlayer(k, Math.min(frames - 1, frame ?? (frames >= 3 ? 1 : 0)), flip);
  }

  private restFor?: {
    bundle: Bundle; race: string; look: number | undefined; facing: Dir;
    preferred: ReturnType<typeof restSheet>; fallback: ReturnType<typeof restSheet>;
  };

  /** The painted rest sheet once its texture is ready (painted.ts asks it for the body the see-through window looks for). */
  restStand(s: GameSession): ReturnType<typeof restSheet> {
    if (!app.painted) return undefined;
    const search = window.location.search;
    // An enabled whole set can change with any worn piece.
    if (setSheetsOn(search)) return restSheet(this.b, s.state, s.facing, search, (key) => this.textures.exists(key));
    const { race, look } = s.state.player;
    const { facing } = s;
    let rest = this.restFor;
    if (!rest || rest.bundle !== this.b || rest.race !== race || rest.look !== look || rest.facing !== facing) {
      const preferred = restSheet(this.b, s.state, facing, search, () => true);
      const fallback = preferred && restSheet(this.b, s.state, facing, search, (key) => key !== preferred.key);
      this.restFor = rest = { bundle: this.b, race, look, facing, preferred, fallback };
    }
    // A texture can finish loading while the same pose stays on screen.
    if (rest.preferred && this.textures.exists(rest.preferred.key)) return rest.preferred;
    if (rest.fallback && this.textures.exists(rest.fallback.key)) return rest.fallback;
    return undefined;
  }

  /** Advance the painted rest pose before its frame is read by the shadows and lights. */
  private drawPaintedRest(s: GameSession, time: number): void {
    if (this.falling || this.hop || this.hopAsked || this.lifting || this.body.moving || s.busy || this.auto || this.figure.active || this.blinkUntil > 0 || this.holdsLarge()) {
      this.restLoop = undefined;
      return;
    }
    const rest = this.restStand(s);
    let frame = BASE_FRAME;
    if (RICH.motion && rest && 'frames' in rest && rest.frames > 1) {
      if (this.restLoop?.key !== rest.key || this.restLoop.flip !== rest.flip) {
        this.restLoop = { key: rest.key, flip: rest.flip, from: time };
      }
      frame = loopFrame(time - this.restLoop.from, rest);
    } else {
      this.restLoop = undefined;
    }
    if (rest && (untorched(this.player.texture.key) !== rest.key || this.player.flipX !== rest.flip || String(this.player.frame.name) !== String(frame))) {
      this.showPlayer(rest.key, frame, rest.flip);
    }
  }

  /** Draw the initial rest pose when facing changes or a stance is needed outside the frame loop. */
  private standOnRest(s: GameSession): boolean {
    const rest = this.restStand(s);
    if (!rest) return false;
    if (RICH.motion && this.restLoop?.key === rest.key && this.restLoop.flip === rest.flip
      && untorched(this.player.texture.key) === rest.key && this.player.flipX === rest.flip) return true;
    this.restLoop = undefined;
    this.showPlayer(rest.key, BASE_FRAME, rest.flip);
    return true;
  }

  /** The frame of the walk: the pose for the distance walked on a stride sheet, the leg of the step on the others. */
  private walkFrame(): void {
    const s = this.session;
    if (!s) return;
    this.poseNow = undefined;
    // an older sheet moves a leg a tile
    this.strides(2 * ART_PX, 0);
    if (this.gaitNow === 'still') this.poseSeen = undefined;
    if (this.carryFigure(true)) return;
    const k = this.playerFrame(s.facing, 'walk', this.look).key;
    const info = this.b.sprites[k];
    if (this.gaitNow !== 'still') {
      const cycle = info?.stride ? (info.stride.travel_mpx / 1000) * (info.frames - 1) : undefined;
      const race = s.state.player.race;
      let walked = this.body.walked;
      const stretch = this.walkOld() ? 1 : WALK_POSE_STRETCH;
      const first = gaitPose(this.b.sprites as ClipSprites, this.gaitNow, race, s.facing, walked, cycle, stretch);
      if (first?.poseTravel && this.textures.exists(first.key)) walked = this.stoppedPhase(first, walked);
      const found = walked === this.body.walked ? first : gaitPose(this.b.sprites as ClipSprites, this.gaitNow, race, s.facing, walked, cycle, stretch);
      if (found && this.textures.exists(found.key) && this.figureIsClipFigure(s)) {
        // the walk's pose stays on screen at least its sheet's hold, MIN_POSE_HOLD_MS for a sheet that names none (a late frame carries the body several poses on); not under `?walk=old`, not while a stop's correction picks the pose; a slow walk with a sheet of its own holds only by a hold that sheet names
        let frame = found.frame;
        if ((this.gaitNow === 'walk' || (this.gaitNow === 'slow_walk' && (found.holdMs !== undefined || (this.b.sprites as ClipSprites)[found.key]?.clip?.verb === 'jog'))) && !this.walkOld() && walked === this.body.walked) {
          const held = holdPose(this.poseSeen, found, this.time.now);
          frame = held.frame;
          this.poseSeen = held.seen;
        } else this.poseSeen = undefined;
        if (found.poseTravel) this.poseNow = { walked, travel: found.poseTravel };
        this.strides(found.cycle, walked - this.body.walked);
        this.showPlayer(found.key, frame, found.flip);
        return;
      }
      if (found) this.pressSheet(this.gaitNow, found.key, true);
    }
    if (info?.stride) {
      const travel = info.stride.travel_mpx / 1000;
      this.strides(travel * (info.frames - 1), poseAhead(travel, this.paceMs));
      return this.faceFrame(undefined, poseFrame(this.body.walked, travel, info.frames, this.paceMs));
    }
    const walked = this.body.walked / ART_PX;
    this.faceFrame(strideFrame(walked % 1, Math.floor(walked), info?.frames ?? 1));
  }

  /**
   * The pose phase of a walk drawn for the distance, with a stop's correction: a stop runs over the ramp's `fallMs` and its pose ends on a contact cell of the
   * sheet (both soles down, read from its pixels: foot-track.ts) and not on a stride with a foot in the air. The pose is distance-locked, so the
   * correction is spread over the stop's own distance; it stays once made (the phase is only ever ahead), so a hand back on the stick goes on from the pose it shows.
   */
  private stoppedPhase(found: Found & { frame: number }, walked: number): number {
    const cellPx = found.poseTravel ?? 0;
    if (this.stopV0 > 0 && !this.stopPlan) {
      const contacts = (this.contacts ??= new WalkContacts(this.textures)).of(found.key, found.frames);
      // the fall began a frame ago: what is left of it is the distance to plan the correction over
      const dist = stopRemaining(this.stopV0, this.ramp.speed * this.turnPace.groundShare, this.ramp.fallMs, this.frameMs);
      this.stopPlan = { from: this.body.walked, dist, corr: stopCorrection(contacts, found.frames, cellPx, walked + this.poseShift, dist) };
    }
    const plan = this.stopPlan;
    if (!plan) return walked + this.poseShift;
    const share = plan.dist > 0 ? Math.min(1, (this.body.walked - plan.from) / plan.dist) : 1;
    if (this.stopV0 <= 0 || share >= 1) {
      // the stop is over or the stick is back: what was run ahead stays
      this.poseShift += plan.corr * share;
      this.stopPlan = undefined;
      return walked + this.poseShift;
    }
    return walked + this.poseShift + plan.corr * share;
  }

  /**
   * Whether the figure on the screen is the one the race's clips are drawn on, so that a clip that lasts (a run, a death) does not change
   * who the player is looking at: false for the other look of a race (`sprite_alt`, drawn on its own sheets) and while a complete clothing
   * set is drawn whole (its walk sheet is not the race's own).
   */
  private figureIsClipFigure(s: GameSession): boolean {
    return isBaseFigure(this.b, s.state, window.location.search);
  }

  /**
   * Fetches the playable clip sheets of the player's race in the background. The boot leaves every clip out (`bootSprites`).
   * A clip asked for before its sheet is here is not played (`playClip`), so the figure keeps its walk sheet or code-drawn motion
   * for those first moments; a sheet that cannot be loaded does the same for good, as a kit without the clip would.
   */
  private loadClips(race: string | undefined): void {
    if (!race) return;
    const readContacts = () => (this.contacts ??= new WalkContacts(this.textures)).ahead(gaitSheets(this.b.sprites as ClipSprites, race));
    // a sheet that arrives after her torch was lit is queued for its torch copy then (held-torch.ts copyOf makes none from a sheet not here yet)
    const torchCopies = () => this.warmTorch();
    const clips = raceClips(this.b.sprites as ClipSprites, race);
    const sheets = this.sheets();
    if (sheets) {
      const own = app.painted && this.session ? figureSheets(this.b, this.session.state, window.location.search) : [];
      const all = [...own, ...clips.map(([ref]) => ref)];
      // another race's sheets, still on their way from the title's cards or the last game, are not waited for
      sheets.keep(all);
      const turn = clipsInTurn(clips);
      // the first of them stand like a verb she pressed: they leave no frame to the land's uploads
      sheets.ask(turn.first, RANK.pressed);
      sheets.ask(turn.gaits, RANK.gait);
      sheets.ask(turn.rest, RANK.rest);
      sheets.whenIn(gaitSheets(this.b.sprites as ClipSprites, race).map(([ref]) => ref), readContacts);
      sheets.whenIn(all, torchCopies);
      return;
    }
    let queued = 0;
    for (const [ref, info] of clips) {
      if (this.textures.exists(ref)) continue;
      this.load.spritesheet(ref, info.url, { frameWidth: info.w, frameHeight: info.h });
      queued++;
    }
    if (queued === 0) return readContacts();
    this.load.once(Phaser.Loader.Events.COMPLETE, readContacts);
    this.load.once(Phaser.Loader.Events.COMPLETE, torchCopies);
    if (!this.load.isLoading()) this.load.start();
  }

  /** What the player does now shows this sheet: where it is still on its way it goes ahead of the ones nobody asked for. Standing idle asks for nothing; `held` as in `SheetQueue.press`. */
  private pressSheet(doing: string, key: string, held = false): void {
    if (doing !== 'idle' && !this.textures.exists(key)) this.sheets()?.press(key, held);
  }

  /**
   * Plays the kit's clip for a verb on the player's figure, in the way it faces, at the clip's own frame time (clips.ts has the
   * one rule for how long). True when the kit has one; with none the figure keeps today's walk sheet or code-drawn motion, and
   * a clip still playing is dropped, so a verb with no art never shows the last one's.
   */
  private playClip(verb: ClipVerb, lasts?: number, stretch = false, tool?: string): boolean {
    const s = this.session;
    const race = s?.state.player.race;
    if (!s || !race || this.falling) return false;
    // a clip with several takes plays one at random each time it begins
    const roll = Math.random();
    const work = verb === 'fell' || verb === 'quarry' || verb === 'fish';
    const look = work ? walkLookSheet(this.b, s.state, window.location.search) : undefined;
    const named = look ? clipFor(this.b.sprites as ClipSprites, verb, race, s.facing, roll, look) : undefined;
    const found = named && this.textures.exists(named.key) ? named : clipFor(this.b.sprites as ClipSprites, verb, race, s.facing, roll);
    if (named && !this.textures.exists(named.key)) this.pressSheet(verb, named.key);
    if (!found || !this.textures.exists(found.key)) {
      if (found) this.pressSheet(verb, found.key);
      this.figure.stop(); // a sheet still on the way keeps today's motion, as with no clip
      this.workTool?.hide();
      if (DEFERRED_CLIPS.has(verb)) {
        this.restLoop = undefined;
        this.faceFrame();
      }
      return false;
    }
    const held = work && found.handTool ? tool : undefined;
    const begun = held === undefined ? this.time.now : s.tick;
    // a unit of work that begins while a bite's clip plays goes on under it
    if (this.figure.covering && this.auto && verb === VERB_OF_AUTO[this.auto.kind]) this.figure.startBelow(found, begun, lasts, stretch, held);
    else this.figure.start(found, begun, lasts, stretch, held);
    this.drawClip(this.time.now);
    return true;
  }

  /**
   * A wolf's bite on a player who stands: the body plays the kit's hit clip once, the way it faces. It never holds the player: a step or a
   * turn ends it at once, and a body on the move keeps its walk or run. A strike, a throw or a jump under way plays on, and so does the last
   * bite's clip (no restart); an idle clip is replaced, and work goes on under it. Display only.
   */
  private bittenClip(): void {
    const s = this.session;
    const race = s?.state.player.race;
    if (!s || !race || !RICH.motion || !this.figureIsClipFigure(s)) return;
    if (this.falling || this.hop || this.hopAsked || this.lifting || this.body.moving || this.holdsLarge()) return;
    const sprites = this.b.sprites as ClipSprites;
    const playing = this.figure.current;
    const verb = playing && sprites[playing.key]?.clip?.verb;
    const work = this.auto !== null && verb === VERB_OF_AUTO[this.auto.kind];
    if (playing && !work && verb !== 'idle') return;
    const found = clipFor(sprites, 'hit', race, s.facing, Math.random());
    if (found) this.pressSheet('hit', found.key);
    if (!found || !this.textures.exists(found.key)) return;
    if (this.auto) this.figure.cover(found, this.time.now);
    else this.figure.start(found, this.time.now);
    this.bitten = { found, facing: s.facing };
    this.drawClip(this.time.now);
  }

  /** The frame of the clip under way, drawn last in the frame so it wins over the stance, the blink and the work pose; a clip over puts the stance back. */
  private drawClip(now: number): void {
    // a body that walks is no longer in the clip: the walk draws it. An action that holds her feet keeps its clip: pressed on the move, her body still counts as walking until the next frame's walk
    if (this.body.moving && this.figure.active && !this.feetHeld()) this.figure.stop();
    // a turn on the spot is the player's answer too: the bite's clip gives way to it
    if (this.bitten && (this.figure.current !== this.bitten.found || this.session?.facing !== this.bitten.facing)) {
      const turned = this.figure.current === this.bitten.found;
      this.bitten = undefined;
      if (turned) {
        this.figure.uncover();
        if (!this.figure.active) this.faceFrame();
      }
    }
    if (!this.figure.active) return this.workTool?.hide();
    const shown = this.figure.frameAt(now, this.session?.tick, this.auto?.pending);
    if (!shown) {
      this.workTool?.hide();
      return this.faceFrame();
    }
    this.showPlayer(shown.found.key, shown.frame, shown.found.flip);
    if (shown.tool && this.auto && !this.falling) {
      (this.workTool ??= new WorkToolView(this, this.b, this.hazeCut)).show(shown.tool.item, shown.tool.hand, this.player);
    } else this.workTool?.hide();
  }

  /**
   * One frame of the valley's fight: the host (fight-on.ts) steps the kernel's fight over a private copy of her state, and what it tells goes
   * through the layers a told fight reaches: the blow's sound and flash, her clip, the words and the bar. The wolf's bite is the hazard's own (drawn
   * as today), not the fight's. Display only: her saved state is never written.
   */
  private fightFrame(s: GameSession): void {
    const fo = this.fightOn;
    if (!fo) return;
    const events = fo.frame(s.state, s.tick);
    if (events.length === 0) return;
    const now = performance.now();
    this.hitBeat(events);
    this.fightClips(events);
    this.fightEffects(events);
    this.fightWords.play(events, now);
    this.foeBars.play(events, now);
    for (const e of events) if (e.e === 'foe_fall') this.wolfCollapse(e.foe);
  }

  /**
   * A felled wolf goes down and stays (game feel mend 10): the kit holds no fall frames for it, so a copy of its drawn frame sinks onto its feet in
   * 120 ms (three frames at 25 a second), lies darkened and still for 1.1 s, then fades over 500 ms. Under reduced motion it lies as it was and fades.
   * Its hazard is shut on this copy right after, which hides the sprite itself; the copy is the body.
   */
  private wolfCollapse(id: string): void {
    const h = this.hazards.find((x) => x.rule?.id === id);
    const spr = h?.spr;
    if (!h || !spr?.visible) return;
    const ghost = kitSprite(this, spr.x, spr.y, spr.texture.key, spr.frame.name).setOrigin(spr.originX, spr.originY).setScale(spr.scaleX, spr.scaleY).setFlip(spr.flipX, spr.flipY).setDepth(spr.depth);
    const reduced = document.documentElement.dataset.motion === 'reduced';
    // the live wolf goes on this very frame, its eye and glow with it: the copy is the one wolf from here on
    spr.setVisible(false);
    h.eyes?.setVisible(false);
    h.halo?.setVisible(false);
    h.gaze?.setVisible(false);
    const done = (): void => void ghost.destroy();
    const lie = reduced ? 0 : 120;
    if (!reduced) {
      this.tweens.add({ targets: ghost, scaleY: spr.scaleY * 0.4, scaleX: spr.scaleX * 1.08, duration: lie, ease: 'Quad.easeIn' });
      ghost.setTint(0x8a8a8a);
    }
    this.tweens.add({ targets: ghost, alpha: 0, delay: lie + 1100, duration: 500, onComplete: done });
  }

  /** The player's figure answers each outcome of the fight (#726) with the clip of its kind: display only, the kernel has already told it. */
  private fightClips(events: readonly GameEvent[]): void {
    for (const e of events) {
      if (!('striker' in e)) continue;
      const verb = verbOfOutcome(e);
      if (verb && this.playClip(verb) && verb === 'strike') this.landStrike(blowOf(e, RICH.motion)?.stopMs ?? 0);
    }
  }

  /** The work pose: arm up (frame 0) or down on the thing (frame 1). Falls back to a bob when the art is missing. */
  private workFrame(down: boolean): void {
    const s = this.session;
    if (!s) return;
    // a tool has its own swing when the art has one, the axe swing otherwise
    let found = { key: '', flip: false };
    for (const pose of this.auto ? POSES[this.auto.kind] : ['work']) {
      found = this.playerFrame(s.facing, pose);
      if (found.key) break;
    }
    const { key: k, flip } = found;
    if (!k) return this.faceFrame(down ? 0 : 2);
    this.showPlayer(k, down ? 1 : 0, flip);
  }

  /** Redraw what depends on the state: bridges, camp, plants, dig spots. */
  refresh(): void {
    const s = this.session;
    if (!s) return;
    const p = shownOf(s).player;
    if (this.layingFire && !p.bag[this.layingFire.item]) this.cancelLayingFire();
    for (const [id, art] of this.restoreArt) {
      const r = this.b.restores[id]!;
      const done = p.restored.includes(id);
      for (const img of art) {
        retex(img, this.restoreRef(done ? r.after : r.before, (img.getData('side') as string | undefined) ?? ''));
        img.setVisible(restoreArtShown(img.getData('covered') === true));
      }
    }
    app.painted?.placesRestored(clearedKeys(this.b.restores, p));
    app.painted?.hearthBuilt(p.camp.some((id) => this.b.camps[id]?.slot === 'fire' && !this.ringFires.has(id)));
    const markers = campMarkers(this.b.camps, p.camp);
    for (const [id, img] of this.campArt) {
      const built = p.camp.includes(id);
      const hidden = !built && !markers.has(id);
      // a painted ring is its own mark: it stands empty, and a flame that gives no light and no smoke never burns in it. The kit's fire, with its stones, is never seen there
      // (at no opacity: the light and the smoke of the built one still stand by it)
      if (!this.ringFires.has(id)) {
        this.tweens.killTweensOf(img);
        img.setAlpha(built ? 1 : hidden ? 0 : 0.3);
        if (!built && !hidden) this.tweens.add({ targets: [img], alpha: 0.6, duration: 800, yoyo: true, repeat: -1 });
      }
      const cycle = this.campCycles.get(id);
      if (cycle) {
        cycle.active = built;
        if (!built && cycle.frame !== 0) {
          cycle.frame = 0;
          img.setFrame(0);
        }
      }
      const embers = this.embers.get(id);
      const wild = this.ringFires.get(id)?.wild;
      if (embers) this.setEmitting(embers, built && !wild);
      if (wild && (!built || !RICH.motion)) {
        wild.sparks.clear();
        for (const spark of wild.images) spark?.setVisible(false);
      }
      if (!built || !RICH.motion) this.campFireAir.get(id)?.smokeDraw?.setVisible(false);
      if (built) this.campLit.add(id);
      else this.campLit.delete(id);
      const glow = this.campGlows.get(id);
      if (glow) glow.lit = built;
      const light = this.campLights.get(id);
      if (light) light.on = built;
    }
    this.refreshNodes();
    this.refreshFires(s);
    (this.piles ??= new Piles(this, this.b, DEPTH.dig, DIG_SPOT_SPRITE)).refresh(s.state);
    if (p.pile || this.fireLogs) this.laidFireLogs().refresh(p.pile, p.pile && this.fireRingFoot(p.pile.at));
    this.stoneLayer().refresh(s.state, s.tick);
    const owns = this.torchOwned;
    if (owns && !this.torchWas) this.warmTorch();
    this.torchWas = owns;
    // the sheet she stands in changes the moment the torch comes to her hand or leaves it
    const holds = this.torchHeld;
    if (holds || this.torchShown) this.torchDress();
    this.torchShown = holds;
    (this.carcasses ??= new CarcassLayer(this, this.b)).refresh(shownOf(s), s.tick);
    (this.snares ??= new SnareLayer(this, DEPTH.flat + 0.2, this.noCast)).refresh(s.state);
    (this.packs ??= new PackLayer(this, this.b)).refresh(s.state, s.tick, this.fellAfterHop?.pack);
  }

  private ready(s: GameSession, id: string): boolean {
    if (this.appearing.has(id)) return s.appears(id);
    return (s.state.nodes[id]?.readyAt ?? 0) <= s.tick;
  }

  airZones(): AirNow['zones'] {
    return this.zones;
  }

  /**
   * The painted page tells the level of its drops each frame (-1: none, the day's level is heard): the rain bed follows the same eased level the drops are drawn by,
   * so the sound and the drops rise and fall together. `strength` is that rain on the scale the drops are drawn by, up to the downpour: what the rain sounds like. A level not told for half a second (the page stopped stepping) is dropped.
   */
  hearRain(level: number, strength = level): void {
    this.rainHeard = level;
    this.rainStrength = strength;
    this.rainHeardAt = this.time.now;
    if (level >= 0) sound.rain(strength, this.room !== undefined);
    else sound.rainOff(this.rainNow);
  }

  rainAir(): number {
    return rainAir(this.room, this.rainNow);
  }

  /** The clock the wet ground reads the rain by (painted-wet.ts). */
  rainTick(): number {
    return app.session?.tick ?? 0;
  }

  /** The rain of a game day over a tile's region, for the wet ground; undefined where and when nobody knows it (a day from before the world's sky, in a server's game). */
  rainOn(day: number, x: number, y: number): readonly Fall[] | undefined {
    const s = app.session;
    if (!s) return undefined;
    const here = day === Math.floor(s.tick / this.b.params.day_length_ms) && regionOf(this.b, x, y) === regionOf(this.b, s.pos[0], s.pos[1]);
    const sky = this.skyForce ?? this.air.wordOn(day, x, y, s.state) ?? s.skyOn?.(day, [x, y]) ?? (here ? s.sky() : undefined);
    return sky === undefined ? undefined : this.air.fallsOn(day, sky, x, y, s.state, !!this.skyForce);
  }

  /**
   * The rain as it falls on a fire, 0 to 1: the live strength of the painted page's drops, the number the rain's own sound follows, so a flame, its steam and its hiss come and go with
   * the drops and not with the day's word for them (about 4 s apart). Where no painted drops fall (the classic door, `?hold=air`) it is the day's.
   */
  rainOnFires(): number {
    return app.painted && !app.painted.hold.has('air') ? Math.max(0, this.rainHeard) : rainAnswer(this.rainAir());
  }

  /** The night pool's lights as it laid them last frame, none by day: a streak of rain that falls near one is lit by it (painted-rain.ts). */
  rainLights(): readonly { x: number; y: number; radius: number; strength: number }[] {
    return this.pool?.lastLights ?? NO_LIGHTS;
  }

  /** What a drop leaves where it lands at a world point: the mark of the ground's tag (`LANDING`), none where the ground takes none or off the map. */
  rainKindAt(x: number, y: number): Landing | undefined {
    const m = this.b.map;
    const tag = m.legend[m.ground[Math.floor(y / T)]?.[Math.floor(x / T)] ?? '']?.tag;
    return tag === undefined ? undefined : LANDING[tag];
  }

  airSources(out: AirSource[] = []): AirSource[] {
    out.length = 0;
    if (!RICH.motion) return out;
    const flicker = !!this.flicker;
    const lean = this.fireAnswers ? 0 : fireWind(this.time.now);
    airSources(out, flicker, this.fireAnswers, lean, this.cameras, fireInView,
      this.fires, this.campLit, this.campFireAir, this.ringFires);
    if (this.burntPlaces?.wisps.length) out.push(...this.burntPlaces.wisps);
    return out;
  }

  /** Switch the plate and the kit stages on the same refresh, about the plate's trunk foot. */
  private refreshPaintedTrees(s: GameSession): void {
    const painted = app.painted;
    if (!painted || !this.paintedNodes.size) return;
    const nodes = s.state.nodes;
    if (this.paintedNodeState !== nodes) {
      this.paintedNodeState = nodes;
      for (const id of this.paintedNodes.keys()) {
        if ((nodes[id]?.readyAt ?? 0) > s.tick) this.paintedRegrowing.add(id);
      }
    }
    for (const id of this.paintedRegrowing) {
      if (this.held.has(id)) continue;
      const own = this.paintedNodes.get(id)!;
      const node = nodes[id];
      const r = this.b.resources[this.b.instances[id]!.source]!;
      const standing = drawingAt(this.b, id) ?? r.sprite;
      const [x, y] = own.foot;
      const height = painted.treeHeight(...own.tile)!;
      const stump = emptyOf(r, standing);
      const [sapling] = r.growth ?? [];
      // where the land has its own oak, the stump and the sapling are cut from it
      const drawn = (key: string): string => painted.oakStage(key, x, y, own.tile)?.ref ?? key;
      const stumpHeight = stump ? Math.min(this.growthHeight(drawn(stump)), height) : height;
      const saplingHeight = sapling ? Math.min(this.growthHeight(drawn(sapling)), height) : height;
      const look = paintedGrowth(r, node, s.tick, standing, height, saplingHeight, stumpHeight);
      painted.growTree(...own.tile, look.size, look.cover, look.birds);
      let img = this.nodes.get(id);
      const pose = look.pose;
      if (!pose) {
        if (img) {
          this.nodes.delete(id);
          painted.untrackNodeDraw(img);
          this.cast?.remove(img);
          img.destroy();
        }
        if (look.size === 1 && (node?.readyAt ?? 0) <= s.tick) this.paintedRegrowing.delete(id);
        continue;
      }
      const stage = painted.oakStage(pose.sprite, x, y, own.tile);
      const ref = stage ? stage.ref : painted.nodeSkin(id, pose.sprite, x, y, true);
      const changed = !img || img.texture.key !== ref;
      if (!img) {
        img = kitSprite(this, x, y, ref).setDepth(y);
        this.nodes.set(id, img);
        this.cast?.add(img, 'standing', 'drawn');
        painted.mistNode(img);
      } else if (changed) retex(img, ref);
      if (changed) {
        const { bottom, h } = standingRows(img.texture);
        if (stage) img.setOrigin(stage.x, stage.y).setFlipX(stage.flip);
        else img.setOrigin(0.5, (bottom + 1) / h);
        setRel(img, 1);
        painted.trackNodeDraw(img);
      }
      const current = this.growthHeight(img.texture.key, img.texture);
      const previous = pose.previous === pose.sprite ? current : Math.min(this.growthHeight(drawn(pose.previous)), height);
      const target = Math.min(current, height);
      const size = growthSize(previous, target, pose.progress) * target / current;
      setRel(img, size);
      const caster = this.cast?.of(img);
      if (caster) {
        caster.enabled = pose.sprite !== stump;
        caster.growthScale = size === 1 ? undefined : growthStep(size);
      }
    }
    if (this.paintedSeatsDirty) {
      this.paintedSeatsDirty = false;
      this.wild?.refreshTreeShelter();
      this.refreshPaintedPerches?.();
    }
  }

  private growthHeight(ref: string, texture = this.textures.get(ref)): number {
    const { top, bottom } = standingRows(texture);
    return Math.max(1, bottom - top + 1) * baseScale(ref);
  }

  private refreshNodes(): void {
    const s = this.session;
    if (!s) return;
    this.refreshPaintedTrees(s);
    const hour = hourOf(this.b, s.tick);
    for (const [id, img] of this.nodes) {
      if (this.held.has(id)) continue;
      if (this.appearing.has(id)) {
        // it fades in while its condition holds, and out once it is taken or the condition ends
        const want = this.ready(s, id) ? 1 : 0;
        img.setAlpha(Math.abs(want - img.alpha) < 0.02 ? want : img.alpha + (want - img.alpha) * 0.5);
        continue;
      }
      if (this.paintedNodes.has(id)) continue;
      const ready = this.ready(s, id);
      const r = this.b.resources[this.b.instances[id]!.source]!;
      const inHours = !r.hours || (r.hours[0] < r.hours[1] ? hour >= r.hours[0] && hour < r.hours[1] : hour >= r.hours[0] || hour < r.hours[1]);
      // a gathered node is faded, the way over it open, and still stands: at every stage it sorts as a prop does, a tree to fell by its drawn foot (prop-depth.ts resourceRow), so a body behind it is covered
      const standing = drawingAt(this.b, id) ?? r.sprite;
      const node = s.state.nodes[id];
      const pose = r.growth_days !== undefined ? growthPose(r, node, s.tick, standing, false) : undefined;
      const wasGrowing = img.getData('growing') === true;
      const finishedGrowing = wasGrowing && !pose;
      if (wasGrowing !== !!pose) img.setData('growing', !!pose);
      const look = pose ? { sprite: pose.sprite, alpha: 1, flat: false } : nodeLook(r, (node?.readyAt ?? 0) - s.tick, standing);
      // the texture is set only when it changes, so a frame the sway picked stays
      // on a painted land the tree kinds stand in the painting's own colours (painted-bark.ts): the picture the state asks for, in the tree's own tone
      const stage = r.growth && app.painted?.oakStage(look.sprite, img.x, img.y);
      let ref = stage ? stage.ref : app.painted?.nodeSkin(id, look.sprite, img.x, img.y, pose !== undefined) ?? look.sprite;
      // a plant with a sheet of hours closes (bloom.ts) where another is only see-through; gathered, it looks as any other
      const sheet = r.hours ? r.sprite_hours : undefined;
      let frame: number | undefined;
      if (sheet) {
        const frames = this.b.sprites[sheet]?.frames ?? 1;
        const inst = this.b.instances[id]!;
        const at = this.blooms.frame(id, inHours, frames, inst.x, inst.y - firstRow(this.b.map), (next) => {
          if (this.ready(s, id) && !this.held.has(id)) {
            retex(img, sheet, next);
            app.painted?.trackNodeDraw(img);
          }
        });
        // open and still, it is the drawing itself
        if (ready && at < frames - 1) [ref, frame] = [sheet, at];
      }
      const changed = img.texture.key !== ref || (frame !== undefined && String(img.frame.name) !== String(frame));
      if (changed) retex(img, ref, frame);
      if (stage && (changed || img.originX !== stage.x || img.originY !== stage.y || img.flipX !== stage.flip)) {
        img.setOrigin(stage.x, stage.y).setFlipX(stage.flip);
      }
      let size = 1;
      if (pose && pose.previous !== pose.sprite) {
        // the heights of the pictures as drawn: where the land has its own oak, a young stage wears it
        const previous = (r.growth && app.painted?.oakStage(pose.previous, img.x, img.y)?.ref) || pose.previous;
        size = growthSize(this.growthHeight(previous), this.growthHeight(img.texture.key, img.texture), pose.progress);
      }
      // Register the full size once per texture so a growing crown cannot move beyond its cull bounds.
      if ((pose && changed) || finishedGrowing) setRel(img, 1);
      if (changed) app.painted?.trackNodeDraw(img);
      if (pose) setRel(img, size);
      if (pose || finishedGrowing) img.setData('size', size);
      if (pose || finishedGrowing) this.kitFeet?.setGrowth(id, pose?.sprite, size, node?.readyAt);
      const rise = rowRise(id, (this.kitBelow.get(trunkRef(r, standing, look.sprite)) ?? 0) * size);
      img.setAlpha(!look.flat && ready && !inHours && !sheet ? 0.55 : look.alpha).setDepth(propDepth(baseName(look.sprite), r.solid === true, resourceRow(r.solid === true, img.y, rise * (T / ART_PX)), DEPTH.flat));
      const caster = this.cast?.of(img);
      if (caster) {
        caster.enabled = ready || (pose !== undefined && pose.sprite !== emptyOf(r, standing));
        if (pose || finishedGrowing) caster.growthScale = size === 1 ? undefined : growthStep(size);
      }
    }
    const reach = hintDistance(this.b, s.state);
    for (const [id, img] of this.digs) {
      if (this.held.has(id)) continue;
      const inst = this.b.instances[id]!;
      const d = Math.max(Math.abs(inst.x - s.pos[0]), Math.abs(inst.y - s.pos[1]));
      // a start's own spot shows to that start alone, until it is dug
      const want = d > reach || !spotOpen(this.b, s.state, id) ? 0 : this.ready(s, id) ? 1 : 0.3;
      img.setAlpha(img.alpha + (want - img.alpha) * 0.5);
    }
  }

  // ------------------------------------------------------------ frame loop

  override update(time: number, delta: number): void {
    if (!this.built) return;
    if (this.followEaseUntil > 0) {
      const cam = this.cameras.main;
      if (this.time.now < this.followEaseUntil) cam.setLerp(followLerp(delta), followLerp(delta));
      else { cam.setLerp(1, 1); this.followEaseUntil = 0; }
    }
    this.worldAir.swayFog(time);
    this.animate(time, delta);
    this.worldAir.bakeNextCloud(this.session, this.cloudDay);
    if (this.stream) this.stream.update(this.player ? Math.floor(this.player.x / T) : 0, this.player ? Math.floor(this.player.y / T) : 0);
    const at = this.stream?.centre;
    this.chunks?.update(this.cameras.main.worldView, at ? `${at.cx},${at.cy}` : '');
    if (this.chunks && !this.warmed) this.warmGround();
    this.placeLabels();
    const s = this.session;
    if (!s || !s.started) {
      app.painted?.stepAirAndRain?.(time);
      sound.crackle(0);
      sound.bed('fire', 0);
      sound.hiss(0);
      this.attract(delta);
      return;
    }
    // the world keeps the wall clock, as the 3D door does. Phaser's delta is not it: for 120 frames after the game starts
    // or the page regains focus it is held to 16.7 ms, and a frame over 200 ms counts as an older, shorter one. A desktop
    // view under software GL draws ~9 frames a second, so the world crawled at a sixth of its speed (DECISIONS.md, 2026-10-18)
    // A capped game step includes the time from screen callbacks that did not draw.
    const real = this.holdWake(s) ? 0 : Math.min(LONGEST_FRAME_MS, frameTime(this.game.loop));
    s.advance(real);
    app.painted?.afterAdvance(s.tick);
    this.fightFrame(s);
    const clears = this.worldAir.drawMist(this.b, s, real);
    this.placeSmoke(s, clears, time);
    this.placePredators(s);
    if (this.wild) {
      // the air is read on a slower beat, after this: animals met for the first time, or after a night slept through, are where the weather of now has them, not the last one read
      if (this.wild.behind(s.tick)) this.air.read(s, this.skyForce, this.cloudForce);
      this.wild.update(s.state, { face: DIRS[s.facing], gait: this.gaitNow, asleep: false, rain: Math.round(this.air.now.rain * 1000) }, s.tick, this.time.now);
    }
    this.refreshIn -= real;
    if (this.refreshIn <= 0) {
      this.refreshIn = 250;
      this.refreshNodes();
      this.refreshFires(s);
      // a thrown stone that has been out its time goes home with no step to say so
      this.stones?.refresh(s.state, s.tick);
      // a carcass the spoiling has made smaller goes with no step to say so
      this.carcasses?.refresh(shownOf(s), s.tick);
      // a pack whose game day is over goes the same way
      this.packs?.refresh(s.state, s.tick, this.fellAfterHop?.pack);
      this.shadeFor(s);
      const wind = app.painted?.gustAtPlayer() ?? gustAt(this.body.x, this.body.y, time / 1000) / 2;
      this.fireside = firesideAt(this.b, shownOf(s), s.tick, s.pos);
      const nature = natureAt(this.b, s.tick, this.body.x / ART_PX, this.body.y / ART_PX, this.cloudDay < 0 ? 1 : this.air.now.cloud, app.painted?.houseDawn(), nearestHunter(this.hearingSpot(), this.threats(s)), this.trees);
      nature.hush = this.air.now.hush;
      nature.recovery = this.air.now.recovery;
      sound.weather(this.rainHeard >= 0 && this.time.now - this.rainHeardAt < 500 ? this.rainStrength : this.rainNow, wind, this.room !== undefined, nature, this.air.windStrength);
      if (this.nightBell.strikes(s.tick, this.b.params.day_length_ms)) {
        this.bellAt = this.time.now;
        sound.nightBell();
      }
      if (s.started) sound.stepsAhead(this.b, () => app.painted?.deferredDone() ?? true);
      if (nature.hunter < FIGHT_NEAR) sound.near('swing', 'blow', 'snap');
      this.showSignatures(s);
      this.hearPlace(s);
      this.hearWild(nature);
    }
    const flash = sound.storm(seedOf(this.b.map.id), s.tick, this.air.now.charge, this.room !== undefined, app.perf?.settings, s.paused ? undefined : this.hearThunder, this.air.strikes, this.air.moving ? this.night : undefined);
    this.strikeWatch.see(flash, this.clockMs);
    if (sound.thunders !== this.thunders) {
      this.thunders = sound.thunders;
      this.townspeople.thunderAt = this.clockMs;
      if (this.strikeWatch.near(this.clockMs)) this.room?.nearThunder();
    }
    this.room?.setFlash(flash);
    if (this.grade) this.grade.setFlash(flash);
    else {
      // Fold the light into the existing hour tint, including on the canvas renderer.
      const shade = this.light ? 0 : shadeAt(this.night);
      const { alpha, white } = flashOnTint(shade, flash);
      const lift = (channel: number) => Math.round(channel + (255 - channel) * white);
      this.shade.setFillStyle(Phaser.Display.Color.GetColor(lift(0x17), lift(0x2a), lift(0x52)), alpha).setVisible(alpha > 0);
    }
    this.stepEndsWork(s);
    this.walk(s, this.hopFrame(s, real));
    if (this.kept.waits) this.playKept(s, real);
    // she stands already, and the walk draws her no more: the jog's lift runs out by itself
    if (this.bobEnds.running && !this.falling) this.standOnFeet();
    this.releaseStones(this.time.now);
    this.stones?.frame(this.time.now);
    this.packs?.frame(this.time.now);
    this.chargeFrame(s);
    if (this.risingFires.size > 0) this.riseFires(s.tick);
    if (this.fireAnswers && RICH.motion) this.answerFires(s.tick, time);
    app.painted?.stepAirAndRain?.(time);
    if (app.painted) this.drawPaintedRest(s, time);
    // a gait's shadow lies on the row she stands on, not under a foot in the air
    const herCast = app.painted && this.cast?.of(this.player);
    if (herCast) herCast.ground = app.painted!.gaitGround(this.player);
    if (app.painted?.hold.has('shadow')) this.cast?.hide();
    else if (!this.valleyRests) this.cast?.update(minuteOfDay(this.b, s.tick), this.cameras.main.worldView);
    if (this.light) {
      this.light.noShade = removed(app.painted?.hold, 'hourShade');
      this.light.whole = app.painted?.hold.has('wholelights') === true;
    }
    if (!app.painted && this.light) {
      const lit = !this.falling && this.torchLit && isNight(this.b, s.tick);
      if (lit) {
        const torch = this.classicTorch ??= this.light.add({ kind: 'fire', x: 0, y: 0 });
        torch.x = this.player.x;
        torch.y = this.player.y;
        torch.on = true;
      } else if (this.classicTorch) this.classicTorch.on = false;
    }
    this.light?.update(minuteOfDay(this.b, s.tick), this.cameras.main.worldView, this.player.visible ? { x: this.player.x, y: this.player.y - 8 } : undefined, time, RICH.motion);
    this.worldAir.stepClassicSunDust(this.b, minuteOfDay(this.b, s.tick), this.cloudDay);
    const playerCaster = this.cast?.of(this.player);
    if (playerCaster) playerCaster.enabled = !this.falling && !this.herShadowOff;
    this.dimInCover(s);
    this.stillReports.frame(this.b, s, this.hazards, !this.body.moving && !this.falling, app.ui.blocking);
    this.playSong(s);
    this.torchHoops?.frame(time, this.cameras.main.worldView);
    // her sheet's map is asked for every frame, the pool made or not: the day's sun reads it too (normal-maps.ts), and the day has none until its first dusk
    this.askNormals();
    this.placeNightPools(s);
    this.wakeOwed = this.valleyRests ? VALLEY_WAKE : Math.max(0, this.wakeOwed - 1);
    this.placeHalos(s);
    this.flamesOverPool();
    if (RICH.motion && !app.painted) this.idle(s, time);
    this.workTick(s);
    this.drawFishing(s, time);
    this.drawBusy(s);
    this.drawClip(time);
    this.drawStreak(time);
    this.gripFrame(this.time.now);
    this.placeFlame(time);
    // what was queued is finished though the torch has left the bag: its pictures would wait in memory otherwise
    if (this.torchWas || this.torchLeft) this.torchLeft = torchPump(TORCH_PUMP_MS);
    const air = this.stones?.inAir(s.tick) ?? NO_AIR;
    if (s.state.player.torches || air.length || this.lyingTorches?.any) {
      (this.lyingTorches ??= new LyingTorches(this, DEPTH.dig, this.light, app.painted !== undefined))
        .frame(s.state, s.tick, time, this.night > 0.15 ? this.fireNightDepth() + 1 : undefined, this.torchLanded, air);
    }
    this.updatePrompt(s);
    this.haunt(s, time);
  }

  /**
   * Everything that moves by itself, on the wall clock so it goes on through menus:
   * frames stepping, blinks, glow flicker, the dapple drifting, the emit zones
   * following the camera, birds now and then. Empty lists cost nothing.
   */
  /** the wind at the hour now: the painted door's own when it is mounted; none on the classic door, which sways by its own gust (richground.ts `GUST`) until the owner moves it to the table's wind */
  private fireInView(x: number, y: number, pad: number): boolean {
    return fireInView(this.cameras, x, y, pad);
  }

  private windAtFire(x: number, y: number): number {
    return app.painted?.windAtWorld(x, y, this.localWind).x ?? 0;
  }

  private readonly fireWindAtHeight = (x: number, y: number, height: number): number =>
    app.painted?.fireWindAtHeight(x, y, height) ?? 0;

  private fireClockOffset = 0;

  /** The world waits behind a menu or a box, and a flame in the view goes on burning at the answer it had: it is a thing that moves by itself (`animate`). */
  private burnOn(time: number): void {
    const rain = this.rainOnFires();
    for (const f of this.fires.values()) if (f.stage !== 'out' && this.fireInView(f.spr.x, f.spr.y, FIRE_SPRITE_PAD)) this.bendFlame(f, f.stage, f.answer, time, f.sheltered ? 0 : this.windAtFire(f.spr.x, f.spr.y), f.sheltered ? 0 : rain, time + this.fireClockOffset);
    for (const [id, ring] of this.ringFires) {
      const camp = this.campFireAir.get(id);
      if (camp && this.campLit.has(id) && this.fireInView(ring.spr.x, ring.spr.y, FIRE_SPRITE_PAD)) this.bendFlame(ring, 'full', camp.answer, time, this.windAtFire(ring.spr.x, ring.spr.y), rain, time + this.fireClockOffset);
    }
  }

  private smokeClockAt = -Infinity;
  private smokeClockNow = 0;
  private smokeClockHeld = false;

  fireSmokeTime(time: number): number {
    const held = !!(this.room || this.session?.paused || app.ui?.blocking || globalThis.document?.hidden);
    if (time !== this.smokeClockAt) {
      if (!Number.isFinite(this.smokeClockAt ?? -Infinity) || time < this.smokeClockAt) this.smokeClockNow = time;
      else if (!held && !this.smokeClockHeld) this.smokeClockNow += time - this.smokeClockAt;
      this.smokeClockAt = time;
      this.smokeClockHeld = held;
    }
    return this.smokeClockNow;
  }

  private answerFires(tick: number, time: number): void {
    this.fireSmokeTime(time);
    if (this.room || this.session?.paused || app.ui?.blocking || globalThis.document?.hidden) {
      this.fireAnswersPaused = true;
      // no rain falls indoors and the answer is not stepped here: the hiss must not play on at its last level (hearPlace reads it)
      for (const f of this.fires.values()) f.answer.hiss = 0;
      if (!this.room && !globalThis.document?.hidden) this.burnOn(time);
      return;
    }
    if (this.fireAnswersPaused) this.resetFireAnswerClocks(true);
    this.fireClockOffset = tick - time;
    const rain = this.rainOnFires();
    const painted = app.painted;
    const air = this.air?.now;
    const state = this.session && shownOf(this.session);
    for (const [id, f] of this.fires) {
      const { x, y } = f.spr;
      const near = this.fireInView(x, y, AIR_SOURCE_PAD + FIRE_SPRITE_PAD);
      if (!painted && f.smoke && f.smoke.active !== near) {
        f.smoke.setActive(near);
        if (!near) f.smoke.killAll();
      }
      if (f.stage === 'out') {
        if (f.wild && !f.stageRise.rising) {
          f.wild.air.strength = FIRE_STRENGTH_LIT;
          f.wild.lastStrengthAt = time;
        }
        const wet = f.sheltered ? 0 : rain;
        const age = tick - f.smokeOutAt;
        const elapsed = tick - f.answerAt;
        // Only spend rain on a fire that still smokes. Keep the cooling it added when the sky clears.
        if (age + f.smokeWetAge < FIRE_ANSWER_LOOK.smokeOutMs && wet > 0) {
          const faster = FIRE_ANSWER_LOOK.smokeOutMs / FIRE_ANSWER_LOOK.smokeOutRainMs - 1;
          // by the frame, never a whole gap: how long it rained before this reading (a loaded game, a visit indoors) is not known
          f.smokeWetAge += Math.max(0, Math.min(age, elapsed, RAIN_STEP_MS)) * wet * faster;
        }
        let wind = 0;
        if (f.answer.smokeAmount > 0 || age + f.smokeWetAge < FIRE_ANSWER_LOOK.smokeOutMs) {
          wind = near && !f.sheltered ? this.windAtFire(x, y) : 0;
          fireAnswer(f.answer, 0, wind, wet, Infinity, elapsed, age + f.smokeWetAge);
          f.answerAt = tick;
        }
        this.answerFireSmoke(f, wet, time, age + f.smokeWetAge, Infinity, wind);
        continue;
      }
      if (!near) {
        f.smokeDraw?.setVisible(false);
        continue;
      }
      const a = f.answer;
      const wind = f.sheltered ? 0 : this.windAtFire(x, y);
      const wet = f.sheltered ? 0 : rain;
      if (f.wild && state) {
        const burn = fireOf(state, id);
        const fuel = Math.min(this.b.params.fire.cap, Math.max(0, ((burn?.until ?? tick) - tick) / logMsOf(this.b, state, id)));
        const strength = fireStrength(fuel);
        f.wild.air.strength = easeStrength(f.wild.air.strength, strength, time - f.wild.lastStrengthAt);
        f.wild.lastStrengthAt = time;
        f.wild.source.fedAt = f.fedAt;
        f.wild.source.sinceFeed = tick - f.fedAt;
      }
      const sinceFeed = tick - f.fedAt;
      fireAnswer(a, f.stageRise.shown.loop, wind, wet, sinceFeed, tick - f.answerAt);
      f.answerAt = tick;
      this.bendFlame(f, f.stage, a, time, wind, wet, tick);
      if (f.flame.visible && (!painted || keptInPainted.has(f.flame)) && this.fireInView(x, y, FIRE_SPRITE_PAD)) {
        f.flame.setScale(f.flame.scaleX, f.baseY * tongueBreath(time, f.phase) * answeredHeight(a)).setRotation(a.flameLean);
      }
      this.answerFireSmoke(f, wet, time, -1, sinceFeed, wind);
      if (!painted) {
        // Only these soft images can change strength without dirtying the light layer or the painted pool.
        const wood = (f.life?.fuelLevel ?? 0) / FLAME_LEVELS;
        if (f.light) f.light.wood = wood;
        else f.nightLight.setAlpha(f.stageRise.shown.nightLight * this.night * a.lightStrength * (1 + 0.55 * wood));
        // animate() writes the glow's alpha afresh each frame before this multiply, so it never compounds
        if (f.glow) f.glow.img.setAlpha(f.glow.img.alpha * a.lightStrength);
      }
    }
    for (const id of this.campLit) {
      const camp = this.campFireAir.get(id);
      if (!camp) continue;
      const [smoke, ember] = camp.sources;
      if (!this.fireInView(smoke.x, smoke.ground, AIR_SOURCE_PAD + T)) {
        camp.smokeDraw?.setVisible(false);
        continue;
      }
      const a = camp.answer;
      const wind = this.windAtFire(smoke.x, smoke.ground);
      fireAnswer(a, 1, wind, rain, Infinity, tick - camp.answerAt);
      camp.answerAt = tick;
      smoke.drift = a.smokeLean;
      smoke.gain = a.smokeAmount;
      smoke.steam = a.steam;
      ember.gain = a.embers;
      const ring = this.ringFires.get(id);
      const legacy = this.embers.get(id);
      if (ring?.wild && legacy) legacy.emitting = false;
      else if (!painted) legacy?.setAlpha(a.embers);
      if (ring) {
        // a ring's camp fire keeps no burn: it stands at one log, and climbs there as it is lit
        if (ring.wild) ring.wild.air.strength = Math.min(1, ring.stageRise?.shown.loop ?? 1);
        this.bendFlame(ring, 'full', a, time, wind, rain, tick);
      }
      const plume = smoke.fireSmoke;
      if (plume) {
        plume.rain = rain;
        plume.lean = wind;
        plume.windAtHeight = painted ? this.fireWindAtHeight : undefined;
        plume.hearthX = smoke.x;
        plume.hearthY = smoke.ground;
        plume.air = air ?? plume.air;
        plume.heat = 1;
        if (ring?.life) {
          plume.flame = ring.life.heat;
          plume.sink = ring.life.sink;
        }
        plume.depth = this.fireDark > 0.15 ? this.fireNightDepth() + 0.39 : smoke.ground + 0.005;
        if (ring?.pv?.visible) {
          this.rootSmoke(ring, ring.pv, plume);
          plume.depth = Math.min(plume.depth, ring.pv.depth - 0.005);
        } else plume.tipRise = undefined;
        if (!painted) camp.smokeDraw = drawFireSmoke(this, camp.smokeDraw, plume, this.night, this.fireSmokeTime(time), smoke.ground);
      }
    }
  }

  /** The smoke leaves from inside the flame: a live one says where its body stands now. */
  private rootSmoke(f: LoopFlame, pv: Phaser.GameObjects.Sprite, plume: FireSmoke): void {
    const live = this.liveOf(f)?.outline;
    plume.x = pv.x + (live ? live.smokeX * pv.scaleX : (f.bendShifts?.[2] ?? 0));
    plume.y = pv.y - pv.scaleY * (live ? live.smokeUp : CAMPFIRE_CUT.row * SMOKE_IN_FLAME);
    plume.tipRise = live && plume.coolAge < 0 && live.smokeTall > 0 ? (live.smokeTall - live.smokeUp) * pv.scaleY : undefined;
    // a fire that is out keeps the plume its last flame left
    if (live && plume.coolAge < 0) {
      plume.seenTall = live.smokeTall * pv.scaleY;
      plume.seenWide = live.seenWide * pv.scaleX;
    }
  }

  private answerFireSmoke(f: Fire, rain: number, time: number, age: number, sinceFeed: number, gust: number): void {
    const plume = f.air[0].fireSmoke;
    if (!plume) return;
    plume.coolAge = age;
    if (age >= SMOKE_DRY_MS && !plume.puffCount) {
      f.smokeDraw?.setVisible(false);
      return;
    }
    const over = this.fireNightDepth();
    const night = this.fireDark > 0.15;
    plume.heat = f.stageRise.shown.loop;
    plume.flame = f.life && age < 0 ? f.life.heat : 0.5;
    plume.sink = f.life && age < 0 ? f.life.sink : 0;
    plume.flare = f.answer.flare;
    plume.rain = rain;
    plume.lean = gust;
    plume.windAtHeight = app.painted && !f.sheltered ? this.fireWindAtHeight : undefined;
    plume.hearthX = f.spr.x;
    plume.hearthY = f.spr.y;
    plume.sinceFeed = sinceFeed;
    plume.air = this.air?.now ?? plume.air;
    plume.x = f.spr.x;
    plume.y = f.spr.y - COLD_FOOT;
    plume.tipRise = undefined;
    plume.depth = !night ? f.baseDepth + 0.005 : over + (f.spr.depth < over ? 0.39 : 0.85);
    // Keep the sorting row while moving the root from the flame into the ash.
    if (f.pv?.visible) {
      this.rootSmoke(f, f.pv, plume);
      if (!night || f.pv.depth > over) plume.depth = Math.min(plume.depth, f.pv.depth - 0.005);
    } else {
      const flame = f.own?.tongue ?? f.flame;
      if (flame.visible) {
        plume.y = Math.min(plume.y, flame.y - flame.displayHeight * SMOKE_IN_FLAME);
        if (!night || flame.depth > over) plume.depth = Math.min(plume.depth, flame.depth - 0.005);
      }
    }
    if (app.painted) return;
    if (this.fireInView(f.spr.x, f.spr.y, 0)) {
      f.smokeDraw = drawFireSmoke(this, f.smokeDraw, plume, this.night, this.fireSmokeTime(time), f.spr.y);
    } else f.smokeDraw?.setVisible(false);
  }

  /**
   * The answer is a transform of the drawn loop and of its night copy: a scale about the line the logs begin on and a bend rooted there (flame-bend.ts). FlameOver keeps its cut
   * keyed to the unanswered frame (flameCopy gives it the answer to undo for the key), so nothing is cut or uploaded again when the flame grows, leans or breathes.
   */
  private bendFlame(f: LoopFlame, stage: FireStage, a: FireAnswer, time: number, wind: number, rain: number, outlineTime: number): void {
    if (!f.pv?.visible) return;
    const wild = f.wild;
    const life = (f.life ??= new FlameLife(wild?.seed ?? 1 + Math.floor(f.phase * 1e6), CAMPFIRE_CUT.bands));
    life.step(time, wind, rain, a.flare, wild?.air.strength);
    const base = this.loopBase(f);
    if (wild && this.fireInView(f.spr.x, f.spr.y, FIRE_SPRITE_PAD)) {
      const { air } = wild;
      air.heat = life.heat;
      air.wind = wind;
      air.tipWind = app.painted && !('sheltered' in f && f.sheltered)
        ? this.fireWindAtHeight(f.spr.x, f.spr.y, (wild.picture?.outline.seenTall || 33) * base * ART_PX / T)
        : wind;
      air.rain = rain;
      air.flare = a.flare;
      air.burnt = f.stageRise?.shown.burnt ?? 0;
      this.drawOpenFire(f, wild, time, outlineTime);
    }
    if (this.liveOf(f)) {
      f.pv.setScale(base).setRotation(0);
      return;
    }
    f.pv.setScale(base * a.flameWidth * (1 + FIRE_ANSWER_LOOK.feedWidth * a.flare) * life.width, base * answeredHeight(a) * loopGrown(f.stageRise) * life.height).setRotation(0);
    const shifts = bendShifts((f.bendShifts ??= []), CAMPFIRE_CUT.bands, a.flameLean + life.sway, CAMPFIRE_CUT.row * f.pv.scaleY, f.pv.scaleX, FIRE_ANSWER_LOOK.bendPower);
    for (let i = 0; i < shifts.length; i++) shifts[i]! += Math.round(life.strays[i]!) * f.pv.scaleX;
    this.placeBands(f);
    const tint = fireTint(f.stageRise?.shown.loop ?? 1).tint;
    this.colourFlame(f.pv, life, CAMPFIRE_CUT.bands - 1, tint);
    for (let i = 0; i < (f.bands?.length ?? 0); i++) this.colourFlame(f.bands![i]!, life, i, tint);
  }

  private readonly sparkAt = newSparkPlace();
  private readonly sparkWind: WindAt = (x, y, out) => app.painted?.windAtWorld(x, y, out) ?? out;

  private drawOpenFire(f: LoopFlame, wild: NonNullable<LoopFlame['wild']>, time: number, outlineTime: number): void {
    const pv = f.pv!;
    const picture = (wild.picture ??= this.effects.liveFlame(wild.seed));
    if (picture?.outline.step(outlineTime, wild.air, picture.wood, f.life!.frame, picture.upload)) {
      if (!this.liveOf(f)) {
        this.dressFlame(f, picture.key, picture);
        this.placeBands(f);
        if (f.logs) this.dressLogs(f.logs, picture.key, picture);
      }
      const tearing = picture.outline.tearY > 0;
      if (tearing && !wild.tearing) wild.tear++;
      wild.tearing = tearing;
    }
    const source = wild.source;
    source.x = pv.x;
    source.y = pv.y - 3 * pv.scaleY;
    source.ground = f.spr.y;
    source.strength = wild.air.strength;
    source.heat = wild.air.heat;
    source.wind = wild.air.wind;
    source.rain = wild.air.rain;
    source.cap = RICH.motionFull ? FIRE_SPARKS_FULL : FIRE_SPARKS_LITE;
    if (picture) {
      source.tear = wild.tear;
      source.tipX = pv.x + picture.outline.seenX * pv.scaleX;
      source.tipY = pv.y - picture.outline.seenTall * pv.scaleY;
    }
    wild.sparks.step(time, source);
    const pixel = 1 / this.cameras.main.zoom;
    for (let i = 0; i < source.cap; i++) {
      const p = wild.sparks.grains[i]!;
      if (time - p.born >= p.life) {
        wild.images[i]?.setVisible(false);
        continue;
      }
      let img = wild.images[i];
      if (!img) {
        img = wild.images[i] = this.add.image(0, 0, FIRE_SPARK_KEY);
        img.vertexRoundMode = 'full';
      }
      sparkPlace(this.sparkAt, p, time, app.painted ? this.sparkWind : undefined);
      const { x, y, alpha, tint } = this.sparkAt;
      const size = p.up ? pv.scaleX : pixel * p.px;
      img.setPosition(x, y).setDisplaySize(size, size).setTint(tint).setAlpha(alpha)
        .setDepth(this.night > 0.15 ? this.fireNightDepth() + 0.9 : f.baseDepth + 0.02).setVisible(true);
    }
    for (let i = source.cap; i < wild.images.length; i++) wild.images[i]?.setVisible(false);
  }

  /** The colour one band of the flame burns in now, shaded from its top to its foot. */
  private colourFlame(part: Phaser.GameObjects.Sprite, life: FlameLife, i: number, tint: number | undefined): void {
    const { top, foot, strong } = flameTint(life, i, bandTint, tint);
    part.setTintMode(strong ? Phaser.TintModes.SCREEN : Phaser.TintModes.MULTIPLY).setTint(top, top, foot, foot);
  }

  /** the tiles of this land's doors into a room (door-leaf.ts roomDoors reads them to find the door drawn there) */
  roomDoorTiles(): [number, number][] {
    return [...this.doors.keys()].map((k) => k.split(',').map(Number) as [number, number]);
  }

  /** A room door's leaf follows her: open while she pushes in and is inside, and after she comes out until she steps off the doorstep; every other door is closed. */
  private tendDoors(): void {
    const doors = app.painted?.doors;
    if (!doors) return;
    const s = this.session;
    if (this.doorOpen && s && !this.entering && !this.room && (s.pos[0] !== this.doorOpen.step[0] || s.pos[1] !== this.doorOpen.step[1])) this.doorOpen = undefined;
    doors.wantOnly(this.doorOpen?.door, this.homeDoor);
  }

  private loopFlame(f: LoopFlame, time: number): void {
    if (!f.pv || !f.pvOn || !RICH.motion || f.wild?.picture) return;
    if (this.fireAnswers && f.life) {
      // one drawing for the whole fire, the one its life came to; its wood is never mirrored
      const { drawing, frame } = f.life;
      const name = String(drawing);
      if (f.pv.frame.name === name && (f.fixedLogs || !f.logs?.visible || f.logs.frame.name === String(frame))) return;
      f.pv.setFrame(drawing);
      if (!f.fixedLogs) f.logs?.setFrame(frame);
      for (const band of f.bands ?? []) band.setFrame(drawing);
      return;
    }
    this.effects.loop(f.pv, 'campfire', time, f.phase * 1000);
    if (!f.fixedLogs && f.logs?.visible) this.effects.loop(f.logs, 'campfire', time, f.phase * 1000);
    for (const band of f.bands ?? []) this.effects.loop(band, 'campfire', time, f.phase * 1000);
  }

  private animate(time: number, delta: number): void {
    this.worldAir.driftAir(time, delta);
    this.tendHomes(delta);
    this.tendDoors();
    app.painted?.update(time, delta);
    this.worldAir.dropHiddenClouds();
    this.stepGrade();
    this.effects.update(time);
    this.townspeople.liveWalker(time);
    for (const f of this.fires.values()) if (f.pvOn && (!this.fireAnswers || this.fireInView(f.spr.x, f.spr.y, T * 2))) this.loopFlame(f, time);
    for (const f of this.ringFires.values()) if (this.fireInView(f.spr.x, f.spr.y, T * 2)) this.loopFlame(f, time);
    const dip = this.dipLanterns();
    for (const b of this.bowls) {
      if (!this.fireInView(b.flame.x, b.flame.y, T * 2)) continue;
      // the bell presses a bowl's flame down as a full rain does
      const bell = dip > 0 && this.bellLamps.some(({ lamp }) => Math.abs(lamp.x - b.post.x) < T && Math.abs(lamp.y - b.post.y) < T) ? dip : 0;
      stepBowl(b, time, RICH.motion, Math.max(bell, this.fireAnswers ? this.rainOnFires() : 0));
      b.flame.setRotation(this.windAtFire(b.flame.x, b.flame.y) * FIRE_ANSWER_LOOK.flameLean);
    }
    if (!this.signBoards.empty) {
      const painted = app.painted;
      const windHeld = painted?.hold.has('wind') === true;
      this.signBoards.step(time, this.cameras.main.worldView, windHeld ? undefined : painted?.wind,
        (painted?.x0 ?? 0) * T, (painted?.y0 ?? 0) * T, RICH.motion && !windHeld,
        !!this.session?.started && !this.room && !sound.muted && !document.hidden,
        this.player.x, this.player.y - T / 2);
    }
    for (const c of this.cycles) {
      // the thread grass reads this: a thing whose frames beat (painted-threads.ts scan)
      if (!c.spr.getData('cycled')) c.spr.setData('cycled', true);
      if (c.clock) {
        if (!c.active) continue;
        const frame = c.clock.frame(time) % (this.b.sprites[c.spr.texture.key]?.frames ?? 1);
        if (frame !== c.frame) c.spr.setFrame((c.frame = frame));
        continue;
      }
      if (!c.active || time < c.next) continue;
      c.next = time + c.min + (c.max > c.min ? Math.random() * (c.max - c.min) : 0);
      const frames = this.b.sprites[c.spr.texture.key]?.frames ?? 1;
      if (frames < 2) continue;
      c.frame = (c.frame + 1) % frames;
      c.spr.setFrame(c.frame);
    }
    this.clockMs = time;
    this.livePeople(time);
    for (const b of this.blinks) {
      if (!b.spr.visible) continue;
      const closed = blinking(RICH.motion, b.id, time);
      if (closed !== b.closed) {
        b.closed = closed;
        b.spr.setFrame(closed ? 1 : 0);
      }
    }
    for (const b of this.breathers) {
      if (!b.imgs[0]!.visible) continue;
      const dh = breath(RICH.motion, b.id, time);
      if (dh === b.dh) continue;
      b.dh = dh;
      for (const img of b.imgs) setRel(img, 1, 1 + dh / b.height);
    }
    // a burning flame breathes: a small sway and a flicker in its size, never a count of anything.
    // the valley's wind leans it, the same slow gust on every fire, while the burn itself is untouched (G48)
    if (this.gust) {
      const cam = this.cameras.main;
      this.gust.time = time / 1000;
      const painted = app.painted;
      this.gust.wind = painted?.windTexture;
      this.gust.windOrigin[0] = (painted?.x0 ?? 0) * ART_PX;
      this.gust.windOrigin[1] = (painted?.y0 ?? 0) * ART_PX;
      this.gust.artPx = cam.zoom / 4;
      this.gust.scroll = [cam.worldView.x * cam.zoom, cam.worldView.y * cam.zoom];
    }
    if (RICH.motion) {
      for (const f of this.fires.values()) {
        if (!f.flame.visible || this.fireAnswers && !this.fireInView(f.spr.x, f.spr.y, FIRE_SPRITE_PAD)) continue;
        if (!f.lick && this.gust) this.lickFlame(f);
        if (f.lick) {
          f.lick.time = time / 1000;
          f.lick.cell = this.cameras.main.zoom * f.flame.scaleY;
        }
        f.flame.setScale(
          f.baseX * (1 + 0.07 * Math.sin(time / 130 + f.phase)),
          this.fireAnswers ? f.flame.scaleY : f.baseY * tongueBreath(time, f.phase),
        );
        const wind = this.fireAnswers ? 0 : app.painted ? this.windAtFire(f.spr.x, f.spr.y) : fireWind(time);
        if (!this.fireAnswers && app.painted) f.flame.setRotation(wind * FIRE_ANSWER_LOOK.flameLean);
        f.flame.x = f.spr.x + 0.6 * Math.sin(time / 210 + f.phase) + wind * 1.6;
        // new smoke and embers leave the fire a little downwind, so the flame's lean and the drift agree
        f.smoke?.setPosition(f.spr.x + wind * 1.5, f.spr.y - f.rise.smoke);
        f.sparks?.setPosition(f.spr.x + wind * 1.2, f.spr.y - f.rise.sparks);
      }
    }
    if (RICH.motion) {
      for (const f of this.fires.values()) {
        if (!f.own?.clock || !f.own.tongue.visible) continue;
        const ref = f.own.look.flames[f.own.clock.frame(time)]!;
        if (f.own.tongue.texture.key !== ref) retex(f.own.tongue, ref, 0);
      }
    }
    this.breatheFires(time);
    if (this.glows.length > 0) {
      const level = 0.9 * this.night;
      for (const g of this.glows) {
        if (!g.lit || level <= 0) {
          if (g.img.alpha !== 0) g.img.setAlpha(0);
          continue;
        }
        const flicker = 0.5 + 0.5 * Math.sin(time / 173 + g.phase) * Math.sin(time / 419 + g.phase * 1.7);
        g.img.setAlpha(level * (g.strength ?? 1) * (g.gain ?? 0.8 + 0.2 * flicker));
      }
    }
    for (const d of this.dapples) {
      d.tilePositionX += delta * 0.003;
      d.tilePositionY += delta * 0.0015;
    }
    this.zoneIn -= delta;
    if (this.zoneIn <= 0) {
      this.zoneIn = 250;
      this.refreshZones();
    }
    if (RICH.motion) this.flyBirds(time);
  }

  /**
   * The frame counters (counters.ts, charter B14 to B16) and what they read: the sources of light and the transparent layers over the view. The members are read
   * through closures, so a layer made later (the veil, the painted fog) is counted from the frame it exists. The set is the whole list of layers the scene lays over
   * the view; a new full-screen layer is added here with its name, and shows in `window.__game.countsDetail()`.
   */
  private makeCounters(): FrameCounters {
    const c = new FrameCounters(this);
    c.light('light layer', () => this.light?.litCount ?? 0);
    c.light('painted pool', () => this.pool?.litCount ?? 0);
    c.layer('hour shade', (visit) => {
      if (this.light) visit(this.light.textures[0]!);
    });
    c.layer('light pools', (visit) => {
      if (this.light) visit(this.light.textures[1]!);
    });
    c.layer('light heads', (visit) => {
      if (this.light) visit(this.light.textures[2]!);
    });
    c.layer('night shade', (visit) => {
      if (this.shade) visit(this.shade);
    });
    c.layer('dark frame', (visit) => {
      if (this.vignette) visit(this.vignette);
    });
    c.layer('mist', (visit) => {
      if (this.veil?.visible && this.worldAir.mist) visit(this.worldAir.mist);
    });
    c.layer('fog banks', (visit) => {
      if (this.veil?.visible) for (const b of this.worldAir.banks) visit(b.img);
    });
    c.layer('cloud shade', (visit) => {
      for (const img of this.worldAir.clouds) visit(img);
    });
    c.layer('rain wash', (visit) => {
      if (this.rainWash) visit(this.rainWash);
    });
    c.layer('painted fog', (visit) => app.painted?.fogQuads(visit));
    c.layer('pool passes', (visit) => {
      if (this.pool) for (const img of this.pool.passes) visit(img);
    });
    return c;
  }

  /**
   * The rain as the owner picked it on 21.10 (DECISIONS "Rain: the drops fall and land"): streaks over the view
   * and each drop's mark on the ground it lands on, behind `RICH.motion`; the day's cool, dimmed light behind
   * `RICH.light`. Nothing falls until a rain day (`showRain`).
   */
  private buildRain(): void {
    if (RICH.light) {
      this.rainWash = this.add
        .rectangle(0, 0, this.b.map.width * T, this.b.map.height * T, washRgb())
        .setOrigin(0)
        .setDepth(DEPTH.mist - 1)
        .setBlendMode(Phaser.BlendModes.MULTIPLY)
        .setAlpha(0)
        .setVisible(false);
    }
    if (!RICH.motion) return;
    const lean = Math.hypot(1, RAIN_SLANT);
    this.rainDrops = this.add
      .particles(0, 0, 'fx-rain', {
        emitZone: { type: 'random', source: this.viewRect, quantity: 1 },
        lifespan: RAIN_LIFE,
        speedX: RAIN_FALL / lean,
        speedY: (RAIN_FALL * RAIN_SLANT) / lean,
        scale: 1 / AIR_DENSITY,
        frequency: 1000,
        emitting: false,
        maxAliveParticles: RAIN_MAX,
      })
      .setDepth(DEPTH.motes);
    for (const [kind, tiles] of this.rainTiles) {
      const zone = new TileZone(tiles);
      const emitter = this.add
        .particles(0, 0, `fx-land-${kind}`, {
          emitZone: { type: 'random', source: zone, quantity: 1 },
          lifespan: MARK_LIFE,
          scale: 1 / AIR_DENSITY,
          alpha: { start: 1, end: 0.2 },
          frequency: 1000,
          emitting: false,
        })
        .setDepth(DEPTH.shadow + 0.1);
      this.rainMarks.push({ kind, zone, emitter });
    }
  }

  /** The day's rain at its share of the decided look; 0 stops it. */
  private showRain(rain: number): void {
    if (rain === this.rainNow) return;
    this.rainNow = rain;
    this.tuneRain();
  }

  /** How many drops and marks the view holds at the rain's weight, as the view moves or grows. */
  private tuneRain(): void {
    if (!this.rainDrops) return;
    const view = this.cameras.main.worldView;
    const alive = dropsAlive(view.width * view.height, rainAnswer(this.rainNow) * ambientOf(RICH).rain);
    // the rate first: start() counts down from it, so a rain day does not begin a second late
    if (alive > 0) this.rainDrops.frequency = RAIN_LIFE / alive;
    this.setEmitting(this.rainDrops, alive > 0);
    const viewTiles = (view.width / T) * (view.height / T);
    for (const m of this.rainMarks) {
      m.zone.refresh(view);
      const perSecond = landingsPerSecond(alive, m.zone.count, viewTiles);
      if (perSecond > 0) {
        m.emitter.frequency = 1000 / perSecond;
        // the wait already counting was set by a weaker rain
        m.emitter.flowCounter = Math.min(m.emitter.flowCounter, m.emitter.frequency);
      }
      this.setEmitting(m.emitter, perSecond > 0);
    }
  }

  /** The emit zones follow the camera, and an emitter whose patch left the screen rests. */
  private refreshZones(): void {
    const view = this.cameras.main.worldView;
    this.viewRect.setTo(view.x - 8, view.y - 8, view.width + 16, view.height + 16);
    if (this.rainNow > 0) this.tuneRain();
    const day = this.night < 0.5;
    // the zones follow the camera for the painted page's bodies too (airZones), with or without the classic emitters
    if (this.meadowZone) {
      this.meadowZone.refresh(view);
      // they rest in the rain, as the painted page's bodies and the fireflies do (the rain's share past half)
      if (this.butterflies) this.setEmitting(this.butterflies, day && this.meadowZone.count > 0 && Math.max(rainAnswer(this.rainNow), this.weatherHush) < 0.5);
    }
    if (this.groveZone && (this.leaves || RICH.motion)) {
      this.groveZone.refresh(view);
      if (this.leaves) this.setEmitting(this.leaves, this.groveZone.count > 0);
    }
    this.bankZone?.refresh(view);
    for (const l of this.locals) this.setEmitting(l.emitter, Phaser.Geom.Rectangle.Overlaps(l.rect, this.viewRect));
  }

  private setEmitting(emitter: Emitter, on: boolean): void {
    if (emitter.emitting === on) return;
    if (on) emitter.start();
    else emitter.stop();
  }

  /** One or two birds cross the view by day, every 20-40 s. */
  private flyBirds(time: number): void {
    if (time < this.nextBird) return;
    this.nextBird = time + 20_000 + Math.random() * 20_000;
    if (this.night >= 0.5) return;
    const view = this.cameras.main.worldView;
    if (view.width < T) return;
    const flock = Math.random() < 0.5 ? 2 : 1;
    const ltr = Math.random() < 0.5;
    const y = Math.round(view.y + view.height * (0.1 + Math.random() * 0.3));
    for (let i = 0; i < flock; i++) this.bird(view, ltr, y + i * 3, i);
  }

  /** A 3x2 silhouette flapping straight across the view, one whole pixel at a time. */
  private bird(view: Phaser.Geom.Rectangle, ltr: boolean, y: number, i: number): void {
    const x0 = ltr ? view.x - 8 - i * 6 : view.right + 8 + i * 6;
    const x1 = ltr ? view.right + 8 : view.x - 8;
    const img = this.add.image(x0, y, 'fx-bird-0').setDepth(DEPTH.motes + 1).setFlipX(!ltr);
    const flap = this.time.addEvent({ delay: 140, loop: true, callback: () => img.setTexture(img.texture.key === 'fx-bird-0' ? 'fx-bird-1' : 'fx-bird-0') });
    this.tweens.addCounter({
      from: 0,
      to: 1,
      duration: (Math.abs(x1 - x0) / 28) * 1000,
      delay: i * 250,
      onUpdate: (tw) => img.setX(Math.round(x0 + (x1 - x0) * (tw.getValue() ?? 0))),
      onComplete: () => {
        flap.remove();
        img.destroy();
      },
    });
  }

  /**
   * The cues a step starts (docs/design/REACTIONS.md, section 5): the kernel names them on the edge of
   * their reach and sends them with the step's events, so a phone that holds no seed draws the same ones.
   */
  private playCue(hit: { cue: string; x: number; y: number }): void {
    const look = CUE_LOOK[hit.cue as keyof typeof CUE_LOOK];
    if (!look) return;
    if (!this.session) return;
    const x = hit.x * T + T / 2;
    const y = hit.y * T + T / 2;
    // a cue comes once, on the edge of a square reach: heard by the square's own distance, so one at a corner is not silent
    const heard = this.heardAt(x, y, 'world');
    sound.sfx(look.sfx, { heard: { ...heard, tiles: Math.max(Math.abs(heard.dx!), Math.abs(y - this.player.y) / T) } });
    const depth = look.over ? DEPTH.motes + 1 : DEPTH.flat;
    if (hit.cue === 'birds_lift') this.liftBirds(x, y, look.ms, depth);
    else this.ripple(x, y + 3, look.ms, depth);
  }

  /** A few birds lift from the tile and climb away, flapping; with the motion group off, the flock is a still shape. */
  private liftBirds(x: number, y: number, ms: number, depth: number): void {
    if (!RICH.motion) {
      const still = this.add.image(x, y - 8, 'fx-birds').setDepth(depth);
      this.tweens.add({ targets: still, alpha: 0, delay: ms * 0.6, duration: ms * 0.4, onComplete: () => still.destroy() });
      return;
    }
    for (const bird of BIRDS) {
      const img = this.add.image(x + bird.dx, y, 'fx-bird-0').setDepth(depth).setAlpha(0);
      const flap = this.time.addEvent({ delay: 90, loop: true, callback: () => img.setTexture(img.texture.key === 'fx-bird-0' ? 'fx-bird-1' : 'fx-bird-0') });
      this.tweens.addCounter({
        from: 0,
        to: 1,
        duration: ms,
        delay: bird.delay,
        onUpdate: (tw) => {
          const k = tw.getValue() ?? 0;
          // whole pixels, rising fast at first; seen a moment, then gone into the sky
          img.setPosition(Math.round(x + bird.dx + bird.drift * k), Math.round(y - bird.rise * Math.sqrt(k)));
          img.setAlpha(k < 0.1 ? k * 10 : k > 0.7 ? (1 - k) / 0.3 : 1);
        },
        onComplete: () => {
          flap.remove();
          img.destroy();
        },
      });
    }
  }

  /** A fish rises: a ring on the water that widens and fades; with the motion group off, one ring that fades where it is. */
  private ripple(x: number, y: number, ms: number, depth: number): void {
    if (app.painted) return this.effects.ring(x, y, this.time.now, RICH.motion ? 'rise' : 'still');
    const ring = this.add.image(x, y, 'fx-ripple').setDepth(depth).setAlpha(0.9);
    if (!RICH.motion) {
      this.tweens.add({ targets: ring, alpha: 0, delay: ms * 0.6, duration: ms * 0.4, onComplete: () => ring.destroy() });
      return;
    }
    ring.setScale(0.4);
    this.tweens.add({ targets: ring, scale: 1.4, alpha: 0, duration: ms, ease: 'Sine.out', onComplete: () => ring.destroy() });
  }

  /** Standing still for 3 s, the player blinks every 3-5 s: frame 1 of the idle sheet for 120 ms. */
  private idle(s: GameSession, time: number): void {
    if (this.falling) return;
    const still = !this.body.moving && !s.busy && !this.auto && !this.figure.active;
    if (!still) {
      this.idleSince = time;
      this.blinkUntil = 0;
      this.nextIdleClip = 0;
      return;
    }
    // Standing still for 5 s or more, the figure plays one of its idle clips (a stretch, a look about: two takes, one at random) every 5-10 s or so
    if (time - this.idleSince >= 5000 && this.blinkUntil === 0 && this.figureIsClipFigure(s)) {
      if (this.nextIdleClip === 0) this.nextIdleClip = time + Math.random() * 5000;
      else if (time >= this.nextIdleClip) {
        this.nextIdleClip = 0;
        if (this.playClip('idle')) return;
      }
    }
    if (this.blinkUntil > 0) {
      if (time >= this.blinkUntil) {
        this.blinkUntil = 0;
        this.faceFrame();
      }
      return;
    }
    if (time - this.idleSince < 3000 || time < this.nextBlink) return;
    this.nextBlink = time + 3000 + Math.random() * 2000;
    const { key: k, flip } = this.playerFrame(s.facing, 'idle', this.lookOf(s));
    if (!k || (this.b.sprites[k]?.frames ?? 1) < 2) return;
    this.showPlayer(k, 1, flip);
    this.blinkUntil = time + 120;
  }

  private attract(delta: number): void {
    this.attractT += delta;
    const at = this.attractAt();
    this.cameras.main.centerOn(at.x, at.y);
  }

  /** Where the camera looks before a game starts: a slow drift over the valley's heart. */
  private attractAt(): { x: number; y: number } {
    const cx = 22 * T + Math.sin(this.attractT / 9000) * 10 * T;
    const cy = 15 * T + Math.cos(this.attractT / 13000) * 5 * T;
    return { x: Math.round(cx), y: Math.round(cy) };
  }

  private canControl(s: GameSession): boolean {
    // while an action waits for the server the player has no control: nothing is sent twice
    // and none in the dark of a waking: she would walk blind, and a door's fade would be cut by the waking's
    return !s.busy && this.canSteer(s);
  }

  /** As `canControl`, for her feet alone: what is left of a jump's own time once she has landed does not hold them. */
  private canStep(s: GameSession): boolean {
    return (!s.busy || s.state.player.busyUntil === this.hopBusy) && this.canSteer(s);
  }

  /** Whether an action holds her where she stands: she is busy, and not only with what is left of a jump she has landed from. */
  private feetHeld(): boolean {
    const s = this.session;
    return s !== undefined && s.busy && s.state.player.busyUntil !== this.hopBusy;
  }

  private canSteer(s: GameSession): boolean {
    return this.wakeHeld === undefined && !this.entering && !this.room && !s.paused && !s.waiting && !app.ui.blocking && !this.peek.active;
  }

  /** What holds her hands now (kept-press.ts): what ends by itself is `busy`, what takes the control from her is `away`. */
  private hands(s: GameSession): Hands {
    if (this.canControl(s) && !this.hop && !this.hopAsked && !this.auto && !this.falling) return 'free';
    const away = this.room !== undefined || this.falling || this.entering || this.wakeHeld !== undefined || s.paused || app.ui.blocking || this.peek.active || s.tick < (s.state.player.asleepUntil ?? 0);
    return away ? 'away' : 'busy';
  }

  /** A press of act, jump or throw that comes while her hands are busy is kept for a moment; true when it was, and the press is done with. */
  keepPress(button: KeptButton, tile?: KernelTile): boolean {
    const s = this.session;
    if (!s || this.hands(s) !== 'busy') return false;
    this.kept.keep(button, this.time.now, app.controls.vector(), tile);
    return true;
  }

  /** The mouse's throw, kept as the buttons are; not a click that could throw nothing (on a pack, on her own tile, with no stone), which would take a waiting press's place. */
  private keepMousePress(pointer: Phaser.Input.Pointer, tile: KernelTile): boolean {
    const s = this.session;
    if (!s || this.hands(s) !== 'busy' || (tile[0] === s.pos[0] && tile[1] === s.pos[1]) || throwKind(this.b, s.state) === undefined) return false;
    const at = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    if (this.packs?.tap(at.x / T, at.y / T, s.tick, s.pos)) return false;
    return this.keepPress('mouse', tile);
  }

  /** The kept press, played once her hands are free. After the walk's frame, so a jump pressed in the air leaves at the pace she lands with. */
  private playKept(s: GameSession, ms: number): void {
    const p = this.kept.frame(ms, LONGEST_FRAME_MS, this.time.now, this.hands(s), app.controls.vector());
    if (!p) return;
    if (p.button === 'a') return this.interact();
    // a direction held since then is the way she means, though her turn has not had its frames yet
    const [x, y] = app.controls.vector();
    if (x !== 0 || y !== 0) {
      s.facing = facingFor([x, y], s.facing);
      this.look = facing8For([x, y], this.look);
    }
    if (p.button === 'jump') {
      // pressed in the air of a run's jump, it goes on at that jump's speed, the way held now: the landing frame has no pace of its own
      const length = Math.hypot(x, y);
      const on = length > 0 && this.hopSpeed > 0 && s.state.player.busyUntil === this.hopBusy;
      return this.jump(on ? [(x / length) * this.hopSpeed, (y / length) * this.hopSpeed] : undefined);
    }
    if (p.button === 'b') {
      this.throwPress();
      if (p.tile) this.throwDragTo(p.tile);
    } else if (p.tile) this.throwMousePress([p.tile[0], p.tile[1]]);
    // let go before her hands were free: the throw leaves now, at the power its own hold reached
    if (p.heldMs === undefined || !this.charge) return;
    this.charge.start = this.time.now - p.heldMs;
    this.releaseCharge(this.charge.source);
  }

  /**
   * The free walk (NEXT 22 a): the body moves with the held input and slides along what it meets, and each tile
   * its feet enter is the player's, told to the kernel in order. The facing follows the motion's leading axis.
   */
  private walk(s: GameSession, delta: number): void {
    if (this.falling || this.hop || this.hopAsked) return;
    if (this.doorWalk) return this.stepDoorWalk(s, delta);
    // the session may have put the player elsewhere: a load, a fall, the server's tile taken back
    const moved = !this.besideTold(s) && this.body.follow(s.pos);
    // the kernel knows tiles and not the drawn foot lines: a tile it hands back whose middle lies inside one is left for the nearest clear tile in this same frame, as a save's is
    if (moved && this.stepOutOfBlocks(s)) {
      // a step like a walked one: a fall there ends this frame's walk, and the tile counts as entered
      if (this.falling) return;
      this.arrive(s);
    }
    const was = this.body.moving;
    // the way the body walks this frame in the standard walk: the last way pushed while it has speed (the frame or two a stop takes), nothing at rest
    let drive: readonly [number, number] | undefined;
    const control = this.canStep(s);
    // both hands hold a stone: no running (the kernel refuses it), the load slows the walk itself
    const carrying = carriedKind(this.b, s.state) !== undefined;
    let input: [number, number];
    let gait: Gait;
    // the body's step time: the gait's pace, or the standard walk's ramp speed adjusted for the turn
    let stepMs: number;
    // the drawn facing after this frame's turn step, in the standard walk
    let paced: Facing8 | undefined;
    // the way the hands ask the facing to turn to, in the standard walk
    let wanted: Facing8 | undefined;
    // the time the body walks this frame: the frame, or one turn step of it while the facing is still turning
    let walkTime = delta;
    if (app.controls.mode === 'old') {
      input = control ? app.controls.vector() : [0, 0];
      const asked = app.controls.gait(performance.now());
      gait = asked === 'run' && carrying ? 'walk' : asked;
      this.paceMs = gaitStepMs(this.b, s.state, gait);
      stepMs = this.paceMs;
    } else {
      const ask = control ? app.controls.ask() : { dir: [0, 0] as const, share: 0, gait: 'walk' as Gait };
      if (!control || moved) {
        this.ramp.reset();
        this.turnPace.reset();
      }
      // let go of a slow walk or a sneak, she comes to rest in it: the picture, and what the animals hear
      const label: Gait = this.ramp.gaitFor(ask.dir, ask.gait === 'run' && carrying ? 'walk' : ask.gait);
      // the ramp is counted in the walk's pace at this load; the thumb's share is of the pace of the gait it picked
      const unit = (ART_PX * 1000) / gaitStepMs(this.b, s.state, 'walk');
      const slow = (ART_PX * 1000) / gaitStepMs(this.b, s.state, 'slow_walk');
      const sneak = (ART_PX * 1000) / gaitStepMs(this.b, s.state, 'sneak');
      // the drawn facing turns toward the thumb one 45-degree step at a time (TURN_STEP_MS, twice as fast from rest, and a press is finished after release); while it turns the body walks the way it is drawn facing, and
      // from rest it waits until the facing has arrived (30 ms a step, 60 ms for a quarter turn), so the first step is drawn in the way it goes and never sets off the wrong way
      const held = ask.dir[0] !== 0 || ask.dir[1] !== 0;
      const drawn = this.lookOf(s);
      const want = held ? facing8For(ask.dir, drawn) : undefined;
      wanted = want;
      paced = this.turnPace.step(drawn, want, delta, this.ramp.speed === 0);
      const ready = this.ramp.speed > 0 || (want !== undefined && paced === want);
      const v0 = this.ramp.speed;
      this.frameMs = delta;
      const speed = this.ramp.step(ask.dir, ready ? ask.share * ((ART_PX * 1000) / gaitStepMs(this.b, s.state, label)) : 0, delta, unit);
      const groundSpeed = speed * this.turnPace.frameShare;
      // a stop that began this frame, for the pose to end on a contact (`walkFrame`); a stop that was under way and a hand back on the stick end it
      this.stopV0 = !held && speed > 0 ? this.stopV0 || v0 * this.turnPace.groundShare : 0;
      gait = reportedGait(label, speed, unit, slow, sneak);
      if (held) this.ramp.walked(gait);
      this.paceMs = gaitStepMs(this.b, s.state, gait);
      input = [ask.dir[0], ask.dir[1]];
      stepMs = groundSpeed > 0 ? (ART_PX * 1000) / groundSpeed : this.paceMs;
      drive = speed > 0 ? driveFor(paced, want, this.turnPace.pending, this.ramp.dir) : [0, 0];
      walkTime = walkMs(delta, speed > 0 && turningTo(paced, want, this.turnPace.pending));
    }
    // a streamed painted land holds the step into a unit not drawn yet, a moment at most (painted.ts holdsWalk): she never walks onto the clear colour
    if (app.painted?.holdsWalk((drive ?? input)[0], (drive ?? input)[1], performance.now())) {
      input = [0, 0];
      if (drive) drive = [0, 0];
    }
    const look = paced ?? facing8For(input, this.lookOf(s));
    const facing = paced
      ? turningTo(paced, wanted, this.turnPace.pending)
        ? turningFacing(paced, this.turnPace.pending ?? wanted, s.facing)
        : facingFor(lookVector(paced), s.facing)
      : facingFor(input, s.facing);
    const turned = facing !== s.facing || look !== this.look;
    s.facing = facing;
    this.look = agrees(look, facing) ? look : facing;
    const direction = drive ?? input;
    const discs = (direction[0] || direction[1]) ? this.kitFeet?.(s, app.painted?.trunkDiscs) : undefined;
    const { x, y, walked } = this.body;
    const from = this.body.tile();
    const { bodyGround } = this;
    const tiles = this.body.frame(direction, walkTime, stepMs, this.bodyWalk(s), discs);
    // the crumb of a frame a landing may leave says nothing of her pace
    if (delta >= 1) {
      this.paceX = (this.body.x - x) / delta;
      this.paceY = (this.body.y - y) / delta;
      this.paceSlow = gait === 'slow_walk';
    }
    const pressed = gait === 'run' && (paced === undefined || this.turnPace.frameShare === 1 || stepMs < this.paceMs * this.b.params.gait.run_div);
    const enter = (tile: [number, number]): boolean => {
      if (RICH.motion) this.puffAt(s.pos[0], s.pos[1]);
      // the kernel hears of each new tile; a hazard there may hurt, and a fall ends the walk
      landStep(s, tile, gait);
      if (this.falling) return false;
      this.arrive(s);
      return true;
    };
    if (bodyGround && [from, ...tiles].some(([tx, ty]) => bodyGround.beside(tx, ty))) {
      // on ground the map calls shut only her body stands: the tiles told are the open ones beside it
      for (const [tx, ty] of bodyGround.told(this.body.x, this.body.y, s.pos)) if (!enter([tx, ty])) return;
    } else for (const tile of tiles) if (!enter(tile)) return;
    // pushing up into a shop's door from the step in front of it walks in, once the body has stopped against it:
    // a walk that only passes over the step, or a turn, does not open the door
    // a locked door (a house whose key she does not hold) does not open by a push: the prompt's A tells her it is locked
    const door = input[1] < 0 && s.facing === 'up' && !this.body.moving ? this.doors.get(key(s.pos[0], s.pos[1] - 1)) : undefined;
    if (door && doorOpensFor(this.b, s.state, door, s.tick)) {
      this.enter(door);
      return;
    }
    // a push that stops against a locked door says so once, not every frame she keeps pushing
    const shut = door ? key(s.pos[0], s.pos[1] - 1) : '';
    if (shut && shut !== this.lockedTold) app.ui.toast(this.b.npcs[door!]?.home?.locked ?? 'It is locked.', 'info');
    this.lockedTold = shut;
    this.gaitNow = this.body.moving ? gait : 'still';
    if (!this.body.moving && !was && !turned && !moved) return;
    this.drawBody();
    if (!this.body.moving) return this.faceFrame();
    const { strideCycle: cycle, strideAhead: ahead } = this;
    this.walkFrame();
    // the same walk goes on from the pose it showed; another sheet (a turn, another gait) is taken up where its own poses stand
    this.hearSteps(s, x, y, walked + (cycle === this.strideCycle ? ahead : this.strideAhead), pressed, gait);
  }

  private strides(cycle: number, ahead: number): void {
    this.strideCycle = cycle;
    this.strideAhead = ahead;
  }

  /** This frame's footsteps from (x, y), each as the walk on screen sets a foot down: twice in one round of its poses, whatever the race, the gait and the view. `walked`: where its poses stood. */
  private hearSteps(s: GameSession, x: number, y: number, walked: number, running: boolean, gait: Gait): void {
    const { from, to, body } = STEPS;
    from.x = x;
    from.y = y;
    from.walked = walked;
    to.x = this.body.x;
    to.y = this.body.y;
    to.walked = this.body.walked + this.strideAhead;
    body.race = s.state.player.race;
    body.level = gait === 'sneak' ? SNEAK_STEP_LEVEL : 1;
    sound.footsteps(this.b, s.state.player.restored, from, to, ART_PX, running, body, this.strideCycle);
  }

  /** The effects a batch of the kernel's events starts (effects.ts `spawnsOf`): a spark on a landed hit, a starburst on a critical blow. Motion only. */
  private fightEffects(events: readonly GameEvent[]): void {
    if (!RICH.motion || !this.session) return;
    for (const spawn of spawnsOf(events)) {
      const spr = this.effects.playSpawn(spawn, this.time.now, app.painted ? this.overBodies((spawn.tile[1] + 1) * T) : undefined, app.painted ? LAY_PAINTED : LAY);
      if (app.painted) glowsInPainted(spr);
    }
  }

  /**
   * On a painted land, the depth over whatever has its foot at `foot` and over the player, and still under a crown whose foot is lower on the screen than both. A body sorts by its
   * drawn feet (sortPlayer), which hang under its tile's edge: by that edge alone a blow on her was drawn behind her.
   */
  private overBodies(foot: number): number {
    return Math.max(foot + feetBelow(this.player), this.player.depth) + OVER_BODY;
  }

  /** A new level's light on a painted land: the smooth light a thing just made has, over the body at `foot`. undefined when its texture could not be made. */
  private levelPicture(foot: number): LevelPicture | undefined {
    const key = madeLight(this);
    // the span is the disc's at the doubled size a thing just made is given
    return key ? { key, scale: MADE_LIGHT_SPAN / 2 / this.textures.get(key).getSourceImage().width, depth: this.overBodies(foot), weight: 1 } : undefined;
  }

  /** the light of a new level on the ground at night */
  private readonly momentGlow = new MomentLight();
  /** `testmoment`'s picture, held for a still */
  private stillGlow: Phaser.GameObjects.Image | undefined;

  /** What is left at this hour of a new level's picture, held over her at its fullest (`testmoment=level`). */
  private holdLevelPicture(up: number, scale: number): void {
    if (!this.stillGlow) {
      const light = this.levelPicture(this.player.y);
      if (!light) return;
      this.stillGlow = this.add.image(0, 0, light.key).setBlendMode(Phaser.BlendModes.ADD).setDepth(light.depth).setScale(scale * light.scale);
    }
    this.stillGlow.setPosition(this.player.x, this.player.y - up).setAlpha(SUCCESS_LIGHT.alpha * momentPicture(this.night));
  }

  /** what was earned in the window now open, waiting for it to close */
  private earned: Earned | undefined;

  /** The code-drawn moments a batch of the kernel's events starts (effects.ts `momentsOf`); the hurt of a landing waits for the feet. */
  private momentEffects(events: readonly GameEvent[]): void {
    if (!this.session) return;
    for (const m of momentsOf(events)) {
      // earned in a window: seen when it closes, one burst for all of it (the largest kind)
      if (isEarned(m.id)) {
        this.earned = largerEarned(this.earned, m.id);
        continue;
      }
      const landsIn = m.landing ? this.hopLeft() : 0;
      if (landsIn > 0) this.time.delayedCall(landsIn, () => this.playMoment(m));
      else this.playMoment(m);
    }
    if (!this.earned) return;
    app.ui.whenClear('earned', () => {
      const id = this.earned;
      this.earned = undefined;
      if (id) this.playMoment({ id, at: { on: 'player' } });
    });
  }

  /**
   * Where a painted land draws the fish of a spot, its float and what its catch throws: the map's water tile may be sand in the painting, so they go to the
   * painted water beside it. Undefined on the pixel land, and while that water is unread: the tile stands in.
   */
  private paintedFish(x: number, y: number): { x: number; y: number } | undefined {
    return app.painted?.baseMode ? app.painted.fishAt(x, y) : undefined;
  }

  /** Lays one moment where it belongs: on the player's body, on a tile's ground, on a hearth, or on a foe's figure. */
  playMoment(m: MomentSpawn | { id: MomentId; at: MomentAt }): void {
    const s = this.session;
    if (!s) return;
    const at = m.at;
    const groundAt = (x: number, y: number): BurstTexture | undefined => groundBits(this.b.map.legend[this.b.map.ground[y]?.[x] ?? '']?.tag);
    // a tile's spot is its feet line, where a body standing in it stands (`drawBody`): the ground's bits rise beside the feet, not off the thighs
    const onTile = (t: readonly [number, number], off: readonly [number, number] = [0, 0]) => ({ x: (t[0] + off[0] + 0.5) * T, y: (t[1] + off[1] + 1) * T, ground: groundAt(t[0], t[1]) });
    let spot: { x: number; y: number; ground?: BurstTexture; row?: number; body?: Phaser.GameObjects.Sprite } | undefined;
    const lay = at.on === 'carcass' ? this.carcasses?.justGone(shownOf(s)) : undefined;
    // she stands beside it, and before it from the south: her body does not hide its answer
    if (lay) spot = { ...lay, row: Math.max(lay.y, this.player.y) };
    else if (at.on === 'player' || at.on === 'carcass') spot = { x: this.player.x, y: this.player.y, ground: groundAt(s.pos[0], s.pos[1]), body: this.player };
    else if (at.on === 'tile') spot = (m.id === 'fish-catch' ? this.paintedFish(at.tile[0], at.tile[1]) : undefined) ?? onTile(at.tile, at.off);
    else if (at.on === 'fire') {
      const f = this.fires.get(at.id);
      if (f) spot = { x: f.spr.x, y: f.spr.y };
    } else {
      const h = this.hazards.find((hz) => hz.rule?.id === at.id);
      spot = h?.spr.visible ? { ...onTile(at.tile), x: h.spr.x, y: h.spr.y, body: h.spr } : onTile(at.tile);
    }
    if (spot) this.effects.moment(m.id, spot, this.time.now, RICH.motion);
  }

  private fightWordHead({ struck, at }: FightOutcome, point: FightWordPoint): boolean {
    let figure: Phaser.GameObjects.Sprite | undefined;
    let head: { x: number; y: number } | undefined;
    if (struck.side === 'player') {
      figure = this.player;
    } else {
      for (const hazard of this.hazards) {
        if (hazard.rule?.id !== struck.id) continue;
        figure = hazard.spr;
        // a drawn creature's frame is mostly empty over its back: the word stands over its head, as the marks do
        if (hazard.art?.found?.head && hazard.art.foot) head = creaturePoint(hazard.art.foot.x, hazard.art.foot.y, hazard.art.found, hazard.art.found.head, baseOf(hazard.spr));
        break;
      }
    }
    // A miss's tile is the swing's reach. Use the recipient's figure whenever it is drawn.
    const x = figure?.visible ? (head?.x ?? figure.x) : (at[0] + 0.5) * T;
    // from the frame's top edge, at the distance it had before the kit stood at its native sheets (painted-scale.ts frameBoxShare; 1 on the pixel ground)
    const y = figure?.visible ? (head ? head.y - 4 : wordRow(figure, figure === this.player ? figure.frame.cutHeight : Infinity, frameBoxShare(figure.texture.key), () => standingRows(figure.texture))) : (at[1] - 0.5) * T;
    const cam = this.cameras.main;
    worldToPage(cam.worldView, cam.zoom, pixelRatio(), x, y, point);
    return true;
  }

  /** The bar's anchor under a foe's feet: the sprite's origin stands on the feet line and follows it as it moves. */
  private foeBarFeet(id: string, point: FoeBarPoint): boolean {
    for (const hazard of this.hazards) {
      if (hazard.rule?.id !== id) continue;
      if (!hazard.spr.visible) return false;
      const cam = this.cameras.main;
      worldToPage(cam.worldView, cam.zoom, pixelRatio(), hazard.spr.x, hazard.spr.y, point);
      return true;
    }
    return false;
  }

  /**
   * Where a jump or a thrown stone comes down: the pack's dust on dry ground (path, bank, town, ruin), the old puff on the rest
   * (leaves on a meadow), and the old puff on dry ground too when the sheet did not load. A jump's is at the drawn soles, a thrown thing's under the thing.
   */
  private dustAt(x: number, y: number, off: readonly [number, number] = [0, 0], thrown = false): void {
    const tag = this.b.map.legend[this.b.map.ground[y]?.[x] ?? '']?.tag;
    if (landingDust(tag) && this.effects.has('landing-dust')) {
      const spr = this.effects.playSpawn({ id: 'landing-dust', tile: [x + off[0], y + off[1]] }, this.time.now, DEPTH.puff, app.painted && !thrown ? LAY_PAINTED : LAY);
      if (app.painted) litInPainted(spr);
    } else this.puffAt(x, y, thrown ? [(x + 0.5) * T, (y + LAY['landing-dust'][1]) * T] : undefined);
  }

  /** A little dust at the feet as a step starts, in the colour of the ground left behind; or at `at`, world px. */
  private puffAt(x: number, y: number, at: readonly [number, number] = [this.player.x, this.player.y]): void {
    const texture = groundBits(this.b.map.legend[this.b.map.ground[y]?.[x] ?? '']?.tag);
    if (!texture) return;
    this.effects.burst(texture, at[0], at[1] - 1, texture === 'fx-leaf' ? 1 : 2 + Math.floor(Math.random() * 2), 'step', DEPTH.puff, at[1] - 0.5);
  }

  /** The walk's open tiles. The painted walk checks kit feet after this, in the same pass as the painted trunks. */
  canWalk(s: GameSession, x: number, y: number, from?: readonly [number, number]): boolean {
    return canEnter(this.b, this.walkGround, this.nodeAt, s, x, y, from, this.kitFeet !== undefined);
  }

  /** `canWalk` with the ground her body alone walks on: what the walk and a jump's landing are held to. */
  private bodyWalk(s: GameSession): Open {
    const { bodyGround } = this;
    const land: Open = (x, y, from) => this.canWalk(s, x, y, from);
    return bodyGround ? (x, y, from) => bodyGround.open(land, x, y, from) && !denShut(this.b, bodyGround, x, y, s.tick, this.body) : land;
  }

  /** Whether her body stands on ground the map calls shut and the session has her on an open tile beside it: she is where the session says. */
  private besideTold(s: GameSession): boolean {
    const [x, y] = this.body.tile();
    return this.bodyGround?.holds(x, y, [s.pos[0], s.pos[1]]) ?? false;
  }

  private arrive(s: GameSession): void {
    const [x, y] = s.pos;
    (s as { seeAt?: () => void }).seeAt?.();
    const riddles = riddleSlots(this.b, s.state);
    const here = slotsAt(this.b.map, x, y);
    for (const id of this.inside) if (!here.some((slot) => slot.id === id)) this.inside.delete(id);
    for (const slot of here) {
      const entered = !this.inside.has(slot.id);
      this.inside.add(slot.id);
      // an area counts once, and one on a way the player still clears only when that way is open; a slot an open riddle names is tried on every entry, by day or by night (P-2)
      if ((slot.kind === 'area' && !s.state.player.visited.includes(slot.id) && !onUnfinishedWay(this.b, s.state.player, slot)) || (entered && riddles.has(slot.id))) {
        s.act({ t: 'visit', slot: slot.id, at: [x, y] });
      }
      if (slot.kind === 'ruin' && !this.hinted.has(slot.id)) {
        const t = Object.values(this.b.treasures).find((d) => d.place.slot === slot.id && (d.pocket ?? s.state.player.pocket) === s.state.player.pocket);
        if (t) {
          this.hinted.add(slot.id);
          app.ui.toast(`Hint: ${t.hint}`, 'info');
        }
      }
    }
    this.enterMaze(s);
    this.refreshNodes();
    // the boards behind a door are asked for on the way to it, so the first step in a room is heard
    if (nearDoor(this.doors.keys(), x, y)) sound.near('step-wood');
  }

  /** A step into a maze from outside shows it from above first (NEXT 9); never while a hunt runs. */
  private enterMaze(s: GameSession): void {
    const from = this.lastAt;
    this.lastAt = [...s.pos];
    if (!from || s.state.player.chase) return;
    const p = s.state.player;
    const peek = peekOnStep(this.b, (q) => p.quests[q] === 'done', (x, y) => this.walkable(x, y, p), from, s.pos);
    if (peek) this.peek.show(peek);
  }

  // ------------------------------------------------------------ day, night and the things in the dark

  /** The campfire, the stream and a burning fire sound as loud as the player is near them (soundscape.ts). */
  private hearPlace(s: GameSession): void {
    const scape = soundscape(this.b, shownOf(s), s.tick, this.player.x / T, this.player.y / T - 0.5);
    sound.bed('stream', scape.stream.level, scape.stream.pan);
    this.crackle = scape.crackle;
    this.heardCamp = scape.fire;
    this.crackleAt = -Infinity;
    // the rain's hiss on the fire that crackles or on the camp's built fire, the louder of the two; a crackling one takes the answer's own gain (0.25 x steam in a heavy rain), as near as the crackle is
    const heard = scape.crackle.id === undefined ? undefined : this.fires.get(scape.crackle.id);
    // a stone bowl's fire hisses as one at full wood, and is as quiet as the others while the answers rest (a pause, a room, motion off)
    const whole = this.fireAnswers && !this.fireAnswersPaused ? bowlHiss(this.rainOnFires()) : 0;
    const crackling = scape.crackle.level * (heard && heard.stage !== 'out' ? heard.answer.hiss : scape.crackle.bowl ? whole : 0);
    // The camp's built fire hisses at full wood. The louder hiss is heard.
    const camp = scape.fire.level * whole;
    sound.hiss(Math.max(crackling, camp), camp > crackling ? scape.fire.pan : scape.crackle.pan);
    this.hearThreats(s);
  }

  /** A burning fire's light breathes. One recorded crack can also put sparks in that frame. */
  private breatheFires(time: number): void {
    const active = this.session?.started && !this.room && !globalThis.document?.hidden;
    const rain = active ? this.rainOnFires() : 0;
    const read = time >= this.crackleAt;
    const { id, bowlIndex } = this.crackle;
    const fire = id === undefined ? undefined : this.fires.get(id);
    const camp = this.heardCamp.id;
    const campArt = camp !== undefined && this.campLit.has(camp) ? this.campArt.get(camp) : undefined;
    const outdoor = active && fire?.stage !== 'out' ? fire?.spr ?? (bowlIndex === undefined ? undefined : this.bowls[bowlIndex]?.post) : undefined;
    const campSource = active ? campArt : undefined;
    if ((read && (outdoor || campSource)) || outdoor !== this.lastCrackle || campSource !== this.lastCampCrackle) {
      this.crackleAt = time + 50;
      this.lastCrackle = outdoor;
      this.lastCampCrackle = campSource;
      const campAir = campSource && this.fireAir(campSource, rain, true);
      if (campAir) campAir.heat = this.ringFires.get(camp!)?.life?.heat;
      const air = outdoor && this.fireAir(outdoor, rain, true, id, fire, fire ? 1 : 0.65);
      const far = CAMP_HEARING, near = NEAR_HEARING;
      far.level = campAir ? this.heardCamp.level : 0;
      far.pan = this.heardCamp.pan;
      far.highs = this.heardCamp.highs;
      far.id = camp;
      far.air = campAir;
      near.level = air ? this.crackle.level * this.crackleGain(time) : 0;
      near.pan = this.crackle.pan;
      near.highs = this.crackle.highs;
      near.id = id ?? (bowlIndex === undefined ? undefined : `bowl-${bowlIndex}`);
      near.air = air;
      sound.fires(far, near);
    }
    for (const [id, f] of this.fires) {
      const burning = f.stage !== 'out';
      const b = burning && f.breath ? f.breath.at(time) : undefined;
      if (this.flicker) {
        if (f.light) f.light.breath = b && RICH.motion ? { gain: b.gain, radius: b.radius } : undefined;
        if (f.glow) f.glow.gain = b && RICH.motion ? 0.9 * b.gain : undefined;
      }
      if (!active) continue;
      if (!burning) {
        this.smallCracks.get(f.spr)?.clear();
        continue;
      }
      const heard = this.crackle.id === id;
      const visible = (f.pv?.visible || f.flame.visible || f.spr.visible) && this.fireInView(f.spr.x, f.spr.y, FIRE_SPRITE_PAD);
      if (!heard && !visible) continue;
      const air = this.fireAir(f.spr, rain, read && !heard, id, f);
      if (visible && f.wild && this.fireAnswers && RICH.motion && f.pv?.visible) {
        f.wild.source.crackAir = air;
        f.wild.sparks.onCrack ??= (event) => {
          if (this.crackle.id === id) sound.fireCrack('fire', event);
        };
      } else {
        const event = this.smallFireCrack(f.spr, time, f.spr.x, f.spr.y - f.rise.pop, air, !!visible, app.painted ? undefined : f.pop);
        if (event && heard) sound.fireCrack('fire', event);
      }
    }
    if (active) {
      for (const id of this.campLit) {
        if (this.b.camps[id]?.slot !== 'fire') continue;
        const fire = this.campArt.get(id);
        if (!fire) continue;
        const heard = this.heardCamp.id === id;
        const visible = this.fireInView(fire.x, fire.y, FIRE_SPRITE_PAD);
        if (!heard && !visible) continue;
        const air = this.fireAir(fire, rain, read && !heard);
        const ring = this.ringFires.get(id);
        if (visible && ring?.wild && this.fireAnswers && RICH.motion && ring.pv?.visible) {
          ring.wild.source.crackAir = air;
          ring.wild.sparks.onCrack ??= (event) => {
            if (this.heardCamp.id === id) sound.fireCrack('camp', event);
          };
          continue;
        }
        const event = this.smallFireCrack(fire, time, fire.x, fire.y - 4, air, visible);
        if (event && heard) sound.fireCrack('camp', event);
      }
      for (let i = 0; i < this.bowls.length; i++) {
        const { flame, post } = this.bowls[i]!;
        const heard = this.crackle.bowlIndex === i;
        const visible = this.fireInView(post.x, post.y, FIRE_SPRITE_PAD);
        if (!heard && !visible) continue;
        const air = this.fireAir(post, rain, read && !heard, undefined, undefined, 0.65);
        const event = this.smallFireCrack(post, time, flame.x, flame.y, air, visible);
        if (event && heard) sound.fireCrack('fire', event);
      }
    }
  }

  private crackleGain(time: number): number {
    if (this.crackle.bowl) return BOWL_CRACKLE;
    const fire = this.crackle.id === undefined ? undefined : this.fires.get(this.crackle.id);
    return (fire?.breath?.at(time).gain ?? 1) * (fire?.stageRise?.shown.lit ?? 1);
  }

  private heardCamp: Scape['fire'] = { level: 0, pan: 0 };
  private lastCampCrackle?: Phaser.GameObjects.Sprite;
  private lastCrackle?: Phaser.GameObjects.GameObject;
  private readonly smallCracks = new WeakMap<Phaser.GameObjects.GameObject, FireCracks>();
  private readonly fireSoundAir = new WeakMap<Phaser.GameObjects.GameObject, FireAir>();

  private fireAir(sprite: Phaser.GameObjects.GameObject & { x: number; y: number }, rain: number, read: boolean,
    id?: string, fire?: Fire, strength = 1): FireAir {
    let air = this.fireSoundAir.get(sprite);
    const level = fire && fire.stage === 'out' ? 0 : fire?.stageRise.shown.loop ?? 1;
    if (air && !read && (air.level === 0) === (level === 0)) return air;
    if (!air) {
      air = { strength, wind: 0, rain };
      this.fireSoundAir.set(sprite, air);
    }
    const s = this.session!;
    const sheltered = fire?.sheltered;
    air.wind = sheltered ? 0 : (app.painted?.windAtWorld(sprite.x, sprite.y, this.localWind).strength ?? this.air.windStrength);
    air.rain = sheltered ? 0 : rain;
    air.sheltered = sheltered;
    air.level = level;
    air.heat = fire?.life?.heat;
    if (fire && id !== undefined) {
      const state = shownOf(s);
      const burn = fireOf(state, id);
      const fuel = ((burn?.until ?? s.tick) - s.tick) / logMsOf(this.b, state, id);
      air.strength = fireStrength(Math.min(this.b.params.fire.cap, fuel));
      air.sinceLit = s.tick - (burn?.lit ?? -Infinity);
      air.fedAt = fire.fedAt;
      air.sinceFeed = s.tick - fire.fedAt;
    }
    return air;
  }

  private smallFireCrack(from: Phaser.GameObjects.GameObject, time: number, x: number, y: number, air: FireAir,
    visible: boolean, emitter?: Emitter): FireCrack | undefined {
    let cracks = this.smallCracks.get(from);
    if (!cracks) {
      cracks = new FireCracks(hash(Math.floor(x), Math.floor(y)));
      this.smallCracks.set(from, cracks);
    }
    const event = cracks.step(time, air);
    if (!event?.sparks || !visible) return event;
    const born = emitter ? emitter.setPosition(x, y).explode(event.sparks) : this.effects.burst('fx-spark', x, y, event.sparks);
    if (born) return event;
  }

  /** Where the threats are heard from: the player as drawn, in tiles. */
  private hearingSpot(): Spot {
    return [this.player.x / T, this.player.y / T - 0.5];
  }

  /** The drawn animals: those in reach of her ear, four times a second, each heard from where it is drawn (audio/wild-calls.ts). */
  private hearWild({ at, minute, hunter }: NatureFrame): void {
    if (!this.wild) return;
    const animals = this.wild.heardNear(...at, wildReach);
    for (const { kind } of animals.near) {
      const { call, flee } = WILD_CARDS[kind]!;
      sound.voicesNear(flee.voice);
      if (flee.alarm) sound.voicesNear(flee.alarm);
      if (call) sound.voicesNear(call.voice);
    }
    const heard = this.wildCalls.look({ now: this.time.now / 1000, hour: minute / 60, at, ...animals, wolf: hunter < WOLF_NEAR, birdsRest: sound.songbirdsRest, indoors: this.room !== undefined });
    for (const { voice, row, tiles, dx, at: from } of heard) sound.voice(voice, row, { owner: 'world', tiles, dx }, from);
  }

  /** The predators as the player hears them: where each is drawn, and whether it is out now. */
  private threats(s: GameSession): Threat[] {
    const threats: Threat[] = [];
    const atRest = wolvesAtRest(this.fireside, s.state, this.fightOn?.attacking(s.tick) === true);
    for (const h of this.hazards) {
      if (h.kind !== 'predator' || !h.rule) continue;
      threats.push({ id: h.rule.id, kind: 'predator', at: [h.spr.x / T, h.spr.y / T - 0.5], out: windowOpen(this.b, h.rule, s.tick) && this.wolfShown(h, s), atRest });
    }
    return threats;
  }

  /**
   * The threat telegraph's far and near beats (NEXT.md 12 c): the prowl grows as the player comes near a drawn
   * predator, whose eyes already show in the dark; after dark a far howl now and then, and the first of a night
   * goes up in the toast band. The mute covers the sounds and never the toast.
   */
  private hearThreats(s: GameSession): void {
    if (!this.telegraph) return;
    const dusk = isNight(this.b, s.tick) ? lastDusk(this.b, s.tick) : null;
    const threats = this.threats(s);
    const hunter = nearestHunter(this.hearingSpot(), threats);
    if (hunter < DISTANCES.threat.gone) sound.near('growl', 'snarl');
    if (dusk !== null && hunter < DISTANCES.howl.gone) sound.near('howl');
    const heard = this.telegraph.hear(this.time.now, dusk, this.hearingSpot(), threats, s.state.player.chase?.hazard ?? null);
    const prowl = heard.near.prowl;
    sound.bed('prowl', prowl?.level ?? 0, prowl?.pan ?? 0);
    if (!heard.far) return;
    const { sfx, gain, tiles, dx } = heard.far;
    sound.sfx(sfx, { gain, heard: { owner: 'world', tiles, dx } });
    if (heard.far.first) app.ui.toast(HOWL_LINE, 'info');
  }

  /** Beat 4 of the telegraph: each `hurt` from a predator starts one drawn bite, and the health meter shows it. */
  private biteDrawn(events: readonly GameEvent[]): void {
    const t = this.b.params.hazard.predator.telegraph;
    if (!this.bites || !t) return;
    const fresh = this.bites.take(events, this.time.now);
    if (fresh.length === 0) return;
    app.ui.meterHit(t.hit_ms);
    this.bittenClip();
    for (const bite of fresh) if (!this.leap(bite.id)) sound.sfx('snap', { heard: this.hazardHeard(bite.id) });
  }

  /**
   * The drawn wolf's leap at a bite the kernel tells (DECISIONS 2026-11-22), when none was planned ahead (`planBite` starts it early, so
   * its contact falls on this `hurt`). Only the side sheets exist, so a player more above or below the wolf than beside it, a wolf with no
   * bite sheet and reduced motion keep the code lunge (`Bites.pose`). Display only. Returns whether a leap plays now or is under way.
   */
  private leap(id: string): boolean {
    const h = this.hazards.find((x) => x.rule?.id === id);
    const art = h?.art;
    // a wolf that keeps its den never comes to the player: a leap there would shut its jaws on nothing
    if (!h?.rule?.round || !art || !RICH.motion) return false;
    const now = this.time.now;
    if (art.bite || art.feint || art.snap || this.leaptNow(h, now)) return true;
    return this.startBite(h, undefined, now);
  }

  /** Whether the drawn wolf's last leap is the one a `hurt` told now belongs to. */
  private leaptNow(h: (typeof this.hazards)[number], now: number): boolean {
    return h.art?.lastLeap !== undefined && now - h.art.lastLeap < LEAP_COVERS_MS;
  }

  /**
   * Starts the leap's sheet on the side the player is on, from where the wolf stands; false when no sheet fits (a player above or below).
   * With no plan the kernel has told the bite already: no crouch, the sink and straight into the strike.
   */
  private startBite(h: (typeof this.hazards)[number], plan: BitePlan | undefined, now: number): boolean {
    const art = h.art;
    if (!art?.foot || !h.creature) return false;
    const dir = leapSide(this.player.x - art.foot.x, this.player.y - art.foot.y);
    if (!dir) return false;
    const found = creatureClipFor(this.b.sprites as CreatureSprites, h.creature, 'bite', dir);
    if (!found) return false;
    art.dir = dir;
    delete art.turn;
    const timing = timingOf(found);
    const shape = plan ?? { ...planFor(h.rule?.id ?? '', 0, timing), tell: sinkMs(timing) };
    art.bite = { found, start: now, plan: shape, stop: hitstopMs(RICH.motion, true), warn: plan !== undefined };
    art.lastLeap = now;
    art.trail = [];
    delete art.root;
    return true;
  }

  /**
   * Plans the drawn bite ahead of the kernel's: while a hunt runs, `lead` ms before the kernel's next bite (nextBiteAt) the wolf begins its
   * crouch or its feint, so the jaws shut on the bite's own tick and the player sees the wind-up. Each bite of the hunt gets its own plan
   * (`planFor`: a leap or a feint, the tell between the sheet's two lengths, the waits varied). `dueNow` says when.
   */
  private planBite(h: (typeof this.hazards)[number], s: GameSession, now: number): void {
    const art = h.art;
    const chase = s.state.player.chase;
    if (!art?.foot || !h.creature || !h.rule?.round || !chase || chase.hazard !== h.rule.id || !RICH.motion) return;
    if (art.bite || art.feint || art.snap || art.planned === chase.bites) return;
    const dir = leapSide(this.player.x - art.foot.x, this.player.y - art.foot.y);
    const found = dir ? creatureClipFor(this.b.sprites as CreatureSprites, h.creature, 'bite', dir) : undefined;
    if (!dir || !found) {
      // no sheet for this side: the snap, planned ahead so its draw back is seen; it starts so that its contact falls on the bite
      const left = nextBiteAt(this.b, chase) - s.tick;
      if (left > WARN_AHEAD_MS) return;
      art.planned = chase.bites;
      art.snap = { start: now + left - SNAP_LEAD_MS, stop: hitstopMs(RICH.motion, true) };
      art.lastLeap = now;
      return;
    }
    const timing = timingOf(found);
    const left = nextBiteAt(this.b, chase) - s.tick;
    const plan = dueNow(planFor(h.rule.id, chase.bites, timing), left, timing);
    if (!plan) return;
    art.planned = chase.bites;
    // found a frame or so after it fell due: it is counted from when it should have begun, so the jaws shut on the bite's tick
    const start = now - Math.max(0, biteLead(plan, timing) - left);
    if (plan.variant === 'feint') art.feint = { found, start, plan };
    else this.startBite(h, plan, start);
  }

  /** How far toward the player the planned front snap holds the wolf now (`snapAt`), and its sound at the contact; undefined with none. */
  private snapNow(h: (typeof this.hazards)[number], now: number): number | undefined {
    const art = h.art;
    if (!art?.snap) return undefined;
    const elapsed = now - art.snap.start;
    const reach = snapAt(elapsed, art.snap.stop);
    if (!art.snap.contact && elapsed >= SNAP_LEAD_MS) {
      art.snap.contact = true;
      sound.sfx('snap', { heard: this.heardAt(h.spr.x, h.spr.y, 'world') });
    }
    if (reach === undefined) delete art.snap;
    return reach;
  }

  /**
   * What each outcome of a fight does the frame it is told (fight-feel.ts `blowOf`): its sounds, and for the figure's blow that lands on a
   * drawn wolf, the wolf's picture held for the hit-stop and shown white for the flash frames. The bite's snap has one source: a leap or
   * snap drawn for it makes its own.
   */
  private hitBeat(events: readonly GameEvent[]): void {
    const now = this.time.now;
    for (const e of events) {
      const blow = blowOf(e, RICH.motion);
      if (!blow) continue;
      const wolf = this.hazards.find((x) => x.rule?.id === (blow.foe ?? blow.from));
      const drawn = blow.by === 'foe' && wolf !== undefined && this.leaptNow(wolf, now);
      for (const s of blow.sounds) if (!(drawn && s.id === 'snap')) sound.sfx(s.id, { gain: s.gain });
      if (!blow.foe || !wolf?.art || !wolf.spr.visible) continue;
      wolf.art.freezeUntil = now + blow.stopMs;
      if (blow.flashMs > 0) this.effects.flash(wolf.spr, blow.flashMs, now);
    }
  }

  /**
   * The figure's strike clip starts on its contact frame: the kernel tells a blow when the swing is over, landed or missed, so the picture,
   * the flash, the number and the sound share one frame, and a landed one is held there for the hit-stop. The streak behind the fist is cut from the sheet's own lightest colour there.
   */
  private landStrike(stopMs: number): void {
    const found = this.figure.current;
    const strike = found && strikeOf(found.key);
    if (!found || !strike) return;
    const now = this.time.now;
    this.figure.land(found, now, strike.contact, stopMs);
    this.drawClip(now);
    const colour = this.fistColour(found.key, strike);
    if (RICH.motion && colour !== undefined) this.swing = { key: found.key, at: now, stopMs, colour };
  }

  /** The lightest colour of the sheet round the fist at its contact: one read of the picture, kept for the sheet. */
  private fistColour(key: string, strike: NonNullable<ReturnType<typeof strikeOf>>): number | undefined {
    const known = this.fists.get(key);
    if (known !== undefined) return known;
    const frame = this.textures.get(key).get(strike.contact);
    const [fx, fy] = strike.path[strike.path.length - 1]!;
    const probe = document.createElement('canvas');
    probe.width = probe.height = 7;
    const ctx = probe.getContext('2d', { willReadFrequently: true });
    if (!ctx) return undefined;
    ctx.drawImage(frame.source.image as CanvasImageSource, frame.cutX + fx - 3, frame.cutY + fy - 3, 7, 7, 0, 0, 7, 7);
    const data = ctx.getImageData(0, 0, 7, 7).data;
    const around: number[] = [];
    for (let i = 0; i < data.length; i += 4) if (data[i + 3]! > 200) around.push((data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!);
    const colour = lightest(around);
    if (colour !== undefined) this.fists.set(key, colour);
    return colour;
  }

  /** The swing streak under way, drawn after the figure's clip: two short lines trailing the fist, then gone (fight-feel.ts). */
  private drawStreak(now: number): void {
    this.streakGfx?.clear();
    const k = this.swing;
    if (!k) return;
    const alpha = streakAlpha(now - k.at, k.stopMs);
    const strike = strikeOf(k.key);
    if (!strike || alpha <= 0 || this.figure.current?.key !== k.key) {
      this.swing = undefined;
      return;
    }
    const p = this.player;
    this.streakGfx ??= this.add.graphics();
    this.streakGfx.setDepth(p.depth + 0.1);
    const path = strike.path.map((at) => sheetPoint(p, at));
    for (const r of streakRuns(path, 6 * p.scaleX, 20 * p.scaleX)) {
      this.streakGfx.lineStyle((0.5 + 1.5 * r.k) * p.scaleX, k.colour, alpha * (0.15 + 0.7 * r.k));
      this.streakGfx.lineBetween(r.x0, r.y0, r.x1, r.y1);
    }
  }

  private haloPlants = new HaloPlants<Phaser.GameObjects.Sprite>();

  /** The halo of each start's tool that lies as an object and of each dropped thing, as near as she is and as far as she sees it. */
  private placeHalos(s: GameSession): void {
    const painted = app.painted;
    if (!painted) return;
    const things: HaloThing[] = this.packs?.lying() ?? [];
    for (const tool of toolsLying(this.b, s.state)) {
      const image = this.digs.get(tool.id);
      if (image?.getData('lain')) things.push({ image, rarity: this.b.items[tool.item]?.rarity });
    }
    // by night: the light she holds, listed once a frame, and every light for what lies within her reach
    const lights = this.night > 0 ? (this.pool?.lastLights ?? []) : [];
    const held = lights.filter((l) => l.held);
    this.halos.frame(things, { x: this.body.x / ART_PX, y: this.body.y / ART_PX }, {
      night: this.night,
      mist: painted.mistOn,
      levelAt: (x, y) => poolLevelAt(x, y, held, this.night, POOL_ART),
      anyAt: (x, y) => poolLevelAt(x, y, lights, this.night, POOL_ART),
      now: this.time.now,
      cover: (image) => {
        const plants = this.haloPlants;
        if (plants.relist(this.nodes, (id) => letsHaloThrough(resourceOf(this.b, id)))) return 'unread';
        // whatever else stands and could lie under a halo lifted over the night's pool: the same bodies `unlitBodies` lists, and the sign boards, which the pool's list leaves out
        const bodies = [...this.signBoards.restAt.keys(), ...(this.wild?.sprites() ?? [])];
        for (const h of this.hazards) bodies.push(h.spr);
        for (const p of this.people) bodies.push(p);
        if (this.walker) bodies.push(this.walker.img);
        for (const g of this.kitCasters()) {
          if (!plants.has(g) && !LYING_PIECES.test(g.texture.key)) bodies.push(g);
        }
        return painted.coverOf(coverPoints(image.x, image.y, image.displayWidth, image.displayHeight), image.depth, plants.list, bodies);
      },
    });
  }

  /**
   * The town's smoke as a marker (NEXT 16 d, frames hook-3-day-edge and hook-3-night-edge): one column of single
   * puffs bending at the top, held on the view's edge toward the nearest chimney while that is off screen, and
   * drawn at the chimney while it is in view but still under the mist (always, when the chimney has no smoke of its
   * own). It shows once the bridge is mended. It dims with the night.
   */
  private placeSmoke(s: GameSession, clears: Clear[], time: number): void {
    // the smoke is the bridge's pay: it shows once the first mend is in the save
    const chimney = !app.painted && shownOf(s).player.restored.length > 0 ? nearestChimney(this.chimneys, { x: s.pos[0] * T, y: s.pos[1] * T }) : undefined;
    if (!chimney) {
      this.smokeMark.forEach((img) => img.setVisible(false));
      return;
    }
    if (this.smokeMark.length === 0) {
      this.smokeMark = SMOKE_PUFFS.map((p) => this.add.image(0, 0, 'fx-smoke-mark').setOrigin(0.5, 1).setScale(p.size).setDepth(DEPTH.motes + 1));
    }
    const at = smokeAt(this.cameras.main.worldView, chimney, SMOKE_INSET);
    // in view with the mist gone from it, the chimney's own thread of smoke is the cue
    const hidden = RICH.motion && !at.edge && mistDensity(clears, this.b.map.width, this.b.map.height, chimney.x / T, chimney.y / T) === 0;
    const alpha = smokeAlpha(this.night);
    const sway = RICH.motion ? Math.sin(time / 900) : 0;
    this.smokeMark.forEach((img, i) => {
      const p = SMOKE_PUFFS[i]!;
      img.setVisible(!hidden).setPosition(Math.round(at.x + p.dx + sway * (p.dx / 3)), Math.round(at.y + p.dy)).setAlpha(alpha * (1 - i * 0.12));
    });
  }

  /**
   * The day's evening, chosen when the day or its sky changes. While the evening shows, a changed sky waits until it is over, so the colour never turns in one frame; a server's
   * first word on the day's sky does not wait (until it comes, the phone holds yesterday's), nor does a sky a still or a test picks.
   */
  private chooseEvening(s: GameSession, day: number, sky: WeatherName | undefined, cloud: number, minute: number, moment?: number): void {
    const m = app.painted;
    if (!m) return;
    const forced = this.skyForce !== null || this.cloudForce !== null;
    if (day === this.eveningDay && this.eveningSky !== undefined && this.eveningFresh && !forced && moment === undefined && eveningShows(minute)) return;
    this.eveningDay = day;
    this.eveningSky = sky;
    this.eveningCloud = cloud;
    this.eveningMix = moment;
    this.eveningFresh = Math.floor(s.state.tick / this.b.params.day_length_ms) === day;
    // the world's own number of the day, not the player's: everyone under one sky has one evening
    this.gradeRows = eveningRowsOf(m.scene, this.air.now.season, skyNumber(s.state, day), sky, cloud, moment);
  }

  private shadeFor(s: GameSession): void {
    const minute = minuteOfDay(this.b, s.tick);
    this.night = nightAt(minute);
    // with the light layer on, the hour's shade is the layer's (params light.keys); the plain valley keeps its veil
    const alpha = this.light ? 0 : shadeAt(this.night);
    this.shade.setFillStyle(0x172a52, alpha).setVisible(alpha > 0);
    this.frameLook = frameAt(this.night, RICH.light);
    this.drawFrame();
    for (const d of this.dapples) d.setAlpha(dappleAt(this.night));
    // the day's own sky: clear on some days, one cloud on others, heavy on a few
    const day = Math.floor(s.tick / this.b.params.day_length_ms);
    // and the region's weather over it (issue 581): under rain or fog the whole sky is cloud, drawn as one even light
    const air = this.air.read(s, this.skyForce, this.cloudForce, this.gloomForce);
    const sky = this.air.word;
    const k = cloudBucket(air.cloud);
    this.cloudDay = k;
    this.worldAir.overcast = isOvercast(air.light);
    // the painted land takes the day's sky too: under rain or fog its sun is overcast (painted-sun.ts), and a day with no clouds draws no drifting patches
    app.painted?.setSky(air.light, k > 0, dayGloom(air.gloom, this.night), this.air.moving ? air : undefined);
    app.painted?.setWind(this.air.wind, this.windWeatherAt, s.state.sky ?? 0);
    this.stormLamps = stormShare(air.gloom, this.night);
    this.stormAhead = this.stormLamps === 0 && dayGloom(air.gloom, this.night) > 0;
    if (this.light) this.light.storm = this.stormLamps;
    const moment = this.air.moving ? Math.round(air.eveningMix * 40) / 40 : undefined;
    const changed = this.air.moving ? moment !== this.eveningMix && eveningShows(minute) : sky !== this.eveningSky || k !== this.eveningCloud || this.eveningMix !== undefined;
    if (day !== this.eveningDay || changed) this.chooseEvening(s, day, sky, k, minute, moment);
    this.worldAir.shade(this.b, k, minute, this.night, air.mist, this.air.fogLook);
    // the rain's light goes with the cloud shade, gone by 20:00, so the night stays the night under every weather
    if (this.rainWash) {
      const wash = air.wash * cloudAt(this.night);
      this.rainWash.setVisible(wash > 0).setAlpha(wash);
    }
    this.showRain(air.rain);
    // the sway's pass costs a full screen: it runs only while the view holds ground whose colours move (motion.ts)
    if (this.gust) this.gust.setActive(this.swaysInView());
    this.showHazards(s);
    const isNight = this.night >= 0.5;
    if (isNight !== this.wasNight) {
      const flipped = this.wasNight !== undefined;
      this.wasNight = isNight;
      if (flipped) {
        // a riddle answered by night or by day: the slot the player stands in is entered again at the flip
        this.inside.clear();
        this.arrive(s);
      }
      if (isNight) {
        this.flies.start();
        this.motes?.stop();
      } else {
        this.flies.stop();
        this.motes?.start();
      }
    }
    // the bed is the region card's for the hour; the cards hold the two beds there are until the owner's sound pick (#464)
    const bed = this.air.region?.ambience[isNight ? 'night' : 'day'] ?? (isNight ? 'night' : 'day');
    if (bed !== this.bedNow) {
      this.bedNow = bed;
      sound.ambience(bed);
    }
  }

  /** At night: eyes at the edge of the forest that close when you come near, and whispers by the ruins. By a burning fire no whisper comes, and the eyes open beyond its reach. */
  private haunt(s: GameSession, time: number): void {
    const [px, py] = s.pos;
    for (const eye of this.eyes) {
      const ex = Math.floor(eye.x / T);
      const ey = Math.floor(eye.y / T);
      if ((Math.max(Math.abs(ex - px), Math.abs(ey - py)) <= 3 || (this.fireside && inReach(this.fireside, ex, ey))) && !eye.getData('leaving')) {
        eye.setData('leaving', true);
        this.tweens.killTweensOf(eye);
        this.tweens.add({ targets: eye, alpha: 0, duration: 140, onComplete: () => this.dropEye(eye) });
      }
    }
    if (this.room) {
      // nothing haunts a player who is in a house, nor in the first moment outside
      this.nextEyes = Math.max(this.nextEyes, time + 5000);
      this.nextWhisper = Math.max(this.nextWhisper, time + 18_000);
      return;
    }
    if (this.night < 0.6 || app.ui.blocking) return;
    if (time >= this.nextEyes) {
      this.nextEyes = time + 5000 + Math.random() * 7000;
      if (this.eyes.size < 2) this.openEyes(px, py);
    }
    // by the fire no whisper comes, and none waits for her first step away
    if (this.fireside) this.nextWhisper = Math.max(this.nextWhisper, time + 18_000);
    else if (time >= this.nextWhisper) {
      this.nextWhisper = time + 18_000 + Math.random() * 17_000;
      this.whisper(px, py);
    }
  }

  private openEyes(px: number, py: number): void {
    const view = this.cameras.main.worldView;
    const spots = this.eyeSpots.filter(([x, y]) => {
      const d = Math.max(Math.abs(x - px), Math.abs(y - py));
      return d >= 5 && d <= 9 && !(this.fireside && inReach(this.fireside, x, y)) && view.contains(x * T + T / 2, y * T + T / 2);
    });
    if (spots.length === 0) return;
    const [x, y] = pickOf(spots);
    const eye = this.add.image(x * T + 4 + Math.floor(Math.random() * 8), y * T + 5 + Math.floor(Math.random() * 6), 'fx-eye').setOrigin(0).setDepth(DEPTH.glow).setAlpha(0);
    this.eyes.add(eye);
    const hold = 1500 + Math.random() * 2000;
    this.tweens.chain({
      targets: eye,
      tweens: [
        { alpha: 0.9, duration: 400 },
        { alpha: 0, duration: 90, delay: hold / 2, yoyo: true },
        { alpha: 0, duration: 500, delay: hold / 2 },
      ],
      onComplete: () => this.dropEye(eye),
    });
  }

  private dropEye(eye: Phaser.GameObjects.Image): void {
    this.eyes.delete(eye);
    eye.destroy();
  }

  private whisper(px: number, py: number): void {
    const near = [...this.b.map.slots.filter((s) => s.kind === 'ruin'), ...this.empty]
      .map((slot) => ({ slot, d: Math.max(Math.abs(slot.x + slot.w / 2 - px), Math.abs(slot.y + slot.h / 2 - py)) }))
      .filter((n) => n.d <= 9)
      .sort((a, b) => a.d - b.d)[0];
    if (!near) return;
    const { slot } = near;
    const wx = (slot.x + Math.random() * slot.w) * T;
    const wy = (slot.y + Math.random() * slot.h) * T;
    sound.sfx('whisper', { heard: this.heardAt(wx, wy, 'world') });
    const el = document.createElement('div');
    el.className = 'whisper';
    el.textContent = pickOf(WHISPERS);
    this.pin(el, wx, wy, 3600);
  }

  // ------------------------------------------------------------ page elements over the world

  /** How dark the valley is now: 0 by day, 1 at night. */
  get darkness(): number {
    return this.night;
  }

  /**
   * How dark it stands at a fire: the hour's shade, or the dark of a storm by day, which the same pool of light lifts. The smoke and the embers stand over that pool with their
   * flame: under it their light grey was lifted as ground is, and showed as a cream cloud with cut edges.
   */
  get fireDark(): number {
    return Math.max(this.night, app.painted && this.pool && this.fireAnswers ? this.stormLamps : 0);
  }

  /** Daylight lost in the room while its windows face the front. */
  get roomWeather(): { readonly shade: number; readonly sun: number; readonly lamp: number } {
    const { moving, now } = this.air;
    const out = ROOM_AIR;
    out.shade = moving ? now.dim : 0;
    out.sun = moving ? now.light : 1;
    out.lamp = moving ? this.stormLamps : 0;
    return out;
  }

  sleptOutside(s: GameSession, from: number, until: number, before = s.sky()) {
    const air = new DayAir(this.b);
    const length = this.b.params.day_length_ms;
    const read = (tick: number) => air.read({ tick, pos: s.pos, state: s.state, sky: () => Math.floor(tick / length) === Math.floor(from / length) ? before : s.sky() }, this.skyForce, this.cloudForce, this.gloomForce);
    const weather = sleptWeather(air, from, until, seedOf(this.b.map.id), read);
    const { rain: dawnRain, cloud, hush } = read(until);
    const dawn = natureAt(this.b, until, this.body.x / ART_PX, this.body.y / ART_PX, cloud, app.painted?.houseDawn(), Infinity, this.trees);
    return { ...weather, dawn: { ...dawn, hush }, dawnRain };
  }

  /** What a window looks out on now: the hour, the day's sky as `shadeFor` reads it, and the valley's mist over the ground before the house of `npcId`. A minute's step, and the rain in twentieths, so a window is not worked out anew each frame. */
  outsideNow(s: GameSession, npcId?: string): Outside {
    const minute = Math.floor(minuteOfDay(this.b, s.tick));
    const air = this.air.read(s, this.skyForce, this.cloudForce, this.gloomForce);
    const door = npcId === undefined ? undefined : doorTileOf(this.b, npcId, (id) => npcTile(this.b, id));
    const [x, y] = door ?? s.pos;
    const { width, height } = this.b.map;
    // the cloud over the doorstep, in hundredths: its rim takes seconds to pass, so the sun on the floor goes and comes slowly
    const cloud = Math.round((app.painted?.cloudOver((x + 0.5) * T, (y + 0.5) * T) ?? 0) * 100) / 100;
    // a painted land hides the veil the mist and the banks hang in (painted.ts), so its windows show neither
    const drawn = this.veil?.visible ? mistDensity(this.worldAir.mistDrawn ?? [], width, height, x + 0.5, y + 0.5 - WINDOW_VIEW) : undefined;
    // in fiftieths: under a hundredth of the panes' light a step
    const misted = Math.round(this.air.misted(s, air.sun, air.season, this.skyForce !== null || this.gloomForce !== null) * 50) / 50;
    const cent = (n: number): number => Math.round(n * 100) / 100;
    // in twentieths and hundredths: a pane is worked out again when something on it can be seen to change
    const windX = Math.round(this.windAtFire((x + 0.5) * T, (y + 0.5) * T) * 20) / 20;
    return { minute, night: nightAt(minute), misted, light: cent(air.light), dim: this.air.moving ? cent(air.dim) : undefined, moonLift: cent(air.moonLift), haze: app.painted ? cent(air.haze) : 0, rain: Math.round(air.rain * 20) / 20, gloom: cent(dayGloom(air.gloom, nightAt(minute))), cloud, windX, ...hazeOutside(minute, air, this.air.fogLook, drawn) };
  }

  roomPoints(house: string, panes: readonly Pane[]): PanePoint[] {
    return app.painted?.roomPoints(house, panes, this.lamps) ?? [];
  }

  roomPointShare(house: string | undefined, minute: number): number {
    return house === undefined ? poolAt(minute, 'lamp', this.stormLamps) : app.painted?.roomHouseShare(house, minute) ?? 0;
  }

  private worldToPage(x: number, y: number): { x: number; y: number } {
    const cam = this.cameras.main;
    // the page is laid out in CSS pixels, the canvas is in the device's
    return worldToPage(cam.worldView, cam.zoom, pixelRatio(), x, y);
  }

  /** Shows a page element over a world point for a while. */
  private pin(el: HTMLElement, x: number, y: number, ms: number): void {
    this.labelLayer.add(el, x, y);
    window.setTimeout(() => this.labelLayer.remove(el), ms);
  }

  /** The layer follows the camera (one transform, written when the view moved); the lit signs give way to the figure by their cached sizes. */
  private placeLabels(): void {
    const cam = this.cameras.main;
    const view = cam.worldView;
    const k = pageScale(cam.zoom, pixelRatio());
    this.labelLayer.place(view, k);
    // the figure's box on the page, once: her feet and the top of her head (FIGURE_ART_H art pixels above them)
    let figure: Box | undefined;
    for (const spot of this.signOn) {
      const at = this.labelLayer.pageOf(spot.label, view, k);
      if (!at) continue;
      // the label gives way while she stands under it (signature.ts)
      figure ??= this.outdoorFigure();
      const key = `${window.innerWidth}x${k}`;
      if (spot.size?.key !== key) spot.size = { w: spot.label.offsetWidth, h: spot.label.offsetHeight, key };
      spot.label.classList.toggle('yield', boxesMeet(labelBox(at, spot.size.w, spot.size.h), figure));
    }
  }

  private outdoorFigure(): Box {
    const feet = this.worldToPage(this.player.x, this.player.y);
    const head = this.worldToPage(this.player.x, this.player.y - (FIGURE_ART_H * T) / ART_PX);
    return figureBox({ x: feet.x, y: feet.y }, head.y);
  }

  /** Where the player's figure stands on the page (CSS px), indoors in the room's own view: what a box or a label leaves in sight. */
  figureOnPage(): Box | undefined {
    if (this.room) return this.room.figureOnPage();
    return this.player ? this.outdoorFigure() : undefined;
  }

  /** A building's name shows while she is near it: the nearest within NEAR_TILES, and it stays to FAR_TILES (building-names.ts). */
  private showSignatures(s: GameSession): void {
    // the hysteresis memory is the last name chosen by her place; a panel hides the label without making her forget it
    const near = nameShownAt(s.pos, this.named, this.nameNear);
    this.nameNear = near;
    const shown = app.ui.blocking ? undefined : near;
    if (shown === this.nameShown) return;
    this.nameShown = shown;
    for (const spot of this.signSpots) {
      const on = spot.slot === shown;
      if (on === !!spot.on) continue;
      spot.on = on;
      spot.label.classList.toggle('on', on);
      if (!on) spot.label.classList.remove('yield');
    }
    this.signOn = this.signSpots.filter((p) => p.on);
  }

  // ------------------------------------------------------------ working

  private fishingSpotIds(): readonly string[] {
    return this.fishSpots ??= Object.keys(this.b.instances).filter((id) => {
      const r = this.b.resources[this.b.instances[id]!.source];
      return r !== undefined && resourceKind(r) === 'fish';
    });
  }

  /** The fish under every fishing spot that has fish, and the line while a cast is on. */
  private drawFishing(s: GameSession, time: number): void {
    if (!this.fishing) return;
    const view = this.cameras.main.worldView;
    const spots: { id: string; at: { x: number; y: number } }[] = [];
    for (const id of this.fishingSpotIds()) {
      const inst = this.b.instances[id]!;
      const x = inst.x * T + T / 2;
      const y = inst.y * T + T / 2;
      if (x < view.x - T || x > view.right + T || y < view.y - T || y > view.bottom + T) continue;
      if (!this.ready(s, id) && this.auto?.node !== id) continue;
      spots.push({ id, at: this.paintedFish(inst.x, inst.y) ?? { x, y } });
    }
    const node = this.auto?.kind === 'fish' ? placedAt(this.b, this.auto.node) : undefined;
    const toward = node && node.x * T + T / 2 < this.player.x ? -1 : 1;
    this.fishing.draw(time, spots, { x: this.player.x + toward * 3, y: this.player.y - 9 }, toward);
  }

  private faceNode(s: GameSession, nodeId: string): void {
    const inst = placedAt(this.b, nodeId);
    if (inst) this.faceTile(s, inst);
  }

  private faceTile(s: GameSession, at: { x: number; y: number }): void {
    const dx = at.x - s.pos[0];
    const dy = at.y - s.pos[1];
    if (dx === 0 && dy === 0) return;
    const dir: Dir = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
    s.facing = dir;
    // at a corner of the tile the figure looks along the diagonal, not along the side it stood by before
    this.look = facing8For([dx, dy], dir);
  }

  /** The work's bits, thrown up and out from a spot: one of the layer's bursts (effect-layer.ts). */
  private burst(texture: BurstTexture, x: number, y: number, n: number, ground?: number): void {
    this.effects.burst(texture, x, y, n, undefined, undefined, ground);
  }

  private startBusy(verb: string, ms: number, tick: number, what?: string): void {
    this.busyFrom = tick;
    this.busyVerb = verb;
    this.stepAway.begin(verb, app.controls.vector());
    // Lifting, setting down and throwing have their own motions.
    this.busyMs = verb === 'lift' || verb === 'setdown' || verb === 'throw' ? 0 : ms;
    this.busyBlows = verb === 'build' || verb === 'restore' ? 0 : undefined;
    this.hammer = hammerOf(what);
    if (this.busyBlows === 0) sound.near(this.hammer);
  }

  /** A direction pressed ends a craft, a build, a fire's laying, a mend or a dressing in this same frame, and all that was put in comes back; gathering ends in `workTick`. */
  private stepEndsWork(s: GameSession): void {
    if (!s.busy || this.auto) return;
    const free = !this.falling && !this.entering && !this.room && !s.paused && !app.ui.blocking;
    // with an account the server has made the step already and nothing comes back: she stays at it
    if (this.stepAway.asks(app.controls.vector(), free)) this.dropHandwork(s);
  }

  /** The craft, build, fire, mend or dressing under way is taken back whole. */
  private dropHandwork(s: GameSession): void {
    if (!this.stepAway.on) return;
    this.stepAway.on = false;
    if (!s.cancelWork()) return;
    this.busyMs = 0;
    this.busyBlows = undefined;
    this.faceFrame();
  }

  private busyVerb = '';

  /**
   * The body at a work that has no move of its own. On the painted land it keeps the look it stands in, and bends to what is on the ground (a fire, a thing built);
   * the walk sheet's two frames are the retired figure's, so the player turned into another person for as long as the work took.
   */
  private busyPose(s: GameSession, frame: number): void {
    if (!app.painted || !this.restStand(s)) return this.faceFrame(frame);
    if (this.figure.active) return;
    if (RICH.motion && AT_THE_GROUND.has(this.busyVerb) && this.playClip('pickup')) return;
    this.faceFrame();
  }

  private drawBusy(s: GameSession): void {
    this.bar.clear();
    if (this.auto) return;
    if (!s.busy) {
      if (this.busyMs > 0) {
        this.busyMs = 0;
        this.busyBlows = undefined;
        this.faceFrame();
      }
      return;
    }
    if (this.busyMs <= 0) return;
    const elapsed = s.tick - this.busyFrom;
    const k = Math.min(1, elapsed / this.busyMs);
    const x = this.player.x - 9;
    const y = this.player.y - 31;
    this.bar.fillStyle(0x1b1a2e, 1).fillRect(x, y, 18, 4);
    this.bar.fillStyle(0xf8de62, 1).fillRect(x + 1, y + 1, Math.round(16 * k), 2);
    if (this.busyBlows === undefined) {
      this.busyPose(s, Math.floor(s.tick / 160) % 2 === 0 ? 0 : 2);
    } else {
      const beat = beatAt(elapsed, this.busyMs);
      const blows = blowsDue(beat);
      this.busyPose(s, beat.down ? 2 : 0);
      if (blows > this.busyBlows) {
        this.busyBlows = blows;
        sound.sfx(this.hammer);
      }
    }
  }

  // ------------------------------------------------------------ danger

  /**
   * By day a hazard shows and can be walked around: the wolf sleeps, the trap
   * and the pit are plain to see. At night the wolf is awake, the pit is drawn
   * as by day under the night's own shade, and the trap is lost in the dark
   * (G30). The hour is the kernel's, not the shade's.
   */
  private showHazards(s: GameSession): void {
    const night = isNight(this.b, s.tick);
    for (const h of this.hazards) {
      const { spr, kind, rule, eyes, halo } = h;
      if (kind === 'predator') {
        // the still's two frames are asleep and awake; a drawn wolf's frames are its clip's, set as it is placed (`dressWolf`)
        const frame = night && spr.texture.frameTotal > 2 ? 1 : 0;
        if (!h.art && Number(spr.frame.name) !== frame) spr.setFrame(frame);
        const awake = rule !== undefined && windowOpen(this.b, rule, s.tick);
        spr.setVisible(this.wolfShown(h, s));
        eyes?.setVisible(awake);
        // a drawn wolf's glow is shown by `placePredators`, which knows whether this frame has an eye to light and where: here it is only
        // put out, or it showed for a frame where the eye had last been
        const lit = wolfGlowShown(awake, h.art?.bite !== undefined);
        halo?.setVisible(lit);
        if (h.art && !lit) h.gaze?.setVisible(false);
      } else {
        spr.setAlpha(night && kind !== 'pit' ? 0.12 : 1);
      }
    }
  }

  /** Whether a predator is drawn now: by day it is away and only its den and tracks show (`wolfDrawnAt`). */
  private wolfShown(h: { rule?: Hazard; run?: Run }, s: GameSession): boolean {
    const chase = s.state.player.chase;
    // a wolf that fell in the fight is drawn by its lying copy (`wolfCollapse`) alone: one wolf in every frame, though the hunt still names it
    if (h.rule && this.fightOn?.fallen.has(h.rule.id)) return false;
    const awake = h.rule !== undefined && windowOpen(this.b, h.rule, s.tick);
    return wolfDrawnAt(awake, chase !== null && chase.hazard === h.rule?.id, h.run !== undefined);
  }

  /**
   * Draw a walking predator from the kernel's clock and round, and while the kernel's hunt names
   * it, running after the player and then back to its round (`wolfDrawn`): drawn only, as the kernel
   * keeps it on its round and bites by its own clock. The moment a predator sees the player a "!"
   * stands over it, and a walking wolf's eyes flare (`SEEN`).
   */
  private placePredators(s: GameSession): void {
    const chase = s.state.player.chase;
    const since = chase ? s.tick - chase.since : -1;
    let alarmed: (typeof this.hazards)[number] | undefined;
    let flinch: [number, number] = [0, 0];
    const now = this.time.now;
    this.trailGfx?.clear();
    for (const h of this.hazards) {
      const { spr, rule, eyes, halo, flare } = h;
      const hunting = chase !== null && chase.hazard === rule?.id;
      if (hunting && bangAt(since)) alarmed = h;
      // a menu holds the kernel's clock, so the drawn bite waits with it
      if (h.art && s.paused) holdBite(h.art, frameTime(this.game.loop));
      if (hunting && h.art) this.planBite(h, s, now);
      else if (h.art) {
        dropUnstarted(h.art, now);
        h.art.planned = undefined;
      }
      // a wolf that keeps its den, or any wolf with motion reduced, draws no crouch: it holds the pose on the kernel's own clock
      if (h.art) h.art.held = hunting && (!rule?.round || !RICH.motion) && crouchHeld(nextBiteAt(this.b, chase) - s.tick);
      if (!rule?.round) {
        // a wolf that keeps its den stands where it was put, in its idle, looking the way its place says, and at her while it hunts her (`denHeading`)
        if (h.art && h.home) {
          const den: Spot = [rule?.rect.x ?? 0, rule?.rect.y ?? 0];
          const found = this.dressWolf(h, now, den, denHeading(den, h.art.rest, hunting ? s.state.player.at : undefined), h.home.x, h.home.y);
          this.placeGaze(h, found, rule !== undefined && windowOpen(this.b, rule, s.tick), hunting && flareAt(since) > 0);
        }
        this.snarl(h);
        continue;
      }
      const awake = windowOpen(this.b, rule, s.tick);
      const drawn = wolfDrawn(this.b, rule, s.state, s.tick, h.run, this.huntWalk(s));
      h.run = drawn.run;
      const [x, y] = drawn.at;
      const [hx, hy] = drawn.heading;
      const bottom = (y + 1) * T;
      // a bite drawn (the telegraph's act): the wolf lunges at the player and the player flinches away, once
      const pose = hunting && this.bites ? this.bites.pose(rule.id, this.time.now, RICH.motion) : undefined;
      const [ux, uy] = this.towardPlayer(x, y);
      if (pose) flinch = [ux * pose.flinch, uy * pose.flinch];
      // the leap is the sheet's own and the planned snap has its own path: no code lunge over either, nor after one for the same bite
      const leapt = h.art?.bite !== undefined || this.leaptNow(h, now);
      const snapped = this.snapNow(h, now);
      const reach = snapped ?? (pose && !leapt ? pose.lunge : 0);
      const lx = ux * reach;
      const ly = uy * reach;
      const [bx, by] = this.biteBack(h, hunting, (x + 0.5) * T, bottom, drawn.heading);
      const px = Math.round((x + 0.5) * T + bx + lx);
      const py = standRow(bottom + by + ly, h.art?.beside === true);
      if (h.art) {
        // the drawn wolf (#847): the sheet of its heading, walk while it moves and idle while it stands; the glow sits on its own eye
        const found = this.dressWolf(h, now, drawn.at, drawn.heading, px, py);
        spr.setDepth(h.art.foot?.y ?? py).setVisible(this.wolfShown(h, s));
        if (hunting) this.besideWolf = h;
        this.sortBeside();
        this.snarl(h);
        this.placeGaze(h, found, awake, hunting && flareAt(since) > 0);
        continue;
      }
      spr.setPosition(px, py).setDepth(py).setVisible(this.wolfShown(h, s));
      if (!eyes) continue;
      const faceY = spr.y - spr.displayHeight * 0.55;
      // steady at full strength while awake (the owner's pick): no pulse, no blink
      eyes.setPosition(Math.round(spr.x + hx * 4), Math.round(faceY + hy * 3)).setAngle(hx === 0 ? 0 : 90).setVisible(awake);
      halo?.setPosition(eyes.x, eyes.y).setAngle(eyes.angle).setVisible(awake);
      const flared = awake && hunting ? flareAt(since) : 0;
      flare?.setPosition(eyes.x, eyes.y).setAngle(eyes.angle).setAlpha(flared).setVisible(flared > 0);
    }
    this.markOver(this.bang, alarmed, 5);
    if (flinch[0] !== this.flinch[0] || flinch[1] !== this.flinch[1]) {
      this.flinch = flinch;
      if (!this.falling) this.standOnFeet();
    }
  }

  /**
   * The red point on a drawn wolf's own eye (one from the side, one on each of the two from the front, none from behind), larger as it sees the player. Every wolf has it, the ones
   * that keep a den too, and it stands over the valley's mist (`NIGHT_LAYERS.eye`): the body is hidden in there and the eye is the one hint of it. That depth is over the trees
   * as well, so an eye behind a crown, a wall or a body is put out (`gazeCovered`).
   */
  private placeGaze(h: (typeof this.hazards)[number], found: FoundCreature | undefined, awake: boolean, seen: boolean): void {
    const { art, gaze, spr } = h;
    // in the leap and the feint's crouch the sheet's own red eye shows, beside her on clear ground, and the point waits
    const leaping = art?.bite !== undefined || (art?.feint !== undefined && found === art.feint.found);
    const eye = found?.head && (DRAWN_EYE_AT[found.key.split('/').pop() ?? '']?.[Number(spr.frame.name)] ?? found.head);
    if (!found || !eye || !art?.foot || found.view === 'back' || !wolfGlowShown(awake, leaping)) {
      gaze?.setVisible(false);
      return;
    }
    const head = creaturePoint(art.foot.x, art.foot.y + (art.sunk ?? 0), found, eye, baseOf(spr));
    const x = Math.round(head.x * 4) / 4;
    const y = Math.round(head.y * 4) / 4;
    gaze
      ?.setTexture(`fx-wolf-${awake && seen ? 'seen' : 'eye'}${found.view === 'front' ? 2 : 1}`)
      .setPosition(x, y)
      .setVisible(!this.gazeCovered(h, x, y));
  }

  /**
   * Whether something that stands in front of the wolf has a pixel over its eye (from the front, over the middle between the two). An eye out of view asks nothing. The answer is
   * kept while the eye, the wolf's row and the land's pieces are the same, and GAZE_ASK_MS at the longest, so a tree that is felled or a body that walks by is seen too. It starts no
   * read of a picture (`standsOver`).
   */
  private gazeCovered(h: (typeof this.hazards)[number], x: number, y: number): boolean {
    const painted = app.painted;
    if (!painted?.baseMode) return false;
    const view = this.cameras.main.worldView;
    if (x < view.x - T || x > view.right + T || y < view.y - T || y > view.bottom + T) return false;
    const depth = h.spr.depth;
    const now = this.time.now;
    const pieces = painted.piecesVersion;
    const o = (h.over ??= { x: NaN, y: NaN, depth: 0, pieces: 0, at: 0, yes: false });
    if (o.x === x && o.y === y && o.depth === depth && o.pieces === pieces && now - o.at < GAZE_ASK_MS) return o.yes;
    o.x = x;
    o.y = y;
    o.depth = depth;
    o.pieces = pieces;
    o.at = now;
    return (o.yes = painted.standsOver(x, y, depth, true));
  }

  /**
   * How far a drawn wolf is held back from the kernel's place while it hunts, in world px: it rests where its bite (the leap sheet's
   * root motion and reach, or the code lunge) ends no nearer than the edge of the tile beside the player, and never on their tile
   * (`biteStand`). Held while the hunt lasts, and until its leap is over when the hunt ends in one (a bite that fells the player ends it as the jaws shut: the wolf would jump in front of
   * them and of the trees in that frame), and eased out after it, so the wolf does not jump back onto its round. Display only.
   */
  private biteBack(h: (typeof this.hazards)[number], hunting: boolean, fx: number, fy: number, heading: readonly [number, number]): [number, number] {
    const art = h.art;
    if (!art) return [0, 0];
    if (!hunting) {
      if (art.bite && art.beside && art.stood) return (art.back = [art.stood[0] - fx, art.stood[1] - fy]);
      if (art.back) {
        const k = Math.max(0, 1 - this.game.loop.delta / ROOT_EASE_MS);
        art.back = k < 0.02 ? undefined : [art.back[0] * k, art.back[1] * k];
      }
      const back = art.back ?? [0, 0];
      // it stays on the row of their soles, and under them, until it is off them: let go beside them, half a unit of rounding would bring it out in front
      art.beside = art.beside === true && Math.abs(fx + back[0] - this.player.x) < 2 * T && fy + back[1] <= this.player.y + feetBelow(this.player) + BESIDE_LAG;
      return back;
    }
    const dx = fx - this.player.x;
    const dy = fy - this.player.y;
    const dir = leapSide(-dx, -dy);
    const sheet = dir && h.creature && RICH.motion ? creatureClipFor(this.b.sprites as CreatureSprites, h.creature, 'bite', dir) : undefined;
    // once beside, it stays beside while it is less than a tile off the player's row: a step of theirs does not throw it above them
    art.beside = besideNow(dy, T, sheet !== undefined, art.beside === true, art.bite !== undefined);
    if (art.beside) {
      // beside the player: the foot rests where the jaws, at the contact frame, shut on the body's edge (restBeside); the kernel's own place
      // is a tile off, so the wolf is drawn the small step nearer as it comes in (over the last 8 px), and never nearer than that
      // and down or up to the row of their drawn soles as it comes in (their ground point stands over them): a run can stop part way between two rows or on a diagonal, and the jaws would pass over their head
      art.back = easeBack(art.back ?? [0, 0], besideStand(dx, dy, restBeside(baseOf(h.spr)), T, heading, feetBelow(this.player)), this.game.loop.delta);
      art.stood = [fx + art.back[0], fy + art.back[1]];
      return art.back;
    }
    // above or below, or with no sheet: the code snap rests a tile and `SNAP.rest` off and reaches `SNAP.px` toward her; beside her with no sheet
    // it rests half a tile and the reach of the lunge off
    const lunge = RICH.motion ? SNAP.px : 0;
    art.back = easeBack(art.back ?? [0, 0], biteStand(dx, dy, T / 2 + 2 + lunge, T + SNAP.rest, T, heading), this.game.loop.delta);
    return art.back;
  }

  /** The snarl of a wind-up, once as it begins (`windingUp`, or the held crouch), from where the wolf stands; a wolf not shown is silent. */
  private snarl(h: (typeof this.hazards)[number]): void {
    const art = h.art;
    if (!art) return;
    const winding = h.spr.visible && (art.held === true || windingUp(art, this.time.now));
    if (winding && !art.winding) sound.sfx('snarl', { gain: 0.8, heard: this.heardAt(h.spr.x, h.spr.y, 'world') });
    art.winding = winding;
  }

  /** Stands a mark `gap` over a hazard's drawn head, or hides it. */
  private markOver(mark: Phaser.GameObjects.Image, over: (typeof this.hazards)[number] | undefined, gap: number): void {
    mark.setVisible(over !== undefined);
    if (!over) return;
    const found = over.art?.found;
    const head = found?.head && over.art?.foot ? creaturePoint(over.art.foot.x, over.art.foot.y, found, found.head, baseOf(over.spr)) : undefined;
    // over the drawn head, not over the frame's empty top
    if (head) mark.setPosition(Math.round(head.x), Math.round(head.y - gap));
    else mark.setPosition(Math.round(over.spr.x), Math.round(over.spr.y - over.spr.displayHeight - 2));
  }

  /**
   * Puts the drawn wolf's image where its feet stand (`x`, `y`, world units): the sheet of the way it faces (a right-facing wolf is the
   * left sheet flipped), the walk while its drawn place moves and the idle while it stands, the frame of the clock, and the origin and
   * the shift that put the sheet's foot point on the feet and the middle of the frame under the shadow layer's reading. Display only.
   */
  private dressWolf(h: (typeof this.hazards)[number], now: number, at: readonly [number, number], heading: readonly [number, number], x: number, y: number): FoundCreature | undefined {
    const art = h.art;
    if (!art || !h.creature) return undefined;
    // the hold at the figure's blow: the wolf's picture stays as it is until it is over
    if (art.freezeUntil !== undefined) {
      if (now < art.freezeUntil && art.found) return art.found;
      art.freezeUntil = undefined;
    }
    // a feint first: the crouch, then standing and waiting, then the circle (the wolf paces out and back, a walk), then the leap
    let circle = 0;
    let crouch: { found: FoundCreature; frame: number } | undefined;
    if (art.feint) {
      const f = art.feint;
      const ph = feintAt(now - f.start, f.plan);
      if (ph.phase === 'done') {
        art.feint = undefined;
        const from = f.start + f.plan.feintCrouch + f.plan.wait + f.plan.circle;
        // the player stepped above or below while it feinted: the snap takes the same bite, its contact where the leap's would be
        if (!this.startBite(h, f.plan, from)) {
          art.snap = { start: from + f.plan.tell + timingOf(f.found).strike - SNAP_LEAD_MS, stop: hitstopMs(RICH.motion, true) };
          art.lastLeap = now;
        }
      } else if (ph.phase === 'crouch') crouch = { found: f.found, frame: Math.min(BITE_FRAMES.low, Math.floor(((now - f.start) / sinkMs(timingOf(f.found))) * BITE_FRAMES.crouch)) };
      else circle = ph.offset;
    }
    y += circle;
    // only the side sheets crouch: they show when the player is beside it, and otherwise it keeps its own facing
    const dirTo = art.held ? leapSide(this.player.x - x, this.player.y - y) : undefined;
    const side = dirTo ? creatureClipFor(this.b.sprites as CreatureSprites, h.creature, 'bite', dirTo) : undefined;
    if (side) crouch = { found: side, frame: BITE_FRAMES.low };
    art.sidePose = side !== undefined;
    // backing off after a landing is a walk too
    const backing = art.root !== undefined && now > art.root.freed;
    // and so is the snap's lunge: the legs move while the picture does
    const lunging = art.snap !== undefined && now - art.snap.start >= SNAP.windup && now - art.snap.start < SNAP_LEAD_MS;
    const verb = art.watch.walking(now, [at[0], at[1] + circle / T]) || backing || lunging ? 'walk' : 'idle';
    const face = viewOfHeading(heading, art.dir);
    // a bite playing keeps the side it began on; once its last frame has had its time the wolf stands where it landed (root motion)
    let leap = art.bite;
    let frame: number | undefined;
    let lift = 0;
    if (leap) {
      const at = leapAt(now - leap.start, leap.plan.tell, timingOf(leap.found), leap.stop, leap.found.frames);
      if (at >= leap.found.frames) {
        art.root = { shift: rootShift(leap.found, baseOf(h.spr)), freed: now + LAND_HOLD_MS };
        art.bite = leap = undefined;
      } else {
        frame = Math.floor(at);
        lift = leapLift(at);
        // the jaws shut: the snap; the paws land: the thud and the drawn puff of dust where they come down
        if (!leap.contact && at >= BITE_FRAMES.contact) {
          leap.contact = true;
          sound.sfx('snap', { heard: this.heardAt(x, y, 'world') });
        }
        if (!leap.landed && at >= BITE_FRAMES.down) {
          leap.landed = true;
          sound.sfx('thud', { gain: 0.5, heard: this.heardAt(x, y, 'world', 'landing') });
          // the sheet is drawn at the rich pixel size, so a painted land keeps it (it hides the 16 px air: painted.ts `hideAir`)
          const { ms, frame: size, pivot } = EFFECTS['landing-dust'];
          const dust = (this.besideDust = this.effects.play('landing-dust', x + rootShift(leap.found, baseOf(h.spr)), y, now - DUST_FROM * ms, art.beside ? this.underPlayer(y + 0.5) : y + 0.5));
          this.dustRow = art.beside ? y + 0.5 : undefined;
          dust?.setFrame(DUST_FROM).setCrop(0, 0, size[0], pivot[1]).setAlpha(0.9);
          if (app.painted) litInPainted(dust);
        }
      }
    }
    if (face && !leap && !crouch) {
      if (art.turn?.to !== face.dir) art.turn = { from: art.dir, to: face.dir, start: now };
      art.dir = wildTurnDir(art.turn, now);
    }
    const found = leap ? leap.found : crouch ? crouch.found : creatureClipFor(this.b.sprites as CreatureSprites, h.creature, verb, art.dir);
    if (!found) return undefined;
    if (verb !== art.verb) {
      art.verb = verb;
      art.start = now;
    }
    if (art.key !== found.key) {
      retex(h.spr, found.key, 0);
      h.spr.setOrigin(0.5, found.anchor[1] / found.h);
      art.key = found.key;
    }
    h.spr.setFrame((leap ? frame : crouch ? crouch.frame : clipFrame(now - art.start, found.frames, found.frame_ms, Infinity)) ?? 0).setFlipX(found.flip);
    // the stand after a leap sits where the leap landed for a beat, then the wolf backs off to where it rests (the shift eases out)
    if (art.root && !leap) {
      const held = rootHeld(now - art.root.freed);
      if (held <= 0) delete art.root;
      else x += art.root.shift * held;
    }
    // a quarter of a world unit is one art pixel: the image is placed on that grid; in the leap the body rides over the ground and the shadow stays on it
    const at4 = (v: number) => Math.round(v * 4) / 4;
    const low = sinking(art, now, RICH.motion);
    art.sunk = low ? SINK_PX * baseOf(h.spr) : 0;
    h.spr.setPosition(at4(creatureX(x, found, baseOf(h.spr))), y - lift + art.sunk);
    // the rows that would go under the ground are cut, so the paws stay on their line; a wind-up that stands still holds one frame
    if (low) h.spr.setCrop(0, 0, found.w, found.anchor[1] + 1 - SINK_PX);
    else if (h.spr.isCropped) h.spr.setCrop();
    if ((low || (art.held && !art.sidePose)) && verb === 'idle') h.spr.setFrame(headLowAt(found.key.split('/').pop() ?? ''));
    const caster = this.wolfCast.get(h.spr);
    // the sink moves the picture down and not the ground: it is taken back out, as the leap's height is added back
    if (caster) caster.lift = lift - art.sunk;
    if (airborne(frame)) offTheGround.add(h.spr);
    else offTheGround.delete(h.spr);
    if (leap && frame !== undefined) this.trailEye(h, found, frame, x, y - lift, now, y);
    // the walk goes by the ground covered, so the paws hold it at the hunt's pace, the circle's and the backing off
    const step = verb === 'walk' && !leap && !crouch ? PLANTED_STEP[h.creature] : undefined;
    art.stride = step ? strideOn(art.stride, [x, y], now, step, baseOf(h.spr)) : undefined;
    if (art.stride) h.spr.setFrame(creatureFrame(art.stride.poses * found.frame_ms, found));
    art.found = found;
    art.foot = { x, y };
    return found;
  }

  /**
   * The eye's trail on the leap (the owner's liked demo, 07.12): a thin streak in the eye's own colour along where the red eye has been, gone
   * within `TRAIL_MS`, never a square. Points are taken on the way in, from the crouch to the contact: on the way down the head drops
   * almost straight, and a streak there stands up over it. The layer lies over the trees, as the eye's point does, so a stretch of it behind a crown, a wall or a body is left out
   * by the question the eye asks (`standsOver`), from the wolf's own row (`row`), at the places it is drawn at. Points under an art px apart share an answer, so the asks go by the
   * streak's length and not by the screen's rate: under ten a frame, while the leap lasts.
   */
  private trailEye(h: (typeof this.hazards)[number], found: FoundCreature, frame: number, x: number, y: number, now: number, row: number): void {
    const art = h.art;
    if (!art) return;
    const trail = (art.trail ??= []);
    const eye = BITE_EYE[frame];
    if (eye && frame >= BITE_FRAMES.crouch && frame <= BITE_FRAMES.contact) {
      const p = creaturePoint(x, y, found, eye, baseOf(h.spr));
      const last = trail[trail.length - 1];
      if (!last || Math.hypot(p.x - last.x, p.y - last.y) > 0.05) trail.push({ x: p.x, y: p.y, t: now });
    }
    while (trail.length > 0 && now - trail[0]!.t > TRAIL_MS) trail.shift();
    this.trailGfx ??= this.add.graphics().setDepth(DEPTH.glow + 0.25).setBlendMode(Phaser.BlendModes.ADD);
    const drawn = trailShape(trail);
    const painted = app.painted?.baseMode && drawn.length > 1 ? app.painted : undefined;
    let asked: { x: number; y: number } | undefined;
    let answer = false;
    const covered = (p: { x: number; y: number }): boolean => {
      if (!painted || (asked && Math.hypot(p.x - asked.x, p.y - asked.y) < T / ART_PX)) return answer;
      asked = p;
      return (answer = painted.standsOver(p.x, p.y, row, true));
    };
    let before = drawn[0] !== undefined && covered(drawn[0]);
    for (let i = 1; i < drawn.length; i++) {
      const a = drawn[i - 1]!;
      const b = drawn[i]!;
      const behind = before;
      before = covered(b);
      if (behind || before) continue;
      const age = (now - b.t) / TRAIL_MS;
      this.trailGfx.lineStyle(0.4, WOLF_EYES.red, 0.85 * (1 - age));
      this.trailGfx.lineBetween(a.x, a.y, b.x, b.y);
    }
  }

  /**
   * The creature a fallback still stands for, when every sheet the kit has for it loaded: all or none, so a wolf is never the drawn
   * one in one view and the 16 px still in another. With a sheet missing the still stays, as it was before the sheets (#847).
   */
  private drawnCreature(still: string): string | undefined {
    const sprites = this.b.sprites as CreatureSprites;
    const creature = creatureOf(sprites, still);
    if (!creature) return undefined;
    const keys = creatureSheets(sprites, creature);
    return keys.length > 0 && keys.every((k) => this.textures.exists(k)) ? creature : undefined;
  }

  /** The unit step from a spot drawn at (x, y) in tiles toward the drawn player, or straight down when they meet. */
  private towardPlayer(x: number, y: number): [number, number] {
    const dx = this.player.x / T - 0.5 - x;
    const dy = this.player.y / T - 1 - y;
    const d = Math.hypot(dx, dy);
    return d < 1e-6 ? [0, 1] : [dx / d, dy / d];
  }

  /** The ground a drawn wolf runs on (`huntGround`), worked out again only when a mend or the camp changes it. */
  private huntWalk(s: GameSession): (x: number, y: number) => boolean {
    const p = s.state.player;
    const key = `${p.restored.join()}|${p.camp.join()}|${p.quarried ? Object.entries(p.quarried).join() : ''}`;
    if (this.wolfGround?.key !== key) this.wolfGround = { key, walk: huntGround(this.b, s.state, this.walkable) };
    return this.wolfGround.walk;
  }

  /**
   * The music follows the state (audio/state.ts): near death, a fight, a hunt, night outside the town, else
   * the routine, held for a second, crossfaded within two, and back to the routine when a state ends. The hour is the
   * shade's, so the music waits for the shade's first look at this session's hour. Called only in a started
   * session, so this is also where the music's files may first be asked for.
   */
  private playSong(s: GameSession): void {
    if (this.wasNight === undefined) return;
    const fighting = this.fightOn?.attacking(s.tick) === true;
    const change = this.musicHold.take(musicState(signalsOf(this.b, s.state, this.wasNight, fighting)), this.time.now);
    if (change) sound.music(SONG_OF[change.to], crossfadeMs(change.from, change.to));
    sound.musicLevel(musicLevel(this.musicHold.playing, this.fireside));
    // after the state is asked for, so a save that wakes into the night fetches the night's file, not the routine's
    sound.playBegan();
  }

  /** Reeds and tall grass marked as cover soften the player, then release them at the next tile. */
  private dimInCover(s: GameSession): void {
    const at = this.falling ? s.state.player.at : s.pos;
    this.player.setAlpha(!this.falling && coverAt(this.b, at) ? 0.72 : 1);
  }

  /** Deterministic predator state for the browser proof harness, now or at a later `tick` (the round is a pure function of the clock). */
  predator(id: string, at?: [number, number], tick?: number): { at: [number, number]; heading: [number, number]; seesPlayer: boolean } | undefined {
    const s = this.session;
    const rule = this.hazards.find((h) => h.rule?.id === id)?.rule;
    if (!s || !rule?.round) return undefined;
    const t = tick ?? s.tick;
    return { at: predatorAt(this.b, rule, t), heading: headingOf(this.b, rule, t), seesPlayer: sees(this.b, rule, t, at ?? s.pos) };
  }

  /**
   * The night's pools of a painted land, made once, at the first hour a light of the night has (light.ts poolHour, which holds the whole night), so a lamp, a window and a fire light
   * the ground on their own schedule.
   */
  private makePools(hold: ReadonlySet<string>, minute: number): void {
    if (this.pool || !(this.stormAhead || poolHour(minute, this.stormLamps))) return;
    const pool = (this.pool = new PaintedPool(this, DEPTH.glow));
    pool.noContact = hold.has('nocontact');
    pool.oldBox = hold.has('oldbox');
    pool.oldContact = hold.has('oldcontact');
    pool.noHerShade = hold.has('noherpool');
    pool.noPieceShade = hold.has('nopiecepool');
    pool.noRim = hold.has('norim');
    pool.noGlass = hold.has('noglass');
    pool.gpuBodyOn = hold.has('gpubody');
    pool.gpuCheckAll = hold.has('gpucheck');
    pool.glDraws = hold.has('poolgl');
    pool.boxOnCard = !hold.has('noboxgl') && !hold.has('oldbox');
    pool.artMap = hold.has('poolart');
    pool.noPasses = removed(hold, 'poolPasses');
    pool.wholeMap = hold.has('wholelights');
  }

  /** frames until the lamps' first step is looked at again (preparePools): 0 while something of it is still to be made */
  private prepareIn = 0;

  /**
   * From the hour the pools are made until the lamps come on, what their first frame will need is made ahead, a few milliseconds a frame (PaintedPool.prepare): the lamps and the windows
   * whose pools reach the view, as they will burn at that minute, and the pieces they light. Looked at again every PREPARE_EVERY frames, for a view that moved. Nothing of it is drawn.
   */
  private preparePools(pool: PaintedPool, painted: NonNullable<typeof app.painted>, minute: number): void {
    const on = GATES.lamp.on;
    const dusk = minute >= GATES.fire.on && minute < on;
    if (!(this.stormAhead || dusk) || painted.hold.has('noprepare')) return;
    if (this.prepareIn > 0) {
      this.prepareIn--;
      return;
    }
    const view = this.cameras.main.worldView;
    const lights = poolLightsUnder(painted.hold, [...lampLights(this.lamps, on, view), ...windowLights(this.windows, on, view), ...houseWindowLights(painted.windowLamps(), on, view, painted.houseSeed(), painted.houseDawn(), this.stormAhead ? gloomShare(0.5) : 0)]);
    if (!lights.length) return;
    const done = pool.prepare(view, lights, { base: this.stormAhead ? painted.stormOnLight(minute) : painted.lampsOnLight(), night: this.night, noon: painted.lampTop(minute), clock: 0, standing: painted.standing(), casters: this.poolCasters(lights), shadowBlur: this.cast?.multiply?.blur });
    if (done) this.prepareIn = PREPARE_EVERY;
  }

  /** A lamp, painted or a lantern post: on a painted land its pool is the night pool's and the light layer adds its head's glow alone; elsewhere the layer draws both. */
  private addLamp(l: Lamp): void {
    this.lamps.push(l);
    const head = { x: l.x, y: l.y - l.head };
    const [r, g, b] = PAINTED_LIGHTS.hoop.lamp;
    const tint = l.kind === 'hoop' ? Phaser.Display.Color.GetColor(Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)) : undefined;
    const glow = this.light?.add({ kind: 'lamp', x: l.x, y: l.y, head: { ...head, tint }, ground: !app.painted });
    if (atOldLantern(this.b.map.props, l.x / T, l.y / T)) this.bellLamps.push({ lamp: l, glow });
  }

  /** The two old lanterns dip as the bell rings, and come back; how far they are down now, 0 to 1. Costs nothing between two strokes; with motion off the flames stand still. */
  private dipLanterns(): number {
    if (this.bellAt === undefined || !RICH.motion) return 0;
    const ms = this.time.now - this.bellAt;
    const dip = bellDip(ms);
    if (dip === 0 && ms > 0) this.bellAt = undefined;
    const keeps = dippedLight(dip);
    for (const { lamp, glow } of this.bellLamps) {
      lamp.keeps = keeps;
      if (glow) glow.strength = keeps;
    }
    return dip;
  }

  /**
   * What a flame gives its pool over the `share` its pieces take (fire-rise.ts stepPieces), the light's own share, which moves in steps for what must not be lit again with every change: the still pieces and the shadows.
   * The ground takes the rest here and never steps: a live flame's own strength, with the rain and a fed log in it, or the glow of the wood; and a live one's flicker and lean.
   * Once the wood is gone, what is left fades with the last glow.
   */
  private flameLight(f: LoopFlame | undefined, glow: number = FIRE_FULL.glow, share = 1): Pick<PoolLight, 'level' | 'gain' | 'lean'> {
    // in the light's own steps, so a slow burn does not draw the pool again in every frame
    if (!f?.life?.burn || !f.wild) return { ...(f?.life && { level: f.life.level, lean: 0 }), gain: Math.round((100 * glow) / FIRE_FULL.glow) / 100 / share };
    return { level: f.life.level, gain: (f.life.burn * lastGlow(glow)) / share, lean: f.life.lean };
  }

  /**
   * The fires that light a painted land's pool now: a camp's built fire, and every fire on the map or of her own that burns, dimmed with its
   * last wood (fire-rise.ts stepPieces). Their light stands on the hearth, where the fire's pool stood in the light layer.
   */
  private fireLights(s: GameSession): PoolLight[] {
    const out: PoolLight[] = [];
    // a burning fire lays its pool by its own hours (light.ts GATES.fire: from 16:30, whole by 18:30), not by the night's depth (lightDepth)
    const hours = poolAt(minuteOfDay(this.b, s.tick), 'fire', this.stormLamps);
    let seed = 21, turn = true;
    for (const f of this.fires.values()) {
      if (!f.pvOn && (!f.spr.visible || f.stage === 'out')) continue;
      if (stepPieces(f.stageRise, turn)) turn = false;
      const wood = f.stageRise.pieces;
      const share = wood * hours;
      if (share > 0) out.push({ x: f.spr.x, y: f.spr.y - (f.own?.look.rise ?? FIRE_RISE).light, kind: 'fire', seed: seed++, share, wood, ...this.flameLight(f.pvOn ? f : undefined, f.stageRise.shown.glow, wood) });
    }
    for (const [id, spr] of this.campArt) {
      if (hours <= 0 || this.b.camps[id]?.slot !== 'fire' || !shownOf(s).player.camp.includes(id)) continue;
      const rise = this.campRises.get(id);
      if (rise && stepPieces(rise, turn)) turn = false;
      const wood = rise?.pieces ?? 1;
      const share = wood * hours;
      if (share > 0) out.push({ x: spr.x, y: spr.y - FIRE_RISE.light, kind: 'fire', seed: seed++, share, wood, ...this.flameLight(this.ringFires.get(id), rise?.shown.glow, wood) });
    }
    return out;
  }

  /**
   * Asks for the maps of the sheets she, the animals, the kit's pieces and the town's people show (the first ask of a sheet fetches it, normal-maps.ts) and gives hers once it has come. Called every frame from
   * update, not only from the night's pool: the day's sun reads the same maps, and a day has no pool until its first dusk (makePools; review of #1213).
   */
  private askNormals(): SheetMaps | undefined {
    const n = (this.normals ??= new NormalMaps(this.textures, this.b.sprites));
    // how far from her each sheet stands, counted only while a map waits for its turn (NormalMaps.pump)
    const far = n.waits ? new Map<string, number>() : undefined;
    const ask = (o: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite): void => {
      n.of(o.texture.key);
      if (!far) return;
      const key = sheetKeyOf(o.texture.key);
      far.set(key, Math.min(far.get(key) ?? Infinity, Math.hypot(o.x - this.player.x, o.y - this.player.y)));
    };
    for (const a of this.wild?.sprites() ?? []) ask(a);
    for (const o of this.kitCasters()) ask(o);
    // the town's people too, so the first night frame in town already lights them as a body (review of #1311)
    for (const p of this.people) ask(p);
    this.askWolves(n);
    // hers before all: an action or a look that `ahead` was not asked for
    far?.set(sheetKeyOf(this.player.texture.key), -1);
    const hers = n.of(this.player.texture.key);
    n.pump(MAPS_PUMP_MS, far);
    return hers;
  }

  /** A sheet's alpha where the normal maps have read it already (frame-masks.ts). */
  sheetAlpha(key: string): { alpha: Uint8Array; aw: number; ah: number } | undefined {
    return this.normals?.alphaOf(key);
  }

  /**
   * The kit's standing pieces in view that carry a normal map (a tree, a rock, a bush, a house, a fence, a lamp's post: tools/src/kit/normals.ts `normalsCover`), on the
   * painted land, where the hour's light reaches them through the lights pipeline (kitart.ts `takesHour`). Listed again twice a second: the scene holds thousands of things.
   */
  private kitCasters(): readonly (Phaser.GameObjects.Image | Phaser.GameObjects.Sprite)[] {
    if (!app.painted?.baseMode || this.noKitNormals) return [];
    const n = (this.normals ??= new NormalMaps(this.textures, this.b.sprites));
    if (this.kitInView && this.time.now - this.kitInView.at < 500) return this.kitInView.list;
    const view = this.cameras.main.worldView;
    const list: (Phaser.GameObjects.Image | Phaser.GameObjects.Sprite)[] = [];
    const hasBoards = !this.signBoards.empty;
    for (const g of this.children.list) {
      if (!(g instanceof Phaser.GameObjects.Image || g instanceof Phaser.GameObjects.Sprite) || g === this.player) continue;
      // The pool samples axis-aligned frames. The board keeps the world light and its rest shadow.
      if (hasBoards && this.signBoards.restAt.has(g)) continue;
      if (!g.visible || g.alpha <= 0 || !n.has(g.texture.key)) continue;
      // a piece the hour lights, or a light itself: a fire once the pool lights it (fireCasts), a lamp's post
      const sheet = sheetKeyOf(g.texture.key);
      // the kit's objects only: a figure drawn from the kit (her outline's copies, a town person) is lit as a body (townCasters) or not at all
      if (!sheet.includes(':props/') && !LYING_PIECES.test(sheet)) continue;
      // a thrown or lying torch is the light itself, and turned: it throws no shadow of its own
      if (sheet === TORCH_SHEET) continue;
      // a lamp's post is listed too: its own lamp leaves its body as drawn (pool-casters.ts readyLights, the own post) and another light lights it by its relief, where the
      // ground's lift under the pool would light its drawn colours a second time
      if (!takesHour(sheet) && !(selfLit(sheet) && (g.lighting || lampsOf(sheet).length > 0))) continue;
      const bw = Math.abs(g.displayWidth);
      const bh = Math.abs(g.displayHeight);
      const bx = g.x - g.originX * bw;
      const by = g.y - g.originY * bh;
      // a tile of room round the view, so a piece walked into is listed before it shows
      if (bx + bw <= view.x - T || bx >= view.right + T || by + bh <= view.y - T || by >= view.bottom + T) continue;
      list.push(g);
    }
    this.kitInView = { at: this.time.now, list };
    return list;
  }

  /**
   * The town's people standing in the world (the elder, the trader: `people`), lit as a body by the night's pool like the figure once their sheet's map is here (night-face-backlit,
   * #1204): before, they took the ground's light under each pixel, so a lit window or a lamp's head behind one lit the crown over a dark face. `?hold=nopeoplecast` leaves them so.
   */
  private townCasters(): readonly Standing[] {
    if (!app.painted?.baseMode || this.noKitNormals || app.painted.hold.has('nopeoplecast')) return [];
    const n = (this.normals ??= new NormalMaps(this.textures, this.b.sprites));
    return this.people.filter((p) => n.has(p.texture.key));
  }

  /** the drawn creatures of the hazards whose light maps were asked for, each with its sheets (`askWolves`) */
  private readonly wolfSheets = new Map<string, readonly string[]>();

  /**
   * Wants the light maps of every sheet of a drawn wolf, once, when one first comes into view or begins to hunt: all of them then, a few steps a frame (normal-maps.ts `pump`), so none is
   * read for the first time in the leap.
   */
  private askWolves(n: NormalMaps): void {
    if (!app.painted?.baseMode || this.noKitNormals) return;
    for (const h of this.hazards) {
      if (!h.creature || !h.art || !h.spr.visible || this.wolfSheets.has(h.creature)) continue;
      const view = this.cameras.main.worldView;
      const seen = h.spr.x > view.x - T && h.spr.x < view.right + T && h.spr.y > view.y - T && h.spr.y < view.bottom + 2 * T;
      if (!seen && this.session?.state.player.chase?.hazard !== h.rule?.id) continue;
      const sheets = creatureSheets(this.b.sprites as CreatureSprites, h.creature);
      this.wolfSheets.set(h.creature, sheets);
      n.also(sheets);
    }
  }

  /**
   * The drawn wolves the night's pool lights as a body, with a shade under them, like the wild animals: every one that shows, hunting or not, so its light does not change as a hunt begins
   * or ends. All of its sheets' maps are here first, or it would be lit in one pose and not in the next: a wolf with a map that could not be had stays as it was. A felled wolf's lying copy
   * (`wolfCollapse`) is not one of them: it is darkened and fades, and the pool draws a body at its full strength.
   */
  private wolfCasters(): Map<Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, (typeof this.hazards)[number]> {
    const out = new Map<Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, (typeof this.hazards)[number]>();
    const n = this.normals;
    if (!n || !app.painted?.baseMode || this.noKitNormals) return out;
    for (const h of this.hazards) {
      const sheets = h.creature && h.art && h.spr.visible ? this.wolfSheets.get(h.creature) : undefined;
      if (sheets?.every((k) => n.here(k))) out.set(h.spr, h);
    }
    return out;
  }

  /** The sprites a new level's light would reach and no lasting light does: they stay as the night draws them (PaintedPool `unlit`). A body a lasting light reaches is a caster and keeps its own light. A deck and a fire's ring lie on the ground and take the light as it does. */
  private unlitBodies(brief: PoolLight, lasting: readonly PoolLight[]): UnlitBody[] {
    const near = [this.player, ...(this.wild?.sprites() ?? []), ...this.hazards.map((h) => h.spr), ...this.people, ...this.kitCasters().filter((g) => !LYING_PIECES.test(g.texture.key)), ...(app.painted?.woodsCasters()?.sprites ?? [])]
      .filter((spr) => spr.active && spr.visible && spr.alpha > 0)
      .map((spr) => {
        const b = spr.getBounds();
        return { x: b.x, y: b.y, w: b.width, h: b.height, depth: spr.depth, spr };
      });
    const reached = bodiesInReach(near, [brief], POOL_ART);
    const lit = new Set(bodiesInReach(reached, lasting, POOL_ART));
    return reached
      .filter((b) => !lit.has(b))
      // a flip turns the frame about its middle, a negative scale about the origin
      .map(({ spr: p }) => ({ key: p.texture.key, frame: p.frame.name, x: p.x, y: p.y, originX: p.flipX ? 1 - p.originX : p.originX, originY: p.originY, scaleX: p.flipX ? -p.scaleX : p.scaleX, scaleY: p.scaleY, rotation: p.rotation }));
  }

  /**
   * The sprites the night's pool lights by their own normal maps (the depth track, #1204): the player, the animals, the drawn wolves and the town's people a light reaches, each once its sheet's
   * map is here (`askNormals`), back to front.
   */
  private poolCasters(lights: readonly PoolLight[]): PoolCaster[] {
    this.beginCovers();
    try {
      return this.poolCastersIn(lights);
    } finally {
      this.endCovers(); // a throw inside the gather must not leave it open: the records would serve every later call
    }
  }

  private poolCastersIn(lights: readonly PoolLight[]): PoolCaster[] {
    const n = (this.normals ??= new NormalMaps(this.textures, this.b.sprites));
    const view = this.cameras.main.worldView;
    const bodies: (CasterBody & { spr: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite; maps: SheetMaps; b: Phaser.Geom.Rectangle })[] = [];
    // the painted land's woods: their trees stand in a lamp's pool like the plate's pieces (painted.ts woodsCasters), their maps the sheet's own
    const woods = app.painted?.woodsCasters();
    const trees = new Set<Phaser.GameObjects.GameObject>(woods?.sprites ?? []);
    // the figures take a thing's shade from the ground under their soles (pool-casters.ts standsIn)
    const people = this.townCasters();
    const wolves = this.wolfCasters();
    const wild = this.wild?.sprites() ?? [];
    const figures = new Set([this.player, ...wild, ...people, ...wolves.keys()]);
    let bounds: Phaser.Geom.Rectangle | undefined;
    for (const spr of [this.player, ...wild, ...people, ...wolves.keys(), ...this.kitCasters(), ...(woods?.sprites ?? [])]) {
      // a piece destroyed since the kit's list was made (it is kept for half a second) is not lit
      if (!spr.active || !spr.visible || spr.alpha <= 0) continue;
      const maps = trees.has(spr) ? woods!.maps : n.of(spr.texture.key);
      if (!maps) continue;
      const b = spr.getBounds(bounds ??= new Phaser.Geom.Rectangle());
      if (b.right <= view.x || b.x >= view.right || b.bottom <= view.y || b.y >= view.bottom) continue;
      if (!bodyInReach(b.x, b.y, b.width, b.height, lights, POOL_ART)) continue;
      bodies.push({ x: b.x, y: b.y, w: b.width, h: b.height, depth: spr.depth, spr, maps, b });
      if (b === bounds) bounds = undefined;
    }
    const kit: (PoolCaster & { depth: number })[] = bodies.sort((a, b) => a.depth - b.depth).map(({ spr: p, maps, b }) => {
      const fr = p.frame;
      const wolf = wolves.get(p)?.art;
      // a crouching wolf is drawn lower with its lowest rows cut off (`dressWolf`): only the rows that show are lit, and its ground stays where it was
      const cut = wolf && p.isCropped ? Math.min(fr.cutHeight, (p as unknown as { _crop: { height: number } })._crop.height) : fr.cutHeight;
      // a fire's ring lies round its flame, a bridge's deck lies over the water (LYING_PIECES)
      const lying = LYING_PIECES.test(p.texture.key);
      // a bird in flight, or a wolf in its leap: the shade lies on the ground under it, not under the lifted body
      const wolfFoot = offTheGround.has(p) ? wolf?.foot : undefined;
      const ground = wolfFoot ? ([b.x + b.width / 2, wolfFoot.y] as const) : this.wild?.flightGround(p);
      // the player's gait stands on its own ground row; every other sheet on its standing frame's
      const below = p === this.player ? this.rowsBelow(p as Phaser.GameObjects.Sprite) : undefined;
      const sole = figures.has(p) && !ground ? (below ?? Math.round(feetBelow(p) * POOL_ART)) : undefined;
      const covers = trees.has(p) ? this.steadyCovers(this.coversOf(p, b)) : this.coversOf(p, b);
      return { key: `${p.texture.key}#${fr.name}#${p.flipX ? 1 : 0}${cut < fr.cutHeight ? `#${cut}` : ''}`, her: p === this.player, ...(p === this.player ? { below } : {}), ...(app.painted?.riseOn(p) ? { rise: app.painted.riseOn(p) } : {}), ...(p === this.player && covers.some((c) => c.open) ? { over: true } : {}), at: p === this.player ? ([p.x, p.y] as const) : undefined, post: lampsOf(sheetKeyOf(p.texture.key)).length > 0, ...(trees.has(p) ? { steady: true } : {}), roots: (trees.has(p) && !woods!.lies(p)) || rootedKit(familyOf(this.b, p.texture.key)), drawn: selfLit(sheetKeyOf(p.texture.key)) && !p.lighting, ...((this.twinLifts?.get(p) ?? 1) > 1 ? { lift: Math.max(1, Math.round(this.twinLifts!.get(p)! * 20) / 20) } : {}), by: p, view: { bx: b.x, by: b.y, bw: b.width, bh: (b.height * cut) / fr.cutHeight, cutX: fr.cutX, cutY: fr.cutY, cutW: fr.cutWidth, cutH: cut, flipX: p.flipX, footY: ground?.[1] ?? p.y - (wolf?.sunk ?? 0), sole, groundX: ground?.[0], lying }, maps, covers, depth: p.depth };
    });
    // each with its rest as the cast layer knows it: the pool casts a standing piece's shadow by its height; a lying log or a stone set in the ground keeps the layer's (#1322, the manager's bar 7)
    this.plateCasters(lights, kit);
    return kit.sort((a, b) => a.depth - b.depth).map(({ depth: _, ...c }) => ({ ...c, rest: c.by ? this.cast?.of(c.by as Phaser.GameObjects.Image)?.rest : undefined }));
  }

  /** Art px from her place down to the ground under her gait, for the night's light (`PoolCaster.below`); undefined while no gait's sheet shows. */
  private rowsBelow(p: Phaser.GameObjects.Sprite): number | undefined {
    const ground = app.painted?.gaitGround(p);
    return ground && Math.round((ground[1] - p.y) * POOL_ART);
  }

  /**
   * The painted land's own standing pieces a light reaches (a house, a ruin, a tree of the plate: painted.ts `pieceCasters`), lit by their relief like the kit's pieces (#1204
   * step 4c). A piece's maps are read once, two pieces a frame at most; `?hold=noplatecast` leaves them to the ground's light, as before.
   */
  private plateCasters(lights: readonly PoolLight[], out: (PoolCaster & { depth: number })[]): void {
    const painted = app.painted;
    if (!painted) return;
    const reached = painted.pieceCasters(this.cameras.main.worldView, lights, POOL_ART);
    reached.sort((a, b) => a.spr.depth - b.spr.depth);
    const budget = { left: 2 };
    const b = this.plateCoverBox;
    for (const p of reached) {
      const maps = painted.pieceMaps(p.i, budget);
      if (!maps) continue;
      b.setTo(p.view.bx, p.view.by, p.view.bw, p.view.bh);
      // a steady piece: a blade's lean in front of it does not light it again (steadyCoverKey)
      const covers = this.steadyCovers(this.coversOf(p.spr, b, p.coverFrom));
      // a painted lamp (a piece its emitters file gives a light) is its own post: its light, in its glass over its foot, lights it bounded (pool-casters.ts readyLights `post`,
      // light.ts OWN_LIGHT), as the kit's lanterns. No other piece is a post: a house's window light stands at its foot too. `hold=noplatepost` is a measure's lever: the before of the lamp line's pairs
      // a house that draws lit windows takes their light as its own, bounded, from the glass (`piece`, queue 413); `hold=nowinpost` is a measure's lever, the before of its pairs
      const owns = painted.pieceHasWindows(p.i) && !painted.hold.has('nowinpost');
      out.push({ key: `painted#${p.i}`, view: p.view, maps, covers, depth: p.spr.depth, steady: true, by: p.spr, built: painted.pieceIsBuilt(p.i), heap: painted.pieceIsHeap(p.i), roots: painted.pieceIsRooted(p.i), post: painted.pieceIsLamp(p.i) && !painted.hold.has('noplatepost'), ...(owns ? { piece: p.i } : {}) });
    }
  }

  private readonly plateCoverBox = new Phaser.Geom.Rectangle();

  /** A cover as a steady piece reads it (its key without a blade's lean, a tree on the wind sheet at rest): made once for a cover record that stays, not for each piece each frame. */
  private readonly steadyOf = new WeakMap<object, CasterCover & { key: string }>();

  private steadyLists?: WeakMap<NonNullable<PoolCaster['covers']>, NonNullable<PoolCaster['covers']>>;

  private steadyCovers(covers: NonNullable<PoolCaster['covers']>): NonNullable<PoolCaster['covers']> {
    // coversOf hands out snapshots, so a steady copy can follow the life of its source list.
    const lists = (this.steadyLists ??= new WeakMap());
    const last = lists.get(covers);
    if (last) return last;
    const out: (CasterCover & { key: string })[] = [];
    for (let i = 0; i < covers.length; i++) {
      const c = covers[i]!;
      let s = this.steadyOf.get(c);
      if (!s) this.steadyOf.set(c, (s = { ...c, ...this.restAlpha(c), key: steadyCoverKey(c.key) }));
      out.push(s);
    }
    lists.set(covers, out);
    return out;
  }

  /** The alpha of a leaning piece's own frame at rest, the size of every lean's (restFrameOf); nothing for a cover that stands on no wind sheet, nor for a plant of the ground cover: the night's light lays none on it, so there is no light at rest to meet. */
  private restAlpha(c: CasterCover & { key: string }): Pick<CasterCover, 'alpha'> | undefined {
    const at = restFrameOf(c.key);
    if (!at || app.painted?.pieceIsGroundCover(at.piece)) return undefined;
    const sheet = this.textures.get(at.texture);
    if (!sheet?.has(at.frame)) return undefined;
    const a = this.frameAlpha?.of(sheet.get(at.frame));
    return a && a.w === c.aw && a.h === c.ah ? { alpha: a.alpha } : undefined;
  }

  /** The records of the covers listed already, by sprite: what a cover was made from and the record it gave, so a cover that is unchanged is not made again (coversOf). */
  private readonly coverMade = new WeakMap<Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, { fr: Phaser.Textures.Frame; key: string; flip: boolean; bx: number; by: number; bw: number; bh: number; cover: CasterCover & { key: string } }>();
  /** What coversOf did, for a measure: asks, covers made new, covers kept; and the proof switch's checks of the kept ones (each made again the long way and compared). */
  readonly coverCounts = { calls: 0, made: 0, kept: 0, checked: 0, wrong: 0, relists: 0, scanned: 0, nearRead: 0, same: 0, sameKey: 0, listed: 0, touched: 0, checkedNear: 0, readNow: 0, plainImages: 0 };
  /** a measure's record of the last covers each body was given, to count the calls that give the same ones again (coverCounts.same) */
  private readonly coverLast = new WeakMap<object, readonly object[]>();
  verifyCovers = false;
  /** a measure's switch: coversOf counts the calls that give the same covers as the last call for that body (coverCounts.same by identity, coverCounts.sameKey by the covers' keys); off, it counts nothing of that */
  measureCovers = false;

  private checkCover(cover: CasterCover & { key: string }, o: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, bx: number, by: number, bw: number, bh: number, alphas: FrameAlpha): void {
    const a = alphas.of(o.frame);
    const c = this.coverCounts;
    c.checked++;
    const v = cover.view;
    const key = `${o.texture.key}#${o.frame.name}#${o.flipX ? 1 : 0}@${Math.round(bx * 4)},${Math.round(by * 4)},${Math.round(bw * 4)},${Math.round(bh * 4)}`;
    if (!a || key !== cover.key || cover.alpha !== a.alpha || cover.aw !== a.w || cover.ah !== a.h || v.bx !== bx || v.by !== by || v.bw !== bw || v.bh !== bh || v.cutW !== a.w || v.cutH !== a.h || v.flipX !== o.flipX) c.wrong++;
  }

  /** What stands near a body, in the order of the scene's list: its feet in front of hers (a few tiles at most, nothing the land draws is taller), not far to the side (with two tiles for her to go). */
  private scanNear(p: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, list: NearRec[]): void {
    const children = this.children.list;
    const px = p.x;
    const py = p.y;
    const painted = app.painted;
    const stand = painted?.stand;
    let count = 0;
    for (let i = 0; i < children.length; i++) {
      const g = children[i]!;
      if (g === p || this.workTool?.isPicture(g) || !(g instanceof Phaser.GameObjects.Image || g instanceof Phaser.GameObjects.Sprite)) continue;
      // a painted wall's strip stands at its unit's corner: painted.ts stripCovers gives the ones over a body
      if (painted?.isStrip(g)) continue;
      // a rectangle of a piece drawn row by row is as near as its piece: its own y is its top, not its feet
      const at = stand?.spriteOf(g) ?? g;
      if (nearBy(at.x, at.y, px, py)) list[count++] = this.recOf(g);
    }
    list.length = count;
    this.coverCounts.scanned += children.length;
  }

  /** A new gather of covers begins (the pool's casters, the flames over the pool): the records of the near things are read again, once, for the bodies of this gather. */
  private beginCovers(): void {
    this.gatherNo++;
    this.inGather = true;
    this.oldCovers = app.painted?.hold.has('oldcovers') === true;
  }

  private endCovers(): void {
    this.inGather = false;
  }

  private gatherNo = 0;
  private inGather = false;
  private oldCovers = false;
  /** the record of each thing that has stood near a body: made once for the thing and read again in place by each gather that asks (no new object a frame) */
  private readonly nearRecs = new WeakMap<Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, NearRec>();

  private recOf(g: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite): NearRec {
    let r = this.nearRecs.get(g);
    if (!r) this.nearRecs.set(g, (r = { o: g, epoch: -1, ok: false, d: 0, laidOn: undefined, spr: undefined, bx: 0, by: 0, bw: 0, bh: 0 }));
    return r;
  }

  /**
   * What a cover reads of a near thing that does not depend on the body asking, read in place once for a gather (the bodies of one gather are listed with nothing moved, hidden or
   * re-depthed between them: what runs between the first body and the last is the kit's, the town's and the plate's lists, the pieces' maps, a window's pixels and the thread grass, none of which
   * sets a position, a depth, a visibility or a frame of a sprite). The body's own tests (the depth window, 'laidOn', its own rectangles, the bounds it covers) are not here.
   */
  private readNear(r: NearRec): void {
    const o = r.o;
    const c = this.coverCounts;
    c.touched++;
    r.epoch = this.gatherNo;
    r.ok = false;
    if (!o.visible || !o.active || o.alpha < 0.5 || o.blendMode !== Phaser.BlendModes.NORMAL || o.rotation !== 0 || o.texture.key.startsWith(AIR_PREFIX) || o.texture.key.startsWith(EFFECTS.campfire.texture) || o.texture.key === 'fx-flame' || o.texture.key === TORCH_FLAME_SHEET || (this.signBoards.restAt.size > 0 && this.signBoards.restAt.has(o))) return;
    r.d = o.depth;
    r.laidOn = o.data?.get('laidOn');
    r.spr = app.painted?.stand?.spriteOf(o);
    // its bounds as getBounds gives them for a thing not turned and in no container, with nothing made
    const bw = Math.abs(o.displayWidth);
    const bh = Math.abs(o.displayHeight);
    r.bw = bw;
    r.bh = bh;
    r.bx = o.x - o.originX * bw;
    r.by = o.y - o.originY * bh;
    r.ok = true;
  }

  /** The cover of a thing that passed every test: a window's cut, the cover kept from last time, or a new one. `pure` (the proof's own list) makes no count and keeps nothing. */
  private coverFor(o: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, bx: number, by: number, bw: number, bh: number, alphas: FrameAlpha, out: (CasterCover & { key: string })[], pure: boolean): void {
    const fr = o.frame;
    // a window of the painting drawn again over her: its pixels as they are now (its canvas is not where they go)
    const cut = frontCutOf(o);
    if (cut) {
      const px = cut.pixels();
      out.push({ key: `${o.texture.key}#${px.made}@${Math.round(bx * 4)},${Math.round(by * 4)}`, view: { bx, by, bw, bh, cutX: 0, cutY: 0, cutW: px.w, cutH: px.h, flipX: false }, alpha: px.data, aw: px.w, ah: px.h, step: 4 });
      return;
    }
    // a cover that has not moved, turned or changed its frame is the same cover as last time: its key and its record are kept, not made again for each body it stands before
    const key = o.texture.key;
    if (!pure) {
      const held = this.coverMade.get(o);
      if (held && held.fr === fr && held.key === key && held.flip === o.flipX && held.bx === bx && held.by === by && held.bw === bw && held.bh === bh) {
        this.coverCounts.kept++;
        if (this.verifyCovers) this.checkCover(held.cover, o, bx, by, bw, bh, alphas);
        out.push(held.cover);
        return;
      }
    }
    const a = alphas.of(fr);
    if (!a) return;
    const cover = {
      key: `${key}#${fr.name}#${o.flipX ? 1 : 0}@${Math.round(bx * 4)},${Math.round(by * 4)},${Math.round(bw * 4)},${Math.round(bh * 4)}`,
      view: { bx, by, bw, bh, cutX: 0, cutY: 0, cutW: a.w, cutH: a.h, flipX: o.flipX },
      alpha: a.alpha,
      aw: a.w,
      ah: a.h,
    };
    if (!pure) {
      this.coverCounts.made++;
      this.coverMade.set(o, { fr, key, flip: o.flipX, bx, by, bw, bh, cover });
    }
    out.push(cover);
  }

  /**
   * The covers of a body the long way, each near thing read for itself (what coversOf did before a gather read its things once): the lever `?hold=oldcovers` takes it for every call, and the
   * proof switch (`verifyCovers`) takes it beside the records' list and counts a difference in the keys as wrong. `pure` makes no count and keeps nothing.
   */
  private coversLong(p: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, pb: Phaser.Geom.Rectangle, list: readonly NearRec[], lo: number, hi: number, alphas: FrameAlpha, out: (CasterCover & { key: string })[], pure: boolean): void {
    const c = this.coverCounts;
    const hasBoards = this.signBoards.restAt.size > 0;
    for (const r of list) {
      const o = r.o;
      if (!pure) c.touched++;
      const d = o.depth;
      // what is laid on a piece's own picture (a lit pane, a glint: 'laidOn') is over it whatever depth it takes among the piece's rectangles
      if ((d <= lo && o.data?.get('laidOn') !== p) || d >= hi || !o.visible || !o.active || app.painted?.stand?.spriteOf(o) === p) continue;
      // a speck in the air is no cover to take her light from her
      if (o.alpha < 0.5 || o.blendMode !== Phaser.BlendModes.NORMAL || o.rotation !== 0 || o.texture.key.startsWith(AIR_PREFIX) || (hasBoards && this.signBoards.restAt.has(o))) continue;
      // A fire's changing frame or bounds would make the pool light the lamp behind it again.
      if (o.texture.key.startsWith(EFFECTS.campfire.texture) || o.texture.key === 'fx-flame' || o.texture.key === TORCH_FLAME_SHEET) continue;
      // its bounds as getBounds gives them for a thing not turned and in no container, with nothing made
      const bw = Math.abs(o.displayWidth);
      const bh = Math.abs(o.displayHeight);
      const bx = o.x - o.originX * bw;
      const by = o.y - o.originY * bh;
      if (bx + bw <= pb.x || bx >= pb.right || by + bh <= pb.y || by >= pb.bottom) continue;
      const had = out.length;
      this.coverFor(o, bx, by, bw, bh, alphas, out, pure);
      if (!pure && p === this.player && out.length > had) this.opened.push(o);
    }
  }

  /** the things of the player's last list of covers, in its order (coversOf), and the ones the see-through has opened read with their opening (cover-open.ts) */
  private readonly opened: (Phaser.GameObjects.Image | Phaser.GameObjects.Sprite)[] = [];
  readonly openRecs = new OpenCovers<Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, CasterCover & { key: string }>();

  /** the opened pieces of one pass of openCovers, kept to be used again */
  private readonly openPieces: object[] = [];

  /** Where the see-through shows the player through a thing before them, that thing is no cover of their light. A piece drawn in rectangles counts as one of the OPEN_MOST. */
  private openCovers(out: (CasterCover & { key: string })[], pb: Phaser.Geom.Rectangle): void {
    const painted = app.painted;
    if (!painted) return;
    const pieces = this.openPieces;
    pieces.length = 0;
    for (let i = 0; i < this.opened.length; i++) {
      const o = this.opened[i]!;
      const opening = painted.openingIn(o, pb.x, pb.y);
      if (!opening) continue;
      const piece = painted.stand?.spriteOf(o) ?? o;
      if (!pieces.includes(piece)) {
        if (pieces.length >= OPEN_MOST) continue;
        pieces.push(piece);
      }
      out[i] = this.openRecs.of(o, out[i]!, opening);
    }
  }

  private gatherCoverList?: { scratch: (CasterCover & { key: string })[]; last: WeakMap<object, NonNullable<PoolCaster['covers']>> };

  /**
   * The sprites drawn in front of `p` over its bounds `pb` (a bush, the grass over her feet, a log): above her in the y order and under the night's veils, drawn plainly
   * (not added light, not turned), most of them opaque. They keep the ground's light and do not take hers (#1204).
   */
  private coversOf(p: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, pb: Phaser.Geom.Rectangle, from = p.depth): NonNullable<PoolCaster['covers']> {
    this.coverCounts.calls++;
    // a call outside a gather is a gather of its own: its records are read again
    const solo = !this.inGather;
    if (solo) this.beginCovers();
    const lists = solo ? undefined : (this.gatherCoverList ??= { scratch: [], last: new WeakMap() });
    const out: (CasterCover & { key: string })[] = lists?.scratch ?? [];
    out.length = 0;
    if (p === this.player) this.opened.length = 0;
    const alphas = (this.frameAlpha ??= new FrameAlpha((k) => this.normals?.alphaOf(k), this.coverCounts));
    // `from`: a painted piece drawn row by row stands low by its sprite and counts as its foot's depth; its own rectangles are its body, not a cover
    const lo = from;
    const hi = Math.min(DEPTH.mist, from + 8 * T);
    // the scene holds thousands of things: the ones within a few tiles of the body are listed again when it has gone two tiles or every half second, and only they are read a frame
    const list = this.nearOf(p);
    this.coverCounts.nearRead += list.length;
    if (this.oldCovers) this.coversLong(p, pb, list, lo, hi, alphas, out, false);
    else {
      const epoch = this.gatherNo;
      for (let i = 0; i < list.length; i++) {
        const r = list[i]!;
        if (r.epoch !== epoch) this.readNear(r);
        if (!r.ok) continue;
        const d = r.d;
        if ((d <= lo && r.laidOn !== p) || d >= hi || r.spr === p) continue;
        if (r.bx + r.bw <= pb.x || r.bx >= pb.right || r.by + r.bh <= pb.y || r.by >= pb.bottom) continue;
        const had = out.length;
        this.coverFor(r.o, r.bx, r.by, r.bw, r.bh, alphas, out, false);
        if (p === this.player && out.length > had) this.opened.push(r.o);
      }
      // the proof: the same list the long way, compared by the covers' keys, in order
      if (this.verifyCovers) {
        const long: (CasterCover & { key: string })[] = [];
        this.coversLong(p, pb, list, lo, hi, alphas, long, true);
        this.coverCounts.checkedNear++;
        if (long.length !== out.length || long.some((x, i) => x.key !== out[i]!.key)) this.coverCounts.wrong++;
      }
    }
    if (p === this.player) this.openCovers(out, pb);
    // the painted walls before this body, each by its own rectangle; the painting's own pieces and trees get none, and no wall opens: it stays a whole cover
    app.painted?.stripCovers(p, out);
    // the thread grass is drawn by layers, not sprites: what it hides of this body, or stands of it in front of this piece, keeps the ground's light too
    const grass = app.painted?.grassCover(p, pb, from);
    if (grass) out.push(grass);
    if (this.measureCovers) {
      const last = this.coverLast.get(p);
      if (last && last.length === out.length) {
        if (out.every((c, i) => c === last[i])) this.coverCounts.same++;
        // a window's cut and a creature's grass are made new on every call: the same covers by their key
        if (out.every((c, i) => c.key === (last[i] as { key?: string }).key)) this.coverCounts.sameKey++;
      }
      this.coverLast.set(p, out.slice());
      this.coverCounts.listed += out.length;
    }
    if (!lists) {
      this.endCovers();
      return out;
    }
    // Consumers can keep the answer. Only the scratch is overwritten by the next caller.
    const last = lists.last.get(p);
    if (last?.length === out.length) {
      let i = 0;
      while (i < out.length && out[i] === last[i]) i++;
      if (i === out.length) return last;
    }
    const snapshot = out.slice();
    lists.last.set(p, snapshot);
    return snapshot;
  }

  /** The body's borrowed list, refreshed in place when it goes two tiles or the list is half a second old. */
  private nearOf(p: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite): NearRec[] {
    let near = this.coverNear.get(p);
    if (!near || Math.abs(near.x - p.x) > 2 * T || Math.abs(near.y - p.y) > 2 * T || this.time.now - near.at > 500) {
      if (!near) {
        near = { x: p.x, y: p.y, at: this.time.now, list: [] };
        this.coverNear.set(p, near);
      } else {
        near.x = p.x;
        near.y = p.y;
        near.at = this.time.now;
      }
      this.scanNear(p, near.list);
      if (p === this.player) this.frameAlpha?.askNear(near.list, this.textures, frontCutOf);
      this.coverCounts.relists++;
    }
    return near.list;
  }

  private figureMask: FigureMask | undefined;
  private readonly figureCovers: FigureCover[] = [];
  private readonly figureBox = new Phaser.Geom.Rectangle();

  /**
   * What the grade's pass must not take for her: the grass over her feet, and what stands in front of her (figure-mask.ts). Run once every move, window and thinning of the frame is set (PRE_RENDER); the
   * night's own gather runs before them, so its list of near things and its kept covers are used here and the places are read afresh. A box test comes first: with nothing before her nothing is made.
   */
  private stepFigureMask(): void {
    const g = this.grade;
    const m = app.painted;
    if (!g?.active || !m) return;
    const p = this.player;
    g.grass = m.grassMaskFrame;
    this.figureMask?.hide();
    if (!p.visible) return;
    const out = this.figureCovers;
    out.length = 0;
    const pb = p.getBounds(this.figureBox);
    const lo = p.depth;
    const hi = Math.min(DEPTH.mist, lo + 8 * T);
    const alphas = (this.frameAlpha ??= new FrameAlpha((k) => this.normals?.alphaOf(k), this.coverCounts));
    const list = this.nearOf(p);
    // the near list leaves her tool out (it casts nothing): it is drawn over her body
    const tool = this.workTool?.shown;
    for (let i = tool ? -1 : 0; i < list.length; i++) {
      const o = i < 0 ? tool! : list[i]!.o;
      if (!o.visible || !o.active || o.depth <= lo || o.depth >= hi) continue;
      const bw = Math.abs(o.displayWidth);
      const bh = Math.abs(o.displayHeight);
      const bx = o.x - o.originX * bw;
      const by = o.y - o.originY * bh;
      // a turned one reaches as far as its farthest corner
      const far = o.rotation === 0 ? 0 : bw + bh;
      if (bx + bw + far <= pb.x || bx - far >= pb.right || by + bh + far <= pb.y || by - far >= pb.bottom) continue;
      // what is drawn solid over her. The night's own list (readNear) leaves out the signs, the fires and all that is turned, for its light's sake: here they are in front of her like the rest
      if (o.alpha < 0.5 || o.blendMode !== Phaser.BlendModes.NORMAL || o.texture.key.startsWith(AIR_PREFIX)) continue;
      const n = out.length;
      this.coverFor(o, bx, by, bw, bh, alphas, out, false);
      if (out.length === n) continue;
      const open = m.windowIn(o);
      const crop = o.isCropped ? (o as unknown as { _crop: { cx: number; cy: number; width: number; height: number } })._crop : undefined;
      if (o.rotation === 0 && !open && !crop) continue;
      // the kept record is the night's too: what only this mask needs goes on a copy
      const c: FigureCover = { ...out[n]! };
      // a turn counts once its farthest corner has moved an art pixel: a sign that barely swings lays no new mask
      c.key += `~${Math.round(o.rotation * (bw + bh) * POOL_ART)}`;
      if (o.rotation !== 0) c.turn = { x: o.x, y: o.y, sin: Math.sin(o.rotation), cos: Math.cos(o.rotation) };
      if (crop) {
        const cx = crop.cx - o.frame.cutX;
        const cy = crop.cy - o.frame.cutY;
        c.crop = [cx, cy, cx + crop.width, cy + crop.height];
        c.key += `~${c.crop.join(',')}`;
      }
      if (open) {
        c.open = open;
        c.key += `~${Math.round(open.take * 20)}@${Math.round(open.x * POOL_ART)},${Math.round(open.y * POOL_ART)}`;
      }
      out[n] = c;
    }
    m.stripCovers(p, out);
    if (out.length === 0) return;
    const alpha = alphas.of(p.frame);
    if (!alpha) return;
    g.mask = this.figureMask ??= new FigureMask(this.renderer as Phaser.Renderer.WebGL.WebGLRenderer, POOL_ART);
    g.mask.update(p, alpha, out);
  }

  /** The people's twins, drawn from this frame's lifts once the frame's moves and sheets are set (PRE_RENDER), so none trails its person by a frame. */
  private syncTwins(): void {
    const lifts = this.twinLifts;
    if (!lifts?.size && !this.twins) return;
    (this.twins ??= new BodyTwins(this)).update(lifts ?? NO_TWINS);
  }

  /**
   * A painted night's flame stands over the pool at its drawn colours, cut where a thing stands before it (flame-over.ts). Under the pool it was a body of it, and each
   * frame of its loop drew the whole pool again (#1307). Under the night's fog, over the pool's passes and the lamps' heads.
   */
  private flamesOverPool(): void {
    this.beginCovers();
    try {
      this.flamesOverIn();
    } finally {
      this.endCovers();
    }
  }

  private flamesOverIn(): void {
    const pooled = !!app.painted?.baseMode && !!this.pool;
    const night = pooled && this.night > 0.15;
    // a storm by day darkens the land under the same pool: a flame burns through it as far as the storm has lit the lamps
    const burn = night ? 1 : pooled && this.fireAnswers ? this.stormLamps : 0;
    for (const f of this.fires.values()) this.flameCopy(f, f.stage, burn, (!this.fireAnswers || this.fireInView(f.spr.x, f.spr.y, T * 2)));
    // a stone bowl's fire, as the camp's: the post itself stays the pool's body, and the loop never is one
    for (const { flame } of this.bowls) this.standingFlame(flame, night);
    if (this.torchHoops) for (const flame of this.torchHoops.flames) this.standingFlame(flame, night);
    // the marker of a camp fire not built yet (camp-markers.ts) wears the burning ring's picture, half clear: shaded by the night as a body its stones went dark and only the
    // flame's own pixels stayed bright, in a light's reach, so it read as a fire gone wrong. It is a sign: shown over the pool at its drawn colours, as before any pool was made
    const view = this.cameras.main.worldView;
    for (const [id, art] of this.campArt) {
      if (this.b.camps[id]?.slot !== 'fire') continue;
      const inView = art.x > view.x - 4 * T && art.x < view.right + 4 * T && art.y > view.y - 4 * T && art.y < view.bottom + 4 * T;
      const ring = this.ringFires.get(id);
      if (ring) {
        this.flameCopy(ring, 'full', burn, inView);
        continue;
      }
      let over = this.flamesOver.get(art);
      const marks = night && inView && !this.campLit.has(id) && art.alpha > 0;
      art.setVisible(!marks);
      if (!marks) {
        over?.hide();
        continue;
      }
      if (!over) this.flamesOver.set(art, (over = new FlameOver(this, `flame-over-${++this.flameCount}`, NIGHT_LAYERS.pool + 0.4)));
      over.show(art, this.coversOf(art, art.getBounds()), POOL_ART);
    }
  }

  /** Her torch flies to the town's hoop: a window waits for it. */
  get hangsTorch(): boolean {
    return this.torchHoops?.hanging ?? false;
  }

  /** A small loop that burns in one place (a stone bowl's, the town hoop's): by night its copy stands over the pool. */
  private standingFlame(flame: Phaser.GameObjects.Sprite, night: boolean): void {
    let over = this.flamesOver.get(flame);
    const dark = night && flame.visible;
    if (flame.lighting !== dark) flame.setLighting(dark);
    if (!dark || !this.fireInView(flame.x, flame.y, T * 2)) {
      over?.hide();
      return;
    }
    if (!over) this.flamesOver.set(flame, (over = new FlameOver(this, `flame-over-${++this.flameCount}`, NIGHT_LAYERS.pool + 0.4)));
    // on the loop's own pixels: it is drawn smaller than the pool's, whose grid would drop some of them
    over.show(flame, this.coversOf(flame, flame.getBounds(this.bowlBox)), 1 / flame.scaleX);
  }

  /** A burning loop's copy over the night's pool, `share` clear, or none (`inView` false, or the loop is not up). */
  private flameCopy(f: LoopFlame, stage: FireStage, share: number, inView: boolean): void {
    let over = this.flamesOver.get(f);
    const wood = this.onItsLogs(f, stage);
    if (share <= 0 || !inView || !f.pv?.visible || (!wood && !f.pv.lighting)) {
      over?.hide();
      return;
    }
    if (!over) this.flamesOver.set(f, (over = new FlameOver(this, `flame-over-${++this.flameCount}`, NIGHT_LAYERS.pool + 0.4)));
    // the cut and its cover list belong to the unanswered frame: the answer (a scale and a lean about the foot) is undone for the key and drawn on the copy
    const live = this.liveOf(f);
    const cut = live ? LIVE_FLAME.split : CAMPFIRE_CUT;
    const base = this.loopBase(f);
    const w = f.pv.scaleX / base;
    const h = f.pv.scaleY / base;
    const box = (f.flameBox ??= new Phaser.Geom.Rectangle());
    box.setTo(f.pv.x - f.pv.originX * f.pv.displayWidth / w, f.pv.y - f.pv.originY * f.pv.displayHeight / h, f.pv.displayWidth / w, f.pv.displayHeight / h);
    const copyLogs = wood && !f.fixedLogs;
    over.show(f.pv, this.coversOf(f.pv, box), POOL_ART, w, h, cut, live ? undefined : f.bendShifts, copyLogs ? this.logCovers(f, f.pv, box, cut.row) : undefined, copyLogs, live ? undefined : f.bands, share, live?.outline.revision);
  }

  /** What stands before the logs of a loop in a painted ring: the ring's stones too, which the flame over them stands before. */
  private logCovers(f: LoopFlame, spr: Phaser.GameObjects.Sprite, box: Phaser.Geom.Rectangle, row: number): LogCovers | undefined {
    return f.logsUnder === undefined ? undefined : { row, covers: this.coversOf(spr, box, f.logsUnder) };
  }

  private readonly flamesOver = new WeakMap<object, FlameOver>();
  private flameCount = 0;
  private readonly bowlBox = new Phaser.Geom.Rectangle();

  /**
   * A room hides the valley and nobody is on the way out: the valley's shadows and its night pool stand still, since nothing of them is seen and each of their paintings is a whole canvas
   * sent to the card. The clock, the people, the weather and the sound go on. Not while the room is ready alone: the stairs to the cellar build the room again behind a hidden valley.
   */
  get valleyRests(): boolean {
    return !!this.room && !this.room.goingOut && this.cameras.main.visible === false;
  }

  /** Whether the valley shows this hour's shadows and lights again after a rest: its owed updates have run and no piece waits for its first light. */
  get valleyReady(): boolean {
    return !(this.wakeOwed > 0) && !this.pool?.darkOwed;
  }

  private placeNightPools(s: GameSession): void {
    const painted = app.painted;
    if (painted) this.makePools(painted.hold, minuteOfDay(this.b, s.tick));
    if (!painted || !this.pool) return;
    if (this.cutout) this.player.clearTint();
    const lit = !this.falling && this.torchLit && isNight(this.b, s.tick);
    const her = { x: this.body.x / ART_PX, y: this.body.y / ART_PX };
    const flame = lit ? this.player : undefined;
    for (const img of this.digs.values()) if (img.getData('edges')) catchTorch(img, flame, this.halos.open(img, her));
    // the light map: whole art pixels, at the night's depth (1 in the dark) over the light on a flat patch of ground now
    const gr = 4;
    const lights: PoolLight[] = [];
    const q = new URLSearchParams(window.location.search);
    const clock = (window as unknown as { __clock?: number }).__clock ?? this.time.now;
    const hand: PoolLight | undefined = lit
      ? { ...heldLight(s.facing, ...painted.standingSole(this.player), gr, s.state.player.race), kind: 'torch', seed: 0 }
      : undefined;
    if (hand) lights.push(hand);
    else if (isNight(this.b, s.tick) && this.torchHoops?.flightLight) lights.push(this.torchHoops.flightLight);
    if (this.night > 0) {
      // dev lights standing on the ground: `testlight=cx,cy` (a tile), more of them with `;`, their kinds in `testkind` (a list, the last one repeats)
      const t = q.get('testlight');
      if (t) {
        const kinds = (q.get('testkind') ?? '').split(',');
        for (const [i, one] of t.split(';').entries()) {
          const [cx, cy] = one.split(',').map(Number);
          const want = kinds[Math.min(i, kinds.length - 1)] ?? '';
          const kind = (PAINTED_LIGHT_KINDS.includes(want as PaintedLightKind) ? want : 'torch') as PaintedLightKind;
          if (Number.isFinite(cx) && Number.isFinite(cy)) lights.push({ x: (painted.x0 + cx! + 0.5) * 16, y: (painted.y0 + cy! + 0.5) * 16, kind, seed: 1 + i });
        }
      }
      // the same from the page, for a measure that changes the lights between frames: window.__testlights = [{ c, r, kind }]
      for (const [i, d] of ((window as unknown as { __testlights?: { c: number; r: number; kind: string }[] }).__testlights ?? []).entries()) {
        const kind = (PAINTED_LIGHT_KINDS.includes(d.kind as PaintedLightKind) ? d.kind : 'torch') as PaintedLightKind;
        lights.push({ x: (painted.x0 + d.c + 0.5) * 16, y: (painted.y0 + d.r + 0.5) * 16, kind, seed: 11 + i });
      }
    }
    // Fires and lamps light the ground in their own hours.
    lights.push(...this.fireLights(s));
    lights.push(...lampLights(this.lamps, minuteOfDay(this.b, s.tick), this.cameras.main.worldView, undefined, undefined, this.stormLamps));
    lights.push(...windowLights(this.windows, minuteOfDay(this.b, s.tick), this.cameras.main.worldView, this.stormLamps));
    // a painted land's own houses: each window at its house's share of the night (light.ts houseWindowLights)
    lights.push(...houseWindowLights(painted.windowLamps(), minuteOfDay(this.b, s.tick), this.cameras.main.worldView, painted.houseSeed(), painted.houseDawn(), this.stormLamps));
    // the torches on the ground and in the air come last: the pool keeps its boxes by place in this list, so one that is thrown or burns out moves no other light's box.
    // None before the night: by day they would only keep the lamps' first step from being prepared (preparePools)
    if (this.night > 0 && this.lyingTorches?.any) lights.push(...this.lyingTorches.poolLights());
    const given = poolLightsUnder(painted.hold, lights);
    // a night that fell behind the room is laid there until it stands: its first frame sends every sheet at once, too much for the way out
    if (this.valleyRests && (!given.length || this.pool.mapStands)) {
      // no twin may stand for a person who goes while nobody looks; they are made again on the way out
      this.twinLifts?.clear();
      // no light has its hour: the pool is put out as ever, and what the lamps' first frame needs is still made ahead
      if (!given.length) {
        this.pool.update(this.cameras.main.worldView, given, { base: painted.groundLight(), night: this.night, clock: 0 });
        this.preparePools(this.pool, painted, minuteOfDay(this.b, s.tick));
      }
      return;
    }
    // a new level's light, after every other: `testmoment=level` holds one at her feet for a still
    const still = q.get('testmoment') === 'level' ? MOMENTS.level.parts.find((p) => p.fx === 'light') : undefined;
    if (still) this.holdLevelPicture(still.up, still.scale);
    const brief = still && this.night > 0 ? momentPool(...painted.standingSole(this.player)) : this.momentGlow.at(this.time.now);
    // the people's night lift: a twin of the figure and of the town's people, each at the lift of this hour faded out by the pool's level at his feet (BODY_NIGHT, off: none made)
    const ground = painted.groundLight();
    const noonLight = painted.noonLight();
    // a land that has not read its light yet (a test's stand-in) gives no lift
    this.twinLiftNow = ground && noonLight ? twinLift(this.night, ground, noonLight) : 1;
    const lifts = (this.twinLifts ??= new Map<Standing, number>());
    lifts.clear();
    if (this.twinLiftNow > 1) {
      const lift = (p: Standing): void => {
        const level = poolLevelAt(p.x, p.y, given, this.night, POOL_ART);
        lifts.set(p, Math.round((1 + (this.twinLiftNow - 1) * (1 - level)) * 100) / 100);
      };
      lift(this.player);
      for (const p of this.townCasters()) lift(p);
    }
    // the twins are drawn from these in PRE_RENDER (syncTwins), after every move and frame of this update
    // none by day: no light has its hour, and the pools outlive the night they were made in
    const casters = q.get('normals') === '0' || !poolHour(minuteOfDay(this.b, s.tick), this.stormLamps) ? [] : this.poolCasters(given);
    if (hand && RICH.motion && !painted.hold.has('wind')) {
      const wind = this.windAtFire(hand.x, hand.y);
      const rain = this.rainOnFires();
      const sheltered = this.room !== undefined || (!!(wind || rain) && painted.standsOver(hand.x, hand.y - hand.hand!.high / gr, this.player.depth, true));
      (this.heldWeather ??= new HeldLightWeather()).step(clock, hand, wind, rain, this.body.moving, sheltered, true);
      this.heldWeather.apply(hand, gr);
    } else this.heldWeather?.reset();
    this.pool.update(this.cameras.main.worldView, brief ? [...given, brief] : given, { unlit: brief ? this.unlitBodies(brief, given) : undefined, base: painted.groundLight(), night: this.night, noon: painted.lampTop(), clock, standing: painted.standing(), casters, rooms: painted.doors?.litRooms(), grade: this.grade?.active ? this.grade.grade : undefined, bodyTop: painted.bodyLight(), veil: this.rainWash?.visible ? washVeil(this.rainWash.alpha) : undefined, shadowBlur: this.cast?.multiply?.blur });
    if (!given.length) this.preparePools(this.pool, painted, minuteOfDay(this.b, s.tick));
  }

  /**
   * A fall (G33): crosses for eyes, the body sinks into the ground, and the
   * player wakes in town. The outing's finds scatter as the body falls.
   */
  private fallDown(from: readonly [number, number], to: readonly [number, number], pack?: number): void {
    const s = this.session;
    if (!s) return;
    // a jump off a cliff lands first: the fall begins where the body came down, once the hop in the air is over
    if (this.hop || this.hopAsked) {
      this.falling = true;
      this.fellAfterHop = { from: [from[0], from[1]], to: [to[0], to[1]], pack };
      return;
    }
    this.falling = true;
    this.figure.stop();
    // work under way is not taken back: it is simply over (the session drops its undo)
    if (this.auto) this.endWork(this.auto);
    // the fall ends any work: nothing may put the standing frame back while the body sinks
    this.busyMs = 0;
    this.placePlayer(from[0], from[1]);
    if (pack !== undefined) {
      const layer = (this.packs ??= new PackLayer(this, this.b));
      layer.refresh(s.state, s.tick);
      layer.burst(pack, this.time.now);
    }
    // the figure's own death clip, when the kit has one: it falls and lies, then the same fade to town; the sinking below is the fallback
    const dying = clipFor(this.b.sprites as ClipSprites, 'die', s.state.player.race, s.facing, Math.random());
    if (dying && this.textures.exists(dying.key) && this.figureIsClipFigure(s)) {
      const shown = (at: number) => this.showPlayer(dying.key, Math.min(dying.frames - 1, Math.floor(at * dying.frames)), dying.flip);
      shown(0);
      this.tweens.addCounter({
        from: 0,
        to: 1,
        duration: dying.frames * dying.frame_ms,
        onUpdate: (tw) => shown(tw.getValue() ?? 0),
        onComplete: () => this.time.delayedCall(DIE_HOLD_MS, () => this.wakeInTown(s, to)),
      });
      return;
    }
    const { key: k, flip } = this.playerFrame('down');
    const frames = this.b.sprites[k]?.frames ?? 1;
    this.showPlayer(k, this.b.sprites[k]?.stride ? frames - 1 : frames >= 3 ? 1 : 0, flip);
    // the body's height above the ground line in world units (a stride sheet has room below its feet); the crop is in the texture's own pixels
    const height = this.player.displayHeight * this.player.originY;
    const back = 1 / baseOf(this.player);
    // the eyes sit a quarter of the way down the body, three pixels apart: the sixth row of a 16x24 body, and on a
    // stride sheet's figure a quarter down from its first opaque row to the ground line
    const info = this.b.sprites[k];
    const frameTop = this.player.y - this.player.displayHeight * this.player.originY;
    const headTop = frameTop + (info?.stride ? this.figureTop(k, frames - 1) * baseOf(this.player) : 0);
    const eyeY = info?.stride ? headTop + (this.player.y - headTop) / 4 : headTop + 6;
    const eyes = [-3, 2].map((dx) => this.add.image(this.player.x + dx, eyeY, 'fx-cross').setOrigin(0.5).setDepth(this.player.depth + 0.5));
    const baseY = this.player.y;
    this.tweens.addCounter({
      from: 0,
      to: 1,
      delay: 500,
      duration: 1100,
      ease: 'Sine.in',
      onUpdate: (tw) => {
        const k = tw.getValue() ?? 0;
        const sunk = Math.round(k * height);
        // the part below the ground line is cut away as the body goes down
        this.player.setY(baseY + sunk).setCrop(0, 0, this.player.width, (height - sunk) * back);
        this.cutout?.setCrop(0, 0, this.player.width, (height - sunk) * back);
        for (const eye of eyes) eye.setY(eyeY + sunk).setVisible(sunk < 6);
      },
      onComplete: () => {
        for (const eye of eyes) eye.destroy();
        this.wakeInTown(s, to);
      },
    });
  }

  /** The end of a fall, whichever way the body went down: the screen fades out, the player stands in town, and the screen fades in. */
  private wakeInTown(s: GameSession, to: readonly [number, number]): void {
    this.cameras.main.fadeOut(300, 27, 26, 46);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.player.setCrop();
      this.cutout?.setCrop();
      s.facing = 'down';
      this.placePlayer(to[0], to[1]);
      this.faceFrame();
      this.inside.clear();
      this.falling = false;
      this.cameras.main.fadeIn(700, 27, 26, 46);
    });
  }

  // ------------------------------------------------------------ work

  /**
   * One press starts the work (DECISIONS.md, 2026-11-20): the kernel takes one unit of the thing now and keeps the player busy
   * for that unit's share of the time, and the swings, chips and the thing's own shaking show it. When the unit ends the next
   * is asked for, with no input, until the player steps away or starts something else, the thing runs out, the bag is full or
   * danger breaks in. A step away takes back only the unit under way (GameSession.cancelWork): what was already taken stays.
   */
  async startWork(nodeId: string, onDone?: () => void): Promise<void> {
    const s = this.session;
    const inst = placedAt(this.b, nodeId);
    if (!s || !inst) return;
    // a second press on the same thing changes nothing; another thing takes over from the first
    if (this.auto) {
      if (this.auto.node === nodeId) return;
      this.dropWork();
    }
    const resource = inst.kind === 'resource' ? resourceOf(this.b, nodeId) : undefined;
    const kind = resource ? resourceKind(resource) : treasureKind(this.b.treasures[inst.source]!);
    const action: Action = inst.kind === 'resource' ? { t: 'gather', node: nodeId, at: s.pos } : { t: 'dig', spot: nodeId, at: s.pos };
    const unit = s.state.nodes[nodeId]?.taken ?? 0;
    // an action on the server waits for its reply, so the work starts when the answer comes
    const res = await s.act(action);
    if (!res.ok) return app.ui.toast(res.error, 'bad');
    const node = s.state.nodes[nodeId];
    const units = resource?.growth_days !== undefined && node?.taken === undefined ? unit + 1 : node?.harvestYield ?? resource?.yield ?? 1;
    const busy = res.events.find((e) => e.e === 'busy');
    if (!busy || busy.e !== 'busy') return;
    this.faceNode(s, nodeId);
    // a dig spot under the feet has no side to face: every direction is a step away from it
    const underfoot = inst.x === s.pos[0] && inst.y === s.pos[1];
    // a dig that solved a riddle says nothing of the catch (G6)
    const solved = res.events.some((e) => e.e === 'riddle');
    this.auto = { node: nodeId, kind, action, start: s.tick, ms: busy.ms, hits: 0, unit, units, facing: s.facing, underfoot, pending: false, onDone: solved ? undefined : onDone };
    this.held.add(nodeId);
    this.beginUnit(this.auto, busy.tool);
  }

  /**
   * Work that opens a place (`restore.work`): one press, then the same loop as a node's, a unit for each thing in the way.
   * At the hour it does not give, the figure tries once, nothing moves, and the place's own line says why.
   */
  async startClearing(id: string): Promise<void> {
    const s = this.session;
    const work = this.b.restores[id]?.work;
    if (!s || !work) return;
    if (this.auto) {
      if (this.auto.node === id) return;
      this.dropWork();
    }
    const spot = this.clearingSpot(s, id);
    if (!spot) return;
    const action: Action = { t: 'restore', restore: id, at: s.pos };
    const unit = work.stages.length - this.stonesLeft(s, id);
    const res = await s.act(action);
    if (!res.ok) return res.error === work.when?.shut ? this.tryInVain(s, spot, res.error) : app.ui.toast(res.error, 'bad');
    const busy = res.events.find((e) => e.e === 'busy');
    if (!busy || busy.e !== 'busy') return;
    this.faceTile(s, spot);
    this.auto = { node: id, kind: work.kind, action, start: s.tick, ms: busy.ms, hits: 0, unit, units: work.stages.length, facing: s.facing, underfoot: false, pending: false, place: { id, spot } };
    this.beginUnit(this.auto, busy.tool);
  }

  /** How many things still stand in the way of a place opened by work. */
  private stonesLeft(s: GameSession, id: string): number {
    const { restored, quarried } = s.state.player;
    if (restored.includes(id)) return 0;
    const [first, last] = quarried?.[id] ?? [0, 0];
    return (this.b.restores[id]?.work?.stages.length ?? 0) - first - last;
  }

  /** The tile of the thing that goes next for a player standing here, the kernel's own choice: the one of its tiles nearest them. Undefined when nothing stands. */
  private clearingSpot(s: GameSession, id: string): { x: number; y: number } | undefined {
    const r = this.b.restores[id];
    const slot = r && findSlot(this.b.map, r.place.slot);
    const next = slot && nextStage(r, slot, s.state.player.quarried?.[id], s.pos);
    if (!next || s.state.player.restored.includes(id)) return undefined;
    const at = stageRect(slot, next.stage);
    return { x: Math.min(Math.max(s.pos[0], at.x), at.x + at.w - 1), y: Math.min(Math.max(s.pos[1], at.y), at.y + at.h - 1) };
  }

  /** One blow that moves nothing: the arm lands, the stone sounds dull, a little dust falls, and the line says why. A second press while it plays is the same try. */
  private tryInVain(s: GameSession, spot: { x: number; y: number }, why: string): void {
    if (this.time.now < this.tryingUntil) return;
    this.tryingUntil = this.time.now + SWING_MS;
    sound.near('pick');
    this.faceTile(s, spot);
    if (!this.playClip(VERB_OF_AUTO.mine, SWING_MS)) this.faceFrame();
    this.time.delayedCall(Math.round(SWING_MS * WIND_UP), () => {
      if (this.session !== s) return;
      const x = (spot.x + 0.5) * T;
      const y = (spot.y + 0.6) * T;
      sound.sfx('pick', { heard: this.heardAt(x, y, 'self') });
      this.burst('fx-dust', x, y, 3);
      app.ui.toast(why);
    });
  }

  /** Whether a step onto the ground already opened in a place brings the player nearer to what goes next. Never beside it, and never where the stones between them still shut the ground. */
  private nearerInside(s: GameSession, id: string, spot: { x: number; y: number }): boolean {
    const slot = findSlot(this.b.map, this.b.restores[id]!.place.slot);
    const far = (x: number, y: number): number => Math.max(Math.abs(spot.x - x), Math.abs(spot.y - y));
    const [px, py] = s.pos;
    if (!slot || far(px, py) <= 1) return false;
    for (let y = py - 1; y <= py + 1; y++) {
      for (let x = px - 1; x <= px + 1; x++) {
        if (inRect(x, y, slot) && far(x, y) < far(px, py) && this.walkGround(x, y, s.state.player)) return true;
      }
    }
    return false;
  }

  /** Whether the work under way has more of its thing left to take. */
  private workLeft(s: GameSession, w: Auto): boolean {
    if (w.place) return this.stonesLeft(s, w.place.id) > 0;
    const resource = resourceOf(this.b, w.node);
    return resource?.growth_days !== undefined ? nodeYield(resource, s.state.nodes[w.node], s.tick) > 0 : this.ready(s, w.node);
  }

  /** Where the work lands: the thing being broken in a place, else the node or spot itself. */
  private workSpot(w: Auto): { x: number; y: number } | undefined {
    return w.place?.spot ?? placedAt(this.b, w.node);
  }

  /** What a place says on the first blow ever struck there, once (`restore.work.start`). */
  private firstBlow(s: GameSession, id: string): void {
    const line = this.b.restores[id]?.work?.start;
    const said = `${id}!start`;
    if (line === undefined || s.heard.has(said)) return;
    s.hear(said);
    app.ui.toast(line);
  }

  /** The unit that just began: the figure's loop runs for its length, and a cast goes out over the water. */
  private beginUnit(w: Auto, tool?: string): void {
    if (w.kind === 'fell' && w.unit + 1 >= w.units) app.painted?.readyStump(w.node);
    this.workFrame(false);
    if (w.kind === 'fell') sound.near('axe', ...(this.isTree(w.node) ? ['treebreak', 'treehit'] as const : ['branch', 'log-drop'] as const));
    else if (w.kind === 'dig') sound.near('shovel');
    else if (w.kind === 'mine') sound.near('pick', 'stone-split');
    else if (w.kind === 'pick') sound.near('gather');
    else if (w.kind === 'fish') sound.near('tug', 'fishout');
    // the kernel's `busy` ms is how long the unit lasts: a clip loops until then and is cut there, never the other way round
    this.playClip(VERB_OF_AUTO[w.kind], w.ms, false, tool);
    w.bitten = false;
    this.fishing?.phase(w.node, 'cast', this.time.now);
    if (w.kind === 'fish') sound.plopsNear();
  }

  /** Drops the gathering or digging under way, if any, before a window opens. A craft, a build, a fire's laying, a mend or a dressing waits under the window (its clock stands), which shows the state from before it (`shownOf`). */
  dropWork(): void {
    const s = this.session;
    if (s && this.auto) this.stopWork(s, this.auto);
  }

  /** Whether work started by one press is under way. */
  get working(): boolean {
    return this.auto !== null;
  }

  private workTick(s: GameSession): void {
    const w = this.auto;
    if (!w || w.pending) return;
    const elapsed = s.tick - w.start;
    // the end comes first: a level-up window opening as the unit ends must not undo it
    if (elapsed >= w.ms) return void this.nextUnit(s, w);
    const dir = app.controls.direction();
    if (s.paused || app.ui.blocking || (dir !== null && (w.underfoot || dir !== w.facing))) return this.stopWork(s, w);
    if (w.kind === 'fish') {
      if (w.ms - elapsed <= FISH_REEL_MS) {
        if (!w.bitten) {
          w.bitten = true;
          sound.sfx('tug');
        }
        this.fishing?.phase(w.node, 'reel', this.time.now);
      } else if (elapsed > FISH_CAST_MS && this.fishing?.phase(w.node, 'wait', this.time.now)) {
        const spot = placedAt(this.b, w.node);
        if (spot) sound.sfx('floatplop', { heard: this.heardOnTile([spot.x, spot.y]) });
      }
      return;
    }
    const beat = beatAt(elapsed, w.ms);
    this.workFrame(beat.down);
    if (blowsDue(beat) > w.hits) {
      if (w.place && w.unit === 0 && w.hits === 0) this.firstBlow(s, w.place.id);
      w.hits = blowsDue(beat);
      this.blow(w, (w.unit + beat.progress) / w.units);
    }
  }

  /**
   * A unit is done and stays taken. The work goes on with the next one unless the thing has run out, the player has asked to
   * leave, or the kernel refuses (a full bag, a level, the hour) or danger breaks in; a refusal is said in the kernel's words.
   */
  private async nextUnit(s: GameSession, w: Auto): Promise<void> {
    const dir = app.controls.direction();
    const leaving = s.paused || app.ui.blocking || (dir !== null && (w.underfoot || dir !== w.facing));
    // a unit that ended with the thing out needs no answer; the fish comes up either way
    if (w.kind === 'fish' && !leaving && this.ready(s, w.node)) {
      sound.sfx('fishout');
      // the fish comes out of the water where the line went in: a ring and a few drops
      const spot = placedAt(this.b, w.node);
      if (spot) this.playMoment({ id: 'fish-catch', at: { on: 'tile', tile: [spot.x, spot.y] } });
    }
    // a thing broken out of a place's way goes from the picture here, as its unit ends and before the next begins
    if (w.place) {
      this.breakStone(w.place.spot);
      this.refresh();
    }
    const spot = w.place && this.clearingSpot(s, w.place.id);
    // where the ground opened behind what went, the next thing is reached by a step and a press, never from afar
    const beyond = w.place !== undefined && spot !== undefined && this.nearerInside(s, w.place.id, spot);
    w.pending = true;
    const next = await nextUnit({ ready: () => this.workLeft(s, w), act: (a) => s.act(a) }, w.action, leaving || beyond);
    w.pending = false;
    // the work was dropped or the player fell while the answer was on its way
    if (this.auto !== w) return;
    if (next.kind !== 'go') {
      if (next.kind === 'stopped' && next.error) app.ui.toast(next.error, 'bad');
      return this.finishWork(s, w, next.kind === 'out');
    }
    w.unit += 1;
    if (w.place && spot) w.place.spot = spot;
    w.start = s.tick;
    w.ms = next.ms;
    w.hits = 0;
    this.beginUnit(w, next.tool);
  }

  /** Walked away, or something opened: the unit under way is dropped as if it had not begun; the ones before it stay. */
  private stopWork(s: GameSession, w: Auto): void {
    this.endWork(w);
    // with an account the server has made the step already: what went is gone from the picture too
    if (!s.cancelWork() && w.place) this.refresh();
    if (this.paintedNodes?.has(w.node)) {
      this.paintedRegrowing.add(w.node);
      this.refreshPaintedTrees(s);
    }
    this.faceFrame();
  }

  private endWork(w: Auto): void {
    this.auto = null;
    this.figure.endWork();
    this.workTool?.hide();
    this.busyMs = 0;
    this.held.delete(w.node);
    // the line is drawn in whenever the cast ends
    if (w.kind === 'fish') this.fishing?.phase(w.node, 'reel', this.time.now);
    const img = this.nodes.get(w.node) ?? this.digs.get(w.node);
    if (img) {
      this.tweens.killTweensOf(img);
      // a tree that is still growing back keeps its size
      setRel(img.setAngle(0), (img.getData('size') as number | undefined) ?? 1);
      img.x = this.paintedNodes?.get(w.node)?.foot[0] ?? this.kitOakFeet?.get(w.node)?.[0] ?? (placedAt(this.b, w.node)!.x + 0.5) * T;
    }
    const own = this.paintedNodes?.get(w.node);
    if (own) {
      this.tweens.killTweensOf(this.treePose);
      this.treePose.dx = this.treePose.angle = 0;
      app.painted?.poseTree(...own.tile, 0, 0);
    }
  }

  /** The work is over; `out` when the thing ran out (the tree falls, the stone splits, the spot is dug), else the player or the kernel ended it. */
  private finishWork(s: GameSession, w: Auto, out: boolean): void {
    const standing = this.nodes.get(w.node);
    // the tree that falls is a copy of the standing one, so the stump can be there under it at once
    const own = this.paintedNodes?.get(w.node);
    const size = own ? app.painted?.treeSize(...own.tile) ?? 1 : standing ? standing.scaleX / rel(standing, 1).x : 1;
    let ghosts = out && w.kind === 'fell'
      ? own ? app.painted?.fallingTree(...own.tile)
        : standing ? [kitSprite(this, this.kitOakFeet?.get(w.node)?.[0] ?? standing.x, standing.y, standing.texture.key, standing.frame.name)
          .setOrigin(standing.originX, standing.originY).setDepth(standing.depth).setAngle(standing.angle).setScale(standing.scaleX, standing.scaleY)
          .setFlipX(CUT_KEY.test(sheetKeyOf(standing.texture.key)) && standing.flipX)] : undefined
      : undefined;
    this.endWork(w);
    if (own) this.paintedRegrowing.add(w.node);
    this.refreshNodes();
    // it keeps the tree's own row, so whoever stood before the tree still does; only the stump may lift it, to stay under it
    const img = own ? this.nodes.get(w.node) : standing;
    if (img) ghosts?.forEach((ghost) => ghost.setDepth(Math.max(ghost.depth, img.depth) + 0.01));
    // what falls ends at the axe's cut: the roots stay in the ground with the stump
    if (img?.visible && ghosts && this.isTree(w.node)) {
      const cut = img.y + (standingRows(img.texture).top + STUMP_FACE - img.originY * img.frame.height) * img.scaleY;
      ghosts = ghosts.filter((ghost) => {
        const rows = rowsOverCut(ghost.y - ghost.originY * ghost.displayHeight, ghost.scaleY, ghost.frame.height, cut);
        if (rows === 0) ghost.destroy();
        else if (rows !== undefined) ghost.setCrop(0, 0, ghost.frame.width, rows).setData('rows', rows);
        return rows !== 0;
      });
    }
    this.faceFrame();
    // a place's last thing broke as its unit ended (`nextUnit`)
    if (!out || w.place) return;
    const inst = placedAt(this.b, w.node)!;
    if (ghosts?.length) this.fall(ghosts, w.facing, w.node, size);
    else if (w.kind === 'mine') this.breakStone(inst);
    else if (w.kind === 'dig') this.burst('fx-dirt', (inst.x + 0.5) * T, (inst.y + 0.6) * T, 8);
    else if (w.kind === 'pick') this.burst('fx-leaf', (inst.x + 0.5) * T, (inst.y + 0.5) * T, 5);
    w.onDone?.();
  }

  /** One blow: the arm lands, the thing sounds, shakes and throws bits; a tree leans a little more each time. */
  private blow(w: Auto, progress: number): void {
    const inst = this.workSpot(w);
    if (!inst) return;
    const own = this.paintedNodes?.get(w.node);
    const x = own?.foot[0] ?? this.kitOakFeet?.get(w.node)?.[0] ?? (inst.x + 0.5) * T;
    const y = own ? own.foot[1] - 0.4 * T : (inst.y + 0.6) * T;
    const heard = this.heardAt(x, y, 'self');
    const img = this.nodes.get(w.node) ?? this.digs.get(w.node);
    // the axe and the pick are heard by the animals near them; a trowel and a hand are not
    if ((w.kind === 'fell' || w.kind === 'mine') && this.session) this.wild?.blow([inst.x, inst.y], this.session.tick);
    // one sound per blow (SOUND.md section 1.3)
    if (w.kind === 'fell') {
      sound.sfx('axe', { heard });
      this.burst('fx-chip', x, y, 6);
      const height = img?.displayHeight ?? (own && app.painted ? (app.painted.treeHeight(...own.tile) ?? 0) * app.painted.treeSize(...own.tile) : undefined);
      if (progress > 0.4 && height !== undefined) this.burst('fx-leaf', x, y - height * 0.6, 2 + Math.round(progress * 4), y + T * 0.45);
    } else if (w.kind === 'mine') {
      sound.sfx('pick', { heard });
      this.burst('fx-dust', x, y, 5);
      this.burst('fx-spark', x, y - 4, 3);
      this.burst('fx-grit', x, y - 2, 2 + Math.round(progress * 4));
    } else if (w.kind === 'pick') {
      sound.sfx('gather', { heard });
      this.burst('fx-leaf', x, y - 2, 4);
    } else {
      sound.sfx('shovel', { heard });
      this.burst('fx-dirt', x, y, 6);
    }
    // the shake grows with the work: one pixel at first, two near the end
    const shake = w.kind === 'dig' ? 0 : progress > 0.6 ? 2 : 1;
    const lean = w.kind === 'fell' && (w.facing === 'left' || w.facing === 'right') ? (w.facing === 'left' ? -1 : 1) * progress * 3 : 0;
    if (own && !img) {
      const painted = app.painted;
      const pose = this.treePose;
      if (!painted?.poseTree(...own.tile, 0, pose.angle)) return;
      const lay = (): void => { painted.poseTree(...own.tile, pose.dx, pose.angle); };
      this.tweens.killTweensOf(pose);
      pose.dx = 0;
      this.tweens.add({ targets: pose, dx: shake, angle: lean, duration: 50, yoyo: true, repeat: 1, onUpdate: lay, onComplete: () => {
        pose.dx = 0;
        pose.angle = lean;
        lay();
      } });
      return;
    }
    if (!img) return;
    this.tweens.killTweensOf(img);
    const x0 = x;
    img.x = x0;
    this.tweens.add({ targets: img, x: x0 + shake, scaleY: img.scaleY * (w.kind === 'dig' ? 0.92 : 1), angle: lean, duration: 50, yoyo: true, repeat: 1, onComplete: () => img.setX(x0).setAngle(lean) });
  }

  /** The last blow splits the stone: a sharp crack, chips and dust thrown wide, and a small jolt as a tree's fall has. */
  private breakStone(inst: { x: number; y: number }): void {
    const x = (inst.x + 0.5) * T;
    const y = (inst.y + 0.6) * T;
    sound.sfx('stone-split', { heard: this.heardAt(x, y, 'self') });
    this.crash([inst.x, inst.y], true);
    this.burst('fx-grit', x, y - 2, 10);
    this.burst('fx-dust', x, y, 10);
    this.burst('fx-spark', x, y - 4, 4);
    this.shakeCamera(90, 0.002);
  }

  /** What the work brings down, the trunk as it lands or the rock as it splits, is as loud as a thrown stone: the animals near it run and the birds go up (#2009). */
  private crash(tile: readonly [number, number], treeOrRock: boolean): void {
    if (this.session) this.wild?.noise(tile, this.session.tick);
    if (!treeOrRock) return;
    for (const a of this.alive) {
      if (a.walking || !a.img.visible || this.talkingTo === a.mind.id) continue;
      noticeFall(a.mind, this.time.now, tile[0] + 0.5 - a.x / T, tile[1] + 1 - a.y / T);
    }
  }

  /** Whether what is felled stood as a tree: its kind grows up from a sapling; a lying log does not. */
  private isTree(id: string): boolean {
    return resourceOf(this.b, id)?.growth !== undefined;
  }

  /** Leaves off the tree's own picture and broken branches beside them, thrown when the crown lands and moved on the fall clock. */
  private scatterBoughs(ghosts: Phaser.GameObjects.Sprite[], id: string, sign: number, debris: Phaser.GameObjects.Sprite[]): ((ms: number) => void) | undefined {
    const alphas = (this.frameAlpha ??= new FrameAlpha((k) => this.normals?.alphaOf(k), this.coverCounts));
    const sources = ghosts.flatMap((part) => {
      const f = part.frame;
      const shape = alphas.of(f);
      const rows = part.getData('rows') as number | undefined;
      return shape ? [{
        part,
        shape: {
          ...shape,
          x0: f.x - part.displayOriginX,
          y0: f.y - part.displayOriginY,
          h: Math.min(shape.h, (rows ?? f.height) - f.y),
        },
      }] : [];
    });
    const windows = breakWindows(sources.map((s) => s.shape));
    if (!sources.length) return;
    const seeds = fallPieces(id);
    const tree = ghosts[0]!;
    const reach = Math.max(...sources.map(({ part, shape }) => -shape.y0 * part.scaleY));
    const crown = Math.min(reach * 0.58, Math.max(...sources.map(({ part, shape }) => shape.w * part.scaleX)));
    const hitAngle = fallPose(FALL_HIT).lean;
    const throwPiece = (piece: Phaser.GameObjects.Sprite, shade: Phaser.GameObjects.Sprite, seed: (typeof seeds)[number], fromX: number, turn: number): ((ms: number) => void) => {
      piece.setDepth(tree.depth + 0.02).setTint(tree.tintTopLeft).setLighting(tree.lighting);
      shade.setTint(0).setDepth(tree.depth - 0.004);
      for (const sprite of [shade, piece]) {
        this.noCast.add(sprite);
        sprite.once(Phaser.GameObjects.Events.DESTROY, () => this.noCast.delete(sprite));
      }
      debris.push(shade, piece);
      const ground = tree.y + crown * seed.row;
      return (ms) => {
        const pose = fallPiecePose(seed, ms);
        const angle = sign * (hitAngle + pose.angle * turn);
        const dx = fromX + sign * pose.x * crown;
        const rad = Phaser.Math.DegToRad(angle);
        // the turned picture's lowest edge meets its ground row
        const bottom = (Math.abs(piece.displayWidth * Math.sin(rad)) + Math.abs(piece.displayHeight * Math.cos(rad))) / 2;
        piece.setAngle(angle).setPosition(dx, ground - bottom - pose.lift * crown);
        shade.setAngle(angle).setPosition(dx, ground - bottom + 1).setAlpha(0.4 - pose.lift * 0.8);
      };
    };
    const updates = windows.flatMap(({ part, x, y, width, height }, i) => {
      const source = sources[part]!.part;
      const texture = source.texture;
      const f = source.frame;
      const name = Phaser.Utils.String.UUID();
      if (!texture.add(name, f.sourceIndex, f.cutX + x, f.cutY + y, width, height)) return [];
      const cut = (): Phaser.GameObjects.Sprite => this.add.sprite(0, 0, texture.key, name).setScale(source.scaleX, source.scaleY).setFlipX(source.flipX);
      const shade = cut();
      const piece = cut();
      piece.once(Phaser.GameObjects.Events.DESTROY, () => texture.remove(name));
      return [throwPiece(piece, shade, seeds[i]!, tree.x - sign * (sources[part]!.shape.y0 + y + height / 2) * source.scaleY, 1)];
    });
    // the boughs themselves: the branch the game already draws as a find, broken off where the crown opens
    const branch = this.textures.get(FALL_BRANCH);
    for (const [k, seed] of seeds.slice(FALL_LEAVES).entries()) {
      // one end or the other of the drawn branch: snapped in the middle, never the whole stick
      const [x, y, w, h] = FALL_BRANCH_ENDS[k % FALL_BRANCH_ENDS.length]!;
      const name = `fall-${k % FALL_BRANCH_ENDS.length}`;
      if (!branch.has(name)) branch.add(name, 0, x, y, w, h);
      const end = (): Phaser.GameObjects.Sprite => kitSprite(this, 0, 0, FALL_BRANCH, name).setOrigin(0.5);
      updates.push(throwPiece(end(), end(), seed, tree.x + sign * reach * (0.45 + 0.2 * k), 0.5));
    }
    return (ms) => updates.forEach((lay) => lay(ms));
  }

  /** The tree goes over, away from the one who cut it, and lies there a moment before it fades. */
  private fall(ghosts: Phaser.GameObjects.Sprite[], facing: Dir, id: string, size: number): void {
    const ghost = ghosts[0]!;
    const inst = placedAt(this.b, id)!;
    const foot = this.paintedNodes?.get(id)?.foot ?? this.kitOakFeet?.get(id);
    const x = foot?.[0] ?? (inst.x + 0.5) * T;
    const y = foot?.[1] ?? (inst.y + 0.9) * T;
    // a tree that stood creaks, breaks and comes down with its boughs; a lying log only cracks and drops
    const tree = this.isTree(id);
    // cut from above or below it goes over to the side the cutter does not stand on, so it lies whole on the ground
    const dir: Dir = tree && (facing === 'up' || facing === 'down') ? (this.player.x > x ? 'left' : 'right') : facing;
    const heard = this.heardAt(x, y, 'self', 'fall');
    if (tree) sound.sfx('treebreak', { heard, gain: size });
    else sound.sfx('branch', { heard });
    const high = ghost.displayHeight * ghost.originY;
    const shades: Phaser.GameObjects.Sprite[] = [];
    const debris: Phaser.GameObjects.Sprite[] = [];
    const land = (): void => {
      const landed = this.heardAt(x, y, 'self', 'fall');
      if (tree) sound.sfx('treehit', { heard: landed, gain: size });
      else sound.sfx('log-drop', { heard: landed });
      this.crash([inst.x, inst.y], tree);
      const side = dir === 'left' ? -1 : dir === 'right' ? 1 : 0;
      const leaves = (n: number): number => Math.max(1, Math.round(n * size));
      this.burst('fx-leaf', x + side * 14 * size, y - 4 * size, leaves(10));
      // the crown breaks where it lands: leaves on both sides of it, dust along it
      if (tree && side) for (const [out, off, n] of [[0.45, -0.18, 8], [0.7, 0.2, 10], [0.9, 0, 6]] as const) {
        this.burst('fx-leaf', x + side * out * high, y + off * high, leaves(n));
        this.burst('fx-dust', x + side * out * high, y + off * high * 0.6, leaves(3));
      }
      this.burst('fx-dust', x, y, leaves(6));
      this.shakeCamera(140, 0.003 * size);
      const all = [...ghosts, ...shades, ...debris];
      this.tweens.add({ targets: all, alpha: 0, delay: tree ? FALL_REST - FALL_HIT + FALL_LIES : 400, duration: tree ? FALL_FADE : 350, onComplete: () => all.forEach((part) => part.destroy()) });
    };
    if (tree && (dir === 'left' || dir === 'right')) {
      const sign = dir === 'left' ? -1 : 1;
      const from = ghosts.map((part) => [part.scaleX, part.scaleY] as const);
      for (const part of ghosts) {
        const shade = this.add.sprite(part.x, part.y, part.texture.key, part.frame.name).setOrigin(part.originX, part.originY).setFlipX(part.flipX).setTint(0).setAlpha(0).setDepth(ghost.depth - 0.005);
        const rows = part.getData('rows') as number | undefined;
        if (rows !== undefined) shade.setCrop(0, 0, part.frame.width, rows);
        this.noCast.add(shade);
        shade.once(Phaser.GameObjects.Events.DESTROY, () => this.noCast.delete(shade));
        shades.push(shade);
      }
      let down = false;
      let scatter: ((ms: number) => void) | undefined;
      const end = RICH.motion ? FALL_HIT + FALL_PIECE_MS : FALL_REST;
      this.tweens.addCounter({
        from: 0,
        to: end,
        duration: end,
        onUpdate: (tween) => {
          const ms = tween.getValue() ?? end;
          const pose = fallPose(ms);
          ghosts.forEach((part, i) => {
            const [sx, sy] = from[i]!;
            part.setAngle(sign * pose.lean).setScale(sx * pose.wide, sy * pose.tall);
            shades[i]!.setAngle(sign * pose.lean).setScale(part.scaleX, part.scaleY).setPosition(part.x, part.y + 1 + pose.over * 10).setAlpha(pose.shade);
          });
          if (!down && ms >= FALL_HIT) {
            down = true;
            scatter = this.scatterBoughs(ghosts, id, sign, debris);
            scatter?.(RICH.motion ? ms : FALL_HIT + FALL_PIECE_MS);
            if (!RICH.motion) scatter = undefined;
            land();
          } else {
            scatter?.(ms);
          }
        },
      });
    } else if (dir === 'left' || dir === 'right') {
      const sign = dir === 'left' ? -1 : 1;
      this.tweens.add({
        targets: ghosts,
        angle: sign * 88,
        duration: 520,
        ease: 'Quad.easeIn',
        onComplete: () => {
          land();
          this.tweens.add({ targets: ghosts, angle: sign * 83, duration: 70, yoyo: true });
        },
      });
    } else {
      // away from the player or toward them, a tree cannot lie on the screen: it shortens into the ground
      this.tweens.add({
        targets: ghosts,
        scaleY: (_part: unknown, _key: string, value: number) => value * 0.18,
        y: dir === 'down' ? ghost.y + 5 : ghost.y,
        duration: 520,
        ease: 'Quad.easeIn',
        onComplete: land,
      });
    }
  }

  /** A soft light on the thing just made: it rises, holds and fades within `SUCCESS_LIGHT_MS`, then is gone (the layer's `light`). `foot` is the thing's lowest edge. */
  private successLight(x: number, y: number, foot: number): void {
    const soft = app.painted ? madeLight(this) : undefined;
    if (soft) this.effects.light(x, y, MADE_LIGHT_SPAN / this.textures.get(soft).getSourceImage().width, soft)?.setDepth(this.overBodies(foot));
    else this.effects.light(x, y, 2);
  }

  /** A little lift of every new item over the player's head, and a cloud when something is built. */
  private celebrate(events: GameEvent[]): void {
    if (!this.falling) this.faceFrame();
    const laid = events.find((e) => e.e === 'pack');
    let i = 0;
    for (const e of events) {
      // the jolt and the flash belong to danger (joltOf); a success moves no camera and flashes nothing
      const jolt = joltOf(e, RICH.motion);
      // a landing that hurts shows its flash and shake when the feet come down, not at the takeoff
      const landsIn = e.e === 'hurt' && e.by === 'fall' ? this.hopLeft() : 0;
      const shock = () => {
        if (jolt?.flash) this.edgeTint(jolt.flash.ms, jolt.flash.rgb);
        if (jolt?.shake) this.shakeCamera(jolt.shake.ms, jolt.shake.intensity);
      };
      if (landsIn > 0) this.time.delayedCall(landsIn, shock);
      else shock();
      if (e.e === 'fall') this.fallDown(e.from, e.at, laid?.pack);
      if (e.e === 'restore' || e.e === 'build') {
        const slot = e.e === 'restore' ? findSlot(this.b.map, this.b.restores[e.restore]?.place.slot ?? '') : undefined;
        const camp = e.e === 'build' ? campTile(this.b, this.b.camps[e.camp]?.slot ?? 'fire') : undefined;
        const cx = slot ? (slot.x + slot.w / 2) * T : camp ? camp[0] * T + T / 2 : this.player.x;
        const cy = slot ? (slot.y + slot.h / 2) * T : camp ? camp[1] * T + T / 2 : this.player.y;
        this.burst('fx-dust', cx, cy, 18);
        this.burst('fx-spark', cx, cy - 6, 12);
        this.successLight(cx, cy, slot ? (slot.y + slot.h) * T : camp ? (camp[1] + 1) * T : cy);
      }
      // the far bell, once: after the first mend a save has ever had, never before it and never on a reload
      if (e.e === 'restore' && this.session && farBellDue(this.session.state.player.restored, e.restore)) {
        this.time.delayedCall(FAR_BELL.delayMs, () => sound.sfx('bell', { lowpass: FAR_BELL.lowpass, detune: FAR_BELL.detune, heard: { owner: 'world', tiles: FAR_BELL.tiles } }));
      }
      if (e.e === 'fire') {
        // the fire the player just kindled has no sprite until the next refresh: build it now, so its sparks land on it
        if (e.id === OWN_FIRE && this.session) this.ensureOwnFire(this.session);
        const f = this.fires.get(e.id);
        const s = this.session;
        if (this.fireAnswers && f && s) {
          const burn = fireOf(s.state, e.id);
          // Lighting starts with exactly one log. A feed extends wood that was still burning at acceptance.
          if (burn?.until === e.until) f.fedAt = burn.lit < e.until - logMsOf(this.b, s.state, e.id) ? s.tick : -Infinity;
        }
        if (f && s && e.id === 'core/town-fire') this.townspeople.fireFed(f.spr.x, f.spr.y, s);
        // lit after its night was lost: no sparks of cheer
        if (f && !f.wild && !(s && feedTooLate(this.b, s.state, e.id, s.state.tick))) this.burst('fx-spark', f.spr.x, f.spr.y - 8, 10, f.spr.y + 0.5);
      }
      if (e.e !== 'gain') continue;
      const ref = this.b.items[e.item]?.sprite;
      if (!ref || !this.b.sprites[ref]) continue;
      // at the size it lies and is carried at: a felled log rose larger than the one who cut it
      const img = layOnGround(kitImage(this, this.player.x, this.player.y, app.painted?.skinOf(ref, this.player.x, this.player.y) ?? ref)).setDepth(DEPTH.fx);
      if (i === 0) this.gainHead = this.headNow();
      this.gains.add(img, this.drawnExtent(img), this.time.now, i, this.gainHead.tall);
      i++;
    }
  }

  /** How high her head stands, world units, on the sheet of her race that stands facing the viewer: a swing's raised tool is no part of her height. */
  private headNow(): { over: number; tall: number } {
    const { key: k } = this.playerFrame('down');
    const tex = this.textures.get(k);
    const tall = standingTall(k, tex);
    // a sheet that names no ground point (the pixel ground) stands on the bottom of its frame
    if (!tall) return { over: this.player.displayHeight, tall: this.player.displayHeight };
    return { over: tall - feetBelowSheet(k, tex), tall };
  }

  /** The drawn part of a picture, world units: how wide it is, and how far its lowest row lies under the picture's middle. */
  private drawnExtent(img: Phaser.GameObjects.Image): { width: number; below: number } {
    const f = img.frame;
    let box = this.gainBoxes.get(f);
    if (!box) {
      const rgba = frameRgba(f.source.image as CanvasImageSource, f);
      box = rgba ? opaqueBoxOf(alphaOfRgba(rgba, f.cutWidth * f.cutHeight), f.cutWidth, 0, 0, f.cutWidth, f.cutHeight) : [0, 0, f.cutWidth, f.cutHeight];
      this.gainBoxes.set(f, box);
    }
    return { width: (box[2] - box[0]) * img.scaleX, below: (box[3] - f.cutHeight / 2) * img.scaleY };
  }

  /** After she has moved; a hop lifts her drawn figure by the sprite's origin (standOnFeet), so the crown takes it here. */
  private stepGains(): void {
    const { over, tall } = this.gainHead;
    this.gains.step(this.time.now, this.player.x, this.player.y - over - this.lift * (T / ART_PX), tall, RICH.motion);
  }

  // ------------------------------------------------------------ interaction

  private updatePrompt(s: GameSession): void {
    const t = this.canControl(s) ? this.target(s) : undefined;
    const label = t?.label ?? '';
    if (!t?.placingLog && this.firePromptPlacing) this.clearLogPrint();
    this.firePromptPlacing = t?.placingLog === true;
    const turnLog = t?.turnLog !== undefined;
    if (label !== this.prompt || turnLog !== this.firePromptTurn) {
      this.prompt = label;
      this.firePromptTurn = turnLog;
      app.ui.setPrompt(label, turnLog);
      if (t && this.doors.has(key(...t.tile))) sound.near('latch');
    }
    this.drawRings(s, t);
  }

  /** The marks on the ground (target-ring.ts), drawn only while a fight runs: under the figure, under the wolf that hunts the figure, and under what A would act on. */
  private drawRings(s: GameSession, t: Target | undefined): void {
    if (!this.player.visible || this.falling || this.entering) {
      this.rings.hide();
      return;
    }
    const at: RingAt[] = [{ x: this.player.x, y: this.player.y, wide: RING.wide }];
    const hunter = s.state.player.chase?.hazard;
    const wolf = hunter === undefined ? undefined : this.hazards.find((h) => h.rule?.id === hunter && h.spr.visible);
    if (wolf) at.push({ x: wolf.spr.x, y: wolf.spr.y - 1 - (wolf.art?.sunk ?? 0), wide: RING.creature });
    // what lies on the figure's own tile is inside the figure's ring already
    if (t && t.mark !== false && (t.ground || t.tile[0] !== s.pos[0] || t.tile[1] !== s.pos[1])) {
      at.push({ x: t.ground?.x ?? t.tile[0] * T + T / 2, y: t.ground?.y ?? (t.tile[1] + 1) * T - 1, wide: RING.wide });
    }
    this.rings.show(at, this.time.now, RICH.motion, liftAt(this.night));
  }

  /** Milliseconds until the hop in the air lands: the whole hop while a jump is asked and not answered, 0 on the ground. */
  private hopLeft(): number {
    if (this.hop) return Math.max(0, this.hop.ms - this.hop.gone);
    return this.hopAsked ? this.b.params.jump.air_ms : 0;
  }

  /** What a place to land on is judged by: the walk's own rule of a step, the drawn foot lines and the round feet. */
  private landingGround(s: GameSession): Pick<FlightGround, 'air' | 'walk' | 'shut' | 'discs'> {
    const discs = this.kitFeet?.(s, app.painted?.trunkDiscs) ?? [];
    return {
      air: (x, y) => this.walkGround(x, y, s.state.player) || isGap(this.b, x, y) || (this.bodyGround?.beside(x, y) !== undefined && !denShut(this.b, this.bodyGround, x, y, s.tick, this.body)),
      walk: this.bodyWalk(s),
      shut: (x, y) => (app.painted?.inBlock(x, y) ?? false) || this.bodyGround?.lands(x, y, discs) === false,
      discs,
    };
  }

  /**
   * The flight of a jump pressed on the move (flight.ts): the way and the speed of her last walked frame. Where that way has nothing to land on (a stream
   * met on the slant) the way she faces is tried at the same speed.
   */
  private flight(s: GameSession): Flight | undefined {
    const speed = Math.hypot(this.paceX, this.paceY);
    const air = this.b.params.jump.air_ms;
    // the first frames of a step, or a slide along a face: too slow to carry her anywhere
    if (speed * air < ART_PX / 4) return undefined;
    const p = s.state.player;
    const under = (x: number, y: number) => this.walkGround(x, y, p);
    const ground: FlightGround = {
      ...this.landingGround(s),
      tile: [s.pos[0], s.pos[1]],
      rule: flightRule(this.b, under),
      land: (x, y) => canEnter(this.b, this.walkable, this.nodeAt, s, x, y, [x, y], this.kitFeet !== undefined),
    };
    const from = [this.body.x, this.body.y] as const;
    const way = [this.paceX / speed, this.paceY / speed] as const;
    const facing = DIRS[s.facing];
    // how far a jump goes belongs to the land, not to the pace (GAME_RULES G68, G71): out of the slow walk it goes as far as out of the normal one
    const reach = speed * air * (this.paceSlow ? gaitStepMs(this.b, s.state, 'slow_walk') / gaitStepMs(this.b, s.state, 'walk') : 1);
    const flight = planFlight(ground, from, way, speed, air, reach);
    return flight || way[0] * facing[0] + way[1] * facing[1] > 0.999 ? flight : planFlight(ground, from, facing, speed, air, reach);
  }

  /**
   * The jump key and the phone's jump button (DECISIONS 2026-11-22, the jump and the fall): from standing one hop ahead of her body the way the
   * player faces, or two across a gap of water (`jumpTarget`, `hopLanding`); from a walk or a run a flight at her own speed (`flight`). The kernel answers by its own
   * rule (breath, a face too high) and the refusal is told in its words. The hop's look is a code STAND-IN (`hop`).
   */
  jump(pace?: readonly [number, number]): void {
    const s = this.session;
    if (!s || this.room || this.falling || this.hop || this.hopAsked || !this.canControl(s)) return;
    if (pace) [this.paceX, this.paceY] = pace;
    const runs = pace !== undefined || this.body.moving;
    const flight = runs ? this.flight(s) : undefined;
    // with no flight in it, the hop of a standing jump, from where her body is
    const start = [this.body.x, this.body.y] as const;
    const speed = Math.hypot(this.paceX, this.paceY);
    const to = flight?.tile ?? jumpTarget(this.b, this.walkable, this.nodeAt, s, this.kitFeet !== undefined);
    // from standing she comes down straight ahead of her body, where that is free ground
    const node = to && this.nodeAt.get(key(to[0], to[1]));
    const place = flight?.to ?? (to && hopLanding(this.landingGround(s), start, DIRS[s.facing], to, node !== undefined && this.paintedNodes?.has(node)));
    if (!to || !place) {
      app.ui.toast('There is nothing to land on there.', 'info');
      return;
    }
    const from: [number, number] = [s.pos[0], s.pos[1]];
    this.hopAsked = true;
    void Promise.resolve(s.act({ t: 'jump', at: to })).then((r) => {
      this.hopAsked = false;
      if (!r.ok) {
        app.ui.toast(r.error, 'info');
        return;
      }
      const lands = r.events.find((e) => e.e === 'jump');
      if (lands?.e !== 'jump') {
        // the flame she stood in took the last of her health first: no hop will land, so the fall that waited for one begins here
        const fell = this.fellAfterHop;
        this.fellAfterHop = null;
        if (fell) this.fallDown(fell.from, fell.to, fell.pack);
        return;
      }
      sound.sfx('step');
      // the figure's own jump clip, stretched over the time in the air; without one it holds its standing frame. A longer way over a gap rises a little higher
      const air = this.b.params.jump.air_ms;
      const off = flight?.from ?? start;
      const down = place;
      // a hop off a run keeps her speed too: a short way takes less time
      const ms = flight?.ms ?? (runs ? Math.min(air, Math.hypot(down[0] - off[0], down[1] - off[1]) / speed) : air);
      // she is in the air now: a body that still counts as walking would have its walk drawn in place of the jump's clip (`drawClip`)
      this.body.moving = false;
      // the clip is drawn on the race's own figure with empty hands: with a large stone over the head, or in another look, she keeps her own standing frame
      if (this.holdsLarge() || !this.figureIsClipFigure(s)) {
        this.figure.stop();
        this.faceFrame();
      } else if (!this.playClip('jump', ms, true)) this.faceFrame();
      this.hopBusy = s.state.player.busyUntil;
      this.hopSpeed = runs ? speed : 0;
      this.hop = { from: off, to: down, tile: [to[0], to[1]], gone: 0, ms, own: flight?.own, peak: ((lands.across ? 26 : 18) * ms) / air, harm: lands.harm, runs };
      // the feet leave the ground: a little of it kicked back where they stood
      this.playMoment({ id: 'jump-off', at: { on: 'tile', tile: from, off: offMiddle(off, from) } });
    });
  }

  // ------------------------------------------------------------ loose stones (DECISIONS 2026-11-22, #831)

  /** Whether both hands hold a large stone over the head and the lift is over (the kernel's `carry`; a lift's own time is the pickup clip's). */
  private holdsLarge(): boolean {
    return this.session?.state.player.stones?.carry === ARMS_STONE_KIND && !this.falling && !this.lifting;
  }

  /**
   * The figure holding a large stone over its head: the kit's carry clip (DECISIONS 2026-11-23, the stones' art) for the race and the
   * way it faces. Its frames are the walk's poses in order and, last, the standing pose, laid by the distance walked at the walk's own
   * stride, so the feet keep the ground. True when it drew the figure; a race with no carry clip (or one whose sheet is not in yet)
   * keeps the plain figure.
   */
  private carryFigure(moving: boolean): boolean {
    const s = this.session;
    if (!s || !this.holdsLarge()) return false;
    const found = clipFor(this.b.sprites as ClipSprites, 'carry', s.state.player.race, s.facing);
    if (found) this.pressSheet('carry', found.key, true);
    if (!found || !this.textures.exists(found.key)) return false;
    const poses = found.frames - 1;
    let frame = poses;
    const walk = this.b.sprites[this.playerFrame(s.facing, 'walk', this.lookOf(s)).key]?.stride;
    const cycle = this.b.sprites[this.playerFrame(s.facing, 'walk', this.lookOf(s)).key]?.frames;
    if (moving && walk && cycle && poses > 0) {
      // one stride of the walk is one cycle of the carry, however many poses each has
      const round = (walk.travel_mpx * (cycle - 1)) / 1000;
      frame = poseFrame(this.body.walked, round / poses, found.frames, this.paceMs);
      this.strides(round, poseAhead(round / poses, this.paceMs));
    }
    this.showPlayer(found.key, frame, found.flip);
    return true;
  }

  /** The stone in the figure's hand from the press of B to the release: the clip that holds it and when that began (the scene clock). It is drawn at its world size all the way (#874). */
  private grip?: { found: Found; start: number };

  /** A throw being charged (DECISIONS 2026-11-22): when the press began (the scene clock), the aim tile, the stone's size, and which hand holds it. */
  private charge?: { start: number; aim: KernelTile; kind: string; source: 'key' | 'mouse'; assist?: number };
  /** The aim line on the ground, drawn while a throw is charged. */
  private aimLineGfx?: Phaser.GameObjects.Graphics;

  /** The world point of the clip's drawn hand `elapsed` ms into the clip, or nothing when the clip names no hand or the figure is not drawn in it. */
  private handNow(found: Found, elapsed: number): { x: number; y: number } | undefined {
    const point = handAt(found, elapsed);
    const img = this.player;
    if (!point || img.texture.key !== found.key) return undefined;
    return handWorld(
      { x: img.x, y: img.y, originX: img.originX, originY: img.originY, scaleX: img.scaleX, scaleY: img.scaleY, w: img.frame.realWidth, h: img.frame.realHeight, flip: img.flipX },
      point,
    );
  }

  /** The stone in the hand follows the hand of the frame the figure shows (called after the figure is drawn for the frame). */
  private gripFrame(now: number): void {
    const g = this.grip;
    if (!g || !this.stones?.gripped) return;
    const at = this.handNow(g.found, now - g.start);
    if (at) this.stones.moveInHand(at.x, at.y, this.player.y, handHiddenAt(g.found, now - g.start), this.player.depth);
  }

  /** Stones waiting for the release frame of the throw clip, to leave the hand at `at` (the scene clock, ms). */
  private releases: { at: number; run: () => void }[] = [];

  /** Lets go the stones whose release frame has come. */
  private releaseStones(now: number): void {
    if (this.releases.length === 0) return;
    const due = this.releases.filter((r) => r.at <= now);
    this.releases = this.releases.filter((r) => r.at > now);
    for (const r of due) r.run();
  }

  /** Whether a lift is under way: the kernel's busy time after a `lift` of a large stone. */
  private lifting = false;

  /**
   * A on a tile where stones lie (or the spot's own stone): lift one, a small one into the bag, a large one over the head.
   * The kernel answers by its own rules (strength, load, hands) and the refusal is told in its words.
   */
  liftStone(kind: string): void {
    const s = this.session;
    if (!s || this.room || this.falling || this.hop || this.hopAsked || !this.canControl(s)) return;
    this.lifting = kind === ARMS_STONE_KIND;
    void Promise.resolve(s.act({ t: 'lift', kind, at: s.pos })).then((r) => {
      if (!r.ok) {
        this.lifting = false;
        app.ui.toast(r.error, 'bad');
        return;
      }
      sound.sfx('pickup');
      sound.near('stone-wood', 'stone-stone', 'stone-ground');
      // the loose stone leaves the ground on this frame, not on the 250 ms timer (else two stones show: the lying one and the lift clip's own)
      this.redrawStones();
      // the figure plays the lift clip across the lift's own time (the kernel's `lift_ms`, the one number); the carry clip takes over once it is out
      if (kind === ARMS_STONE_KIND) this.playClip('lift', this.b.params.stones.lift_ms, true);
      else this.playClip('pickup', this.b.params.stones.lift_ms);
      this.time.delayedCall(this.b.params.stones.lift_ms, () => {
        this.lifting = false;
        if (!this.body.moving) this.faceFrame();
      });
    });
  }

  /** A while both hands hold the stone: set it down on the tile underfoot, on the pile there if there is one. */
  setDownStone(): void {
    const s = this.session;
    if (!s || this.room || this.falling || !this.canControl(s)) return;
    void Promise.resolve(s.act({ t: 'setdown', at: s.pos })).then((r) => {
      if (!r.ok) app.ui.toast(r.error, 'bad');
      else {
        sound.sfx('step');
        // the stone lies on its tile on this frame, as the hands let go (not up to 250 ms later)
        this.redrawStones();
        // and the figure drops the carry pose on this frame, else it holds a stone overhead beside the one on the ground until the idle takes over
        if (!this.body.moving) this.faceFrame();
      }
    });
  }

  /** Draws the loose stones as the state has them now: every accepted act on a stone calls it, so the layer never waits for the timer. */
  private redrawStones(): void {
    const s = this.session;
    if (s) this.stoneLayer().refresh(s.state, s.tick);
  }

  /**
   * B held (X, Backspace or the phone's B button, DECISIONS 2026-11-22): the charged throw begins. A large stone over the head
   * goes first, else a small one from the bag; the aim line grows with the power while the press is held. The aim starts the
   * way the figure faces; a drag (phone) or the mouse (desktop) moves it. With no stone in hand it says so.
   */
  throwPress(): void {
    const s = this.session;
    if (!s || this.room || this.falling || this.hop || this.hopAsked || !this.canControl(s)) return;
    const kind = throwKind(this.b, s.state);
    if (kind === undefined) {
      app.ui.toast(heldTorch(this.b, s.state) ? 'Light the torch before you throw it.' : 'You have no stone to throw.', 'info');
      return;
    }
    // a hare a stone could take in the half the figure faces: the line points at it, and the player's part is the charge (#923)
    const game = assistAim(this.b, s.state, s.tick, kind, this.gameStanding(), throwDir(this.lookOf(s)));
    const aim = game?.aim ?? throwAim(this.b, s, this.lookOf(s));
    if (!aim) return;
    this.charge = { start: this.time.now, aim, kind, source: 'key', ...(game ? { assist: game.spot } : {}) };
  }

  /** The animals the world shows, by spot and the tile each stands on now: what a thrown stone may strike. A bird on a roof is out of its reach. */
  private gameStanding(): { spot: number; tile: KernelTile }[] {
    return (this.wild?.shown() ?? []).filter(({ roof }) => !roof).map(({ spot, tile }) => ({ spot, tile }));
  }

  /** The mouse button held (desktop): the same charge, aimed at the pointer's tile. */
  private throwMousePress(tile: KernelTile): void {
    const s = this.session;
    if (!s || this.room || this.falling || this.hop || this.hopAsked || !this.canControl(s)) return;
    if (tile[0] === s.pos[0] && tile[1] === s.pos[1]) return;
    const kind = throwKind(this.b, s.state);
    if (kind === undefined) return;
    this.charge = { start: this.time.now, aim: [tile[0], tile[1]], kind, source: 'mouse' };
  }

  /** A drag while the press is held (the phone's button or the mouse) moves the aim. */
  private throwAimTo(tile: KernelTile): void {
    if (!this.charge) return;
    const s = this.session;
    if (!s || (tile[0] === s.pos[0] && tile[1] === s.pos[1])) return;
    this.charge.aim = [tile[0], tile[1]];
    this.charge.assist = undefined;
  }

  /** The map tile under a pointer, or undefined off the map. */
  private pointerTile(pointer: Phaser.Input.Pointer): KernelTile | undefined {
    const x = Math.floor(pointer.worldX / T);
    const y = Math.floor(pointer.worldY / T);
    if (x < 0 || y < 0 || x >= this.b.map.width || y >= this.b.map.height) return undefined;
    return [x, y];
  }

  private packTap(x: number, y: number): Extract<Action, { t: 'takepackitem' }> | undefined {
    const s = this.session;
    if (!s || this.falling || this.hop || this.hopAsked || !this.canControl(s) || carriedKind(this.b, s.state) !== undefined) return;
    const world = this.cameras.main.getWorldPoint(x, y);
    return this.packs?.tap(world.x / T, world.y / T, s.tick, s.pos);
  }

  /** The phone's B button dragged by `dx, dy` pixels: aim the charged throw the way the thumb moved (eight ways). */
  throwDrag(dx: number, dy: number): void {
    if (Math.hypot(dx, dy) < 16) return;
    const eighth = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
    const way = [Math.round(Math.cos(eighth)) * THROW_AIM_TILES, Math.round(Math.sin(eighth)) * THROW_AIM_TILES] as const;
    this.kept.aim('b', way);
    this.throwDragTo(way);
  }

  /** Aims the charge under way `way` tiles from her, where that is on the map. */
  private throwDragTo(way: readonly [number, number]): void {
    const s = this.session;
    if (!s || !this.charge) return;
    const aim: KernelTile = [s.pos[0] + way[0], s.pos[1] + way[1]];
    if (aim[0] < 0 || aim[1] < 0 || aim[0] >= this.b.map.width || aim[1] >= this.b.map.height) return;
    this.throwAimTo(aim);
  }

  /** B released: the throw leaves at the power reached. */
  throwRelease(): void {
    this.kept.release('b', this.time.now);
    this.releaseCharge('key');
  }

  /** Esc while a throw is aimed, or waits for her hands: no stone leaves. True when there was a throw to take back. */
  throwCancel(): boolean {
    const waited = this.kept.dropThrow();
    if (!this.charge) return waited;
    this.charge = undefined;
    this.aimLineGfx?.setVisible(false);
    return true;
  }

  /** The charge `source` ended: the throw leaves at the power reached (full when the hold limit sent it). */
  private releaseCharge(source: 'key' | 'mouse'): void {
    if (!this.charge || this.charge.source !== source) return;
    const c = this.charge;
    this.charge = undefined;
    this.aimLineGfx?.setVisible(false);
    this.throwNow(c.aim, c.kind, chargeAt(this.b, Math.floor(this.time.now - c.start)).power, c.assist);
  }

  /** A throw held on the mouse and let go over the page's own windows, or off the page, leaves as one let go on the canvas does. */
  private listenOutside(): void {
    this.input.on('pointerupoutside', (pointer: Phaser.Input.Pointer) => {
      if (!(pointer.event instanceof MouseEvent) || !pointer.leftButtonReleased()) return;
      this.kept.release('mouse', this.time.now);
      this.releaseCharge('mouse');
    });
  }

  /** One frame of a held throw: draw the aim line at the power reached, and let a charge held past full go on its own. */
  private chargeFrame(s: GameSession): void {
    const c = this.charge;
    if (!c) return;
    if (!this.canControl(s)) {
      this.charge = undefined;
      this.aimLineGfx?.setVisible(false);
      return;
    }
    const held = chargeAt(this.b, Math.floor(this.time.now - c.start));
    if (held.over) {
      this.releaseCharge(c.source);
      return;
    }
    const g = (this.aimLineGfx ??= this.add.graphics().setDepth(DEPTH.flat + 0.2));
    g.clear();
    const line = aimLine(this.b, s.state, c.kind, c.aim, held.power);
    if (line.length === 0) {
      g.setVisible(false);
      return;
    }
    g.setVisible(true);
    for (let i = 0; i < line.length; i++) {
      const [x, y] = line[i]!;
      const tremble = i === line.length - 1 ? trembleAt(this.time.now, held.full) : 0;
      const alpha = (held.full && i === line.length - 1 ? 0.55 : 0.32) * (app.painted ? 0.6 : 1);
      g.fillStyle(0xf5f4ef, alpha);
      // on the painted land the line is small flat marks lying on the ground, growing toward the landing; a square a tile wide stood on the night like a lit window
      if (app.painted) {
        const wide = i === line.length - 1 ? 5 : 2.4;
        g.fillEllipse(x * T + T / 2, y * T + T / 2 + tremble, wide, wide * 0.42);
      } else g.fillRect(x * T + 3, y * T + 3 + tremble, T - 6, T - 6);
    }
  }

  /**
   * The throw itself (DECISIONS 2026-11-22, #831): the kernel flies it by `throwFlight` for `power` (a thousandth part).
   * This plays the flight as an arc with bounces and a slide, the landing hidden until it lands.
   */
  private throwNow(aim: KernelTile, kind: string, power: number, aimedAt?: number): void {
    const s = this.session;
    if (!s) return;
    const until = kind === BURNING_BRANCH ? s.state.player.branchUntil : undefined;
    // the animal the flight at this power would strike, by the kernel's own flight and width; the action names it, the kernel decides (#923)
    const strike = preyOf(this.b, s.state, s.tick, kind, aim, power, this.gameStanding());
    const standsAt = strike?.stands ?? this.gameStanding().find((a) => a.spot === aimedAt)?.tile;
    void Promise.resolve(s.act({ t: 'throw', at: s.pos, aim, kind, power, ...(strike ?? {}) })).then((r) => {
      if (!r.ok) {
        app.ui.toast(r.error, 'bad');
        return;
      }
      const thrown = r.events.find((e) => e.e === 'stone_thrown');
      if (thrown?.e !== 'stone_thrown') return;
      const torch = isTorch(this.b, thrown.kind);
      const layer = this.stoneLayer();
      // the figure throws overhand (a small stone) or pushes with both hands (a large one); the stone leaves the hand at the clip's release
      sound.plopsNear();
      // a stone kept in hand since before the game was opened was never lifted in it
      sound.near('stone-wood', 'stone-stone', 'stone-ground');
      const size = thrown.kind === ARMS_STONE_KIND ? 'large' : 'small';
      const struck = r.events.some((e) => e.e === 'take_prey') ? strike?.stands : undefined;
      const entry = this.b.params.liftables[thrown.kind];
      const stop = thrown.at && !struck && entry
        ? stoneStop(thrown, aim, Math.floor(entry.throw_range * power / FULL_POWER), Math.floor(entry.roll * power / FULL_POWER))
        : undefined;
      const impact = stoneImpact(size, stop ? this.thrownSurface(s, stop, thrown.touch) : undefined);
      const verb = size === 'large' ? 'push' : 'throw';
      const played = this.playClip(verb, undefined);
      // the stone is in the hand from the first frame of the clip, and follows the drawn hand to the release (the clip's `hand` points)
      const found = played ? this.figure.current : undefined;
      // it leaves the hand at the clip's last hand point (the frame where the drawing opens the hand), else at the old fixed time
      const release = !played ? 0 : found?.hand ? (found.hand.length - 1) * found.frame_ms : THROW_RELEASE_MS[verb];
      const ms = flightMs(thrown.ms, verb, release);
      this.grip = found?.hand ? { found, start: this.time.now } : undefined;
      if (this.grip) layer.takeInHand(thrown.kind, 1, until);
      // the landing tile waits for the flight, which starts when the stone leaves the hand: held without an end until then
      const held = thrown.at ? layer.hold(key(thrown.at[0], thrown.at[1]), thrown.kind, this.time.now, release > 0 ? Infinity : thrown.ms) : undefined;
      const due = this.time.now + release;
      const fly = (): void => {
        // the clip's own record (a test reads it, e2e/stones.ts): the frame the clip is on at the instant the release was laid for, and how late the scene ran it
        this.figure.trace?.push({ e: 'release', key: found?.key, frame: found && release > 0 ? clipFrame(release, found.frames, found.frame_ms) : undefined, due, at: this.time.now });
        if (held) layer.holdUntil(held, this.time.now + ms);
        // it leaves the drawn hand where the clip has it at the release, at the height of the hand above the feet
        const g = this.grip;
        const at = g ? this.handNow(g.found, release) : undefined;
        const previous = torch && g && at ? this.handNow(g.found, release - g.found.frame_ms) : undefined;
        this.grip = undefined;
        layer.letGo();
        const picture = { ...thrown, ms, size, ...(until === undefined ? {} : { until }) } as const;
        const leaving = at ? {
          ...picture,
          hand: { x: at.x / T, y: this.player.y / T, lift: (this.player.y - at.y) / T },
          ...(previous && { torchLaunch: [(at.x - previous.x) / T, (at.y - previous.y) / T] as const }),
        } : picture;
        layer.fly(leaving, this.time.now, (tile, sank) => {
          // A stone that struck an animal has no resting tile and came down on dry land.
          if (torch) {
            sound.sfx('step');
            if (sank) this.splashAt(tile);
          } else if (sank && !struck) {
            if (size === 'large') sound.sfx('boulderplop', { heard: this.heardOnTile(tile) });
            else sound.sfx('stoneplop', { heard: this.heardOnTile(tile) });
            this.splashAt(tile);
          } else {
            sound.sfx(impact.id, { gain: impact.gain, heard: this.heardOnTile(tile, impact.row) });
            if (RICH.motion) {
              if (stop) this.signBoards.hit(stop, thrown.from);
              this.dustAt(tile[0], tile[1], [0, 0], true);
            }
          }
          // the crack of a stone coming down is heard by the animals near it (a hare goes to ground); a hit and a miss each have a moment
          this.wild?.noise(tile, s.tick);
          if (struck) this.playMoment({ id: 'game-hit', at: { on: 'tile', tile: struck } });
          else if (standsAt) this.playMoment({ id: 'game-miss', at: { on: 'tile', tile: standsAt } });
        });
      };
      // by the scene's own clock, the one the clip is laid by: a timer's delta runs behind it when frames come slowly
      if (release > 0) this.releases.push({ at: due, run: fly });
      else fly();
    });
  }

  private thrownSurface(s: GameSession, stop: KernelTile, touch: KernelTile): ImpactSurface | undefined {
    const [x, y] = stop;
    const ground = this.b.map.legend[this.b.map.ground[y]?.[x] ?? ''];
    if (!ground) return;
    const tile = key(x, y);
    const nodeId = this.nodeAt.get(tile);
    const node = nodeId === undefined ? undefined : resourceOf(this.b, nodeId);
    if (node?.tool === 'axe') return 'wood';
    if (node?.tool === 'pick' || node?.work === 'mine' || (ground.solid && ground.tag === 'ruin')) return 'stone';
    return this.impactProps.get(tile) ?? stoneStopSurface(stop, touch, this.landingGround(s).discs);
  }

  /** How something of the player's own falling at a tile is heard from where the player stands. */
  private heardOnTile(tile: Tile, as?: DistanceId): Heard {
    return this.heardAt((tile[0] + 0.5) * T, (tile[1] + 0.5) * T, 'self', as);
  }

  /** The ring where a stone went under, and the frogs and fish that notice it. */
  private splashAt(tile: Tile): void {
    const now = this.time.now;
    const splash = { x: (tile[0] + 0.5) * T, y: (tile[1] + 0.6) * T };
    this.effects.ring(splash.x, splash.y, now);
    if (this.session) sound.stoneSplash({ x: tile[0], y: tile[1] }, this.session.tick);
    if (!this.fishing) return;
    for (const id of this.fishingSpotIds()) {
      const { x, y } = this.b.instances[id]!;
      const spot = this.paintedFish(x, y) ?? { x: (x + 0.5) * T, y: (y + 0.5) * T };
      const scare = fishScare(spot, splash, T, now);
      if (scare) this.fishing.startle(id, scare);
    }
  }

  /**
   * One frame of the hop's stand-in: the feet go along the line, the drawing rides the arc, and on landing the body stands where the arc ends. Answers the
   * time of the frame that is left for the walk: all of it with no hop, none in the air, and past a landing the rest, so she walks on in the same frame.
   */
  private hopFrame(s: GameSession, delta: number): number {
    const hop = this.hop;
    if (!hop) return delta;
    hop.gone += delta;
    const k = Math.min(1, hop.gone / hop.ms);
    [this.body.x, this.body.y] = flightAt(hop, hop.gone);
    this.body.moving = false;
    this.lift = hop.peak * 4 * k * (1 - k);
    this.drawBody();
    if (k < 1) return 0;
    this.hop = null;
    this.lift = 0;
    const fell = this.fellAfterHop;
    this.fellAfterHop = null;
    if (fell) {
      this.fallDown(fell.from, fell.to, fell.pack);
      return 0;
    }
    s.pos = [hop.tile[0], hop.tile[1]];
    this.body.place(hop.tile);
    [this.body.x, this.body.y] = hop.to;
    // the ground answers under her soles, where the arc ended
    const off = offMiddle(hop.to, hop.tile);
    if (RICH.motion) this.dustAt(hop.tile[0], hop.tile[1], off);
    // a landing that hurt (a fall of two levels or more) throws more of the ground out under the dust
    if (hop.harm > 0) this.playMoment({ id: 'hard-landing', at: { on: 'tile', tile: hop.tile, off } });
    this.arrive(s);
    this.drawBody();
    // a hand still on the keys walks on from the landing: no landing clip to cut short
    const [px, py] = hop.runs ? app.controls.vector() : [0, 0];
    if ((px !== 0 || py !== 0) && this.canStep(s)) return hop.gone - hop.ms;
    // with no key held she stands where the arc ends: the run's speed does not slide her on, and the landing's clip plays
    this.ramp.reset();
    this.turnPace.reset();
    this.faceFrame();
    // the landing's own clip, once (a hard one for a landing that hurt); a walk or a new action ends it
    if (!(hop.harm > 0 && this.playClip('land_hard'))) this.playClip('land');
    return hop.gone - hop.ms;
  }

  /** The A button: act on what the player faces, stands on, or stands next to. */
  interact(): void {
    const s = this.session;
    if (this.room) return this.room.interact();
    if (!s || !this.canControl(s)) return;
    this.target(s)?.run();
  }

  /** Walk in through a shop's door: the room opens over the valley, which waits behind with its clock running. */
  private enter(npcId: string): void {
    const s = this.session;
    if (!s || this.room || this.entering) return;
    this.cancelLayingFire();
    this.prompt = '';
    app.ui.setPrompt('');
    this.rings.hide();
    sound.sfx('latch');
    // for a game that opens on the doorstep
    sound.near('step-wood');
    this.entering = true;
    const at = doorTileOf(this.b, npcId, (id) => npcTile(this.b, id));
    if (at) this.doorOpen = { door: [at[0], at[1]], step: [at[0], at[1] + 1] };
    const opening = at ? app.painted?.doors?.opening([at[0], at[1]]) : undefined;
    const launch = () => {
      this.entering = false;
      this.cameras.main.setVisible(false);
      this.labels.style.visibility = 'hidden';
      this.scene.launch(ROOM, { npc: npcId, world: this, onLeave: () => this.outside() });
      this.room = this.scene.get(ROOM) as RoomScene;
    };
    // the room's native sheets (room.ts queueRoomSheets) come in while the valley fades, so the room is built whole and no blank screen waits on the loader
    let faded = false;
    let loaded = true;
    const go = () => {
      if (faded && loaded) launch();
    };
    const fade = () => {
      if (RICH.light) {
        this.cameras.main.fadeOut(200, 27, 26, 46);
        this.cameras.main.once('camerafadeoutcomplete', () => {
          faded = true;
          go();
        });
      } else {
        faded = true;
        go();
      }
    };
    if (queueRoomSheets(this, this.b, npcId, (d, p, l) => this.playerFrame(d, p, l))) {
      loaded = false;
      this.load.once(Phaser.Loader.Events.COMPLETE, () => {
        loaded = true;
        go();
      });
      if (!this.load.isLoading()) this.load.start();
    }
    // she walks the last of the way into the doorway, to the middle of the drawn opening and not through its jamb, while the leaf opens; then the valley fades (a body is never moved without motion on)
    if (opening && RICH.motion) {
      const x = ((opening.left + opening.right) / 2) * (ART_PX / T);
      // her feet end at the sill, one tile's row at the most above where she stood: the body's tile stays hers
      const y = Math.max(Math.floor(this.body.y / ART_PX) * ART_PX, (opening.sill + 1 - T / 2) * (ART_PX / T));
      s.facing = 'up';
      this.look = 'up';
      this.doorWalk = { x, y, done: fade };
    } else fade();
  }

  /**
   * One frame of her walk into a doorway (`enter`): first sideways along the step to the middle of the opening, then straight in to the sill, so her feet cross the sill only at the
   * opening's middle and never through a jamb. At the walk's pace, but never in less than the leaf's opening time and a beat over (the door is open before her body reaches it); the
   * walk pose on; at the sill she stands, facing in, and the fade begins.
   */
  private stepDoorWalk(s: GameSession, delta: number): void {
    const w = this.doorWalk!;
    if (w.total === undefined) {
      w.total = Math.abs(w.x - this.body.x) + Math.abs(w.y - this.body.y);
      w.gait = app.controls.doorGait();
      const walk = (w.total * gaitStepMs(this.b, s.state, w.gait)) / ART_PX;
      w.rate = w.total / Math.max(walk, OPEN_MS + DOOR_BEAT_MS);
    }
    let reach = ((w.rate ?? 0) * delta);
    const sideways = Math.abs(w.x - this.body.x) > 0.01;
    if (sideways) {
      const dx = w.x - this.body.x;
      const step = Math.min(Math.abs(dx), reach);
      this.body.x += Math.sign(dx) * step;
      reach -= step;
      s.facing = dx > 0 ? 'right' : 'left';
      this.look = s.facing;
    }
    if (!(Math.abs(w.x - this.body.x) > 0.01)) {
      this.body.x = w.x;
      const dy = w.y - this.body.y;
      const step = Math.min(Math.abs(dy), reach);
      this.body.y += Math.sign(dy) * step;
      s.facing = 'up';
      this.look = 'up';
    }
    const moved = Math.abs(w.x - this.body.x) > 0.01 || Math.abs(w.y - this.body.y) > 0.01;
    if (!moved) {
      this.body.x = w.x;
      this.body.y = w.y;
      this.body.moving = false;
      this.gaitNow = 'still';
      this.doorWalk = undefined;
      this.drawBody();
      this.faceFrame();
      w.done();
      return;
    }
    this.body.walked += (w.rate ?? 0) * delta;
    this.body.moving = true;
    this.gaitNow = w.gait ?? 'walk';
    this.drawBody();
    this.walkFrame();
  }

  /** Back on the doorstep, facing out. */
  private outside(): void {
    this.room = undefined;
    // a visit indoors is a change of picture: whoever has a house is where the hour has them as she steps out, however short it was
    this.homesMinute = -1;
    this.homesTick = undefined;
    const s = this.session;
    const cam = this.cameras.main;
    cam.setVisible(true);
    this.labels.style.visibility = '';
    if (s) {
      s.facing = 'down';
      this.look = 'down';
      this.placePlayer(s.pos[0], s.pos[1]);
      this.faceFrame();
    }
    if (RICH.light) cam.fadeIn(260, 27, 26, 46);
    else cam.resetFX();
  }

  private target(s: GameSession): Target | undefined {
    const [x, y] = s.pos;
    const tile = facedTile(s), facing = facingStep(s.facing);
    if (this.layingFire && !s.state.player.bag[this.layingFire.item]) this.cancelLayingFire();
    if (this.fightOn?.canStrike(facing)) {
      return { label: 'Strike', run: () => this.fightOn?.strike(facing), tile, mark: false };
    }
    // both hands hold a large stone: A sets it down (the kernel allows nothing else but walking and throwing, B)
    if (carriedKind(this.b, s.state) !== undefined) return { label: 'Set the stone down', run: () => this.setDownStone(), tile: [x, y] };
    const [fx, fy] = DIRS[s.facing];
    if (this.layingFire) return this.layingTarget(s, tile, this.layingFire);
    const hoop = hoopOfferAt(this.b, s.state, s.tick, s.pos);
    if (hoop) return { label: hoop.label, run: () => void app.ui.hunt(hoop.action), tile: [x, y], mark: false };
    const pile = s.state.player.pile;
    if (pile?.at[0] === tile[0] && pile.at[1] === tile[1] && !(isNight(this.b, s.tick) && burningBranchTargetAt(this.b, s.state, s.tick, s.pos, tile))) {
      const offer = this.fireTarget(s, tile);
      if (offer) return offer;
    }
    const order: [number, number][] = [tile, [x, y]];
    for (const [dx, dy] of NEIGHBOURS) {
      if (dx === fx && dy === fy) continue;
      order.push([x + dx, y + dy]);
    }
    let locked: Target | undefined;
    let branch: Target | undefined;
    for (const [tx, ty] of order) {
      const t = this.targetAt(s, tx, ty);
      if (t?.branch) branch ??= t;
      else if (t && !t.locked) return t;
      else locked ??= t;
    }
    // on the jetty a passage leaves from, once the opening has reached it, the boat is offered (SEA_CROSSING.md); its hours and fare are the kernel's to refuse
    const passage = passageAt(this.b, s.state, s.pos);
    if (passage) return { label: `Board: ${this.b.passages[passage]!.title}`, run: () => void app.ui.board(passage), tile: [s.pos[0], s.pos[1]] };
    // a tree still growing back does not hold back a branch or free ground
    const barred = locked?.young ? undefined : locked;
    if (barred || branch) return barred ?? branch;
    // the maker's card answers on every tile of its place, so it waits until each tile near her was asked for a thing (a find lay unoffered behind it)
    for (const [tx, ty] of order) {
      const t = this.creditAt(tx, ty);
      if (t) return t;
    }
    // no button takes a hare here (#923): a held B throws a stone at it, and where the stone comes down decides
    // Free ground waits behind the things already in reach, and a tree too young to fell waits behind free ground.
    return this.fireTarget(s, tile) ?? locked;
  }

  startLayingFire(item: string): void {
    if (this.room || this.entering) return;
    this.clearLogPrint();
    this.layingFire = { item, turns: 0 };
  }

  private clearLogPrint(): void {
    this.fireLogs?.clearPrint();
    this.firePointer = undefined;
    if (this.layingFire) {
      this.layingFire.input = undefined;
      this.layingFire.preview = undefined;
    }
    if (this.fireOffer?.placement) {
      this.fireOffer.placement.input = undefined;
      this.fireOffer.placement.preview = undefined;
    }
  }

  cancelLayingFire(): boolean {
    if (!this.layingFire) return false;
    this.clearLogPrint();
    this.layingFire = undefined;
    return true;
  }

  turnLog(): void {
    const s = this.session;
    if (s && !this.room && this.canControl(s)) this.target(s)?.turnLog?.();
  }

  /** The left button goes down on the land: it picks up a pack, lays the log in hand, or charges a throw. */
  private mousePress(pointer: Phaser.Input.Pointer): void {
    if (!(pointer.event instanceof MouseEvent) || !pointer.leftButtonDown()) return;
    if (this.packTap(pointer.x, pointer.y)) return;
    // with a log in hand the click lays it; while free ground only offers it, the click still throws
    if (this.layingFire) {
      const s = this.session;
      this.aimFirePointer(pointer);
      const tile = firePointerTile(this.firePointer!);
      if (s && Math.max(Math.abs(tile[0] - s.pos[0]), Math.abs(tile[1] - s.pos[1])) <= 1) {
        const target = this.canControl(s) ? this.target(s) : undefined;
        if (target?.placingLog) target.run();
      }
      return;
    }
    const tile = this.pointerTile(pointer);
    if (tile && !this.keepMousePress(pointer, tile)) this.throwMousePress(tile);
  }

  private aimFirePointer(pointer: Phaser.Input.Pointer): void {
    const { x, y } = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    this.firePointer = [x, y];
    this.firePointerBody = [this.body.x, this.body.y];
  }

  private laidFireLogs(): FireLogs {
    return this.fireLogs ??= new FireLogs((n, x, y, depth, onRing, turn) =>
      this.effects.laidLogs(n, x, y, depth, campfireFit(onRing ? (app.painted?.ringFire() ? 1 : undefined) : OWN_FIRE_FIT), turn), DEPTH.dig);
  }

  private fireRingFoot(tile: readonly [number, number]): readonly [number, number] | undefined {
    if (!isFireRing(this.b, tile)) return undefined;
    return this.ringLogs() ?? [(tile[0] + 0.5) * T, (tile[1] + 1) * T - 1];
  }

  /** where the ring's own fire stands its logs, or the ring's foot on a land that paints none */
  private ringLogs(): readonly [number, number] | undefined {
    const ring = app.painted?.ringFire();
    return ring ? [ring.x, ring.y] : app.painted?.hearthFoot();
  }

  private layingTarget(s: GameSession, faced: KernelTile, laying: LogPlacement, labelToPut?: string): Target {
    const { input, preview, item, turns } = laying;
    const look = this.lookOf(s);
    const { x, y } = this.body;
    const [atX, atY] = s.pos;
    if (this.firePointerBody?.[0] !== x || this.firePointerBody[1] !== y) this.firePointer = undefined;
    const pointer = this.firePointer;
    if (preview && input?.state === s.state && input.x === x && input.y === y && input.atX === atX && input.atY === atY
      && input.look === look && input.tileX === faced[0] && input.tileY === faced[1] && input.pointer === pointer && input.turns === turns) {
      return preview.target;
    }
    laying.input = { state: s.state, x, y, look, tileX: faced[0], tileY: faced[1], atX, atY, pointer, turns };
    const aim = fireLogAim(s.state, s.pos, faced, [x * T / ART_PX, y * T / ART_PX], lookVector(look), turns, pointer);
    const pile = s.state.player.pile;
    const joining = !aim.mouse && this.fireOffer?.placement === laying && pile?.at[0] === faced[0] && pile.at[1] === faced[1];
    const tile = joining || (!aim.mouse && isFireRing(this.b, faced)) ? faced : aim.tile;
    const on = firePlacementTile(s.state, tile);
    const foot = this.fireRingFoot(on);
    let lie = foot ? undefined : aim.lie;
    // the keys have no finer aim than her feet, so a log they would put clear of the first falls across it
    const astray = !aim.mouse && pile && on[0] === pile.at[0] && on[1] === pile.at[1] && logLieError(pile, lie, false) !== undefined;
    if ((joining || astray) && !foot) {
      const pose = defaultLogLie(pile);
      lie = { ...pose, turn: turnedLog(pose.turn, turns) };
    }
    const { x: lx, y: ly, turn } = lie ?? { x: 0, y: 0, turn: 0 };
    if (preview && input?.state === s.state && input.atX === atX && input.atY === atY
      && tile[0] === preview.tile[0] && tile[1] === preview.tile[1] && lx === preview.x && ly === preview.y && turn === preview.turn) {
      return preview.target;
    }
    const { label, error } = firePlacementPreview(this.b, s, item, tile, lie);
    this.laidFireLogs().showPrint(s.state.player.pile?.logs.length ?? 0, on, error !== undefined, foot, lie);
    const action = layLog(s, item, tile, lie);
    const target: Target = {
      label: error ? label : labelToPut ?? label, tile: on, mark: false, placingLog: true,
      turnLog: foot ? undefined : () => {
        laying.turns = (laying.turns + 1) % DRAWN_LOG_TURNS.length;
        if (this.layingFire !== laying) this.offeredTurns = laying.turns;
      },
      run: async () => {
        if (error) return app.ui.toast(error, 'bad');
        const ok = await app.ui.fireAction(action);
        if (!ok) return;
        this.offeredTurns = 0;
        if (this.layingFire === laying) this.cancelLayingFire();
      },
    };
    laying.preview = { tile, x: lx, y: ly, turn, target };
    return target;
  }

  private fireTarget(s: GameSession, tile: KernelTile): Target | undefined {
    const [x, y] = s.pos;
    const cached = this.fireOffer;
    if (cached?.state === s.state && cached.x === x && cached.y === y && cached.facing === s.facing) {
      return cached.placement ? this.layingTarget(s, tile, cached.placement, s.state.player.pile ? 'Put a log' : 'Put here') : cached.target;
    }
    let offer = facedPileOffer(this.b, s, tile);
    if (!offer) {
      const item = firstFireLog(this.b, s.state, tile, s.tick);
      if (item && noPileAt(this.b, s.state, tile, s.pos) === undefined) offer = { label: 'Put here', action: layLog(s, item, tile) };
    }
    const action = offer?.action;
    if (action?.t === 'lay') {
      const placement = { item: action.item, turns: this.offeredTurns };
      this.fireOffer = { state: s.state, x, y, facing: s.facing, placement };
      return this.layingTarget(s, tile, placement, offer?.label);
    }
    const target: Target | undefined = offer && action && { label: offer.label, run: () => app.ui.fireAction(action), tile, mark: false };
    this.fireOffer = { state: s.state, x, y, facing: s.facing, target };
    return target;
  }

  /** Offer a lift underfoot or a push from a neighboring tile. */
  private stoneTarget(s: GameSession, tile: KernelTile): Target | undefined {
    const distance = Math.abs(tile[0] - s.pos[0]) + Math.abs(tile[1] - s.pos[1]);
    if (distance > 1) return undefined;
    const here = lyingAt(this.b, settled(this.b, s.state, s.tick), tile);
    const kinds = Object.keys(here.placed).sort();
    if (here.spot) kinds.push(here.spot);
    const entries = this.b.params.liftables;
    if (distance === 1) {
      const kind = kinds.find((id) => entries[id]?.class === 'push');
      if (!kind) return undefined;
      const run = () => void Promise.resolve(s.act({ t: 'push', kind, at: s.pos, target: tile })).then((r) => {
        if (!r.ok) app.ui.toast(r.error, 'bad');
      });
      return { label: `Push the ${entries[kind]!.name}`, run, tile };
    }
    const kind = kinds.find((id) => entries[id]?.class === 'hand') ?? kinds.find((id) => entries[id]?.class === 'arms');
    if (!kind) return undefined;
    const label = kind === HAND_STONE_KIND || kind === ARMS_STONE_KIND
      ? here.count > 1 ? 'Take a stone from the pile' : kind === HAND_STONE_KIND ? 'Lift the stone' : 'Lift the large stone'
      : `Lift the ${entries[kind]!.name}`;
    return { label, run: () => this.liftStone(kind), tile };
  }

  private targetAt(s: GameSession, x: number, y: number): Target | undefined {
    const b = this.b;
    const p = s.state.player;
    const k = key(x, y);
    const tile: [number, number] = [x, y];
    // a torch in the hand takes its flame before a fire takes wood; one that burns on the ground is taken up before it is gone
    const torch = torchTargetAt(b, s.state, s.tick, s.pos, tile);
    if (torch) return { label: torch.label, run: () => void app.ui.hunt(torch.action), tile };
    // Lift from underfoot or push an object on a neighboring tile.
    const stone = this.stoneTarget(s, tile);
    if (stone) return stone;
    // a pile the player put down, under their feet
    const dropped = x === s.pos[0] && y === s.pos[1] ? pileAt(s.state, x, y) : undefined;
    if (dropped) return { label: `Pick up ${b.items[dropped]?.name ?? dropped}`, run: () => app.ui.pickUp(dropped), tile };
    // A recovers one of the finds when the pack's authoritative tile is in reach.
    const drop = !this.falling && !this.hop && !this.hopAsked && this.packs?.firstAt(tile, s.tick);
    if (drop) return {
      label: `Pick up ${b.items[drop.item]?.name ?? drop.item}`,
      run: () => void app.ui.hunt(pickPackDrop(drop, s.pos)),
      tile, ground: { x: drop.x * T, y: drop.y * T },
    };
    const hunt = huntingAt(b, s.state, s.tick, s.pos, tile);
    if (hunt) return { ...hunt, run: () => void app.ui.hunt(hunt.action) };
    const door = this.doors.get(k);
    if (door) {
      // the door is used from the step in front of it, facing in
      if (s.pos[0] !== x || s.pos[1] !== y + 1 || s.facing !== 'up') return undefined;
      const home = b.npcs[door]?.home;
      if (home) {
        // a house: the key opens it, and without it the line says why (DECISIONS 2026-12-21)
        if (!doorOpensFor(b, s.state, door, s.tick)) return { label: 'Try the door', run: () => app.ui.toast(home.locked ?? 'It is locked.', 'info'), tile };
        return { label: `Enter ${b.npcs[door]!.name}'s house`, run: () => this.enter(door), tile };
      }
      const shop = b.shops[b.npcs[door]?.shop ?? ''];
      return { label: `Enter ${shop?.title ?? 'the shop'}`, run: () => this.enter(door), tile };
    }
    const npc = this.npcAt.get(k);
    if (npc) return { label: `Talk to ${b.npcs[npc]?.name ?? npc}`, run: () => this.townspeople.talkTo(npc), tile };
    const nodeId = this.nodeAt.get(k);
    if (nodeId) {
      const inst = placedAt(b, nodeId)!;
      if (inst.kind === 'resource') {
        const r = resourceOf(b, nodeId)!;
        const node = s.state.nodes[nodeId];
        const growing = r.growth_days !== undefined && node?.regrowFrom !== undefined;
        if (growing || this.ready(s, nodeId)) {
          const lock = growing && !nodeYield(r, node, s.tick) ? TOO_YOUNG : nodeLock(b, s.state, r);
          return { label: lock ?? nodeAction(b, r), run: () => app.ui.gather(nodeId), tile, locked: lock !== undefined, young: lock === TOO_YOUNG };
        }
      } else {
        const img = this.digs.get(nodeId);
        // one of the start's own tools says its name; any other find stays unnamed until it is in the hand
        const own = toolsLying(b, s.state).find((t) => t.id === nodeId);
        if (img && img.alpha > 0.2) return { label: b.treasures[inst.source]?.tool ? 'Dig here' : own ? `Pick up ${b.items[own.item]?.name ?? own.item}` : 'Pick up', run: () => app.ui.dig(nodeId), tile };
      }
    }
    const branch = burningBranchTargetAt(b, s.state, s.tick, s.pos, tile);
    // after dark with no flame in the hand a light comes before the cooking and the wood; by day it waits behind them
    const lightFirst = branch !== undefined && isNight(b, s.tick);
    for (const [id, c] of Object.entries(b.camps)) {
      const t = campTile(b, c.slot);
      if (!t || t[0] !== x || t[1] !== y) continue;
      if (lightFirst && (p.camp.includes(id) || id === KINDLE_FROM)) continue;
      if (p.camp.includes(id)) {
        if (c.provides) return { label: `Cook at the ${c.title}`, run: () => app.ui.craft(c.provides!), tile };
        return { label: c.title, run: () => app.ui.campInfo(id), tile };
      }
      if (id === KINDLE_FROM) {
        const [fx, fy] = DIRS[s.facing];
        if (x === s.pos[0] + fx && y === s.pos[1] + fy) {
          const target = this.fireTarget(s, tile);
          if (target) return target;
        }
        continue;
      }
      // the kernel refuses to build under the player's feet, so offer it only from beside the spot
      const underfoot = x === s.pos[0] && y === s.pos[1];
      if (!underfoot && campMarkers(b.camps, p.camp).has(id)) return { label: `Build: ${c.title}`, run: () => app.ui.build(id), tile };
    }
    for (const [id, r] of Object.entries(b.restores)) {
      const slot = findSlot(b.map, r.place.slot);
      if (!slot || !inRect(x, y, slot) || p.restored.includes(id)) continue;
      // a restore with no inputs opens only as a quest's reward: nothing to mend by hand. The bridge is whole from the wake, so it offers nothing; the others (the arch) keep their hint
      if (id === 'core/old-bridge') continue;
      if (r.work) {
        // only the stones offer the work: the open ground before them, and the ground behind it, is walked
        if (this.walkGround(x, y, p)) continue;
        return { label: 'Clear the fallen stones', run: () => app.ui.restore(id), tile };
      }
      return { label: r.inputs.length === 0 ? `Look at the ${r.title}` : `Mend the ${r.title}`, run: () => app.ui.restore(id), tile };
    }
    // a fire takes wood from beside it, where Build and Mend are offered
    const fire = this.fireAt.get(k);
    if (!lightFirst && fire && woodToFeed(b, s.state)) return { label: `Feed the ${fireName(fire)}`, run: () => app.ui.feed(fire), tile };
    // the fire of one's own stands on no prop: its tile is offered the same way (NEXT 21b)
    const own = s.state.player.own;
    if (!lightFirst && own && own.at[0] === x && own.at[1] === y && ownFireTakesWood(b, s.state, s.tick) && woodToFeed(b, s.state)) {
      return { label: `Feed the ${fireName(OWN_FIRE)}`, run: () => app.ui.feed(OWN_FIRE), tile };
    }
    // a prop lit by a fire reads only while that fire burns (lit_by)
    const lit = () => readable(s.state, this.litBy.get(k), s.tick);
    const sign = this.signs.get(k);
    if (sign) {
      // the town's one sign: a card of the town's own words and who built it
      const board = findSlot(b.map, sign);
      if (board?.description !== undefined) {
        const card = { title: board.label ?? 'The town', description: board.description, builtBy: `Built by ${makerName(b, board)}` };
        return { label: 'Read the sign', run: () => (lit() ? app.ui.building(card) : app.ui.note(TOO_DARK)), tile };
      }
      return { label: 'Read the sign', run: () => (lit() ? app.ui.sign(sign) : app.ui.note(TOO_DARK)), tile };
    }
    const note = this.notes.get(k);
    if (note) return { label: `Look at the ${note.name}`, run: () => app.ui.note(lit() ? note.text : TOO_DARK), tile };
    const searchable = this.searches.get(k);
    if (searchable) return { label: 'Search', run: () => void app.ui.search(searchable), tile };
    if (branch) return { label: branch.label, run: () => void app.ui.hunt(branch.action), tile, branch: true };
    const fog = this.empty.find((slot) => inRect(x, y, slot));
    const faced = facedTile(s);
    if (fog && !isVacantPost(b, fog) && x === faced[0] && y === faced[1]) {
      return { label: emptyPlaceWords(fog).look, run: () => app.ui.sign(fog.id), tile };
    }
    // a building's card: its name, its words and who built it; whatever a press already does here (talk, trade, a door, mending) came first
    const house = this.named.filter((bd) => inRect(x, y, bd)).sort((a, b) => a.w * a.h - b.w * b.h)[0];
    const houseCard = house && buildingCard(b, house.slot);
    if (house && houseCard) return { label: `Look at the ${house.name}`, run: () => app.ui.building(houseCard), tile };
    return undefined;
  }

  /** A resource, camp or area a creator made keeps its credit: the same card on a press, nothing on the ground. */
  private creditAt(x: number, y: number): Target | undefined {
    for (const slot of this.b.map.slots) {
      if (!inRect(x, y, slot)) continue;
      const credit = creditCard(this.b, slot.id);
      if (credit) return { label: `Look at the ${credit.title}`, run: () => app.ui.building(credit), tile: [x, y] };
    }
    return undefined;
  }

  /** What a sign says: who made the place, how much they gave, or an invitation when nobody has yet. */
  signText(slotId: string): SignInfo {
    const b = this.b;
    const slot = findSlot(b.map, slotId);
    const p = this.session?.state.player;
    if (slot?.kind === 'camp') return { title: `${p?.name || 'Your'}'s camp`, lines: ['Build here: a fire first, more later.'], empty: false };
    const content = slotContent(b, slotId);
    if (!content) {
      const words = emptyPlaceWords(slot);
      return { title: words.title, lines: [pickOf(words.echoes)], empty: true };
    }
    const lines: string[] = [];
    const stone = content.kind === 'restore' && p ? stoneView(b.restores[content.id], p.restored, p.name) : undefined;
    const profile = b.creators[content.creator];
    const entry = b.board[content.creator];
    const name = profile?.name ?? (content.creator === 'core' ? 'the core team' : content.creator);
    const role = profile?.role ? ` (${profile.role})` : '';
    lines.push(`Added by ${name}${role}.`);
    if (entry) {
      lines.push(`${entry.points} creator points · ${entry.commits} commits`);
    }
    if (content.ai_tools?.length) {
      lines.push(`Made with: ${content.ai_tools.join(', ')}.`);
    }
    return {
      title: content.title,
      lines,
      empty: false,
      record: content.id,
      creator: {
        name,
        role: profile?.role,
        signature: profile?.signature,
        points: entry?.points,
        commits: entry?.commits,
        ai: content.ai_tools ?? [],
        mendedBy: content.kind === 'restore' && p?.restored.includes(content.id) && !stone ? p.name : undefined,
        stone,
      },
    };
  }

  // ------------------------------------------------------------ view

  private fit(): void {
    const w = this.scale.width;
    const h = this.scale.height;
    // a hold on the stone keeps its own zoom through a resize
    this.wheelGlide?.stop();
    this.cameras.main.setZoom(this.stoneHeld ? this.heldZoom() : this.placeZoom());
    this.shade.setSize(w, h);
    this.frameKey = '';
    this.drawFrame();
  }

  /**
   * The mouse wheel: one whole step in (up to k + 2) or out (back to the default view and no further), in a short glide with the
   * camera still on the player (CR-109). A trackpad's burst of events moves one step, not five; the stone's hold keeps its own zoom.
   */
  private onWheel(deltaY: number): void {
    const now = this.time.now;
    if (this.stoneHeld || now - this.wheelAt < WHEEL_GAP_MS) return;
    const next = wheelStep(this.wheel, deltaY);
    if (next === this.wheel) return;
    this.wheelAt = now;
    this.wheel = next;
    const cam = this.cameras.main;
    const to = this.placeZoom();
    const sizeFrame = () => this.vignette?.setDisplaySize(this.scale.width / cam.zoom, this.scale.height / cam.zoom);
    this.wheelGlide?.stop();
    if (!RICH.motion) {
      cam.setZoom(to);
      sizeFrame();
      return;
    }
    const from = { z: cam.zoom };
    this.wheelGlide = this.tweens.add({
      targets: from,
      z: to,
      duration: WHEEL_GLIDE_MS,
      ease: 'Sine.easeInOut',
      onUpdate: () => {
        if (this.stoneHeld) return;
        cam.setZoom(from.z);
        sizeFrame();
      },
      onComplete: () => {
        if (!this.stoneHeld) cam.setZoom(to);
        sizeFrame();
      },
    });
  }

  /** Where a tile is on the page, for UI that points at the world. */
  /** Where a world point is as the player's character hears it; `as` names its row of the distance table when it is not its effect's own. */
  private heardAt(wx: number, wy: number, owner: Owner, as?: DistanceId): Heard {
    const dx = (wx - this.player.x) / T;
    return { owner, tiles: Math.hypot(dx, (wy - this.player.y) / T), dx, as };
  }

  /** Where a predator stands as the player hears it, for its growl when it sees the player (SOUND.md section 1.4). */
  hazardHeard(id: string): Heard | undefined {
    const h = this.hazards.find((z) => z.rule?.id === id);
    return h ? this.heardAt(h.spr.x, h.spr.y, 'world') : undefined;
  }

  screenOf(x: number, y: number): { x: number; y: number } {
    return this.worldToPage(x * T + T / 2, y * T);
  }

  /**
   * The camera comes down to the returners' stone and holds close on it (NEXT 16 e, frame hook-2-stop-close). It
   * resolves when the glide is done, or at once when the player asked for reduced motion.
   */
  stoneStop(slotId: string): Promise<void> {
    const slot = findSlot(this.b.map, slotId);
    if (!slot) return Promise.resolve();
    const cam = this.cameras.main;
    const ms = RICH.motion ? STONE_GLIDE_MS : 0;
    this.stoneHeld = true;
    cam.stopFollow();
    this.followEaseUntil = 0;
    this.wheelGlide?.stop();
    const from = { z: cam.zoom };
    const sizeFrame = () => this.vignette?.setDisplaySize(this.scale.width / cam.zoom, this.scale.height / cam.zoom);
    if (ms === 0) {
      cam.setZoom(this.heldZoom());
      cam.centerOn((slot.x + slot.w / 2) * T, (slot.y + slot.h / 2) * T);
      sizeFrame();
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      cam.pan((slot.x + slot.w / 2) * T, (slot.y + slot.h / 2) * T, ms, 'Sine.easeInOut', true);
      this.tweens.add({
        targets: from,
        z: this.heldZoom(),
        duration: ms,
        ease: 'Sine.easeInOut',
        onUpdate: () => {
          if (!this.stoneHeld) return;
          cam.setZoom(from.z);
          sizeFrame();
        },
        onComplete: () => resolve(),
      });
    });
  }

  /**
   * The zoom this place has now, for whatever sets or gives back the camera's: the land's own (a painted land has its own rule, painted.ts `zoom`), at the player's wheel step.
   * Asked by the pixel land's rule alone, the end of the stone's hold left a painted land a third too far out.
   */
  private placeZoom(): number {
    const { width: w, height: h } = this.scale;
    return zoomAtStep(app.painted ? app.painted.zoom({ cssHeight: h / pixelRatio(), deviceRatio: deviceRatio() }) : cameraZoom(Math.min(w, h)), this.wheel);
  }

  /** The stone's zoom: STONE_STEPS whole camera steps closer than the view the player has, so its art pixels stay whole device pixels. */
  private heldZoom(): number {
    return this.placeZoom() + 4 * STONE_STEPS;
  }

  /** The hold is over: the zoom comes back to the world's own and the camera follows the player again. */
  stoneRelease(): void {
    if (!this.stoneHeld) return;
    this.stoneHeld = false;
    const cam = this.cameras.main;
    cam.setZoom(this.placeZoom()); // the player's own step comes back
    this.vignette?.setDisplaySize(this.scale.width / cam.zoom, this.scale.height / cam.zoom);
    // frame-rate free: update() sets the lerp from the frame's dt for these 1200 ms (followLerp), then 1 again
    cam.startFollow(this.player, true, FOLLOW_PER_FRAME_60, FOLLOW_PER_FRAME_60);
    this.followEaseUntil = this.time.now + 1200;
  }
}

export interface SignInfo {
  title: string;
  lines: string[];
  empty: boolean;
  /** the id of the record that fills the place */
  record?: string;
  creator?: {
    name: string;
    role?: string;
    signature?: { text: string; style: string; glyph?: string };
    points?: number;
    commits?: number;
    ai: string[];
    /** the player, when this place is one they mended */
    mendedBy?: string;
    /** the returners' stone: set for the bridge once it is mended, in place of mendedBy */
    stone?: StoneView;
  };
}

const DIRS_4: readonly [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]];


function key(x: number, y: number): string {
  return `${x},${y}`;
}

/** "core/base-kit:props/standing_stone" -> "standing_stone" */
function baseName(ref: string): string {
  return ref.split('/').pop() ?? ref;
}

/** "core/base-kit:props/standing_stone" -> "core/base-kit:" */
function kitOf(ref: string): string {
  return ref.slice(0, ref.indexOf(':') + 1);
}

/** 1 within half an hour of the centre, falling to 0 over the next 45 minutes on either side. */
/**
 * Rectangles covering the grove and forest tiles, in world pixels: each is grown right
 * then down over tiles not yet covered, and only the roomy ones (six tiles or more,
 * at most twenty) are kept - a few large patches are enough for a layer of light.
 */
function groveRects(map: Bundle['map']): Phaser.Geom.Rectangle[] {
  const w = map.width;
  const h = map.height;
  const grove = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (map.legend[map.ground[y]?.[x] ?? '']?.tag === 'grove') grove[y * w + x] = 1;
    }
  }
  const used = new Uint8Array(w * h);
  const free = (x: number, y: number) => grove[y * w + x] === 1 && used[y * w + x] === 0;
  const rects: Phaser.Geom.Rectangle[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!free(x, y)) continue;
      let rw = 0;
      while (x + rw < w && free(x + rw, y)) rw++;
      let rh = 1;
      while (y + rh < h) {
        let whole = true;
        for (let k = 0; k < rw; k++) {
          if (!free(x + k, y + rh)) {
            whole = false;
            break;
          }
        }
        if (!whole) break;
        rh++;
      }
      for (let yy = y; yy < y + rh; yy++) for (let xx = x; xx < x + rw; xx++) used[yy * w + xx] = 1;
      if (rw * rh >= 6) rects.push(new Phaser.Geom.Rectangle(x * T, y * T, rw * T, rh * T));
    }
  }
  return rects.sort((a, b) => b.width * b.height - a.width * a.height).slice(0, 20);
}
