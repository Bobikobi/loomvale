import { LEGACY_STARTERS, newState, step, type Bundle, type OpeningUpload, type Seed, type State, type Tile } from '@game/kernel';
import { goldRowsOf, type BookedStep } from '../../src';

export function torchWalk(base: Bundle, seed: Seed, kernel: string) {
  const starter = 'core/forager';
  const pocket = LEGACY_STARTERS[starter]!.pocket;
  const torch = 'core/torch';
  const outside: Tile = [2, 2];
  const town: Tile = [3, 2];
  const townTile = Object.keys(base.map.legend).find((tile) => base.map.legend[tile]!.tag === 'town')!;
  const fire = { id: 'test/fire', fire: true, sprite: 'core/base-kit:props/campfire_unlit', x: 2, y: 1, w: 1, h: 1, solid: false } as const;
  const bundle: Bundle = {
    ...base,
    map: { ...base.map, width: 6, height: 5, ground: ['......', '......', `...${townTile}..`, '......', '......'], slots: [], props: [fire] },
    pockets: { ...base.pockets, [pocket]: { ...base.pockets[pocket]!, wake: { x: 2, y: 2 }, ground: [{ item: torch, qty: 1 }, { item: 'core/log', qty: 1 }] } },
  };
  const log: OpeningUpload['log'] = [
    { a: { t: 'start', starter, name: 'Tess' }, tick: 0 },
    { a: { t: 'feed', fire: fire.id, item: 'core/log', at: outside }, tick: 2_000 },
    { a: { t: 'feed', fire: fire.id, item: torch, at: outside }, tick: 4_000 },
    { a: { t: 'move', at: town }, tick: 6_000 },
    { a: { t: 'move', at: outside }, tick: 8_000 },
  ];
  let state: State = { ...newState(bundle, seed), kernel };
  const booked: BookedStep[] = [];
  for (const { a, tick } of log) {
    const result = step(bundle, state, a, tick, { validateTravel: true });
    if (!result.ok) throw new Error(`${a.t} at ${tick}: ${result.error}`);
    state = result.state;
    booked.push({ action: a, tick, events: result.events });
  }
  return { bundle, log, state, ledger: goldRowsOf(bundle, booked) };
}
