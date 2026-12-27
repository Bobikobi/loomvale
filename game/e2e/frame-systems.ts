/**
 * The valley walk's per-system frame cost (`pnpm perf:valley --systems`): in the page, the methods that stand for one system are wrapped with a
 * timer and every frame's ms per system is kept, so a table of p50 / p95 ms per frame says where the main thread's time goes (public #976).
 * The wrappers cost two `performance.now()` calls per wrapped call and nothing else; `--systems types` also times each kind of drawn object's
 * `renderWebGL` (hundreds of calls a frame: it adds cost of its own, so the run is a breakdown, not a comparison against a run without it).
 * A name that is not on this build is skipped and listed, so the script runs on an older page.
 */

/** In the page, after the world is built. Read back with `window.__sys`; stop with `window.__sysStop = 1`. */
export const SYSTEMS = (types: boolean): string => `(() => {
  const app = window.__game, W = app.world, G = app.game, P = app.painted, R = G && G.renderer;
  const S = window.__sys = { frames: [], missing: [], applied: [], inventory: null };
  let cur = {};
  const add = (k, ms) => { cur[k] = (cur[k] || 0) + ms; };
  const wrap = (o, name, key) => {
    if (!o || typeof o[name] !== 'function') { S.missing.push(key); return; }
    const orig = o[name];
    o[name] = function (...a) { const t = performance.now(); try { return orig.apply(this, a); } finally { add(key, performance.now() - t); } };
    S.applied.push(key);
  };
  // the kernel's step and the scene's own update, with the pieces of it that stand for one system each
  wrap(W.session, 'advance', 'kernel.step');
  wrap(W, 'update', 'scene.update (all)');
  wrap(W, 'animate', 'scene.animate');
  wrap(W, 'drawMist', 'mist');
  wrap(W, 'placeToolStars', 'motes');
  wrap(W, 'placeSmoke', 'smoke');
  wrap(W, 'placePredators', 'predators');
  wrap(W, 'walk', 'figure.walk');
  wrap(W.wild, 'update', 'wildlife');
  wrap(W.effects, 'update', 'effects');
  wrap(W.light, 'update', 'light.update');
  wrap(W.cast, 'update', 'shadows (cast)');
  wrap(W.cast, 'paint', 'shadows.paint (repaints)');
  wrap(W.cast, 'maskFor', 'shadows.maskFor (first read of a frame)');
  wrap(W.cast, 'shadowFor', 'shadows.shadowFor (incl. maskFor)');
  wrap(W.cast, 'placeOwn', 'shadows.placeOwn (moving)');
  wrap(W.chunks, 'update', 'ground.chunks');
  wrap(W.stream, 'update', 'ground.stream');
  wrap(W.maskSway, 'update', 'sway mask');
  if (P) {
    wrap(P, 'update', 'painted.update (all)');
    wrap(P, 'afterAdvance', 'painted.afterAdvance');
    for (const n of ['budgeted', 'copyShade', 'copyShadeUnits', 'stepWind', 'stepCover', 'stepGrass', 'stepFigure', 'stepAnimal', 'hideAir']) wrap(P, n, 'painted.' + n);
  }
  // Phaser's own phases
  wrap(G.scene, 'update', 'phaser.scenes.update (all)');
  wrap(R, 'render', 'phaser.render (all)');
  // the GL calls: how many, and the time inside them
  const gl = R && R.gl;
  S.gl = {};
  if (gl) for (const n of ['drawElements', 'drawArrays', 'bindTexture', 'useProgram', 'bufferSubData', 'bufferData', 'texImage2D', 'texSubImage2D', 'bindFramebuffer', 'uniform1i', 'uniform1f', 'uniform2f', 'uniform3f', 'uniform4f', 'uniform1iv', 'uniformMatrix4fv', 'activeTexture']) {
    if (typeof gl[n] !== 'function') continue;
    const orig = gl[n];
    gl[n] = function (...a) { cur['#gl.' + n] = (cur['#gl.' + n] || 0) + 1; return orig.apply(this, a); };
  }
  ${types
    ? `// per kind of object, the time its renderWebGL takes
  const seen = new Set();
  for (const o of W.children.list) {
    const proto = o && Object.getPrototypeOf(o);
    if (!proto || seen.has(proto) || typeof proto.renderWebGL !== 'function') continue;
    seen.add(proto);
    const key = 'draw.' + (proto.constructor && proto.constructor.name || 'object');
    const orig = proto.renderWebGL;
    proto.renderWebGL = function (...a) { const t = performance.now(); try { return orig.apply(this, a); } finally { add(key, performance.now() - t); cur['#n.' + key] = (cur['#n.' + key] || 0) + 1; } };
    S.applied.push(key);
  }`
    : ''}
  // particles: the emitters' own update
  for (const o of W.children.list) {
    if (!o || !Array.isArray(o.alive)) continue;
    const proto = Object.getPrototypeOf(o);
    if (proto.__sysWrapped) break;
    proto.__sysWrapped = 1;
    wrap(proto, 'preUpdate', 'particles.preUpdate');
    break;
  }
  // the frame's end: the game step itself closes the record
  // Phaser's loop holds the step it was started with (bound), so the loop's own reference is the one to replace
  const closing = (step) => function (...a) {
    const t = performance.now();
    try { return step.apply(this, a); } finally { cur['game.step (all)'] = performance.now() - t; if (!window.__sysStop) S.frames.push(cur); cur = {}; }
  };
  if (G.loop && typeof G.loop.callback === 'function') G.loop.callback = closing(G.loop.callback); else G.step = closing(G.step);
  // the scene system keeps the scene's update by reference too
  if (W.sys && typeof W.sys.sceneUpdate === 'function') W.sys.sceneUpdate = W.update;
  // what is drawn: the display list by kind, and how many are in view
  const view = W.cameras.main.worldView, kinds = {};
  for (const o of W.children.list) {
    const k = (o && o.constructor && o.constructor.name) || 'object';
    const e = kinds[k] || (kinds[k] = { n: 0, visible: 0, inView: 0 });
    e.n += 1;
    if (o.visible) e.visible += 1;
    if (o.visible && o.x >= view.x - 64 && o.x <= view.right + 64 && o.y >= view.y - 64 && o.y <= view.bottom + 64) e.inView += 1;
  }
  S.inventory = { total: W.children.list.length, kinds };
  return JSON.stringify({ applied: S.applied.length, missing: S.missing });
})()`;

