import { WALK_TOGGLE_KEY } from '../input';

/** The Controls page of the menu, a row each: what the player does, and the keys and touch that do it. Every key of the game stands here (test/controls-list.test.ts). */
export const CONTROLS: readonly (readonly [string, string])[] = [
  ['Move', 'Arrows or WASD - the pad on a phone'],
  ['Slow walk', `${WALK_TOGGLE_KEY} to toggle - tilt the pad gently on a phone`],
  ['Run', 'Hold Shift - push the pad fully on a phone'],
  ['Jump', 'C - the jump button on a phone'],
  ['Act', 'Space, E, Z or Enter - the A button on a phone'],
  ['Close a window', 'Esc, X or Backspace - the B button on a phone'],
  ['Throw a stone', 'Hold X or Backspace and let go, Esc to keep it - the B button on a phone'],
  ['Bag', 'I'],
  ['Journal', 'J'],
  ['Level-up notice', 'P opens it while it shows'],
  ['Show current quest', 'Select the gold counter in the top left'],
  ['Menu', 'M, or Esc with no window open'],
];
