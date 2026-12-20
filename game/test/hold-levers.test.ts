import { describe, expect, test, vi } from 'vitest';

vi.mock('phaser', () => ({ BlendModes: { NORMAL: 0, MULTIPLY: 'MULTIPLY', ADD: 'ADD', ERASE: 'ERASE' }, Textures: { FilterMode: { NEAREST: 1, LINEAR: 0 } } }));

import { REMOVES, drawn, frameShown, holdOf, removed } from '../src/hold-levers';
import { LightLayer } from '../src/light-layer';
import { tableOf, type LightKey } from '../src/light';

const LAYERS = Object.keys(REMOVES) as (keyof typeof REMOVES)[];

describe('the layer-removing levers change nothing while they are off', () => {
  test('with no hold, or one that names other levers, no layer is removed and every drawn layer stays drawn', () => {
    for (const hold of [undefined, new Set<string>(), holdOf(''), holdOf('?hold=wind,grade,nofog'), holdOf('?painted=x&hold=nowater')]) {
      for (const l of LAYERS) {
        expect(removed(hold, l)).toBe(false);
        expect(drawn(true, hold, l)).toBe(true);
        expect(drawn(false, hold, l)).toBe(false);
      }
    }
  });
  test('the dark frame shows as it always did: on, and off only under ?frame=off', () => {
    expect(frameShown('')).toBe(true);
    expect(frameShown('?debug&painted=x&hold=wind')).toBe(true);
    expect(frameShown('?frame=off')).toBe(false);
  });
  test('each lever removes its own layer and no other', () => {
    for (const l of LAYERS) {
      const hold = holdOf(`?hold=${REMOVES[l]}`);
      for (const other of LAYERS) expect(removed(hold, other)).toBe(other === l);
      expect(drawn(true, hold, l)).toBe(false);
    }
    expect(frameShown('?hold=noframe')).toBe(false);
    expect(frameShown('?hold=noground,nowalls')).toBe(true);
  });
  test('the levers read from a list: any order, with the others', () => {
    const hold = holdOf('?hold=grade,nohourshade,noground');
    expect(removed(hold, 'hourShade') && removed(hold, 'ground') && !removed(hold, 'frame')).toBe(true);
  });
});

/** a render texture that records only what is shown */
class Rec {
  visible = false;
  setOrigin() { return this; }
  setDepth() { return this; }
  setBlendMode() { return this; }
  setScale() { return this; }
  setVisible(v: boolean) { this.visible = v; return this; }
  setCrop() { return this; }
  setPosition() { return this; }
  resize() { return this; }
  clear() { return this; }
  fill() { return this; }
  stamp() { return this; }
  render() { return this; }
}
const keys = tableOf([
  { at: '05:00', tint: '#1a1c3c', pct: 92 }, { at: '08:00', tint: '#e8a83a', pct: 0 }, { at: '18:00', tint: '#e8a83a', pct: 0 }, { at: '22:00', tint: '#0a0a1c', pct: 92 },
] as never) as LightKey[];
function layer(noShade: boolean) {
  const rts: Rec[] = [];
  const sc = { textures: { exists: () => true, createCanvas: () => undefined }, add: { renderTexture: () => { const r = new Rec(); rts.push(r); return r; } } };
  const l = new LightLayer(sc as never, keys, { floor: 0.2 }, { shade: 1, pools: 2 });
  l.noShade = noShade;
  l.add({ kind: 'fire', x: 200, y: 150 });
  const view = { x: 100, y: 50, width: 844, height: 390, right: 944, bottom: 440 } as never;
  return { shade: rts[0]!, pools: rts[1]!, run: (minute: number) => l.update(minute, view, undefined, 0, false) };
}

describe('the hour shade lever on the light layer', () => {
  test('off: the shade shows at night and not at noon, the pools as before', () => {
    const a = layer(false);
    a.run(23 * 60);
    expect(a.shade.visible).toBe(true);
    expect(a.pools.visible).toBe(true);
    const b = layer(false);
    b.run(12 * 60);
    expect(b.shade.visible).toBe(false);
  });
  test('on: the shade is gone at night, and nothing else of the layer changes', () => {
    const on = layer(true);
    on.run(23 * 60);
    const off = layer(false);
    off.run(23 * 60);
    expect(on.shade.visible).toBe(false);
    expect(on.pools.visible).toBe(off.pools.visible);
  });
});