export interface SystemRow {
  key: string;
  p50: number;
  p95: number;
  mean: number;
}

const pct = (sorted: readonly number[], p: number): number => sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] ?? 0;

/** ms per frame at p50 / p95 and the mean, for every key the frames hold; a frame without the key counts 0 (a system that did not run that frame). Counts (`#...`) are in calls. */
export function systemRows(frames: readonly Record<string, number>[]): SystemRow[] {
  const keys = new Set<string>();
  for (const f of frames) for (const k of Object.keys(f)) keys.add(k);
  const rows: SystemRow[] = [];
  for (const key of keys) {
    const v = frames.map((f) => f[key] ?? 0).sort((a, b) => a - b);
    const mean = v.reduce((a, b) => a + b, 0) / Math.max(v.length, 1);
    rows.push({ key, p50: Number(pct(v, 50).toFixed(2)), p95: Number(pct(v, 95).toFixed(2)), mean: Number(mean.toFixed(2)) });
  }
  return rows.sort((a, b) => (a.key.startsWith('#') ? 1 : 0) - (b.key.startsWith('#') ? 1 : 0) || b.mean - a.mean);
}

export function systemTable(rows: readonly SystemRow[]): string {
  return rows.map((r) => `  ${r.key.padEnd(34)} p50 ${String(r.p50).padStart(8)}  p95 ${String(r.p95).padStart(8)}  mean ${String(r.mean).padStart(8)}`).join('\n');
}
