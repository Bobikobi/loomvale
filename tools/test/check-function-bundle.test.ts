import { spawnSync } from 'node:child_process';
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';

const checker = fileURLToPath(new URL('../src/site/check-function-bundle.ts', import.meta.url));

test('Vercel functions can only resolve packages shipped with that function', () => {
  const root = mkdtempSync(join(tmpdir(), 'function-bundle-'));
  const functions = join(root, 'functions');
  const bundle = join(functions, 'api.func');
  const write = (name: string, content: string) => {
    mkdirSync(dirname(name), { recursive: true });
    writeFileSync(name, content);
  };
  const check = () => {
    const log = join(root, 'stderr');
    const stderr = openSync(log, 'w');
    try {
      const result = spawnSync(process.execPath, ['--experimental-import-meta-resolve', checker, functions], {
        stdio: ['ignore', 'ignore', stderr],
      });
      if (result.error) throw result.error;
      return { status: result.status, stderr: readFileSync(log, 'utf8') };
    } finally {
      closeSync(stderr);
    }
  };

  try {
    write(join(bundle, '.vc-config.json'), '{"handler":"entry.mjs"}');
    write(join(bundle, 'entry.mjs'), `import './route.mjs';`);
    write(join(bundle, 'route.mjs'), `
//#region src/pages/api/fixture.ts
import 'node:fs';
import 'path';
import './shared.mjs';
// import 'comment-only';
const example = "require('string-only')";
`);
    write(join(bundle, 'shared.mjs'), `
import value from 'present';
import('present');
require('present/require');
export { default } from 'missing';
`);
    write(join(bundle, 'node_modules/present/package.json'), JSON.stringify({
      exports: {
        '.': { import: './index.mjs' },
        './require': { require: './index.cjs' },
      },
    }));
    write(join(bundle, 'node_modules/present/index.mjs'), 'export default 1;');
    write(join(bundle, 'node_modules/present/index.cjs'), `module.exports = import('missing');`);

    // The package exists on disk, but the function contains only a link to that outside copy.
    const outside = join(root, 'node_modules/missing');
    write(join(outside, 'package.json'), '{"exports":"./index.mjs"}');
    write(join(outside, 'index.mjs'), 'export default 2;');
    const inside = join(bundle, 'node_modules/missing');
    symlinkSync(outside, inside, 'junction');

    const failed = check();
    expect(failed.status).toBe(1);
    expect(failed.stderr).toContain('missing\n  imported by');
    expect(failed.stderr).toContain('shared.mjs (routes: src/pages/api/fixture.ts)');
    expect(failed.stderr).toContain('node_modules/present/index.cjs (routes: src/pages/api/fixture.ts)');
    expect(failed.stderr).toContain('add it to vite.ssr.noExternal in web/astro.config.mjs');
    expect(failed.stderr).not.toMatch(/^present$|comment-only|string-only/m);

    unlinkSync(inside);
    write(join(inside, 'package.json'), '{"exports":"./index.mjs"}');
    write(join(inside, 'index.mjs'), 'export default 2;');
    const passed = check();
    expect(passed.stderr).toBe('');
    expect(passed.status).toBe(0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
