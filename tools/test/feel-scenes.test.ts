import { Script } from 'node:vm';
import { torchFixture } from '../../game/e2e/teleport';
import { describe, expect, test } from 'vitest';

import { checkFeel, hitchesOf, type FeelLog } from '../src/clip-gate-feel';
import { buildLog, LEG_MS, MAX_BLOCKED, MINUTE, parseArgs as parseFeelArgs, RECORDER, routeFault, ROUTE, SEED_QUERY, standFault, START_OFFSETS, type Capture } from '../src/feel-record';
import { CROSS_STOPS, DEFAULT_SCENE, SCENE_NAMES, SCENES, SceneFault, crossFault, FIRE_STAND, logName, parseScenes, placeTile, sceneOf, setHourJs, settleScene, startsAround, tileOfArt, underClouds, type Scene } from '../src/feel-scenes';
import { hitchLine, parseArgs, type Hitch } from '../src/frame-gate';
import { KNOWN_SCENES, recordOptionsOf } from '../src/measure-queue';

/** Compiles a page-side expression as the browser would: a syntax slip in an eval string shows here, not at night. */
const compiles = (js: string): void => void new Script(js);

describe('the scene table', () => {
  test('the default scene is the route the gate has always walked, to the letter', () => {
    const s = SCENES['town-noon'];
    expect(DEFAULT_SCENE).toBe('town-noon');
    expect(s.minute).toBe(780);
    expect(s.query).toBe('&sky=clear&cloud=0');
    expect(s.leg_ms).toBe(20_000);
    expect(s.route).toBe('band');
    expect(s.place).toEqual({ kind: 'square' });
    expect(s.starts).toEqual([[0, 0], [2, 0], [3, 0], [2, 1], [4, 0], [1, 1]]);
    expect(s.max_blocked).toBe(0.2);
    expect(s.torch).toBe(false);
    expect(s.expects).toEqual([]);
    // the recorder's own exports are read from it and say the same
    expect([MINUTE, SEED_QUERY, LEG_MS, MAX_BLOCKED]).toEqual([780, '&sky=clear&cloud=0', 20_000, 0.2]);
    expect(START_OFFSETS).toEqual(s.starts);
    // the route's last key lets go inside the leg
    expect(Math.max(...ROUTE.map((e) => e.at_ms))).toBeLessThan(s.leg_ms);
  });

  test('eleven scenes, each under its own name, and the queue knows exactly these', () => {
    expect([...SCENE_NAMES]).toEqual(['town-noon', 'town-noon-sky', 'town-night', 'town-dusk', 'woods-torch-night', 'camp-night', 'camp-fire-night', 'meadow-wind', 'cross-valley', 'town-rain', 'future-load']);
    for (const n of SCENE_NAMES) expect(SCENES[n].name).toBe(n);
    expect([...KNOWN_SCENES]).toEqual([...SCENE_NAMES]);
  });

  test('one scene is a player\'s day: town-noon\'s ground, route and hour with neither the sky nor the clouds held, and it refuses a page that holds them', () => {
    const { name: _n, about: _a, query, expects, first_day, ...sky } = SCENES['town-noon-sky'];
    const { name: _n2, about: _a2, query: held, expects: none, ...noon } = SCENES['town-noon'];
    expect(sky).toEqual(noon);
    expect(none).toEqual([]);
    expect(held).toBe('&sky=clear&cloud=0');
    // day-air.ts holds the sky when the address names the sky, the clouds or the gloom: this one names none of them
    expect(query).toBe('');
    expect(query).not.toMatch(/sky=|cloud=|gloom=/);
    expect(expects.map((e) => e.js)).toEqual(['window.__painted.movingSky === true', "!window.__painted.hold.has('cloud') && !window.__painted.hold.has('wind')"]);
    // its clouds and wind are the day's, so its hour is set on the first day whatever the setup took; a held scene's sky is the same on every day
    expect(first_day).toBe(true);
    expect(setHourJs(SCENES['town-noon-sky'])).toBe('(window.__painted.setMinuteFirstDay(780), 1)');
    expect(setHourJs(SCENES['town-noon'])).toBe('(window.__painted.setMinute(780), 1)');
    expect(SCENE_NAMES.filter((n) => (SCENES[n] as Scene).first_day)).toEqual(['town-noon-sky']);
    expect(expects[0]!.what).toMatch(/own sky/);
    expect(logName(SCENES['town-noon-sky'])).toBe('town-noon-sky');
  });

  test('the night scenes are at night (the town with its lamps, empty hands; the woods with her light lit), the torch scene holds a torch, the meadow wants the wind, the cross walk is a minute of planner legs', () => {
    for (const n of ['town-night', 'woods-torch-night', 'camp-night', 'camp-fire-night'] as const) expect(SCENES[n].minute).toBe(1350);
    expect(SCENES['town-night'].torch).toBe(false);
    expect(SCENES['town-night'].expects.map((e) => e.what).join('|')).toMatch(/night.*lamps/);
    expect(SCENES['woods-torch-night'].torch).toBe(true);
    expect(SCENES['woods-torch-night'].expects.map((e) => e.what).join('|')).toMatch(/night.*lit torch.*pool/);
    expect(SCENES['woods-torch-night'].expects.map((e) => e.what).join('|')).toMatch(/torch/);
    expect(SCENES['town-night'].query).not.toContain('held=');
    expect(SCENES['meadow-wind'].minute).toBe(720);
    expect(SCENES['meadow-wind'].place).toEqual({ kind: 'art', ax: 925, ay: 724 });
    expect(SCENES['meadow-wind'].expects.map((e) => e.what).join('|')).toMatch(/wind/);
    expect(SCENES['cross-valley'].route).toBe('cross');
    expect(SCENES['cross-valley'].leg_ms).toBe(60_000);
    expect(CROSS_STOPS.length).toBeGreaterThanOrEqual(4);
    // every scene but one holds the same weather: the clear sky, the rain scene's own rain day, the clouds off in both
    for (const n of SCENE_NAMES.filter((x) => x !== 'town-noon-sky')) expect(SCENES[n].query.startsWith(n === 'town-rain' || n === 'future-load' ? '&sky=rain&cloud=0' : '&sky=clear&cloud=0')).toBe(true);
    expect(SCENES['town-rain'].minute).toBe(720);
    expect(SCENES['town-rain'].place).toEqual({ kind: 'square' });
    expect(SCENES['town-rain'].route).toBe('band');
    expect(SCENES['town-rain'].expects.map((e) => e.what).join('|')).toMatch(/rain/);
  });

  test('the dusk scene holds 17:00 in its leg, however long the setup takes (10 to 35 s at 1.2 minutes a second)', () => {
    const s = SCENES['town-dusk'];
    for (const setup of [10, 35]) {
      const from = s.minute + setup * 1.2;
      expect(from).toBeLessThan(17 * 60);
      expect(from + (s.leg_ms / 1000) * 1.2).toBeGreaterThan(17 * 60 + 5);
    }
    expect([s.torch, s.route, s.place]).toEqual([false, 'band', { kind: 'square' }]);
    expect(s.expects.map((e) => e.what).join('|')).toMatch(/afternoon.*lamps/);
  });

  test('the clouds are off unless asked for, and then change the sky alone', () => {
    expect(parseFeelArgs([])).toMatchObject({ clouds: false, scene: DEFAULT_SCENE });
    expect(parseFeelArgs(['--clouds', '--scene', 'meadow-wind'])).toMatchObject({ clouds: true, scene: 'meadow-wind' });
    // the rain day has its own sky and is not put under the clear sky's clouds
    expect(() => underClouds(SCENES['town-rain'])).toThrow(SceneFault);
    expect(() => underClouds(SCENES['future-load'])).toThrow(SceneFault);
    expect(() => underClouds(SCENES['town-noon-sky'])).toThrow(SceneFault);
    for (const n of SCENE_NAMES.filter((x) => x !== 'town-rain' && x !== 'future-load' && x !== 'town-noon-sky')) {
      const { query, ...rest } = underClouds(SCENES[n]);
      expect(query).toBe(SCENES[n].query.replace('cloud=0', 'cloud=2'));
      expect(rest).toEqual((({ query: _q, ...r }) => r)(SCENES[n]));
      expect(SCENES[n].query).toContain('cloud=0');
      expect([logName(SCENES[n]), logName(underClouds(SCENES[n]))]).toEqual([n, `${n}+clouds`]);
    }
    expect(() => underClouds({ ...SCENES['town-noon'], query: '&sky=rain' })).toThrow(SceneFault);
  });

  test('every page-side expression of every scene is valid script', () => {
    for (const n of SCENE_NAMES) for (const e of SCENES[n].expects) compiles(e.js);
    compiles(torchFixture(true));
  });

  test('sceneOf and parseScenes refuse an unknown or repeated name, and keep the order asked', () => {
    expect(() => sceneOf('town-dawn')).toThrow(SceneFault);
    expect(() => sceneOf('town-dawn')).toThrow(/known: town-noon/);
    expect((parseScenes('cross-valley,town-noon') as Scene[]).map((s) => s.name)).toEqual(['cross-valley', 'town-noon']);
    expect(parseScenes('town-noon,nope')).toMatch(/unknown scene "nope"/);
    expect(parseScenes('town-noon,town-noon')).toMatch(/named twice/);
    expect(parseScenes('town-noon,')).toMatch(/empty/);
  });
});

