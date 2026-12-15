import { describe, expect, it } from 'vitest';

import { dropLoose, inkRubbed, torchFlameAt, torchOffset, torchSheetOf, untorched } from '../src/held-torch';

const KIT = 'core/base-kit:chars/';

describe('the torch in her hand', () => {
  it('takes her standing and walking sheets, and no sheet of another task or of a view with no patch', () => {
    for (const s of ['human_hit_front', 'human_idle_left', 'human_jog_back', 'human_slow_walk_front', 'elf_jog_back', 'skeleton_hit_front']) expect(torchSheetOf(KIT + s)).toBeDefined();
    for (const s of ['human_carry_front', 'human_lift_front', 'human_hit_heavy_front', 'elf_hit_left', 'skeleton_hit_back', 'elder']) expect(torchSheetOf(KIT + s)).toBeUndefined();
  });

  it('holds the stand through a fidget that turns the body', () => {
    expect(torchSheetOf(`${KIT}human_idle_front_v2`)?.still).toBe(true);
    expect(torchSheetOf(`${KIT}human_idle_front`)?.still).toBe(false);
  });

  it('moves the patch and its flame together with the head, on a copy as on its sheet', () => {
    const stand = torchFlameAt(`${KIT}human_hit_front`, 0)!;
    const [dx, dy] = torchOffset('human_jog_front', 2);
    expect(torchFlameAt(`torch:${KIT}human_jog_front`, 2)).toEqual({ flame: 'core/base-kit:props/torch_flame_14', x: stand.x + dx, y: stand.y + dy });
    expect(untorched(`torch:${KIT}human_jog_front`)).toBe(`${KIT}human_jog_front`);
  });

  it('inks the edge a rub cut, and no pixel away from it', () => {
    const w = 6;
    const rgba = new Uint8ClampedArray(w * w * 4).fill(200);
    for (let y = 0; y < w; y++) rgba[(y * w + 0) * 4 + 3] = 0;
    inkRubbed(rgba, w, w, [0, 2, 0, 3]);
    const red = (x: number, y: number) => rgba[(y * w + x) * 4];
    expect([red(1, 2), red(1, 3), red(3, 2)]).toEqual([27, 27, 200]);
  });

  it('drops what the box cut loose and keeps what is joined to a big enough piece', () => {
    const w = 8;
    const rgba = new Uint8ClampedArray(w * w * 4);
    const set = (x: number, y: number) => (rgba[(y * w + x) * 4 + 3] = 255);
    for (let x = 0; x < w; x++) set(x, 0);
    set(3, 1);
    set(6, 5);
    dropLoose(rgba, w, w, 4);
    expect([rgba[3 * 4 + 3], rgba[(w + 3) * 4 + 3], rgba[(5 * w + 6) * 4 + 3]]).toEqual([255, 255, 0]);
  });
});
