/**
 * The valley's thread grass in the engine (the rules are painted-threads-core.ts). The threads are members of a few SpriteGPULayers, so a frame costs a few draws whatever their number: one
 * layer under everything that stands holds them all, chunk by chunk as the view moves; a thread that stands in front of a sprite it overlaps is drawn again in a layer at a depth between; the
 * threads by the walker's feet are drawn once more just over it. The wind, the bend away from a walker and the cut that keeps a thread behind a creature from lying over it are the vertex
 * shader's, so a swaying meadow costs the CPU nothing. One atlas of thread shapes is drawn once at load.
 */
import Phaser from 'phaser';
import type { GrassTrial } from './grass-trial';
import { FIGURE_ART, WIND_DEPTH, WIND_GLSL } from './wind-field';
import type { WindTexture } from './wind-texture';
import { FOOT_BAND, restFrame } from './painted-blades-core';
import { SQUASH } from './ring';
import type { CasterCover } from './pool-casters';
import {
  CHUNK,
  EDGE,
  HALF,
  LEAN,
  LIES,
  SLOT,
  STANDING,
  topH,
  Trail,
  solesOf,
  ATLAS_PART,
  atlasLayout,
  atlasParts,
  baseFactor,
  chunkThreads,
  footColour,
  meet,
  rowSlack,
  restName,
  shapeParts,
  shapes,
  skirtSeeds,
  spanOf,
  overHeld,
  toolCuts,
  type ToolBox,
  pickSheets,
  stabLayers,
  threadEdge,
  tints,
  runFor,
  trimKept,
  whole,
  type Patch,
  type Seed,
  TUFT_COVER,
  tuftNear,
  tuftOver,
  type Thread,
  type Window,
} from './painted-threads-core';
import { FIELD_MARGIN, barePatch, bareTest, edgeField, edgeGrass, flowerTest, realChunkParts, unpackChunk, type PackedChunk, type RealRoot } from './painted-grass-edge';

import { REAL_BEND, REAL_SLOT } from './real-grass';

export const THREADS_KEY = 'painted:threads';
const threadKey = (real: boolean): string => real ? 'painted:threads-real' : THREADS_KEY;
/** the ground's threads: over the cast shadows' planes and what lies flat, under everything that stands */
const GROUND_DEPTH = 3.6;
/** depths from here up are the weather and the screen's own marks, never a thing standing in the grass */
const SKY_DEPTH = 8000;
/** the margin round the view, art px, that threads are made in */
const MARGIN = 48;
/** the log skirt's own brightness */
const SKIRT_BASE = 0.88;
const SHADE_K = 0.5;
/** a shadows' copy may be this much older than the version it is read under (ShadeCopies), ms */
const SHADE_SETTLE = 3100;
/** the bend away from the walker: its reach, art px */
const BEND = { rx: 64, ry: 40 } as const;
/** the box round the walker's feet whose threads are drawn once more over it, art px: half its width, and how far below the foot row it reaches */
const FRONT = { half: 24, down: 15 } as const;
const MAX_BENDS = 12;
/** how long a foot takes from its place in one cell of the walk to the next, ms */
const FOOT_EASE = 50;
/** the rows (art px) a sole is over the lower one from which a foot begins to leave the grass, and from which it is off it */
const FOOT_LIFT = [3, 7] as const;
const MAX_MOVERS = 8;
const MAX_MARKS = 4;
const EPS = 1e-4;
/** a tool is drawn this much before or behind the body that holds it (clips.ts toolPlacement) */
const HELD_STEP = 0.001;
/** the pictures a tool must have come or gone for before the front layers are made again: work broken off at once makes none */
const HELD_WAIT = 3;
/** the time a frame may give to the chunks made ahead of the view, ms: a share of the frame, within these; one stage runs whatever it costs */
const AHEAD = { share: 0.012, least: 0.3, most: 1 } as const;
/** the time a frame gives to the look round for standing things, ms: walked whole it took 3 to 4 ms of one frame */
const SCAN_MS = 0.4;
/** how many things are looked at between two looks at the clock */
const SCAN_STRIDE = 16;
/** a layer's member, in 32-bit words (Phaser's layout: eight animated values of four, four tints, origin, tint mode, birth, scroll) */
const WORDS = 42;

export interface ThreadsHost {
  /** whether grass grows at an art px */
  meadow(x: number, y: number): boolean;
  realRoot?: RealRoot;
  /** a chunk as the grass's worker made it; `own` to make it here, `wait` while the worker has not sent it */
  made(i: number, j: number): PackedChunk | 'own' | 'wait';
  /** where a painted plant or a wall stands in a rectangle of art px: no thread does */
  plants(x: number, y: number, w: number, h: number): (x: number, y: number) => boolean;
  /** whether the ground and its meadow mask are in over a rectangle of art px */
  ready(x: number, y: number, w: number, h: number): boolean;
  /** the painting's ground over a rectangle of art px */
  ground(x: number, y: number, w: number, h: number): Patch;
  /** how much of the sun a shadow takes at an art px, 0 to 1 */
  shade(x: number, y: number): number;
  /** the share of its light wet ground takes from what grows there, 0 (dry) to 1: a blade is lit as the ground under it is */
  wet?(x: number, y: number): number;
  /** moves when the shadows were drawn again */
  shadeVersion(): number;
  /** slots of the view to tint this frame just after a rest behind a room, when the whole view is behind; 0 at any other time: one slot, as ever */
  hurry?(): number;
  /** moves when the ground's wetness moved on enough to be seen on the grass */
  wetVersion?(): number;
  wind(): WindTexture | undefined;
  /** the wave one can see (a trial, absent by default) */
  wave?: GrassTrial['wave'];
  /** the other people of the land */
  people(): readonly Phaser.GameObjects.GameObject[];
  /** a frame's alpha as a mask */
  mask(frame: Phaser.Textures.Frame): { w: number; h: number; d: Uint8Array } | null;
  /** the same where it costs no read of a picture; undefined until the worker has read it */
  maskSoon?(frame: Phaser.Textures.Frame): { w: number; h: number; d: Uint8Array } | null | undefined;
}

/** A body in the grass, art px: its foot, half its feet's width, its height, and the depth it is drawn at. */
export interface Body {
  ax: number;
  ay: number;
  hw: number;
  h: number;
  depth: number;
}

/** What the grass's other half (painted-blades.ts) knows each frame. */
export interface ThreadFrame {
  time: number;
  figure?: Body;
  /** the box of the tool in her hand, art px: no thread is laid over it but what stands before a thing before her */
  tool?: ToolBox;
  /** the large creatures near the walker: they bend the grass too */
  bodies: readonly Body[];
  /** every creature round the walker, nearest first */
  movers: readonly Body[];
  /** the lying things and their lower edge (art px: the column and its foot row) */
  logs: readonly (readonly [Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, readonly (readonly [number, number, number])[]])[];
  /** the flower clumps painted into the ground */
  flowers: readonly (readonly [number, readonly ([number, number] | null)[]])[];
}

type World = Phaser.Scene & {
  noCast: Set<Phaser.GameObjects.GameObject>;
  player: Phaser.GameObjects.Sprite;
  groundMarks?: readonly { x: number; y: number; wide: number; depth: number }[];
};

/** A layer and its own uniforms. */
interface Sheet {
  layer: Phaser.GameObjects.SpriteGPULayer;
  size: number;
  box: Float32Array;
  movers: Float32Array;
  marks: Float32Array;
  /** the art px its members stand in (x0, y0, x1, y1): a layer with none in view is not drawn */
  reach: Float32Array;
  /** the layer's frame number of each shape at rest */
  frames: number[];
  /** how many of its first members a front layer's rewrite may have left a thread in; past them all are blank */
  filled: number;
}

/** The engine's submitter of one layer, as far as the lean draw needs it. */
interface Submitter {
  run(context: { camera: object }): void;
  manager: { startStandAloneRender(): void; renderer: { normalTexture: unknown; drawInstancedArrays(context: object, textures: unknown[], program: unknown, vao: unknown, first: number, count: number, instances: number): void } };
  programManager: { getCurrentProgramSuite(): { program: { setUniform(n: string, v: unknown): void }; vao: unknown } | null };
}

/** One standing or lying thing as the sweep reads it: the numbers it was read from, and what they gave. */
interface Look {
  /** the numbers: when every one is the same a sweep takes the rest as it is */
  frame: Phaser.Textures.Frame;
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  originX: number;
  originY: number;
  flip: boolean;
  depth: number;
  cycled: boolean;
  cropped: boolean;
  crop: [number, number, number, number];
  logs: number;
  /** a turned sprite's box is the engine's, so it is read again every time */
  turned: boolean;
  /** the angle it was read at: one that starts to turn is read again */
  rotation: number;
  /** the box it covers, in world px */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** what it gave */
  id: string;
  full: string;
  drawn: Phaser.Textures.Frame;
  sx: number;
  sy: number;
  left: number;
  top: number;
  win: { x: number; y: number; width: number; height: number };
  bounds?: Phaser.Geom.Rectangle;
  was?: Static;
}

interface Static {
  /** the drawing and its place: two equal ids overlap the same threads */
  id: string;
  depth: number;
  /** rowSlack of its picture */
  slack: number;
  x: number;
  y: number;
  w: number;
  h: number;
  /** a lying thing's foot row by column: a thread is in front of it only when rooted on or below that row */
  foot?: Map<number, number>;
  /** a rectangle of a plant whose foot is a skirt of ferns (painted-stand-draw.ts): a thread rooted on it stays under it */
  skirt?: boolean;
  /** how far past its box `hits` can say yes, art px; none where it has no mask, and `hits` says yes everywhere */
  pad?: number;
  /** whether any of the sprite's px lie in a rectangle of art px; `upper`: of its px over what a tuft before it may cover */
  hits(x0: number, y0: number, x1: number, y1: number, upper?: boolean): boolean;
}

interface Placed extends Window {
  t: Seed;
  tint: [number, number];
  /** the front layer's member it was last written in: lit again, it is written there */
  sheet?: Sheet;
  at?: number;
}

interface Chunk {
  key: string;
  i: number;
  j: number;
  threads: Thread[];
  tints: [number, number][];
  /** the retint pass its tints were taken in */
  lit: number;
  /** the sprites round it (their ids), and by sprite which of its threads overlap it */
  near: string;
  hits: Map<string, number[]>;
  /** the threads that stand in front of a sprite they overlap: their index and window */
  wins: [number, number, number][];
  /** those of them in front of more than a wall's strip, by index, each with the lowest ground row of what it stands before: no cut at the walker's feet reaches over that row (`edge`) */
  before: ReadonlyMap<number, number>;
  front: Placed[];
  /** the lying things round it (their ids), by thing which of its threads stand over it, and all of those: not drawn */
  low: string;
  under: Map<string, number[]>;
  gone: ReadonlySet<number>;
}

