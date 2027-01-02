/**
 * The bodies lit by the card's run of pool-body-gl.ts in a bare WebGL2 context against the processor's fill (pool-casters.ts bodyTexels), texel by texel: the very cases gpu-parity.ts
 * lights, all the bodies under one grade asked together and drawn in one run, as the pool draws a drawing's bodies, each into a target a little larger than itself. Run with gpu-parity.ts
 * by the browser test `game/e2e/gpu-parity.ts`; no scene, no Phaser.
 */
import { compareTexels } from './gpu-body-light';
import type { ParityCase } from './gpu-parity';
import type { GradeRow, GradeTop } from './grade-shader';
import { type BodyDevice, BodyGl, SHARED, bodyPrograms } from './pool-body-gl';
import type { BodyAsk } from './pool-body-page';

/** One body of a case: what the card is asked, the grade it is lit under, the processor's texels (`ask.r.w` a row) and what the case reads. */
export interface CardCase {
  name: string;
  ask: BodyAsk;
  grade?: { row: GradeRow; top: GradeTop };
  cpu: Uint32Array;
  uses: string[];
}

interface Target {
  f: WebGLFramebuffer;
  t: WebGLTexture;
  w: number;
  h: number;
}

/** The room the rig gives a body's target over its raster (its own margin: the pool's targets are roomier, painted-pool.ts bodyTargetOf). */
const ROOM = 8;

/** A bare WebGL2 context as the bodies' card. */
function bareCard(gl: WebGL2RenderingContext, passes: number, lutMax: number): BodyDevice<WebGLTexture, Target> & { target(w: number, h: number): Target; pixels(t: Target): Uint8Array } {
  const programs = bodyPrograms(passes, lutMax).map((text, k) => {
    const program = gl.createProgram()!;
    for (const [kind, src] of [[gl.VERTEX_SHADER, text.vs], [gl.FRAGMENT_SHADER, text.fs]] as const) {
      const s = gl.createShader(kind)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`body shader ${k}: ${gl.getShaderInfoLog(s)}`);
      gl.attachShader(program, s);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`body shader ${k}: ${gl.getProgramInfoLog(program)}`);
    const types = new Map<string, number>();
    for (let i = 0; i < (gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number); i++) {
      const u = gl.getActiveUniform(program, i)!;
      types.set(u.name, u.type);
    }
    gl.useProgram(program);
    text.units.forEach((name, i) => gl.uniform1i(gl.getUniformLocation(program, name), i));
    return { program, types };
  });
  gl.bindVertexArray(gl.createVertexArray());
  const set = (k: number, u: Readonly<Record<string, number | readonly number[]>>): void => {
    const { program, types } = programs[k]!;
    gl.useProgram(program);
    for (const name in u) {
      const type = types.get(name);
      // a number the program does not read (the compiler took it out)
      if (type === undefined) continue;
      const at = gl.getUniformLocation(program, name);
      const v = u[name]!;
      if (typeof v === 'number') {
        if (type === gl.FLOAT) gl.uniform1f(at, v);
        else gl.uniform1i(at, v);
      } else if (type === gl.INT_VEC4) gl.uniform4iv(at, v as number[]);
      else if (type === gl.FLOAT_VEC3) gl.uniform3fv(at, v as number[]);
      else if (type === gl.FLOAT_VEC4) gl.uniform4fv(at, v as number[]);
      else throw new Error(`body parity: ${name} is of a kind the rig does not set (${type})`);
    }
  };
  const picture = (w: number, h: number): WebGLTexture => {
    const t = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  };
  return {
    ready: () => !gl.isContextLost(),
    epoch: () => gl,
    widest: () => gl.getParameter(gl.MAX_TEXTURE_SIZE) as number,
    // the rig's programs are made with it: a wrong shader stops the proof at once
    make: () => undefined,
    picture,
    send: (t, x, y, w, h, bytes) => {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    },
    drop: (t) => gl.deleteTexture(t),
    read: (target) => target.t,
    set,
    draw: (k, target, pictures, u, n, clear) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.f);
      gl.viewport(0, 0, target.w, target.h);
      if (clear) {
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
      // each texel as it is, its alpha too
      gl.disable(gl.BLEND);
      set(k, u);
      pictures.forEach((t, i) => {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, t);
      });
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    },
    destroy: () => {
      for (const { program } of programs) gl.deleteProgram(program);
    },
    target: (w, h) => {
      const t = picture(w, h);
      const f = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error(`body parity: a target of ${w} x ${h} is not whole`);
      return { f, t, w, h };
    },
    // the target's texels, its first row first (the target's first row is the card's last)
    pixels: (target) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.f);
      const all = new Uint8Array(target.w * target.h * 4);
      gl.readPixels(0, 0, target.w, target.h, gl.RGBA, gl.UNSIGNED_BYTE, all);
      const row = target.w * 4;
      for (let y = 0; y < target.h >> 1; y++) {
        const a = y * row;
        const b = (target.h - 1 - y) * row;
        const top = all.slice(a, a + row);
        all.copyWithin(a, b, b + row);
        all.set(top, b);
      }
      return all;
    },
  };
}

