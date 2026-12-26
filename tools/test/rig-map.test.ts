import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { REPO_ROOT } from '../src/load';
import { refreshPaintedNormals } from '../src/kit/normals-cli';
test('the map, printed', () => {
  expect(refreshPaintedNormals().written).toBe(1);
  const b = readFileSync(`${REPO_ROOT}/game/painted/valley-v1.woods_n.png`).toString('base64');
  for (let i = 0; i < b.length; i += 3000) console.log(`MAP ${String(i / 3000).padStart(3, '0')} ${b.slice(i, i + 3000)} PAM`);
  const l = JSON.parse(readFileSync(`${REPO_ROOT}/tools/src/kit/normals.lock.json`, 'utf8')) as { maps: Record<string, string> };
  console.log(`LOCK ${l.maps['painted:valley-v1.woods']} KCOL`);
});
