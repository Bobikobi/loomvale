import type * as Phaser from 'phaser';

export function frameTime(loop: Pick<Phaser.Core.TimeStep, 'rawDelta'>): number {
  return loop.rawDelta;
}
