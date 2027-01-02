/** First placements of the map's kit drawings, in world units. */
import type { Bundle } from '@game/kernel';
import { T } from './config';
import { FIRE_LOOKS } from './fires';
import { firstRow } from './map-shift';
import { drawingAt } from './nodedrawing';
import { mirroredAt, plantLook, TUFTS } from './plantlook';
import { ARMS_STONE_KIND, HAND_STONE_KIND, pileLayout, STONE_SCALE } from './stone-art';

export function propPlacement(map: Bundle['map'], p: Bundle['map']['props'][number], index: number) {
  const cx = (p.x + p.w / 2) * T;
  const bottom = (p.y + p.h) * T;
  const name = p.sprite.split('/').at(-1) ?? p.sprite;
  const row = p.y - firstRow(map);
  const tuft = !p.solid && p.w === 1 && p.h === 1 && TUFTS.includes(name) ? plantLook(p.x, row) : undefined;
  return {
    id: `sprite:prop:${p.id ?? p.sprite}#${index}`, ref: p.sprite, name, cx, bottom, row, tuft,
    x: cx + (tuft?.dx ?? 0), y: bottom + (tuft?.dy ?? 0),
    originX: 0.5, originY: 1, flip: tuft?.flip ?? mirroredAt(name, p.x, row), angle: tuft?.angle ?? 0,
  };
}

export function resourcePlacement(bundle: Bundle, id: string, oakCenter?: (x: number, y: number) => number) {
  const inst = bundle.instances[id];
  const resource = inst?.kind === 'resource' && bundle.resources[inst.source];
  if (!inst || !resource) return undefined;
  const ref = drawingAt(bundle, id);
  if (!ref) return undefined;
  const cx = inst.x * T + T / 2;
  const y = (inst.y + 1) * T;
  const x = resource.growth && oakCenter ? oakCenter(cx, y) : cx;
  const row = inst.y - firstRow(bundle.map);
  return {
    id: `sprite:resource:${id}`, ref, resource, cx, x, y, row, originX: 0.5, originY: 1, angle: 0,
    flip: mirroredAt(resource.sprite.split('/').at(-1) ?? resource.sprite, inst.x, row),
  };
}

/** The seat of a start's own tool on its tile: known to the build, which keeps the ground under it at hand. */
export const findSeatId = (id: string): string => `sprite:find:${id}`;

/** One seat for a tile and a place in its pile: a picture that is made again keeps it. */
export const stoneSeatId = (x: number, y: number, i = 0): string => `sprite:stone:${x},${y}#${i}`;

/** The pictures of the stones on a tile, back to front. */
export function stonePlacements(bundle: Bundle, x: number, y: number, kinds: readonly string[]) {
  const others = kinds.filter((kind) => kind !== HAND_STONE_KIND).length;
  return pileLayout(kinds.length, others).map((slot, i) => {
    const kind = kinds[i % kinds.length]!;
    const heap = slot.picture === 'heap';
    return {
      id: stoneSeatId(x, y, i), heap,
      ref: heap ? 'core/base-kit:props/rock_stones' : bundle.params.liftables[kind]!.sprite,
      x: (x + 0.5 + slot.dx) * T, y: (y + 1 - slot.dy) * T - 2, originX: 0.5, originY: 1, flip: false, angle: 0,
      scale: slot.size === 'large' && kind !== ARMS_STONE_KIND ? slot.scale / STONE_SCALE.large : slot.scale,
    };
  });
}

export function firePlacement(ref: string, cx: number, bottom: number) {
  const look = FIRE_LOOKS[ref];
  return { x: cx + (look?.dx ?? 0), y: bottom + (look?.dy ?? 0), flip: false, look };
}

export function resourceInHours(hours: Bundle['resources'][string]['hours'], hour: number): boolean {
  if (!hours) return true;
  const [start, end] = hours;
  return start < end ? hour >= start && hour < end : hour >= start || hour < end;
}
