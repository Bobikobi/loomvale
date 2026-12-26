/**
 * Trial, off by default (`?groundthings=a`; stills for the owner, 26.12): a start's own tool lies on the ground of a painted land as an object, with no star over it: the whole
 * picture (today its lowest 30% is cut off, as if half buried), a contact shade close under it, the cast shadow of the hour, and the grass round it pressed (painted-threads.ts
 * reads `pressed`). `lit`: the same, and the staff and the basket catch a torch that is near on their upper edge. Nothing is drawn anew: the pictures are the kit's own, turned
 * and laid at a real size beside the figure (object-sizes.ts: 28.6 art px a metre). Baked once a thing and kept.
 */
import * as Phaser from 'phaser';
import { app } from './app';
import { SHADOW, type Rest } from './cast';
import { ART_PX } from './walking';
import { T } from './config';
import { PAINTED_SCREEN_PX_PER_ART_PX } from './contact';
import { baseScale, kitImage } from './kitart';
import { FIND_LIES } from './mist';
import { NIGHT_LAYERS } from './light';
import { groundFit } from './painted-scale';

export type LainLook = 'a' | 'lit';

interface Pose {
  /** degrees clockwise */
  tilt: number;
  /** drawn as in a mirror, before the turn */
  mirror?: boolean;
  /** how it meets the ground (cast.ts Rest) */
  rest: Rest;
  /** art px a sheet px, where a find's size today (contact.ts GROUND_FIND) is not the one to lie at */
  factor?: number;
  /** another picture of the kit in its place */
  as?: string;
  /** a contact shade of its own, where the common one is hardly seen */
  shade?: typeof SHADE;
  /** it catches a near torch on its upper edge (`lit`); `wall`: and down its side toward the torch, as a thing that stands up does */
  edge?: true | 'wall';
}

/** the contact shade: its strongest alpha, its blur (art px) and how far south of the thing it lies (art px) */
const SHADE: { alpha: number; sigma: number; down: number } = { alpha: 0.6, sigma: 1.5, down: 1 };
const DEEP = { alpha: 0.85, sigma: 1.5, down: 2.5 };
const SOFT = { alpha: 0.42, sigma: 2.4, down: 2 };

/**
 * A walking staff of 1.5 m is 43 art px long (today 27). The axe keeps today's 28 (0.9 m is 26) and lies on its side, its haft 18 degrees off level, the blade toward the
 * viewer and the head to the east, out of the mist that lies over the west of its tile at the start.
 * The basket stands on its base, 18 wide as today, and wears the kit's woven basket: its own picture has a purple ring round it and reads as a barrel. The trowel (27 long, 0.3 m is
 * 9, at most 17) keeps the size it has in the hand.
 */
const POSES: Readonly<Record<string, Pose>> = {
  'items/walking-staff': { tilt: FIND_LIES.tilt, rest: 'lying', factor: 0.5, edge: true },
  'items/axe': { tilt: 72, mirror: true, rest: 'lying', shade: DEEP },
  'items/trowel': { tilt: FIND_LIES.tilt, rest: 'lying' },
  'items/basket': { tilt: 0, rest: 'standing', factor: 0.29, as: 'items/fine-basket', shade: SOFT, edge: 'wall' },
};

/** art px: how far round the thing the grass is pressed */
const PRESSED = 3;
/** The lit edge: its width in texels, its warm colour, its strongest alpha, and the tiles within which the torch is near (full, then gone). */
const EDGE = { wide: 2, wall: 3, ink: [226, 134, 36], alpha: 0.85, near: 1.3, gone: 2 } as const;

/** The look a page's query asks for; undefined (develop's picture) for any other word. */
export function lainOf(search: string): LainLook | undefined {
  const asked = new URLSearchParams(search).get('groundthings');
  return asked === 'a' || asked === 'lit' ? asked : undefined;
}

/** The contact shade's alpha, 0 to 1 a cell: the thing's own silhouette (one cell an art px) moved `down` and blurred, full where the thing covers most of what is round. */
export function shadeOf(solid: Uint8Array, size: number, look = SHADE): Float32Array {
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
          const [sx, sy] = [x + i, Math.round(y + j - look.down)];
          if (sx >= 0 && sy >= 0 && sx < size && sy < size && solid[sy * size + sx]) sum += w;
        }
      }
      out[y * size + x] = Math.min(1, (1.8 * sum) / all) * look.alpha;
    }
  }
  return out;
}

