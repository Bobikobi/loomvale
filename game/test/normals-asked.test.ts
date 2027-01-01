import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

/**
 * The player's sheet's normal map is asked for every frame from the scene's update, not only inside the night's pool (review of #1213): the day's sun reads the same map,
 * and by day the hand has no lit torch, so no pool exists and `placeNightPools` returns before it would ask.
 */
describe('her normal map is asked for by day as well as by night (#1204)', () => {
  const world = readFileSync(join(__dirname, '../src/scenes/world.ts'), 'utf8');
  test('update asks for the map before placeNightPools, outside it', () => {
    expect(world).toMatch(/this\.askNormals\(\);\s*\n\s*this\.placeNightPools\(s\);/);
    const body = world.slice(world.indexOf('  private placeNightPools('), world.indexOf('\n  }\n', world.indexOf('  private placeNightPools(')));
    expect(body).not.toMatch(/askNormals|normals\.of\(/);
  });
  test('askNormals makes the maps and asks for the sheet she shows and the animals\' sheets (#1204, the animals)', () => {
    expect(world).toMatch(/private askNormals\(\)[^]*?this\.normals \?\?= new NormalMaps\([^]*?\.of\(this\.player\.texture\.key\)/);
    const body = world.slice(world.indexOf('  private askNormals('), world.indexOf('\n  }\n', world.indexOf('  private askNormals(')));
    // `ask` asks first and only then counts how far the thing stands: the animals, the kit's pieces and the people all go through it
    expect(body).toMatch(/const ask = \([^\n]*=> \{\n\s*n\.of\(o\.texture\.key\);/);
    expect(body).toMatch(/of this\.wild\?\.sprites\(\) \?\? \[\]\) ask\(a\);/);
  });
});
