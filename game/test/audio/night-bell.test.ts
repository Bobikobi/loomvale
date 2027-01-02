/** The night bell keeps the hours (#2009): one stroke at each, none for an hour slept through, and what answers it. */
import { afterEach, describe, expect, test, vi } from 'vitest';

import { minuteOfDay } from '@game/kernel';
import { loadBundle } from '../../../tools/test/helpers/world';
import emittersFile from '../../painted/valley-v1.emitters.json';
import piecesFile from '../../painted/valley-v1.pieces.json';
import { AmbiencePlayer, BELL_BREATH } from '../../src/audio/ambience';
import { BELL_HOURS, BELL_LANTERNS, NightBell, atOldLantern, bellDip, dippedLight } from '../../src/audio/night-bell';
import { HUSH_FADE, RETURN_FADE, SUNRISE } from '../../src/audio/nature-schedule';
import { lampLights, paintedLamps } from '../../src/light';
import { PAINTED_TOP_ROWS } from '../../src/map-shift';
import { lampHeads, parseEmitters } from '../../src/painted-emitters';
import { parsePieces } from '../../src/painted-pieces';
import { PLACED } from '../valley-lamps';

const b = loadBundle();
const DAY = b.params.day_length_ms;
const LOOK = 250;

/** The minutes of the day at which a clock that runs from `from` to `to` hears the bell. */
function heard(from: number, to: number, look = LOOK, bell = new NightBell()): number[] {
  const out: number[] = [];
  for (let tick = from; tick <= to; tick += look) if (bell.strikes(tick, DAY)) out.push(minuteOfDay(b, tick));
  return out;
}

describe('the hours', () => {
  test('a night has one stroke at 20:00, one at midnight and one at 04:00, and the day has none', () => {
    expect(heard(0, DAY)).toEqual([20 * 60, 0, 4 * 60]);
    expect(heard(5 * DAY, 7 * DAY)).toHaveLength(2 * BELL_HOURS.length);
  });

  test('two players hear it at the same moment, whenever each of them began to look', () => {
    const at = (offset: number): number => {
      const bell = new NightBell();
      let tick = offset;
      while (!bell.strikes(tick, DAY)) tick += LOOK;
      return tick;
    };
    expect(Math.abs(at(0) - at(DAY / 4 + 117))).toBeLessThan(LOOK);
  });

  test('an hour slept through rings nothing, and neither does the first look or a clock set back', () => {
    const midnight = DAY / 2;
    const bell = new NightBell();
    expect(bell.strikes(midnight, DAY)).toBe(false);
    expect(new NightBell().strikes(midnight + 1, DAY)).toBe(false);
    const asleep = new NightBell();
    asleep.strikes(midnight - 60_000, DAY);
    expect(asleep.strikes(midnight + 60_000, DAY)).toBe(false);
    expect(asleep.strikes(midnight - 100, DAY)).toBe(false);
    expect(asleep.strikes(midnight + 100, DAY)).toBe(true);
    expect(asleep.strikes(midnight + 350, DAY)).toBe(false);
  });

  test('no stroke falls on the first birds', () => {
    for (const hour of BELL_HOURS) expect(Math.abs(hour * 60 - SUNRISE)).toBeGreaterThanOrEqual(60);
  });
});

describe('the two old lanterns', () => {
  // the painted land lies one tile in, and under the rows the map has grown at its top
  const lamps = paintedLamps(lampHeads(parseEmitters(emittersFile, 'valley-v1'), parsePieces(piecesFile, 'valley-v1'), PLACED), 16, 16 * (1 + PAINTED_TOP_ROWS));

  test('stand on the map, and the valley paints exactly one lamp at the town one', () => {
    const props = b.map.props;
    for (const id of BELL_LANTERNS) expect(props.some((p) => p.id === id), id).toBe(true);
    const town = props.find((p) => p.id === 'core/town-lantern')!;
    const old = lamps.filter((l) => atOldLantern(props, l.x / 16, l.y / 16));
    expect(old).toHaveLength(1);
    expect(Math.hypot(old[0]!.x / 16 - town.x - 0.5, old[0]!.y / 16 - town.y - 1)).toBeLessThan(1.5);
  });

  test('dip and come back within about two seconds, and stay lit', () => {
    expect(bellDip(0)).toBe(0);
    expect(bellDip(500)).toBe(1);
    expect(bellDip(1_500)).toBeGreaterThan(0);
    expect(bellDip(1_500)).toBeLessThan(1);
    expect(bellDip(2_200)).toBe(0);
    expect(dippedLight(0)).toBe(1);
    expect(dippedLight(1)).toBeGreaterThan(0.3);
    expect(dippedLight(1)).toBeLessThan(0.6);
  });

  test('a dipped lamp lights its pool less, and the lamp beside it does not change', () => {
    const view = { x: -100, y: -100, width: 400, height: 400 };
    const lights = lampLights([{ x: 0, y: 0, head: 9, keeps: dippedLight(1) }, { x: 50, y: 0, head: 9 }], 0, view);
    expect(lights.map((l) => [l.share, l.gain])).toEqual([[1, 0.5], [1, undefined]]);
  });
});

