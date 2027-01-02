import { readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';

import { SEE, STILL, STILL_CELL, STILL_FS, RIM, nightOf, seeFs, stillFs, type StillNumbers } from '../src/waterstill.js';
import { SHADE_AHEAD, shadeUploads, StillWater, type ShadeUp } from '../src/waterstill-layers.js';

vi.mock('phaser', () => ({
  BlendModes: { MULTIPLY: 1, ADD: 2 },
  GameObjects: { Shader: class { setOrigin() { return this; } setPosition() { return this; } setSize() { return this; } destroy() { /* off the list */ } } },
  Cameras: { Scene2D: { Events: { FOLLOW_UPDATE: 'followupdate' } } },
  Scenes: { Events: { PRE_RENDER: 'prerender', SHUTDOWN: 'shutdown' } },
}));

test('both streamed painted water passes draw one effect cell on each pixel of the plate', () => {
  type ShaderConfig = { setupUniforms: (set: (name: string, value: unknown) => void) => void };
  const quad = { setOrigin: () => quad, setDepth: () => quad, setBlendMode: () => quad, setVisible: () => quad };
  const shader = vi.fn((_config: ShaderConfig, _x: number, _y: number, _w: number, _h: number) => quad);
  const scene = { width: 24, height: 12, objects: [], sheet: { w: 1, h: 1 } };
  const baked = { grid: { w: 6, h: 3 }, seam: 0, fieldKey: 'field', baseKey: 'base', rampKey: 'ramp' };
  const water = new StillWater({ add: { shader } } as never, 12, 8, scene, 4, () => 0, '', 2.6, undefined, undefined, undefined, undefined, baked);
  water.addUnit('1,0', { x: 12, y: 0, w: 12, h: 12, plateKey: 'plate', toneKey: 'tone', shadeKey: 'shade' });
  water.setView(92, 48);

  expect(shader).toHaveBeenCalledTimes(2);
  for (const [config, x, y, w, h] of shader.mock.calls) {
    expect([x, y, w, h]).toEqual([15, 8, 3, 3]);
    const uniforms = new Map<string, unknown>();
    config.setupUniforms((name, value) => uniforms.set(name, value));
    const cell = Number(uniforms.get('uArt'));
    const [ux, uy, uw, uh] = uniforms.get('uUnit') as number[];
    // The shader's cell index near both edges and in the middle of each of the 12 plate pixels (1 scene px each) the unit covers, in x and in y.
    const cells = (from: number, span: number, size: number, offset: number) =>
      Array.from({ length: 12 }, (_, px) => [0.05, 0.5, 0.95].map((at) => Math.floor(((from + ((px + at) / 12) * span) * size + offset) / cell)));
    for (const row of [cells(ux!, uw!, scene.width, STILL.grid.x), cells(uy!, uh!, scene.height, STILL.grid.y)]) {
      expect(row.map((pixel) => new Set(pixel).size)).toEqual(Array(12).fill(1)); // no cell edge runs through a pixel of the painting
      expect(new Set(row.map((pixel) => pixel[0])).size).toBe(12); // and no two pixels share a cell
    }
    expect(uniforms.get('uFieldCell')).toBe(4);
    expect(uniforms.get('uNightK')).toBe(0); // full light: no night's shore
    expect(uniforms.get('uGrid')).toEqual([6, 3]);
    expect(uniforms.get('uDashView')).toBe(0.5);
  }
});

describe('the shadows on the water go to the card only for the units whose water is seen', () => {
  const at = (x: number, y: number, w = 100, h = 100) => ({ r: { x, y, w, h } });
  const view = { x0: 1000, y0: 1000, x1: 1640, y1: 1360 };
  const card = {};
  const on = (): unknown => card;

  test('a unit in view and behind goes now; one out of view, a dry one and one already up do not', () => {
    const units = new Map([['seen', [at(0, 0), at(1100, 1100)]], ['up', [at(1200, 1200)]], ['away', [at(0, 0)]], ['dry', []]]);
    const up = new Map<string, ShadeUp>([['up', { on: card, drawn: 3 }]]);
    expect(shadeUploads(units, view, 3, up, on)).toEqual({ now: ['seen'], inView: 2 });
    // the canvases drawn once more: both that are seen are behind
    expect(shadeUploads(units, view, 4, up, on)).toEqual({ now: ['seen', 'up'], inView: 2 });
    // no view to go by (the screen route): every unit that has water
    expect(shadeUploads(units, undefined, 3, up, on)).toEqual({ now: ['seen', 'away'], inView: 3 });
  });

  test('a picture made again on the card (a new unit, a context that came back) counts as not uploaded', () => {
    const up = new Map<string, ShadeUp>([['u', { on: card, drawn: 3 }]]);
    const units = new Map([['u', [at(1100, 1100)]]]);
    expect(shadeUploads(units, view, 3, up, on).now).toEqual([]);
    expect(shadeUploads(units, view, 3, up, () => ({})).now).toEqual(['u']);
  });

  test('a walk that brings two units in at once: every unit seen is up to date in its first frame, and no frame uploads more than one', () => {
    const units = new Map([['top', [at(0, 1000, 600, 180)]], ['bottom', [at(0, 1180, 600, 180)]]]);
    const up = new Map<string, ShadeUp>();
    let entered = 0;
    let before = 0;
    for (let x = 1000; x > 400; x -= 3) {
      const v = { x0: x, y0: 1000, x1: x + 640, y1: 1360 };
      const { now, ahead, inView } = shadeUploads(units, v, 7, up, on);
      const sent = ahead === undefined ? now : [ahead];
      expect(sent.length).toBeLessThanOrEqual(1);
      for (const k of sent) up.set(k, { on: card, drawn: 7 });
      if (inView > before) entered += inView - before;
      before = inView;
      if (inView) expect([...units.keys()].filter((k) => up.get(k)?.drawn !== 7)).toEqual([]);
      if (x - SHADE_AHEAD > 600) expect(up.size).toBe(0);
    }
    expect(entered).toBe(2);
  });

  /** A streamed land on the cell route: one unit's water at scene px 2000, a camera 640 x 360 scene px wide, and a log of what happens on the card in order. */
  const mount = () => {
    const log: string[] = [];
    const heard = new Map<string, () => void>();
    const hear = { on: (e: string, f: () => void, c: unknown) => void heard.set(e, f.bind(c)), once: () => undefined, off: () => undefined };
    const quad: Record<string, unknown> = {};
    for (const k of ['setOrigin', 'setDepth', 'setBlendMode', 'setVisible', 'setPosition', 'setSize', 'setTextures', 'destroy']) quad[k] = () => quad;
    const cam = { ...hear, _follow: {}, panEffect: { isRunning: false }, shakeEffect: { isRunning: false }, useBounds: false, scrollX: 0, scrollY: 0, width: 1920, height: 1080, zoom: 12, visible: true, alpha: 1 };
    // the scroll is that of a zoomed camera: its middle stays put, so its left edge is at scrollX + 960 - 80 world px
    const look = (left: number): void => { cam.scrollX = left / 4 - 960 + 80; cam.scrollY = -540 + 45; };
    const source = { glTexture: { webGLTexture: {} } };
    const shade = { source: [source], refresh: () => void log.push('upload') };
    const world = {
      add: { shader: () => quad },
      cameras: { main: cam, cameras: [cam] },
      events: hear,
      renderer: { getMaxTextureSize: () => 8192, contextLost: false },
      textures: { get: () => shade, remove: () => undefined, addDynamicTexture: (key: string, width: number, height: number) => ({ key, width, height, clear: () => undefined, draw: () => void log.push('draw'), render: () => undefined }) },
    };
    const scene = { width: 4000, height: 1000, objects: [], sheet: { w: 1, h: 1 } };
    const baked = { grid: { w: 1000, h: 250 }, seam: 0, fieldKey: 'field', baseKey: 'base', rampKey: 'ramp' };
    const water = new StillWater(world as never, 0, 0, scene as never, 4, () => 0, '', 2.6, undefined, undefined, undefined, undefined, baked);
    water.cell = true;
    water.addUnit('1,0', { x: 1280, y: 0, w: 1280, h: 896, plateKey: 'plate', toneKey: 'tone', shadeKey: 'shade', rects: [{ x: 2000, y: 0, w: 100, h: 300 }] });
    const frame = (left: number): string[] => {
      log.length = 0;
      look(left);
      heard.get('followupdate')!();
      return [...log];
    };
    return { water, frame, source };
  };

  test('the choice is made after the camera has moved, and the upload lies before the water that reads it', () => {
    const { water, frame } = mount();
    water.shadeDrawn();
    expect(frame(0)).toEqual([]);
    expect(water.shades).toEqual({ inView: 0, uploads: 0 });
    // the shadows move while the water is out of view, then one camera move brings it in: its first frame has them
    water.shadeDrawn();
    expect(frame(1900)).toEqual(['upload', 'draw', 'draw']);
    expect(water.shades).toEqual({ inView: 1, uploads: 1 });
    expect(frame(1900)).toEqual(['draw', 'draw']);
    water.shadeDrawn();
    expect(frame(1900)).toEqual(['upload', 'draw', 'draw']);
  });

  test('water that comes in between two paintings of the shadows is uploaded in its first frame: a unit out of view is never taken for sent', () => {
    // the shadows are painted again at each tile the view moves (cast-layer.ts SNAP), so a missed upload lasts less than a tile and the walks compared on a card (24.12) did not show the fault planted here: this counts it
    const { water, frame } = mount();
    water.shadeDrawn();
    for (let i = 0; i < 3; i++) expect(frame(0)).toEqual([]);
    expect(frame(1900)).toEqual(['upload', 'draw', 'draw']);
    expect(water.shades).toEqual({ inView: 1, uploads: 1 });
    // out again and back with nothing painted between: the picture on the card is still the right one
    expect(frame(0)).toEqual([]);
    expect(frame(1900)).toEqual(['draw', 'draw']);
  });

  test('hidden water uploads nothing until it shows, and a context that came back or a unit laid again is uploaded', () => {
    const { water, frame, source } = mount();
    water.shadeDrawn();
    water.setVisible(false);
    expect(frame(1900)).toEqual([]);
    water.setVisible(true);
    expect(frame(1900)).toEqual(['upload', 'draw', 'draw']);
    source.glTexture.webGLTexture = {};
    expect(frame(1900)).toEqual(['upload', 'draw', 'draw']);
    water.addUnit('1,0', { x: 1280, y: 0, w: 1280, h: 896, plateKey: 'plate', toneKey: 'tone', shadeKey: 'shade', rects: [{ x: 2000, y: 0, w: 100, h: 300 }] });
    expect(frame(1900)).toEqual(['upload', 'draw', 'draw']);
  });

  test('every other reader of a unit\'s shadows reads its canvas, never the picture on the card', () => {
    const src = readFileSync(new URL('../src/painted.ts', import.meta.url), 'utf8');
    // the threads' shade (bladeShadeOf), the shade reader's ask (askShade) and the cover's (sampleShadeUnits): each takes the texture for its canvas
    const reads = src.split(/this\.waterUnits\.get\([^)]*\)\?\.shade;/);
    expect(reads.length - 1).toBe(3);
    const users = [...src.matchAll(/this\.waterUnits\.get\([^)]*\)\?\.shade;/g)].map((m) => src.slice(m.index, src.indexOf('\n  }\n', m.index)));
    for (const u of users) {
      expect(u).toMatch(/tex\.(getContext\(\)\.getImageData|canvas)\b/);
      expect(u).not.toMatch(/glTexture|setTexture|tex\.key/);
    }
    // and the picture on the card is named to the still water alone
    expect(src.match(/shadeKey: shade\.key/g)).toHaveLength(1);
    expect(src.match(/painted:water-shade@/g)).toHaveLength(1);
    // the other ways to a unit's texture: a loop over the units (streamWater's drop and copyShadeUnits), another name for it. One more of either is a new reader: it asks for its own upload
    expect(src.match(/ of this\.waterUnits\b/g)).toHaveLength(2);
    expect(src.match(/waterUnits\.(values|entries|forEach)\b/g)).toHaveLength(1);
    expect(src.match(/painted:water-shade\b/g)).toHaveLength(4);
  });
});

