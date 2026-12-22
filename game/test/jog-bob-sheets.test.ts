import { join } from 'node:path';
import { expect, test } from 'vitest';
import { CONTENT_DIR } from '../../tools/src/load';
import { readPng } from '../../tools/src/pngcache';
import { loadBundle } from '../../tools/test/helpers/world';
import { BODY_ART_PX } from '../src/contact';
import { WALK_POSE_STRETCH, type ClipSprite } from '../src/clips';
import { FEEL, jogBobAt } from '../src/feel';

/**
 * Every shipped jog sheet's head, bobbing with the game's own `jogBobAt`: the total head travel of a step (the sheet's own plus the code's bob) is 0.06-0.10 of the body's height
 * (the private walk study WALK_FEEL_1215), or the sheet's own travel when that is already higher. The 20.12 woman's side jog had 2.98 own + 4 = 7 art px = 0.14 H, because
 * the bob was added whole to any sheet under 3 art px.
 */
test('the head travel of every shipped jog sheet, own plus the bob, stays in 0.06-0.10 of the body height, or is the sheet\'s own when higher', () => {
  // the assembler lets the clip and the scale ride on a sprite's entry; the kernel's own type names neither
  const sprites = loadBundle().sprites as Readonly<Record<string, ClipSprite & { scale?: number }>>;
  let seen = 0;
  for (const [ref, info] of Object.entries(sprites)) {
    const c = info.clip;
    if (!c || c.verb !== 'jog' || !c.travel_mpx || info.frames < 2) continue;
    const [, creator, , ...file] = info.url.split('/');
    const { width, data } = readPng(join(CONTENT_DIR, 'kit', creator!, ...file));
    const top: number[] = [];
    let height = 0;
    for (let f = 0; f < info.frames; f++) {
      let first = info.h;
      let last = -1;
      for (let y = 0; y < info.h; y++) {
        for (let x = 0; x < info.w; x++) {
          if (data[(y * width + f * info.w + x) * 4 + 3]! > 0) {
            first = Math.min(first, y);
            last = Math.max(last, y);
          }
        }
      }
      top.push(first);
      height = Math.max(height, last - first + 1);
    }
    const art = BODY_ART_PX * ((c.fit_permille ?? 1000) / 1000) * (info.scale ?? 1);
    const own = (Math.max(...top) - Math.min(...top)) * art;
    const poseTravel = ((c.travel_mpx * (c.fit_permille ?? 1000)) / 1e6) * WALK_POSE_STRETCH;
    let lift = 0;
    for (let w = 0; w < 4 * info.frames * poseTravel; w += poseTravel / 20) lift = Math.max(lift, -jogBobAt(true, true, w, poseTravel, top, art, height * art));
    const total = Math.max(own, own + lift);
    const H = height * art;
    seen++;
    const ok = own >= FEEL.jogBob ? total === own : total / H >= 0.06 - 1e-9 && total / H <= 0.1 + 1e-9;
    expect(ok, JSON.stringify({ ref, own: +own.toFixed(2), lift, total: +total.toFixed(2), H: +H.toFixed(1), share: +(total / H).toFixed(3) })).toBe(true);
  }
  expect(seen).toBeGreaterThan(0);
});
