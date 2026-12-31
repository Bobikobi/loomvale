/**
 * The lights' boxes and her shadow's patch drawn by the shader of pool-box-gl.ts in a bare WebGL2 context against the processor's fill (pool-box.ts fillBoxAll, pool-casters.ts shadePatch), texel
 * by texel at bar 0, on made-up land, colours and shadows. Run with gpu-parity.ts by the browser test `game/e2e/gpu-parity.ts`; no scene, no Phaser.
 */
import type { ParityCase } from './gpu-parity';
import { type BoxInputs, type BoxTexels, fillBoxAll, layShare } from './pool-box';
import { BOX_FS, BOX_VS, BoxGl, type CardDevice, UNITS } from './pool-box-gl';
import { type HerShade, shadeLut, shadePatch } from './pool-casters';
import { FACE_SHARE, type Standing, WATER } from './standing';

interface Target {
  f: WebGLFramebuffer;
  t: WebGLTexture;
  w: number;
  h: number;
}

/** A bare WebGL2 context as the boxes' card. */
function bareCard(gl: WebGL2RenderingContext): CardDevice<WebGLTexture, Target> & { target(w: number, h: number): Target; read(t: Target): Uint32Array } {
  const program = gl.createProgram()!;
  for (const [kind, text] of [[gl.VERTEX_SHADER, BOX_VS], [gl.FRAGMENT_SHADER, BOX_FS]] as const) {
    const s = gl.createShader(kind)!;
    gl.shaderSource(s, text);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`box shader: ${gl.getShaderInfoLog(s)}`);
    gl.attachShader(program, s);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`box shader: ${gl.getProgramInfoLog(program)}`);
  gl.useProgram(program);
  UNITS.forEach((name, i) => gl.uniform1i(gl.getUniformLocation(program, name), i));
  gl.bindVertexArray(gl.createVertexArray());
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
    picture,
    send: (t, x, y, w, h, bytes) => {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    },
    drop: (t) => gl.deleteTexture(t),
    draw: (target, pictures, u, most, clear) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.f);
      gl.viewport(0, 0, target.w, target.h);
      if (clear) {
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
      gl.enable(gl.BLEND);
      gl.blendEquation(most ? gl.MAX : gl.FUNC_ADD);
      gl.blendFunc(gl.ONE, most ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
      pictures.forEach((t, i) => {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, t);
      });
      for (const [name, v] of Object.entries(u)) gl.uniform4iv(gl.getUniformLocation(program, name), v as number[]);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    target: (w, h) => {
      const t = picture(w, h);
      const f = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      return { f, t, w, h };
    },
    read: ({ f, w, h }) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      const px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const u = new Uint32Array(px.buffer);
      const out = new Uint32Array(w * h);
      // the target's first row is the card's last
      for (let y = 0; y < h; y++) out.set(u.subarray((h - 1 - y) * w, (h - y) * w), y * w);
      return out;
    },
  };
}

/** A case's tally, texel by texel. */
function tally(c: ParityCase, card: Uint32Array, cw: number, cpu: Uint32Array, w: number, h: number): void {
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = card[y * cw + x]!;
      const b = cpu[y * w + x]!;
      c.compared++;
      if (a === b) continue;
      let d = 0;
      for (const s of [0, 8, 16, 24]) d = Math.max(d, Math.abs(((a >>> s) & 255) - ((b >>> s) & 255)));
      c.maxDiff = Math.max(c.maxDiff, d);
      if (d > 2) c.over2++;
      if (!(a >>> 24) && b >>> 24) c.cpuOnly++;
      if (a >>> 24 && !(b >>> 24)) c.gpuOnly++;
    }
  }
}

