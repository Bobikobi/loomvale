/**
 * The night pool on stub canvases, for the tests that run it whole over a walk (pool-outline-kept, pool-dry, pool-cover-at-lay). The test file mocks phaser itself: `vi.mock` is lifted only there.
 */
import { PaintedPool } from '../../src/painted-pool';

type Img = { data: Uint8ClampedArray; width: number; height: number };

/** A pool on stub canvases that tells what it stamped last: each stamp's place, and every texel that does something (neither clear nor the white that keeps all). */
export function rig(set?: (pool: PaintedPool) => void) {
  const shown = new Map<string, Img>();
  /** each canvas write since the last frame began: its texture's kind and its size */
  const writes: { key: string; w: number; h: number }[] = [];
  let stamps: string[] = [];
  const map: Record<string, unknown> = new Proxy({}, {
    get: (_t, k) => (k === 'stamp'
      ? (key: string, _f: unknown, x: number, y: number) => {
        const img = shown.get(key);
        let h = 2166136261;
        let n = 0;
        if (img) {
          const u32 = new Uint32Array(img.data.buffer);
          for (let i = 0; i < u32.length; i++) {
            const v = u32[i]!;
            if (v === 0 || v === 0xffffffff) continue;
            n++;
            for (const part of [i % img.width, Math.floor(i / img.width), v]) h = Math.imul(h ^ part, 16777619) >>> 0;
          }
        }
        stamps.push(`${x},${y}:${n}:${h}`);
        return map;
      }
      : () => map),
  });
  const textures = {
    exists: () => false,
    remove: () => undefined,
    createCanvas: (key: string) => ({
      setFilter: () => undefined,
      refresh: () => undefined,
      getContext: () => ({
        createImageData: (w: number, h: number): Img => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
        putImageData: (img: Img) => {
          writes.push({ key, w: img.width, h: img.height });
          shown.set(key, { ...img, data: img.data.slice() });
        },
        clearRect: () => undefined,
      }),
    }),
  };
  const scene = { renderer: { getMaxTextureSize: () => 16384 }, cameras: { main: { zoom: 8 } }, add: { renderTexture: () => map, image: () => map }, textures };
  const pool = new PaintedPool(scene as never, 1);
  const p = pool as unknown as { map: unknown; images: unknown[]; blends: unknown; drawn: string };
  p.map = map;
  p.images = [map];
  p.blends = { gain: 1, max: 2 };
  set?.(pool);
  return {
    pool,
    writes,
    frame(i: number, again = false): string[] {
      if (again) p.drawn = '';
      stamps = [];
      writes.length = 0;
      pool.update(...(sceneAt(i) as Parameters<PaintedPool['update']>));
      return stamps;
    },
  };
}

export const W = 40;
export const H = 60;
const alpha = new Uint8Array(W * H);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) alpha[y * W + x] = ((x - 20) / 18) ** 2 + ((y - 22) / 22) ** 2 < 1 || (Math.abs(x - 20) < 5 && y > 30) ? 255 : 0;
const normal = new Uint8ClampedArray(W * H * 4).map((_, i) => 100 + ((i * 7) % 90));
export const maps = { aw: W, ah: H, nw: W, nh: H, alpha, normal };
export const viewAt = (x: number, y: number) => ({ bx: x, by: y, bw: W / 4, bh: H / 4, cutX: 0, cutY: 0, cutW: W, cutH: H, flipX: false, footY: y + H / 4 });

/** Frame `i` of the walk: she passes in front of a tree and a stander with her lantern, and a walker crosses a second tree; a post's lamp stands by. */
export function sceneAt(i: number): unknown[] {
  const her = viewAt(60 + i, 62);
  const walker = viewAt(118 - i, 58);
  const cover = (key: string, v: ReturnType<typeof viewAt>) => ({ key: `${key}@${v.bx},${v.by}`, view: v, alpha, aw: W, ah: H });
  const over = (v: ReturnType<typeof viewAt>) => [cover('her', her), cover('walker', walker)].filter((c) => Math.abs(c.view.bx - v.bx) < W / 4);
  const still = (key: string, x: number, y: number, steady: boolean) => {
    const v = viewAt(x, y);
    const covers = over(v);
    return { key, maps, view: v, ...(steady ? { steady: true, rest: 'standing' } : {}), ...(covers.length ? { covers } : {}) };
  };
  return [
    { x: 0, y: 0, width: 240, height: 135 },
    [{ kind: 'lamp', x: 92, y: 84 }, { kind: 'lantern', x: 66 + i, y: 78, held: true, hand: { sole: [65 + i, 77], high: 20, ahead: 4 } }],
    { base: [0.1, 0.1, 0.2], night: 1, clock: i * 16, shadowBlur: 1.8, casters: [still('tree', 70, 55, true), still('stander', 84, 57, false), still('oak', 100, 52, true), { key: 'walker', maps, view: walker }, { key: 'her', maps, view: her, her: true }] },
  ];
}
