import type * as Phaser from 'phaser';

type Loop = Phaser.Game['loop'];

const samples = new WeakMap<Loop, { ms: number }>();

function elapsedSinceStep(loop: Pick<Loop, 'fpsLimit' | 'now' | 'rawDelta'>, previous: number): number {
  return loop.fpsLimit > 0 ? Math.max(0, loop.now - previous) : loop.rawDelta;
}

/** The time since the game's own last step. The frame report keeps the screen's intervals: it carries no cap to judge a step by. */
export function frameTime(loop: Loop): number {
  return samples.get(loop)?.ms ?? loop.rawDelta;
}

export function watchFrameTime({ loop, events }: Pick<Phaser.Game, 'loop' | 'events'>): void {
  const sample = { ms: loop.rawDelta };
  samples.set(loop, sample);
  let previous = loop.now;
  let start: number | undefined;
  let raf: FrameRequestCallback | undefined;

  const reset = () => {
    previous = window.performance.now();
    start = loop.startTime;
    raf = loop.raf.callback;
  };
  events.on('focus', reset);
  events.on('resume', reset);
  events.on('prestep', () => {
    // A fresh start seeds the clock. A new RAF callback on wake or a cap change drops the gap.
    if (start !== loop.startTime) previous = loop.startTime;
    else if (raf !== loop.raf.callback) previous = loop.now;

    sample.ms = elapsedSinceStep(loop, previous);
    previous = loop.now;
    start = loop.startTime;
    raf = loop.raf.callback;
  });
}