describe('where a scene stands', () => {
  test('a spot in art px is the plants rig\'s own conversion: the land\'s origin tile plus the spot over 64, less half a tile across and one down', () => {
    // the rig: tx = (B.x + ax / B.art) / 16 - 0.5 with B.x = x0 * 16 and art 4
    const rig = (x0: number, y0: number, ax: number, ay: number): [number, number] => [Math.floor((x0 * 16 + ax / 4) / 16 - 0.5), Math.floor((y0 * 16 + ay / 4) / 16 - 1)];
    for (const [x0, y0] of [[0, 0], [10, 4], [37, 21]] as const) for (const [ax, ay] of [[925, 724], [800, 860]] as const) expect(tileOfArt(x0, y0, ax, ay)).toEqual(rig(x0, y0, ax, ay));
    expect(tileOfArt(10, 4, 925, 724)).toEqual([23, 14]);
  });

  test('the place is read from the page where it needs the land, and a land with no origin is a fault', async () => {
    const pageWith = (origin: unknown) => ({ eval: async <T>(js: string): Promise<T> => (compiles(js), origin as T) });
    expect(await placeTile(pageWith(null), { kind: 'square' })).toBeUndefined();
    expect(await placeTile(pageWith(null), { kind: 'tile', tx: 14, ty: 10 })).toEqual([14, 10]);
    expect(await placeTile(pageWith({ x0: 10, y0: 4 }), { kind: 'art', ax: 925, ay: 724 })).toEqual([23, 14]);
    await expect(placeTile(pageWith(null), { kind: 'art', ax: 925, ay: 724 })).rejects.toThrow(SceneFault);
  });

  test('the start tiles round a place are nearest first, in a fixed order, each once', () => {
    const a = startsAround();
    expect(a[0]).toEqual([0, 0]);
    expect(a).toHaveLength(81);
    expect(new Set(a.map((o) => o.join(','))).size).toBe(81);
    const ring = a.map((o) => Math.max(Math.abs(o[0]), Math.abs(o[1])));
    expect([...ring].sort((x, y) => x - y)).toEqual(ring);
    expect(startsAround()).toEqual(a);
  });
});

