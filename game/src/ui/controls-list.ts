import { WALK_TOGGLE_KEY } from '../input';
import type { WalkPace } from '../walkfeel';

/** The Controls page of the menu, a row each: what the player does, and the keys and touch that do it. Every key of the game stands here (test/controls-list.test.ts). */
export const CONTROLS: readonly (readonly [string, string])[] = [
  ['Move', 'Arrows or WASD - the pad on a phone'],
  ['Slow walk', `${WALK_TOGGLE_KEY} to toggle - tilt the pad gently on a phone`],
  ['Run', 'Hold Shift - push the pad fully on a phone'],
  ['Jump', 'C - the jump button on a phone'],
  ['Act (A)', 'Space, E, Z or Enter - the A button'],
  ['Back (B)', 'Esc, X or Backspace - the B button'],
  ['Bag', 'I'],
  ['Journal', 'J'],
  ['Level-up notice', 'P opens it while it shows'],
  ['Show current quest', 'Select the gold counter in the top left'],
  ['Menu', 'M'],
];

/** The rows of the calm way (walkfeel.ts `WalkPace`) in place of the two of the brisk one. */
const CALM_ROWS: Readonly<Record<string, readonly [string, string]>> = {
  'Slow walk': ['Go faster', 'Hold Shift - push the pad fully on a phone; a run while a wolf hunts you'],
  Run: ['Brisk walk', `${WALK_TOGGLE_KEY} to toggle, and Shift then runs - Settings, Walk on a phone`],
};

/** The page's rows for the pace the player walks at. */
export function controlsFor(pace: WalkPace | undefined): readonly (readonly [string, string])[] {
  return pace === 'calm' ? CONTROLS.map((row) => CALM_ROWS[row[0]] ?? row) : CONTROLS;
}
