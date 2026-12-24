// temporary, never lands: where can the free townsperson slot stand off the opening's way
import { cpSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'vitest';
import { findSlot, makeWalkable } from '@game/kernel';
import { runCheck } from '../src/check';
import { measureLock } from '../src/lock';
import { CONTENT_DIR, REPO_ROOT } from '../src/load';

it('probes', { timeout: 20 * 60_000 }, () => {
  const lock = JSON.parse(readFileSync(join(CONTENT_DIR, 'world.lock.json'), 'utf8'));
  const load = (withWren: boolean) => {
    const root = mkdtempSync(join(tmpdir(), 'probe-'));
    for (const d of ['core', 'kit', 'extensions']) cpSync(join(CONTENT_DIR, d), join(root, d), { recursive: true });
    if (withWren) cpSync(join(REPO_ROOT, 'templates', 'extension', 'npcs'), join(root, 'extensions', 'your-handle', 'npcs'), { recursive: true });
    return runCheck(root).assembled.bundle!;
  };
  const bare = load(false);
  const b = load(true);
  const open = makeWalkable(bare);
  const view = { restored: [] as string[], camp: [] as string[] };
  const slot = findSlot(b.map, 'core/trainers-stall')!;
  console.log('PROBE now', JSON.stringify(Object.fromEntries(Object.entries(measureLock(b).legs).map(([k, v]) => [k, v.steps]))));
  const over = (x: number, y: number, r: { x: number; y: number; w?: number; h?: number }) => x < r.x + (r.w ?? 1) && x + slot.w > r.x && y < r.y + (r.h ?? 1) && y + slot.h > r.y;
  const found: string[] = [];
  for (let y = 0; y < b.map.height; y++)
    for (let x = 0; x + slot.w <= b.map.width; x++) {
      if (x < 8 || x > 32 || y > 9) continue;
      if (b.map.slots.some((s) => s.id !== slot.id && over(x, y, s)) || b.map.props.some((p) => over(x, y, p))) continue;
      if (![...Array(slot.w).keys()].every((dx) => open(x + dx, y, view) && open(x + dx, y + 1, view))) continue;
      slot.x = x;
      slot.y = y;
      const legs = measureLock(b).legs;
      const worse = Object.entries(legs).filter(([k, v]) => v.steps !== lock.legs[k].steps);
      if (!worse.length) found.push(`${x},${y}`);
    }
  console.log('PROBE free', found.join(' '));
});
