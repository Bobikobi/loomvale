/**
 * A valley that stopped is never silent. Phaser asks for its next frame only once this one has returned, so one throw ends the loop with
 * nothing said and the last picture standing: the frame is caught here, and the first throw ends in words (ui/notice.ts). A frame that
 * passes costs nothing more. After a throw no frame runs again, should the engine ask for one.
 */
export function guardStep<A extends unknown[]>(step: (...args: A) => void, broken: () => void): (...args: A) => void {
  let stopped = false;
  return (...args) => {
    if (stopped) return;
    try {
      step(...args);
    } catch (e) {
      stopped = true;
      console.error(e);
      broken();
    }
  };
}
