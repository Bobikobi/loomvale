import { PNG } from 'pngjs';
import { describe, expect, test } from 'vitest';

import { INK_HEX, applyInk, inkShare, inkSprites, outlineReader } from '../src/kit/ink.js';
import { CORE_PALETTE, hexToRgb } from '../src/kit/palette.js';
import { INK_MIN_SHARE, TOWNSFOLK, checkInk } from '../src/ink-check.js';
import type { Assembled } from '../src/assemble.js';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { readPng } from '../src/pngcache.js';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const GREEN: readonly number[] = [76, 154, 63, 255];
const INK = hexToRgb(INK_HEX);

/** Two frames of 5x5: a 3x3 block in the first, a block touching both frame borders in the second. */
function sprite(): Buffer {
  const png = new PNG({ width: 10, height: 5 });
  // frame 0: a 3x3 green block at (1,1); frame 1: green from x=5..9 (touches both frame borders), rows 1..3
  for (let y = 0; y < 5; y++) {
    for (let x = 0; x < 10; x++) {
      const inA = x >= 1 && x <= 3 && y >= 1 && y <= 3;
      const inB = x >= 5 && y >= 1 && y <= 3;
      const i = (y * 10 + x) * 4;
      if (inA || inB) png.data.set(GREEN, i);
    }
  }
  return PNG.sync.write(png);
}
const px = (buf: Buffer, x: number, y: number) => {
  const p = PNG.sync.read(buf);
  const i = (y * p.width + x) * 4;
  return [...p.data.subarray(i, i + 4)];
};

describe('the ink edge', () => {
  test('the ink is the core palette outline colour', () => {
    expect(INK_HEX).toBe('#1b1a2e');
    expect(INK_HEX).toBe(CORE_PALETTE[0]);
  });

  test('edge pixels turn ink, the interior and the clear pixels stay', () => {
    const out = applyInk(sprite(), 5);
    expect(px(out, 1, 1)).toEqual([...INK, 255]);
    expect(px(out, 2, 1)).toEqual([...INK, 255]);
    expect(px(out, 2, 2)).toEqual([...GREEN]);
    expect(px(out, 0, 0)).toEqual([0, 0, 0, 0]);
    expect(PNG.sync.read(out).width).toBe(10);
  });

  test('a frame border counts as outside, and a neighbour frame does not fill it', () => {
    const out = applyInk(sprite(), 5);
    // frame 1 starts at x=5: its left column and its right border column are edge, the middle row interior stays
    expect(px(out, 5, 2)).toEqual([...INK, 255]);
    expect(px(out, 9, 2)).toEqual([...INK, 255]);
    expect(px(out, 7, 2)).toEqual([...GREEN]);
  });

  test('it is idempotent', () => {
    const once = applyInk(sprite(), 5);
    expect(PNG.sync.read(applyInk(once, 5)).data.equals(PNG.sync.read(once).data)).toBe(true);
  });

  test('the measure is the share of edge pixels that are ink', () => {
    expect(inkShare(sprite(), 5)).toBe(0);
    expect(inkShare(applyInk(sprite(), 5), 5)).toBe(1);
    expect(inkShare(PNG.sync.write(new PNG({ width: 4, height: 4 })), 4)).toBe(1);
  });

  test('a frame width that does not divide the image is refused', () => {
    expect(() => applyInk(sprite(), 3)).toThrow();
  });
});

