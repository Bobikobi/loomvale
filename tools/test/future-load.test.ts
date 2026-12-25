import { describe, expect, test } from 'vitest';
import { SCENES } from '../src/feel-scenes';
import { FUTURE } from '../src/feel-split';
import { FUTURE_PLANTS, FUTURE_PLANT_KINDS, FUTURE_CREATURES, FUTURE_EFFECT_EVERY, FUTURE_FIRES, FUTURE_OUTFIT_LAYERS, FUTURE_PEOPLE, FUTURE_READY, futureLoadSetup } from '../src/future-load';

describe('the future-load measuring scene', () => {
  test('is the rain day on the town square, flagged as a crowd, and asks for the crowd to stand before the leg', () => {
    const s = SCENES['future-load'];
    expect(s.crowd).toBe(true);
    expect(s.place).toEqual({ kind: 'square' });
    expect(s.query.startsWith('&sky=rain')).toBe(true);
    expect(s.expects.map((e) => e.js)).toContain(FUTURE_READY);
    expect(s.expects.map((e) => e.what).join('|')).toMatch(/rain/);
  });
  test('the load is the owner\'s: 50 people with 3 outfit layers each, 20 creatures, fires and effects firing', () => {
    expect([FUTURE_PEOPLE, FUTURE_OUTFIT_LAYERS, FUTURE_CREATURES, FUTURE_FIRES]).toEqual([50, 3, 20, 3]);
    expect(FUTURE_EFFECT_EVERY).toBeGreaterThan(0);
  });
  test('no other scene stands a crowd', () => {
    for (const [name, s] of Object.entries(SCENES)) if (name !== 'future-load') expect(s.crowd).toBeUndefined();
  });
  test('the page code compiles, carries its counts and both variants, and asks for no random number', () => {
    const js = futureLoadSetup();
    expect(() => new Function(`return ${js}`)).not.toThrow();
    expect(js).toContain('"people":50');
    expect(js).toContain('"creatures":20');
    expect(js).toContain('"layers":3');
    expect(js).toContain("get('crowd') === 'baked'");
    expect(js).not.toMatch(/Math\.random/);
    expect(js).toMatch(/fx\.play\(|fx\.moment\(/);
  });
  test('a smaller crowd for a unit run is the same code with other counts', () => {
    expect(futureLoadSetup({ people: 4, creatures: 2, layers: 1 })).toContain('"people":4');
  });
  test('the plants variant: 300 stand-in plants of a few kit pictures by `&plants=N`, none unless asked, and the gate rows exist', () => {
    expect([FUTURE_PLANTS, FUTURE_PLANT_KINDS]).toEqual([300, 4]);
    const js = futureLoadSetup();
    expect(() => new Function(`return ${js}`)).not.toThrow();
    expect(js).toContain("get('plants')");
    expect(js).toContain('plantsWanted');
    const ids = FUTURE['future-load']!.map((v) => v.id);
    expect(ids).toEqual(['layered', 'baked', 'plants-300']);
    expect(FUTURE['future-load']!.find((v) => v.id === 'plants-300')!.query).toBe('&plants=300');
  });

  /** the setup run on a stand-in world: what it adds, in order */
  function stand(search: string) {
    const added: Record<string, unknown>[] = [];
    const sprite = (x: number, y: number, key: string, frame?: unknown) => {
      const s: Record<string, unknown> = { x, y, key, frame, height: 20, lit: false };
      for (const m of ['setOrigin', 'setScale', 'setDepth', 'setFlipX']) s[m] = () => s;
      s.setLighting = (on: boolean) => ((s.lit = on), s);
      added.push(s);
      return s;
    };
    const kit = ['props/bush_berry', 'props/bush_berry_b', 'props/bush_berry_c', 'props/bush_empty', 'props/flowers', 'props/acorn'].map((k) => `core/base-kit:${k}`);
    const body = { x: 100, y: 100, displayHeight: 16, texture: { key: 'hero' }, frame: { name: 0 }, originX: 0.5, originY: 1, scaleX: 1, scaleY: 1, lighting: true };
    const world = {
      player: body, people: [], add: { sprite }, events: { on: () => undefined }, effects: { make: () => ({}) },
      textures: { exists: () => true, getTextureKeys: () => ['hero', 'wolf', ...kit], get: () => ({ getSourceImage: () => ({ height: 20 }), getFrameNames: () => ['0'], get: () => ({ height: 20 }) }) },
    };
    const window = { __game: { world, bundle: { sprites: { wolf: { creature_clip: 'walk' } } } } };
    const report = JSON.parse(new Function('window', 'location', `return ${futureLoadSetup()}`)(window, { search }) as string) as { plants: number; plantKeys: string[]; ready: boolean };
    const of = (test: (key: string) => boolean) => added.filter((s) => test(s.key as string));
    return { report, crowd: of((k) => k === 'hero' || k === 'wolf'), plants: of((k) => k.startsWith('core/')) };
  }
  test('the crowd and the creatures stand at the same places with the plants and without them', () => {
    const at = (l: Record<string, unknown>[]) => l.map((s) => [s.key, s.x, s.y]);
    const without = stand('');
    const withPlants = stand('?plants=300');
    expect(without.plants).toHaveLength(0);
    expect(withPlants.plants).toHaveLength(300);
    expect(without.crowd).toHaveLength(50 * 4 + 20);
    expect(at(withPlants.crowd)).toEqual(at(without.crowd));
  });
  test('the plants are a mix of families first, and everything standing is lit as the game lights it', () => {
    const { report, crowd, plants } = stand('?plants=300');
    expect(report.ready).toBe(true);
    expect(report.plantKeys.map((k) => k.split('props/')[1])).toEqual(['bush_berry', 'flowers', 'bush_berry_b', 'bush_berry_c']);
    expect([...crowd, ...plants].every((s) => s.lit === true)).toBe(true);
  });
});
