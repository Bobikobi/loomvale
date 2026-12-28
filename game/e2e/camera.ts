/** Proves the device-pixel canvas, the camera zoom at a 3x phone and the game's WebGL2 context, in a real browser. */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WHEEL_STEPS, zoomAtStep } from '../src/view';
import { Browser } from './cdp';
import { PHONE_3X } from './viewports';

const GAME_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(GAME_DIR, 'dist');
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
};

function serve(): Promise<{ server: Server; url: string }> {
  return new Promise((ok) => {
    const server = createServer((req, res) => {
      const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0] ?? '/')).replace(/^(\.\.[/\\])+/, '');
      let file = join(DIST, path);
      if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
      if (!file.startsWith(DIST) || !existsSync(file)) {
        res.writeHead(404).end('not found');
        return;
      }
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
      createReadStream(file).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      ok({ server, url: `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}/` });
    });
  });
}


/**
 * The camera rule at a real 3x phone: the one e2e at device scale 3 (the others
 * run at 1, since software GL draws a high-density phone canvas about 8x slower).
 * The sideways phone at 3x is a 2532x1170 canvas; the step comes from the shorter side
 * (view.ts cameraK), so k = floor(1170 / 576) = 2 and the world zoom is the whole step at
 * or above 1.5k: 4 * ceil(1.5 * 2) = 12, the same as the upright phone had.
 */
