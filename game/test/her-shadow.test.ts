import { describe, expect, it } from 'vitest';
import { HER_SHADOW, SHARE_STEPS, composeShadows, herSuns } from '../src/her-shadow';
import { FALLOFF, type Mask, bandOf, maskOfAlpha, shadowOf } from '../src/cast';
import { SQUASH } from '../src/ring';
import { sunKey } from '../src/cast';
import { CASTER_LIGHT, HELD_FLAME, HELD_TORCH, heldLight, heldTorchAt, heldTorchOut } from '../src/light';

const torch = (x: number, y: number, extra = {}) => ({ x, y, radius: 128, strength: 1, ...extra });

describe('her shadows by night', () => {
  it('casts away from a light within 15 degrees at eight places round it', () => {
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      // a ring of the pool on the ground: it lies at the camera's slant, SQUASH as tall as it is wide; away from the light is away as the screen shows it
      const [sun] = herSuns(100 + 20 * Math.cos(a), 100 + 20 * SQUASH * Math.sin(a), [torch(100, 100)], 1);
      expect(sun).toBeDefined();
      const away = Math.atan2(SQUASH * Math.sin(a), Math.cos(a));
      const err = Math.abs((((Math.atan2(sun!.sy, sun!.sx) - away) * 180) / Math.PI + 540) % 360 - 180);
      expect(err).toBeLessThanOrEqual(15);
    }
  });
  it('is longer the farther she stands, and none outside the pool or at the light itself', () => {
    const lens = [6, 10, 14, 18, 22, 26, 30].map((d) => herSuns(100 + d, 100, [torch(100, 100)], 1)[0]?.length ?? 0);
    for (let i = 1; i < lens.length; i++) expect(lens[i]!).toBeGreaterThanOrEqual(lens[i - 1]!);
    expect(lens[6]!).toBeGreaterThan(lens[0]!);
    expect(herSuns(100 + 33, 100, [torch(100, 100)], 1)).toEqual([]);
    expect(herSuns(101, 100, [torch(100, 100)], 1)).toEqual([]);
  });
  it('the light she holds casts nothing, and nothing casts by day', () => {
    expect(herSuns(110, 100, [torch(100, 100, { held: true })], 1)).toEqual([]);
    expect(herSuns(110, 100, [torch(100, 100)], 0)).toEqual([]);
  });
  it('of the lights she holds only the torch casts her shadow, away from the hand, whatever the sprite anchor says', () => {
    // she faces down: her right hand is on the screen's left, so her shadow runs to the right; up: to the left; sideways the torch is on the camera's side, so it runs up and back
    for (const facing of ['down', 'up', 'left', 'right'] as const) {
      const held = { ...heldLight(true, facing, 100, 100, 4), kind: 'torch' as const, radius: 128, strength: 1 };
      // the point the caster's list gives is the sprite's own anchor, a few px off her sole: it must not turn the shadow
      const [sun] = herSuns(103, 97, [held], 1);
      expect(sun).toBeDefined();
      // away from the hand, within the half step a sixteenth of a turn rounds to
      const [ox, oy] = heldTorchOut(facing);
      const err = Math.abs((((Math.atan2(sun!.sy, sun!.sx) - Math.atan2(-oy, -ox)) * 180) / Math.PI + 540) % 360 - 180);
      expect(err).toBeLessThanOrEqual(11.25);
      expect(sun!.length).toBe(HELD_TORCH.shadow);
    }
    const lantern = { ...heldLight(false, 'down', 100, 100, 4), kind: 'lantern' as const, radius: 128, strength: 1 };
    expect(herSuns(100, 100, [lantern], 1)).toEqual([]);
  });
  it('every other standing thing casts from either light she holds, from the height of that flame', () => {
    for (const torchHeld of [true, false]) {
      const held = { ...heldLight(torchHeld, 'down', 100, 100, 4), kind: torchHeld ? ('torch' as const) : ('lantern' as const), radius: 128, strength: 1 };
      expect(held.hand.high).toBe(torchHeld ? heldTorchAt('down').high : CASTER_LIGHT.heldHigh);
      // 8 world px east of the flame's foot, and lower than the flame: thrown d / (high - height) heights
      const [sun] = herSuns(held.x + 8, held.y, [held], 1, 4);
      expect(sun).toBeDefined();
      expect(sun!.sx).toBeGreaterThan(0);
      expect(sun!.sy).toBeCloseTo(0);
      expect(sun!.length).toBeCloseTo(8 / (held.hand.high / 4 - 4), 1);
    }
  });
  it('the torch stands where its flame is drawn, one place a race and view, on the pool grid', () => {
    const { side, forward } = HELD_TORCH;
    const h = HELD_FLAME['human']!;
    expect(heldTorchOut('down')).toEqual([h.front.out, forward * SQUASH]);
    expect(heldTorchOut('left')).toEqual([h.left.out, side * SQUASH]);
    expect(heldTorchOut('right')).toEqual([0 - h.left.out, side * SQUASH]);
    expect(heldTorchOut('up')).toEqual([h.back.out, 0 - forward * SQUASH]);
    expect(heldTorchAt('down').high).toBeCloseTo(h.front.up + forward * SQUASH, 1);
    expect(heldTorchAt('down', 'elf').high).toBeGreaterThan(heldTorchAt('down').high);
    expect(heldLight(true, 'down', 100, 100, 4)).toMatchObject({ x: Math.round((100 + h.front.out / 4) * 4) / 4, y: 100 + (forward * SQUASH) / 4 });
    expect(heldLight(false, 'down', 100, 100, 4)).toMatchObject({ x: 100, y: 100 });
  });
  it('two lights cast two shadows, each fainter than it is alone, and no more than two', () => {
    const alone = herSuns(110, 100, [torch(100, 100)], 1)[0]!;
    const two = herSuns(110, 100, [torch(100, 100), torch(120, 100), torch(110, 90)], 1);
    expect(two.length).toBe(HER_SHADOW.lights);
    for (const s of two) expect(s.alpha).toBeLessThanOrEqual(alone.alpha);
  });
  it('composes shadows by union: the overlap is no darker than one, and a whole share is solid', () => {
    const alpha = new Uint8Array(4 * 6).fill(1);
    const mask: Mask = maskOfAlpha(alpha, 4, 6);
    const a = shadowOf(mask, { up: true, sx: 1, sy: 0.3, length: 1, alpha: 1 });
    const b = shadowOf(mask, { up: true, sx: -1, sy: 0.3, length: 1, alpha: 1 });
    const both = composeShadows([a, b], [1, 1]);
    const px = (s: typeof a) => s.spans.reduce((n, sp) => n + sp.w, 0);
    expect(px(both)).toBeGreaterThanOrEqual(Math.max(px(a), px(b)));
    expect(px(both)).toBeLessThanOrEqual(px(a) + px(b));
    const half = composeShadows([a], [0.5]);
    expect(px(half)).toBeLessThan(px(a));
    expect(px(half)).toBeGreaterThan(0);
  });

  it('three shadows laid as one keep every pixel of each, the topmost row of the last with them', () => {
    const post = maskOfAlpha(new Uint8Array(6 * 40).fill(1), 6, 40);
    // each later one reaches higher, so a box that slid down for the second and the third would lose their tops
    const each = [-0.1, -0.4, -0.8].map((sy, i) => shadowOf(post, { up: true, sx: i - 1, sy, length: 1, alpha: 1 }));
    const pixels = (s: (typeof each)[number]) => new Set(s.spans.flatMap((sp) => Array.from({ length: sp.w }, (_, k) => `${sp.x + k},${sp.y}`)));
    const all = new Set(each.flatMap((s) => [...pixels(s)]));
    expect([...pixels(composeShadows(each, [1, 1, 1]))].sort()).toEqual([...all].sort());
  });

  // round 5, R2: a light level with her gave a ruled line (every row of the body on one ground row); the footprint's depth keeps it a shadow at every angle
  // her silhouette as the game cuts it: a head 8 wide, a torso 12 wide, legs 9 wide, 51 art px tall
  const figure = (): Mask => {
    const w = 16;
    const a = new Uint8Array(w * 51);
    for (let y = 0; y < 51; y++) {
      const half = y < 11 ? 4 : y < 31 ? 6 : 4.5;
      for (let x = 0; x < w; x++) if (Math.abs(x + 0.5 - w / 2) <= half) a[y * w + x] = 1;
    }
    return maskOfAlpha(a, w, 51);
  };
  const px = (sh: ReturnType<typeof shadowOf>) => {
    const set = new Set<string>();
    for (const sp of sh.spans) for (let x = sp.x; x < sp.x + sp.w; x++) set.add(`${x},${sp.y}`);
    return set;
  };
  it('a light level with her casts a band of her footprint depth, not a ruled line', () => {
    const mask = figure();
    const [level] = herSuns(120, 100, [torch(100, 100)], 1);
    expect(level!.sy).toBe(0);
    const rows = (sh: ReturnType<typeof shadowOf>) => new Set(sh.spans.map((sp) => sp.y)).size;
    expect(rows(shadowOf(mask, { ...level!, thick: 0 }))).toBe(1);
    expect(rows(shadowOf(mask, level!))).toBe(HER_SHADOW.depth);
  });
  it('the shadow keeps its body as the light goes round her: area never under 60% of the largest, thin side at least two art px', () => {
    const mask = figure();
    const areas: number[] = [];
    for (let k = 0; k < 24; k++) {
      const a = (k * Math.PI) / 12;
      const [sun] = herSuns(100 + 20 * Math.cos(a), 100 + 20 * SQUASH * Math.sin(a), [torch(100, 100)], 1);
      const cells = [...px(shadowOf(mask, sun!))].map((c) => c.split(',').map(Number) as [number, number]);
      areas.push(cells.length);
      // the thin side: along the axis the shadow runs on, the fewest cells in any line of the middle half
      const alongX = Math.abs(sun!.sx) >= Math.abs(sun!.sy);
      const key = (c: [number, number]) => (alongX ? c[0] : c[1]);
      const lo = Math.min(...cells.map(key));
      const hi = Math.max(...cells.map(key));
      const count = new Map<number, number>();
      for (const c of cells) count.set(key(c), (count.get(key(c)) ?? 0) + 1);
      for (let v = Math.ceil(lo + 0.25 * (hi - lo)); v <= Math.floor(lo + 0.75 * (hi - lo)); v++) expect(count.get(v) ?? 0).toBeGreaterThanOrEqual(2);
    }
    expect(Math.min(...areas)).toBeGreaterThanOrEqual(0.6 * Math.max(...areas));
  });
  // the fade (manager ruling 08.12, amending 13.11 #16 bar H1): a share held along the whole band read as a hard checker box beside her feet
  describe('the shadow fades along its length', () => {
    const along = () => {
      const mask = figure();
      const [sun] = herSuns(120, 100, [torch(100, 100)], 1);
      const raw = shadowOf(mask, sun!);
      const faded = composeShadows([raw], [sun!.alpha], [sun!]);
      // the strength laid per column: each pixel at its run's share (Shadow.a; a run without one is whole), each pixel once
      const count = (sh: typeof raw) => {
        const m = new Map<number, number>();
        const seen = new Set<string>();
        sh.spans.forEach((sp, j) => {
          for (let x = sp.x; x < sp.x + sp.w; x++) {
            const k = `${x},${sp.y}`;
            if (seen.has(k)) continue;
            seen.add(k);
            m.set(x, (m.get(x) ?? 0) + (sh.a?.[j] ?? 1));
          }
        });
        return m;
      };
      const a = count(raw);
      const b = count(faded);
      const xs = [...a.keys()].sort((p, q) => p - q);
      const share = (from: number, to: number) => {
        let have = 0;
        let all = 0;
        for (const x of xs.slice(from, to)) {
          have += b.get(x) ?? 0;
          all += a.get(x) ?? 0;
        }
        return have / all;
      };
      return { xs, share, alpha: sun!.alpha };
    };
    it('keeps the share at her feet and thins it to a quarter and less toward the tip, a step down every quarter', () => {
      const { xs, share, alpha } = along();
      const n = xs.length;
      const q = [0, 1, 2, 3].map((i) => share(Math.floor((i * n) / 4), Math.floor(((i + 1) * n) / 4)));
      expect(q[0]!).toBeGreaterThan(0.75 * alpha);
      for (let i = 1; i < 4; i++) expect(q[i]!).toBeLessThan(q[i - 1]! - 0.05);
      expect(q[3]!).toBeLessThanOrEqual(0.3 * alpha);
    });
    it('has no squared end: the last few art px are thinner than the quarter before them', () => {
      const { xs, share } = along();
      const n = xs.length;
      expect(share(n - 3, n)).toBeLessThan(share(n - 8, n - 3));
      expect(share(n - 1, n)).toBeLessThanOrEqual(0.15);
    });
    it('lays no contact band of her own: the ground at her feet is the pool\'s contact, and a light level with her lays no sharp checker block (closes DECISIONS 2026-12-08\'s retry when)', () => {
      const mask = figure();
      for (const [x, y] of [[100 + 14, 100 + 14 * SQUASH], [120, 100]] as const) {
        const [sun] = herSuns(x, y, [torch(100, 100)], 1);
        expect(sun!.soft).toBe(true);
        const raw = shadowOf(mask, sun!);
        const whole = composeShadows([raw], [1], [sun!]);
        // no pixel is thrown from the contact band, and every row lies at least a band softer
        expect(raw.z!.every((z) => z > FALLOFF.bands[0].to + FALLOFF.bands[1].to)).toBe(true);
        expect(whole.z!.every((z) => bandOf(z) >= 2)).toBe(true);
        // the hard one laid her silhouette in band 0, sharp and whole
        const hard = shadowOf(mask, { ...sun!, soft: false });
        expect(hard.z!.some((z) => bandOf(z) === 0)).toBe(true);
      }
    });
    it('is laid in solid steps, never a dot grid: no hole inside a row, no pixel standing alone (the manager, 12.12; the lit pool\'s rule)', () => {
      const mask = figure();
      for (const [x, y] of [[120, 100], [100 + 14, 100 + 14 * SQUASH], [100, 100 + 16 * SQUASH]] as const) {
        const [sun] = herSuns(x, y, [torch(100, 100)], 1);
        const sh = composeShadows([shadowOf(mask, sun!)], [sun!.alpha], [sun!]);
        const at = new Map<string, number>();
        sh.spans.forEach((sp, j) => {
          for (let px = sp.x; px < sp.x + sp.w; px++) at.set(`${px},${sp.y}`, Math.max(at.get(`${px},${sp.y}`) ?? 0, sh.a![j]!));
        });
        const rows = new Map<number, number[]>();
        for (const k of at.keys()) {
          const [px, py] = k.split(',').map(Number);
          rows.set(py!, [...(rows.get(py!) ?? []), px!]);
        }
        for (const [py, xs] of rows) {
          xs.sort((a, b) => a - b);
          for (let i = 1; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!, `hole in row ${py}`).toBeLessThanOrEqual(1);
        }
        // a dot grid is pixels standing alone: a share no neighbour in the shadow shares (the Bayer of a half share was all of them)
        let alone = 0;
        for (const [k, v] of at) {
          const [px, py] = k.split(',').map(Number);
          const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => at.get(`${px! + dx!},${py! + dy!}`)).filter((n) => n !== undefined);
          if (near.length > 0 && near.every((n) => n !== v)) alone++;
        }
        expect(alone / at.size, `alone at ${x},${y}`).toBeLessThan(0.02);
        expect(sh.a!.every((a) => Math.abs(a * SHARE_STEPS - Math.round(a * SHARE_STEPS)) < 1e-9)).toBe(true);
      }
    });
    it('a share of one is still solid where the shadow starts', () => {
      const mask = figure();
      const [sun] = herSuns(120, 100, [torch(100, 100)], 1);
      const raw = shadowOf(mask, sun!);
      const whole = composeShadows([raw], [1], [sun!]);
      const first = Math.min(...[...px(whole)].map((c) => Number(c.split(',')[0])));
      const col = [...px(whole)].filter((c) => Number(c.split(',')[0]) === first).length;
      expect(col).toBe([...px(raw)].filter((c) => Number(c.split(',')[0]) === first).length);
    });
  });
  it('the day sun carries no footprint depth: its shadow is unchanged', () => {
    const mask: Mask = maskOfAlpha(new Uint8Array(10 * 51).fill(1), 10, 51);
    const sun = { up: true, sx: 0.8, sy: -0.2, length: 1, alpha: 0.3 };
    expect(shadowOf(mask, sun).spans).toEqual(shadowOf(mask, { ...sun, thick: 0 }).spans);
  });
});

