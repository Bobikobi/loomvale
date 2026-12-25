/**
 * Trial, off by default (`?groundthings=a` or `b`; stills for the owner, 26.12): a start's own tool lies on the ground of a painted land as an object, with no star over it.
 * `a`: the whole picture (today its lowest 30% is cut off, as if half buried), a contact shade close under it, the cast shadow of the hour, and the grass round it pressed
 * (painted-threads.ts reads `pressed`). `b`: the same with the figures' dark line round it, one screen pixel wide (painted.ts `layEdge`). Nothing is drawn anew: the picture is
 * the kit's own, turned and laid at a real size beside the figure (object-sizes.ts: 28.6 art px a metre). Baked once a thing and kept.
 */
import * as Phaser from 'phaser';
import { app } from './app';
import { SHADOW, type Rest } from './cast';
import { ART_PX } from './walking';
import { T } from './config';
import { PAINTED_SCREEN_PX_PER_ART_PX } from './contact';
import { baseScale, kitImage } from './kitart';
import { FIND_LIES } from './mist';
import { groundFit } from './painted-scale';

export type LainLook = 'a' | 'b';

/**
 * How each tool lies: its turn in degrees, and how it meets the ground (cast.ts Rest). A basket stands on its base; the long tools lie along the ground. `factor`: art px a sheet px,
 * where a find's size today (contact.ts GROUND_FIND) is not the thing's own: a walking staff of 1.5 m is 43 art px long and is drawn 27. The axe (28 long, 0.9 m is 26) and the
 * basket (18 wide, 0.45 m is 13 and may be drawn up to twice that) are inside the band already. The trowel is over it (27 long, 0.3 m is 9, at most 17) and keeps the size it has in the hand.
 */
const POSES: Readonly<Record<string, { tilt: number; rest: Rest; factor?: number }>> = {
  'items/walking-staff': { tilt: FIND_LIES.tilt, rest: 'lying', factor: 0.5 },
  'items/axe': { tilt: FIND_LIES.tilt, rest: 'lying' },
  'items/trowel': { tilt: FIND_LIES.tilt, rest: 'lying' },
  'items/basket': { tilt: 0, rest: 'standing' },
};

/** art px: how far round the thing the grass is pressed */
const PRESSED = 3;
/** the contact shade: its strongest alpha, its blur (art px) and how far south of the thing it lies (art px) */
const SHADE = { alpha: 0.6, sigma: 1.5, down: 1 } as const;

/** The look a page's query asks for; undefined (develop's picture) for any other word. */
export function lainOf(search: string): LainLook | undefined {
  const asked = new URLSearchParams(search).get('groundthings');
  return asked === 'a' || asked === 'b' ? asked : undefined;
}

/** The contact shade's alpha, 0 to 1 a cell: the thing's own silhouette (one cell an art px) moved `down` and blurred, full where the thing covers most of what is round. */
export function shadeOf(solid: Uint8Array, size: number, look: { alpha: number; sigma: number; down: number } = SHADE): Float32Array {
  const out = new Float32Array(solid.length);
  const r = Math.ceil(look.sigma * 3);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let sum = 0;
      let all = 0;
      for (let j = -r; j <= r; j++) {
        for (let i = -r; i <= r; i++) {
          const w = Math.exp(-(i * i + j * j) / (2 * look.sigma ** 2));
          all += w;
          const [sx, sy] = [x + i, y + j - look.down];
          if (sx >= 0 && sy >= 0 && sx < size && sy < size && solid[sy * size + sx]) sum += w;
        }
      }
      out[y * size + x] = Math.min(1, (1.8 * sum) / all) * look.alpha;
    }
  }
  return out;
}

export interface Lain {
  find: Phaser.GameObjects.Image;
  shade: Phaser.GameObjects.Image;
}

