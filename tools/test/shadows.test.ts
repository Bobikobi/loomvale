/**
 * The shadows check (tools/src/shadows, public #1071) against pictures of the valley's own engine: two must-fail fixtures and one must-pass.
 *
 *   pine-cut  the tall-pine frame: a straight 45 degree cut in plate unit 0-1 (ground-0-1.webp, local x680-780, y150-235): dark one side, lit the other, the same at every hour and no cast
 *             of anything. A measure that reads "dark at both hours" as a painted shadow counts it against the pieces beside it; this one must not (must-fail for a naive measure).
 *             The same window holds snag 350, a piece on the grade audit's "painted shadow stays" list: it must fail L12 (must-fail for the check).
 *   figure    the door frame: the figure's own engine cast (cast-layer.ts, an actor), the check's positive control: L2, L10 and L11 must pass, and it is not counted. The house 74 beside
 *             it is on the grade audit's list as well and must fail L12.
 *
 * The fixtures were cut from a capture of develop on 30 November 2026 by tools/src/shadows/fixture.ts: frames of the two hours (10:00 and 16:00) as drawn, with the cast pass out and as plates
 * alone, cropped; the pieces whose foot lies in the window, re-based. See tools/test/fixtures/shadows/README.md.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { loadView } from '../src/shadows/cli';
import { cutPiece } from '../src/shadows/fixture';
import { lumaOf } from '../src/shadows/image';
import { BARS, measureView, summarize } from '../src/shadows/measure';
import { START_UNDER } from '../src/shadows/geometry';
import { canopyPatches, groundPatches, GROUND } from '../src/shadows/ground';
import { CYAN, layersOf, MAGENTA, markedPair, outline, ringsOf, YELLOW } from '../src/shadows/marks';

const FIX = join(process.cwd(), 'tools/test/fixtures/shadows');

describe('the shadows check against the valley engine frames', () => {
  const pine = loadView(join(FIX, 'pine-cut'), 'pine').data;
  const pineRes = measureView(pine, { keep: true });
  const fig = loadView(join(FIX, 'figure'), 'door').data;
  const figRes = measureView(fig, { keep: true });
  const row = (rows: typeof pineRes.rows, name: string) => rows.find((r) => r.name === name)!;

  it('the pine frame holds a plate cut: dark one side, lit the other, the same at both hours', () => {
    // the cut runs from (730,305) to (920,140) in the full frame; the window starts at (560,0). Points either side of it, 25 px off along its normal (0.656, 0.755).
    const png = (min: number) => lumaOf(PNG.sync.read(readFileSync(join(FIX, 'pine-cut', `pine-${min}-N.png`))));
    const a = png(600);
    const b = png(960);
    let steps = 0;
    for (const t of [0.2, 0.3, 0.4, 0.5]) {
      const x = 730 + t * 190 - 560;
      const y = 305 - t * 165;
      const at = (g: typeof a, k: number) => g.data[Math.round(y + 0.755 * k) * g.w + Math.round(x + 0.656 * k)]!;
      for (const g of [a, b]) expect(at(g, -25) - at(g, 25)).toBeGreaterThan(25);
      expect(Math.abs(at(a, 25) - at(b, 25))).toBeLessThan(6);
      steps++;
    }
    expect(steps).toBe(4);
  });

  // what holds it out is the foot rule (a painted shadow must touch a piece's foot): with the rule off 9224 px of the cut's dark side are counted against the pieces; the join detector
  // does not find this cut (one side of it lies under the pine crowns), so it is not what this test exercises
  it('counts none of the cut as a painted shadow', () => {
    const stay = pineRes.maps!.stay;
    let near = 0;
    for (let t = 0; t <= 1; t += 0.005) {
      const x = Math.round(730 + t * 190 - 560);
      const y = Math.round(305 - t * 165);
      for (let dy = -30; dy <= 30; dy++) {
        for (let dx = -30; dx <= 30; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx >= 0 && yy >= 0 && xx < pine.frame.w && yy < pine.frame.h && stay[yy * pine.frame.w + xx]) near++;
        }
      }
    }
    expect(near).toBe(0);
  });

  it('fails a painted shadow that stays: snag 350 of the grade audit fails L12', () => {
    const snag = row(pineRes.rows, 'snag 350');
    expect(snag.L12).toBe('fail');
    expect(snag.stays).toBeGreaterThanOrEqual(BARS.areaMin);
    expect(snag.failed).toContain('L12');
  });

  it('fails house 74 of the grade audit on L12 as well', () => {
    expect(row(figRes.rows, 'house 74').L12).toBe('fail');
  });

  it("passes the figure's own engine cast on L2, L10 and L11, and does not count it", () => {
    const f = figRes.rows.find((r) => r.kind === 'figure')!;
    expect(f.L2).toBe('pass');
    expect(f.L10).toBe('pass');
    expect(f.L11).toBe('pass');
    expect(f.failed).toEqual([]);
    expect(f.counted).toBe(false);
    // and the summary leaves it out of every percentage
    const s = summarize([figRes]);
    const plate = figRes.rows.filter((r) => r.counted && r.L2 !== 'na').length;
    expect(s.L2.of).toBe(plate);
  });

  it('measures both hours with the sun up and the page on the held clock', () => {
    expect(pineRes.warnings).toEqual([]);
    expect(figRes.warnings).toEqual([]);
  });
});

describe('the shadow start the check holds', () => {
  it("is the engine's own: the painted cast starts 3% of the frame's cut height under the lowest solid row (game/src/cast-layer.ts)", () => {
    const src = readFileSync(join(process.cwd(), 'game/src/cast-layer.ts'), 'utf8');
    expect(START_UNDER).toBe(0.03);
    expect(src).toContain('Math.trunc(frame.cutHeight * 0.03)');
  });
});

describe('cutting a fixture', () => {
  it('crops a piece to the window and re-bases it', () => {
    const w = 8;
    const h = 4;
    const mask = new Uint8Array(w * h).fill(1);
    const bits = Buffer.alloc(Math.ceil((w * h) / 8));
    for (let i = 0; i < w * h; i++) if (mask[i]) bits[i >> 3]! |= 128 >> (i & 7);
    const p = { kind: 'piece' as const, id: 1, objKind: 'rock', tex: 't', box: [10, 20, w, h] as [number, number, number, number], depthRow: 24, objBox: null, objFoot: [14, 24] as [number, number], mass: false, caster: null, mask: bits.toString('base64') };
    const c = cutPiece(p, { x0: 12, y0: 21, x1: 40, y1: 40 })!;
    expect(c.box).toEqual([0, 0, 6, 3]);
    expect(c.objFoot).toEqual([2, 3]);
    expect(cutPiece(p, { x0: 30, y0: 0, x1: 40, y1: 10 })).toBeUndefined();
  });
});

describe('the marks picture (--mark)', () => {
  it('rings a mask on its edge only, three pixels thick', () => {
    const w = 40;
    const h = 40;
    const m = new Uint8Array(w * h);
    for (let y = 10; y < 30; y++) for (let x = 10; x < 30; x++) m[y * w + x] = 1;
    const ring = outline(m, w, h);
    expect(ring[20 * w + 20]).toBe(0);
    expect(ring[10 * w + 20]).toBe(1);
    expect(ring[8 * w + 20]).toBe(0);
  });

  it('draws magenta round dark that stays and cyan round a shadow that does not move, on both hours side by side', () => {
    const pine = loadView(join(FIX, 'pine-cut'), 'pine').data;
    const res = measureView(pine, { keep: true });
    const at = (min: number) => PNG.sync.read(readFileSync(join(FIX, 'pine-cut', `pine-${min}-C.png`)));
    const pair = markedPair(at(600), at(960), layersOf(res.gaps!, pine.frame.w, pine.frame.h));
    expect(pair.width).toBe(pine.frame.w * 2);
    expect(pair.height).toBe(pine.frame.h);
    const count = (rgb: readonly number[], x0: number, x1: number) => {
      let n = 0;
      for (let y = 0; y < pair.height; y++) for (let x = x0; x < x1; x++) {
        const i = (y * pair.width + x) * 4;
        if (pair.data[i] === rgb[0] && pair.data[i + 1] === rgb[1] && pair.data[i + 2] === rgb[2]) n++;
      }
      return n;
    };
    // snag 350 fails L12: its dark that stays is ringed in magenta on the 10:00 half and on the 16:00 half alike
    expect(count(MAGENTA, 0, pine.frame.w)).toBeGreaterThan(100);
    expect(count(MAGENTA, pine.frame.w, pair.width)).toBe(count(MAGENTA, 0, pine.frame.w));
    expect(count(CYAN, 0, pair.width)).toBe(2 * count(CYAN, 0, pine.frame.w));
    expect(count(YELLOW, 0, pair.width)).toBe(2 * count(YELLOW, 0, pine.frame.w));
  });

  it('rings only the biggest gaps: none under the cut-off, at most five, the biggest first', () => {
    const gap = (area: number, cls: 'ground' | 'small' | 'tree' = 'ground') => ({ name: `g${area}`, tree: cls === 'tree', cls, foot: [0, 0] as [number, number], area, stay: [], still: [], stray: [] });
    const r = ringsOf([gap(100), gap(BARS.ringMin - 1), gap(9000), gap(3000), gap(5000), gap(4000), gap(6000), gap(7000), gap(8000)]);
    expect(r.map((g) => g.area)).toEqual([9000, 8000, 7000, 6000, 5000]);
    expect(ringsOf([gap(BARS.ringMin - 1)])).toEqual([]);
    // each class has its own cut-off and its own five: a big ground patch does not take a small piece's place
    const mixed = ringsOf([gap(30000), gap(BARS.smallMin, 'small'), gap(BARS.smallMin - 1, 'small'), gap(BARS.treeMin, 'tree'), gap(BARS.treeMin - 1, 'tree')]);
    expect(mixed.map((g) => g.cls)).toEqual(['ground', 'small', 'tree']);
    expect(ringsOf(Array.from({ length: 8 }, (_, k) => gap(BARS.smallMin + k, 'small'))).length).toBe(BARS.rings);
  });

  it('counts the trees: scored, in view, read by each rule', () => {
    const s = summarize([measureView(loadView(join(FIX, 'pine-cut'), 'pine').data)]);
    expect(s.treesScored.all).toBeGreaterThanOrEqual(s.treesScored.inView);
    expect(s.treesScored.inView).toBeGreaterThanOrEqual(s.treesScored.L2);
  });
});

describe('ground shadow as its own class (ground.ts)', () => {
  const w = 400;
  const h = 300;
  const frame = (paint: (x: number, y: number) => [number, number, number]) => {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set([...paint(x, y), 255], (y * w + x) * 4);
    return { width: w, height: h, data };
  };
  const grass: [number, number, number] = [120, 150, 70];
  const inBox = (x: number, y: number, x0: number, y0: number, x1: number, y1: number) => x >= x0 && x < x1 && y >= y0 && y < y1;
  const none = new Uint8Array(w * h);

  it('finds a wide dark patch that is the same at both hours, and tells a shade of the surround from a change of material', () => {
    // a shade (the grass made darker) at x50-150, a change of material (sand colour, yellower and darker) at x250-350, and a thin dark line at x200
    const paint = (x: number, y: number): [number, number, number] => {
      if (inBox(x, y, 50, 80, 150, 180)) return [grass[0] * 0.6, grass[1] * 0.6, grass[2] * 0.7];
      if (inBox(x, y, 250, 80, 350, 180)) return [grass[0] * 0.8, grass[1] * 0.8, grass[2] * 0.4];
      if (inBox(x, y, 200, 20, 203, 280)) return [40, 40, 30];
      return grass;
    };
    const a = frame(paint);
    const patches = groundPatches({ w, h, lumas: [lumaOf(a), lumaOf(a)], colours: [a, a], covered: none });
    const big = patches.filter((p) => p.idx.length > 5000);
    expect(big.length).toBe(2);
    const shade = big.find((p) => p.x < 200)!;
    const material = big.find((p) => p.x > 200)!;
    expect(shade.shadow).toBe(true);
    expect(material.shadow).toBe(false);
    // the thin line is no patch
    expect(patches.some((p) => Math.abs(p.x - 201) < 4)).toBe(false);
    expect(GROUND.openRadius).toBeGreaterThan(1);
  });

  it('leaves out dark that is only at one hour (a shadow that moves) and the ground under a piece', () => {
    const dark = frame((x, y) => (inBox(x, y, 50, 80, 150, 180) ? [70, 90, 50] : grass));
    const lit = frame(() => grass);
    expect(groundPatches({ w, h, lumas: [lumaOf(dark), lumaOf(lit)], colours: [dark, lit], covered: none })).toEqual([]);
    const under = new Uint8Array(w * h);
    for (let y = 70; y < 190; y++) for (let x = 40; x < 160; x++) under[y * w + x] = 1;
    expect(groundPatches({ w, h, lumas: [lumaOf(dark), lumaOf(dark)], colours: [dark, dark], covered: under })).toEqual([]);
  });

  it('reads the canopy only inside the crowns, against the lit crown round it', () => {
    const crown = frame((x, y) => (inBox(x, y, 40, 40, 360, 260) ? (inBox(x, y, 100, 100, 200, 200) ? [60, 100, 40] : [100, 160, 70]) : [200, 200, 200]));
    const trees = new Uint8Array(w * h);
    for (let y = 40; y < 260; y++) for (let x = 40; x < 360; x++) trees[y * w + x] = 1;
    const patches = canopyPatches({ w, h, lumas: [lumaOf(crown), lumaOf(crown)], colours: [crown, crown], trees });
    expect(patches.length).toBe(1);
    expect(patches[0]!.shadow).toBe(true);
    expect(patches[0]!.x).toBeGreaterThan(120);
    expect(patches[0]!.x).toBeLessThan(180);
    // with no tree there is no canopy to read
    expect(canopyPatches({ w, h, lumas: [lumaOf(crown), lumaOf(crown)], colours: [crown, crown], trees: new Uint8Array(w * h) })).toEqual([]);
  });
});

describe('what the owner judged on the cards (30 November 2026)', () => {
  // the town door is the reference spot ("in the town it is the most accurate", 14:54): window 0,100 to 800,1000 of the door frame, its round-4 rings are the must-mark list
  it('marks the town door: the wall-foot strip, the stalls and the lamp posts', () => {
    const door = loadView(join(FIX, 'door-signs'), 'door').data;
    const res = measureView(door, { keep: true });
    const rings = ringsOf(res.gaps!);
    const small = rings.filter((g) => g.cls === 'small').map((g) => g.name);
    for (const name of ['stall 52', 'snag 84', 'stall 61', 'snag 98']) expect(small).toContain(name);
    // the wall-foot strip along the garden wall (frame 162,941 in the full frame: 12042 px), a ground ring
    expect(rings.some((g) => g.cls === 'ground' && g.name === 'ground shadow' && Math.abs(g.foot[0] - 159) < 30 && Math.abs(g.foot[1] - 840) < 30)).toBe(true);
    // every one of them is a ring by its own class: ground at 2500 px, small at 250 px
    for (const g of rings) expect(g.area).toBeGreaterThanOrEqual(g.cls === 'ground' ? BARS.ringMin : g.cls === 'small' ? BARS.smallMin : BARS.treeMin);
  });

  // crop 6 of round 4 (pine canopy dark at 1524,543) is "a tree with a dark top, not a shadow" (14:54): the canopy read stays in the report as info and marks nothing
  it('keeps the canopy read as info only: reported, never ringed, in no gap', () => {
    const pine = loadView(join(FIX, 'pine-crown'), 'pine').data;
    const res = measureView(pine, { keep: true });
    const crop6 = res.canopy.find((c) => Math.abs(c.x - 268) < 25 && Math.abs(c.y - 206) < 25);
    expect(crop6).toBeDefined();
    expect(res.gaps!.some((g) => g.name === 'canopy dark')).toBe(false);
    const rung = new Set(ringsOf(res.gaps!).flatMap((g) => [...g.stay, ...g.still, ...g.stray]));
    expect(crop6!.idx!.filter((i) => rung.has(i)).length).toBe(0);
  });
});
