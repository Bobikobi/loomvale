/**
 * #1773 in a real browser: the page's graphics are taken and given back (WEBGL_lose_context). On a page older than 30 s the game is saved first, the page
 * loads again once, and she stands in the same place with the same bag; taken again on the young page, nothing loads again.
 */
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { Browser, sleep, type Page } from '../game/e2e/cdp';
import { DESKTOP } from '../game/e2e/viewports';

const [DIST, OUT] = [resolve(process.argv[2]!), resolve(process.argv[3]!)];
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json' };
/** what the server was told, in order: a page load, a save, a page going away */
const told: string[] = [];
const server = createServer((req, res) => {
  if (req.url?.startsWith('/told/')) return void (told.push(req.url.slice(6)), res.writeHead(204).end());
  if (req.url?.startsWith('/?')) told.push('load');
  let file = join(DIST, normalize(decodeURIComponent((req.url ?? '/').split('?')[0]!)).replace(/^(\.\.[/\\])+/, ''));
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!existsSync(file)) return void res.writeHead(404).end();
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/?debug&seed=7`;
mkdirSync(OUT, { recursive: true });
const t0 = Date.now();
const say = (...a: unknown[]) => console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s`, ...a);

/** Takes the context and gives it back through the browser's own extension; the page's own handlers do the rest. The page may be gone before it answers. */
const lose = (page: Page): Promise<string> => page.eval<string>(`(async () => {
  const gl = __game.game.renderer.gl, ext = gl.getExtension('WEBGL_lose_context');
  if (!ext) throw new Error('no WEBGL_lose_context');
  const age = Math.round(performance.now());
  ext.loseContext(); await new Promise((r) => setTimeout(r, 400));
  const lost = gl.isContextLost(); setTimeout(() => ext.restoreContext(), 50);
  return JSON.stringify({ lost, age });
})()`);
const LIVE = `JSON.stringify({ pos: __game.session.pos, bag: Object.fromEntries(Object.entries(__game.session.state.player.bag).filter(([, n]) => n > 0).sort()) })`;
const SAVED = `(() => { const f = JSON.parse(localStorage.getItem('openfold.save.1')); return JSON.stringify({ pos: f.pos, bag: Object.fromEntries(Object.entries(JSON.parse(f.state).player.bag).filter(([, n]) => n > 0).sort()) }); })()`;
const loads = (): number => told.filter((t) => t === 'load').length;
let code = 0;
const judge = (what: string, ok: boolean, seen: unknown): void => { say(ok ? 'PASS' : 'FAIL', what, '-', seen); if (!ok) code = 1; };

async function closeBoxes(page: Page): Promise<void> {
  for (let i = 0; i < 60; i++) {
    if (!(await page.eval<boolean>(`!!document.querySelector('.dialog')`))) { await sleep(400); if (!(await page.eval<boolean>(`!!document.querySelector('.dialog')`))) return; }
    await page.press('Enter');
    await sleep(150);
  }
}

