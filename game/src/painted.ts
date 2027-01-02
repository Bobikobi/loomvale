/**
 * A trial mount, dev only (`?debug&painted=<id>`, DECISIONS 2026-11-09): track 2's composition (colour by code) as the land of a real
 * Session, read by the real scene. Its pieces are laid over a strip of new tiles added east of the valley, in memory only, so the
 * game's own map, pockets and quests stand as they are and content/core/map.json is untouched.
 *
 * Everything on it is the unlit art and the engine lights it: one sun (a far light of the renderer, over the pieces' relief as
 * normal maps) with the numbers of the standard (`hours` in the scene file), the shadow pass as a multiply that takes the sun away,
 * and the water drawn by its own shader. Nothing is lit in advance. Moving things are never painted: wind leans the pieces, the
 * figure and the animal walk on the walk map.
 *
 * `hold=fullwalls` draws a streamed land's walls and their shade a whole unit at a time again, as before wall-rects.ts, for a measure of both in one build.
 * `hold=wholelights` makes and draws the night's light pictures over the whole view again, with light in them or not (light-box.ts), for a measure.
 * `hold=fullmist` works the mist's noise out at every screen pixel again, as before its kept fields (mist-form.ts MIST_FIELD), for a measure of both in one build.
 * `hold=noground`, `nowalls`, `noframe`, `nopoolpasses` and `nohourshade` take one layer that covers the view away, for a measure (hold-levers.ts says what each removes).
 * `hold=nooffviewcull` gives the main camera the full display list, for a measure of the painted pieces' render walk.
 * `hold=groundflat` draws a streamed land's ground unlit and `hold=waterstale` stops working the still water's cells out after the first frame, for a measure (hold-rows.ts says what each saves).
 * `hold=` freezes single moving things for a measurement: wind, water, air (fireflies, birds, mist, everything that is not the scene),
 * clock, shadow (off), fog (the mist's own clock), and grade (the colour pass is off). `nofog` hides the mist and `fogmap` draws its density as grey.
 * The still water's depth ramp (`flatwater` turns it off) and dark-water marks and ripples (`plainmarks` turns them off) are on since 16.11.
 * `snow` brings the old water specks back. `nobands` uploads streamed textures whole, and `copyrelief` copies the relief into each colour's normal map.
 */
import type { FigureWindow } from './figure-mask';
import { OFFVIEW_CULL_LEVER, drawn } from './hold-levers';
import { installPaintedOffview, paintedPieceBounds } from './painted-offview';
import { type CutSide, cutSidesOf, cutWindow, drawnBody } from './see-cut-side';
import { boxReaches, pointBox, type PointBox } from './see-box';
import { drawnShare, figurePoints, inFrame, markStanding, pointsUnder } from './see-marks';
import { HiddenBody } from './see-hidden';
import { FrameMasks } from './frame-masks';
import { type WindowSort, notStoneOf, rowHeight, windowFade, windowLeft, windowMs, windowReach, windowSort } from './see-waist';
import { bucketCamera } from './filter-bucket';
import { PREVIEW_QUERY, baseOf, presenceOf, zoomOf } from './painted-presence';
import { type GroundCircleLook, circleDepth, circleKey, circleOf, insideCircle } from './ground-circle';
import { type BlocksFile, blockFeet, clearedPieces, closedRings, insidePolygon, landDiscs, standingBlocks } from './painted-blocks';
import type { Hearth } from './kit-feet';
import { growthStep } from './growth';
import { ART_PX, type Disc, FOOT_DRAWN, FOOT_RADIUS, trunkDiscsOf } from './walking';
import { PaintedBark, barkSetOf } from './painted-bark';
import { firstRow } from './map-shift';
import { mistDayAt, mistOver, mistTonesAt } from './mist-form';
import { type MistUnit, PaintedMist } from './painted-mist';
import { FootRows, ROWS_LEVER, WATER_STALE_LEVER, groundLit } from './hold-rows';
import type { CasterCover } from './pool-casters';
import { crownTiles, dryTiles, openWater, waterAtMuzzle, type Crown } from './painted-wild';
import { riseOf, type Rise } from './grass-rise';
import { PaintedBlades, readBlades, type BladesLoad, type GrassEdge } from './painted-blades';
import { cutFoot, deepNow, grassTrialOf, setDeep, type GrassTrial } from './grass-trial';
import { PaintedThreads, threadSheet } from './painted-threads';
import { realGrassIn } from './real-grass';
import { ShadeCopies, bladeShade, maskRows } from './painted-blades-core';
import type { CoverBakeAsk, CoverBaked, CoverMasksAsk, ShadeAsk, ShadeRead } from './shade-worker';
import { oakFootOf } from './painted-cuts-core';
import { PaintedCuts, platedSheet, platedUnits, readCuts, wearsCut, type CutsLoad } from './painted-cuts';
import { fallenCover, growthShape, joinShapes, joinTrees, meets as paintedMeets, parseTrees, restampBox, tileKey, treePoint, type Box as PaintedFallBox, type PaintedTree, type Shape } from './painted-fall';
import { PaintedWoods, WOODS_KEY, canvasOf as woodsCanvas, readWoods, woodsFeet, type WoodsLoad } from './painted-woods';
import * as Phaser from 'phaser';
import { app } from './app';
import { cutFromPainted, idleEmitter, keptInPainted } from './idle-air';
import { spriteInViews } from './in-view';
import { PaintedAir, type AirNow } from './painted-air';
import { PaintedRain } from './painted-rain';
import { regionOf } from '@game/kernel';
import { WetTargets } from './painted-wet-ground';
import { LOOK, PaintedWet, WET_KIT, WET_PIECES, WET_PROGRAM, wetPiece, type WetBody, type WetUnit } from './painted-wet';
import { wholeDay, type Fall } from './wet-core';
import type { MirrorPiece } from './painted-puddle';
import { RINGS, mirrorCuts, type MirrorBox, type MirrorCut } from './puddle-core';
import { type GroundKinds, type WaterMask, kindAt, onSteps, parseGround, restOn } from './painted-kinds';
import { chimneyAir, smokeChimney, WIND_DRIFT, FIREFLY_DARKNESS, pieceColumn, type AirSource } from './air-core';
import { ambientOf } from './ambient';
import { FIRE_ANSWER_LOOK } from './fire-answer';
import { toward } from './rain-core';
import { RICH } from './config';
import { glowRow, worldRow } from './figure-cell';
import { BASE_FRAME, walkLookSheet } from './figure-base';
import { baseScale, feetBelow, standingRows, standingTall, takesHour } from './kitart';
import { standingFrame } from './work';
import { drawingAt, emptyOf, familyOf } from './nodedrawing';
import { castScaled } from './painted-scale';
import { silhouettePoints } from './painted-silhouette';
import type { Bundle, MapDef, PublicState } from '@game/kernel';
import { TILE_PX, leanNow, leanSignal, leanStep, type Wind } from './wind';
import { FIGURE_ART, WIND_DEPTH, WindDrift, WindField, WindGrid, windAtHeight, windSample, type WindSample, type WindWeather, type WindWeatherAt } from './wind-field';
import { WindTexture } from './wind-texture';
import { groundLightOf, waterLook, FOAM, gust, FOG_NOISE, fogNoise, sparkleOf, warmthOf } from './look';
import { installMeadow, meadowUnits, type MeadowUnit } from './painted-meadow';
import { plantsOf, type PackedChunk, type PaintedPlant } from './painted-grass-edge';
import { GrassSilence } from './grass-silence';
import { awaitGrassGround, discardGrassGround, GRASS_BAND_ROWS, grassBandHeight, prepareGrassGround, type GrassGroundInput, type GrassGroundPair, type GrassGroundReply, type GrassGroundRequest, type GrassStage } from './grass-ground';
import { sameSource, type SeatLand, type SeatReply, type SeatRequest, type SeatSource, type SeatUnit, type SeatWindFrame } from './painted-seat-bake';
import { movingPieces, pieceSeat, woodsSeats, type BuiltSeats, type BuiltKitSeat } from './painted-seat-land';
import { kitSeatGeometry, kitSeatSource, type KitSeatPose } from './painted-kit-seats';
import { meetsSeat, seatEligible, unseatedKey, type SeatPose } from './painted-seat';
import type { GrassGroundAsk, GrassGroundBaked, GrassHer } from './grass-bake-worker';
import { CHUNK as THREAD_CHUNK, setRealGrass, type Patch } from './painted-threads-core';
import { CloudShade } from './painted-cloud-shade';
import { PaintedShine } from './painted-shine';
import { PaintedWindows } from './painted-windows';
import { type Pane, type PanePoint, panePoints } from './room-window';
import { PaintedDoors } from './painted-doors';
import { closedDoors } from './door-leaf';
import { POOL_AHEAD, glassMask, paintedWindows } from './window-glow';
import { PaintedFlecks } from './painted-flecks';
import { faceGain, type ShineData } from './painted-shine-core';
import { chimneyTops, drawsLight, isLight, lampHeads, parseEmitters, type Emitter, type Emitters } from './painted-emitters';
import { parseOpenings, shinePanes, type Openings } from './painted-openings';
import { parsePieces, pieceOf, type Pieces } from './painted-pieces';
import { LIFT, edgeBlur, isOvercast } from './painted-sun';
import { FOOT_POINTS, FootShade, Kept, ShadeShare } from './painted-foot-shade';
import { type GradedRow, dawnOf, leafShadeTint, litAt, lightRowsOf, shadeTint, shearOf, worldOf } from './painted-table';
export { litAt, lightRowsOf };
import { GATES, HOUSE_NIGHT, houseHash, nightAt, paintedLamps, poolAt, type Lamp } from './light';
import { edgeTint } from './painted-sun-edge';
import { bandsLaid } from './tex-bands';
import { COPY_BEAT_MS, SOON, CopySlice, copyPaused, meets, nearest as nearestTree, nextCopy, type Sides, type Waits, type Why } from './tree-copies';
import { fadeBase, PAVED, pavingShare, rootBand, SEAT_WINDOW, seatsOnEarth, seatsOnStone } from './tree-seat-core';
import haloData from './painted-halo.json';
import { FALLOFF, sunAt, sunTableOf, type Sun } from './cast';
import { gloomShare, type Air } from './air';
import { stormLit, stormMist, stormTop } from './storm-light';
import { DAY_LIGHT, afternoonLit, afternoonMist, dayLit, daySun, dayWeight, wallOffset } from './day-light';
import { type Heights, type PieceHeight, heightOf, inFrontOfLine, parseHeights } from './painted-heights';
import { type Rests, cutLip, hearthAlpha, hearthSpot, lostRests, parseRests, restOf, paintsProp, ringFireSpot, sunkPieces } from './painted-rests';
import { clusterRects, standingReach, standingRegionSteps, type Rect, type RegionBuffers, type Standing, WATER } from './standing';
import { CUT_CROWNS, type Stands, castlessBoxes, cutCrown, groundAt, type LightRows, lightRowSteps, litStand, lowestRow, parseStands, type PieceStand } from './painted-stand';
import { PaintedStand } from './painted-stand-draw';
import { type CoverOpening, OPEN_FROM, openCell } from './cover-open';
import { decodeFootLine, footLineOk, type FootLine, type SheetPixels } from './painted-depth';
import { canSendAway, sendAway } from './halo-away';
import { piecePixels, type PiecePixels } from './piece-pixels';
import { sharedTable } from './sheet-colours';
import { bodyInReach, type CasterView, type ReachLight, type SheetMaps } from './pool-casters';
import { FrontCut, frontStats } from './painted-front';
import { OccIndex, footingRow, rowsAbove, stripCover, stripDepth, type Footings, type Occluders } from './painted-occlude';
import type { WorldScene } from './scenes/world';
import { StillWater, type StillBaked } from './waterstill-layers';
import { type WaterReach, markWater, reachOf, unitRects } from './water-rects';
import { layReopened, reopenedIn, type Reopened } from './water-overhang';
import { inflateBlob } from './baked';
import { BROWSER_EARLY, EarlyImages } from './early-fetch';
import { PaintedStream, STREAM, decodeLayer, fileKey, firstLayers, layerKey, viewOn, type StreamLayerMeta, type StreamUnitMeta, type WindSheets } from './painted-stream';
import { bleedOf, bushHold, CLUMP_LEAN, clumpCells, clumpCountOf, clumpLeanNow, clumpMasks, clumpRippleNow, CROWN, crownHold, crownSized, cutClumps, isLeafy, type ClumpBush } from './painted-clumps';
import { type PartClump, clumpSpans, easePush, enterable, partTarget } from './painted-bush-part';
import { BushMesh, type MeshLike, MESH_SHEET_MAX, blankRelief, layoutMesh, meshGeometry, paintMesh } from './painted-clump-mesh';
import { GROUND_COVER, GROWN, LEAFY, ROOTED, castPad, flatNormals, inReach, leanBoxOf, leanCopy, leanOf, pieceLean, windLayout, type LeanBox } from './painted-wind';

export { GROUND_COVER, leanOf };
import { SHADE_REACH, type PxRect, type WallRects, parseWalls, wallCuts } from './wall-rects';
import { linkOf, piecesOf, walkableCell } from './painted-link';
import { CANOPY, COVER, CoverLink, coverAt, coverBake, coverBakeSteps, coverDeep, coverKey, coverMasks, isMassPiece, type CoverMasks, type CoverPost } from './painted-cover';
import { uploadCover } from './cover-upload';
import { CONTACT_AIM_L, FIGURE_ART_H, PAINTED_SCREEN_PX_PER_ART_PX, SOLE_BELOW_BOTTOM, standSole, aimAlpha, paintedCameraZoom, phoneCameraZoom, bottomRow, easeAlpha, feetOffset, lstar, median } from './contact.js';
import { frameNow } from './view';
import { opaqueBoxOf, unionRect, type Box } from './opaque-box';
import { PlaceGrid } from './place-grid';
import { alphaKnown, alphaOfRgba, keepAlpha, readsWhole, sheetAlpha } from './sheet-alpha';

/** Noon, minutes of the day: the hour the night pool's bound is read at (noonLight). */
const NOON_MINUTE = 12 * 60;
/** the layers of a river course's water (the river shader's); a still-water land loads none of them */
export const RIVER_LAYERS = ['water', 'water-d', 'water-refl', 'flow-s', 'flow-n'] as const;

const T = 16;
const ART = 4;
/** art px round a puddles' mirror box in which a piece is looked at closer: its picture at rest may stand a little off its own box */
const MIRROR_NEAR = 32;
/** the depths of what stands and walks on a land: a foot's row in world px. Under it lie the ground's own layers and the flat decals (2 to 3.5); from 4000 on, the sky's effects; the mist lies over the night's pool (light.ts NIGHT_LAYERS) */
const STRIP_DEPTH_MIN = 8;
const STRIP_DEPTH_MAX = 4000;
const NO_SPRITES: readonly Phaser.GameObjects.Sprite[] = [];
/**
 * what is the painting's own and keeps the painting's order: its pieces (and their wind copies, bush meshes and see-through windows), its layers, water and halo. The player,
 * her contact patch and the world's sprites are actors, and each asks for the walls' strips over it: a new kind of piece is named here, or it draws hundreds of them (#1767)
 */
const PIECE_KEY = /^painted:(objects|wind|clumpmesh|front|cover|ground|walls|still|water|wall-shade|halo)/;
/** The kit's trees with a crown of leaves, by family (nodedrawing.ts familyOf): the ones with a crown's soft shade on the ground under them. A picked fig keeps its crown; a stump, a sapling and a young tree have none. */
const CROWNED = /props\/(?:tree_oak|fig_tree|fig_tree_empty)$/;
/** the mist's noise tile, texels a side */
const NOISE_SIZE = FOG_NOISE.size;
/** the longest a streamed land holds her step at an unlit unit's edge, ms (the maze peek's hold) */
const HOLD_MAX = 3000;
/** how many leaning pieces of a unit take their wind frames in one frame (bakeUnitWind): the split valley has up to 190 */
const WIND_HAND = 24;
/**
 * The most rows a streamed layer's texture takes in one frame once the land is lit (B3, private #44 H): a 1280 x 896 layer went up in one texImage2D of 8 to 12 ms, its relief in
 * 20 to 40 (a second copy for the colour's normal map); in bands of rows each frame's share is a quarter.
 */
const BAND_ROWS = GRASS_BAND_ROWS;

/** what the renderer offers for laying pixels into a texture's own storage (as painted-front's uploadDirect does) */
type BandGL = {
  gl?: WebGLRenderingContext;
  glTextureUnits?: { bind(t: unknown, u: number): void };
  glWrapper?: { updateTexturing(o: unknown): void };
  createTextureFromSource?(source: null, w: number, h: number, scaleMode: number, forceClamp?: boolean, flipY?: boolean): BandTex;
};
/** The part of the engine's mask filter the see-through masks reach: the picture it draws the mask into (a texture and a framebuffer it makes on its first draw), and whether it draws it again. */
type MaskCtl = { _dynamicTexture: Phaser.Textures.DynamicTexture | null; autoUpdate: boolean; needsUpdate: boolean };
/** The grass masks' filters have `autoUpdate` off and are drawn only when told: when the canvas was sent or its place on the filter moved (`changed`), or when the filter's picture is another one or another size than last seen. A sprite not drawn keeps the flag. */
function tellMask(ctrl: unknown, changed: boolean): void {
  const c = ctrl as MaskCtl & { was?: Phaser.Textures.DynamicTexture; wasW?: number; wasH?: number };
  const t = c._dynamicTexture;
  if (changed || (c.was && t && (t !== c.was || t.width !== c.wasW || t.height !== c.wasH))) c.needsUpdate = true;
  if (t) {
    c.was = t;
    c.wasW = t.width;
    c.wasH = t.height;
  }
}
/** Whether two masks' rows are the same picture. */
function sameRows(a: Int32Array, b: Int32Array): boolean {
  if (a.length !== b.length) return false;
  for (let c = 0; c < a.length; c++) if (a[c] !== b[c]) return false;
  return true;
}
/** The see-through masks' textures kept for the next mask of the size: of one size at most what fits SEE_TEX_SIZE_BYTES (and SEE_TEX_MAX, and at least 2), and SEE_TEX_BYTES in all (a crown's bucket is 128 px steps: a 256 x 384 texture is 0.4 MB). A walk drops and takes a dozen small masks in a window, so the cap of a small size is high. */
const SEE_TEX_MAX = 16;
const SEE_TEX_SIZE_BYTES = 1024 * 1024;
const SEE_TEX_BYTES = 24 * 1024 * 1024;
/** Each crown size is warmed to this many textures at least (or its cap, when smaller): a first walk through a thicket needs more masks of a small size than the valley has crowns of it. */
const SEE_TEX_WARM_MIN = 8;
/** One warm texture is made in this many standing frames (its framebuffer is 8 to 16 ms of the frame). */
const SEE_TEX_WARM_EVERY = 3;
const seeTexCap = (bytes: number): number => Math.max(2, Math.min(SEE_TEX_MAX, Math.floor(SEE_TEX_SIZE_BYTES / bytes)));
/** Phaser's pool of framebuffers, keyed by exact size (renderer.drawingContextPool) */
type CtxPool = { setMaxAge(ms: number): void; get(w: number, h: number): { release(): void } };
type BandTex = { flipY: boolean; pma: boolean; width: number; height: number; pixels: unknown; update(...a: unknown[]): void; generateMipmap(): void; destroy(): void };
export interface PaintedHour {
  L: [number, number];
  elev: number;
  amb: [number, number, number];
  sun: [number, number, number];
  /** the shadow's lean and length (the placer's sl and sq) */
  sl: number;
  sq: number;
  /** how much of the sun a shadow takes */
  al: number;
  wall: number;
  spec: number;
}

/** A row of a world's light table (painted-light.json): the hour's fields at a minute of the day, how it was made, whether the sun is up, and the evening's two small numbers that were constants of the engine */
export interface LightRow extends PaintedHour {
  minute: number;
  state: 'tuned' | 'untuned' | 'proposal' | 'tuned on the column 12.11';
  sunUp: boolean;
  /** the share of the sun moved into the ambient (the evening's fill) and the lamp's loss (was FILL x evening and SHIFT x evening) */
  fill: number;
  shift: number;
  /** the depth of the cover's shade at this hour (the power the shadow's tint is taken to, painted-cover.ts `coverDeep`); none: the engine's rule of the sun's height. The painted hour of a world names the number that gives the painting's own floor back. */
  cover?: number;
  /** the warmth of the shadows at this hour (private #44 B, rule L3): per channel, what a full shadow's tint is multiplied by, so a sunset's shadow turns red-brown instead of cool. Read only by the shadow's tint (`shadeTint`, and `leafShadeTint`, which stops a leaf's red at its green), never by the ambient (V5c: warming the ambient broke the water's hue). none: [1, 1, 1] */
  warm?: [number, number, number];
  /** the valley's mist as the screen shows it at this hour, its lit side and its shade, 0..1 (mist-form.ts `mistTonesAt`); none: worked out from the row's own light */
  mist?: { light: [number, number, number]; shade: [number, number, number] };
  /** what the day's light gives back to the still water at this hour, per channel, in place of `waterHoldTwilight` (look.ts); the night's own hold stays worked out beside it. none: worked out from the row's own light */
  waterTwilight?: [number, number, number];
  /** the wind at this hour, a column per season: [x, y, speed (tiles a second), k] (wind.ts); none: the engine's own */
  wind?: Record<string, [number, number, number, number]>;
}

export interface Lit {
  amb: [number, number, number];
  sun: [number, number, number];
  L3: [number, number, number];
  elev: number;
  sl: number;
  sq: number;
  al: number;
  wall: number;
  spec: number;
  fill: number;
  shift: number;
  /** the cover shade's depth now when a row of the table names one, else none (the rule of the sun's height) */
  cover?: number;
  /** the shadow's warmth now (the table's `warm`, [1, 1, 1] when a row names none) */
  warm: [number, number, number];
  /** the still water's twilight hold now when a row beside this minute names one, else none (worked out from the light: waterstill.ts `stillLightOf`) */
  waterTwilight?: [number, number, number];
  /** the wind now (the table's `wind`, its season column) */
  wind: Wind;
}

export interface PaintedObject {
  i: number;
  kind: string;
  x0: number;
  y0: number;
  fx: number;
  fy: number;
  w: number;
  h: number;
  /** its place on the sheet */
  sx: number;
  sy: number;
  river: boolean;
  /** a part of the wood's mass cut by ground line: treated as the mass (no shadow of its own), see isMassPiece */
  masspart?: boolean;
  /** a building, ruin or arch that can be entered: the scene px of its door (W5); `closed` is a roofed body named by the card, which nothing enters */
  door?: [number, number];
  closed?: boolean;
}

export interface PaintedScene {
  id: string;
  cell: number;
  cols: number;
  rows: number;
  width: number;
  height: number;
  hours: Record<'1300' | '1730', PaintedHour>;
  /** the world the land belongs to: its light table in painted-light.json (a scene without one is the river's) */
  hourset?: string;
  cells: string[];
  /** the trunk feet that refuse the body at art-pixel precision: [x, y, r] in scene px, one per tree (walking.ts Disc). A land without the field walks on its cells alone; with it, a wood's cells are open and each trunk is a disc. */
  feet?: [number, number, number][];
  sheet: { w: number; h: number };
  objects: PaintedObject[];
  /** the join's foot-line map (footline.png: red the high byte, green the low byte of each pixel's foot row), when the mount has one: the figure's depth against the mass is then tested per pixel */
  footline?: { w: number; h: number; max: number; probe: [number, number, number] };
  river: { sLength: number; width: number; sTop: number; nTop: number };
  /** order v11, optional: the land's own word on how deep its water runs, a factor on the geometry's depth (waterfield.ts RAMP): below 1 shallower, above 1 deeper; absent = 1 */
  water?: { slope?: number };
  /** the land's units when it streams (written by the exporter); absent for a land laid whole */
  tiles?: PaintedTiles;
}

/** A tree to fell: the drawing it stands in grown, the one it wears now and its stump's, by the kit's own names. */
interface Tree extends Waits {
  readonly img: Phaser.GameObjects.Sprite;
  readonly grown: string;
  ref: string;
  readonly stump: string | undefined;
}

interface TreeCopy {
  readonly t: Tree;
  readonly ref: string;
  readonly stump: boolean;
  readonly key: string;
  readonly slice: CopySlice<string>;
  ms: number;
}

interface WorldShape extends Phaser.Scene {
  /** the drawing she stands in the way she faces, undefined for a look without one or before it is here (world.ts) */
  restStand(s: unknown): { key: string } | undefined;
  /** the rows whose grade the frame goes through now, the day's own evening's (world.ts); absent until it has chosen them */
  readonly gradedRows?: readonly GradedRow[];
  player: Phaser.GameObjects.Sprite;
  body: { x: number; y: number; walked: number; moving: boolean; place(t: readonly [number, number]): void };
  noCast: Set<Phaser.GameObjects.GameObject>;
  /** the tiles of the land's doors into a room (world.ts roomDoorTiles); absent on a scene without rooms */
  roomDoorTiles?(): readonly (readonly [number, number])[];
  /** lights the windows that follow the one who lives there (world.ts lightHomes): asked once as the windows are made */
  lightHomes?(): void;
  /** the night pool laid her contact shade (world.ts herPoolContact): her day's patch is off then; absent on a scene without the pool */
  readonly herPoolContact?: boolean;
  /** while a gait's sheet shows, and while a step's lift runs out after it: how far under her place the ground she stands on lies, world units (world.ts gaitBelow); undefined on every other sheet, absent on a scene without gaits */
  gaitBelow?(): number | undefined;
  /** the kit's trees, plants and stones as they stand (world.ts buildNodes); absent on a scene without them */
  readonly nodes?: ReadonlyMap<string, Phaser.GameObjects.Sprite>;
  /** a sheet's alpha that lies in memory already (world.ts sheetAlpha); absent on a scene that reads none */
  sheetAlpha?(key: string): { alpha: Uint8Array; aw: number; ah: number } | undefined;
  /** the trees one can fell among `nodes`; absent on a scene without them */
  readonly fellTrees?: ReadonlySet<Phaser.GameObjects.Sprite>;
  /** the tree the axe works on now (world.ts); absent on a scene without work */
  felling?(): string | undefined;
  treeNormal?(key: string, immediate: boolean, waitedMs: number): boolean;
  queueTreeNormal?(ref: string): void;
  dropNormal?(key: string): void;
  /** false while the world is still built in slices behind the title (world.ts); absent on a scene that is built in one go */
  readonly built?: boolean;
  /** the lowest row she may sort at now (world.ts sortPlayer): under the foot of a trunk she stands behind; absent on a scene without trunks */
  readonly sortCap?: number;
  /** the row she is not drawn from, behind a kit piece's ragged foot (world.ts sortPlayer); absent on a scene without kit pieces */
  readonly footCut?: number | undefined;
  /** the images of the people standing in the world (world.ts buildNpcs): each gets the figure's edge. Absent on a scene without them. */
  people?: readonly (Phaser.GameObjects.Image | Phaser.GameObjects.Sprite)[];
  /** the tool drawn in her hand now (world.ts). Absent on a scene without one. */
  readonly heldTool?: Phaser.GameObjects.Sprite;
  /** true from a fall's first frame to the wake in town: the fall crops the figure itself (world.ts fallDown). Typed from the scene's own private field, so a rename there fails the type check here. */
  falling?: WorldScene['falling'];
  veil?: Phaser.GameObjects.Container;
  /** the hour's dark, 0 by day to 1 (world.ts) */
  readonly darkness: number;
  /** how dark it stands at a fire: the hour's shade, or a storm's by day */
  readonly fireDark: number;
  /** what the air rises from in the world: fires, the camp fire and quest targets (world.ts) */
  airSources(into?: AirSource[]): AirSource[];
  fireSmokeTime(time: number): number;
  /** the one layer the moments play through (world.ts); absent on a scene without it */
  effects?: Pick<import('./effect-layer').EffectLayer, 'thrower' | 'ringer'>;
  /** where leaves and butterflies are born: the grove's and the meadow's tiles in view (world.ts) */
  airZones(): AirNow['zones'];
  /** the rain's strength now, 0 on a dry day, in a room or with motion off, and the mark a drop leaves at a world point (world.ts) */
  rainAir(): number;
  readonly weatherHush?: number;
  /** the clock and a day's rain strength, for the wet ground (world.ts) */
  rainTick(): number;
  rainOn(day: number, x: number, y: number): readonly Fall[] | undefined;
  /** the game's own numbers: the day's length */
  readonly b: Bundle;
  /** the level of the drops told to the rain sound each frame, -1 when none fall (world.ts) */
  hearRain(level: number, strength?: number): void;
  rainKindAt(x: number, y: number): import('./rain').Landing | undefined;
  /** the night pool's lights as laid last frame (world.ts) */
  rainLights(): readonly import('./painted-rain').RainLight[];
  /** the room a door opened on, while one is open */
  readonly room: unknown;
  /** whether a room hides the valley, so its shadows and night pool stand still (world.ts) */
  readonly valleyRests?: boolean;
  lights: Phaser.GameObjects.LightsManager;
  cast?: {
    add(image: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, layer: 'under' | 'standing', mode: 'drawn' | 'rest' | 'moving', body?: boolean, rest?: import('./cast').Rest): { castless?: readonly import('./cast').CastBox[] };
    multiply?: { tint: number; blur: number; lift?: import('./cast-layer').ShadowLift; day?: (minute: number) => number };
    /** the one flat shadow of 20.10, for a measure's before (`hold=flatcast`) */
    flat: boolean;
    weaken?: (x: number, y: number) => number;
    canvasBox(): { x: number; y: number; w: number; h: number } | undefined;
    /** the caster an image was registered as (a streamed land's leaning piece turns to its rest frame once its unit's wind is baked) */
    of(image: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite): { mode: 'drawn' | 'rest' | 'moving'; feetHid?: boolean; rise?: number; growthScale?: number; growthAt?: [number, number]; rest: import('./cast').Rest } | undefined;
    /** each moving caster's own shadow as it shows now (the figure's and the animals', for the walls over them) */
    eachOwnShadow(fn: (caster: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, shadow: Phaser.GameObjects.Image) => void): void;
    version: number;
  };
}

interface SessionShape {
  pos: [number, number];
  tick: number;
  facing: string;
  state: { player: { at: [number, number]; race?: string } };
  report: (at: readonly [number, number], again?: boolean, gait?: never) => void;
}

/** the hours the standard was lit at, in minutes of the day */
const NOON = 780;
const EVENING = 1050;

/**
 * The figure's contact patch (DECISIONS 2026-10-18, shadows C): an ellipse under the feet in the shadow's ink, multiplied in, so the figure
 * stands on the ground and not over it. Art pixels. Shape 13 x 3 (rx 6, ry 1), centred on the drawn feet; the strength follows the ground:
 * the band under the feet is aimed at the ring's median L* minus `aim`, nothing is drawn where the ground is already `skip` under the ring,
 * `alpha` is the clamp (figure presence, step A, 11.11).
 */
const CONTACT = { rx: 6, ry: 1, alpha: 0.75, tint: 0x1b1a2e, dy: 1.5, adapt: 1, aim: CONTACT_AIM_L, skip: 8, cover: 0.7 };
/** the ring round the figure the patch is measured against, in art pixels (one figure height) */
const CONTACT_RING = FIGURE_ART_H;
/** An object drawn in front of the figure counts as covering it when this many of her silhouette's sample points (SEE_SAMPLE) lie on its opaque pixels (see-through) */
const SEE_THROUGH = { cover: 2 } as const;
/** A bush parts for her while her feet are within this many world px of its foot row, and she is about this many world px wide (half of it, each side). */
const PART_BAND = 5;
const PART_FIG_HALF = 2;
/**
 * See-through follows the figure (figure presence, S1-S4, M1): an object in front of the figure is thinned only inside a capsule that is the
 * figure's own size (`figW` x `figH` art px) grown by `grow` art px (3 first; 1 is the widest that keeps M1 under 20,000: 22.7k, 21.0k, 19.3k at old wood 6-10) on every side, taking `fade` of the object there, then falling off on a
 * straight ramp `edge` art px wide to nothing (0.95 over 8.5 px is 11.2 percent per art px; a 4 px edge would step 24 percent, which S2 refuses).
 * The mask is a filter of the object's own sprite, only while it covers the figure, centred on the figure's middle so a walking figure carries it.
 * History: a round of radius 46 with a flat middle of 23 art px (11.11 19:40) showed as a pale oval of rock twice the figure's width at high rock 10-2. */
const SEE_LOCAL = { fade: 0.95, figW: 15, figH: 52, grow: 1, edge: 8.5, ms: 150 } as const;
/**
 * The figure's own drawn height (rows of its idle sheet, the median over the frames) that SEE_LOCAL's figW x figH, the halo's shape and the cover
 * points were tuned at: the slim sheet re-drawn to the game's height (the stand-in scenes at 0.55 draw 52). A scene's sheet can be drawn at another
 * height (the look lane's unscaled export is 93); every one of those numbers then scales by drawn / this, so the window lies on the figure as drawn
 * in that scene (2026-11-12, the strip 2c: a 52 px window on a 93 px figure left her head and chest under the crown). At the tuned height the scale is 1.
 */
const FIG_REF_ROWS = 52;
/** Her front windows: the box round the drawn figure (art px: width, room above and below the figure) and the slack a window keeps round that box so walking does not cut it again at every step. */
/** how far (art px) beside a low bush's box her foot is still counted as beside it, not in it: her body's half width plus a step */
const LOW_REACH = 16;
/** how far under her depth the lowest thing that follows her sits (her contact shadow at 0.6; the rim copies at 0.5): a bush she stands in front of sorts under all of it */
const STACK_UNDER = 0.65;
/** world px of room round the camera's view for a window to count as seen (the view is last frame's; a run moves the camera a few px a frame) */
const VIEW_MARGIN = 16;
/** how long the grass catches up without its usual waits after the valley was hidden behind a room, ms */
const BACK_MS = 1500;
/** slots of the view the grass tints again a frame then: while the room still covers the valley, and once it shows (a frame otherwise takes one; some 200 lie in a view of 1920 x 1080) */
const HURRY_COVERED = 12;
const HURRY_SHOWN = 4;
const FRONT_BOX = { w: 48, pad: 6, slack: 14 } as const;
/** the spacing (art px) of the points on her drawn silhouette that decide whether a piece in front covers her, and how many of them it must lie on (the old fifteen
 * points on a 3 x 5 grid left a piece over her chest at 2 points, and the window shut: old wood 12,6 on bar V). */
const SEE_SAMPLE = 3;
/** a blade's bend away from the walker: the ellipse it reaches (scene px), how fast it goes over and how fast it comes back (s) */
const BEND = { rx: 64, ry: 40, over: 0.07, back: 0.2 } as const;
/** a shadow takes this much of the sway off a blade, at most */
const SHADE_SWAY = 0.6;

export { gust, leanNow, leanSignal };

/** how often, ms, the grass may be lit anew by the wet ground under it */
const WET_GRASS_MS = 8000;
const packRgb = (c: readonly number[]): number =>
  (Math.round(Math.min(1, Math.max(0, c[0]!)) * 255) << 16) | (Math.round(Math.min(1, Math.max(0, c[1]!)) * 255) << 8) | Math.round(Math.min(1, Math.max(0, c[2]!)) * 255);

/** The in-memory land: the valley's map widened by a strip east of it holding the scene's cells, one solid tile all around. */
function widen(raw: MapDef, scene: PaintedScene, link = false): { map: MapDef; x0: number; y0: number } {
  const ring = 1;
  const x0 = raw.width + ring;
  const y0 = ring;
  const width = x0 + scene.cols + ring;
  const row = (y: number): string => {
    let s = '';
    for (let x = raw.width; x < width; x++) {
      const inside = x >= x0 && x < x0 + scene.cols && y >= y0 && y < y0 + scene.rows;
      // '^' is plain grass that blocks: under the picture neither water nor forest draws anything of its own
      s += inside && walkableCell(scene.cells[y - y0]?.[x - x0]) ? '.' : '^';
    }
    return s;
  };
  const map: MapDef = { ...raw, width, ground: raw.ground.map((r, y) => r + row(y)) };
  if (raw.levels) map.levels = raw.levels.map((r) => r + '0'.repeat(width - raw.width));
  const way = link ? linkOf(raw, scene) : undefined;
  if (way) {
    // the cut: path tiles at ground level through the hills and the ring, and open cells from the scene's west edge to the arrival cell (a forest edge the walk map closed)
    const put = (rows: string[] | undefined, x: number, y: number, ch: string): void => {
      const r = rows?.[y];
      if (rows && r !== undefined) rows[y] = r.slice(0, x) + ch + r.slice(x + 1);
    };
    const ground = [...map.ground];
    const levels = map.levels ? [...map.levels] : undefined;
    for (const [x, y] of way.cut) {
      put(ground, x, y, ':');
      put(levels, x, y, '0');
    }
    map.ground = ground;
    if (levels) map.levels = levels;
  }
  return { map, x0, y0 };
}

/**
 * The river, built in layers from code (the owner's method, 9.11): the bake (water-layers) gives depth, a neutral bed, the colour and
 * opacity of the water by depth from this land's painted river, and what is mirrored in it; here they are put together, moved along
 * the course (s along the river, n across it; two phases on a cycle, each new cycle a fresh slice of the 25.10 layers, so nothing
 * comes back), and lit by the one sun. `uStage` stops the build at a layer: 1 depth, 2 bed, 3 colour, 4 reflection, 5 motion, 6 light.
 */
const WATER_FS = `
#pragma phaserTemplate(shaderName)
precision highp float;
uniform sampler2D uD;
uniform sampler2D uBed;
uniform sampler2D uS;
uniform sampler2D uN;
uniform sampler2D uRefl;
uniform sampler2D uLut;
uniform sampler2D uTiles;
uniform sampler2D uShade;
uniform vec2 uSize;
uniform vec3 uTint;
uniform vec3 uReflTint;
uniform vec3 uSun;
uniform float uFade;
uniform float uSpec;
uniform float uTime;
uniform float uSTop;
uniform float uNTop;
uniform float uStage;
uniform vec3 uMeans;
uniform vec2 uWindDrift;
uniform float uSparkle;
uniform float uWarm;
uniform vec2 uL;
varying vec2 outTexCoord;
const float SIZE = 128.0;
const float SD0 = 0.081; // the spread of the 25.10 ripple layer, so that a ripple has a size of its own
float h1(float n) { return fract(sin(n * 91.7) * 43758.5453); }
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float bounce(float v) { return abs(mod(v, 2.0 * SIZE - 2.0) - (SIZE - 1.0)); }
float fetch(float layer, vec2 i) {
  return dot(texture2D(uTiles, (vec2(bounce(i.x) + layer * SIZE, bounce(i.y)) + 0.5) / vec2(3.0 * SIZE, SIZE)).rgb, vec3(0.3, 0.59, 0.11));
}
float tile(float layer, vec2 uv) {
  vec2 i = floor(uv);
  vec2 f = fract(uv);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(fetch(layer, i), fetch(layer, i + vec2(1.0, 0.0)), f.x), mix(fetch(layer, i + vec2(0.0, 1.0)), fetch(layer, i + vec2(1.0, 1.0)), f.x), f.y);
}
/** One layer carried along the course: two phases half a cycle apart, each restarting on a fresh slice; the mean is kept and the contrast held through the blend. */
float flow(float layer, vec2 q, float speed, float cycle, float seed, vec2 scale, float mean) {
  float ca = uTime / cycle + seed;
  float cb = ca + 0.5;
  float pa = fract(ca);
  float pb = fract(cb);
  float ia = floor(ca) + seed * 17.0;
  float ib = floor(cb) + seed * 17.0 + 0.5;
  vec2 ja = vec2(h1(ia), h1(ia + 3.1)) * 254.0;
  vec2 jb = vec2(h1(ib), h1(ib + 3.1)) * 254.0;
  float a = tile(layer, vec2(q.x - speed * pa * cycle, q.y) * scale + ja);
  float b = tile(layer, vec2(q.x - speed * pb * cycle, q.y) * scale + jb);
  float wa = 1.0 - abs(2.0 * pa - 1.0);
  float wb = 1.0 - wa;
  return mean + (wa * a + wb * b - mean) / sqrt(wa * wa + wb * wb);
}
const float TAU = 6.2831853;
vec2 rot(vec2 v, float a) { float c = cos(a); float s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }
/** The course-free twin of flow(): one layer carried along a drift (px a second), two phases half a cycle apart, each restarting on a fresh slice. */
float flowD(float layer, vec2 q, vec2 drift, float cycle, float seed, float scale, float mean) {
  float ca = uTime / cycle + seed;
  float cb = ca + 0.5;
  float pa = fract(ca);
  float pb = fract(cb);
  float ia = floor(ca) + seed * 17.0;
  float ib = floor(cb) + seed * 17.0 + 0.5;
  vec2 ja = vec2(h1(ia), h1(ia + 3.1)) * 254.0;
  vec2 jb = vec2(h1(ib), h1(ib + 3.1)) * 254.0;
  float a = tile(layer, (q - drift) * scale + ja);
  float b = tile(layer, (q - drift) * scale + jb);
  float wa = 1.0 - abs(2.0 * pa - 1.0);
  float wb = 1.0 - wa;
  return mean + (wa * a + wb * b - mean) / sqrt(wa * wa + wb * wb);
}
/**
 * Standing water, one rule for every land (no course, so no s and n): two ripple layers carried by two winds a third of a turn apart (each on fresh
 * slices, so nothing comes back and nothing pulses in place), the depth a gradient from the bank (light shallows, darker middle), the foam line
 * breathing on a swell that rolls along the shore, a wet band behind it, the bed seen through the ripples about a pixel, the hour's glitter and its
 * warm road toward the sun. Toward an open edge of the frame (no bank there) the depth is the deep kind and no foam lies along the edge.
 */
vec3 standing(vec2 p, vec3 dv, float t) {
  float sd = dv.g * 255.0 / 4.0;
  vec2 drift = uWindDrift * vec2(1.0, -1.0) / (2.5 * 0.594 * 64.0);
  vec2 D1 = drift * 9.5;
  vec2 D2 = rot(drift, 1.75) * 7.0;
  float r1 = (flowD(0.0, p, D1, 3.4, 0.13, 0.85, uMeans.x) - uMeans.x) / SD0;
  float r2 = (flowD(0.0, p, D2, 4.4, 0.57, 0.50, uMeans.x) - uMeans.x) / SD0;
  float surf = 0.8 * r1 + 0.6 * r2;
  vec2 pb = p + vec2(r1, r2) * 1.5 * (1.0 - 0.5 * t);
  float b0 = texture2D(uBed, pb / uSize).r;
  float bl = 0.25 * (texture2D(uBed, (pb + vec2(4.0, 0.0)) / uSize).r + texture2D(uBed, (pb - vec2(4.0, 0.0)) / uSize).r + texture2D(uBed, (pb + vec2(0.0, 4.0)) / uSize).r + texture2D(uBed, (pb - vec2(0.0, 4.0)) / uSize).r);
  float bed = bl + (b0 - bl) * mix(1.0, 0.12, smoothstep(0.12, 0.65, t));
  float tr = texture2D(uD, pb / uSize).r;
  float cell = (tr * 255.0 + 0.5) / 256.0;
  vec3 tint = texture2D(uLut, vec2(cell, 0.75)).rgb;
  float opacity = texture2D(uLut, vec2(cell, 0.25)).r;
  vec3 c = vec3(bed) * (1.0 - opacity) + tint * opacity;
  c += surf * 0.1 * (0.6 + 0.4 * t);
  // depth as a gradient from the bank: the first dozen px are shallows, in the land's own lightest water, and the middle goes darker with the depth
  vec3 shallowC = texture2D(uLut, vec2(0.01, 0.75)).rgb;
  // toward the frame's edge the water has no shore of its own (an open sea runs past it): no shallows, no foam, no wet band within the edge's strip
  float db = min(min(p.x, uSize.x - p.x), min(p.y, uSize.y - p.y));
  float openEdge = smoothstep(14.0, 34.0, db);
  float shallow = (1.0 - smoothstep(0.0, 14.0, sd)) * openEdge;
  c = mix(c, shallowC * 1.05, shallow * 0.4);
  c *= 1.0 - 0.2 * smoothstep(0.3, 1.0, t);
  // what stands over the water is mirrored in it, the mirror moved by the ripples and torn along a travelling wave
  vec2 ruv = (p + vec2(r1, r2) * 3.0) / uSize;
  float a = texture2D(uD, ruv).b;
  if (a > 0.003) {
    float tear = smoothstep(0.28, 0.72, 0.5 + r2 * 0.26 + 0.2 * sin(dot(p - 6.0 * drift, vec2(0.06, 0.7))));
    c = mix(c, texture2D(uRefl, ruv).rgb * uReflTint, a * (0.35 + 0.65 * tear));
  }
  c *= uTint;
  float shade = texture2D(uShade, (p + vec2(r1, r2)) / uSize).a;
  c *= 1.0 - uFade * shade;
  // the sun's road: across the frame toward the sun, glitter in it and a warm band at a warm hour
  vec2 pn = (p - 0.5 * uSize) / uSize.y * vec2(1.0, -1.0); // the quad's y runs up, the sun's direction is y down (flipped 16.11 with the water switches)
  vec2 Ls = normalize(uL);
  float perp = pn.x * Ls.y - pn.y * Ls.x;
  float road = exp(-pow(perp / 0.32, 2.0)) * (0.55 + 0.45 * smoothstep(-0.6, 0.6, dot(pn, Ls)));
  vec2 DS = drift * 8.5;
  float l1 = flowD(2.0, p, DS, 3.7, 0.31, 1.0, uMeans.z);
  float fca = uTime / 6.0 + 0.37;
  float fpa = fract(fca);
  float fpb = fract(fca + 0.5);
  vec2 qa = p - DS;
  vec2 qb = p - DS;
  vec2 ida = floor(qa * 0.25) + vec2(floor(fca) * 7.3, 0.0);
  vec2 idb = floor(qb * 0.25) + vec2((floor(fca + 0.5) + 0.5) * 7.3, 3.0);
  float fa = pow(max(0.0, sin(uTime * 1.2 + qa.x * 0.045 + qa.y * 0.02 + 6.28 * h2(ida))), 6.0);
  float fb = pow(max(0.0, sin(uTime * 1.2 + qb.x * 0.045 + qb.y * 0.02 + 6.28 * h2(idb))), 6.0);
  float fwa = 1.0 - abs(2.0 * fpa - 1.0);
  float flash = fwa * fa + (1.0 - fwa) * fb;
  float g = clamp((l1 - 0.42) * 2.5, 0.0, 1.0) * (0.12 + 0.88 * flash);
  float pca = uTime / 4.0 + 0.61;
  float ppa = fract(pca);
  float ppb = fract(pca + 0.5);
  vec2 ra = p - DS;
  vec2 rb = p - DS;
  vec2 ca_ = floor(ra / 3.0) + vec2(floor(pca) * 5.1, 0.0);
  vec2 cb_ = floor(rb / 3.0) + vec2((floor(pca + 0.5) + 0.5) * 5.1, 2.0);
  float cka = uTime * 0.55 + h2(ca_) * 7.0;
  float ckb = uTime * 0.55 + h2(cb_) * 7.0;
  float pta = step(1.0 - (0.006 + 0.04 * uSparkle), h2(ca_ + floor(cka) * 3.7)) * step(length(fract(ra / 3.0) - 0.5), 0.26) * sin(3.14159 * fract(cka));
  float ptb = step(1.0 - (0.006 + 0.04 * uSparkle), h2(cb_ + floor(ckb) * 3.7)) * step(length(fract(rb / 3.0) - 0.5), 0.26) * sin(3.14159 * fract(ckb));
  float pwa = 1.0 - abs(2.0 * ppa - 1.0);
  float point_ = (pwa * pta * pta + (1.0 - pwa) * ptb * ptb) * clamp((l1 - 0.25) * 4.0, 0.0, 1.0);
  float mean3 = (uSun.x + uSun.y + uSun.z) / 3.0;
  vec3 glint = vec3(mean3) + (uSun - vec3(mean3)) * 0.25;
  float dim = 1.0 - 0.8 * uFade / 0.45 * shade;
  c += (g * uSparkle * (0.5 + 2.2 * road) + point_ * (0.35 + 1.6 * uSparkle) * (0.4 + 0.9 * road)) * glint * dim;
  // the warm road is the light's colour laid on the water by multiplication, so the water's own hue family stays (a dark brown water never turns orange)
  c *= 1.0 + (uSun / max(max(uSun.x, uSun.y), uSun.z) - 1.0) * uWarm * road * 0.3 * dim;
  c += uSun * uWarm * road * 0.03 * dim;
  // the foam line: a core always there, a lace outside it that comes in and goes out on a swell rolling along the shore, a wet band behind the lace
  float edge = ${FOAM.base.toFixed(3)} + ${FOAM.amp.toFixed(3)} * sin(TAU * (uTime / ${FOAM.period.toFixed(3)} + dot(p, vec2(1.0, 0.8)) * ${FOAM.wave.toFixed(4)}));
  float f = flowD(1.0, p, drift * 4.0, 4.6, 0.77, 1.0, uMeans.y);
  float holes = smoothstep(0.2, 0.8, 0.5 + (f - uMeans.y) / (2.0 * SD0));
  float lace = (1.0 - smoothstep(edge - 0.6, edge + 0.3, sd)) * (0.3 + 0.7 * holes);
  float core = 1.0 - smoothstep(0.7, 1.3, sd);
  float wet = smoothstep(edge, edge + 0.8, sd) * (1.0 - smoothstep(edge + 2.0, edge + 3.4, sd));
  c *= 1.0 - 0.16 * wet * openEdge;
  c = mix(c, vec3(0.9, 0.96, 0.94) * uTint, clamp(max(core * 0.75, lace * 0.85), 0.0, 0.85) * openEdge);
  return c;
}
void main () {
  vec2 p = floor(outTexCoord * uSize) + 0.5;
  vec2 uv = p / uSize;
  vec4 bedTex = texture2D(uBed, uv);
  if (bedTex.g < 0.5) { gl_FragColor = vec4(0.0); return; }
  vec3 dv = texture2D(uD, uv).rgb;
  float t = dv.r;
  if (uStage < 1.5) { gl_FragColor = vec4(vec3(1.0 - t), 1.0); return; }
  vec4 sf = texture2D(uS, uv);
  vec4 nf = texture2D(uN, uv);
  bool main_ = sf.b > 0.5;
  if (!main_) { gl_FragColor = vec4(standing(p, dv, t), 1.0); return; }
  float s = main_ ? (sf.r * 255.0 * 256.0 + sf.g * 255.0) / 65535.0 * uSTop : p.x;
  float n = main_ ? (nf.r * 255.0 * 256.0 + nf.g * 255.0) / 65535.0 * uNTop : p.y;
  float bank = main_ ? nf.b : 0.0;
  vec2 q = vec2(s, n);
  float live = uStage >= 4.5 ? 1.0 : 0.0;
  // the current: slow at the banks, about three times faster in the middle (measured on real rivers, 9.11); the same speed carries
  // every mark on the surface, so what is on the water moves along the course and is not a picture that changes colour
  float v = 22.0 * (0.25 + 0.75 * bank) * live;
  // ripples: the 25.10 layer stretched along the course, two sizes, each carried by the current and renewed from fresh slices
  float r1 = (flow(0.0, q, v, 4.2, 0.13, vec2(0.50, 1.20), uMeans.x) - uMeans.x) / SD0;
  float r2 = (flow(0.0, q, v * 0.85, 5.6, 0.57, vec2(0.90, 2.00), uMeans.x) - uMeans.x) / SD0;
  float surf = 0.62 * r1 + 0.45 * r2;
  // the bed is seen through the ripples: pushed about by them, and its fine detail goes with the depth (a deep bed shows only its tone)
  vec2 pb = p + vec2(r1, r2) * 3.0 * (1.0 - 0.5 * t) * live;
  float b0 = texture2D(uBed, pb / uSize).r;
  float bl = 0.25 * (texture2D(uBed, (pb + vec2(4.0, 0.0)) / uSize).r + texture2D(uBed, (pb - vec2(4.0, 0.0)) / uSize).r + texture2D(uBed, (pb + vec2(0.0, 4.0)) / uSize).r + texture2D(uBed, (pb - vec2(0.0, 4.0)) / uSize).r);
  float bed = bl + (b0 - bl) * mix(1.0, 0.12, smoothstep(0.12, 0.65, t));
  // the depth contours are seen through the same ripples, so they wobble along with them
  float tr = texture2D(uD, pb / uSize).r;
  if (uStage < 2.5) { gl_FragColor = vec4(vec3(bed), 1.0); return; }
  float cell = (tr * 255.0 + 0.5) / 256.0;
  vec3 tint = texture2D(uLut, vec2(cell, 0.75)).rgb;
  float opacity = texture2D(uLut, vec2(cell, 0.25)).r;
  vec3 c = vec3(bed) * (1.0 - opacity) + tint * opacity;
  c += surf * 0.05 * (0.6 + 0.4 * t) * live;
  // the reflection is carried by the same surface: moved by the ripple and torn across the flow
  vec2 ruv = (p + vec2(r1 * 4.5, r2 * 2.0) * live) / uSize;
  float a = texture2D(uD, ruv).b;
  if (a > 0.003 && uStage >= 3.5) {
    float tear = smoothstep(0.28, 0.72, 0.5 + r2 * 0.26 + 0.2 * sin(n * 0.7 + 0.06 * (s - 0.9 * v * uTime)));
    c = mix(c, texture2D(uRefl, ruv).rgb * uReflTint, a * (0.35 + 0.65 * tear));
  }
  c *= uTint;
  if (uStage >= 5.5) {
    float shade = texture2D(uShade, (p + vec2(r1, r2) * 2.0 * live) / uSize).a;
    c *= 1.0 - uFade * shade;
    // sparks: the bright flecks of the 25.10 light layer, carried and twinkling, the more the lower the sun
    float l1 = flow(2.0, q, v * 1.25, 3.7, 0.31, vec2(1.0), uMeans.z);
    float band = exp(-pow((p.x - 0.3 * uSize.x) / (0.34 * uSize.x), 2.0));
    // the twinkle rides the current too: two phases on a cycle, each on a fresh set of cells, so the cells keep their shape and nothing shears apart
    float fca = uTime / 6.0 + 0.37;
    float fpa = fract(fca);
    float fpb = fract(fca + 0.5);
    vec2 qa = vec2(q.x - v * 1.25 * fpa * 6.0, q.y);
    vec2 qb = vec2(q.x - v * 1.25 * fpb * 6.0, q.y);
    vec2 ida = floor(qa * 0.25) + vec2(floor(fca) * 7.3, 0.0);
    vec2 idb = floor(qb * 0.25) + vec2((floor(fca + 0.5) + 0.5) * 7.3, 3.0);
    float fa = pow(max(0.0, sin(uTime * 1.2 + qa.x * 0.045 + qa.y * 0.02 + 6.28 * h2(ida))), 6.0);
    float fb = pow(max(0.0, sin(uTime * 1.2 + qb.x * 0.045 + qb.y * 0.02 + 6.28 * h2(idb))), 6.0);
    float fwa = 1.0 - abs(2.0 * fpa - 1.0);
    float flash = fwa * fa + (1.0 - fwa) * fb;
    float g = clamp((l1 - 0.42) * 2.5, 0.0, 1.0) * (0.12 + 0.88 * flash);
    // and single points that fade in and out, each on its own slow clock; a new place every time it comes back. They ride the current as well
    // (two phases on a cycle, each on a fresh lattice), so a point travels along the course while it lives and does not blink in one place
    float pca = uTime / 4.0 + 0.61;
    float ppa = fract(pca);
    float ppb = fract(pca + 0.5);
    vec2 ra = vec2(q.x - v * 1.25 * ppa * 4.0, q.y);
    vec2 rb = vec2(q.x - v * 1.25 * ppb * 4.0, q.y);
    vec2 ca_ = floor(ra / 3.0) + vec2(floor(pca) * 5.1, 0.0);
    vec2 cb_ = floor(rb / 3.0) + vec2((floor(pca + 0.5) + 0.5) * 5.1, 2.0);
    float cka = uTime * 0.55 + h2(ca_) * 7.0;
    float ckb = uTime * 0.55 + h2(cb_) * 7.0;
    float pta = step(1.0 - (0.006 + 0.04 * uSpec), h2(ca_ + floor(cka) * 3.7)) * step(length(fract(ra / 3.0) - 0.5), 0.26) * sin(3.14159 * fract(cka));
    float ptb = step(1.0 - (0.006 + 0.04 * uSpec), h2(cb_ + floor(ckb) * 3.7)) * step(length(fract(rb / 3.0) - 0.5), 0.26) * sin(3.14159 * fract(ckb));
    float pwa = 1.0 - abs(2.0 * ppa - 1.0);
    float point_ = (pwa * pta * pta + (1.0 - pwa) * ptb * ptb) * clamp((l1 - 0.25) * 4.0, 0.0, 1.0);
    // a glint keeps the sun's brightness and a quarter of its colour: the low sun's full orange turned the river's hue 1.5 degrees off the standard at 17:30
    vec3 glint = vec3((uSun.x + uSun.y + uSun.z) / 3.0) + (uSun - vec3((uSun.x + uSun.y + uSun.z) / 3.0)) * 0.25;
    c += (g * uSpec * (0.5 + 2.2 * band) + point_ * (0.35 + 1.6 * uSpec) * (0.4 + 0.9 * band)) * glint * (1.0 - 0.8 * uFade / 0.45 * shade);
    // foam at the banks and round the things that stand in the water, in the holes of the 25.10 foam
    float foamd = dv.g * 255.0 / 4.0;
    float f = flow(1.0, q, v * 0.85, 4.6, 0.77, vec2(1.0, 1.3), uMeans.y);
    float holes = clamp((f - 0.28) * 1.9, 0.0, 1.0);
    float pulse = 0.65 + 0.35 * sin(0.03 * (s - v * uTime) + n * 0.09);
    float near = exp(-foamd / 3.2) * pulse;
    c = mix(c, vec3(0.86, 0.93, 0.9) * uTint, clamp(near * holes * 1.3, 0.0, 0.9));
  }
  gl_FragColor = vec4(c, 1.0);
}`;


interface Leaner {
  o: PaintedObject;
  spr: Phaser.GameObjects.Sprite;
  lean: number;
  shown: number;
  /** a leafy bush drawn in clumps (painted-clumps.ts): how many, and the mesh that draws them (painted-clump-mesh.ts) while the see-through does not need the sprite */
  clump?: { n: number; lean: number };
  mesh?: BushMesh;
  /** a bush she can walk into: its clumps' middles and half widths (world px) and the push each has now (painted-bush-part.ts) */
  part?: { clumps: PartClump[]; push: number[] }; // push in art px
  /** where it stands in world px: the wind is worked out only for a piece near the view (stepWind) */
  box: LeanBox;
  /** ground cover only: 0 where the foot stands on a wall or in water, how much of the sun is on it (1 to 1 - SHADE_SWAY), and its bend from the walker now (frames, signed) */
  cover?: { gate: number; shade: number; push: number };
}

/** A painted land cut into units by the exporter: tiles/index.json beside scene.json, and the same index in scene.json's `tiles`. */
export interface PaintedTiles {
  format: 1;
  unit: { w: number; h: number };
  grid: { cols: number; rows: number };
  units: (StreamUnitMeta & { pieces: number })[];
  /** per piece (the scene's objects by index): its unit's index in `units` and where it lies in that unit's sheet; null for a piece in no unit */
  pieces: ([number, number, number] | null)[];
  /** the still water the exporter baked; null for a land with no water, absent for a cut made before it */
  still?: { grid: { w: number; h: number }; seam: number; field: string; base: string; ramp: string; tone: string[] | null } | null;
  /** the canopy's cover masks the exporter baked (red the gate, green the rays' stop); null for a land with no canopy */
  cover?: { file: string; w: number; h: number } | null;
  /** the mist's baked noise tile, when present */
  fog?: { noise?: string };
  /** the meadow's mask per unit (255 on the plate pixels that move); absent on a scene baked before it: the meadow then holds still */
  grass?: { mask: string[] };
}

/** how long a streamed land waits after first light before its deferred work (the pieces' alpha, the wall shade) starts */
const SETTLE_MS = 1000;

/** the layers a streamed land leaves out of the boot: its units carry them */
const WHOLE_LAYERS = ['ground', 'ground-n', 'walls', 'walls-n', 'water-bed'];

/** the time each part of the per-frame work took (n, max and sum in ms), read by the rigs as window.__cost */
const COST: Record<string, { n: number; max: number; sum: number }> = ((globalThis as unknown as { __cost?: object }).__cost = {} as never) as never;
const SPIKES: [number, string, number][] = ((globalThis as unknown as { __spikes?: unknown }).__spikes = []) as never;
function timed<R>(name: string, fn: () => R): R {
  const t = performance.now();
  const r = fn();
  const d = performance.now() - t;
  const c = (COST[name] ??= { n: 0, max: 0, sum: 0 });
  c.n++;
  c.sum += d;
  if (d > c.max) c.max = d;
  // the rigs read the spikes (window.__spikes: when, what, how long) to match a long frame with the work in it
  if (d >= 3 && SPIKES.length < 600) SPIKES.push([t, name, Math.round(d * 10) / 10]);
  return r;
}

/** the time one frame may spend on a landing unit's work, in ms (PaintedMount.update) */
const FRAME_BUDGET_MS = 25;
/** the same while the camera moves (the walk): 8 ms, as the long frames of a seam were the last item that fitted under 25; the figure's own frame needs the rest */
const WALK_BUDGET_MS = 8;
/** how long the grass's worker may say nothing with a bake out before the blades are made on the main thread, in seconds that thread is free (its longest single step, a unit's shade, takes well under a second here) */
const GRASS_SILENCE_S = 20;
/**
 * The small budgets of `hold=smallbudget` (standing 4 ms, walking 2 ms: what is left of a 16.7 ms frame after the draw), for an A/B. Measured on a cross-valley walk (18.12):
 * no p99 gain, and a fresh unit's wind took 0.2 to 1.0 s longer from start to end, so it is not the default; the work has to leave the main thread before the budget can drop.
 */
const SMALL_FRAME_BUDGET_MS = 4;
const SMALL_WALK_BUDGET_MS = 2;
/** when a unit's wind starts and ends and when its wall shade lands (ms, what, unit), read by the rigs as window.__unitlog (at most 400 entries; a rig clears it with `length = 0` before its walk): how late a fresh unit's wind and shade show */
const UNIT_LOG: [number, string, string][] = ((globalThis as unknown as { __unitlog?: unknown }).__unitlog = []) as never;
const BUDGET: { frames: number; cut: number; cutWalk: number } = ((globalThis as unknown as { __budget?: object }).__budget = { frames: 0, cut: 0, cutWalk: 0 }) as never;

/**
 * B4b (private #44): a sprite with a filter draws it into a framebuffer of its own frame's size, and the context pool is keyed by that size, so every crown of a new size made a framebuffer (or resized an old one:
 * checkFramebufferStatus, 15 to 42 ms in the stutter walk's profile, h/prof-4b0). The filter's size is the next multiple of FILTER_BUCKET over the frame, by an even margin so the sprite stays on whole pixels in it,
 * and the sprite's focus moves the camera's origin with it (filter-bucket.ts). Returns the margin on each side (frame pixels) the mask's place must add. Held off by `nobucket4b`.
 */
const FILTER_BUCKET = 128;
/** whether the grass mask's columns are the frame's own (true) or the mirrored sprite's (false); read off a rig's still */
const GRASSCUT_FLIP_IN_FRAME = false;

/**
 * A mirrored sprite (flipX) with a filter is drawn through a filter camera whose horizontal zoom is negative, and a lit sprite reads that camera's `zoom` (the mean of both axes: 0 when mirrored)
 * as the scale of its light, so the sun fell out and the figure facing right came out at 0.62 of her brightness (measured 70.6 against 113.1). The camera is made to read the size of its zoom,
 * the sign stays in the camera's own matrix where the mirror is wanted.
 */
function mirrorSafe(s: Phaser.GameObjects.Sprite): void {
  const c = s.filterCamera as (Phaser.Cameras.Scene2D.Camera & { _zoomX: number; _zoomY: number; mirrorSafe?: boolean }) | undefined;
  if (!c || c.mirrorSafe) return;
  c.mirrorSafe = true;
  Object.defineProperty(c, 'zoom', {
    configurable: true,
    get(this: { _zoomX: number; _zoomY: number }) {
      return (Math.abs(this._zoomX) + Math.abs(this._zoomY)) / 2;
    },
    set(this: { _zoomX: number; _zoomY: number; dirty: boolean }, v: number) {
      this._zoomX = v;
      this._zoomY = v;
      this.dirty = true;
    },
  });
}
/** where the eight copies that make a figure's edge stand off it, world units: one art px */
const EDGE_OFFS: readonly (readonly [number, number])[] = [[-0.25, 0], [0.25, 0], [0, -0.25], [0, 0.25], [-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]];

/** B4c: the framebuffer warm-up starts at first light's settle, or this long after the mount when first light is not near (a walk that starts far from the valley) */
const WARM_AFTER_MS = 5000;
/** Milliseconds of a frame available to patch the forest floor after a tree falls or grows back. */
const FALL_COVER_MS = 3;
/** The most a frame spends making the named pieces' ground rows ahead of the night (stepLightRows). */
const ROWS_SLICE_MS = 1;
function bucketUp(n: number): number {
  const b = Math.ceil(n / FILTER_BUCKET) * FILTER_BUCKET;
  return b + ((b - n) & 1);
}
function bucketFilter(s: Phaser.GameObjects.Sprite | Phaser.GameObjects.Image): [number, number] {
  const w = s.width;
  const h = s.height;
  const W = bucketUp(w);
  const H = bucketUp(h);
  const base = Phaser.GameObjects.Sprite.prototype.focusFilters;
  s.focusFilters = function (this: Phaser.GameObjects.Sprite | Phaser.GameObjects.Image) {
    base.call(this);
    const fc = this.filterCamera;
    if (fc && (fc.width !== W || fc.height !== H)) {
      // the camera's origin moves with the bigger frame, or every sprite whose origin is not its middle (a crown's foot, the figure) is drawn off its place and clipped (filter-bucket.ts, DECISIONS 2026-12-12)
      const x = bucketCamera(this.x, fc.originX, w, W);
      const y = bucketCamera(this.y, fc.originY, h, H);
      this.setFilterSize(W, H);
      fc.setOrigin(x.origin, y.origin).centerOn(x.centre, y.centre);
    }
    return this;
  };
  return [(W - w) / 2, (H - h) / 2];
}

/** Another picture of the same size on a sprite: its origin and size stay (setTexture would set the frame's own pivot again). */
function wear(sprite: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, key: string, frame: string | number): void {
  sprite.texture = sprite.scene.sys.textures.get(key);
  sprite.setFrame(frame, false, false);
}

export class PaintedMount {
  readonly bundle: Bundle;
  readonly scene: PaintedScene;
  readonly base: string;
  readonly x0: number;
  readonly y0: number;
  readonly hold: Set<string>;
  readonly steps: { player: [number, number][] } = { player: [] };
  private world!: WorldShape;
  private session?: SessionShape;
  private sprites: Phaser.GameObjects.Sprite[] = [];
  private leaners: Leaner[] = [];
  /** what the wind step did (a counter for the rigs, `__painted.windWork`): frames stepped, leaners listed, those near the view, those whose frame was asked of the gust */
  readonly windWork = { frames: 0, listed: 0, near: 0, clumps: 0 };
  /** Main camera's latest render counts, for the rigs. */
  readonly offviewWork = { full: 0, walked: 0, submitted: 0, rebuilt: 0 };
  private offview?: ReturnType<typeof installPaintedOffview>;
  private covers: Leaner[] = [];
  private coverShadeAt = 0;
  private coverShadeVersion = -1;
  private sun?: Phaser.GameObjects.Light;
  private wallShade?: Phaser.GameObjects.Image;
  /** the cover's shade over a wood's floor (painted-cover.ts): its masks, the picture and the sun it was last baked for */
  private coverM?: CoverMasks;
  private origin: [number, number] = [0, 0];
  private standingField?: { data: Standing; ox: number; oy: number };
  /** the standing field is out of date (a unit's alpha arrived since it was made); stepStanding makes it again, in slices, and the old one serves meanwhile */
  private standingStale = false;
  /** when the camera last moved or a walk was last held (ms, holdsWalk): a land being walked gives a landing unit's work a small share of each frame, a land standing still a large one (budgeted) */
  private movedAt = -1e9;
  private camX = 0;
  private camY = 0;
  private standingJob?: Generator<void, void, void>;
  /** every standing piece's opaque pixels so far (1 a pixel): a unit's alpha is stamped into it when it arrives, and a pass takes a copy */
  private standingMask?: Uint8Array;
  /** where the mask changed since a pass last took it (a streamed unit's arrival changes only its own pieces' pixels); the next pass makes the field again only there */
  private standingDirty: Rect[] = [];
  /** a unit's pieces were dropped: the mask has to be made again from the pieces left, and the field over the whole land (a land laid whole stamps its pieces at its first pass) */
  private standingFull = false;
  /** the planes of the field served and of the one being made (taken in turn: the served one stays whole until the new one lands) */
  private standingSets: { mask: Uint8Array; nx: Int8Array; ny: Int8Array }[] = [];
  private standingTurn = 0;
  /** the blurs' scratch for a pass over a crop of the mask, grown to the largest crop and kept; a whole-land crop's is let go after its pass */
  private standingScratch?: RegionBuffers;
  private coverImg?: Phaser.GameObjects.Image;
  private coverTex?: Phaser.Textures.CanvasTexture;
  private coverTmp?: HTMLCanvasElement;
  private coverData?: Uint8ClampedArray;
  private coverSun = '';
  /** the cover's bake in the shade worker: which job is out and which ask waits behind it (CoverLink) */
  private coverLink = new CoverLink<CoverMasks>();
  private water?: Phaser.GameObjects.Shader;
  /** the still water of v10 (waterstill.ts): over the picture's own water, for a scene without a river course; the old layer is kept for a river's course */
  private still?: StillWater;
  private lit?: Lit;
  /** the cloud shade over the ground by day (painted-cloud-shade.ts); `hold=cloud` leaves it off */
  private cloudShade?: CloudShade;
  /** the shine of glass, metal and wet stone (painted-shine.ts) */
  private shine?: PaintedShine;
  /** the houses' lit windows by night (painted-windows.ts), from the openings of the pieces */
  private windows?: PaintedWindows;
  /** the doors that lead into a room, opening and closing (painted-doors.ts); made with the windows, once the pieces are sprites */
  doors?: PaintedDoors;
  /** the leaves' flicker (painted-flecks.ts) */
  private flecks?: PaintedFlecks;
  /** how dark a storm makes the day (storm-light.ts dayGloom), and the share it lights the lamps and the windows with; world.ts hands it over by `setSky` */
  storm = 0;
  private stormNext = 0;
  private movingSky = false;
  private skyShare = 1;
  private moonLift = 0;
  private stormLamps = 0;
  /** the share of direct sun the air leaves (air.ts `light`): 1 in a clear sky, the overcast floor under rain or fog; world.ts hands it over by `setSky` */
  private sunShare = 1;
  private clouds = true;
  private sunWeather = 1;
  /** what the clouds cut out of the shadows (cast-layer.ts ShadowLift): read from the cloud shade as it lies now */
  private readonly lift = {
    key: (): string => this.cloudShade?.liftKey() ?? '',
    paint: (ctx: CanvasRenderingContext2D, x: number, y: number, density: number): void => this.cloudShade?.paintLift(ctx, x, y, density),
    at: (x: number, y: number): number => LIFT * (this.cloudShade?.depthAt(x, y) ?? 0),
  };
  /** The view lattice of the valley field, shared by the CPU readers and the grass shaders. */
  readonly wind = new WindGrid(new WindField());
  windTexture?: WindTexture;
  private readonly windSample = windSample();
  private readonly windWeather: WindWeather = { strength: 0, direction: 0, gustiness: 0 };
  private readonly calmWeather: WindWeather = { strength: 0, direction: 0, gustiness: 0 };
  private readonly windTravel = new WindDrift();
  /** Accumulated drift, in land art px, for the mist, shade, water and smoke. */
  readonly windDrift: [number, number] = [0, 0];
  private windSource?: WindWeatherAt;
  private windRevision = 0;
  private windTime = 0;

  setWind(weather: WindWeather, source?: WindWeatherAt, revision = 0): void {
    Object.assign(this.windWeather, weather);
    this.windSource = source;
    this.windRevision = revision;
  }

  /** Public sampler for hair, cloth and smoke. Coordinates are art px from the land's corner. */
  at(x: number, y: number, out: WindSample): WindSample {
    return this.wind.at(x, y, out);
  }

  private readonly windInWorld = (x: number, y: number, out: WindSample): WindSample => this.windAtWorld(x, y, out);

  windAtWorld(x: number, y: number, out: WindSample): WindSample {
    return this.at((x - this.x0 * T) * ART, (y - this.y0 * T) * ART, out);
  }

  fireWindAtHeight(x: number, y: number, height: number): number {
    return windAtHeight(this.wind, (x - this.x0 * T) * ART, (y - this.y0 * T) * ART, height, this.windWeather.direction, this.windSample);
  }

  /** How hard it blows on the player. With the drawn wind held (reduced motion) the weather's own strength: the sound of a gale stays. */
  gustAtPlayer(): number {
    if (!RICH.motion || this.hold.has('wind')) return this.windWeather.strength;
    const { x, y } = this.world.body;
    return this.at(x - this.x0 * TILE_PX, y - this.y0 * TILE_PX, this.windSample).strength;
  }

  private stepWindField(time: number): void {
    const held = !RICH.motion || this.hold.has('wind');
    const seconds = this.grassClock ?? (this.session?.tick ?? time) / 1000;
    const view = this.world.cameras.main.worldView;
    const x = this.x0 * T, y = this.y0 * T;
    if (!held) {
      this.windSource?.(seconds, this.windWeather);
      this.windTravel.at(seconds, this.windWeather, this.windSource, this.windRevision);
      this.windDrift[0] = this.windTravel.x * FIGURE_ART;
      this.windDrift[1] = this.windTravel.y * FIGURE_ART * WIND_DEPTH;
    }
    this.windTime = seconds;
    this.wind.field.set(seconds, held ? this.calmWeather : this.windWeather, this.windTravel.x, this.windTravel.y, held ? undefined : this.windSource, this.windRevision, this.windTravel.breath);
    this.wind.build((view.x - x) * ART, (view.y - y) * ART, (view.right - x) * ART, (view.bottom - y) * ART);
    const renderer = this.world.game.renderer;
    if (renderer.type !== Phaser.WEBGL) return;
    if (!this.windTexture) {
      this.windTexture = new WindTexture(renderer as Phaser.Renderer.WebGL.WebGLRenderer, this.wind);
      this.world.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
        this.windTexture?.destroy();
        this.windTexture = undefined;
      });
    }
    this.windTexture.upload();
  }
  private litGraded?: readonly GradedRow[];
  private litMinute = -1;
  /** the light of the land's world, row by row over the day */
  private rows: LightRow[] = [];
  /** how much of each piece's foot lies in another piece's shadow (shadeObjects), which piece is the wood's mass, and the cast sun of the minute asked for last (castSun) */
  private shadeShare?: ShadeShare;
  private footGrowth?: Map<number, (Shape & { fx: number; fy: number }) | null>;
  private shadeMass?: boolean[];
  private readonly sunKept = new Kept<Sun>();
  private readonly noonKept = new Kept<readonly [number, number, number]>();
  private readonly lampsOnKept = new Kept<readonly [number, number, number]>();
  private readonly stormOnKept = new Kept<readonly [number, number, number]>();
  private readonly stormTopKept = new Kept<readonly [number, number, number]>();
  private tintOfWater: [number, number, number] = [1, 1, 1];
  private reflTint: [number, number, number] = [1, 1, 1];
  private sunOfWater: [number, number, number] = [1, 1, 1];
  private fadeOfWater = 0;
  private specOfWater = 0;
  private waterTime = 0;
  private readonly fogDrift: [number, number] = [0, 0];
  private sparkleOfWater = 0;
  private warmOfWater = 0;
  private sunDir: [number, number] = [-1, 0];
  private waterStage = 6;
  private readonly tileMeans: [number, number, number];
  private waterShade?: Phaser.Textures.CanvasTexture;
  private wallCanvas?: HTMLCanvasElement;
  private shadeAt = -1;
  private sheetAlpha?: Uint8ClampedArray;
  /** the sheet's normal map, read only for a land with a foot-line map (the front windows carry it) */
  private sheetNormal?: Uint8ClampedArray;
  /** the join's foot-line map decoded, when the mount has one and the lever `hold=nodepth` is not set (order 5): the mass is then drawn under the figure and cut over her per pixel */
  private footline?: FootLine;
  /** where the yards, the walls and the parts of some pieces meet the ground (painted-stand.ts), and those pieces drawn row by row by it (`?hold=nostand` leaves them whole) */
  private stands?: Stands;
  stand?: PaintedStand;
  /** how far the see-through has opened on each of them, 0 to 1 */
  private standSee = new Map<number, number>();
  private massObjs: PaintedObject[] = [];
  /** the windows of the mass drawn over the figure (by mass piece) and over each standing piece (by piece), see stepFront */
  private herCuts = new Map<number, FrontCut>();
  private pieceCuts: { cut: FrontCut; piece: PaintedObject }[] = [];
  private pieceCutsMade = false;
  /** pieces lower than half her height that sort by the bottom of their box (a low bush covers her feet while she stands in it), made once the figure's size is read */
  private lowDone = false;
  /** each low piece and each lying one with the depth it sorts at, its foot line when it lies, and whether it is sunk under her now */
  private lowList: { spr: Phaser.GameObjects.Sprite; o: PaintedObject; depth: number; under: boolean; line?: PieceHeight; floor?: number }[] = [];
  /** how far open the see-through window is in each of her front windows (by mass piece), and the capsule's pixels read once from its texture */
  private seeFront = new Map<number, number>();
  /** the pieces the land calls "rock" that are no stone, by scene number (see-waist.ts notStoneOf) */
  private notStone: ReadonlyMap<number, string> = new Map();
  private seeCaps = new Map<WindowSort, { key: string; data: Uint8ClampedArray; w: number; h: number }>();
  lowPieces = 0;
  /** the depth pass's counters: windows made and frames run (a rig reads them) */
  readonly depthCounters = { cuts: 0, frames: 0 };
  /** the front windows' CPU cost (cuts, ms cutting, ms uploading, bytes): a rig reads it and zeroes it */
  readonly frontStats = frontStats;
  /** a rig reads this: windows drawn, masks made since the start (a still view adds none) */
  depthReport(): { windows: number; masks: number; pieceWindows: number; frames: number } {
    let masks = 0;
    for (const c of this.herCuts.values()) masks += c.made;
    for (const { cut } of this.pieceCuts) masks += cut.made;
    return { windows: this.herCuts.size, masks, pieceWindows: this.pieceCuts.length, frames: this.depthCounters.frames };
  }
  /** a rig's lever: the windows over the figure are not drawn (the mass then lies under everything); what the last frame's test saw: her foot row, her box and each window's pixel count */
  frontOff = false;
  /** levers for the cost measure: the static windows of the pieces off, her own windows off */
  pieceOff = false;
  herOff = false;
  /** cost measure only: her windows are cut once and not again (what drawing them costs without the cutting) */
  herStill = false;
  depthInfo: { row: number; box: [number, number, number, number]; cuts: [number, number][] } = { row: 0, box: [0, 0, 0, 0], cuts: [] };
  /** the sprites that carry a see-through mask right now, with their mask image and how much of it is on (0..1) */
  /** how much of the object the mask takes at the figure's middle (a rig sets 0 to test that the filter alone changes nothing) */
  seeFade: number = SEE_LOCAL.fade;
  readonly seeDefault = SEE_LOCAL;
  /** how far (art px) the full-strength capsule stands out from the figure's outline, and the width of the ramp after it; read when the first mask is made, so a rig sets them first */
  seeGrow: number = SEE_LOCAL.grow;
  seeEdge: number = SEE_LOCAL.edge;
  private seeCam?: Phaser.Cameras.Scene2D.Camera;
  /** the grass's cut on the figure: a mask in the figure's own frame pixels (white where the grass hides her), see grassCut */
  /** the grass's cut on each creature that stands in it (see stepCreatureCuts): its mask in the creature's own frame pixels, the rows last drawn, and what it costs (uploads of the mask's texture, and frames seen) */
  private readonly creatureCuts = new Map<Phaser.GameObjects.Sprite, { img: Phaser.GameObjects.Image; tex: Phaser.Textures.CanvasTexture; ctrl: unknown; w: number; h: number; rows: Int32Array }>();
  readonly cutStats = { uploads: 0, frames: 0 };
  private creatureCutN = 0;
  private grassMask?: { img: Phaser.GameObjects.Image; tex: Phaser.Textures.CanvasTexture; padX: number; padY: number; w: number; h: number; seat?: string; rows?: Int32Array; own: Map<Phaser.GameObjects.Sprite, Phaser.GameObjects.Image>; on: Map<Phaser.GameObjects.Sprite, unknown> };
  /** how far open the see-through window is now, 0 to 1 (the deepest of the masks): the halo is felt there */
  private seeAmount = 0;
  /** The see-through masks' own textures, parked by size when a mask drops and made ahead at idle: no texture or framebuffer is made, or destroyed, in the walk's frame (a framebuffer made on first use stalled the frame 8 to 38 ms). */
  private seeTexPool = new Map<string, Phaser.Textures.DynamicTexture[]>();
  private seeTexBytes = 0;
  private seeTexMade = 0;
  /** the standing frames seen by the warm, to pace it */
  private seeTexTick = 0;
  private seeTexQ: [number, number, number][] | undefined;
  private seeMasks = new Map<Phaser.GameObjects.Sprite | Phaser.GameObjects.Image, { img: Phaser.GameObjects.Image; ctrl: unknown; k: number; sort: WindowSort; padX: number; padY: number; x: number; y: number; a: number }>();
  private frozenTick: number | undefined;
  /** The figure's edge, on unless the query says `figedge=0` (the figure's presence): eight copies of the figure's frame, one art pixel out, under it */
  edgeOn: boolean;
  /** The contact patch under the figure's feet, on unless the query says `contact=0` */
  contactOn: boolean;
  /** The ground circle under the figure (ground-circle.ts, #1446), off unless the query asks (`circle=1`, DECISIONS 2026-12-19); its width, grey and alpha come from the query too (`circle=WIDTH,GREY,ALPHA`) */
  readonly circleLook: GroundCircleLook;
  private circle?: Phaser.GameObjects.Image;
  /** the town people's circles, one image each (stepFolkCircles) */
  private folkCircle = new Map<Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, Phaser.GameObjects.Image>();
  /** Objects in front of the figure fade while they cover it; on in the game's default query (trial.ts) and the preview, off when the query says `seethrough=0` or names no option (it meets W2 and the depth cues: the owner rules) */
  seeThrough: boolean;
  private contact?: Phaser.GameObjects.Image;
  private halo?: Phaser.GameObjects.Image;
  /** the figure as the glow's cut-out sees it: her frame at her place in the glow's own pixels (see stepHalo) */
  private haloCut?: Phaser.GameObjects.Sprite;
  /** the preview: the valley stays the start and a way is cut from its east lane into the scene (`link`), and the first minute is the device's own (`clock=device`) */
  readonly link: boolean;
  /** the valley as the painted land (V5, private #44, `base=1`): the bundle's own map holds the scene's cells with one ring round them and reserved shut rows above; nothing is glued on; the session starts where the content says */
  readonly baseMode: boolean;
  /** the land's pictures fetched from the moment the scene was read (early-fetch.ts); the boot scene adds them as textures */
  readonly early = new EarlyImages<Blob, Blob | HTMLImageElement>({
    ...BROWSER_EARLY,
    decode: async (blob, key) => key.startsWith('painted:ground@') ? blob : BROWSER_EARLY.decode(blob),
  });
  /** the land's units, when it streams (scene.json's `tiles`); undefined for a land laid whole */
  readonly tiles?: PaintedTiles;
  /** the stream of units (painted-stream.ts), made at build when the land streams */
  stream?: PaintedStream<Blob | HTMLImageElement, [ImageBitmap, ImageBitmap]>;
  /** a streamed land's pieces' alpha by piece index (readUnitAlpha), and the units whose sheet waits to be read */
  private pieceAlpha = new Map<number, Uint8Array>();
  private alphaQueue: StreamUnitMeta[] = [];
  /** B4c: the framebuffer sizes still to be made ahead of the walk (undefined until first light settles), and how long an idle one is kept */
  private readonly born = performance.now();
  private warmQ?: [number, number][];
  private warmPool?: CtxPool;
  private warmHeld: { release(): void }[] = [];
  /** a streamed land's wall shade per unit (stepWallShade), its canvases, and the units whose shade waits */
  /** a streamed unit's wall shade: an image for each rectangle that holds some (wall-rects.ts) */
  private shadeImgs = new Map<string, Phaser.GameObjects.Image[]>();
  private shadeCanvas = new Map<string, HTMLCanvasElement>();
  private walls?: WallRects;
  private shadeQueue: { unit: StreamUnitMeta; on: boolean; first?: boolean }[] = [];
  /** when the streamed land's standing unit was first seen lit (settled()) */
  private litSince?: number;
  /** a streamed land's still water: 'off' until settled, 'loading' while its baked textures come, then 'on' (the StillWater with a quad pair per resident unit) */
  private stillState: 'off' | 'loading' | 'on' | 'none' = 'off';
  /** what the still water's shader can write, read once from the baked field when it loads (water-rects.ts): the units' quads are cut to it (not under `hold=fullwater`), and a lamp lights the water in it by its own colours (standingSlices). Undefined while the field is not read: a unit then gets its whole rectangle, and a lamp lights the water as ground */
  private waterReach?: WaterReach;
  /** what hangs over the land's still water (`overhangs.json`), asked for with the land's other side files */
  overhangs?: Promise<Reopened | undefined>;
  /** the water the standing field was last marked with (standingSlices): a field made before the water was read is marked once when it is */
  private standingWater?: WaterReach;
  /** what the ground is under a drop that lands (painted-kinds.ts): the land's cell list, and the still water's mask once it is read */
  private ground?: GroundKinds;
  /** the land's file of the trees its animals shelter at (painted-wild.ts crownTiles reads it), when it has one */
  shelter?: unknown;
  private waterMask?: WaterMask;
  /** the swimmers' dry tiles and the field they were read from (dryTiles) */
  private dryFor?: { of: WaterReach | undefined; tiles: number[] };
  /** where each fishing tile's fish are drawn, by the field they were read from (fishAt) */
  private fishFor?: { of: WaterReach; at: Map<string, { x: number; y: number } | undefined> };
  /** per unit (`ux,uy`): its shadow copy for the water (canvas texture) and whether its tone is in */
  private waterUnits = new Map<string, { unit: StreamUnitMeta; shade: Phaser.Textures.CanvasTexture; tone: 'loading' | 'in' }>();
  private waterShadeAt = -1;
  /** how many times the units' shadow copies were drawn: the grass reads those copies, and a unit streamed in draws them again under the same version */
  private shadeCopied = 0;
  /** the valley's mist (painted-mist.ts), its trees of the kit looked at twice a second; `mistFed`: a land laid whole has given it its pieces */
  private mist?: PaintedMist;
  /** whether the valley's mist lies on this land (mist-form.ts `mistOver`) */
  get mistOn(): boolean {
    return this.mist !== undefined;
  }
  private mistFed = false;
  private mistKitAt = -Infinity;
  /** the kit's trees at every stage they can stand at: a stump grows into an oak again */
  private readonly mistKit: (Phaser.GameObjects.Image | Phaser.GameObjects.Sprite)[] = [];
  /** a streamed land's cover: 'off' until settled, then 'loading', 'on' or 'none' */
  private coverState: 'off' | 'loading' | 'on' | 'none' = 'off';
  /** work that came out of a fetch or a decode (a texture made, a quad built), run one at a time inside the frame's budget (update) */
  private laterQ: { name: string; fn: () => void }[] = [];
  /** the cover's shade being baked in slices (lightCover) */
  private coverJob?: { gen: Generator<void, void, void>; out: Uint8ClampedArray; m: CoverMasks; tex: Phaser.Textures.CanvasTexture; tmp: HTMLCanvasElement };
  /** a streamed land's units whose wind is baked (stepUnitWind), by `ux,uy` */
  private windDone = new Set<string>();
  /** the leans of the bush being stepped (kept so the step makes none a frame) */
  private clumpLeans: number[] = [];
  private clumpRipples: number[] = [];
  private partAt: number | undefined;
  /** the bushes drawn as meshes, by their sprite: where the sprite's own setters (tint, alpha, visibility, depth) and the see-through reach the mesh */
  private meshes = new Map<Phaser.GameObjects.Sprite, BushMesh>();
  /** the unit whose wind is being baked (UNIT_LOG) */
  private windKey = '';
  /** the wall shade's offset (scene px) and tint at the hour laid last (applyLight) */
  private shadeLook?: { dx: number; dy: number; tint: number };
  /** per streamed layer key whose texture is being laid by bands: the bitmap, its texture's storage, the bands' rows and their cut bitmaps once made, and the next band */
  private bandJobs = new Map<string, { gen: Generator<void, boolean, void>; layer: StreamLayerMeta; unit: StreamUnitMeta; flipped: ImageBitmap; mask?: GrassGroundPair['mask']; plain?: ImageBitmap }>();
  /** per unit key, the ground and walls images laid for it */
  /** a streamed unit's ground (one image) and its walls (an image for each rectangle that holds wall, none in a unit without: wall-rects.ts) */
  private unitImgs = new Map<string, Phaser.GameObjects.Image[]>();
  /** the land's occluders (painted-occlude.ts), read beside the scene; absent for a land that has none or with `?noocc` */
  private occ?: OccIndex<StreamUnitMeta>;
  /** which pieces lie along the ground or are sunk into it (painted-rests.ts), read beside the occluders */
  private rests?: Rests;
  /** where each piece meets the ground, column by column (painted-heights.ts): read for the pieces that lie, so each covers her by its foot line and not by one row */
  private heights?: Heights;
  /** which picture each object is (painted-pieces.ts) and the lights those pictures draw (painted-emitters.ts), read beside the scene: the land's lamp list is derived from the two */
  private readonly pictureIds?: Pieces;
  /** the pieces cut from the painting along a square side, by scene number (see-cut-side.ts) */
  private cutSides: ReadonlyMap<number, readonly CutSide[]> = new Map();
  private emitters?: Emitters;
  /** the doors and windows those pictures draw (painted-openings.ts), read beside them: the land's reflective glass panes come from here */
  private openings?: Openings;
  /** the land's footings (painted-occlude.ts), read beside the occluders; `footed` is true while the figure is cut by one */
  private footings?: Footings;
  private footed = false;
  /** the strips showing now, by rectangle: a crop of its unit's own walls texture at the depth of its foot, taken from the unit's pool and given back when no actor behind it needs it */
  private stripImgs = new Map<number, { im: Phaser.GameObjects.Image; key: string }>();
  private stripPool = new Map<string, Phaser.GameObjects.Image[]>();
  /** each rectangle as a cover of a lit body (stripCovers), made once and dropped with its unit */
  private readonly stripRecs = new Map<number, { key: string; cover: CasterCover & { key: string } }>();
  private readonly strips = new WeakSet<object>();
  /** per `texture|frame`, the box of the frame's opaque pixels (opaqueBox); null when unreadable */
  private boxes = new Map<Phaser.Textures.Frame, Box | null>();
  private boxCanvas?: HTMLCanvasElement;
  /** sheets requested by the wall strips, one sheet per idle callback */
  private boxQueue: Phaser.Textures.Texture[] = [];
  private boxQueued = new Set<Phaser.Textures.Texture>();
  private boxDraining = false;
  /** per texture key, whether a sprite of it is an actor (not the painting's own piece), so the regex runs once per key */
  private actorKeys = new Map<string, boolean>();
  /** per actor, what it was last asked at and the rectangles that answered (stepStrips) */
  private actorAsks = new WeakMap<object, { x: number; y: number; f: unknown; fx: boolean; sx: number; sy: number; d: number; ids: number[] }>();
  private stripWant = new Set<number>();
  private stripAsk = new Set<number>();
  /** per unit (`ux,uy`), a CPU copy of its ground for the figure's edge and contact, made when first read */
  /** the meadow of each streamed ground unit (painted-meadow.ts), by the unit's ground key, with the mask's texture key and the plate's texture; `mu` is set when the mask has arrived */
  private grassUnits = new Map<string, { im: Phaser.GameObjects.Image; mk: string; plate?: unknown; mu?: MeadowUnit }>();
  /** how far over the meadow round her feet is bent, 0 to 1 (the ground cover's BEND times) */
  private grassBend = 0;
  /** the meadow's clock in seconds when something other than the game's own time must drive it (the clip rig steps it frame by frame); undefined: the game's time */
  grassClock: number | undefined;
  private unitPlate = new Map<string, { x: number; y: number; w: number; h: number; px: Uint8ClampedArray }>();
  /** the painting covers every tile the camera can see (base mode without the way out): the world paints no tile ground under it */
  /** The trunk discs in the world's art pixels, where the body's point stands when the drawn feet meet a trunk (walking.ts trunkDiscsOf), or none: the walker passes between trunks and round them (pushOutOfDiscs). */
  get trunkDiscs(): readonly Disc[] {
    if (!this.discs) {
      this.feetKept ??= landDiscs(this.x0, this.y0);
      const woods = this.woodsLoad?.data;
      this.discs = this.feetKept(this.blocksFile, [this.scene, () => this.scene.feet ?? []], ...(woods ? [[woods, () => woodsFeet(woods)] as const] : []));
    }
    if (!this.alteredTrees.size) return this.discs;
    return this.growthDiscs ??= this.discs.flatMap((disc) => {
      const tree = this.treeByFoot.get(tileKey(disc.x - this.x0 * ART_PX, disc.y - this.y0 * ART_PX + FOOT_DRAWN));
      const size = tree && this.alteredTrees.get(tree)?.cover;
      return size === undefined ? [disc] : size > 0 ? [{ ...disc, r: disc.r * size }] : [];
    });
  }

  private discs?: Disc[];
  private growthDiscs?: Disc[];
  /** makes `discs`, keeping the disc of every foot that stays from one list to the next */
  private feetKept?: ReturnType<typeof landDiscs>;

  /** the hand-drawn foot lines of fences and walls the plate draws without a piece (painted-blocks.ts); read beside the scene, absent for a land with none */
  private blocksFile?: BlocksFile;

  setBlocks(file: BlocksFile | undefined): void {
    this.blocksWhole = file;
    this.layBlocks();
  }

  /** the land's file as read, and the restored places it was last laid for: a thing may stand only until a place is restored (BlockLine.until) */
  private blocksWhole?: BlocksFile;
  private restored: readonly string[] = [];
  private cleared: ReadonlySet<string> = new Set();
  private heapPieces: ReadonlySet<string> = new Set();

  private layBlocks(): void {
    const file = standingBlocks(this.blocksWhole, this.restored);
    this.cleared = new Set(clearedPieces(this.blocksWhole, this.restored));
    this.blocksFile = file;
    this.heapPieces = new Set(file?.format === 'loomvale-painted-blocks/1' && Array.isArray(file.lines)
      ? file.lines.flatMap((line) => line.kind === 'heap' ? line.pieces ?? [] : []) : []);
    this.discs = this.growthDiscs = undefined;
    this.blockRings = closedRings(file);
    this.blockDiscs = trunkDiscsOf(blockFeet(file), this.x0, this.y0);
  }
  private blockRings: [number, number][][] = [];
  private blockDiscs: Disc[] = [];

  /**
   * Whether a body point (world art px) stands where a drawn foot line forbids it: inside a closed ring, or with her foot over one of a chain's feet. A save made before the
   * lines existed can lie there; the world steps it out to the nearest clear tile (walking.ts nearestClearTile).
   */
  inBlock(bx: number, by: number): boolean {
    const file = this.blocksFile;
    if (!file) return false;
    const sx = bx - this.x0 * ART_PX;
    const sy = by + FOOT_DRAWN - this.y0 * ART_PX;
    if (this.blockRings.some((ring) => insidePolygon(sx, sy, ring))) return true;
    return this.blockDiscs.some((d) => Math.hypot(bx - d.x, by - d.y) < d.r + FOOT_RADIUS);
  }

  /** the land's blades (painted-blades.ts: the plate's own leaf sprouts as tall clumps and short tufts over the meadow), read beside the scene; absent for a land that has none or with `?noblades` */
  private bladesLoad?: BladesLoad;
  /** the wave of wind one can see over the meadow (grass-trial.ts, a trial): absent unless the address asks */
  grassWave?: GrassTrial['wave'];
  /** the meadow of real blades over plain ground (real-grass.ts): every page's, but for `?grass=old` */
  realGrass = false;
  /** the real meadow's files, each asked for once */
  private readonly grassFiles = new Map<string, Promise<Blob>>();
  private blades?: PaintedBlades;
  /** the meadow masks of the streamed units, read by the CPU (scene px of each unit's corner, size, and the mask's px per scene px) */
  private meadowUnits: { x: number; y: number; w: number; h: number; k: number; W: number; d: Uint8ClampedArray }[] = [];
  /** the shadows' copy of each unit, read for the blades' shade, by the unit's key: the alpha of px (x, y) is d[(y * w + x) * s + a] */
  private bladeShade = new ShadeCopies<{ d: Uint8ClampedArray | Uint8Array; w: number; s: number; a: number }>();
  /** reads the sheets for the grass off the main thread (shade-worker.ts); none where the browser has no workers, or with `?hold=noshadeworker`: they are read here */
  private shadeReader?: Worker;
  /** the unit the last thread's shade was read in */
  private shadeUnit?: { tiles: unknown; u: { x: number; y: number; w: number; h: number; ux: number; uy: number }; key: string };
  /** a reader that failed is not started again by the next rebuild */
  private shadeReaderFailed = false;
  /** the grass tints again when this rises: once all the copies asked of the reader are in, so no unit waits a second behind another */
  private shadeArrived = 0;
  private shadeNew = false;
  /** the shadows' drawing the grass in the view was told of ahead of the rest, just after a room */
  private shadeTold = -1;
  /** when the valley last stood hidden behind a room (world.ts valleyRests) */
  private restedAt = -1e9;

  setBlades(load: BladesLoad | undefined): void {
    this.bladesLoad = load;
  }

  /** whether the meadow holds at a scene px: the mask's vote over the 5 x 5 px round it (13 of 25), so a ragged edge does not scatter feet (false where its unit's mask has not come in) */
  private meadowAt(sx: number, sy: number): boolean {
    const x = Math.round(sx);
    const y = Math.round(sy);
    let n = 0;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (this.maskAt(x + i, y + j)) n++;
    return n >= 13;
  }

  /** where a painted plant stands (`setPlants`, the seam for the list: nothing reads one yet, so no plant keeps the blades off) */
  private plantAt: (x: number, y: number) => boolean = () => false;
  private plantList: readonly PaintedPlant[] = [];

  setPlants(list: readonly PaintedPlant[] | undefined): void {
    this.plantList = list ?? [];
    this.plantAt = plantsOf(this.plantList);
  }

  /** Grass chunks and streamed ground pictures share this worker. */
  private bakeWorker?: Worker;
  private groundReply?: ReturnType<typeof awaitGrassGround>;
  private readonly grassFallback = new Set<string>();
  private bakeFailed = false;
  private readonly baking = new Set<string>();
  /** the worker has been silent for GRASS_SILENCE_S with a bake out: the blades are made on the main thread until it speaks. It goes on with its work, and the ground's shade is laid when it comes. */
  private bakeLate = false;
  private readonly bakeSilence = new GrassSilence(GRASS_SILENCE_S);
  /** ticks once a second while a bake is out */
  private bakeWatch?: ReturnType<typeof setInterval>;
  /** where she stood when the worker was last told, art px */
  private bakeHer: readonly [number, number] = [0, 0];
  /** every chunk the worker sent, by `i,j` */
  private readonly bakedChunks = new Map<string, PackedChunk>();
  /** the ground pictures back with the grass's shade in them, waiting to be laid; and the one being laid */
  private groundBaked: { unit: string; bitmap: ImageBitmap; x?: number; y?: number }[] = [];
  /** how many times each ground was let go: a seat's patch that is back after its ground went is not laid on the next one */
  private readonly groundDrops = new Map<string, number>();
  private seatLand?: SeatLand;
  builtSeats?: BuiltSeats;
  builtKitSheet?: HTMLCanvasElement;

  hasBuiltKitSeat(id: string): boolean {
    return !!this.builtSeats?.kit?.[id];
  }

  private builtKitSource({ source }: BuiltKitSeat): SeatSource {
    const picture = source.picture;
    return picture ? { ...source, picture: { ...picture, file: this.seatUrl(picture.file) } } : source;
  }

  seatFile(file: string): string {
    return this.builtSeats?.files[file] ?? file;
  }

  /** One of the land's pictures with its seats laid. Where that one does not come, the original is asked for once, and from then on the land has no seated one of it: who draws it seats it in the worker. */
  private async landPicture<P extends Blob | HTMLImageElement = Blob>(file: string, asked?: Promise<P>): Promise<P | Blob> {
    const selected = this.seatFile(file);
    try {
      return await (asked ?? BROWSER_EARLY.fetch(`${this.base}/${selected}`));
    } catch (error) {
      if (selected === file) throw error;
      const bare = await BROWSER_EARLY.fetch(`${this.base}/${file}`);
      delete this.builtSeats!.files[file];
      console.warn(`painted: ${selected} did not load, ${file} takes its place (${String(error)})`);
      return bare;
    }
  }
  private readonly seatGroundPending = new Set<string>();
  private readonly seatGroundFallback = new Set<string>();
  private readonly seatsOfPiece = new Map<number, SeatSource>();
  private readonly seatsSuppressed = new Set<number>();
  private readonly seatsOfSprite = new WeakMap<Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, { id: string; at?: string; pose?: KitSeatPose; skin?: string; built?: boolean }>();
  private readonly seatArt = new Map<string, Promise<void>>();
  private readonly seatUpdates = new Set<Promise<void>>();
  private readonly seatSprites = new Map<string, { sprite: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite; key: string; frame: string | number; placement: string }>();
  private readonly seatSkins = new Map<string, number>();
  /** the built seats the worker was told to take up: a picture made again for one of them (a scene started again, a pile of stones) tells it to lay the seat back */
  private readonly seatsTakenUp = new Set<string>();
  private readonly seatPictures = new Map<number, (pair?: [ImageBitmap, ImageBitmap]) => void>();
  private seatSequence = 0;

  private seatsEnabled = false;

  private seatUrl(file: string): string {
    return new URL(`${this.base}/${file}`, document.baseURI).href;
  }

  private groundUnits(): SeatUnit[] {
    return this.tiles!.units.flatMap((u, i) => {
      const ground = u.layers.find((l) => l.name === 'ground');
      if (!ground) return [];
      const mask = this.tiles!.grass?.mask[i];
      return [{
        key: layerKey(u, 'ground'), x: u.x, y: u.y, w: u.w, h: u.h,
        ground: this.seatUrl(ground.file),
        patch: this.realGrass && mask ? new URL(this.realGrassFile(u, 'ground'), document.baseURI).href : undefined,
        mask: mask ? (this.realGrass ? new URL(this.realGrassFile(u, 'grass'), document.baseURI).href : this.seatUrl(mask)) : undefined,
      }];
    });
  }

  private initSeats(): void {
    this.seatsEnabled = !!this.tiles && !this.bakeFailed && !this.hold.has('noseat') && !this.hold.has('noshadeworker')
      && typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined' && typeof createImageBitmap !== 'undefined';
    if (!this.seatsEnabled) return;
    this.seatsOfPiece.clear();
    this.seatsSuppressed.clear();
    for (const [i, o] of this.scene.objects.entries()) {
      const s = pieceSeat(o, i, this.tiles!, this.pictureIds, this.rests, this.heights);
      if (s) this.seatsOfPiece.set(o.i, s);
      else {
        const id = pieceOf(this.pictureIds, o.i);
        if (id && !seatEligible({ id })) this.seatsSuppressed.add(o.i);
      }
    }
    const woods = this.woodsLoad?.data;
    const sources: SeatSource[] = [...this.seatsOfPiece.values()];
    const movable = movingPieces(this.pictureIds, this.rests, this.blocksWhole, this.paintedTrees.values());
    for (const source of sources) source.movable = movable.has(source.id);
    if (woods) sources.push(...woodsSeats(woods));
    for (const source of sources) source.art = this.seatUrl(source.art);
    sources.push(...Object.values(this.builtSeats?.kit ?? {}).map((seat) => this.builtKitSource(seat)));
    const units = this.groundUnits();
    this.seatLand = { units, kinds: this.ground, sources, heather: this.plantList.filter((p) => p.class_ === 'heather'), built: this.builtSeats?.bounds,
      bare: this.builtSeats?.bare && { ...this.builtSeats.bare, file: this.seatUrl(this.builtSeats.bare.file) } };
    try {
      this.groundDrops.clear();
      this.grassWorker().postMessage({ seatLand: this.seatLand } satisfies SeatRequest);
      for (const [piece, source] of this.seatsOfPiece) {
        this.seatVisible(source, !this.isCleared(piece) && this.standsWhole(piece) && !!hearthAlpha(this.rests, this.pictureIds, piece, this.fireStands));
      }
      for (const source of sources) {
        if (source.id.startsWith('woods:')) this.seatVisible(source, !this.cleared.has(source.id.slice(6)));
      }
    } catch (error) {
      this.bakeEnded(error);
    }
  }

  private seatVisible(source: SeatSource, on: boolean): void {
    if (!!source.off === !on) return;
    source.off = !on;
    this.bakeWorker?.postMessage({ seatChange: { id: source.id, off: !on } } satisfies SeatRequest);
  }

  /** False for a piece of a tree that is felled or still growing: the seat is cut for the full foot. */
  private standsWhole(i: number): boolean {
    const tree = this.treeByPiece.get(i);
    return !tree || (this.alteredTrees.get(tree)?.size ?? 1) === 1;
  }

  pieceHasSeat(i: number): boolean {
    if (!this.seatsEnabled) return false;
    if (!this.standsWhole(i)) return false;
    const seat = this.seatsOfPiece.get(i);
    return seat ? !this.onPlainGround(seat.x + seat.w / 2, seat.y + seat.h) : this.seatsSuppressed.has(i);
  }

  spriteHasSeat(sprite: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite): boolean {
    return this.seatsEnabled && (sprite.name === 'woods-tree' || sprite.name === 'woods-stone' || this.seatsOfSprite.get(sprite)?.at !== undefined)
      && !this.onPlainGround((sprite.x - this.x0 * T) * ART, (sprite.y - this.y0 * T) * ART);
  }

  /** Whether the ground there went up plain, with no seat in it: what stands on it keeps its own contact. */
  private onPlainGround(x: number, y: number): boolean {
    return this.seatGroundFallback.size > 0 && this.tiles!.units.some((u) => x >= u.x && x < u.x + u.w && y >= u.y && y < u.y + u.h && this.seatGroundFallback.has(layerKey(u, 'ground')));
  }

  /** Takes up a built seat nothing stands on: a saved game may have carried its stone off before this page was opened. */
  takeUpSeat(id: string): void {
    if (!this.seatsEnabled || !this.world || !this.bakeWorker || this.seatsTakenUp.has(id) || !this.hasBuiltKitSeat(id)) return;
    this.seatsTakenUp.add(id);
    this.bakeWorker.postMessage({ seatChange: { id, off: true } } satisfies SeatRequest);
  }

  /** Placement and removal come from the world state transitions, including picking up a loose thing. */
  seatSprite(sprite: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, on = true, forget = false): void {
    if (!this.baseMode || (this.world && !this.seatsEnabled)) return;
    if (!this.bakeWorker || !this.world) {
      this.seatWaiting.set(sprite, on);
      return;
    }
    let entry = this.seatsOfSprite.get(sprite);
    const stable = entry?.id ?? (sprite.getData('seatId') as string | undefined);
    const built = stable ? this.builtSeats?.kit?.[stable] : undefined;
    if (!entry && built) {
      entry = this.seatsTakenUp.has(built.source.id) ? { id: built.source.id } : { id: built.source.id, at: built.source.placement, built: true };
      this.seatsOfSprite.set(sprite, entry);
      sprite.once(Phaser.GameObjects.Events.DESTROY, () => this.seatSprite(sprite, false, true));
    }
    if (!on) {
      this.seatWaiting.delete(sprite);
      if (entry && (entry.at !== undefined || forget)) {
        entry.at = undefined;
        entry.pose = undefined;
        entry.built = false;
        this.seatSprites.delete(entry.id);
        if (!forget && sprite.active && sprite.texture) {
          const key = unseatedKey(sprite.texture.key);
          if (key !== sprite.texture.key) wear(sprite, key, sprite.frame.name);
        }
        this.releaseSeatSkin(entry);
        if (built) this.seatsTakenUp.add(entry.id);
        this.bakeWorker?.postMessage({ seatChange: { id: entry.id, off: true, forget } } satisfies SeatRequest);
      }
      return;
    }
    const texture = sprite.texture.key;
    const frameName = sprite.frame.name;
    const { x: spriteX, y: spriteY, originX, originY, flipX, rotation } = sprite;
    const width = Math.abs(sprite.displayWidth) * ART;
    const height = Math.abs(sprite.displayHeight) * ART;
    const last = entry?.pose;
    if (entry?.at !== undefined && last?.texture === texture && last.frame === frameName
      && last.x === spriteX && last.y === spriteY && last.width === width && last.height === height
      && last.originX === originX && last.originY === originY && last.flip === flipX && last.rotation === rotation) return;
    if (!Math.round(width) || !Math.round(height) || texture === '__MISSING') return;
    const placement = { texture, frame: frameName, x: spriteX, y: spriteY, width, height, originX, originY, flip: flipX, rotation };
    const geometry = kitSeatGeometry(placement, this.x0, this.y0);
    if (!meetsSeat(geometry.box, { x: 0, y: 0, w: this.scene.width, h: this.scene.height })) {
      if (entry?.at !== undefined) this.seatSprite(sprite, false);
      return;
    }
    const key = unseatedKey(texture);
    const frame = key !== texture ? this.world.textures.get(key).get(frameName) : sprite.frame;
    const kind = familyOf(this.bundle, key).split('/').at(-1) ?? key;
    const rest = sprite.getData('lain') as SeatPose['rest'] | undefined;
    const keepFrame = !!sprite.getData('seatKeepFrame');
    const tint = !rest && !sprite.getData('seatGroundOnly') && !('anims' in sprite && sprite.anims.isPlaying)
      && !(this.bundle.sprites[key]?.normal && (frame.cutWidth !== frame.source.width || frame.cutHeight !== frame.source.height));
    const waiting = built?.waitingForBark === key;
    const projected = waiting && built ? built.source.art.slice('sprite:'.length, -(':' + frame.name).length) : key;
    const id = entry?.id ?? stable ?? `sprite:${++this.seatSequence}`;
    let source = kitSeatSource(id, { ...placement, texture: projected }, frame.cutWidth, frame.cutHeight,
      kind, rest, tint, keepFrame, geometry);
    const worker = this.bakeWorker;
    if (built && entry && sameSource(source, built.source)) {
      if (!entry.built) {
        worker.postMessage({ seatChange: { id, off: false, source: this.builtKitSource(built) } } satisfies SeatRequest);
        this.seatsTakenUp.delete(id);
        this.seatSprites.delete(id);
      }
      entry.at = source.placement;
      entry.pose = placement;
      entry.built = true;
      if (!waiting && built.tint) this.wearBuiltKitSeat(sprite, key, frame.name, built.tint, entry);
      return;
    }
    if (waiting) source = kitSeatSource(id, { ...placement, texture: key }, frame.cutWidth, frame.cutHeight,
      kind, rest, tint, keepFrame, geometry);
    const at = source.placement!;
    if (entry?.at === at && !entry.built) {
      entry.pose = placement;
      return;
    }
    const picture = frame.source.image as CanvasImageSource;
    if (!picture) return;
    if (key !== texture) wear(sprite, key, frame.name);
    placement.texture = sprite.texture.key;
    if (!entry) {
      entry = { id };
      this.seatsOfSprite.set(sprite, entry);
      sprite.once(Phaser.GameObjects.Events.DESTROY, () => this.seatSprite(sprite, false, true));
    }
    this.releaseSeatSkin(entry);
    entry.at = at;
    entry.pose = placement;
    entry.built = false;
    this.seatSprites.delete(id);
    const { art } = source;
    let loaded = this.seatArt.get(art);
    if (!loaded) {
      loaded = createImageBitmap(picture, frame.cutX, frame.cutY, frame.cutWidth, frame.cutHeight).then((bitmap) => {
        if (worker !== this.bakeWorker) { bitmap.close(); return; }
        // The image is cached independently of any one placement that may move before it arrives.
        worker.postMessage({ seatArt: { art, bitmap } } satisfies SeatRequest, [bitmap]);
      });
      this.seatArt.set(art, loaded);
    }
    const update = loaded.then(() => {
      if (entry.at !== at || worker !== this.bakeWorker) return;
      if (source.kitTint && !source.keepFrame) this.seatSprites.set(id, { sprite, key, frame: frame.name, placement: at });
      worker.postMessage({ seatChange: { id, off: false, source } } satisfies SeatRequest);
      this.seatsTakenUp.delete(id);
    }).catch((error: unknown) => {
      if (entry.at === at) entry.at = undefined;
      this.seatArt.delete(art);
      console.warn(`painted: a seat could not read ${sprite.texture?.key} (${String(error)})`);
    });
    this.seatUpdates.add(update);
    void update.finally(() => this.seatUpdates.delete(update));
  }

  private wearBuiltKitSeat(sprite: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, key: string, frame: string | number,
    tint: NonNullable<BuiltKitSeat['tint']>, entry: { skin?: string; pose?: KitSeatPose }): void {
    if (!this.builtKitSheet) return;
    const name = `seat${tint.skin}:${key}`;
    const { textures } = this.world;
    if (!textures.exists(name)) {
      const { x, y, w, h } = tint;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      canvas.getContext('2d')!.drawImage(this.builtKitSheet, x, y, w, h, 0, 0, w, h);
      const texture = textures.addCanvas(name, canvas);
      if (!texture) return;
      texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
      if (frame !== '__BASE') texture.add(frame, 0, 0, 0, w, h);
      this.world.treeNormal?.(name, false, 2000);
      const sprites = this.bundle.sprites as Record<string, unknown>;
      if (sprites[key]) sprites[name] = sprites[key];
    }
    wear(sprite, name, frame);
    if (entry.skin !== name) {
      this.releaseSeatSkin(entry);
      this.seatSkins.set(name, (this.seatSkins.get(name) ?? 0) + 1);
      entry.skin = name;
    }
    if (entry.pose) entry.pose.texture = sprite.texture.key;
  }

  private seatVariant({ id, placement, skin, pair }: Extract<SeatReply, { seatVariant: object }>['seatVariant']): void {
    const entry = this.seatSprites.get(id);
    if (!entry || entry.placement !== placement || !entry.sprite.active || unseatedKey(entry.sprite.texture.key) !== entry.key || entry.sprite.frame.name !== entry.frame) {
      pair.forEach((bitmap) => bitmap.close());
      return;
    }
    const { sprite, key, frame } = entry;
    const placementEntry = this.seatsOfSprite.get(sprite)!;
    const name = `seat${skin}:${key}`;
    const { textures } = this.world;
    if (!textures.exists(name)) {
      const { width, height } = pair[1];
      const texture = this.bitmapTex(name, pair);
      if (frame !== '__BASE') texture.add(frame, 0, 0, 0, width, height);
      this.world.treeNormal?.(name, false, 2000);
      const sprites = this.bundle.sprites as Record<string, unknown>;
      if (sprites[key]) sprites[name] = sprites[key];
    } else {
      pair.forEach((bitmap) => bitmap.close());
      const texture = textures.get(name);
      if (frame !== '__BASE' && !texture.has(String(frame))) texture.add(frame, 0, 0, 0, texture.source[0]!.width, texture.source[0]!.height);
    }
    wear(sprite, name, frame);
    if (placementEntry.skin !== name) {
      this.releaseSeatSkin(placementEntry);
      this.seatSkins.set(name, (this.seatSkins.get(name) ?? 0) + 1);
      placementEntry.skin = name;
    }
    if (placementEntry.pose) placementEntry.pose.texture = sprite.texture.key;
  }

  private releaseSeatSkin(entry: { skin?: string }): void {
    const name = entry.skin;
    if (!name) return;
    entry.skin = undefined;
    const users = this.seatSkins.get(name) ?? 0;
    if (users > 1) {
      this.seatSkins.set(name, users - 1);
      return;
    }
    if (users === 1) this.dropSeatSkin(name);
  }

  private dropSeatSkin(name: string): void {
    this.seatSkins.delete(name);
    const { textures } = this.world;
    const image = textures.get(name).getSourceImage();
    textures.remove(name);
    if (image instanceof ImageBitmap) image.close();
    delete (this.bundle.sprites as Record<string, unknown>)[name];
    this.world.dropNormal?.(name);
  }

  private readonly seatWaiting = new Map<Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, boolean>();

  private async seatPicture(source: string, layer: Blob | ImageBitmap, w: number, h: number, wind?: readonly SeatWindFrame[]): Promise<[ImageBitmap, ImageBitmap] | undefined> {
    if (!this.bakeWorker || !this.seatLand) {
      if (!(layer instanceof Blob)) layer.close();
      return undefined;
    }
    const request = ++this.seatSequence;
    return new Promise((resolve) => {
      // a late picture goes up without its foot tint; the worker lives on, and its answer is closed when it comes
      const timer = setTimeout(() => { this.seatPictures.delete(request); resolve(undefined); }, GRASS_SILENCE_S * 1000);
      this.seatPictures.set(request, (pair) => { clearTimeout(timer); resolve(pair); });
      const msg = { seatPicture: { request, source, layer, w, h, wind } } satisfies SeatRequest;
      try { this.bakeWorker!.postMessage(msg, layer instanceof Blob ? [] : [layer]); }
      catch (error) { this.bakeEnded(error); }
    });
  }
  private groundLay?: { gen: Generator<void, boolean, void>; bitmap: ImageBitmap };
  /** what each unit's bake took in the worker, ms (the trial's report) */
  readonly groundBakes: { unit: string; ms: number }[] = [];

  /** whether the grass's chunks are the worker's to make: without one the main thread makes its own, and the ground has no shade */
  private bakes(): boolean {
    return !this.bakeFailed && !!this.tiles?.grass?.mask && !!this.bladesLoad && !this.hold.has('noblades') && !this.hold.has('nothreads') && !this.hold.has('noshadeworker') && typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined' && typeof createImageBitmap !== 'undefined';
  }

  /** A chunk of the grass as the worker made it; `own` when the main thread is to make it, `wait` while its unit's bake is not in. */
  private bakedChunk(i: number, j: number): PackedChunk | 'own' | 'wait' {
    const at = this.bakedChunks.get(`${i},${j}`);
    if (at) return at;
    if (this.bakeLate || !this.bakes()) return 'own';
    // a chunk no unit reaches has no meadow: there is nothing to wait for
    const x = i * THREAD_CHUNK.w;
    const y = j * THREAD_CHUNK.h;
    let overlaps = false;
    for (const u of this.tiles!.units) {
      if (u.x >= x + THREAD_CHUNK.w || u.x + u.w <= x || u.y >= y + THREAD_CHUNK.h || u.y + u.h <= y) continue;
      if (!this.grassFallback.size) return 'wait';
      if (this.grassFallback.has(layerKey(u, 'ground'))) return 'own';
      overlaps = true;
    }
    return overlaps ? 'wait' : 'own';
  }

  private bakeEnded(failed: unknown): void {
    if (failed !== undefined) {
      this.bakeFailed = true;
      this.seatsEnabled = false;
      this.groundReply?.stop();
      for (const done of this.seatPictures.values()) done();
      this.seatPictures.clear();
      console.warn(`painted: the grass is made here, without its ground shade (${String(failed)})`);
    }
    if (this.bakeFailed || !this.baking.size) {
      clearInterval(this.bakeWatch);
      this.bakeWatch = undefined;
      this.baking.clear();
      if (this.bakeFailed || (!this.realGrass && !this.seatLand)) {
        this.bakeWorker?.terminate();
        this.bakeWorker = undefined;
      }
      return;
    }
    // a worker that says nothing leaves the meadow bare: past this the blades are made here
    this.bakeWatch ??= setInterval(() => {
      if (!this.bakeSilence.tick(performance.now())) return;
      this.bakeLate = true;
      console.warn(`painted: the grass is made here until its worker answers (nothing in ${GRASS_SILENCE_S} s)`);
    }, 1000);
  }

  /** Where her feet stand, art px. */
  private herPlace(): [number, number] {
    const { x, y } = this.world.player;
    return [(x - this.x0 * T) * ART, (y - this.y0 * T) * ART];
  }

  /** Asks the worker for a unit's grass: its chunks' threads, and its ground with their shade in it. */
  private askGrassBake(unit: StreamUnitMeta): void {
    const index = this.tiles?.units.findIndex((u) => u === unit) ?? -1;
    const grass = this.bakes() && !!this.tiles?.grass?.mask[index];
    if (!grass) return;
    const units = (this.seatLand?.units ?? this.groundUnits()).map((u) => {
      const walls = this.tiles!.units.find((v) => v.x === u.x && v.y === u.y)?.layers.find((l) => l.name === 'walls');
      return { ...u, ground: u.patch ?? u.ground, walls: walls && this.seatUrl(walls.file) };
    });
    if (!units.some((u) => u.x === unit.x && u.y === unit.y)) return;
    const key = layerKey(unit, 'ground');
    try {
      if (this.baking.has(key)) return;
      const worker = this.grassWorker();
      this.baking.add(key);
      this.bakeHer = this.herPlace();
      worker.postMessage({
        unit: key, x: unit.x, y: unit.y, w: unit.w, h: unit.h, her: this.bakeHer, units,
        plants: this.plantList, flowers: this.bladesLoad?.data.keep ?? [], deep: deepNow(), grass,
        ...(this.realGrass ? { real: true } : {}),
      } satisfies GrassGroundAsk);
      if (!this.bakeWatch) this.bakeSilence.word(performance.now());
      this.bakeEnded(undefined);
    } catch (e) {
      this.bakeEnded(e);
    }
  }

  private grassWorker(): Worker {
    if (!this.bakeWorker) {
      const worker = new Worker(new URL('./grass-bake-worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e: MessageEvent<GrassGroundBaked | GrassGroundReply | SeatReply>): void => {
        if ('seatVariant' in e.data) {
          const variant = e.data.seatVariant;
          if (this.seatGroundFallback.has(variant.unit)) variant.pair.forEach((bitmap) => bitmap.close());
          else this.seatVariant(variant);
          return;
        }
        if ('seatPicture' in e.data) {
          const { request, pair } = e.data.seatPicture;
          const done = this.seatPictures.get(request);
          this.seatPictures.delete(request);
          if (done) done(pair);
          else pair?.forEach((bitmap) => bitmap.close());
          return;
        }
        if ('seatPatch' in e.data) {
          const patch = e.data.seatPatch;
          if (!this.seatGroundFallback.has(patch.unit) && patch.drop === (this.groundDrops.get(patch.unit) ?? 0) && (this.unitImgs.has(patch.unit) || this.seatGroundPending.has(patch.unit))) this.groundBaked.push(patch);
          else patch.bitmap.close();
          return;
        }
        if ('seatFailed' in e.data) {
          void this.plainGround(e.data.seatFailed);
          return;
        }
        if ('request' in e.data) {
          if (this.groundReply?.request === e.data.request) this.groundReply.receive(e.data);
          else if ('picture' in e.data && e.data.picture) discardGrassGround(e.data.picture);
          return;
        }
        const { unit: from, chunks, done, bitmap, ms } = e.data;
        const { silent, held } = this.bakeSilence.word(performance.now());
        this.bakeLate = false;
        if (silent > GRASS_SILENCE_S * 1000) console.warn(`painted: the grass's worker was silent for ${(silent / 1000).toFixed(1)} s, the main thread held for ${(held / 1000).toFixed(1)} s of it`);
        for (const c of chunks) this.bakedChunks.set(`${c.i},${c.j}`, c);
        if (done) {
          this.baking.delete(from);
          this.groundBakes.push({ unit: from, ms });
        }
        if (bitmap) {
          if (this.seatGroundFallback.has(from)) bitmap.close();
          else this.groundBaked.push({ unit: from, bitmap });
        }
        if (ms < 0) {
          this.grassFallback.add(from);
          if (!this.realGrass) this.skipGroundSeats(from);
        }
        this.bakeEnded(undefined);
      };
      // a script that does not load gives a plain event with no message, and `undefined` would read as a bake that ended well
      worker.onerror = (e) => this.bakeEnded(e.message || 'its worker did not load');
      worker.onmessageerror = () => this.bakeEnded('its worker reply could not be read');
      this.bakeWorker = worker;
    }
    return this.bakeWorker;
  }

  /** One band of one baked ground picture a frame, over the ground's own texture; while a bake is out, the worker hears where she walked. */
  private stepGroundShade(): boolean {
    if (this.baking.size) {
      const her = this.herPlace();
      if (Math.abs(her[0] - this.bakeHer[0]) >= THREAD_CHUNK.w || Math.abs(her[1] - this.bakeHer[1]) >= THREAD_CHUNK.h) {
        this.bakeHer = her;
        this.bakeWorker?.postMessage({ her } satisfies GrassHer);
      }
    }
    if (this.groundLay) {
      if (!this.groundLay.gen.next().done) return true;
      this.groundLay.bitmap.close();
      this.groundLay = undefined;
      return true;
    }
    const next = this.groundBaked[0];
    if (!next || this.bandJobs.has(next.unit) || (next.x !== undefined && !this.unitImgs.has(next.unit))) return false;
    this.groundBaked.shift();
    const { unit: key, bitmap } = next;
    const textures = this.world.textures;
    const tex = textures.exists(key) ? (textures.get(key).source[0]!.glTexture as unknown as BandTex) : undefined;
    if (!tex) {
      bitmap.close();
      return false;
    }
    if (next.x !== undefined && next.y !== undefined) {
      const { x, y } = next;
      try { this.laidOnce(tex, (gl) => gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RGBA, gl.UNSIGNED_BYTE, bitmap)); }
      finally { bitmap.close(); }
      return true;
    }
    const alive = (): boolean => textures.exists(key) && (textures.get(key).source[0]!.glTexture as unknown) === tex;
    this.groundLay = { gen: this.laidByBands(tex, bitmap, 'band.ground-shade', alive), bitmap };
    return true;
  }

  private maskAt(sx: number, sy: number): boolean {
    for (const u of this.meadowUnits) {
      if (sx < u.x || sy < u.y || sx >= u.x + u.w || sy >= u.y + u.h) continue;
      const q = (Math.floor((sy - u.y) * u.k) * u.W + Math.floor((sx - u.x) * u.k)) * 4;
      return (u.d[q] ?? 0) > 127 && (u.d[q + 3] ?? 0) > 127;
    }
    return false;
  }

  private realRootAt(sx: number, sy: number): number {
    for (const u of this.meadowUnits) {
      if (sx < u.x || sy < u.y || sx >= u.x + u.w || sy >= u.y + u.h) continue;
      const q = ((sy - u.y) * u.W + sx - u.x) * 4;
      return (u.d[q]! << 16) | (u.d[q + 1]! << 8) | u.d[q + 2]!;
    }
    return 0;
  }

  /** the thread grass and what it reads of the land */
  private threads(): PaintedThreads {
    this.startShadeReader();
    const unitsOver = (x: number, y: number, w: number, h: number): StreamUnitMeta[] => (this.tiles?.units ?? []).filter((u) => u.x < x + w && u.x + u.w > x && u.y < y + h && u.y + u.h > y);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const drawnOver = (layer: 'ground' | 'walls', x: number, y: number, w: number, h: number): Patch => {
      if (canvas.width < w) canvas.width = w;
      if (canvas.height < h) canvas.height = h;
      ctx.clearRect(0, 0, w, h);
      for (const u of unitsOver(x, y, w, h)) {
        const key = layerKey(u, layer);
        if (this.world.textures.exists(key)) ctx.drawImage(this.world.textures.get(key).getSourceImage() as CanvasImageSource, u.x - x, u.y - y);
      }
      return { x, y, w, h, data: ctx.getImageData(0, 0, w, h).data };
    };
    return new PaintedThreads(ART, {
      meadow: (sx, sy) => this.maskAt(sx, sy),
      ...(this.realGrass ? { realRoot: (sx: number, sy: number) => this.realRootAt(sx, sy) } : {}),
      plants: (x, y, w, h) => {
        const d = drawnOver('walls', x, y, w, h).data;
        return (sx, sy) => this.plantAt(sx, sy) || (sx >= x && sy >= y && sx < x + w && sy < y + h && d[((sy - y) * w + sx - x) * 4 + 3]! > 127);
      },
      made: (i, j) => this.bakedChunk(i, j),
      ready: (x, y, w, h) => unitsOver(x, y, w, h).every((u) => this.world.textures.exists(layerKey(u, 'ground')) && (this.world.textures.exists(layerKey(u, 'walls')) || !u.layers.some((l) => l.name === 'walls')) && this.meadowUnits.some((m) => m.x === u.x && m.y === u.y)),
      ground: (x, y, w, h) => drawnOver('ground', x, y, w, h),
      shade: (sx, sy) => this.bladeShadeOf(sx, sy),
      wet: (sx, sy) => this.bladeWetOf(sx, sy),
      shadeVersion: () => (this.shadeReader ? this.shadeArrived : this.shadeCopied),
      hurry: () => (this.justBack() ? (this.world.room ? HURRY_COVERED : HURRY_SHOWN) : 0),
      wetVersion: () => this.wetGrass,
      wind: () => this.windTexture,
      wave: this.grassWave,
      people: () => this.world.people ?? [],
      mask: (frame) => this.blades?.maskOf(frame) ?? null,
      maskSoon: (frame) => this.masks.soon(frame),
    });
  }

  /** the share of its light wet ground takes from a blade that grows there: the wet ground's own (painted-wet.ts) */
  private bladeWetOf(sx: number, sy: number): number {
    return this.wet ? LOOK.dark * this.wet.darkAt(sx, sy) : 0;
  }

  /** how much of the sun a shadow takes at a scene px, 0 to 1: the shadows' own copy of the unit, as the ground cover reads it (sampleShadeUnits) */
  private bladeShadeOf(sx: number, sy: number): number {
    const cast = this.world.cast;
    // the threads of a chunk lie in one unit nearly always: the last one found is tried first, with its key
    const tiles = this.tiles;
    let at = this.shadeUnit;
    if (!at || at.tiles !== tiles || !(sx >= at.u.x && sx < at.u.x + at.u.w && sy >= at.u.y && sy < at.u.y + at.u.h)) {
      const found = tiles?.units.find((v) => sx >= v.x && sx < v.x + v.w && sy >= v.y && sy < v.y + v.h);
      at = this.shadeUnit = found && { tiles, u: found, key: `${found.ux},${found.uy}` };
    }
    const u = at?.u;
    const key = at?.key;
    const tex = key && this.waterUnits.get(key)?.shade;
    if (!cast || !u || !key || !tex) return 0;
    const c =
      (this.shadeReader && this.bladeShade.peek(key)) ||
      (() => {
        const read = () => ({ d: tex.getContext().getImageData(0, 0, u.w, u.h).data, w: u.w, s: 4, a: 3 });
        return this.shadeReader ? this.bladeShade.held(key, this.waterShadeAt, performance.now(), read) : this.bladeShade.get(key, this.waterShadeAt, performance.now(), read);
      })();
    const x = Math.min(u.w - 2, Math.max(1, Math.round(sx - u.x)));
    const y = Math.min(u.h - 2, Math.max(1, Math.round(sy - u.y)));
    let a = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) a = Math.max(a, c.d[((y + dy) * c.w + x + dx) * c.s + c.a] ?? 0);
    return bladeShade(a, this.lit?.al ?? 1);
  }

  private startShadeReader(): void {
    // one for the mount's life: a scene built again keeps it
    if (this.shadeReader || this.shadeReaderFailed || this.hold.has('noshadeworker') || typeof Worker === 'undefined' || typeof createImageBitmap === 'undefined' || typeof OffscreenCanvas === 'undefined') return;
    try {
      const reader = new Worker(new URL('./shade-worker.ts', import.meta.url), { type: 'module' });
      reader.onmessage = (e: MessageEvent<ShadeRead | CoverBaked>): void => {
        if ('t' in e.data) {
          this.coverBaked(e.data);
          return;
        }
        const { unit, drawn, w, alpha } = e.data;
        this.bladeShade.put(unit, { d: alpha, w, s: 1, a: 0 }, drawn);
        this.shadeNew = true;
      };
      reader.onerror = () => this.stopShadeReader();
      this.shadeReader = reader;
    } catch (e) {
      console.warn(`painted: no worker for the grass's shadows, they are read here (${String(e)})`);
    }
  }

  private stopShadeReader(): void {
    this.shadeReaderFailed = true;
    this.shadeReader?.terminate();
    this.shadeReader = undefined;
    // a bake that was out is lost with the worker: the next light asks again, and the main thread bakes it in slices
    this.coverLink.lost();
    this.coverSun = '';
    this.litMinute = -1;
  }

  /** Whether the valley came back a moment ago from behind a room: its grass is then a whole visit behind, and catches up without its usual waits. */
  private justBack(): boolean {
    return !this.world.valleyRests && performance.now() - this.restedAt < BACK_MS;
  }

  /** Whether a map unit's sheet lies in the view; the grass's copies ask it only of a unit that is behind (ShadeCopies), just after a room. */
  private readonly unitSeen = (key: string): boolean => {
    const u = this.waterUnits.get(key)?.unit;
    if (!u) return false;
    const v = this.world.cameras.main.worldView;
    const x = this.x0 * T + u.x / ART;
    const y = this.y0 * T + u.y / ART;
    return x < v.right && x + u.w / ART > v.x && y < v.bottom && y + u.h / ART > v.y;
  };

  /** Hands the reader one sheet a frame whose copy the grass holds is behind it (ShadeCopies.due); just after a room those in the view come first. */
  private askShade(): void {
    const reader = this.shadeReader;
    if (!reader) return;
    const back = this.justBack();
    const unit = this.bladeShade.due(this.waterShadeAt, performance.now(), back ? this.unitSeen : undefined, back ? 0 : 1000);
    // just after a room the grass is told once the view's units are in, and once more when the rest are
    if (back && this.shadeNew && this.shadeTold !== this.waterShadeAt && !this.bladeShade.owed(this.waterShadeAt, this.unitSeen)) {
      this.shadeTold = this.waterShadeAt;
      this.shadeNew = false;
      this.shadeArrived++;
    }
    if (unit === undefined) {
      if (this.shadeNew && !this.bladeShade.waiting()) {
        this.shadeNew = false;
        this.shadeArrived++;
      }
      return;
    }
    const tex = this.waterUnits.get(unit)?.shade;
    if (!tex) {
      this.bladeShade.drop(unit);
      return;
    }
    const drawn = this.waterShadeAt;
    createImageBitmap(tex.canvas).then(
      (bitmap) => reader.postMessage({ unit, drawn, bitmap } satisfies ShadeAsk, [bitmap]),
      () => this.stopShadeReader(),
    );
  }

  /** the land's woods (painted-woods.ts), read beside the scene; absent for a land that has none or with `?nowoods` */
  private woodsLoad?: WoodsLoad;
  private woods?: PaintedWoods;
  /** the kit's pieces in the painting's colours (painted-bark.ts), made when the kit is lit; read by a rig */
  bark?: PaintedBark;

  /** the painting's own things in place of the kit's (painted-cuts.ts), read beside the scene; absent for a land that has none or with `?nocuts` */
  cutsLoad?: CutsLoad;
  /** the plate's pieces that wear a cut, by unit; worked out once a land */
  private plated?: ReturnType<typeof platedUnits>;
  private cuts?: PaintedCuts;

  /** The land's woods, once read: their trunks refuse the body like the plate's own, so the discs are made again. */
  setWoods(load: WoodsLoad | undefined): void {
    this.woodsLoad = load;
    this.discs = this.growthDiscs = undefined;
  }

  get coversGround(): boolean {
    return this.baseMode && !this.link;
  }
  /** a tile of the map under the painted scene's rectangle: the painting hides it, so the world paints no tile ground there (the per-pixel edge blend of those tiles was the stutter of a walk through the seams, private #44) */
  coversTile(tx: number, ty: number): boolean {
    return tx >= this.x0 && tx < this.x0 + this.scene.cols && ty >= this.y0 && ty < this.y0 + this.scene.rows;
  }
  private readonly deviceClock: boolean;
  /** a rig's lever: the race whose halo is drawn instead of the session's */
  raceOverride = '';
  /** the contact patch's numbers; a mount field so a rig can sweep them */
  contactCfg: Record<string, number> = { ...CONTACT };
  /** the defaults, for a rig that overrides some */
  readonly contactDefault = CONTACT;
  /** the drawn strength of the patch (eased) and the per-texture feet offsets read from the sheets */
  private contactA = 0;
  private contactFoot = '';
  private contactTarget = 0;
  /** deep grass hid the figure's feet last frame (stepGrassCut) */
  private feetHid = false;
  private feetHidOf?: Phaser.GameObjects.Sprite;
  /** each body whose shades grass lifts (stepRises) */
  private readonly rises = new Map<object, Rise>();
  /** screen pixels per art pixel asked by the query (`figzoom`), 0 = the default, PAINTED_SCREEN_PX_PER_ART_PX */
  figZoom = 0;
  private feetOff = new Map<string, { x: number; sole: Map<string, number>; stand: number }>();
  /** the scale of the drawn figure against the height the window and halo were tuned at (1 until the sheet is read), read once from the idle sheet facing down */
  private lastDelta = 16;
  private figK = 0;
  /** her silhouette sampled every SEE_SAMPLE art px (the drawing she stands in, readBody): [across from the frame's middle, up from the sole], art px as drawn */
  private figPts: [number, number][] = [];
  private readonly seePoints: [number, number][] = [];
  private readonly seeLand: [number, number][] = [];
  /** the highest of them */
  private figTop = 0;
  /** the points of each drawing read, by its sheet, and the facing and sheet they were last asked for */
  private readonly bodies = new Map<string, [number, number][]>();
  private readonly bodyFor = { sheet: '', facing: '' };
  /** the sheet she plays and how tall it draws her against them (figShare) */
  private shareOf = { key: '', k: 1 };
  /** whether what stands before her hides her: the see-through window opens only then (see-hidden.ts) */
  private readonly hidden = new HiddenBody();
  /** the masks of the kit's frames, one store for the grass and the window: a land without blades has them too */
  private readonly masks = new FrameMasks((key) => this.world?.sheetAlpha?.(key));
  private readonly readMask = (f: Phaser.Textures.Frame) => this.masks.of(f);
  /** a halo's question reads no picture: one with a body whose picture nobody has read yet has no answer until the worker has read it */
  private readonly maskSoon = (f: Phaser.Textures.Frame) => {
    const mask = this.masks.soon(f);
    if (mask === undefined) this.unread = true;
    return mask;
  };
  private unread = false;
  /** the scene object each sprite of `sprites` was cut from, by index */
  private spriteObj: PaintedObject[] = [];
  private edge: Phaser.GameObjects.Sprite[] = [];
  private edgeGround?: { w: number; h: number; px: Uint8ClampedArray };
  private edgeFoot = '';
  private edgeRgb: [number, number, number] = [0, 0, 0];
  /** the town people's edges: eight flat copies each, and the ground their feet stand on, read again when they move (they do not yet) */
  private folkEdge = new Map<Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, { copies: Phaser.GameObjects.Image[]; foot: string; rgb: [number, number, number] }>();
  constructor(raw: Bundle, scene: PaintedScene, base: string, hold: Set<string>, tileMeans: [number, number, number], stage: number,
    presence: { edge: boolean; contact: boolean; circle?: GroundCircleLook; seeThrough: boolean; figZoom?: number; link?: boolean; deviceClock?: boolean; base?: boolean } = { edge: true, contact: true, seeThrough: false }, tiles?: PaintedTiles,
    pieces?: unknown, trees?: unknown) {
    this.tiles = tiles;
    this.figZoom = presence.figZoom ?? 0;
    this.link = presence.link ?? false;
    this.baseMode = presence.base ?? false;
    this.deviceClock = presence.deviceClock ?? false;
    this.edgeOn = presence.edge;
    this.contactOn = presence.contact;
    this.circleLook = presence.circle ?? circleOf('');
    this.seeThrough = presence.seeThrough;
    this.scene = scene;
    this.pictureIds = parsePieces(pieces, scene.id);
    this.cutSides = cutSidesOf(this.pictureIds);
    if (pieces && !this.pictureIds) console.warn(`painted: ${scene.id}'s pieces file was refused, no painted lamps or panes`);
    const treesFile = parseTrees(trees, scene.id);
    if (trees && !treesFile) console.warn(`painted: ${scene.id}'s trees file is not one this game reads: the kit's oaks stand in their place`);
    this.paintedTrees = this.baseMode ? joinTrees(treesFile, this.pictureIds, scene.objects) : new Map();
    const joined = [...this.paintedTrees.values()];
    for (const tree of joined) {
      this.treeByFoot.set(tileKey(tree.trunk.fx, tree.trunk.fy), tree);
      for (const o of tree.parts) this.treeByPiece.set(o.i, tree);
    }
    this.fallNeeds = new Set(joined.length ? scene.objects.filter((p) => joined.some((t) => t.parts.includes(p) || this.crownNear(t.box, p))).map((p) => p.i) : []);
    const lost = this.baseMode ? (treesFile?.trees.length ?? 0) - joined.length : 0;
    if (lost) console.warn(`painted: ${lost} trees of ${scene.id}'s file name a piece this land has not`);
    this.tileMeans = tileMeans;
    this.waterStage = stage;
    this.base = base;
    this.hold = hold;
    this.rows = lightRowsOf(scene);
    const { map, x0, y0 } = this.baseMode ? baseOf(raw.map, scene) : widen(raw.map, scene, this.link);
    this.x0 = x0;
    this.y0 = y0;
    const sprites = castScaled({ ...raw.sprites });
    const whole = { w: scene.width, h: scene.height, frames: 1, density: 4 as const };
    // a streamed land's units carry these (painted-stream.ts): none of them is loaded whole
    if (!tiles) for (const n of WHOLE_LAYERS) sprites[`painted:${n}`] = { url: `${base}/${n}.png`, ...whole };
    // the river's own layers only for a land with a river course: a still-water land reads the bed alone (StillWater), and the five whole layers it never read cost 89 MB of texture (V5b)
    if (scene.river.sLength) {
      for (const n of RIVER_LAYERS) sprites[`painted:${n}`] = { url: `${base}/${n}.png`, ...whole };
      sprites['painted:water-lut'] = { url: `${base}/water-lut.png`, w: 256, h: 2, frames: 1, density: 4 };
      sprites['painted:water-tiles'] = { url: `${base}/water-tiles.png`, w: 384, h: 128, frames: 1, density: 4 };
    }
    if (scene.footline) sprites['painted:footline'] = { url: `${base}/footline.png`, ...whole };
    if (!tiles) for (const n of ['objects', 'objects-n']) sprites[`painted:${n}`] = { url: `${base}/${n}.png`, w: scene.sheet.w, h: scene.sheet.h, frames: 1, density: 4 };
    // one sun for the picture and the shadows: the standard's two hours as the shadow's shear, its wash taken off (the light is the sun's now)
    const light = raw.params.light;
    const params = {
      ...raw.params,
      light: light && {
        ...light,
        keys: light.keys.map((k) => ({ ...k, pct: 0 })),
        sun: { alpha: 100, cap: 400, keys: this.sunKeys(shearOf) },
      },
    };
    this.bundle = { ...raw, map, sprites, params } as Bundle;
    (window as unknown as { __painted: PaintedMount }).__painted = this;
  }

  private local(x: number, y: number): [number, number] {
    return [x - this.x0, y - this.y0];
  }

  /** since when the walk has been held at an unlit unit's edge (0: not held), and the longest hold so far in ms (read by the rig) */
  private heldSince = 0;
  heldLongest = 0;

  /**
   * Whether the walk in direction (dx, dy) waits this frame: a streamed land holds the step into a unit not lit yet while she is near its edge (PaintedStream.holdStep), for
   * HOLD_MAX ms at most; then she walks on whatever is there. A whole land never holds.
   */
  holdsWalk(dx: number, dy: number, now: number): boolean {
    // a walk held against a trunk or a wall moves no camera but is still a walk: it keeps the walking share of the frame (walking()), never the still land's long slices (private #44 H, 26.11)
    if (dx !== 0 || dy !== 0) this.movedAt = now;
    const st = this.stream;
    if (!st || (dx === 0 && dy === 0) || !st.holdStep(dx, dy)) {
      this.heldSince = 0;
      return false;
    }
    if (this.heldSince === 0) this.heldSince = now;
    const held = now - this.heldSince;
    this.heldLongest = Math.max(this.heldLongest, Math.min(held, HOLD_MAX));
    return held < HOLD_MAX;
  }

  // ------------------------------------------------------------ scene

  /** The grass's sheet in parts, before `build` asks for it: the scene runs them a few ms at a time (scenes/world.ts). */
  *grassSheet(world: Phaser.Scene): Generator<void> {
    if (this.bladesLoad && this.tiles && !this.hold.has('noblades') && !this.hold.has('nothreads') && world.game.renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer) {
      try {
        yield* threadSheet(world.textures, this.realGrass);
      } catch (e) {
        // thrown here it would end the scene's build behind the title: `sow` asks for the sheet again, and keeps the blades when it cannot be made
        console.warn(`painted: the grass's sheet was not made ahead (${String(e)})`);
      }
    }
  }

  *prepareSeatWoods(): Generator<void> {
    if (!this.seatLand) this.initSeats();
    const woods = this.woodsLoad;
    if (!woods || !this.seatLand || this.seatedWoods) return;
    const copies = this.seatLand.sources.filter((source) => source.tintAt);
    const h = Math.max(woods.sheet.height, ...copies.map((source) => source.tintAt![1] + source.h));
    const spread = (base: HTMLCanvasElement): HTMLCanvasElement => {
      if (!copies.length) return base;
      const canvas = document.createElement('canvas');
      canvas.width = base.width;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('the woods sheet could not be copied');
      ctx.drawImage(base, 0, 0);
      for (const { sx, sy, w, h, tintAt } of copies) ctx.drawImage(base, sx, sy, w, h, tintAt![0], tintAt![1], w, h);
      return canvas;
    };
    const positions = new Map(copies.map(({ id, tintAt }) => [id.slice(6), tintAt!]));
    const place = <T extends { id: string; sx: number; sy: number }>(piece: T): T => {
      const at = positions.get(piece.id);
      return at ? { ...piece, sx: at[0], sy: at[1] } : piece;
    };
    const { data, normal } = woods;
    const seated = (sheet: HTMLCanvasElement): void => {
      this.seatedWoods = {
        data: { ...data, sheet: { w: sheet.width, h: sheet.height }, trees: data.trees.map(place), stones: data.stones?.map(place) },
        sheet, normal: normal && spread(normal),
      };
    };
    if (this.builtSeats?.files['woods.png']) {
      seated(woods.sheet);
      return;
    }
    let ready = false;
    void createImageBitmap(spread(woods.sheet)).then((b) => this.seatPicture(this.seatUrl('woods.png'), b, b.width, b.height)).then((pair) => {
      if (!pair) return;
      const [flipped, plain] = pair;
      flipped.close();
      const canvas = document.createElement('canvas');
      canvas.width = plain.width;
      canvas.height = plain.height;
      const ctx = canvas.getContext('2d');
      ctx?.drawImage(plain, 0, 0);
      plain.close();
      if (ctx) seated(canvas);
    }).catch((error: unknown) => console.warn(`painted: the woods kept their own colours (${String(error)})`)).finally(() => { ready = true; });
    while (!ready) yield;
  }

  private seatedWoods?: WoodsLoad;

  build(world: unknown): void {
    this.world = world as WorldShape;
    if (!this.seatLand) this.initSeats();
    for (const [sprite, on] of this.seatWaiting) this.seatSprite(sprite, on);
    this.seatWaiting.clear();
    const w = this.world;
    // The foot-row measuring lever also owns the main camera's bit for pieces.
    const rowsHeld = this.hold.has(ROWS_LEVER);
    const cull = this.offview = installPaintedOffview(w, () => rowsHeld || this.hold.has(OFFVIEW_CULL_LEVER), this.offviewWork);
    this.air = undefined;   // its images were the last scene's
    this.wet = undefined;
    this.wetTargets = undefined;
    this.wetStones = undefined;
    this.wetKit.clear();
    this.cutsKept.clear();
    this.wetSeen = -1;
    this.wetGrassSeen = 0;
    this.wetGrassAt = -Infinity;
    // what a moment throws (a step, a blow, a catch) is this land's own air; held, the air throws nothing
    if (w.effects) {
      w.effects.thrower = (texture, style, x, y, ground, n) => !this.hold.has('air') && this.airOf().throwBits(texture, style, x, y, ground, n);
      w.effects.ringer = (kind, x, y, n) => void (this.hold.has('air') || this.airOf().throwRings(kind, x, y, n));
    }
    this.chimneyRising = undefined;
    // an emitter the scene adds later (a burst's) is idle from the moment it is added: it would otherwise draw one frame before hideAir
    // (the scene's event fires after the object's own, which put it on the update list, so the removal takes)
    w.events.on('addedtoscene', (obj: unknown) => {
      const key = (obj as { texture?: { key?: string } } | null)?.texture?.key ?? '';
      if (cutFromPainted(key) && idleEmitter(w, obj)) (obj as Phaser.GameObjects.Components.Visible).setVisible(false);
      if (this.wetOn && WET_KIT.test(key)) this.wetLies(obj as Phaser.GameObjects.Image);
    });
    if (rowsHeld) {
      const rows = new FootRows(STRIP_DEPTH_MIN, STRIP_DEPTH_MAX);
      const step = (): void => rows.step(w.children.list as unknown as Parameters<FootRows['step']>[0], w.cameras.main.id);
      w.events.on(Phaser.Scenes.Events.PRE_RENDER, step);
      // one walk of the list a frame, however often the scene is started again: the lever is there to be measured
      w.events.once(Phaser.Scenes.Events.SHUTDOWN, () => w.events.off(Phaser.Scenes.Events.PRE_RENDER, step));
    }
    // what follows the figure (her rim, her contact shadow, the see-through window, the halo) reads her place and depth after the world has moved her
    // this frame: in update() it read the last frame's, and walking up (her depth falling) the rim copies sat at her depth + 1.5 - in front of her, a flat
    // silhouette over her whole body - and every follower trailed her by a frame (6 art px at a run)
    w.cameras.main.on(Phaser.Cameras.Scene2D.Events.FOLLOW_UPDATE, () => {
      this.followed = true;
      this.aimShine();
    });
    w.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.dropTreeCopy();
      this.bark?.releaseSources(() => false);
    });
    w.events.on(Phaser.Scenes.Events.POST_UPDATE, (time: number, delta: number) => {
      this.stepEdge();
      this.stepKitTrees();
      this.stepContact(this.lastDelta);
      this.stepCircle();
      this.standStep();
      this.stepLow();   // before the see-through: it reads the depth a piece has this frame, not the last one's
      this.stepSeeThrough(this.lastDelta);
      this.stepFront();
      this.hidden.settle(this.figPts);   // the pieces and the front windows have both marked what they cover
      this.stepStrips();
      this.stepFooting();
      this.blades?.step(time, delta);
      this.stepGrassCut();
      this.stepHalo(); // after what crops and masks her: its cut-out is cut the same way
      this.stepCreatureCuts();
      this.stepRises();
      this.stepWoods();
    });
    const scene = this.scene;
    const x = this.x0 * T;
    const y = this.y0 * T;
    const textures = w.textures;
    if (this.bladesLoad && this.tiles && !this.hold.has('noblades')) {
      this.blades = new PaintedBlades(this.bladesLoad, ART, { meadow: (sx, sy) => this.meadowAt(sx, sy), shade: (sx, sy) => this.bladeShadeOf(sx, sy), wet: (sx, sy) => this.bladeWetOf(sx, sy), wind: () => this.wind, headOf: (key) => this.frontHeadOf(key), people: () => w.people as Phaser.GameObjects.Sprite[], tool: () => w.heldTool, seated: (o) => this.spriteHasSeat(o) }, this.masks);
      this.blades.build(w, x, y);
      if (!this.hold.has('nothreads')) this.blades.sow(this.threads());
    }
    if (this.woodsLoad) {
      this.woods = new PaintedWoods(this.seatedWoods ?? this.woodsLoad, ART);
      this.woods.build(w, x, y, (sprite) => cull.addDraw(sprite));
      this.woods.shadePlate(scene.objects, x, y);
    }
    if (mistOver(scene.id)) {
      this.mist = new PaintedMist(w, { width: scene.width, height: scene.height, drift: () => this.fogDrift, walker: () => [w.body.x - this.x0 * 64, w.body.y - this.y0 * 64], lit: () => !this.tiles || (this.settled() && !!(this.stream?.standingLit() || this.stream?.nearLit())), coming: () => (this.alphaUnit ? [this.alphaUnit, ...this.alphaQueue] : this.alphaQueue).map((u) => this.tiles!.units.findIndex((v) => v.ux === u.ux && v.uy === u.uy)), hold: this.hold }, scene.objects);
      if (this.tiles) this.mist.units(this.mistUnits(this.tiles));
      this.layMist(this.mist);
      this.woods?.boxes().forEach((b) => (b.lies ? this.mist!.stones(`woods:${b.id}`, b, this.cleared.has(b.id) ? undefined : b.a) : this.mist!.tree(`woods:${b.id}`, b, b.a)));
    }
    if (!this.hold.has('cloud')) this.cloudShade = new CloudShade(w, w.noCast, { x, y, w: scene.width / ART, h: scene.height / ART }, [0, firstRow(this.bundle.map) * T]);
    if (this.tiles) {
      this.buildStream(x, y, cull);
      return;
    }
    const normalOf = (key: string, normal: string): void => {
      textures.get(key).setDataSource(textures.get(normal).getSourceImage() as HTMLImageElement);
    };
    normalOf('painted:ground', 'painted:ground-n');
    normalOf('painted:walls', 'painted:walls-n');
    normalOf('painted:objects', 'painted:objects-n');
    w.lights.enable();
    this.sun = w.lights.addLight(0, 0, 1e9, 0xffffff, 1, 1);

    const lay = (key: string, depth: number): Phaser.GameObjects.Image => {
      const img = w.add.image(x, y, key).setOrigin(0).setScale(1 / ART).setDepth(depth);
      w.noCast.add(img);
      return img;
    };
    lay('painted:ground', 0.5).setLighting(true).setVisible(drawn(true, this.hold, 'ground'));
    this.wallShade = lay(this.makeWallShade(), 0.53).setBlendMode(Phaser.BlendModes.MULTIPLY);
    lay('painted:walls', 0.55).setLighting(true).setVisible(drawn(true, this.hold, 'walls'));

    const sheet = textures.get('painted:objects');
    // two sheets of sheared copies: what leaned before low growth did (its shadow is read at the density of a sheet nobody registered, as it always was),
    // and low growth, whose shadow is read at the density of the picture it was cut from, as it always was
    const windKeys = { tall: this.bakeWind(false), low: this.bakeWind(true) };
    this.readSheetAlpha();
    this.readFootLine();
    this.origin = [x, y];
    this.buildCover(x, y);
    for (const o of scene.objects) {
      const lean = this.leanFor(o);   // a part of the mass is cut at ground-line bands: neighbours must not sway out of phase, so none leans (the whole mass leaned 3 px as one)
      const name = `${o.i}:0`;
      if (!lean) sheet.add(name, 0, o.sx, o.sy, o.w, o.h);
      const cx = x + (o.x0 + o.w / 2) / ART;
      const bottom = y + (o.y0 + o.h) / ART;
      const spr = w.add.sprite(cx, bottom, lean ? (castPad(o.kind, o.h) > 0 ? windKeys.tall : windKeys.low) : 'painted:objects', name);
      // with a foot-line map the mass lies under everything that stands; what stands in front of the figure is drawn again over her (stepFront)
      const low = !!this.footline && isMassPiece(o, scene);
      spr.setOrigin(0.5, 1).setScale(1 / ART).setDepth(low ? Math.max(y + 0.5, 3.6) : (o.fy + 1) / ART + y).setLighting(true).setData('rest', lean ? `${o.i}:r` : name).setData('kind', o.kind);
      w.noCast.add(spr);
      this.sprites.push(spr);
      this.spriteObj.push(o);
      cull.add(spr, paintedPieceBounds(spr, o, ART));
      if (lean) {
        const l: Leaner = { o, spr, lean, shown: 0, box: leanBoxOf(spr.x, spr.y, o.w, o.h, lean, ART) };
        if (GROUND_COVER.has(o.kind)) {
          // the foot's cell: a wall's top or the water gives no sway; everything else is ground
          const cell = scene.cells[Math.min(scene.rows - 1, Math.max(0, Math.floor(o.fy / scene.cell)))]?.[Math.min(scene.cols - 1, Math.max(0, Math.floor(o.fx / scene.cell)))];
          l.cover = { gate: cell === '#' || cell === '~' ? 0 : 1, shade: 1, push: 0 };
          this.covers.push(l);
        }
        this.leaners.push(l);
      }
    }
    this.buildStand(y, cull);

    // the water lies over the shadow layers and reads them from its own copy, because a shadow takes less off water than off land
    const shade = textures.createCanvas('painted:water-shade', scene.width, scene.height);
    if (!shade) throw new Error('painted: the water shade was refused');
    this.waterShade = shade;
    if (scene.river.sLength) this.water = w.add.shader(
      {
        name: 'painted-water',
        fragmentSource: WATER_FS,
        setupUniforms: (set: (name: string, value: unknown) => void) => {
          ['uD', 'uBed', 'uS', 'uN', 'uRefl', 'uLut', 'uTiles', 'uShade'].forEach((u, i) => set(u, i));
          set('uSize', [scene.width, scene.height]);
          set('uTint', this.tintOfWater);
          set('uReflTint', this.reflTint);
          set('uSun', this.sunOfWater);
          set('uFade', this.hold.has('shadow') ? 0 : this.fadeOfWater);
          set('uSpec', this.specOfWater);
          set('uSparkle', this.sparkleOfWater);
          set('uWarm', this.warmOfWater);
          set('uL', this.sunDir);
          set('uTime', this.waterTime);
          set('uSTop', scene.river.sTop);
          set('uNTop', scene.river.nTop);
          set('uStage', this.waterStage);
          set('uMeans', this.tileMeans);
          set('uWindDrift', this.windDrift);
        },
      } as unknown as Phaser.Types.GameObjects.Shader.ShaderQuadConfig,
      x,
      y,
      scene.width / ART,
      scene.height / ART,
      ['painted:water-d', 'painted:water-bed', 'painted:flow-s', 'painted:flow-n', 'painted:water-refl', 'painted:water-lut', 'painted:water-tiles', 'painted:water-shade'],
    ) as Phaser.GameObjects.Shader;
    this.water?.setOrigin(0).setDepth(2.6);
    if (!scene.river.sLength) {
      const still = new StillWater(w, x, y, scene, ART, () => this.waterTime, 'painted:water-shade', 2.6, () => !this.hold.has('flatwater'), () => this.hold.has('sunlane'), () => !this.hold.has('plainmarks'), () => this.hold.has('snow'));
      if (still.any) this.still = still;
    }

  }

  /**
   * A streamed land (V5b): its units come in as the player nears them (painted-stream.ts), each unit's ground and walls an image of its own and its pieces cut from its own
   * sheet. A piece's sprite is made now, hidden, and shows once its unit's sheet is a texture, so every list that runs by the scene's piece index stays as it is. The light is
   * flat until a unit's relief lands (line 7 of the V5b note). What reads the whole land (the wind's sheets, the wall shade, the water, the mist, the cover, the pieces' alpha)
   * waits for its own per-unit bake.
   */
  private buildStream(x: number, y: number, cull: ReturnType<typeof installPaintedOffview>): void {
    const w = this.world;
    const tiles = this.tiles!;
    w.lights.enable();
    this.sun = w.lights.addLight(0, 0, 1e9, 0xffffff, 1, 1);
    this.origin = [x, y];
    for (const o of this.scene.objects) {
      const spr = w.add.sprite(x + (o.x0 + o.w / 2) / ART, y + (o.y0 + o.h) / ART, '__DEFAULT');
      spr.setOrigin(0.5, 1).setScale(1 / ART).setDepth((o.fy + 1) / ART + y).setLighting(true).setVisible(false).setData('rest', `${o.i}:0`).setData('kind', o.kind);
      w.noCast.add(spr);
      this.sprites.push(spr);
      this.spriteObj.push(o);
      cull.add(spr, paintedPieceBounds(spr, o, ART));
    }
    this.buildStand(y, cull);
    const early = this.early;
    w.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.seatsEnabled = false;
      this.bakeWorker?.terminate();
      this.bakeWorker = undefined;
      this.groundReply?.stop();
      this.groundReply = undefined;
      this.seatLand = undefined;
      this.seatGroundPending.clear();
      this.seatGroundFallback.clear();
      this.grassFallback.clear();
      this.seatedWoods = undefined;
      this.seatArt.clear();
      this.seatSprites.clear();
      for (const key of this.seatSkins.keys()) this.dropSeatSkin(key);
      this.seatWaiting.clear();
      for (const done of this.seatPictures.values()) done();
      this.seatPictures.clear();
      for (const picture of this.groundBaked.splice(0)) picture.bitmap.close();
      this.groundLay?.gen.return(false);
      this.groundLay?.bitmap.close();
      this.groundLay = undefined;
      this.baking.clear();
      clearInterval(this.bakeWatch);
      this.bakeWatch = undefined;
    });
    this.stream = new PaintedStream<Blob | HTMLImageElement, GrassGroundPair>(
      tiles.units,
      this.base,
      {
        fetch: (url) => {
          const file = url.slice(this.base.length + 1);
          const selected = this.seatFile(file);
          const layer = this.earlyKeyOf(url);
          const key = layer && earlyUnitKey(layer, file, selected);
          return this.landPicture(file, key && early.has(key) ? early.get(key) : undefined);
        },
        // an ImageBitmap, made off the main thread: the texture upload of a decoded <img> copied it again on the main thread (17 to 46 ms a layer, twice per texture, on this laptop's GPU),
        // from a bitmap it is 2 to 3 ms (the stutter bars of the preview, private #44). Decoded both ways (decodeLayer): the flipped one is what the texture is uploaded from, the
        // plain one is its image (public #1013: uploaded from the plain bitmap, every unit showed turned over in place)
        decode: (b, layer, unit) => this.decodeUnit(b, layer, unit),
        upload: (key, img, layer, unit) => this.uploadUnit(key, img, layer, unit),
        band: (key) => this.bandUnit(key),
        ...(this.realGrass ? { discard: discardGrassGround } : {}),
        drop: (key, layer, unit, was) => this.dropUnit(key, layer, unit, was),
        failed: (key, e) => {
          if (key.startsWith('painted:ground@')) this.skipGroundSeats(key);
          console.warn(`painted: ${key} did not load (${String(e)})`);
        },
      },
      () => performance.now(),
      STREAM,
    );
  }

  /** the early fetch's key of a unit file (mountPainted starts the units round the start before the boot) */
  private earlyKeyOf(url: string): string | undefined {
    return this.tiles && url.startsWith(`${this.base}/`) ? fileKey(this.tiles.units, url.slice(this.base.length + 1)) : undefined;
  }

  /**
   * A layer's texture: before the land is first lit, made whole in this frame (first light waits for nothing); after, made empty and laid by bands of BAND_ROWS, one band a
   * frame (bandUnit), and the scene builds on it once the last is in.
   */
  private uploadUnit(key: string, pair: GrassGroundPair, layer: StreamLayerMeta, unit: StreamUnitMeta): void | 'bands' {
    return timed(`up.${layer.name}`, () => {
      if (this.litSince !== undefined && !this.hold.has('nobands') && this.startBands(key, pair, layer, unit)) return 'bands';
      for (const cut of pair.cuts ?? []) cut.close();
      // the upload is of the flipped bitmap (decodeLayer); the plain one stays as the image the CPU readers draw from
      const t = this.world.textures.exists(key) ? null : this.world.textures.addImage(key, pair[0] as unknown as HTMLImageElement);
      bandsLaid.n++;
      if (t) t.source[0]!.image = pair[1] as unknown as HTMLImageElement;
      if (!this.keepsFlipped()) pair[0].close();
      this.layUnit(key, layer, unit, pair.mask);
      return undefined;
    });
  }

  /**
   * The texture of `key` made empty (bandStorage) under the plain bitmap as its image, which is what the CPU readers draw from, and its bands to lay, one a frame (bandUnit),
   * cut from the flipped bitmap: its rows from the top are the picture's from the bottom, which is how the storage holds them. False when the renderer offers no way or the
   * layer is one band (the whole upload then).
   */
  private startBands(key: string, pair: GrassGroundPair, layer: StreamLayerMeta, unit: StreamUnitMeta): boolean {
    const textures = this.world.textures;
    const [flipped, img] = pair;
    if (textures.exists(key) || img.height <= BAND_ROWS) return false;
    const tex = this.bandStorage(img.width, img.height);
    if (!tex) return false;
    const t = textures.addGLTexture(key, tex as unknown as Phaser.Renderer.WebGL.Wrappers.WebGLTextureWrapper);
    if (!t) {
      tex.destroy();
      return false;
    }
    t.source[0]!.image = img as unknown as HTMLImageElement;
    const gen = this.laidByBands(tex, flipped, `band.${layer.name}`, undefined, pair.cuts);
    gen.next(); // the cuts start now, off the main thread
    this.bandJobs.set(key, { gen, layer, unit, flipped, mask: pair.mask, plain: pair.cuts ? img : undefined });
    return true;
  }

  /** A layer laid by bands: its next band, and once the last is in, what the scene builds on it. True then. */
  private bandUnit(key: string): boolean {
    const job = this.bandJobs.get(key);
    if (!job) return true;
    if (!job.gen.next().done) return false;
    this.bandJobs.delete(key);
    if (!this.keepsFlipped()) job.flipped.close();
    timed(`up.${job.layer.name}`, () => this.layUnit(key, job.layer, job.unit, job.mask));
    return true;
  }

  /**
   * A texture's normal map set to another texture's storage, shared, not copied. A new source in a pixel-art game sets its filter, and Phaser's filter call uploads the storage again
   * from its pixels in this frame (a whole upload's cost; a storage laid by bands it emptied: the relief then lit as zero normals, darker everywhere). The storage was made with
   * that filter (bandStorage, addImage), so the one call is skipped for this join.
   */
  private shareStorage(tex: Phaser.Textures.Texture, store: BandTex): void {
    const up = store.update;
    store.update = () => undefined;
    try {
      tex.setDataSource(store as unknown as HTMLImageElement);
    } finally {
      store.update = up;
    }
  }

  /** An empty texture storage of w x h, made by the renderer's own call with the scale mode and flip a texture from an image gets, so it is the storage the whole upload would give. */
  private bandStorage(w: number, h: number, flipY = true): BandTex | undefined {
    const r = this.world.sys.game.renderer as unknown as BandGL;
    if (!r.gl || !r.glTextureUnits || !r.glWrapper || !r.createTextureFromSource) return undefined;
    return r.createTextureFromSource(null, w, h, Phaser.ScaleModes.DEFAULT, false, flipY);
  }

  /**
   * A texture made after first light, uploaded once (B4a, private #44 H): `addImage` uploads the picture, and a pixel-art game's filter call uploads it a second time in the same
   * frame. Here the storage is made empty (bandStorage) and the picture laid into it by one texSubImage2D, so the source `put` lays (a bitmap, or a canvas, flipped as a texture of
   * an image is) goes up once. The texture's image, which the CPU readers draw from, is `image`. Undefined when the renderer offers no way (the caller takes the whole upload).
   */
  private textureOnce(key: string, w: number, h: number, flipY: boolean, image: CanvasImageSource, put: (gl: WebGLRenderingContext) => void): Phaser.Textures.Texture | undefined {
    if (this.hold.has('nobands4a') || (key.startsWith('painted:wall-shade') ? this.hold.has('noshade4a') : this.hold.has('nobitmap4a')) || this.litSince === undefined) return undefined;
    const store = this.bandStorage(w, h, flipY);
    if (!store) return undefined;
    const textures = this.world.textures;
    const t = textures.addGLTexture(key, store as unknown as Phaser.Renderer.WebGL.Wrappers.WebGLTextureWrapper);
    if (!t) {
      store.destroy();
      return undefined;
    }
    t.source[0]!.image = image as unknown as HTMLImageElement;
    this.laidOnce(store, put);
    return t;
  }

  /** A picture laid into a texture's storage whole, by one texSubImage2D (`put`), with the flip and premultiply the storage was made with. */
  private laidOnce(store: BandTex, put: (gl: WebGLRenderingContext) => void): void {
    const r = this.world.sys.game.renderer as unknown as BandGL;
    timed('once', () => {
      r.glTextureUnits!.bind(store, 0);
      r.glWrapper!.updateTexturing({ texturing: { flipY: store.flipY, premultiplyAlpha: store.pma } });
      put(r.gl!);
      bandsLaid.n++;
      store.generateMipmap();
    });
  }

  /**
   * A bitmap laid into a texture's storage by bands of at most BAND_ROWS rows, one band a step (texSubImage2D, as painted-front's uploadDirect does). The bands are cut from the
   * bitmap off the main thread first (the steps before they are made do nothing). Rows are counted from the top as the whole upload stores them: a bitmap's upload ignores the
   * flip and premultiply flags (WebGL 1.0, 5.14.8), so each band lands where its rows would. A generator dropped half way, or whose `alive` turns false, stops and closes its cuts;
   * it returns whether the last band went in.
   */
  private *laidByBands(tex: BandTex, img: ImageBitmap, name: string, alive: () => boolean = () => true, prepared?: ImageBitmap[]): Generator<void, boolean, void> {
    const bh = grassBandHeight(img.height);
    const rows: [number, number][] = [];
    for (let y = 0; y < img.height; y += bh) rows.push([y, Math.min(bh, img.height - y)]);
    let cuts = prepared;
    let failed = false;
    let over = false;
    if (!prepared) void Promise.all(rows.map(([y, h]) => createImageBitmap(img, 0, y, img.width, h))).then(
      (c) => {
        if (over) for (const b of c) b.close();
        else cuts = c;
      },
      (e: unknown) => {
        // no cuts: the bitmap goes up whole, in the next step
        console.warn(`painted: a ${img.width} x ${img.height} picture could not be cut into bands (${String(e)})`);
        failed = true;
      },
    );
    try {
      if (prepared) yield;
      while (!cuts && !failed) yield;
      if (!alive()) return false;
      const r = this.world.sys.game.renderer as unknown as BandGL;
      const gl = r.gl!;
      const put = (src: ImageBitmap, y: number): void =>
        timed(name, () => {
          r.glTextureUnits!.bind(tex, 0);
          r.glWrapper!.updateTexturing({ texturing: { flipY: tex.flipY, premultiplyAlpha: tex.pma } });
          gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, gl.RGBA, gl.UNSIGNED_BYTE, src);
          bandsLaid.n++;
        });
      if (!cuts) put(img, 0);
      else
        for (let i = 0; i < cuts.length; i++) {
          if (i > 0) yield;
          if (!alive()) return false;
          put(cuts[i]!, rows[i]![0]);
          cuts[i]!.close();
        }
      tex.generateMipmap();
      // what a whole upload's storage holds as its source: Phaser's filter call uploads a storage again from it (null would empty it)
      tex.pixels = img;
      return true;
    } finally {
      over = true;
      for (const b of cuts ?? []) b.close();
    }
  }

  /** What a layer whose texture is whole builds: the relief joined to its colour, the ground and walls images, the pieces on the objects sheet. */
  private layUnit(key: string, layer: StreamLayerMeta, unit: StreamUnitMeta, mask?: GrassGroundPair['mask']): void {
    const w = this.world;
    const textures = w.textures;
    const [x, y] = this.origin;
    const relief = layer.name.endsWith('-n');
    const colourKey = relief ? layerKey(unit, layer.name.slice(0, -2)) : key;
    const normalKey = relief ? key : layerKey(unit, `${layer.name}-n`);
    // the relief joins its colour whichever is whole first; the colour's normal map is the relief's own texture, not a second copy of it (that copy was half a relief's upload)
    if (textures.exists(colourKey) && textures.exists(normalKey) && !this.bandJobs.has(colourKey) && !this.bandJobs.has(normalKey)) {
      const relief = textures.get(normalKey).source[0]!;
      if (this.keepsFlipped()) textures.get(colourKey).setDataSource((relief.glTexture as unknown as BandTex).pixels as HTMLImageElement);
      else this.shareStorage(textures.get(colourKey), relief.glTexture as unknown as BandTex);
    }
    if (relief) {
      if (layer.name === 'objects-n') this.lipUnit(unit);
      return;
    }
    if (layer.name === 'ground' || layer.name === 'walls') {
      const ground = layer.name === 'ground';
      const image = (): Phaser.GameObjects.Image => {
        const im = w.add.image(x + unit.x / ART, y + unit.y / ART, key).setOrigin(0).setScale(1 / ART).setDepth(ground ? 0.5 : 0.55).setLighting(!ground || groundLit(this.hold));
        im.setVisible(drawn(true, this.hold, ground ? 'ground' : 'walls'));
        w.noCast.add(im);
        return im;
      };
      if (ground) {
        const im = image();
        if (!this.realGrass) {
          this.startGrass(key, unit, im);
          this.askGrassBake(unit);
        }
        else if (mask && this.tiles?.grass?.mask) timed('ground.install', () => {
          this.installMeadowPixels(unit, mask);
          this.askGrassBake(unit);
        });
        this.unitImgs.set(key, [im]);
        this.seatGroundPending.delete(key);
        return;
      }
      this.unitImgs.set(key, this.wallCuts(unit).map((r) => image().setCrop(r.x, r.y, r.w, r.h)));
      this.shadeQueue.push({ unit, on: true, first: true });
      return;
    }
    if (layer.name !== 'objects') return;
    const tex = textures.get(key);
    const ui = this.tiles!.units.findIndex((u) => u.ux === unit.ux && u.uy === unit.uy);
    this.tiles!.pieces.forEach((at, i) => {
      if (!at || at[0] !== ui) return;
      const o = this.scene.objects[i]!;
      const name = `${o.i}:0`;
      if (!tex.has(name)) tex.add(name, 0, at[1], at[2], o.w, o.h);
      const spr = this.sprites[i];
      if (spr) {
        const visible = !this.isCleared(i);
        spr.setTexture(key, name).setVisible(visible);
        this.meshes.get(spr)?.setVisible(visible);
      }
    });
    this.lipUnit(unit);
    this.alphaQueue.push(unit);
    this.litMinute = -1;
  }

  /** Where the land's walls are (a land without the file draws them and their shade a whole unit at a time). */
  setWalls(raw: unknown): void {
    this.walls = parseWalls(raw, this.scene.id);
    if (raw && !this.walls) console.warn(`painted: ${this.scene.id}'s walls file was refused, whole units are drawn`);
  }

  /** The parts of a unit its walls and their shade are drawn in. */
  private wallCuts(unit: StreamUnitMeta): PxRect[] {
    return wallCuts(this.walls, unit, this.hold.has('fullwalls'));
  }

  /** The land's stand readings (a land without the file draws every piece whole). */
  setStand(raw: unknown): void {
    this.stands = parseStands(raw, this.scene.id);
    if (raw && !this.stands) console.warn(`painted: ${this.scene.id}'s stand file was refused, its pieces are drawn whole`);
  }

  /** the land's reading of a piece's ground rows, or none: the file does not name it, or `nostand` holds the rows off (every piece is then whole and sways as its kind does) */
  private readingOf(pic: number): PieceStand | undefined {
    const id = this.hold.has('nostand') ? undefined : pieceOf(this.pictureIds, pic);
    return id === undefined ? undefined : this.stands?.pieces[id];
  }

  /** how far a piece of this land may lean: 0 for one the stand file reads, its kind's lean for every other */
  private leanFor(o: PaintedObject): number {
    return pieceLean(o, this.readingOf(o.i) !== undefined);
  }

  /** The reading the night's light takes for a picture (painted-stand.ts litStand, or cutCrown for a crown cut from its tree); none under `?hold=norows`, a proof's lever that lights every piece from its one foot row. */
  private litStandOf(pic: number): PieceStand | undefined {
    if (this.hold.has('norows')) return undefined;
    const id = pieceOf(this.pictureIds, pic);
    const cut = id === undefined ? undefined : CUT_CROWNS[id];
    if (!cut) return litStand(this.stands, id);
    const of = (piece: string): PaintedObject | undefined => this.scene.objects.find((q) => pieceOf(this.pictureIds, q.i) === piece);
    const crown = of(id!);
    const under = of(cut.under);
    return crown && under && cutCrown(crown, under, cut);
  }

  /** the boxes of a piece's parts that cast nothing (painted-stand.ts castlessBoxes), by picture; read once, none for a leaning piece (its frame is a sheared copy) */
  private castlessKept = new Map<number, { castless?: [number, number, number, number][] }>();
  /** how far under its picture's last row a piece's lowest part meets the ground, world px (a gable whose wall another piece draws), by picture: a light there reaches it too */
  private dropKept = new Map<number, number>();
  private dropOf(pic: number, h: number): number {
    let got = this.dropKept.get(pic);
    if (got === undefined) this.dropKept.set(pic, (got = Math.max(0, lowestRow(this.litStandOf(pic)) + 1 - h) / ART));
    return got;
  }
  private castlessOf(pic: number): { castless?: [number, number, number, number][] } {
    let got = this.castlessKept.get(pic);
    if (!got) {
      const id = pieceOf(this.pictureIds, pic);
      const boxes = castlessBoxes(id === undefined ? undefined : this.stands?.pieces[id]);
      got = boxes.length ? { castless: boxes } : {};
      this.castlessKept.set(pic, got);
    }
    return got;
  }

  /** The pieces the stand file names (by id, through the pieces file) drawn row by row; none of them sways (painted-wind.ts pieceLean). Once the pieces' sprites exist. */
  private buildStand(y: number, cull: ReturnType<typeof installPaintedOffview>): void {
    if (!this.stands || this.hold.has('nostand')) return;
    const stand = new PaintedStand(this.world, this.origin, ART, Math.max(y + 0.5, 3.6), (im) => this.dropSeeMask(im), (im, spr) => cull.addPart(im, spr));
    this.sprites.forEach((spr, k) => {
      const o = this.spriteObj[k]!;
      const st = this.readingOf(o.i);
      if (st && !isMassPiece(o, this.scene)) stand.add(o, spr, st, pieceLean(o) > 0);
    });
    this.stand = stand;
  }

  /** Once a frame: the pieces drawn row by row follow their sprites; one is cut into rectangles when its picture can first be asked where it has a pixel. */
  private standStep(): void {
    this.stand?.step((s) => {
      const o = this.scene.objects[s.i]!;
      if (this.tiles ? !this.pieceAlpha.has(o.i) : !this.sheetAlpha) return undefined;
      return (x, y) => this.alphaAt(o, y, x) > 0;
    });
  }

  /** The land's occluders, once the scene is read (a land without them draws as it did). */
  setOccluders(data: Occluders | undefined): void {
    if (data && this.tiles) this.occ = new OccIndex(data, this.tiles.units);
  }

  /**
   * The walls' strips over the actors behind them (painted-occlude.ts). Every actor of the world that is not a piece of the painting (the figure, kit props, animals, their
   * shadows) asks the land's occluders which rectangles lie over its box with a foot below its own; those rectangles are shown, each as a crop of its unit's own walls texture at
   * the rectangle's place and at the depth of its foot, lit as the walls are, and the rest are given back to the unit's pool. The plate's pixels are hard (no soft edge), so a strip
   * changes nothing where nothing stands behind it. Run after the world has moved everything this frame (POST_UPDATE); a frame with no actor near a wall draws no strip.
   * (Every strip resident cost 10 ms a frame at the town: DECISIONS 2026-11-30.)
   */
  private stepStrips(): void {
    const occ = this.occ;
    const w = this.world;
    const ox = this.origin[0];
    const oy = this.origin[1];
    const want = this.stripWant;
    want.clear();
    const children = w.children.list as Phaser.GameObjects.Sprite[];
    if (occ) for (let i = 0; i < children.length; i++) {
      const o = children[i]!;
      const key = o.texture?.key;
      if (!key) continue;
      let actor = this.actorKeys.get(key);
      if (actor === undefined) this.actorKeys.set(key, (actor = !PIECE_KEY.test(key)));
      if (!actor) continue;
      const d = o.depth;
      if (d < STRIP_DEPTH_MIN || d >= STRIP_DEPTH_MAX || !o.visible) continue;
      // an actor that has not moved, changed frame or scale since the last frame asks the same rectangles
      let c = this.actorAsks.get(o);
      if (!c || c.x !== o.x || c.y !== o.y || c.f !== o.frame || c.fx !== o.flipX || c.sx !== o.scaleX || c.sy !== o.scaleY || c.d !== d) {
        const ids = c?.ids ?? [];
        ids.length = 0;
        // Effects use the scene's existing fx-/senses- convention. They and the contact patch can be covered by a strip using their frame bounds.
        const readsAlpha = o === w.player || (o !== this.contact && !key.startsWith('fx-') && !key.startsWith('senses-'));
        const ob = readsAlpha ? this.opaqueBox(o) : undefined;
        const sx = Math.abs(o.scaleX);
        const sy = Math.abs(o.scaleY);
        const fw = o.frame.cutWidth;
        const l = ob ? (o.flipX ? fw - ob[2] : ob[0]) : 0;
        const r = ob ? (o.flipX ? fw - ob[0] : ob[2]) : fw;
        const left = (o.x - o.displayWidth * o.originX + l * sx - ox) * ART;
        const top = (o.y - o.displayHeight * o.originY + (ob ? ob[1] : 0) * sy - oy) * ART;
        this.stripAsk.clear();
        occ.query(left, top, left + (r - l) * sx * ART, top + ((ob ? ob[3] : o.frame.cutHeight) - (ob ? ob[1] : 0)) * sy * ART, d - oy, ART, this.stripAsk);
        // A strip that misses the whole frame cannot need a tighter box. The figure already read hers for footing.
        if (readsAlpha && o !== w.player && this.stripAsk.size > 0 && !this.boxes.has(o.frame)) this.registerStripAlpha(o.texture);
        for (const id of this.stripAsk) ids.push(id);
        if (c) {
          c.x = o.x;
          c.y = o.y;
          c.f = o.frame;
          c.fx = o.flipX;
          c.sx = o.scaleX;
          c.sy = o.scaleY;
          c.d = d;
        } else {
          c = { x: o.x, y: o.y, f: o.frame, fx: o.flipX, sx: o.scaleX, sy: o.scaleY, d, ids };
          this.actorAsks.set(o, c);
        }
      }
      for (let j = 0; j < c.ids.length; j++) want.add(c.ids[j]!);
    }
    // a moving caster's shadow (hers, an animal's) lies under the strips' depths and reaches past its frame: the walls in front of the caster are asked about the shadow's box too, at its depth
    if (occ) w.cast?.eachOwnShadow(this.ownStripQuery ??= this.queryOwnStrip.bind(this));
    this.stripImgs.forEach(this.releaseStrip, this);
    if (!occ) return;
    for (const id of want) {
      if (this.stripImgs.has(id)) continue;
      const unit = occ.unitOf(id);
      const key = layerKey(unit, 'walls');
      if (!this.unitImgs.has(key)) continue;
      const rect = occ.rects[id]!;
      const pool = this.poolOf(key);
      const im = pool.pop() ?? this.newStrip(key, unit);
      im.setCrop(rect[0] - unit.x, rect[1] - unit.y, rect[2], rect[3]).setDepth(stripDepth(oy, rect[4], ART)).setVisible(true);
      this.stripImgs.set(id, { im, key });
    }
  }

  private ownStripQuery?: PaintedMount['queryOwnStrip'];

  private queryOwnStrip(caster: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, shade: Phaser.GameObjects.Image): void {
    const oy = this.origin[1];
    const left = (shade.x - this.origin[0]) * ART;
    const top = (shade.y - oy) * ART;
    this.occ!.query(left, top, left + shade.displayWidth * ART, top + shade.displayHeight * ART, caster.depth - oy, ART, this.stripWant);
  }

  private releaseStrip(st: { im: Phaser.GameObjects.Image; key: string }, id: number): void {
    if (this.stripWant.has(id)) return;
    st.im.setVisible(false);
    this.poolOf(st.key).push(st.im);
    this.stripImgs.delete(id);
  }

  /** The land's ground list (painted-kinds.ts), once read; a land without it lands its rain by the map's tile tags. */
  setGround(data: unknown): void {
    this.ground = parseGround(data, this.scene.id);
  }

  /** What a drop leaves at a world point, from the land's own picture and data; undefined off the land or with neither read, and then the map's tags answer. */
  landingAt(x: number, y: number): import('./rain').Landing | undefined {
    if (!this.ground && !this.waterMask) return undefined;
    const [ox, oy] = this.origin;
    if (this.wet?.pooled((x - ox) * ART, (y - oy) * ART)) return 'ripple';
    return kindAt(this.ground, this.waterMask, (x - ox) * ART, (y - oy) * ART);
  }

  /** The world row a drop comes to rest on when it would end at a world point: the top below, where the picture has the front of a step. */
  restAt(x: number, y: number): number {
    const [ox, oy] = this.origin;
    return oy + restOn(this.ground?.steps, (x - ox) * ART, (y - oy) * ART) / ART;
  }

  /** The land's footings, once read (a land without them draws every figure whole). */
  setFootings(data: Footings | undefined): void {
    this.footings = data;
  }

  /** Where each piece meets the ground (painted-heights.ts), once read; a land without the file covers by one row. */
  setHeights(data: unknown): void {
    this.heights = parseHeights(data, this.scene.id);
    if (data && !this.heights) console.warn(`painted: ${this.scene.id}'s heights file was refused, a lying piece covers by one row`);
  }

  /** Which pieces lie along the ground and which are sunk into it (painted-rests.ts), once read; a land without the file has every piece standing. */
  setRests(data: unknown): void {
    this.rests = parseRests(data, this.scene.id);
  }

  /** The land's "rock" pieces that are no stone (see-waist.ts), after its pieces file; a land without the file takes every rock as stone. */
  setNotStone(data: unknown): void {
    this.notStone = notStoneOf(data, this.pictureIds, this.scene.id);
  }

  /** The land's emitters and openings files, once read. */
  setEmitters(emitters: unknown, openings?: unknown): void {
    this.emitters = parseEmitters(emitters, this.scene.id);
    this.chimneyRising = undefined;
    this.openings = parseOpenings(openings, this.scene.id);
    if ((emitters && !this.emitters) || (openings && !this.openings)) console.warn(`painted: ${this.scene.id}'s emitters or openings file was refused, no painted lamps or panes`);
    // the rests name pieces by id: one this land lacks, or every one with no pieces file, stands, and a fire ring so missed is not used (hearthSpot)
    const lost = lostRests(this.rests, this.pictureIds).length;
    if (lost) console.warn(`painted: ${this.scene.id}'s rests name ${lost} pieces ${this.pictureIds ? 'that this land lacks' : 'with no pieces file to find them by'}: they stand`);
  }

  /** The land's reflective pieces' data: its glass panes (derived from its openings) and its lamp heads (derived from its emitters). */
  private shineData(): ShineData | undefined {
    const windows = shinePanes(this.openings, this.pictureIds, this.scene.objects);
    const lamps = this.lampHeads();
    return windows.length || lamps.length ? { windows, lamps } : undefined;
  }

  /** Scene piece `i` draws a lamp (its emitters file gives it a light): a lamp's post, which its own light lights bounded (pool-casters.ts readyLights, light.ts OWN_LIGHT). */
  /** The lit glass scene piece `i` draws, from its emitters. */
  private litGlass(i: number): Emitter[] | undefined {
    const id = this.pictureIds?.pieces[String(i)];
    return id ? this.emitters?.emitters[id]?.filter((e) => e.drawn === 'lit' && isLight(e)) : undefined;
  }

  /**
   * Scene piece `i`'s lit glass as a mask of its own `w` x `h` pixels (pool-casters.ts SheetMaps.glass): 1 inside a lit emitter's box, 2 on that box's palest GLASS.core share of
   * opaque pixels by their painted `rgba`, read over each pixel's 3 x 3 and grown from the palest as one piece (the flame's heart, which keeps its painted colour), or undefined when it draws no lit glass.
   */
  private glassOf(i: number, w: number, h: number, rgba: ArrayLike<number>): Uint8Array | undefined {
    const list = this.litGlass(i);
    if (!list?.length) return undefined;
    return glassMask(rgba, w, h, list);
  }

  /** Scene piece `i` draws a window (its openings): a house, whose lit windows light it as their own (pool-casters.ts readyLights `of`). */
  pieceHasWindows(i: number): boolean {
    const id = pieceOf(this.pictureIds, i);
    return id !== undefined && (this.openings?.openings[id]?.some((e) => e.kind === 'window') ?? false);
  }

  /** The woods' trees and the sheet's maps, for the night's pool to light them as it lights the plate's pieces (painted-woods.ts maps); none on a land without woods. */
  woodsCasters(): { sprites: readonly Phaser.GameObjects.Sprite[]; maps: SheetMaps; lies: (s: Phaser.GameObjects.GameObject) => boolean } | undefined {
    // `hold=nowoodspool` is a measure's lever: the before of the woods' pairs, the trees left to the ground's light
    if (this.hold.has('nowoodspool')) return undefined;
    const maps = this.woods?.maps();
    const { woods } = this;
    return woods && maps ? { sprites: woods.sprites, maps, lies: (s) => woods.lies(s) } : undefined;
  }

  /** Whether a piece of the land is built or lies there, no plant (painted-wind.ts GROWN): the night's pool lights it whole. */
  pieceIsBuilt(i: number): boolean {
    const o = this.spriteObj[i];
    return o !== undefined && !GROWN.has(o.kind);
  }

  /** Whether a painted block line names this piece as a heap. */
  pieceIsHeap(i: number): boolean {
    if (!this.heapPieces.size) return false;
    const o = this.spriteObj[i];
    const id = o && pieceOf(this.pictureIds, o.i);
    return id !== undefined && this.heapPieces.has(id);
  }

  /** Whether a piece of the land is a tree on spread roots (painted-wind.ts ROOTED): its night shadow starts from an oval foot. */
  pieceIsRooted(i: number): boolean {
    return ROOTED.has(this.spriteObj[i]?.kind ?? '');
  }

  /** Grass, a tuft, a fern, a plant or a flower: the night's light lays none on it (pieceCasters). */
  pieceIsGroundCover(i: number): boolean {
    return GROUND_COVER.has(this.spriteObj[i]?.kind ?? '');
  }

  pieceIsLamp(i: number): boolean {
    return drawsLight(this.emitters, this.pictureIds, i);
  }

  /** The land's lamp heads [x, y of the lit glass, the pool's row] in scene px, derived from its emitters (painted-emitters.ts lampHeads). */
  private lampHeads(): [number, number, number][] {
    return lampHeads(this.emitters, this.pictureIds, this.scene.objects);
  }

  /** Where the camp's fire stands, in world units, on a land that paints its fire ring and can take it away; undefined keeps the fire on its tile. */
  hearthFoot(): [number, number] | undefined {
    const foot = hearthSpot(this.rests, this.pictureIds);
    return this.baseMode && foot ? [this.x0 * T + foot[0] / ART, this.y0 * T + foot[1] / ART] : undefined;
  }

  /** Where the logs and the flame stand inside the painted ring, in world units, and the depth just under the ring's stones (the pieces' own is `(fy + 1) / ART`), on a land that holds the ring whole; undefined on any other, where the kit's fire brings its own stones. */
  ringFire(): { x: number; y: number; under: number } | undefined {
    const ring = this.baseMode ? ringFireSpot(this.rests, this.pictureIds, this.scene.objects) : undefined;
    return ring && { x: this.x0 * T + ring.at[0] / ART, y: this.y0 * T + ring.at[1] / ART, under: this.y0 * T + (ring.behind + 1) / ART - 0.02 };
  }

  /** The camp's fire on this land in the world's art px, for the player's feet: where it stands on the painted ring, and the ring's own ground on a land that keeps it. */
  hearth(): Hearth {
    const at = this.hearthFoot();
    if (!at) return {};
    const foot: [number, number] = [at[0] * ART, at[1] * ART];
    if (!this.ringFire()) return { foot };
    const stones = this.scene.objects.filter((o) => this.rests!.hearth!.pieces.includes(pieceOf(this.pictureIds, o.i) ?? ''));
    const [x, y] = [this.x0 * T * ART, this.y0 * T * ART];
    return {
      foot,
      ring: {
        left: x + Math.min(...stones.map((o) => o.x0)),
        right: x + Math.max(...stones.map((o) => o.x0 + o.w)),
        top: y + Math.min(...stones.map((o) => o.y0)),
        bottom: y + Math.max(...stones.map((o) => o.y0 + o.h)),
      },
    };
  }

  /** The map's props with a foot on this land although their tile is open (painted-rests.ts `feet`). */
  propFeet(): readonly string[] {
    return this.rests?.feet ?? [];
  }

  /** Whether the painting holds a map prop itself (the town lantern is its painted lamp): the game then draws no sprite and hangs no second light there. */
  paints(id: string | undefined): boolean {
    return this.baseMode && paintsProp(this.rests, id);
  }

  /** The places restored so far: what stood only until one of them goes, its drawing and its foot line in one step. */
  placesRestored(restored: readonly string[]): void {
    // a land shown elsewhere than at its own place keeps its whole drawing (showPieces), so it keeps its lines too
    if (!this.baseMode || (restored.length === this.restored.length && restored.every((id, k) => id === this.restored[k]))) return;
    this.restored = [...restored];
    const had = [...this.cleared].join();
    this.layBlocks();
    if ([...this.cleared].join() === had) return;
    this.showPieces();
    for (const s of this.seatLand?.sources ?? []) {
      if (s.id.startsWith('woods:')) this.seatVisible(s, !this.cleared.has(s.id.slice(6)));
    }
    // the woods' stones that go with a restore leave the mist's map and the answers about what stands over a point too
    this.woods?.boxes().forEach((b) => b.lies && this.mist?.stones(`woods:${b.id}`, b, this.cleared.has(b.id) ? undefined : b.a));
    this.piecesVersion++;
    // the lamps' light on standing faces: the whole mask again, without what went (or with it, for a new game)
    this.standingFull = true;
    this.standingStale = true;
  }

  /** Tree joins are fixed at mount construction, so a fallen tree keeps the same parts until it regrows. */
  private readonly paintedTrees: ReadonlyMap<string, PaintedTree<PaintedObject>>;
  /** the pieces of the trees that lie felled now, by object number, and what still has to be worked out for those that fell or grew again since */
  private readonly felled = new Set<number>();
  private readonly alteredTrees = new Map<PaintedTree<PaintedObject>, { size: number; cover: number; birds: boolean }>();
  private readonly treeByPiece = new Map<number, PaintedTree<PaintedObject>>();
  private readonly treeByFoot = new Map<string, PaintedTree<PaintedObject>>();
  private shelterStanding?: (tree: PaintedTree<PaintedObject>, cover: number, birds: boolean) => void;
  private fallBoxes: PaintedFallBox[] = [];
  /** the forest floor's own masks, every tree standing; those with the felled trees out of them wait in `coverNext` until their first shade is laid (coverBaked), so the picture and the figure turn together */
  private coverWhole?: CoverMasks;
  private coverNext?: CoverMasks;
  private fallCoverStale = false;
  /** a felled tree is still in the forest floor's masks, because a crown near it has not been read yet: they are worked out again when one of `fallNeeds` arrives */
  private fallWaits = false;
  /** the trees that can fall and every crown their part of the forest floor is worked out from, by object number; their alpha is kept when their unit goes */
  private readonly fallNeeds: ReadonlySet<number>;
  private readonly fallAlpha = new Map<number, Uint8Array>();
  private fallCoverJob?: Generator<void, CoverMasks, void>;

  private trunkX(o: PaintedObject): number {
    return o.fx + (oakFootOf(this.cutsLoad?.data, pieceOf(this.pictureIds, o.i))?.[0] ?? 0);
  }

  private cutArt(textures: Phaser.Textures.TextureManager): PaintedCuts | undefined {
    if (this.cutsLoad && !this.cuts) this.cuts = new PaintedCuts(textures, this.bundle, this.cutsLoad, this.x0, this.y0);
    return this.cuts;
  }

  kitOakCenter(textures: Phaser.Textures.TextureManager, x: number, y: number): number {
    return this.cutArt(textures)?.oakCenter(x, y) ?? x;
  }

  oakStage(ref: string, x: number, y: number, tile?: readonly [number, number]) {
    const trunk = tile && this.paintedTrees.get(tileKey(...tile))?.trunk;
    return this.cuts?.oakStage(ref, x, y, trunk && pieceOf(this.pictureIds, trunk.i));
  }

  /** Where the painting's own tree of a node's tile has its foot, in world units; undefined where the painting has none and the kit's oak stands. */
  treeFoot(tx: number, ty: number): [number, number] | undefined {
    const o = this.paintedTrees.get(tileKey(tx, ty))?.trunk;
    return o && [this.x0 * T + this.trunkX(o) / ART, this.y0 * T + (o.fy + 1) / ART];
  }

  /** The full height of the tree of a tile, in world units. */
  treeHeight(tx: number, ty: number): number | undefined {
    const tree = this.paintedTrees.get(tileKey(tx, ty));
    return tree && (tree.trunk.fy + 1 - tree.box.y0) / ART;
  }

  /** Shelter follows the drawn piece, even when the seat is on a tile beside the trunk. */
  treeShelter(width: number, onChange: () => void): { crowns: Map<number, Crown>; birds: Map<number, Crown>; cuttable: Set<number> } {
    const links = new Map<number, PaintedTree<PaintedObject>>();
    const crowns = crownTiles(this.shelter, this.scene.id, this.scene.cell, this.x0, this.y0, width, (piece, tile) => {
      const tree = this.treeByPiece.get(Number(piece?.split('#')[1]));
      if (tree) links.set(tile, tree);
      else links.delete(tile);
    });
    const birds = new Map(crowns);
    const seats = new Map<PaintedTree<PaintedObject>, { tile: number; crown: Crown }[]>();
    for (const [tile, tree] of links) {
      const list = seats.get(tree) ?? [];
      list.push({ tile, crown: crowns.get(tile)! });
      seats.set(tree, list);
    }
    // Some fellable trunks were added after the shelter file. Give those trees a seat at their foot when it is free.
    for (const [key, tree] of this.paintedTrees) {
      if (seats.has(tree)) continue;
      const [tx, ty] = key.split(',').map(Number) as [number, number];
      const tile = ty * width + tx;
      if (crowns.has(tile)) continue;
      const { box, trunk } = tree;
      const crown: Crown = {
        x: this.x0 + (box.x0 + box.w / 2) / ART_PX,
        y: this.y0 + (box.y0 + box.h / 4) / ART_PX,
        foot: this.y0 + (trunk.fy + 1) / ART_PX,
        lean: [this.x0 + trunk.fx / ART_PX - tx - 0.5, this.y0 + (trunk.fy + 1) / ART_PX - ty - 1],
      };
      links.set(tile, tree);
      crowns.set(tile, crown);
      birds.set(tile, crown);
      seats.set(tree, [{ tile, crown }]);
    }
    const update = (tree: PaintedTree<PaintedObject>, cover: number, oldEnough: boolean): void => {
      const fx = this.x0 + tree.trunk.fx / ART_PX;
      const fy = this.y0 + (tree.trunk.fy + 1) / ART_PX;
      for (const { tile, crown } of seats.get(tree) ?? []) {
        if (cover === 0) {
          crowns.delete(tile);
          birds.delete(tile);
          continue;
        }
        const [x, y] = treePoint(crown.x, crown.y, fx, fy, cover);
        const [cx, cy] = [tile % width + 0.5, Math.floor(tile / width) + 1];
        const lean = crown.lean ?? [0, 0];
        const [sx, sy] = treePoint(cx + lean[0], cy + lean[1], fx, fy, cover);
        const seat: Crown = cover === 1 ? crown : { x, y, foot: fy, lean: [sx - cx, sy - cy] };
        crowns.set(tile, seat);
        if (oldEnough) birds.set(tile, seat);
        else birds.delete(tile);
      }
    };
    for (const [tree, { cover, birds: oldEnough }] of this.alteredTrees) update(tree, cover, oldEnough);
    this.shelterStanding = (tree, cover, oldEnough) => {
      if (!seats.has(tree)) return;
      update(tree, cover, oldEnough);
      onChange();
    };
    return { crowns, birds, cuttable: new Set(links.keys()) };
  }

  /** The pieces under axe blows move together about the drawn foot. */
  poseTree(tx: number, ty: number, dx: number, angle: number): boolean {
    const tree = this.paintedTrees.get(tileKey(tx, ty));
    if (!tree) return false;
    const [x, y] = this.treeFoot(tx, ty)!;
    const size = this.alteredTrees.get(tree)?.size ?? 1;
    const shadowSize = growthStep(size);
    const trunkX = this.trunkX(tree.trunk);
    const rad = (angle * Math.PI) / 180;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    for (const o of tree.parts) {
      const spr = this.sprites[this.spriteObj.indexOf(o)];
      if (!spr) continue;
      const ox = (o.x0 + o.w / 2 - trunkX) / ART;
      const oy = (o.y0 + o.h - tree.trunk.fy - 1) / ART;
      const rx = ox * c - oy * s;
      const ry = ox * s + oy * c;
      spr.setPosition(x + dx + rx * size, y + ry * size).setAngle(angle);
      if (size !== 1) {
        const caster = this.world.cast?.of(spr);
        if (caster) {
          caster.growthScale = shadowSize;
          const at = caster.growthAt ??= [0, 0];
          at[0] = x + dx + rx * shadowSize;
          at[1] = y + ry * shadowSize;
        }
      }
    }
    return true;
  }

  /** Pose only the joined pieces. The slower fields are invalidated only at a named age. */
  growTree(tx: number, ty: number, size: number, cover: number, birds: boolean): void {
    const tree = this.paintedTrees.get(tileKey(tx, ty));
    if (!tree) return;
    const previous = this.alteredTrees.get(tree);
    const oldSize = previous?.size ?? 1;
    const oldCover = previous?.cover ?? 1;
    if (oldSize === size && oldCover === cover && (previous?.birds ?? true) === birds) return;
    if (size === 1 && cover === 1 && birds) this.alteredTrees.delete(tree);
    else this.alteredTrees.set(tree, { size, cover, birds });
    if (oldSize !== size) {
      for (const o of tree.parts) {
        if (size === 0) this.felled.add(o.i);
        else this.felled.delete(o.i);
        // a young tree stands on its own small contact until it is whole
        const seat = this.seatsOfPiece.get(o.i);
        if (seat) this.seatVisible(seat, this.standsWhole(o.i) && !this.isCleared(o.i));
        const spr = this.sprites[this.spriteObj.indexOf(o)];
        if (!spr) continue;
        if (size > 0) spr.setScale(size / ART);
        if (size === 0 || size === 1) {
          const caster = this.world.cast?.of(spr);
          if (caster) caster.growthScale = caster.growthAt = undefined;
        }
        if ((oldSize === 0) !== (size === 0)) {
          const a = this.isCleared(o.i) ? 0 : 1;
          const visible = size > 0 && spr.texture.key !== '__DEFAULT';
          spr.setAlpha(a).setVisible(visible);
          const mesh = this.meshes.get(spr);
          mesh?.setAlpha(a);
          mesh?.setVisible(visible);
        }
      }
      if (size > 0) this.poseTree(tx, ty, 0, 0);
      if (this.woods) {
        const foot = this.treeFoot(tx, ty)!;
        for (const o of tree.parts) this.woods.plateShade(o.i, size, foot);
      }
    }
    if (oldCover !== cover || (previous?.birds ?? true) !== birds) {
      this.growthDiscs = undefined;
      this.footGrowth = undefined;
      this.shelterStanding?.(tree, cover, birds);
      this.piecesVersion++;
      this.litMinute = -1;
      this.fallBoxes.push(tree.box);
      this.standingStale = true;
      this.fallCoverStale = true;
    }
  }

  treeSize(tx: number, ty: number): number {
    const tree = this.paintedTrees.get(tileKey(tx, ty));
    return (tree && this.alteredTrees.get(tree)?.size) ?? 1;
  }

  /** A copy of the painted tree for the shared fall animation, turning about the painted trunk's foot. */
  fallingTree(tx: number, ty: number): Phaser.GameObjects.Sprite[] | undefined {
    const tree = this.paintedTrees.get(tileKey(tx, ty));
    if (!tree) return undefined;
    const parts = tree.parts.map((o) => ({ o, spr: this.sprites[this.spriteObj.indexOf(o)] }));
    if (parts.some(({ spr }) => !spr?.visible || spr.alpha === 0)) return undefined;
    parts.sort((a, b) => a.spr!.depth - b.spr!.depth);
    const [x, y] = this.treeFoot(tx, ty)!;
    const trunkX = this.trunkX(tree.trunk);
    const w = this.world;
    return parts.map(({ o, spr }) => {
      const source = spr!;
      const f = source.frame;
      const ghost = w.add.sprite(x, y, source.texture.key, f.name)
        .setScale(source.scaleX, source.scaleY).setData('base', source.scaleY).setAngle(source.angle).setDepth(source.depth).setLighting(true).setTint(source.tintTopLeft);
      ghost.setOrigin((trunkX - o.x0 + (f.width - o.w) / 2) / f.width, (tree.trunk.fy + 1 - o.y0) / o.h);
      w.noCast.add(ghost);
      ghost.once(Phaser.GameObjects.Events.DESTROY, () => w.noCast.delete(ghost));
      return ghost;
    });
  }

  /** What a piece covers of the land, from its alpha as read; undefined until its unit's alpha is in. */
  private shapeOfPiece(o: PaintedObject): Shape | undefined {
    const alpha = this.tiles ? this.pieceAlpha.get(o.i) ?? this.fallAlpha.get(o.i) : this.sheetAlpha && Uint8Array.from({ length: o.w * o.h }, (_, at) => this.alphaAt(o, Math.floor(at / o.w), at % o.w));
    return alpha && { x0: o.x0, y0: o.y0, w: o.w, h: o.h, alpha };
  }

  private standingShape(o: PaintedObject, shape: Shape): Shape {
    const tree = this.treeByPiece.get(o.i);
    const size = tree && this.alteredTrees.get(tree)?.cover;
    return tree && size !== undefined && size > 0 ? growthShape(shape, tree, size) : shape;
  }

  /** A crown that the forest floor's shade round tree `o` is read from (fallenCover's box). */
  private crownNear(o: PaintedFallBox, p: PaintedObject): boolean {
    const by = 2 * (COVER.span + 8 * COVER.half) + 8;
    return CANOPY.has(p.kind) && paintedMeets({ x0: o.x0 - by, y0: o.y0 - by, w: o.w + 2 * by, h: o.h + 2 * by }, p);
  }

  /** The pieces that stand now, their unit loaded, and meet the box of `o`: what the lamps' mask holds there. */
  private shapesOn(o: PaintedFallBox): Shape[] {
    const out: Shape[] = [];
    for (const p of this.scene.objects) {
      if (!paintedMeets(o, p) || this.isCleared(p.i) || (this.tiles && !this.pieceAlpha.has(p.i))) continue;
      const s = this.shapeOfPiece(p);
      if (s) out.push(this.standingShape(p, s));
    }
    return out;
  }

  /** Patch the forest floor's masks in slices and pass the result to the existing cover bake. */
  /** The masks without the felled trees, their pieces read one a step: many trees down in one grove would hold a frame if they were read at once. A tree that falls meanwhile starts it over. */
  private *gatherFallen(whole: CoverMasks): Generator<void, CoverMasks, void> {
    const read = new Map<number, Shape | undefined>();
    const fallen: Shape[] = [];
    const growing: Shape[] = [];
    const near = new Map<number, Shape>();
    const replaced = new Set<number>();
    this.fallWaits = false;
    for (const [tree, { cover }] of this.alteredTrees) {
      if (cover === 1) continue;
      const own = tree.parts.filter((o) => CANOPY.has(o.kind));
      const crowns = this.scene.objects.filter((p) => !tree.parts.includes(p) && this.crownNear(tree.box, p));
      for (const o of [...own, ...crowns]) {
        if (read.has(o.i)) continue;
        const shape = this.shapeOfPiece(o);
        read.set(o.i, shape);
        // said at once: the piece may come in before this tree is done, and its coming asks for a new round only while one waits
        if (!shape) this.fallWaits = true;
        yield;
      }
      const shapes = own.map((o) => read.get(o.i));
      // with a crown unread its shade would be taken for the fallen tree's: the tree stays in the masks until it is read
      if (shapes.includes(undefined) || crowns.some((p) => !read.get(p.i))) continue;
      fallen.push(joinShapes(shapes as Shape[]));
      for (const o of own) replaced.add(o.i);
      if (cover > 0) for (const shape of shapes as Shape[]) growing.push(growthShape(shape, tree, cover));
      for (const p of crowns) if (!this.isCleared(p.i) || this.felled.has(p.i)) near.set(p.i, read.get(p.i)!);
      yield;
    }
    for (const i of replaced) near.delete(i);
    return yield* fallenCover(whole, this.scene.width, this.scene.height, fallen, [...near.values()], growing);
  }

  private stepFallCover(): boolean {
    const whole = this.coverWhole;
    if (!whole || (!this.fallCoverStale && !this.fallCoverJob)) return false;
    // a load with felled trees waits for the pieces' alpha, so its first shade is already without them
    if (this.tiles && (!this.settled() || this.alphaQueue.length || this.alphaJob)) return false;
    if (this.fallCoverStale) {
      this.fallCoverStale = false;
      this.fallCoverJob = this.gatherFallen(whole);
    }
    const t0 = performance.now();
    let r = this.fallCoverJob!.next();
    while (!r.done && performance.now() - t0 < FALL_COVER_MS) r = this.fallCoverJob!.next();
    if (!r.done) return true;
    this.fallCoverJob = undefined;
    if (r.value === (this.coverNext ?? this.coverM)) return true;
    this.coverJob = undefined;
    this.coverNext = r.value === this.coverM ? undefined : r.value;
    this.coverSun = '';
    this.litMinute = -1;
    return true;
  }

  private isCleared(i: number): boolean {
    if (this.felled.has(i)) return true;
    if (this.cleared.size === 0) return false;
    const id = pieceOf(this.pictureIds, i);
    return id !== undefined && this.cleared.has(id);
  }

  /** The painted fire ring shows while no fire with stones of its own stands on it. */
  hearthBuilt(built: boolean): void {
    this.fireStands = built;
    this.showPieces();
  }
  private fireStands = false;

  /** Alpha, not visibility: the streaming shows and hides pieces, and the cast shadow and the grass leave out what is not seen. */
  private showPieces(): void {
    if (!this.baseMode) return;
    this.sprites.forEach((spr, k) => {
      const { i } = this.spriteObj[k]!;
      const a = this.isCleared(i) ? 0 : hearthAlpha(this.rests, this.pictureIds, i, this.fireStands);
      const seat = this.seatsOfPiece.get(i);
      if (seat) this.seatVisible(seat, a !== 0 && this.standsWhole(i));
      spr.setAlpha(a);
      this.meshes.get(spr)?.setAlpha(a);
    });
  }

  /**
   * The ground lip of a unit's sunk pieces (L16, painted-rests.ts): once the unit's pieces and their relief are both whole, each sunk piece is drawn from a sheet of its own,
   * its picture and relief copied from the unit's and its bottom 1 to 3 art px cut, so the land's own ground shows over its lower edge, with the seam darkened above the cut.
   * Made once a unit (a few dozen small pieces), dropped with the unit. `hold=nolip` keeps the pieces whole (a measure's before). A land laid whole has no lip.
   */
  private lipUnit(unit: StreamUnitMeta): void {
    const sunk = sunkPieces(this.rests, this.pictureIds).filter((i) => !this.pieceHasSeat(i));
    if (sunk.length === 0 || !this.tiles || this.hold.has('nolip')) return;
    const textures = this.world.textures;
    const ck = layerKey(unit, 'objects');
    const nk = layerKey(unit, 'objects-n');
    if (!textures.exists(ck) || !textures.exists(nk) || this.bandJobs.has(ck) || this.bandJobs.has(nk)) return;
    const ui = this.tiles.units.findIndex((u) => u.ux === unit.ux && u.uy === unit.uy);
    const mine: { k: number; o: PaintedObject; sx: number; sy: number }[] = [];
    for (const i of sunk) {
      const at = this.tiles.pieces[i];
      const k = this.spriteObj.findIndex((o) => o.i === i);
      const spr = this.sprites[k];
      if (!at || at[0] !== ui || k < 0 || !spr || spr.texture.key !== ck) continue;
      mine.push({ k, o: this.spriteObj[k]!, sx: at[1], sy: at[2] });
    }
    if (mine.length === 0) return;
    const key = lipKey(unit);
    if (!textures.exists(key)) {
      const W = mine.reduce((n, m) => n + m.o.w + 1, 0);
      const H = Math.max(...mine.map((m) => m.o.h));
      const sheet = (name: string): CanvasRenderingContext2D => {
        const c = document.createElement('canvas');
        c.width = W;
        c.height = H;
        const ctx = c.getContext('2d', { willReadFrequently: true })!;
        let x = 0;
        for (const m of mine) {
          ctx.drawImage(textures.get(name).getSourceImage() as CanvasImageSource, m.sx, m.sy, m.o.w, m.o.h, x, 0, m.o.w, m.o.h);
          x += m.o.w + 1;
        }
        return ctx;
      };
      const colour = sheet(ck);
      const normal = sheet(nk);
      let x = 0;
      for (const m of mine) {
        const c = colour.getImageData(x, 0, m.o.w, m.o.h);
        const n = normal.getImageData(x, 0, m.o.w, m.o.h);
        cutLip(c.data, m.o.w, m.o.h, m.o.i, n.data);
        colour.putImageData(c, x, 0);
        normal.putImageData(n, x, 0);
        x += m.o.w + 1;
      }
      const tex = textures.addCanvas(key, colour.canvas);
      if (!tex) return;
      tex.setDataSource(normal.canvas);
      x = 0;
      for (const m of mine) {
        tex.add(`${m.o.i}:0`, 0, x, 0, m.o.w, m.o.h);
        x += m.o.w + 1;
      }
      tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
    }
    for (const m of mine) this.sprites[m.k]!.setTexture(key, `${m.o.i}:0`);
  }

  /**
   * The figure behind a wall's ragged base (painted-occlude.ts, footings): where she stands on a footing's columns, behind its row and under the wall's strips, her frame and its eight edge
   * copies are drawn only above that row, and her contact patch is not drawn (it lies below the row). A crop of the sprite, so nothing of the land is painted over; run after the strips,
   * which are asked for the whole frame. A fall crops her itself, so the footing lets go on the fall's first frame (before the fall's own crop starts) and a figure cut by someone else is left as it is.
   */
  private stepFooting(): void {
    const p = this.world.player;
    const [ox, oy] = this.origin;
    const under = (this.actorAsks.get(p)?.ids.length ?? 0) > 0;
    const mine = !this.world.falling && (this.footed || !p.isCropped);
    const wall = this.footings && under && mine ? footingRow(this.footings, (p.x - ox) * ART, (p.depth - oy) * ART - 1) : undefined;
    // a kit piece's foot, the same way; a foot seen beside the piece keeps its shade
    const piece = mine && this.world.footCut !== undefined ? (this.world.footCut - oy) * ART : undefined;
    const row = wall ?? piece;
    if (row === undefined) {
      if (this.footed) {
        p.setCrop();
        for (const e of this.edge) e.setCrop();
        this.footed = false;
      }
      return;
    }
    for (const s of [p, ...this.edge]) {
      const step = s.scaleY * ART;
      s.setCrop(0, 0, s.frame.cutWidth, rowsAbove((s.y - oy) * ART - s.originY * s.frame.cutHeight * step, step, s.frame.cutHeight, row));
    }
    if (wall !== undefined) {
      this.contact?.setVisible(false);
      this.circle?.setVisible(false);
    }
    this.footed = true;
  }

  /**
   * The box of a frame's opaque pixels (frame px: left, top, right, bottom), read once and kept: a bird's frame is 32 world px square round a body of a few, and asking for the
   * strips over the whole square would draw dozens of them for nothing. undefined where the frame cannot be read (the whole frame is then its box). The kit's frames are whole
   * sheet cells (no trim: cut size is real size), and a frame's pixels do not change once drawn; a canvas that is redrawn keeps the box of its first frame.
   *
   * A frame is never read on its own: each read is a readback that stalls the frame (12 to 50 ms the first time an animation showed, a hitch every time; #1163), so a sheet is
   * read once with all its frames, and the read is the one the shadow pass already made of the same sheet (sheet-alpha.ts) when it made one. A sheet nobody has read yet is read
   * at once for the figure, because her footing (stepFooting) reads whether a strip lies over her. For other actors, the frame counts as whole until alpha is available. A strip
   * that overlaps that frame can request its sheet in idle time.
   */
  private opaqueBox(o: Phaser.GameObjects.Sprite): Box | undefined {
    const f = o.frame;
    const known = this.boxes.get(f);
    if (known !== undefined) return known ?? undefined;
    const tex = o.texture;
    if (!tex) return undefined;
    if (o === this.world.player) {
      this.readSheet(tex);
      return this.boxes.get(f) ?? undefined;
    }
    // A caster may already have read this source. Use its alpha for this frame without reading other sources of the texture in the frame loop.
    const img = f.source?.image as CanvasImageSource | undefined;
    if (!img || !alphaKnown(img)) return undefined;
    const sheet = sheetAlpha(img);
    if (sheet && (f.cutX + f.cutWidth > sheet.w || f.cutY + f.cutHeight > sheet.h)) return undefined;
    const box = sheet ? opaqueBoxOf(sheet.alpha, sheet.w, f.cutX, f.cutY, f.cutWidth, f.cutHeight) : null;
    this.boxes.set(f, box);
    return box ?? undefined;
  }

  /** her sheet when the figure's sheets were last asked for (herSheetRead) */
  private herSheetAsked = '';

  /**
   * Whether the alpha of the sheet she is drawn from is in, for the deep grass's cut (cutStrips); never reads it here. When her sheet changes, it and the walking sheets of the same figure that are
   * loaded are asked for, one sheet an idle callback, so a sheet is read before she shows it in a patch.
   */
  private herSheetRead(p: Phaser.GameObjects.Sprite): boolean {
    const key = p.texture.key;
    if (key !== this.herSheetAsked) {
      this.herSheetAsked = key;
      this.registerStripAlpha(p.texture);
      const textures = this.world.textures;
      const figure = /^(.*\/[^/_]+)_(?:idle|jog|run|sneak|slow_walk|carry)_(?:front|back|left)$/.exec(key)?.[1];
      if (figure) for (const clip of ['idle', 'jog', 'run', 'sneak', 'slow_walk', 'carry']) for (const view of ['front', 'back', 'left']) {
        const other = `${figure}_${clip}_${view}`;
        if (textures.exists(other)) this.registerStripAlpha(textures.get(other));
      }
    }
    const img = p.frame.source?.image as CanvasImageSource | undefined;
    return !!img && alphaKnown(img);
  }

  /** Registers a strip's alpha request and schedules the sheet once. Each callback takes one sheet. */
  private registerStripAlpha(tex: Phaser.Textures.Texture): void {
    if (this.boxQueued.has(tex)) return;
    this.boxQueued.add(tex);
    this.boxQueue.push(tex);
    if (this.boxDraining) return;
    this.boxDraining = true;
    const idle = (globalThis as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    const next = (): void => {
      const t = this.boxQueue.shift();
      if (t) this.readSheet(t);
      if (this.boxQueue.length === 0) { this.boxDraining = false; return; }
      if (idle) idle(next, { timeout: 1000 }); else setTimeout(next, 50);
    };
    if (idle) idle(next, { timeout: 1000 }); else setTimeout(next, 50);
  }

  /**
   * Every frame of a sheet boxed from one read per source image: the whole source's alpha shared with the shadow pass when the source is small enough (sheet-alpha.ts),
   * else the frames' union drawn once into a canvas kept for reading; each frame's box is cut from that one array (opaque-box.ts). A sheet that cannot be read leaves its
   * frames whole (null), as a frame that could not be read always did.
   */
  private readSheet(tex: Phaser.Textures.Texture): void {
    this.boxQueued.add(tex);
    const bySource = new Map<unknown, Phaser.Textures.Frame[]>();
    try {
      for (const name of tex.getFrameNames(true)) {
        const f = tex.get(name);
        if (!f || this.boxes.has(f) || !(f.cutWidth > 0 && f.cutHeight > 0)) continue;
        let list = bySource.get(f.source);
        if (!list) bySource.set(f.source, (list = []));
        list.push(f);
      }
    } catch {
      return;
    }
    for (const frames of bySource.values()) {
      try {
        const img = frames[0]!.source.image as CanvasImageSource | undefined;
        const r = unionRect(frames.map((f) => ({ x: f.cutX, y: f.cutY, w: f.cutWidth, h: f.cutHeight })));
        if (!img || !r) throw new Error('unreadable');
        const size = img as unknown as { width: number; height: number };
        if (readsWhole(img) && r.x + r.w <= size.width && r.y + r.h <= size.height) {
          const sheet = sheetAlpha(img);
          if (!sheet) throw new Error('unreadable');
          for (const f of frames) this.boxes.set(f, opaqueBoxOf(sheet.alpha, sheet.w, f.cutX, f.cutY, f.cutWidth, f.cutHeight));
          continue;
        }
        const c = (this.boxCanvas ??= document.createElement('canvas'));
        c.width = r.w;
        c.height = r.h;
        const g = c.getContext('2d', { willReadFrequently: true })!;
        g.clearRect(0, 0, r.w, r.h);
        g.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
        const alpha = alphaOfRgba(g.getImageData(0, 0, r.w, r.h).data, r.w * r.h);
        for (const f of frames) this.boxes.set(f, opaqueBoxOf(alpha, r.w, f.cutX - r.x, f.cutY - r.y, f.cutWidth, f.cutHeight));
      } catch {
        for (const f of frames) this.boxes.set(f, null);
      }
    }
  }

  private poolOf(key: string): Phaser.GameObjects.Image[] {
    let p = this.stripPool.get(key);
    if (!p) this.stripPool.set(key, (p = []));
    return p;
  }

  private newStrip(key: string, unit: StreamUnitMeta): Phaser.GameObjects.Image {
    const w = this.world;
    const [x, y] = this.origin;
    const im = w.add.image(x + unit.x / ART, y + unit.y / ART, key).setOrigin(0).setScale(1 / ART).setLighting(true);
    w.noCast.add(im);
    this.strips.add(im);
    return im;
  }

  /**
   * The walls before body `p`, as covers of the night's light on it (world.ts coversOf): their pixels keep the wall's light. Without them a wall's stones before hidden legs took the
   * body's light, and the legs showed on the wall as a dull shape. Read from the list stepStrips made for this body the frame before (its box and depth are asked there), so a piece of
   * the painting, which asks for none, gets none.
   */
  stripCovers(p: object, out: (CasterCover & { key: string })[]): void {
    const ids = this.actorAsks.get(p)?.ids;
    if (!ids) return;
    for (const id of ids) {
      const st = this.stripImgs.get(id);
      if (!st) continue;
      let c = this.stripRecs.get(id);
      if (!c) this.stripRecs.set(id, (c = { key: st.key, cover: this.readStrip(id, st.key) }));
      out.push(c.cover);
    }
  }

  /** Rectangle `id` as a cover, its alpha read out of its unit's walls picture. */
  private readStrip(id: number, key: string): CasterCover & { key: string } {
    const r = this.occ!.rects[id]!;
    const unit = this.occ!.unitOf(id);
    const [x, y, w, h] = r;
    const alpha = new Uint8Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) alpha[j * w + i] = this.wallAlpha(key, x - unit.x + i, y - unit.y + j);
    return stripCover(id, r, alpha, this.origin[0], this.origin[1], ART);
  }

  /** Whether `o` is a wall's strip: it stands at its unit's corner with the whole unit's box, so what looks for near things by their place leaves it out. */
  isStrip(o: object): boolean {
    return this.strips.has(o);
  }

  /** A unit's strips go with it. */
  private dropStrips(key: string): void {
    for (const [id, st] of this.stripImgs) if (st.key === key) { this.world.noCast.delete(st.im); st.im.destroy(); this.stripImgs.delete(id); }
    for (const im of this.stripPool.get(key) ?? []) { this.world.noCast.delete(im); im.destroy(); }
    this.stripPool.delete(key);
    for (const [id, c] of this.stripRecs) if (c.key === key) this.stripRecs.delete(id);
  }

  /** The meadow's pass on a ground unit's image, once its mask is in: a land with no mask for it leaves the unit as it was. */
  private startGrass(key: string, unit: StreamUnitMeta, im: Phaser.GameObjects.Image): void {
    const mask = this.tiles?.grass?.mask;
    if (!mask) return;
    try {
      if (!installMeadow(this.world.game)) return;
    } catch {
      return; // a renderer without custom filters still plays; the meadow holds still
    }
    const ui = this.tiles!.units.findIndex((u) => u.ux === unit.ux && u.uy === unit.uy);
    const file = mask[ui];
    if (!file) return;
    const mk = `painted:grass@${unit.ux},${unit.uy}`;
    const entry: { im: Phaser.GameObjects.Image; mk: string; plate?: unknown; mu?: MeadowUnit } = { im, mk };
    this.grassUnits.set(key, entry);
    BROWSER_EARLY.fetch(`${this.base}/${file}`)
      .then((b) => this.decodeBoth(b))
      .then((img) => this.later('grass-mask', () => {
        if (this.grassUnits.get(key) !== entry) {
          img[0].close();
          img[1].close();
          return;
        }
        timed('meadow.read', () => this.readMeadow(unit, img[1]));
        const tex = this.bitmapTex(mk, img); // nearest from its making (a mask is read pixel for pixel, never blended)
        const plate = im.frame.source.glTexture;
        entry.plate = plate;
        entry.mu = {
          mask: tex,
          size: [unit.w, unit.h],
          at: [unit.x, unit.y],
          amp: 0,
          field: () => this.windTexture,
          fig: [0, 0, 0],
          bend: 0,
          on: true,
          flip: (plate as { flipY?: boolean }).flipY ? 1 : 0,
        };
        // the meadow's program is the lit quad's: an unlit ground (`hold=groundflat`) keeps the plain one, and the mask is still read for the blades
        if (groundLit(this.hold)) {
          meadowUnits.set(plate, entry.mu);
          im.setRenderNodeRole('BatchHandler', 'BatchHandlerMeadow');
        }
      }))
      .catch((e: unknown) => console.warn(`painted: ${file} did not load (${String(e)})`));
  }

  /** A unit's meadow mask kept as px for the CPU (the blades stand where it is set), and the blades made again for it. */
  private readMeadow(unit: StreamUnitMeta, bmp: ImageBitmap): void {
    if (!this.blades) return;
    const c = document.createElement('canvas');
    c.width = bmp.width;
    c.height = bmp.height;
    const x = c.getContext('2d', { willReadFrequently: true });
    if (!x) return;
    x.drawImage(bmp, 0, 0);
    this.installMeadowPixels(unit, x.getImageData(0, 0, bmp.width, bmp.height));
  }

  private installMeadowPixels(unit: StreamUnitMeta, { width, data }: NonNullable<GrassGroundPair['mask']>): void {
    const meadow = { x: unit.x, y: unit.y, w: unit.w, h: unit.h, k: width / unit.w, W: width, d: data };
    const old = this.realGrass ? this.meadowUnits.findIndex((u) => u.x === unit.x && u.y === unit.y) : -1;
    if (old < 0) this.meadowUnits.push(meadow);
    else this.meadowUnits[old] = meadow;
    this.blades?.refresh();
  }

  /** The meadow's clock, the walker and the hold, each frame: `hold=grass` takes the meadow off (every pixel the plate's own; `hold=wind` stops the leaning pieces and leaves the meadow to `grass`). */
  private stepGrass(delta: number): void {
    if (!this.grassUnits.size) return;
    const held = this.hold.has('grass');
    const w = this.world;
    const near = w.player.visible && !this.hold.has('grass');
    const dt = Math.min(0.1, delta / 1000);
    const target = near ? 1 : 0;
    this.grassBend += (target - this.grassBend) * (1 - Math.exp(-dt / (target > this.grassBend ? BEND.over : BEND.back)));
    if (target === 0 && this.grassBend < 0.02) this.grassBend = 0;
    const fx = w.body.x - this.x0 * 64;
    const fy = w.body.y - this.y0 * 64;
    for (const { mu } of this.grassUnits.values()) {
      if (!mu) continue;
      mu.amp = held || this.hold.has('grassamp0') ? 0 : 1;
      mu.fig[0] = fx;
      mu.fig[1] = fy;
      mu.fig[2] = near ? 1 : 0;
      mu.bend = this.grassBend;
      mu.on = !held && !this.hold.has('nomeadow'); // held: the pass is off, the plate goes the old way, so the rest frame is the old picture itself (`grassamp0` keeps it running at amp 0, to measure what the pass's own path costs)
    }
  }

  private dropUnit(key: string, layer: StreamLayerMeta, unit: StreamUnitMeta, was: boolean): void {
    if (layer.name === 'ground' && this.seatLand) {
      this.seatGroundPending.delete(key);
      this.groundDrops.set(key, (this.groundDrops.get(key) ?? 0) + 1);
      this.bakeWorker?.postMessage({ seatDrop: key } satisfies SeatRequest);
      this.groundBaked = this.groundBaked.filter((patch) => {
        if (patch.unit !== key) return true;
        patch.bitmap.close();
        return false;
      });
    }
    if (!was) return;
    if (this.pieceRead && (key === this.pieceRead.colourKey || key === this.pieceRead.normalKey)) this.pieceRead.dropped = true;
    const textures = this.world.textures;
    const job = this.bandJobs.get(key);
    job?.gen.return(false);
    job?.flipped.close();
    job?.plain?.close();
    this.bandJobs.delete(key);
    for (const im of this.unitImgs.get(key) ?? []) im.destroy();
    this.unitImgs.delete(key);
    if (layer.name === 'walls') this.dropStrips(key);
    if (layer.name === 'objects') {
      const ui = this.tiles!.units.findIndex((u) => u.ux === unit.ux && u.uy === unit.uy);
      this.tiles!.pieces.forEach((at, i) => {
        if (!at || at[0] !== ui) return;
        this.stand?.drop(i);
        this.sprites[i]?.setTexture('__DEFAULT').setVisible(false);
        const alpha = this.pieceAlpha.get(i);
        if (alpha && this.fallNeeds.has(i)) this.fallAlpha.set(i, alpha);
        this.pieceAlpha.delete(i);
        // a piece that showed nothing is asked again of the next sheet: it may be drawn there
        if (this.pieceMapsOf.get(i) === null) this.pieceMapsOf.delete(i);
        this.piecesVersion++;
        this.mist?.forget(i);
        this.standingFull = true;
        this.standingStale = true;
      });
      this.dropUnitWind(unit, ui);
      const lip = lipKey(unit);
      if (textures.exists(lip)) textures.remove(lip);
      this.tiles!.pieces.forEach(() => {
      });
    }
    if (layer.name === 'ground') this.unitPlate.delete(`${unit.ux},${unit.uy}`);
    if (layer.name === 'ground') {
      const g = this.grassUnits.get(key);
      this.grassUnits.delete(key);
      if (g?.plate) meadowUnits.delete(g.plate);
      if (g && textures.exists(g.mk)) textures.remove(g.mk);
    }
    if (layer.name === 'walls') this.shadeQueue.push({ unit, on: false });
    if (textures.exists(key)) textures.remove(key);
  }

  /** The stream's step: the player's feet and the camera's view in scene px. */
  private stepStream(): void {
    const st = this.stream;
    if (!st) return;
    const w = this.world;
    const v = w.cameras.main.worldView;
    const ox = this.x0 * T;
    const oy = this.y0 * T;
    st.tick({ player: [(w.player.x - ox) * ART, (w.player.y - oy) * ART], view: { x: (v.x - ox) * ART, y: (v.y - oy) * ART, w: v.width * ART, h: v.height * ART } });
  }

  /** Calls `visit` with the live mist quad for the layer counter (B16). */
  fogQuads(visit: (o: Phaser.GameObjects.Shader) => void): void {
    if (this.mist?.quad) visit(this.mist.quad);
  }

  /**
   * The cover's shade (the owner's note L8, 12.11): what a standing piece's pixels cover, taken once onto the grid of painted-cover.ts, and one image over the ground that
   * the sun's rays are baked into when the sun moves. The rule is the same on every land; `nocover` switches it off (and the mass skip with it), `nocovershade` takes away only the shade (a measure's lever).
   */
  private buildCover(x: number, y: number): void {
    const alpha = this.sheetAlpha;
    if (!alpha) return;
    const { width, height } = this.scene;
    const sw = this.scene.sheet.w;
    const cover = new Uint8Array(width * height);
    for (const o of this.scene.objects) {
      if (!CANOPY.has(o.kind)) continue;
      for (let r = 0; r < o.h; r++) {
        const gy = o.y0 + r;
        if (gy < 0 || gy >= height) continue;
        for (let c = 0; c < o.w; c++) {
          const gx = o.x0 + c;
          if (gx < 0 || gx >= width) continue;
          if ((alpha[((o.sy + r) * sw + o.sx + c) * 4 + 3] ?? 0) >= 128) cover[gy * width + gx] = 1;
        }
      }
    }
    this.layCover(coverMasks(cover, width, height), x, y);
  }

  /** The cover's masks laid as the shade image under the walls (lightCover bakes it at the sun's angle): from the mount's own reading, or a streamed land's bake. */
  private layCover(m: CoverMasks, x: number, y: number): void {
    this.coverM = m;
    this.coverWhole = m;
    this.coverNext = undefined;
    this.fallCoverStale = this.alteredTrees.size > 0;
    const w = this.world;
    const key = 'painted:cover-shade';
    if (w.textures.exists(key)) w.textures.remove(key);
    const tex = w.textures.createCanvas(key, m.w, m.h);
    if (!tex) throw new Error('painted: the cover shade was refused');
    // baked at half size: read linear, so its edge is a soft step (uploadCover keeps it so at every bake)
    tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
    this.coverTex = tex;
    const tmp = document.createElement('canvas');
    tmp.width = m.w;
    tmp.height = m.h;
    this.coverTmp = tmp;
    this.coverData = new Uint8ClampedArray(m.w * m.h * 4);
    const img = w.add.image(x, y, key).setOrigin(0).setScale(COVER.half / ART).setDepth(0.52).setBlendMode(Phaser.BlendModes.MULTIPLY).setVisible(false);
    w.noCast.add(img);
    this.coverImg = img;
  }

  /** The cover's shade at the clock: baked again only when the sun's rays (their cells) change, shown with the shadow's own tint. */
  private lightCover(minute: number, tint: number): void {
    const img = this.coverImg;
    const m = this.coverNext ?? this.coverM;
    const tex = this.coverTex;
    const tmp = this.coverTmp;
    const data = this.coverData;
    if (!img || !m || !tex || !tmp || !data) return;
    const d = this.castSun(minute);
    const on = d.up && !this.hold.has('nocover') && !this.hold.has('nocovershade') && !this.hold.has('shadow');
    img.setVisible(on);
    if (!on) return;
    img.setTint(tint);
    // the bake reads the sun only through its rounded ray offsets, so it is made again only when those change (coverKey), not at every thousandth of the sun's slope
    const k = coverKey(m.cfg, d.sx, d.sy);
    if (k === this.coverSun) return;
    // the first shade of a load with felled trees is made once their masks are, not before
    if (!this.coverSun && (this.fallCoverStale || this.fallCoverJob)) return;
    this.coverSun = k;
    if (this.stream) {
      // a streamed land bakes it in the shade worker, or without one in slices inside the frame's budget (stepCoverBake); the shade shown stays the last one until the new one is whole
      if (this.askCoverBake(m, d.sx, d.sy)) return;
      const out = new Uint8ClampedArray(m.w * m.h * 4);
      this.coverJob = { gen: coverBakeSteps(m, d.sx, d.sy, out), out, m, tex, tmp };
      return;
    }
    coverBake(m, d.sx, d.sy, data);
    this.turnCover(m);
    const t = tmp.getContext('2d');
    const ctx = tex.getContext();
    if (!t) return;
    t.putImageData(new ImageData(data as unknown as Uint8ClampedArray<ArrayBuffer>, m.w, m.h), 0, 0);
    ctx.clearRect(0, 0, m.w, m.h);
    ctx.drawImage(tmp, 0, 0);
    uploadCover(tex);
  }

  /** Hands the shade worker a sun to bake the cover at; one job is out at a time and the newest ask waits behind it (a bake that was waiting is dropped). False where there is no worker. */
  private askCoverBake(m: CoverMasks, sx: number, sy: number): boolean {
    this.startShadeReader();
    const reader = this.shadeReader;
    if (!reader) return false;
    this.coverJob = undefined;
    this.postCover(reader, this.coverLink.ask(m, sx, sy));
    return true;
  }

  private postCover(reader: Worker, post: CoverPost<CoverMasks> | undefined): void {
    if (!post) return;
    // the masks go once per land (a copy: the main thread's figure reads its own)
    if (post.masks) reader.postMessage({ t: 'cover-masks', w: post.masks.w, h: post.masks.h, cfg: post.masks.cfg, wood: post.masks.wood, ray: post.masks.ray } satisfies CoverMasksAsk);
    reader.postMessage({ t: 'cover-bake', id: post.bake.id, sx: post.bake.sx, sy: post.bake.sy } satisfies CoverBakeAsk);
  }

  /** The worker's bake is back: laid in one step (the old shade shows until now), then the newest ask behind it goes out. */
  private coverBaked(r: CoverBaked): void {
    timed('cover.lay', () => {
      const tex = this.coverTex;
      const { lay, turned, post } = this.coverLink.answer(r.id, this.coverM, this.coverNext);
      if (turned) this.turnCover(this.coverNext!);
      const m = this.coverM;
      if (lay && r.bitmap && m && tex) {
        const ctx = tex.getContext();
        ctx.clearRect(0, 0, m.w, m.h);
        ctx.drawImage(r.bitmap, 0, 0);
        uploadCover(tex);
      }
      r.bitmap?.close();
      if (this.shadeReader) this.postCover(this.shadeReader, post);
    });
  }

  /** The masks a shade was just baked from are the ones the figure reads from here on. */
  private turnCover(m: CoverMasks): void {
    this.coverM = m;
    if (this.coverNext === m) this.coverNext = undefined;
  }

  /** How much of the cover's shade lies on an art pixel of the picture now (0 to 1): the figure's and the low pieces' share of the light the cover takes. */
  coverShadeOf(ax: number, ay: number): number {
    const m = this.coverM;
    if (!m || this.hold.has('nocover') || this.hold.has('nocovershade') || this.hold.has('shadow')) return 0;
    const d = this.castSun(Math.floor(this.minuteNow()));
    if (!d.up) return 0;
    return coverAt(m, ax, ay, d.sx, d.sy);
  }

  /** The walls' shape, for their own shadow: white where a wall is, softened as the standard softens it. */
  private makeWallShade(): string {
    const key = 'painted:wall-shade';
    const { width, height } = this.scene;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no 2d context');
    ctx.filter = 'blur(2.4px)';
    ctx.drawImage(this.world.textures.get('painted:walls').getSourceImage() as CanvasImageSource, 0, 0);
    ctx.filter = 'none';
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    this.wallCanvas = canvas;
    if (this.world.textures.exists(key)) this.world.textures.remove(key);
    this.world.textures.addCanvas(key, canvas);
    return key;
  }

  /** The water's own copy of the shadows on it: the shadow pass's canvas and the walls' shadow, re-copied only when one of them moved. */
  private copyShade(): void {
    const tex = this.waterShade;
    const cast = this.world.cast;
    if (!tex || !cast) return;
    const version = cast.version;
    if (version === this.shadeAt) return;
    this.shadeAt = version;
    const ctx = tex.getContext();
    ctx.clearRect(0, 0, tex.width, tex.height);
    const box = cast.canvasBox();
    const source = this.world.textures.get('cast-standing').getSourceImage() as CanvasImageSource;
    if (box) ctx.drawImage(source, (box.x - this.x0 * T) * ART, (box.y - this.y0 * T) * ART);
    const k = this.shadeLook;
    if (this.wallCanvas && k) ctx.drawImage(this.wallCanvas, k.dx, k.dy);
    tex.refresh();
  }

  /** Stops the river's build at a layer, for a still of the first ones. */
  setWaterStage(stage: number): void {
    this.waterStage = stage;
  }

  /** The foot-line map as numbers, proved by the loader's probe; a map that does not decode exactly is left out (the pieces' own sort stays the rule). */
  private readFootLine(): void {
    const meta = this.scene.footline;
    if (!meta || this.hold.has('nodepth')) return;
    const src = this.world.textures.get('painted:footline').getSourceImage() as CanvasImageSource & { width: number; height: number };
    const canvas = document.createElement('canvas');
    canvas.width = meta.w;
    canvas.height = meta.h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('no 2d context');
    ctx.drawImage(src, 0, 0);
    const fl: FootLine = { w: meta.w, h: meta.h, data: decodeFootLine(ctx.getImageData(0, 0, meta.w, meta.h).data, meta.w, meta.h) };
    if (src.width !== meta.w || src.height !== meta.h || !footLineOk(fl, meta.probe)) {
      console.warn('painted: the foot-line map did not decode exactly; the depth test is off');
      return;
    }
    this.footline = fl;
    this.massObjs = this.scene.objects.filter((o) => isMassPiece(o, this.scene));
  }

  /**
   * Low bushes cover her feet (order 5): a piece lower than half her drawn height sorts by the bottom of its box and not by its foot, so while her foot is inside the piece's box (the footprint) the
   * piece is drawn over her and covers what lies below its top line, and one step out (her foot below the box) it does not. The shelf carries no tag for "low", so the height rule is used. `hold=nolow` leaves
   * every piece on its foot line (a rig's baseline).
   * A piece that lies along the ground (the land's rests) covers her by its own foot line instead (painted-heights.ts `inFrontOfLine`), tall or low: where her feet are past the line under her, it is drawn
   * under her, though one end of it reaches farther down than she stands; where they are not, it keeps its depth, beside its box too. It stays over her where going under her would
   * put it under a neighbour that stands behind it (`floor`).
   */
  private stepLow(): void {
    if (this.hold.has('nolow')) return;
    const p = this.world.player;
    if (!p.texture || !p.frame) return;
    if (!this.lowDone) {
      const half = (FIG_REF_ROWS * this.figScale(p)) / 2;
      const y = this.y0 * T;
      this.sprites.forEach((spr, k) => {
        const o = this.spriteObj[k]!;
        if (isMassPiece(o, this.scene) || this.stand?.has(o.i)) return;
        const low = o.h < half;
        const line = !['lying', 'embedded'].includes(restOf(this.rests, this.pictureIds, o.i)) ? undefined : heightOf(this.heights, this.pictureIds, o.i);
        if (!low && !line) return;
        // a low one: a hair under her at the same row: the figure's rim copies sit half a pixel under her and a tie would put the bush over them
        const depth = low ? (o.y0 + o.h + 1) / ART + y - 0.01 : spr.depth;
        this.setPieceDepth(spr, depth);
        this.lowList.push({ spr, o, depth, under: false, line });
        if (low) this.lowPieces++;
      });
      // a lying piece drops under her only while that does not drop it under a neighbour standing behind its line, which it covers now
      for (const l of this.lowList) {
        if (!l.line) continue;
        const { x0, y0: top, w, h } = l.o;
        this.spriteObj.forEach((n, k) => {
          const d = this.sprites[k]!.depth;
          const from = Math.max(x0, n.x0);
          const to = Math.min(x0 + w, n.x0 + n.w);
          if (n === l.o || from >= to || n.y0 >= top + h || top >= n.y0 + n.h || d >= l.depth || inFrontOfLine(l.line!, from - x0, to - x0, n.fy - top)) return;
          l.floor = Math.max(l.floor ?? d, d);
        });
      }
      this.lowDone = true;
    }
    // a bush's footprint is its box in both directions (round 5, R5): her foot beside the box (within her body's reach of its left or right edge, in its rows) is not in the bush, so the bush
    // sinks under her there and does not draw its edge over her calves; in it, above it or farther off, the depth is the box's bottom as before
    const [sx] = this.soleOf(p);
    const X = (sx - this.origin[0]) * ART;
    const Y = (this.sortFoot(p) - this.origin[1]) * ART;
    const under = p.depth - 1;
    // one step out (her foot just below the box) she is in front of the bush by a hair, and her rim copies (half a depth under her) and her contact shadow (0.6 under) would still sort under
    // it: the bush drew over her outline along her calves (O3, 43 of 90 pixels at p220). While her depth is within that stack of the bush's, the bush sinks to just under the stack.
    const stack = p.depth - STACK_UNDER;
    for (const l of this.lowList) {
      const { x0, y0, w, h } = l.o;
      const beside = !l.line && p.visible && Y >= y0 && Y < y0 + h && ((X < x0 && X >= x0 - LOW_REACH) || (X >= x0 + w && X < x0 + w + LOW_REACH));
      // the line is read only for a piece that would cover her, over the columns she reaches: none, for one far to a side
      const front = p.visible && l.depth > stack && (p.depth > l.depth || (!!l.line && stack > (l.floor ?? -Infinity) && inFrontOfLine(l.line, Math.max(0, Math.floor(X - x0) - LOW_REACH), Math.min(w, Math.floor(X - x0) + LOW_REACH), Math.floor(Y - y0))));
      const sunk = beside || front;
      if (!sunk && !l.under) continue;
      l.under = sunk;
      // two lying pieces sunk under her keep their own order between them
      const d = beside ? under : front ? (l.line ? stack - (1e4 - l.depth) * 1e-7 : stack) : l.depth;
      if (l.spr.depth !== d) this.setPieceDepth(l.spr, d);
    }
  }

  private readonly frontUsed = new Set<number>();

  /**
   * The figure against the mass (order 5): the mass is drawn under her, and the pixels of it whose foot row is below hers are drawn again over her, window by window (FrontCut). A standing piece gets the
   * same, once, for the mass pixels in front of its own foot. Nothing is recut while nothing moves.
   */
  private stepFront(): void {
    const fl = this.footline;
    if (!fl) return;
    this.depthCounters.frames++;
    if (this.frontOff) {
      for (const c of this.herCuts.values()) c.hide();
      for (const { cut } of this.pieceCuts) cut.spr.setVisible(false);
      return;
    }
    const w = this.world;
    const p = w.player;
    const [ox, oy] = this.origin;
    if (!this.pieceCutsMade) this.makePieceCuts();
    const [sx] = this.soleOf(p);
    const foot = this.sortFoot(p);
    const row = Math.floor((foot - oy) * ART);
    // her box: the drawn figure with room round it, not the whole frame (the frame is three times as wide and half again as tall as she is): the windows are cut and uploaded as pixels, so their size is their cost
    const figH = Math.ceil(FIG_REF_ROWS * this.figScale(p));
    const bw = FRONT_BOX.w;
    const bh = figH + 2 * FRONT_BOX.pad;
    const bx = Math.floor((sx - ox) * ART) - bw / 2;
    const by = row - figH - FRONT_BOX.pad;
    const used = this.frontUsed;
    used.clear();
    if (p.visible && !this.herOff) {
      for (const o of this.massObjs) {
        if (bx + bw <= o.x0 || bx >= o.x0 + o.w || by + bh <= o.y0 || by >= o.y0 + o.h) continue;
        let cut = this.herCuts.get(o.i);
        if (!cut) {
          cut = new FrontCut(w, o, this.origin, ART, this.sheetPixels()!, bw + 2 * FRONT_BOX.slack, bh + 2 * FRONT_BOX.slack, 'her');
          cut.spr.setDepth(p.depth + 0.9);
          w.noCast.add(cut.spr);
          this.herCuts.set(o.i, cut);
          this.depthCounters.cuts++;
        }
        cut.spr.setDepth(p.depth + 0.9);
        const sort = windowSort(o.kind, this.notStone.get(o.i));
        const eased = this.stepSeeFront(o, sort, row, sx, p.y + feetBelow(p), p.flipX ? -1 : 1, fl);
        // behind leaves the slower easing moves in tenths, so the window is cut and uploaded no more often than the quicker one
        const k = sort === 'leaves' ? Math.round(eased * 10) / 10 : eased;
        const cap = k > 0 ? this.seeCapsule(sort) : undefined;
        const [cx, cy] = [(sx - ox) * ART, (this.windowMiddle(p) - oy) * ART];
        if (this.herStill && cut.made > 0) { used.add(o.i); continue; }
        cut.show({ x: bx, y: by, w: bw, h: bh }, FRONT_BOX.slack, row, fl, cap ? (x, y) => this.capsuleAt(cap, x - cx, y - cy) * this.fadeOf(sort) * k : undefined, cap ? `a${k.toFixed(3)}@${Math.floor(cx)},${Math.floor(cy)}` : `a${k.toFixed(3)}`);
        used.add(o.i);
      }
    }
    for (const [i, cut] of this.herCuts) if (!used.has(i)) cut.hide();
    this.depthInfo = { row, box: [bx, by, bw, bh], cuts: [...this.herCuts].map(([i, c]) => [i, c.count]) };
    // a standing piece's window is one draw call whether or not the camera sees it: drawn only while it overlaps the view (a window out of the view changes no pixel)
    const v = w.cameras.main.worldView;
    for (const { cut } of this.pieceCuts) {
      const s = cut.spr;
      const seen = s.x + s.displayWidth >= v.x - VIEW_MARGIN && s.x <= v.right + VIEW_MARGIN && s.y + s.displayHeight >= v.y - VIEW_MARGIN && s.y <= v.bottom + VIEW_MARGIN;
      s.setVisible(seen && !this.pieceOff);
    }
  }

  /**
   * See-through for the mass over her (the pieces thin through their own sprites, stepSeeThrough): when at least `SEE_THROUGH.cover` of the points sampled on her body lie under mass that is in front of her,
   * the window's mask is thinned round her middle by the same capsule, easing in and out as the pieces' masks do. Returns how far open it is (0 to 1).
   */
  private stepSeeFront(o: PaintedObject, sort: WindowSort, row: number, sx: number, foot: number, flip: number, fl: FootLine): number {
    let want = 0;
    if (this.seeThrough && this.hasAlpha()) {
      const [ox, oy] = this.origin;
      this.readBody(this.world.player);
      const up = this.figShare(this.world.player);
      let n = 0;
      for (let k = 0; k < this.figPts.length; k++) {
        const [dx, dy] = this.figPts[k]!;
        const X = Math.floor((sx - ox) * ART + dx * flip);
        const Y = Math.floor((foot - oy) * ART - dy * up);
        if (X < o.x0 || Y < o.y0 || X >= o.x0 + o.w || Y >= o.y0 + o.h || X < 0 || Y < 0 || X >= fl.w || Y >= fl.h) continue;
        if (fl.data[Y * fl.w + X]! > row && this.alphaAt(o, Y - o.y0, X - o.x0) > 0) {
          n++;
          this.hidden.mark(k);
        }
      }
      if (n >= SEE_THROUGH.cover && this.hidden.now) want = 1;
    }
    const step = this.lastDelta / windowMs(sort, SEE_LOCAL.ms);
    const now = this.seeFront.get(o.i) ?? 0;
    const k = want > now ? Math.min(want, now + step) : Math.max(want, now - step);
    this.seeFront.set(o.i, k);
    this.seeAmount = Math.max(this.seeAmount, k);
    return k;
  }

  /** the see-through capsule's alpha pixels (the texture of the pieces' masks), read once */
  private seeCapsule(sort: WindowSort): { data: Uint8ClampedArray; w: number; h: number } | undefined {
    if (!this.seeTexture(sort)) return undefined;
    const key = this.seeKey(sort);
    const had = this.seeCaps.get(sort);
    if (had?.key === key) return had;
    const src = this.world.textures.get(key).getSourceImage() as HTMLCanvasElement;
    const data = src.getContext('2d')!.getImageData(0, 0, src.width, src.height).data;
    const cap = { key, data, w: src.width, h: src.height };
    this.seeCaps.set(sort, cap);
    return cap;
  }

  /** the capsule's alpha (0..1) at an offset in art px from its middle */
  private capsuleAt(cap: { data: Uint8ClampedArray; w: number; h: number }, dx: number, dy: number): number {
    const x = Math.floor(dx + cap.w / 2);
    const y = Math.floor(dy + cap.h / 2);
    if (x < 0 || y < 0 || x >= cap.w || y >= cap.h) return 0;
    return (cap.data[(y * cap.w + x) * 4 + 3] ?? 0) / 255;
  }

  /** The mass's pixels in front of each standing piece's foot, drawn over it (a window the size of the piece's box, cut once). */
  private makePieceCuts(): void {
    const fl = this.footline;
    if (!fl) return;
    const w = this.world;
    const [, oy] = this.origin;
    this.pieceCutsMade = true;
    for (const piece of this.scene.objects) {
      if (isMassPiece(piece, this.scene)) continue;
      for (const m of this.massObjs) {
        if (piece.x0 + piece.w <= m.x0 || piece.x0 >= m.x0 + m.w || piece.y0 + piece.h <= m.y0 || piece.y0 >= m.y0 + m.h) continue;
        const cut = new FrontCut(w, m, this.origin, ART, this.sheetPixels()!, piece.w, piece.h, `p${piece.i}`);
        if (cut.show({ x: piece.x0, y: piece.y0, w: piece.w, h: piece.h }, 0, piece.fy, fl, undefined, 's') === 0) {
          cut.destroy();
          continue;
        }
        cut.spr.setDepth((piece.fy + 1) / ART + oy + 0.01);   // just over its piece: any whole-pixel depth of a standing actor beyond it still sorts by foot (0.5 let a piece a pixel behind her cover her)
        w.noCast.add(cut.spr);
        this.pieceCuts.push({ cut, piece });
      }
    }
  }

  private readSheetAlpha(): void {
    const { w, h } = this.scene.sheet;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('no 2d context');
    ctx.drawImage(this.world.textures.get('painted:objects').getSourceImage() as CanvasImageSource, 0, 0);
    this.sheetAlpha = ctx.getImageData(0, 0, w, h).data;
    if (this.scene.footline) {
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(this.world.textures.get('painted:objects-n').getSourceImage() as CanvasImageSource, 0, 0);
      this.sheetNormal = ctx.getImageData(0, 0, w, h).data;
    }
  }

  /** The sheet's colour and normal pixels, for the front windows (only a land with a foot-line map has them). */
  /** whether the pieces' alpha can be read: the whole sheet's (read at build), or on a streamed land at least one unit's */
  private hasAlpha(): boolean {
    return this.tiles ? this.pieceAlpha.size > 0 : !!this.sheetAlpha;
  }

  /** A piece's alpha at its own row and column (0 to 255): from the whole sheet, or on a streamed land from its unit's sheet once read (0 until then). */
  private alphaAt(o: PaintedObject, r: number, c: number): number {
    if (this.tiles) return this.pieceAlpha.get(o.i)?.[r * o.w + c] ?? 0;
    return this.sheetAlpha?.[((o.sy + r) * this.scene.sheet.w + o.sx + c) * 4 + 3] ?? 0;
  }

  /** a streamed unit's wall shade at the hour's offset and tint */
  private lightShade(im: Phaser.GameObjects.Image): void {
    const k = this.shadeLook;
    if (!k) return;
    const m = /@(\d+),(\d+)$/.exec(im.texture.key);
    const u = m && this.tiles!.units.find((v) => v.ux === Number(m[1]) && v.uy === Number(m[2]));
    if (!u) return;
    const [x, y] = this.origin;
    im.setPosition(x + (u.x + k.dx) / ART, y + (u.y + k.dy) / ART).setTint(k.tint).setVisible(!this.hold.has('shadow'));
  }

  /**
   * The moment a streamed land's work after first light may start: the standing unit lit and the light laid, then SETTLE_MS more, so nothing deferred lands in the frame
   * the player first sees.
   */
  private settled(): boolean {
    const st = this.stream;
    if (!st || !(st.standingLit() || (!this.hold.has('nonear4c') && st.nearLit())) || this.litMinute < 0) return false;
    const now = performance.now();
    this.litSince ??= now;
    if (this.onRoundLit && st.roundLit()) {
      this.onRoundLit();
      this.onRoundLit = undefined;
    }
    return now - this.litSince >= SETTLE_MS;
  }

  private onRoundLit?: () => void;
  /** A tile's middle in scene px. */
  private scenePx(at: readonly [number, number]): [number, number] {
    return [(at[0] - this.x0 + 0.5) * 64, (at[1] - this.y0 + 0.5) * 64];
  }

  /**
   * Whether, for a game that begins at `at` (tiles) on a streamed land, the units round her are still to come; `then` is called once as they and the view stand, in place of the last one that
   * waited. It is asked of her place, not of the land: the title's own view may stand while a saved game's place is still on its way.
   * False where there is nothing to wait for: `then` is not called.
   */
  untilRoundLit(at: readonly [number, number], then: () => void): boolean {
    if (!this.tiles || (this.litSince !== undefined && this.stream?.roundLit(this.scenePx(at)))) return false;
    this.onRoundLit = then;
    return true;
  }

  /** Whether the ground at `at` (tiles) stands: the unit it lies in is lit. True where there is none to wait for (a land laid whole, a place outside the painted one). */
  groundStands(at: readonly [number, number]): boolean {
    const unit = this.stream?.unitAt(this.scenePx(at));
    return !unit || this.stream!.isLit(unit);
  }

  /** Whether a unit's grass is still on its way: asked of the worker, or its ground picture not yet laid. The rigs wait for it (deferredDone, painted-gate, stepped-clock); the game's own work does not. */
  private grassArriving(): boolean {
    return this.baking.size > 0 || this.groundBaked.length > 0 || !!this.groundLay;
  }

  /**
   * A streamed land's wall shade, one unit a frame after first light: per unit an image of its size, the walls blurred 2.4 px and made white with their alpha (as
   * makeWallShade makes it for the whole land). The blur reads the neighbours' walls across the seam where they are resident; a unit that lands later redoes its neighbours.
   */
  private stepWallShade(): boolean {
    if (!this.settled()) return false;
    const job = this.shadeQueue.shift();
    if (!job) return false;
    const { unit, on } = job;
    const w = this.world;
    const textures = w.textures;
    const key = `painted:wall-shade@${unit.ux},${unit.uy}`;
    const old = this.shadeImgs.get(key);
    if (!on) {
      for (const im of old ?? []) im.destroy();
      this.shadeImgs.delete(key);
      if (textures.exists(key)) textures.remove(key);
      return true;
    }
    if (!textures.exists(layerKey(unit, 'walls'))) return true;
    // no wall in the unit or near enough to shade it: no shade to bake, upload or draw, here or in a neighbour on its account
    const cuts = this.wallCuts(unit);
    if (!cuts.length) return true;
    const M = SHADE_REACH - 1; // the cuts hold what the blur can reach, with one to spare
    const src = document.createElement('canvas');
    src.width = unit.w + 2 * M;
    src.height = unit.h + 2 * M;
    const sctx = src.getContext('2d');
    if (!sctx) return true;
    for (const u of this.tiles!.units) {
      if (Math.abs(u.ux - unit.ux) > 1 || Math.abs(u.uy - unit.uy) > 1) continue;
      const k = layerKey(u, 'walls');
      if (textures.exists(k)) sctx.drawImage(textures.get(k).getSourceImage() as CanvasImageSource, u.x - unit.x + M, u.y - unit.y + M);
    }
    let c = this.shadeCanvas.get(key);
    if (!c) {
      c = document.createElement('canvas');
      c.width = unit.w;
      c.height = unit.h;
      this.shadeCanvas.set(key, c);
    }
    const ctx = c.getContext('2d');
    if (!ctx) return true;
    ctx.clearRect(0, 0, unit.w, unit.h);
    ctx.filter = 'blur(2.4px)';
    ctx.drawImage(src, -M, -M);
    ctx.filter = 'none';
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, unit.w, unit.h);
    ctx.globalCompositeOperation = 'source-over';
    // an image texture of the canvas, not a CanvasTexture: that one reads the whole canvas back (getImageData, 77 ms of the walk's long frames) for a pixel copy nothing here uses
    if (textures.exists(key)) {
      const src = textures.get(key).source[0]!;
      // a texture made by textureOnce is a bare storage: the source's own update would upload its (empty) pixels, so the canvas is laid into it again
      if (src.isGLTexture) this.laidOnce(src.glTexture as unknown as BandTex, (gl) => gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, c));
      else src.update();
    } else if (!this.textureOnce(key, c.width, c.height, true, c, (gl) => gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, c))) textures.addImage(key, c as unknown as HTMLImageElement);
    if (!old) {
      const [x, y] = this.origin;
      const ims = cuts.map((r) => {
        const im = w.add.image(x + unit.x / ART, y + unit.y / ART, key).setOrigin(0).setScale(1 / ART).setDepth(0.53).setBlendMode(Phaser.BlendModes.MULTIPLY).setCrop(r.x, r.y, r.w, r.h);
        w.noCast.add(im);
        this.lightShade(im);
        return im;
      });
      this.shadeImgs.set(key, ims);
    }
    this.waterShadeAt = -1;
    if (UNIT_LOG.length < 400) UNIT_LOG.push([performance.now(), 'shade-done', `${unit.ux},${unit.uy}`]);
    // a unit that came in redoes its resident neighbours' shade (their blur now reads its walls across the seam)
    if (job.first) for (const u of this.tiles!.units) {
      if (u === unit || Math.abs(u.ux - unit.ux) > 1 || Math.abs(u.uy - unit.uy) > 1) continue;
      if (this.shadeImgs.has(`painted:wall-shade@${u.ux},${u.uy}`)) this.shadeQueue.push({ unit: u, on: true });
    }
    return true;
  }

  /**
   * The water tiles of the map a swimmer never enters (painted-wild.ts dryTiles), the same list until the field is read: until then, and on a land whose field is not read, every tile, so a
   * swimmer keeps to its place. `width` and `height` are the map's.
   */
  dryTiles(width: number, height: number): readonly number[] {
    if (!this.dryFor || this.dryFor.of !== this.waterReach) this.dryFor = { of: this.waterReach, tiles: dryTiles(this.waterReach, this.scene.cell, this.x0, this.y0, width, height) };
    return this.dryFor.tiles;
  }

  /** Where a drinking animal's ring lies, world px: the drawn water at its muzzle (world px) or just past it; undefined when there is none. */
  drinkSpot(x: number, y: number, toward: number): { x: number; y: number } | undefined {
    const k = this.scene.cell / T;
    const at = waterAtMuzzle(this.waterReach, (x - this.x0 * T) * k, (y - this.y0 * T) * k, toward);
    return at && { x: at[0] / k + this.x0 * T, y: at[1] / k + this.y0 * T };
  }

  /** Where the fish and the float of a fishing spot on map tile (x, y) are drawn, world px: the nearest drawn water with room for them (painted-wild.ts openWater); undefined while the water is unread or none is near. */
  fishAt(x: number, y: number): { x: number; y: number } | undefined {
    if (!this.waterReach) return undefined;
    if (this.fishFor?.of !== this.waterReach) this.fishFor = { of: this.waterReach, at: new Map() };
    const key = `${x},${y}`;
    if (!this.fishFor.at.has(key)) {
      const cell = this.scene.cell;
      const p = openWater(this.waterReach, (x - this.x0 + 0.5) * cell, (y - this.y0 + 0.5) * cell);
      this.fishFor.at.set(key, p && { x: (p[0] / cell + this.x0) * T, y: (p[1] / cell + this.y0) * T });
    }
    return this.fishFor.at.get(key);
  }

  /** The still water's field and ramp with the water open under what hangs over it (water-overhang.ts), a picture a task; as they came where the land names none or the read fails. */
  private async openWater(imgs: [ImageBitmap, ImageBitmap][], open: Reopened | undefined, grid: { w: number; h: number }): Promise<[ImageBitmap, ImageBitmap][]> {
    const [field, base, ramp] = imgs;
    const { w, h } = grid;
    if (!open || open.w !== w || open.h !== h || !field || !base || !ramp || [field, ramp].some((p) => p[1].width !== w || p[1].height !== h)) return imgs;
    const task = (name: string, fn: () => void): Promise<void> => new Promise((done, fail) => this.later(name, () => { fn(); done(); }, () => fail(new Error(`${name} failed`))));
    try {
      const laid: { ctx: CanvasRenderingContext2D; img: ImageData }[] = [];
      for (const p of [field, ramp]) {
        await task('still-open', () => {
          const c = document.createElement('canvas');
          c.width = w;
          c.height = h;
          const ctx = c.getContext('2d', { willReadFrequently: true })!;
          ctx.drawImage(p[1], 0, 0);
          laid.push({ ctx, img: ctx.getImageData(0, 0, w, h) });
        });
      }
      await task('still-open', () => {
        layReopened(laid[0]!.img.data, laid[1]!.img.data, open);
        for (const l of laid) l.ctx.putImageData(l.img, 0, 0);
      });
      const [f, r] = await Promise.all(laid.map((l) => this.decodeBoth(l.ctx.canvas)));
      for (const p of [...field, ...ramp]) p.close();
      return [f!, base, r!];
    } catch (e) {
      console.warn(`painted: the water under a bridge keeps its bank (${String(e)})`);
      return imgs;
    }
  }

  /** The baked field's alpha read once, as the reach of the shader (water-rects.ts); undefined where the read fails, which leaves every unit its whole rectangle. */
  private readWaterReach(field: ImageBitmap, grid: { w: number; h: number }): WaterReach | undefined {
    try {
      const c = document.createElement('canvas');
      c.width = grid.w;
      c.height = grid.h;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (!ctx || field.width !== grid.w || field.height !== grid.h) return undefined;
      ctx.drawImage(field, 0, 0);
      const rgba = ctx.getImageData(0, 0, grid.w, grid.h).data;
      const alpha = new Uint8Array(grid.w * grid.h);
      for (let i = 0; i < alpha.length; i++) alpha[i] = rgba[i * 4 + 3]!;
      this.waterMask = { w: grid.w, h: grid.h, scale: ART, alpha };   // the rain reads where water lies from the same field, once
      return reachOf(this.scene, alpha, grid.w, grid.h, ART);
    } catch (e) {
      console.warn(`painted: the still water's reach was not read (${String(e)})`);
      return undefined;
    }
  }

  /**
   * A streamed land's still water, after first light settles: the exporter's baked field, base and ramp (three small pictures, 0.4 MB on the valley block) load once, and
   * then each unit whose ground is resident gets its tone, its own copy of the shadows on the water and its pair of quads (StillWater.addUnit); an evicted unit's go with it.
   */
  private stepStillWater(): void {
    const tiles = this.tiles;
    if (!tiles || !this.stream || !this.settled()) return;
    const still = tiles.still;
    if (this.stillState === 'off') {
      if (!still || this.hold.has('nowater')) {
        this.stillState = 'none';
        return;
      }
      this.stillState = 'loading';
      const keys = { fieldKey: 'painted:still-field', baseKey: 'painted:still-base', rampKey: 'painted:still-ramp' };
      const files = [still.field, still.base, still.ramp];
      Promise.all([this.overhangs, ...files.map((f) => BROWSER_EARLY.fetch(`${this.base}/${f}`).then((b) => this.decodeBoth(b)))] as const)
        .then(([open, ...imgs]) => this.openWater(imgs, open, still.grid))
        .then((imgs) => this.later('still-load', () => {
          // canvas textures, as the mount's own bake makes them
          this.waterReach = this.readWaterReach(imgs[0]![1], still.grid);
          this.standingStale = true;
          [keys.fieldKey, keys.baseKey, keys.rampKey].forEach((k, i) => this.bitmapTex(k, imgs[i]!));
          const baked: StillBaked = { grid: still.grid, seam: still.seam, ...keys };
          const [x, y] = this.origin;
          this.still = new StillWater(this.world, x, y, this.scene, ART, () => this.waterTime, '', 2.6, () => !this.hold.has('flatwater'), () => this.hold.has('sunlane'), () => !this.hold.has('plainmarks'), () => this.hold.has('snow'), baked);
          this.still.cell = !this.hold.has('nocellwater');
          this.still.stale = this.hold.has(WATER_STALE_LEVER);
          if (this.lit) this.still.setHour(this.lit, this.hold.has('shadow') ? 0 : this.fadeOfWater);
          this.stillState = 'on';
        }, () => { this.stillState = 'none'; }))
        .catch((e: unknown) => {
          console.warn(`painted: the still water did not load (${String(e)})`);
          this.stillState = 'none';
          this.waterReach = undefined;
        });
      return;
    }
    if (this.stillState !== 'on' || !still) return;
    const textures = this.world.textures;
    const st = this.stream;
    // one unit a frame: a resident unit without water gets it, a gone one loses it
    for (const [k, wu] of this.waterUnits) {
      if (st.isLit(wu.unit)) continue;
      this.still?.removeUnit(k);
      wu.shade.destroy();
      const tk = `painted:still-tone@${k}`;
      if (textures.exists(tk)) textures.remove(tk);
      this.waterUnits.delete(k);
      this.bladeShade.drop(k);
      return;
    }
    for (const [ui, u] of tiles.units.entries()) {
      const k = `${u.ux},${u.uy}`;
      if (this.waterUnits.has(k) || !st.isLit(u) || !textures.exists(layerKey(u, 'ground'))) continue;
      const shade = textures.createCanvas(`painted:water-shade@${k}`, u.w, u.h);
      if (!shade) return;
      const wu = { unit: u, shade, tone: 'loading' as 'loading' | 'in' };
      this.waterUnits.set(k, wu);
      this.waterShadeAt = -1;
      // the parts of the unit the shader can write: none = a dry unit (it keeps its shadows' copy, which the blades and the covers read, but gets no quad and no tone), absent = the whole unit
      const rects = this.waterReach && !this.hold.has('fullwater') ? unitRects(this.waterReach, { x: u.x, y: u.y, w: u.w, h: u.h }, this.hold.has('waterquads1') ? 1 : 6) : undefined;
      if (rects && !rects.length) {
        wu.tone = 'in';
        return;
      }
      const toneFile = still.tone?.[ui];
      const toneKey = toneFile ? `painted:still-tone@${k}` : 'painted:still-white';
      const lay = (): void => {
        if (this.waterUnits.get(k) !== wu) return;
        wu.tone = 'in';
        this.still?.addUnit(k, { x: u.x, y: u.y, w: u.w, h: u.h, plateKey: layerKey(u, 'ground'), toneKey, shadeKey: shade.key, rects });
      };
      if (!toneFile) {
        if (!textures.exists(toneKey)) {
          const c = textures.createCanvas(toneKey, 1, 1);
          if (c) {
            const ctx = c.getContext();
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, 1, 1);
            c.refresh();
          }
        }
        lay();
      } else
        BROWSER_EARLY.fetch(`${this.base}/${toneFile}`)
          .then((b) => this.decodeBoth(b))
          .then((img) => this.later('still-tone', () => {
            this.bitmapTex(toneKey, img);
            lay();
          }))
          .catch((e: unknown) => console.warn(`painted: ${toneFile} did not load (${String(e)})`));
      return;
    }
  }

  /**
   * A streamed land's wind, one unit a frame after first light settles, once the unit's piece sheet and its relief are in: its leaning pieces are copied at every lean
   * (painted-wind.ts, as bakeWind does for the whole sheet) into the unit's own wind sheets, and each takes its frames from there and its shadow from its rest frame.
   */
  /** the wind bake of the unit being baked: a generator that does one slice of it a frame (stepUnitWind) */
  private windJob?: Generator<void, void, void>;

  private stepUnitWind(): boolean {
    const tiles = this.tiles;
    const st = this.stream;
    if (!tiles || !st || !this.settled()) return false;
    if (this.windJob) {
      if (this.windJob.next().done) {
        this.windJob = undefined;
        if (UNIT_LOG.length < 400) UNIT_LOG.push([performance.now(), 'wind-done', this.windKey]);
      }
      return true;
    }
    const textures = this.world.textures;
    for (const [ui, u] of tiles.units.entries()) {
      const k = `${u.ux},${u.uy}`;
      if (this.windDone.has(k) || !st.isLit(u)) continue;
      const ck = layerKey(u, 'objects');
      const nk = layerKey(u, 'objects-n');
      if (!textures.exists(ck) || !textures.exists(nk)) continue;
      this.windDone.add(k);
      this.windKey = k;
      if (UNIT_LOG.length < 400) UNIT_LOG.push([performance.now(), 'wind-start', k]);
      this.windJob = this.bakeUnitWind(u, ui, ck, nk);
      if (this.windJob.next().done) {
        this.windJob = undefined;
        if (UNIT_LOG.length < 400) UNIT_LOG.push([performance.now(), 'wind-done', k]);
      }
      return true;
    }
    return false;
  }

  /**
   * a unit's wind, a slice a frame: the sheets (the exporter's, loaded; or made here from two layer reads when the scene carries none, computeUnitWind), then the sprites. A unit evicted in between stops it.
   */
  private *bakeUnitWind(u: StreamUnitMeta, ui: number, ck: string, nk: string): Generator<void, void, void> {
    const wk = `${u.ux},${u.uy}`;
    const tiles = this.tiles!;
    const textures = this.world.textures;
    const mine = this.scene.objects.flatMap((o, i) => {
      const at = tiles.pieces[i];
      // a piece that wears a cut stands still, on the unit's own sheet where the cut is laid: the wind's sheets come drawn from the exporter, with the painting's old picture of it
      return at && at[0] === ui && this.leanFor(o) > 0 && !wearsCut(this.plated, ui, i) ? [{ i, o, at }] : [];
    });
    if (!mine.length) return;
    const keys: Record<'tall' | 'low', string> = { tall: `painted:wind@${u.ux},${u.uy}`, low: `painted:wind-low@${u.ux},${u.uy}` };
    const baked = u.wind ? yield* this.loadBakedWind(u, keys) : false;
    if (!baked) yield* this.computeUnitWind(u, mine, ck, nk, keys);
    if (!this.windDone.has(wk)) return;
    const scene = this.scene;
    const cast = this.world.cast;
    // the split valley has up to 190 leaning trees: their frames are handed out WIND_HAND a frame
    let handed = 0;
    for (const { i, o } of mine) {
      if (++handed % WIND_HAND === 0) {
        yield;
        if (!this.windDone.has(wk)) return;
      }
      const spr = this.sprites[i];
      if (!spr) continue;
      const lean = this.leanFor(o);
      const key = castPad(o.kind, o.h) > 0 ? keys.tall : keys.low;
      if (!textures.exists(key)) continue;
      spr.setTexture(key, `${o.i}:0`).setData('rest', `${o.i}:r`);
      const c = cast?.of(spr);
      if (c) c.mode = 'rest';
      const l: Leaner = { o, spr, lean, shown: 0, box: leanBoxOf(spr.x, spr.y, o.w, o.h, lean, ART) };
      if (GROUND_COVER.has(o.kind)) {
        const cell = scene.cells[Math.min(scene.rows - 1, Math.max(0, Math.floor(o.fy / scene.cell)))]?.[Math.min(scene.cols - 1, Math.max(0, Math.floor(o.fx / scene.cell)))];
        l.cover = { gate: cell === '#' || cell === '~' ? 0 : 1, shade: 1, push: 0 };
        this.covers.push(l);
      }
      this.leaners.push(l);
    }
    if (!this.hold.has('noclumps')) yield* this.bakeUnitClumps(u, ui, ck, nk);
  }

  /**
   * A unit's leafy bushes and small oaks as meshes (track #1310): each wide enough bush is cut from its own painted pixels into 2 or 3 leaf clumps, the clumps of all of them are laid as strips in one sheet
   * a unit, and each bush gets a mesh whose rows lean by its clumps' own lean (painted-clump-mesh.ts). The sprite stays as it is, on the wind sheet at its drawn frame, for everything that
   * reads it; it is kept off the camera while the mesh shows. Nothing is made under the canvas renderer (Mesh2D has no canvas draw): there the bush leans as one sprite, as with `hold=noclumps`.
   */
  private *bakeUnitClumps(u: StreamUnitMeta, ui: number, ck: string, nk: string): Generator<void, void, void> {
    if (!(this.world.renderer as { gl?: unknown }).gl) return;
    const wk = `${u.ux},${u.uy}`;
    const tiles = this.tiles!;
    const textures = this.world.textures;
    // Pieces joined to a tree keep the sprite that grows and falls with its trunk.
    const want = this.leaners.filter((l) => !l.cover && (l.o.kind === 'bush' || (l.o.kind === 'oak' && crownSized(l.o.w, l.o.h))) && !l.mesh && !this.treeByPiece.has(l.o.i) &&
      tiles.pieces[this.scene.objects.indexOf(l.o)]?.[0] === ui && clumpCountOf(l.o.w) > 1);
    if (!want.length || !textures.exists(ck) || !textures.exists(nk)) return;
    const read = (key: string, sx: number, sy: number, w: number, h: number): Uint8ClampedArray => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('no 2d context');
      ctx.drawImage(textures.get(key).getSourceImage() as CanvasImageSource, sx, sy, w, h, 0, 0, w, h);
      return ctx.getImageData(0, 0, w, h).data;
    };
    const bushes: ClumpBush[] = [];
    const owner: Leaner[] = [];
    const holds: (number | undefined)[] = [];
    for (const l of want) {
      yield;
      if (!this.windDone.has(wk) || !textures.exists(ck) || !textures.exists(nk)) return;
      const at = tiles.pieces[this.scene.objects.indexOf(l.o)]!;
      const colour = read(ck, at[1]!, at[2]!, l.o.w, l.o.h);
      const oak = l.o.kind === 'oak';
      if (!oak && !isLeafy(colour, l.o.w, l.o.h)) continue;
      const hold = oak ? crownHold(colour, l.o.w, l.o.h) : bushHold(colour, l.o.w, l.o.h);
      if (oak && hold === undefined) continue;
      // a crown is larger than a bush: its cut is a step of its own
      if (oak) yield;
      const cut = cutClumps(colour, l.o.w, l.o.h, clumpCountOf(l.o.w));
      if (cut.n < 2) continue;
      if (oak) yield;
      if (!this.windDone.has(wk) || !textures.exists(nk)) return;
      const masks = clumpMasks(cut, l.o.w, l.o.h, bleedOf(oak ? CROWN.lean : CLUMP_LEAN));
      bushes.push({ i: l.o.i, w: l.o.w, h: l.o.h, colour, normal: read(nk, at[1]!, at[2]!, l.o.w, l.o.h), masks, cells: clumpCells(masks, l.o.w, l.o.h) });
      owner.push(l);
      holds.push(hold);
    }
    if (!bushes.length) return;
    const { at, wide, high } = layoutMesh(bushes);
    if (high > MESH_SHEET_MAX) return;
    const outC = new Uint8ClampedArray(wide * high * 4);
    const outN = blankRelief(wide, high);
    for (const [b, bush] of bushes.entries()) {
      paintMesh(bush, at[b]!, outC, outN, wide);
      if (b % 6 === 5) yield;
    }
    yield;
    if (!this.windDone.has(wk)) return;
    const canvasOf = (data: Uint8ClampedArray): HTMLCanvasElement => {
      const c = document.createElement('canvas');
      c.width = wide;
      c.height = high;
      c.getContext('2d')?.putImageData(new ImageData(data as Uint8ClampedArray<ArrayBuffer>, wide, high), 0, 0);
      return c;
    };
    const key = `painted:clumpmesh@${wk}`;
    if (textures.exists(key)) textures.remove(key);
    const tex = textures.addCanvas(key, canvasOf(outC));
    if (!tex) return;
    // a unit dropped from here on has already had its sheet looked for (dropUnitWind), so the one just added is removed here
    yield;
    if (!this.windDone.has(wk)) {
      textures.remove(key);
      return;
    }
    tex.setDataSource(canvasOf(outN));
    const w = this.world;
    const cam = w.cameras.main;
    for (const [b, bush] of bushes.entries()) {
      const l = owner[b]!;
      const g = meshGeometry(bush, at[b]!, wide, high, holds[b]);
      const mesh = new Phaser.GameObjects.Mesh2D(w, l.spr.x, l.spr.y, key, g.vertices, [], false);
      mesh.indicesOrdered = g.indices;
      mesh.useOrderedIndices = true;
      mesh.setScale(1 / ART).setLighting(true);
      w.add.existing(mesh);
      // the mesh takes the sprite's place in the display list, so a depth tie against a piece beside it breaks as it did
      w.children.moveTo(mesh, w.children.getIndex(l.spr));
      // Phaser 4.2.1's Mesh2D has `tint` at runtime (Mesh2D.js:225) but not in its .d.ts
      const m = new BushMesh(mesh as unknown as MeshLike, l.spr, cam.id, g, this.seeMasks.has(l.spr));
      m.setDepth(l.spr.depth);
      m.setAlpha(l.spr.alpha);
      m.setTint(l.spr.tintTopLeft);
      m.setReach(inReach(l.box, cam.worldView));
      l.mesh = m;
      l.clump = { n: bush.masks.length, lean: l.o.kind === 'oak' ? CROWN.lean : CLUMP_LEAN };
      if (l.o.kind === 'bush' && enterable(bush.w, bush.h, false) && !this.hold.has('nopart')) l.part = { clumps: clumpSpans(bush.masks, bush.w, bush.h, l.spr.x, ART), push: bush.masks.map(() => 0) };
      this.meshes.set(l.spr, m);
      // the sprite is the drawn bush (its shadow reads the rest frame): for the see-through it is drawn at the lean the wind step finds
      l.spr.setFrame(`${l.o.i}:0`);
      l.shown = 0;
    }
  }

  /** the frames of a wind sheet, from its places: each piece at each lean, and the rest frame its shadow is read from */
  private addWindFrames(tex: Phaser.Textures.Texture, place: readonly { o: { i: number; kind: string; w: number; h: number }; lean: number; k: number; x: number; y: number }[]): void {
    for (const { o, lean, k, x, y } of place) {
      tex.add(`${o.i}:${k}`, 0, x, y, o.w + 2 * lean, o.h);
      const pad = castPad(o.kind, o.h);
      if (k === 0) tex.add(`${o.i}:r`, 0, x + lean - pad, y, o.w + 2 * pad, o.h);
    }
  }

  /**
   * A unit's wind from the exporter: the frames' places and the two sheets of each kind, fetched and decoded off the main thread, then each laid as an image
   * texture (2 to 3 ms, as the unit's own layers are) in place of the two full-layer readbacks and the canvas uploads of computeUnitWind. Returns false when a file did not load (the
   * scene's own computation then runs); a unit evicted while it loads leaves true with nothing laid.
   */
  private *loadBakedWind(u: StreamUnitMeta, keys: Record<'tall' | 'low', string>): Generator<void, boolean, void> {
    const wk = `${u.ux},${u.uy}`;
    const textures = this.world.textures;
    let meta: WindSheets | null | undefined;
    BROWSER_EARLY.fetch(`${this.base}/${u.wind}`).then((b) => b.text()).then((t) => { meta = JSON.parse(t) as WindSheets; }, () => { meta = null; });
    while (meta === undefined) yield;
    if (!meta) return false;
    // A bitmap's upload ignores the flip an image or a canvas is given (the frames' rows are counted by it), so the sheet's upload is of a bitmap made flipped; the colour sheet's own
    // image stays the plain one, which is what the cast's mask reads frames from.
    const pics = new Map<string, ImageBitmap>();
    const plain = new Map<string, ImageBitmap>();
    let pending = meta.sheets.length * 3;
    let failed = false;
    const done = (): void => { pending--; };
    for (const sh of meta.sheets) {
      BROWSER_EARLY.fetch(`${this.base}/${sh.n}`).then((bl) => createImageBitmap(bl, { imageOrientation: 'flipY' }))
        .then((img) => { pics.set(sh.n, img); }, () => { failed = true; }).finally(done);
      const wind = sh.place.flatMap(([i, lean, k, x, y]): SeatWindFrame[] => {
        const seat = this.seatsOfPiece.get(i);
        return seat ? [{ id: seat.id, lean, k, x, y }] : [];
      });
      this.landPicture(sh.c).then(async (blob) => {
        const painted = this.seatFile(sh.c) === sh.c && wind.length ? await this.seatPicture(this.seatUrl(sh.c), blob, sh.w, sh.h, wind) : undefined;
        return painted ?? Promise.all([createImageBitmap(blob, { imageOrientation: 'flipY' }), createImageBitmap(blob)]);
      }).then(([flipped, normal]) => { pics.set(sh.c, flipped); plain.set(sh.c, normal); }, () => { failed = true; }).finally(() => { done(); done(); });
    }
    while (pending > 0) yield;
    if (failed || !this.windDone.has(wk)) {
      for (const img of [...pics.values(), ...plain.values()]) img.close();
      return !failed;
    }
    for (const sh of meta.sheets) {
      const key = sh.low ? keys.low : keys.tall;
      if (textures.exists(key)) textures.remove(key);
      const flipped = pics.get(sh.c)!;
      // the colour sheet and its relief were each a 20-40 ms upload: each now goes into its own storage by bands, a band a frame (laidByBands, B3 of private #44 H); a renderer
      // without the way uploads each whole, one a frame
      const store = this.hold.has('nobands') ? undefined : this.bandStorage(flipped.width, flipped.height);
      const tex = store ? textures.addGLTexture(key, store as unknown as Phaser.Renderer.WebGL.Wrappers.WebGLTextureWrapper) : timed('w.addC', () => textures.addImage(key, flipped as unknown as HTMLImageElement));
      if (!tex) {
        store?.destroy();
        continue;
      }
      const src = tex.source[0]!;
      src.image = plain.get(sh.c) as unknown as HTMLImageElement;
      const alive = (): boolean => this.windDone.has(wk) && textures.exists(key) && textures.get(key) === tex;
      if (store && !(yield* this.laidByBands(store, flipped, 'w.addC', alive))) return true;
      flipped.close();
      yield;
      if (!alive()) return true;
      const relief = pics.get(sh.n)!;
      const nstore = this.hold.has('nobands') ? undefined : this.bandStorage(relief.width, relief.height);
      if (nstore) {
        tex.setDataSource(nstore as unknown as HTMLImageElement);
        if (!(yield* this.laidByBands(nstore, relief, 'w.setN', alive))) return true;
      } else timed('w.setN', () => tex.setDataSource(relief as unknown as HTMLImageElement));
      this.addWindFrames(tex, sh.place.map(([i, lean, k, x, y]) => ({ o: this.scene.objects[i]!, lean, k, x, y })));
      yield;
      if (!this.windDone.has(wk)) return true;
    }
    return true;
  }

  /** a unit's wind made on the device (a scene baked before the exporter made it): the unit's two layers read back in bands, each of the two sheets laid and uploaded, a slice a frame */
  private *computeUnitWind(u: StreamUnitMeta, mine: { i: number; o: PaintedScene['objects'][number]; at: readonly number[] }[], ck: string, nk: string, keys: Record<'tall' | 'low', string>): Generator<void, void, void> {
    const wk = `${u.ux},${u.uy}`;
    const textures = this.world.textures;
    const src = textures.get(ck).getSourceImage() as CanvasImageSource & { width: number; height: number };
    // a layer is read in bands of rows, a band a frame (a whole layer's getImageData was a 40 ms frame)
    const read = function* (key: string, into: { data?: Uint8ClampedArray }): Generator<void, void, void> {
      const c = document.createElement('canvas');
      c.width = src.width;
      c.height = src.height;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('no 2d context');
      ctx.drawImage(textures.get(key).getSourceImage() as CanvasImageSource, 0, 0);
      yield;
      const out = new Uint8ClampedArray(c.width * c.height * 4);
      for (let y0 = 0; y0 < c.height; y0 += 320) {
        out.set(ctx.getImageData(0, y0, c.width, Math.min(320, c.height - y0)).data, y0 * c.width * 4);
        yield;
      }
      into.data = out;
    };
    const rc: { data?: Uint8ClampedArray } = {};
    yield* read(ck, rc);
    if (!this.windDone.has(wk) || !textures.exists(nk)) return;
    const rn: { data?: Uint8ClampedArray } = {};
    yield* read(nk, rn);
    const colour = rc.data!;
    const normal = rn.data!;
    const WIDE = 2048;
    for (const low of [false, true]) {
      if (!this.windDone.has(wk)) return;
      // the pieces at their place in the unit's sheet
      const { place, high } = windLayout(
        mine.map(({ o, at }) => ({ ...o, sx: at[1]!, sy: at[2]! })),
        low,
        WIDE,
      );
      if (!place.length) continue;
      const key = low ? keys.low : keys.tall;
      const outC = new Uint8ClampedArray(WIDE * high * 4);
      const outN = flatNormals(WIDE * high);
      timed('w.copy', () => { for (const { o, lean, k, x, y } of place) leanCopy(colour, normal, src.width, o.sx, o.sy, o.w, o.h, lean, k, outC, outN, WIDE, x, y); });
      yield;
      const canvasOf = (data: Uint8ClampedArray): HTMLCanvasElement => {
        const c = document.createElement('canvas');
        c.width = WIDE;
        c.height = high;
        c.getContext('2d')?.putImageData(new ImageData(data as Uint8ClampedArray<ArrayBuffer>, WIDE, high), 0, 0);
        return c;
      };
      if (textures.exists(key)) textures.remove(key);
      const cc = timed('w.canvasC', () => canvasOf(outC));
      yield;
      if (!this.windDone.has(wk)) return;
      const tex = timed('w.addC', () => textures.addCanvas(key, cc));
      if (!tex) continue;
      yield;
      if (!this.windDone.has(wk)) return;
      const cn = timed('w.canvasN', () => canvasOf(outN));
      timed('w.setN', () => tex.setDataSource(cn));
      this.addWindFrames(tex, place);
      yield;
    }
  }

  /** An evicted unit's wind: its leaners leave the lists, their shadows go back to the drawn frame, its sheets go. */
  private dropUnitWind(u: StreamUnitMeta, ui: number): void {
    const k = `${u.ux},${u.uy}`;
    if (!this.windDone.delete(k)) return;
    const gone = (l: Leaner): boolean => this.tiles!.pieces[this.scene.objects.indexOf(l.o)]?.[0] === ui;
    const cast = this.world.cast;
    for (const l of this.leaners) if (gone(l)) {
      const c = cast?.of(l.spr);
      if (c) c.mode = 'drawn';
      if (l.mesh) {
        l.mesh.destroy();
        this.meshes.delete(l.spr);
        l.mesh = undefined;
      }
    }
    this.leaners = this.leaners.filter((l) => !gone(l));
    this.covers = this.covers.filter((l) => !gone(l));
    const textures = this.world.textures;
    for (const key of [`painted:wind@${k}`, `painted:wind-low@${k}`, `painted:clumpmesh@${k}`]) if (textures.exists(key)) textures.remove(key);
  }

  /** For a rig: the camera stops following and centres on (x, y) in scene px; the stream brings in what it shows. */
  lookAt(x: number, y: number): void {
    const cam = this.world.cameras.main;
    cam.stopFollow();
    cam.centerOn(this.x0 * T + x / ART, this.y0 * T + y / ART);
  }

  /** For a rig: whether a streamed land's work after first light is all done for the units now lit (always true for a land laid whole). */
  deferredDone(): boolean {
    const st = this.stream;
    if (!st) return true;
    if (!st.standingLit() || !this.settled() || this.alphaQueue.length || this.shadeQueue.length || this.alphaJob || this.standingJob || this.standingStale || this.windJob || this.coverJob || this.coverLink.busy() || this.laterQ.length || this.grassArriving()) return false;
    if (this.stillState === 'off' || this.stillState === 'loading' || this.coverState === 'off' || this.coverState === 'loading') return false;
    if (this.mist && !this.mist.done) return false;
    if (this.stillState === 'on') for (const u of this.tiles!.units) if (st.isLit(u) && this.waterUnits.get(`${u.ux},${u.uy}`)?.tone !== 'in') return false;
    return true;
  }

  /** A streamed land's cover, once after first light settles: the exporter's masks (tiles/cover.png) laid as the whole land's shade, as buildCover lays the mount's own. */
  private stepStreamCover(): void {
    const tiles = this.tiles;
    if (!tiles || this.coverState !== 'off' || !this.settled()) return;
    const cover = tiles.cover;
    if (!cover) {
      this.coverState = 'none';
      return;
    }
    this.coverState = 'loading';
    BROWSER_EARLY.fetch(`${this.base}/${cover.file}`)
      .then((b) => BROWSER_EARLY.decode(b))
      .then((img) => this.later('cover-load', () => {
        // three steps in three frames (together 22 ms): the picture read, the two masks split off, the shade image laid
        const c = document.createElement('canvas');
        c.width = cover.w;
        c.height = cover.h;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error('no 2d context');
        ctx.drawImage(img, 0, 0);
        const px = ctx.getImageData(0, 0, cover.w, cover.h).data;
        const fail = (): void => { this.coverState = 'none'; };
        this.later('cover-split', () => {
          const n = cover.w * cover.h;
          const wood = new Uint8Array(n);
          const ray = new Uint8Array(n);
          for (let i = 0; i < n; i++) {
            wood[i] = px[i * 4]!;
            ray[i] = px[i * 4 + 1]! >= 128 ? 1 : 0;
          }
          this.later('cover-lay', () => {
            this.layCover({ w: cover.w, h: cover.h, cfg: COVER, wood, ray }, this.origin[0], this.origin[1]);
            this.coverSun = '';
            this.litMinute = -1;
            this.coverState = 'on';
          }, fail);
        }, fail);
      }, () => { this.coverState = 'none'; }))
      .catch((e: unknown) => {
        console.warn(`painted: the cover did not load (${String(e)})`);
        this.coverState = 'none';
      });
  }

  /**
   * A picture decoded twice, off the main thread: flipped and plain. A bitmap's upload ignores the flip an image or a canvas gets (the frames' rows are counted by it), so the texture is
   * uploaded from the flipped one and keeps the plain one as its image, which is what the CPU reads (bitmapTex).
   */
  private decodeBoth(b: Blob | HTMLImageElement | HTMLCanvasElement): Promise<[ImageBitmap, ImageBitmap]> {
    return Promise.all([createImageBitmap(b, { imageOrientation: 'flipY' }), createImageBitmap(b)]);
  }

  private realGrassFile(unit: StreamUnitMeta, kind: 'ground' | 'grass'): string {
    return `real-grass/valley-v1/${kind}-${unit.ux}-${unit.uy}.${kind === 'ground' ? 'webp' : 'png'}`;
  }

  private realGrassBlob(unit: StreamUnitMeta, kind: 'ground' | 'grass'): Promise<Blob> {
    const file = this.realGrassFile(unit, kind);
    let blob = this.grassFiles.get(file);
    if (!blob) {
      blob = BROWSER_EARLY.fetch(file).catch((e: unknown) => {
        this.grassFiles.delete(file);
        throw e;
      });
      this.grassFiles.set(file, blob);
    }
    return blob;
  }

  private async grassGround(base: Blob | HTMLImageElement, layer: StreamLayerMeta, unit: StreamUnitMeta): Promise<GrassGroundPair> {
    const normal = layer.name === 'ground-n';
    const seated = !!this.builtSeats?.files[layer.file];
    const files = await Promise.allSettled([seated ? undefined : this.realGrassBlob(unit, 'ground'), this.realGrassBlob(unit, 'grass')]);
    const mask = files[1]?.status === 'fulfilled' ? files[1].value : undefined;
    const patch = !seated && mask && files[0]?.status === 'fulfilled' ? files[0].value : undefined;
    const seatUnit = !normal && this.seatLand ? layerKey(unit, 'ground') : undefined;
    return this.groundPicture({ base, patch, mask, w: layer.w, h: layer.h, normal, readMask: !normal, bands: !this.hold.has('nobands'), seatUnit, seated }, unit);
  }

  private skipGroundSeats(key: string): void {
    if (!this.seatLand || this.seatGroundFallback.has(key)) return;
    this.seatGroundFallback.add(key);
    this.seatGroundPending.delete(key);
    this.bakeWorker?.postMessage({ seatSkip: key } satisfies SeatRequest);
  }

  /** The plain ground of a laid unit over its own texture, where the worker could not lay a changed seat on it. */
  private async plainGround(key: string): Promise<void> {
    this.skipGroundSeats(key);
    const unit = this.tiles?.units.find((u) => layerKey(u, 'ground') === key);
    const layer = unit?.layers.find((l) => l.name === 'ground');
    if (!unit || !layer) return;
    const drop = this.groundDrops.get(key) ?? 0;
    try {
      const base = await BROWSER_EARLY.fetch(`${this.base}/${layer.file}`);
      const patch = this.realGrass ? await this.realGrassBlob(unit, 'ground').catch(() => undefined) : undefined;
      const [flipped, plain] = await prepareGrassGround({ base, patch, w: layer.w, h: layer.h, normal: false, readMask: false, bands: false }, false);
      plain.close();
      // laid as a patch of the whole unit, it waits where the ground it covers is still on its way up
      if (drop === (this.groundDrops.get(key) ?? 0)) this.groundBaked.push({ unit: key, bitmap: flipped, x: 0, y: 0 });
      else flipped.close();
    } catch (error) {
      console.warn(`painted: the plain ground of ${key} did not load (${String(error)})`);
    }
  }

  private async groundPicture(input: GrassGroundInput, unit: StreamUnitMeta): Promise<GrassGroundPair> {
    const { base } = input;
    const seatUnit = input.seatUnit && !this.seatGroundFallback.has(input.seatUnit) ? input.seatUnit : undefined;
    const alreadyFellBack = !!input.seatUnit && !seatUnit && !!this.builtSeats;
    if (seatUnit) this.seatGroundPending.add(seatUnit);
    const slice: GrassStage = (work) => new Promise((resolve, reject) => requestAnimationFrame(() => {
      try { void Promise.resolve(timed('ground.fallback', work)).then(resolve, reject); } catch (error) { reject(error); }
    }));
    if (!alreadyFellBack && !this.bakeFailed && base instanceof Blob && typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined' && !this.hold.has('noshadeworker')) {
      try {
        const worker = this.grassWorker();
        if (seatUnit) await Promise.all(this.seatUpdates);
        const picture = await new Promise<GrassGroundPair | null>((resolve) => {
          const request = ++this.seatSequence;
          this.groundReply = awaitGrassGround(request, GRASS_SILENCE_S * 1000, (picture) => {
            this.groundReply = undefined;
            resolve(picture);
          });
          try { worker.postMessage({ request, groundPicture: { ...input, seatUnit } } satisfies GrassGroundRequest); }
          catch (error) {
            console.warn(`painted: the ground picture could not be sent (${String(error)})`);
            this.groundReply?.stop();
          }
        });
        if (picture) return picture;
        console.warn(`painted: the ground worker did not finish ${unit.ux},${unit.uy}`);
      } catch (error) {
        this.bakeEnded(error);
      } finally {
        this.groundReply = undefined;
      }
    }
    if (seatUnit) this.skipGroundSeats(seatUnit);
    if (input.seatUnit && this.builtSeats) {
      const layer = unit.layers.find((l) => l.name === 'ground')!;
      const bare = await BROWSER_EARLY.fetch(`${this.base}/${layer.file}`);
      const patch = this.realGrass && input.mask ? await this.realGrassBlob(unit, 'ground').catch(() => undefined) : undefined;
      input = { ...input, base: bare, patch };
    }
    try {
      return await prepareGrassGround(input, false, slice);
    } catch (error) {
      console.warn(`painted: the plain ground of ${unit.ux},${unit.uy} did not load (${String(error)})`);
      return prepareGrassGround({ ...input, patch: undefined, readMask: false }, false, slice);
    }
  }

  /** A unit's layer decoded both ways at its index size (decodeLayer); the sheet of its pieces, and their relief, with the land's own cuts laid over the pieces that wear one (painted-cuts.ts platedSheet). */
  private async decodeUnit(b: Blob | HTMLImageElement, layer: StreamLayerMeta, unit: StreamUnitMeta): Promise<GrassGroundPair> {
    const { cutsLoad, tiles } = this;
    const pair = (src: ImageBitmapSource): Promise<[ImageBitmap, ImageBitmap]> => decodeLayer(src, layer, (from, x, y, w, h, o) => createImageBitmap(from, x, y, w, h, o));
    if (this.builtSeats?.files[layer.file] && layer.name === 'objects') return pair(b);
    if (this.realGrass && (layer.name === 'ground' || layer.name === 'ground-n')) return this.grassGround(b, layer, unit);
    if (layer.name === 'ground' && this.seatLand && !this.bakeFailed) {
      const index = tiles!.units.findIndex((u) => u.ux === unit.ux && u.uy === unit.uy);
      if (!this.bakes() || !tiles!.grass?.mask[index]) {
        const seatUnit = layerKey(unit, 'ground');
        return this.groundPicture({ base: b, w: layer.w, h: layer.h, normal: false, readMask: false, bands: false, seatUnit }, unit);
      }
    }
    const relief = layer.name === 'objects-n';
    const layerSeats = layer.name === 'objects' && this.seatLand;
    const paint = async (source: Blob | HTMLImageElement | HTMLCanvasElement): Promise<[ImageBitmap, ImageBitmap]> => {
      if (layerSeats && this.bakeWorker) {
        const input = source instanceof Blob ? source : await createImageBitmap(source);
        const made = await this.seatPicture(this.seatUrl(layer.file), input, layer.w, layer.h);
        if (made) return made;
      }
      return pair(source);
    };
    if (!cutsLoad || !tiles || !(relief || layer.name === 'objects')) return paint(b);
    this.plated ??= platedUnits(cutsLoad, this.scene.objects, tiles.pieces);
    const swaps = this.plated.get(tiles.units.findIndex((u) => u.ux === unit.ux && u.uy === unit.uy));
    if (!swaps) return paint(b);
    // the picture is decoded once for the canvas, never uploaded itself; the pair is made of what was laid
    const bare = await createImageBitmap(b);
    const laid = timed('cuts.plate', () => platedSheet(cutsLoad, swaps, tiles.pieces, bare, relief));
    bare.close();
    return paint(laid);
  }

  /** Whether a unit layer's flipped bitmap outlives its upload: only where the relief is uploaded a second time as its colour's own copy (`hold=nobands`, `hold=copyrelief`). */
  private keepsFlipped(): boolean {
    return this.hold.has('nobands') || this.hold.has('copyrelief');
  }

  /** A decoded picture as an image texture under `key` (made once): 2 to 3 ms to upload, where a canvas drawn from an <img> was 12 to 20 (the stutter bars of the preview, private #44). */
  private bitmapTex(key: string, pair: [ImageBitmap, ImageBitmap]): Phaser.Textures.Texture {
    const textures = this.world.textures;
    if (textures.exists(key)) {
      pair[0].close();
      pair[1].close();
      return textures.get(key);
    }
    const once = this.textureOnce(key, pair[0].width, pair[0].height, true, pair[1], (gl) => gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, pair[0]));
    if (once) {
      // what a whole upload's storage holds as its source, as laidByBands leaves it: the closed bitmap's later filter calls then do nothing (the filter was set with the storage)
      (once.source[0]!.glTexture as unknown as BandTex).pixels = pair[0];
      pair[0].close();
      return once;
    }
    const tex = textures.addImage(key, pair[0] as unknown as HTMLImageElement);
    if (!tex) throw new Error(`painted: ${key} was refused`);
    tex.source[0]!.image = pair[1] as unknown as HTMLImageElement;
    pair[0].close();
    return tex;
  }

  /** A streamed land's copies of the shadows on the water, per unit: the cast shadows' canvas and the walls' shade at the hour's offset, re-drawn only when one moved.
   * The blades and the covers read the canvas; only the still water reads its picture on the card, so the water uploads it, for the units it shows (waterstill-layers.ts shadeUploads). */
  private copyShadeUnits(): void {
    const cast = this.world.cast;
    if (!cast || !this.waterUnits.size) return;
    const version = cast.version;
    if (version === this.waterShadeAt) return;
    this.waterShadeAt = version;
    this.shadeCopied++;
    const box = cast.canvasBox();
    const source = this.world.textures.get('cast-standing').getSourceImage() as CanvasImageSource;
    const k = this.shadeLook;
    for (const { unit, shade } of this.waterUnits.values()) {
      const ctx = shade.getContext();
      ctx.clearRect(0, 0, shade.width, shade.height);
      if (box) ctx.drawImage(source, (box.x - this.x0 * T) * ART - unit.x, (box.y - this.y0 * T) * ART - unit.y);
      if (k)
        for (const u of this.tiles!.units) {
          if (Math.abs(u.ux - unit.ux) > 1 || Math.abs(u.uy - unit.uy) > 1) continue;
          const c = this.shadeCanvas.get(`painted:wall-shade@${u.ux},${u.uy}`);
          if (c) ctx.drawImage(c, u.x - unit.x + k.dx, u.y - unit.y + k.dy);
        }
      // without the cell route (`hold=nocellwater`) no hook knows the view before the water draws: every unit is uploaded here
      if (!this.still?.cell) shade.refresh();
    }
    this.still?.shadeDrawn();
  }

  /**
   * A streamed unit's pieces' alpha, read from its sheet once it is a texture, one unit a frame and never before the standing unit is lit (first light pays nothing for it).
   * What reads the alpha (the standing field, the pieces' shading) is made again with the new pieces.
   */
  /** the alpha read of the unit being read: a generator that does one slice of it a frame (readUnitAlpha), and the unit until its pieces are handed over */
  private alphaJob?: Generator<void, void, void>;
  private alphaUnit?: StreamUnitMeta;

  private readUnitAlpha(): boolean {
    if (!this.settled()) return false;
    if (!this.alphaJob) {
      const unit = this.alphaQueue.shift();
      if (!unit) return false;
      this.alphaJob = this.alphaSlices(unit);
      this.alphaUnit = unit;
    }
    if (this.alphaJob.next().done) this.alphaJob = this.alphaUnit = undefined;
    return true;
  }

  /** the picture's alpha read in bands of rows, a band a frame: its drawImage, then each band's getImageData, then the pieces (the readback of a whole layer was one 40 ms frame) */
  private *alphaSlices(unit: StreamUnitMeta): Generator<void, void, void> {
    const key = layerKey(unit, 'objects');
    const textures = this.world.textures;
    if (!textures.exists(key)) return;
    const sheet = unit.layers.find((l) => l.name === 'objects');
    let alpha: Uint8Array | undefined;
    let sheetW = 0;
    if (unit.alpha && sheet) {
      // the exporter's alpha: fetched and inflated off the main thread, a frame or more of waiting; a file that is not the sheet's size falls back to the picture's own
      let got: Uint8Array | null | undefined;
      BROWSER_EARLY.fetch(`${this.base}/${unit.alpha}`).then(inflateBlob).then((v) => { got = v; }, () => { got = null; });
      while (got === undefined) yield;
      if (got && got.length === sheet.w * sheet.h) {
        alpha = got;
        sheetW = sheet.w;
      } else console.warn(`painted: ${unit.alpha} did not read as the sheet's alpha, the picture's is read instead`);
      if (!textures.exists(key)) return;
    }
    if (!alpha) {
      const img = textures.get(key).getSourceImage() as CanvasImageSource & { width: number; height: number };
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(img, 0, 0);
      yield;
      const read = new Uint8Array(c.width * c.height);
      const BAND = 320;
      for (let y0 = 0; y0 < c.height; y0 += BAND) {
        const h = Math.min(BAND, c.height - y0);
        const band = ctx.getImageData(0, y0, c.width, h).data;
        for (let k = 0; k < c.width * h; k++) read[y0 * c.width + k] = band[k * 4 + 3]!;
        yield;
      }
      alpha = read;
      sheetW = c.width;
    }
    const ui = this.tiles!.units.findIndex((u) => u.ux === unit.ux && u.uy === unit.uy);
    let copied = 0;
    const arrived: PaintedObject[] = [];
    for (const [i, at] of this.tiles!.pieces.entries()) {
      if (!at || at[0] !== ui) continue;
      const o = this.scene.objects[i]!;
      const a = new Uint8Array(o.w * o.h);
      for (let r = 0; r < o.h; r++) for (let q = 0; q < o.w; q++) a[r * o.w + q] = alpha![(at[2] + r) * sheetW + at[1] + q] ?? 0;
      this.pieceAlpha.set(o.i, a);
      const tree = this.treeByPiece.get(o.i);
      if (tree && this.alteredTrees.has(tree)) this.footGrowth = undefined;
      this.piecesVersion++;
      this.mist?.piece(o, a);
      arrived.push(o);
      copied += a.length;
      if (copied >= 150_000) {
        copied = 0;
        yield;
      }
    }
    // the mist has them all: it does not wait for the standing field
    this.alphaUnit = undefined;
    // the unit's pieces join the mask, and the field is made again over the box they changed (before the first pass has made the mask, that pass takes them all)
    this.standingMask ??= new Uint8Array(this.scene.width * this.scene.height);
    if (!this.standingFull) yield* this.stampStanding(arrived, true);
    this.standingStale = true;
    if (this.fallWaits && arrived.some((o) => this.fallNeeds.has(o.i))) this.fallCoverStale = true;
    this.litMinute = -1;
  }

  private sheetPixels(): SheetPixels | undefined {
    return this.sheetAlpha && this.sheetNormal ? { w: this.scene.sheet.w, colour: this.sheetAlpha, normal: this.sheetNormal } : undefined;
  }

  /** each piece's maps for the night's pool (pieceMaps), by its index on the sheet; null where they cannot be read */
  private pieceMapsOf = new Map<number, SheetMaps | null>();
  private pieceRead?: { colourKey: string; normalKey: string; dropped: boolean };

  /**
   * A standing piece's maps for the night's pool (pool-casters.ts; the depth track, #1204 step 4c): its colour and its relief (`objects-n`, a normal a pixel) cut from the
   * sheet it lies on. The worker reads one piece at a time. While it reads or the unit's layers are still being laid, the piece has no maps yet.
   */
  pieceMaps(i: number, budget: { left: number }): SheetMaps | undefined {
    const had = this.pieceMapsOf.get(i);
    if (had !== undefined) return had ?? undefined;
    if (this.pieceRead || budget.left <= 0) return undefined;
    const o = this.scene.objects[i];
    if (!o) return undefined;
    const textures = this.world.textures;
    let ck = 'painted:objects';
    let nk = 'painted:objects-n';
    let sx = o.sx;
    let sy = o.sy;
    if (this.tiles) {
      const at = this.tiles.pieces[i];
      const unit = at ? this.tiles.units[at[0]] : undefined;
      if (!at || !unit) {
        this.pieceMapsOf.set(i, null);
        return undefined;
      }
      ck = layerKey(unit, 'objects');
      nk = layerKey(unit, 'objects-n');
      [, sx, sy] = at;
      if (this.bandJobs.has(ck) || this.bandJobs.has(nk)) return undefined;
    }
    if (!textures.exists(ck) || !textures.exists(nk)) return undefined;
    budget.left--;
    const source = textures.get(ck).getSourceImage() as HTMLImageElement | HTMLCanvasElement;
    const relief = textures.get(nk).getSourceImage() as HTMLImageElement | HTMLCanvasElement;
    const { w, h } = o;
    if (canSendAway()) {
      const reading = (this.pieceRead = { colourKey: ck, normalKey: nk, dropped: false });
      sendAway({ job: 'piece', cut: { source, x: sx, y: sy, w, h }, relief }, (made) => {
        this.pieceRead = undefined;
        if (reading.dropped || !textures.exists(ck) || !textures.exists(nk)
          || textures.get(ck).getSourceImage() !== source || textures.get(nk).getSourceImage() !== relief) return;
        this.keepPieceMaps(i, w, h, made?.piece ?? this.readPieceHere(source, relief, sx, sy, w, h));
      });
      return undefined;
    }
    return this.keepPieceMaps(i, w, h, this.readPieceHere(source, relief, sx, sy, w, h));
  }

  private readPieceHere(source: CanvasImageSource, relief: CanvasImageSource, sx: number, sy: number, w: number, h: number): PiecePixels | undefined {
    const read = (image: CanvasImageSource): Uint8ClampedArray | undefined => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (!ctx) return undefined;
      try {
        ctx.drawImage(image, sx, sy, w, h, 0, 0, w, h);
        return ctx.getImageData(0, 0, w, h).data;
      } catch {
        return undefined;
      }
    };
    const colour = read(source);
    const normal = read(relief);
    return colour && normal ? piecePixels(colour, normal) : undefined;
  }

  private keepPieceMaps(i: number, w: number, h: number, pixels: PiecePixels | undefined): SheetMaps | undefined {
    // A piece taken out of the painting keeps its place in the list and shows nothing: it takes no turn in the pool.
    if (!pixels?.colours) {
      this.pieceMapsOf.set(i, null);
      return undefined;
    }
    const { colour, normal, alpha, colours } = pixels;
    const maps: SheetMaps = { normal, nw: w, nh: h, alpha, aw: w, ah: h, colours: sharedTable(colours), full: true };
    // a lamp's lit glass: the emitters file's box, in the piece's own pixels (pool-casters.ts glassTexel shows it at its light's colour while the light burns)
    const glass = this.glassOf(i, w, h, colour);
    if (glass) maps.glass = glass;
    // where each part of it meets the ground, for a piece the stand file names
    maps.rows = this.lightRowsOf(i);
    this.pieceMapsOf.set(i, maps);
    return maps;
  }

  /** each named piece's ground rows as the night's pool reads them (painted-stand.ts lightRowSteps), by its index: null where it stands on its one foot row */
  private rowsOf = new Map<number, LightRows | null>();
  private rowsJob?: { i: number; steps: Generator<void, LightRows | undefined, void> };
  /** the named pieces whose rows are not made yet */
  private rowsLeft?: number[];

  /** The making of piece `i`'s ground rows, or undefined for a piece lit from its one foot row (litStandOf). */
  private rowsMaker(i: number): Generator<void, LightRows | undefined, void> | undefined {
    const o = this.scene.objects[i];
    const st = o && this.litStandOf(o.i);
    return st && lightRowSteps(st, o!.fy - o!.y0, o!.w, o!.h, this.stand?.groundOf(o!.i));
  }

  /** Piece `i`'s ground rows, finished now if the day has not made them yet (a player who wakes at night). */
  private lightRowsOf(i: number): LightRows | undefined {
    let had = this.rowsOf.get(i);
    if (had === undefined) {
      const steps = this.rowsJob?.i === i ? this.rowsJob.steps : this.rowsMaker(i);
      let step = steps?.next();
      while (step && !step.done) step = steps!.next();
      this.rowsOf.set(i, (had = (step?.value as LightRows | undefined) ?? null));
      if (this.rowsJob?.i === i) this.rowsJob = undefined;
    }
    return had ?? undefined;
  }

  /** The named pieces' ground rows made ahead of the night once the land is up, a piece at a time, at most ROWS_SLICE_MS a frame. */
  private stepLightRows(): boolean {
    if (this.rowsLeft?.length === 0 && !this.rowsJob) return false;
    if (!this.settled()) return false;
    this.rowsLeft ??= this.stands ? this.scene.objects.flatMap((o, i) => (this.litStandOf(o.i) ? [i] : [])) : [];
    const t0 = performance.now();
    do {
      if (!this.rowsJob) {
        const i = this.rowsLeft.pop();
        if (i === undefined) return true;
        const steps = this.rowsOf.has(i) ? undefined : this.rowsMaker(i);
        if (!steps) continue;
        this.rowsJob = { i, steps };
      }
      const step = this.rowsJob.steps.next();
      if (step.done) {
        this.rowsOf.set(this.rowsJob.i, step.value ?? null);
        this.rowsJob = undefined;
      }
    } while (performance.now() - t0 < ROWS_SLICE_MS);
    return true;
  }

  /**
   * The standing pieces of the land shown inside `view` (world px) that the night's pool lights by their relief, as casters: each with its sprite, its index and its rest
   * rectangle (CasterView, the piece's own cut at 0, 0). Not the ground cover (grass, tufts, ferns: they lie in the ground's light) nor the wood's mass (drawn under all).
   */
  pieceCasters(view: Phaser.Geom.Rectangle, lights: readonly ReachLight[], art: number): { spr: Phaser.GameObjects.Sprite; i: number; view: CasterView; coverFrom: number; drop: number }[] {
    if (this.hold.has('noplatecast')) return [];
    const [ox, oy] = this.origin;
    const out: { spr: Phaser.GameObjects.Sprite; i: number; view: CasterView; coverFrom: number; drop: number }[] = [];
    for (let k = 0; k < this.sprites.length; k++) {
      const spr = this.sprites[k]!;
      const o = this.spriteObj[k];
      if (!o || !spr.visible || spr.alpha <= 0 || spr.texture.key === '__DEFAULT' || GROUND_COVER.has(o.kind) || isMassPiece(o, this.scene)) continue;
      const scale = (this.treeByPiece.get(o.i) && spr.scaleX) || 1 / ART;
      const bw = o.w * scale;
      const bh = o.h * scale;
      const bx = scale === 1 / ART ? ox + o.x0 / ART : spr.x - bw / 2;
      const by = scale === 1 / ART ? oy + o.y0 / ART : spr.y - bh;
      if (bx + bw <= view.x || bx >= view.right || by + bh <= view.y || by >= view.bottom) continue;
      const drop = this.dropOf(o.i, o.h) * (scale * ART);
      const footY = by + (o.fy + 1 - o.y0) * scale;
      if (!bodyInReach(bx, by, bw, bh + drop, lights, art)) continue;
      // the sprites are made in the order of the scene's objects, so a sprite's place is its piece's
      out.push({ spr, i: k, view: { bx, by, bw, bh, cutX: 0, cutY: 0, cutW: o.w, cutH: o.h, flipX: false, footY, ...this.castlessOf(o.i) }, coverFrom: this.stand?.depthOf(o.i) ?? spr.depth, drop });
    }
    return out;
  }

  /** One sheet holding every leaning piece at each of its leans, its relief leaning with it. Returns its key. */
  private bakeWind(low: boolean): string {
    const key = low ? 'painted:wind-low' : 'painted:wind';
    // the low sheet is drawn at 64 art pixels a tile, like the one it was cut from: its shadows are the ones the sheet's own frames gave
    if (low) this.bundle.sprites[key] = { url: '', w: 1, h: 1, frames: 1, density: 4 };
    const { scene } = this;
    const read = (name: string): Uint8ClampedArray => {
      const c = document.createElement('canvas');
      c.width = scene.sheet.w;
      c.height = scene.sheet.h;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('no 2d context');
      ctx.drawImage(this.world.textures.get(name).getSourceImage() as CanvasImageSource, 0, 0);
      return ctx.getImageData(0, 0, c.width, c.height).data;
    };
    const colour = read('painted:objects');
    const normal = read('painted:objects-n');
    const WIDE = 4096;
    const { place, high } = windLayout(scene.objects, low, WIDE);
    const outC = new Uint8ClampedArray(WIDE * high * 4);
    const outN = flatNormals(WIDE * high);
    const sw = scene.sheet.w;
    for (const { o, lean, k, x, y } of place) leanCopy(colour, normal, sw, o.sx, o.sy, o.w, o.h, lean, k, outC, outN, WIDE, x, y);
    const canvasOf = (data: Uint8ClampedArray): HTMLCanvasElement => {
      const c = document.createElement('canvas');
      c.width = WIDE;
      c.height = high;
      const ctx = c.getContext('2d');
      if (!ctx) throw new Error('no 2d context');
      ctx.putImageData(new ImageData(data as Uint8ClampedArray<ArrayBuffer>, WIDE, high), 0, 0);
      return c;
    };
    const tex = this.world.textures.addCanvas(key, canvasOf(outC));
    if (!tex) throw new Error('painted: the wind sheet was refused');
    tex.setDataSource(canvasOf(outN));
    for (const { o, lean, k, x, y } of place) {
      tex.add(`${o.i}:${k}`, 0, x, y, o.w + 2 * lean, o.h);
      // the shadow's frame: the piece at rest with the padding the sheet gave it, so a shadow is the one it always had
      const pad = castPad(o.kind, o.h);
      if (k === 0) tex.add(`${o.i}:r`, 0, x + lean - pad, y, o.w + 2 * pad, o.h);
    }
    return key;
  }

  /** The camera sees the scene and nothing else; with the way out of the valley (`link`, the private preview) it keeps the world's own bounds, the whole widened map, so the walk from the valley is seen. */
  frame(cam: Phaser.Cameras.Scene2D.Camera): void {
    if (this.link) return;
    cam.setBounds(this.x0 * T, this.y0 * T, this.scene.width / ART, this.scene.height / ART);
  }

  /** The west end of the largest walkable piece of the scene: a walker starts where it can go far. */
  private firstFree(): [number, number] {
    const best = this.pieces()[0] ?? [[0, 0] as [number, number]];
    return best.reduce((a, b) => (b[0] < a[0] || (b[0] === a[0] && b[1] > a[1]) ? b : a), best[0] as [number, number]);
  }

  /** The walkable pieces of the scene, largest first. */
  pieces(): [number, number][][] {
    return piecesOf(this.scene);
  }

  /** The piece that fills the picture, which the cover's rule takes out of the cast pass; the lever `nocover` gives the old reading, the mass casting as every piece did. */
  private massOf(o: { w: number; h: number; masspart?: boolean }): boolean {
    return !this.hold.has('nocover') && isMassPiece(o, this.scene);
  }

  /**
   * After the world's bodies are made: the land's pieces go to the cast layer, when there is one, and the figure and the kit's pieces go into the lights pipeline, ALWAYS.
   * The cast layer is made only on a tier with detail (world.ts buildCasters, RICH.detail); until 21.12 a land without it (Low, `?rich=none`) returned before the lights,
   * so the figure, the town's people and the kit's props stood outside them: their drawn colours by day, and at night not darkened by the night's light as the ground is,
   * then lifted by the pool as if they were (the elder at 22:00 x2.3 the ground before any lamp; the owner's eye on Maru by the lamp, 20.12).
   */
  afterCasters(props: readonly (Phaser.GameObjects.Image | Phaser.GameObjects.Sprite)[] = []): void {
    const cast = this.world.cast;
    if (cast) {
      cast.flat = this.hold.has('flatcast');
      const leaning = new Set<Phaser.GameObjects.GameObject>(this.leaners.map((l) => l.spr));
      // a piece that fills the picture is the painting's whole wood: it has no foot of its own to throw a shadow from, and a wood shades its floor by its cover (lightCover)
      this.sprites.forEach((spr, k) => {
        if (this.massOf(this.spriteObj[k]!)) return;
        // a fallen log lies along the ground and a half-buried stone is sunk in it (the land's rests): their shadows hug them (L15, L16)
        const made = cast.add(spr, 'standing', leaning.has(spr) ? 'rest' : 'drawn', false, restOf(this.rests, this.pictureIds, this.spriteObj[k]!.i));
        const less = this.leanFor(this.spriteObj[k]!) === 0 ? this.castlessOf(this.spriteObj[k]!.i).castless : undefined;
        if (less) made.castless = less;
      });
      this.woods?.sprites.forEach((spr) => cast.add(spr, 'standing', 'drawn', false, this.woods!.lies(spr) ? 'lying' : 'standing'));
      cast.weaken = (wx, wy) => this.coverShadeOf((wx - this.x0 * T) * ART, (wy - this.y0 * T) * ART);
    }
    this.world.player.setLighting(true);
    if (this.baseMode) this.lightKit();
    if (this.offview) {
      for (const prop of props) this.offview.addDraw(prop);
      for (const [id, node] of this.world.nodes ?? []) {
        if (this.bundle.instances[id]?.kind === 'resource') this.trackNodeDraw(node);
      }
    }
    this.applyLight(true);
  }

  /** A stump or sapling made after the mount takes the mist as the pieces the mount lit do. */
  mistNode(node: Phaser.GameObjects.Sprite): void {
    this.mistKit.push(node);
  }

  trackNodeDraw(node: Phaser.GameObjects.Sprite): void {
    // A work blow can translate the trunk two pixels and turn it three degrees.
    const swing = 2 + Math.hypot(node.displayWidth, node.displayHeight) * (Math.PI / 60);
    this.offview?.addDraw(node, swing);
  }

  untrackNodeDraw(node: Phaser.GameObjects.Sprite): void {
    this.offview?.remove(node);
  }

  /**
   * Base mode (the valley as the painted land): the game's own pieces (props, items, people, rubble) are drawn over the painting, and the painting takes the hour's
   * light through the lights pipeline while these stood outside it: a rock kept its noon at midnight and a bush its white at sunset. They go through the same
   * pipeline (a flat normal, so the sun's height and the ambient are all they take). A piece that is itself a light (a fire, a lamp's head) keeps its own, as it
   * does under the standard's night shade.
   */
  private lightKit(): void {
    // the kit's oaks, logs, dead tree and berry bush stand in the painting's own colours (S2b); `hold=nobark` keeps the kit's own and `hold=barkflat` gives every oak the same trunk (measures' levers)
    const set = this.hold.has('nobark') ? undefined : barkSetOf(this.scene.id);
    if (set && !this.bark) this.bark = new PaintedBark(this.world.textures, set, this.hold.has('barkflat') ? 0 : undefined);
    this.cutArt(this.world.textures);
    const trees = this.lineUpTrees();
    if (this.bark) this.bark.why = 'load';
    for (const o of this.world.children.list) {
      if (!(o instanceof Phaser.GameObjects.Image) && !(o instanceof Phaser.GameObjects.Sprite)) continue;
      if (o === this.world.player) continue;
      const id = o.getData('seatId') as string | undefined;
      const builtProp = id?.startsWith('sprite:prop:') && this.hasBuiltKitSeat(id);
      if (!takesHour(o.texture.key)) {
        if (builtProp) this.seatSprite(o);
        continue;
      }
      o.setLighting(true);
      // the painting's own thing where the land has one, else the kit's in the painting's colours
      if (!this.wearCut(o) && !trees.has(o)) {
        const was = unseatedKey(o.texture.key);
        this.bark?.dress(o);
        if (unseatedKey(o.texture.key) !== was && this.seatsOfSprite.get(o)?.at !== undefined) this.seatSprite(o);
      }
      if (builtProp && !trees.has(o)) this.seatSprite(o);
      if (this.wetOn && WET_KIT.test(o.texture.key)) this.wetLies(o);
      const family = familyOf(this.bundle, o.texture.key);
      if (CROWNED.test(family)) this.woods?.shadeKit(o, (key) => CROWNED.test(familyOf(this.bundle, key)));
      else if (!this.spriteHasSeat(o) && /props\/standing_stone$/.test(o.texture.key.replace(/^(?:stone:|bark\d+:|cut\d+:)+/, ''))) this.woods?.shadeStone(o);
      if (seatsOnStone(family)) this.kitTrees.push(o);
      if (/props\/(tree_oak|dead_tree|young_tree|sapling|(?:oak_)?stump)$/.test(family)) this.mistKit.push(o);
    }
    this.stepSeats(true);
    if (this.bark) this.bark.why = 'other';
  }

  /** The painting's own thing in place of the kit's; a seat read from the kit's picture is read again, for the cut has another shape. */
  private wearCut(o: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite): boolean {
    const was = unseatedKey(o.texture.key);
    if (!this.cuts?.dress(o)) return false;
    if (unseatedKey(o.texture.key) !== was && this.seatsOfSprite.get(o)?.at !== undefined) this.seatSprite(o);
    return true;
  }

  /** The trees to fell, each waiting for the copy of its own drawing and of its stump (tree-copies.ts); gives their images. */
  private lineUpTrees(): Set<Phaser.GameObjects.GameObject> {
    this.dropTreeCopy();
    this.bark?.releaseSources(() => false);
    this.treeColumns.clear();
    this.felledAt = -Infinity;
    this.trees.clear();
    this.treeByImage.clear();
    this.uncoloured.clear();
    this.stumps.clear();
    const images = new Set<Phaser.GameObjects.GameObject>();
    for (const [id, img] of this.world.nodes ?? []) {
      const inst = this.bundle.instances[id];
      if (inst?.kind !== 'resource') continue;
      const r = this.bundle.resources[inst.source];
      if (!r || !seatsOnEarth(r.sprite)) continue;
      const drawing = drawingAt(this.bundle, id) ?? r.sprite;
      const stump = emptyOf(r, drawing);
      if (r.painted && stump && this.oakStage(stump, img.x, img.y, [inst.x, inst.y])) {
        for (const ref of r.growth ?? []) this.oakStage(ref, img.x, img.y, [inst.x, inst.y]);
        images.add(img);
        continue;
      }
      if (!r.painted && this.cuts?.oakFlip(img.x, img.y) !== undefined && this.cuts.skin(drawing, img.x, img.y)) {
        if (stump && !this.oakStage(stump, img.x, img.y)) this.cuts.skin(stump, img.x, img.y);
        for (const ref of r.growth ?? []) this.cuts.skin(ref, img.x, img.y);
        continue;
      }
      if (!this.bark) continue;
      const b = img.getBounds();
      const tree: Tree = { id, img, x: img.x, y: img.y, box: { l: b.left, t: b.top, r: b.right, b: b.bottom }, grown: drawing, ref: drawing, stump };
      images.add(img);
      this.trees.set(id, tree);
      this.treeByImage.set(img, tree);
      for (let col = Math.floor(tree.box.l / SOON); col <= Math.floor(tree.box.r / SOON); col++) {
        let trees = this.treeColumns.get(col);
        if (!trees) this.treeColumns.set(col, (trees = []));
        trees.push(tree);
      }
      if (this.bark.had(drawing, img.x, img.y) !== drawing) this.uncoloured.add(tree);
      if (tree.stump) this.stumps.add(tree);
    }
    // a tree of the painting has no picture while it stands: its stump and its sapling are cut here, so that no fall waits for them
    for (const [id, inst] of Object.entries(this.bundle.instances)) {
      if (inst.kind !== 'resource') continue;
      const r = this.bundle.resources[inst.source];
      const foot = r?.painted ? this.treeFoot(inst.x, inst.y) : undefined;
      if (!r || !foot) continue;
      for (const ref of [emptyOf(r, drawingAt(this.bundle, id) ?? r.sprite), r.growth?.[0]]) if (ref) this.oakStage(ref, ...foot, [inst.x, inst.y]);
    }
    return images;
  }

  /** The view when it looks at a point (world units), as the camera's own bounds hold it. */
  private viewAt(x: number, y: number): Sides {
    const cam = this.world.cameras.main;
    const held = cam.getBounds();
    const w = cam.width / cam.zoom / 2;
    const h = cam.height / cam.zoom / 2;
    const mid = (at: number, half: number, from: number, to: number): number => Math.max(from + half, Math.min(to - half, at));
    const cx = mid(x, w, held.x, held.right);
    const cy = mid(y, h, held.y, held.bottom);
    return { l: cx - w, t: cy - h, r: cx + w, b: cy + h };
  }

  /** The trees of the first views get their copies during the load, one a slice: what the title shows, and where a new game wakes. */
  *firstTrees(at: readonly { x: number; y: number }[]): Generator<void> {
    for (const p of at) {
      const view = this.viewAt(p.x, p.y);
      for (const t of [...this.uncoloured]) {
        if (!meets(t.box, view)) continue;
        this.copyTree(t, 'load');
        yield;
      }
    }
  }

  /** A saved game may wake her elsewhere: the trees there get their copies before the waking light, with what a felled one shows now. */
  wakeTrees(): void {
    const { x, y } = this.world.player;
    for (const _ of this.firstTrees([{ x, y }]));
    this.treeTurned = false;
  }

  private showTree(t: Tree, key: string): void {
    this.uncoloured.delete(t);
    if (!t.img.active || unseatedKey(t.img.texture.key) !== t.ref || key === t.ref) return;
    const { scaleX, scaleY, originX, originY } = t.img;
    t.img.setTexture(key).setOrigin(originX, originY).setScale(scaleX, scaleY);
    this.seatSprite(t.img, t.img.visible && t.img.alpha > 0.02);
  }

  /** Load keeps the existing whole-copy path. */
  private copyTree(t: Tree, why: 'load'): void {
    const bark = this.bark!;
    bark.why = why;
    try {
      const copy = bark.copyOf(t.ref, t.x, t.y);
      if (copy && this.treeCopy?.key === copy.nk) this.advanceTreeCopy(this.treeCopy, true, why);
      this.showTree(t, bark.skin(t.ref, t.x, t.y));
    } finally {
      bark.why = 'other';
    }
  }

  private treePresent(t: Tree): boolean {
    return t.img.active && this.world.nodes?.get(t.id) === t.img && this.trees.get(t.id) === t;
  }

  private dropTreeCopy(): void {
    const job = this.treeCopy;
    this.treeCopy = undefined;
    job?.slice.drop();
  }

  private releaseTreeSources(): void {
    this.bark?.releaseSources((key) => {
      for (const t of this.uncoloured) if (t.ref === key && this.treePresent(t)) return true;
      for (const t of this.stumps) if (t.stump === key && this.treePresent(t)) return true;
      return false;
    });
  }

  /** A spatial lookup on ordinary frames. The whole waiting line is only read on the beat. */
  private *nearTrees(view: Sides, waiting = this.uncoloured): Generator<Tree> {
    if (waiting.size === 0) return;
    const left = Math.floor((view.l - SOON) / SOON);
    const right = Math.floor((view.r + SOON) / SOON);
    for (let col = left; col <= right; col++) {
      for (const t of this.treeColumns.get(col) ?? []) {
        if (col !== Math.max(left, Math.floor(t.box.l / SOON)) || !waiting.has(t)) continue;
        if (this.treePresent(t)) yield t;
        else waiting.delete(t);
      }
    }
  }

  private *readyStumps(waiting: Iterable<Tree>): Generator<Tree> {
    for (const t of waiting) {
      if (!this.treePresent(t)) this.stumps.delete(t);
      else if (this.bark!.had(t.stump!, t.x, t.y) === undefined || this.onStone(t.x, t.y) !== undefined) yield t;
    }
  }

  private treeJob(t: Tree, stump: boolean): TreeCopy | undefined {
    const bark = this.bark!;
    const ref = stump ? t.stump! : t.ref;
    const had = bark.had(ref, t.x, t.y);
    const copy = had === undefined ? bark.copyOf(ref, t.x, t.y) : undefined;
    if (copy) return { t, ref, stump, key: copy.nk, ms: 0, slice: new CopySlice(bark.make(copy, this.copyNormal())) };
    if (!stump) {
      this.showTree(t, had ?? ref);
      return undefined;
    }
    if (this.seatsEnabled) {
      this.stumps.delete(t);
      return undefined;
    }
    const onStone = this.onStone(t.x, t.y);
    if (onStone === undefined) return undefined;
    const key = `stone:${had}`;
    if (onStone && this.canSeat(had!) && !this.seated.has(key)) {
      return this.stoneJob(t, had!, true);
    }
    this.stumps.delete(t);
    return undefined;
  }

  private stoneJob(t: Tree, plain: string, stump: boolean): TreeCopy {
    return { t, ref: plain, stump, key: `stone:${plain}`, ms: 0, slice: new CopySlice(this.stoneCopy(plain, this.copyNormal())) };
  }

  private copyNormal(): (key: string, immediate: boolean) => boolean {
    let since: number | undefined;
    return (key, immediate) => {
      const now = this.world.time.now;
      since ??= now;
      return this.world.treeNormal?.(key, immediate, now - since) ?? true;
    };
  }

  private startTreeCopy(job: TreeCopy): void {
    this.treeCopy = job;
    this.world.queueTreeNormal?.(job.ref);
    this.advanceTreeCopy(job, false, 'beat');
  }

  private advanceTreeCopy(job: TreeCopy, immediate: boolean, why: Why): void {
    const bark = this.bark!;
    const t0 = performance.now();
    const step = job.slice.step(immediate);
    const ms = performance.now() - t0;
    job.ms += ms;
    bark.spent += ms;
    bark.counts.slice(why, job.key, ms);
    if (!step.done) return;
    if (this.treeCopy === job) this.treeCopy = undefined;
    if (step.value === job.key) {
      bark.made++;
      bark.counts.finish(why, job.ms);
    }
    if (job.key.startsWith('stone:')) {
      if (job.stump) this.stumps.delete(job.t);
    } else if (!job.stump) this.showTree(job.t, step.value);
    this.releaseTreeSources();
  }

  /** An urgent lookup can finish a matching in-flight job, even for another tree of the same kind and tone. */
  private needTree(t: Tree, stump: boolean): void {
    for (;;) {
      const job = this.treeJob(t, stump);
      if (!job) break;
      const pending = this.treeCopy;
      this.advanceTreeCopy(pending?.key === job.key ? pending : job, true, 'need');
      if (job.key.startsWith('stone:')) {
        this.stumps.delete(t);
        break;
      }
      if (!stump) {
        this.showTree(t, this.bark!.had(t.ref, t.x, t.y) ?? t.ref);
        break;
      }
    }
  }

  /** A stump is ready before the axe clip runs. Any missing copy is urgent. */
  readyStump(id: string): void {
    const t = this.trees.get(id);
    if (t && t.stump && this.stumps.has(t)) this.needTree(t, true);
  }

  private stepTrees(paused: boolean): void {
    if (this.uncoloured.size === 0 && this.stumps.size === 0 && !this.treeCopy) {
      if (!paused) this.stepSeats();
      return;
    }
    const w = this.world;
    const v = w.cameras.main.worldView;
    const view = { l: v.x, t: v.y, r: v.right, b: v.bottom };
    const at = this.herSpot();
    const now = w.time.now;
    const beat = !paused && now - this.copyAt >= COPY_BEAT_MS;
    const nearest = nextCopy({ standing: this.uncoloured, nearby: this.nearTrees(view), stumps: [], view, x: at.x, y: at.y, beat: false });
    if (nearest?.need) return this.needTree(nearest.of, false);
    if (paused || this.stepSeats()) return;
    if (this.treeCopy) return this.advanceTreeCopy(this.treeCopy, false, 'beat');
    if (beat) this.copyAt = now;
    let job = nearest && this.treeJob(nearest.of, false);
    if (!job && beat) {
      const nearby = nearestTree(this.readyStumps(this.nearTrees(view, this.stumps)), at.x, at.y);
      if (nearby) job = this.treeJob(nearby, true);
      if (!job) {
        const next = nextCopy({ standing: this.uncoloured, nearby: [], stumps: this.readyStumps(this.stumps), view, x: at.x, y: at.y, beat });
        if (next && this.treePresent(next.of)) job = this.treeJob(next.of, next.stump);
        else if (next) {
          this.uncoloured.delete(next.of);
          this.stumps.delete(next.of);
        }
      }
    }
    if (job) this.startTreeCopy(job);
  }

  /** Where she stands, or before a game where a new one wakes her (world units). */
  private herSpot(): { x: number; y: number } {
    if (this.session) return this.world.player;
    const { x, y } = this.bundle.map.spawn;
    return { x: x * T, y: y * T };
  }

  /**
   * The key a node is drawn from (world.ts refreshNodes): `skinOf`, but for a tree to fell nothing is made here. One without its copy keeps the kit's own picture until its turn, off the screen,
   * and the frame in which it falls makes no picture. Timed growth uses existing textures and still retires queued copies from earlier stages.
   */
  nodeSkin(id: string, ref: string, x: number, y: number, cachedOnly = false): string {
    const t = this.trees.get(id);
    if (!t || !this.bark) return cachedOnly ? ref : this.skinOf(ref, x, y);
    const turned = t.ref !== ref;
    if (turned) {
      const dropped = this.treeCopy?.t === t && !(ref === t.stump && this.treeCopy.stump);
      if (dropped) this.dropTreeCopy();
      if (ref === t.stump) {
        this.felledAt = this.world.time.now;
        this.turnedStumps.push(t);
      }
      t.ref = ref;
      this.uncoloured.delete(t);
      if (dropped) this.releaseTreeSources();
      this.treeTurned = true;
    }
    if (ref === t.stump && turned && !cachedOnly) this.readyStump(id);
    const key = this.bark.had(ref, x, y);
    if (key !== undefined) return (this.onStone(x, y) === true && this.seated.get(`stone:${key}`)?.key) || key;
    if (cachedOnly) return ref;
    const v = this.world.cameras.main.worldView;
    if (ref !== t.grown && ref !== t.stump && meets(t.box, { l: v.x, t: v.y, r: v.right, b: v.bottom })) return this.skinOf(ref, x, y);
    this.uncoloured.add(t);
    return ref;
  }

  /** The slow beat: a lift or carry sheet that has arrived gets the ground's stone in it (one a beat), and the kit's oaks and dead trees on stone take their seat once the ground under them can be read (a streamed unit comes late): looked at twice a second. True when it made a picture. */
  private stepSeats(now = false): boolean {
    if (!now && this.world.time.now - this.seatsAt < 500) return false;
    this.seatsAt = this.world.time.now;
    const carried = this.bark?.stepCarried(this.world.player.texture.key) ?? false;
    // one new shade picture a beat, the nearest tree's first, so a land with several drawings in view never bakes them all in one frame; a tree whose picture is there already is seated at once
    let mayBake = !carried;
    const at = this.herSpot();
    this.kitTrees.sort((a, b) => (a.x - at.x) ** 2 + (a.y - at.y) ** 2 - (b.x - at.x) ** 2 - (b.y - at.y) ** 2);
    for (const o of this.kitTrees) {
      if (!o.active || this.spriteHasSeat(o) || !seatsOnStone(familyOf(this.bundle, o.texture.key))) continue;
      if (this.bark && this.bark.had(o.texture.key, o.x, o.y) === undefined) continue; // its colours come first
      const t = this.treeByImage.get(o);
      const plain = o.texture.key;
      if (!now && t && this.canSeat(plain) && this.onStone(o.x, o.y) === true && !plain.startsWith('stone:') && !this.seated.has(`stone:${plain}`)) {
        if (mayBake && !this.treeCopy) {
          this.startTreeCopy(this.stoneJob(t, plain, t.ref === t.stump));
          mayBake = false;
        }
        continue;
      }
      if (this.seatOnStone(o, mayBake)) mayBake = false;
    }
    return carried || !mayBake;
  }

  /** One frame of the kit's trees. The frame in which one is felled carries the fall and the stump's turn: no picture is made in it. */
  private stepKitTrees(): void {
    if (this.world.built === false) return;
    const job = this.treeCopy;
    if (job && (!this.treePresent(job.t) || app.painted !== this)) {
      this.dropTreeCopy();
      this.releaseTreeSources();
    }
    if (this.turnedStumps.length > 0) {
      if (app.painted === this) {
        for (const t of this.turnedStumps) {
          if (t.ref === t.stump && this.treePresent(t)) this.seatOnStone(t.img, false);
        }
      }
      this.turnedStumps.length = 0;
    }
    if (app.painted !== this || this.treeTurned) {
      this.treeTurned = false;
      return;
    }
    const paused = copyPaused(this.world.time.now, this.world.felling?.() !== undefined, this.felledAt);
    this.stepTrees(paused);
  }

  private canSeat(key: string): boolean {
    return !this.hold.has('noseat') && seatsOnStone(familyOf(this.bundle, key));
  }

  private stoneSkin(key: string, x: number, y: number): { key: string; from: number; open: number[] } | undefined {
    if (!this.canSeat(key) || this.onStone(x, y) !== true) return undefined;
    const plain = key.replace(/^stone:/, '');
    const nk = `stone:${plain}`;
    const had = this.seated.get(nk);
    if (had) return had;
    if (this.treeCopy?.key === nk) return undefined;
    const t0 = performance.now();
    new CopySlice(this.stoneCopy(plain)).step(true);
    const made = this.seated.get(nk);
    if (made) this.bark?.count(nk, performance.now() - t0);
    return made;
  }

  /** The root fade uses the same pixels and band as the whole-copy path. */
  private *stoneCopy(plain: string, normal?: (key: string, immediate: boolean) => boolean): Generator<void | 'frame', string, boolean> {
    const nk = `stone:${plain}`;
    if (this.seated.has(nk)) return nk;
    const textures = this.world.textures;
    const frame = textures.get(plain).get('__BASE');
    const img = frame?.source.image as CanvasImageSource | undefined;
    if (!img || frame.cutX !== 0 || frame.cutY !== 0) return plain;
    const w = frame.cutWidth;
    const h = frame.cutHeight;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0);
    const rgba = ctx.getImageData(0, 0, w, h).data;
    yield 'frame';
    const alpha = new Uint8Array(w * h);
    for (let i = 0; i < alpha.length; i++) {
      if (i % (4 * w) === 0) yield;
      alpha[i] = rgba[i * 4 + 3]!;
    }
    const band = rootBand(alpha, w, h);
    if (!band) return plain;
    const { data, faded } = fadeBase(rgba, w, h, band);
    for (const i of faded) alpha[i] = data[i * 4 + 3]!;
    yield 'frame';
    ctx.putImageData(new ImageData(data, w, h), 0, 0);
    yield 'frame';
    if (!textures.addImage(nk, c as unknown as HTMLImageElement)) return plain;
    keepAlpha(c, { w, h, alpha }, true);
    let complete = false;
    try {
      let immediate = yield 'frame';
      while (normal && !normal(nk, immediate)) immediate = yield 'frame';
      const sprites = this.bundle.sprites as Record<string, unknown>;
      if (sprites[plain] && !sprites[nk]) sprites[nk] = sprites[plain];
      this.seated.set(nk, { key: nk, from: band.top, open: faded });
      complete = true;
      return nk;
    } finally {
      if (!complete) textures.remove(nk);
    }
  }

  /** Whether the painting is stone under a trunk's foot (world units), undefined while the ground there has not come; read from the ground plate once a place: the map's own ground chars call painted grass ruin floor. */
  private onStone(x: number, y: number): boolean | undefined {
    const at = `${x},${y}`;
    let is = this.stoneAt.get(at);
    if (is === undefined) {
      const { w, h, px } = this.plate();
      // the root tips lie at y - 3; the window starts there and lies in front of them, where the joint shows (with its middle on the tips, half of it was the ground behind the trunk)
      const share = pavingShare(px, w, h, Math.round((x - this.x0 * T) * ART), Math.round((y - 3 - this.y0 * T) * ART) + SEAT_WINDOW.up);
      if (share === undefined) return undefined;
      is = share >= PAVED;
      this.stoneAt.set(at, is);
    }
    return is;
  }

  /** Seats a kit tree and reports a new faded copy or shade. Without `mayBake` new pictures wait for a later beat. */
  private seatOnStone(o: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, mayBake: boolean): boolean {
    if (!this.blades) return false;
    if (this.spriteHasSeat(o)) { this.rootCast(o); return false; }
    const had = this.seated.has(`stone:${o.texture.key.replace(/^stone:/, '')}`);
    if (!mayBake && this.onStone(o.x, o.y) === true && !had) return false;
    const s = this.stoneSkin(o.texture.key, o.x, o.y);
    if (!s) return this.seatOnEarth(o, mayBake);
    const { scaleX, scaleY, originX, originY } = o;
    o.setTexture(s.key);
    o.setOrigin(originX, originY).setScale(scaleX, scaleY);
    const fresh = this.blades.seat(o, { from: s.from, open: s.open }, mayBake);
    this.rootCast(o);
    return !had || fresh;
  }

  /** A grown oak on grass or earth takes the same shade along its own roots, with its drawing untouched: without it the roots end in the air (owner 24.12). `noearthseat` holds it off for a before. */
  private seatOnEarth(o: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, mayBake: boolean): boolean {
    if (this.hold.has('noseat') || this.hold.has('noearthseat') || !this.blades || !seatsOnEarth(familyOf(this.bundle, o.texture.key))) return false;
    if (this.onStone(o.x, o.y) !== false) return false;
    const key = o.texture.key.replace(/^bark\d+:/, '');
    let from = this.rootTop.get(key);
    if (from === undefined) {
      if (!mayBake) return false;
      const m = this.blades.maskOf(o.frame);
      from = (m && rootBand(m.d, m.w, m.h)?.top) ?? -1;
      this.rootTop.set(key, from);
    }
    if (from < 0) return false;
    const fresh = this.blades.seat(o, { from, open: [] }, mayBake);
    // the shade and the cast change together: a tree that waits for its picture keeps its old shadow
    if (this.blades.seated(o)) this.rootCast(o);
    return fresh;
  }

  /** A seated oak's roots cast from where each of them lies (cast.ts ROOTS), not from the lowest one's row. */
  private rootCast(o: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite): void {
    if (this.hold.has('noearthseat') || !seatsOnEarth(familyOf(this.bundle, o.texture.key))) return;
    const c = this.world.cast?.of(o);
    if (c?.rest === 'standing') c.rest = 'rooted';
  }

  /**
   * The density the cast pass reads a texture at, when the picture knows better than the bundle: the sheet of tall leaning pieces (a bush, a snag with a lean) is drawn at the
   * density of the picture it was cut from, 4, and its shadow was read at 1, four times too wide and thrown off the piece (a bush at the column's left edge cast nothing in
   * its own place). `nocover` keeps the old reading, so the lever returns the old picture whole.
   */
  castDensity(key: string): number | undefined {
    if (key.startsWith('painted:objects@') || key.startsWith('painted:wind-low@') || key.startsWith('painted:lip@') || key === WOODS_KEY) return 4;
    return (key === 'painted:wind' || key.startsWith('painted:wind@')) && !this.hold.has('nocover') ? 4 : undefined;
  }

  /** The shadow's keys for the cast pass: one per row whose sun is up (the table's own rows, no second list); `twohours` keeps the standard's four keys (a measure's lever). */
  private sunKeys(shear: (h: Pick<PaintedHour, 'sq' | 'sl'>) => { right: number; down: number }): { at: string; right: number; down: number }[] {
    const hm = (m: number): string => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    if (this.hold.has('twohours')) {
      const a = this.rows.find((r) => r.minute === NOON)!;
      const b = this.rows.find((r) => r.minute === EVENING)!;
      return [{ at: '05:00', ...shear(a) }, { at: '13:00', ...shear(a) }, { at: '17:30', ...shear(b) }, { at: '22:00', ...shear(b) }];
    }
    return this.rows.filter((r) => r.sunUp).map((r) => ({ at: hm(r.minute), ...shear(r) }));
  }

  /** The shadow the cast pass draws at a minute, as the table's keys give it (a measure's read: bar B's direction): up, the shear and its direction in degrees. */
  shadowAt(minute: number): { up: boolean; sx: number; sy: number; deg: number } {
    const d = this.castSun(minute);
    return { up: d.up, sx: d.sx, sy: d.sy, deg: (Math.atan2(d.sy, d.sx) * 180) / Math.PI };
  }

  /** How much of the day's look (day-light.ts) this land takes at a minute: the river world's own, from its row's sun height. `hold=noday` keeps the rows as they are, for a measure's before. */
  private dayAt(minute: number): number {
    if (worldOf(this.scene) !== DAY_LIGHT.world || this.hold.has('noday')) return 0;
    return dayWeight(litAt(this.rows, minute, this.hold.has('twohours')).elev);
  }

  /** The land's light at a minute before a storm's dark: the row, the day's look over it, and the afternoon's share (day-light.ts), which a storm of `gloom` gives back. */
  private skyLit(minute: number, gloom: number): Lit {
    const l = dayLit(litAt(this.rows, minute, this.hold.has('twohours')), sunAt(sunTableOf(this.bundle.params.light?.sun as never), minute), this.dayAt(minute));
    return worldOf(this.scene) === DAY_LIGHT.world ? afternoonLit(l, minute, gloom) : l;
  }

  /** The sun everything casts from at a minute: the table's, longer by day. */
  private castSun(minute: number): Sun {
    const table = this.bundle.params.light?.sun;
    // every low piece and every moving caster asks for it: the table is read and sorted once a minute, and again when a lever or the land's rows change
    return this.sunKept.get([minute, table, this.rows, this.hold.has('noday'), this.hold.has('twohours')], () => daySun(sunAt(sunTableOf(table as never), minute), this.dayAt(minute)));
  }

  /**
   * What stands in this land and which way its silhouette faces (standing.ts), taken from every object's opaque pixels (on first use for a land laid whole; for a streamed land again after each unit's alpha, in slices), with the world position of the land's corner
   * (a land pixel is an art pixel: the world position of pixel (gx, gy) is corner + (gx, gy) / ART). undefined where the sheet's alpha could not be read.
   */
  standing(): { data: Standing; ox: number; oy: number } | undefined {
    // a land laid whole makes it at the first call; a streamed land's is made in slices (stepStanding) and the last whole one serves meanwhile
    if (!this.standingField && !this.stream && this.hasAlpha()) {
      this.standingFull = true;
      for (const _ of this.standingSlices()) void _;
    }
    return this.standingField;
  }

  /**
   * The standing field made again, in slices (it was one 160 ms frame at each unit's arrival: the mask of every object's opaque pixels over the whole land, then standingOf's blurs). The field
   * of the units loaded before serves until the new one lands whole; a unit that arrives meanwhile starts another pass when this one is done.
   */
  private stepStanding(): boolean {
    if (!this.standingJob) {
      if (!this.standingStale || (this.tiles && !this.settled()) || !this.hasAlpha()) return false;
      this.standingStale = false;
      this.standingJob = this.standingSlices();
    }
    const t0 = performance.now();
    do {
      if (this.standingJob.next().done) {
        this.standingJob = undefined;
        return true;
      }
    } while (performance.now() - t0 < (this.walking() ? 1.5 : 10));
    return true;
  }

  /**
   * Opaque pixels of `objects` stamped into the standing mask, a yield about every 8,000 pixels of an object's box; with `track` the box of the pixels that changed is added to the dirty rectangle
   * (an object's pixels and its dirty box change together, with no yield between, so a pass that starts in a yield sees both).
   */
  private *stampStanding(objects: Iterable<PaintedObject>, track: boolean): Generator<void, void, void> {
    const { width, height } = this.scene;
    const mask = this.standingMask!;
    let n = 0;
    for (const o of objects) {
      // a streamed land's pieces carry their alpha from their unit's arrival: one that has none yet is skipped whole (the lookup was per pixel, over every piece of every unit)
      const a = this.tiles ? this.pieceAlpha.get(o.i) : undefined;
      if ((this.tiles && !a) || this.isCleared(o.i)) continue;
      const tree = this.treeByPiece.get(o.i);
      const original = tree && this.alteredTrees.has(tree) ? this.shapeOfPiece(o) : undefined;
      const scaled = original && this.standingShape(o, original);
      const box = scaled ?? o;
      let x0 = width;
      let y0 = height;
      let x1 = -1;
      let y1 = -1;
      for (let r = 0; r < box.h; r++) {
        const gy = box.y0 + r;
        if (gy < 0 || gy >= height) continue;
        for (let c = 0; c < box.w; c++) {
          const gx = box.x0 + c;
          if (gx < 0 || gx >= width) continue;
          if ((scaled ? scaled.alpha[r * box.w + c]! : a ? a[r * box.w + c]! : this.alphaAt(o, r, c)) < 128) continue;
          const i = gy * width + gx;
          if (mask[i]) continue;
          mask[i] = 1;
          if (gx < x0) x0 = gx;
          if (gx >= x1) x1 = gx + 1;
          if (gy < y0) y0 = gy;
          if (gy >= y1) y1 = gy + 1;
        }
      }
      if (track && x1 > 0) this.standingDirty.push({ x0, y0, x1, y1 });
      n += box.w * box.h;
      if (n >= 8_000) {
        n = 0;
        yield;
      }
    }
  }

  private *standingSlices(): Generator<void, void, void> {
    const { width, height } = this.scene;
    const px = width * height;
    let prev = this.standingField?.data;
    let rects: Rect[];
    if (this.standingFull) {
      // the pieces left, all of them again: a land laid whole at its first pass, or after a unit's went (the field is made over the whole land)
      this.standingMask ??= new Uint8Array(px);
      this.standingMask.fill(0);
      this.standingFull = false;
      this.standingDirty = [];
      this.fallBoxes = [];
      yield* this.stampStanding(this.scene.objects, true);
      rects = this.standingField ? [{ x0: 0, y0: 0, x1: width, y1: height }] : this.standingDirty;
      this.standingDirty = [];
      prev = undefined;
    } else {
      // the trees that fell or grew again: each one's box made aside and written in one step with its rectangle, what went as well as what came
      for (let o = this.fallBoxes.shift(); o; o = this.fallBoxes.shift()) {
        if (this.standingMask) {
          const r = restampBox(this.standingMask, width, height, o, this.shapesOn(o));
          if (r) this.standingDirty.push(r);
        }
        yield;
      }
      rects = this.standingDirty;
      this.standingDirty = [];
    }
    if (!rects.length || !this.standingMask) {
      // no piece came or went: only the water may have been read since. It has no facing, so it is written into the field that serves, which is then a new one to whoever keeps a copy
      const had = this.standingField;
      if (!had || !this.waterReach || this.standingWater === this.waterReach) return;
      // in one step: the field is being read, and a box filled between two slices would hold half a river
      this.standingWater = this.waterReach;
      for (const _ of markWater(this.waterReach, had.data.mask, WATER)) void _;
      this.standingField = { ...had, data: { ...had.data, water: true } };
      return;
    }
    this.standingTurn ^= 1;
    const set = (this.standingSets[this.standingTurn] ??= { mask: new Uint8Array(px), nx: new Int8Array(px), ny: new Int8Array(px) });
    set.mask.set(this.standingMask);
    // a set taken before holds its field of two passes ago: the planes outside the patches are the served field's (a copy), or empty for the first (a fresh set) and for a whole-land patch
    const clusters = clusterRects(rects, width, height);
    const grown = 2 * standingReach() + 4;
    const most = Math.max(...clusters.map((r) => Math.min(width, r.x1 - r.x0 + 2 * grown) * Math.min(height, r.y1 - r.y0 + 2 * grown)));
    let sc = this.standingScratch;
    if (!sc || sc.f.length < most) sc = this.standingScratch = { f: new Float32Array(most), tmp: new Float32Array(most), nx: new Int8Array(most), ny: new Int8Array(most), cmask: new Uint8Array(most) };
    yield;
    const since = prev ? { nx: prev.nx, ny: prev.ny } : undefined;
    for (let k = 0; k < clusters.length; k++) {
      yield* standingRegionSteps(set.mask, width, height, clusters[k]!, k === 0 ? since : undefined, set, undefined, 8, sc);
    }
    // a window's glass takes no lamp's light (2 in the mask, painted-pool.ts fill): a lit pane is its own light, and a dark one stays as painted
    for (const [x0, y0, x1, y1] of this.glassRects()) {
      for (let y = Math.max(0, y0); y < Math.min(height, y1); y++) for (let x = Math.max(0, x0); x < Math.min(width, x1); x++) if (set.mask[y * width + x]) set.mask[y * width + x] = 2;
    }
    // still water where nothing stands, after the facing is made (it is no piece, so nothing faces it). The copy starts from the pieces alone, so a piece that went gives its water back
    const water = this.waterReach;
    if (water) yield* markWater(water, set.mask, WATER);
    this.standingWater = water;
    this.standingField = { data: { w: width, h: height, mask: set.mask, nx: set.nx, ny: set.ny, water: water !== undefined }, ox: this.origin[0], oy: this.origin[1] };
    if (sc.f.length > 2_000_000) this.standingScratch = undefined;
  }

  /** The lamps painted into this land's ground (its emitters, derived by lampHeads), in world px: the night pool and the light layer read this one list. */
  lamps(): Lamp[] {
    return paintedLamps(this.lampHeads(), this.origin[0], this.origin[1]);
  }

  torchHoopOrigin(): readonly [number, number] | undefined {
    return this.scene.id === 'valley-v1' && drawn(true, this.hold, 'walls') ? this.origin : undefined;
  }

  /** The painted houses' chimney tops in world px, each with its house's ground row and the house (its emitters' 'chimney' rows; a land with none has none). */
  private chimneys(): { x: number; y: number; ground: number; house: string }[] {
    const [ox, oy] = this.origin;
    return chimneyTops(this.emitters, this.pictureIds, this.scene.objects).map(([x, y, foot, house]) => ({ x: ox + x / ART, y: oy + y / ART, ground: oy + foot / ART, house }));
  }

  /** The light on a flat patch of ground at the clock's minute, per channel (set by applyLight). */
  private flatLight: [number, number, number] = [1, 1, 1];
  private noonWater: Lit | undefined;
  groundLight(): readonly [number, number, number] {
    return this.flatLight;
  }
  /** The light on a flat patch of ground at noon (12:00, the table's row as applyLight reads it): no night pool lights the ground past it (light.ts poolGain, the owner's bar of 20.12). */
  noonLight(): readonly [number, number, number] {
    return this.flatAt(this.noonKept, NOON_MINUTE);
  }
  /** The most a street lamp or a lit window lights the ground to at `minute`: noon, and in a storm by day never under the same hour's own dry light (storm-light.ts stormTop), which comes back from the clear afternoon's share as the storm darkens, a twentieth at a time. */
  lampTop(minute = this.minuteNow()): readonly [number, number, number] {
    const noon = this.noonLight();
    if (this.stormNext <= 0 && this.storm <= 0) return noon;
    const m = Math.floor(minute);
    const gloom = Math.ceil(Math.min(1, Math.max(this.storm, this.stormNext)) * 20) / 20;
    return this.stormTopKept.get([this.rows, m, gloom, this.hold.has('twohours'), this.bundle.params.light?.sun], () => stormTop(noon, groundLightOf(this.skyLit(m, gloom)).flat));
  }
  /** The light on a flat patch of ground at the minute the lamps come on, as groundLight will give it then: what their boxes are filled from ahead (PaintedPool.prepare). */
  lampsOnLight(): readonly [number, number, number] {
    return this.flatAt(this.lampsOnKept, GATES.lamp.on);
  }
  /** The light on a flat patch of ground at `minute` in a storm dark enough for the first lamp (gloomShare), as groundLight will give it then: what the storm's lamps are made ahead from. */
  stormOnLight(minute: number): readonly [number, number, number] {
    const m = Math.floor(minute);
    return this.stormOnKept.get([this.rows, m, this.hold.has('twohours'), this.bundle.params.light?.sun], () => groundLightOf(stormLit(this.skyLit(m, 0.5), 0.5)).flat);
  }
  private flatAt(kept: Kept<readonly [number, number, number]>, minute: number): readonly [number, number, number] {
    const twohours = this.hold.has('twohours');
    return kept.get([this.rows, twohours, this.dayAt(minute), this.bundle.params.light?.sun], () => groundLightOf(this.skyLit(minute, 0)).flat);
  }
  /** The most light the renderer gives a body lit by its normal map at the minute: the ambient and the whole sun (set by applyLight). */
  private bodyTop: [number, number, number] = [1, 1, 1];
  bodyLight(): readonly [number, number, number] {
    return this.bodyTop;
  }
  /** The tint of a shadow cast against a lamp that adds `add` (per channel) to the flat ground: what the ground keeps with that light taken away, so a shadow in a pool is the unlit ground. */
  shadowTintOf(add: readonly number[]): number {
    const b = this.flatLight;
    return packRgb([0, 1, 2].map((c) => b[c]! / (b[c]! + add[c]!)));
  }

  /**
   * The camera zoom. The camera's own pick (`zoom=auto`, the players' camera, or the fixed 3 screen pixels per art pixel, PAINTED_SCREEN_PX_PER_ART_PX, owner 11.11) is drawn
   * by the frame rule (view.ts frameRule, the owner's pick of 06.12): at the next whole 4 device pixels per art pixel, reduced onto the canvas where that is more than it has.
   * A zoom a query sets by hand (`zoom=N`, `figzoom=N`, for the measures) is drawn as asked, straight onto the canvas. `deviceRatio` is the canvas's device pixels per CSS pixel.
   */
  zoom(screen?: { cssHeight: number; deviceRatio: number }): number {
    if (this.zoomValue > 0) return this.zoomValue;
    const p = screen ? this.artPx(screen.cssHeight, screen.deviceRatio) : 0;
    // the rule the canvas was sized by (view.ts bindDeviceCanvas); a renderer that cannot reduce left it at none, and the camera's own pick is drawn as it was
    if (p > 0) return ART * (frameNow().draw || p);
    return paintedCameraZoom(ART, this.figZoom);
  }

  /** The device pixels the camera's own pick gives one art pixel on a screen (the phone camera's or the fixed 3), or 0 where a query sets the zoom by hand. */
  artPx(cssHeight: number, deviceRatio: number): number {
    if (this.zoomValue > 0 || this.figZoom > 0) return 0;
    return this.zoomAuto ? phoneCameraZoom(ART, cssHeight, deviceRatio) / ART : PAINTED_SCREEN_PX_PER_ART_PX;
  }

  /** `reduce=0`: the camera's own p drawn straight onto the canvas, never by D (game.ts sends the frame straight from the start, as the load fallback would; a measure of the frame as it was before the rule, and the 1080 card's S and F). */
  directFrame = false;

  /** The camera's zoom for this run: a measure asks for the game's own zoom 3 with `?zoom=3`; 0 (the default) leaves the standard's (`figzoom=N` or 3 screen px per art px). */
  private zoomValue = 0;
  setZoomValue(z: number): void {
    if (z > 0) this.zoomValue = z;
  }
  /** The phone camera (`zoom=auto`, the preview's own query): whole screen pixels per art pixel that follow the screen's height (contact.ts phoneCameraZoom). Off in the engine's default; `zoom=N` and `figzoom=N` still win. */
  zoomAuto = false;

  /**
   * The day's sky, from the air the world scene read: `light` is the share of direct sun. Under rain or fog it is the overcast floor (faint, soft shadows, no drifting patches, one even light); a clear sky has the whole sun and the
   * patches of the days that have clouds. The moving sky shares the existing minute update for shadow and light maps. Held skies apply immediately.
   */
  setSky(light: number, clouds: boolean, storm = 0, air?: Pick<Air, 'patches' | 'moonLift'>): void {
    const moving = air !== undefined;
    const heldChanged = this.movingSky && !moving;
    this.movingSky = moving;
    const patches = this.hold.has('nosun') ? 1 : air?.patches ?? Number(!isOvercast(light) && clouds);
    this.cloudShade?.setOn(patches > 0, patches);
    this.skyShare = light;
    this.moonLift = air?.moonLift ?? 0;
    // the storm's dark waits for the clock's next minute (applyLight): a storm comes slower than that, so it lays the light no more often than any day
    this.stormNext = storm;
    this.stormLamps = gloomShare(storm);
    if (moving || (!heldChanged && light === this.sunShare && clouds === this.clouds)) return;
    this.sunShare = light;
    this.clouds = clouds;
    this.sunWeather = this.hold.has('nosun') ? 1 : light;
    if (this.lit) this.applyLight(true);
  }

  /** The shine's step: the hour's sun and the strength of it where each piece stands (the weather's share, less the cloud over it). */
  private stepShine(): void {
    const l = this.lit;
    const cam = this.world.cameras.main;
    // Phaser's scroll is in world pixels before zoom, with the zoom pivot at the viewport centre.
    const cameraX = cam.scrollX + cam.width / 2;
    const cameraY = cam.scrollY + cam.height / 2;
    if (this.still) {
      this.still.dash = l && !this.hold.has('noshine') && !this.hold.has('nosweep') ? faceGain(l.elev, l.sun) * this.sunWeather : 0;
      this.still.setView(cameraX, cameraY);
    }
    this.stepWindows();
    this.doors?.step(this.world.time.now);
    if (!l || this.hold.has('noshine')) return;
    // the pieces are sprites once the land is built (a streamed land builds them in buildStream): the shine takes them on the first step after
    if (!this.shine && this.sprites.length > 0 && this.sprites.length === this.scene.objects.length) {
      this.shine = new PaintedShine(this.world, this.scene.objects, this.sprites, this.origin, this.shineData(), (img) => this.offview?.addDraw(img));
      this.flecks = new PaintedFlecks(this.world, this.scene.objects, this.sprites);
      this.shine.depthOver = (i, ...box) => this.stand?.over(i, ...box);
    }
    if (!this.shine) return;
    // once a frame, and from the camera's own place: a following camera aims it at render (below), so only a camera that holds still aims it here
    if (!this.followed) this.aimShine();
    this.followed = false;
    const nosun = this.hold.has('nosun');
    const strength = (x: number, y: number): number => (nosun ? 1 : this.sunWeather * (1 - this.lift.at(x, y)));
    this.flecks?.step(!this.hold.has('nosweep') && !this.hold.has('wind'), l.elev, l.sun, strength, this.windTime, this.wind);
  }

  /**
   * The houses' windows: made once the pieces are sprites, then each pane at its house's share of the night. The houses' minutes are the land's own (its id is their seed), the
   * same for every player; the world's seed is the server's alone.
   */
  private stepWindows(): void {
    if (!this.windows && this.sprites.length > 0 && this.sprites.length === this.scene.objects.length) {
      const list = paintedWindows(this.openings?.openings, (i) => pieceOf(this.pictureIds, i), this.scene.objects, this.origin);
      const town = this.bundle.map.plan?.regions?.find((r) => r.id === 'core/town-shelf');
      this.windows = new PaintedWindows(this.world, list, this.sprites, this.houseSeed(), this.houseDawn(), (img) => this.offview?.addDraw(img),
        this.bundle.params.day_length_ms / 1440, new URLSearchParams(window.location.search).get('shade') ?? undefined,
        ({ lamp }) => town?.cells.some(([x, y, w, h]) => lamp.x >= x * T && lamp.x < (x + w) * T && lamp.y >= y * T && lamp.y < (y + h) * T) ?? false);
      this.windows.addHeads(this.scene.objects.flatMap((o, i) => (this.litGlass(i) ?? []).map((e) => ({ obj: i, w: o.w, h: o.h, box: e.box, at: e.at }))), this.sprites);
      this.windows.depthOver = (i, ...box) => this.stand?.over(i, ...box);
    }
    if (!this.doors && this.sprites.length > 0 && this.sprites.length === this.scene.objects.length) {
      const rooms = this.world.roomDoorTiles?.() ?? [];
      const pieceAt = (i: number) => pieceOf(this.pictureIds, i);
      const list = closedDoors(this.openings?.openings, pieceAt, this.scene.objects, this.origin, rooms);
      const drawnOpen: { obj: number; box: readonly [number, number, number, number] }[] = [];
      for (const [obj, o] of this.scene.objects.entries()) {
        const id = pieceAt(o.i);
        for (const e of (id && this.openings?.openings[id]) || []) if (e.kind === 'door' && e.state === 'open') drawnOpen.push({ obj, box: e.box });
      }
      this.doors = new PaintedDoors(this.world, list, this.sprites, drawnOpen, (obj) => {
        const o = this.scene.objects[obj];
        const m = o && this.pieceMaps(obj, { left: 1 });
        return m && o ? { data: m.normal, w: o.w } : undefined;
      });
      this.doors.depthOver = (i, ...box) => this.stand?.over(i, ...box);
      this.doors.lit = (house) => this.roomHouseShare(house, this.minuteNow());
      for (const door of list) if (door.room) this.windows?.awake.set(door.house, false);
      this.world.lightHomes?.();
    }
    const shadeTick = RICH.light && RICH.motion && document.documentElement.dataset.motion !== 'reduced' ? this.session?.tick : undefined;
    this.windows?.step(this.minuteNow(), !this.hold.has('nowindows'), this.stormLamps, this.stormNext, shadeTick);
  }

  /** The windows of the house whose room door stands on `door` follow the one who lives there (home-hours.ts homeLamp); undefined gives them back their house's own minutes. A change is a fade, one step a call, unless it is `atOnce`. */
  lightHome(door: readonly [number, number], share: number | undefined, atOnce: boolean): void {
    const house = this.doors?.houseOf(door);
    if (house !== undefined) this.windows?.follow(house, share, this.minuteNow(), atOnce);
  }

  /** Every window's glass of the land's pieces, [x0, y0, x1, y1] in scene px (a scene px is an art px of the standing mask). */
  private glassRects(): [number, number, number, number][] {
    return paintedWindows(this.openings?.openings, (i) => pieceOf(this.pictureIds, i), this.scene.objects, this.origin).map((w) => {
      const o = this.scene.objects[w.obj]!;
      return [o.x0 + w.box[0], o.y0 + w.box[1], o.x0 + w.box[2], o.y0 + w.box[3]];
    });
  }

  /** The minute the land's last windows are out by: its light table's first daylit row (painted-table.ts dawnOf), or light.ts's fallback for a table with none. */
  houseDawn(): number {
    return dawnOf(this.rows) ?? HOUSE_NIGHT.dawn;
  }

  /** The seed of this land's houses' minutes (light.ts houseLit): its id's hash. */
  houseSeed(): number {
    return houseHash(this.scene.id, 0);
  }

  /** The lit windows' pools and lights, world px, each with its house (light.ts houseWindowLights); none until the pieces are sprites. */
  windowLamps(): ReturnType<PaintedWindows['lamps']> {
    return this.hold.has('nowindows') ? [] : (this.windows?.lamps() ?? []);
  }

  roomPoints(house: string, panes: readonly Pane[], lamps: readonly Lamp[]): PanePoint[] {
    const openings = this.openings?.openings[house];
    const opening = openings?.find((p) => p.kind === 'window') ?? openings?.find((p) => p.kind === 'door');
    const piece = this.scene.objects.find((o) => pieceOf(this.pictureIds, o.i) === house);
    if (!opening || !piece) return [];
    const at = { x: this.origin[0] + (piece.x0 + (opening.box[0] + opening.box[2]) / 2) / 4, y: this.origin[1] + piece.fy / 4 };
    const windows = this.windowLamps().map((p) => ({ ...p, y: p.y - POOL_AHEAD }));
    return panePoints(at, opening.face, house, windows, lamps, panes);
  }

  roomHouseShare(house: string, minute: number): number {
    return this.windows?.shareOf(house, minute, !this.hold.has('nowindows'), this.stormLamps) ?? 0;
  }

  /** the camera followed the figure at the last render, so the shine is aimed there */
  private followed = false;

  /** The pieces' glints and sheen, from the column the view's middle stands in now. A following camera takes the figure only at render, so this runs there too: read from the step alone, the sheen was drawn a frame behind the view. */
  private aimShine(): void {
    const l = this.lit;
    if (!l || !this.shine || this.hold.has('noshine')) return;
    const cam = this.world.cameras.main;
    const view = this.hold.has('nosweep') ? undefined : { x: cam.scrollX + cam.width / 2, seconds: this.waterTime, lampPool: poolAt(this.minuteNow(), 'lamp', this.stormLamps) };
    const nosun = this.hold.has('nosun');
    const strength = (x: number, y: number): number => (nosun ? 1 : this.sunWeather * (1 - this.lift.at(x, y)));
    this.shine.step(true, l.elev, l.sun, l.sl, strength, view);
  }

  /** The sun, from the clock: the renderer's far light over the relief, the shadow's colour, and each piece's share of other pieces' shade. */
  private applyLight(force = false): void {
    const minute = Math.floor(this.minuteNow());
    // the day's evening may be chosen, or a new sky may change it, within a minute: the mist takes its tones from that evening's grade
    const graded = this.world.gradedRows;
    if (!force && minute === this.litMinute && (this.movingSky || graded === this.litGraded)) {
      // the minutes round this one, one a frame after a jump of the clock or a new piece; the tints are laid again once all are in
      if (this.lit && this.shadeShare?.next()) this.shadeObjects(this.lit);
      return;
    }
    this.litMinute = minute;
    this.litGraded = graded;
    if (this.movingSky) {
      this.sunShare = this.skyShare;
      this.sunWeather = this.hold.has('nosun') ? 1 : this.sunShare;
    }
    const table = sunTableOf(this.bundle.params.light?.sun as never);
    this.storm = this.stormNext;
    const l = stormLit(this.skyLit(minute, this.storm), this.storm);
    if (this.moonLift > 0) l.amb = l.amb.map((channel) => channel * (1 + this.moonLift)) as typeof l.amb;
    this.lit = l;
    const w = this.world;
    // the standard's shaded side keeps more light than a plain lamp leaves it (a fir at 17:30: right half 47 against 45 here): the evening
    // moves a share of the sun into the ambient, in the sun's own colour, so the lit half stays, the shaded half rises and the warmth holds;
    // the share is the table's `fill` (0 at 13:00), the lamp's loss its `shift`
    const top = Math.max(...l.sun);
    const { ambient, flat } = groundLightOf(l);
    w.lights.ambientColor.set(ambient[0], ambient[1], ambient[2]);
    // the light on a flat patch of ground now (the ambient and the sun's flat share): what the lantern's pool lifts the night's picture from (light.ts PAINTED_POOL)
    this.flatLight = flat;
    // the most the renderer's own light gives a lit body: the ambient and the whole sun, on a pixel whose map faces it (the night pool's knee holds a body under white from it)
    this.bodyTop = [0, 1, 2].map((c) => ambient[c]! + l.sun[c]! * (1 - l.shift)) as [number, number, number];
    const sun = this.sun as Phaser.GameObjects.Light;
    sun.color.set(l.sun[0] / top, l.sun[1] / top, l.sun[2] / top);
    sun.setIntensity(top * (1 - l.shift));
    const far = 1e5;
    const cx = (this.x0 * T + this.scene.width / ART / 2);
    const cy = (this.y0 * T + this.scene.height / ART / 2);
    sun.setPosition(cx + l.L3[0] * far, cy + l.L3[1] * far);
    sun.z = l.L3[2] * far;
    // the shadow's depth is the hour's own (the rows) times the weather's share of the sun; the clouds cut their share out of the shadows' alpha (cast-layer.ts), and the edge softens as the sun goes
    const al = l.al * this.sunWeather;
    const tint = packRgb(shadeTint(l, 1 - al));
    // the cast's own tint is its depth at the contact, FALLOFF.deep times the hour's (L15): its bands lay a share of it, lighter as the shadow runs from the contact
    // (`hold=flatcast`, or the cast's `flat` lever, keeps the one flat shadow of 20.10 for a measure's before)
    const deep = w.cast?.flat ? 1 : FALLOFF.deep;
    const castTint = packRgb(shadeTint(l, 1 - Math.min(0.92, al * deep)));
    if (w.cast) w.cast.multiply = { tint: castTint, blur: this.hold.has('nosun') ? 1.8 : edgeBlur(this.sunShare), lift: this.hold.has('nosun') ? undefined : this.lift, day: (m) => this.dayAt(m) };
    const shade = this.wallShade;
    const [dx, dy] = wallOffset(l.wall, table, minute);
    if (shade) {
      shade.setPosition(this.x0 * T + dx / ART, this.y0 * T + dy / ART).setTint(tint).setVisible(!this.hold.has('shadow'));
    }
    const moved = dx !== this.shadeLook?.dx || dy !== this.shadeLook?.dy;
    this.shadeLook = { dx, dy, tint };
    this.blades?.light(tint, !this.hold.has('shadow'));
    // the crowns' shade follows the sun's table (L12) from the land's 13:00 one, the sun the plain ellipse was drawn for; with the sun down it keeps that figure (it is not drawn then: the tint is the night's).
    // Not the day's longer sun (castSun): it tilted the oval at noon, and its low end then pointed against the cast shadows (08.12)
    const crownSun = sunAt(table, minute);
    const crownRef = sunAt(table, NOON);
    this.woods?.light(tint, !this.hold.has('shadow'), crownSun.up ? crownSun : crownRef, crownRef);
    for (const ims of this.shadeImgs.values()) for (const im of ims) this.lightShade(im);
    // the water takes its hour from the world's table through the ground's own light: its noon look (the 13:00 row) times the flat ground's light now over the flat ground's light at 13:00, per
    // channel, so the water keeps its world's hue and follows the day exactly as the ground beside it (bar W1); at 13:00 the factor is 1 and the old look is untouched (bar W2)
    const noon = this.noonWater ?? (this.noonWater = litAt(this.rows, NOON, this.hold.has('twohours')));
    const look = waterLook(l, noon);
    this.tintOfWater = look.tint;
    this.fadeOfWater = 0.5 * al;
    this.still?.setHour(l, this.hold.has('shadow') ? 0 : this.fadeOfWater);
    // the water's glitter is the sun's too: its low-sun curve times the weather's share of the sun (a cloud's local shade is the cast shadows' and the glass's, the shader takes the weather only)
    this.specOfWater = l.spec * this.sunWeather;
    this.sparkleOfWater = sparkleOf(l) * this.sunWeather;
    this.warmOfWater = warmthOf(l);
    this.sunDir = [l.L3[0], l.L3[1]];
    const tones = mistTonesAt(this.rows, minute, this.hold.has('twohours'), graded);
    this.mist?.light(stormMist(worldOf(this.scene) === DAY_LIGHT.world ? afternoonMist(tones, minute, this.storm) : tones, this.storm), mistDayAt(this.rows, minute, this.hold.has('twohours')));
    this.mist?.readLevers();
    this.sunOfWater = [l.sun[0], l.sun[1], l.sun[2]];
    this.reflTint = look.refl;
    // The water copies alpha and wall positions. A tint alone leaves those pixels in place.
    if (!this.movingSky || moved) {
      this.shadeAt = -1;
      this.waterShadeAt = -1;
    }
    this.lightCover(minute, packRgb(shadeTint(l, 1 - al).map((c) => c ** this.coverDepthOf(l))));
    this.shadeObjects(l);
  }

  /** The depth of the cover's shade now: the table's number for the hour (it gives back the painting at the painted hour, where the rule of the sun's height left the gaps between the trunks about 6 luma darker than the painting), the rule's when the hour names none; `oldcover` keeps the rule everywhere. */
  private coverDepthOf(l: Lit): number {
    return l.cover === undefined || this.hold.has('oldcover') ? coverDeep(l.elev) : l.cover;
  }

  /** How much of another piece's shadow lies on each piece's foot (painted-foot-shade.ts ShadeShare), as a tint that takes that share of the sun away. */
  private shadeObjects(l: Lit): void {
    const objs = this.scene.objects;
    if (!this.hasAlpha()) return;
    // the painting's whole wood neither shades another piece's foot nor is shaded by one (see afterCasters)
    const mass = (this.shadeMass ??= objs.map((o) => this.massOf(o)));
    let shaded: Float32Array | undefined;
    if (!this.hold.has('shadow')) {
      if (!this.shadeShare) {
        const foot = new FootShade(objs, FOOT_POINTS.points);
        const solid = (j: number, r: number, c: number): boolean => {
          const grown = this.footGrowth?.get(j);
          if (grown === null) return false;
          return (grown ? grown.alpha[r * grown.w + c]! : this.alphaAt(objs[j]!, r, c)) >= 128;
        };
        this.shadeShare = new ShadeShare(foot, objs.length, (m) => foot.at(litAt(this.rows, m, this.hold.has('twohours')), mass, solid, this.footGrowth));
      }
      if (this.alteredTrees.size && !this.footGrowth) {
        this.footGrowth = new Map();
        for (const [tree, { cover }] of this.alteredTrees) {
          for (const o of tree.parts) {
            const j = objs.indexOf(o);
            if (j < 0) continue;
            if (cover === 0) this.footGrowth.set(j, null);
            else {
              const shape = this.shapeOfPiece(o);
              if (!shape) continue;
              const [fx, fy] = treePoint(o.fx, o.fy + 1, tree.trunk.fx, tree.trunk.fy + 1, cover);
              this.footGrowth.set(j, { ...growthShape(shape, tree, cover), fx, fy: fy - 1 });
            }
          }
        }
      }
      this.shadeShare.set(((this.litMinute % 1440) + 1440) % 1440, this.piecesVersion);
      shaded = this.shadeShare.shown;
    }
    objs.forEach((o, i) => {
      const s = shaded?.[i] ?? 0;
      let v = 1 - s * l.al * this.sunWeather * 0.85;
      // low growth and low pieces stand in the floor's light: where the cover shades the floor they take the same share the floor does
      if (!mass[i] && (GROUND_COVER.has(o.kind) || o.h < 48)) {
        const c = this.coverShadeOf(o.fx, o.fy);
        if (c > 0) v = v * (1 - c) + Math.min(v, Math.max(0, 1 - l.al * this.sunWeather * this.coverDepthOf(l))) * c;
      }
      const spr = this.sprites[i];
      if (spr) {
        const own = (LEAFY.has(o.kind) ? leafShadeTint : shadeTint)(l, v);
        const stone = this.wetStones?.get(i);
        if (stone) stone.dry = own;
        const wet = stone && wetPiece(stone.dark);
        const rgb = packRgb(wet ? own.map((c, k) => c * wet[k]!) : own);
        spr.setTint(rgb);
        // a bush drawn as a mesh takes the same tint, whenever the sprite's is set (the hour, a caster that moved)
        this.meshes.get(spr)?.setTint(rgb);
      }
    });
  }

  bind(session: unknown): void {
    const s = session as SessionShape;
    this.session = s;
    this.woods?.crownsStand();
    // the figure's size and silhouette are the race's: read again for the session's race
    this.figK = 0;
    this.bodyFor.sheet = '';
    if (!this.link && !this.baseMode) {
      const start = this.firstFree();
      const at: [number, number] = [this.x0 + start[0], this.y0 + start[1]];
      s.pos = [at[0], at[1]];
      s.state.player.at = [at[0], at[1]];
    }
    if (this.deviceClock) {
      const now = new Date();
      this.setMinuteFirstDay(now.getHours() * 60 + now.getMinutes());
    }
    this.steps.player.length = 0;
    const report = s.report.bind(s);
    s.report = (where, again, gait) => {
      this.steps.player.push(this.local(where[0], where[1]));
      report(where, again, gait);
    };
  }

  afterAdvance(tick: number): void {
    if (this.hold.has('clock') && this.session) {
      if (this.frozenTick === undefined) this.frozenTick = tick;
      this.session.tick = this.frozenTick;
    } else {
      this.frozenTick = undefined;
    }
  }

  /**
   * The per-frame budget over a landing unit's work (private #44, the preview walk's stutter). Design:
   *  1. A streamed unit's ground and walls show the frame their texture lands (stepStream's one upload a tick); everything else a unit brings is added after, in a fixed order.
   *  2. Each frame starts a clock; the stream goes first, then the items below, each only while less than the budget is spent (FRAME_BUDGET_MS, 25 ms, while the camera stands; WALK_BUDGET_MS, 8 ms, while it moves, so a walk's frames keep room for the figure); an item that did work and went over stops the others for that frame, the light excepted (it runs every frame).
   *  3. The order: the mist's heights that are back from their worker, work out of a fetch (later: the water's and the cover's textures and quads), the grass's shade on the ground (a band a frame), the pieces' alpha, the wall shade, the wind, the cover's bake, the water, the cover's load, the light.
   *  4. Every item is a slice that fits the budget (the alpha in bands of rows, the wind in its stages, the cover's bake as a generator), or a single call that took under 20 ms measured.
   *  5. What is deferred waits in its own queue (laterQ, alphaQueue, shadeQueue, the jobs) and goes on next frame, nothing is dropped; the light runs last, on the data of that frame.
   *  6. Until an item is done the unit looks as it did without it: flat light, still pieces, the old shade; nothing half-made is shown (a job writes its result in one step at its end).
   *  7. A land laid whole (not streamed) has none of these items and is unchanged.
   */
  private budgeted(): void {
    const t0 = performance.now();
    timed('stream', () => this.stepStream());
    const walking = this.walking();
    const small = this.hold.has('smallbudget');
    const limit = walking ? (small ? SMALL_WALK_BUDGET_MS : WALK_BUDGET_MS) : small ? SMALL_FRAME_BUDGET_MS : FRAME_BUDGET_MS;
    BUDGET.frames++;
    let cut = false;
    const items: [string, () => unknown][] = [
      ['mist', () => this.stepMist(walking)],
      ['later', () => this.runLater()],
      ['groundshade', () => this.stepGroundShade()],
      ['alpha', () => this.readUnitAlpha()],
      ['standing', () => this.stepStanding()],
      ['shade', () => this.stepWallShade()],
      ['wind', () => this.stepUnitWind()],
      ['coverbake', () => this.stepCoverBake()],
      ['still', () => this.stepStillWater()],
      ['cover', () => this.stepStreamCover()],
      ['light', () => this.applyLight()],
      ['warm', () => this.stepPoolWarm()],
      ['seetex', () => this.stepSeeTexWarm()],
      ['rows', () => this.stepLightRows()],
    ];
    for (const [name, fn] of items) {
      // the light is the frame's own picture (it runs on this frame's data, design item 5): it is never left for the next frame, the other items are
      if (name !== 'light' && performance.now() - t0 >= limit) {
        cut = true;
        continue;
      }
      timed(name, fn);
    }
    if (cut) {
      BUDGET.cut++;
      if (walking) BUDGET.cutWalk++;
    }
  }

  /** The filter sizes the see-through window can ask for, and how many things have each: the painting's pieces, and the trees one can fell. */
  private crownSizes(): Map<string, [number, number, number]> {
    const sizes = new Map<string, [number, number, number]>();
    const add = (fw: number, fh: number): void => {
      const [w, h] = [bucketUp(fw), bucketUp(fh)];
      const had = sizes.get(`${w}x${h}`);
      if (had) had[2]++;
      else sizes.set(`${w}x${h}`, [w, h, 1]);
    };
    for (const o of this.scene.objects) add(o.w, o.h);
    for (const s of this.world.fellTrees ?? []) add(s.width, s.height);
    return sizes;
  }

  /**
   * B4c (private #44): the sizes the walk would otherwise make mid-frame. Every see-through filter draws into two framebuffers of its crown's bucket size (bucketFilter), a unit's
   * pictures into one of the unit's size, and Phaser makes a size's framebuffer on the first request (checkFramebufferStatus, 8 to 16 ms in the stutter walk's profile) or, when the
   * oldest idle one is over `maxAge`, resizes that one to the new size. So once the standing unit is lit and settled (or WARM_AFTER_MS after the mount), one framebuffer a frame is made for each size the land can ask
   * (two for each crown size, one pair for a unit size) and put back in the pool, and `maxAge` is raised so an idle one is not taken for a size it was not made for. Held off by `nowarm4c`.
   */
  private stepPoolWarm(): boolean {
    if (this.hold.has('nowarm4c') || !(this.settled() || performance.now() - this.born > WARM_AFTER_MS)) return false;
    if (!this.warmQ) {
      const pool = (this.world.sys.game.renderer as unknown as { drawingContextPool?: CtxPool }).drawingContextPool;
      this.warmQ = [];
      if (!pool || !this.tiles) return false;
      const crowns = this.crownSizes();
      // the sizes most crowns have first, two framebuffers each (one pair per filter), then the unit sizes (a pair each), then the rare crown sizes
      for (const [w, h] of [...crowns.values()].sort((a, b) => b[2] - a[2])) this.warmQ.push([w, h], [w, h]);
      const seen = new Set<string>();
      for (const u of this.tiles.units) if (!seen.has(`${u.w}x${u.h}`) && seen.add(`${u.w}x${u.h}`)) this.warmQ.push([u.w, u.h], [u.w, u.h]);
      pool.setMaxAge(600_000);
      this.warmPool = pool;
    }
    const next = this.warmQ.shift();
    if (!next || !this.warmPool) return false;
    // two requests of one size are two framebuffers: the first is held until the second is made
    this.warmHeld.push(this.warmPool.get(next[0], next[1]));
    if (this.warmHeld.length === 2 || !this.warmQ.length || this.warmQ[0]![0] !== next[0] || this.warmQ[0]![1] !== next[1]) for (const c of this.warmHeld.splice(0)) c.release();
    return true;
  }

  /** whether the camera moved in the last 400 ms (the walk, or the camera settling after it) */
  private walking(): boolean {
    const c = this.world.cameras.main;
    const now = performance.now();
    // a step of half a world px or more (a walk moves it by several; the follow's last easing moves it by hundredths)
    if (Math.abs(c.scrollX - this.camX) + Math.abs(c.scrollY - this.camY) >= 0.5) this.movedAt = now;
    this.camX = c.scrollX;
    this.camY = c.scrollY;
    return now - this.movedAt < 400;
  }

  /** Work that came out of a fetch goes into the frame's budget (runLater); a failure in it is told in the console, as the fetch's own were. */
  private later(name: string, fn: () => void, onError?: () => void): void {
    this.laterQ.push({
      name,
      fn: () => {
        try {
          fn();
        } catch (e) {
          onError?.();
          throw e;
        }
      },
    });
  }

  /** Runs the work that came out of a fetch, one piece at a time, while the frame has budget (runLater is the first item, so the frame's clock is read by the caller). */
  private runLater(): boolean {
    const job = this.laterQ.shift();
    if (!job) return false;
    try {
      timed(`later.${job.name}`, job.fn);
    } catch (e) {
      console.warn(`painted: ${job.name} failed (${String(e)})`);
    }
    return true;
  }

  /** a step of the cover's bake in slices; its last step lays the result in one go */
  private stepCoverBake(): boolean {
    if ((this.fallCoverStale || this.fallCoverJob) && this.stepFallCover()) return true;
    const job = this.coverJob;
    if (!job || !this.settled()) return false;
    if (!job.gen.next().done) return true;
    this.coverJob = undefined;
    if (this.coverTex !== job.tex) return true;
    const t = job.tmp.getContext('2d');
    if (!t) return true;
    this.turnCover(job.m);
    t.putImageData(new ImageData(job.out as unknown as Uint8ClampedArray<ArrayBuffer>, job.m.w, job.m.h), 0, 0);
    const ctx = job.tex.getContext();
    ctx.clearRect(0, 0, job.m.w, job.m.h);
    ctx.drawImage(job.tmp, 0, 0);
    uploadCover(job.tex);
    return true;
  }

  /** The valley's mist, laid with the land and before its first frame (one quad over the whole land, no unit's texture is in it); its noise tile is asked for at once and drawn in when it comes. */
  private layMist(mist: PaintedMist): void {
    mist.open(NOISE_SIZE, this.x0 * T, this.y0 * T, ART);
    const made = (): void => {
      const c = document.createElement('canvas');
      c.width = NOISE_SIZE;
      c.height = NOISE_SIZE;
      c.getContext('2d')!.putImageData(new ImageData(fogNoise(NOISE_SIZE, FOG_NOISE.seed) as unknown as Uint8ClampedArray<ArrayBuffer>, NOISE_SIZE, NOISE_SIZE), 0, 0);
      mist.noise(c);
    };
    const file = this.tiles?.fog?.noise;
    if (!file) {
      made();
      return;
    }
    BROWSER_EARLY.fetch(`${this.base}/${file}`)
      .then((b) => BROWSER_EARLY.decode(b))
      .then((img) => this.later('mist', () => mist.noise(img)))
      .catch((e: unknown) => {
        // the tile is this same noise, made once and kept in a file: without the file it is made here, or the mist would stay one even grey
        console.warn(`painted: the mist's noise did not load, it is made here (${String(e)})`);
        this.later('mist', made);
      });
  }

  /** The land's units as the mist reads them: each one's pieces with their place in its sheet, and the file with that sheet's alpha. */
  private mistUnits(tiles: NonNullable<PaintedMount['tiles']>): MistUnit[] {
    return tiles.units.map((u, k) => {
      const sheet = u.layers.find((l) => l.name === 'objects');
      const pieces = tiles.pieces.flatMap((at, i) => (at && at[0] === k ? [{ o: this.scene.objects[i]!, sx: at[1], sy: at[2] }] : []));
      return { reach: u.reach ?? u, file: u.alpha && sheet ? { url: new URL(`${this.base}/${u.alpha}`, location.href).href, w: sheet.w, h: sheet.h } : undefined, pieces };
    });
  }

  /** The trees' heights in the mist: those the worker has made are laid at once; the kit's trees are looked at twice a second, as their seats are, and when a picture of theirs has been read. */
  private stepMist(walking: boolean): boolean {
    const mist = this.mist;
    if (!mist) return false;
    if (!this.mistFed) {
      this.mistFed = true;
      if (!this.tiles) for (const o of this.scene.objects) mist.piece(o, this.sheetAlphaOf(o));
    }
    const now = this.world.time.now;
    if ((!this.tiles || this.mistKit.length > 0 || this.settled()) && (mist.fresh || now - this.mistKitAt >= 500)) {
      this.mistKitAt = now;
      mist.kit(this.mistKit, ART, (wx, wy) => [(wx - this.x0 * T) * ART, (wy - this.y0 * T) * ART]);
      // what was destroyed has just left the mist's map
      for (let i = this.mistKit.length - 1; i >= 0; i--) if (!this.mistKit[i]!.scene) this.mistKit.splice(i, 1);
    }
    return mist.step(walking ? 2 : 3); // ms a frame; the speed guard's bar (22.12): under 4 on a machine four times slower
  }

  /** a piece's alpha cut from the whole land's sheet */
  private sheetAlphaOf(o: PaintedObject): Uint8Array {
    const a = new Uint8Array(o.w * o.h);
    for (let r = 0; r < o.h; r++) for (let c = 0; c < o.w; c++) a[r * o.w + c] = this.alphaAt(o, r, c);
    return a;
  }

  update(time: number, delta: number): void {
    // the valley's own mist and slot fog lie at their places on the valley's map: on the picture the veil stays off
    this.world.veil?.setVisible(false);
    timed('budgeted', () => this.budgeted());
    // `nowater`: the standing and river water layer is not drawn, so the picture's own water shows (the reference of the look measures)
    this.water?.setVisible(!this.hold.has('nowater') && !this.still);
    this.still?.setVisible(!this.hold.has('nowater'));
    if (!this.hold.has('water')) this.waterTime += delta / 1000;
    this.stepWindField(time);
    if (!this.hold.has('fog')) {
      this.fogDrift[0] = this.windDrift[0] / ART;
      this.fogDrift[1] = this.windDrift[1] / ART;
    }
    if (!this.hold.has('water')) this.still?.drift(this.windDrift);
    // a room hides the valley: its shadows stand still (world.ts valleyRests), and their copies are made again on the way out
    if (!this.world.valleyRests) {
      this.copyShade();
      this.copyShadeUnits();
    } else this.restedAt = performance.now();
    this.askShade();
    this.stepWind(time);
    this.stepCover(delta);
    this.stepGrass(delta);
    this.cloudShade?.step(this.windDrift, this.lit?.elev ?? 0);
    this.stepShine();
    this.woods?.stepCrowns(delta);
    this.woods?.fade(this.cloudShade?.active && !this.hold.has('nosun') ? this.lift.at : null);
    this.lastDelta = delta;
    // the air's 16 px particles are squares at this camera, so they stay off here; what the air shows is drawn smooth (painted-air.ts)
    this.hideAir();
  }

  /** Read the fire sources after the world has answered the frame's weather. */
  stepAirAndRain(time: number): void {
    this.stepAir(time);
    this.stepRain(time);
    if (this.wetOn) this.stepWet(time);
  }

  /** the wet ground (`?wet=1`, painted-wet.ts) */
  wetOn = false;
  private wet?: PaintedWet;
  /** what the wet ground draws into, made with the first lit frame and kept to the land's end */
  private wetTargets?: WetTargets;
  private wetForce?: { tick: number; strength: (day: number) => number };

  /** A picture rig's own clock and days of rain for the wet ground; undefined gives it back the game's. */
  forceWet(force: PaintedMount['wetForce']): void {
    this.wetForce = force;
    this.wetSeen = -1;
    this.wetGrassAt = -Infinity;
    this.wet?.destroy();
    this.wet = undefined;
  }

  /** a picture rig's held moment of a step (painted-wet.ts `pose`), `wetpose=` in the address */
  wetPose?: number;

  /** the loose stones and fallen wood of the land by scene number, with their tint on dry ground and how dark the ground is under each; none before the first wet frame */
  private wetStones?: Map<number, { dry: readonly number[]; dark: number }>;
  /** the game's own things that lie on the ground (WET_KIT), and how dark the ground is under each */
  private readonly wetKit = new Map<Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, number>();
  private wetSeen = -1;
  /** counts each time the grass is to be lit anew by the wet under it, with the field's revision and the time of the last */
  private wetGrass = 0;
  private wetGrassSeen = 0;
  private wetGrassAt = -Infinity;

  /** A thing of the game's lies on the ground from now on: it is looked at in the next frame, so a stone set down in the rain is wet at once. */
  private wetLies(o: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite): void {
    if (!this.wetKit.has(o)) {
      this.wetKit.set(o, 0);
      o.once(Phaser.GameObjects.Events.DESTROY, () => this.wetKit.delete(o));
    }
    this.wetSeen = -1;
  }

  /** What lies on the ground is as wet as the ground at its foot. Looked at when a patch changed, at most twice a second, and tinted again only where it did. */
  private wetPiecesTint(time = 0): void {
    const revision = this.wet!.revision;
    // the grass is lit anew a patch a frame (painted-threads.ts `shade`), so it is asked for seldom: the ground under it moves less than a fiftieth in that time
    if (revision !== this.wetGrassSeen && time - this.wetGrassAt > WET_GRASS_MS) {
      this.wetGrassSeen = revision;
      this.wetGrassAt = time;
      this.wetGrass++;
    }
    if (revision === this.wetSeen || (!revision && !this.wetStones)) return;
    this.wetSeen = revision;
    this.wetStones ??= new Map(this.scene.objects.flatMap((o, i) => (WET_PIECES.has(o.kind) && this.sprites[i] ? [[i, { dry: [16, 8, 0].map((k) => ((this.sprites[i]!.tintTopLeft >> k) & 255) / 255), dark: 0 }] as const] : [])));
    // steps a tint can show
    const under = (x: number, y: number): number => Math.round(this.wet!.darkAt(x, y) * 32) / 32;
    const [ox, oy] = this.origin;
    for (const [o, was] of this.wetKit) {
      const dark = under((o.x - ox) * ART, (o.y + (1 - o.originY) * o.displayHeight - oy) * ART);
      if (dark === was) continue;
      this.wetKit.set(o, dark);
      o.setTint(packRgb(wetPiece(dark)));
    }
    for (const [i, stone] of this.wetStones) {
      const o = this.scene.objects[i]!;
      const dark = under(o.fx, o.fy);
      if (dark === stone.dark) continue;
      stone.dark = dark;
      const wet = wetPiece(dark);
      this.sprites[i]!.setTint(packRgb(stone.dry.map((c, k) => c * wet[k]!)));
    }
  }

  private stepWet(time: number): void {
    const w = this.world;
    const l = this.lit;
    if (!this.ground || !l) return this.wet?.hide();
    const [ox, oy] = this.origin;
    const tile = (art: number, from: number): number => Math.floor((from + art / ART) / T);
    this.wet ??= new PaintedWet(
      w,
      this.origin,
      w.b.params.day_length_ms,
      (day, x, y) => (this.wetForce ? wholeDay(this.wetForce.strength(day), w.b.params.day_length_ms) : undefined) ?? w.rainOn(day, tile(x, ox), tile(y, oy)),
      w.noCast,
      (this.wetTargets ??= new WetTargets(w, this.tiles ? Math.max(...this.tiles.units.map((u) => u.w)) : this.scene.width, WET_PROGRAM)),
    );
    this.wet.pose = this.wetPose;
    const land = {
      seed: this.houseSeed(),
      width: this.scene.width,
      height: this.scene.height,
      ground: this.ground,
      cover: this.coverM,
      scene: this.scene.id,
      regionAt: (x: number, y: number) => regionOf(w.b, tile(x, ox), tile(y, oy)),
    };
    const tick = this.wetForce?.tick ?? w.rainTick();
    // indoors the day's rain is still noted: a server's game could not ask for it later
    if (w.room) {
      this.wet.note(land, tick);
      return this.wet.hide();
    }
    const v = w.cameras.main.worldView;
    const view = { x: (v.x - ox) * ART, y: (v.y - oy) * ART, w: v.width * ART, h: v.height * ART };
    let all: WetUnit[] | undefined;
    const loaded = () =>
      (all ??= (this.tiles && this.stream ? this.tiles.units : [{ x: 0, y: 0, w: this.scene.width, h: this.scene.height }])
        .map((u) => ({ x: u.x, y: u.y, w: u.w, h: u.h, key: 'ux' in u ? layerKey(u as StreamUnitMeta, 'ground') : 'painted:ground' }))
        // a ground picture still laid by bands is there under its name, and empty where they have not come
        .filter((u) => w.textures.exists(u.key) && !this.bandJobs.has(u.key)));
    const units = () => loaded().filter((u) => u.x < view.x + view.w && u.x + u.w > view.x && u.y < view.y + view.h && u.y + u.h > view.y);
    const still = this.tiles?.still;
    const water = still && this.stillState === 'on' ? { key: 'painted:still-field', w: still.grid.w * ART, h: still.grid.h * ART, top: this.scene.height, mask: this.waterMask } : undefined;
    const p = w.player;
    const f = p.frame;
    const [fx, sole] = this.drawnSole(p);
    const [kx, ky] = [Math.abs(p.scaleX) * ART, Math.abs(p.scaleY) * ART];
    const left = p.flipX ? f.realWidth - f.x - f.cutWidth : f.x;
    const originX = p.flipX ? 1 - p.originX : p.originX;
    const her: WetBody | undefined =
      p.visible && !this.world.falling
        ? {
            sprite: p,
            x: (fx - ox) * ART,
            sole: Math.round((sole - oy) * ART),
            ground: [w.body.x - ox * ART, w.body.y + ART_PX / 2 - oy * ART + feetBelow(p) * ART],
            box: [(p.x - ox) * ART + (left - f.realWidth * originX) * kx, (p.y - oy) * ART + (f.y - f.realHeight * p.originY) * ky, f.cutWidth * kx, f.cutHeight * ky],
            walked: w.body.walked,
            stride: ART_PX,
          }
        : undefined;
    const drops = (): readonly number[] => {
      const all = this.rain?.ripples(time, this.wetDrops) ?? this.wetDrops;
      let n = 0;
      // a frame shows RINGS rings at most, so no more drops than that are asked where they fell
      for (let i = 0; i < all.length && n < RINGS * 4; i += 4) {
        const [x, y] = [(all[i]! - ox) * ART, (all[i + 1]! - oy) * ART];
        if (!this.wet!.pooled(x, y)) continue;
        all[n] = x;
        all[n + 1] = y;
        all[n + 2] = all[i + 2]!;
        all[n + 3] = all[i + 3]!;
        n += 4;
      }
      all.length = n;
      return all;
    };
    this.wet.step(land, { tick, view, units, loaded, walking: this.walking(), light: groundLightOf(l).flat, sun: this.sunWeather, water, time, pieces: (box) => this.wetPieces(box), her, drops });
    this.wetPiecesTint(time);
  }

  private readonly wetDrops: number[] = [];

  /** a piece's parts by the rows they stand on, for the puddles' mirror, by picture; worked out once */
  private readonly cutsKept = new Map<number, readonly MirrorCut[] | undefined>();
  private mirrorCutsOf(pic: number, st: PieceStand, w: number, h: number, foot: number): readonly MirrorCut[] | undefined {
    if (!this.cutsKept.has(pic)) this.cutsKept.set(pic, mirrorCuts(w, h, (x, y) => groundAt(st, foot, x, y)));
    return this.cutsKept.get(pic);
  }

  /** What stands on the land with a picture loaded, for the puddles' mirror: each at rest, so a crown that sways does not draw the mirror again. */
  private *wetPieces(box: MirrorBox): Generator<MirrorPiece> {
    const [ox, oy] = this.origin;
    const of = (s: Phaser.GameObjects.Sprite, foot: number): MirrorPiece | undefined => {
      if (!s.active || s.alpha === 0 || s.texture.key === '__DEFAULT') return undefined;
      const rest = s.getData('rest') as string | undefined;
      const frame = rest !== undefined && s.texture.has(rest) ? s.texture.get(rest) : s.frame;
      const [fw, fh] = [frame.realWidth * Math.abs(s.scaleX) * ART, frame.realHeight * Math.abs(s.scaleY) * ART];
      return { key: s.texture.key, frame: frame.name, flipX: s.flipX, x: Math.round((s.x - ox) * ART - fw * s.originX), y: Math.round((s.y - oy) * ART - fh * s.originY), w: fw, h: fh, foot };
    };
    for (let k = 0; k < this.sprites.length; k++) {
      const o = this.spriteObj[k]!;
      // most of the land's pieces are nowhere near the water in view: puddle-core.ts `mirrored`'s own bounds, before anything is made for one
      if (o.x0 >= box.x + box.side + MIRROR_NEAR || o.x0 + o.w <= box.x - MIRROR_NEAR || o.fy >= box.y + box.side + MIRROR_NEAR || 2 * o.fy - o.y0 <= box.y - MIRROR_NEAR) continue;
      if (GROUND_COVER.has(o.kind) || this.massOf(o)) continue;
      const piece = of(this.sprites[k]!, o.fy + 1);
      if (!piece) continue;
      const panes = this.windows?.shownOn(k).map((p) => ({ key: p.key, x: (p.x - ox) * ART, y: (p.y - oy) * ART, w: p.w * ART, h: p.h * ART, a: p.a }));
      const id = pieceOf(this.pictureIds, o.i);
      const st = id === undefined ? undefined : this.stands?.pieces[id];
      yield { ...piece, ...(panes?.length && { panes }), ...(st && { cuts: () => this.mirrorCutsOf(o.i, st, o.w, o.h, o.fy - o.y0) }) };
    }
    for (const s of this.woods?.sprites ?? []) {
      const piece = of(s, Math.round((s.depth - oy) * ART));
      if (piece) yield piece;
    }
  }

  private air?: PaintedAir;
  /** the land's chimneys as sources of smoke, listed once per land (none until its emitters file has 'chimney' rows) */
  private chimneyRising?: { source: AirSource; house: string }[];
  private chimneyRain = 0;
  private chimneyAt?: number;
  private readonly airSources: AirSource[] = [];
  /** the sprites that are not the painting's and may stand in front (people, animals, kit props), those near the view, while a lit speck asks */
  private readonly airActors: Phaser.GameObjects.Sprite[] = [];
  private airActorsAt = -Infinity;
  private airActorsX = 0;
  private airActorsY = 0;
  private readonly airAsk = new Set<number>();
  private readonly airPoint: [[number, number]] = [[0, 0]];
  /**
   * Alpha read back once and kept (a read costs a few ms and more, too much for every frame), by the object it came from: a texture made
   * again, a layer streamed back in or another land has new ones, so nothing here can be stale (nothing listed is repainted in place).
   * A small sheet's read is the one the shadow pass shares (sheet-alpha.ts); these are for the large sources.
   */
  private readonly airFrames = new WeakMap<Phaser.Textures.Frame, Uint8Array>();
  private readonly airWalls = new WeakMap<Phaser.Textures.Frame, Map<number, Uint8Array>>();

  /** How deep a passing cloud's shade lies at a world point now, 0 to 1: a room's window reads it for the sun on its floor. */
  cloudOver(x: number, y: number): number {
    return this.cloudShade?.depthAt(x, y) ?? 0;
  }

  /** this land's air, made at its first frame or at the first thing a moment throws */
  private airOf(): PaintedAir {
    return (this.air ??= new PaintedAir(this.world, (x, y, ground, known) => this.standsOver(x, y, ground, known), (x, y) => this.landingAt(x, y)));
  }

  private stepAir(time: number): void {
    // held, it is off and not only still: a still taken then is the land's without it (the stills tool sets the hold in the page)
    if (this.hold.has('air')) return this.air?.hide();
    const w = this.world;
    // a room or a held air steps no rain, so its last share must not keep the fireflies and butterflies at rest
    const wet = w.room ? 0 : Math.max(this.rain?.heard ?? 0, w.weatherHush ?? 0);
    const falls = w.room ? 0 : (this.rain?.heard ?? 0);
    const sources = w.airSources(this.airSources);
    if (RICH.motion) {
      this.chimneyRising ??= this.chimneys().map((c) => ({ source: chimneyAir(c.x, c.y, c.ground, ambientOf(RICH).chimney), house: c.house }));
      if (this.chimneyRising.length) {
        const rain = this.chimneyRain;
        let gain = 1;
        if (falls || rain) {
          this.chimneyRain = toward(rain, falls, Math.max(0, time - (this.chimneyAt ?? time)) / FIRE_ANSWER_LOOK.easeMs);
          gain -= FIRE_ANSWER_LOOK.rainSmoke * this.chimneyRain;
        }
        this.chimneyAt = time;
        const minute = this.minuteNow();
        for (const c of this.chimneyRising) {
          smokeChimney(c.source, (this.windows?.smokeOf(c.house, minute) ?? 1) * gain);
          c.source.drift = WIND_DRIFT.smoke * (this.windWeather.strength - 1);
          sources.push(c.source);
        }
      }
    }
    this.airOf().step({
      time,
      smokeTime: w.fireSmokeTime(time),
      view: w.cameras.main.worldView,
      night: w.darkness >= FIREFLY_DARKNESS,
      darkness: w.darkness,
      fireDark: w.fireDark,
      sources,
      zones: RICH.motion ? w.airZones() : undefined,
      flyZones: w.airZones(),
      indoors: !!w.room,
      walker: w.body.moving && w.player.visible ? w.player : undefined,
      wet,
      wind: this.windInWorld,
      ground: this.flatLight,
    });
  }

  private rain?: PaintedRain;

  /**
   * The rain's streaks and marks (painted-rain.ts). Nothing is made on a dry day: the layer is made when the day first rains and, once it has eased out and its last drop has
   * landed, does nothing but test one flag. Held like the air (`?hold=air`).
   */
  private stepRain(time: number): void {
    const w = this.world;
    if (this.hold.has('air')) {
      this.rain?.hide();
      w.hearRain(-1);
      return;
    }
    // in a room nothing falls: the drops go at once, not by the strength's ease
    if (w.room) {
      this.rain?.hide();
      w.hearRain(-1);
      return;
    }
    const level = w.rainAir();
    if (!this.rain) {
      if (level <= 0) {
        w.hearRain(-1);
        return;
      }
      // ground 0: a mark lies under everything that stands, so whatever has a pixel over the point covers it
      this.rain = new PaintedRain(w, (x, y) => this.landingAt(x, y) ?? w.rainKindAt(x, y), (x, y) => this.standsOver(x, y, 0), (x, y) => this.restAt(x, y), (x, y) => onSteps(this.ground?.steps, (x - this.origin[0]) * ART, (y - this.origin[1]) * ART));
    }
    if (level <= 0 && !this.rain.busy) {
      w.hearRain(-1);
      return;
    }
    const view = w.cameras.main.worldView;
    this.rain.step({ time, view, rain: level, wind: this.windInWorld, windMean: this.wind.mean, windSpan: this.wind.span, darkness: w.darkness, storm: this.storm, lights: w.rainLights() });
    // and the rain's sound follows the live intensity of the drops, this frame's value, so the two start and stop together
    // with motion off the drops ease out on a rainy day and the sound is the day's, not theirs (the setting is about what moves, not what is heard)
    if (RICH.motion) w.hearRain(this.rain.heard, this.rain.wet);
    else w.hearRain(-1);
  }

  /** The painted pieces and, after them, the woods' trees by the place they stand in: none of them ever moves, and a swaying one's box holds its widest frame. */
  private nearPieces?: PlaceGrid;

  private piecesNear(x: number, y: number): readonly number[] {
    const pieces = this.sprites.length;
    const woods = this.woods?.sprites;
    let grid = this.nearPieces;
    if (!grid || grid.size !== pieces + (woods?.length ?? 0)) {
      grid = this.nearPieces = new PlaceGrid();
      for (let k = 0; k < pieces; k++) grid.add(k, paintedPieceBounds(this.sprites[k]!, this.spriteObj[k]!, ART));
      woods?.forEach((s, k) => {
        const left = s.x - s.displayWidth * s.originX;
        const top = s.y - s.displayHeight * s.originY;
        grid!.add(pieces + k, [left, top, left + s.displayWidth, top + s.displayHeight]);
      });
    }
    return grid.at(x, y);
  }

  /** What the questions about a point cost, for a measure: how many were asked and how many boxes they were held against. */
  readonly overWork = { asks: 0, boxes: 0 };
  /** Moves when a unit's pieces come in or go: an answer of `standsOver` kept from before is then asked again. */
  piecesVersion = 0;

  /**
   * Whether anything standing on a nearer row than `ground` has a pixel over the world point: she, anyone else, a wall, a painted piece or a woods tree. With `known` it starts
   * no read of a picture: a sheet nobody has read yet covers nothing, and a wall's rectangle whose pixels are not read covers as a whole.
   */
  standsOver(x: number, y: number, ground: number, known = false): boolean {
    const work = this.overWork;
    work.asks++;
    const p = this.world.player;
    if (p.visible && p.depth > ground) {
      work.boxes++;
      if (this.spriteOver(p, x, y, known)) return true;
    }
    for (const o of this.airBodies()) {
      if (!o.active || !o.visible || o.depth <= ground || o.alpha < 0.5 || o.rotation !== 0 || o.blendMode !== Phaser.BlendModes.NORMAL) continue;
      work.boxes++;
      if (this.spriteOver(o, x, y, known)) return true;
    }
    if (this.wallOver(x, y, ground, known)) return true;
    const pieces = this.sprites.length;
    const woods = this.woods?.sprites ?? NO_SPRITES;
    for (const k of this.piecesNear(x, y)) {
      work.boxes++;
      const s = k < pieces ? this.sprites[k]! : woods[k - pieces]!;
      // a fire ring with a fire built on it is drawn at no opacity (hearthBuilt)
      if (!s.visible || s.alpha === 0) continue;
      // the box first: it is asked of every nearer piece for every lit speck, every frame, so it allocates nothing
      const left = s.x - s.displayWidth * s.originX;
      const top = s.y - s.displayHeight * s.originY;
      if (x < left || y < top || x >= left + s.displayWidth || y >= top + s.displayHeight) continue;
      const o = k < pieces ? this.spriteObj[k]! : undefined;
      // a house or a stall drawn row by row (painted-stand-draw.ts): its sprite lies under everything, and each pixel stands on its own row
      if (o && this.stand && !this.stand.off && this.stand.depthOf(o.i) !== undefined) {
        const [ox, oy] = this.origin;
        this.airPoint[0][0] = (x - ox) * ART;
        this.airPoint[0][1] = (y - oy) * ART;
        if (this.stand.covered(o.i, this.airPoint, ground) > 0) return true;
        continue;
      }
      if (s.depth <= ground) continue;
      const lx = Math.floor((x - left) * ART);
      const ly = Math.floor((y - top) * ART);
      const wide = Math.round(s.displayWidth * ART);
      // a swaying piece's frame is padded on both sides, and its own picture knows nothing of the padding
      const c = o ? pieceColumn(lx, wide, o.w, s.flipX) : s.flipX ? wide - 1 - lx : lx;
      if (c === undefined) continue;
      if ((o ? this.alphaAt(o, ly, c) : this.woods!.alphaAt(s, ly, c)) > 127) return true;
    }
    return false;
  }

  /** The list, made again twice a second and at once when the view has moved on: each one's place and frame are read as it is asked. */
  private airBodies(): Phaser.GameObjects.Sprite[] {
    const now = this.world.time.now;
    const v = this.world.cameras.main.worldView;
    if (now - this.airActorsAt >= 500 || Math.abs(v.x - this.airActorsX) > 32 || Math.abs(v.y - this.airActorsY) > 32) {
      this.airActorsAt = now;
      this.airActorsX = v.x;
      this.airActorsY = v.y;
      this.listActors();
    }
    return this.airActors;
  }

  /** Fills `airActors` again, the same array: what is in the y order's range, other than her and the painting. Whether each shows now, and where, is asked as a speck passes. */
  private listActors(): void {
    const w = this.world;
    const v = w.cameras.main.worldView;
    this.airActors.length = 0;
    for (const o of w.children.list as Phaser.GameObjects.Sprite[]) {
      const key = o.texture?.key;
      // (a row of a piece drawn row by row, 'rectOf', is the piece's own: it is asked below)
      if (!key || o === w.player || o.depth < STRIP_DEPTH_MIN || o.depth >= STRIP_DEPTH_MAX || o.data?.get('rectOf')) continue;
      // near the view only: a land has many more than a screen shows, and each speck asks every one listed
      const wide = o.displayWidth;
      const high = o.displayHeight;
      if (o.x + wide < v.x - 64 || o.x - wide > v.right + 64 || o.y + high < v.y - 64 || o.y - high > v.bottom + 64) continue;
      // the painting's own are not listed: its pieces are asked below, its walls above, and a light shows through blades of grass
      if (key !== WOODS_KEY && !key.startsWith('painted:') && !key.startsWith('fx-') && !key.startsWith('senses-')) this.airActors.push(o);
    }
  }

  /** Whether a sprite's frame has a solid pixel over the world point. */
  private spriteOver(o: Phaser.GameObjects.Sprite, x: number, y: number, known: boolean): boolean {
    const wide = o.displayWidth;
    const high = o.displayHeight;
    const left = o.x - wide * o.originX;
    const top = o.y - high * o.originY;
    if (!o.frame || x < left || y < top || x >= left + wide || y >= top + high) return false;
    const lx = Math.floor((x - left) / Math.abs(o.scaleX));
    const ly = Math.floor((y - top) / Math.abs(o.scaleY));
    const f = o.frame;
    const c = o.flipX ? f.cutWidth - 1 - lx : lx;
    if (c < 0 || ly < 0 || c >= f.cutWidth || ly >= f.cutHeight) return false;
    const source = f.source.image as CanvasImageSource;
    if (readsWhole(source)) {
      if (known && !alphaKnown(source)) return false;
      const sheet = sheetAlpha(source);
      return !!sheet && sheet.alpha[(f.cutY + ly) * sheet.w + f.cutX + c]! > 127;
    }
    let got = this.airFrames.get(f);
    if (!got && known) return false;
    if (!got) this.airFrames.set(f, (got = this.readAlpha(f, 0, 0, f.cutWidth, f.cutHeight)));
    return got[ly * f.cutWidth + c]! > 127;
  }

  /** The alpha of a part of a frame, read from its source image (all clear when the source cannot be drawn). */
  private readAlpha(frame: Phaser.Textures.Frame, x: number, y: number, w: number, h: number): Uint8Array {
    const got = new Uint8Array(w * h);
    const img = frame.source.image as unknown;
    if (!(img instanceof ImageBitmap || img instanceof HTMLCanvasElement || img instanceof HTMLImageElement)) return got;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(img, frame.cutX + x, frame.cutY + y, w, h, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data;
    for (let i = 0; i < got.length; i++) got[i] = d[i * 4 + 3]!;
    return got;
  }

  /** Whether a wall or a fence on a nearer row has a pixel over the world point: a lit speck is over the depth the walls' strips are laid at, so it asks them itself. */
  private wallOver(x: number, y: number, ground: number, known: boolean): boolean {
    const occ = this.occ;
    if (!occ) return false;
    const [ox, oy] = this.origin;
    const px = (x - ox) * ART;
    const py = (y - oy) * ART;
    this.airAsk.clear();
    occ.query(px, py, px + 1, py + 1, ground - oy, ART, this.airAsk);
    for (const id of this.airAsk) {
      const unit = occ.unitOf(id);
      const key = layerKey(unit, 'walls');
      if (this.unitImgs.has(key) && this.wallAlpha(key, Math.floor(px - unit.x), Math.floor(py - unit.y), known) > 127) return true;
    }
    return false;
  }

  /** A walls layer's alpha at its own pixel, a block of 128 at a time; with `known` a block nobody has read counts as solid. */
  private wallAlpha(key: string, x: number, y: number, known = false): number {
    const frame = this.world.textures.getFrame(key);
    let blocks = this.airWalls.get(frame);
    if (!blocks) this.airWalls.set(frame, (blocks = new Map()));
    const at = (y >> 7) * 4096 + (x >> 7);
    let got = blocks.get(at);
    if (!got && known) return 255;
    if (!got) blocks.set(at, (got = this.readAlpha(frame, (x >> 7) * 128, (y >> 7) * 128, 128, 128)));
    return got[(y & 127) * 128 + (x & 127)]!;
  }

  private stepWind(time: number): void {
    if (this.hold.has('wind')) {
      // a held wind stands every bush at rest; only the meshes near the view are drawn, as in play, so a measure with the wind held counts the draws a player's frame has
      const view = this.world.cameras.main.worldView;
      for (const l of this.leaners) l.mesh?.setReach(inReach(l.box, view));
      return;
    }
    const t = time / 1000;
    const dt = this.partAt === undefined ? 0 : Math.min(100, time - this.partAt);
    this.partAt = time;
    const view = this.world.cameras.main.worldView;
    const work = this.windWork;
    work.frames++;
    // the camera's view is refreshed when it renders, so here it is the last frame's: a walk moves it far less than the margin; after a far jump (waking at camp, entering a place)
    // one old frame of a piece's lean may show before it is set the next, which is accepted
    for (const l of this.leaners) {
      if (l.cover) continue;
      work.listed++;
      // nothing is worked out for a piece out of view: it is set again the frame it comes within the margin of it
      if (!inReach(l.box, view)) {
        l.mesh?.setReach(false);
        if (l.part) l.part.push.fill(0);
        continue;
      }
      work.near++;
      if (l.mesh) {
        l.mesh.setReach(true);
        // the see-through mask is a filter of the sprite: while it lasts the sprite is drawn, and leans as one piece below
        if (!l.mesh.see) {
          work.clumps++;
          this.stepClumps(l, t, dt);
          continue;
        }
        // the sprite is drawn at the plain lean: a push left over would come back stale when the mesh does
        if (l.part) l.part.push.fill(0);
      }
      const k = leanStep(l.shown, leanNow(l.o, l.lean, this.windTime, this.wind));
      if (k === l.shown) continue;
      l.shown = k;
      l.spr.setFrame(`${l.o.i}:${k}`);
    }
  }

  /**
   * A bush she walks into parts (painted-bush-part.ts): while her feet stand in the bush's foot band each clump eases away from her along the across axis, and back when she leaves.
   * The mesh gets the pushes in art px when any clump is moving aside. Held off by `nopart`.
   */
  private stepPart(l: Leaner, dt: number): readonly number[] | undefined {
    const part = l.part!;
    const p = this.world.player;
    const spr = l.spr;
    const inBand = p.visible && Math.abs(p.y - spr.y) <= PART_BAND;
    let active = false;
    for (let j = 0; j < part.push.length; j++) {
      const target = inBand ? partTarget(part.clumps[j]!, p.x, PART_FIG_HALF) : 0;
      const now = part.push[j]!;
      if (target === 0 && now === 0) continue;
      const next = easePush(now / ART, target, dt) * ART;
      part.push[j] = next;
      if (next !== 0) active = true;
    }
    return active ? part.push : undefined;
  }

  /** a bush in clumps: each clump's lean now (the gust at its place) and its ripple, set on the mesh's bands */
  private stepClumps(l: Leaner, t: number, dt: number): void {
    const ks = this.clumpLeans;
    const qs = this.clumpRipples;
    ks.length = qs.length = l.clump!.n;
    for (let j = 0; j < ks.length; j++) {
      ks[j] = clumpLeanNow(l.o.i, j, l.o.fx, l.o.fy, this.windTime, this.wind, l.clump!.lean);
      qs[j] = clumpRippleNow(l.o.i, j, this.windTime);
    }
    const pushes = l.part ? this.stepPart(l, dt) : undefined;
    l.mesh!.lean(ks, qs, pushes);
  }

  /**
   * Ground cover: the gust's lean (less in a shadow, none on a wall or in water) plus the bend away from the figure, which goes over quickly and comes
   * back in about half a second. The bend is its own term: it works with the wind held, and with the figure away every blade stands on the frame the
   * composition drew.
   */
  private stepCover(delta: number): void {
    if (!this.covers.length || this.hold.has('grass') || this.hold.has('covers')) return;
    this.sampleShade();
    const wind = this.wind.active;
    const w = this.world;
    const fx = w.body.x - this.x0 * 64;
    const fy = w.body.y - this.y0 * 64;
    const near = w.player.visible;
    const dt = Math.min(0.1, delta / 1000);
    for (const l of this.covers) {
      const c = l.cover as NonNullable<Leaner['cover']>;
      let target = 0;
      if (near && c.gate) {
        const dx = l.o.fx - fx;
        const q = 1 - Math.hypot(dx / BEND.rx, (l.o.fy - fy) / BEND.ry);
        if (q > 0) target = (dx >= 0 ? 1 : -1) * l.lean * Math.min(1, q * 1.5);
      }
      c.push += (target - c.push) * (1 - Math.exp(-dt / (Math.abs(target) > Math.abs(c.push) ? BEND.over : BEND.back)));
      if (target === 0 && Math.abs(c.push) < 0.05) c.push = 0;
      const sway = wind ? l.lean * c.gate * c.shade * leanSignal(l.o, this.windTime, this.wind) : 0;
      const k = leanStep(l.shown, Math.max(-l.lean, Math.min(l.lean, Math.round(sway + c.push))));
      if (k === l.shown) continue;
      l.shown = k;
      l.spr.setFrame(`${l.o.i}:${k}`);
    }
  }

  /** sampleShade on a streamed land: each blade's foot read from its unit's copy of the shadows (3 x 3 px), or the full sun where its unit has none yet. */
  private sampleShadeUnits(): void {
    const cast = this.world.cast;
    if (!cast || !this.covers.length || cast.version === this.coverShadeVersion) return;
    const now = performance.now();
    if (now - this.coverShadeAt < 500) return;
    this.coverShadeAt = now;
    this.coverShadeVersion = cast.version;
    const share = Math.max(0.05, (this.lit?.al ?? 1) * this.sunWeather);
    for (const l of this.covers) {
      const c = l.cover as NonNullable<Leaner['cover']>;
      const u = this.tiles!.units.find((v) => l.o.fx >= v.x && l.o.fx < v.x + v.w && l.o.fy >= v.y && l.o.fy < v.y + v.h);
      const tex = u && this.waterUnits.get(`${u.ux},${u.uy}`)?.shade;
      if (!u || !tex) {
        c.shade = 1;
        continue;
      }
      const x = Math.min(tex.width - 2, Math.max(1, Math.round(l.o.fx - u.x)));
      const y = Math.min(tex.height - 2, Math.max(1, Math.round(l.o.fy - u.y)));
      const px = tex.getContext().getImageData(x - 1, y - 1, 3, 3).data;
      let a = 0;
      for (let q = 3; q < px.length; q += 4) a = Math.max(a, px[q] ?? 0);
      c.shade = 1 - SHADE_SWAY * Math.min(1, a / 255 / share);
    }
  }

  /** How much of the sun is on each blade's foot, read from the water's copy of the shadows: at most twice a second and only when a shadow moved. */
  private sampleShade(): void {
    if (this.tiles) {
      this.sampleShadeUnits();
      return;
    }
    const tex = this.waterShade;
    const cast = this.world.cast;
    if (!tex || !cast || cast.version === this.coverShadeVersion) return;
    const now = performance.now();
    if (now - this.coverShadeAt < 500) return;
    this.coverShadeAt = now;
    this.coverShadeVersion = cast.version;
    const { width, height } = tex;
    const px = tex.getContext().getImageData(0, 0, width, height).data;
    const share = Math.max(0.05, (this.lit?.al ?? 1) * this.sunWeather);
    for (const l of this.covers) {
      const c = l.cover as NonNullable<Leaner['cover']>;
      const x = Math.min(width - 2, Math.max(1, Math.round(l.o.fx)));
      const y = Math.min(height - 2, Math.max(1, Math.round(l.o.fy)));
      let a = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) a = Math.max(a, px[((y + dy) * width + x + dx) * 4 + 3] ?? 0);
      c.shade = 1 - SHADE_SWAY * Math.min(1, a / 255 / share);
    }
  }

  /**
   * The figure's edge: one art pixel all round, a dark line in the ground's own colour (painted-sun-edge.ts), so the figure stands off the ground on any land.
   * The ground under the feet is read from the painting's own ground plate. The edge is the figure's frame drawn eight times, flat, behind it; it never touches the sprite's pixels and it is never lit by the engine.
   * At night the scene also calls it just before the night pool reads the bodies: an edge that came only after the update made the pool lay a lit figure twice at every breath.
   */
  stepEdge(): void {
    if (!this.edgeOn) {
      for (const e of this.edge) e.setVisible(false);
      return;
    }
    const w = this.world;
    const p = w.player;
    if (!this.edge.length) {
      for (let i = 0; i < 8; i++) {
        const e = w.add.sprite(p.x, p.y, p.texture.key, p.frame.name);
        e.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
        this.edge.push(e);
      }
    }
    const fx = Math.round(w.body.x - this.x0 * 64);
    const fy = Math.round(w.body.y - this.y0 * 64);
    const foot = `${fx},${fy}`;
    if (foot !== this.edgeFoot) {
      this.edgeFoot = foot;
      this.edgeRgb = this.groundUnder(fx, fy);
    }
    this.layEdge(p, this.edge, this.edgeNow(this.edgeRgb));
  }

  /** The tint of an edge over this ground now: the dark line, in the night's light after dark. */
  private edgeNow(ground: [number, number, number]): number {
    return edgeTint(ground, this.groundLight(), nightAt(Math.floor(this.minuteNow())));
  }

  /** The eight copies of `p` one art pixel out, in one tint (the figure's edge, and the town people's). */
  private layEdge(p: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, copies: readonly (Phaser.GameObjects.Image | Phaser.GameObjects.Sprite)[], tint: number): void {
    copies.forEach((e, i) => {
      const [ox, oy] = EDGE_OFFS[i]!;
      if (e.texture.key !== p.texture.key || e.frame.name !== p.frame.name) e.setTexture(p.texture.key, p.frame.name);
      e.setOrigin(p.originX, p.originY).setScale(p.scaleX, p.scaleY).setFlipX(p.flipX).setPosition(p.x + ox, p.y + oy);
      e.setDepth(p.depth - 0.5).setVisible(p.visible).setTint(tint);
    });
  }

  /**
   * The town people's edge (the owner's pick of 07.12, hub card people-town-0712b: "each townsperson wears the figure's own edge"): the same eight flat copies and the same tint
   * rule as the figure's, in the ground under each one's own feet, behind them. Follows what the scene does to them (the breath's scale, the blink's frame, the fire's hiding).
   * The scene calls it once their bodies are set and before the night pool reads them: an edge that came later made the pool lay a lit person twice at every breath.
   */
  stepFolkEdge(): void {
    const w = this.world;
    const people = w.people ?? [];
    // a person the scene no longer holds (rebuilt or destroyed) leaves its eight copies behind otherwise
    for (const [p, e] of this.folkEdge) {
      if (people.includes(p) && p.scene) continue;
      for (const c of e.copies) c.destroy();
      this.folkEdge.delete(p);
    }
    for (const p of people) {
      let e = this.folkEdge.get(p);
      if (!e) {
        e = { copies: [], foot: '', rgb: [0, 0, 0] };
        for (let i = 0; i < 8; i++) {
          const c = w.add.image(p.x, p.y, p.texture.key, p.frame.name);
          c.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
          e.copies.push(c);
        }
        this.folkEdge.set(p, e);
      }
      if (!this.edgeOn) {
        for (const c of e.copies) c.setVisible(false);
        continue;
      }
      const fx = Math.round((p.x - this.x0 * T) * ART);
      const fy = Math.round((p.y - this.y0 * T) * ART);
      const foot = `${fx},${fy}`;
      if (foot !== e.foot) {
        e.foot = foot;
        e.rgb = this.groundUnder(fx, fy);
      }
      this.layEdge(p, e.copies, this.edgeNow(e.rgb));
    }
  }

  /**
   * Where the figure's feet are drawn in this frame, world units: the middle of the drawn feet across, mirrored with the sprite, and the frame's own sole down
   * (soleOf is the idle frame's). feetOf reads the sheet's own pixels: a kit sheet shown at its native size is 3/4 of an art pixel a sheet pixel times its fit
   * (06.12). Her contact shadow sits here; the pool of a light she holds takes the sheet's standing sole (standingSole).
   * While a gait's sheet shows, the row is the one she stands on (gaitRow): in a flight both feet are in the air, and the ground under her is not.
   */
  drawnSole(p: Phaser.GameObjects.Sprite): [number, number] {
    const [sx] = this.soleOf(p);
    const feet = this.feetOf(p);
    const off = feet.x * Math.abs(p.scaleX) * (p.flipX ? -1 : 1);
    const row = this.gaitRow(p);
    if (row !== undefined) return [sx + off, row];
    return [sx + off, worldRow(p, p.frame.cutHeight, feet.sole.get(String(p.frame.name)) ?? this.soleRow(p))];
  }

  /**
   * The ground's row under her while a gait's sheet shows (jog, slow walk, run, sneak), world units: the row her feet stand on when she stops, in this view. Her ring, her contact patch
   * and her shadow lie on it, so none of them follows a foot in the air or the walk's bob, and none jumps as she sets off or stops. undefined on every other sheet: there the frame's
   * own sole stands.
   */
  private gaitRow(p: Phaser.GameObjects.Sprite): number | undefined {
    const below = p === this.world.player ? this.world.gaitBelow?.() : undefined;
    return below === undefined ? undefined : p.y + below;
  }

  /** Where the cast layer lays her shadow's near edge while a gait's sheet shows (`Caster.ground`): under her, on the standing feet's lowest drawn row. undefined on every other sheet. */
  gaitGround(p: Phaser.GameObjects.Sprite): [number, number] | undefined {
    const row = this.gaitRow(p);
    return row === undefined ? undefined : [p.x, row - (SOLE_BELOW_BOTTOM / p.frame.cutHeight) * p.displayHeight];
  }

  /**
   * Where the pool of a light she holds lies, world units: drawnSole across, and down the sheet's standing sole (standSole, one per facing), held while she walks so the
   * pool does not bob with her steps (heldPoolAt).
   */
  standingSole(p: Phaser.GameObjects.Sprite): [number, number] {
    const [sx] = this.soleOf(p);
    const feet = this.feetOf(p);
    return [sx + feet.x * Math.abs(p.scaleX) * (p.flipX ? -1 : 1), worldRow(p, p.frame.cutHeight, feet.stand)];
  }

  /**
   * The world row the figure sorts by: her drawn feet standing, the same row the scene gives her depth (world.ts sortPlayer). What the land's pixels are compared with;
   * soleOf stands about 18 art px over it on a kit sheet, and stays where the glow is centred (it shows on open ground too). The see-through's soft round is not hung
   * from this row but from her drawn sole (windowMiddle).
   */
  private sortFoot(p: Phaser.GameObjects.Sprite): number {
    return Math.min(p.y + feetBelow(p), this.world.sortCap ?? Infinity);
  }

  /** The row the see-through window has its middle on, half her height over her drawn sole: the row she sorts by is lifted beside a trunk, and a window hung from it lay up to 15 art px over her. */
  private windowMiddle(p: Phaser.GameObjects.Sprite): number {
    return p.y + feetBelow(p) - (SEE_LOCAL.figH * this.figScale(p)) / 2 / ART;
  }

  /** Where the figure's drawn sole is, in world units: the middle of the frame across, the sole's row down. */
  private soleOf(p: Phaser.GameObjects.Sprite): [number, number] {
    return [p.x + (0.5 - p.originX) * p.displayWidth, worldRow(p, p.frame.cutHeight, this.soleRow(p))];
  }

  /** The row of her sheet's cell `soleOf` stands on (figure-cell.ts). */
  private soleRow(p: Phaser.GameObjects.Sprite): number {
    return glowRow(p.frame.cutHeight, () => standingRows(p.texture));
  }

  /**
   * Where the drawn feet sit, read once per texture key from the sheet: across, the median over its frames of the middle of the lowest three
   * rows (art pixels from the frame's middle); down, each frame's own lowest row (the walk's frames stand 85 to 100 rows down the frame).
   */
  private feetOf(p: Phaser.GameObjects.Sprite): { x: number; sole: Map<string, number>; stand: number } {
    const key = p.texture.key;
    const known = this.feetOff.get(key);
    if (known) return known;
    const tex = p.texture;
    const names = tex.getFrameNames().filter((n) => n !== '__BASE');
    const img = tex.getSourceImage() as CanvasImageSource & { width: number; height: number };
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0);
    const px = ctx.getImageData(0, 0, c.width, c.height).data;
    const fr = names.map((n) => tex.get(n));
    const w = fr[0]?.cutWidth ?? 128;
    const h = fr[0]?.cutHeight ?? 128;
    const at = (f: number, x: number, y: number): number => px[((fr[f]!.cutY + y) * c.width + fr[f]!.cutX + x) * 4 + 3] ?? 0;
    const sole = new Map<string, number>();
    names.forEach((n, f) => sole.set(n, bottomRow(f, w, h, at) + SOLE_BELOW_BOTTOM));
    const out = { x: feetOffset(fr.length, w, h, at), sole, stand: standSole([...sole.values()]) };
    this.feetOff.set(key, out);
    return out;
  }

  /**
   * The scale of the figure as this scene draws it against FIG_REF_ROWS: the median over the race's facing-down walk sheet's frames of the rows from the
   * highest to the lowest opaque pixel, in art pixels, read once a session (not the current texture, so a turn or a step never resizes the window). The rows are taken at that
   * sheet's own scale: at the scale of the sheet she happened to play at the first read, any standing or walking clip (the human's from the front are shown at 0.698) made the window two thirds of her, ending at her neck.
   */
  private figScale(p: Phaser.GameObjects.Sprite): number {
    if (this.figK > 0) return this.figK;
    const own = this.bundle.races[this.session?.state.player.race ?? '']?.sprite ?? '';
    const tex = this.world.textures.exists(own) ? this.world.textures.get(own) : p.texture;
    const names = tex.getFrameNames().filter((n) => n !== '__BASE');
    const img = tex.getSourceImage() as CanvasImageSource & { width: number; height: number };
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0);
    const px = ctx.getImageData(0, 0, c.width, c.height).data;
    const rows: number[] = [];
    const apf = baseScale(tex.key) * ART;
    for (const n of names) {
      const f = tex.get(n);
      let top = -1;
      let bot = -1;
      for (let y = 0; y < f.cutHeight; y++) {
        let any = false;
        for (let x = 0; x < f.cutWidth && !any; x++) any = (px[((f.cutY + y) * c.width + f.cutX + x) * 4 + 3] ?? 0) > 0;
        if (any) {
          if (top < 0) top = y;
          bot = y;
        }
      }
      if (top >= 0) rows.push(bot - top + 1);
    }
    this.figK = rows.length ? (median(rows) * apf) / FIG_REF_ROWS : 1;
    return this.figK;
  }

  /**
   * Her silhouette's points (figPts): the drawing she stands in the way she faces, whatever she does there, for a stride's leg and a raised axe are not where she is lost. A race's own walk sheet is another
   * body than the one shown, on one leg in its first pose: counted by it, a crown over 0.69 of her head covered 0.48 (754,1556). Only a look with no stand of its own is read from its own walk sheet, in the
   * pose it rests in. A drawing is read once; which one is asked when she turns or another sheet plays, and each time while no stand is here, for it may still be loading.
   */
  private readBody(p: Phaser.GameObjects.Sprite): void {
    const s = this.session;
    const facing = s?.facing ?? '';
    if (this.bodyFor.sheet === p.texture.key && this.bodyFor.facing === facing) return;
    const { textures } = this.world;
    const stand = s && this.world.restStand(s)?.key;
    this.bodyFor.sheet = stand ? p.texture.key : '';
    this.bodyFor.facing = facing;
    const key = stand ?? (s ? walkLookSheet(this.bundle, s.state as PublicState, window.location.search) : '');
    const tex = textures.exists(key) ? textures.get(key) : p.texture;
    let pts = this.bodies.get(tex.key);
    if (!pts) {
      const f = tex.get(standingFrame(this.bundle.sprites[tex.key], BASE_FRAME));
      const [w, h] = [f.cutWidth, f.cutHeight];
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(tex.getSourceImage() as CanvasImageSource, f.cutX, f.cutY, w, h, 0, 0, w, h);
      pts = silhouettePoints(ctx.getImageData(0, 0, w, h).data, w, { x: 0, y: 0, w, h }, SEE_SAMPLE, baseScale(tex.key) * ART);
      this.bodies.set(tex.key, pts);
    }
    if (pts === this.figPts) return;
    this.figPts = pts;
    this.figTop = pts.reduce((a, q) => Math.max(a, q[1]), 0);
    this.shareOf = { key: '', k: 1 };
  }

  /** How tall the sheet she plays draws her against her points (see-marks.ts), by the rows of its standing frame, which feetBelow has read already: worked out when the sheet changes. */
  private figShare(p: Phaser.GameObjects.Sprite): number {
    const key = p.texture.key;
    if (this.shareOf.key !== key) this.shareOf = { key, k: drawnShare(standingTall(key, p.texture) * ART, this.figTop) };
    return this.shareOf.k;
  }

  /** The ground plate's pixels (read once), for the edge and the contact patch. */
  private plate(): { w: number; h: number; px: Uint8ClampedArray } {
    if (this.tiles) return this.streamPlate();
    if (!this.edgeGround) {
      const img = this.world.textures.get('painted:ground').getSourceImage() as CanvasImageSource & { width: number; height: number };
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(img, 0, 0);
      this.edgeGround = { w: c.width, h: c.height, px: ctx.getImageData(0, 0, c.width, c.height).data };
    }
    return this.edgeGround;
  }

  /**
   * A streamed land's plate for the figure's reads (edge, contact): a whole-scene array whose units are filled from each unit's ground as it is resident, grey elsewhere. It is
   * the scene's size on the CPU (17.8 MB for the valley block) but holds no texture; a unit's pixels are read from its image once, when first wanted.
   */
  private streamPlate(): { w: number; h: number; px: Uint8ClampedArray } {
    const { width, height } = this.scene;
    if (!this.edgeGround) {
      const px = new Uint8ClampedArray(width * height * 4);
      px.fill(128);
      this.edgeGround = { w: width, h: height, px };
    }
    const g = this.edgeGround;
    const st = this.stream;
    const textures = this.world.textures;
    for (const u of this.tiles!.units) {
      const k = `${u.ux},${u.uy}`;
      if (this.unitPlate.has(k) || !st?.isLit(u)) continue;
      const key = layerKey(u, 'ground');
      if (!textures.exists(key)) continue;
      const c = document.createElement('canvas');
      c.width = u.w;
      c.height = u.h;
      const ctx = c.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(textures.get(key).getSourceImage() as CanvasImageSource, 0, 0);
      const data = ctx.getImageData(0, 0, u.w, u.h).data;
      for (let r = 0; r < u.h; r++) g.px.set(data.subarray(r * u.w * 4, (r + 1) * u.w * 4), ((u.y + r) * width + u.x) * 4);
      this.unitPlate.set(k, { x: u.x, y: u.y, w: u.w, h: u.h, px: data });
    }
    return g;
  }

  /** The strength the ground under (fx, fy) wants: the band under the feet against the median L* of the ring one figure height round. */
  private contactWant(fx: number, fy: number): number {
    const cfg = this.contactCfg;
    const { w, h, px } = this.plate();
    let r = 0, g = 0, b = 0, l = 0, n = 0;
    for (let y = Math.max(0, Math.round(fy) - 2); y <= Math.min(h - 1, Math.round(fy) + 1); y++) {
      for (let x = Math.max(0, Math.round(fx) - 4); x <= Math.min(w - 1, Math.round(fx) + 4); x++) {
        const i = (y * w + x) * 4;
        r += px[i]!; g += px[i + 1]!; b += px[i + 2]!; l += lstar(px[i]!, px[i + 1]!, px[i + 2]!); n++;
      }
    }
    if (!n) return 0;
    const ring: number[] = [];
    for (let y = Math.max(0, Math.round(fy) - CONTACT_RING); y <= Math.min(h - 1, Math.round(fy) + CONTACT_RING); y += 3) {
      for (let x = Math.max(0, Math.round(fx) - CONTACT_RING); x <= Math.min(w - 1, Math.round(fx) + CONTACT_RING); x += 3) {
        if ((x - fx) ** 2 + (y - fy) ** 2 > CONTACT_RING * CONTACT_RING) continue;
        const i = (y * w + x) * 4;
        ring.push(lstar(px[i]!, px[i + 1]!, px[i + 2]!));
      }
    }
    return aimAlpha([r / n, g / n, b / n], l / n, median(ring), cfg.tint!, { aim: cfg.aim!, skip: cfg.skip!, max: cfg.alpha!, cover: cfg.cover! });
  }

  /**
   * The contact patch: one ellipse of art pixels under the sole, multiplied in, on the art grid. Centred on the drawn feet (the offset read from
   * the sheet), its strength follows the ground (`contactWant`) and eases toward it so it never pops while walking.
   */
  private stepContact(delta: number): void {
    const w = this.world;
    const p = w.player;
    const cfg = this.contactCfg;
    const key = `painted:contact-${cfg.rx}-${cfg.ry}`;
    if (!this.contact || this.contact.texture.key !== key) {
      const rx = cfg.rx!, ry = cfg.ry!;
      if (!w.textures.exists(key)) {
        const tex = w.textures.createCanvas(key, 2 * rx + 1, 2 * ry + 1) as Phaser.Textures.CanvasTexture;
        tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
        const ctx = tex.getContext();
        ctx.fillStyle = '#ffffff';
        for (let y = -ry; y <= ry; y++) for (let x = -rx; x <= rx; x++) if ((x / (rx + 0.5)) ** 2 + (y / (ry + 0.5)) ** 2 <= 1) ctx.fillRect(x + rx, y + ry, 1, 1);
        tex.refresh();
      }
      if (!this.contact) {
        this.contact = w.add.image(0, 0, key).setOrigin(0.5).setScale(1 / ART).setBlendMode(Phaser.BlendModes.MULTIPLY);
        w.noCast.add(this.contact);
      } else this.contact.setTexture(key);
    }
    const [fx, sy] = this.shadeFoot(p);
    const ax = Math.round(fx * ART), ay = Math.round(sy * ART);
    // where a trial's deep grass cuts the feet they are not seen, nor is what lies under them: asked of the blades that cut, for at a patch's rim the sole itself stands outside it
    const deep = !!this.blades?.edge?.deep;
    if (cfg.adapt) {
      const foot = `${ax},${ay},${deep},${cfg.alpha},${cfg.aim},${cfg.skip},${cfg.cover}`;
      if (foot !== this.contactFoot) {
        this.contactFoot = foot;
        this.contactTarget = deep ? 0 : this.contactWant(ax - this.x0 * 64, ay - this.y0 * 64);
      }
      this.contactA = easeAlpha(this.contactA, this.contactTarget, delta);
    } else this.contactA = deep ? 0 : cfg.alpha!;
    this.contact.setTint(cfg.tint).setAlpha(this.contactA);
    // the patch's middle `dy` art pixels under the sole row, snapped to the art grid
    this.contact.setPosition(ax / ART, (ay + cfg.dy!) / ART).setDepth(p.depth - 0.6).setVisible(this.contactOn && p.visible && this.contactA > 0.004 && !w.herPoolContact);
  }

  /** The picture of the ground circle for this look, made once per size (a canvas of art pixels, one texel one art pixel); returns its key. */
  private circleTexture(): string {
    const w = this.world;
    const look = this.circleLook;
    const key = circleKey(look.rx, look.ry);
    if (!w.textures.exists(key)) {
      const tex = w.textures.createCanvas(key, 2 * look.rx + 1, 2 * look.ry + 1) as Phaser.Textures.CanvasTexture;
      tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
      const ctx = tex.getContext();
      ctx.fillStyle = '#ffffff';
      for (let y = -look.ry; y <= look.ry; y++) for (let x = -look.rx; x <= look.rx; x++) if (insideCircle(x, y, look.rx, look.ry)) ctx.fillRect(x + look.rx, y + look.ry, 1, 1);
      tex.refresh();
    }
    return key;
  }

  /** Lays one ground circle (an image from circleTexture) centred on a figure's drawn sole (world units), at its own north edge in the order of who covers whom; `foot` is the row the figure itself sorts by. */
  private layCircle(img: Phaser.GameObjects.Image, key: string, x: number, sole: number, foot: number, visible: boolean): void {
    const look = this.circleLook;
    if (img.texture.key !== key) img.setTexture(key);
    const grey = (look.grey << 16) | (look.grey << 8) | look.grey;
    const ax = Math.round(x * ART), ay = Math.round(sole * ART);
    img.setTint(grey).setAlpha(look.alpha).setLighting(look.lit);
    img.setPosition(ax / ART, ay / ART).setDepth(circleDepth(Math.min(ay / ART, foot), look.ry, ART)).setVisible(look.on && visible);
  }

  /**
   * The ground circle (ground-circle.ts, #1446): one flat grey ellipse of art pixels centred on each person figure's drawn feet, on the art grid, with one alpha. A marker beside the cast shadow and the night pool, not
   * instead of them. It lies on the ground: its depth is its own north edge (circleDepth), so the figure is drawn over it and whatever stands in front of it, a tree included, is drawn over it too. Drawn with the
   * normal blend, so the day and the night's light read it as they read the ground under it. Not cast on (noCast). Hers (the figure's own drawn feet, drawnSole) and the town people's (stepFolkCircles) are one module.
   * Creatures are not named in the owner's word and have none.
   */
  private stepCircle(): void {
    const w = this.world;
    const p = w.player;
    const key = this.circleTexture();
    if (!this.circle) {
      this.circle = w.add.image(0, 0, key).setOrigin(0.5).setScale(1 / ART);
      w.noCast.add(this.circle);
    }
    const [fx, sy] = this.shadeFoot(p);
    this.layCircle(this.circle, key, fx, sy, p.depth, p.visible);
    this.stepFolkCircles(key);
  }

  /** The town people's circles: one under each person the scene holds (`people`, as their edge), at the drawn sole under their ground point; one a person the scene no longer holds leaves nothing behind. */
  private stepFolkCircles(key: string): void {
    const w = this.world;
    const people = w.people ?? [];
    for (const [person, img] of this.folkCircle) {
      if (people.includes(person) && person.scene) continue;
      img.destroy();
      this.folkCircle.delete(person);
    }
    for (const person of people) {
      let img = this.folkCircle.get(person);
      if (!img) {
        img = w.add.image(0, 0, key).setOrigin(0.5).setScale(1 / ART);
        w.noCast.add(img);
        this.folkCircle.set(person, img);
      }
      this.layCircle(img, key, person.x, person.y + feetBelow(person), person.depth, person.visible);
    }
  }

  /**
   * The halo: one soft round glow about the figure, a little wider than the see-through window, its colour, blend and strength the race's (painted-halo.json),
   * its strength rising as the table's light falls (one smoothstep of how dark the table is). It is drawn above the lantern's layers with the
   * figure's own pixels cut out of it, so the ring never swallows it and the figure is never veiled. The see-through window is untouched.
   */
  private stepHalo(): void {
    const w = this.world;
    const p = w.player;
    const race = this.raceOverride || this.session?.state?.player?.race || 'core/elf';
    const spec = (haloData.races as Record<string, { colour: number[]; day: number; dim: number; night: number; window: number; blend: string } | null>)[race];
    const l = this.lit;
    if (!spec || !l) {
      this.halo?.setVisible(false);
      return;
    }
    const key = 'painted:halo';
    if (!w.textures.exists(key)) {
      const { w: hw, h: hh, core } = haloData.shape;
      const tex = w.textures.createCanvas(key, hw, hh) as Phaser.Textures.CanvasTexture;
      const ctx = tex.getContext();
      const im = ctx.createImageData(hw, hh);
      for (let y = 0; y < hh; y++) {
        for (let x = 0; x < hw; x++) {
          const q = Math.hypot((x + 0.5 - hw / 2) / (hw / 2), (y + 0.5 - hh / 2) / (hh / 2));
          const t = q <= core ? 1 : q >= 1 ? 0 : (1 - q) / (1 - core);
          const i = (y * hw + x) * 4;
          im.data[i] = im.data[i + 1] = im.data[i + 2] = 255;
          im.data[i + 3] = Math.round(t * t * (3 - 2 * t) * 255);
        }
      }
      ctx.putImageData(im, 0, 0);
      tex.refresh();
    }
    if (!this.halo) {
      this.halo = w.add.image(0, 0, key).setOrigin(0.5).setScale(1 / ART);
      w.noCast.add(this.halo);
      // the figure's own pixels are cut out of the glow. The mask is a copy of her frame placed in the glow's own pixels and seen through a camera that moves and
      // zooms nothing, as the see-through masks are (a mask of the figure itself is seen through the game camera, which carries it off the glow's frame and cuts nothing)
      this.halo.enableFilters();
      this.haloCut = new Phaser.GameObjects.Sprite(w, 0, 0, p.texture.key, p.frame.name);
      this.seeCam ??= new Phaser.Cameras.Scene2D.Camera(0, 0, 8192, 8192).setScene(w, false);
      this.halo.filters?.internal.addMask(this.haloCut, true, this.seeCam, 'local');
    }
    const luma = (c: readonly number[]): number => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
    const lightNow = luma([l.amb[0] + l.sun[0] * l.elev, l.amb[1] + l.sun[1] * l.elev, l.amb[2] + l.sun[2] * l.elev]);
    const dark = Math.max(0, Math.min(1, 1 - lightNow / haloData.ref));
    const u = Math.max(0, Math.min(1, (dark - haloData.from) / (haloData.to - haloData.from)));
    const sunL = luma([l.sun[0] * l.elev, l.sun[1] * l.elev, l.sun[2] * l.elev]);
    const out = 1 - Math.max(0, Math.min(1, sunL / haloData.sunOut));
    const dim = spec.day + (spec.dim - spec.day) * u * u * (3 - 2 * u);
    // behind a tall thing the window is open and the glow is what shows in it: the race's own extra strength, as far as the window is open
    const strength = dim + (spec.night - dim) * out + spec.window * this.seeAmount;
    const [sx, sy] = this.soleOf(p);
    const fk = this.figScale(p);
    const hx = sx, hy = sy - (SEE_LOCAL.figH * fk) / 2 / ART;
    // her frame in the glow's pixels: one pixel of the glow is fk / ART of the world, so her sprite is drawn ART / fk times larger and at her offset from the glow's middle
    const to = ART / fk;
    const cut = this.haloCut!;
    cut.setTexture(p.texture.key, p.frame.name).setFlipX(p.flipX).setOrigin(p.originX, p.originY).setScale(p.scaleX * to, p.scaleY * to).setPosition(haloData.shape.w / 2 + (p.x - hx) * to, haloData.shape.h / 2 + (p.y - hy) * to);
    // only what is drawn of her is cut out of the glow: a wall's base or a fall crops her (and the grass masks her, grassCut), and the glow has no hole where she is hidden
    const crop = p.isCropped ? (p as unknown as { _crop: { x: number; y: number; width: number; height: number } })._crop : undefined;
    if (crop) cut.setCrop(crop.x, crop.y, crop.width, crop.height);
    else if (cut.isCropped) cut.setCrop();
    this.halo
      .setTint(packRgb(spec.colour.map((c) => c / 255)))
      .setBlendMode(spec.blend === 'add' ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL)
      .setAlpha(strength)
      .setScale(fk / ART)
      .setPosition(hx, hy)
      .setDepth(9650)
      .setVisible(p.visible && strength > 0.004);
  }

  /**
   * See-through: an object drawn in front of the figure (deeper than it) whose own opaque pixels cover at least `SEE_THROUGH.cover` of the
   * points sampled on the figure's drawn silhouette is thinned round the figure's middle only (SEE_LOCAL: a soft round mask on the sprite), and comes back whole when
   * the figure leaves. It opens only while what stands before her hides her (see-hidden.ts): a crown over her legs stays whole. Five pieces with a square cut side open also when that side crosses her (see-cut-side.ts). One way for every object; read from the objects' own sheet, so a crown's empty corner never thins it.
   */
  /** The woods' trees and stones show once the ground under their foot is in, and until a restore clears them (a streamed land's unit comes in as the player nears it). */
  private stepWoods(): void {
    const stream = this.stream;
    this.woods?.step((sx, sy) => {
      if (!stream) return true;
      const u = stream.unitAt([sx, sy]);
      return !!u && stream.isLit(u);
    }, this.cleared);
  }

  /** A piece's depth, and its mesh's (a bush sinks under her and comes back: the sprite and the mesh sort the same). */
  private setPieceDepth(spr: Phaser.GameObjects.Sprite, d: number): void {
    spr.setDepth(d);
    this.meshes.get(spr)?.setDepth(d);
  }

  /**
   * What stands over a thing drawn at `depth`, asked over `pts` (world px): the painting's pieces, the woods' trees and the kit's `kit`. Undefined where they hide less than a
   * third of the points; `leaves` where walls and stones alone (no grown kind, bushes and crowns are leaves) hide less than a third (ground-halo.ts draws the halo through leaves, and not through a wall). 'unread': a body's picture is being read (maskSoon).
   */
  coverOf(pts: readonly (readonly [number, number])[], depth: number, kit: readonly Phaser.GameObjects.Sprite[], bodies: Iterable<Phaser.GameObjects.Image | Phaser.GameObjects.Sprite> = []): { depth: number; leaves: boolean } | 'unread' | undefined {
    this.unread = false;
    const under = new Set<number>();
    const solid = new Set<number>();
    let front = -Infinity;
    const mark = (k: number, at: number): void => {
      under.add(k);
      front = Math.max(front, at);
    };
    const box = pointBox(pts);
    for (const spr of kit) markStanding({ mark: (k: number) => mark(k, spr.depth), marked: () => false }, pts, box, depth, [spr], this.maskSoon);
    // what stands and is no leaves (a rock, a house, a lamp's post, a person, an animal) hides as a wall does
    for (const spr of bodies) markStanding({ mark: (k: number) => { mark(k, spr.depth); solid.add(k); }, marked: () => false }, pts, box, depth, [spr], this.maskSoon);
    if (this.unread) return 'unread';
    // a piece drawn row by row (painted-stand-draw.ts) keeps its own sprite under her: what stands in front are its rectangles, asked for on their own
    const [ox, oy] = this.origin;
    const land = pts.map(([x, y]) => [(x - ox) * ART, (y - oy) * ART] as const);
    for (const { o, spr } of this.stand?.shown() ?? []) {
      if (!spr.visible || spr.alpha <= 0) continue;
      const at = this.stand!.depthOf(o.i) ?? spr.depth;
      const grown = GROWN.has((spr.getData('kind') as string | undefined) ?? '');
      this.stand!.covered(o.i, land, depth, {
        mark: (k) => {
          mark(k, at);
          if (!grown) solid.add(k);
        },
      });
    }
    const woods = this.woods?.sprites ?? [];
    for (let k = 0; k < this.sprites.length + woods.length; k++) {
      const o = k < this.sprites.length ? this.spriteObj[k]! : undefined;
      const s = o ? this.sprites[k]! : woods[k - this.sprites.length]!;
      if (!s.visible || s.alpha <= 0 || s.depth <= depth) continue;
      const [ow, oh] = o ? [o.w, o.h] : this.woods!.sizeOf(s);
      const left = s.x - s.displayWidth * s.originX;
      const top = s.y - s.displayHeight * s.originY;
      if (!boxReaches(box, left, top, ow, oh, ART)) continue;
      // the woods' sprites are trees and fallen stones: a stone is solid
      const hard = o ? !GROWN.has(o.kind) : this.woods!.lies(s as Phaser.GameObjects.Sprite);
      pts.forEach(([px, py], q) => {
        const across = Math.floor((px - left) * ART);
        const down = Math.floor((py - top) * ART);
        if (across < 0 || down < 0 || across >= ow || down >= oh) return;
        const lx = s.flipX ? ow - 1 - across : across;
        if ((o ? this.alphaAt(o, down, lx) : this.woods!.alphaAt(s, down, lx)) === 0) return;
        mark(q, s.depth);
        if (hard) solid.add(q);
      });
    }
    return under.size * 3 >= pts.length ? { depth: front, leaves: solid.size * 3 < pts.length } : undefined;
  }

  private stepSeeThrough(delta: number): void {
    this.seeAmount = 0;
    const sprites = this.sprites;
    if (!this.seeThrough) {
      for (const s of [...this.seeMasks.keys()]) this.dropSeeMask(s);
      for (const { o } of this.stand?.shown() ?? []) this.stand!.see(o.i, false);
      this.standSee.clear();
      return;
    }
    if (!this.hasAlpha()) return;
    const p = this.world.player;
    const [sx] = this.soleOf(p);
    // her body: the points sampled on her drawn silhouette (readBody), from her lowest drawn row up to the head
    const fk = this.figScale(p);
    const flip = p.flipX ? -1 : 1;
    this.readBody(p);
    const pts = figurePoints(this.figPts, sx, p.y + feetBelow(p), flip, ART, this.figShare(p), this.seePoints);
    // the middle of the body, where the mask is deepest
    const mx = sx;
    const my = this.windowMiddle(p);
    // the box her sampled points lie in: a piece whose frame it cannot reach skips the per-point test (see-box.ts: the same answer, 0 points)
    const box = pointBox(pts);
    // what the kit's standing things hide of her counts (see-marks.ts); its bushes, plants and stones keep all they have, a tree one can fell opens (stepSeeTrees)
    if (this.world.nodes) markStanding(this.hidden, pts, box, p.depth, this.world.nodes.values(), this.readMask);
    // for the pieces cut along a square side: her body as drawn (see-cut-side.ts)
    const body = drawnBody(sx, p.y + feetBelow(p), fk, ART);
    // the painting's pieces, then the woods' trees (their own alpha, their own foot as the sprite's origin)
    const woods = this.woods?.sprites ?? [];
    for (let k = 0; k < sprites.length + woods.length; k++) {
      const piece = k < sprites.length;
      const s = piece ? sprites[k]! : woods[k - sprites.length]!;
      let want = 0;
      const o = piece ? this.spriteObj[k]! : undefined;
      const size = o ? undefined : this.woods!.sizeOf(s);
      const ow = o ? o.w : size![0];
      const oh = o ? o.h : size![1];
      const left = s.x - s.displayWidth * s.originX;
      const top = s.y - s.displayHeight * s.originY;
      const cut = o && this.cutSides.get(o.i);
      const touches = boxReaches(box, left, top, ow, oh, ART) || (!!cut && boxReaches(body, left, top, ow, oh, ART));
      if (touches && s.visible && s.alpha > 0 && s.depth > p.depth) {
        let n = 0;
        for (let q = 0; q < pts.length; q++) {
          const [px, py] = pts[q]!;
          let lx = Math.floor((px - left) * ART);
          const ly = Math.floor((py - top) * ART);
          if (lx < 0 || ly < 0 || lx >= ow || ly >= oh) continue;
          if (s.flipX) lx = ow - 1 - lx;
          if ((o ? this.alphaAt(o, ly, lx) : this.woods!.alphaAt(s, ly, lx)) > 0) {
            n++;
            this.hidden.mark(q);
          }
        }
        // a piece cut from the painting along a square side opens also once that side crosses her, until she leaves it (see-cut-side.ts)
        // a leaning piece's frame is wider than its art by the lean on each side: the line stands at the art's edge
        if ((n >= SEE_THROUGH.cover && this.hidden.now) || (cut && cutWindow(cut, this.seeMasks.has(s), body, left + (s.displayWidth - ow / ART) / 2, top, ow, ART))) want = 1;
      }
      let m = this.seeMasks.get(s);
      if (!m) {
        if (want === 0) continue;
        // a piece cut along a square side keeps the window over the whole body: one ending at the waist would leave the straight side cutting the legs
        m = this.addSeeMask(s, o && this.cutSides.has(o.i) ? 'body' : windowSort(o ? o.kind : this.woods!.windowKind(s), o === undefined ? undefined : this.notStone.get(o.i)));
        if (!m) continue;
      }
      const step = delta / windowMs(m.sort, SEE_LOCAL.ms);
      m.k = want > m.k ? Math.min(want, m.k + step) : Math.max(want, m.k - step);
      this.seeAmount = Math.max(this.seeAmount, m.k);
      if (m.k <= 0 && want === 0) {
        this.dropSeeMask(s);
        continue;
      }
      // the figure's middle in the sprite's own frame, in art pixels (the mask is drawn in the frame's pixels; the frame is the sprite unflipped)
      let lx = (mx - left) * ART;
      const ly = (my - top) * ART;
      // scene sprites are never mirrored in this file (flipX is the figure's and the animal's), so this line has not been exercised
      if (s.flipX) lx = s.displayWidth * ART - lx;
      this.seeMaskAt(m, lx + m.padX, ly + m.padY, this.fadeOf(m.sort) * m.k);
    }
    this.stepSeeTrees(delta, pts, box, mx, my);
    this.stepSeeStand(delta, pts, mx, my);
  }

  /** the frame size each opened tree's filter was made for (stepSeeTrees) */
  private readonly seeTreeSize = new WeakMap<Phaser.GameObjects.Sprite, string>();

  /**
   * See-through for a tree one can fell (a kit sprite, not a piece of the painting): the same window as a painted crown's, behind the same question. A blow leans and shakes the sprite, and the mask is
   * placed in the frame anew each step, so the window stays on her. A stage of another size (felled, a sapling) drops the mask: its filter was made for the old frame.
   */
  private stepSeeTrees(delta: number, pts: readonly (readonly [number, number])[], box: PointBox, mx: number, my: number): void {
    const p = this.world.player;
    for (const s of this.world.fellTrees ?? []) {
      let m = this.seeMasks.get(s);
      const size = `${s.width}x${s.height}`;
      if (m && this.seeTreeSize.get(s) !== size) {
        this.dropSeeMask(s);
        m = undefined;
      }
      const want = this.hidden.now && pointsUnder(s, pts, box, p.depth, this.readMask) >= SEE_THROUGH.cover ? 1 : 0;
      if (!m) {
        if (want === 0) continue;
        m = this.addSeeMask(s, 'leaves');
        if (!m) continue;
        this.seeTreeSize.set(s, size);
      }
      const step = delta / windowMs(m.sort, SEE_LOCAL.ms);
      m.k = want > m.k ? Math.min(want, m.k + step) : Math.max(want, m.k - step);
      this.seeAmount = Math.max(this.seeAmount, m.k);
      if (m.k <= 0 && want === 0) {
        this.dropSeeMask(s);
        continue;
      }
      const at = inFrame(s, mx, my, ART);
      if (m.img.scaleX !== at.scale) m.img.setScale(at.scale);
      this.seeMaskAt(m, at.x + m.padX, at.y + m.padY, this.fadeOf(m.sort) * m.k);
    }
  }

  /**
   * See-through for a piece drawn row by row (painted-stand-draw.ts): its own sprite lies under her, so what hides her is its rectangles in front of her. When enough of
   * her lies under their pixels, those the soft round reaches are thinned by it, easing in and out as the whole pieces do; the sprite behind them sinks out of the way (see()).
   */
  private stepSeeStand(delta: number, pts: readonly (readonly [number, number])[], mx: number, my: number): void {
    const stand = this.stand;
    if (!stand) return;
    const p = this.world.player;
    const [ox, oy] = this.origin;
    const land = this.seeLand;
    for (let i = 0; i < pts.length; i++) {
      const from = pts[i]!;
      const to = land[i] ?? (land[i] = [0, 0]);
      to[0] = (from[0] - ox) * ART;
      to[1] = (from[1] - oy) * ART;
    }
    land.length = pts.length;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (let i = 0; i < land.length; i++) {
      const at = land[i]!;
      x0 = Math.min(x0, at[0]);
      y0 = Math.min(y0, at[1]);
      x1 = Math.max(x1, at[0]);
      y1 = Math.max(y1, at[1]);
    }
    const dims = this.seeDims();
    for (const { o, spr, imgs } of stand.shown()) {
      // a piece whose box holds none of her points covers none of them: its pixels are not asked
      const near = x1 >= o.x0 && x0 < o.x0 + o.w && y1 >= o.y0 && y0 < o.y0 + o.h;
      const want = near && spr.visible && spr.alpha > 0 && p.visible && stand.covered(o.i, land, p.depth, this.hidden) >= SEE_THROUGH.cover && this.hidden.now ? 1 : 0;
      const had = this.standSee.get(o.i) ?? 0;
      if (had === 0 && want === 0) continue;
      const sort = windowSort(spr.getData('kind') as string | undefined, this.notStone.get(o.i));
      const step = delta / windowMs(sort, SEE_LOCAL.ms);
      const k = want > had ? Math.min(want, had + step) : Math.max(want, had - step);
      if (had === 0 && k === 0) continue;
      this.standSee.set(o.i, k);
      this.seeAmount = Math.max(this.seeAmount, k);
      // only the rectangles the window thins carry a mask (a filter each); one that ends at the waist stops above the sole, and a piece with none of them in it stays its own sprite
      const low = my + windowReach(sort, SEE_LOCAL.figH * (this.figK || 1), dims.h / 2) / ART;
      const thinned = (im: Phaser.GameObjects.Image): boolean => k > 0 && im.depth > p.depth && im.y < low && im.y + im.displayHeight > my - dims.h / 2 / ART
        && Math.abs(im.x + im.displayWidth / 2 - mx) * ART < (im.width + dims.w) / 2;
      stand.see(o.i, imgs.some(thinned));
      for (const im of imgs) {
        const reached = thinned(im);
        let m = this.seeMasks.get(im);
        if (!reached) {
          if (m) this.dropSeeMask(im);
          continue;
        }
        m ??= this.addSeeMask(im, sort);
        if (!m) continue;
        m.k = k;
        this.seeMaskAt(m, (mx - im.x) * ART + m.padX, (my - im.y) * ART + m.padY, this.fadeOf(sort) * k);
      }
    }
  }

  /** The share of a thing its window takes where it is deepest: one number a sort (see-waist.ts), the picture itself stays whole in the middle. */
  private fadeOf(sort: WindowSort): number {
    return windowFade(sort, this.seeFade);
  }

  private seeKey(sort: WindowSort): string {
    return `painted:seemask:${sort}:${this.seeGrow}:${this.seeEdge}:${(this.figK || 1).toFixed(3)}`;
  }

  /** The mask's capsule as a texture of the sheet's pixels (made once a sort; behind stone, a house or a stall it ends at the waist, see-waist.ts): white, alpha 1 inside the figure grown by `seeGrow`, a straight ramp `seeEdge` wide to 0. */
  private seeDims(): { r: number; half: number; w: number; h: number } {
    const k = this.figK || 1;
    const r = (SEE_LOCAL.figW * k) / 2 + this.seeGrow;
    const half = (SEE_LOCAL.figH * k) / 2 + this.seeGrow;
    return { r, half, w: 2 * Math.ceil(r + this.seeEdge) + 2, h: 2 * Math.ceil(half + this.seeEdge) + 2 };
  }

  private seeTexture(sort: WindowSort): boolean {
    const w = this.world;
    if (w.textures.exists(this.seeKey(sort))) return true;
    const { r, half, w: tw, h: th } = this.seeDims();
    const tex = w.textures.createCanvas(this.seeKey(sort), tw, th);
    if (!tex) return false;
    const ctx = tex.getContext();
    const im = ctx.createImageData(tw, th);
    const seg = half - r;
    const body = SEE_LOCAL.figH * (this.figK || 1);
    for (let y = 0; y < th; y++) {
      const left = windowLeft(sort, rowHeight(y, th, body));
      for (let x = 0; x < tw; x++) {
        const dx = x + 0.5 - tw / 2;
        const dy = Math.max(0, Math.abs(y + 0.5 - th / 2) - seg);
        const d = Math.hypot(dx, dy) - r;
        const a = d <= 0 ? 1 : d >= this.seeEdge ? 0 : 1 - d / this.seeEdge;
        const i = (y * tw + x) * 4;
        im.data[i] = im.data[i + 1] = im.data[i + 2] = 255;
        im.data[i + 3] = Math.round(a * left * 255);
      }
    }
    ctx.putImageData(im, 0, 0);
    tex.refresh();
    return true;
  }

  /** The share of an object the mask takes, one art pixel apart from the figure's middle out to the edge of the round, read from the mask's own pixels (a rig's check of S2). */
  seeProfile(): number[] {
    if (!this.seeTexture('body')) return [];
    const src = this.world.textures.get(this.seeKey('body')).getSourceImage() as HTMLCanvasElement;
    const d = src.width;
    const row = src.getContext('2d')!.getImageData(0, Math.floor(src.height / 2), d, 1).data;
    const out: number[] = [];
    for (let x = Math.floor(d / 2); x < d; x++) out.push(((row[x * 4 + 3] ?? 0) / 255) * this.fadeOf('body'));
    return out;
  }

  /**
   * The opening in `o` for the night's light on the figure, whose bounds start at (bx, by): the see-through's own picture on the land's art px grid (cover-open.ts), from the moment it is
   * half open (one switch: the picture's alpha is read as it is, not times how far it has eased). undefined while it is whole or less than half open. The figure's middle is read as stepSeeThrough reads it.
   */
  openingIn(o: object, bx: number, by: number): { key: string; at: () => CoverOpening } | undefined {
    const m = this.seeMasks.get(o as Phaser.GameObjects.Sprite);
    if (!m || m.k < OPEN_FROM) return undefined;
    const cap = this.seeCapsule(m.sort);
    if (!cap) return undefined;
    const p = this.world.player;
    const [ox, oy] = this.origin;
    const i = openCell(bx, this.soleOf(p)[0], ox, cap.w, ART);
    const j = openCell(by, this.windowMiddle(p), oy, cap.h, ART);
    return { key: `${m.sort}${i},${j}`, at: () => ({ x: ox + i / ART, y: oy + j / ART, w: cap.w, h: cap.h, data: cap.data }) };
  }

  /** A mask for one sprite: a soft round of the sheet's pixels, the filter that multiplies the sprite by what the round does not cover. */
  private addSeeMask(s: Phaser.GameObjects.Sprite | Phaser.GameObjects.Image, sort: WindowSort): { img: Phaser.GameObjects.Image; ctrl: unknown; k: number; sort: WindowSort; padX: number; padY: number; x: number; y: number; a: number } | undefined {
    const w = this.world;
    if (!this.seeTexture(sort)) return undefined;
    // not on the display list: the filter draws it into its own texture and nothing else shows it
    const img = new Phaser.GameObjects.Image(w, 0, 0, this.seeKey(sort));
    s.enableFilters();
    const list = s.filters?.internal;
    if (!list) return undefined;
    // the mask is drawn in the sprite's own frame pixels, so it is seen through a camera that moves and zooms nothing (the game camera's zoom would carry it off the frame)
    this.seeCam ??= new Phaser.Cameras.Scene2D.Camera(0, 0, 8192, 8192).setScene(w, false);
    const ctrl = list.addMask(img, true, this.seeCam, 'local');
    const [padX, padY] = this.hold.has('nobucket4b') ? [0, 0] : bucketFilter(s);
    // the mask's picture is drawn again when the mask moved or faded (seeMaskAt), not every frame; its texture is one parked for this size when there is one
    (ctrl as unknown as MaskCtl).autoUpdate = this.hold.has('seemaskauto');
    this.seeCtlFit(ctrl, s);
    const m = { img, ctrl, k: 0, sort, padX, padY, x: Number.NaN, y: Number.NaN, a: Number.NaN };
    this.seeMasks.set(s, m);
    this.meshes.get(s as Phaser.GameObjects.Sprite)?.setSee(true);
    return m;
  }

  /**
   * The mask on her sprite along the grass's edge: per column of her frame, white from the topmost pixel of the blades standing there down (blades.edge, in land art px), so what covers her
   * body is the grass already drawn round her. Off while there is no edge, the figure is hidden, or a fall crops her (the wall's footing crop is a separate crop of the sprite and the two sit together).
   */
  private stepGrassCut(): void {
    const p = this.world.player;
    const e = this.blades?.edge;
    const hid = !!e?.deep;
    if (hid !== this.feetHid || p !== this.feetHidOf) {
      this.feetHid = hid;
      this.feetHidOf = p;
      const cast = this.world.cast?.of(p);
      if (cast) cast.feetHid = hid;
    }
    if (!e || !p.visible || this.world.falling) {
      this.grassCut(undefined);
      return;
    }
    const [ox, oy] = this.origin;
    this.grassCut((w, h) => {
      const sx = p.scaleX * ART;
      const sy = p.scaleY * ART;
      const left = (p.x - ox) * ART - p.originX * w * sx;
      const top = (p.y - oy) * ART - p.originY * h * sy;
      const flip = p.flipX && !GRASSCUT_FLIP_IN_FRAME;
      const rows = maskRows(e.tips, e.x0, left, sx, top, sy, w, h, flip);
      const body = e.deep && this.herSheetRead(p) ? this.blades?.maskOf(p.frame) : undefined;
      if (body && body.w === w && body.h === h) cutFoot(rows, body.d, h, left, sx, sy, flip);
      return rows;
    });
  }

  /**
   * How far grass lifts the shades of each body it cuts (grass-rise.ts): hers and the tracked creatures', one rule. Read again only when the body moved a whole art px, changed its sheet, turned or
   * the grass was made anew; a body out of the grass comes down a px a frame and is let go. The ring, the patch, the cast layer and the night's pool lay their shades by it.
   */
  private stepRises(): void {
    const blades = this.blades;
    const cuts = new Map<Phaser.GameObjects.Sprite, GrassEdge>(blades?.creatureEdges() ?? []);
    const p = this.world.player;
    if (blades?.edge && p.visible && !this.world.falling) cuts.set(p, blades.edge);
    for (const s of this.rises.keys()) if (!cuts.has(s as Phaser.GameObjects.Sprite)) this.riseStep(s as Phaser.GameObjects.Sprite, undefined);
    for (const [s, e] of cuts) this.riseStep(s, e);
  }

  private riseStep(s: Phaser.GameObjects.Sprite, e: GrassEdge | undefined): void {
    const at = e ? `${Math.round(s.x * ART)},${Math.round(s.y * ART)},${s.texture?.key},${s.flipX},${this.blades!.cutV}` : '-';
    const r = riseOf(this.rises.get(s), at, () => (e ? this.blades!.hiddenOn(s, e) : 0));
    const gone = !s.active || (!e && r.now === 0);
    if (gone) this.rises.delete(s);
    else this.rises.set(s, r);
    const cast = this.world.cast?.of(s);
    if (cast) cast.rise = gone ? 0 : r.now / ART;
  }

  /** How many art px over its ground a body's shades lie now, because grass cuts its legs; 0 in the open. */
  riseOn(s: object): number {
    return this.rises.get(s)?.now ?? 0;
  }

  /** Where the shades under her lie: her drawn feet, and up to where her legs go into the grass. */
  private shadeFoot(p: Phaser.GameObjects.Sprite): [number, number] {
    const [x, row] = this.drawnSole(p);
    return [x, row - this.riseOn(p) / ART];
  }

  /**
   * What the thread grass takes of a lit thing, as a cover for the night's pool (#1204): a walking body's part under its grass mask (the mask's own rows), and for a standing
   * thing the threads drawn in front of it. Today's blades are sprites the scene lists itself, so nothing for them.
   */
  grassCover(s: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, pb: Phaser.Geom.Rectangle, from: number): (CasterCover & { key: string }) | undefined {
    const blades = this.blades;
    if (!blades?.threaded) return undefined;
    const walker = s === this.world.player;
    if (!walker && !/creatures\//.test(s.texture.key)) return blades.coverOver(pb, from);
    const e: { x0: number; tips: ArrayLike<number>; cap?: number } | undefined = walker ? blades.edge : blades.creatureEdges().find(([c]) => c === s)?.[1];
    if (!e) return undefined;
    const [ox, oy] = this.origin;
    const w = s.frame.realWidth;
    const h = s.frame.realHeight;
    const sx = s.scaleX * ART;
    const sy = s.scaleY * ART;
    const left = (s.x - ox) * ART - s.originX * w * sx;
    const top = (s.y - oy) * ART - s.originY * h * sy;
    const rows = maskRows(e.tips, e.x0, left, sx, top, sy, w, h, false, walker ? undefined : e.cap);
    if (rows.every((r) => r >= h)) return undefined;
    const alpha = new Uint8Array(w * h);
    for (let c = 0; c < w; c++) for (let y = rows[c]!; y < h; y++) alpha[y * w + c] = 255;
    const view = { bx: s.x - s.originX * w * s.scaleX, by: s.y - s.originY * h * s.scaleY, bw: w * s.scaleX, bh: h * s.scaleY, cutX: 0, cutY: 0, cutW: w, cutH: h, flipX: false };
    return { key: `grass@${Math.round(left)},${Math.round(top)}#${rows.join('.')}`, view, alpha, aw: w, ah: h };
  }

  /** The eye point of a creature sheet that looks at the player (the kit's `creature_clip.head` of a front view), for the grass's face rule; nothing for any other sheet. */
  private frontHeadOf(key: string): readonly [number, number] | undefined {
    const c = (this.bundle.sprites[key] as { creature_clip?: { view?: string; head?: readonly [number, number] } } | undefined)?.creature_clip;
    return c?.view === 'front' ? c.head : undefined;
  }

  /**
   * The grass hides the bottom of each creature that stands in it (the walker's rule, one rule for everything on grass): a mask in the creature's own frame, white from the grass's edge
   * down, capped at its kind's share of the body (painted-blades-core.ts hideShareOf). The mask's texture is drawn and uploaded only when its rows changed (a creature at rest does not upload).
   */
  private stepCreatureCuts(): void {
    const w = this.world;
    const edges = this.blades?.creatureEdges() ?? [];
    const live = new Set(edges.map(([s]) => s));
    const drop = (s: Phaser.GameObjects.Sprite): void => {
      const m = this.creatureCuts.get(s);
      if (!m) return;
      const list = s.filters?.internal;
      if (list && s.active) {
        const tex = this.seeCtlRelease(m.ctrl);
        list.remove(m.ctrl as Parameters<typeof list.remove>[0]);
        if (tex) this.seeTexPark(tex);
      }
      m.img.destroy();
      if (w.textures.exists(m.tex.key)) w.textures.remove(m.tex.key);
      this.creatureCuts.delete(s);
    };
    for (const s of [...this.creatureCuts.keys()]) if (!live.has(s) || !s.active) drop(s);
    this.cutStats.frames++;
    const [ox, oy] = this.origin;
    for (const [s, e] of edges) {
      // outside every view nothing is made or sent: a mask it has is kept as it was, and the rows are read on the frame it comes in
      if (!spriteInViews(w.cameras.cameras, s)) continue;
      const fw = s.width;
      const fh = s.height;
      let m = this.creatureCuts.get(s);
      if (m && (m.w !== fw || m.h !== fh)) {
        drop(s);
        m = undefined;
      }
      if (!m) {
        const key = `painted:grasscut:c${this.creatureCutN++}`;
        const tex = w.textures.createCanvas(key, fw, fh);
        if (!tex) continue;
        const img = new Phaser.GameObjects.Image(w, 0, 0, key);
        this.seeCam ??= new Phaser.Cameras.Scene2D.Camera(0, 0, 8192, 8192).setScene(w, false);
        s.enableFilters();
        const list = s.filters?.internal;
        if (!list) {
          img.destroy();
          w.textures.remove(key);
          continue;
        }
        mirrorSafe(s);
        const ctrl = list.addMask(img, true, this.seeCam, 'local');
        const [padX, padY] = this.hold.has('nobucket4b') ? [0, 0] : bucketFilter(s);
        (ctrl as unknown as MaskCtl).autoUpdate = false;
        this.seeCtlFit(ctrl, s);
        img.setPosition(fw / 2 + padX, fh / 2 + padY);
        m = { img, tex, ctrl, w: fw, h: fh, rows: new Int32Array(fw).fill(-1) };
        this.creatureCuts.set(s, m);
      }
      const sx = s.scaleX * ART;
      const sy = s.scaleY * ART;
      const left = (s.x - ox) * ART - s.originX * fw * sx;
      const top = (s.y - oy) * ART - s.originY * fh * sy;
      const rows = maskRows(e.tips, e.x0, left, sx, top, sy, fw, fh, s.flipX && !GRASSCUT_FLIP_IN_FRAME, e.cap);
      const same = sameRows(rows, m.rows);
      tellMask(m.ctrl, !same);
      if (same) continue;
      m.rows = rows;
      const ctx = m.tex.getContext();
      ctx.clearRect(0, 0, fw, fh);
      ctx.fillStyle = '#fff';
      for (let c = 0; c < fw; c++) if (rows[c]! < fh) ctx.fillRect(c, rows[c]!, 1, fh - rows[c]!);
      m.tex.refresh();
      this.cutStats.uploads++;
    }
  }

  /**
   * The grass hides the figure's bottom: an inverted mask in her frame's own pixels, white where the grass hides her (the see-through window's way, on the figure). `rowsOf` gives, for
   * each column of the frame, the row the white starts at (h where there is none); the canvas is painted and sent only when a row changes. undefined takes the mask off.
   */
  grassCut(rowsOf: ((w: number, h: number) => Int32Array) | undefined): { w: number; h: number; padX: number; padY: number } | undefined {
    const w = this.world;
    const p = w.player;
    const sprites = [p, ...this.edge, ...(this.haloCut ? [this.haloCut] : [])];
    const drop = (): void => {
      const m = this.grassMask;
      if (!m) return;
      for (const [s, ctrl] of m.on) {
        const list = s.filters?.internal;
        if (!list) continue;
        const tex = this.seeCtlRelease(ctrl);
        list.remove(ctrl as Parameters<typeof list.remove>[0]);
        if (tex) this.seeTexPark(tex);
      }
      m.img.destroy();
      for (const img of m.own.values()) img.destroy();
      this.grassMask = undefined;
    };
    if (!rowsOf) {
      drop();
      return undefined;
    }
    // her frame changed size (another sheet): the mask is made again for it
    if (this.grassMask && (this.grassMask.w !== p.width || this.grassMask.h !== p.height)) drop();
    if (!this.grassMask) {
      const fw = p.width;
      const fh = p.height;
      const key = 'painted:grasscut';
      if (w.textures.exists(key)) w.textures.remove(key);
      const tex = w.textures.createCanvas(key, fw, fh);
      if (!tex) return undefined;
      const img = new Phaser.GameObjects.Image(w, 0, 0, key);
      this.seeCam ??= new Phaser.Cameras.Scene2D.Camera(0, 0, 8192, 8192).setScene(w, false);
      this.grassMask = { img, tex, padX: 0, padY: 0, w: fw, h: fh, own: new Map(), on: new Map() };
    }
    const m = this.grassMask;
    // her sprite, her eight rim copies and the glow's cut-out wear the same mask (each is the same frame)
    for (const s of sprites) {
      if (m.on.has(s)) continue;
      s.enableFilters();
      const list = s.filters?.internal;
      if (!list) continue;
      mirrorSafe(s);
      let img = m.img;
      // a trial's deep grass: an edge copy stands off the body, so it wears the cut at the body's place and not at its own (else the lower three show as a dark line along the cut)
      if (deepNow() !== 'off' && this.edge.includes(s)) m.own.set(s, (img = new Phaser.GameObjects.Image(w, 0, 0, 'painted:grasscut')));
      const ctrl = list.addMask(img, true, this.seeCam, 'local');
      (ctrl as unknown as MaskCtl).autoUpdate = false;
      m.on.set(s, ctrl);
      const [padX, padY] = this.hold.has('nobucket4b') ? [0, 0] : bucketFilter(s);
      this.seeCtlFit(ctrl, s);
      if (s === p) {
        m.padX = padX;
        m.padY = padY;
        m.img.setPosition(m.w / 2 + padX, m.h / 2 + padY);
      }
    }
    const seat = `${p.scaleX},${p.scaleY},${p.flipX},${m.own.size}`;
    const moved = m.seat !== seat;
    if (moved) {
      m.seat = seat;
      // whole frame px, and up where it does not come out whole: a copy may end a part of a px over the cut, never under it
      for (const [s, img] of m.own) {
        const [ox, oy] = EDGE_OFFS[this.edge.indexOf(s)]!;
        img.setPosition(m.w / 2 + m.padX - Math.round(ox / p.scaleX) * (p.flipX ? -1 : 1), m.h / 2 + m.padY + Math.floor(-oy / p.scaleY));
      }
    }
    const rows = rowsOf(m.w, m.h);
    const sent = !m.rows || !sameRows(rows, m.rows);
    if (sent) {
      m.rows = rows;
      const ctx = m.tex.getContext();
      ctx.clearRect(0, 0, m.w, m.h);
      ctx.fillStyle = '#fff';
      for (let c = 0; c < m.w; c++) if (rows[c]! < m.h) ctx.fillRect(c, rows[c]!, 1, m.h - rows[c]!);
      m.tex.refresh();
    }
    for (const ctrl of m.on.values()) tellMask(ctrl, sent || moved);
    return { w: m.w, h: m.h, padX: m.padX, padY: m.padY };
  }

  /** The grass's mask over her feet, in her frame's own pixels, while the grass hides some of her (the grade's pass reads it, painted-grade.ts). */
  get grassMaskFrame(): Phaser.Textures.Frame | undefined {
    return this.grassMask?.tex.get();
  }

  /** The see-through window in what stands before her, while it takes more than half of the piece somewhere: she shows through it there. */
  windowIn(o: Phaser.GameObjects.Sprite | Phaser.GameObjects.Image): FigureWindow | undefined {
    const m = this.seeMasks.get(o);
    const take = m ? m.k * this.fadeOf(m.sort) : 0;
    // behind stone and leaves the window ends at the waist: her legs are covered there. Half open, as the night's light reads it (openingIn)
    const cap = m && m.k > OPEN_FROM ? this.seeCapsule(m.sort) : undefined;
    if (!cap) return undefined;
    const p = this.world.player;
    // the middle stepSeeThrough lays the window round
    return { data: cap.data, w: cap.w, h: cap.h, x: this.soleOf(p)[0], y: this.windowMiddle(p), art: ART, take };
  }

  private dropSeeMask(s: Phaser.GameObjects.Sprite | Phaser.GameObjects.Image): void {
    const m = this.seeMasks.get(s);
    if (!m) return;
    const list = s.filters?.internal;
    // its texture goes back to the pool before the filter's destroy would take it with it
    const tex = this.seeCtlRelease(m.ctrl);
    if (list) list.remove(m.ctrl as Parameters<typeof list.remove>[0]);
    m.img.destroy();
    this.seeMasks.delete(s);
    const bm = this.meshes.get(s as Phaser.GameObjects.Sprite);
    if (bm) {
      bm.setSee(false);
      // the hidden sprite goes back to the rest frame its shadow, the night's pool and the grass read (it was drawn on a lean frame while the mask lasted)
      const l = this.leaners.find((q) => q.spr === s);
      if (l && l.shown !== 0) {
        l.shown = 0;
        l.spr.setFrame(`${l.o.i}:0`);
      }
    }
    if (tex) this.seeTexPark(tex);
  }

  /** Gives a mask filter a parked texture of the size its sprite's filter will ask for, so its first draw makes none. */
  private seeCtlFit(ctrl: unknown, s: Phaser.GameObjects.Sprite | Phaser.GameObjects.Image): void {
    if (this.hold.has('noseetex')) return;
    const pooled = this.seeTexTake(bucketUp(s.width), bucketUp(s.height));
    if (pooled) (ctrl as MaskCtl)._dynamicTexture = pooled;
  }

  /** Takes the texture off a mask filter that is about to be removed (the removal would destroy it), to be parked or destroyed by the caller. */
  private seeCtlRelease(ctrl: unknown): Phaser.Textures.DynamicTexture | null {
    const c = ctrl as MaskCtl;
    const tex = c._dynamicTexture;
    c._dynamicTexture = null;
    return tex;
  }

  /** A parked texture of the size, or nothing. */
  private seeTexTake(w: number, h: number): Phaser.Textures.DynamicTexture | undefined {
    const t = this.seeTexPool.get(`${w}x${h}`)?.pop();
    if (t) this.seeTexBytes -= t.width * t.height * 4;
    return t;
  }

  /** Keep a mask's texture for the next mask of its size, up to seeTexCap of a size and SEE_TEX_BYTES in all; the rest are destroyed at once. */
  private seeTexPark(t: Phaser.Textures.DynamicTexture): boolean {
    const key = `${t.width}x${t.height}`;
    const list = this.seeTexPool.get(key) ?? [];
    const bytes = t.width * t.height * 4;
    if (this.hold.has('noseetex') || list.length >= seeTexCap(bytes) || this.seeTexBytes + bytes > SEE_TEX_BYTES) {
      t.destroy();
      return false;
    }
    list.push(t);
    this.seeTexPool.set(key, list);
    this.seeTexBytes += bytes;
    return true;
  }

  /** Moves or fades a mask: its picture is drawn again only when what the engine would draw changed. */
  private seeMaskAt(m: { img: Phaser.GameObjects.Image; ctrl: unknown; x: number; y: number; a: number; t?: unknown; tw?: number; th?: number }, x: number, y: number, a: number): void {
    // the engine makes, or sizes again, the mask's texture at its first draw and on a new frame size: a texture it changed is drawn into again whatever the mask did
    const c = m.ctrl as MaskCtl;
    const t = c._dynamicTexture;
    const same = t === m.t && t?.width === m.tw && t?.height === m.th;
    if (same && m.x === x && m.y === y && m.a === a) return;
    m.x = x;
    m.y = y;
    m.a = a;
    m.t = t;
    m.tw = t?.width;
    m.th = t?.height;
    m.img.setPosition(x, y).setAlpha(a);
    c.needsUpdate = true;
  }

  /**
   * The see-through masks' textures made ahead, one a frame at idle: for the crown sizes the valley has (the most common first), the same sizes B4c warms the pool for. Held off by
   * `noseetex`. Returns true while it has work.
   */
  private stepSeeTexWarm(): boolean {
    if (this.hold.has('noseetex') || !(this.settled() || performance.now() - this.born > WARM_AFTER_MS)) return false;
    // a texture's framebuffer costs 8 to 16 ms to make (checkFramebufferStatus): never while the camera moves (the gate's walk showed +58 frames over 50 ms a run when ~140 were made on the walk), and one in SEE_TEX_WARM_EVERY frames while it stands
    if (this.walking() || (this.seeTexTick++ % SEE_TEX_WARM_EVERY) !== 0) return false;
    if (!this.seeTexQ) {
      const crowns = this.crownSizes();
      this.seeTexQ = [...crowns.values()].sort((a, b) => b[2] - a[2]).map(([w, h, n]) => [w, h, n] as [number, number, number]);
    }
    const next = this.seeTexQ[0];
    if (!next) return false;
    const have = this.seeTexPool.get(`${next[0]}x${next[1]}`)?.length ?? 0;
    const bytes = next[0] * next[1] * 4;
    if (have >= Math.min(Math.max(next[2], SEE_TEX_WARM_MIN), seeTexCap(bytes)) || this.seeTexBytes + bytes > SEE_TEX_BYTES) {
      this.seeTexQ.shift();
      return true;
    }
    const t = this.world.textures.addDynamicTexture(`painted:seetex:${this.seeTexMade++}:${next[0]}x${next[1]}`, next[0], next[1], false);
    if (t) this.seeTexPark(t);
    else this.seeTexQ.shift();
    return true;
  }

  /** The mean colour of the ground plate in a small window round the feet, in art pixels. */
  private groundUnder(fx: number, fy: number): [number, number, number] {
    const { w, h, px } = this.plate();
    let r = 0, g = 0, b = 0, n = 0;
    for (let y = Math.max(0, fy - 8); y <= Math.min(h - 1, fy + 8); y += 2) {
      for (let x = Math.max(0, fx - 14); x <= Math.min(w - 1, fx + 14); x += 2) {
        const i = (y * w + x) * 4;
        r += px[i]!; g += px[i + 1]!; b += px[i + 2]!; n++;
      }
    }
    return n ? [r / n, g / n, b / n] : [128, 128, 128];
  }

  /**
   * The painted page draws no air (16 px air shows as 8-pixel squares at this camera, and the veil is off by the owner's light rules), so an
   * emitter that is hidden here, or sits under the hidden veil, is not stepped: `idleEmitter`. Called every frame; an emitter is made idle once.
   */
  /** every emitter below a hidden container, however deep */
  private idleUnder(box: Phaser.GameObjects.Container): void {
    for (const child of box.list) {
      idleEmitter(this.world, child);
      if ((child as Phaser.GameObjects.Container).list) this.idleUnder(child as Phaser.GameObjects.Container);
    }
  }

  private hideAir(): void {
    for (const obj of this.world.children.list) {
      const key = (obj as { texture?: { key?: string } }).texture?.key ?? '';
      if (keptInPainted.has(obj)) continue;
      if (cutFromPainted(key)) {
        (obj as unknown as Phaser.GameObjects.Components.Visible).setVisible(false);
        idleEmitter(this.world, obj);
      }
      if (obj === this.world.veil) {
        (obj as Phaser.GameObjects.Container).setVisible(false);
        this.idleUnder(obj as Phaser.GameObjects.Container);
      }
    }
  }

  // ------------------------------------------------------------ for the harness

  playerShown(on: boolean): void {
    this.world.player.setVisible(on);
  }

  setHold(list: string): void {
    this.hold.clear();
    for (const h of list.split(',')) if (h) this.hold.add(h);
    // a tree held by the wind's hold stands at rest, whatever gust it was caught in; held grass stands on the drawn frame, and a bend is let go
    for (const l of this.leaners) {
      if (l.cover ? !this.hold.has('grass') : !this.hold.has('wind')) continue;
      l.shown = 0;
      l.mesh?.lean(new Array<number>(l.clump!.n).fill(0));
      if (l.cover) l.cover.push = 0;
      l.spr.setFrame(`${l.o.i}:0`);
    }
    // which pieces shade and which hours they are read at hang on the levers: worked out anew
    this.shadeMass = undefined;
    this.shadeShare = undefined;
    this.litMinute = -1;
  }

  /**
   * For the look measures: the water's own clock set to `t` seconds, so that two frames at exact times can be taken from a held water
   * (hold `water`) without the wall clock in the numbers. Nothing in play calls it.
   */
  seekLook(t: number): void {
    this.waterTime = t;
    this.windSource?.(t, this.windWeather);
    this.windTravel.at(t, this.windWeather, this.windSource, this.windRevision);
    this.windDrift[0] = this.windTravel.x * FIGURE_ART;
    this.windDrift[1] = this.windTravel.y * FIGURE_ART * WIND_DEPTH;
    this.fogDrift[0] = this.windDrift[0] / ART;
    this.fogDrift[1] = this.windDrift[1] / ART;
    this.still?.drift(this.windDrift);
  }

  /** The clock's minute now, as the world reads it. */
  minuteNow(): number {
    const s = this.session;
    if (!s) return NOON;
    const day = this.bundle.params.day_length_ms;
    return (((s.tick + day / 2) % day) * 1440) / day;
  }

  private readonly stoneAt = new Map<string, boolean>();
  /** the first root row of a drawing, by key (-1: none) */
  private readonly rootTop = new Map<string, number>();
  private readonly kitTrees: (Phaser.GameObjects.Image | Phaser.GameObjects.Sprite)[] = [];
  private seatsAt = 0;
  /** the trees to fell, by instance id; those whose drawing has no copy yet, and those whose stump has not all of its own */
  private readonly trees = new Map<string, Tree>();
  private readonly treeByImage = new Map<Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, Tree>();
  private readonly treeColumns = new Map<number, Tree[]>();
  private treeCopy: TreeCopy | undefined;
  private felledAt = -Infinity;
  private readonly uncoloured = new Set<Tree>();
  private readonly stumps = new Set<Tree>();
  private copyAt = 0;
  /** a tree changed its drawing in this frame */
  private treeTurned = false;
  private readonly turnedStumps: Tree[] = [];
  /** the stone-seated copies made so far, by key */
  private readonly seated = new Map<string, { key: string; from: number; open: number[] }>();

  /** The key a kit piece is drawn from at a place on this land: the painting's own thing (painted-cuts.ts), else its colours on the kit's (painted-bark.ts), else the ref itself. */
  skinOf(ref: string, x: number, y: number): string {
    const barked = this.cuts?.skin(ref, x, y) ?? this.bark?.skin(ref, x, y) ?? ref;
    return this.seatsEnabled ? barked : this.stoneSkin(barked, x, y)?.key ?? barked;
  }

  /** The cell the mount put the figure on. */
  firstFreeCell(): [number, number] {
    return this.firstFree();
  }

  /** The player's box on screen, for a rig that reads its pixels. */
  walkerBox(): number[] {
    const obj = this.world.player;
    const cam = this.world.cameras.main;
    const b = obj.getBounds();
    return [(b.x - cam.worldView.x) * cam.zoom, (b.y - cam.worldView.y) * cam.zoom, b.width * cam.zoom, b.height * cam.zoom];
  }

  /** For a rig: every bush in clumps, its foot in world px, how many clumps it has and whether the mesh is what shows. */
  clumpList(): { i: number; x: number; y: number; w: number; h: number; n: number; drawn: boolean }[] {
    return this.leaners.flatMap((l) => (l.clump ? [{ i: l.o.i, x: l.spr.x, y: l.spr.y, w: l.o.w, h: l.o.h, n: l.clump.n, drawn: l.mesh?.drawn ?? false }] : []));
  }

  /** Shows or hides every piece. */
  objectsShown(on: boolean): void {
    for (const s of this.sprites) {
      s.setVisible(on);
      this.meshes.get(s)?.setVisible(on);
    }
  }

  /** Shows one piece alone (by its place in the scene's list); -1 hides them all. */
  objectAlone(index: number): void {
    this.sprites.forEach((s, i) => {
      s.setVisible(i === index);
      this.meshes.get(s)?.setVisible(i === index);
    });
  }

  /** Every piece: its index, its foot on the screen, its kind and whether it leans. */
  objectList(): { i: number; kind: string; x: number; y: number; leans: boolean; river: boolean }[] {
    const cam = this.world.cameras.main;
    const leaning = new Set(this.leaners.map((l) => l.o.i));
    return this.scene.objects.map((o, n) => {
      const s = this.sprites[n] as Phaser.GameObjects.Sprite;
      return { i: o.i, kind: o.kind, x: (s.x - cam.worldView.x) * cam.zoom, y: (s.y - cam.worldView.y) * cam.zoom, leans: leaning.has(o.i), river: o.river };
    });
  }

  /** Every ground-cover piece: its rect and foot on the scene, its lean range, whether it sways at all (gate), its sun share, the frame it shows and its bend. */
  coverList(): { i: number; kind: string; fx: number; fy: number; x0: number; y0: number; w: number; h: number; lean: number; gate: number; shade: number; k: number; push: number }[] {
    return this.covers.map((l) => {
      const c = l.cover as NonNullable<Leaner['cover']>;
      return { i: l.o.i, kind: l.o.kind, fx: l.o.fx, fy: l.o.fy, x0: l.o.x0, y0: l.o.y0, w: l.o.w, h: l.o.h, lean: l.lean, gate: c.gate, shade: c.shade, k: l.shown, push: c.push };
    });
  }

  /** Each leaning piece's lean now, in art px at its top. */
  leansNow(): { i: number; fx: number; fy: number; lean: number; k: number }[] {
    return this.leaners.map((l) => ({ i: l.o.i, fx: l.o.fx, fy: l.o.fy, lean: l.lean, k: l.shown }));
  }

  /** The light as the engine holds it now, for the report. */
  lightNow(): Lit | undefined {
    return this.lit;
  }

  /** Sets the clock to a minute of the day, on the same day or a later one: held if `clock` is held. */
  setMinute(minute: number): void {
    const s = this.session;
    if (!s) return;
    const day = this.bundle.params.day_length_ms;
    const want = Math.round((minute / 1440) * day);
    let tick = want - Math.floor(day / 2);
    while (tick < s.tick) tick += day;
    s.tick = tick;
    this.frozenTick = this.hold.has('clock') ? tick : undefined;
    this.litMinute = -1;
  }

  /** Sets the clock to a minute of the FIRST day (tick 0 is 12:00, so the day runs 12:00 to 12:00): a measure's sweep over 24 hours stays on one day, whatever the clock read before. */
  setMinuteFirstDay(minute: number): void {
    const s = this.session;
    if (!s) return;
    const day = this.bundle.params.day_length_ms;
    const tick = Math.round((((minute - 720) % 1440) + 1440) % 1440 / 1440 * day);
    s.tick = tick;
    this.frozenTick = this.hold.has('clock') ? tick : undefined;
    this.litMinute = -1;
  }
}

export { PREVIEW_QUERY, presenceOf, zoomOf };

function earlyUnitKey(key: string, bare: string, selected: string): string {
  return selected === bare ? key : `${key}:${selected}`;
}

/**
 * The first layers of the units round the player's start, for the early fetch: the start is the map's spawn, the units those within the window's size at one scene px a CSS px (the phone's
 * camera, zoom 4), padded as the stream pads it, and the first of them the ones the camera shows (firstLayers). The stream takes them over at build (its port's fetch reads the early ones first).
 */
function earlyUnits(mount: PaintedMount, tiles: PaintedTiles, base: string, seats?: BuiltSeats): { key: string; url: string; of: string }[] {
  const spawn = (mount.bundle.map as { spawn?: { x: number; y: number } }).spawn ?? { x: mount.x0, y: mount.y0 };
  const px = (spawn.x - mount.x0 + 0.5) * 64;
  const py = (spawn.y - mount.y0 + 0.5) * 64;
  // the camera shows fewer scene px than the window has: what it shows comes first, what the window's size takes in beside it after
  const ratio = (typeof window === 'undefined' ? undefined : window.devicePixelRatio) || 1;
  const [cw, ch] = typeof window === 'undefined' ? [844, 390] : [window.innerWidth, window.innerHeight];
  const shown = ratio / (mount.artPx(ch, ratio) || mount.zoom() / ART);
  // the edges the camera is held at: the scene's own, and the whole map's where the preview lays the two side by side (PaintedMount.frame)
  const { width, height } = mount.bundle.map;
  const edges = mount.link ? { x: -mount.x0 * 64, y: -mount.y0 * 64, w: width * 64, h: height * 64 } : { x: 0, y: 0, w: mount.scene.width, h: mount.scene.height };
  const view = viewOn([px, py], cw * shown, ch * shown, edges);
  return firstLayers(tiles.units, [px, py], view, { w: cw + 2 * STREAM.pad, h: ch + 2 * STREAM.pad }).map(({ unit, layer }) => {
    const selected = seats?.files[layer.file] ?? layer.file;
    return { key: earlyUnitKey(layerKey(unit, layer.name), layer.file, selected), url: `${base}/${selected}`, of: `${unit.ux},${unit.uy}` };
  });
}

/** the land's whole pictures in the order the first frame needs them: the plate, the walls, the pieces and the water's bed, then their relief */
export const EARLY_ORDER = ['painted:ground', 'painted:walls', 'painted:objects', 'painted:water-bed', 'painted:footline', 'painted:ground-n', 'painted:walls-n', 'painted:objects-n'];

/** Loads the scene file and builds the mount for the query, or throws. */
/**
 * Where a painted land's pictures are read from, the one place: a folder beside the page (`painted/<scene id>`), the preview server's today. When the pictures move to our own store
 * (DECISIONS 2026-11-22), this is the one line that names its URL; nothing else in the code holds a source.
 */
export const PAINTED_BASE = 'painted';

/** The sheet of a unit's sunk pieces with their ground lip (lipUnit). */
function lipKey(unit: { ux: number; uy: number }): string {
  return `painted:lip@${unit.ux},${unit.uy}`;
}

export async function mountPainted(raw: Bundle, search: string): Promise<PaintedMount> {
  const q = new URLSearchParams(search);
  const id = q.get('painted') ?? '';
  const base = `${PAINTED_BASE}/${id}`;
  const read = async <V>(name: string): Promise<V> => {
    const res = await fetch(`${base}/${name}`);
    if (!res.ok) throw new Error(`painted: ${base}/${name} answered ${res.status}`);
    return (await res.json()) as V;
  };
  // a land with no such file answers 404; any other failure says what it costs, or the lamps would go out with no word
  const sideFile = <V = unknown>(name: string, lost: string): Promise<V | undefined> =>
    read<V>(name).catch((e: unknown) => {
      if (!String(e).endsWith('answered 404')) console.warn(`painted: ${name} did not load, ${lost} (${String(e)})`);
      return undefined;
    });
  // the small side files at once: each is a round trip, 170 ms on a phone's 4G
  const occ = q.has('noocc') ? Promise.resolve(undefined) : sideFile<Occluders>('occluders.json', 'nothing covers who stands behind a wall');
  const footings = q.has('noocc') ? Promise.resolve(undefined) : sideFile<Footings>('footings.json', 'every figure is drawn whole');
  const rests = sideFile('rests.json', 'every piece stands');
  const heights = sideFile('heights.json', 'a lying piece covers by one row');
  const notStone = sideFile('notstone.json', 'every rock is seen past as stone is');
  const blocks = read<BlocksFile>('blocks.json').catch((e: unknown) => {
      if (!String(e).includes('404')) console.warn('painted blocks.json not read; fences will not stop her', e);
      return undefined;
    });
  const ground = sideFile('ground.json', 'rain lands by the map\'s tile tags');
  const trees = sideFile('trees.json', 'the kit\'s oaks stand where the painting\'s own can be felled');
  const stand = sideFile('stand.json', 'houses cover by their one foot row');
  const walls = sideFile('walls.json', 'the walls are drawn a whole unit at a time');
  const shelter = sideFile('shelter.json', 'no animal goes to a tree from the rain');
  const overhangs = sideFile('overhangs.json', 'the water takes a bridge for its bank');
  // the painted lamps and panes come from these three
  const lampFile = (name: string): Promise<unknown> => sideFile(name, 'no painted lamps or panes');
  const pieces = lampFile('pieces.json');
  const emitters = lampFile('emitters.json');
  const openings = lampFile('openings.json');
  const blades = readBlades(base, 'grass', q.has('noblades'));
  const hold = new Set((q.get('hold') ?? '').split(',').filter(Boolean));
  let kitSheet: HTMLCanvasElement | undefined;
  const useBuiltSeats = import.meta.env.PROD && id === 'valley-v1' && presenceOf(search).base && realGrassIn(search) && !q.has('noblades') && !q.has('nowoods') && !q.has('nocuts')
    && !['noseat', 'noshadeworker', 'noblades', 'nothreads', 'nobark', 'barkflat'].some((key) => hold.has(key))
    && typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined' && typeof createImageBitmap !== 'undefined';
  const seatIndex = useBuiltSeats
    ? sideFile<BuiltSeats>('seats/index.json', 'seats are made in the ground worker')
    : Promise.resolve(undefined);
  const builtSeats = seatIndex.then(async (index) => {
    if (!index?.kitSheet) return index;
    try {
      const response = await fetch(`${base}/${index.kitSheet}`);
      if (!response.ok) throw new Error(`seat sheet returned ${response.status}`);
      kitSheet = await woodsCanvas(await response.blob());
      return index;
    } catch (error) {
      console.warn('painted: kit seat sheet unavailable, seats are made in the ground worker', error);
      return undefined;
    }
  });
  const sceneFile = read<PaintedScene>('scene.json');
  const woods = readWoods(base, q.has('nowoods'), useBuiltSeats ? async (read) => {
    let bare: Promise<HTMLCanvasElement> | undefined;
    const plain = () => bare ??= read('woods.png');
    const seated = seatIndex.then((index) => {
      const file = index?.files['woods.png'];
      return file ? read(file).catch(async (error: unknown) => {
        const sheet = await plain();
        delete index.files['woods.png'];
        console.warn(`painted: the seated woods did not load, they are seated in the worker (${String(error)})`);
        return sheet;
      }) : plain();
    });
    // The speculative picture may fail before we know which version the land can use.
    void seated.catch(() => undefined);
    return await blades && (await sceneFile).tiles?.format === 1 && await builtSeats ? seated : plain();
  } : undefined);
  const cuts = readCuts(base, q.has('nocuts'));
  const [scene, means] = await Promise.all([sceneFile, read<[number, number, number]>('water.json')]);
  const tiles = scene.tiles?.format === 1 ? scene.tiles : undefined;
  const mount = new PaintedMount(raw, scene, base, hold, means, Number(q.get('waterstage') ?? 6), presenceOf(search), tiles, await pieces, await trees);
  const zoom = zoomOf(search);
  mount.setZoomValue(zoom.value);
  mount.zoomAuto = zoom.auto;
  // The land's pictures start alongside the side files and wait only for the seats' small index, which names them: a wrong first ask costs 2 MB. An index that fails gives the bare ones.
  if (!q.has('late')) {
    if (tiles) void seatIndex.then((index) => mount.early.want(earlyUnits(mount, tiles, base, index)));
    else mount.early.want(EARLY_ORDER.filter((n) => mount.bundle.sprites[n]?.url).map((n) => ({ key: n, url: mount.bundle.sprites[n]!.url })));
  }
  // the land's occluders, when it has them: walls cover what stands behind them (a land without the file draws as it did; `?noocc` is the lever to see it so)
  mount.setOccluders(await occ);
  mount.setFootings(await footings);
  mount.setRests(await rests);
  mount.setHeights(await heights);
  mount.setBlocks(await blocks);
  mount.setEmitters(await emitters, await openings);
  mount.setNotStone(await notStone);
  mount.setStand(await stand);
  mount.setGround(await ground);
  mount.setWalls(await walls);
  mount.shelter = await shelter;
  mount.overhangs = overhangs.then((o) => reopenedIn(o, scene.id));
  // a blade's height is asked from here on: the trial's patches are set before the first one is made
  const trial = grassTrialOf(search);
  setDeep(trial.deep);
  const sown = await blades;
  // with no thread grass to grow (its files did not load, or a page holds it off) the ground keeps the strokes it was painted with
  mount.realGrass = !!tiles && id === 'valley-v1' && !!sown && !mount.hold.has('noblades') && !mount.hold.has('nothreads') && realGrassIn(search);
  setRealGrass(mount.realGrass);
  mount.grassWave = trial.wave;
  mount.setBlades(sown);
  mount.builtSeats = mount.realGrass ? await builtSeats : undefined;
  mount.builtKitSheet = mount.builtSeats ? kitSheet : undefined;
  if (tiles && !q.has('late')) mount.early.want(earlyUnits(mount, tiles, base, mount.builtSeats));
  mount.setWoods(await woods);
  mount.cutsLoad = await cuts;
  mount.directFrame = new URLSearchParams(search).get('reduce') === '0';
  mount.wetOn = q.get('wet') === '1';
  // for the pictures: the ground as so many seconds of full rain leave it, and a step held at so many ms
  const [rained, posed] = [Number(q.get('wetrain')), Number(q.get('wetpose'))];
  if (rained > 0) mount.forceWet({ tick: rained * 1000, strength: (day) => (day === 0 ? 1 : 0) });
  if (posed > 0) mount.wetPose = posed;
  return mount;
}
