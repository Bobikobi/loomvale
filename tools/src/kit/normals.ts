/**
 * A sprite's normal map, made from its own silhouette and, softly, its own lightness (the depth track, public #1204; the trial's pick C of 07.12).
 *
 * The height of an opaque pixel is a dome over the silhouette: its distance from the nearest transparent pixel (exact Euclidean, Felzenszwalb and
 * Huttenlocher), eased as a quarter circle so the rim falls steeply and the middle rounds, the dome reaching the frame's deepest pixel. To it a
 * broad lightness term is added: the lightness blurred past the painted detail (abs, ribs, hatching, an ink line inside the body) less its wider
 * mean, so a large painted shadow sinks a little and the detail itself makes no bump. The height is then smoothed over the opaque pixels and
 * Sobel gives the slope. The normal is (-dh/dx, dh/dy, 1) with the slope times `strength`, normalised, written as RGB = (right, up, toward the
 * viewer) x 0.5 + 0.5, the form Phaser 4's light reads (rgb x 2 - 1, y up). A transparent pixel is the flat normal (128, 128, 255) at alpha 0.
 *
 * Each frame of a sheet is measured on its own, so a frame's dome does not lean on its neighbour, and the map is stored at half the sheet's size (one
 * normal per art pixel), RGB only. The map is data, never a picture on screen,
 * and nobody paints it: `pnpm kit:normals` and the importer write it, and `pnpm check` refuses a covered sprite whose map is missing or older
 * than the sprite (normals.lock.json beside this file holds each sprite's hash at the time its map was made).
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { ROOT_KINDS, ROOT_KIT, rootKindProblem } from './root-kinds';

/** The generator's settings and their version: a change to either makes every map stale until `pnpm kit:normals` runs again. */
export const NORMALS = { version: 3, lumK: 0.5, lumSigma: 4, smooth: 2, strength: 0.8 } as const;
export interface Relief {
  lumK: number;
  lumSigma: number;
  smooth: number;
  strength: number;
  /** no dome over the outline: the height is the lightness's fine part alone */
  flat?: true;
}
/**
 * A crown in the painting's manner. The painting's own trees carry a map of their leaves alone: over any band of rows it faces the viewer (docs in decisions/2026-12-23-crown-maps-without-a-dome.md).
 * The noon sun stands on the viewer's side, so a dome's top turns away from it and a crown loses about 20 L* there, where the painted oak beside it loses none.
 */
export const LEAF_RELIEF: Relief = { lumK: 1, lumSigma: 1, smooth: 0, strength: 2, flat: true };
/** What such a map's row in the lock ends with: raise the number with any change to LEAF_RELIEF or to who takes it, and every such map is stale until `pnpm kit:normals` runs again. */
export const LEAF_MARK = '+leaf2';
/**
 * The generator's settings for a picture: a crown of leaves (`isCrown`, read from the picture itself) and a stone (`STONES`, by its name) carry no dome, every other piece does. The trees of `DOMED_CROWNS` keep the dome for now.
 * `key` is `<kit>:<sprite name>`, or `<sheet key>#<kind>` for a piece of a painted land's sheet.
 */
