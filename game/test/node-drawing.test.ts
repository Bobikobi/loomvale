/** A node may wear one of several drawings, picked by its tile; what knows the first drawing by name knows the others too (nodedrawing.ts). The fixture lists pictures the kit already has. */
import type { Bundle, State } from '@game/kernel';
import type * as PhaserNS from 'phaser';
import { afterAll, describe, expect, test, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { kitRest } from '../src/cast';
import { nodeLook } from '../src/growth';
import { kitFeetOf } from '../src/kit-feet';
import { firstRow } from '../src/map-shift';
import { TWIN_TILES2, drawingAt, drawingsOf, emptiesOf, emptyOf, familyOf, pickDrawings } from '../src/nodedrawing';
import { nodeModel } from '../src/play3d/art';
import { seatsOnStone } from '../src/tree-seat-core';
import { TWIN_DIAGONAL } from '../../tools/src/twins';

vi.mock('phaser', () => ({ BlendModes: { ADD: 1 }, Textures: { FilterMode: { LINEAR: 0, NEAREST: 1 } } }));
const { PaintedBark, barkSetOf } = await import('../src/painted-bark');
const { plantOf } = await import('../src/target-ring');

const base = loadBundle();
const OAK = 'core/oak-trees';
const FIRST = 'core/base-kit:props/tree_oak';
// a totem is no tree by name: that may not show through
const MORE = ['core/base-kit:props/totem', 'core/base-kit:props/statue_head', 'core/base-kit:props/ruin_pillar'];

const withMore = (b: Bundle, more: string[] | undefined): Bundle => ({ ...b, resources: { ...b.resources, [OAK]: { ...b.resources[OAK]!, sprite_more: more } } });
const oaks = (b: Bundle) => Object.entries(b.instances).filter(([, i]) => i.source === OAK);
const wornOf = (b: Bundle) => Object.fromEntries(oaks(b).map(([id]) => [id, drawingAt(b, id)]));
const twins = (spots: readonly { x: number; y: number }[], picked: readonly unknown[]): number =>
  spots.reduce((n, p, i) => n + spots.slice(i + 1).filter((q, j) => picked[i] === picked[i + 1 + j] && (p.x - q.x) ** 2 + (p.y - q.y) ** 2 <= TWIN_TILES2).length, 0);

/** the same places, each with `n` drawings to choose from */
const among = (spots: readonly { x: number; y: number }[], n: number) => spots.map(({ x, y }) => ({ x, y, drawings: Array.from({ length: n }, (_, k) => `d${k}`) }));

const b = withMore(base, MORE);
const before = app.bundle;
app.bundle = b;
afterAll(() => {
  app.bundle = before;
});

describe('the pick', () => {
  test('a node with no list wears its sprite everywhere: in the valley of today, all but the oaks and the figs of the glade', () => {
    for (const [id, i] of Object.entries(base.instances)) if (i.kind === 'resource' && !base.resources[i.source]!.sprite_more) expect(drawingAt(base, id)).toBe(base.resources[i.source]!.sprite);
    expect(Object.values(base.resources).filter((r) => r.sprite_more).map((r) => r.id)).toEqual(expect.arrayContaining(['ceosisrael/glade-figs', OAK]));
    expect(familyOf(base, MORE[0]!)).toBe(MORE[0]);
  });

  test('each place wears one of the node\'s own drawings, and every drawing is used', () => {
    expect(new Set(Object.values(wornOf(b)))).toEqual(new Set(drawingsOf(b.resources[OAK]!)));
  });

  test('a dig spot and an unknown id wear none', () => {
    const dig = Object.entries(b.instances).find(([, i]) => i.kind !== 'resource')![0];
    expect(drawingAt(b, dig)).toBeUndefined();
    expect(drawingAt(b, 'no/such#1')).toBeUndefined();
  });

  test('is the same on two calls and for any order of the same places', () => {
    const turned = { ...b, instances: Object.fromEntries(Object.entries(b.instances).reverse()) };
    expect(wornOf(withMore(base, MORE))).toEqual(wornOf(b));
    expect(wornOf(turned)).toEqual(wornOf(b));
    const spots = oaks(b).map(([, i]) => i);
    const mixed = spots.map((_, i) => (i * 7) % spots.length);
    expect(pickDrawings(among(mixed.map((i) => spots[i]!), 4))).toEqual(mixed.map((i) => pickDrawings(among(spots, 4))[i]));
  });

  test('two places within 11.5 tiles never wear one drawing when the list is long enough', () => {
    expect(TWIN_TILES2).toBe(Math.floor(TWIN_DIAGONAL ** 2));
    const spots = oaks(b).map(([, i]) => i);
    const most = Math.max(...spots.map((p) => spots.filter((q) => (p.x - q.x) ** 2 + (p.y - q.y) ** 2 <= TWIN_TILES2).length));
    expect(twins(spots, pickDrawings(among(spots, most)))).toBe(0);
    const pair = [{ x: 3, y: 3 }, { x: 14, y: 3 }];
    for (let x = 0; x < 40; x++) expect(new Set(pickDrawings(among(pair.map((p) => ({ x: p.x + x, y: p.y })), 2))).size).toBe(2);
  });

  test('nodes that share a first drawing keep away from each other too, one with no list included', () => {
    const herbs = ['core/wild-herbs', 'core/bank-herbs', 'core/sun-herbs'];
    const more = ['core/base-kit:props/herb_plant_b', 'core/base-kit:props/herb_plant_c', ...MORE];
    const at = (listed: string[]) => {
      const shared = { ...base, resources: { ...base.resources, ...Object.fromEntries(listed.map((id) => [id, { ...base.resources[id]!, sprite_more: more }])) } };
      const spots = Object.entries(shared.instances).filter(([, i]) => herbs.includes(i.source));
      expect(spots.length).toBeGreaterThan(3);
      return { n: twins(spots.map(([, i]) => i), spots.map(([id]) => drawingAt(shared, id))), first: spots.filter(([, i]) => !listed.includes(i.source)).map(([id]) => drawingAt(shared, id)) };
    };
    expect(at(herbs).n).toBe(0);
    const mixed = at(['core/wild-herbs', 'core/sun-herbs']);
    expect(mixed).toEqual({ n: 0, first: ['core/base-kit:props/herb_plant'] });
  });

  test('on the valley\'s oaks the twins fall with every drawing added', () => {
    const spots = oaks(b).map(([, i]) => i);
    expect([1, 2, 3, 4, 5].map((n) => twins(spots, pickDrawings(among(spots, n), firstRow(b.map))))).toEqual([52, 22, 11, 6, 3]);
  });
});

describe('a gathered node keeps the shape it wore', () => {
  const STUMP = 'core/base-kit:props/oak_stump';
  const EMPTY = ['core/base-kit:props/fence', STUMP, 'core/base-kit:props/well'];
  const oak = { ...b.resources[OAK]!, sprite_empty_more: undefined };
  const full = { ...b, resources: { ...b.resources, [OAK]: { ...oak, sprite_empty_more: EMPTY } } };
  const own = full.resources[OAK]!;

  test('each drawing shows its own gathered picture first, then the young stages all share', () => {
    expect([FIRST, ...MORE].map((d) => nodeLook(own, own.respawn_ms, d).sprite)).toEqual([STUMP, ...EMPTY]);
    for (const d of [FIRST, ...MORE]) {
      expect(nodeLook(own, 0, d).sprite).toBe(d);
      expect(nodeLook(own, 1, d).sprite).toBe(oak.growth!.at(-1));
    }
  });

  test('without the list every drawing shows the one picture, as before', () => {
    for (const d of [FIRST, ...MORE]) expect(nodeLook(oak, oak.respawn_ms, d).sprite).toBe(STUMP);
    expect(emptiesOf(oak)).toEqual([STUMP]);
    expect(emptiesOf(own)).toEqual([STUMP, EMPTY[0], EMPTY[2]]);
    expect(emptiesOf({ ...own, sprite_empty: undefined })).toEqual([]);
    expect(emptyOf({ ...own, sprite_empty: undefined }, MORE[0]!)).toBeUndefined();
  });

  test('a gathered picture is known by the first one, in every table and in the 3D door, and moves no standing drawing', () => {
    for (const ref of EMPTY) {
      expect(familyOf(full, ref)).toBe(STUMP);
      expect(familyOf(full, `bark2:${ref}`)).toBe(`bark2:${STUMP}`);
      expect(nodeModel(familyOf(full, ref))).toEqual(nodeModel(STUMP));
    }
    expect(familyOf(b, EMPTY[0]!)).toBe(EMPTY[0]);
    expect(wornOf(full)).toEqual(wornOf(b));
  });

  test('the ground it blocks while gathered is its own picture\'s', () => {
    const read: string[] = [];
    kitFeetOf(full, (ref) => (read.push(ref), undefined));
    const worn = new Set(Object.values(wornOf(full)));
    for (const [i, d] of MORE.entries()) if (worn.has(d)) expect(read).toContain(EMPTY[i]);
  });
});

describe('a further drawing is known by its family', () => {
  test('through the copies a painted land makes, and only for a drawing of a node', () => {
    for (const ref of MORE) {
      expect(familyOf(b, ref)).toBe(FIRST);
      expect(familyOf(b, `stone:bark7:${ref}`)).toBe(`stone:bark7:${FIRST}`);
    }
    for (const key of [FIRST, `bark2:${FIRST}`, 'core/base-kit:props/stump', 'painted:objects@3', '']) expect(familyOf(b, key)).toBe(key);
    expect(familyOf(undefined, MORE[0]!)).toBe(MORE[0]);
  });

  test('it takes the painted land\'s recolour, a copy of its own picture', () => {
    const made: string[] = [];
    // every texture a recolour could need is already there, so the skin only has to name it
    const textures = { exists: (key: string) => (made.push(key), true) } as unknown as PhaserNS.Textures.TextureManager;
    const bark = new PaintedBark(textures, barkSetOf('valley-v1')!);
    const own = bark.skin(FIRST, 100, 100).slice(0, 'bark0:'.length);
    for (const ref of MORE) expect(bark.skin(ref, 100, 100)).toBe(own + ref);
    app.bundle = base;
    expect(bark.skin(MORE[0]!, 100, 100)).toBe(MORE[0]);
    app.bundle = b;
  });

  test('a tree keeps the tone it had before rows were put on top of the map', () => {
    expect(firstRow(base.map)).toBe(5);
    const bark = new PaintedBark({ exists: () => true } as unknown as PhaserNS.Textures.TextureManager, barkSetOf('valley-v1')!);
    // where trees stand today, in world units, and the tone each had on the map without the five rows (the first two are the oaks the fault was found on)
    const trees = [[296, 208, 8], [328, 208, 1], [104, 288, 3], [520, 368, 6], [56, 512, 8]] as const;
    for (const [x, y, tone] of trees) expect(bark.skin(FIRST, x, y)).toBe(`bark${tone}:${FIRST}`);
  });

  test('it takes the seat of a tree on stone, before and after the recolour', () => {
    for (const ref of MORE) for (const key of [ref, `bark3:${ref}`, `stone:bark3:${ref}`]) {
      expect(seatsOnStone(familyOf(b, key))).toBe(true);
      expect(seatsOnStone(familyOf(base, key))).toBe(false);
    }
    expect(seatsOnStone(familyOf(b, 'bark3:core/base-kit:props/stump'))).toBe(false);
  });

  test('it lies or stands, and covers a ring, as its family does', () => {
    const log = 'core/fallen-logs';
    const logs = { ...base, resources: { ...base.resources, [log]: { ...base.resources[log]!, sprite_more: [MORE[0]!] } } };
    expect(kitRest(familyOf(logs, MORE[0]!))).toBe('lying');
    const at = (key: string) => plantOf({ texture: { key }, visible: true, alpha: 1, displayHeight: 40, depth: 3, getBounds: () => ({ x: 0, y: 0, width: 9, height: 40 }) } as unknown as PhaserNS.GameObjects.Image);
    expect(at(MORE[0]!)).toBeDefined();
    expect(at('core/base-kit:props/fence')).toBeUndefined();
  });

  test('the 3D door draws the family\'s model', () => {
    for (const ref of MORE) expect(nodeModel(familyOf(b, ref))).toEqual(nodeModel(FIRST));
  });

  test('its foot is its own picture\'s, turned the way its family stands', () => {
    const foot = { left: -2, right: 6, below: 0, hem: { left: -2, right: 6, gaps: [0, 0, 0, 0, 0, 0, 0, 0] } };
    const asked = new Set<string>();
    const discs = (bundle: Bundle) => kitFeetOf({ ...bundle, map: { ...bundle.map, props: [] } }, (ref) => (asked.add(ref), foot))({ tick: 0, state: { nodes: {}, player: { camp: [] } } as unknown as State });
    expect(discs(b)).toEqual(discs(base));
    for (const ref of MORE) expect(asked).toContain(ref);
  });
});

test('a felled node goes through its own stump and the young stages all share', () => {
  const r = b.resources[OAK]!;
  for (const standing of drawingsOf(r)) {
    expect(nodeLook(r, 0, standing)).toEqual({ sprite: standing, alpha: 1, flat: false });
    const stages = [1, 0.5, 0.1].map((share) => nodeLook(r, Math.round(r.respawn_ms * share), standing).sprite);
    expect(stages).toEqual([emptyOf(r, standing), ...r.growth!]);
  }
  // a node with no bare picture fades in the drawing it wears
  const stones = b.resources['core/river-stones']!;
  expect(nodeLook(stones, 1000, MORE[0]).sprite).toBe(MORE[0]);
});
