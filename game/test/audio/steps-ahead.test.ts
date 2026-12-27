/** The first step on a new ground is heard: its file came before her, one file at a time, and none during the entry. */
import { expect, test } from 'vitest';

import { RECORDED, type RecordedId } from '../../src/audio/recorded';
import { STEP_RECORDING, stepVoiceAt } from '../../src/audio/steps';
import { SETTLED_BY, stepFilesOf, StepsAhead } from '../../src/audio/steps-ahead';
import { TakePlayer } from '../../src/audio/takes';
import { loadBundle } from '../../../tools/test/helpers/world';

const FILES: RecordedId[] = ['step-stone', 'step-earth', 'step-grass'];
function rig() {
  const asked: RecordedId[] = [];
  const quiets: (() => void)[] = [];
  let come: (() => void) | undefined;
  let underWay = 0;
  const own = { on: true, most: 0 };
  const ahead = new StepsAhead((id) => {
    asked.push(id);
    underWay += 1;
    own.most = Math.max(own.most, underWay);
    return new Promise((done) => { come = () => { underWay -= 1; done(); }; });
  }, () => own.on, (then) => quiets.push(then));
  const flush = async () => { for (let i = 0; i < 4; i += 1) await Promise.resolve(); };
  return { ahead, asked, own, quiet: () => quiets.shift()?.(), waiting: () => quiets.length, come: async () => { come!(); await flush(); } };
}

test('none before the entry has settled, then one at a time, each in a quiet moment and only after the one before it is here', async () => {
  const { ahead, asked, own, quiet, waiting, come } = rig();
  let settled = false;
  let looks = 0;
  const look = (now: number) => ahead.look(now, () => { looks += 1; return settled; }, () => [...FILES]);
  for (let now = 0; now < SETTLED_BY - 1; now += 0.25) look(now);
  expect(waiting()).toBe(0);
  settled = true;
  look(SETTLED_BY - 0.5);
  expect(asked).toEqual([]);
  const until = looks;
  for (const [i] of FILES.entries()) {
    expect(waiting()).toBe(1);
    quiet();
    // the looks go on while a file is under way, and ask for no second one
    look(20 + i);
    expect(waiting()).toBe(0);
    expect(asked).toEqual(FILES.slice(0, i + 1));
    await come();
  }
  look(60);
  expect(waiting()).toBe(0);
  expect(own.most).toBe(1);
  // it said yes once and is not asked again
  expect(looks).toBe(until);
});

test('an entry that never settles holds them back ten seconds of play and no longer, however long the title screen lasted', () => {
  const { ahead, quiet, asked } = rig();
  ahead.look(300, () => false, () => [...FILES]);
  ahead.look(300 + SETTLED_BY - 0.01, () => false, () => [...FILES]);
  quiet();
  expect(asked).toEqual([]);
  ahead.look(300 + SETTLED_BY, () => false, () => [...FILES]);
  quiet();
  expect(asked).toEqual(['step-stone']);
});

test('muted on the way, it stops after the file under way, and goes on when she hears again', async () => {
  const { ahead, asked, own, quiet, waiting, come } = rig();
  const look = () => ahead.look(20, () => true, () => [...FILES]);
  look();
  quiet();
  own.on = false;
  await come();
  look();
  expect(waiting()).toBe(0);
  own.on = true;
  look();
  // muted between the asking and the quiet moment: none either
  own.on = false;
  quiet();
  expect(asked).toEqual(['step-stone']);
  own.on = true;
  look();
  quiet();
  expect(asked).toEqual(['step-stone', 'step-earth']);
});

test('the grounds are read off the legend: every step of the valley that has a recording is among them, once', () => {
  const b = loadBundle();
  const files = stepFilesOf(b);
  expect(new Set(files).size).toBe(files.length);
  for (let y = 0; y < b.map.height; y += 1) for (let x = 0; x < b.map.width; x += 1) {
    const voice = stepVoiceAt(b, [], x, y);
    const file = voice === 'none' ? undefined : STEP_RECORDING[voice];
    if (file) expect(files).toContain(file);
  }
});

test('a file that would not come is passed over, and is not asked for again in the same breath', async () => {
  let fetches = 0;
  const refused = async () => { fetches += 1; return new Response(null, { status: 404 }); };
  const player = new TakePlayer({ currentTime: 0 } as BaseAudioContext, RECORDED['step-stone'], refused as typeof fetch);
  await player.fetched();
  await player.fetched();
  expect(fetches).toBe(1);
});
