/**
 * The clothing route played on the kernel (tools/src/balance/clothing-route.ts; docs/design/CLOTHING_BALANCE.md 3):
 * the hide chain is added only to a copy of the world, the route reaches its three milestones in order, and the
 * minutes the balance page cites still hold, so a change to the chain, the hunt or the opening that moves them shows
 * here before the page goes stale.
 */
import { describe, expect, it } from 'vitest';
import { type RouteRun, formatRoute, playRoute, withHideChain } from '../src/balance/clothing-route';
import { loadWorld } from '../src/balance/world';

const MIN = 60_000;

describe('the clothing route', () => {
  const { bundle } = loadWorld();

  it('overlays the route recipes on a copy only: the world it was given is unchanged', () => {
    const before = JSON.stringify(bundle);
    const chained = withHideChain(bundle, 'found');
    expect(JSON.stringify(bundle)).toBe(before);
    expect(chained.recipes['core/hare-leather-shoes']?.known).toBe('start');
    // the content's chain waits behind the fight's gate; the copy opens it for the route and the content keeps it
    expect(chained.recipes['core/hare-leather-shoes']?.gate).toBeUndefined();
    expect(chained.recipes['core/tan-roe-leather']?.gate).toBeUndefined();
    expect(chained.recipes['core/scraped-hare-hide']).toBeUndefined();
    // the route keeps no copy of the tier-1 chain: the only recipes it adds are the three proposed tier-2 rows, with the solver's values
    const added = Object.keys(chained.recipes).filter((id) => !(id in bundle.recipes)).sort();
    expect(added).toEqual(['core/boiled-leather', 'core/boiled-leather-boots', 'core/boiled-leather-cap']);
    for (const id of added) expect(chained.values[id]).toBeGreaterThan(0);
    expect(chained.recipes['core/boiled-leather-cap']?.known).toBe('found');
    expect(bundle.recipes['core/hare-leather-shoes']).toMatchObject({ known: 'start', gate: 'combat' });
  });

  it('known from the start: first piece, kit and set in order, in the minutes the page cites', async () => {
    const run: RouteRun = await playRoute(bundle, 1, 'start');
    expect(run.failed).toBeUndefined();
    const [piece, kit, set] = run.milestones.map((m) => m.at / MIN);
    expect(run.milestones.map((m) => m.what)).toHaveLength(3);
    // CLOTHING_BALANCE 3, pinned to the tenth of a minute. Re-measured 12.12 on the bag grid (#1256): the route walks the real trips from a bare back (work stone, workbench, satchel, then the kit), so 4.9, 22.5 and 28.1 minutes passed; before the grid it was 4.9, 9.4 and 25.8: 4.9, 9.4 and 25.8 minutes passed from the morning after the opening on the painted valley V1 (the hand-drawn land, 05.12; the kit 9.3 before the roe and hare spots left their shared columns, 07.12; 4.9, 9.5 and 25.9 on the first painted valley) at the pace of the owner's pick c, 29.11 (364 ms a tile empty-handed; 4.5, 8.7 and 24.4 at the jog of 170 ms) (the pixel valley's walks were 4.4, 8.7 and 24.3; the page's re-measure of 28.11 gives both)
    // (the set passes a night: the route sets out only by day, the bank wolf walks the road after dark)
    const tenth = (ms: number) => Math.round(ms / MIN * 10) / 10;
    // 19.12 on small cells (DECISIONS 2026-12-19): 4.9, 22.2 and 27.7, a tenth of a minute sooner than on the old cells (4.9, 22.3, 27.8) (the cause is not traced to a trip: the thresholds were set to the same room as before)
    // 21.12, Maru stands one tile west of his door's step (public #1521): the walks to him change by a step or two, the night's wait comes sooner, so 4.9, 21.4 and 26.9 passed; the active minutes below are the same
    // 22.12, the nodes behind painted crowns moved (public #1553): the walks to the bushes and logs change, so 4.8, 21.2 and 26.7 passed
    // 22.12, the town sign left the stair (#1722): 4.8, 22.1 and 27.5. No walk is longer: the opening ends 6.9 s sooner and the route waits for morning in whole game hours (50 s), so it sets out at 06:53, not 06:02, and books one hour more of night; a start 6.9 s later gives the old numbers
    // 27.12, the arch is quarried by night (#2159): the opening ends the 10 s of that work later, so the wait for morning is a whole game hour shorter again and the numbers of #1553 are back
    // 02.01, Maru stands inside the town wall on 13,8: the wait for morning is a whole game hour longer, so the numbers of #1722 are back; the active minutes below are the same
    expect([piece, kit, set].map((m) => tenth(m! * MIN))).toEqual([4.8, 22.1, 27.5]);
    // and the same three as active play: passed minus the waits on nodes and the night, 4.1, 12.1 and 17.2 on the grid (4.1, 8.2 and 14.6 before it) on V1 (4.1, 8.3 and 14.8 on the first painted valley) at the pick c pace (3.6, 7.5 and 13.2 at the jog; 13.1 before the faster return of #963)
    const active = run.milestones.map((m) => tenth(m.at - m.split.wait - m.split.night));
    // 19.12 on small cells: 4.1, 11.7 and 16.8 (the kit a tenth sooner); 20.12 the kit's active minutes are 11.8 (the owner's yes, DECISIONS 2026-12-20: the second piece moves from 11.7 to 11.8)
    // 22.12, the nodes behind painted crowns moved (public #1553): 4, 11.5 and 16.5
    expect(active).toEqual([4, 11.5, 16.5]);
    expect(formatRoute([run])).toContain('first set worn');
  }, 60_000);

  it('dug up: the set waits for its scraps and comes later than when known', async () => {
    const run = await playRoute(bundle, 16, 'found');
    expect(run.failed).toBeUndefined();
    expect(run.digs).toBeGreaterThan(0);
    const set = run.milestones[run.milestones.length - 1]!;
    expect(set.split.dig).toBeGreaterThan(0);
    // seed 16 digs 10 times: 47.3 minutes on the bag grid (#1256; 29.1 before it) and 29.1 minutes on V1 at the pace of pick c (29.3 on the first painted valley; 28.6 at the jog of 170 ms; 28.5 before the faster return of #963) passed (39.8 before the dig rule landed: a scrap of a recipe already known is
    // skipped and its chance goes to the other rows, so the set comes sooner). The page's median over seeds 1 to 20 is
    // not pinned here: twenty found runs take minutes of wall time; `clothing-route-cli.ts --found --seeds 1,...,20` reproduces it.
    // 47.4 on small cells (19.12, DECISIONS 2026-12-19; 47.5 on the old cells)
    // 21.12, Maru one tile west (public #1521): 45.7 passed
    // 22.12, the nodes behind painted crowns moved (public #1553): 45.4 passed
    // 22.12, the town sign left the stair (#1722): 47.2 passed, the same whole-hour wait as in the test above (the later start waits 106 s more for the rubble to refill)
    // 27.12, the arch is quarried by night (#2159): 45.6 passed, the whole-hour wait of the test above the other way
    // 02.01, Maru inside the town wall: 47.2 passed, the whole-hour wait of the test above
    expect(Math.round(set.at / MIN * 10) / 10).toBe(47.2);
  }, 120_000);
});
