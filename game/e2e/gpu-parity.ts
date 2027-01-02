/**
 * Proves the GPU body light (game/src/gpu-body-light.ts) lights a body as the CPU fill does (pool-casters.ts bodyTexels), in a real browser on its own GL (software GL
 * on CI): made-up bodies (a figure under a held torch and a lamp, her shade kept, the 22:30 and 05:45 grades; a lamp's post with its own light, flame and glass; a
 * painted house with its window and rim) lit both ways by `window.__gpuParity()` (game/src/gpu-parity.ts). Bar per case: max diff at most 1 level, none over 2,
 * no texel only one side lit; the same bodies by the card's run in one context (pool-body-gl.ts) at the same bar; the lights' boxes and her shadow's patch (pool-box-gl.ts) at 0
 * (DECISIONS 2026-12-18, the GPU body light).
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Browser } from './cdp';
import { serve } from './frame-probe';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const { server, url } = await serve(DIST);
const browser = await Browser.launch();
let failed = 0;
try {
  const page = await browser.newPage({ width: 800, height: 450, mobile: false, scale: 1 });
  await page.goto(`${url}?gpuparity`);
  await page.waitFor('typeof window.__gpuParity === "function"', 'the parity check', 60_000, false);
  const cases = await page.eval<{ name: string; compared: number; maxDiff: number; over2: number; cpuOnly: number; gpuOnly: number; uses: string[]; bar?: number }[]>('window.__gpuParity()');
  for (const c of cases) {
    const ok = c.compared > 0 && c.maxDiff <= (c.bar ?? 1) && c.over2 === 0 && c.cpuOnly === 0 && c.gpuOnly === 0;
    if (!ok) failed++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${c.name}: ${c.compared} texels, max diff ${c.maxDiff}, ${c.over2} over 2, ${c.cpuOnly} CPU only, ${c.gpuOnly} GPU only; uses ${c.uses.join(' ') || 'lights only'}`);
  }
  // every part of the fill is read by some case: a case that stops reaching its part would pass without proving it
  const used = new Set(cases.flatMap((c) => c.uses));
  const missing = ['own', 'window', 'glass', 'glow', 'rim', 'keep', 'grade', 'twin', 'rows', 'facing', 'pane', 'water', 'share', 'patch', 'card'].filter((u) => !used.has(u));
  if (missing.length) throw new Error(`gpu parity: no case reads ${missing.join(', ')}`);
  if (cases.length < 28) throw new Error(`gpu parity: ${cases.length} cases, 28 expected`);
} finally {
  await browser.close();
  server.close();
}
if (failed) {
  console.error(`gpu parity: ${failed} case(s) off the bar`);
  process.exit(1);
}
console.log('gpu parity: every case on the bar');
