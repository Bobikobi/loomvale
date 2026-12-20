import type { Bundle } from '@game/kernel';

/**
 * The paces the hazard, hunt and fall tests were written at: 170 / 190 / 230 ms a tile and a predator that
 * catches at 2.5 s and bites every 2 s, and a wolf that walks a tile in 190 ms. The core moved to 364 / 406 / 492 (DECISIONS 2026-11-29, the owner's
 * pace pick c) with the wolf's clock scaled by the same ratio, so a test that counts milliseconds of a chase
 * pins the pace it counts in, as `hearth` pins the fire. The content's own pace is held by the check (G34, G71)
 * and by load.test.ts.
 */
export function pinOldPace(b: Bundle): Bundle {
  b.params.walk_step_ms = 190;
  b.params.load.light_step_ms = 170;
  b.params.load.heavy_step_ms = 230;
  b.params.hazard.predator.pace_ms = 600;
  b.params.hazard.predator.catch_ms = 2500;
  b.params.hazard.predator.bite_ms = 2000;
  const wolf = b.map.creatures?.kinds?.['core/wolf'];
  if (wolf?.fight) wolf.fight.pace_ms = 190;
  // the first felled tree gives woodcutting level 2 now (the opening's first work); the recorded accounts reached it at 20 s
  const wood = b.professions['core/woodcutting'];
  if (wood) wood.xp_levels = [20, ...wood.xp_levels.slice(1)];
  return b;
}