export function reliefOf(key: string, pic: PNG): Relief {
  // a stone first: one that lies on a waiting sheet of trees is no crown of it
  if (STONES.test(key) || NEW_TREE.test(key)) return LEAF_RELIEF;
  if ((DOMED_CROWNS.has(key.replace(/#.*$/, '')) && !LOW_PINE.test(key)) || waitsWithItsTree(key, pic)) return NORMALS;
  return isCrown(key, pic) ? LEAF_RELIEF : NORMALS;
}

const firstFile = (name: string): string => fileURLToPath(new URL(`../../../content/kit/core/${name}.png`, import.meta.url));
/** The pictures of the trees that root kinds belong to, each read once. */
const firsts = new Map<string, PNG>();
/**
 * A root kind (root-kinds.ts) is its tree on other roots, so it is lit as its tree is: it keeps the dome while its tree waits on `DOMED_CROWNS` and loses it on the same day. Only a picture whose
 * crown and trunk are the tree's pixel for pixel has that right; any other takes the rule of a new drawing.
 */
export function waitsWithItsTree(key: string, pic: PNG, waiting: ReadonlySet<string> = DOMED_CROWNS): boolean {
  const name = key.startsWith(ROOT_KIT) ? key.slice(ROOT_KIT.length) : '';
  const rule = ROOT_KINDS[name];
  if (!rule || !waiting.has(ROOT_KIT + rule.first)) return false;
  let first = firsts.get(rule.first);
  if (!first) firsts.set(rule.first, first = PNG.sync.read(readFileSync(firstFile(rule.first))));
  return rootKindProblem(name, first, pic) === undefined;
}

/** How a root kind's own roots are lit: by the bark's lines alone, with no dome. The new roots lie broad to the front, and domed they shone at noon as if wet. */
export const ROOT_RELIEF: Relief = { ...LEAF_RELIEF, strength: 1 };
/** The rows of the map in which the tree's light passes into the roots' own. */
const ROOT_FADE = 5;
/** What such a map's row in the lock ends with: raise it with any change to ROOT_RELIEF or ROOT_FADE. */
export const ROOT_MARK = '+root1';

/** The map of a root kind that waits with its tree: the tree's own over the roots, the roots' relief below; undefined for any other picture. */
export function rootKindSheet(key: string, pic: PNG): PNG | undefined {
  if (!waitsWithItsTree(key, pic)) return undefined;
  const rule = ROOT_KINDS[key.slice(ROOT_KIT.length)]!;
  const tree = normalSheet(firsts.get(rule.first)!);
  const out = normalSheet(pic, undefined, undefined, undefined, ROOT_RELIEF);
  const top = (pic.height - rule.roots) * (out.height / pic.height);
  for (let i = 0; i < out.data.length; i += 4) {
    const t = Math.min(1, Math.max(0, (Math.floor(i / 4 / out.width) + 0.5 - top) / ROOT_FADE));
    const v = [0, 1, 2].map((c) => (tree.data[i + c]! / 127.5 - 1) * (1 - t) + (out.data[i + c]! / 127.5 - 1) * t);
    const l = Math.hypot(...v) || 1;
    v.forEach((n, c) => { out.data[i + c] = t === 0 ? tree.data[i + c]! : Math.round((n / l) * 127.5 + 127.5); });
  }
  return out;
}

const INF = 1e20;

/** The file of a sprite's normal map: `chars/human_down.png` -> `chars/human_down_n.png`. */
export function normalFileOf(spriteFile: string): string {
  return spriteFile.replace(/\.png$/, '_n.png');
}

/** True for a normal map's own file (it is data beside a sprite, never a sprite). */
export function isNormalFile(file: string): boolean {
  return file.endsWith('_n.png');
}

/**
 * The pieces of `props/` that lie flat on the ground or are no object at all, and so carry no normal map: a leaf canopy seen from above, a rug, a mat, a crossing's
 * marker, the fog, the map's hazard markers. Every other prop stands (a tree, a rock, a bush, a plant, a house, a wall, a fence, a lamp, a sign, the camp fire's ring).
 */
export const FLAT_PROPS = /^props\/(canopy_\d+|crossing_mark|door_mat|runner|fog|hazard_\w+)$/;

/** The old bridge's pieces (tools/src/art/bridge.ts): the one kind of ground tile the maps cover. */
export const BRIDGE_PIECES = /^tiles\/bridge(_broken)?(_north|_south)?$/;

/**
 * The sprites that carry a normal map (DECISIONS 2026-12-07, the depth track, public #1204): the figure and the three races, the animals (`creatures/`), and every kit
 * sprite that stands: every prop of any kit but the flat ones (FLAT_PROPS). A new standing sprite is covered by where it lies, so `pnpm check` refuses it until
 * `pnpm kit:normals` (or `art:pick`, which calls it) has written its map: no list to add it to by hand. The old bridge's pieces are covered too (BRIDGE_PIECES), their
 * deck open where it runs on into the next tile (`openEdgesOf`).
 */
export function normalsCover(kitId: string, name: string): boolean {
  if (/^props\//.test(name)) return !FLAT_PROPS.test(name);
  if (kitId !== 'core/base-kit') return false;
  // the old bridge, whole and broken, and its two-row halves: a deck with rails and posts that stands over the water (its halves are `_north` and `_south`, so `_n` is its map, #1260)
  if (BRIDGE_PIECES.test(name)) return true;
  // the town's people (the elder, the trader, and their blink sheets) and the sheets Maru and Pell play on their own (townsfolk.ts): lit as a body by the night's pool like the figure (#1204, night-face-backlit)
  return /^(chars\/(human|elf|skeleton)_|chars\/(elder|trader)(_blink)?$|chars\/(maru|pell)_|creatures\/)/.test(name);
}

/**
 * Whether a covered sprite's map file would be another sprite's picture (`tiles/bridge` and `tiles/bridge_n`): the map is then never written and the check refuses the
 * pair, so a map never replaces a drawn picture. `files` are every sprite file of the kit.
 */
export function mapClash(spriteFile: string, files: ReadonlySet<string>): string | undefined {
  const nf = normalFileOf(spriteFile);
  return files.has(nf) ? `its normal map would be written over the sprite ${nf}: rename that sprite (a sprite's name may not end in _n beside one of the same name without it)` : undefined;
}

/** A picture whose opaque pixels are green on this share or more is a crown of leaves (a berry bush in full fruit reads 0.42). */
export const CROWN_GREEN = 0.4;
/** The stones that lie or stand on the ground: the painting's own rocks carry no dome either (103 of them: 0 at the median). */
export const STONES = /[:#]props\/(rock|stone|boulder|standing_stone|rubble)(_|$)/;
/** How far up the top quarter of a crown's map may face on the mean (the green channel, -1 to 1): the figs' old domes read 0.43 to 0.49, the painting's own oak 0.0. */
export const CROWN_LEAN = 0.25;
/**
 * The trees whose light is not settled yet: they keep the domed map they had, and the check lets it be (decisions/2026-12-23-no-dome-on-stones-and-crowns.md). A kit sprite by `<kit>:<name>`, a
 * painted land's sheet by its key. The list only gets shorter (tools/test/kit-normals.test.ts).
 */
export const DOMED_CROWNS: ReadonlySet<string> = new Set(['core/base-kit:props/tree_oak', 'core/base-kit:props/young_tree', 'painted:valley-v1.woods']);
/** The low pines on a waiting sheet of trees: drawn after the list was made, they never had a dome (its noon light left their tops dark). */
const LOW_PINE = /#props\/low_pine$/;
/** The woods' trees drawn for the game (2027-01-02): lit by their own leaves from the first day, the pale and the bare crowns too, which `isCrown` does not know. */
const NEW_TREE = /#props\/new_tree$/;

/** Green pictures that are no crown of leaves: a green counter, a mossy ruin (it stands among round ones), a pot with a herb. */
const GREEN_NO_CROWN = /:props\/(counter|ruin|potted)_/;

/** Whether a picture is a crown of leaves: a prop, or a piece of a painted land's sheet, green on `CROWN_GREEN` of its opaque pixels. */
export function isCrown(key: string, pic: PNG): boolean {
  if (!/:props\/|^painted:/.test(key) || GREEN_NO_CROWN.test(key)) return false;
  let green = 0;
  let opaque = 0;
  for (let i = 0; i < pic.data.length; i += 4) {
    if (pic.data[i + 3]! < 128) continue;
    opaque++;
    if (pic.data[i + 1]! > pic.data[i]! && pic.data[i + 1]! > pic.data[i + 2]!) green++;
  }
  return opaque > 0 && green >= CROWN_GREEN * opaque;
}

/** How far up a map faces on the mean over the top quarter of its picture's opaque rows. `map` may be half the picture's size. */
export function crownLean(pic: PNG, map: PNG): number {
  const rows: { opaque: number; up: number }[] = [];
  const kx = map.width / pic.width;
  const ky = map.height / pic.height;
  for (let y = 0; y < pic.height; y++) {
    const row = { opaque: 0, up: 0 };
    for (let x = 0; x < pic.width; x++) {
      if (pic.data[(y * pic.width + x) * 4 + 3]! < 128) continue;
      row.opaque++;
      row.up += map.data[(Math.min(map.height - 1, Math.floor(y * ky)) * map.width + Math.min(map.width - 1, Math.floor(x * kx))) * 4 + 1]! / 127.5 - 1;
    }
    if (row.opaque > 0) rows.push(row);
  }
  const top = rows.slice(0, Math.max(1, Math.round(rows.length / 4)));
  return rows.length === 0 ? 0 : top.reduce((n, r) => n + r.up, 0) / top.reduce((n, r) => n + r.opaque, 0);
}

/** One piece of a sheet as a picture of its own. */
export function pieceOf(sheet: PNG, r: { sx: number; sy: number; w: number; h: number }): PNG {
  const out = new PNG({ width: r.w, height: r.h });
  PNG.bitblt(sheet, out, r.sx, r.sy, r.w, r.h, 0, 0);
  return out;
}

/** What is wrong with a crown's map: a dome over the outline, which the noon sun leaves dark on top. Undefined for a map without one, for a picture that is neither a crown nor a stone, and for a tree that waits. */
export function domeProblem(key: string, pic: PNG, map: PNG): string | undefined {
  if (!reliefOf(key, pic).flat) return undefined;
  const lean = crownLean(pic, map);
  if (lean <= CROWN_LEAN) return undefined;
  return `is a crown of leaves or a stone whose normal map is a dome over its outline: the top quarter faces up by ${lean.toFixed(2)} (at most ${CROWN_LEAN}; the painting's own oaks and rocks read 0), so the noon sun leaves it dark on top: run "pnpm kit:normals --force"`;
}

/** The first 16 hex of the sha256 of a file's bytes. */
export function fileHash(abs: string): string {
  return createHash('sha256').update(readFileSync(abs)).digest('hex').slice(0, 16);
}

/** One row of the exact 1D squared distance transform (Felzenszwalb and Huttenlocher), in place over `f` read at `off + i * step`. */
function dt1(f: Float64Array, off: number, step: number, n: number, d: Float64Array, v: Int32Array, z: Float64Array): void {
  let k = 0;
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;
  const g = (q: number) => f[off + q * step]!;
  for (let q = 1; q < n; q++) {
    let s = (g(q) + q * q - (g(v[k]!) + v[k]! * v[k]!)) / (2 * q - 2 * v[k]!);
    while (s <= z[k]!) {
      k--;
      s = (g(q) + q * q - (g(v[k]!) + v[k]! * v[k]!)) / (2 * q - 2 * v[k]!);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1]! < q) k++;
    d[q] = (q - v[k]!) * (q - v[k]!) + g(v[k]!);
  }
  for (let q = 0; q < n; q++) f[off + q * step] = d[q]!;
}

/**
 * The sides of a frame where its body runs on into the next tile (a bridge's deck): there the frame's border is no edge of the body, so the map has no rim along it and
 * the tiles laid side by side meet without a seam.
 */
export interface OpenEdges {
  left?: boolean;
  right?: boolean;
  top?: boolean;
  bottom?: boolean;
  /** the picture that lies above or below an open side, when it is another piece (a bridge's north half over its south half); else the frame's own rows mirrored stand in */
  above?: PNG;
  below?: PNG;
}

/** The open sides of a covered sprite by its name: the old bridge's deck runs on left and right, and from its north half down into its south half. */
export function openEdgesOf(name: string): OpenEdges | undefined {
  if (!BRIDGE_PIECES.test(name)) return undefined;
  return { left: true, right: true, bottom: name.endsWith('_north'), top: name.endsWith('_south') };
}

/** The piece that lies beyond an open side up or down: a north half's south half below it, a south half's north half above it. */
export function partnerOf(name: string): { name: string; side: 'above' | 'below' } | undefined {
  if (!BRIDGE_PIECES.test(name)) return undefined;
  if (name.endsWith('_north')) return { name: name.replace(/_north$/, '_south'), side: 'below' };
  if (name.endsWith('_south')) return { name: name.replace(/_south$/, '_north'), side: 'above' };
  return undefined;
}

/** The Euclidean distance (px) of each opaque pixel to the nearest transparent one; the frame's border counts as transparent, except on an open side beside an opaque pixel. */
export function edgeDistance(mask: Uint8Array, w: number, h: number, open: OpenEdges = {}): Float64Array {
  const W = w + 2;
  const H = h + 2;
  const f = new Float64Array(W * H);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x]) f[(y + 1) * W + x + 1] = INF;
  for (let y = 0; y < h; y++) {
    if (open.left && mask[y * w]) f[(y + 1) * W] = INF;
    if (open.right && mask[y * w + w - 1]) f[(y + 1) * W + W - 1] = INF;
  }
  for (let x = 0; x < w; x++) {
    if (open.top && mask[x]) f[x + 1] = INF;
    if (open.bottom && mask[(h - 1) * w + x]) f[(H - 1) * W + x + 1] = INF;
  }
  // where two open sides meet, the corner beyond an opaque corner pixel runs on too
  if (open.top && open.left && mask[0]) f[0] = INF;
  if (open.top && open.right && mask[w - 1]) f[W - 1] = INF;
  if (open.bottom && open.left && mask[(h - 1) * w]) f[(H - 1) * W] = INF;
  if (open.bottom && open.right && mask[h * w - 1]) f[H * W - 1] = INF;
  const n = Math.max(W, H);
  const d = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  for (let x = 0; x < W; x++) dt1(f, x, W, H, d, v, z);
  for (let y = 0; y < H; y++) dt1(f, y * W, 1, W, d, v, z);
  const out = new Float64Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = Math.sqrt(f[(y + 1) * W + x + 1]!);
  return out;
}

/** A box blur of radius r, the frame's edge repeated past its border. */
function boxBlur(a: Float64Array, w: number, h: number, r: number): Float64Array {
  if (r <= 0) return a.slice();
  const tmp = new Float64Array(w * h);
  const out = new Float64Array(w * h);
  const n = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let i = -r; i <= r; i++) s += a[y * w + Math.min(w - 1, Math.max(0, i))]!;
    for (let x = 0; x < w; x++) {
      tmp[y * w + x] = s / n;
      s += a[y * w + Math.min(w - 1, x + r + 1)]! - a[y * w + Math.max(0, x - r)]!;
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let i = -r; i <= r; i++) s += tmp[Math.min(h - 1, Math.max(0, i)) * w + x]!;
    for (let y = 0; y < h; y++) {
      out[y * w + x] = s / n;
      s += tmp[Math.min(h - 1, y + r + 1) * w + x]! - tmp[Math.max(0, y - r) * w + x]!;
    }
  }
  return out;
}

/** About a gaussian of sigma s: three box passes of the radius that gives that spread. */
function gaussBlur(a: Float64Array, w: number, h: number, s: number): Float64Array {
  const r = Math.max(0, Math.round((Math.sqrt((12 * s * s) / 3 + 1) - 1) / 2));
  let o = a;
  for (let i = 0; i < 3; i++) o = boxBlur(o, w, h, r);
  return o;
}

/** A blur of `v` over the opaque pixels only, so the edge does not read the transparent black. */
function maskedBlur(v: Float64Array, mask: Uint8Array, w: number, h: number, s: number): Float64Array {
  const m = new Float64Array(w * h);
  const vm = new Float64Array(w * h);
  for (let i = 0; i < w * h; i++) {
    m[i] = mask[i] ? 1 : 0;
    vm[i] = mask[i] ? v[i]! : 0;
  }
  const bw = gaussBlur(m, w, h, s);
  const bv = gaussBlur(vm, w, h, s);
  const out = new Float64Array(w * h);
  for (let i = 0; i < w * h; i++) out[i] = bw[i]! > 1e-6 ? bv[i]! / bw[i]! : 0;
  return out;
}

/** The normal map of one frame: `rgba` is w x h x 4 bytes; the result is the same size. */
export function normalFrame(rgba: Uint8Array | Buffer, w: number, h: number, o: Relief = NORMALS, open?: OpenEdges): Uint8Array {
  const N = w * h;
  const out = new Uint8Array(N * 4);
  const mask = new Uint8Array(N);
  let any = false;
  for (let i = 0; i < N; i++) {
    out[i * 4] = 128;
    out[i * 4 + 1] = 128;
    out[i * 4 + 2] = 255;
    if (rgba[i * 4 + 3]! > 127) {
      mask[i] = 1;
      any = true;
    }
  }
  if (!any) return out;
  const d = edgeDistance(mask, w, h, open);
  let deep = 0;
  for (let i = 0; i < N; i++) if (d[i]! > deep) deep = d[i]!;
  const R = Math.max(3, deep);
  const lum = new Float64Array(N);
  for (let i = 0; i < N; i++) lum[i] = mask[i] ? (0.2126 * rgba[i * 4]! + 0.7152 * rgba[i * 4 + 1]! + 0.0722 * rgba[i * 4 + 2]!) / 255 : 0;
  const near = o.lumK > 0 ? maskedBlur(lum, mask, w, h, o.lumSigma) : undefined;
  const wide = o.lumK > 0 ? maskedBlur(lum, mask, w, h, o.lumSigma * (o.flat ? 2 : 4)) : undefined;
  let hgt = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    if (!mask[i]) continue;
    const t = Math.min(1, d[i]! / R);
    let v = o.flat ? 0 : R * Math.sqrt(1 - (1 - t) * (1 - t));
    if (near && wide) v += o.lumK * Math.min(R, 8) * (near[i]! - wide[i]!);
    hgt[i] = v;
  }
  if (o.smooth > 0) {
    const sm = maskedBlur(hgt, mask, w, h, o.smooth);
    for (let i = 0; i < N; i++) hgt[i] = mask[i] ? sm[i]! : 0;
  }
  // the height past the outline: nothing for a dome, whose rim falls there; the pixel's own for a crown without one, which has no rim
  let own = 0;
  const at = (x: number, y: number) => {
    const q = Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x));
    return o.flat && !mask[q] ? own : hgt[q]!;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!mask[i]) continue;
      own = hgt[i]!;
      const gx = (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - (at(x - 1, y - 1) + 2 * at(x - 1, y) + at(x - 1, y + 1))) / 8;
      const gy = (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - (at(x - 1, y - 1) + 2 * at(x, y - 1) + at(x + 1, y - 1))) / 8;
      // image y runs down, the normal's y up: a height rising downward faces up
      let nx = -gx * o.strength;
      let ny = gy * o.strength;
      let nz = 1;
      const l = Math.hypot(nx, ny, nz);
      nx /= l;
      ny /= l;
      nz /= l;
      out[i * 4] = Math.max(0, Math.min(255, Math.round((nx * 0.5 + 0.5) * 255)));
      out[i * 4 + 1] = Math.max(0, Math.min(255, Math.round((ny * 0.5 + 0.5) * 255)));
      out[i * 4 + 2] = Math.max(0, Math.min(255, Math.round((nz * 0.5 + 0.5) * 255)));
      out[i * 4 + 3] = 255;
    }
  }
  hgt = new Float64Array(0);
  return out;
}

