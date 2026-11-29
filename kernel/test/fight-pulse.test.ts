/** The one fight pulse dial: millisecond durations keep one hand-built fight's order and results at 10, 20 and 30 Hz. */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  type Bundle, type FightInput, type FightWorld, fightCreature, fightPlayer, fightTick, hpCap,
} from '@game/kernel';
import { loadBundle } from '../../tools/test/helpers/world.js';
import { fightArena, playedState } from './fight-scripts.js';

const FOE = 'foe';
const rates = [100, 50, 33] as const;

interface Run {
  outcomes: { at: number; e: string; kind: string; number: number }[];
  phases: { phase: string; at: number }[];
  foeHealth: number;
  playerHealth: number[];
}

let base: Bundle;
beforeAll(() => { base = fightArena(loadBundle()); });

function run(tickMs: number): Run {
  const b = structuredClone(base);
  b.params.wild.tick_ms = tickMs;
  const w: FightWorld = { players: {}, creatures: {} };
  const add = (id: string, at: [number, number], facing: [number, number]) => {
    const p = fightPlayer(b, playedState(b, 54900 + Object.keys(w.players).length, at));
    p.state.player.at = at;
    p.state.player.hp = hpCap(b, p.state);
    p.state.player.fight = { foe: FOE, since: 0 };
    p.facing = facing;
    w.players[id] = p;
  };
  add('striker', [8, 7], [0, 1]);
  add('guard', [8, 9], [0, -1]);
  add('dodger', [8, 9], [0, -1]);
  const foe = fightCreature(b, FOE, 'core/wolf', [8, 8], ['bite']);
  foe.health = 64;
  foe.engaged = ['striker', 'guard', 'dodger'];
  foe.heed = 'guard';
  foe.facing = [0, 1];
  w.creatures[FOE] = foe;

  const opening: FightInput[] = [
    { player: 'striker', tick: 0, v: 'attack', dir: [0, 1] },
    { player: 'guard', tick: 0, v: 'guard', dir: [0, -1] },
  ];
  const dodgeTick = Math.floor(300 / tickMs);
  let world = w;
  const outcomes: Run['outcomes'] = [], phases: Run['phases'] = [];
  let phase = foe.phase;
  for (let tick = 0; tick * tickMs <= 1700; tick++) {
    const inputs: FightInput[] = tick === 0 ? opening : tick === dodgeTick
      ? [{ player: 'dodger', tick, v: 'dodge', dir: [0, 1] }]
      : [];
    const result = fightTick(b, world, inputs, tick);
    world = result.world;
    for (const event of result.events) {
      if (event.e === 'hit' || event.e === 'fight_guard' || event.e === 'fight_dodge') {
        // A dodge is known when the active window closes; the event is emitted on that window's last pulse.
        const at = event.e === 'fight_dodge' ? (tick + 1) * tickMs : tick * tickMs;
        outcomes.push({ at, e: event.e, kind: event.kind, number: event.number });
      }
    }
    const next = world.creatures[FOE]!.phase;
    if (next !== phase) { phases.push({ phase: next, at: tick * tickMs }); phase = next; }
  }
  return {
    outcomes,
    phases,
    foeHealth: world.creatures[FOE]!.health,
    playerHealth: Object.values(world.players).map((p) => p.state.player.hp),
  };
}

