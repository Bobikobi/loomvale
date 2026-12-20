/**
 * The one way a recorder puts the player somewhere. Setting `session.pos` alone moves what the checks read and leaves the drawn
 * figure where the last walk left it (three recorders met this on 20.12: townsfolk, valley-bushes and the rig). The game's own
 * order, as `camera.ts` has it: `pos`, then the saved `state.player.at`, then `world.bind(session)`. The helper then reads the
 * drawn sprite back and throws when it does not stand where the world says she is.
 */

/** What the page says about the figure after a move. `tile` is the sprite's tile from its world position, `screen` its feet in CSS px. */
export interface DrawnFigure {
  /** the session's place */
  pos: [number, number];
  /** the tile under the drawn sprite's feet */
  tile: [number, number];
  /** the sprite's feet on the screen, CSS px */
  screen: [number, number];
  /** the canvas size, CSS px */
  view: [number, number];
}

/** The part of a page the helper needs (the e2e driver's `Page` has it). */
export interface Evaluator {
  eval<T = unknown>(expression: string): Promise<T>;
}

/** A world tile is 16 world px (the sprite's unit, `T` in game/src/config.ts); the body stands 8 above the sprite's feet row. */
const TILE_PX = 16;

/** Why the drawn figure is not at (x, y), or undefined when it is: the sprite on the tile asked for and inside the frame. */
export function drawnProblem(r: DrawnFigure, x: number, y: number): string | undefined {
  if (r.pos[0] !== x || r.pos[1] !== y) return `the session stands at ${r.pos.join(',')}, not ${x},${y}`;
  if (r.tile[0] !== x || r.tile[1] !== y) return `the figure is drawn on tile ${r.tile.join(',')}, the world says ${x},${y}`;
  const [sx, sy] = r.screen;
  if (sx < 0 || sy < 0 || sx > r.view[0] || sy > r.view[1]) return `the figure is drawn at ${sx.toFixed(0)},${sy.toFixed(0)} on screen, outside the ${r.view.join('x')} frame`;
  return undefined;
}

const MOVE = (x: number, y: number): string => `(() => {
  const g = window.__game, s = g.session;
  s.pos = [${x}, ${y}];
  s.state.player.at = [${x}, ${y}];
  g.world.bind(s);
})()`;

const READ = `(() => {
  const g = window.__game, w = g.world, c = w.cameras.main, p = w.player, v = c.worldView;
  return {
    pos: [...g.session.pos],
    tile: [Math.floor(p.x / ${TILE_PX}), Math.floor((p.y - ${TILE_PX / 2}) / ${TILE_PX})],
    screen: [(p.x - v.x) * c.zoom, (p.y - v.y) * c.zoom],
    view: [window.innerWidth, window.innerHeight],
  };
})()`;

/**
 * Puts the player on tile (x, y) the way the game does, waits for the sprite to be drawn there and returns where it stands on the
 * screen (CSS px). Throws, naming what differs, when after `tries` looks (`wait` ms apart) the figure is still drawn elsewhere.
 */
export async function teleport(page: Evaluator, x: number, y: number, opts: { tries?: number; wait?: number } = {}): Promise<[number, number]> {
  const { tries = 40, wait = 50 } = opts;
  await page.eval(MOVE(x, y));
  let problem: string | undefined;
  let last: DrawnFigure | undefined;
  for (let i = 0; i < tries; i++) {
    await new Promise<void>((ok) => setTimeout(ok, wait));
    last = await page.eval<DrawnFigure>(READ);
    problem = drawnProblem(last, x, y);
    if (problem === undefined) return last.screen;
  }
  throw new Error(`teleport to ${x},${y}: ${problem} (after ${tries} looks ${wait} ms apart)`);
}
