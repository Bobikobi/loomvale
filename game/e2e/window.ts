/**
 * The home page's window on the town (src/window.ts), measured cold on a phone's network: a plain page of the site's kind with the window in a frame, as the home page would hold it.
 *
 *   [WIN_NET=fast|slow|none] [WIN_CPU=4] [WIN_SIZE=844x390] [WIN_BOX=844x288] [WIN_DPR=1] [WIN_QUERY=&minute=720] [WIN_STOP=1] [WIN_ROUND=1] [WIN_BELOW=1] tsx game/e2e/window.ts DIST_DIR OUT_DIR
 *
 * DIST_DIR is the painted build (game/dist). Text files go gzipped, pictures as they are, the cache is off. One JSON line a station: the bytes and seconds to the first painted
 * frame of the town, what crossed the wire by kind, the textures and the script heap held, the main thread's busy share after, and (WIN_STOP=1) that the loop stands off the
 * screen; WIN_ROUND=1 the painting's units the whole drift asks for; WIN_BELOW=1 a window that starts below the fold: nothing fetched, and a scroll away while it loads leaves
 * the loop standing. Software GL draws here: a frame's time in this rig says nothing about a phone.
 */
import { createServer, type Server } from 'node:http';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { Browser, sleep } from './cdp';

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.ogg': 'audio/ogg', '.woff2': 'font/woff2' };
const ZIP = new Set(['.html', '.js', '.css', '.json', '.svg']);
const NETS: Record<string, { down: number; latency: number } | undefined> = { fast: { down: 9e6 / 8, latency: 170 }, slow: { down: 1.6e6 / 8, latency: 150 }, none: undefined };
const say = (o: object): void => console.log(JSON.stringify(o));
const pair = (s: string): [number, number] => s.split('x').map(Number) as [number, number];
const mb = (n: number): number => +(n / 1e6).toFixed(2);

function serve(dist: string, page: string): Promise<{ server: Server; url: string }> {
  const zipped = new Map<string, Buffer>();
  return new Promise((ok) => {
    const server = createServer((req, res) => {
      const path = decodeURIComponent((req.url ?? '/').split('?')[0]!);
      const file = path.startsWith('/play/') ? join(dist, path.slice(6)) : '';
      const ext = path === '/' ? '.html' : extname(path);
      if (path !== '/' && (!file || !existsSync(file) || !statSync(file).isFile())) {
        res.writeHead(404);
        res.end();
        return;
      }
      const head = { 'content-type': TYPES[ext] ?? 'application/octet-stream', 'cache-control': 'no-store' };
      const read = (): Buffer => (path === '/' ? Buffer.from(page) : readFileSync(file));
      if (!ZIP.has(ext)) {
        res.writeHead(200, head);
        res.end(read());
        return;
      }
      let z = zipped.get(path);
      if (!z) zipped.set(path, (z = gzipSync(read())));
      res.writeHead(200, { ...head, 'content-encoding': 'gzip' });
      res.end(z);
    });
    server.listen(0, '127.0.0.1', () => ok({ server, url: `http://127.0.0.1:${(server.address() as { port: number }).port}/` }));
  });
}

