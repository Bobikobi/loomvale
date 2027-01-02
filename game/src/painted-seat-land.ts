/** The valley's source placements, shared by the player and the build. */
import type { PaintedObject, PaintedTiles } from './painted';
import type { SeatSource } from './painted-seat-bake';
import type { BareSeats } from './painted-seat-sheet';
import type { BlocksFile } from './painted-blocks';
import type { PaintedTree } from './painted-fall';
import type { WoodsData } from './painted-woods';
import { pieceOf, type Pieces } from './painted-pieces';
import { heightOf, type Heights } from './painted-heights';
import { hearthAlpha, restOf, type Rests } from './painted-rests';
import { CUT_CROWNS } from './painted-stand';
import { meetsSeat, seatEligible, type SeatBox, type SeatPose } from './painted-seat';

export function seatRest(kind: string): SeatPose['rest'] {
  if (/^(oak|pine|dead-tree|tree_oak|fig_tree|dead_tree|young_tree)/.test(kind)) return 'rooted';
  if (/log|branches|rubble/.test(kind)) return 'lying';
  if (/rock|stone|bush|mushroom/.test(kind)) return 'round';
  return 'standing';
}

export interface BuiltKitSeat {
  source: SeatSource;
  tint?: SeatBox & { skin: string };
  waitingForBark?: string;
}

export interface BuiltSeats {
  /** The seated picture of each of the land's own; one that does not load is taken off. */
  files: Record<string, string>;
  bounds: Readonly<Record<string, SeatBox>>;
  kit?: Record<string, BuiltKitSeat>;
  kitSheet?: string;
  /** The bare ground of every seat that can change (painted-seat-sheet.ts). */
  bare?: BareSeats;
}

/** The painted pieces that come or go while the land stands: the hearth's, what is broken out of a way, a tree that is felled. */
export function movingPieces(ids: Pieces | undefined, rests: Rests | undefined, blocks: BlocksFile | undefined, trees: Iterable<PaintedTree>): Set<string> {
  return new Set([
    ...rests?.hearth?.pieces ?? [],
    ...(blocks?.lines ?? []).flatMap((line) => line.until ? line.pieces ?? [] : []),
    ...[...trees].flatMap((tree) => tree.parts.flatMap((p) => pieceOf(ids, p.i) ?? [])),
  ]);
}

/** The painted objects that take a seat at all: a tree taken out of the land for good (blocks.json `gone`) leaves none in the ground. */
export function seatedObject(ids: Pieces | undefined, blocks: BlocksFile | undefined): (i: number) => boolean {
  const gone = new Set(blocks?.gone?.pieces);
  return (i) => !gone.has(pieceOf(ids, i) ?? '');
}

export function pieceSeat(o: PaintedObject, index: number, tiles: PaintedTiles, ids: Pieces | undefined,
  rests: Rests | undefined, heights: Heights | undefined): SeatSource | undefined {
  const at = tiles.pieces[index];
  const picture = at && tiles.units[at[0]]?.layers.find((l) => l.name === 'objects');
  if (!at || !picture) return undefined;
  const id = pieceOf(ids, o.i) ?? `plate:${o.i}`;
  const cut = CUT_CROWNS[id];
  const airborne = o.river || !!o.masspart || o.kind === 'terrace' || (!!cut && !cut.boxes);
  if (!seatEligible({ id, airborne })) return undefined;
  const rest = restOf(rests, ids, o.i);
  const footLine = heightOf(heights, ids, o.i)?.foot_line;
  const kind = rests?.hearth?.pieces.includes(id) ? 'hearth' : o.kind;
  return {
    id, kind, x: o.x0, y: o.y0, w: o.w, h: o.h, art: picture.file, sx: at[1], sy: at[2],
    rest: rest !== 'standing' ? rest : seatRest(kind),
    footLine: footLine?.length ? footLine : undefined,
    off: !hearthAlpha(rests, ids, o.i, false),
  };
}

export function woodsSeats(woods: WoodsData): SeatSource[] {
  const sources: SeatSource[] = [];
  const placed = [...woods.trees, ...(woods.stones ?? [])];
  const slots = placed.map(({ sx: x, sy: y, w, h }) => ({ x, y, w, h }));
  const claimed = new Set<string>();
  let bottom = woods.sheet.h;
  for (const t of placed) {
    const key = `${t.sx},${t.sy}`;
    let tintAt: SeatSource['tintAt'];
    if (claimed.has(key)) {
      // Shared art may rest on different ground. Place a private copy in a free atlas slot.
      const xs = [0, ...slots.map((s) => s.x + s.w)].filter((x) => x + t.w <= woods.sheet.w);
      const ys = [0, ...slots.map((s) => s.y + s.h)].filter((y) => y + t.h <= bottom);
      const y = ys.find((y) => xs.some((x) => !slots.some((s) => meetsSeat(s, { x, y, w: t.w, h: t.h }))));
      const x = y === undefined ? 0 : xs.find((x) => !slots.some((s) => meetsSeat(s, { x, y, w: t.w, h: t.h })))!;
      tintAt = [x, y ?? bottom];
      slots.push({ x, y: tintAt[1], w: t.w, h: t.h });
      bottom = Math.max(bottom, tintAt[1] + t.h);
    }
    claimed.add(key);
    sources.push({
      id: `woods:${t.id}`, kind: 'age' in t ? 'oak' : 'rock',
      x: Math.round(t.x - t.fx), y: Math.round(t.y - t.fy), w: t.w, h: t.h,
      art: 'woods.png', sx: t.sx, sy: t.sy, tintAt,
      rest: 'age' in t ? 'rooted' : 'round', movable: true,
    });
  }
  return sources;
}