/** The lit edge's alpha, 0 to 1 a texel: the uppermost `wide` texels of each of its columns, so neither its lower side nor the inside of a fork, full at the end the torch is on (-1 left, 1 right) and nothing at the far end. `wall`: also the outermost texels of its rows on the torch's side, full at the top and nothing at the base. */
export function litEdge(solid: Uint8Array, size: number, side: -1 | 1, wall = false): Float32Array {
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
  if (!wall) return out;
  const [y0, y1] = [Math.floor(solid.indexOf(1) / size), Math.floor(solid.lastIndexOf(1) / size)];
  for (let y = y0; y <= y1; y++) {
    let x = side > 0 ? size - 1 : 0;
    while (x >= 0 && x < size && !solid[y * size + x]) x -= side;
    // only the side that faces the torch: past the middle a row's end is the top or the base, not the wall
    if ((x - (x0 + x1) / 2) * side <= 0) continue;
    const down = y1 > y0 ? 1 - (y - y0) / (y1 - y0) : 1;
    for (let i = 0; i < EDGE.wall; i++) {
      const k = y * size + x - side * i;
      if (solid[k]) out[k] = Math.max(out[k]!, down * (1 - i / (EDGE.wall + 1)));
    }
  }
  return out;
}

/** How much of the edge a torch `tiles` away lights: all of it near, none from `gone` on. */
export function edgeShare(tiles: number): number {
  return Math.max(0, Math.min(1, (EDGE.gone - tiles) / (EDGE.gone - EDGE.near)));
}

/** Lights a thing's upper edge on the side the torch is on; `torch` undefined (none held, or it is day) puts it out. */
export function catchTorch(find: Phaser.GameObjects.Image, torch: { x: number; y: number } | undefined): void {
  const edges = find.getData('edges') as Phaser.GameObjects.Image[] | undefined;
  if (!edges) return;
  const share = torch && find.visible ? edgeShare(Math.hypot(torch.x - find.x, torch.y - find.y) / T) * find.alpha * EDGE.alpha : 0;
  edges.forEach((e, i) => e.setAlpha(torch && torch.x > find.x === (i === 1) ? share : 0));
}

export interface Lain {
  find: Phaser.GameObjects.Image;
  shade: Phaser.GameObjects.Image;
}

/** The thing and its contact shade, or undefined where the look is not asked for, the thing has no pose here or its pixels cannot be read (then it lies as it does today). */
export function layLain(scene: Phaser.Scene, x: number, y: number, own: string, depth: number): Lain | undefined {
  const look = app.painted ? lainOf(window.location.search) : undefined;
  const pack = own.slice(0, own.indexOf(':') + 1);
  const pose = POSES[own.slice(pack.length)];
  const ref = pose?.as && scene.textures.exists(pack + pose.as) ? pack + pose.as : own;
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
    const room = PRESSED + 3 * Math.ceil((pose.shade ?? SHADE).sigma) + 2;
    // a whole, even number of art px, so its corner lies on the art grid
    const cells = 2 * Math.ceil((Math.hypot(fw, fh) * scale) / n / 2 + room);
    const size = cells * n;
    const [cos, sin] = [Math.cos((pose.tilt * Math.PI) / 180), Math.sin((pose.tilt * Math.PI) / 180)];
    const data = new Uint8ClampedArray(size * size * 4);
    const solid = new Uint8Array(size * size);
    for (let j = 0; j < size; j++) {
      for (let i = 0; i < size; i++) {
        const [dx, dy] = [(i + 0.5 - size / 2) / scale, (j + 0.5 - size / 2) / scale];
        const across = Math.floor(dx * cos + dy * sin + fw / 2);
        const u = pose.mirror ? fw - 1 - across : across;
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
    shadeOf(low, cells, pose.shade).forEach((a, k) => dark.set([(SHADOW.ink >> 16) & 255, (SHADOW.ink >> 8) & 255, SHADOW.ink & 255, Math.round(a * 255)], k * 4));
    if (!put(scene, key, data, size) || !put(scene, shadeKey, dark, cells)) return undefined;
    if (look === 'lit' && pose.edge) {
      for (const side of [-1, 1] as const) {
        const warm = new Uint8ClampedArray(size * size * 4);
        litEdge(solid, size, side, pose.edge === 'wall').forEach((a, k) => warm.set([...EDGE.ink, Math.round(a * 255)], k * 4));
        put(scene, `painted:lain-edge${side}-${ref}`, warm, size);
      }
    }
    // an entry of its own, as the land's other copies have (painted-bark.ts): its size, its shadow and the hour's light are read by its key
    sprites[key] = { ...sprites[ref]!, w: size, h: size, density };
  }
  const find = kitImage(scene, x, y, key).setDepth(depth + 0.1).setAlpha(0);
  find.setData('lain', pose.rest);
  find.setData('pressed', PRESSED);
  const shade = scene.add.image(x, y, shadeKey).setScale(T / ART_PX).setDepth(depth).setBlendMode(Phaser.BlendModes.MULTIPLY).setAlpha(0);
  // over the night's layers: a light the torch throws on it, not a paint the night darkens
  if (look === 'lit' && pose.edge) {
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
