import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { Bundle } from '@game/kernel';
import { newState, publicState, step, serialize, type Seed } from '@game/kernel';

import { joinRemote } from '../src/app';
import { WireGap } from '../src/remote';
import { Session } from '../src/session';
import { probeRedraws, titleActions } from '../src/ui/title';
import { Browser } from '../../server/test/support/auth';
import { loadBundle } from '../../tools/test/helpers/world';
import { FakeServer } from './fake-server';
import { SignInBox } from './signin-box';

let bundle: Bundle;

beforeAll(() => {
  bundle = loadBundle();
});

function begun(seed: number): Session {
  const session = Session.fresh(bundle, seed);
  expect(session.act({ t: 'start', race: 'core/elf', name: 'Tess' }).ok).toBe(true);
  return session;
}

/** Walk the player a tile at a time, as the world reports it. */
function walk(session: Session, tiles: number): void {
  for (let i = 0; i < tiles; i += 1) {
    session.tick += bundle.params.walk_step_ms;
    const [x, y] = session.state.player.at;
    for (const next of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as [number, number][]) {
      if (session.check({ t: 'move', at: next }) === undefined && session.state.player.at.join() !== next.join()) {
        session.report(next);
        break;
      }
    }
  }
}

describe('joining the game behind the server URL (NEXT 18 e)', () => {
  test('joinRemote sends one empty POST /session on the server URL and plays the state it answers', async () => {
    const wire = new FakeServer(bundle, newState(bundle, 3));
    const calls: { input: string; init: RequestInit }[] = [];
    const send = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ input: String(input), init: init ?? {} });
      return new Response(JSON.stringify({ state: publicState(wire.state), version: wire.version, appears: [] }), { status: 200 });
    }) as typeof fetch;
    const remote = await joinRemote(bundle, 'https://play.example', send);
    expect(remote).toBeDefined();
    expect(remote!.state).toEqual(publicState(wire.state));
    expect(calls).toHaveLength(1);
    expect(calls[0]!.input).toBe('https://play.example/session');
    expect(calls[0]!.init.method).toBe('POST');
    expect(calls[0]!.init.credentials).toBe('same-origin');
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({});
  });

  test('an empty server URL joins the game on its own origin', async () => {
    const wire = new FakeServer(bundle, newState(bundle, 3));
    const inputs: string[] = [];
    const send = (async (input: RequestInfo | URL) => {
      inputs.push(String(input));
      return new Response(JSON.stringify({ state: publicState(wire.state), version: wire.version, appears: [] }), { status: 200 });
    }) as typeof fetch;
    const remote = await joinRemote(bundle, '', send);
    expect(remote).toBeDefined();
    expect(inputs).toEqual(['/session']);
  });

  test('a 401 (not signed in) and a 404 (no game yet) mean no remote session', async () => {
    const signedOut = (async () => new Response(JSON.stringify({ error: 'Sign in to continue.' }), { status: 401 })) as typeof fetch;
    await expect(joinRemote(bundle, '', signedOut)).resolves.toBeUndefined();
    const noGame = (async () => new Response(JSON.stringify({ error: 'No game state exists for this account.' }), { status: 404 })) as typeof fetch;
    await expect(joinRemote(bundle, '', noGame)).resolves.toBeUndefined();
  });

  test('a dropped line throws, so the title says so instead of playing on without the server', async () => {
    const dropped = (async () => {
      throw new TypeError('failed');
    }) as typeof fetch;
    await expect(joinRemote(bundle, '', dropped)).rejects.toBeInstanceOf(WireGap);
  });
});