describe('the still water numbers (v10)', () => {
  test('the darks can only take light off, and never more than a fixed share: no black middle', () => {
    const worst = (1 - STILL.depth.drop) * STILL.streak.darkMul * STILL.patch.mul * Math.min(STILL.wet.mul, 1) * STILL.wet.thingMul;
    expect(STILL.depth.drop).toBeGreaterThan(0);
    expect(STILL.streak.darkMul).toBeLessThanOrEqual(1);
    expect(STILL.wet.mul).toBeLessThanOrEqual(1);
    expect(STILL.wet.thingMul).toBeLessThanOrEqual(1);
    // every multiplier stacked on one pixel (they never all meet) still leaves more than half of the painting's light
    expect(worst).toBeGreaterThan(0.5);
  });

  test('the lights are small additions', () => {
    expect(STILL.dash.add).toBeGreaterThan(0);
    expect(STILL.dash.add).toBeLessThan(0.3);
    expect(STILL.patch.lift).toBeLessThan(0.1);
    expect(STILL.foam.add).toBeGreaterThan(0);
    expect(STILL.foam.add).toBeLessThan(0.6);
  });

  test('the dashes are short, thin and sparse: a few cells in a hundred, two to a few pixels long inside their cell', () => {
    expect(STILL.dash.prob).toBeGreaterThan(0);
    expect(STILL.dash.prob).toBeLessThan(0.2);
    expect(STILL.dash.minLen).toBeGreaterThanOrEqual(1);
    expect(STILL.dash.maxLen).toBeLessThanOrEqual(STILL.dash.cell);
    expect(STILL.dash.maxLen).toBeGreaterThanOrEqual(STILL.dash.minLen);
  });

  test('the foam breathes between two widths and is broken by its noise cut', () => {
    expect(STILL.foam.hi).toBeGreaterThan(STILL.foam.lo);
    expect(STILL.foam.cut).toBeGreaterThan(0);
    expect(STILL.foam.cut).toBeLessThan(1);
  });

  test('the effect cell is one pixel of the plate and the cells start at its corner', () => {
    expect(STILL_CELL).toBe(1);
    expect(STILL.grid).toEqual({ x: 0, y: 0 });
  });
});

