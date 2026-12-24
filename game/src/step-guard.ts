/** A valley that stopped is never silent: a frame that throws this many times in a row ends in words (ui/notice.ts). */
export const BROKEN_AFTER = 30;

/**
 * The engine's frame, kept running over a throw: Phaser asks for the next frame only once this one has returned, so one throw would end
 * the loop with nothing said and the last picture standing. A frame that passes costs nothing more. `broken` is told once.
 */
export function guardStep<A extends unknown[]>(step: (...args: A) => void, broken: () => void, after = BROKEN_AFTER): (...args: A) => void {
  let thrown = 0;
  return (...args) => {
    try {
      step(...args);
      thrown = 0;
    } catch (e) {
      thrown += 1;
      // the first and the last are enough: the ones between are the same words, sixty a second
      if (thrown === 1 || thrown === after) console.error(e);
      if (thrown === after) broken();
    }
  };
}
