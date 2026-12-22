/**
 * A predator that sees her looks at her first and acts after (the owner, 08.12: every creature moves naturally). Each of the valley's wolves, on the shipped map, from
 * every side; the sight and the hunt are the kernel's own. The wild animals' turn is the kernel's (`enterAlert`, kernel/test/wild-brain.test.ts).
 */
import { describe, expect, test } from 'vitest';
import { type Hazard, type State, type Tile, hazardsOf, makeWalkable, newState, nightFalls, sees, step } from '@game/kernel';
import { viewOfHeading } from '../src/clips';
import type { Dir } from '../src/input';
import { SEEN, type Spot, denFacing, denHeading, huntGround, predatorSpriteAt, wolfDrawn } from '../src/predator';
import { TURN_STEP_MS, wildTurnDir } from '../src/wild-view';
import { loadBundle } from '../../tools/test/helpers/world';

const b = loadBundle();
const wolves = hazardsOf(b).filter((h) => h.kind === 'predator');
const dusk = nightFalls(b, 0);
const open = makeWalkable(b);
const begun = step(b, newState(b, 7), { t: 'start', starter: 'core/forager', name: 'Tester' }, 0);
if (!begun.ok) throw new Error(begun.error);

/** The world with her standing on a tile at a tick, reported to the kernel as the scene does. */
function standing(at: Tile, tick: number): State {
  const s = structuredClone(begun.ok ? begun.state : undefined!);
  Object.assign(s.player, { at: [...at], movedAt: tick, busyUntil: Math.min(s.player.busyUntil, tick) });
  s.tick = tick;
  const r = step(b, s, { t: 'move', at }, tick);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

/** The way from a place to her, along the longer side. */
const toward = ([x, y]: Spot, [px, py]: Spot): Dir => (Math.abs(px - x) >= Math.abs(py - y) ? (px < x ? 'left' : 'right') : py < y ? 'up' : 'down');

describe('a wolf that keeps its den', () => {
  const dens = wolves.filter((w) => !w.round);
  const rest = (w: Hazard): Dir => denFacing(b.map.props.find((p) => p.id === w.id)!.hazard!);

  test('by night it looks at her from every side she is seen on, from the tick it sees her', () => {
    const seen: Record<string, Dir[]> = {};
    for (const w of dens) {
      const den: Tile = [w.rect.x, w.rect.y];
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
        const her: Tile = [den[0] + dx, den[1] + dy];
        if (!open(her[0], her[1], { restored: [], camp: [] })) continue;
        const s = standing(her, dusk + 1000);
        if (s.player.chase?.hazard !== w.id) continue;
        const dir = viewOfHeading(denHeading(den, rest(w), s.player.at))!.dir;
        expect(dir, `${w.id}, her at ${her}`).toBe(toward(den, her));
        (seen[w.id] ??= []).push(dir);
      }
    }
    // the camp wolf rests looking east: her step on its west is the one it looked away from
    expect(seen['core/camp-wolf']).toEqual(expect.arrayContaining(['left', 'right']));
    expect(Object.keys(seen).sort()).toEqual(dens.map((w) => w.id).sort());
  });

  test('by day no wolf sees her, and with no hunt it looks the way its place says', () => {
    for (const w of dens) {
      const den: Tile = [w.rect.x, w.rect.y];
      expect(standing([den[0] - 1, den[1]], 1000).player.chase).toBeNull();
      expect(viewOfHeading(denHeading(den, rest(w), undefined))!.dir).toBe(rest(w));
    }
  });

  test('it turns half round through the front, within two frames of 30 a second and long before it acts', () => {
    expect(wildTurnDir({ from: 'right', to: 'left', start: 0 }, 0)).toBe('down');
    expect(wildTurnDir({ from: 'right', to: 'left', start: 0 }, TURN_STEP_MS)).toBe('left');
    expect(TURN_STEP_MS).toBeLessThan(SEEN.hold);
  });
});

describe('a wolf on its round', () => {
  test('looks at her through the whole hold, wherever between two tiles it stood when it saw her, and runs after it', () => {
    const walk = (s: State) => huntGround(b, s, open);
    const sides = new Set<Dir>();
    let between = 0;
    for (const w of wolves.filter((h) => h.round)) {
      for (let t = dusk + 1000; t < dusk + 1000 + w.round!.length * w.pace; t += 90) {
        const [x, y] = predatorSpriteAt(b, w, t).map(Math.round) as [number, number];
        for (const her of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1], [x - 2, y], [x + 2, y], [x, y - 2], [x, y + 2]] as Tile[]) {
          if (!open(her[0], her[1], { restored: [], camp: [] }) || !sees(b, w, t, her)) continue;
          const s = standing(her, t);
          if (s.player.chase?.hazard !== w.id) continue;
          let run: ReturnType<typeof wolfDrawn>['run'];
          const first = predatorSpriteAt(b, w, t);
          if (!first.every(Number.isInteger)) between++;
          for (let ms = 0; ms <= SEEN.hold; ms += 50) {
            const drawn = wolfDrawn(b, w, s, t + ms, run, walk(s));
            run = drawn.run;
            expect(drawn.at, `${w.id} at ${t}+${ms}`).toEqual(first);
            const dir = viewOfHeading(drawn.heading)!.dir;
            expect(dir, `${w.id} at ${first}, her at ${her}, ${ms} ms`).toBe(toward(first, her));
            sides.add(dir);
          }
        }
      }
    }
    expect(between).toBeGreaterThan(0);
    expect(sides.has('left') && sides.has('right')).toBe(true);
  });
});
