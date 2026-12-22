/**
 * The load of the start files (main.ts): the painted land, the kit's atlas and the engine's own code. One that fails is asked for again, twice, with a longer wait; if it
 * still fails, or the game's start itself throws, the player is told (ui.ts `loadFailed`) instead of waiting on "Preparing the valley" for good (public #1672).
 */

/** the waits before the second and the third try, in ms */
export const LOAD_WAITS = [1000, 3000];

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** `load` gives the start to run once everything is in. Only the load is tried again: a second start would stand a second engine on the first. */
export async function loadThenStart(load: () => Promise<() => void>, failed: () => void, wait = sleep): Promise<void> {
  try {
    let start: (() => void) | undefined;
    for (let n = 0; !start; n++) {
      try {
        start = await load();
      } catch (e) {
        const ms = LOAD_WAITS[n];
        if (ms === undefined) throw e;
        console.warn(`the valley did not load, trying again in ${ms} ms (${String(e)})`);
        await wait(ms);
      }
    }
    start();
  } catch (e) {
    console.error('the valley did not start', e);
    failed();
  }
}
