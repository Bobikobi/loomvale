/**
 * A start's own tool lies on the ground of a painted land as an object, with no star over it (the owner, 27.12): the whole picture, a contact shade close under it, the cast shadow
 * of the hour, and the grass round it pressed (painted-threads.ts reads `pressed`). The staff catches a torch that is near on its upper edge. Each is marked by a halo when she is
 * near (ground-halo.ts). Nothing is drawn anew: the pictures are the kit's own, turned and laid at a real size beside the figure (object-sizes.ts: 28.6 art px a metre). Baked
 * once a thing and kept.
 */
import * as Phaser from 'phaser';
import { app } from './app';
import { SHADOW } from './cast';
import { ART_PX } from './walking';
import { T } from './config';
import { PAINTED_SCREEN_PX_PER_ART_PX } from './contact';
import { baseScale, kitImage } from './kitart';
import { keepSilhouette } from './halo-pictures';
import { lainPicture, lainPose, PRESSED, SHADE } from './lain-pose';
import { NIGHT_LAYERS } from './light';
import { groundFit } from './painted-scale';

/** The lit edge: its width in texels, its warm colour, its strongest alpha, and the tiles within which the torch is near (full, then gone). */
const EDGE = { wide: 2, ink: [226, 134, 36], alpha: 0.85, near: 1.3, gone: 2 } as const;

/** The contact shade's alpha, 0 to 1 a cell: the thing's own silhouette (one cell an art px) moved `down` and blurred, full where the thing covers most of what is round. */
export function shadeOf(solid: Uint8Array, size: number, look = SHADE): Float32Array {
  const out = new Float32Array(solid.length);
  const r = Math.ceil(look.sigma * 3);
  const side = 2 * r + 1;
  // the blur's weights are the same round every cell: made once
  const weights = Float64Array.from({ length: side * side }, (_, k) => Math.exp(-(((k % side) - r) ** 2 + (Math.floor(k / side) - r) ** 2) / (2 * look.sigma ** 2)));
  const all = weights.reduce((sum, w) => sum + w, 0);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let sum = 0;
      for (let j = -r; j <= r; j++) {
        for (let i = -r; i <= r; i++) {
          const [sx, sy] = [x + i, Math.round(y + j - look.down)];
          if (sx >= 0 && sy >= 0 && sx < size && sy < size && solid[sy * size + sx]) sum += weights[(j + r) * side + i + r]!;
        }
      }
      out[y * size + x] = Math.min(1, (1.8 * sum) / all) * look.alpha;
    }
  }
  return out;
}

/** The lit edge's alpha, 0 to 1 a texel: the uppermost `wide` texels of each of its columns, so neither its lower side nor the inside of a fork, full at the end the torch is on (-1 left, 1 right) and nothing at the far end. */
export function litEdge(solid: Uint8Array, size: number, side: -1 | 1): Float32Array {
  const out = new Float32Array(solid.length);
  let [x0, x1] = [size, -1];
  solid.forEach((on, k) => {
    if (on) [x0, x1] = [Math.min(x0, k % size), Math.max(x1, k % size)];
  });
  for (let x = x0; x <= x1; x++) {
    let y = 0;
    while (y < size && !solid[y * size + x]) y++;
    const to = x1 > x0 ? (x - x0) / (x1 - x0) : 1;
    for (let j = y; j < Math.min(size, y + EDGE.wide) && solid[j * size + x]; j++) out[j * size + x] = side > 0 ? to : 1 - to;
  }
  return out;
}

/** How much of the edge a torch `tiles` away lights: all of it near, none from `gone` on. */
export function edgeShare(tiles: number): number {
  return Math.max(0, Math.min(1, (EDGE.gone - tiles) / (EDGE.gone - EDGE.near)));
}

/** Lights a thing's upper edge on the side the torch is on; `torch` undefined (none held, or it is day) puts it out. The edge is drawn over everything, so `open` (GroundHalos.open) holds it back. */
export function catchTorch(find: Phaser.GameObjects.Image, torch: { x: number; y: number } | undefined, open: number): void {
  const edges = find.getData('edges') as Phaser.GameObjects.Image[] | undefined;
  if (!edges) return;
  const share = torch && find.visible ? edgeShare(Math.hypot(torch.x - find.x, torch.y - find.y) / T) * find.alpha * open * EDGE.alpha : 0;
  edges.forEach((e, i) => e.setAlpha(torch && torch.x > find.x === (i === 1) ? share : 0));
}

export interface Lain {
  find: Phaser.GameObjects.Image;
  shade: Phaser.GameObjects.Image;
}

/** The thing and its contact shade, or undefined off a painted land, where the thing has no pose here or its pixels cannot be read (then it lies as it does today). */
export function layLain(scene: Phaser.Scene, x: number, y: number, ref: string, depth: number): Lain | undefined {
  const pose = lainPose(ref);
  const sprites = app.bundle?.sprites as Record<string, { w: number; h: number; density: number }> | undefined;
  if (!app.painted || !pose || !sprites?.[ref]) return undefined;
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
    const { data, solid, size, cells, density } = lainPicture(pose, src, fw, fh, baseScale(ref) * groundFit(ref));
    const n = PAINTED_SCREEN_PX_PER_ART_PX;
    const low = new Uint8Array(cells * cells);
    for (let k = 0; k < low.length; k++) {
      const [cx, cy] = [k % cells, Math.floor(k / cells)];
      let on = 0;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) on += solid[(cy * n + j) * size + cx * n + i]!;
      low[k] = on * 3 >= n * n ? 1 : 0;
    }
    const dark = new Uint8ClampedArray(cells * cells * 4);
    shadeOf(low, cells, pose.shade).forEach((a, k) => dark.set([(SHADOW.ink >> 16) & 255, (SHADOW.ink >> 8) & 255, SHADOW.ink & 255, Math.round(a * 255)], k * 4));
    if (!put(scene, key, data, size) || !put(scene, shadeKey, dark, cells)) return undefined;
    if (pose.edge) {
      for (const side of [-1, 1] as const) {
        const warm = new Uint8ClampedArray(size * size * 4);
        litEdge(solid, size, side).forEach((a, k) => warm.set([...EDGE.ink, Math.round(a * 255)], k * 4));
        put(scene, `painted:lain-edge${side}-${ref}`, warm, size);
      }
    }
    // an entry of its own, as the land's other copies have (painted-bark.ts): its size, its shadow and the hour's light are read by its key
    sprites[key] = { ...sprites[ref]!, w: size, h: size, density };
    // its halo is made from the silhouette in hand: a texel of the thing is one of the halo
    keepSilhouette(key, solid, size, size);
  }
  const find = kitImage(scene, x, y, key).setDepth(depth + 0.1).setAlpha(0);
  find.setData('lain', pose.rest);
  find.setData('pressed', PRESSED);
  const shade = scene.add.image(x, y, shadeKey).setScale(T / ART_PX).setDepth(depth).setBlendMode(Phaser.BlendModes.MULTIPLY).setAlpha(0);
  // over the night's layers: a light the torch throws on it, not a paint the night darkens
  if (pose.edge) {
    const edges = [-1, 1].map((side) => scene.add.image(x, y, `painted:lain-edge${side}-${ref}`).setScale(find.scaleX).setDepth(NIGHT_LAYERS.pool + 1).setAlpha(0));
    find.setData('edges', edges).once('destroy', () => edges.forEach((e) => e.destroy()));
  }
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
