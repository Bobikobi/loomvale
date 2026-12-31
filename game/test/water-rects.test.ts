import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { type PxRect, cameraView, canWrite, cellRoutePays, fitView, markWater, partOf, texelColOf, texelRowOf, reachOf, targetSizeOf, unionView, unitRects, visiblePart } from '../src/water-rects';
import { fitFrame } from '../src/peek';
import { WATER } from '../src/standing';
import { STILL, STILL_CELL, STILL_FS } from '../src/waterstill';

/** The valley's baked still-water field (tiles/still-field.png of painted-store-1, sha256 in the fixture), as run lengths of dry then wet texels a row: 620 x 448 texels of 4 scene px. */
const fix = JSON.parse(readFileSync(new URL('./fixtures/valley-still-water-alpha.json', import.meta.url), 'utf8')) as { sha256: string; w: number; h: number; rows: number[][] };
const alpha = new Uint8Array(fix.w * fix.h);
fix.rows.forEach((runs, y) => {
  let x = 0;
  runs.forEach((n, i) => {
    if (i % 2 === 1) alpha.fill(255, y * fix.w + x, y * fix.w + x + n);
    x += n;
  });
});
const SCENE = { width: 2483, height: 1792 };
const CELL = 4;
const UNITS: PxRect[] = [
  { x: 0, y: 0, w: 1280, h: 896 },
  { x: 1280, y: 0, w: 1203, h: 896 },
  { x: 0, y: 896, w: 1280, h: 896 },
  { x: 1280, y: 896, w: 1203, h: 896 },
];
const reach = reachOf(SCENE, alpha, fix.w, fix.h, CELL);

/**
 * STILL_FS's own early returns, written out literally (waterstill.ts main): the cell of the pixel from the quad's texture coordinate, the field read at the cell's centre,
 * and, near the bank (a wet texel within RIM of it, a dry one with water among the four texels nearest the pixel), the 4 x 4 B-spline's coverage. A pixel the shader can write is one that gets past them.
 * `least`: the coverage it needs, 0.5 at a bank and 0.05 at the stone of what hangs over the water (water-overhang.ts).
 */