describe('the ink check', () => {
  const kitWith = (file: Buffer, density: 1 | 4, name = 'props/x'): Assembled => {
    const dir = mkdtempSync(join(tmpdir(), 'ink-'));
    writeFileSync(join(dir, 'x.png'), file);
    return { kits: { core: { dir, rel: '', sprites: { [name]: { file: 'x.png', w: 5, h: 5, frames: 2, density } } } } } as unknown as Assembled;
  };

  test('a 64 px sprite with a non-ink edge is an error naming it and its share, and passes after the pass', () => {
    const bad = checkInk(kitWith(sprite(), 4));
    expect(bad).toHaveLength(1);
    expect(bad[0]!.level).toBe('error');
    expect(bad[0]!.where).toContain('props/x');
    expect(bad[0]!.message).toContain('0%');
    expect(INK_MIN_SHARE).toBe(0.95);
    expect(checkInk(kitWith(applyInk(sprite(), 5), 4))).toEqual([]);
  });

  test('animals wear no outline: the creatures group is not measured, and kit:ink leaves it alone', () => {
    expect(checkInk(kitWith(sprite(), 4, 'creatures/roe'))).toEqual([]);
    expect(inkSprites({ 'creatures/roe': { file: 'x.png', w: 5, density: 4 }, 'props/x': { file: 'y.png', w: 5, density: 4 } }).map(([n]) => n)).toEqual(['props/x']);
  });

  test('a sprite whose spec entry asks for no outline (a flame, the owner 21.12) is not measured; one without the flag still fails', () => {
    const at = (outline?: boolean): Assembled => {
      const kit = kitWith(sprite(), 4, 'props/flame');
      const { dir } = kit.kits.core!;
      writeFileSync(join(dir, 'spec.json'), JSON.stringify({ entries: [{ name: 'flame', ...(outline === undefined ? {} : { outline }) }] }));
      writeFileSync(join(dir, 'run.manifest.jsonl'), `${JSON.stringify({ name: 'other' })}\n${JSON.stringify({ sprite: 'props/flame', name: 'flame' })}\n`);
      (kit.kits.core!.sprites['props/flame'] as { source?: unknown }).source = { spec: 'spec.json', manifest: 'run.manifest.jsonl:2' };
      return kit;
    };
    expect(checkInk(at(false))).toEqual([]);
    expect(checkInk(at())).toHaveLength(1);
    expect(checkInk(at(true))).toHaveLength(1);
    // kit:ink reads the same flag, and a sprite with no source keeps its edge
    const flame = at(false);
    const read = outlineReader(flame.kits.core!.dir);
    const source = (flame.kits.core!.sprites['props/flame'] as { source?: { spec: string; manifest: string } }).source;
    expect(inkSprites({ 'props/flame': { file: 'x.png', w: 5, density: 4, source }, 'props/x': { file: 'y.png', w: 5, density: 4 } }, read).map(([n]) => n)).toEqual(['props/x']);
    // a source that does not lead to the entry is told apart, and the check says so on the sprite it fails
    expect(read(undefined)).toBe(false);
    expect(read({ spec: 'spec.json', manifest: 'run.manifest.jsonl:1' })).toBeNull();
    expect(read({ spec: 'missing.json', manifest: 'run.manifest.jsonl:2' })).toBeNull();
    const lost = at(false);
    (lost.kits.core!.sprites['props/flame'] as { source?: unknown }).source = { spec: 'spec.json', manifest: 'run.manifest.jsonl:1' };
    const told = checkInk(lost);
    expect(told).toHaveLength(1);
    expect(told[0]!.message).toContain('does not lead to its spec entry');
  });

  test('ground tiles are not measured, and 16 px sprites give one warning', () => {
    expect(checkInk(kitWith(sprite(), 4, 'tiles/grass'))).toEqual([]);
    const thin = checkInk(kitWith(sprite(), 1));
    expect(thin).toHaveLength(1);
    expect(thin[0]!.level).toBe('warning');
  });
});

