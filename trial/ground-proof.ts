// A proof run of the counter recorder (#1930): a scene without its land is refused, and town-noon counts the same first and last in a list. usage: E2E_GPU=1 tsx trial/ground-proof.ts DIST; it must print "END ok".
import { recordCounters, GROUND_DONE, GROUND_IN } from '../tools/src/counter-record';
import { rowOf } from '../tools/src/counter-gate';
import { buildLog, type Capture } from '../tools/src/feel-record';
import { Page } from '../game/e2e/cdp';
let dn: unknown; let tag = '', nowait = false;
const KINDS = `(() => { const w = window.__game.world, v = w.cameras.main.worldView, m = {}; for (const c of w.children.list) { if (!c.visible || c.alpha === 0) continue; const k = c.type + ' ' + (c.texture ? String(c.texture.key).slice(0, 60) : ''); m[k] = (m[k] || 0) + 1; } return { kinds: m, lantern: w.lanternFor, pool: w.pool ? w.pool.litCount : null, night: w.night, evict: window.__painted.stream.evictions.length, minute: window.__painted.litMinute, tick: window.__game.session.tick }; })()`;
type K = { kinds: Record<string, number> };
const seen: K[] = [];
const was = Page.prototype.eval;
Page.prototype.eval = async function <T>(this: Page, js: string): Promise<T> {
  if (nowait && js === GROUND_DONE) return true as T;
  const r = (await was.call(this, js)) as T;
  if (js === GROUND_DONE && r !== dn) { dn = r; console.log(`DONE ${tag} ${r} ` + await was.call(this, `JSON.stringify({ v: window.__game.world.cameras.main.worldView.centerX, pin: window.__painted.stream.pinnedKeys(), u: window.__painted.stream.units.length, t: performance.now() })`)); }
  if (js === GROUND_IN) console.log(`GROUND ${tag} in before frames: ${r}`);
  if (js.includes('window.__feel.stop = true')) {
    const c = r as unknown as Capture;
    console.log(`ROW ${tag} ${JSON.stringify(rowOf(buildLog(c, { load_avg: 0, screen_h_px: 1080, scene: 'town-noon' })))}`);
    console.log(`DRAWS ${tag} ${(c.draws ?? []).join(' ')}`);
    const k = (await was.call(this, KINDS)) as K; seen.push(k);
    const { kinds, ...rest } = k as K & Record<string, unknown>; void kinds; console.log(`STATE ${tag} ${JSON.stringify(rest)}`);
  }
  return r;
} as typeof Page.prototype.eval;
const diff = (a: K, b: K, what: string): void => { for (const k of new Set([...Object.keys(a.kinds), ...Object.keys(b.kinds)])) if ((a.kinds[k] ?? 0) !== (b.kinds[k] ?? 0)) console.log(`DIFF ${what} ${k}: ${a.kinds[k] ?? 0} -> ${b.kinds[k] ?? 0}`); };
(async () => {
  const dist = process.argv[2]!; process.env.E2E_GPU ??= '1';
  nowait = true; tag = 'nowait';
  await recordCounters({ dist, scenes: ['town-noon'], frames: 90, label: tag }).then(() => console.log('NOWAIT not refused'), (e) => console.log(`NOWAIT refused: ${e.message}`));
  nowait = false; seen.length = 0; tag = 'page';
  await recordCounters({ dist, scenes: ['town-noon', 'town-night', 'camp-night', 'town-rain', 'cross-valley', 'town-noon'], frames: 90, label: tag });
  diff(seen[0]!, seen[5]!, 'first->last');
  console.log('END ok'); process.exit(0);
})().catch((e) => { console.log('END fail', e); process.exit(1); });
