/**
 * The drawn foot lines of what stands up from the painted valley's ground and is not a piece: fences, the walls of a terrace or a ruin, a heap of rocks.
 * They live in `painted/<scene>.blocks.json`, written by hand from the plate (the land's build copies the file beside the pictures; the cutting tool that
 * writes `scene.feet` never touches it, so a re-export keeps them). A line is a polyline in scene px along the base of the posts or the wall's foot, where her drawn feet
 * would stand against it. Each is turned into a chain of small round feet, the very kind a trunk has (walking.ts `trunkDiscsOf`): the walker slides along the chain,
 * a tap's route and the saved-place push-out read it with the trunks, and no gap is wider than the chain's own spacing.
 */
import { ART_PX, type Disc, FACE_DISC_RADIUS, FOOT_DRAWN, trunkDiscsOf } from './walking';

export interface BlockLine {
  id: string;
  /** what it is: a fence, a wall face, a heap; the jump over a low line reads `height` later */
  kind: string;
  /** how far the thing stands up from the ground, in art px, as drawn (a knee is about 13 of her 50); 0 for the water's edge, which hides nobody */
  height: number;
  /** the thing is painted into the ground picture: no piece of it is ever drawn over her, so standing behind it moves nobody's row (a tree beside it would be drawn over her) */
  ground?: true;
  /** the polyline of the foot, in scene px */
  pts: [number, number][];
  /** join the last point to the first */
  closed?: boolean;
  /** the radius of each round foot of the chain, art px (default 4); the spacing along the line is the radius, so the feet overlap */
  r?: number;
  /** the lowest row of the painted piece this line belongs to, scene px: whoever has their soles past it is drawn before the piece, whatever foot stands beside them */
  front?: number;
  /** false for a wall no jump goes over, where the tiles on its two sides are joined by a stair and the kernel would let one pass */
  jump?: false;
  /** a restore's id, or one thing in the way of a place opened by work ("<restore id>#<stage id>", restore.work): the thing stands until that place is restored or that thing is gone, then the line and the painted pieces named in `pieces` go together */
  until?: string;
  /** the ids of the painted pieces (painted-pieces.ts) that are this thing's drawing, for a line with `until` */
  pieces?: string[];
  why?: string;
}

export interface BlocksFile {
  format: 'loomvale-painted-blocks/1';
  scene: string;
  lines: BlockLine[];
  /** trees of the plate taken out of the land for good, whatever is restored: the painted pieces that were their drawing and the trunk feet (x, y of `scene.feet`) that stopped a body there */
  gone?: { pieces: string[]; feet: [number, number][]; why: string };
}

export const BLOCK_RADIUS = 4;

/** Whether a line's thing has gone: its place is restored, or it was broken out of the way of a place still shut. `gone` holds the ids of both (`clearedKeys`). */
function wentWith(l: BlockLine, gone: readonly string[]): boolean {
  return l.until !== undefined && (gone.includes(l.until) || gone.includes(l.until.split('#', 1)[0]!));
}

/** The file as it holds once these places are restored: a thing that stood only until one of them is gone from it. */
export function standingBlocks(file: BlocksFile | undefined, restored: readonly string[]): BlocksFile | undefined {
  if (!file || !Array.isArray(file.lines) || !file.lines.some((l) => wentWith(l, restored))) return file;
  return { ...file, lines: file.lines.filter((l) => !wentWith(l, restored)) };
}

/** The ids of the painted pieces that are not drawn: those taken out for good (`gone`), and those that went with the lines `standingBlocks` leaves out. */
export function clearedPieces(file: BlocksFile | undefined, restored: readonly string[]): string[] {
  if (!file || !Array.isArray(file.lines)) return [];
  return [...(file.gone?.pieces ?? []), ...file.lines.flatMap((l) => (wentWith(l, restored) ? (l.pieces ?? []) : []))];
}

/** The plate's trunk feet that still stop a body: all but those of the trees taken out for good. */
export function plateFeet(file: BlocksFile | undefined, feet: readonly (readonly [number, number, number])[]): [number, number, number][] {
  const out = new Set(file?.gone?.feet.map(([x, y]) => `${x},${y}`));
  return feet.filter(([x, y]) => !out.has(`${x},${y}`)).map(([x, y, r]) => [x, y, r]);
}

