// cost prototype 3 (manager 13.12 23:2x): A = all threads, layers = fewest depth points that keep every thread on the right side of every sprite it overlaps; B = open meadow only (ground + figure front) with today's clumps where they lie over a standing piece. Built on prototype 2: bend in the vertex shader (no per-frame member edits), one ground layer + foot-box layers. Threads as SpriteGPULayer members (one atlas made once, no textures at runtime) against today's blade layer (with the stall fix) and no grass.
// usage: tsx .scratch/rig/proto3.ts pairs|shots [frames] [rounds]
import { writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { Browser, sleep } from '../../game/e2e/cdp';
import { serve, wake } from '../../game/e2e/frame-probe';

const MODE = process.argv[2] ?? 'shots';
const FRAMES = Number(process.argv[3] ?? (MODE === 'pairs' ? 600 : 300));
const ROUNDS = Number(process.argv[4] ?? (MODE === 'pairs' ? 8 : 4));
const dir = join(process.cwd(), '.scratch/rig');
const { server, url } = await serve(join(process.cwd(), '.scratch/dist-fixed'));
const browser = await Browser.launch();
console.log('browser pid', (browser as unknown as { proc: { pid: number } }).proc.pid);
const out: unknown[] = [];
try {
  const page = await browser.newPage({ width: 1920, height: 1080, mobile: false, scale: 1 });
  await wake(page, url, 'core/west-bank', '&seethrough=0&hold=clock');
  const rend = await page.eval<string>(`(() => { const g = document.createElement('canvas').getContext('webgl'); const e = g && g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'n/a'; })()`);
  console.log('renderer', rend);
  if (/swiftshader|llvmpipe|software/i.test(rend)) throw new Error('software renderer');
  await page.eval(`(() => { __painted.setMinuteFirstDay(720); return 1; })()`);
  await page.waitFor('window.__painted.deferredDone()', 'deferred', 600_000, false);
  await page.eval(`(() => { const G = __game.world.game, gl = G.renderer.gl, B = __painted.blades, px = new Uint8Array(4);
    const R = window.__rig = { B, frames: [], own: [], on: false, t0: 0, s: 0, sets: { cut: [] }, full: [], kept: [], body: new Float32Array(32), bodyOn: null };
    G.events.on('prestep', () => { R.t0 = performance.now(); R.s = 0; });
    G.events.on('postrender', () => { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (R.on) { R.frames.push(performance.now() - R.t0); R.own.push(R.s); } });
    const boxes = new Map();
    const boxOf = (f) => { let b = boxes.get(f.texture.key + '|' + f.name); if (b) return b; const m = B.maskOf(f); b = { l: 1e9, r: -1, t: 1e9, b: -1, w: m.w };
      for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.d[y * m.w + x]) { b.l = Math.min(b.l, x); b.r = Math.max(b.r, x); b.t = Math.min(b.t, y); b.b = Math.max(b.b, y); }
      boxes.set(f.texture.key + '|' + f.name, b); return b; };
    R.movers = []; R.moverOn = true; R.listed = 0; R.boxOf = boxOf;
    G.events.on('prerender', () => {
      const w = __game.world, t = performance.now(), p = w.player;
      if (t - R.listed > 500) { R.listed = t; R.movers = w.children.list.filter((a) => a === p || (a.texture && !a.texture.key.startsWith('cast:') && (/creatures\\/(sparrow|crow|hare|roe|wolf)/.test(a.texture.key) || (/chars\\//.test(a.texture.key) && Math.hypot(a.x - p.x, a.y - p.y) > 4)))); }
      const list = [];
      if (R.moverOn) for (const a of R.movers) {
        if (!a.active || !a.visible) continue;
        const c = w.cameras.main.worldView; if (a.x < c.x - 16 || a.x > c.right + 16 || a.y < c.y - 16 || a.y > c.bottom + 32) continue;
        const b = boxOf(a.frame), sx = Math.abs(a.scaleX), sy = Math.abs(a.scaleY); if (b.r < 0) continue;
        const l = a.flipX ? b.w - 1 - b.r : b.l, r = a.flipX ? b.w - 1 - b.l : b.r, left = a.x - a.originX * a.displayWidth, top = a.y - a.originY * a.displayHeight;
        list.push({ a, d: a.depth, v: [left + ((l + r + 1) / 2) * sx, top + (b.b + 1) * sy, ((r - l + 1) / 2) * sx, (b.b - b.t + 1) * sy] });
      }
      for (const l of R.all || []) { l.mv.fill(0); let n = 0; for (const m of list) { if (n < 8 && m.d < l.depth && !(l.front && m.a === p)) l.mv.set(m.v, 4 * n++); } }
      R.s += performance.now() - t;
    });
    return 1; })()`);
  // the atlas, once: every thread shape (per-row offsets) at five leans, white, packed in shelves
  const atlas = await page.eval<string>(`fetch('_rig/threads.json').then((r) => r.json()).then((T) => {
    const R = __rig, w = __game.world; R.T = T;
    const shapes = new Map();
    for (const t of T) { const k = t[2].join(','); if (!shapes.has(k)) shapes.set(k, { id: 's' + shapes.size, dx: t[2] }); t.push(shapes.get(k).id); }
    const W = 2048, c = document.createElement('canvas'); c.width = W; c.height = W; const g = c.getContext('2d'); g.fillStyle = '#fff';
    const frames = []; let x = 0, y = 0, shelf = 0;
    for (const s of [...shapes.values()].sort((a, b) => b.dx.length - a.dx.length)) {
      const h = s.dx.length;
      for (let k = -2; k <= 2; k++) {
        const off = s.dx.map((d, r) => d + Math.round(k * (r / Math.max(1, h - 1)) ** 2)), half = 10, fw = 2 * half + 1;
        if (x + fw + 1 > W) { x = 0; y += shelf + 1; shelf = 0; }
        if (y + h > W) return 'atlas full';
        off.forEach((d, r) => g.fillRect(x + half + Math.max(-half, Math.min(half, d)), y + h - 1 - r, 1, 1));
        frames.push([s.id + ':' + k, x, y, fw, h]); x += fw + 1; shelf = Math.max(shelf, h);
      }
    }
    const tex = w.textures.addCanvas('rig:atlas', c); tex.setFilter(1);
    for (const [n, fx, fy, fw, fh] of frames) tex.add(n, 0, fx, fy, fw, fh);
    R.shapes = [...shapes.values()];
    return JSON.stringify({ threads: T.length, shapes: shapes.size, frames: frames.length, usedRows: y + shelf }); })`);
  console.log('atlas', atlas);
  if (atlas === 'atlas full') throw new Error(atlas);
  const build = () => page.eval<string>(`(() => { const R = __rig, w = __game.world, B = R.B, p = w.player, art = B.art, cam = w.cameras.main, v = cam.worldView, rn = w.game.renderer.renderNodes;
    for (const l of R.all || []) l.destroy(); R.all = [];
    R.sets = { cut: [] };
    const ft = B.thingOf(p), dc = p.depth - ft.ay / art;
    const x0 = Math.floor((v.x - B.x) * art) - 48, x1 = Math.ceil((v.right - B.x) * art) + 48, y0 = Math.floor((v.y - B.y) * art) - 8, y1 = Math.ceil((v.bottom - B.y) * art) + 40;
    const T = R.T.filter((t) => t[0] >= x0 && t[0] < x1 && t[1] >= y0 && t[1] <= y1).sort((a, b) => a[1] - b[1]);
    const CYCLE = [0, 1, 2, 1, 0, -1, -2, -1];
    R.body.fill(0); R.body.set([B.x + ft.ax / art, B.y + ft.ay / art, 64 / art, 40 / art]); R.bodyOn = R.body[2];
    const ALL = [-1e9, -1e9, 1e9, 1e9];
    const make = (list, depth, box) => {
      const layer = w.add.spriteGPULayer('rig:atlas', list.length);
      const use = [...new Set(list.map((t) => t[5]))];
      layer.setAnimations(use.map((id) => ({ name: id, duration: 2400, frames: CYCLE.map((k) => id + ':' + k) })));
      layer.setLighting(true).setDepth(depth);
      w.noCast.add(layer);
      // the vertex shader: a root near a body takes the frame leaned away from it (idx 1, 2 = lean +1, +2; 5, 6 = -1, -2 of the thread's own animation); a root outside uBox is not drawn
      const s = layer.submitterNode, base = s.programManager.currentConfig.base;
      let vs = base.vertexShader;
      const swap = (a, c) => { if (!vs.includes(a)) throw new Error('shader has no ' + a); vs = vs.replace(a, c); };
      swap('void main ()', 'uniform vec4 uBody[8];\\nuniform vec4 uBox;\\nuniform vec4 uMover[8];\\nvoid main ()');
      swap('float frame = animate(inFrame);', 'float frame = animate(inFrame);\\n{ vec2 root = vec2(positionX, positionY); float q = 0.0; float dir = 1.0; for (int i = 0; i < 8; i++) { vec4 b = uBody[i]; if (b.z <= 0.0) continue; vec2 d = root - b.xy; float qi = 1.0 - length(d / b.zw); if (qi > q) { q = qi; dir = d.x >= 0.0 ? 1.0 : -1.0; } } float k = q * 1.5 >= 0.75 ? 2.0 : (q * 1.5 >= 0.25 ? 1.0 : 0.0); if (k > 0.0) frame = inFrame.x + (dir > 0.0 ? k : 4.0 + k); }');
      swap('gl_Position = uProjectionMatrix * vec4(position.xy, 1.0, 1.0);', 'gl_Position = uProjectionMatrix * vec4(position.xy, 1.0, 1.0);\\nif (positionX < uBox.x || positionX > uBox.z || positionY < uBox.y || positionY > uBox.w) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);\\nfor (int i = 0; i < 8; i++) { vec4 m = uMover[i]; if (m.z <= 0.0) continue; if (positionY <= m.y + 0.5 * scaleY && positionY > m.y - m.w && abs(positionX - m.x) < m.z + 3.0 * scaleX && positionY - height * scaleY < m.y) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }');
      s.programManager.setBaseShader('SpriteGPULayerBend', vs, base.fragmentShader);
      const su = s.setupUniforms; s.setupUniforms = function (c) { su.call(this, c); this.programManager.setUniform('uBody[0]', R.body); this.programManager.setUniform('uBox', box); this.programManager.setUniform('uMover[0]', layer.mv); };
      layer.mv = new Float32Array(32);
      // own CPU time: the pending batch of others is flushed first, untimed; then this layer's draw step
      layer._renderSteps = layer._renderSteps.map((f) => function (...a) { rn.startStandAloneRender(); const t = performance.now(); f.apply(this, a); R.s += performance.now() - t; R.draws = (R.draws || 0) + 1; });
      for (const t of list) {
        const [x, y, dx, mean, span, id] = t, h = dx.length; let ub = 0; for (let r = 0; r < h; r++) ub += r / Math.max(1, h - 1); ub /= h;
        const f = 0.88 * (1 - 0.5 * Math.max(0, B.host.shade(x, y)));
        const col = (u) => { let v = 0; for (let j = 0; j < 3; j++) v = v * 256 + Math.round(Math.max(0, Math.min(255, (mean[j] + span[j] * 2.2 * (u - ub)) * f))); return v; };
        const lo = col(0), hi = col(1), r1 = ((x * 73 + y * 151) % 997) / 997;
        layer.addMember({ x: B.x + (x + 0.5) / art, y: B.y + (y + 1) / art, scaleX: 1 / art, scaleY: 1 / art, originX: 0.5, originY: 1, tintBottomLeft: lo, tintBottomRight: lo, tintTopLeft: hi, tintTopRight: hi,
          animation: { base: id, amplitude: CYCLE.length, duration: 1900 + r1 * 1300, delay: r1 * 3000 } });
      }
      return layer;
    };
    // every sprite in view that stands above the ground: a thread must be drawn over the ones behind it that it overlaps and under the ones in front
    const blade = new Set(); for (const b of B.live) blade.add(b.spr); for (const s of B.logBlades.values()) for (const b of s.blades) blade.add(b.spr);
    const sprites = [];
    let low = dc + y0 / art;
    const floor = dc + (y0 - 200) / art;
    for (const a of w.children.list) { const o = B.occOf.get(a)?.occ; if (o && a.visible && a.active && o.x < x1 && o.x + o.w > x0 && o.y < y1 && o.y + o.h > y0 && a.depth > floor) low = Math.min(low, a.depth); }
    low -= 0.01;
    for (const a of w.children.list) {
      if (blade.has(a) || !a.visible || !a.active || !a.getBounds || a.type === 'SpriteGPULayer' || !(a.depth > low) || a === p || /^cast:|chars\\/|creatures\\/(sparrow|crow|hare|roe|wolf)/.test((a.texture && a.texture.key) || '')) continue;
      let o = B.occOf.get(a)?.occ;
      const piece = !!o;
      if (!o) { const r = a.getBounds(); o = { x: (r.x - B.x) * art, y: (r.y - B.y) * art, w: r.width * art, h: r.height * art }; if (o.w > 600 || o.h > 600) continue; }
      if (o.x + o.w < x0 || o.x > x1 || o.y + o.h < y0 || o.y > y1) continue;
      // opaque px of this sprite inside an art-px rectangle
      let hits = () => true;
      const m = a.frame && !a.rotation && a.displayWidth ? B.maskOf(a.frame) : null;
      if (m) {
        const sx = Math.abs(a.scaleX), sy = Math.abs(a.scaleY), left = a.x - a.originX * a.displayWidth, top = a.y - a.originY * a.displayHeight;
        hits = (ax0, ay0, ax1, ay1) => {
          for (let ay = Math.floor(ay0); ay < ay1; ay++) {
            const j = Math.floor((B.y + (ay + 0.5) / art - top) / sy); if (j < 0 || j >= m.h) continue;
            for (let ax = Math.floor(ax0); ax < ax1; ax++) {
              let i = Math.floor((B.x + (ax + 0.5) / art - left) / sx); if (i < 0 || i >= m.w) continue;
              if (a.flipX) i = m.w - 1 - i;
              if (m.d[j * m.w + i]) return true;
            }
          }
          return false;
        };
      }
      sprites.push({ d: a.depth, o, piece, hits, name: (a.texture && a.texture.key) || a.type });
    }
    const ground = [], need = [], holds = new Map();
    for (const t of T) {
      const dt = dc + t[1] / art, h = t[2].length;
      let lb = -Infinity, ub = Infinity;
      for (const s of sprites) {
        if (!(t[0] + 3 > s.o.x && t[0] - 2 < s.o.x + s.o.w && t[1] + 1 > s.o.y && t[1] - h < s.o.y + s.o.h) || !s.hits(t[0] - 2, t[1] - h + 1, t[0] + 3, t[1] + 1)) continue;
        if (s.d < dt) lb = Math.max(lb, s.d); else ub = Math.min(ub, s.d);
      }
      if (lb === -Infinity) ground.push(t); else { need.push({ lb, ub, t }); const h0 = sprites.find((s) => s.d === lb); if (h0) holds.set(h0.name, (holds.get(h0.name) || 0) + 1); }
    }
    // fewest points that stab every (lb, ub): by the right end, a new point only when the last one is outside
    need.sort((a, b) => a.ub - b.ub || a.lb - b.lb);
    const groups = [];
    let at = -Infinity;
    const EPS = 1e-4;
    for (let i = 0; i < need.length; i++) {
      const q = need[i];
      if (groups.length && q.lb < at && at < q.ub) { const g = groups[groups.length - 1]; g.list.push(q.t); g.lb = Math.max(g.lb, q.lb); continue; }
      if (q.ub === Infinity) { const rest = need.slice(i); at = Math.max(...rest.map((r) => r.lb)) + EPS; }
      else at = q.ub - EPS;
      groups.push({ list: [q.t], lb: q.lb });
    }
    R.sets.cut.push(make(T, low, ALL));
    for (const g of groups) R.sets.cut.push(make(g.list.sort((a, b) => a[1] - b[1]), g.lb + EPS, ALL));
    R.sets.cut.push(make(T, p.depth + 0.001, [B.x + (ft.ax - 24) / art, B.y + ft.ay / art, B.x + (ft.ax + 24) / art, B.y + (ft.ay + 15) / art]));
    R.sets.cut[R.sets.cut.length - 1].front = true;
    R.bGround = make(ground, low, ALL);
    R.all = [...R.sets.cut, R.bGround];
    { const by = new Map(); for (const t of T) { const k = Math.floor(t[1] / 12); (by.get(k) || by.set(k, []).get(k)).push(t); }
      R.ref = [...by].map(([k, list]) => { const l = make(list, dc + (k * 12 + 6) / art, ALL); l.setVisible(false); return l; }); }
    // where a creature would show the check: piece-layer threads rooted well behind their layer's depth, thickest 24 x 20 art px cell near the middle of the view
    const cells = new Map();
    R.sets.cut.slice(1, -1).forEach((l, i) => { const row = (l.depth - dc) * art; for (const t of groups[i].list) if (row - t[1] > 6) { const k = Math.floor(t[0] / 24) + ',' + Math.floor(t[1] / 20); (cells.get(k) || cells.set(k, []).get(k)).push({ x: t[0], y: t[1], row }); } });
    const proofs = [...cells.values()].map((c) => ({ x: Math.round(c.reduce((a, q) => a + q.x, 0) / c.length), y: Math.min(Math.max(...c.map((q) => q.y)) + 1, Math.floor(Math.min(...c.map((q) => q.row))) - 2), n: c.length, gap: Math.round(Math.max(...c.map((q) => q.row - q.y))) }))
      .filter((c) => { const sx = (B.x + c.x / art - v.x) * cam.zoom, sy = (B.y + c.y / art - v.y) * cam.zoom; return sx > 300 && sx < 1620 && sy > 250 && sy < 900; }).sort((a, b) => b.n - a.n);
    R.proof = proofs[0]; R.dc = dc; R.proofThreads = need.map((q) => q.t);
    // B: today's clumps stay only where they lie over a standing piece (rooted in front of it)
    R.full = [...B.live];
    const pieces = sprites.filter((s) => s.piece);
    R.kept = R.full.filter((b) => { const d = dc + b.fy / art; return pieces.some((s) => s.d < d && b.fx + b.bw > s.o.x && b.fx - b.bw < s.o.x + s.o.w && b.fy > s.o.y && b.fy - b.gh < s.o.y + s.o.h && s.hits(b.fx - b.bw, b.fy - b.gh, b.fx + b.bw, b.fy)); });
    let logs = 0; for (const s of B.logBlades.values()) logs += s.blades.length;
    const seam = pieces.map((s) => ({ name: s.name, x: Math.round((B.x + (s.o.x + s.o.w / 2) / art - v.x) * cam.zoom), y: Math.round((B.y + (s.o.y + s.o.h) / art - v.y) * cam.zoom),
      clumps: R.kept.filter((b) => b.fx + b.bw > s.o.x && b.fx - b.bw < s.o.x + s.o.w && b.fy > s.o.y && b.fy - b.gh < s.o.y + s.o.h).length })).filter((s) => s.x > 200 && s.x < 1720 && s.y > 150 && s.y < 930).sort((a, b) => b.clumps - a.clumps).slice(0, 4);
    return JSON.stringify({ holds: [...holds].sort((a, b) => b[1] - a[1]).slice(0, 6), lowRow: Math.round((low - dc) * art), y0, proof: proofs[0], creatureTex: w.textures.getTextureKeys().filter((k) => /creatures\\/(hare|roe|wolf)/.test(k) && !k.startsWith('cast:')).slice(0, 4), members: T.length, groundThreads: ground.length, pieceThreads: need.length, layersA: R.sets.cut.length, layersB: 2, sprites: sprites.length, todayClumps: R.full.length, keptClumps: R.kept.length, logTufts: logs, seam }); })()`);
  type V = 'today' | 'A' | 'B';
  const variant = (v: V) => page.eval(`(() => { const R = __rig, B = R.B, v = '${v}';
    __painted.blades = v === 'A' ? undefined : B;
    const keep = new Set(v === 'today' ? R.full : v === 'B' ? R.kept : []);
    const all = R.full.length ? R.full : B.live;
    for (const b of all) { b.vis = keep.has(b); b.spr.setVisible(b.vis); }
    if (R.full.length) { B.live.length = 0; B.live.push(...(v === 'B' ? R.kept : R.full)); }
    for (const s of B.logBlades.values()) for (const b of s.blades) { if (v === 'A') { b.vis = false; b.spr.setVisible(false); } }
    R.sets.cut.forEach((l, i) => l.setVisible(v === 'A' || (v === 'B' && i === R.sets.cut.length - 1))); R.bGround.setVisible(v === 'B'); R.moverOn = v === 'A';
    if (R.bodyOn !== null) R.body[2] = R.bodyOn; return 1; })()`);
  const place = (ax: number, ay: number) => page.eval(`(() => { const g = __game, w = g.world, s = g.session, B = __rig.B;
    const tx = (B.x + ${ax} / B.art) / 16 - 0.5, ty = (B.y + ${ay} / B.art) / 16 - 1;
    s.pos = [Math.round(tx), Math.round(ty)]; s.state.player.at = [...s.pos]; s.facing = 'down'; w.placePlayer(tx, ty); return 1; })()`);
  const measure = async () => {
    await page.eval(`(() => { __rig.frames = []; __rig.own = []; __rig.draws = 0; __rig.on = true; return 1; })()`);
    await page.waitFor(`window.__rig.frames.length >= ${FRAMES}`, 'frames', 600_000, false);
    return page.eval<{ f: number[]; own: number[]; draws: number }>(`(() => { __rig.on = false; return { f: __rig.frames.slice(0, ${FRAMES}), own: __rig.own.slice(0, ${FRAMES}), draws: __rig.draws / __rig.frames.length }; })()`);
  };
  const q = (a: number[], p: number) => +[...a].sort((x, y) => x - y)[Math.floor(a.length * p)]!.toFixed(2);
  const med = (a: number[]) => { const b = [...a].sort((x, y) => x - y), n = b.length; return +(n % 2 ? b[(n - 1) / 2]! : (b[n / 2 - 1]! + b[n / 2]!) / 2).toFixed(2); };
  const load = () => +loadavg()[0]!.toFixed(1);
  const lock = () => new Promise<() => Promise<void>>((ok, bad) => {
    const c = spawn('flock', ['-w', '3600', process.env.QUIET_LOCK ?? '.quiet-timing.lock', 'sh', '-c', 'echo locked; cat >/dev/null'], { stdio: ['pipe', 'pipe', 'inherit'] });
    c.on('error', bad); c.once('exit', (code) => bad(new Error('flock exit ' + code)));
    c.stdout!.once('data', () => ok(() => new Promise<void>((done) => { c.removeAllListeners('exit'); c.once('exit', () => done()); c.stdin!.end(); })));
  });
  const nap = (on: boolean) => page.eval(`(() => { const l = __game.world.game.loop; ${on ? 'l.sleep()' : 'l.wake()'}; return 1; })()`);
  const clock = () => new Date().toTimeString().slice(0, 8);
  /** the lock with the 1-min load under 8: held while it settles (3 min), given back if it does not; after 12 min the session ends (NOT_QUIET) */
  const quietLock = async (label: string) => {
    const first = Date.now();
    for (;;) {
      const release = await lock(), t0 = Date.now();
      while (loadavg()[0]! >= 8 && Date.now() - t0 < 180_000) await sleep(15_000);
      if (loadavg()[0]! < 8) return release;
      if (Date.now() - first > 12 * 60_000) { await release(); throw new Error('NOT_QUIET ' + label); } // never time a loud block: close, the shell restarts
      await release(); console.log('not quiet yet', label, load(), clock()); await sleep(45_000 + Math.random() * 45_000);
    }
  };
  for (const [spot, ax, ay] of ([['meadow', 925, 724], ['camp', 800, 860]] as const).filter((x) => !process.env.SPOT || x[0] === process.env.SPOT)) {
    await page.eval(`(() => { __rig.full = []; __rig.kept = []; __rig.bodyOn = null; return 1; })()`);
    await page.eval(`(() => { __painted.blades = __rig.B; for (const b of __rig.B.live) { b.vis = true; b.spr.setVisible(true); } return 1; })()`);
    await place(ax, ay); await sleep(5000);
    if (MODE === 'pairs') { await measure(); await measure(); }   // today's lean textures fill once
    const built = await build(); console.log(spot, 'built', built);
    { const j = JSON.parse(built); if (j.groundThreads < j.members / 2) throw new Error('ground layer nearly empty: ' + j.groundThreads + ' of ' + j.members); }
    await variant('A'); await sleep(2000);
    for (const v of ['A', 'B', 'today'] as V[]) {
      await variant(v); await sleep(1500);
      await page.eval(`(() => { __game.world.scene.pause(); return 1; })()`); await sleep(500);
      await page.screenshot(join(dir, `p3-${spot}-${v}.png`));
      if (v === 'A') {
        await page.eval(`(() => { for (const l of __rig.sets.cut) l.setVisible(false); for (const l of __rig.ref) l.setVisible(true); return 1; })()`); await sleep(500);
        await page.screenshot(join(dir, `p3-${spot}-ref.png`));
        await page.eval(`(() => { for (const l of __rig.ref) l.destroy(); __rig.ref = []; return 1; })()`);
      }
      await page.eval(`(() => { __game.world.scene.resume(); return 1; })()`);
    }
    if (MODE === 'shots' && spot === 'meadow') {
      await variant('A'); await sleep(800);
      for (const [step, off] of [[0, -16], [1, 0], [2, 16]] as const) {
        const at = await page.eval<string>(`(() => { const R = __rig, B = R.B, w = __game.world, art = B.art, cam = w.cameras.main, v = cam.worldView;
          if (!R.proof) return 'no spot';
          const keys = w.textures.getTextureKeys().filter((k) => /creatures\\/(roe|wolf|hare)/.test(k) && !k.startsWith('cast:'));
          if (!keys.length) return 'no creature texture';
          if (!R.beast) { const key = keys.find((k) => /roe/.test(k)) || keys[0], f = w.textures.get(key).getFrameNames()[0]; R.beast = w.add.sprite(0, 0, key, f).setOrigin(0.5, 1).setScale(1 / art).setLighting(true); }
          const x = B.x + (R.proof.x + ${off}) / art, y = B.y + R.proof.y / art;
          const bx = R.boxOf(R.beast.frame), sc = 1 / art;
          R.beast.setPosition(x - ((bx.l + bx.r + 1) / 2 - R.beast.frame.cutWidth / 2) * sc, y + (R.beast.frame.cutHeight - bx.b - 1) * sc).setDepth(R.dc + R.proof.y / art); R.listed = 0;
          const half = (bx.r - bx.l + 1) / 2, tall = bx.b - bx.t + 1;
          const behind = R.proofThreads.filter((t) => t[1] <= R.proof.y && t[1] > R.proof.y - tall && Math.abs(t[0] - R.proof.x - ${off}) < half + 3).length;
          return JSON.stringify({ behind, half, tall, key: R.beast.texture.key, sx: Math.round((x - v.x) * cam.zoom), sy: Math.round((y - v.y) * cam.zoom) }); })()`);
        console.log('creature step', step, at);
        if (at.startsWith('no')) break;
        await sleep(700);
        await page.eval(`(() => { __game.world.scene.pause(); return 1; })()`);
        for (const on of [true, false]) {
          await page.eval(`(() => { __rig.moverOn = ${on}; return 1; })()`); await sleep(500);
          await page.screenshot(join(dir, `p3-beast-${step}-${on ? 'test' : 'notest'}.png`));
        }
        await page.eval(`(() => { __rig.moverOn = true; __game.world.scene.resume(); return 1; })()`);
      }
      await page.eval(`(() => { __rig.beast?.destroy(); __rig.beast = undefined; __rig.listed = 0; return 1; })()`);
    }
    console.log('errors early', spot, JSON.stringify(page.errors.slice(0, 3)));
    if (page.errors.some((e) => /shader|compile|link/i.test(e))) throw new Error('shader failed');
    if (MODE === 'shots') continue;
    const p90s: Record<string, number[]> = {}, owns: Record<string, number[]> = {}, loads: number[] = [], diffs: Record<string, number[]> = { A: [], B: [] };
    await nap(true);
    for (let round = 0; round < ROUNDS; round++) {
      for (const on of (round % 2 ? ['B', 'A'] : ['A', 'B']) as V[]) {
        const seq: V[] = round % 2 ? [on, 'today'] : ['today', on];
        if ((process.env.DONE ?? '').split(' ').includes(`${round}${on}`)) continue; // timed in an earlier session
        const release = await quietLock(`${spot} round ${round} ${on}`);
        console.log('block start', spot, round, on, clock(), 'load', load());
        await nap(false); await sleep(1500);
        const got: Record<string, number> = {};
        for (const v of seq) {
          await variant(v); await sleep(1200);
          const load0 = load(), m = await measure();
          const row = { spot, round, pair: on, v, p50: q(m.f, 0.5), p90: q(m.f, 0.9), ownP50: q(m.own, 0.5), ownP90: q(m.own, 0.9), draws: +m.draws.toFixed(1), load0, load1: load() };
          got[v] = row.p90; (p90s[v] ??= []).push(row.p90); (owns[v] ??= []).push(row.ownP90); loads.push(row.load0, row.load1);
          out.push({ ...row, f: m.f, own: m.own }); console.log('cost', JSON.stringify(row));
        }
        await nap(true);
        console.log('block end', spot, round, on, clock(), 'load', load());
        await release();
        diffs[on]!.push(+(got[on]! - got['today']!).toFixed(2));
      }
      writeFileSync(join(dir, `p3-cost-${MODE}.json`), JSON.stringify(out));
    }
    await nap(false);
    if (p90s.today && p90s.A && p90s.B) { // a resumed session may hold one variant only; the summary then comes from the logs
    const sum = Object.fromEntries(['today', 'A', 'B'].map((v) => [v, { frameP90median: med(p90s[v]!), ownP90median: med(owns[v]!), ownP90min: Math.min(...owns[v]!), ownP90max: Math.max(...owns[v]!) }]));
    const pair = Object.fromEntries(['A', 'B'].map((v) => [v, { diffs: diffs[v], medianDiff: med(diffs[v]!), spread: +(Math.max(...diffs[v]!) - Math.min(...diffs[v]!)).toFixed(2) }]));
    console.log('RESULT', JSON.stringify({ spot, frames: FRAMES, rounds: ROUNDS, loadRange: [Math.min(...loads), Math.max(...loads)], ...sum, pair }));
    }
  }
  console.log('errors', JSON.stringify(page.errors.slice(0, 5)));
} finally {
  if (MODE === 'pairs') writeFileSync(join(dir, `p3-cost-${MODE}.json`), JSON.stringify(out));
  await browser.close();
  server.close();
}
console.log('RIG DONE');
process.exit(0);
