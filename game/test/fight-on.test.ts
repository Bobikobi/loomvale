import { beforeAll, describe, expect, it } from 'vitest';
import { type Bundle, type PublicState, fightTick, hazardsOf, hpCap, newState, windowOpen } from '@game/kernel';
import { loadBundle } from '../../tools/test/helpers/world.js';
import { FightOn } from '../src/fight-on';

let base: Bundle;
beforeAll(() => { base = loadBundle(); });

const WOLF = 'core/ruins-wolf';
/** the first tick whose window is open for the wolf, found from the kernel's own clock */
function night(b: Bundle): number {
  const h = hazardsOf(b).find((x) => x.id === WOLF)!;
  for (let t = 0; t < 48 * 3_600_000; t += 60_000) if (windowOpen(b, h, t)) return t;
  throw new Error('no night');
}
/** her state standing under the wolf, facing it */
function beside(b: Bundle): PublicState {
  const s = newState(b, 7);
  s.player.race = 'core/human';
  s.player.at = [21, 13];
  s.player.hp = hpCap(b, s);
  const { seed: _seed, ...pub } = s;
  return pub as PublicState;
}
/** runs the host for `ms` of game time from `from`, striking at the start and every 900 ms */
function run(host: FightOn, pub: PublicState, from: number, ms: number, strikes: boolean) {
  const events = [];
  // a first frame lets the host read the state and the clock, as the scene's frames do before any press
  host.frame(pub, from - 100);
  for (let t = from; t < from + ms; t += 100) {
    if (strikes && (t - from) % 900 === 0) host.strike([0, -1]);
    events.push(...host.frame(pub, t));
  }
  return events;
}

describe('the valley fight (#1375)', () => {
  it('the content switch is on', () => {
    expect(base.params.combat.enabled).toBe(1);
  });

  it('with the switch at 0: no fight event ever, the world is never made, the kernel tick is a no-op', () => {
    const b = structuredClone(base);
    b.params.combat.enabled = 0;
    const host = new FightOn(b);
    const pub = beside(b);
    expect(host.strike([0, -1])).toBe(false);
    expect(run(host, pub, night(b), 6000, true)).toEqual([]);
    expect(host.fighting).toBe(false);
    expect(fightTick(b, { players: {}, creatures: {} }, [], 1).events).toEqual([]);
  });

  it('on: a strike in reach lands on the wolf, and a bite lands on her, through the fight only', () => {
    const b = structuredClone(base);
    const host = new FightOn(b);
    const pub = beside(b);
    const hp = pub.player.hp;
    const bite = b.params.hazard.predator.bite_pct;
    const events = run(host, pub, night(b), 12_000, true);
    const landed = events.filter((e) => e.e === 'hit' && e.striker.side === 'player' && e.struck.side === 'foe');
    const bitten = events.filter((e) => e.e === 'hit' && e.striker.side === 'foe');
    expect(landed.length).toBeGreaterThan(0);
    expect(bitten.length).toBeGreaterThan(0);
    // the session's own state was only read: her saved health is what it was
    expect(pub.player.hp).toBe(hp);
    expect(pub.player.fight).toBeNull();
    // while the fight runs, the hazard's own bite is off; it comes back when the fight is given up
    expect(b.params.hazard.predator.bite_pct).toBe(0);
    host.frame({ ...pub, player: { ...pub.player, at: [1, 1] } }, night(b) + 13_000);
    expect(host.fighting).toBe(false);
    expect(b.params.hazard.predator.bite_pct).toBe(bite);
  });
});