/**
 * Every case lit by the card's run against the processor's texels: the cases of one grade in one run, twice over (the second run finds the sheets' pictures sent and the targets
 * drawn once already, as every drawing after the first does), then each alone into one roomy target a larger body was drawn into before it. A texel outside a body's raster must
 * stay clear.
 */
export function runBodyParity(cases: readonly CardCase[], passes: number, lutMax: number): ParityCase[] {
  const gl = document.createElement('canvas').getContext('webgl2', { antialias: false, premultipliedAlpha: false });
  if (!gl) throw new Error('body parity: no WebGL2 context');
  const d = bareCard(gl, passes, lutMax);
  try {
    const card = new BodyGl(d, { p1: d.target(...SHARED.p1), s1: d.target(...SHARED.s1), s2: d.target(...SHARED.s2) });
    const targets = cases.map((c) => d.target(c.ask.r.w + ROOM, c.ask.r.h + ROOM));
    const grades = [...new Set(cases.map((c) => c.grade?.row))];
    const out: ParityCase[] = [];
    while (card.warm());
    // a sheet goes over as many drawings as its pictures need room (SHEET_LIMITS), one sheet at a time: each case's sheet first, as a walk meets them
    for (const c of cases) {
      for (let k = 0; k < 4 && !card.holds(c.ask.maps); k++) card.begin();
      if (!card.holds(c.ask.maps)) throw new Error(`body parity: the sheet of ${c.name} did not go to the card`);
    }
    /** A case's texels in target `t` against the processor's; a texel outside its raster must be clear. */
    const read = (c: CardCase, t: (typeof targets)[number], how: string): void => {
      const { w, h } = c.ask.r;
      const whole = d.pixels(t);
      const own = new Uint8Array(w * h * 4);
      for (let y = 0; y < h; y++) own.set(whole.subarray(y * t.w * 4, (y * t.w + w) * 4), y * w * 4);
      const tally = compareTexels(own, w, h, c.cpu, w);
      let spilt = 0;
      for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) if ((x >= w || y >= h) && whole[(y * t.w + x) * 4 + 3]) spilt++;
      out.push({ name: `${c.name}, ${how}`, ...tally, gpuOnly: tally.gpuOnly + spilt, uses: [...c.uses, 'card'] });
    };
    for (let run = 0; run < 2; run++) {
      for (const row of grades) {
        const group = cases.map((c, k) => ({ c, t: targets[k]! })).filter((e) => e.c.grade?.row === row);
        card.begin();
        for (const { c, t } of group) if (!card.add(c.ask, t, t.w, t.h)) throw new Error(`body parity: ${c.name} does not fit the card`);
        card.flush(group[0]!.c.grade);
        // nothing of the body outside its raster: the target's room stays clear
        if (run) for (const { c, t } of group) read(c, t, 'on the card');
      }
    }
    // a place in the list changes hands as she walks: every case once more into one roomy target, the largest first, so each after it finds a larger body's texels there. Its own
    // texels must be the same, and nothing of the last body may be left around them
    const roomy = d.target(Math.max(...cases.map((c) => c.ask.r.w)) + ROOM, Math.max(...cases.map((c) => c.ask.r.h)) + ROOM);
    for (const [k, c] of [...cases].sort((p, q) => q.ask.r.w * q.ask.r.h - p.ask.r.w * p.ask.r.h).entries()) {
      card.begin();
      if (!card.add(c.ask, roomy, roomy.w, roomy.h)) throw new Error(`body parity: ${c.name} does not fit the card`);
      card.flush(c.grade);
      read(c, roomy, k ? 'in a place a larger body had' : 'the first in a roomy place');
    }
    const err = gl.getError();
    if (err !== gl.NO_ERROR) throw new Error(`body parity: gl error ${err}`);
    if (card.sent.draws !== 2 * (2 * cases.length + 2 * grades.length) + 4 * cases.length) throw new Error(`body parity: ${card.sent.draws} draws for ${cases.length} bodies in ${grades.length} runs, twice`);
    return out;
  } finally {
    d.destroy();
    (gl.getExtension('WEBGL_lose_context') as { loseContext(): void } | null)?.loseContext();
  }
}
