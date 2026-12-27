/**
 * The GPU body light's parity check (gpu-body-light.ts against the CPU fill, pool-casters.ts bodyTexels): made-up bodies lit both ways, texel by texel. A figure under a held
 * lantern and a lamp, with her shade's keep, without and with the evening's grade; a lamp's post with its own light, a flame's pixels and its lit glass; a painted house with
 * a window's own light and its rim. The lights' boxes and her shadow's patch drawn on the card (box-parity.ts), at bar 0. Run by the browser test `game/e2e/gpu-parity.ts` (`window.__gpuParity()`, main.ts); no scene, no Phaser.
 */
import { runBoxParity } from './box-parity';
import { SKIN_FLAG } from './elf-skin';
import { type GradeRow, gradeAt, gradeTopOf } from './grade-shader';
import { GpuBodyLight, compareTexels } from './gpu-body-light';
import { CASTER_LIGHT, PAINTED_POOL } from './light';
import { lightRows } from './painted-stand';
import { lightRowsOf } from './painted-table';
import { type CasterLight, type CasterView, type SheetMaps, bodyTexels, casterLut, coloursOf, lightBody, liftTable, rasterCaster, readyLights, hasRim, rimOf } from './pool-casters';
import { FACE_SHARE } from './standing';

const ART = 4;
const LUT_MAX = Math.max(FACE_SHARE[2], CASTER_LIGHT.high, CASTER_LIGHT.built.high);
const LUT_N = Math.ceil(255 * LUT_MAX) + 1;
const LIFT = liftTable(PAINTED_POOL.passes);

/** One case's tally (gpu-body-light.ts TexelCompare) and the texels the GPU left to the mask. */
export interface ParityCase {
  name: string;
  compared: number;
  maxDiff: number;
  over2: number;
  cpuOnly: number;
  gpuOnly: number;
  /** what the case lit, so the test knows each part was read: a body's own light, a window's (with its ground floor), lit glass texels, flame texels, rim texels, kept shade, a grade */
  uses: string[];
  /** the most levels a texel may differ by; 1 when left out */
  bar?: 0;
}

/** A seeded run of numbers in 0..1 (mulberry32). */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A made-up sheet of `aw` x `ah`: an upright body (an ellipse with a notch), a relief normal that leans with the place, a few colours; a flame and a glass where asked. */
function sheet(aw: number, ah: number, seed: number, o: { full?: boolean; glow?: boolean; glass?: boolean; water?: boolean; skin?: boolean }): SheetMaps {
  const rnd = seeded(seed);
  const alpha = new Uint8Array(aw * ah);
  const rgba = new Uint8Array(aw * ah * 4);
  // `water`: the river's teals, the shallows and the foam, the colours the grade's water band reads (grade-shader.ts WATER_BAND)
  const pal = o.water ? [[32, 75, 65], [43, 61, 48], [18, 64, 68], [105, 135, 107], [150, 158, 120], [190, 214, 196]] : [
    [92, 64, 51],
    [181, 140, 96],
    [60, 80, 110],
    [230, 214, 180],
    [140, 40, 32],
    [250, 240, 200],
  ];
  for (let y = 0; y < ah; y++)
    for (let x = 0; x < aw; x++) {
      const dx = (x + 0.5 - aw / 2) / (aw * 0.42);
      const dy = (y + 0.5 - ah * 0.55) / (ah * 0.45);
      const k = y * aw + x;
      const inside = dx * dx + dy * dy < 1 && !(Math.abs(dx) < 0.12 && dy > 0.6);
      alpha[k] = inside ? 255 : rnd() < 0.02 ? 200 : 0;
      const c = pal[Math.floor(rnd() * 3) + (y < ah * 0.3 ? 3 : 0)]!;
      rgba.set([c[0]!, c[1]!, c[2]!, alpha[k]!], k * 4);
    }
  const nw = o.full ? aw : Math.ceil(aw / 2);
  const nh = o.full ? ah : Math.ceil(ah / 2);
  const normal = new Uint8ClampedArray(nw * nh * 4);
  for (let y = 0; y < nh; y++)
    for (let x = 0; x < nw; x++) {
      const nx = ((x + 0.5) / nw - 0.5) * 1.4 + (rnd() - 0.5) * 0.3;
      const ny = ((y + 0.5) / nh - 0.5) * 0.8 + (rnd() - 0.5) * 0.3;
      const nz = Math.sqrt(Math.max(0.05, 1 - nx * nx - ny * ny));
      const l = Math.hypot(nx, ny, nz);
      normal.set([Math.round((nx / l + 1) * 127.5), Math.round((ny / l + 1) * 127.5), Math.round((nz / l + 1) * 127.5), 255], (y * nw + x) * 4);
    }
  const maps: SheetMaps = { normal, nw, nh, alpha, aw, ah, colours: coloursOf(rgba, aw * ah), ...(o.full ? { full: true } : {}) };
  // an elf's bare skin on every third pixel of the body
  if (o.skin) maps.skin = alpha.map((a, k) => (a >= 128 && k % 3 === 0 ? SKIN_FLAG : 0));
  if (o.glow || o.glass) {
    const glow = new Uint8Array(aw * ah);
    const glass = new Uint8Array(aw * ah);
    for (let y = Math.floor(ah * 0.15); y < Math.floor(ah * 0.3); y++)
      for (let x = Math.floor(aw * 0.35); x < Math.ceil(aw * 0.65); x++) {
        const k = y * aw + x;
        if (!alpha[k]) continue;
        const heart = Math.abs(x + 0.5 - aw / 2) < aw * 0.06;
        if (o.glow && heart && y < ah * 0.2) glow[k] = 1;
        else if (o.glass) glass[k] = heart ? 2 : 1;
      }
    if (o.glow) maps.glow = glow;
    if (o.glass) maps.glass = glass;
  }
  return maps;
}