describe("the title screen's sign-in (the screen logic)", () => {
  test('the demo build: no sign-in button, the demo note, New game from a save or not', () => {
    expect(titleActions({ server: false, hasSave: false, signedIn: false, started: false })).toEqual({
      canContinue: false,
      newGame: true,
      signIn: false,
      note: 'Demo: your progress is saved in this browser only, and will not move to an account later.',
    });
    expect(titleActions({ server: false, hasSave: true, signedIn: false, started: false }).canContinue).toBe(true);
  });

  test('a server build without a sign-in offers the sign-in button and says where progress lives', () => {
    const actions = titleActions({ server: true, hasSave: true, signedIn: false, started: false });
    expect(actions).toEqual({
      canContinue: true,
      newGame: true,
      signIn: true,
      note: 'Sign in to keep your valley. Until then your progress is saved in this browser.',
    });
  });

  test("a signed-in account continues the server's game, and cannot start a second one", () => {
    const actions = titleActions({ server: true, hasSave: false, signedIn: true, started: true });
    expect(actions).toEqual({ canContinue: true, newGame: false, signIn: false, note: 'Your game lives on the server and comes with you.' });
  });

  test('a signed-in account with no game yet starts a new one', () => {
    const actions = titleActions({ server: true, hasSave: false, signedIn: true, started: false });
    expect(actions).toEqual({ canContinue: false, newGame: true, signIn: false, note: 'Your game lives on the server and comes with you.' });
  });

  test("a late answer from the server redraws only the home screen it was asked from", () => {
    expect(probeRedraws('home', true)).toBe(true);
    // mid-choice of a character, or asked whether to erase a save, the player is not thrown back to the buttons
    expect(probeRedraws('choose', true)).toBe(false);
    expect(probeRedraws('confirm', true)).toBe(false);
    // the title has already left the page
    expect(probeRedraws('home', false)).toBe(false);
  });
});

