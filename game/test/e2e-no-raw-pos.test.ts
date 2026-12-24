/**
 * A recorder moves the player through `game/e2e/teleport.ts`, not by writing `session.pos` itself (README in game/e2e). Setting `pos`
 * alone leaves the drawn figure at the spawn: townsfolk, valley-bushes and the rig each met it on 20.12.
 *
 * This reads every script under game/e2e and refuses a `.pos = ` write that is not in the list below. The list is the writes that were
 * there when the rule came, each with its reason; it only ever shrinks. A new recorder calls `teleport(page, x, y)` (or builds its page
 * expression with `moveExpression`), and a line that has to stay is added here with a reason a reviewer can read.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, test } from 'vitest';
import { REPO_ROOT } from '../../tools/src/load';

const E2E = join(REPO_ROOT, 'game/e2e');
/** any assignment to a `.pos` (not `==`), so `s.pos = at;` is caught as well as `s.pos = [x, y]` */
const WRITE = /\.pos\s*=(?!=)/;

/** file (under game/e2e) -> how many writes it may hold, and why they stay. */
const ALLOWED: Record<string, { writes: number; why: string }> = {
  'camera.ts': { writes: 1, why: 'pos, saved place, world.bind in one eval, after the tile is chosen in the same eval' },
  'crossing.ts': { writes: 1, why: 'sets both sessions at the painted land\'s origin and calls world.placePlayer, its own hand-over' },
  'world.ts': { writes: 1, why: 'the same painted-origin placement as crossing.ts' },
  'fishing.ts': { writes: 1, why: 'a function of the rig injected into the page (moveTo), which cannot import; pos, at, facing, bind' },
  'hud.ts': { writes: 1, why: 'a function of the rig injected into the page (moveTo); pos, at, facing, bind' },
  'stealth.ts': { writes: 2, why: 'two functions of the rig injected into the page (a tile beside the stall, moveTo); pos, at, bind' },
  'tending.ts': { writes: 3, why: 'in-page rig: place (pos, at, facing, bind), and two re-syncs of pos from a kernel move that bind afterwards, not teleports' },
  'load.ts': { writes: 2, why: 'one guarded pos, at, bind to the start of a straight line; one re-sync of pos from the saved place after a pick-up, not a teleport' },
  'sea.ts': { writes: 2, why: 'pos, at, bind to the boarding tile, in a guarded eval' },
  'shop-interior.ts': { writes: 1, why: 'pos with world.placePlayer, which places body and figure (the shop door step)' },
  'preview-stutter.ts': { writes: 1, why: 'pos, saved place and world.placePlayer in a preview rig that reads the world by hand' },
  'preview-trunks.ts': { writes: 1, why: 'pos, saved place and body.place, then drawBody, in a preview rig that reads the figure back itself' },
  'stepwalk.ts': { writes: 1, why: 'pos then s.report, the kernel walk report, not a placement of the drawn figure' },
  'map.ts': { writes: 1, why: 'pos and saved place of a tile in the map corner, then s.seeAt(): the map reads the session, no figure is filmed' },
  'shop-stock.ts': { writes: 1, why: 'pos set to the tile a buy check needs (a kernel position, not a placement of the figure)' },
  'tree.ts': { writes: 1, why: 'pos and saved place before a reload (continueGame), which builds the figure anew' },
};

function scripts(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? scripts(path) : name.endsWith('.ts') ? [path] : [];
  });
}

describe('recorders move the player through teleport.ts', () => {
  const counts = new Map<string, number>();
  for (const path of scripts(E2E)) {
    const file = relative(E2E, path);
    if (file === 'teleport.ts') continue;
    const n = readFileSync(path, 'utf8').split('\n').filter((line) => WRITE.test(line)).length;
    if (n > 0) counts.set(file, n);
  }

  test('no script writes session.pos outside the list', () => {
    const extra = [...counts].filter(([file, n]) => n > (ALLOWED[file]?.writes ?? 0)).map(([file, n]) => `${file}: ${n} (allowed ${ALLOWED[file]?.writes ?? 0})`);
    expect(extra, 'use teleport(page, x, y) from game/e2e/teleport.ts, or moveExpression(x, y, facing) for a page expression').toEqual([]);
  });

  test('the list only shrinks: a listed file that holds fewer writes lowers its number', () => {
    const stale = Object.entries(ALLOWED).filter(([file, a]) => (counts.get(file) ?? 0) < a.writes).map(([file, a]) => `${file}: lists ${a.writes}, holds ${counts.get(file) ?? 0}`);
    expect(stale).toEqual([]);
  });

  test('every listed file gives a reason', () => {
    for (const [file, a] of Object.entries(ALLOWED)) expect(a.why.length, file).toBeGreaterThan(20);
  });
});