describe('a scene that did not take is a failed run, never another scene under its name', () => {
  /** A page that records the calls made to it and answers a wait as the test says. */
  function mock(failing: (js: string) => boolean = () => false) {
    const calls: string[] = [];
    return {
      calls,
      page: {
        eval: async <T>(js: string): Promise<T> => (compiles(js), calls.push(`eval ${js}`), 1 as T),
        waitFor: async <T>(js: string, what: string): Promise<T> => {
          compiles(js);
          calls.push(`wait ${what}`);
          if (failing(js)) throw new Error('timeout');
          return true as T;
        },
      },
    };
  }

  test('the woods at night sets up the torch first, then waits for each thing in order; the town at night needs no torch fixture', async () => {
    const m = mock();
    await settleScene(m.page, SCENES['woods-torch-night']);
    expect(m.calls[0]).toContain('p.torchLit');
    expect(m.calls.slice(1)).toEqual(SCENES['woods-torch-night'].expects.map((e) => `wait woods-torch-night: ${e.what}`));
    const t = mock();
    await settleScene(t.page, SCENES['town-night']);
    expect(t.calls.join('|')).not.toContain('p.torchLit');
    expect(t.calls).toEqual(SCENES['town-night'].expects.map((e) => `wait town-night: ${e.what}`));
  });

  test('the camp fire night kindles first; refused where she stands, she steps west of the slot, kindles there and comes back; refused there too, the fault tells why', async () => {
    const calls: string[] = [];
    const page = (...answers: unknown[]) => ({
      eval: async <T>(js: string): Promise<T> => {
        compiles(js);
        if (js.includes("t: 'kindle'")) {
          calls.push('kindle');
          return answers.shift() as T;
        }
        calls.push('eval');
        return [14, 18] as T; // her place, read back as the home to return to
      },
      waitFor: async <T>(_js: string, what: string): Promise<T> => (calls.push(`wait ${what}`), true as T),
    });
    const put = async (x: number, y: number): Promise<void> => void calls.push(`put ${x},${y}`);
    const waits = SCENES['camp-fire-night'].expects.map((e) => `wait camp-fire-night: ${e.what}`);
    await settleScene(page(true), SCENES['camp-fire-night'], 10, put);
    expect(calls).toEqual(['kindle', ...waits]);
    calls.length = 0;
    await settleScene(page('she stands on 14,18: A fire has no place here.', true), SCENES['camp-fire-night'], 10, put);
    expect(calls).toEqual(['kindle', 'eval', `put ${FIRE_STAND.join(',')}`, 'kindle', 'put 14,18', ...waits]);
    const err = await settleScene(page('she stands on 14,18: no place', 'she stands on 11,17: no place either'), SCENES['camp-fire-night'], 10, put).then(() => undefined, (e: unknown) => e);
    expect(err).toBeInstanceOf(SceneFault);
    expect((err as Error).message).toMatch(/refused a fire of her own.*she stands on 14,18: no place.*from 11,17: she stands on 11,17: no place either/);
  });

  test('the noon scene asks nothing of the page', async () => {
    const m = mock();
    await settleScene(m.page, SCENES['town-noon']);
    expect(m.calls).toEqual([]);
  });

  test('no torch, no night, no wind: each is a fault that says what did not take', async () => {
    for (const [scene, what, pattern] of [['woods-torch-night', 'torchLit', /torch in her hand/], ['woods-torch-night', 'lastLights', /torch’s pool/], ['town-night', 'lamps.length', /lamps/], ['town-night', 'night >', /night/], ['meadow-wind', 'wind', /wind/]] as const) {
      const m = mock((js) => js.includes(what));
      const err = await settleScene(m.page, SCENES[scene], 10).then(() => undefined, (e: unknown) => e);
      expect(err, `${scene} without ${what}`).toBeInstanceOf(SceneFault);
      expect((err as Error).message).toMatch(pattern);
      expect((err as Error).message).toContain(`the scene ${scene} did not take`);
    }
  });
});

