/** The uneven air of a room as one small tile that meets itself at every edge: three noises, one in each channel, each with a grain of its own. */
import { fireNoise } from '../../../game/src/flame-outline';
import { AIR_TILE } from '../../../game/src/room-lit-shaders';

const smooth = (t: number): number => t * t * (3 - 2 * t);

export function tileAt(channel: number, x: number, y: number): number {
  let [sum, most] = [0, 0];
  for (const [cells, k] of [[4 + channel * 2, 1], [8 + channel * 4, 0.5], [16, 0.25]] as const) {
    const [u, v] = [(((x % AIR_TILE) + AIR_TILE) % AIR_TILE) / AIR_TILE * cells, (((y % AIR_TILE) + AIR_TILE) % AIR_TILE) / AIR_TILE * cells];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const at = (a: number, b: number): number => fireNoise(401 + 31 * channel + cells, a % cells, b % cells);
    const [s, t] = [smooth(u - i), smooth(v - j)];
    sum += k * ((at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t);
    most += k;
  }
  return Math.min(1, Math.max(0, 0.5 + (sum / most - 0.5) * 1.6));
}