describe('what is heard', () => {
  interface Node { to: Node | undefined; started: boolean; gain: { value: number; targets: { value: number; constant: number }[] } }

  /** A context whose nodes remember where they lead, whether they started, and what their gain was asked for. */
  function audio() {
    const made: Node[] = [];
    const param = () => {
      const p = { value: 0, targets: [] as { value: number; constant: number }[] };
      return Object.assign(p, {
        setTargetAtTime: (value: number, _at: number, constant: number) => { p.targets.push({ value, constant }); },
        setValueAtTime: () => undefined, linearRampToValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined, cancelScheduledValues: () => undefined,
      });
    };
    const node = (): Node => {
      const n = {
        to: undefined as Node | undefined, started: false, gain: param(), pan: param(), frequency: param(), detune: param(), delayTime: param(), Q: param(),
        connect(to: Node) { n.to = to; return to; }, disconnect: () => undefined, setPeriodicWave: () => undefined,
        start: () => { n.started = true; }, stop: () => undefined,
      };
      made.push(n as unknown as Node);
      return n as unknown as Node;
    };
    const base = { state: 'running', currentTime: 0 };
    const context = new Proxy(base, { get: (t, key) => (key in t ? t[key as keyof typeof t] : node) }) as unknown as AudioContext;
    return { context, base, made, out: node() };
  }

  const reaches = (from: Node, to: Node): boolean => { for (let n: Node | undefined = from; n; n = n.to) if (n === to) return true; return false; };

  afterEach(() => { vi.useRealTimers(); });

  /** how many of the made nodes are a stroke's own: the bell alone has an echo */
  const strokes = (made: Node[]): number => made.filter((n) => (n as unknown as { delayTime: { value: number } }).delayTime.value > 0).length;

  test('left alone, the night still rings the bell by chance: the 3D page keeps it', () => {
    vi.useFakeTimers();
    const { context, made, out } = audio();
    new AmbiencePlayer(context, out as unknown as AudioNode).play('night');
    vi.advanceTimersByTime(600_000);
    expect(strokes(made)).toBeGreaterThanOrEqual(4);
  });

  test('once the bell keeps the hours, the bed rings none of its own, however long the night', () => {
    vi.useFakeTimers();
    const { context, made, out } = audio();
    const player = new AmbiencePlayer(context, out as unknown as AudioNode);
    player.atRandom = false;
    player.play('night');
    vi.advanceTimersByTime(600_000);
    expect(strokes(made)).toBe(0);
  });

  test('a stroke is heard though the night bed is not up yet, and the crickets hold their breath while it rings', () => {
    vi.useFakeTimers();
    const { context, base, made, out } = audio();
    const player = new AmbiencePlayer(context, out as unknown as AudioNode);
    player.play('night');
    const [bed, crickets] = made.slice(1) as [Node, Node];
    const before = made.length;
    player.bell();
    const stroke = made.slice(before).filter((n) => n.started);
    expect(stroke.length).toBeGreaterThan(0);
    expect(stroke.every((n) => reaches(n, out) && !reaches(n, bed))).toBe(true);
    expect(crickets.gain.targets).toEqual([{ value: 0, constant: HUSH_FADE }]);
    base.currentTime = BELL_BREATH - 0.1;
    player.hush(false);
    expect(crickets.gain.targets).toHaveLength(1);
    base.currentTime = BELL_BREATH + 0.1;
    player.hush(false);
    expect(crickets.gain.targets.at(-1)).toEqual({ value: 1, constant: RETURN_FADE });
  });

  test('a wolf near when the bell has rung out keeps the crickets silent', () => {
    vi.useFakeTimers();
    const { context, base, made, out } = audio();
    const player = new AmbiencePlayer(context, out as unknown as AudioNode);
    player.play('night');
    const crickets = made[2]!;
    player.bell();
    base.currentTime = BELL_BREATH + 1;
    player.hush(true);
    expect(crickets.gain.targets).toEqual([{ value: 0, constant: HUSH_FADE }]);
  });
});
