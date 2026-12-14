/**
 * The tile the opening shows the four walks on: one whose four neighbours are all open, so each direction can be walked and walked back,
 * the nearest to where she stands. A resource node's home (a keystone, a bush, a tree) is never part of it, ready or not: a gathered
 * node is open now and regrows on a clock (the keystone's respawn_ms is 10 s), so a tile picked while it lay open was closed again
 * under the walk to it, and she stood against the regrown stone (develop's red run 49314759833, "walking to the tile facing open ground
 * for the walk cycles at 7,7 timed out", the feet against the keystone at 7,7).
 *
 * Returned as the expression the page evaluates (`page.eval`), so the test can run the same text against a fake page.
 */
export function openGroundScript(from: readonly [number, number]): string {
  return `(() => {
      const w = __game.world, s = __game.session, m = __game.bundle.map;
      const homes = new Set(Object.values(__game.bundle.instances).filter((i) => i.kind === 'resource').map((i) => i.x + ',' + i.y));
      let best = null, bestD = 1e9;
      for (let y = 1; y < m.height - 1; y++) for (let x = 1; x < m.width - 1; x++) {
        const around = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];
        if (!around.every(([dx, dy]) => w.canWalk(s, x + dx, y + dy) && !homes.has((x + dx) + ',' + (y + dy)))) continue;
        const d = Math.abs(x - ${from[0]}) + Math.abs(y - ${from[1]});
        if (d < bestD) { bestD = d; best = [x, y]; }
      }
      return best;
    })()`;
}