function shaderWrites(px: number, py: number, u: PxRect, least = 0.5): boolean {
  const [W, H] = [2483, 1792];
  const share = [u.x / W, (H - u.y - u.h) / H, u.w / W, u.h / H];
  const tc = [(px - u.x + 0.5) / u.w, (u.y + u.h - py - 0.5) / u.h]; // the quad's texture coordinate, up from its bottom
  // vec2 a = floor(((uUnit.xy + utc * uUnit.zw) * uSize + offset) / uArt); vec2 centre = (a + 0.5) * uArt;
  const a = [Math.floor(((share[0]! + tc[0]! * share[2]!) * W + STILL.grid.x) / STILL_CELL), Math.floor(((share[1]! + tc[1]! * share[3]!) * H + STILL.grid.y) / STILL_CELL)];
  const centre = [(a[0]! + 0.5) * STILL_CELL, (a[1]! + 0.5) * STILL_CELL];
  const grid = (tx: number, ty: number): number => alpha[(fix.h - 1 - Math.min(fix.h - 1, Math.max(0, ty))) * fix.w + Math.min(fix.w - 1, Math.max(0, tx))]! / 255;
  const pf = [centre[0]! / CELL - 0.5, centre[1]! / CELL - 0.5];
  const pi = [Math.floor(pf[0]!), Math.floor(pf[1]!)];
  const own = grid(Math.floor(centre[0]! / CELL), Math.floor(centre[1]! / CELL)) >= 0.5;
  // deep water is written either way (its 16 texels are all wet), so the wet side needs no distance here
  if (own || [0, 1].some((i) => [0, 1].some((j) => grid(pi[0]! + i, pi[1]! + j) >= 0.5))) {
    const ff = [pf[0]! - pi[0]!, pf[1]! - pi[1]!];
    const bs = (o: number, t: number): number => (o < -0.5 ? (1 - t) ** 3 / 6 : o < 0.5 ? (3 * t ** 3 - 6 * t * t + 4) / 6 : o < 1.5 ? (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6 : t ** 3 / 6);
    let cov = 0;
    for (let k = 0; k < 16; k++) {
      const kx = (k % 4) - 1;
      const ky = Math.floor(k / 4) - 1;
      if (grid(pi[0]! + kx, pi[1]! + ky) >= 0.5) cov += bs(kx, ff[0]!) * bs(ky, ff[1]!);
    }
    return cov >= least;
  }
  return false;
}

const inside = (r: PxRect, x: number, y: number): boolean => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;

describe('the still water draws only where the shader can write', () => {
  const all = UNITS.map((u) => unitRects(reach, u));

  it('reads the field the valley ships: a new field in the land\'s manifest needs this fixture made again', () => {
    const ships = JSON.parse(readFileSync(new URL('../painted/valley-v1.json', import.meta.url), 'utf8')) as { files: { path: string; sha256: string }[] };
    expect(ships.files.find((f) => f.path === 'tiles/still-field.png')?.sha256).toBe(fix.sha256);
  });

  it('holds every pixel the shader can write, on the real valley, in rectangles of its own unit that do not overlap', () => {
    let writes = 0;
    UNITS.forEach((u, n) => {
      const rects = all[n]!;
      for (const r of rects) {
        expect(r.x).toBeGreaterThanOrEqual(u.x);
        expect(r.y).toBeGreaterThanOrEqual(u.y);
        expect(r.x + r.w).toBeLessThanOrEqual(u.x + u.w);
        expect(r.y + r.h).toBeLessThanOrEqual(u.y + u.h);
      }
      for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) expect(Math.min(rects[i]!.x + rects[i]!.w, rects[j]!.x + rects[j]!.w) <= Math.max(rects[i]!.x, rects[j]!.x) || Math.min(rects[i]!.y + rects[i]!.h, rects[j]!.y + rects[j]!.h) <= Math.max(rects[i]!.y, rects[j]!.y)).toBe(true);
      let miss = 0;
      for (let py = u.y; py < u.y + u.h; py++) {
        for (let px = u.x; px < u.x + u.w; px++) {
          if (!shaderWrites(px, py, u)) continue;
          writes++;
          if (!rects.some((r) => inside(r, px, py))) miss++;
        }
      }
      expect(miss).toBe(0);
    });
    expect(writes).toBeGreaterThan(100000);
  });

  it('gives a unit with no water no rectangle', () => {
    const dry = reachOf(SCENE, new Uint8Array(fix.w * fix.h), fix.w, fix.h, CELL);
    for (const u of UNITS) expect(unitRects(dry, u)).toEqual([]);
  });

  it('covers a small share of the valley: the rectangles against the whole units, per unit and per view of the measured scenes (printed)', () => {
    const area = (rs: PxRect[]): number => rs.reduce((s, r) => s + r.w * r.h, 0);
    const lines = UNITS.map((u, n) => `unit ${n}: ${all[n]!.length} rects, ${area(all[n]!)} of ${u.w * u.h} px (${((100 * area(all[n]!)) / (u.w * u.h)).toFixed(1)}%)`);
    // the views of the three measured scenes: a window of the camera's size (1920 x 1080 screen px at 67 art px for her, 2.28 screen px a scene px) round the scene's spot
    const win = { w: Math.round(1920 / 2.28), h: Math.round(1080 / 2.28) };
    const spots: [string, number, number][] = [['town (tile 18,3)', 1120, 160], ['camp', 800, 860], ['meadow', 925, 724]];
    const share: Record<string, number> = {};
    for (const [name, cx, cy] of spots) {
      const v: PxRect = { x: cx - win.w / 2, y: cy - win.h / 2, w: win.w, h: win.h };
      const clip = (r: PxRect): number => Math.max(0, Math.min(r.x + r.w, v.x + v.w) - Math.max(r.x, v.x)) * Math.max(0, Math.min(r.y + r.h, v.y + v.h) - Math.max(r.y, v.y));
      const today = UNITS.reduce((s, u) => s + clip(u), 0);
      const now = all.reduce((s, rs) => s + rs.reduce((t, r) => t + clip(r), 0), 0);
      share[name] = now / today;
      lines.push(`view ${name}: ${now.toFixed(0)} of ${today.toFixed(0)} px (${((100 * now) / today).toFixed(1)}%)`);
    }
    console.log(lines.join('\n'));
    const whole = UNITS.reduce((s, u) => s + u.w * u.h, 0);
    expect(all.reduce((s, rs) => s + area(rs), 0) / whole).toBeLessThan(0.15); // reads 14.2%: the water reaches the painted shore (#1898); it was 12.0% while the shore's strip stayed dry
    expect(all[3]).toEqual([]);
    expect(share['camp']!).toBeLessThan(0.39); // reads 37.4%, for the same reason; it was 28.8%, and most of the growth is dry ground inside the rectangles, where the shader leaves early
    expect(share['meadow']!).toBeLessThan(0.2);
    expect(share['town (tile 18,3)']!).toBeLessThan(0.05);
  });

  it('holds every pixel the module itself says can be written, also on a scene whose height is no multiple of the cell', () => {
    const gw = 60;
    const gh = 40;
    const field = new Uint8Array(gw * gh);
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) if ((x - 30) ** 2 / 400 + (y - 18) ** 2 / 100 < 1 || (x > 5 && x < 12 && y > 28 && y < 36)) field[y * gw + x] = 255;
    const odd = reachOf({ width: 237, height: 158 }, field, gw, gh, 4);
    const unit = { x: 0, y: 0, w: 237, h: 158 };
    const rects = unitRects(odd, unit);
    let wrote = 0;
    for (let py = 0; py < 158; py++) {
      for (let px = 0; px < 237; px++) {
        if (!canWrite(odd, px, py)) continue;
        wrote++;
        expect(rects.some((r) => inside(r, px, py))).toBe(true);
      }
    }
    expect(wrote).toBeGreaterThan(1000);
  });

  it('holds the wider outline at the bridge too, where the plate says which pixel is water', () => {
    let writes = 0;
    for (let y = 300; y < 450; y++) {
      for (let x = 380; x < 620; x++) {
        if (!shaderWrites(x, y, UNITS[0]!, 0.05)) continue;
        writes++;
        expect(all[0]!.some((r) => inside(r, x, y))).toBe(true);
      }
    }
    expect(writes).toBeGreaterThan(5000);
  });

  it('maps a rectangle onto the pictures of its unit: the whole unit is (0, 0, 1, 1) exactly, a part counts its rows up from the unit bottom', () => {
    const u = { x: 1280, y: 896, w: 1203, h: 896 };
    expect(partOf(u, u)).toEqual([0, 0, 1, 1]);
    // the top quarter of the unit: its texture coordinate starts three quarters up
    expect(partOf(u, { x: u.x, y: u.y, w: u.w, h: 224 })).toEqual([0, 0.75, 1, 0.25]);
    expect(partOf(u, { x: u.x + 301, y: u.y + 672, w: 100, h: 224 })).toEqual([301 / 1203, 0, 100 / 1203, 0.25]);
  });

  it('reads the pictures of the unit only through the part: every sample of the plate, tone and shadows takes `utc` or the cell, never the quad coordinate', () => {
    const code = STILL_FS.replace(/\/\/[^\n]*/g, '');
    const args = [...code.matchAll(/texture2D\((uPlate|uTone|uShade),\s*([^,)]+)/g)].map((m) => m[2]!.trim());
    expect(args.length).toBeGreaterThan(10);
    for (const a of args) expect(a === 'uvCell' || a.startsWith('utc')).toBe(true);
    expect(code).toContain('vec2 utc = uRect.xy + outTexCoord * uRect.zw;');
    expect(code.match(/outTexCoord/g)).toHaveLength(2);
  });
});