async function main(): Promise<void> {
  const remote = process.env.E2E_URL;
  if (!remote && !existsSync(join(DIST, 'index.html'))) throw new Error('no game/dist: run "pnpm build" first');
  const local = remote ? null : await serve();
  try {
    const browser = await Browser.launch();
    try {
      const page = await browser.newPage(PHONE_3X);
      try {
        await page.goto(`${remote ?? local?.url ?? ''}?debug&rich=none`);
        await page.waitFor(`!!document.querySelector('#game canvas') && !!window.__game && !!window.__game.world`, 'the world scene', 30_000);
        // The zoom the page itself asks for at this screen: the painted valley's own camera rule (painted.zoom, the camera by screen, #1151) where the page is
        // painted (a GPU run builds it; CI's classic page is not), 12 on the classic page. The test reads the rule's answer and pins no new number.
        const seen = await page.eval<{ w: number; h: number; zoom: number; want: number; painted: boolean }>(
          `(() => { const c = document.querySelector('#game canvas'), g = __game, ratio = c.width / c.getBoundingClientRect().width;
            return { w: c.width, h: c.height, zoom: g.world.cameras.main.zoom, painted: !!g.painted,
              want: g.painted ? g.painted.zoom({ cssHeight: c.height / ratio, deviceRatio: ratio }) : 12 }; })()`,
        );
        // Re-pinned for the same 3x phone on its side: the canvas axes swap; the zoom stays 12 because the step reads the shorter side.
        if (seen.w !== 2532 || seen.h !== 1170) throw new Error(`canvas is ${seen.w}x${seen.h}, expected 2532x1170 device pixels`);
        if (seen.zoom !== seen.want) throw new Error(`camera zoom is ${seen.zoom}, expected ${seen.want} (${seen.painted ? 'the painted valley\'s camera rule' : 'classic: k=2, 1.5 times closer'})`);
        console.log(`camera: canvas ${seen.w}x${seen.h}, zoom ${seen.zoom}${seen.painted ? ' (painted)' : ''}`);
        // the game draws in a WebGL2 context where the browser has one (game.ts webgl2; software GL has it too), the context the night pool's body light needs
        const gl = await page.eval<string>(`(() => { const r = __game.world.sys.game.renderer; return r.gl instanceof WebGL2RenderingContext ? 'webgl2' : r.gl ? 'webgl' : 'none'; })()`);
        const can2 = await page.eval<boolean>(`!!document.createElement('canvas').getContext('webgl2')`);
        if (can2 && gl !== 'webgl2') throw new Error(`the game's context is ${gl}, expected webgl2 (the browser has it)`);
        console.log(`camera: the game's context is ${gl}`);
        // a GLSL ES 1.00 pair that takes derivatives, compiled and linked through the game's own context: glsl3.ts says it in 3.00 on the real driver (figures smooth only at some frames, so the game's own may not be built here)
        if (gl === 'webgl2') {
          const linked = await page.eval<string>(`(() => { const g = __game.world.sys.game.renderer.gl; const mk = (t, s) => { const o = g.createShader(t); g.shaderSource(o, s); g.compileShader(o); return o; };
            const v = mk(g.VERTEX_SHADER, 'attribute vec2 inPos; varying vec2 vUv; void main() { vUv = inPos; gl_Position = vec4(inPos, 0.0, 1.0); }');
            const f = mk(g.FRAGMENT_SHADER, '#extension GL_OES_standard_derivatives : enable\\nprecision mediump float; uniform sampler2D uMain; varying vec2 vUv; void main() { vec2 d = fwidth(vUv); gl_FragColor = texture2D(uMain, vUv + dFdx(vUv) + d); }');
            const p = g.createProgram(); g.attachShader(p, v); g.attachShader(p, f); g.linkProgram(p);
            const ok = g.getProgramParameter(p, g.LINK_STATUS); const why = ok ? 'linked' : String(g.getProgramInfoLog(p)) + String(g.getShaderInfoLog(f)) + String(g.getShaderInfoLog(v));
            g.deleteProgram(p); g.deleteShader(v); g.deleteShader(f); return why; })()`);
          if (linked !== 'linked') throw new Error(`a derivative shader said in GLSL 3.00 did not link on the game's context: ${linked}`);
          console.log('camera: a derivative shader links in 3.00 on the game\'s context');
        }
        if (page.errors.length > 0) throw new Error(`page errors:\n${page.errors.join('\n')}`);
      } finally {
        page.close();
      }
      // the wheel on a 1440 x 900 desktop (CR-109): from the page's own view two steps in and no further, back to it and no further (the classic page, k = 1: 8, 12, 16)
      const desk = await browser.newPage({ width: 1440, height: 900, mobile: false, scale: 1 });
      try {
        await desk.goto(`${remote ?? local?.url ?? ''}?debug&rich=none`);
        await desk.waitFor(`!!document.querySelector('#game canvas') && !!window.__game && !!window.__game.world`, 'the world scene', 30_000);
        // the wheel works in the world, so the character wakes first (the title screen covers the canvas)
        await desk.waitFor(`!!document.querySelector('.title-screen button')`, 'the title screen', 30_000);
        await desk.tap('.title-screen button', 'New game');
        const choice = await desk.waitFor<string>(
          `document.querySelector('.card.race') ? 'cards' : [...document.querySelectorAll('.title-screen button')].some((b) => b.textContent.includes('Start a new game')) ? 'ask' : ''`,
          'the race cards',
        );
        if (choice === 'ask') await desk.tap('.title-screen button', 'Start a new game');
        await desk.tap('.card.race', 'Elf');
        await desk.tap('.title-screen button', 'Wake up');
        await desk.waitFor('!!window.__game.session && window.__game.session.started', 'the character to wake', 10_000);
        // the camera stops at the map's edge, and the painted valley's wakes stand a few tiles from its west edge: the player is set
        // down on the walkable tile nearest the middle of the map, where the view fits round it at every zoom
        await desk.eval(`(() => {
          const g = __game, s = g.session, m = g.bundle.map, cx = Math.floor(m.width / 2), cy = Math.floor(m.height / 2);
          let at = null;
          for (let r = 0; r < Math.max(m.width, m.height) && !at; r++) {
            for (let y = cy - r; y <= cy + r && !at; y++) for (let x = cx - r; x <= cx + r && !at; x++) if (g.world.canWalk(s, x, y)) at = [x, y];
          }
          s.pos = [at[0], at[1]];
          s.state.player.at = [at[0], at[1]];
          g.world.bind(s);
        })()`);
        await new Promise((r) => setTimeout(r, 1500)); // the opening's camera settles on the player
        const read = () =>
          desk.eval<{ zoom: number; dx: number; dy: number }>(
            `(() => { const w = __game.world, c = w.cameras.main, p = w.player; return { zoom: c.zoom, dx: Math.abs(c.worldView.centerX - p.x), dy: Math.abs(c.worldView.centerY - p.y) }; })()`,
          );
        // the view the wheel starts from, by the page's own rule as on the phone above: the painted valley's camera by screen, 8 on the classic page
        const from = await desk.eval<{ zoom: number; want: number; painted: boolean }>(
          `(() => { const c = document.querySelector('#game canvas'), g = __game, ratio = c.width / c.getBoundingClientRect().width;
            return { zoom: g.world.cameras.main.zoom, painted: !!g.painted, want: g.painted ? g.painted.zoom({ cssHeight: c.height / ratio, deviceRatio: ratio }) : 8 }; })()`,
        );
        if (from.zoom !== from.want) throw new Error(`the desktop view starts at zoom ${from.zoom}, expected ${from.want} (${from.painted ? 'the painted valley\'s camera rule' : 'classic: k=1, 1.5 times closer'})`);
        const zooms: number[] = [];
        const expected: number[] = [];
        let step = 0;
        if (process.env.WHEEL_STILLS) await desk.screenshot(`${process.env.WHEEL_STILLS}/wheel-${from.want}.png`);
        for (const dy of [-100, -100, -100, 100, 100, 100]) {
          await desk.wheel(720, 450, dy);
          await new Promise((r) => setTimeout(r, 600)); // the glide and the pause between two notches
          const z = await read();
          zooms.push(z.zoom);
          step = dy < 0 ? Math.min(WHEEL_STEPS, step + 1) : Math.max(0, step - 1);
          expected.push(zoomAtStep(from.want, step));
          if (z.dx > 2 || z.dy > 2) throw new Error(`the player is ${z.dx.toFixed(1)}, ${z.dy.toFixed(1)} units off the middle at zoom ${z.zoom}`);
          if (process.env.WHEEL_STILLS && z.zoom > from.want === (dy < 0) && zooms.length <= 3) await desk.screenshot(`${process.env.WHEEL_STILLS}/wheel-${z.zoom}.png`);
        }
        if (zooms.join() !== expected.join()) throw new Error(`the wheel went ${zooms.join(', ')}, expected ${expected.join(', ')} from ${from.want}`);
        console.log(`camera: desktop wheel ${from.want}${from.painted ? ' (painted)' : ''}: ${zooms.join(' > ')}, the player centred`);
        if (desk.errors.length > 0) throw new Error(`page errors:\n${desk.errors.join('\n')}`);
      } finally {
        desk.close();
      }
    } finally {
      await browser.close();
    }
  } finally {
    local?.server.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