/** The chain of round feet along one line, [x, y, r] in scene px: a foot at every point, and between them one every `r` px at most. */
export function chainOf(line: BlockLine): [number, number, number][] {
  const r = line.r ?? BLOCK_RADIUS;
  const pts = line.closed ? [...line.pts, line.pts[0]!] : line.pts;
  const out: [number, number, number][] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, ay] = pts[i]!;
    const [bx, by] = pts[i + 1]!;
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / r));
    for (let k = 0; k < n; k++) out.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n, r]);
  }
  const last = pts[pts.length - 1]!;
  if (!line.closed) out.push([last[0], last[1], r]);
  return out;
}

/** The feet of a whole file, ready for `trunkDiscsOf` beside the scene's own. A file that is not this format gives none. */
export function blockFeet(file: BlocksFile | undefined): [number, number, number][] {
  if (!file || file.format !== 'loomvale-painted-blocks/1' || !Array.isArray(file.lines)) return [];
  return file.lines.flatMap(chainOf);
}

type Feet = readonly (readonly [number, number, number])[];

const WOOD_FEET = new Set(['barrel', 'branch', 'crate', 'fence', 'log', 'logs', 'planks', 'post', 'sign', 'stump', 'table', 'trunk']);
const STONE_FEET = new Set(['heap', 'parapet', 'pillar', 'rock', 'ruin wall', 'terrace wall', 'town wall', 'well']);

/** What a line's circles say of the thing beside where they stand: it hides nobody (the water's edge, a wall painted into the ground), no jump goes over it, or the row it sorts by. A piece sorts by the row under its lowest. */
function marks(line: BlockLine, y0: number): Pick<Disc, 'flat' | 'ground' | 'high' | 'front' | 'material'> {
  const material = WOOD_FEET.has(line.kind) ? 'wood' : STONE_FEET.has(line.kind) ? 'stone' : undefined;
  return {
    ...(material ? { material } : {}),
    ...(line.height === 0 ? { flat: true } : {}),
    ...(line.ground ? { ground: true } : {}),
    ...(line.jump === false ? { high: true } : {}),
    ...(line.front === undefined ? {} : { front: y0 * ART_PX + line.front + 1 }),
  };
}

/** The row a painted trunk's piece sorts by: the one under its drawn foot. Whoever has their soles past it stands before the tree, also close beside the trunk with the body north of its circle. The lip of a stone face stands in the same list, by its radius. */
const trunkRow = (d: Disc): Pick<Disc, 'front' | 'material'> => ({ front: d.y + FOOT_DRAWN + 1, material: d.r === FACE_DISC_RADIUS ? 'stone' : 'wood' });

/**
 * The trunk discs of a painted land in the world's art pixels: its trunks' (the plate's, the woods'), then each drawn foot line's, each made once. A list made
 * again, after a restore or when the woods arrive, holds the same disc for every foot that stays, which is what the walker patches its outline by (walking.ts `Outline.learn`).
 */
export function landDiscs(x0: number, y0: number) {
  const made = new WeakMap<object, readonly Disc[]>();
  const of = (source: object, feet: () => Feet, more: (d: Disc) => Pick<Disc, 'flat' | 'ground' | 'high' | 'front' | 'material'>): readonly Disc[] => {
    let discs = made.get(source);
    if (!discs) made.set(source, (discs = trunkDiscsOf(feet(), x0, y0).map((d) => ({ ...d, ...more(d) }))));
    return discs;
  };
  return (file: BlocksFile | undefined, ...trunks: (readonly [source: object, feet: () => Feet])[]): Disc[] => [
    ...trunks.flatMap(([source, feet]) => of(source, feet, trunkRow)),
    ...(file && file.format === 'loomvale-painted-blocks/1' && Array.isArray(file.lines) ? file.lines.flatMap((line) => of(line, () => chainOf(line), () => marks(line, y0))) : []),
  ];
}

/** The closed lines of a file as polygons in scene px: the ground inside is shut off by a line with no gate. */
export function closedRings(file: BlocksFile | undefined): [number, number][][] {
  if (!file || file.format !== 'loomvale-painted-blocks/1' || !Array.isArray(file.lines)) return [];
  return file.lines.filter((l) => l.closed).map((l) => l.pts);
}

/** Whether a scene point lies inside a polygon (even-odd). */
export function insidePolygon(x: number, y: number, poly: readonly (readonly [number, number])[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!;
    const [xj, yj] = poly[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
