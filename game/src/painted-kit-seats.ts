/** The painted valley's first kit poses and the same pose calculation for live sprites. */
import { frameRect, hourOf, stoneSpots, type Bundle } from '@game/kernel';
import { BOWL_FLAMES } from './bowl-flames';
import { T } from './config';
import { findSeatId, firePlacement, propPlacement, resourceInHours, resourcePlacement, stonePlacements } from './kit-placement';
import { FIND_UP, lainPicture, lainPose } from './lain-pose';
import { startsTool } from './mist';
import { emptyOf, familyOf } from './nodedrawing';
import { barkPlacement, barkSetOf, type BarkCopy } from './painted-bark-placement';
import { CUT_DENSITY, OAK_CUT, placedCutFrame, placedCuts, type CutsData } from './painted-cuts-core';
import type { PaintedScene } from './painted';
import { baseOf } from './painted-presence';
import { paintsProp, type Rests } from './painted-rests';
import { castScaled, spriteFit } from './painted-scale';
import type { SeatSource } from './painted-seat-bake';
import { seatRest } from './painted-seat-land';
import { meetsSeat, type SeatBox, type SeatPose } from './painted-seat';

const ART = 4;

export interface KitSeatPose {
  texture: string;
  frame: string | number;
  x: number;
  y: number;
  width: number;
  height: number;
  originX: number;
  originY: number;
  flip: boolean;
  rotation: number;
}

export function kitSeatGeometry(pose: KitSeatPose, x0: number, y0: number) {
  const { x, y, width, height, originX, originY, rotation } = pose;
  const ax = (x - x0 * T) * ART, ay = (y - y0 * T) * ART;
  const ox = width * originX, oy = height * originY;
  const cos = Math.cos(rotation), sin = Math.sin(rotation);
  const left = ax - ox * cos + oy * sin, top = ay - ox * sin - oy * cos;
  const turn = rotation ? { left, top, cos, sin, w: width, h: height } : undefined;
  let box = { x: Math.round(left), y: Math.round(top), w: Math.round(width), h: Math.round(height) };
  if (turn) {
    const dx = width * cos, dy = -height * sin, ex = width * sin, ey = height * cos;
    const x = Math.floor(left + Math.min(0, dx) + Math.min(0, dy));
    const y = Math.floor(top + Math.min(0, ex) + Math.min(0, ey));
    box = { x, y, w: Math.ceil(left + Math.max(0, dx) + Math.max(0, dy)) - x, h: Math.ceil(top + Math.max(0, ex) + Math.max(0, ey)) - y };
  }
  return { box, turn, ax, ay };
}

export function kitSeatSource(id: string, pose: KitSeatPose, sw: number, sh: number, kind: string,
  rest: SeatPose['rest'] | undefined, tint: boolean, keepFrame: boolean, geometry: ReturnType<typeof kitSeatGeometry>): SeatSource {
  const { texture, frame, width, height, originX, originY, flip, rotation } = pose;
  const { box, turn, ax, ay } = geometry;
  const art = `sprite:${texture}:${frame}`;
  const placement = `${art}:${ax},${ay},${width},${height},${originX},${originY},${Number(flip)},${rotation},${rest ?? seatRest(kind)},${Number(tint)},${Number(keepFrame)}`;
  return { ...box, id, art, kind, sx: 0, sy: 0, sw, sh, flip, rest: rest ?? seatRest(kind), movable: true,
    turn, placement, keepFrame, kitTint: tint ? placement : undefined };
}

interface KitFrame {
  file: string;
  box: SeatBox;
  w: number;
  h: number;
  left: number;
  bark?: BarkCopy;
}

export interface KitSeatPlacement {
  source: SeatSource;
  frame: KitFrame;
  /** A live grown tree can still be waiting for its bark copy. */
  waitingForBark?: string;
  /** The other looks it takes as the land stands: none for a thing that is only carried off. Undefined: it stays as it is. */
  looks?: KitSeatPlacement[];
}