/**
 * The normals of a frame with open sides (OpenEdges): worked out on the frame padded with what lies beyond each open side, then cut back out, so the blurs and the
 * slopes read across the border as they would across the next tile. Left and right the tile itself lies beyond (a bridge's row of the same piece); up and down the
 * piece given there (OpenEdges.above, .below: a bridge's other half), or the frame's own rows mirrored.
 */
function openFrame(rgba: Uint8Array, w: number, h: number, open: OpenEdges): Uint8Array {
  const pl = open.left ? w : 0;
  const pr = open.right ? w : 0;
  // a piece given beyond is laid whole, its far side a real edge; else the frame's own rows, mirrored past the widest blur, and the far side open
  const pt = open.top ? (open.above && open.above.width === w ? open.above.height : Math.min(h, OPEN_PAD)) : 0;
  const pb = open.bottom ? (open.below && open.below.width === w ? open.below.height : Math.min(h, OPEN_PAD)) : 0;
  const W = w + pl + pr;
  const H = h + pt + pb;
  const big = new Uint8Array(W * H * 4);
  const mirror = (v: number, n: number) => (v < 0 ? -v - 1 : v >= n ? 2 * n - v - 1 : v);
  // the rows beyond: the piece that lies there when it is given at this width, else the frame's own mirrored
  const above = open.above && open.above.width === w && open.above.height >= pt ? open.above : undefined;
  const below = open.below && open.below.width === w && open.below.height >= pb ? open.below : undefined;
  for (let y = 0; y < H; y++) {
    const ry = y - pt;
    const from: Uint8Array | Buffer = ry < 0 && above ? above.data : ry >= h && below ? below.data : rgba;
    const sy = ry < 0 && above ? above.height + ry : ry >= h && below ? ry - h : mirror(ry, h);
    for (let x = 0; x < W; x++) {
      const sx = (((x - pl) % w) + w) % w;
      big.set(from.subarray((sy * w + sx) * 4, (sy * w + sx) * 4 + 4), (y * W + x) * 4);
    }
  }
  const n = normalFrame(big, W, H, NORMALS, { left: open.left, right: open.right, top: open.top && !above, bottom: open.bottom && !below });
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) out.set(n.subarray(((y + pt) * W + pl) * 4, ((y + pt) * W + pl + w) * 4), y * w * 4);
  return out;
}