describe('the fight pulse is one dial', () => {
  it('keeps a strike, one foe move, a guard and a dodge at 100, 50 and 33 ms', () => {
    const runs = new Map(rates.map((rate) => [rate, run(rate)]));
    const baseline = runs.get(100)!;
    const largestMoves: { rate: number; ms: number }[] = [];
    expect(baseline.outcomes.map(({ e, kind, number }) => ({ e, kind, number }))).toEqual([
      { e: 'hit', kind: 'attack', number: 16 },
      { e: 'fight_guard', kind: 'guard', number: 0 },
      { e: 'fight_dodge', kind: 'dodge', number: 0 },
    ]);
    for (const rate of rates) {
      const result = runs.get(rate)!;
      expect(result.outcomes.map(({ e, kind, number }) => ({ e, kind, number }))).toEqual(
        baseline.outcomes.map(({ e, kind, number }) => ({ e, kind, number })),
      );
      expect(result.foeHealth).toBe(baseline.foeHealth);
      expect(result.playerHealth).toEqual(baseline.playerHealth);
      const moments = [...result.outcomes.map((e) => e.at), ...result.phases.slice(0, 4).map((p) => p.at)];
      const ideals = [300, 500, 700, 0, 500, 700, 1500];
      const moves = moments.map((at, i) => Math.abs(at - ideals[i]!));
      const largest = Math.max(...moves);
      expect(largest, `${rate} ms pulse: bare_windup_ms, windup_ms, active_ms or recover_ms moved too far`).toBeLessThanOrEqual(rate);
      largestMoves.push({ rate, ms: largest });
      process.stdout.write(`fight pulse ${rate} ms: largest move ${largest} ms; moments ${moments.join(',')}\n`);
    }
    expect(largestMoves).toEqual([{ rate: 100, ms: 0 }, { rate: 50, ms: 0 }, { rate: 33, ms: 30 }]);
  });
});

/**
 * G78: a fight is real time and the server runs it on its tick. Nothing waits for a player's turn: with no input at
 * all the foe still winds up, strikes and recovers, and no record of the fight carries a turn gate. The probes take the
 * tick function as an argument so a fixture that adds a turn gate can be shown to fail them.
 */
describe('G78: no state field waits for a player turn', () => {
  type Tick = typeof fightTick;
  const GATE = /^(turn|.*Turn|await.*|waitingFor.*|.*Gate)$/;
  const gateKeys = (o: unknown, path = ''): string[] => {
    if (typeof o !== 'object' || o === null) return [];
    return Object.entries(o).flatMap(([k, v]) => [...(GATE.test(k) ? [`${path}${k}`] : []), ...gateKeys(v, `${path}${k}.`)]);
  };
  function idleFight(tickFn: Tick): { phases: string[]; hp: number; keys: string[] } {
    const b = structuredClone(base);
    const w: FightWorld = { players: {}, creatures: {} };
    const p = fightPlayer(b, playedState(b, 54978, [8, 7]));
    p.state.player.at = [8, 7];
    p.state.player.hp = hpCap(b, p.state);
    p.state.player.fight = { foe: FOE, since: 0 };
    w.players.me = p;
    const foe = fightCreature(b, FOE, 'core/wolf', [8, 8], ['bite']);
    foe.engaged = ['me']; foe.heed = 'me'; foe.facing = [0, -1];
    w.creatures[FOE] = foe;
    const start = p.state.player.hp;
    const phases: string[] = [foe.phase];
    let world = w;
    const keys = new Set<string>();
    for (let tick = 0; tick <= Math.ceil(2000 / b.params.wild.tick_ms); tick++) {
      world = tickFn(b, world, [], tick).world;
      for (const k of [...gateKeys(world.players), ...gateKeys(world.creatures)]) keys.add(k);
      const ph = world.creatures[FOE]!.phase;
      if (ph !== phases[phases.length - 1]) phases.push(ph);
    }
    return { phases, hp: start - world.players.me!.state.player.hp, keys: [...keys] };
  }

  it('runs the foe through wind-up, strike and recovery with no input, and the bite lands', () => {
    const r = idleFight(fightTick);
    expect(r.phases).toEqual(expect.arrayContaining(['windup', 'active', 'recovery']));
    expect(r.hp).toBeGreaterThan(0);
    expect(r.keys).toEqual([]);
  });

  it('fails a fixture that waits for a player input before it advances', () => {
    const gated: Tick = (b, world, inputs, tick) => inputs.length === 0 ? { world, events: [] } : fightTick(b, world, inputs, tick);
    const r = idleFight(gated);
    expect(r.phases).toEqual(['idle']);
    expect(r.hp).toBe(0);
  });

  it('names a turn field on a fight record (fixture: a creature that carries `turn`)', () => {
    const gated: Tick = (b, world, inputs, tick) => {
      const next = fightTick(b, world, inputs, tick).world;
      return { world: { ...next, creatures: Object.fromEntries(Object.entries(next.creatures).map(([id, c]) => [id, { ...c, turn: 'me' }])) }, events: [] };
    };
    expect(idleFight(gated).keys).toEqual(['foe.turn']);
  });
});