/** One body lit on the CPU (rasterCaster, readyLights, lightBody, bodyTexels) and on the GPU, compared. */
function one(gpu: GpuBodyLight, name: string, maps: SheetMaps, v: CasterView, lights: readonly CasterLight[], o: { post?: boolean; piece?: number; grade?: GradeRow; drawn?: boolean; keep?: boolean; lit?: boolean; twin?: number; glow?: number; skin?: number; built?: boolean; covered?: boolean }): ParityCase {
  const r = rasterCaster(v, maps, ART, 0, 0);
  const ready = readyLights(r, lights, o.post === true, o.piece);
  const body = lightBody(r, ready, undefined, o.twin, o.built, o.glow);
  const n = lights.length;
  const base = [0.32, 0.34, 0.45];
  // a flame is lifted from the flat ground's light, not the body's
  const flame = [0.24, 0.27, 0.38];
  // a person drawn `twin` times brighter by its twin: the knee holds the body under white from the base times it (painted-pool.ts liftedBase)
  const kneeBase = o.drawn ? [1, 1, 1] : o.twin ? base.map((v) => v * o.twin!) : base;
  const luts = lights.map((_, k) => casterLut([1, 0.78 - 0.1 * k, 0.45 + 0.05 * k], LUT_N));
  const top = o.grade && o.grade.k > 0 ? gradeTopOf(o.grade, 1) : undefined;
  const ownAt = r.glass && r.c && o.lit ? ready.findIndex((l) => l.own && !l.base) : -1;
  const lit = ownAt >= 0 ? { tint: [1, 0.7, 0.35], burn: 0.8 } : undefined;
  const rim = hasRim(maps, o.built) ? rimOf(r) : undefined;
  let keep: Float32Array | undefined;
  if (o.keep) {
    const rnd = seeded(7);
    keep = new Float32Array(r.w * r.h * n).fill(1);
    for (let k = 0; k < r.w * r.h; k++) if (r.mask[k] && (k % r.w) > r.w / 3 && rnd() < 0.7) keep[k * n] = 1 - Math.floor(rnd() * 8) / 8;
  }
  // another piece before its right third: the CPU's fill leaves those texels off the mask, the card's are cleared after it, as the pool does (painted-pool.ts coverBody)
  const whole = r.mask.slice(0, r.w * r.h);
  const behind = (k: number): boolean => o.covered === true && k % r.w > (r.w * 2) / 3;
  if (o.covered) for (let k = 0; k < whole.length; k++) if (behind(k)) r.mask[k] = 0;
  const out = new Uint32Array(r.w * r.h);
  bodyTexels(r, body, luts, LUT_MAX, base, kneeBase, LIFT, PAINTED_POOL.passes, top, { rim, lit, keep, flame, skin: o.skin }, out, r.w);
  // the twin's part is earned from the output: the same body filled without it (its mean not taken over the lift, its knee from the plain base) must differ on some lit texel
  let twinShows = false;
  if (o.twin) {
    const plain = new Uint32Array(r.w * r.h);
    bodyTexels(r, lightBody(r, ready, undefined, 1), luts, LUT_MAX, base, o.drawn ? [1, 1, 1] : base, LIFT, PAINTED_POOL.passes, top, { rim, lit, keep, flame }, plain, r.w);
    twinShows = plain.some((v, k) => v !== out[k]);
  }
  // the rows' part is earned the same way: the piece lit from its one foot row must differ
  let rowsShow = false;
  if (maps.rows) {
    const flat = rasterCaster(v, { ...maps, rows: undefined }, ART, 0, 0);
    const plain = new Uint32Array(r.w * r.h);
    bodyTexels(flat, lightBody(flat, readyLights(flat, lights, o.post === true, o.piece), undefined, o.twin, o.built, o.glow), luts, LUT_MAX, base, kneeBase, LIFT, PAINTED_POOL.passes, top, { rim, lit, keep, flame }, plain, r.w);
    rowsShow = plain.some((v, k) => v !== out[k]);
  }
  if (o.covered) r.mask.set(whole);
  const px = gpu.light(v, maps, r, ready, luts, LUT_MAX, kneeBase, PAINTED_POOL.passes, ART, 0, 0, top && o.grade ? { row: o.grade, top } : undefined, { rim: rim !== undefined, glass: lit, poolBase: base, flameBase: flame, keep, twin: o.twin, built: o.built, glow: o.glow, skin: o.skin });
  if (!px) throw new Error(`${name}: more lights than the shader takes`);
  if (o.covered) for (let k = 0; k < whole.length; k++) if (behind(k)) {
    r.mask[k] = 0;
    px.fill(0, k * 4, k * 4 + 4);
  }
  const count = (a: Uint8Array | undefined) => (a ? a.subarray(0, r.w * r.h).reduce((m, v, k) => m + (v && r.mask[k] ? 1 : 0), 0) : 0);
  const uses = [
    ...(ready.some((l) => l.own && !l.base) ? ['own'] : []),
    ...(ready.some((l) => l.own && l.base) ? ['window'] : []),
    ...(lit && count(r.glass) ? ['glass'] : []),
    ...(count(r.glow) ? ['glow'] : []),
    ...(o.skin && count(r.skin) ? ['skin'] : []),
    ...(count(rim) ? ['rim'] : []),
    ...(keep?.some((v) => v < 1) ? ['keep'] : []),
    ...(top ? ['grade'] : []),
    ...(rowsShow ? ['rows'] : []),
    ...(twinShows ? ['twin'] : []),
  ];
  return { name, ...compareTexels(px, r.w, r.h, out, r.w), uses };
}