const browser = await Browser.launch();
try {
  const page = await browser.newPage(DESKTOP);
  await page.goto(url);
  const card = await page.eval<string>(`(() => { const gl = __game.game.renderer.gl, e = gl.getExtension('WEBGL_debug_renderer_info'); return gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER); })()`);
  say('drawn by', card, 'painted land:', await page.eval<boolean>('!!__game.painted'));
  if (process.env.E2E_GPU === '1' && /swiftshader|llvmpipe|software/i.test(card)) throw new Error('a software renderer: this run says nothing about a graphics card');
  await page.tap('.title-screen button', 'New game');
  await page.waitFor(`!!document.querySelector('.card.race')`, 'the race cards');
  await page.tap('.card.race', 'Elf');
  await page.tap('.title-screen button', 'Wake up');
  await page.waitFor('!!__game.session && __game.session.started', 'the wake', 30_000);
  await closeBoxes(page);
  const from = await page.eval<string>('__game.session.pos.join()');
  for (const key of ['ArrowRight', 'ArrowDown', 'ArrowUp', 'ArrowLeft']) {
    await page.key(key, 'keyDown');
    await sleep(2500);
    await page.key(key, 'keyUp');
    if ((await page.eval<string>('__game.session.pos.join()')) !== from) break;
  }
  await page.waitFor('performance.now() > 31000', 'the page to be 31 s old', 45_000);
  await sleep(600);
  await page.screenshot(join(OUT, '1-before.png'));
  // the bag changes just before, so only a save made after this moment holds it
  await page.eval(`(() => { const s = __game.session; s.state.player.bag['core/log'] = 3; const save = s.save.bind(s); s.save = () => { save(); navigator.sendBeacon('/told/save'); }; addEventListener('pagehide', () => navigator.sendBeacon('/told/leaves')); return 1; })()`);
  const before = await page.eval<string>(LIVE);
  told.length = 0;
  told.push('load');
  say('she stood at', from, 'and now', before);
  say('the graphics go and come back', await lose(page));
  for (let i = 0; i < 150 && loads() < 2; i++) await sleep(200);
  await sleep(2000);
  await page.waitFor(`!!window.__game?.world && !!document.querySelector('.title-screen button')`, 'the title and the valley again', 120_000);
  judge('the game is saved before the page goes', told.indexOf('save') > 0 && told.indexOf('save') < told.lastIndexOf('load') && (told.indexOf('leaves') < 0 || told.indexOf('save') < told.indexOf('leaves')), told.join(' > '));
  const saved = await page.eval<string>(SAVED);
  judge('the save holds the same place and bag', saved === before, saved);
  await page.tap('.title-screen button', 'Continue');
  await page.waitFor('!!__game.session && __game.session.started', 'the game to go on', 30_000);
  await sleep(1500);
  const after = await page.eval<string>(LIVE);
  judge('she goes on in the same place with the same bag', after === before, after);
  await page.screenshot(join(OUT, '2-after.png'));
  if ((await page.eval<number>('performance.now()')) < 25_000) {
    await page.eval(`(() => { const s = __game.session; s.state.player.bag['core/log'] = 5; const save = s.save.bind(s); s.save = () => { save(); navigator.sendBeacon('/told/save'); }; return 1; })()`);
    const young = await page.eval<string>(LIVE);
    const first = loads();
    told.length = 0;
    say('taken again on the young page', await lose(page));
    await page.waitFor(`document.querySelector('body > .loading.over')?.textContent === 'Loading the valley'`, 'the loading line', 3_000);
    const held = await page.eval<number>('__game.session.tick');
    await page.screenshot(join(OUT, '3-young.png'));
    // graphics that go a second time while the page waits change nothing
    say('and once more', await lose(page));
    await sleep(1500);
    const tick = await page.eval<number>('__game.session.tick'), at = await page.eval<number>('Math.round(performance.now())');
    judge('the clock is held under the line', tick === held, `tick ${held} then ${tick}, the page ${at} ms old`);
    judge('nothing loads again before 30 s', loads() === 0 && at < 30_000, `${loads()} load(s)`);
    for (let i = 0; i < 200 && loads() < 1; i++) await sleep(200);
    await page.waitFor(`!!window.__game?.world && !!document.querySelector('.title-screen button')`, 'the title and the valley a third time', 120_000);
    await sleep(3000);
    judge('one load again at 30 s, no circle', first === 2 && loads() === 1 && told.indexOf('save') >= 0 && told.indexOf('save') < told.indexOf('load'), told.join(' > '));
    await page.tap('.title-screen button', 'Continue');
    await page.waitFor('!!__game.session && __game.session.started', 'the game to go on', 30_000);
    await sleep(1500);
    const again = await page.eval<string>(LIVE);
    judge('the same place and bag after the young page', again === young, again);
    await page.screenshot(join(OUT, '4-young-after.png'));
  } else {
    say('NOT TRIED: the young page, it took too long to come up');
    code = 1;
  }
} catch (error) {
  console.error(error);
  code = 1;
} finally {
  await browser.close();
  server.close();
}
process.exit(code);
