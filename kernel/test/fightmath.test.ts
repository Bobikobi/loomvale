/** The arithmetic of a fight that content is held to (COMBAT 4.9), on the core's wolf. */
import { beforeAll, describe, expect, it } from 'vitest';
import { type Bundle, cycleHarm, cycleTicks, feltMs, handStrikeHarm, hitsToFell, moveHarm, windowsPerCycle } from '@game/kernel';
import { type FightWorld, fightCreature, fightPlayer, fightTick, hpCap } from '@game/kernel';
import { loadBundle } from '../../tools/test/helpers/world.js';
import { fightArena, playedState } from './fight-scripts.js';

let b: Bundle;
beforeAll(() => {
  b = loadBundle();
});

describe('fight arithmetic', () => {
  it('reads bare, tool-only and weapon hands without changing bare or weapon harm', () => {
    const params = structuredClone(b.params);
    params.combat.bare_base = 21;
    const bare = params.combat.bare_base;
    const tool = b.items['core/walking-staff']!;
    const weapon = { ...tool, weapon: { tempo: 'quick' as const, windup_ms: 300, reach: 1, harm: 32 } };
    expect(handStrikeHarm(params, undefined)).toBe(bare);
    expect(handStrikeHarm(params, tool)).toBe(23);
    expect(handStrikeHarm(params, weapon)).toBe(bare);
  });

  it('counts the wolf in hits of a starter hand', () => {
    const f = b.map.creatures!.kinds['core/wolf']!.fight!;
    expect(hitsToFell(b.params, f)).toBe(2);
  });

  it('takes a bite as a sixth of the bar and a lunge as a quarter', () => {
    const f = b.map.creatures!.kinds['core/wolf']!.fight!;
    const cap = b.params.hp_cap * 1000;
    expect(moveHarm(b.params, cap, f.moves[0]!)).toBe(Math.floor(cap / 6));
    expect(moveHarm(b.params, cap, f.moves[1]!)).toBe(Math.floor(cap / 4));
  });

  it('sums a pattern in ticks, harm and windows, all integers', () => {
    const f = b.map.creatures!.kinds['core/wolf']!.fight!;
    const p = f.patterns[0]!;
    expect(cycleTicks(b.params, f, p)).toBe(15 + 15 + 19);
    expect(windowsPerCycle(b.params, f, p)).toBe(3);
    for (const n of [cycleHarm(b.params, b.params.hp_cap * 1000, f, p), feltMs(b.params, f, p)]) expect(Number.isInteger(n)).toBe(true);
    expect(feltMs(b.params, f, p)).toBe(49 * b.params.wild.tick_ms);
  });

  it('never fells a foe whose pattern opens no window', () => {
    const f = structuredClone(b.map.creatures!.kinds['core/wolf']!.fight!);
    for (const m of f.moves) m.recover_ms = 100;
    expect(feltMs(b.params, f, f.patterns[0]!)).toBe(Number.POSITIVE_INFINITY);
  });
});

/**
 * G86: the thing in the hand slot is the strike. Weapon harm is unread (untestable while G35 refuses weapons), the
 * attributes' keys wait for the combat wave, and 'tech' is refused "not implemented"; only the hand is held here.
 * Rows: the floor ate a +5% tool bonus at bare_base 8 (rules audit 29.11), so the number now has to show.
 */
describe('G86: the tool in the hand shows', () => {
  /** The hand permilles whose floored harm does not rise above the bare base. */
  const hidden = (params: Bundle['params'], tool: Pick<ItemDefLike, 'tool'>): number[] => {
    const out: number[] = [];
    for (let permille = 1001; permille <= params.combat.tool_strike_permille; permille++) {
      const p = structuredClone(params);
      p.combat.tool_strike_permille = permille;
      if (handStrikeHarm(p, tool) <= p.combat.bare_base) out.push(permille);
    }
    return out;
  };
  type ItemDefLike = Parameters<typeof handStrikeHarm>[1] & object;

  it('gives the live tool strike more harm than the bare base', () => {
    const tool = b.items['core/walking-staff']!;
    expect(b.params.combat.tool_strike_permille).toBeGreaterThan(1000);
    expect(handStrikeHarm(b.params, tool)).toBeGreaterThan(b.params.combat.bare_base);
  });

  it('is red on a permille the floor eats (fixture: 1050 at bare_base 8)', () => {
    const fixture = structuredClone(b.params);
    fixture.combat.bare_base = 8;
    fixture.combat.tool_strike_permille = 1050;
    expect(handStrikeHarm(fixture, b.items['core/walking-staff']!)).toBe(fixture.combat.bare_base);
    expect(hidden(fixture, b.items['core/walking-staff']!)).toContain(1050);
  });

  it('lands the staff in the hand for more than the bare hand in a played fight', () => {
    const strike = (hand: string | undefined): number => {
      const bundle = fightArena(b);
      const state = playedState(bundle, 54986, [8, 7]);
      if (hand) state.player.worn.hand = hand; else delete state.player.worn.hand;
      const me = fightPlayer(bundle, state);
      me.state.player.at = [8, 7];
      me.state.player.hp = hpCap(bundle, me.state);
      me.state.player.fight = { foe: 'foe', since: 0 };
      me.facing = [0, 1];
      const foe = fightCreature(bundle, 'foe', 'core/wolf', [8, 8], ['bite']);
      foe.engaged = ['me']; foe.heed = 'me'; foe.facing = [0, -1];
      let world: FightWorld = { players: { me }, creatures: { foe } };
      let harm = 0;
      for (let tick = 0; tick <= 12 && harm === 0; tick++) {
        const r = fightTick(bundle, world, tick === 0 ? [{ player: 'me', tick, v: 'attack', dir: [0, 1] }] : [], tick);
        world = r.world;
        for (const e of r.events) if (e.e === 'hit' && e.by === 'player') harm = e.number;
      }
      return harm;
    };
    expect(strike(undefined)).toBeGreaterThan(0);
    expect(strike('core/walking-staff')).toBeGreaterThan(strike(undefined));
  });
});