const kindOf = (u: string): string => (/\.js$/.test(u) ? 'script' : /\/painted\//.test(u) ? 'painted' : /\/kit\//.test(u) ? 'kit' : /\/music\//.test(u) ? 'music' : /\/fonts\//.test(u) ? 'fonts' : 'other');

async function main(): Promise<void> {
  const [dist, out] = process.argv.slice(2).map((p) => resolve(p)) as [string, string];
  mkdirSync(out, { recursive: true });
  const [w, h] = pair(process.env.WIN_SIZE ?? '844x390');
  const [bw, bh] = pair(process.env.WIN_BOX ?? '844x288');
  const net = NETS[process.env.WIN_NET ?? 'fast'];
  const cpu = Number(process.env.WIN_CPU ?? 4);
  const src = `/play/window.html?debug${process.env.WIN_QUERY ?? ''}`;
  const { server, url } = await serve(dist, `<!doctype html><meta name="viewport" content="width=device-width"><style>body{margin:0}iframe{border:0;display:block;width:${bw}px;height:${bh}px}</style>${process.env.WIN_BELOW ? '<div style="height:3000px"></div>' : ''}<iframe src="${src}"></iframe><div style="height:4000px"></div>`);
  const browser = await Browser.launch();
  try {
    const page = await browser.newPage({ width: w, height: h, mobile: false });
    await page.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: Number(process.env.WIN_DPR ?? 1), mobile: false });
    await page.send('Network.enable');
    await page.send('Performance.enable');
    await page.send('Network.setCacheDisabled', { cacheDisabled: true });
    if (net) await page.send('Network.emulateNetworkConditions', { offline: false, latency: net.latency, downloadThroughput: net.down, uploadThroughput: net.down / 2 });
    if (cpu > 1) await page.send('Emulation.setCPUThrottlingRate', { rate: cpu });
    const reqs = new Map<string, { url: string; end?: number; bytes: number }>();
    let t0 = Date.now();
    page.on('Network.requestWillBeSent', (p) => reqs.set(String(p.requestId), { url: (p.request as { url: string }).url.replace(url, ''), bytes: 0 }));
    page.on('Network.loadingFinished', (p) => {
      const r = reqs.get(String(p.requestId));
      if (r) Object.assign(r, { end: Date.now() - t0, bytes: Number(p.encodedDataLength ?? 0) });
    });
    const wire = (): Record<string, number> => {
      const by: Record<string, number> = { all: 0 };
      for (const r of reqs.values()) if (r.end !== undefined) for (const k of ['all', kindOf(r.url)]) by[k] = (by[k] ?? 0) + r.bytes;
      return Object.fromEntries(Object.entries(by).map(([k, n]) => [k, mb(n)]));
    };
    const metric = async (): Promise<Record<string, number>> => Object.fromEntries((await page.send<{ metrics: { name: string; value: number }[] }>('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
    const IN = (e: string): string => `(() => { const W = document.querySelector('iframe')?.contentWindow; if (!W?.document?.documentElement) return null; const g = W.__game; return ${e}; })()`;
    const marks = (): Promise<[string, number][]> => page.eval(IN(`W.performance.getEntriesByType('mark').filter((m) => /^(boot|window):/.test(m.name)).map((m) => [m.name, Math.round(m.startTime)])`));
    t0 = Date.now();
    await page.send('Page.navigate', { url });
    if (process.env.WIN_BELOW) {
      await sleep(5000);
      say({ station: 'below', wire_mb: wire(), game: await page.eval<boolean>(IN('!!g?.game')) });
      await page.eval(`window.scrollTo(0, 3000)`);
      await page.waitFor(IN(`W.performance.getEntriesByName('boot:main').length > 0`), 'the window seen', 30_000, false);
      await sleep(600);
      await page.eval(`window.scrollTo(0, 0)`);
      await sleep(20_000);
      const at = (): Promise<number | null> => page.eval(IN('g?.game ? g.game.loop.frame : null'));
      const a = await at();
      await sleep(4000);
      say({ station: 'left while loading', started: a !== null, frames_in_4s: (await at() ?? 0) - (a ?? 0) });
      await page.eval(`window.scrollTo(0, 3000)`);
    }
    await page.waitFor(IN(`!!W.document.documentElement.classList.contains('lit')`), 'the town', 900_000, false);
    const lit = Date.now() - t0;
    const m1 = await metric();
    say({ station: 'lit', s: +(lit / 1000).toFixed(1), wire_mb: wire(), last_byte_s: +(Math.max(...[...reqs.values()].map((r) => r.end ?? 0)) / 1000).toFixed(1), script_s: +m1.ScriptDuration!.toFixed(1), task_s: +m1.TaskDuration!.toFixed(1) });
    say({ station: 'marks', ...Object.fromEntries(await marks()) });
    await sleep(500);
    await page.screenshot(join(out, 'lit.png'));
    if (net) await page.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    if (cpu > 1) await page.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await page.waitFor(IN(`g.painted.deferredDone()`), 'the work after first light', 60_000, false).catch((e) => say({ station: 'deferred', e: String(e) }));
    await sleep(2000);
    say({ station: 'settled', wire_mb: wire(), files: reqs.size });
    writeFileSync(join(out, 'files.json'), JSON.stringify([...reqs.values()], null, 1));
    await page.send('HeapProfiler.collectGarbage').catch(() => undefined);
    const m2 = await metric();
    const tex = await page.eval(IN(`(() => { const l = g.world.textures.list; let n = 0, p = 0; for (const k in l) for (const s of l[k].source ?? []) { const b = (s.width || 0) * (s.height || 0) * 4; n += b; if (k.startsWith('painted:')) p += b; } const big = Object.keys(l).map((k) => [k, Math.round((l[k].source ?? []).reduce((m, s) => m + (s.width || 0) * (s.height || 0) * 4, 0) / 1e6)]).sort((a, b) => b[1] - a[1]).slice(0, 16); return { big, textures_mb: Math.round(n / 1e6), painted_mb: Math.round(p / 1e6), stream_mb: Math.round(g.painted.stream.bytes / 1e6), canvas: [g.game.canvas.width, g.game.canvas.height], view: (({ x, y, width, height }) => [x / 16, y / 16, width / 16, height / 16])(g.world.cameras.main.worldView) }; })()`));
    say({ station: 'held', heap_mb: mb(m2.JSHeapUsedSize!), ...(tex as object) });
    const run = async (s: number): Promise<object> => {
      const [a, f] = [await metric(), await page.eval<number>(IN('g.game.loop.frame'))];
      const t = Date.now();
      await sleep(s * 1000);
      const [b, f2] = [await metric(), await page.eval<number>(IN('g.game.loop.frame'))];
      const d = (Date.now() - t) / 1000;
      return { s: +d.toFixed(1), frames: f2 - f, script_ms_a_frame: +(((b.ScriptDuration! - a.ScriptDuration!) * 1000) / Math.max(1, f2 - f)).toFixed(1), main_busy_pct: +(((b.TaskDuration! - a.TaskDuration!) / d) * 100).toFixed(1) };
    };
    if (process.env.WIN_PROFILE) {
      await page.send('Profiler.enable');
      await page.send('Profiler.start');
    }
    say({ station: 'runs', ...(await run(10)) });
    if (process.env.WIN_PROFILE) {
      // the whole profile is kept beside the stills, for its call tree
      const { profile } = await page.send<{ profile: { nodes: { id: number; callFrame: { functionName: string; url: string; lineNumber: number }; hitCount: number }[]; startTime: number; endTime: number } }>('Profiler.stop');
      writeFileSync(join(out, 'run.cpuprofile'), JSON.stringify(profile));
      const self = new Map<string, number>();
      for (const n of profile.nodes) self.set(n.callFrame.functionName || '(anonymous)', (self.get(n.callFrame.functionName || '(anonymous)') ?? 0) + n.hitCount);
      const all = [...self.values()].reduce((a, b) => a + b, 0);
      say({ station: 'profile', self_pct: Object.fromEntries([...self].sort((a, b) => b[1] - a[1]).slice(0, 24).map(([k, v]) => [k, +((v / all) * 100).toFixed(1)])) });
    }
    await page.screenshot(join(out, 'settled.png'));
    // WIN_EVAL: an expression read in the frame (`g` the game, `W` its window), for a probe
    if (process.env.WIN_EVAL) {
      say({ station: 'eval', value: await page.eval<unknown>(IN(process.env.WIN_EVAL)) });
      await sleep(8000);
      await page.screenshot(join(out, 'eval.png'));
    }
    // the whole round, walked in steps: which units of the painting it asks for
    if (process.env.WIN_ROUND) {
      for (let ms = 0; ms <= 60_000; ms += 1500) {
        await page.eval(IN(`(g.world.attractT = ${ms}, 1)`));
        await sleep(500);
      }
      await sleep(3000);
      say({ station: 'round', units: [...new Set([...reqs.values()].flatMap((r) => /tiles\/ground-(\d+-\d+)\.webp/.exec(r.url)?.[1] ?? []))], wire_mb: wire() });
    }
    if (process.env.WIN_STOP) {
      await page.eval(`window.scrollTo(0, 2500)`);
      await sleep(3000);
      say({ station: 'off-screen', ...(await run(6)) });
      await page.eval(`window.scrollTo(0, 0)`);
      await sleep(3000);
      say({ station: 'back', ...(await run(6)) });
      // a hidden tab as the page sees it (a headless page cannot be put behind another): the frame's own document says hidden
      await page.eval(IN(`(Object.defineProperty(W.document, 'hidden', { configurable: true, get: () => true }), W.document.dispatchEvent(new W.Event('visibilitychange')), 1)`));
      await sleep(3000);
      say({ station: 'hidden', ...(await run(6)) });
    }
    say({ station: 'kept', ...(await page.eval<object>(`({ local: localStorage.length, session: sessionStorage.length, cookie: document.cookie.length })`)) });
    say({ station: 'errors', n: page.errors.length, first: page.errors.slice(0, 5), asked: [...new Set([...reqs.values()].map((r) => r.url).filter((u) => /^https?:|api\//.test(u)))] });
  } finally {
    await browser.close();
    server.close();
  }
}
main().then(() => process.exit(0), (e) => {
  say({ station: 'end', ok: false, detail: String(e) });
  process.exit(1);
});
