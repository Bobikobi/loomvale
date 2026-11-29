/** Headless valley WANDER sample. Run with `pnpm exec tsx tools/src/fauna-motion.ts`. */
import { type Tile, THINK_MS, newState, step, wildStep, wildWorld } from '@game/kernel';
import { type Dir } from '../../game/src/input';
import { creatureClipFor, viewOfHeading } from '../../game/src/clips';
import { wildDrawnAt } from '../../game/src/wild-view';
import { loadBundle } from '../test/helpers/world';

const SECTORS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const directions: Record<Dir, number> = { up: 0, right: 2, down: 4, left: 6 };
const counts = () => Array<number>(8).fill(0);
const delta = (from: Tile, to: Tile): Tile => [to[0] - from[0], to[1] - from[1]];
const sector = ([dx, dy]: Tile): number => dx === 0 && dy === 0 ? -1 : (Math.round(Math.atan2(dx, -dy) * 4 / Math.PI) + 8) % 8;

function stats() {
  return {
    steps: counts(), facing: counts(), target: counts(), anchor: counts(),
    moved: 0, missingFacing: 0, mismatches: 0, longest: 0,
    targets: 0, anchorAtOrigin: 0, anchorMatches: 0, offAxis: 0, minorFirst: 0,
  };
}

const bundle = loadBundle();
const { width, height, creatures } = bundle.map;
if (!creatures) throw new Error('The valley has no creature table.');
const summary = new Map(Object.keys(creatures.kinds).map((kind) => [kind, stats()]));
const { day_length_ms: dayMs, wild: { tick_ms: pulseMs } } = bundle.params;

for (let sample = 0; sample < 20; sample++) {
  const seed = 916 + sample;
  const started = step(bundle, newState(bundle, seed), { t: 'start', race: 'core/human', name: 'Watcher' }, 0);
  if (!started.ok) throw new Error(started.error);
  const state = started.state;
  // All the real anchors are within the normal wake ring of this stationary, undetectable observer.
  state.player.at = [Math.floor(width / 2), Math.floor(height / 2)];
  const sense = { face: [0, 1] as const, gait: 'still' as const, asleep: true };
  const world = wildWorld(bundle);
  const tracks = world.animals.map(() => ({ last: -1, sector: -1, run: 0, firstTarget: undefined as Tile | undefined }));
  // Wild draws use the public valley key and valleyDay, so vary the day as well as the save seed.
  const start = sample * dayMs + dayMs / 12; // 14:00 every day
  for (let ms = start; ms <= start + 60_000; ms += pulseMs) {
    wildStep(bundle, world, state, sense, ms);
    for (const [i, a] of world.animals.entries()) {
      const track = tracks[i]!;
      if (a.last < 0 || a.last === track.last) continue;
      track.last = a.last;
      const s = summary.get(a.kind)!;
      if (a.path.length === 0) track.run = 0;
      let from: Tile = a.from;
      for (const [j, to] of a.path.entries()) {
        const stepSector = sector(delta(from, to));
        s.steps[stepSector]!++;
        s.moved++;
        const { heading } = wildDrawnAt(a, a.last + (j + 0.5) * THINK_MS / a.path.length);
        const face = viewOfHeading(heading);
        const clip = face && creatureClipFor(bundle.sprites, a.kind, 'walk', face.dir);
        if (clip) {
          const drawn = clip.view === 'back' ? directions.up : clip.view === 'front' ? directions.down : clip.flip ? directions.right : directions.left;
          s.facing[drawn]!++;
          if (drawn !== stepSector) s.mismatches++;
        } else s.missingFacing++;
        track.run = track.sector === stepSector ? track.run + 1 : 1;
        track.sector = stepSector;
        s.longest = Math.max(s.longest, track.run);
        if (track.firstTarget && j === 0) {
          const [x, y] = delta(from, track.firstTarget);
          const dx = Math.abs(x);
          const dy = Math.abs(y);
          if (dx && dy && dx !== dy) {
            s.offAxis++;
            if ((dx < dy && to[0] !== from[0]) || (dy < dx && to[1] !== from[1])) s.minorFirst++;
          }
          track.firstTarget = undefined;
        }
        from = to;
      }
      if (a.c.state !== 'WANDER' || a.c.since !== a.last || !a.c.target) continue;
      const target = sector(delta(a.c.at, a.c.target));
      if (target < 0) continue;
      s.targets++;
      s.target[target]!++;
      const { x, y } = creatures.spots[a.spot]!;
      const anchor = sector(delta(a.c.at, [x, y]));
      if (anchor < 0) s.anchorAtOrigin++;
      else {
        s.anchor[anchor]!++;
        if (anchor === target) s.anchorMatches++;
      }
      track.firstTarget = a.c.target;
    }
  }
}

const pct = (n: number, total: number) => total ? `${(100 * n / total).toFixed(1)}%` : 'n/a';
const hist = (bins: number[], total: number) => bins.map((n) => pct(n, total)).join(' ');
console.log('Sectors:', SECTORS.join(' '));
for (const [kind, s] of summary) {
  const faced = s.moved - s.missingFacing;
  const anchorKnown = s.targets - s.anchorAtOrigin;
  console.log(kind);
  console.log(`  steps (${s.moved}): ${hist(s.steps, s.moved)} | longest run ${s.longest}`);
  console.log(`  facing (${faced}): ${hist(s.facing, faced)} | disagree ${pct(s.mismatches, faced)} | missing ${s.missingFacing}`);
  console.log(`  targets (${s.targets}): ${hist(s.target, s.targets)}`);
  console.log(`  anchor (${anchorKnown}): ${hist(s.anchor, anchorKnown)} | same as target ${pct(s.anchorMatches, anchorKnown)}`);
  console.log(`  minor axis first on off-axis targets (${s.offAxis}): ${pct(s.minorFirst, s.offAxis)}`);
}
