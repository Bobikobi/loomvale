/**
 * A plant that opens and closes with the hour (a node's `sprite_hours`): which frame of its sheet it wears. The sheet holds the closed frame first and the
 * open one last. Seen for the first time the plant simply stands as the hour has it; when the hour turns it plays through once, a step on a one-off timer,
 * each plant a little after its neighbour by an offset from its own tile, and then nothing runs until the next turn. The picture only: no rule reads it.
 */
import { hash } from './richground';

/** How long each frame of the opening is held. Five steps of it are 1.0 s. */
export const BLOOM_STEP_MS = 200;
/** The latest a plant starts after the hour turns. */
export const BLOOM_SPREAD_MS = 700;

export const bloomDelay = (x: number, y: number): number => hash(x, y) % BLOOM_SPREAD_MS;

interface Timer {
  remove(): void;
}

interface Plant {
  open: boolean;
  frame: number;
  timers: Timer[];
}

export class Blooms {
  private plants = new Map<string, Plant>();

  constructor(private later: (ms: number, run: () => void) => Timer) {}

  /**
   * The frame the plant `id` at tile (`x`, `y`) wears now, of a sheet of `frames`; `open`: the hour is inside its hours. `show` is called with each
   * further frame of a turn that starts here.
   */
  frame(id: string, open: boolean, frames: number, x: number, y: number, show: (frame: number) => void): number {
    const end = open ? frames - 1 : 0;
    const plant = this.plants.get(id);
    if (!plant) {
      this.plants.set(id, { open, frame: end, timers: [] });
      return end;
    }
    if (plant.open === open) return plant.frame;
    plant.open = open;
    for (const t of plant.timers) t.remove();
    // from the frame it shows, so a turn that comes back in the middle of one does not jump
    const way = end > plant.frame ? 1 : -1;
    plant.timers = Array.from({ length: Math.abs(end - plant.frame) }, (_, i) => {
      const next = plant.frame + way * (i + 1);
      return this.later(bloomDelay(x, y) + i * BLOOM_STEP_MS, () => {
        plant.frame = next;
        show(next);
      });
    });
    return plant.frame;
  }
}
