/** A browser start outside CI says what draws the page: the GPU or software, never software in silence. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Browser, drawFlags } from '../e2e/cdp';

const SOFT = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const GPU = ['--use-gl=angle', '--use-angle=vulkan'];

afterEach(() => vi.unstubAllEnvs());

describe('what draws the page', () => {
  it('is the GPU when it is asked for, on CI too', () => {
    expect(drawFlags({ E2E_GPU: '1' })).toEqual(GPU);
    expect(drawFlags({ E2E_GPU: '1', CI: 'true' })).toEqual(GPU);
  });
  it('is software on CI, and elsewhere when it is asked for', () => {
    expect(drawFlags({ CI: 'true' })).toEqual(SOFT);
    expect(drawFlags({ E2E_SOFT: '1' })).toEqual(SOFT);
  });
  it('is refused outside CI when neither is said, in one line that names both', () => {
    for (const env of [{}, { E2E_GPU: '0' }, { E2E_GPU: '', CI: '' }, { CI: 'false' }, { CI: '0' }]) expect(() => drawFlags(env)).toThrow(/^No browser started: set E2E_GPU=1 [^\n]* or E2E_SOFT=1 [^\n]*$/);
  });
  it('is asked before Chrome is looked for or started', async () => {
    for (const k of ['CI', 'E2E_GPU', 'E2E_SOFT']) vi.stubEnv(k, '');
    vi.stubEnv('CHROME_BIN', '/nonexistent-chrome');
    await expect(Browser.launch()).rejects.toThrow(/^No browser started/);
  });
});