describe('her torch shadow under free motion (fix/free-motion: her place at the device pixel)', () => {
  const unit = 0.25;
  const deviceAt = (art: number, zoom: number) => Math.round(art * unit * zoom) / zoom;
  /** how often the turn and share of her own torch shadow change over a walk of 64 start phases, her body at whole art px or at the device pixel */
  function flips(free: boolean, zoom: number, facing: 'up' | 'down' | 'right'): { changes: number; frames: number } {
    let changes = 0;
    let frames = 0;
    for (let phase = 0; phase < 64; phase++) {
      let last = '';
      for (let t = 0; t < 3000; t += 1000 / 60) {
        frames++;
        const along = 100 + phase / 8 + (t / 1000) * (64 / 0.364);
        const across = (facing === 'right' ? 40 : 100) + phase * 0.37 / 8 * 8;
        const [bx, by] = facing === 'right' ? [along, across] : [across, along];
        const px = free ? deviceAt(bx, zoom) : Math.round(bx) * unit;
        const py = free ? deviceAt(by, zoom) : Math.round(by) * unit;
        const l = heldLight(true, facing, px + 0.1, py + 1.3, 4, 'human');
        const suns = herSuns(px, py, [{ x: l.x, y: l.y, radius: 125, strength: 1, held: true, kind: 'torch', hand: l.hand, seed: 0 }] as never, 1);
        const key = suns.map((q) => `${sunKey(q)}:${q.alpha}`).join('+');
        if (key !== last) {
          changes++;
          last = key;
        }
      }
    }
    return { changes, frames };
  }

  it('turns no more often with her body at the device pixel than at the art pixel, walking up, down or sideways', () => {
    for (const zoom of [3, 12]) for (const facing of ['up', 'down', 'right'] as const) {
      const art = flips(false, zoom, facing);
      const free = flips(true, zoom, facing);
      // 64 = the first frame of each of the 64 walks; the walk itself holds one turn (it measured 6226 of 11584 frames facing up at zoom 3 before the sole was taken from the light's place)
      expect(free.changes, `${facing} zoom ${zoom}`).toBeLessThanOrEqual(art.changes + 64);
      expect(free.changes).toBeLessThan(free.frames / 20);
    }
  });

  it("her sole as the light was laid stands on the light's place less the flame's offset, whatever her sub-pixel place", () => {
    const [ox, oy] = heldTorchAt('up').out;
    for (const dx of [0, 0.05, 0.1, 0.2]) {
      const l = heldLight(true, 'up', 25 + dx, 26.3 + dx, 4, 'human');
      expect(l.hand.sole[0]).toBeCloseTo(l.x - ox / 4, 9);
      expect(l.hand.sole[1]).toBeCloseTo(l.y - oy / 4, 9);
    }
  });
});
  it('the race as the world holds it (core/elf) takes its own flame place, as the bare name does', () => {
    for (const race of ['elf', 'skeleton']) {
      for (const facing of ['down', 'up', 'left', 'right'] as const) expect(heldTorchAt(facing, `core/${race}`)).toEqual(heldTorchAt(facing, race));
    }
    expect(heldTorchAt('down', 'core/elf')).not.toEqual(heldTorchAt('down', 'human'));
  });

