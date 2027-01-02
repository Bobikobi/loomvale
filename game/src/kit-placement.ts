/** First placements of the map's kit drawings, in world units. */
import type { Bundle } from '@game/kernel';
import { T } from './config';
import { FIRE_LOOKS } from './fires';
import { firstRow } from './map-shift';
import { drawingAt } from './nodedrawing';
import { mirroredAt, plantLook, TUFTS } from './plantlook';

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

export function firePlacement(ref: string, cx: number, bottom: number) {
  const look = FIRE_LOOKS[ref];
  return { x: cx + (look?.dx ?? 0), y: bottom + (look?.dy ?? 0), flip: false, look };
}

export function resourceInHours(hours: Bundle['resources'][string]['hours'], hour: number): boolean {
  if (!hours) return true;
  const [start, end] = hours;
  return start < end ? hour >= start && hour < end : hour >= start || hour < end;
}
