import { newState, step, walkableFor, type Tile } from '@game/kernel';
import { describe, expect, test } from 'vitest';
import { assemble } from '../../tools/src/assemble';
import { readBoard } from '../../tools/src/board';
import { loadAll } from '../../tools/src/load';
import { ClipPlayer, clipFor, toolHandAt, toolPlacement, type ClipSprites, type DrawnFigure } from '../src/clips';
import { nextUnit } from '../src/work';

const key = 'test/kit:chars/fell_left';
const sprites: ClipSprites = {
  [key]: {
    url: '', w: 32, h: 32, frames: 2, density: 1,
    clip: {
      race: 'core/human', view: 'left', verb: 'fell', anchor: [16, 32], frame_ms: 100,
      hand: [[8, 12], [16, 20]], hand_tool: [[170, 'behind'], [-170, 'front']],
    },
  },
};
const found = clipFor(sprites, 'fell', 'core/human', 'left')!;

describe('held work tool', () => {
  test('interpolates the point and takes the shorter angle across 180 degrees', () => {
    expect(toolHandAt(found, 50, false)).toEqual({ point: [12, 16], angle: 180, layer: 'behind' });
    expect(toolHandAt(found, 100, false)).toEqual({ point: [16, 20], angle: -170, layer: 'front' });
    expect(toolHandAt(found, 150, false)).toEqual({ point: [16, 20], angle: -170, layer: 'front' });
    expect(toolHandAt(found, 150, true)).toEqual({ point: [12, 16], angle: -180, layer: 'front' });
    expect(toolHandAt(found, 200, true)).toEqual({ point: [8, 12], angle: 170, layer: 'behind' });
  });

  test('mirrors the point and the lean with the drawn body and orders the two layers', () => {
    const body: DrawnFigure = { x: 100, y: 200, w: 32, h: 32, scaleX: 2, scaleY: 2, originX: 0.25, originY: 1, flip: false };
    const behind = toolHandAt(found, 50, true)!;
    const left = toolPlacement(body, behind, 20, 10);
    expect(left).toMatchObject({ x: 108, y: 168, angle: 160, mirror: 1 });
    expect(left.depth).toBeLessThan(10);
    const rightClip = clipFor(sprites, 'fell', 'core/human', 'right')!;
    const right = toolPlacement({ ...body, flip: rightClip.flip }, behind, 20, 10);
    expect(right).toMatchObject({ x: 124, y: 168, angle: -160, mirror: -1 });
    expect(right.depth).toBe(left.depth);
    const front = toolPlacement(body, toolHandAt(found, 100, true)!, 20, 10);
    expect(front.depth).toBeGreaterThan(10);
  });

  test('ordinary hand points and bare-handed work leave the overlay empty', () => {
    const player = new ClipPlayer();
    const { handTool: _, ...plain } = found;
    player.start(plain, 1000, 250, false, 'core/axe');
    expect(player.frameAt(1100)).toEqual({ found: plain, frame: 1 });
    player.start(found, 1000, 250);
    expect(player.frameAt(1100)).toEqual({ found, frame: 1 });
  });

  test('action cutoff, interruption and replacement clear the tool immediately', () => {
    const player = new ClipPlayer();
    player.start(found, 1000, 250, false, 'core/axe');
    expect(player.frameAt(1249)).toMatchObject({ frame: 0, tool: { item: 'core/axe' } });
    expect(player.frameAt(1250)).toBeUndefined();

    player.start(found, 1300, 250, false, 'core/axe');
    expect(player.frameAt(1350)?.tool?.hand.point).toEqual([12, 16]);
    player.stop();
    expect(player.frameAt(1350)).toBeUndefined();

    player.start(found, 1400, 250, false, 'core/axe');
    player.start(found, 1430);
    expect(player.frameAt(1430)).toEqual({ found, frame: 0 });
  });

  test('the next work unit carries the kernel reply’s tool, including the tool that wore out', async () => {
    const b = assemble(loadAll().files, readBoard()).bundle!;
    const start = step(b, newState(b, 7), { t: 'start', race: 'core/human', name: 'Tester' }, 0);
    if (!start.ok) throw new Error(start.error);
    const s = start.state;
    const [node, inst] = Object.entries(b.instances).find(([, entry]) => entry.source === 'core/river-stones')!;
    const around: Tile[] = [[inst.x + 1, inst.y], [inst.x, inst.y + 1], [inst.x - 1, inst.y], [inst.x, inst.y - 1]];
    const at = around.find(([x, y]) => walkableFor(b, true)(x, y, s.player))!;
    s.player.at = at;
    s.player.bag = {};
    const action = { t: 'gather', node, at } as const;
    const bare = step(b, s, action, 1000);
    if (!bare.ok) throw new Error(bare.error);
    expect(bare.events.find((e) => e.e === 'busy')).not.toHaveProperty('tool');

    const hammer = 'core/hammerstone';
    s.player.bag[hammer] = 1;
    s.player.wear[hammer] = b.items[hammer]!.tool!.uses! - 1;
    const worked = step(b, s, action, 1000);
    if (!worked.ok) throw new Error(worked.error);
    expect(worked.events).toContainEqual({ e: 'tool_broke', item: hammer });
    expect(worked.state.player.bag[hammer]).toBeUndefined();
    expect(await nextUnit({ ready: () => true, act: () => worked }, action, false)).toMatchObject({ kind: 'go', tool: hammer });
    expect(b.sprites[b.items[hammer]!.sprite]?.grip?.point).toHaveLength(2);
  });
});
