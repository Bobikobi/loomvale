import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { expect, test } from 'vitest';
import { runCheck } from '../src/check';
import { REPO_ROOT } from '../src/load';
import { hiddenNodes, hiddenShare, nodeCrownIssues, pieceCover, setCovers, writeCrowns } from '../src/node-crowns';
import { CELL, footOf } from '../src/valley-overlap';

test('writes the shapes on this machine and prints them', async () => {
  const file = join(REPO_ROOT, 'game/painted/valley-v1.crowns.json');
  const before = JSON.parse(readFileSync(file, 'utf8')).pieces.map((p: unknown) => JSON.stringify(p));
  const count = await writeCrowns();
  const text = readFileSync(file, 'utf8');
  const { pieces } = JSON.parse(text);
  const after = pieces.map((p: unknown) => JSON.stringify(p));
  const b = runCheck().assembled.bundle!;
  const covers = [...pieces.map(pieceCover), ...setCovers(b)];
  const wolves = b.map.props.filter((p) => p.hazard?.kind === 'predator').map((p) => {
    const [fx, foot] = footOf(p.x, p.y);
    return `${p.id} ${p.x},${p.y} ${JSON.stringify(hiddenShare({ id: p.id!, tile: [p.x, p.y], foot, x: fx - CELL / 4, y: foot - CELL / 2, w: CELL / 2, h: CELL / 2, opaque: () => true }, covers))}`;
  });
  const b64 = gzipSync(Buffer.from(text)).toString('base64');
  const lines = [`NOTE ${count} pieces, changed: ${before.filter((p: string) => !after.includes(p)).join(' ')} => ${after.filter((p: string) => !before.includes(p)).join(' ')}`,
    ...wolves.map((w) => `NOTE wolf ${w}`), ...hiddenNodes(b, pieces).slice(0, 8).map((n) => `NOTE node ${JSON.stringify(n)}`),
    ...nodeCrownIssues(b).map((i) => `NOTE issue ${i.level} ${i.message}`), ...(b64.match(/.{1,200}/g) ?? []).map((l, i) => `B64 ${String(i).padStart(4, '0')} ${l}`)];
  process.stdout.write(`${lines.join('\n')}\n`);
  expect(count).toBeGreaterThan(600);
}, 300_000);