describe('the cross-valley walk is held to having crossed', () => {
  /** frames every 16.7 ms over the leg, her feet walking at the pace for `share` of it */
  const walk = (legMs: number, share: number, ran = legMs) => {
    const frames: { t_ms: number; x_art: number; y_art: number }[] = [];
    for (let t = 0; t <= ran; t += 16.7) frames.push({ t_ms: t, x_art: Math.min(t, legMs * share) * 0.1758, y_art: 0 });
    return { frames };
  };
  const PACE = 175.8;

  test('a walk that crossed passes; a standing valley, a cut-short leg and too few frames fail', () => {
    expect(crossFault(walk(60_000, 0.8), 60_000, PACE)).toBeUndefined();
    expect(crossFault(walk(60_000, 0), 60_000, PACE)).toMatch(/did not cross it/);
    expect(crossFault(walk(60_000, 0.8, 30_000), 60_000, PACE)).toMatch(/the leg ran 2999\d ms of 60000/);
    expect(crossFault({ frames: walk(60_000, 0.8).frames.slice(0, 50) }, 60_000, PACE)).toMatch(/only 50 frames/);
  });

  test('the stops reached are the proof: the minute the first smoke walked (four stops, a quarter of the full pace) passes, two stops or none fail', () => {
    const ok = ['core/town-edge:ok', 'core/ruins-gate:ok', 'core/old-bridge:ok', 'core/camp:ok', 'core/town-square:time'];
    expect(crossFault(walk(60_000, 0.26), 60_000, PACE, ok)).toBeUndefined();
    expect(crossFault(walk(60_000, 0.26), 60_000, PACE, ['core/town-edge:ok', 'core/ruins-gate:ok', 'core/old-bridge:time'])).toMatch(/reached 2 of its stops, fewer than 3/);
    expect(crossFault(walk(60_000, 0.26), 60_000, PACE, ['core/town-edge:no-route', 'core/ruins-gate:stuck'])).toMatch(/reached 0/);
    expect(crossFault(walk(60_000, 0.05), 60_000, PACE, ok)).toMatch(/did not cross it/);
  });

  test('the band route\'s fault takes the scene\'s leg length: a 60 s leg cut at 20 s is a fault, a 20 s leg is not', () => {
    const frames = walk(20_000, 1).frames.map((f) => ({ ...f, pose: '', view: 'front' }));
    const log = { realtime: true, load_avg: 0, screen_h_px: 1080, frames, inputs: [], pace_art_px_per_s: PACE } as unknown as FeelLog;
    expect(routeFault(log, [], 60_000)).toMatch(/the leg ran 1999\d ms of 60000/);
    expect(routeFault(log, [], 20_000)).toBeUndefined();
  });
});

