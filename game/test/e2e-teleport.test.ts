/**
 * The recorders' one teleport (game/e2e/teleport.ts): it throws when the drawn figure is not where the world says she is. A fake page
 * answers the two expressions the helper sends: the move and the read-back.
 */
import { describe, expect, test } from 'vitest';
import { type DrawnFigure, drawnProblem, teleport } from '../e2e/teleport';

const at = (x: number, y: number, over: Partial<DrawnFigure> = {}): DrawnFigure => ({ pos: [x, y], tile: [x, y], screen: [400, 300], view: [1440, 900], ...over });

/** A page whose figure is drawn as the list says, one reading a look (the last repeats). */
function fakePage(readings: DrawnFigure[]): { eval: <T>(e: string) => Promise<T>; moves: string[] } {
  const moves: string[] = [];
  let i = 0;
  return {
    moves,
    eval: async <T>(e: string): Promise<T> => {
      if (e.includes('is not built yet')) return undefined as T;
      if (e.includes('s.pos = [')) {
        moves.push(e);
        return undefined as T;
      }
      return readings[Math.min(i++, readings.length - 1)] as T;
    },
  };
}

describe('teleport', () => {
  test('sets pos and the saved place, binds the world, and returns the drawn screen position', async () => {
    const page = fakePage([at(12, 7, { screen: [720, 450] }), at(12, 7, { screen: [720, 450] })]);
    expect(await teleport(page, 12, 7, { wait: 1 })).toEqual([720, 450]);
    expect(page.moves[0]).toContain('s.pos = [12, 7]');
    expect(page.moves[0]).toContain('s.state.player.at = [12, 7]');
    expect(page.moves[0]).toContain('g.world.bind(s)');
  });

  test('throws when the sprite stays where the last walk left it (the three recorders\' fault)', async () => {
    const stale = at(12, 7, { tile: [3, 3] });
    await expect(teleport(fakePage([stale]), 12, 7, { tries: 3, wait: 1 })).rejects.toThrow(/drawn on tile 3,3, the world says 12,7/);
  });

  test('waits for the sprite to catch up: a late draw passes', async () => {
    const page = fakePage([at(12, 7, { tile: [3, 3] }), at(12, 7, { tile: [3, 3] }), at(12, 7), at(12, 7)]);
    expect(await teleport(page, 12, 7, { tries: 5, wait: 1 })).toEqual([400, 300]);
  });

  test('waits for the camera: a figure still moving on screen is not returned', async () => {
    const page = fakePage([at(12, 7, { screen: [600, 450] }), at(12, 7, { screen: [660, 450] }), at(12, 7, { screen: [720, 450] }), at(12, 7, { screen: [720, 450] })]);
    expect(await teleport(page, 12, 7, { tries: 6, wait: 1 })).toEqual([720, 450]);
    await expect(teleport(fakePage([at(12, 7, { screen: [1, 1] }), at(12, 7, { screen: [2, 2] }), at(12, 7, { screen: [3, 3] })]), 12, 7, { tries: 3, wait: 1 })).rejects.toThrow(/still moving/);
  });

  test('throws when the session itself is not at the tile', async () => {
    await expect(teleport(fakePage([at(12, 7, { pos: [3, 3] })]), 12, 7, { tries: 1, wait: 1 })).rejects.toThrow(/session stands at 3,3/);
  });

  test('throws when the figure is drawn outside the frame', async () => {
    await expect(teleport(fakePage([at(12, 7, { screen: [-40, 300] })]), 12, 7, { tries: 1, wait: 1 })).rejects.toThrow(/outside the 1440x900 window/);
  });
});

describe('drawnProblem', () => {
  test('is undefined for a figure on its tile and in the frame', () => {
    expect(drawnProblem(at(5, 5), 5, 5)).toBeUndefined();
  });
});