/** Every kit thing that stands in the valley as a game starts, in the look it starts with: the seats the build lays. Left out is a picture whose frames run by themselves. */
export function valleyKitSeats(raw: Bundle, scene: PaintedScene, cuts: CutsData, rests: Rests | undefined,
  paintedTrees: ReadonlyMap<string, unknown>, at?: { tick: number; nodeLooks: ReadonlyMap<string, string> }): KitSeatPlacement[] {
  const { x0, y0 } = baseOf(raw.map, scene);
  const bundle = { ...raw, sprites: castScaled({ ...raw.sprites }, undefined, false) };
  const art = placedCuts(bundle, cuts, x0, y0, T * ART);
  const bark = barkSetOf(scene.id);
  const built: KitSeatPlacement[] = [];
  const place = (seat: KitSeatPlacement | undefined, looks?: readonly (KitSeatPlacement | undefined)[]): void => {
    if (seat) built.push({ ...seat, looks: looks?.flatMap((look) => look && look.source.placement !== seat.source.placement ? [look] : []) });
  };
  const bounds = { x: 0, y: 0, w: scene.width, h: scene.height };

  const project = (p: Pick<KitSeatPose, 'x' | 'y' | 'originX' | 'originY' | 'flip'> & {
    id: string; ref: string; angle: number;
  }, options: { resource?: boolean; grows?: boolean; frame?: number; keepFrame?: boolean; rim?: number; dress?: boolean; scale?: number } = {}): KitSeatPlacement | undefined => {
    const stage = options.grows ? art.oakStage(p.ref, p.x, p.y) : undefined;
    const ref = stage && !stage.cut ? stage.ref : p.ref;
    const info = bundle.sprites[ref];
    if (!info) return undefined;
    const dressed = options.dress !== false && (options.resource || !info.emissive);
    const cut = stage?.cut ?? (!stage && dressed ? art.skin(ref, p.x, p.y) : undefined);
    const pick = cut && cuts.pieces[cut.index]!;
    const oak = pick?.kind === OAK_CUT ? art.oakAt(p.x, p.y) : undefined;
    const copy = dressed && !stage && !cut && bark ? barkPlacement(bark, bundle, ref, p.x, p.y) : undefined;
    const texture = cut ? `cut${cut.index}:${cut.family}` : copy?.nk ?? ref;
    const rim = options.rim ?? 0;
    const dims = cut ? placedCutFrame(cuts, cut.index) : { w: info.w, h: info.h - rim, x: 0 };
    const scale = (cut ? 1 / CUT_DENSITY : spriteFit(info) / info.density) * (options.scale ?? 1);
    const box = frameRect(info, options.frame ?? 0);
    const frame = rim ? 'bowl-bare' : options.frame ?? '__BASE';
    const pose = {
      ...p, texture, frame, width: dims.w * scale * ART, height: dims.h * scale * ART,
      originX: stage?.x ?? p.originX, originY: stage?.y ?? p.originY,
      flip: stage?.flip ?? (options.resource ? p.flip : oak?.flip ?? p.flip), rotation: p.angle * (Math.PI / 180),
    };
    const source = kitSeatSource(p.id, pose, dims.w, dims.h, familyOf(bundle, texture).split('/').at(-1) ?? texture, undefined,
      !!cut || !info.normal || !rim && info.frames === 1, !!options.keepFrame, kitSeatGeometry(pose, x0, y0));
    if (!meetsSeat(source, bounds)) return undefined;
    return {
      source, frame: {
        file: pick ? 'cuts.png' : info.url,
        box: pick ? { x: pick.sx, y: pick.sy, w: pick.w, h: pick.h } : { ...box, y: box.y + rim, h: box.h - rim },
        w: dims.w, h: dims.h, left: dims.x, bark: copy,
      },
      waitingForBark: options.grows && copy ? ref : undefined,
    };
  };

  for (const [index, p] of bundle.map.props.entries()) {
    const info = bundle.sprites[p.sprite];
    if (!info || p.hazard || paintsProp(rests, p.id) || info.sign_pivot) continue;
    const placed = propPlacement(bundle.map, p, index);
    if (placed.tuft) continue;
    const bowl = BOWL_FLAMES[p.sprite];
    if (p.fire || bowl) {
      const fire = p.fire ? firePlacement(p.sprite, placed.cx, placed.bottom) : undefined;
      const lit = fire?.look?.base;
      place(project({ ...placed, ...fire }, { dress: false, frame: info.frames > 1 ? 0 : undefined, keepFrame: !!bowl, rim: bowl?.rim }),
        lit ? [project({ ...placed, ...fire, ref: lit }, { dress: false })] : undefined);
    } else if (info.frames === 1) place(project(placed));
  }
  for (const id of Object.keys(bundle.instances)) {
    const placed = resourcePlacement(bundle, id, art.oakCenter);
    if (!placed) continue;
    const r = placed.resource;
    const inst = bundle.instances[id]!;
    if (r.painted && paintedTrees.has(`${inst.x},${inst.y}`)) continue;
    if (!r.hours && (bundle.sprites[placed.ref]?.frames ?? 1) > 1) continue;
    const look = at?.nodeLooks.get(id) ?? placed.ref;
    const hour = hourOf(bundle, at?.tick ?? 0);
    const open = resourceInHours(r.hours, hour);
    const sheet = r.sprite_hours && !open && (bundle.sprites[r.sprite_hours]?.frames ?? 1) > 1 ? r.sprite_hours : undefined;
    const ref = sheet || look;
    const stand = (ref: string, frame?: number) => project({ ...placed, ref }, { resource: true, grows: !!r.growth, frame });
    const empty = emptyOf(r, placed.ref);
    // a plant that closes with the hour opens frame by frame, and is the drawing itself once it is open
    const opening = r.hours && r.sprite_hours ? Array.from({ length: (bundle.sprites[r.sprite_hours]?.frames ?? 1) - 1 }, (_, k) => stand(r.sprite_hours!, k)) : [];
    const looks = [...(empty ? [stand(empty)] : []), ...(opening.length ? [stand(placed.ref), ...opening] : [])];
    place(stand(ref, (bundle.sprites[ref]?.frames ?? 1) > 1 ? 0 : undefined), looks.length ? looks : undefined);
  }
  for (const { x, y, kind } of stoneSpots(bundle)) {
    for (const stone of stonePlacements(bundle, x, y, [kind])) place(project(stone, { scale: stone.scale }), []);
  }
  return built;
}