describe('her size is the build\'s own, not the repo\'s constant', () => {
  const cap = (stand: number | null | undefined, figH: number | null): Capture => {
    const t = Array.from({ length: 120 }, (_, i) => 1000 + i * 16.7);
    return { t, x: t.map(() => 5000), y: t.map(() => 3000), pose: t.map(() => 'a#0'), view: t.map(() => 'down'), head: t.map(() => 400), figH: t.map(() => figH), ...(stand === undefined ? {} : { stand }), inputs: [], t0: 1000 };
  };
  const share = (log: FeelLog) => checkFeel(JSON.stringify(log)).checks.find((c) => c.id === 'feel-figure-share')!;

  test('a build that draws her at 50 art px reads 0.139 and passes; one that draws her at 67 reads 0.186 and fails the bar', () => {
    const at50 = buildLog(cap(50, 150), { load_avg: 1, screen_h_px: 1080 });
    expect(at50.standing_h_art_px).toBe(50);
    expect(share(at50).pass).toBe(true);
    const at67 = buildLog(cap(67, 201), { load_avg: 1, screen_h_px: 1080 });
    expect(at67.standing_h_art_px).toBe(67);
    expect(share(at67).pass).toBe(false);
    expect(share(at67).value).toEqual({ share: 0.186, target: 0.139 });
  });

  test('a build whose figure could not be read says nothing: no height, no share, the lines that need her height fail naming it', () => {
    const log = buildLog(cap(null, null), { load_avg: 1, screen_h_px: 1080 });
    expect('standing_h_art_px' in log).toBe(false);
    expect(log.frames.every((f) => f.fig_h_px === undefined)).toBe(true);
    const checks = checkFeel(JSON.stringify(log)).checks;
    expect(checks.find((c) => c.id === 'feel-figure-share')!.value).toBe('unchecked');
    // her heights a second is information and says why it cannot be read; the ground speed in art px a second needs no height and still has its verdict
    expect(checks.find((c) => c.id === 'feel-ground-h')).toMatchObject({ pass: true, info: true, value: 'unchecked', note: expect.stringContaining('no standing_h_art_px') });
    expect(checks.find((c) => c.id === 'feel-ground-speed')!.value).not.toBe('unchecked');
  });

  test('a run that never read her height is no run: a bar that prints unchecked would pass without being measured', () => {
    expect(standFault(cap(50, 150))).toBeUndefined();
    expect(standFault(cap(null, null))).toContain('never stood in the side view');
    expect(standFault(cap(undefined, null))).toContain('could not be read');
    expect(standFault(cap(0, null))).toContain('could not be read');
  });

  test('the page recorder reads the figure off the sprite and carries no number of the repo\'s', () => {
    compiles(RECORDER);
    expect(RECORDER).toContain("'stand'");
    expect(RECORDER).toContain('botOf');
    // one view, the side one: the front and the back sheets are 2 px apart, and the first frame's pose is not the same in every scene
    expect(RECORDER).toContain('_idle_(left|right)$');
    // the old line multiplied the repo's FIGURE_ART_H into the page
    expect(RECORDER).not.toMatch(/figH\.push\(\d/);
  });
});

describe('the log names its scene and prints its hitches', () => {
  const frames = (dts: number[]) => {
    let t = 0;
    return [0, ...dts].map((d) => ({ t_ms: (t += d), x_art: 0, y_art: 0, pose: 'a#0', view: 'front' }));
  };
  const logOf = (dts: number[], scene?: string): FeelLog => ({ ...(scene ? { scene } : {}), realtime: true, load_avg: 1, screen_h_px: 1080, standing_h_art_px: 50, frames: frames(dts), inputs: [], pace_art_px_per_s: 175.8 });

  test('hitches count frames over 33 ms and over 50 ms a minute of the log\'s own span', () => {
    // 60 s of 16.7 ms frames with 3 of 34 ms and 2 of 60 ms
    const dts = [...Array.from({ length: 3 }, () => 34), ...Array.from({ length: 2 }, () => 60)];
    const rest = 60_000 - dts.reduce((a, b) => a + b, 0);
    const all = [...dts, ...Array.from({ length: Math.round(rest / 16.7) }, () => 16.7)];
    const h = hitchesOf(frames(all))!;
    expect(h.over_33ms).toBe(5);
    expect(h.over_50ms).toBe(2);
    expect(h.span_s).toBeCloseTo(60, 0);
    expect(h.over_33_per_min).toBeCloseTo(5, 0);
    // a 30 s log of the same five is ten a minute: the rate is by the span, not by a fixed leg
    expect(hitchesOf(frames([...dts, ...Array.from({ length: Math.round((30_000 - 214) / 16.7) }, () => 16.7)]))!.over_33_per_min).toBeCloseTo(10, 0);
    expect(hitchesOf(frames([]))).toBeUndefined();
  });

  test('clip:gate --feel prints a hitch line that names the scene, an INFO line with no bar', () => {
    const c = checkFeel(JSON.stringify(logOf([16.7, 16.7, 40, 70, 16.7], 'woods-torch-night'))).checks;
    const h = c.find((x) => x.id === 'feel-hitches')!;
    expect(h.pass).toBe(true);
    expect((h as { info?: boolean }).info).toBe(true);
    expect(h.value).toMatchObject({ scene: 'woods-torch-night', over_33ms: 2, over_50ms: 1 });
    // a log from before scenes is the town at noon
    expect(checkFeel(JSON.stringify(logOf([16.7, 16.7]))).checks.find((x) => x.id === 'feel-hitches')!.value).toMatchObject({ scene: 'town-noon' });
  });

  test('a log whose scene is not a name is refused as malformed; a stepped recording has no hitches to read', () => {
    expect(checkFeel(JSON.stringify({ ...logOf([16.7, 16.7]), scene: 7 })).checks.every((c) => !c.pass)).toBe(true);
    const stepped = { ...logOf([16.7, 16.7]), realtime: false };
    expect(checkFeel(JSON.stringify(stepped)).checks.find((x) => x.id === 'feel-hitches')!.value).toBe('unchecked');
  });

  test('buildLog puts the scene on the log', () => {
    expect(buildLog({ t: [1000, 1016.7], x: [1, 1], y: [1, 1], pose: ['a', 'a'], view: ['d', 'd'], inputs: [], t0: 1000 }, { load_avg: 1, screen_h_px: 1080, scene: 'meadow-wind' }).scene).toBe('meadow-wind');
  });

  test('frame:gate\'s hitch line reads base against head by the median of the runs', () => {
    const h = (per: number, over50: number): Hitch => ({ span_s: 20, over_33ms: 1, over_33_per_min: per, over_50ms: over50 });
    expect(hitchLine([h(3, 0), h(9, 1), h(6, 0)], [h(12, 2), h(15, 2), h(18, 3)])).toBe('INFO hitches (frames over 33 ms, frames over 50 ms; medians over the runs, information only): base 6.0 a minute / 0 over 50 ms, head 15.0 a minute / 2 over 50 ms');
  });
});

describe('the command lines', () => {
  test('frame:gate --scenes takes known names and refuses the rest before any build is read', () => {
    expect(parseArgs(['--base', '.', '--head', '.', '--scenes', 'nope'])).toMatch(/--scenes: unknown scene "nope"/);
    expect(parseArgs(['--base', '.', '--head', '.', '--scenes', 'town-noon,town-noon'])).toMatch(/named twice/);
    // known scenes reach the build check, which is the next thing refused here
    expect(parseArgs(['--base', '/nonexistent-a', '--head', '/nonexistent-b', '--scenes', 'town-night,cross-valley'])).toMatch(/no index.html in the base build/);
  });

  test('the queue asks its recorder for the scene a job names', () => {
    expect(recordOptionsOf({ dist: '/d', scene: 'woods-torch-night', label: 'l' })).toEqual({ dist: '/d', label: 'l', scene: 'woods-torch-night', loadWaitMs: 0 });
  });
});
