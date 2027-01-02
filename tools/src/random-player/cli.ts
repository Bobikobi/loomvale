/**
 * pnpm play:random [--seeds 200] [--steps 3000] [--from 0] [--jobs 4]: the long run of the random player (`./player`). It plays
 * the shipped content once per seed, and walks its animals (`./wild`), and prints what the runs walked through and every rule
 * that broke, by kind, with the seed and step to play it again. Exit 1 when one did. No browser and no network; the seeds are shared out over
 * `--jobs` processes, and the shipped 200 seeds of 3000 steps take a few minutes on four.
 */
import { fork } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';

import { assemble } from '../assemble';
import { readBoard } from '../board';
import { loadAll } from '../load';
import { play } from './player';
import { playWild } from './wild';

const arg = (name: string, or: number): number => {
  const i = process.argv.indexOf(`--${name}`);
  const n = i < 0 ? or : Number(process.argv[i + 1]);
  if (!Number.isSafeInteger(n) || n < 0) throw new Error(`--${name} takes a whole number.`);
  return n;
};
const seeds = arg('seeds', 200);
const steps = arg('steps', 3000);
const from = arg('from', 0);
const jobs = Math.max(1, Math.min(seeds, arg('jobs', Math.min(4, availableParallelism()))));

interface Tally {
  asked: number;
  accepted: number;
  falls: number;
  flights: number;
  did: Record<string, { ok: number; refused: number }>;
  done: Record<string, number>;
  faults: Record<string, { n: number; first: string }>;
}

/** One process's share: every `jobs`-th seed, from its own first. */
function share(first: number): Tally {
  const bundle = assemble(loadAll().files, readBoard()).bundle;
  if (!bundle) throw new Error('The content does not assemble; run "pnpm check" first.');
  const t: Tally = { asked: 0, accepted: 0, falls: 0, flights: 0, did: {}, done: Object.fromEntries(Object.keys(bundle.quests).map((q) => [q, 0])), faults: {} };
  for (let seed = from + first; seed < from + seeds; seed += jobs) {
    const run = play(bundle, seed, steps);
    const wild = playWild(bundle, seed, 20);
    const faults: Tally['faults'] = {};
    for (const f of [...run.faults, ...wild.faults]) {
      const key = `${f.rule}: ${f.what.replace(/\d+/g, '#')}`;
      (faults[key] ??= { n: 0, first: `seed ${f.seed} step ${f.step}: ${f.what} ${f.action ? JSON.stringify(f.action) : ''}` }).n += 1;
    }
    const done = Object.fromEntries(Object.entries(run.state.player.quests).flatMap(([q, state]) => (state === 'done' ? [[q, 1]] : [])));
    join(t, { asked: run.steps, accepted: run.accepted, falls: run.state.player.falls, flights: wild.flights, did: run.did, done, faults });
  }
  return t;
}

function join(all: Tally, one: Tally): void {
  all.asked += one.asked;
  all.accepted += one.accepted;
  all.falls += one.falls;
  all.flights += one.flights;
  for (const [k, d] of Object.entries(one.did)) {
    const to = (all.did[k] ??= { ok: 0, refused: 0 });
    to.ok += d.ok;
    to.refused += d.refused;
  }
  for (const [q, n] of Object.entries(one.done)) all.done[q] = (all.done[q] ?? 0) + n;
  for (const [k, f] of Object.entries(one.faults)) (all.faults[k] ??= { n: 0, first: f.first }).n += f.n;
}

if (process.send) {
  process.send(share(arg('share', 0)), () => process.disconnect());
} else {
  const began = Date.now();
  const all: Tally = { asked: 0, accepted: 0, falls: 0, flights: 0, did: {}, done: {}, faults: {} };
  await Promise.all(
    Array.from({ length: jobs }, (_, k) => new Promise<void>((ok, no) => {
      const child = fork(fileURLToPath(import.meta.url), [...process.argv.slice(2), '--jobs', String(jobs), '--share', String(k)]);
      let told = false;
      child.on('message', (t) => {
        told = true;
        join(all, t as Tally);
      });
      child.on('exit', (code) => (told ? ok() : no(new Error(`a share ended with ${code} and no answer`))));
    })),
  );
  console.log(`${seeds} seeds, ${all.asked} asks, ${all.accepted} accepted, ${all.falls} falls, ${all.flights} flights, ${Math.round((Date.now() - began) / 1000)} s`);
  console.log('\naction           accepted  refused');
  for (const t of Object.keys(all.did).sort()) console.log(`${t.padEnd(16)} ${String(all.did[t]!.ok).padStart(8)} ${String(all.did[t]!.refused).padStart(8)}`);
  console.log('\ntask                         ended (seeds)');
  for (const q of Object.keys(all.done).sort()) console.log(`${q.padEnd(28)} ${all.done[q]}`);
  const kinds = Object.entries(all.faults).sort((a, b) => b[1].n - a[1].n);
  console.log(`\n${kinds.length} kinds of broken rules`);
  for (const [key, f] of kinds) console.log(`  ${f.n} x ${key}\n      ${f.first}`);
  process.exitCode = kinds.length > 0 ? 1 : 0;
}