describe('the real sign-in on one origin (NEXT 18 d handover, through createSignIn)', () => {
  // 1 June 2026: a fixed "today" for the age gate
  const NOW = Date.UTC(2026, 5, 1);
  const SECRET: Seed = [11, 0x9e3779b9, 0x7f4a7c15, 0xf39cc060];
  let server: Server | undefined;

  afterEach(async () => {
    if (!server) return;
    await new Promise<void>((resolve) => server!.close(() => resolve()));
    server = undefined;
  });

  /** The box on a free port, and a browser standing on its one origin (the game and the API alike). */
  async function boxed() {
    const box = new SignInBox(bundle, { now: () => NOW, secretSeed: () => SECRET });
    server = createServer((request, response) => {
      void box
        .handle(request, response, new URL(request.url ?? '/', 'http://localhost'))
        .then((handled) => {
          if (handled) return;
          response.writeHead(404);
          response.end();
        })
        .catch(() => {
          response.writeHead(500);
          response.end();
        });
    });
    await new Promise<void>((ok) => server!.listen(0, '127.0.0.1', () => ok()));
    const address = server.address();
    const origin = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
    box.open(origin);
    return { box, origin, browser: new Browser(origin, origin) };
  }

  /** An email link asked for, read from the mail, opened and pressed: the browser holds a sign-up ticket. */
  async function ticketFor(w: Awaited<ReturnType<typeof boxed>>, email: string): Promise<void> {
    const asked = await w.browser.request('/auth/email/start', { method: 'POST', json: { email } });
    expect(asked.status).toBe(202);
    const pressed = await w.browser.press(await w.browser.open(w.box.linkFor(email)!));
    expect(pressed.status).toBe(303);
    expect(pressed.headers.get('location')).toBe(`${w.origin}/#signin=signup`);
  }

  test('an opening the replay confirms is kept: the account plays it under the secret seed', async () => {
    const w = await boxed();
    const session = begun(123);
    walk(session, 12);
    const upload = session.openingUpload()!;
    // the phone's log plays from its seed to its state, as the server replays it
    let state = newState(bundle, upload.seed);
    for (const { a, tick } of upload.log) {
      const result = step(bundle, state, a, tick);
      if (!result.ok) throw new Error(result.error);
      state = result.state;
    }
    expect(serialize(state)).toBe(upload.state);

    await ticketFor(w, 'tess@example.com');
    const answer = await w.browser.request('/auth/signup', { method: 'POST', json: { name: 'Tess', birthDate: '2000-05-07', oneAccount: true, opening: upload } });
    expect(answer.status).toBe(201);
    expect(await answer.json()).toEqual({ name: 'Tess', opening: 'kept' });
    const account = w.box.account('tess@example.com')!;
    expect(account.name).toBe('Tess');
    // the kept opening is the account's game, under a seed the phone never saw
    const game = w.box.store.games.get(account.id)!.record.state;
    expect(game.player.name).toBe('Tess');
    expect(game.seed).toEqual(SECRET);
    // and the wire answers the account its cookie stands for
    const read = await w.browser.request('/state');
    expect(read.status).toBe(200);
    expect(((await read.json()) as { state: { player: { name: string } } }).state.player.name).toBe('Tess');
    expect(w.box.seenOn('GET', '/state').at(-1)!.account).toBe(account.id);
  });

  test('a log the replay cannot confirm starts the account fresh, with the one-line answer the screen reads', async () => {
    const w = await boxed();
    const session = begun(456);
    walk(session, 8);
    const upload = session.openingUpload()!;
    // tamper with the last step: the replay no longer lands on the phone's state
    const last = upload.log[upload.log.length - 1]!;
    upload.log[upload.log.length - 1] = { a: { ...last.a, at: [999, 999] } as typeof last.a, tick: last.tick };

    await ticketFor(w, 'tess@example.com');
    const answer = await w.browser.request('/auth/signup', { method: 'POST', json: { name: 'Tess', birthDate: '2000-05-07', oneAccount: true, opening: upload } });
    expect(answer.status).toBe(201);
    expect(await answer.json()).toEqual({ name: 'Tess', opening: 'fresh' });
    const game = w.box.store.games.get(w.box.account('tess@example.com')!.id)!.record.state;
    expect(game.seed).toEqual(SECRET);
    expect(game.player.race).toBe('');
  });

  test('a date under the consent age is refused whole and points to the demo, which stays open', async () => {
    const w = await boxed();
    await ticketFor(w, 'kid@example.com');
    const answer = await w.browser.request('/auth/signup', { method: 'POST', json: { name: 'Kid', birthDate: '2015-01-01', oneAccount: true } });
    expect(answer.status).toBe(403);
    expect(await answer.json()).toEqual({
      error: 'You cannot make an Loomvale account. The demo stays open to you.',
      reason: 'under-age',
      demo: '/',
    });
    expect(w.box.store.accounts.size).toBe(0);
    expect(w.box.store.sessions.size).toBe(0);
    // the ticket ends with the refusal
    expect(w.box.store.tickets.size).toBe(0);
  });

  test('the wire clock of the box runs with real time, so the game time the page has played is never ahead of it', async () => {
    // the sign-in's own clock stays frozen on NOW for its links and tickets; the wire's 2 s check must not be
    // frozen with it, or a page that has played more than 2 s of game time is refused as "ahead of the time
    // elapsed" (the signin e2e's carved name, three red runs on 2026-12-08)
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const w = await boxed();
      await ticketFor(w, 'tess@example.com');
      const made = await w.browser.request('/auth/signup', { method: 'POST', json: { name: 'Tess', birthDate: '2000-05-07', oneAccount: true } });
      expect(made.status).toBe(201);
      const joined = await w.browser.request('/session', { method: 'POST', json: {} });
      expect(joined.status).toBe(200);
      const { version } = (await joined.json()) as { version: number };
      // six seconds pass on the real clock, and the page has played five of them
      vi.setSystemTime(Date.now() + 6_000);
      const started = await w.browser.request('/action', { method: 'POST', json: { version, tick: 5_000, action: { t: 'start', race: 'core/human' } } });
      expect(await started.json()).not.toHaveProperty('error');
      expect(started.status).toBe(200);
    } finally {
      vi.useRealTimers();
    }
  });

  test('the wire answers 401 while the browser is not signed in', async () => {
    const w = await boxed();
    const reply = await w.browser.request('/session', { method: 'POST', json: {} });
    expect(reply.status).toBe(401);
    expect(await reply.json()).toEqual({ error: 'Sign in to continue.' });
  });
});