describe('the shader source', () => {
  test('writes the identity off the water: 1 for the darks, 0 for the lights', () => {
    expect(STILL_FS).toContain('float ident = uPass < 0.5 ? 1.0 : 0.0;');
    expect(STILL_FS).toContain('if (fd.a < 0.5) { gl_FragColor = vec4(vec3(ident), 1.0); return; }');
  });

  test('takes its numbers from the object it is built from', () => {
    const other: StillNumbers = { ...STILL, foam: { ...STILL.foam, cut: 0.31 }, grid: { x: 0.5, y: 0.25 } };
    const fs = stillFs(other);
    expect(fs).toContain('smoothstep(0.31 - 0.08, 0.31 + 0.08, nf');
    expect(fs).toContain('vec2(0.500, 0.250)');
    expect(STILL_FS).toContain(`smoothstep(${STILL.foam.cut.toFixed(2)} - 0.08`);
    expect(fs).not.toBe(STILL_FS);
  });

  test('keeps the darks out of the dark: the floor is a little above the encoded brightness of L* 12 (0.126)', () => {
    expect(STILL.floor).toBeGreaterThan(0.126);
    expect(STILL.floor).toBeLessThan(0.3);
    expect(STILL_FS).toContain('m = max(m, min(1.0, 0.190 / max(lit, 0.001)));');
  });

  test('caps the step the darks may take in L* below the references\' deepest step (16.24)', () => {
    expect(STILL.maxStep).toBeGreaterThan(0);
    expect(STILL.maxStep).toBeLessThan(16.24);
    expect(STILL_FS).toContain('11.0 / lcube');
  });

  test('what the dashes add follows the painting\'s brightness under them', () => {
    expect(STILL_FS).toContain('float keep = clamp(0.15 + 1.4 * texture2D(uBase, uvA).r');
  });

  test('has balanced braces and one main', () => {
    const open = (STILL_FS.match(/\{/g) ?? []).length;
    const close = (STILL_FS.match(/\}/g) ?? []).length;
    expect(open).toBe(close);
    expect((STILL_FS.match(/void main/g) ?? []).length).toBe(1);
  });
});

