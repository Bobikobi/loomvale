/** The fight's ring: one, under the foe she would hit, while the fight runs, and gone within two seconds of its end. */
import { beforeAll, describe, expect, test, vi } from 'vitest';
import { type Bundle, type PublicState, hazardsOf, hpCap, newState, windowOpen } from '@game/kernel';
import { loadBundle } from '../../tools/test/helpers/world';
import { FightOn } from '../src/fight-on';
import { WorldScene } from '../src/scenes/world';
import { RING, type RingAt } from '../src/target-ring';

vi.mock('phaser', () => {
  const stub: unknown = new Proxy(class {}, {
    get: (target, key) => key === 'then' ? undefined : key === 'prototype' ? target.prototype : stub,
    apply: () => stub,
  });
  return new Proxy({ default: stub } as Record<string | symbol, unknown>, {
    get: (target, key) => key === 'then' ? undefined : (target[key] ?? stub),
    has: () => true,
  });
});

const WOLF = 'core/ruins-wolf';
let b: Bundle;
beforeAll(() => {
  b = loadBundle();
});

/** her state on the tile under the wolf's den, and the first tick at which the wolf is awake */
function atTheDen(bundle: Bundle): { pub: PublicState; night: number } {
  const s = newState(bundle, 7);
  s.player.race = 'core/human';
  const hazard = hazardsOf(bundle).find((x) => x.id === WOLF)!;
  s.player.at = [hazard.rect.x, hazard.rect.y + 1];
  s.player.hp = hpCap(bundle, s);
  const { seed: _seed, ...pub } = s;
  let night = 0;
  while (!windowOpen(bundle, hazard, night)) night += 60_000;
  return { pub: pub as PublicState, night };
}

/** A scene with her, one wolf and a ring that only writes down what it is told. */
function scene(bundle: Bundle, fight: FightOn) {
  const shown: (readonly RingAt[])[] = [];
  const rings = { fight: false, at: [] as readonly RingAt[], show(at: readonly RingAt[]) { this.at = at; shown.push(at); }, hide() { this.at = []; }, prepare: vi.fn() };
  const world = Object.assign(Object.create(WorldScene.prototype) as { drawRings(s: object): void }, {
    b: bundle,
    fightOn: fight,
    rings,
    player: { visible: true, x: 0, y: 0 },
    falling: false,
    entering: false,
    night: 1,
    time: { now: 0 },
    cameras: { main: { worldView: { contains: () => true } } },
    hazards: [{ kind: 'predator', rule: hazardsOf(bundle).find((x) => x.id === WOLF)!, spr: { x: 100, y: 80, visible: true } }],
  });
  return { world, rings };
}

describe('the fight’s ring', () => {
  test('outside a fight nothing is drawn, and the pictures are made while a wolf that can hunt is in view', () => {
    const bundle = structuredClone(b);
    const { pub, night } = atTheDen(bundle);
    const { world, rings } = scene(bundle, new FightOn(bundle));
    world.drawRings({ state: pub, tick: night });
    expect(rings.at).toEqual([]);
    expect(rings.fight).toBe(false);
    expect(rings.prepare).toHaveBeenCalled();
  });

  test('a swing at the wolf draws one ring, under the wolf; two seconds after the last swing there is none', () => {
    const bundle = structuredClone(b);
    const { pub, night } = atTheDen(bundle);
    const fight = new FightOn(bundle);
    const { world, rings } = scene(bundle, fight);
    fight.frame(pub, night - 100);
    expect(fight.strike([0, -1])).toBe(true);
    fight.frame(pub, night);
    world.drawRings({ state: pub, tick: night });
    expect(rings.at).toEqual([{ x: 100, y: 79, wide: RING.creature }]);
    // in its leap the body rides 5 over the ground and the ring stays down
    const wolf = (world as unknown as { hazards: { spr: { y: number }; art?: { lift: number; sunk: number } }[] }).hazards[0]!;
    wolf.spr.y = 75;
    wolf.art = { lift: 5, sunk: 0 };
    world.drawRings({ state: pub, tick: night });
    expect(rings.at).toEqual([{ x: 100, y: 79, wide: RING.creature }]);
    // the swing is timed by the frame it was pressed on, 100 ms before this one
    world.drawRings({ state: pub, tick: night - 100 + 1_999 });
    expect(rings.at).toHaveLength(1);
    world.drawRings({ state: pub, tick: night - 100 + 2_000 });
    expect(rings.at).toEqual([]);
    fight.dispose();
  });

  test('a wolf that hunts her keeps the ring with no swing, and a wolf that is gone has none', () => {
    const bundle = structuredClone(b);
    const { pub, night } = atTheDen(bundle);
    const fight = new FightOn(bundle);
    const { world, rings } = scene(bundle, fight);
    fight.frame(pub, night - 100);
    expect(fight.strike([0, -1])).toBe(true);
    fight.frame(pub, night);
    const hunted = structuredClone(pub);
    hunted.player.chase = { hazard: WOLF } as PublicState['player']['chase'];
    world.drawRings({ state: hunted, tick: night + 8_000 });
    expect(rings.at).toHaveLength(1);
    (world as unknown as { hazards: { spr: { visible: boolean } }[] }).hazards[0]!.spr.visible = false;
    world.drawRings({ state: hunted, tick: night + 8_000 });
    expect(rings.at).toEqual([]);
    fight.dispose();
  });
});
