/** The relay is off: it refuses to start without its own variable, and nothing in the repository sets it. */
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { RelayBootError, configFromEnv } from '../src';

const full = (): Record<string, string> => ({
  RELAY: 'on',
  RELAY_TOKEN_SECRET: randomBytes(32).toString('hex'),
  RELAY_INTERNAL_SECRET: randomBytes(32).toString('hex'),
  RELAY_WORLD: 'w1',
  RELAY_API_URL: 'http://127.0.0.1:1',
  RELAY_ORIGINS: 'https://game.test',
  BUNDLE: 'nowhere.json',
});

describe('off unless turned on', () => {
  it('refuses to start without RELAY=on, whatever else is set', () => {
    for (const RELAY of [undefined, '', '1', 'true', 'off']) expect(() => configFromEnv({ ...full(), RELAY })).toThrow(RelayBootError);
    expect(configFromEnv(full()).world).toBe('w1');
    expect(configFromEnv({ ...full(), RELAY_ORIGINS: 'https://a.test, https://b.test' }).origins).toEqual(['https://a.test', 'https://b.test']);
    expect(() => configFromEnv({ ...full(), RELAY_ORIGINS: ' , ' })).toThrow('RELAY_ORIGINS');
  });

  it('refuses a missing or short secret, and one secret for both', () => {
    for (const name of ['RELAY_TOKEN_SECRET', 'RELAY_INTERNAL_SECRET', 'RELAY_WORLD', 'RELAY_API_URL', 'RELAY_ORIGINS', 'BUNDLE']) {
      expect(() => configFromEnv({ ...full(), [name]: undefined }), name).toThrow(name);
    }
    expect(() => configFromEnv({ ...full(), RELAY_TOKEN_SECRET: 'short' })).toThrow('32');
    const one = full().RELAY_TOKEN_SECRET!;
    expect(() => configFromEnv({ ...full(), RELAY_TOKEN_SECRET: one, RELAY_INTERNAL_SECRET: one })).toThrow('differ');
  });

  it('the program itself exits before it listens', () => {
    const env = { ...process.env };
    delete env.RELAY;
    const run = spawnSync(process.execPath, ['--import', 'tsx', 'relay/src/main.ts'], { env, encoding: 'utf8', timeout: 20_000 });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('the relay is off');
  });

  it('no script, container, default or workflow turns it on', () => {
    const files = [
      'package.json', 'vercel.json',
      ...readdirSync('deploy').map((f) => join('deploy', f)),
      ...readdirSync('.github/workflows').map((f) => join('.github/workflows', f)),
    ];
    for (const file of files) expect(readFileSync(file, 'utf8'), file).not.toMatch(/RELAY\b\s*[=:]|relay\/src|@game\/relay/);
    expect(JSON.parse(readFileSync('relay/package.json', 'utf8')).scripts).toBeUndefined();
  });
});