describe('the water hue family and the midday glare (order v11b)', () => {
  test('the hue pull only moves bluer water toward the teal, by a bounded turn; the glare is bounded and the evening is outside it', () => {
    const { pull, glare } = STILL.depth;
    expect(pull.k).toBeGreaterThan(0);
    expect(pull.k).toBeLessThanOrEqual(1);
    expect(pull.max).toBeLessThanOrEqual(15);
    expect(pull.to).toBeGreaterThan(150);
    expect(pull.to).toBeLessThan(190);
    expect(glare.max).toBeLessThanOrEqual(3);
    expect(glare.k).toBeGreaterThan(0);
    expect(STILL_FS).toContain('uNoon');
  });
});

describe('the outline at the waterline', () => {
  test('the shader takes the water\'s coverage smoothly near the bank, on wet and dry texels alike, and a texel speaks for itself away from it', () => {
    expect(RIM).toBeGreaterThanOrEqual(STILL.foam.hi + 2); // the foam's widest reach, and the spline's
    expect(STILL_FS).toContain(`bool rim = fd.a >= 0.5 ? fd.b * 255.0 / 4.0 < ${RIM.toFixed(1)}`);
    expect(STILL_FS).toContain('if (rim) {');
    expect(STILL_FS).toContain('float wk = bspline(kx, ff.x) * bspline(ky, ff.y);');
    // half the coverage, but for the stone of what hangs over the water, where the plate's own pixels end it (water-overhang.ts)
    expect(STILL_FS).toContain('if (cov < 0.5 && (cov < 0.05 || texture2D(uBody, uvA).b < 0.5)) { gl_FragColor = vec4(vec3(ident), 1.0); return; }');
    expect(STILL_FS).toContain('} else if (fd.a < 0.5) { gl_FragColor = vec4(vec3(ident), 1.0); return; }');
  });

  test('the layer fades to the painting\'s own colour at the bank, and the foam and the dashes give back less light in the dark', () => {
    expect(STILL.edge[0]).toBeLessThan(1);
    expect(STILL.edge[1]).toBeLessThanOrEqual(3);
    expect(STILL_FS).toContain('darkOut = mix(vec3(1.0), darkOut, soft);');
    expect(STILL.night.k).toBeLessThan(0.5);
    expect(STILL.night.k).toBeGreaterThan(0);
    expect(STILL_FS).toContain('* hour * foam) * dim;');
    // the murky shallows (blue about red in the plate) carry no foam, the clear ones all of it
    expect(STILL.foam.clear[0]).toBeGreaterThan(0);
    expect(STILL.foam.clear[1]).toBeLessThan((175 - 110) / 255);
    expect(STILL_FS).toContain('pf0.b - pf0.r');
    expect(STILL_FS).toContain('* hour * dash');
  });

  test('the night\'s shore is off by day, whole in the dark, and moves in steps between', () => {
    expect(nightOf([1, 1, 1])).toBe(0);
    expect(nightOf([STILL.night.to, STILL.night.to, STILL.night.to])).toBe(0);
    expect(nightOf([0.1, 0.2, 0.4])).toBe(1);
    let last = 1;
    for (let l = STILL.night.from; l <= STILL.night.to; l += 0.005) {
      const k = nightOf([l, l, l]);
      expect(k * 64).toBe(Math.round(k * 64));
      expect(k).toBeLessThanOrEqual(last);
      last = k;
    }
    // by day the shader takes the old lift and nothing of the night's
    expect(STILL_FS).toMatch(/if \(uRamp > 0\.5 && uNightK > 0\.0\) \{[\s\S]*?\} else if \(uRamp > 0\.5\) add \+= own0/);
  });

  test('a brighter line at the bank is one number, and where the water\'s field ends it stays at the passed strength', () => {
    const at = (line: number): string => stillFs({ ...STILL, shore: { ...STILL.shore, line } });
    expect(STILL_FS).toContain('up += mix(7.0, 14.0, soft)');
    expect(at(20)).toContain('up += mix(7.0, 20.0, soft)');
    expect(at(4)).toContain('up += mix(4.0, 4.0, soft)');
  });

  test('the foam\'s two noises run only within its reach, and the sun\'s sweep only while there is a sun: both are 0 past that', () => {
    expect(STILL_FS).toMatch(/float foam = 0\.0;\n {2}if \(dS < width \+ 1\.0\) \{\n {4}float nf = [\s\S]*?smoothstep\(width - 0\.2, width \+ 1\.0, dS\)/);
    const sweep = STILL_FS.slice(STILL_FS.indexOf('if (uDash > 0.0) {'));
    expect(sweep.match(/^ {2}add \+= .*$/gm)).toHaveLength(2);
    for (const line of sweep.match(/^ {2}add \+= .*$/gm)!) expect(line).toContain('* uDash *');
  });

  test('a small body of water carries no foam, and the still pool no dashes of light; the stream keeps the dashes, the river and the lake both', () => {
    // the strengths the valley's ramp holds, 0 to 255: the beach pool 25, the small stream 32, the river and the lake 179
    expect(32 / 255).toBeLessThan(STILL.small[0]);
    expect(179 / 255).toBeGreaterThan(STILL.small[1]);
    expect(25 / 255).toBeLessThan(STILL.flow[0]);
    expect(32 / 255).toBeGreaterThan(STILL.flow[1]);
    expect(STILL_FS).toContain('foam *= open;');
    expect(STILL_FS).toContain('* sMid * flow;');
    expect(STILL_FS).toContain('* sMid * flow * room');
  });

  test('the cubic B-spline weights of the four texels sum to one', () => {
    const w = (o: number, t: number) => (o < 0 ? (1 - t) ** 3 / 6 : o === 0 ? (3 * t ** 3 - 6 * t ** 2 + 4) / 6 : o === 1 ? (-3 * t ** 3 + 3 * t ** 2 + 3 * t + 1) / 6 : t ** 3 / 6);
    for (const t of [0, 0.25, 0.5, 0.9]) expect([-1, 0, 1, 2].reduce((n, o) => n + w(o, t), 0)).toBeCloseTo(1, 12);
    expect(STILL_FS).toContain('(3.0 * t * t * t - 6.0 * t * t + 4.0) / 6.0');
    expect(STILL_FS).toContain('(-3.0 * t * t * t + 3.0 * t * t + 3.0 * t + 1.0) / 6.0');
  });
});

test('the dashes and the ripples on still water move by whole rows, so a wind that blows across them does not make them flicker', () => {
  // the rows are picked by a hash: a row number that carries a fraction of the drift is another number every frame
  const fract = (v: number) => v - Math.floor(v);
  const hash = (x: number, y: number) => {
    const p = [fract(x * 0.1031), fract(y * 0.1031), fract(x * 0.1031)] as const;
    const d = p[0] * (p[1] + 33.33) + p[1] * (p[2] + 33.33) + p[2] * (p[0] + 33.33);
    return fract((p[0] + d + p[1] + d) * (p[2] + d));
  };
  const turned = (row: (y: number, drift: number) => number) => {
    let n = 0;
    for (let y = 0; y < 200; y++) for (let f = 1; f < 60; f++) {
      const before = row(y, (f - 1) * 0.01), now = row(y, f * 0.01); // under one row of drift in all
      if (hash(before, 41.3) < 0.15 !== hash(now, 41.3) < 0.15) n++;
    }
    return n;
  };
  expect(turned((y, drift) => y - drift)).toBeGreaterThan(1000); // what flickered
  const body = /vec2 carried\(vec2 a, vec2 d\) \{ return vec2\(a\.x - d\.x, (.+)\); \}/.exec(STILL_FS)?.[1];
  expect(body).toBe('a.y - floor(d.y)');
  expect(turned((y, drift) => y - Math.floor(drift))).toBe(0);
  expect(STILL_FS).toMatch(/vec2 dq = carried\(a, drift \* /);
  expect(STILL_FS).toMatch(/ripple\(carried\(a, drift \* /);
});

describe('hold=seewater, a measure of light through water', () => {
  const LEVER = /uBed|seeT|seeB|seeI/;
  const reads = (text: string): number => (text.match(/texture2D\(/g) ?? []).length;

  test("the players' text carries nothing of the lever", () => {
    expect(stillFs(STILL)).toBe(STILL_FS);
    expect(stillFs(STILL, false)).toBe(STILL_FS);
    expect(STILL_FS).not.toMatch(LEVER);
  });

  test("the lever's text is the players' text with the lever's own lines, and nothing else moved", () => {
    const see = seeFs();
    expect(see).not.toBe(STILL_FS);
    // the one line the lever rewrites is the strength's, whose read of the ramp it shares; every other line of the lever is added whole
    const back = see
      .split('\n')
      .map((line) => (line === '  float strength = uRamp > 0.5 ? seeB.g : 1.0;' ? '  float strength = uRamp > 0.5 ? texture2D(uBody, uvA).g : 1.0;' : line))
      .filter((line) => !LEVER.test(line))
      .join('\n');
    expect(back).toBe(STILL_FS);
  });

  test('one read more a cell, and it is the bed, in the lights pass', () => {
    const see = seeFs();
    expect(reads(see)).toBe(reads(STILL_FS) + 1);
    expect((see.match(/texture2D\(uBed/g) ?? []).length).toBe(1);
    // the darks pass ends at its return: the bed is read after it
    expect(see.indexOf('texture2D(uBed')).toBeGreaterThan(see.indexOf('gl_FragColor = vec4(darkOut, 1.0);'));
    expect(see).toContain('darkOut *= 1.0 - seeT;');
  });

  test('the water lets everything through at the bank and the red goes first', () => {
    const through = (depth: number, strength: number) => SEE.absorb.map((k) => Math.exp(-k * depth * (0.5 + strength)));
    expect(through(0, 1)).toEqual([1, 1, 1]);
    const [r, g, b] = through(1, 1) as [number, number, number];
    expect(r).toBeLessThan(g);
    expect(g).toBeLessThan(b);
    expect(b).toBeLessThan(0.25);
  });
});