/** Every case (the browser test's bar: max diff at most 1, none over 2, no texel only the CPU lit, none only the GPU lit: these bodies stand uncovered). */
export function runParity(): ParityCase[] {
  const gpu = new GpuBodyLight();
  try {
    const rows = lightRowsOf({ id: 'gpu-parity' });
    const night = gradeAt(rows, 1350);
    const dawn = gradeAt(rows, 345);
    const morning = gradeAt(rows, 450);
    // a figure 12 x 16 world px standing at (100, 120), lit by a held lantern at her feet and a lamp to her right
    const fig = sheet(48, 64, 1, {});
    const fv: CasterView = { bx: 94, by: 104, bw: 12, bh: 16, cutX: 0, cutY: 0, cutW: 48, cutH: 64, flipX: false, footY: 120 };
    const held: CasterLight = { x: 100 * ART, y: 120 * ART, R: 160, held: true };
    const lamp: CasterLight = { x: 118 * ART, y: 116 * ART, R: 220, held: false, high: 60 };
    const out: ParityCase[] = [];
    out.push(one(gpu, 'figure, lantern and lamp', fig, fv, [held, lamp], {}));
    out.push(one(gpu, 'figure flipped, her shade kept', fig, { ...fv, flipX: true }, [held, lamp], { keep: true }));
    out.push(one(gpu, 'figure, the 22:30 grade', fig, fv, [held, lamp], { grade: night }));
    out.push(one(gpu, 'figure, the 05:45 grade', fig, fv, [lamp], { grade: dawn }));
    // the water's band at its fullest: both sides carry its maths
    out.push(one(gpu, 'the water colours, the 07:30 grade', sheet(48, 64, 4, { water: true }), fv, [held, lamp], { grade: morning }));
    // a person with a night lift by its twin (BODY_NIGHT, light.ts twinLift): the pool's mean over the lift, the knee from the lifted base
    out.push(one(gpu, 'figure, a twin at 1.3, the 22:30 grade', fig, fv, [held, lamp], { grade: night, twin: 1.3 }));
    // the elf in the elf's own light: whole and even, and half faded out by a lamp (pool-casters.ts lightBody `glow`)
    out.push(one(gpu, 'figure, the light itself, a twin at 1.3', fig, fv, [held], { twin: 1.3, glow: 1 }));
    out.push(one(gpu, 'figure, half the light itself beside a lamp', fig, fv, [held, lamp], { twin: 1.3, glow: 0.5 }));
    // the elf's bare skin shining by itself (skinTexel): not at all, half the way and whole
    const elf = sheet(48, 64, 1, { skin: true });
    for (const [skin, how] of [[0, 'not shining'], [0.375, 'shining at 6 of 16'], [1, 'at its drawn colour']] as const) out.push(one(gpu, `elf, the skin ${how}`, elf, fv, [held], { twin: 1.3, glow: 1, skin, grade: night }));
    // a lamp's post: its own light from the flame over its foot, the flame's pixels as drawn, its glass lit
    const post = sheet(32, 96, 2, { glow: true, glass: true });
    const pv: CasterView = { bx: 200, by: 72, bw: 8, bh: 24, cutX: 0, cutY: 0, cutW: 32, cutH: 96, flipX: false, footY: 96 };
    const own: CasterLight = { x: 204 * ART, y: 96 * ART, R: 220, held: false, high: 70 };
    out.push(one(gpu, 'lamp post, own light, glow and glass', post, pv, [own, held], { post: true, lit: true, drawn: true }));
    out.push(one(gpu, 'lamp post, the 22:30 grade', post, pv, [own], { post: true, lit: true, grade: night }));
    // a painted house (full-size maps, its rim) lit by its own window and a lamp
    const house = sheet(96, 80, 3, { full: true });
    const hv: CasterView = { bx: 300, by: 60, bw: 24, bh: 20, cutX: 0, cutY: 0, cutW: 96, cutH: 80, flipX: false, footY: 80 };
    const win: CasterLight = { x: 312 * ART, y: 84 * ART, R: 120, held: false, high: 40, of: 5, glass: [4, 5, 2, 0] };
    out.push(one(gpu, 'house, its window and a lamp, rim', house, hv, [win, { ...lamp, x: 330 * ART, y: 82 * ART }], { piece: 5, built: true }));
    // a named piece (painted-stand.ts lightRows): its wall on a line of its own, a thing in its yard, baked ground; a lamp in the yard between them
    const yard: SheetMaps = { ...house, rows: lightRows({ base: [[0, 40], [95, 52]], parts: [{ box: [10, 50, 40, 66], ground: 66 }], flat: [[[42, 54], [94, 58], [94, 78], [42, 78]]] }, 79, 96, 80) };
    out.push(one(gpu, 'a piece on rows of its own, a lamp in its yard', yard, hv, [{ ...lamp, x: 312 * ART, y: 74 * ART, R: 125 }], { built: true }));
    // a tree of the painting: no rim, lit to its last texel, in the open and with another piece before it
    out.push(one(gpu, 'a painted tree, no rim', house, hv, [win, { ...lamp, x: 330 * ART, y: 82 * ART }], {}));
    out.push(one(gpu, 'a painted tree, no rim, part of it covered', house, hv, [win, { ...lamp, x: 330 * ART, y: 82 * ART }], { covered: true }));
    out.push(one(gpu, 'house, the 05:45 grade', house, hv, [win], { piece: 5, grade: dawn, built: true }));
    out.push(...runBoxParity());
    return out;
  } finally {
    // its context let go: a check run again opens one of its own and never crowds out the game's
    gpu.dispose();
  }
}
