import { describe, expect, test, vi } from 'vitest';

import { STILL, STILL_CELL, STILL_FS, RIM, nightOf, stillFs, type StillNumbers } from '../src/waterstill.js';
import { StillWater } from '../src/waterstill-layers.js';

vi.mock('phaser', () => ({ BlendModes: { MULTIPLY: 1, ADD: 2 } }));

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
    expect(STILL_FS).toContain('if (cov < 0.5) { gl_FragColor = vec4(vec3(ident), 1.0); return; }');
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

  test('the foam\'s two noises run only within its reach and for the day\'s body, and the sun\'s sweep only while there is a sun: both are 0 past that', () => {
    expect(STILL_FS).toMatch(/float foam = 0\.0;\n {2}float nf = 0\.5;\n {2}if \(dS < width \+ 1\.0 \|\| \(uPass > 0\.5 && uNightK < 1\.0\)\) \{\n {4}nf = [\s\S]*?smoothstep\(width - 0\.2, width \+ 1\.0, dS\)/);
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
    expect(STILL_FS).toContain('* sMid * flow * uNightK;'); // the night's dashes
    expect(STILL_FS).toContain('wChain *= sMid * flow *'); // the day's chains
    expect(STILL_FS).toContain('* sMid * flow * room');
  });

  test('the cubic B-spline weights of the four texels sum to one', () => {
    const w = (o: number, t: number) => (o < 0 ? (1 - t) ** 3 / 6 : o === 0 ? (3 * t ** 3 - 6 * t ** 2 + 4) / 6 : o === 1 ? (-3 * t ** 3 + 3 * t ** 2 + 3 * t + 1) / 6 : t ** 3 / 6);
    for (const t of [0, 0.25, 0.5, 0.9]) expect([-1, 0, 1, 2].reduce((n, o) => n + w(o, t), 0)).toBeCloseTo(1, 12);
    expect(STILL_FS).toContain('(3.0 * t * t * t - 6.0 * t * t + 4.0) / 6.0');
    expect(STILL_FS).toContain('(-3.0 * t * t * t + 3.0 * t * t + 3.0 * t + 1.0) / 6.0');
  });
});