describe('the ink share is worked out once per picture', () => {
  const kitIn = (dir: string, file: Buffer): Assembled => {
    writeFileSync(join(dir, 'x.png'), file);
    return { kits: { core: { dir, rel: '', sprites: { 'props/x': { file: 'x.png', w: 5, h: 5, frames: 2, density: 4 } } } } } as unknown as Assembled;
  };

  test('the same picture twice gives the same lines and measures the edge once', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ink-once-'));
    // a picture no other test of this file draws (decodes are shared by content, and so is what is worked out from one)
    const own = PNG.sync.read(sprite());
    own.data.set([200, 10, 10, 255], (0 * 10 + 9) * 4);
    const kit = kitIn(dir, PNG.sync.write(own));
    const png = readPng(join(dir, 'x.png'));
    const data = png.data;
    let reads = 0;
    Object.defineProperty(png, 'data', { get: () => (reads += 1, data) });
    const first = checkInk(kit);
    const worked = reads;
    expect(first).toHaveLength(1);
    expect(worked).toBeGreaterThan(0);
    expect(checkInk(kit)).toEqual(first);
    expect(reads).toBe(worked);
  });

  test('a picture changed by one pixel gives its own answer, in both directions', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ink-one-'));
    // one opaque pixel is the whole edge: ink and it passes, green and it fails
    const dot = (rgba: readonly number[]): Buffer => {
      const png = new PNG({ width: 10, height: 5 });
      png.data.set(rgba, (2 * 10 + 2) * 4);
      return PNG.sync.write(png);
    };
    const inked = dot([...INK, 255]);
    const green = dot(GREEN);
    expect(checkInk(kitIn(dir, inked))).toEqual([]);
    const bad = checkInk(kitIn(dir, green));
    expect(bad).toHaveLength(1);
    expect(bad[0]!.level).toBe('error');
    expect(checkInk(kitIn(dir, inked))).toEqual([]);
    expect(checkInk(kitIn(dir, green))).toEqual(bad);
  });
});

describe('the townspeople carry the ink edge (owner, 20.12.2026 20:27)', () => {
  const FIX = new URL('./fixtures/townsfolk-soft/', import.meta.url).pathname;
  // the soft copies of the production cut, one cell each: Maru front, Pell side, Wenna front (before the ink pass)
  const SOFT = ['maru_idle_front', 'pell_idle_left', 'wenna_idle_front'];
  const kitOf = (name: string, file: Buffer, density: 1 | 4 = 4): Assembled => {
    const dir = mkdtempSync(join(tmpdir(), 'ink-town-'));
    writeFileSync(join(dir, 'x.png'), file);
    return { kits: { core: { dir, rel: '', sprites: { [name]: { file: 'x.png', w: 128, h: 128, frames: 1, density } } } } } as unknown as Assembled;
  };

  test('their handles are named', () => {
    expect(TOWNSFOLK).toEqual(expect.arrayContaining(['maru', 'pell', 'wenna']));
  });

  test.each(SOFT)('the soft copy of %s fails the check and its inked copy passes', (id) => {
    const soft = readFileSync(join(FIX, `${id}.png`));
    const bad = checkInk(kitOf(`chars/${id}`, soft));
    expect(bad).toHaveLength(1);
    expect(bad[0]!.level).toBe('error');
    expect(bad[0]!.where).toContain(`chars/${id}`);
    expect(checkInk(kitOf(`chars/${id}`, applyInk(soft, 128, 128)))).toEqual([]);
  });

  test('a townsperson sheet below density 4 is an error, not a 16 px warning', () => {
    const inked = applyInk(readFileSync(join(FIX, 'maru_idle_front.png')), 128, 128);
    const errs = checkInk(kitOf('chars/wenna_walk_front', inked, 1)).filter((i) => i.level === 'error');
    expect(errs).toHaveLength(1);
    expect(errs[0]!.message).toContain('density 4');
    expect(checkInk(kitOf('chars/ketil_walk_front', inked, 1)).filter((i) => i.level === 'error')).toEqual([]);
  });
});

describe('the kit:ink command', () => {
  test('stops without a kit folder, says the folder form and touches nothing', () => {
    const cli = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'kit', 'ink.ts');
    const run = spawnSync(process.execPath, ['--import', 'tsx', cli], { encoding: 'utf8' });
    expect(run.status).toBe(2);
    expect(run.stderr).toContain('pnpm kit:ink content/kit/<your-handle>');
    expect(run.stdout).toBe('');
  });
});
