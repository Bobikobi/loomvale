/**
 * The figure standing on the painted page is the race's base body B (DECISIONS 2026-11-28 "Each race has ONE base body"): frame 0 of
 * `chars/<race>_hit_{left,front,back}` (tools/kit-gen/bases/bases.json), not the 30.10 walk sheet `chars/<race>_down` whose last pose
 * stood there before (retired as a base). A walk stays on the old jog sheets until a B walk passes gate (g) (DECISIONS 2026-11-28), so
 * only the stand and the clips (drawn from B) are B. Pure, so a test reads it against bases.json (game/test/figure-base.test.ts).
 */
import type { Dir } from './input';

/** The frame of a base sheet that is the standing body (bases.json `base_frame`). */
export const BASE_FRAME = 0;

const VIEW: Record<Dir, { view: 'front' | 'left' | 'back'; flip: boolean }> = {
  down: { view: 'front', flip: false },
  left: { view: 'left', flip: false },
  right: { view: 'left', flip: true },
  up: { view: 'back', flip: false },
};

/** The base sheet for a race's walk sprite (`core/base-kit:chars/human_down`) and a facing, with whether it is drawn flipped; none for a sprite that is not a race's walk sheet. */
export function standSheet(raceSprite: string, facing: Dir): { key: string; flip: boolean } | undefined {
  const m = /^(.*chars\/)(human|elf|skeleton)_down$/.exec(raceSprite);
  if (!m) return undefined;
  const v = VIEW[facing];
  return { key: `${m[1]}${m[2]}_hit_${v.view}`, flip: v.flip };
}
