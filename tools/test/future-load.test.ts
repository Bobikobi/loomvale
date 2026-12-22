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
});