/** How far up or down an open frame is padded with its own rows mirrored: past the generator's widest blur. */
const OPEN_PAD = 24;

/** The map's size for a sprite of w x h: half each side, rounded up (one normal per art pixel; a sheet pixel is about half an art pixel at density 4). */
export function normalSizeOf(w: number, h: number): { width: number; height: number } {
  return { width: Math.ceil(w / 2), height: Math.ceil(h / 2) };
}

/**
 * The normal map of a sheet cut into frames of fw x fh (the whole picture when it is one frame), at half the sheet's size: each map pixel is
 * the mean of the normals of the opaque sheet pixels under it, renormalised (the flat normal where none is opaque). RGB only: the sprite's own
 * alpha says where the body is.
 */
export function normalSheet(src: PNG, fw = src.width, fh = src.height, open?: OpenEdges, relief: Relief = NORMALS): PNG {
  const full = new Uint8Array(src.width * src.height * 4);
  const frame = new Uint8Array(fw * fh * 4);
  for (let y0 = 0; y0 < src.height; y0 += fh) {
    for (let x0 = 0; x0 < src.width; x0 += fw) {
      const w = Math.min(fw, src.width - x0);
      const h = Math.min(fh, src.height - y0);
      for (let y = 0; y < h; y++) frame.set(src.data.subarray(((y0 + y) * src.width + x0) * 4, ((y0 + y) * src.width + x0 + w) * 4), y * w * 4);
      const n = open ? openFrame(frame.subarray(0, w * h * 4), w, h, open) : normalFrame(frame.subarray(0, w * h * 4), w, h, relief);
      for (let y = 0; y < h; y++) full.set(n.subarray(y * w * 4, (y + 1) * w * 4), ((y0 + y) * src.width + x0) * 4);
    }
  }
  const { width, height } = normalSizeOf(src.width, src.height);
  const out = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let nx = 0;
      let ny = 0;
      let nz = 0;
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const sx = 2 * x + dx;
          const sy = 2 * y + dy;
          if (sx >= src.width || sy >= src.height) continue;
          const i = (sy * src.width + sx) * 4;
          if (full[i + 3]! < 128) continue;
          nx += full[i]! / 127.5 - 1;
          ny += full[i + 1]! / 127.5 - 1;
          nz += full[i + 2]! / 127.5 - 1;
        }
      }
      const l = Math.hypot(nx, ny, nz);
      const o = (y * width + x) * 4;
      if (l < 1e-6) {
        out.data[o] = 128;
        out.data[o + 1] = 128;
        out.data[o + 2] = 255;
      } else {
        out.data[o] = Math.max(0, Math.min(255, Math.round((nx / l) * 127.5 + 127.5)));
        out.data[o + 1] = Math.max(0, Math.min(255, Math.round((ny / l) * 127.5 + 127.5)));
        out.data[o + 2] = Math.max(0, Math.min(255, Math.round((nz / l) * 127.5 + 127.5)));
      }
      out.data[o + 3] = 255;
    }
  }
  return out;
}