/** A layer's insides, as far as writing a member's words needs them. */
interface Raw {
  frameDataIndices: Record<string, number>;
  getDataByteSize(): number;
  setSegmentNeedsUpdate(index: number): void;
  submitterNode: { instanceBufferLayout: { buffer: { viewF32: Float32Array; viewU32: Uint32Array } } };
}

/** A chunk on its way, made a stage at a time. */
interface Job {
  key: string;
  steps: Generator<void, Chunk | undefined>;
}

/** The mask row a lying thing's foot band starts at: the grass in front may cover what is below it (painted-blades-core.ts `FOOT_BAND`). */
function footRow(m: { w: number; h: number; d: ArrayLike<number> }, win: { x: number; y: number; width: number; height: number }, share = FOOT_BAND): number {
  let top = -1;
  let bottom = -1;
  for (let j = win.y; j < Math.min(m.h, win.y + win.height); j++) {
    for (let i = win.x; i < Math.min(m.w, win.x + win.width); i++) {
      if (!m.d[j * m.w + i]) continue;
      if (top < 0) top = j;
      bottom = j;
      break;
    }
  }
  return bottom + 1 - Math.floor((bottom - top + 1) * share);
}

const ALL: readonly [number, number, number, number] = [-1e9, -1e9, 1e9, 1e9];
/** how far past the view a layer's members still count as in it, art px: the sway, and a camera that moved after the step */
const SIGHT = 40;

const VERT_HEAD = `uniform vec4 uBend[${MAX_BENDS}];
uniform vec2 uReach;
uniform vec4 uBox;
uniform vec4 uMover[${MAX_MOVERS}];
uniform vec4 uMark[${MAX_MARKS}];
uniform vec3 uLand;
uniform vec4 uBladeWay;
uniform vec4 uBladePose;
uniform float uWindOn;
${WIND_GLSL}
void main ()`;

const VERT_LEAN = `float frame = animate(inFrame);
vec2 tip;
float front;
{
  vec2 root = vec2(positionX, positionY);
  vec2 art = (root - uLand.xy) * uLand.z;
  float own = fract(sin(dot(floor(art), vec2(12.9898, 78.233))) * 43758.5453);
  vec2 signal = uWindOn > 0.5 ? windAt(art) : vec2(0.0);
  float strong = length(signal);
  vec2 ground = art / vec2(${FIGURE_ART}, ${FIGURE_ART * WIND_DEPTH}) - uBladePose.xy;
  float phase = own * 6.2831853;
  float idle = uBladeWay.w > 0.0 ? 0.14 * sin(phase + uBladeWay.z) : 0.0;
  idle += 2.0 * uBladePose.z * (0.35 + 0.65 * strong / max(0.001, uBladeWay.w))
    * sin(6.2831853 * (ground.x + 0.43 * ground.y) / 0.7 + 0.9 * phase);
  tip = 2.0 * signal + idle * uBladeWay.xy;
  front = strong;
  float push = 0.0;
  for (int i = 0; i < ${MAX_BENDS}; i++) {
    vec4 b = uBend[i];
    if (b.z <= 0.0) continue;
    vec2 d = root - b.xy;
    float q = 1.0 - length(d / uReach);
    if (q <= 0.0) continue;
    float to = (d.x >= 0.0 ? 2.0 : -2.0) * min(1.0, q * 1.5) * b.z;
    if (abs(to) > abs(push)) push = to;
  }
  frame += floor(clamp(push, -2.0, 2.0) + 0.5);
}`;

const VERT_POSE = `if (y < 0.0) {
      float longBlade = height / 0.87;
      tip *= min(1.0, min(2.0, 0.9 * longBlade) / max(0.001, length(tip)));
      float rise = max(0.1 * height, 0.87 * sqrt(longBlade * longBlade - dot(tip, tip)) - 0.5 * tip.y);
      position.x += -y * tip.x * scaleX;
      position.y *= rise / max(0.001, height);
    }
    mat3 viewMatrix =`;

/** the real meadow's corners up a tuft, as its shader numbers them: foot, half height, tip, left and right of each */
const REAL_CORNERS = [0, 2, 4, 5, 1, 3] as const;
const VERT_JOINT = `if (inVertex > 3.5)
    {
        // half way up, left and right
        y = 0.5 - origin.y;
        v += 0.5 * h;
        tint = 0.5 * (inTintBL + inTintTL);
        if (inVertex > 4.5)
        {
            x = 1.0 - origin.x;
            u += w;
            tint = 0.5 * (inTintBR + inTintTR);
        }
    }
    else if (inVertex == 0.0)`;

const VERT_TINT = 'outTint = mix(vec4(1.0, 1.0, 1.0, tint.a), tint, tintBlend);';

