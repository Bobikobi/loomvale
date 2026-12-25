/** The season's number (game/src/season.ts), the date it is asked with (real-date.ts), and the one date every picture and measure holds (game/e2e/fixed-date.ts). */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { REPO_ROOT } from '../../tools/src/load';
import { FIXED_DATE, dateScript } from '../e2e/fixed-date';
import { RealDate, deviceDate } from '../src/real-date';
import { seasonName, seasonOf } from '../src/season';

/** Files that speak of a browser and never open the game: the art downloads and the clean-up of a retired worktree. */
const NOT_THE_GAME = ['tools/flow/flowdl.py', 'tools/flow/flow_daily.py', 'tools/flow/test_flowdl.py', 'tools/src/wt-retire.ts', 'tools/test/flow-download.test.ts'];

const DAY = 86_400_000;
const on = (day: string): number => Date.parse(`${day}T00:00:00Z`);

describe('the season of a real date', () => {
  test('each month has its northern season', () => {
    const of = (m: number) => seasonName(seasonOf(Date.UTC(2026, m, 15)));
    expect(Array.from({ length: 12 }, (_, m) => of(m))).toEqual(['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter']);
  });

  test('it moves by about a hundredth a day through nine years, leap years too, with no step but the turn from 4 to 0', () => {
    let turns = 0;
    for (let at = on('2024-01-01'); at < on('2033-01-01'); at += DAY) {
      const [a, b] = [seasonOf(at), seasonOf(at + DAY)];
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThan(4);
      if (b < a) turns++;
      const step = b < a ? b + 4 - a : b - a;
      expect(step).toBeGreaterThan(0.0109);
      expect(step).toBeLessThan(0.011);
    }
    expect(turns).toBe(9);
  });
});

describe('the date the look reads', () => {
  test('is asked at the waking and at each midnight, never between', () => {
    let asked = 0;
    const date = new RealDate(1000, () => ++asked);
    // a day runs from noon to noon: its midnight is at 500
    for (let tick = 100; tick < 500; tick++) expect(date.at(tick)).toBe(1);
    for (let tick = 500; tick < 1500; tick++) expect(date.at(tick)).toBe(2);
    expect(date.at(1500)).toBe(3);
  });

  test('a tool\'s date stands in for the device\'s', () => {
    const page = globalThis as { __realDate?: number };
    page.__realDate = 5;
    expect(deviceDate()).toBe(5);
    delete page.__realDate;
    expect(Math.abs(deviceDate() - Date.now())).toBeLessThan(DAY);
  });
});

describe('every picture and measure holds one date', () => {
  test('the fixed day is a real one, and a bad one is refused', () => {
    expect(dateScript(FIXED_DATE)).toBe(`window.__realDate = ${Date.UTC(2026, 6, 16, 12)};`);
    for (const bad of ['2026-02-30', 'summer', '2026-7-1']) expect(() => dateScript(bad)).toThrow(/E2E_DATE/);
  });

  test('every tool that starts a browser starts it through cdp.ts, whose pages are given the date', () => {
    expect(readFileSync(join(REPO_ROOT, 'game/e2e/cdp.ts'), 'utf8')).toContain("await this.send('Page.addScriptToEvaluateOnNewDocument', { source: dateScript() });");
    const own: string[] = [];
    const walk = (dir: string): void => {
      for (const e of readdirSync(join(REPO_ROOT, dir), { withFileTypes: true })) {
        const path = `${dir}/${e.name}`;
        if (e.isDirectory()) {
          if (!['node_modules', 'dist', '.scratch', '__pycache__'].includes(e.name)) walk(path);
        } else if (/\.(ts|mts|mjs|js|py)$/.test(e.name) && /remote-debugging-p|--headless|playwright|puppeteer/.test(readFileSync(join(REPO_ROOT, path), 'utf8'))) own.push(path);
      }
    };
    for (const dir of ['game/e2e', 'game/scripts', 'tools']) walk(dir);
    expect(own.sort()).toEqual([...NOT_THE_GAME, 'game/e2e/cdp.ts'].sort());
  });

  test('in the game the season is asked of the calendar in one place, and its number is worked out where the air is', () => {
    const src = join(REPO_ROOT, 'game/src');
    const files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts'));
    const having = (re: RegExp) => files.filter((f) => re.test(readFileSync(join(src, f), 'utf8'))).sort();
    expect(having(/\bgetMonth\(|\bgetUTCMonth\(/)).toEqual([]);
    // a new caller takes its date from RealDate and is added here
    expect(having(/\bseasonOf\(/)).toEqual(['air.ts', 'scenes/world.ts', 'season.ts']);
  });
});