/** A map's bytes as stored: RGB, the Paeth filter, the strongest deflate (about a third smaller than RGBA with the adaptive filter). */
export function encodeNormal(png: PNG): Buffer {
  return PNG.sync.write(png, { colorType: 2, inputHasAlpha: true, filterType: 4, deflateLevel: 9 });
}

/** The lock: the generator's version, and each covered sprite's hash when its map was made (`<kit id>:<sprite name>`). */
export interface NormalsLock {
  version: number;
  maps: Record<string, string>;
}
/** The lock's place in a checkout. */
export function normalsLockPath(root: string): string {
  return join(root, 'tools', 'src', 'kit', 'normals.lock.json');
}

export function readNormalsLock(root: string): NormalsLock {
  try {
    return JSON.parse(readFileSync(normalsLockPath(root), 'utf8')) as NormalsLock;
  } catch {
    return { version: 0, maps: {} };
  }
}

/** What the lock records for a map: its sprite's hash, and its partner's after a `+` when the map reads one (a bridge half's other half, partnerOf), so a change to either makes it stale. */
export function mapHash(spriteAbs: string, partnerAbs?: string): string {
  return partnerAbs && existsSync(partnerAbs) ? `${fileHash(spriteAbs)}+${fileHash(partnerAbs)}` : fileHash(spriteAbs);
}

