/**
 * Does a change leave the town's lamplit ground as light as it was (public #1204)? Three folders of stills of the same scenes: today's game, today's game once more (the control) and the
 * change. In each scene's boxes of open ground no pixel may lose more light than the control's own most: that is how far the picture differs from itself. A pixel that grows lighter passes.
 * It was made after a house's shadow fell back to the old plane and lay darker than the night by the fire's bowl and before a house.
 *
 *   pnpm ground:check --today DIR --control DIR --change DIR [--scenes a,b]
 *   pnpm ground:check --write-scenes FILE
 *
 * The second line writes the scene file for `pnpm remote stills --size 1920x1080`: one PNG a scene, named as the scene. Exit 1 when a scene's ground is darker, 2 when it cannot be judged.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

/** x, y, width, height in the still's pixels: open ground alone, no body and no post in it */
export type Box = readonly [number, number, number, number];
export interface GroundScene {
  readonly name: string;
  readonly at: readonly [number, number];
  readonly body: readonly [number, number];
  readonly boxes: readonly Box[];
}

/** Where the fault stood: before the front of the house by the square, and the stones north of the south lamps, by the fire's bowl. */
export const GROUND_SCENES: readonly GroundScene[] = [
  { name: 'house-front', at: [18, 8], body: [18.18, 8.4], boxes: [[1020, 255, 240, 45]] },
  { name: 'fire-bowl', at: [17, 9], body: [17.5, 9.7], boxes: [[890, 280, 160, 70]] },
];

export interface Picture {
  width: number;
  height: number;
  data: Uint8Array;
}
export interface Verdict {
  pixels: number;
  own: number;
  darker: number;
  most: number;
}

/** How much light a pixel lost from `a` to `b`: the mean of its three channels, 0 to 255, never under 0. */
const lost = (a: Uint8Array, b: Uint8Array, i: number): number => Math.max(0, (a[i]! + a[i + 1]! + a[i + 2]! - b[i]! - b[i + 1]! - b[i + 2]!) / 3);

/** `own` the control's largest loss in the boxes, `darker` the pixels of the change that lost more than that, `most` the change's largest loss. */
export function groundDarker(today: Picture, control: Picture, change: Picture, boxes: readonly Box[]): Verdict {
  for (const p of [control, change]) if (p.width !== today.width || p.height !== today.height) throw new Error('the stills are not of one size');
  const at: number[] = [];
  for (const [x, y, w, h] of boxes) {
    if (x < 0 || y < 0 || x + w > today.width || y + h > today.height) throw new Error(`the box ${x},${y},${w},${h} lies outside the still`);
    for (let r = y; r < y + h; r++) for (let c = x; c < x + w; c++) at.push((r * today.width + c) * 4);
  }
  let own = 0;
  for (const i of at) own = Math.max(own, lost(today.data, control.data, i));
  let darker = 0;
  let most = 0;
  for (const i of at) {
    const l = lost(today.data, change.data, i);
    if (l > own) darker++;
    most = Math.max(most, l);
  }
  return { pixels: at.length, own, darker, most };
}

function main(argv: readonly string[]): number {
  const arg = (name: string): string | undefined => {
    const i = argv.indexOf(`--${name}`);
    return i < 0 ? undefined : argv[i + 1];
  };
  const out = arg('write-scenes');
  if (out) {
    writeFileSync(out, `${JSON.stringify(GROUND_SCENES.map(({ name, at, body }) => ({ name, at, body, hour: '22:30', sky: 'clear', cloud: 0, switches: [], hold: [] })), null, 1)}\n`);
    return 0;
  }
  const dirs = [arg('today'), arg('control'), arg('change')];
  if (dirs.some((d) => !d)) {
    console.error('ground:check --today DIR --control DIR --change DIR [--scenes a,b] | --write-scenes FILE');
    return 2;
  }
  const names = arg('scenes')?.split(',');
  const scenes = GROUND_SCENES.filter((s) => !names || names.includes(s.name));
  let code = scenes.length ? 0 : 2;
  for (const s of scenes) {
    const files = dirs.map((d) => join(d!, `${s.name}.png`));
    const missing = files.filter((f) => !existsSync(f));
    if (missing.length) {
      console.log(`${s.name}: COULD NOT JUDGE, no ${missing.join(', ')}`);
      code = 2;
      continue;
    }
    const [today, control, change] = files.map((f) => PNG.sync.read(readFileSync(f)) as Picture);
    const v = groundDarker(today!, control!, change!, s.boxes);
    console.log(`${s.name}: ${v.darker ? 'DARKER' : 'ok'}, ${v.darker} of ${v.pixels} ground pixels lost more than the picture's own ${v.own.toFixed(1)}; the most lost ${v.most.toFixed(1)} of 255`);
    if (v.darker && code === 0) code = 1;
  }
  return code;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