describe('the cell route\'s part of a rectangle in view', () => {
  const r: PxRect = { x: 100, y: 200, w: 300, h: 150 };
  it('is the rectangle cut to the view and rounded outward to whole cells', () => {
    expect(visiblePart(r, { x0: 150.4, y0: 100, x1: 260.2, y1: 230.7 })).toEqual({ x: 150, y: 200, w: 111, h: 31 });
  });
  it('is the rectangle itself when the view holds it, and nothing when it does not touch it', () => {
    expect(visiblePart(r, { x0: 0, y0: 0, x1: 1000, y1: 1000 })).toEqual(r);
    expect(visiblePart(r, { x0: 400, y0: 0, x1: 900, y1: 1000 })).toBeUndefined();
    expect(visiblePart(r, { x0: 0, y0: 350, x1: 900, y1: 900 })).toBeUndefined();
  });
  it('maps onto the unit\'s own pictures like the whole rectangle does, and the parts of a rectangle tile it', () => {
    const u = { x: 0, y: 0, w: 1280, h: 896 };
    const whole = partOf(u, r);
    const a = visiblePart(r, { x0: 0, y0: 0, x1: 250, y1: 1000 })!;
    const b = visiblePart(r, { x0: 250, y0: 0, x1: 1000, y1: 1000 })!;
    expect(a.w + b.w).toBe(r.w);
    expect(partOf(u, a)[0]).toBeCloseTo(whole[0]!, 12);
    expect(partOf(u, b)[0]! + partOf(u, b)[2]!).toBeCloseTo(whole[0]! + whole[2]!, 12);
  });
  it('sizes a target to the view with a cell each side, and even', () => {
    const t = targetSizeOf({ x0: 10.5, y0: 5, x1: 852.5, y1: 479 });
    expect(t.w % 2).toBe(0);
    expect(t.h % 2).toBe(0);
    expect(t.w).toBeGreaterThanOrEqual(Math.ceil(852.5) - Math.floor(10.5) + 2);
    expect(t.h).toBeGreaterThanOrEqual(479 - 5 + 2);
  });
  it('takes a camera\'s view from its scroll, size and zoom, not from the last frame\'s worldView', () => {
    // 1920 x 1080 at zoom 3 sees 640 x 360 world px about the middle of its scroll box; the picture's corner is at world (100, 50), 2 scene px a world px
    const v = cameraView({ scrollX: 1000, scrollY: 500, width: 1920, height: 1080, zoom: 3 }, [100, 50], 2, 1);
    expect(v.x0).toBeCloseTo((1000 + 960 - 320 - 100) * 2 - 1, 9);
    expect(v.x1 - v.x0).toBeCloseTo(640 * 2 + 2, 9);
    expect(v.y1 - v.y0).toBeCloseTo(360 * 2 + 2, 9);
    expect(v.y0).toBeCloseTo((500 + 540 - 180 - 50) * 2 - 1, 9);
  });
  it('lets every camera that draws share one target: the union holds each view, one view is its own union', () => {
    const a = { x0: 0, y0: 10, x1: 100, y1: 90 };
    const b = { x0: -20, y0: 40, x1: 60, y1: 200 };
    expect(unionView([a])).toEqual(a);
    expect(unionView([a, b])).toEqual({ x0: -20, y0: 10, x1: 100, y1: 200 });
    const r = { x: 0, y: 150, w: 100, h: 50 };
    expect(visiblePart(r, a)).toBeUndefined();
    expect(visiblePart(r, unionView([a, b]))).toEqual(r);
  });
  it('cuts the view to the picture and to what a texture holds, keeping its middle', () => {
    expect(fitView({ x0: -50.5, y0: 10, x1: 3000.2, y1: 900 }, 2560, 1792, 8192)).toEqual({ x0: 0, y0: 10, x1: 2560, y1: 900 });
    const wide = fitView({ x0: -1000, y0: 0, x1: 20000, y1: 100 }, 20000, 1792, 4096);
    expect(wide.x1 - wide.x0).toBeLessThanOrEqual(4096 - 64);
    expect(wide.x0).toBeGreaterThanOrEqual(0);
    expect(targetSizeOf(wide).w + 64).toBeLessThanOrEqual(4096);
    expect(fitView({ x0: 3000, y0: 0, x1: 4000, y1: 100 }, 2560, 1792, 4096)).toEqual({ x0: 0, y0: 0, x1: 0, y1: 100 });
  });
});