const VERT_CUT = `gl_Position = uProjectionMatrix * vec4(position.xy, 1.0, 1.0);
{
  vec2 root = vec2(positionX, positionY);
  bool cut = root.x < uBox.x || root.x > uBox.z || root.y < uBox.y || root.y > uBox.w;
  for (int i = 0; i < ${MAX_MOVERS}; i++) {
    vec4 m = uMover[i];
    if (m.z <= 0.0) continue;
    if (root.y <= m.y + 0.5 * scaleY && root.y > m.y - m.w && abs(root.x - m.x) < m.z + 3.0 * scaleX && root.y - height * scaleY < m.y) cut = true;
  }
  for (int i = 0; i < ${MAX_MARKS}; i++) {
    vec4 m = uMark[i];
    if (m.z <= 0.0) continue;
    if (length((root - m.xy) / m.zw) < 1.0) cut = true;
  }
  if (cut) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;

const VERT_REAL_CUT = VERT_CUT
  .replace('  bool cut', `  vec2 across = inRotation.y > 0.0
    ? (vec2(-origin.x, 1.0 - origin.x) * width + vec2(min(0.0, bladePose.x), max(0.0, bladePose.x))) * scaleX
    : vec2(-3.0, 3.0) * scaleX;
  bool cut`)
  .replace('abs(root.x - m.x) < m.z + 3.0 * scaleX', 'root.x + across.y > m.x - m.z && root.x + across.x < m.x + m.z')
  .replace('height * scaleY', 'height * scaleY * bladePose.y');

/** The frame a thing is read from. A flame's flicker or a sway is the same thing standing there: its resting frame (a wind piece's unleaned one) or its first speaks for it, or the grass is placed again at every beat. */
const drawnFrame = (a: Phaser.GameObjects.Sprite, cycled: boolean): Phaser.Textures.Frame => {
  const f = a.frame;
  const rest = restFrame(String(f.name));
  if (rest && a.texture.has(rest)) return a.texture.get(rest);
  return cycled ? a.texture.get(0) : f;
};

/** Whether a thing still has the numbers it was read from: then what it gave stands. A turned one is read again each time; a frame that only sways (the same resting frame) is the same thing. */
const sameLook = (l: Look, a: Phaser.GameObjects.Sprite, logs: number): boolean => {
  if (l.frame !== a.frame) {
    if (l.turned || drawnFrame(a, l.cycled) !== l.drawn) return false;
    l.frame = a.frame;
  }
  if (l.turned || l.rotation !== a.rotation || l.x !== a.x || l.y !== a.y || l.scaleX !== a.scaleX || l.scaleY !== a.scaleY || l.originX !== a.originX || l.originY !== a.originY || l.flip !== a.flipX || l.depth !== a.depth || l.logs !== logs) return false;
  if (l.cropped !== a.isCropped) return false;
  if (l.cropped) {
    const c = (a as unknown as { _crop: { x: number; y: number; width: number; height: number } })._crop;
    if (l.crop[0] !== c.x || l.crop[1] !== c.y || l.crop[2] !== c.width || l.crop[3] !== c.height) return false;
  }
  const d = a.data;
  return l.cycled === !!(d && d.get('cycled'));
};

/** Whether any thread of a patch can show in a view given in art px. */
const inView = (i: number, j: number, vx: number, vy: number, vw: number, vh: number): boolean =>
  (i + 1) * CHUNK.w > vx && i * CHUNK.w < vx + vw && (j + 1) * CHUNK.h + topH() > vy && j * CHUNK.h - topH() < vy + vh;

/**
 * The blades' sheet as a texture, in parts: the scene's build runs them a few ms at a time behind the title (scenes/world.ts `build`), and what it did not run is made whole when the grass is
 * built. True once every frame is named; a sheet left half named by a scene that ended is gone on with.
 */
export function* threadSheet(textures: Phaser.Textures.TextureManager, real = false): Generator<void, boolean> {
  const { list } = yield* shapeParts();
  const key = threadKey(real);
  let tex = textures.exists(key) ? textures.get(key) : undefined;
  if (tex?.has(`${list.length - 1}:${real ? 0 : LEAN}`)) return true;
  yield;
  const a = atlasLayout(1024);
  yield;
  if (!tex) {
    const px = yield* atlasParts(a);
    yield;
    const c = document.createElement('canvas');
    c.width = a.w;
    c.height = a.h;
    const g = c.getContext('2d');
    if (!g) return false;
    // written in one go: a fill a px was 78,595 calls at load
    g.putImageData(new ImageData(px, a.w, a.h), 0, 0);
    yield;
    tex = textures.addCanvas(key, c) ?? undefined;
    if (!tex) return false;
    tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
  }
  for (const [n, f] of a.frames.entries()) {
    if (n % ATLAS_PART === 0) yield;
    if (!tex.has(f.name)) tex.add(f.name, 0, f.x, f.y, f.w, f.h);
  }
  return true;
}

export class PaintedThreads {
  private world?: World;
  private readonly slotSize: number;
  private readonly half: number;
  private x = 0;
  private y = 0;
  private cols = 0;
  private rows = 0;
  private ground?: Sheet;
  private front?: Sheet;
  private pieces: Sheet[] = [];
  /** chunks not in a slot: made ahead of the view, or pushed out of their slot and kept for the walk back (the oldest go first) */
  private readonly made = new Map<string, Chunk>();
  private job?: Job;
  private readonly heading = { x: 0, y: 0, atX: 0, atY: 0, time: 0, dt: 16 };
  /** each standing sprite as last read */
  /** what the sweeps made of each standing or lying thing, kept while its own numbers stay the same */
  private readonly looks = new WeakMap<Phaser.GameObjects.Sprite, Look>();
  /** how many standing or lying things the sweeps have looked at, from their own numbers (a test reads it: a sweep over a scene that did not change looks at none) */
  reads = 0;
  private readonly standing = new Map<string, number>();
  private readonly skirtThreads = new Map<string, Thread[]>();
  private skirtSig = '';
  private used = 0;
  private shown = true;
  /** the drawing context and camera whose shared shader settings are on the program in this picture (the lean draw); `forget` empties it */
  private drawn?: { context: object; camera: object };
  /** a new picture: the first thread layer drawn in it is set up whole again */
  private readonly forget = (): void => {
    this.drawn = undefined;
  };
  /** counts each time the threads that can cut a body were made anew (grass-rise.ts reads a standing body's cut again only then) */
  cutV = 0;
  /** the feet's edges already found, by body; emptied when the threads change */
  private readonly edges = new Map<string, ReturnType<typeof threadEdge>>();
  private slots: (Chunk | undefined)[] = [];
  private frontSlots: (Pick<Chunk, 'tints' | 'gone'> | undefined)[] = [];
  private statics: Static[] = [];
  /** what lies under the grass's layer: no thread is drawn over one */
  private lies: Static[] = [];
  private staticSig = '';
  private scannedAt = -1e9;
  /** the look round under way, and whether one has been finished since the grass was made */
  private sweep?: Generator<void, void>;
  private swept = false;
  private logSig?: string;
  /** a log's ground was not there yet: its skirt is asked again */
  private waiting = false;
  private skirt: Placed[] = [];
  private dirty = true;
  /** where she stood and at what depth when the front layers were made for the tool in her hand */
  private held?: { ax: number; ay: number; depth: number };
  /** the pictures in a row in which the tool in her hand was not what the layers were made for */
  private heldFor = 0;
  /** her depth in the last picture with a tool in her hand */
  private heldSeen?: number;
  private shadeSeen = -1;
  private wetSeen = 0;
  private shadeAt = -1e9;
  /** the retints so far: a kept chunk tinted before the last one is tinted again when it is taken */
  private passes = 0;
  private settle = 0;
  /** coverOver's answers, a standing thing's place each: it is asked every frame of the night, and only a chunk placed or filled changes it */
  private readonly covers = new Map<string, (CasterCover & { key: string }) | undefined>();
  private stale: number[] = [];
  /** how many of `stale`, its first ones, lie out of the view while a pass hurries: they are taken last, one a frame */
  private far = 0;
  private flowers?: (x: number, y: number) => boolean;
  /** the corners of the real meadow's tufts, one buffer for all its layers */
  private corners?: Phaser.Renderer.WebGL.Wrappers.WebGLBufferWrapper;
  private readonly trail = new Trail();
  private readonly bend = new Float32Array(MAX_BENDS * 4);
  private readonly bladeWay = new Float32Array(4);
  private readonly bladePose = new Float32Array(4);
  /** the walker's two feet, art px, and where they are from her sprite's place, eased */
  private readonly feet = [0, 1].map(() => ({ x: 0, y: 0, dx: 0, dy: 0, k: 1, on: false }));
  private readonly steps = [0, 1].map(() => new Trail(0.2, 0.12));
  private readonly soles = new WeakMap<object, ReturnType<typeof solesOf>>();
  /** when it was last asked, ms */
  private feetAt = 0;
  /** the trial's wave: its rows, and each blade's own sway and the tone's share */
  private readonly ownWave = new Float32Array(2);
  private readonly land = new Float32Array(3);
  private readonly reach: Float32Array;
  /** this layer's own CPU time, ms (a rig reads it): `frame` is the frame now being made (the step, the feet's cuts and the draws), the rest sum the finished frames */
  readonly cost = { frames: 0, ms: 0, max: 0, frame: 0 };

  constructor(private readonly art: number, private readonly host: ThreadsHost) {
    this.slotSize = host.realRoot ? REAL_SLOT : SLOT;
    this.half = host.realRoot ? 18 : HALF;
    this.reach = new Float32Array([BEND.rx / art, BEND.ry / art]);
    if (host.wave) this.ownWave.set([0, host.wave.tone]);
  }

  /** (x, y) is the land's origin in world px. */
  build(world: World, x: number, y: number): boolean {
    this.world = world;
    // a look round begun on the scene before holds that scene's view and list: it is dropped, and the first look of this one is taken whole
    this.sweep = undefined;
    this.swept = false;
    this.scannedAt = -1e9;
    const cam = world.cameras.main;
    cam.off(Phaser.Cameras.Scene2D.Events.FOLLOW_UPDATE, this.follow);
    cam.on(Phaser.Cameras.Scene2D.Events.FOLLOW_UPDATE, this.follow);
    // the lean draw's shared settings hold for one picture: `loop.frame` alone does not say so, for only the loop's own clock moves it and a picture may be stepped by hand (`game.step`)
    world.game.events.off(Phaser.Core.Events.PRE_RENDER, this.forget);
    world.game.events.on(Phaser.Core.Events.PRE_RENDER, this.forget);
    world.events.once(Phaser.Scenes.Events.SHUTDOWN, () => world.game.events.off(Phaser.Core.Events.PRE_RENDER, this.forget));
    this.x = x;
    this.y = y;
    this.land.set([x, y, this.art]);
    if (!(world.game.renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer) || !whole(threadSheet(world.textures, !!this.host.realRoot))) return false;
    // a layer is made and patched once here, so an engine that cannot says so while the blades are still on
    this.discard(this.sheet(1, GROUND_DEPTH));
    return true;
  }

  /** The threads drawn in front of a standing thing at depth `from`, over its rectangle (world px), as one cover: the night's pool leaves those px the ground's light (#1204). */
  coverOver(pb: { x: number; y: number; width: number; height: number }, from: number): (CasterCover & { key: string }) | undefined {
    if (!this.shown) return undefined;
    const art = this.art;
    const x0 = Math.floor((pb.x - this.x) * art);
    const y0 = Math.floor((pb.y - this.y) * art);
    const w = Math.ceil(pb.width * art);
    const h = Math.ceil(pb.height * art);
    const asked = `${x0},${y0},${w},${h},${from}`;
    if (this.covers.has(asked)) return this.covers.get(asked);
    if (this.covers.size >= 256) this.covers.clear();
    this.covers.set(asked, undefined);
    let alpha: Uint8Array | undefined;
    let hash = 0;
    for (const c of this.slots) {
      if (!c || (c.i + 1) * CHUNK.w + this.half < x0 || c.i * CHUNK.w - this.half > x0 + w || (c.j + 1) * CHUNK.h < y0 || c.j * CHUNK.h - topH() > y0 + h) continue;
      for (const { t, lb } of c.front) {
        if (lb < from - 1e-4 || t.x + this.half < x0 || t.x - this.half >= x0 + w || t.y < y0 || t.y - t.h >= y0 + h) continue;
        for (const p of shapes().list[t.shape]!.px) {
          const px = t.x + p.d - x0;
          const py = t.y - p.r - y0;
          if (px >= 0 && px < w && py >= 0 && py < h) {
            alpha ??= new Uint8Array(w * h);
            alpha[py * w + px] = Math.max(alpha[py * w + px]!, Math.round(p.a * 255));
          }
        }
        hash = (Math.imul(hash, 31) + t.x * 65536 + t.y) | 0;
      }
    }
    if (!alpha) return undefined;
    const view = { bx: this.x + x0 / art, by: this.y + y0 / art, bw: w / art, bh: h / art, cutX: 0, cutY: 0, cutW: w, cutH: h, flipX: false };
    const cover = { key: `threads@${x0},${y0},${w},${h}#${hash}`, view, alpha, aw: w, ah: h };
    this.covers.set(asked, cover);
    return cover;
  }

  /** A layer of `size` empty members, its shader patched and its draws timed. */
  private sheet(size: number, depth: number): Sheet {
    const world = this.world!;
    const real = !!this.host.realRoot;
    const layer = world.add.spriteGPULayer(threadKey(real), size);
    const raw = layer as unknown as Raw;
    if (raw.getDataByteSize() !== WORDS * 4) throw new Error(`threads: a layer's member is ${raw.getDataByteSize()} bytes`);
    // a new buffer is all zeros, which is what `write` puts for an empty member: `addMember` a thousand times over took 4 to 7 ms of one frame
    layer.memberCount = size;
    layer.setAllSegmentsNeedUpdate();
    layer.setLighting(true).setDepth(depth);
    world.noCast.add(layer);
    const out: Sheet = { layer, size, box: new Float32Array(ALL), movers: new Float32Array(MAX_MOVERS * 4), marks: new Float32Array(MAX_MARKS * 4), reach: new Float32Array(ALL), frames: shapes().list.map((_, k) => raw.frameDataIndices[restName(k)]!), filled: size };
    const node = layer.submitterNode as unknown as {
      programManager: { currentConfig: { base: { vertexShader: string; fragmentShader: string } }; setBaseShader(n: string, v: string, f: string): void; setUniform(n: string, v: unknown): void };
      setupUniforms(context: unknown): void;
      vertexBufferLayout: { buffer: unknown };
    };
    if (real) node.vertexBufferLayout.buffer = this.corners ??= (world.game.renderer as Phaser.Renderer.WebGL.WebGLRenderer).createVertexBuffer(new Uint8Array(REAL_CORNERS).buffer, WebGL2RenderingContext.STATIC_DRAW);
    const base = node.programManager.currentConfig.base;
    let vs = base.vertexShader;
    const swap = (from: string, to: string): void => {
      if (!vs.includes(from)) throw new Error(`threads: the layer's shader has no ${from}`);
      vs = vs.replace(from, to);
    };
    const wave = this.host.wave;
    swap('void main ()', `${wave ? 'uniform vec2 uOwnWave;\n' : ''}${real ? REAL_BEND : ''}${VERT_HEAD}`);
    let lean = VERT_LEAN;
    let pose = VERT_POSE;
    if (real) {
      // a tuft of the real meadow bends by its own height's reach; what stands beside it (a tuft round a log) keeps the thread's
      // a slot with no tuft in it leaves here, before the wind is read and the bodies are asked
      lean = 'if (scaleX == 0.0) {\n  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);\n  return;\n}\nvec3 bladePose = vec3(0.0, 1.0, 1.0);\nvec2 joint = vec2(0.5, 1.0);\n' + lean.replace(
        'frame +=',
        `if (inRotation.y > 0.0) {\n    bladePose = bendBlade(inRotation.y, realWind(signal, strong, uBladeWay.w, fract(own * 7.31)) + 0.5 * idle * uBladeWay.xy + 0.5 * shove, lay, joint);\n  } else frame +=`,
      );
      // a foot of the walker's lays what it treads on; from a creature's body it leans straight away, not only to its left or right: beside it aside, before it toward the eye
      lean = lean
        .replace('float push = 0.0;', 'float push = 0.0;\n  vec2 shove = vec2(0.0);\n  vec2 lay = vec2(0.0);')
        .replace('vec2 d = root - b.xy;', 'vec2 d = root - b.xy;\n    if (b.w > 0.0 && inRotation.y > 0.0) {\n      vec2 laid = b.z * footLay(d * uLand.z, own);\n      if (dot(laid, laid) > dot(lay, lay)) lay = laid;\n      continue;\n    }')
        .replace('if (abs(to) > abs(push)) push = to;', 'if (abs(to) > abs(push)) push = to;\n    vec2 away = abs(to) * d / uReach / max(0.2, 1.0 - q);\n    if (dot(away, away) > dot(shove, shove)) shove = away;');
      // a tuft along a log is as stiff as the meadow's blades of its height
      pose = pose.replace('if (y < 0.0) {', 'if (y < 0.0 && inRotation.y <= 0.0) {\n      tip *= bladeFree(height);');
      swap('if (inVertex == 0.0)', VERT_JOINT);
      const position = 'position = viewMatrix * transformMatrix * position;';
      swap(position, `bool midway = y < -0.25 && y > -0.75;\n    position.x -= (midway ? -joint.x : y) * bladePose.x * scaleX;\n    position.y *= midway ? joint.y : bladePose.y;\n    ${position}`);
    }
    swap('float frame = animate(inFrame);', lean);
    swap('mat3 viewMatrix =', pose);
    if (wave || real) swap(VERT_TINT, `${VERT_TINT}${wave ? '\n    outTint.rgb *= 1.0 + uOwnWave.y * front;' : ''}${real ? '\n    outTint.rgb *= bladePose.z;' : ''}`);
    swap('gl_Position = uProjectionMatrix * vec4(position.xy, 1.0, 1.0);', real ? VERT_REAL_CUT : VERT_CUT);
    node.programManager.setBaseShader(real ? 'SpriteGPULayerRealGrass' : 'SpriteGPULayerThreads', vs, base.fragmentShader);
    const setup = node.setupUniforms;
    node.setupUniforms = (context: unknown): void => {
      setup.call(node, context);
      const p = node.programManager;
      p.setUniform('uBend[0]', this.bend);
      p.setUniform('uReach', this.reach);
      p.setUniform('uBox', out.box);
      p.setUniform('uMover[0]', out.movers);
      p.setUniform('uMark[0]', out.marks);
      p.setUniform('uLand', this.land);
      const wind = this.host.wind();
      wind?.bind(3);
      p.setUniform('uWindField', 3);
      p.setUniform('uWindOn', wind ? 1 : 0);
      if (wind) p.setUniform('uWindBox', wind.grid.box);
      p.setUniform('uBladeWay', this.bladeWay);
      p.setUniform('uBladePose', this.bladePose);
      if (wave) p.setUniform('uOwnWave', this.ownWave);
    };
    this.lean(layer, out);
    // own CPU time: what others have batched is flushed first, untimed, then this layer's draw is clocked
    const clocked = layer as unknown as { _renderSteps: ((...a: unknown[]) => void)[] };
    const nodes = world.game.renderer as unknown as { renderNodes: { startStandAloneRender(): void } };
    clocked._renderSteps = clocked._renderSteps.map((step) => (...a: unknown[]): void => {
      nodes.renderNodes.startStandAloneRender();
      const t = performance.now();
      step.apply(layer, a);
      this.cost.frame += performance.now() - t;
    });
    return out;
  }

  /**
   * All the thread layers share one shader program, and a program keeps its uniforms. The first thread layer drawn in a frame is set up by the engine; each later one sends only the three
   * uniforms that are its own and draws. A layer whose members changed takes the engine's whole path, which uploads them.
   */
  private lean(layer: Phaser.GameObjects.SpriteGPULayer, out: Sheet): void {
    const sub = layer.submitterNode as unknown as Submitter;
    const gpu = layer as unknown as { bufferUpdateSegments: number; frameDataTexture: unknown; frame: { source: { glTexture: unknown } }; memberCount: number };
    const count = this.host.realRoot ? REAL_CORNERS.length : 4;
    const { renderer } = sub.manager;
    // the engine's whole path draws four corners a member, by a number of its own
    const engine = sub.run;
    let draw = renderer.drawInstancedArrays;
    const six: typeof draw = (c, textures, program, vao, first, _four, instances) => draw.call(renderer, c, textures, program, vao, first, count, instances);
    const full = count === 4 ? engine : function (this: Submitter, context: { camera: object }): void {
      draw = renderer.drawInstancedArrays;
      renderer.drawInstancedArrays = six;
      try {
        engine.call(this, context);
      } finally {
        renderer.drawInstancedArrays = draw;
      }
    };
    let own: ReturnType<Submitter['programManager']['getCurrentProgramSuite']> = null;
    let textures: unknown[] = [];
    sub.run = (context) => {
      const was = this.drawn;
      if (own && was && was.context === context && was.camera === context.camera && !gpu.bufferUpdateSegments) {
        sub.manager.startStandAloneRender();
        own.program.setUniform('uBox', out.box);
        own.program.setUniform('uMover[0]', out.movers);
        own.program.setUniform('uMark[0]', out.marks);
        sub.manager.renderer.drawInstancedArrays(context, textures, own.program, own.vao, 0, count, gpu.memberCount);
        return;
      }
      full.call(sub, context);
      own = sub.programManager.getCurrentProgramSuite();
      textures = [gpu.frame.source.glTexture, gpu.frameDataTexture, sub.manager.renderer.normalTexture, this.host.wind()?.texture];
      if (own) this.drawn = { context, camera: context.camera };
    };
  }

  private discard(s: Sheet | undefined): void {
    if (!s) return;
    this.world!.noCast.delete(s.layer);
    s.layer.destroy();
  }

  /** A thread into a layer's member, as its words, straight into the layer's buffer: the layer's own editMember is some twenty times this cost. */
  private write(sheet: Sheet, at: number, t: Seed | undefined, tint?: [number, number]): void {
    const layer = sheet.layer as unknown as Raw;
    const { viewF32: f, viewU32: u } = layer.submitterNode.instanceBufferLayout.buffer;
    const o = at * WORDS;
    f.fill(0, o, o + WORDS);
    if (t && tint) {
      f[o] = this.x + (t.x + 0.5) / this.art;
      f[o + 4] = this.y + (t.y + 1) / this.art;
      f[o + 12] = f[o + 16] = 1 / this.art;
      f[o + 20] = 1;
      f[o + 24] = sheet.frames[t.shape]!;
      f[o + 28] = 1;
      u[o + 32] = u[o + 34] = Phaser.Renderer.WebGL.Utils.getTintAppendFloatAlpha(tint[0], 1);
      u[o + 33] = u[o + 35] = Phaser.Renderer.WebGL.Utils.getTintAppendFloatAlpha(tint[1], 1);
      f[o + 36] = 0.5;
      const tuft = this.host.realRoot && shapes().list[t.shape]!.real;
      if (tuft) {
        // Rotation stays at zero. Its unused animation amplitude carries the blade height.
        f[o + 9] = t.h;
        f[o + 36] = (0.5 - tuft.left) / tuft.width;
      }
      f[o + 37] = 1;
      f[o + 40] = f[o + 41] = 1;
    }
    layer.setSegmentNeedsUpdate(at);
  }

  private tint(t: Thread, base = baseFactor(t.h, shapes().list[t.shape]!.soft)): [number, number] {
    return tints(t, base * (1 - SHADE_K * Math.max(0, this.host.shade(t.x, t.y))) * (1 - (this.host.wet?.(t.x, t.y) ?? 0)));
  }

  private ready(i: number, j: number): boolean {
    const made = this.host.made(i, j);
    if (made !== 'own') return made !== 'wait';
    return this.host.ready(i * CHUNK.w - FIELD_MARGIN, j * CHUNK.h - FIELD_MARGIN, CHUNK.w + 2 * FIELD_MARGIN, CHUNK.h + 2 * FIELD_MARGIN);
  }

  /** A chunk, in stages: the ground is read, its bare px are found, the threads are sown, lit and placed. */
  private *grow(i: number, j: number, key: string, flowers: ThreadFrame['flowers']): Generator<void, Chunk | undefined> {
    if (!this.ready(i, j)) return undefined;
    const made = this.host.made(i, j);
    if (made !== 'own' && made !== 'wait') {
      const chunk = this.lay(i, j, key, unpackChunk(made).slice(0, this.slotSize));
      yield;
      this.place(chunk);
      return chunk;
    }
    const x = i * CHUNK.w - FIELD_MARGIN;
    const y = j * CHUNK.h - FIELD_MARGIN;
    const patch = this.host.ground(x, y, CHUNK.w + 2 * FIELD_MARGIN, CHUNK.h + 2 * FIELD_MARGIN);
    yield;
    const plant = this.host.plants(x, y, patch.w, patch.h);
    yield;
    const flower = (this.flowers ??= flowerTest(flowers));
    if (this.host.realRoot) {
      const threads = (yield* realChunkParts(i, j, patch, this.host.realRoot, (ax, ay) => plant(ax, ay) || flower(ax, ay))).slice(0, this.slotSize);
      yield;
      const chunk = this.lay(i, j, key, threads);
      yield;
      this.place(chunk);
      return chunk;
    }
    const bare = bareTest(barePatch(patch, i, j), flower);
    yield;
    const meadow = (ax: number, ay: number): boolean => this.host.meadow(ax, ay);
    const body = chunkThreads(i, j, { meadow, bare, colour: (ax, ay) => footColour(patch, ax, ay) });
    yield;
    const field = edgeField(meadow, x, y, patch.w, patch.h);
    yield;
    const threads = edgeGrass(i, j, body, { meadow, bare, plant, patch }, field).threads.slice(0, this.slotSize);
    yield;
    const chunk = this.lay(i, j, key, threads);
    yield;
    this.place(chunk);
    return chunk;
  }

  private lay(i: number, j: number, key: string, threads: Thread[]): Chunk {
    return { key, i, j, threads, lit: this.passes, tints: threads.map((t) => this.tint(t)), near: '', hits: new Map(), wins: [], before: new Map(), front: [], low: '', under: new Map(), gone: new Set() };
  }

  private finish(steps: Job['steps']): Chunk | undefined {
    for (;;) {
      const r = steps.next();
      if (r.done) return r.value;
    }
  }

  /** A chunk made ahead, brought up to the shadows and the sprites as they stand now. */
  private take(key: string): Chunk | undefined {
    const c = this.made.get(key);
    if (!c) return undefined;
    this.made.delete(key);
    if (c.lit !== this.passes) {
      c.lit = this.passes;
      c.tints = c.threads.map((t) => this.tint(t));
      this.fronts(c);
    }
    this.place(c);
    return c;
  }

  /** A slot's ground threads written again; `placed` when every thread stands where it did, lit anew: what is known of the feet's cuts and of what the grass covers rests on their places alone, and is kept. */
  private fill(slot: number, chunk: Chunk | undefined, placed = false): void {
    const g = this.ground!;
    const was = this.slots[slot];
    const n = chunk?.threads.length ?? 0;
    const upto = Math.max(n, was?.threads.length ?? 0);
    for (let k = 0; k < upto; k++) this.write(g, slot * this.slotSize + k, chunk?.gone.has(k) ? undefined : chunk?.threads[k], chunk?.tints[k]);
    this.slots[slot] = chunk;
    if (was && was.key !== chunk?.key) {
      this.made.delete(was.key);
      this.made.set(was.key, was);
    }
    if (placed) return;
    this.covers.clear();
    this.edges.clear();
    this.cutV++;
    if ((chunk?.front.length ?? 0) || (was?.front.length ?? 0)) this.dirty = true;
  }

  /** Where a thread stands among the sprites it overlaps: in front of the nearest at `lb`, behind the farthest at `ub`. */
  private window(t: Seed, near: readonly Static[], lb = -Infinity): Window {
    let lo = lb;
    let hi = Infinity;
    const depth = this.y + (t.y + 1) / this.art;
    for (const s of near) {
      const [l, r] = spanOf(t.shape);
      if (!(t.x + r > s.x && t.x + l < s.x + s.w && t.y + 1 > s.y && t.y - t.h < s.y + s.h) || !s.hits(t.x + l, t.y - t.h + 1, t.x + r, t.y + 1)) continue;
      const row = s.foot?.get(t.x);
      const before = row === undefined ? s.depth < depth + s.slack : t.y >= row;
      if (before) lo = Math.max(lo, s.depth);
      else hi = Math.min(hi, s.depth);
    }
    return { lb: lo, ub: hi };
  }

  /** The threads of a chunk that overlap a sprite, by index. They come sorted by their row, so only the sprite's own rows are walked. */
  private overlaps(chunk: Chunk, s: Static): number[] {
    const threads = chunk.threads;
    let lo = 0;
    let hi = threads.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (threads[mid]!.y + 1 <= s.y) lo = mid + 1;
      else hi = mid;
    }
    const out: number[] = [];
    for (let k = lo; k < threads.length && threads[k]!.y - topH() < s.y + s.h; k++) {
      const t = threads[k]!;
      const [l, r] = spanOf(t.shape);
      if (t.x + r > s.x && t.x + l < s.x + s.w && t.y - t.h < s.y + s.h && (shapes().list[t.shape]!.real ? (s.pad === undefined || tuftNear(t, s, s.pad)) && tuftOver(t, s.hits) : s.hits(t.x + l, t.y - t.h + 1, t.x + r, t.y + 1))) out.push(k);
    }
    return out;
  }

  /** Each thread's window among the chunk's sprites; a sprite already matched is not matched again. Says whether anything could have changed. */
  private place(chunk: Chunk): boolean {
    this.covers.clear();
    const cleared = this.clear(chunk);
    const x0 = chunk.i * CHUNK.w - this.half;
    const y0 = chunk.j * CHUNK.h - topH();
    const near = this.statics.filter((s) => s.x < x0 + CHUNK.w + 2 * this.half && s.x + s.w > x0 && s.y < y0 + CHUNK.h + topH() && s.y + s.h > y0);
    const ids = near.map((s) => s.id).join(';');
    if (ids === chunk.near) {
      if (cleared) this.fronts(chunk);
      return cleared;
    }
    chunk.near = ids;
    const hits = new Map<string, number[]>();
    const wins = new Map<number, Window & { buried?: boolean }>();
    // a wall's strip is there only while somebody stands behind that wall, and comes and goes as they walk: it says nothing of what lies behind the walker's feet
    const solid = new Map<number, number>();
    for (const s of near) {
      const strip = s.id.includes('painted:walls@');
      const list = chunk.hits.get(s.id) ?? this.overlaps(chunk, s);
      hits.set(s.id, list);
      for (const k of list) {
        const t = chunk.threads[k]!;
        let win = wins.get(k);
        if (!win) wins.set(k, (win = { lb: -Infinity, ub: Infinity }));
        const row = s.foot?.get(t.x);
        const before = row === undefined ? s.depth < this.y + (t.y + 1) / this.art + s.slack : t.y >= row;
        if (before && !strip) solid.set(k, Math.max(solid.get(k) ?? -Infinity, row ?? Math.round((s.depth - this.y) * this.art) - 1));
        meet(win, s.depth, before, () => s.hits(t.x, t.y, t.x + 1, t.y + 1), s.skirt);
      }
    }
    chunk.hits = hits;
    chunk.wins = [...wins].filter(([, w]) => w.lb > -Infinity && !w.buried).sort((a, b) => a[0] - b[0]).map(([k, w]) => [k, w.lb, w.ub]);
    const before = new Map(chunk.wins.flatMap(([k]) => (solid.has(k) ? [[k, solid.get(k)!] as const] : [])));
    if (before.size !== chunk.before.size || [...before].some(([k, ground]) => chunk.before.get(k) !== ground)) {
      chunk.before = before;
      this.edges.clear();
      this.cutV++;
    }
    this.fronts(chunk);
    return true;
  }

  private fronts(chunk: Chunk): void {
    chunk.front = chunk.wins.filter(([k]) => !chunk.gone.has(k)).map(([k, lb, ub]) => ({ lb, ub, t: chunk.threads[k]!, tint: chunk.tints[k]! }));
  }

  /** The threads that stand over a lying thing, which are not drawn; says whether that set changed. */
  private clear(chunk: Chunk): boolean {
    const x0 = chunk.i * CHUNK.w - this.half;
    const y0 = chunk.j * CHUNK.h - topH();
    const near = this.lies.filter((s) => s.x < x0 + CHUNK.w + 2 * this.half && s.x + s.w > x0 && s.y < y0 + CHUNK.h + topH() && s.y + s.h > y0);
    const ids = near.map((s) => s.id).join(';');
    if (ids === chunk.low) return false;
    chunk.low = ids;
    const under = new Map<string, number[]>();
    const gone = new Set<number>();
    for (const s of near) {
      const list = chunk.under.get(s.id) ?? this.overlaps(chunk, s);
      under.set(s.id, list);
      for (const k of list) gone.add(k);
    }
    chunk.under = under;
    if (gone.size === chunk.gone.size && [...gone].every((k) => chunk.gone.has(k))) return false;
    chunk.gone = gone;
    return true;
  }

  /** Looks round twice a second, a share of each frame at a time; the first look is taken whole, so no frame shows grass over a standing thing. */
  private scan(frame: ThreadFrame): void {
    if (!this.sweep) {
      if (frame.time - this.scannedAt < 500) return;
      this.scannedAt = frame.time;
      this.sweep = this.lookRound(frame);
    }
    if (!runFor(this.sweep, this.swept ? SCAN_MS : Infinity, () => performance.now())) return;
    this.sweep = undefined;
    this.swept = true;
  }

  /** A thing read from its own numbers. */
  private makeLook(a: Phaser.GameObjects.Sprite, low: boolean, logs: number, old: Look | undefined): Look {
    this.reads++;
    const key = a.texture.key;
    const cycled = !!(a.data && a.data.get('cycled'));
    const f = drawnFrame(a, cycled);
    const sx = Math.abs(a.scaleX);
    const sy = Math.abs(a.scaleY);
    const left = a.x - a.originX * f.cutWidth * sx;
    const top = a.y - a.originY * f.cutHeight * sy;
    // a turned sprite's box is the engine's; an upright one's is its drawing's
    const bounds = a.rotation && !low ? a.getBounds() : undefined;
    const cropped = a.isCropped;
    const c = cropped ? (a as unknown as { _crop: { x: number; y: number; width: number; height: number } })._crop : undefined;
    const win = c ? { x: c.x, y: c.y, width: c.width, height: c.height } : { x: 0, y: 0, width: f.cutWidth, height: f.cutHeight };
    const id = `${key}|${f.name}|${Math.round(left)},${Math.round(top)}|${Math.round(a.depth)}|${a.flipX}|${logs}|${win.x},${win.y},${win.width},${win.height}`;
    const full = `${id}|${a.depth}|${left},${top}`;
    const look: Look = {
      frame: a.frame, x: a.x, y: a.y, scaleX: a.scaleX, scaleY: a.scaleY, originX: a.originX, originY: a.originY, flip: a.flipX, depth: a.depth, cycled, cropped, crop: c ? [c.x, c.y, c.width, c.height] : [0, 0, 0, 0], logs,
      turned: !!bounds,
      rotation: a.rotation,
      x0: bounds ? bounds.x : left, y0: bounds ? bounds.y : top, x1: bounds ? bounds.right : left + f.cutWidth * sx, y1: bounds ? bounds.bottom : top + f.cutHeight * sy,
      id, full, drawn: f, sx, sy, left, top, win, bounds,
    };
    // the same thing as before, in the same place: the same record, for whatever holds on to it
    if (old?.was && old.was.id === full) look.was = old.was;
    return look;
  }

  /** A standing or lying thing's record: where it is, whether a px of it lies in a rectangle, where its foot is. */
  private statik(a: Phaser.GameObjects.Sprite, look: Look, low: boolean, log: readonly (readonly [number, number, number])[] | undefined): Static {
    const { drawn: f, sx, sy, left, top, win, bounds: b } = look;
    const flip = look.flip;
    const rect = b ? { x: (b.x - this.x) * this.art, y: (b.y - this.y) * this.art, w: b.width * this.art, h: b.height * this.art } : { x: (left + win.x * sx - this.x) * this.art, y: (top + win.y * sy - this.y) * this.art, w: win.width * sx * this.art, h: win.height * sy * this.art };
    const m = b ? null : this.host.mask(f);
    const art = this.art;
    const ox = this.x;
    const oy = this.y;
    // a thing that presses the grass round it (lain.ts, art px) has no foot band, and no thread within that reach of it
    const press = (low && (a.data?.get('pressed') as number | undefined)) || 0;
    const end = low && m && !press ? footRow(m, win) : Infinity;
    const half = low && m && !press && this.host.realRoot ? footRow(m, win, TUFT_COVER) : end;
    const hits: Static['hits'] = !m
      ? () => true
      : (x0, y0, x1, y1, upper) => {
          for (let ay = y0 - press; ay < y1 + press; ay++) {
            const j = Math.floor((oy + (ay + 0.5) / art - top) / sy);
            if (j < win.y || j >= Math.min(m.h, win.y + win.height, upper ? half : end)) continue;
            for (let ax = x0 - press; ax < x1 + press; ax++) {
              let i = Math.floor((ox + (ax + 0.5) / art - left) / sx);
              if (i < win.x || i >= Math.min(m.w, win.x + win.width)) continue;
              if (flip) i = m.w - 1 - i;
              if (m.d[j * m.w + i]) return true;
            }
          }
          return false;
        };
    return { id: look.full, depth: a.depth, slack: rowSlack(a.texture.key), ...rect, ...(log ? { foot: new Map(log.map(([x, y]) => [x, y])) } : {}), ...(a.data?.get('skirt') ? { skirt: true } : {}), ...(m ? { pad: press + 1 } : {}), hits };
  }

  /** The sprites standing in and round the view; a change replaces the chunks' windows. What a look starts from (the view, the people, the logs, the list) is copied, for it runs over several frames. */
  private *lookRound(frame: ThreadFrame): Generator<void, void> {
    const world = this.world!;
    const view = world.cameras.main.worldView;
    const v = { x: view.x, y: view.y, right: view.right, bottom: view.bottom };
    const pad = (MARGIN + CHUNK.w) / this.art;
    const people = new Set(this.host.people());
    const feet = new Map<Phaser.GameObjects.GameObject, readonly (readonly [number, number, number])[]>();
    for (const [a, f] of frame.logs) feet.set(a, f);
    const out: Static[] = [];
    const lies: Static[] = [];
    const sig: string[] = [];
    let seen = 0;
    // a copy: the engine sorts its list in place by depth
    for (const a of world.children.list.slice() as Phaser.GameObjects.Sprite[]) {
      if (++seen % SCAN_STRIDE === 0) yield;
      // gone since the look began
      if (!a.scene) continue;
      const key = a.texture?.key;
      if (!key || !a.visible || a.alpha < 0.02 || a.depth >= SKY_DEPTH) continue;
      // under the grass's own layer a thing lies; over it, it stands among the threads
      const low = a.depth <= GROUND_DEPTH;
      let kind = this.standing.get(key);
      if (kind === undefined) this.standing.set(key, (kind = (STANDING.test(key) ? 1 : 0) + (LIES.test(key) ? 2 : 0)));
      // a tool in a hand has a thing's picture but stands nowhere: grass before it would cover the blade, and move with every swing
      if (!(kind & (low ? 2 : 1)) || people.has(a) || a.data?.get('held')) continue;
      const log = feet.get(a);
      let look = this.looks.get(a);
      if (!look || !sameLook(look, a, log?.length ?? 0)) this.looks.set(a, (look = this.makeLook(a, low, log?.length ?? 0, look)));
      if (look.x1 < v.x - pad || look.x0 > v.right + pad || look.y1 < v.y - pad || look.y0 > v.bottom + pad) continue;
      sig.push(look.id);
      const was = (look.was ??= this.statik(a, look, low, log));
      (low ? lies : out).push(was);
    }
    // the windows are placed again on a frame of their own
    yield;
    const all = sig.join(';');
    if (this.waiting) this.logSig = undefined;
    if (all === this.staticSig) return;
    this.staticSig = all;
    this.statics = out;
    this.lies = lies;
    this.slots.forEach((c, n) => {
      if (!c) return;
      const had = c.gone;
      if (!this.place(c)) return;
      this.dirty = true;
      if (c.gone !== had) this.fill(n, c);
    });
    this.logSig = undefined;
  }

  /** The short threads along a lying thing's lower edge, with the ground's colour under each. */
  private skirtOf(feet: readonly (readonly [number, number, number])[], flower: (x: number, y: number) => boolean): Thread[] | undefined {
    const seeds = skirtSeeds(feet.map(([x, y]) => [x, y] as const));
    if (!seeds.length) return [];
    const xs = seeds.map((s) => s.x);
    const ys = seeds.map((s) => s.y);
    const x = Math.min(...xs) - 2;
    const y = Math.min(...ys) - 2;
    const w = Math.max(...xs) + 3 - x;
    const h = Math.max(...ys) + 3 - y;
    if (!this.host.ready(x, y, w, h)) return undefined;
    const patch = this.host.ground(x, y, w, h);
    return seeds.filter((s) => this.host.meadow(s.x, s.y) && !flower(s.x, s.y)).map((s) => ({ ...s, ...footColour(patch, s.x, s.y) }));
  }

  /** The short threads along the lying things' lower edges, each in a layer just over its log. */
  private skirts(frame: ThreadFrame): void {
    const logs = frame.logs.filter(([a]) => a.active && a.visible && a.alpha > 0.02);
    const sig = logs.map(([a, f]) => `${f.length}@${f[0]?.[0]},${f[0]?.[1]},${Math.round(a.depth)}`).join(';');
    if (sig === this.logSig) return;
    this.logSig = sig;
    this.waiting = false;
    const was = this.skirt;
    this.skirt = [];
    const flower = (this.flowers ??= flowerTest(frame.flowers));
    for (const [a, feet] of logs) {
      const along = `${feet.length}@${feet[0]?.[0]},${feet[0]?.[1]}`;
      let threads = this.skirtThreads.get(along);
      if (!threads) {
        threads = this.skirtOf(feet, flower);
        if (!threads) {
          this.waiting = true;
          continue;
        }
        this.skirtThreads.set(along, threads);
      }
      // over its own log, and in front of or behind whatever else it meets
      // only what meets the rectangle round all this log's threads can meet one of them
      let x0 = Infinity;
      let y0 = Infinity;
      let x1 = -Infinity;
      let y1 = -Infinity;
      for (const t of threads) {
        const [l, r] = spanOf(t.shape);
        x0 = Math.min(x0, t.x + l);
        y0 = Math.min(y0, t.y - t.h);
        x1 = Math.max(x1, t.x + r);
        y1 = Math.max(y1, t.y + 1);
      }
      const others = this.statics.filter((o) => o.depth !== a.depth && x1 > o.x && x0 < o.x + o.w && y1 > o.y && y0 < o.y + o.h);
      for (const t of threads) this.skirt.push({ ...this.window(t, others, a.depth), t, tint: this.tint(t, SKIRT_BASE) });
    }
    const placed = this.skirt.map((p) => `${p.t.x},${p.t.y},${p.lb},${p.ub},${p.tint[0]}`).join(';');
    if (placed !== this.skirtSig) this.dirty = true;
    // the same as before: they stand in the same members, so a new shade is written there
    else
      this.skirt.forEach((p, k) => {
        p.sheet = was[k]?.sheet;
        p.at = was[k]?.at;
      });
    this.skirtSig = placed;
  }

  /** The front layers are asked for again when a tool comes into her hand and when it leaves it. By her depth alone: a swing moves her drawn feet, and asks for nothing. */
  private hold(frame: ThreadFrame): void {
    const f = frame.tool ? frame.figure : undefined;
    // while her depth moves (she steps to the work, or is pushed) the wait begins again
    if (f?.depth === this.held?.depth || f?.depth !== this.heldSeen) this.heldFor = 0;
    this.heldSeen = f?.depth;
    if (f?.depth !== this.held?.depth && ++this.heldFor > HELD_WAIT) {
      this.heldFor = 0;
      this.held = f && { ax: f.ax, ay: f.ay, depth: f.depth };
      this.dirty = true;
    }
  }

  /** The layers of the threads that stand in front of something. */
  private layers(frame?: ThreadFrame): void {
    if (frame) this.hold(frame);
    if (!this.dirty) return;
    this.dirty = false;
    const items: Placed[] = [...this.skirt];
    for (const c of this.slots) if (c) items.push(...c.front);
    // for the making only: the thread keeps its window, which is right again when the tool is gone
    const under = this.held ? overHeld(items, { ...this.held, depth: this.held.depth - HELD_STEP }) : [];
    const ubs = under.map((p) => p.ub);
    for (const p of under) p.ub = this.held!.depth - HELD_STEP;
    const groups = stabLayers(items, EPS);
    under.forEach((p, k) => (p.ub = ubs[k]!));
    // a thread that comes into no layer keeps no member: lit again, it would be written over another's
    for (const p of items) p.sheet = p.at = undefined;
    const picked = pickSheets(this.pieces.map((s) => s.size), groups.map((g) => g.items.length));
    const taken = new Set(picked);
    // the sheets nobody took, the smallest first: a sheet that must be made takes the place of one
    const spare = this.pieces.filter((_, k) => !taken.has(k)).sort((a, b) => a.size - b.size);
    const had = this.pieces;
    this.pieces = picked.map((k) => had[k]!);
    for (let n = 0; n < groups.length; n++) {
      const g = groups[n]!;
      g.items.sort((a, b) => a.t.y - b.t.y);
      let s = this.pieces[n];
      if (!s) {
        this.discard(spare.shift());
        s = this.pieces[n] = this.sheet(Math.ceil(g.items.length / 256) * 256, g.depth);
      }
      for (let k = 0, to = Math.max(g.items.length, s.filled); k < to; k++) this.write(s, k, g.items[k]?.t, g.items[k]?.tint);
      s.filled = g.items.length;
      for (let k = 0; k < g.items.length; k++) {
        g.items[k]!.sheet = s;
        g.items[k]!.at = k;
      }
      let x0 = 1e9;
      let y0 = 1e9;
      let x1 = -1e9;
      let y1 = -1e9;
      for (const { t } of g.items) {
        x0 = Math.min(x0, t.x);
        y0 = Math.min(y0, t.y - t.h);
        x1 = Math.max(x1, t.x);
        y1 = Math.max(y1, t.y);
      }
      s.reach[0] = x0;
      s.reach[1] = y0;
      s.reach[2] = x1;
      s.reach[3] = y1;
      s.layer.setDepth(g.depth);
    }
    this.pieces.push(...spare);
    for (let n = groups.length; n < this.pieces.length; n++) this.pieces[n]!.layer.setVisible(false);
    // left out for the tool in her hand alone: a new light on it asks for no new layers, they are made again when the tool goes
    for (const p of under) if (!p.sheet) p.at = -1;
    this.used = groups.length;
  }

  /** The camera's view, in art px from the land's origin. */
  private view(): { vx: number; vy: number; vw: number; vh: number } {
    const v = this.world!.cameras.main.worldView;
    return { vx: (v.x - this.x) * this.art, vy: (v.y - this.y) * this.art, vw: v.width * this.art, vh: v.height * this.art };
  }

  private slotOf(i: number, j: number): number {
    const mod = (a: number, n: number): number => ((a % n) + n) % n;
    return mod(j, this.rows) * this.cols + mod(i, this.cols);
  }

  /** A patch the view needs now, into its slot. */
  private need(i: number, j: number, flowers: ThreadFrame['flowers']): boolean {
    const slot = this.slotOf(i, j);
    const key = `${i},${j}`;
    // still to come: nothing is written, so nothing is laid again
    if (this.job?.key !== key && !this.made.has(key) && !this.ready(i, j)) return false;
    this.fill(slot, this.take(key) ?? this.finish(this.job?.key === key ? this.job.steps : this.grow(i, j, key, flowers)));
    if (this.job && this.slots[slot]?.key === this.job.key) this.job = undefined;
    return true;
  }

  /** The patches the view lacks, made at once; says whether there were any. */
  private catchUp(frame: ThreadFrame): boolean {
    const { vx, vy, vw, vh } = this.view();
    let made = false;
    for (let j = Math.floor((vy - topH()) / CHUNK.h); j <= Math.floor((vy + vh + topH()) / CHUNK.h); j++) {
      for (let i = Math.floor(vx / CHUNK.w); i <= Math.floor((vx + vw) / CHUNK.w); i++) {
        if (!inView(i, j, vx, vy, vw, vh) || this.slots[this.slotOf(i, j)]?.key === `${i},${j}`) continue;
        if (this.need(i, j, frame.flowers)) made = true;
      }
    }
    return made;
  }

  /** The chunks the view needs, each in its own slot: all that the view itself lacks at once, the margin's one a frame. */
  private manage(frame: ThreadFrame): void {
    const { vx, vy, vw, vh } = this.view();
    const cols = Math.ceil((vw + 2 * MARGIN) / CHUNK.w) + 1;
    const rows = Math.ceil((vh + 2 * MARGIN) / CHUNK.h) + 1;
    if (cols > this.cols || rows > this.rows) {
      this.cols = Math.max(cols, this.cols);
      this.rows = Math.max(rows, this.rows);
      this.discard(this.ground);
      this.ground = this.sheet(this.cols * this.rows * this.slotSize, GROUND_DEPTH);
      this.slots = new Array<Chunk | undefined>(this.cols * this.rows).fill(undefined);
      this.made.clear();
      this.job = undefined;
      this.edges.clear();
      this.cutV++;
      this.dirty = true;
    }
    const i0 = Math.floor((vx - MARGIN) / CHUNK.w);
    const i1 = Math.floor((vx + vw + MARGIN) / CHUNK.w);
    const j0 = Math.floor((vy - MARGIN) / CHUNK.h);
    const j1 = Math.floor((vy + vh + MARGIN) / CHUNK.h);
    let spare = 1;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const slot = this.slotOf(i, j);
        const key = `${i},${j}`;
        if (this.slots[slot]?.key === key) continue;
        // in view and still missing: made at once. In the margin: taken when it is ready, one a frame
        if (inView(i, j, vx, vy, vw, vh)) this.need(i, j, frame.flowers);
        else if (spare > 0 && this.made.has(key)) {
          spare--;
          this.fill(slot, this.take(key));
        }
        if (this.job && this.slots[slot]?.key === this.job.key) this.job = undefined;
      }
    }
    this.ahead(frame, { i0: i0 - 1, i1: i1 + 1, j0: j0 - 1, j1: j1 + 1, x: (vx + vw / 2) / CHUNK.w, y: (vy + vh / 2) / CHUNK.h });
  }

  /** The chunks of the margin and of the ring round it, those on the way ahead first, a few stages a frame. */
  private ahead(frame: ThreadFrame, ring: { i0: number; i1: number; j0: number; j1: number; x: number; y: number }): void {
    const h = this.heading;
    const dx = ring.x - h.atX;
    const dy = ring.y - h.atY;
    const moved = Math.hypot(dx, dy);
    if (moved > 1e-3) {
      h.x = dx / moved;
      h.y = dy / moved;
      h.atX = ring.x;
      h.atY = ring.y;
    }
    h.dt = Math.min(100, Math.max(0, frame.time - h.time));
    h.time = frame.time;
    // the ring's chunks are never dropped (they would be grown again at once); beyond it, as many as two views' worth are kept
    trimKept(this.made, 2 * this.cols * this.rows, (c) => c.i >= ring.i0 && c.i <= ring.i1 && c.j >= ring.j0 && c.j <= ring.j1);
    const until = performance.now() + Math.min(AHEAD.most, Math.max(AHEAD.least, h.dt * AHEAD.share));
    do {
      if (!this.job) {
        let best = Infinity;
        let pick: [number, number] | undefined;
        for (let j = ring.j0; j <= ring.j1; j++) {
          for (let i = ring.i0; i <= ring.i1; i++) {
            const far = (i + 0.5 - ring.x - 2 * h.x) ** 2 + (j + 0.5 - ring.y - 2 * h.y) ** 2;
            const key = `${i},${j}`;
            const slot = (((j % this.rows) + this.rows) % this.rows) * this.cols + (((i % this.cols) + this.cols) % this.cols);
            // the ring outside the slots' own reach has no slot of its own: its chunks wait in `made`
            if (far >= best || this.made.has(key) || this.slots[slot]?.key === key || !this.ready(i, j)) continue;
            best = far;
            pick = [i, j];
          }
        }
        if (!pick) return;
        const key = `${pick[0]},${pick[1]}`;
        this.job = { key, steps: this.grow(pick[0], pick[1], key, frame.flowers) };
      }
      const r = this.job.steps.next();
      if (r.done) {
        if (r.value) this.made.set(this.job.key, r.value);
        this.job = undefined;
      }
    } while (performance.now() < until);
  }

  /** The threads by the walker's feet, once more, over it: the chunks its box meets. */
  private overFeet(frame: ThreadFrame): void {
    const f = frame.figure;
    const world = this.world!;
    if (!this.front) {
      this.front = this.sheet(4 * this.slotSize, 0);
      this.frontSlots = [undefined, undefined, undefined, undefined];
    }
    const s = this.front;
    s.layer.setVisible(!!f && world.player.visible);
    if (!f) return;
    const mod = (a: number): number => ((a % 2) + 2) % 2;
    for (let j = Math.floor(f.ay / CHUNK.h); j <= Math.floor((f.ay + FRONT.down) / CHUNK.h); j++) {
      for (let i = Math.floor((f.ax - FRONT.half) / CHUNK.w); i <= Math.floor((f.ax + FRONT.half) / CHUNK.w); i++) {
        const slot = mod(j) * 2 + mod(i);
        const chunk = this.slots.find((c) => c?.i === i && c.j === j);
        // its tints are a new array each time the chunk is made or lit again, its gone a new set each time something is laid down or lifted
        const was = this.frontSlots[slot];
        if (was?.tints === chunk?.tints && was?.gone === chunk?.gone) continue;
        this.frontSlots[slot] = chunk && { tints: chunk.tints, gone: chunk.gone };
        for (let k = 0; k < this.slotSize; k++) this.write(s, slot * this.slotSize + k, chunk?.gone.has(k) ? undefined : chunk?.threads[k], chunk?.tints[k]);
      }
    }
    s.box.set([this.x + (f.ax - FRONT.half) / this.art, this.y + f.ay / this.art, this.x + (f.ax + FRONT.half) / this.art, this.y + (f.ay + FRONT.down) / this.art]);
    s.layer.setDepth(world.player.depth + 0.001);
  }

  /** Each thread's tint again after the shadows were drawn again or the ground's wetness moved on, at most once a second, a slot a frame; only a slot that changed is written. */
  private shade(time: number): void {
    const hurry = this.host.hurry?.() ?? 0;
    const fresh = this.host.shadeVersion() !== this.shadeSeen;
    const wet = this.host.wetVersion?.() ?? 0;
    const settled = this.settle > 0 && time > this.settle;
    if ((hurry && fresh) || (!this.stale.length && time - this.shadeAt > 1000 && (fresh || settled || wet !== this.wetSeen))) {
      // the second look is for shadows that arrive late: the wetness needs none, and leaves one that waits as it is
      if (fresh) this.settle = time + SHADE_SETTLE;
      else if (settled) this.settle = 0;
      this.wetSeen = wet;
      this.shadeAt = time;
      this.shadeSeen = this.host.shadeVersion();
      this.passes++;
      const all = this.slots.map((c, n) => (c ? n : -1)).filter((n) => n >= 0);
      // a hurried pass begun again before its end takes what it had not reached first (the list is taken from its end), or the same slots would be tinted over and over
      const left = hurry ? new Set(this.stale) : undefined;
      this.stale = left?.size ? [...all.filter((n) => !left.has(n)), ...all.filter((n) => left.has(n))] : all;
      this.far = hurry ? this.viewLast() : 0;
      for (const s of this.skirt) {
        const tint = this.tint(s.t as Thread, SKIRT_BASE);
        if (tint[0] === s.tint[0] && tint[1] === s.tint[1]) continue;
        s.tint = tint;
        this.relit(s);
      }
    }
    this.retint(this.stale.pop());
    for (let left = hurry - 1; left > 0 && this.stale.length > this.far; left--) this.retint(this.stale.pop());
  }

  /** Puts the pass's slots that lie in the view at the end of `stale`, which is taken from there; how many lie out of it. */
  private viewLast(): number {
    const { vx, vy, vw, vh } = this.view();
    const seen: number[] = [];
    const far: number[] = [];
    for (const n of this.stale) {
      const c = this.slots[n]!;
      (inView(c.i, c.j, vx, vy, vw, vh) ? seen : far).push(n);
    }
    this.stale = [...far, ...seen];
    return far.length;
  }

  /** One slot's tints again. */
  private retint(n: number | undefined): void {
    if (n === undefined) return;
    const c = this.slots[n];
    if (!c) return;
    c.lit = this.passes;
    const next = c.threads.map((t) => this.tint(t));
    if (next.every((v, k) => v[0] === c.tints[k]![0] && v[1] === c.tints[k]![1])) return;
    c.tints = next;
    let k = 0;
    // the front pieces in `fronts`' own order: a tint moves no thread, so no layer is made again for it
    for (const [i] of c.wins) {
      if (c.gone.has(i)) continue;
      const p = c.front[k++]!;
      p.tint = next[i]!;
      this.relit(p);
    }
    this.fill(n, c, true);
  }

  /** A front thread's new tint into the member it stands in; one not yet in a layer waits for the layers to be made. */
  private relit(p: Placed): void {
    // about to be made again this frame: the member it stood in may no longer be its own
    if (this.dirty) return;
    if (p.sheet) this.write(p.sheet, p.at!, p.t, p.tint);
    else if (p.at === undefined && p.lb < p.ub) this.dirty = true;
  }

  /** The walker's two feet, art px: where her picture has them, eased from one cell of the walk to the next, so the grass gives way as a foot comes down and not at a jump. */
  private treads(figure: Body, now: number): readonly { x: number; y: number; k: number }[] {
    const p = this.world?.player;
    const mask = p?.frame && this.host.maskSoon?.(p.frame);
    const ease = 1 - Math.exp(-Math.max(0, now - this.feetAt) / FOOT_EASE);
    this.feetAt = now;
    const soles = mask ? (this.soles.get(mask) ?? this.soles.set(mask, solesOf(mask)).get(mask)!) : undefined;
    const atX = p ? (p.x - this.x) * this.art : figure.ax;
    const atY = p ? (p.y - this.y) * this.art : figure.ay;
    for (let k = 0; k < 2; k++) {
      const s = soles?.[k];
      const col = s && mask ? (p!.flipX ? mask.w - s.x : s.x) : 0;
      const f = this.feet[k]!;
      // a cell the worker has not read yet: the feet stay where they are under her
      if (!s && f.on) {
        f.x = atX + f.dx;
        f.y = atY + f.dy;
        continue;
      }
      const x = s ? (p!.x - p!.originX * p!.displayWidth + col * Math.abs(p!.scaleX) - this.x) * this.art : figure.ax;
      const up = s ? s.up * Math.abs(p!.scaleY) * this.art : 0;
      const y = figure.ay - up;
      // the far foot stands a few rows up; one higher than that is in the air and treads on nothing
      const treads = 1 - Math.max(0, Math.min(1, (up - FOOT_LIFT[0]) / (FOOT_LIFT[1] - FOOT_LIFT[0])));
      // the ground she covers is not eased, or the feet would trail behind her; only where they are under her
      const dx = x - atX;
      const dy = y - atY;
      f.dx = f.on ? f.dx + (dx - f.dx) * ease : dx;
      f.dy = f.on ? f.dy + (dy - f.dy) * ease : dy;
      f.k = f.on ? f.k + (treads - f.k) * ease : treads;
      f.on = true;
      f.x = atX + f.dx;
      f.y = atY + f.dy;
    }
    return this.feet;
  }

  private uniforms(frame: ThreadFrame, now: number): void {
    this.host.wind()?.grid.field.bladeUniforms(this.bladeWay, this.bladePose);
    this.bend.fill(0);
    let n = 0;
    const put = (ax: number, ay: number, k: number, foot = 0): void => {
      if (n >= MAX_BENDS) return;
      this.bend[4 * n] = this.x + ax / this.art;
      this.bend[4 * n + 1] = this.y + ay / this.art;
      this.bend[4 * n + 2] = k;
      this.bend[4 * n++ + 3] = foot;
    };
    if (this.host.realRoot) {
      // her feet first, then the creatures, then the places her feet have just left: what finds no room is the least of them
      const feet = frame.figure ? this.treads(frame.figure, now) : undefined;
      if (!feet) for (const f of this.feet) f.on = false;
      if (feet) for (const f of feet) put(f.x, f.y, f.k, 1);
      for (const b of frame.bodies) put(b.ax, b.ay, 1);
      if (feet) {
        const a = this.steps[0]!.step(feet[0]!.x, feet[0]!.y, now / 1000, feet[0]!.k);
        const b = this.steps[1]!.step(feet[1]!.x, feet[1]!.y, now / 1000, feet[1]!.k);
        for (let i = 1; i < Math.max(a.length, b.length); i++) {
          if (i < a.length) put(a[i]!.x, a[i]!.y, a[i]!.k, 1);
          if (i < b.length) put(b[i]!.x, b[i]!.y, b[i]!.k, 1);
        }
      }
      return;
    }
    for (const b of frame.bodies) put(b.ax, b.ay, 1);
    if (frame.figure) for (const s of this.trail.step(frame.figure.ax, frame.figure.ay, now / 1000)) put(s.x, s.y, s.k);
  }

  /** Who is drawn over which layer, and the marks on the ground each layer must leave whole. */
  private cuts(frame: ThreadFrame): void {
    const world = this.world!;
    const marks = world.groundMarks ?? [];
    const near = frame.figure ? [frame.figure, ...frame.movers] : frame.movers;
    const set = (s: Sheet, figure: boolean, reach?: Float32Array): void => {
      const depth = s.layer.depth;
      s.movers.fill(0);
      let n = 0;
      // the layer over her feet, drawn after her and so after the tool in her hand
      if (!figure && frame.tool && frame.figure) n = toolCuts(s.movers, frame.tool, frame.figure, this.x, this.y, this.art);
      for (const b of near) {
        if (n >= MAX_MOVERS) break;
        if (b.depth >= depth || (!figure && b === frame.figure)) continue;
        if (reach && (b.ax + b.hw + this.half < reach[0]! || b.ax - b.hw - this.half > reach[2]! || b.ay + 1 < reach[1]! || b.ay - b.h > reach[3]!)) continue;
        s.movers.set([this.x + b.ax / this.art, this.y + b.ay / this.art, b.hw / this.art, b.h / this.art], 4 * n++);
      }
      s.marks.fill(0);
      let m = 0;
      for (const r of marks) {
        if (m >= MAX_MARKS) break;
        if (r.depth >= depth) continue;
        s.marks.set([r.x, r.y, r.wide / 2, (r.wide / 2) * SQUASH], 4 * m++);
      }
    };
    for (let n = 0; n < this.used; n++) set(this.pieces[n]!, true, this.pieces[n]!.reach);
    if (this.front) set(this.front, false);
  }

  /** the last frame stepped, for what the camera's own move brings into view after it */
  private last?: ThreadFrame;

  /**
   * The camera follows the walker as it draws, after the grass has stepped. A patch that move brings into view is made
   * now, so it is never drawn missing.
   */
  private readonly follow = (): void => {
    const frame = this.last;
    if (!this.world || !this.shown || !frame) return;
    const t0 = performance.now();
    if (this.catchUp(frame)) {
      this.layers();
      this.cuts(frame);
      // a layer made here was put last in the list, which this frame has already sorted
      this.world.children.depthSort();
    }
    this.sight();
    this.cost.frame += performance.now() - t0;
  };

  step(frame: ThreadFrame): void {
    if (!this.world) return;
    this.last = frame;
    const t0 = performance.now();
    if (this.cost.frame > 0) {
      this.cost.frames++;
      this.cost.ms += this.cost.frame;
      this.cost.max = Math.max(this.cost.max, this.cost.frame);
      this.cost.frame = 0;
    }
    this.scan(frame);
    this.manage(frame);
    this.shade(frame.time);
    this.skirts(frame);
    this.layers(frame);
    this.overFeet(frame);
    this.uniforms(frame, frame.time);
    this.sight();
    this.cuts(frame);
    this.cost.frame += performance.now() - t0;
  }

  /**
   * Where the threads cut a body standing on the meadow. Beside a thread that stands in front of a wall or a tree the walker is cut no higher than that piece's ground row: over it
   * the stone lies behind the cut, not grass, and a leg ended in the air before it. A creature (`capH`) is cut as in the open.
   */
  edge(body: { ax: number; ay: number; hw: number }, capH?: number): { x0: number; tips: Float32Array; high: number; deep: boolean } | undefined {
    const t0 = performance.now();
    const asked = `${body.ax},${body.ay},${body.hw},${capH}`;
    if (this.edges.has(asked)) {
      const had = this.edges.get(asked);
      this.cost.frame += performance.now() - t0;
      return had;
    }
    const reach = body.hw + EDGE.reach + EDGE.side + this.half;
    const seeds: Seed[] = [];
    const stood: [Seed, number][] = [];
    // a walker's cut also asks what grows before the feet, as far as a tall thread reaches back over them
    const south = body.ay + (capH === undefined ? topH() : EDGE.band);
    for (const c of this.slots) {
      if (!c || body.ax + reach < c.i * CHUNK.w || body.ax - reach >= (c.i + 1) * CHUNK.w || south < c.j * CHUNK.h || body.ay - EDGE.band >= (c.j + 1) * CHUNK.h) continue;
      let lo = 0;
      let hi = c.threads.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (c.threads[mid]!.y < body.ay - EDGE.band) lo = mid + 1;
        else hi = mid;
      }
      for (let k = lo; k < c.threads.length && c.threads[k]!.y <= south; k++) {
        const t = c.threads[k]!;
        if (c.gone.has(k) || Math.abs(t.x - body.ax) > reach) continue;
        seeds.push(t);
        const ground = capH === undefined ? c.before.get(k) : undefined;
        if (ground !== undefined) stood.push([t, ground]);
      }
    }
    const out = threadEdge(seeds, body, capH, stood);
    if (this.edges.size >= 64) this.edges.clear();
    this.edges.set(asked, out);
    this.cost.frame += performance.now() - t0;
    return out;
  }

  /** A layer in front of something is drawn only while any of its threads is in view. */
  private sight(): void {
    const v = this.world!.cameras.main.worldView;
    const x0 = (v.x - this.x) * this.art - SIGHT;
    const y0 = (v.y - this.y) * this.art - SIGHT;
    const x1 = (v.right - this.x) * this.art + SIGHT;
    const y1 = (v.bottom - this.y) * this.art + SIGHT;
    for (let n = 0; n < this.pieces.length; n++) {
      const s = this.pieces[n]!;
      const r = s.reach;
      s.layer.setVisible(this.shown && n < this.used && r[0]! <= x1 && r[2]! >= x0 && r[1]! <= y1 && r[3]! >= y0);
    }
  }

  show(on: boolean): void {
    this.shown = on;
    this.ground?.layer.setVisible(on);
    this.front?.layer.setVisible(on);
    for (let n = 0; n < this.pieces.length; n++) this.pieces[n]!.layer.setVisible(on && n < this.used);
  }

  /** What is on the GPU, for a measure. */
  counts(): { threads: number; front: number; layers: number; members: number } {
    const chunks = this.slots.filter((c): c is Chunk => !!c);
    return { threads: chunks.reduce((s, c) => s + c.threads.length, 0), front: chunks.reduce((s, c) => s + c.front.length, 0) + this.skirt.length, layers: this.used + (this.front ? 1 : 0) + (this.ground ? 1 : 0), members: [this.ground, this.front, ...this.pieces].reduce((s, l) => s + (l?.size ?? 0), 0) };
  }
}