/** The tools that lie on the ground beside each waking place. Only the start they belong to shows its own, so the build lays no seat for them and keeps the ground under them at hand. `read` gives a kit picture's px. */
export async function valleyFindSeats(raw: Bundle, scene: PaintedScene,
  read: (file: string, box: SeatBox) => Promise<ImageData>): Promise<{ source: SeatSource; picture: Pick<ImageData, 'width' | 'height' | 'data'> }[]> {
  const { x0, y0 } = baseOf(raw.map, scene);
  const sprites = castScaled({ ...raw.sprites }, undefined, false);
  const seats = Object.entries(raw.instances).map(async ([id, inst]) => {
    const t = inst.kind === 'treasure' ? raw.treasures[inst.source] : undefined;
    const ref = t && startsTool(raw, t) ? raw.items[t.finds[0]!.item]?.sprite : undefined;
    const pose = ref && lainPose(ref);
    const info = ref && sprites[ref];
    if (!pose || !info) return [];
    const box = frameRect(info, 0);
    const natural = (spriteFit(info) / info.density) * ((info as { ground_permille?: number }).ground_permille ?? 1000) / 1000;
    const { data, size, cells } = lainPicture(pose, (await read(info.url, box)).data, box.w, box.h, natural);
    const at = { texture: `lain:${ref}`, frame: '__BASE', x: inst.x * T + T / 2, y: (inst.y + 1) * T - FIND_UP, width: cells, height: cells, originX: 0.5, originY: 0.5, flip: false, rotation: 0 };
    const source = kitSeatSource(findSeatId(id), at, size, size, ref.split('/').at(-1)!, pose.rest, false, false, kitSeatGeometry(at, x0, y0));
    return [{ source, picture: { width: size, height: size, data } }];
  });
  return (await Promise.all(seats)).flat();
}
