import { describe, expect, test } from 'vitest';
import { FootRows, cellsDue, flatFog, groundLit, poolLightsUnder } from '../src/hold-rows';

const CAM = 1;
const PEEK = 2;
const at = (depth: number, cameraFilter = 0) => ({ depth, cameraFilter, visible: true });

describe('hold=nofootrow', () => {
  test('takes what stands on a foot row off the camera and nothing under or over the rows', () => {
    const ground = [0.5, 0.55, 2.5, 2.61, 3.6].map((d) => at(d));
    const rows = [8, 431.25, 3999].map((d) => at(d));
    const over = [4000, 8000, 9600, 9600.5].map((d) => at(d));
    new FootRows(8, 4000).step([...ground, ...rows, ...over], CAM);
    expect([...ground, ...over].every((o) => o.cameraFilter === 0)).toBe(true);
    expect(rows.every((o) => o.cameraFilter === CAM && o.visible)).toBe(true);
  });
  test('a thing that leaves the rows is drawn again, one that comes onto them or is made later is not', () => {
    const fire = at(300);
    const list = [fire];
    const lever = new FootRows(8, 4000);
    lever.step(list, CAM);
    fire.depth = 9600.8;
    const late = at(120);
    list.push(late);
    lever.step(list, CAM);
    expect([fire.cameraFilter, late.cameraFilter]).toEqual([0, CAM]);
    fire.depth = 300;
    lever.step(list, CAM);
    expect(fire.cameraFilter).toBe(CAM);
  });
  test("another part's own ignore is never given back, nor another camera's", () => {
    const mark = at(300, CAM | PEEK);
    const piece = at(300, PEEK);
    const lever = new FootRows(8, 4000);
    lever.step([mark, piece], CAM);
    mark.depth = piece.depth = 9600;
    lever.step([mark, piece], CAM);
    expect([mark.cameraFilter, piece.cameraFilter]).toEqual([CAM | PEEK, PEEK]);
  });
});

describe('hold=nopools', () => {
  const lights = [{ kind: 'fire' }, { kind: 'lamp' }];
  test('off, or with other levers, the pool is given the very lights of the frame', () => {
    expect(poolLightsUnder(new Set(), lights)).toBe(lights);
    expect(poolLightsUnder(new Set(['nofootrow', 'nopoolpasses', 'shadow']), lights)).toBe(lights);
  });
  test('on, it is given none', () => {
    expect(poolLightsUnder(new Set(['grade', 'nopools']), lights)).toEqual([]);
  });
});

describe('hold=fogflat', () => {
  test('the noise line gives way to one number and every other line stays', () => {
    const noise = '{ f += 0.55 * noiseN(a); }\n  { f += 0.30 * noiseN(b); }';
    expect(flatFog(`float f = 0.0;\n  ${noise}\n  float banks = f;`, noise)).toBe('float f = 0.0;\n  f = 0.36;\n  float banks = f;');
  });
  test('a shader without the line, or with it twice, is refused', () => {
    expect(() => flatFog('float f = 0.0;', 'noise;')).toThrow(/0 times/);
    expect(() => flatFog('noise; noise;', 'noise;')).toThrow(/2 times/);
  });
});

describe('hold=groundflat and hold=waterstale', () => {
  test('the ground is lit unless groundflat is held', () => {
    expect(groundLit(new Set())).toBe(true);
    expect(groundLit(new Set(['noground', 'grass']))).toBe(true);
    expect(groundLit(new Set(['groundflat']))).toBe(false);
  });
  test('the water works its cells out every frame, under waterstale only the first', () => {
    expect([cellsDue(false, false), cellsDue(false, true)]).toEqual([true, true]);
    expect([cellsDue(true, false), cellsDue(true, true)]).toEqual([true, false]);
  });
});
