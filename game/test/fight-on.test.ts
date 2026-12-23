import { beforeAll, describe, expect, it } from 'vitest';
import { type Bundle, type PublicState, fightTick, hazardsOf, hpCap, newState, windowOpen } from '@game/kernel';
import { loadBundle } from '../../tools/test/helpers/world.js';
import { FightOn, STRUCK_MS } from '../src/fight-on';

let base: Bundle;
beforeAll(() => { base = loadBundle(); });

const WOLF = 'core/ruins-wolf';
/** the first tick whose window is open for the wolf, found from the kernel's own clock */
function night(b: Bundle): number {
  const h = hazardsOf(b).find((x) => x.id === WOLF)!;
  for (let t = 0; t < 48 * 3_600_000; t += 60_000) if (windowOpen(b, h, t)) return t;
  throw new Error('no night');
}
/** her state standing on the tile under the wolf's den, wherever the map lays it, facing it */
function beside(b: Bundle): PublicState {
  const s = newState(b, 7);
  s.player.race = 'core/human';
  const den = hazardsOf(b).find((x) => x.id === WOLF)!.rect;
  s.player.at = [den.x, den.y + 1];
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

  it('her own strike counts as her fight for a while, and no longer: the copy engaged by itself is not one', () => {
    const b = structuredClone(base);
    const host = new FightOn(b);
    const pub = beside(b);
    const t0 = night(b);
    host.frame(pub, t0 - 100);
    expect(host.attacking(t0)).toBe(false);
    host.strike([0, -1]);
    host.frame(pub, t0);
    expect(host.attacking(t0)).toBe(true);
    host.frame(pub, t0 + STRUCK_MS);
    expect(host.foe).toBeDefined();
    expect(host.attacking(t0 + STRUCK_MS)).toBe(false);
    host.dispose();
  });

  it('on: a strike in reach lands on the wolf; the wolf\'s own bite is neither applied nor shown, and the hazard bite stays on', () => {
    const b = structuredClone(base);
    const host = new FightOn(b);
    const pub = beside(b);
    const hp = pub.player.hp;
    const bite = b.params.hazard.predator.bite_pct;
    // read the night first: a wolf that falls shuts its hazard on this bundle, so the clock cannot be found after
    const t0 = night(b);
    const events = run(host, pub, t0, 12_000, true);
    const landed = events.filter((e) => e.e === 'hit' && e.striker.side === 'player' && e.struck.side === 'foe');
    expect(landed.length).toBeGreaterThan(0);
    // nothing of the wolf's side reaches the screen: no bite of the fight's, no hurt of hers
    expect(events.filter((e) => ('striker' in e && e.striker.side === 'foe') || e.e === 'hurt' || e.e === 'fall')).toEqual([]);
    // the session's own state was only read, and the hazard's own bite is untouched all along
    expect(pub.player.hp).toBe(hp);
    expect(pub.player.fight).toBeNull();
    expect(b.params.hazard.predator.bite_pct).toBe(bite);
    // she leaves its reach: the world is given up
    host.frame({ ...pub, player: { ...pub.player, at: [1, 1] } }, t0 + 13_000);
    expect(host.fighting).toBe(false);
    expect(b.params.hazard.predator.bite_pct).toBe(bite);
  });
});
