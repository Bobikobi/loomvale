import { describe, expect, test, vi } from 'vitest';
import { PoolGl, RECTS_MAX, RECT_WORDS, flatTiles, poolRendererOf } from '../src/pool-gl.js';

vi.mock('phaser', () => ({ default: { BlendModes: { NORMAL: 0 } } }));

const BLACK = [0, 0, 0, 1] as const;

describe('the pool draws its own rectangles into its light map (hold=poolgl)', () => {
  test('the tiles cover the box once, texel for texel, and nothing outside it', () => {
    for (const box of [{ x: 0, y: 0, w: 17, h: 11 }, { x: 5, y: 3, w: 4, h: 3 }, { x: 9, y: 2, w: 2, h: 1 }, { x: 24, y: 48, w: 96, h: 72 }]) {
      const into = new Float32Array(RECTS_MAX * RECT_WORDS);
      const n = flatTiles(box, 4, 3, BLACK, into);
      const w = box.x + box.w + 5;
      const h = box.y + box.h + 5;
      const seen = new Uint8Array(w * h);
      for (let k = 0; k < n; k++) {
        const [x, y, tw, th, r, g, b, a] = into.subarray(k * RECT_WORDS, (k + 1) * RECT_WORDS) as unknown as number[];
        expect([r, g, b, a]).toEqual([0, 0, 0, 1]);
        for (let j = y!; j < y! + th!; j++) for (let i = x!; i < x! + tw!; i++) seen[j * w + i]!++;
      }
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) expect(seen[j * w + i]).toBe(i >= box.x && i < box.x + box.w && j >= box.y && j < box.y + box.h ? 1 : 0);
    }
  });

  test('a renderer without a WebGL2 context leaves the draw to the engine', () => {
    expect(poolRendererOf(undefined)).toBeUndefined();
    expect(poolRendererOf({ gl: {}, drawInstancedArrays: () => undefined, createVAO: () => undefined, renderNodes: {} })).toBeUndefined();
  });

  /** A renderer that writes down what is asked of it, in order. */
  const rig = () => {
    const log: string[] = [];
    const uniforms: [string, unknown][] = [];
    const vao = { destroy: () => void log.push('vao gone') };
    const renderer = {
      gl: { FLOAT: 5126, DYNAMIC_DRAW: 35048 },
      contextLost: false,
      renderNodes: { startStandAloneRender: () => void log.push('batch out') },
      glVAOWrappers: [] as unknown[],
      glWrapper: { updateVAO: (s: { vao: null }) => void log.push(`bound ${s.vao}`) },
      createProgram: () => ({ setUniform: (n: string, v: unknown) => void uniforms.push([n, v]) }),
      createVertexBuffer: (data: ArrayBuffer) => ({ data, update: (bytes: number) => void log.push(`send ${bytes}`) }),
      createVAO: (_p: unknown, _i: null, layouts: { layout: { stride: number; instanceDivisor: number; layout: { name: string; offset: number }[] } }[]) => {
        const l = layouts[0]!.layout;
        log.push(`layout ${l.stride}/${l.instanceDivisor} ${l.layout.map((a) => `${a.name}@${a.offset}`).join(' ')}`);
        renderer.glVAOWrappers.push(vao);
        return vao;
      },
      deleteProgram: () => void log.push('program gone'),
      deleteBuffer: () => void log.push('buffer gone'),
      drawInstancedArrays: (context: { name: string }, textures: unknown[], _p: unknown, _v: unknown, first: number, count: number, instances: number) => void log.push(`draw ${context.name} ${textures.length} ${first} ${count} ${instances}`),
    };
    const target = (width: number, height: number, name: string) => {
      const t = { width, height, framebuffer: {}, clones: 0, getClone: () => (t.clones++, { name, setBlendMode: () => undefined, setScissorBox: () => undefined }) };
      return t;
    };
    return { log, uniforms, renderer, target };
  };

  test('one draw for any number of rectangles, after the engine has put out what it had batched', () => {
    const { log, uniforms, renderer, target } = rig();
    const gl = new PoolGl(renderer as never);
    expect(log).toEqual(['layout 32/1 aRect@0 aColour@16']);
    const map = target(300, 200, 'map');
    log.length = 0;
    expect(gl.draw(map as never, 2)).toBe(true);
    expect(gl.draw(map as never, 50)).toBe(true);
    expect(log).toEqual(['batch out', 'send 64', 'draw map 0 0 4 2', 'batch out', 'send 1600', 'draw map 0 0 4 50']);
    expect(uniforms).toEqual([['uSize', [300, 200]]]);
    expect(map.clones).toBe(1);
    // the map made again at another size: its context is copied again, and the shader told
    map.width = 600;
    gl.draw(map as never, 1);
    expect(map.clones).toBe(2);
    expect(uniforms.at(-1)).toEqual(['uSize', [600, 200]]);
  });

  test('a lost context, no rectangle, or more than fit draws nothing and says so', () => {
    const { log, renderer, target } = rig();
    const gl = new PoolGl(renderer as never);
    const map = target(10, 10, 'map');
    log.length = 0;
    expect(gl.draw(map as never, 0)).toBe(false);
    expect(gl.draw(map as never, RECTS_MAX + 1)).toBe(false);
    renderer.contextLost = true;
    expect(gl.draw(map as never, 1)).toBe(false);
    expect(log).toEqual([]);
  });

  test('what it made goes with it, and the engine keeps no record of it', () => {
    const { log, renderer } = rig();
    const gl = new PoolGl(renderer as never);
    log.length = 0;
    gl.destroy();
    // no vertex array is bound when the program goes: the engine's program turns attributes off on the bound one
    expect(log).toEqual(['bound null', 'vao gone', 'buffer gone', 'program gone']);
    expect(renderer.glVAOWrappers).toHaveLength(0);
  });
});
