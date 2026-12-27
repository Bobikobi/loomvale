/** One look at a playing effect, taken on a frame the page drew: the frame its sprite showed, and its age by the scene's clock. */
export interface Look {
  frame: number;
  age: number;
}

/**
 * What is wrong with the frames an effect of `count` frames, `ms` each, showed; '' when it stepped as its age asks. The scene's clock steps the effect, so a machine that
 * draws slowly shows few of its frames, and which ones says nothing: "3,4,5,6,7" went red twice on one run because the script began to look after the third frame.
 * Each look is held to its own age instead: the frame may not be ahead of it, nor behind what the look before already asked for (the look may come before the
 * scene's step on that page frame), and the frames never go back. A sprite that stands still, runs ahead or plays out of order fails at any pace.
 */
export function stepFault(looks: readonly Look[], count: number, ms: number): string {
  if (looks.length === 0) return 'it was never seen';
  const due = (age: number): number => Math.min(count - 1, Math.floor(age / ms));
  for (const [i, { frame, age }] of looks.entries()) {
    const before = looks[i - 1];
    if (!(frame >= 0 && frame < count)) return `frame ${frame} is not one of its ${count}`;
    if (before && frame < before.frame) return `frame ${frame} came after ${before.frame}`;
    if (frame > due(age)) return `frame ${frame} at ${Math.round(age)} ms, where ${due(age)} is due`;
    if (before && frame < due(before.age)) return `frame ${frame} at ${Math.round(age)} ms, and ${due(before.age)} was due a page frame before`;
  }
  return '';
}