describe('the route by the camera', () => {
  it('keeps the cell route where every camera draws a cell as one pixel or more', () => {
    expect(cellRoutePays([12], CELL)).toBe(true); // the game's own camera at 3 device px an art pixel
    expect(cellRoutePays([8], CELL)).toBe(true); // the wheel's least view, 2 px a cell
    expect(cellRoutePays([4], CELL)).toBe(true); // one pixel a cell: the phone's least, the two routes cost the same
    expect(cellRoutePays([], CELL)).toBe(true);
  });
  it('sends the frame to the screen route when one camera sees a cell as less than a pixel', () => {
    expect(cellRoutePays([3.99], CELL)).toBe(false);
    // the one maze peek of the valley (the tangle, 25 x 15 tiles of 16 units) with the page's bands of about 60 css px above and below (an assumption; the page's own are measured): its camera's zoom
    // is css px a unit x the canvas's px per css px x 1.15 (the peek's rise); a cell is a quarter of a unit
    const peek = (cssW: number, cssH: number, dpr: number): number => fitFrame({ x: 20, y: 34, w: 25, h: 15 }, 16, { w: cssW, h: cssH }, { top: 68, bottom: 68, side: 8 }).zoom * dpr * 1.15;
    expect(peek(844, 390, 1) / CELL).toBeLessThan(0.5); // a phone in landscape at a device ratio of 1
    expect(cellRoutePays([12, peek(844, 390, 1)], CELL)).toBe(false);
    expect(cellRoutePays([12, peek(390, 844, 3)], CELL)).toBe(false); // portrait at 3: about 0.8 px a cell
    expect(cellRoutePays([12, peek(1366, 768, 1)], CELL)).toBe(false); // a laptop at 1366 x 768
    expect(cellRoutePays([12, peek(1920, 1080, 1)], CELL)).toBe(true);
  });
});