/** Two cases, the box and her patch, over a run of refills: the light walks (off the land's edge too), its reach and gain step, shadows come and go, the land's field is made again. */
export function runBoxParity(): ParityCase[] {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) throw new Error('box parity: no WebGL2 context');
  let seed = 11;
  const rnd = (n: number): number => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    return Math.floor((seed / 0x80000000) * n);
  };
  const size = 266;
  const c = size / 2;
  const SHADE = shadeLut(2);
  const ux = new Int8Array(size * size);
  const uy = new Int8Array(size * size);
  const stamps = [130, 118].map((R) => {
    const s = new Uint8Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = c - (x + 0.5);
        const dy = c - (y + 0.5);
        const d = Math.hypot(dx, dy) || 1;
        ux[y * size + x] = Math.round((dx / d) * 127);
        uy[y * size + x] = Math.round((dy / d) * 127);
        s[y * size + x] = Math.round(255 * Math.max(0, 1 - Math.hypot(dx, dy * 1.6) / R));
      }
    }
    return s;
  });
  const field = (): Standing => {
    const [w, h] = [700, 500];
    const st: Standing = { w, h, mask: new Uint8Array(w * h), nx: new Int8Array(w * h), ny: new Int8Array(w * h) };
    for (let k = 0; k < 90; k++) {
      const [x0, y0, pw, ph, v] = [rnd(w), rnd(h), 8 + rnd(60), 8 + rnd(90), rnd(6) ? 1 : rnd(2) ? 2 : WATER];
      for (let y = y0; y < Math.min(h, y0 + ph); y++) {
        for (let x = x0; x < Math.min(w, x0 + pw); x++) {
          st.mask[y * w + x] = v;
          st.nx[y * w + x] = rnd(255) - 127;
          st.ny[y * w + x] = rnd(255) - 127;
        }
      }
    }
    return st;
  };
  const shade = (x: number, y: number): HerShade => {
    const [w, h] = [20 + rnd(90), 10 + rnd(60)];
    return { x, y, w, h, s: Uint8Array.from({ length: w * h }, () => (rnd(3) ? rnd(17) : 0)) };
  };
  const lutOf = (): Uint8Array => Uint8Array.from({ length: (Math.ceil(255 * FACE_SHARE[2]) + 2) * 3 }, () => rnd(256));
  try {
    const d = bareCard(gl);
    const box: ParityCase = { name: "the lights' boxes on the card", compared: 0, maxDiff: 0, over2: 0, cpuOnly: 0, gpuOnly: 0, uses: [], bar: 0 };
    const patch: ParityCase = { ...box, name: "her shadow's patch on the card", uses: [] };
    // a part of the rule is named only once a lit texel took it, so the made-up land cannot lose one unseen
    const used = new Set<string>();
    const card = new BoxGl(d, size, SHADE, [ux, uy]);
    const lights = [0, 1, 2].map(() => ({ card: card.card(), target: d.target(size, size), t: { u32: new Uint32Array(size * size), clean: new Uint32Array(size * size) } as BoxTexels, at: [0, 0] as [number, number] }));
    const her = d.target(400, 300);
    let st = field();
    for (let round = 0; round < 12; round++) {
      if (round % 5 === 4) st = field();
      for (const [k, l] of lights.entries()) {
        const p: BoxInputs = { size, stamp: stamps[rnd(2)]!, off: round % 2 ? rnd(17) - 8 : 0, lut: lutOf(), water: lutOf(), ux, uy, st: round % 6 === 5 ? undefined : st, x0: -180 + k * 90 + round * 47, y0: -120 + k * 40 + round * 23, shade: SHADE };
        l.at = [p.x0 + c, p.y0 + c];
        if (rnd(4)) {
          const sh = (l.t.share ??= new Uint8Array(size * size));
          l.t.shareBox = layShare(sh, size, p.x0, p.y0, [shade(p.x0 - 20 + rnd(size), p.y0 - 20 + rnd(size)), shade(p.x0 + rnd(size), p.y0 + rnd(size))]);
        } else l.t.share = l.t.shareBox = undefined;
        fillBoxAll(l.t, p);
        card.fill(l.target, l.card, p, l.t.share, l.t.shareBox);
        tally(box, d.read(l.target), size, l.t.u32, size, size);
        for (let i = 0; i < size * size; i++) {
          if (!p.stamp[i]) continue;
          if (l.t.share?.[i]) used.add('share');
          const [x, y] = [p.x0 + (i % size), p.y0 + Math.floor(i / size)];
          const m = p.st && x >= 0 && y >= 0 && x < p.st.w && y < p.st.h ? p.st.mask[y * p.st.w + x] : 0;
          if (m) used.add(m === 2 ? 'pane' : m === WATER ? 'water' : 'facing');
        }
      }
      const [hx, hy] = lights[1]!.at;
      const own = [{ ...shade(hx - 60, hy - 10), k: 1 }, { ...shade(hx - 30, hy + 5), k: 2 }, { ...shade(hx - 45, hy - 20), k: 1 }];
      const cpu = shadePatch(lights.map((l) => ({ u32: l.t.u32, at: l.at, share: l.t.share, clean: l.t.clean })), size, own, SHADE)!;
      card.patch(her, her.w, her.h, lights, own);
      tally(patch, d.read(her), her.w, cpu.u32, cpu.w, cpu.h);
      if (cpu.u32.some((v) => v !== 0)) patch.uses = ['patch'];
    }
    box.uses = [...used];
    return [box, patch];
  } finally {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
