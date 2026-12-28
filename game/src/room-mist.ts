/**
 * The mist inside a warm room's window (DECISIONS 2026-12-28): pale in the lower corners of each pane, thinner upward, the middle clear, and no mist where a drop has run. One small picture on the
 * window's own art pixels, made once with the room; how much of it shows is the air's own number (day-air.ts `misted`), so it has no clock.
 */
import type * as Phaser from 'phaser';
import type { Pane } from './room-window';

/** `most`: how much of the view the mist hides where it is thickest. `runs`: where drops have run, each a pane, its column there and the row the run ends on. */
export interface WindowMist { most: number; runs: (readonly [pane: number, column: number, row: number])[] }

/** The mist's colour on the screen by the room's flames, 0 to 1 by channel: a pale grey, hardly blue. */
export const MIST_INK = [0.65, 0.66, 0.705] as const;
/** How far it goes along the sill from a corner, and up the pane, in art pixels. */
const SPREAD = { along: 6, up: 9 } as const;

/** How thick the mist lies on a pixel of pane `n`, 0 to 1: whole in its two lower corners, a thin line of it along the sill, and none on the pane's rim: its sides, its top, and its lowest row where a bar of the window lies under it. */
export function mistAt(panes: readonly Pane[], m: Pick<WindowMist, 'runs'>, n: number, x: number, y: number): number {
  const [, py, w, h] = panes[n]!;
  const barred = panes.some(([, y]) => y > py);
  if (x < 1 || y < 1 || x > w - 2 || (barred && y === h - 1)) return 0;
  const u = Math.min(x - 1, w - 2 - x) / SPREAD.along;
  const v = (h - 1 - y) / SPREAD.up;
  // each pane's edge wanders its own way, so no two corners are the same
  const edge = v > 0.1 ? 0.05 * Math.sin(x * 0.9 + y * 0.7 + n * 2.1) : 0;
  const k = Math.min(1, Math.max(0, 1 - Math.hypot(u * 0.95, v) - edge));
  const corner = k * k * (3 - 2 * k);
  const sill = 0.45 * Math.max(0, 1 - v * 3.2);
  const run = m.runs.some(([pane, column, row]) => pane === n && column === x && y <= row);
  return Math.max(corner, sill) * (run ? 0.08 : 1);
}

/** The picture of a window's mist, `w` by `h` art pixels, white: its colour is laid on it by whoever shows it. */
export function mistPicture(scene: Phaser.Scene, key: string, panes: readonly Pane[], m: WindowMist, w: number, h: number): string | undefined {
  if (scene.textures.exists(key)) return key;
  const tex = scene.textures.createCanvas(key, w, h);
  if (!tex) return undefined;
  const g = tex.getContext();
  const img = g.createImageData(w, h);
  panes.forEach(([px, py, pw, ph], n) => {
    for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) img.data.set([255, 255, 255, Math.round(255 * m.most * mistAt(panes, m, n, x, y))], ((py + y) * w + px + x) * 4);
  });
  g.putImageData(img, 0, 0);
  tex.refresh();
  return key;
}