describe('the water written into the standing mask (markWater)', () => {
  const [SCENE_W, SCENE_H] = [2483, 1792];
  const run = (mask: Uint8Array): Uint8Array => {
    for (const _ of markWater(reach, mask, WATER)) void _;
    return mask;
  };
  it('marks each pixel whose own texel is water, and nothing else, on the real valley', () => {
    const mask = run(new Uint8Array(SCENE_W * SCENE_H));
    const col = Array.from({ length: SCENE_W }, (_, x) => texelColOf(reach, x));
    let wrong = 0;
    let wet = 0;
    for (let y = 0; y < SCENE_H; y++) {
      const row = texelRowOf(reach, y) * fix.w;
      for (let x = 0; x < SCENE_W; x++) {
        const want = alpha[row + col[x]!]! >= 128 ? WATER : 0;
        if (want) wet++;
        if (mask[y * SCENE_W + x] !== want) wrong++;
      }
    }
    expect(wrong).toBe(0);
    expect(wet).toBeGreaterThan(300_000);
  });
  it('leaves a piece and a pane over the water as they are, and a piece that went gives its water back', () => {
    const pieces = new Uint8Array(SCENE_W * SCENE_H);
    const open = run(pieces.slice());
    const at = open.indexOf(WATER, SCENE_W * 700);
    pieces[at] = 1;
    pieces[at + 1] = 2;
    const stood = run(pieces.slice());
    expect([stood[at], stood[at + 1]]).toEqual([1, 2]);
    // the next field starts from the pieces that are left
    pieces[at] = pieces[at + 1] = 0;
    const again = run(pieces.slice());
    expect(again.every((v, i) => v === open[i])).toBe(true);
  });
});
