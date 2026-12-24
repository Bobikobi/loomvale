import { test } from 'vitest';
import { type State, type WildWorld, newState, resourceKind, resourceOf, step, tagAt, walkableFor, wildBlow, wildKindOf, wildNoise, wildShown, wildStep, wildWorld } from '../src';
import { bfs, boxAround } from '../src/wild/paths';
import { loadBundle } from '../../tools/test/helpers/world.js';

type P = [number, number];
const NB = [[0, 1], [1, 0], [-1, 0], [0, -1]] as const;
const d2 = (a: readonly number[], c: readonly number[]) => (a[0]! - c[0]!) ** 2 + (a[1]! - c[1]!) ** 2;

test('probe', () => {
  const b = loadBundle();
  const r0 = step(b, newState(b, 916), { t: 'start', race: 'core/human', name: 'Eye' }, 0);
  if (!r0.ok) throw new Error('x');
  const s: State = r0.state;
  const walk = walkableFor(b);
  const open = (x: number, y: number) => x >= 0 && y >= 0 && x < b.map.width && y < b.map.height && walk(x, y, s.player);
  const nodes = Object.entries(b.instances).filter(([, i]) => i.kind === 'resource').map(([id, i]) => ({ id, at: [i.x, i.y] as P, def: resourceOf(b, id)! })).map((n) => ({ ...n, k: resourceKind(n.def) })).filter((n) => n.k === 'fell' || n.k === 'mine');
  const lines: string[] = [`map ${b.map.width}x${b.map.height} nodes ${nodes.map((n) => `${n.id}:${n.k}:${n.at}`).join(' ')}`];
  for (const mode of ['play-silent', 'play', 'absent'] as const) {
    const tot: Record<string, Record<string, number>> = {};
    const lands: Record<string, number> = {};
    const states: Record<string, number> = {};
    for (const n of nodes) for (const hour of [8, 12, 18]) {
      const at = n.at;
      const side = NB.map(([dx, dy]) => [at[0] + dx, at[1] + dy] as P).find(([x, y]) => open(x, y));
      if (!side) { lines.push(`no side ${n.id}`); continue; }
      const w: WildWorld = wildWorld(b);
      let ms = ((hour + 12) % 24) * 50_000;
      const asleep = mode === 'absent';
      const box = boxAround(side, 14);
      const f = bfs(open, [side], box, box.w * box.h);
      const v = (x: number, y: number) => (x < box.x0 || y < box.y0 || x >= box.x0 + box.w || y >= box.y0 + box.h ? -1 : f[(y - box.y0) * box.w + (x - box.x0)]!);
      let best = side, bd = 0;
      for (let y = box.y0; y < box.y0 + box.h; y++) for (let x = box.x0; x < box.x0 + box.w; x++) if (v(x, y) > bd && v(x, y) <= 14) { bd = v(x, y); best = [x, y]; }
      const path = [best];
      let cur = best;
      while (d2(cur, side) > 0) {
        const nx = NB.map(([dx, dy]) => [cur[0] + dx, cur[1] + dy] as P).find(([x, y]) => v(x, y) === v(cur[0], cur[1]) - 1);
        if (!nx) break;
        path.push(nx);
        cur = nx;
      }
      s.player.at = [...best] as P;
      for (const e = ms + 6000; ms < e; ms += 100) wildStep(b, w, s, { face: [0, 1], gait: 'still', asleep }, ms);
      let face: P = [0, 1];
      for (let i = 1; i < path.length; i++) {
        face = [path[i]![0] - path[i - 1]![0], path[i]![1] - path[i - 1]![1]];
        s.player.at = [...path[i]!] as P;
        for (const e = ms + 400; ms < e; ms += 100) wildStep(b, w, s, { face, gait: 'walk', asleep }, ms);
      }
      face = [at[0] - side[0], at[1] - side[1]];
      const len = Math.ceil((n.def.node.yield * n.def.node.active_ms) / 100) * 100;
      const start = ms;
      const inR = (a: WildWorld['animals'][number], r: number) => a.stepped && wildShown(a) && d2(a.c.at, at) <= (r + wildKindOf(b, a.kind)!.ear) ** 2;
      const near = w.animals.filter((a) => inR(a, 4));
      const st0 = new Map(near.map((a) => [a.spot, a.c.state]));
      const lifted = new Set<number>(), boltBefore = new Set<number>(), ranAfter = new Set<number>(), lifts = new Map<number, number>();
      let atFall = new Set<number>(), nb = 1;
      const was = new Map(w.animals.map((a) => [a.spot, a.c.state as string]));
      for (; ms < start + len + 20_000; ms += 100) {
        const el = ms - start;
        if (el < len && el >= nb * 520 - 230) { nb++; if (mode !== 'play-silent') wildBlow(b, w, at, ms); }
        if (el === len + 500) { atFall = new Set(w.animals.filter((a) => inR(a, 8) && a.c.state !== 'FLEE').map((a) => a.spot)); if (mode !== 'play-silent') wildNoise(w, at, ms); }
        const ev = wildStep(b, w, s, { face, gait: 'still', asleep }, ms);
        for (const e of ev) {
          const spot = e.id - 1;
          if (e.e === 'alert' && el <= len + 500) { lifts.set(spot, (lifts.get(spot) ?? 0) + 1); lifted.add(spot); }
          if (e.e === 'flee') { if (el <= len + 500) boltBefore.add(spot); else if (el <= len + 2500) ranAfter.add(spot); }
        }
        for (const a of w.animals) {
          if (was.get(a.spot) === 'FLEE' && a.c.state !== 'FLEE' && el > len + 500) {
            const flies = wildKindOf(b, a.kind)!.flight === 'fly';
            const ok = open(a.c.at[0], a.c.at[1]) || (flies && b.map.creatures!.kinds[a.kind]!.perch === 'tree' && tagAt(b.map, ...a.c.at) === 'grove');
            const k = `${a.kind} ${a.c.under ? 'under' : ok ? 'open' : `CLOSED ${tagAt(b.map, ...a.c.at)}`}`;
            lands[k] = (lands[k] ?? 0) + 1;
          }
          was.set(a.spot, a.c.state);
        }
      }
      for (const a of w.animals) {
        const t = (tot[a.kind] ??= { near: 0, calm: 0, lift: 0, boltBeforeFall: 0, atFall: 0, ranAtFall: 0, maxLift: 0 });
        if (st0.has(a.spot)) {
          t.near!++;
          if (!['ALERT', 'FLEE'].includes(st0.get(a.spot)!)) { t.calm!++; if (lifted.has(a.spot)) t.lift!++; if (boltBefore.has(a.spot)) t.boltBeforeFall!++; }
        }
        if (atFall.has(a.spot)) { t.atFall!++; if (ranAfter.has(a.spot)) t.ranAtFall!++; }
        t.maxLift = Math.max(t.maxLift!, lifts.get(a.spot) ?? 0);
        if (atFall.has(a.spot)) { const k = `${a.kind} end20s ${a.c.under ? 'under' : a.c.state} home${Math.round(Math.sqrt(d2(a.c.at, [b.map.creatures!.spots[a.spot]!.x, b.map.creatures!.spots[a.spot]!.y])) / 4) * 4}`; states[k] = (states[k] ?? 0) + 1; }
      }
    }
    lines.push(mode, ...Object.entries(tot).map(([k, t]) => `${k} ${JSON.stringify(t)}`), JSON.stringify(lands), JSON.stringify(states));
  }
  throw new Error(`PROBE\n${lines.join('\n')}`);
}, 600_000);