/** The thing and its contact shade, or undefined where the look is not asked for, the thing has no pose here or its pixels cannot be read (then it lies as it does today). */
export function layLain(scene: Phaser.Scene, x: number, y: number, ref: string, depth: number): Lain | undefined {
  const look = app.painted ? lainOf(window.location.search) : undefined;
  const pose = POSES[ref.slice(ref.indexOf(':') + 1)];
  const sprites = app.bundle?.sprites as Record<string, { w: number; h: number; density: number }> | undefined;
  if (!look || !pose || !sprites?.[ref]) return undefined;
  const key = `lain:${ref}`;
  const shadeKey = `painted:lain-shade-${ref}`;
  if (!scene.textures.exists(key) || !scene.textures.exists(shadeKey)) {
    const frame = scene.textures.get(ref).get();
    const [fw, fh] = [frame.cutWidth, frame.cutHeight];
    const from = document.createElement('canvas');
    from.width = fw;
    from.height = fh;
    const read = from.getContext('2d', { willReadFrequently: true });
    if (!read) return undefined;
    read.drawImage(frame.source.image as CanvasImageSource, frame.cutX, frame.cutY, fw, fh, 0, 0, fw, fh);
    const src = read.getImageData(0, 0, fw, fh).data;
    // one texel of the baked picture is one screen pixel at the game's zoom, so it is as sharp as the kit's own drawn at this size
    const n = PAINTED_SCREEN_PX_PER_ART_PX;
    const density = (n * ART_PX) / T;
    const scale = pose.factor === undefined ? baseScale(ref) * groundFit(ref) * density : pose.factor * n;
    const room = PRESSED + 3 * Math.ceil(SHADE.sigma);
    // a whole, even number of art px, so its corner lies on the art grid
    const cells = 2 * Math.ceil((Math.hypot(fw, fh) * scale) / n / 2 + room);
    const size = cells * n;
    const [cos, sin] = [Math.cos((pose.tilt * Math.PI) / 180), Math.sin((pose.tilt * Math.PI) / 180)];
    const data = new Uint8ClampedArray(size * size * 4);
    const solid = new Uint8Array(size * size);
    for (let j = 0; j < size; j++) {
      for (let i = 0; i < size; i++) {
        const [dx, dy] = [(i + 0.5 - size / 2) / scale, (j + 0.5 - size / 2) / scale];
        const u = Math.floor(dx * cos + dy * sin + fw / 2);
        const v = Math.floor(-dx * sin + dy * cos + fh / 2);
        if (u < 0 || v < 0 || u >= fw || v >= fh) continue;
        const at = (v * fw + u) * 4;
        if (src[at + 3]! < 128) continue;
        const to = j * size + i;
        solid[to] = 1;
        for (let c = 0; c < 4; c++) data[to * 4 + c] = src[at + c]!;
      }
    }
    const low = new Uint8Array(cells * cells);
    for (let k = 0; k < low.length; k++) {
      const [cx, cy] = [k % cells, Math.floor(k / cells)];
      let on = 0;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) on += solid[(cy * n + j) * size + cx * n + i]!;
      low[k] = on * 3 >= n * n ? 1 : 0;
    }
    const dark = new Uint8ClampedArray(cells * cells * 4);
    shadeOf(low, cells).forEach((a, k) => dark.set([(SHADOW.ink >> 16) & 255, (SHADOW.ink >> 8) & 255, SHADOW.ink & 255, Math.round(a * 255)], k * 4));
    if (!put(scene, key, data, size) || !put(scene, shadeKey, dark, cells)) return undefined;
    // an entry of its own, as the land's other copies have (painted-bark.ts): its size, its shadow and the hour's light are read by its key
    sprites[key] = { ...sprites[ref]!, w: size, h: size, density };
  }
  const find = kitImage(scene, x, y, key).setDepth(depth + 0.1).setAlpha(0);
  find.setData('lain', pose.rest);
  find.setData('pressed', PRESSED);
  const shade = scene.add.image(x, y, shadeKey).setScale(T / ART_PX).setDepth(depth).setBlendMode(Phaser.BlendModes.MULTIPLY).setAlpha(0);
  if (look === 'b') app.painted?.lined.push(find);
  return { find, shade };
}

function put(scene: Phaser.Scene, key: string, data: Uint8ClampedArray, size: number): boolean {
  if (scene.textures.exists(key)) return true;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return false;
  ctx.putImageData(new ImageData(data as unknown as Uint8ClampedArray<ArrayBuffer>, size, size), 0, 0);
  scene.textures.addCanvas(key, c)?.setFilter(Phaser.Textures.FilterMode.NEAREST);
  return true;
}