/** One covered sprite's map against the lock: undefined when current, else what is wrong. */
/** The end of a sprite's row in the lock: the leaf relief's own version for a crown, the roots' for a root kind that waits with its tree, nothing for the rest. */
export function leafMark(key: string, spriteAbs: string): string {
  if (!key.includes(':props/')) return '';
  const pic = PNG.sync.read(readFileSync(spriteAbs));
  // a root kind's map holds its tree's own light above the roots, so its row changes with the tree's picture too
  return waitsWithItsTree(key, pic) ? `${ROOT_MARK}+${fileHash(firstFile(ROOT_KINDS[key.slice(ROOT_KIT.length)]!.first))}` : reliefOf(key, pic).flat ? LEAF_MARK : '';
}

export function normalProblem(lock: NormalsLock, key: string, spriteAbs: string, normalAbs: string, normalRel: string, sheet: { width: number; height: number } | undefined, partnerAbs?: string): string | undefined {
  if (!existsSync(normalAbs)) return `has no normal map ${normalRel}: run "pnpm kit:normals"`;
  if (lock.version !== NORMALS.version) return `its normal map was made by generator v${lock.version}, the generator is v${NORMALS.version}: run "pnpm kit:normals"`;
  const was = lock.maps[key];
  if (was === undefined) return `its normal map is not in tools/src/kit/normals.lock.json: run "pnpm kit:normals"`;
  if (was !== mapHash(spriteAbs, partnerAbs) + leafMark(key, spriteAbs)) return `the sprite${partnerAbs ? ' or the piece beside it' : ''} changed after its normal map was made: run "pnpm kit:normals"`;
  if (sheet) {
    const n = PNG.sync.read(readFileSync(normalAbs));
    const want = normalSizeOf(sheet.width, sheet.height);
    if (n.width !== want.width || n.height !== want.height) return `its normal map is ${n.width}x${n.height}, half the sheet is ${want.width}x${want.height}: run "pnpm kit:normals"`;
  }
  return undefined;
}

