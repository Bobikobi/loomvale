/**
 * A place opened by the player's own work (`restore.work`): what stands in its way leaves one thing at a time, from the
 * end nearest the player, and stays gone for that player. The state keeps two counts a place, how many went from the
 * first end of the list and how many from the last. Pure: no clock, no draw.
 */
import type { RestoreDef } from './bundle';
import type { Rect } from './world';

/** How many things are gone from a place: from the first of its list, and from the last. */
export type Quarried = readonly [first: number, last: number];

type Worked = Pick<RestoreDef, 'work'>;
export type WorkStageDef = NonNullable<RestoreDef['work']>['stages'][number];

/** The things of a place already gone, in the list's order. */
export function goneStages(def: Worked, gone: Quarried | undefined): WorkStageDef[] {
  const stages = def.work?.stages ?? [];
  if (!gone) return [];
  return stages.filter((_, i) => i < gone[0] || i >= stages.length - gone[1]);
}

/** The key a drawing names to leave with one thing of a place. */
export function stageKey(restoreId: string, stageId: string): string {
  return `${restoreId}#${stageId}`;
}

/** Everything that no longer stands for this player, as a drawing names it: the opened places, and the things gone from a place still shut. */
export function clearedKeys(restores: Readonly<Record<string, Worked>>, player: { restored: readonly string[]; quarried?: Readonly<Record<string, Quarried>> }): string[] {
  const out = [...player.restored];
  for (const [id, r] of Object.entries(restores)) {
    for (const st of goneStages(r, player.quarried?.[id])) out.push(stageKey(id, st.id));
  }
  return out;
}

/** Where a thing lies on the map: its tiles inside the place's slot. */
export function stageRect(slot: Rect, st: WorkStageDef): Rect {
  return { x: slot.x + st.x, y: slot.y + st.y, w: st.w, h: st.h };
}

/** Whether the last thing standing on (x, y) has gone: something of the place lay there, and nothing of it does now, in whatever order they went. */
export function stageOpens(def: Worked, slot: Rect, gone: Quarried | undefined, x: number, y: number): boolean {
  if (!gone) return false;
  const left = goneStages(def, gone);
  const here = (def.work?.stages ?? []).filter((st) => {
    const r = stageRect(slot, st);
    return x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
  });
  return here.length > 0 && here.every((st) => left.includes(st));
}

/** Tiles between a tile and a rectangle, the longer way of the two; 0 on it. */
function gap([x, y]: readonly [number, number], r: Rect): number {
  return Math.max(r.x - x, x - (r.x + r.w - 1), r.y - y, y - (r.y + r.h - 1), 0);
}

/** The next thing to go for a player standing here: the end nearer to them, the first of the list on a tie. Undefined when nothing stands. */
export function nextStage(def: Worked, slot: Rect, gone: Quarried | undefined, at: readonly [number, number]): { stage: WorkStageDef; from: 'first' | 'last'; done: number } | undefined {
  const stages = def.work?.stages ?? [];
  const [first, last] = gone ?? [0, 0];
  const head = stages[first];
  const tail = stages[stages.length - 1 - last];
  if (!head || !tail || first + last >= stages.length) return undefined;
  const fromLast = gap(at, stageRect(slot, tail)) < gap(at, stageRect(slot, head));
  return { stage: fromLast ? tail : head, from: fromLast ? 'last' : 'first', done: first + last };
}
