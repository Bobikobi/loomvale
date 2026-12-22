/** Scratch of the lane first-night (never lands): what the painted ground is under every tree's foot, and how hard the joint is. Prints a table and one contact sheet as base64. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { test } from 'vitest';
import { readLayer } from '../src/painted-plate';
import { openPaintedScene } from '../src/painted-store';
import { REPO_ROOT } from '../src/load';

type Rgb = [number, number, number];
const L = ([r, g, b]: Rgb): number => {
  const f = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const y = 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  return y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y;
};
const med = (v: number[]): number => (v.length ? [...v].sort((a, b) => a - b)[v.length >> 1]! : NaN);

test('tree feet', async () => {
  const read = openPaintedScene('valley-v1');
  const json = async (p: string) => JSON.parse(Buffer.from(await read(p)).toString());
  const scene = await json('scene.json');
  const index = await json('tiles/index.json');
  const W = 2560, H = 1792;
  const bare = new Uint8Array(W * H * 3);
  const sheets: (PNG | undefined)[] = [];
  for (const u of index.units) {
    for (const name of ['ground', 'walls']) {
      const l = u.layers.find((q: { name: string }) => q.name === name);
      if (!l) continue;
      const p = await readLayer(read, l);
      for (let y = 0; y < u.h; y++) for (let x = 0; x < u.w; x++) {
        if (x >= p.width || y >= p.height) continue;
        const i = (y * p.width + x) * 4, a = p.data[i + 3]! / 255, X = u.x + x, Y = u.y + y;
        if (!a || X >= W || Y >= H) continue;
        for (let c = 0; c < 3; c++) bare[(Y * W + X) * 3 + c] = Math.round(p.data[i + c]! * a + bare[(Y * W + X) * 3 + c]! * (1 - a));
      }
    }
    const o = u.layers.find((q: { name: string }) => q.name === 'objects');
    sheets.push(o && await readLayer(read, o));
  }
  const woods = JSON.parse(readFileSync(join(REPO_ROOT, 'game/painted/valley-v1.woods.json'), 'utf8')).trees;
  const wp = PNG.sync.read(readFileSync(join(REPO_ROOT, 'game/painted/valley-v1.woods.png')));
  interface T { id: string; kind: string; x: number; y: number; w: number; h: number; fx: number; fy: number; sheet: PNG; sx: number; sy: number }
  const all: T[] = [];
  scene.objects.forEach((o: { i: number; kind: string; x0: number; y0: number; w: number; h: number; fx: number; fy: number }, i: number) => {
    const at = index.pieces[i];
    const sheet = at && sheets[at[0]];
    if (sheet) all.push({ id: `#${o.i}`, kind: o.kind, x: o.x0, y: o.y0, w: o.w, h: o.h, fx: o.fx, fy: o.fy, sheet, sx: at[1], sy: at[2] });
  });
  for (const t of woods) all.push({ id: t.id, kind: `woods-${t.age}`, x: t.x, y: t.y, w: t.w, h: t.h, fx: Math.round(t.x + t.fx), fy: Math.round(t.y + t.fy), sheet: wp, sx: t.sx, sy: t.sy });
  all.sort((a, b) => a.fy - b.fy);
  const full = bare.slice();
  const top = new Int32Array(W * H).fill(-1);
  all.forEach((t, n) => {
    for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) {
      const i = ((t.sy + y) * t.sheet.width + t.sx + x) * 4, a = t.sheet.data[i + 3]! / 255, X = t.x + x, Y = t.y + y;
      if (a < 0.02 || X < 0 || Y < 0 || X >= W || Y >= H) continue;
      for (let c = 0; c < 3; c++) full[(Y * W + X) * 3 + c] = Math.round(t.sheet.data[i + c]! * a + full[(Y * W + X) * 3 + c]! * (1 - a));
      if (a > 0.5) top[Y * W + X] = n;
    }
  });
  const pale = (c: Rgb): boolean => { const m = Math.max(...c); return m > 105 && (m - Math.min(...c)) / m < 0.5; };
  const at = (buf: Uint8Array, x: number, y: number): Rgb => { const i = (Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))) * 3; return [buf[i]!, buf[i + 1]!, buf[i + 2]!]; };
  const kit = [['oak5', 27, 6], ['oak6', 20, 7], ['oak7', 29, 6], ['oak8', 18, 7], ['oak9', 29, 4], ['oak11', 20, 22], ['oak12', 15, 23], ['oak13', 19, 18], ['oak14', 21, 24], ['hollow', 34.5, 2]] as const;
  const ground = (fx: number, fy: number, half: number, up: number, down: number) => {
    const px: Rgb[] = [];
    for (let y = fy - up; y <= fy + down; y++) for (let x = fx - half; x <= fx + half; x++) px.push(at(bare, x, y));
    return { stone: Math.round(100 * px.filter(pale).length / px.length), rgb: [0, 1, 2].map((c) => med(px.map((p) => p[c]!))) };
  };
  const rows: { t: T; score: number; stone: number; wide: number; rgb: number[]; seen: number; step: number; hard: number; line: string }[] = [];
  all.forEach((t, n) => {
    if (!/oak|pine|tree|snag|woods/.test(t.kind)) return;
    const g = ground(t.fx, t.fy, 10, 1, 6), g2 = ground(t.fx, t.fy, 26, 6, 14);
    if (g2.stone < 20 && g.stone < 20) return;
    let own = 0, shown = 0, open = 0, onto = 0; const steps: number[] = [];
    for (let x = t.fx - 14; x <= t.fx + 14; x++) {
      const cx = x - t.x;
      if (cx < 0 || cx >= t.w) continue;
      let low = -1;
      for (let y = t.h - 1; y >= Math.max(0, t.fy - t.y - 12); y--) if (t.sheet.data[((t.sy + y) * t.sheet.width + t.sx + cx) * 4 + 3]! > 127) { low = y; break; }
      if (low < 0) continue;
      own++;
      const Y = t.y + low;
      if (top[Y * W + x] !== n) continue;
      shown++;
      if ([2, 3, 4].some((d) => top[(Y + d) * W + x] !== -1)) continue;
      open++;
      if (pale(at(bare, x, Y + 3))) onto++;
      steps.push(L(at(bare, x, Y + 2)) - L(at(full, x, Y)));
    }
    const seen = own ? Math.round(100 * shown / own) : 0, step = Math.round(med(steps)), hard = steps.length ? Math.round(100 * steps.filter((s) => Math.abs(s) > 20).length / steps.length) : 0;
    if (onto < 4) return;
    rows.push({ t, score: onto * hard, stone: g.stone, wide: g2.stone, rgb: g.rgb, seen, step, hard, line: `${t.id} ${t.kind} tile ${(t.fx / 64 + 1).toFixed(1)},${(t.fy / 64 + 1).toFixed(1)} size ${t.w}x${t.h} stone ${g.stone}% wide ${g2.stone}% ground ${g.rgb} open ${open} onto stone ${onto} of ${own} px step ${step} hard ${hard}%` });
  });
  rows.sort((a, b) => b.score - a.score);
  console.log(`ROWS ${rows.length} of ${all.filter((t) => /oak|pine|tree|snag|woods/.test(t.kind)).length}\n${rows.map((r) => r.line).join('\n')}`);
  console.log(kit.map(([n, x, y]) => { const fx = Math.round((x - 1) * 64 + 32), fy = (y - 1) * 64 + 47, g = ground(fx, fy, 10, 1, 6), g2 = ground(fx, fy, 26, 6, 14); return `KIT ${n} tile ${x},${y} stone ${g.stone}% wide ${g2.stone}% ground ${g.rgb}`; }).join('\n'));
  const pick = [...rows.slice(0, 40)], cw = 120, ch = 90, cols = 5;
  const out = new PNG({ width: cols * 2 * (cw + 2), height: Math.ceil(pick.length / cols) * (ch + 2) });
  out.data.fill(255);
  pick.forEach((r, k) => {
    [full, bare].forEach((buf, side) => {
      const ox = ((k % cols) * 2 + side) * (cw + 2), oy = Math.floor(k / cols) * (ch + 2);
      for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) out.data.set([...at(buf, r.t.fx - cw / 2 + x, r.t.fy - 60 + y), 255], ((oy + y) * out.width + ox + x) * 4);
    });
  });
  console.log(`SHEET ${pick.map((r) => r.t.id).join(' ')}\nB64:${PNG.sync.write(out).toString('base64')}:END`);
}, 240_000);