/**
 * The normal map of a painted land's sheet of standing pieces cut from its plate (the woods' trees, game/painted/<scene>.woods.png; #1204 step 4c): each piece's rectangle
 * its own frame, from its own outline and lightness (a crown of leaves with no dome: reliefOf, by the sheet's `key`), at the sheet's size (a plate pixel is one art pixel, so no halving); flat where no piece lies.
 */
export function normalRects(src: PNG, rects: readonly { sx: number; sy: number; w: number; h: number; kind?: string }[], key = ''): PNG {
  const out = new PNG({ width: src.width, height: src.height });
  for (let i = 0; i < src.width * src.height; i++) out.data.set([128, 128, 255, 255], i * 4);
  for (const r of rects) {
    if (FLAT_PROPS.test(r.kind ?? '')) continue; // a pit is no dome: it is lit as the ground it is in
    const piece = pieceOf(src, r);
    const n = normalFrame(piece.data, r.w, r.h, key ? reliefOf(`${key}#${r.kind ?? ''}`, piece) : NORMALS);
    for (let y = 0; y < r.h; y++) {
      for (let x = 0; x < r.w; x++) {
        const k = (y * r.w + x) * 4;
        if (n[k + 3]! < 128) continue;
        out.data.set([n[k]!, n[k + 1]!, n[k + 2]!, 255], ((r.sy + y) * src.width + r.sx + x) * 4);
      }
    }
  }
  return out;
}

