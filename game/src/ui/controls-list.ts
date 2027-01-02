import { TURN_LOG_KEY, WALK_TOGGLE_KEY } from '../input';

/** The Controls page of the menu, a row each: what the player does, and the keys and touch that do it. Every key of the game stands here (test/controls-list.test.ts). */
export const CONTROLS: readonly (readonly [string, string])[] = [
  ['Move', 'Arrows or WASD - the pad on a phone'],
  ['Slow walk', `${WALK_TOGGLE_KEY} to toggle - tilt the pad gently on a phone`],
  ['Run', 'Hold Shift - push the pad fully on a phone'],
  ['Jump', 'C - the jump button on a phone'],
  ['Act', 'Space, E, Z or Enter - the A button on a phone'],
  ['Turn log', `${TURN_LOG_KEY} while placing a log - the Turn log button on a phone`],
  ['Close a window', 'Esc, X or Backspace - the B button on a phone'],
  ['Throw a stone', 'Hold X or Backspace and let go, Esc to keep it - the B button on a phone'],
  ['Places on the bar', '1, 2, 3, 4, 5, 6, 7 or 8, also on the number pad - tap one on a phone. Food is eaten on a second press'],
  ['Fill a place', 'Drag a thing there from the bag, or press its number over the thing - drag it off or right click to empty it'],
  ['Bag', 'I'],
  ['Journal', 'J'],
  ['Level-up notice', 'P opens it while it shows'],
  ['Show current quest', 'Select the gold counter'],
  ['Menu', 'M, or Esc with no window open'],
];

/** The rows of the calm way (walkfeel.ts `WalkPace`) in place of the two of the brisk one. */
const CALM_ROWS: Readonly<Record<string, readonly [string, string]>> = {
  'Slow walk': ['Go faster', 'Hold Shift - push the pad fully on a phone; a run while a wolf hunts you'],
  Run: ['Brisk walk', `${WALK_TOGGLE_KEY} to toggle, and Shift then runs - Settings, Walk on a phone`],
};

/** The page's rows, `calm` where she walks the calm way. */
export function controlsFor(calm: boolean): readonly (readonly [string, string])[] {
  return calm ? CONTROLS.map((row) => CALM_ROWS[row[0]] ?? row) : CONTROLS;
}