/** The painted lands' sheets of plate pieces that carry a map: `<scene>.woods.png` and `<scene>.cuts.png`, each beside its `.json`, in game/painted/. Keys `painted:<scene>.woods` and `painted:<scene>.cuts` in the lock. */
export function paintedSheetsOf(root: string): { key: string; sheet: string; data: string; map: string }[] {
  const dir = join(root, 'game', 'painted');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => /\.(woods|cuts)\.json$/.test(f) && existsSync(join(dir, f.replace(/\.json$/, '.png'))))
    .map((f) => {
      const base = f.replace(/\.json$/, '');
      return { key: `painted:${base}`, sheet: join(dir, `${base}.png`), data: join(dir, f), map: join(dir, `${base}_n.png`) };
    });
}

/** What is wrong with a painted sheet's map against the lock, or undefined when it is current (its sheet and its pieces' rectangles hashed together). */
export function paintedMapProblem(lock: NormalsLock, p: { key: string; sheet: string; data: string; map: string }): string | undefined {
  if (!existsSync(p.map)) return 'has no normal map: run "pnpm kit:normals"';
  if (lock.maps[p.key] !== `${fileHash(p.sheet)}+${fileHash(p.data)}${LEAF_MARK}`) return 'changed after its normal map was made: run "pnpm kit:normals"';
  return undefined;
}
