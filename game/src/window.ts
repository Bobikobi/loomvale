/**
 * The window on the home page: the released game itself, drawn small, looking at the town (window.html beside index.html, one build). No title, no panels, no sound, no input,
 * no save read or written, no account and nothing sent (window-guard.ts, imported first). It runs only while it is seen: off the screen, or in a hidden tab, the loop stands.
 */
import './window-guard';
import type { Bundle } from '@game/kernel';
import { app } from './app';
import { loadThenStart } from './boot-load';
import raw from './generated/bundle.json';
import { Controls } from './input';
import { kitAtlasOf } from './kit-atlas';
import { startPerf } from './perf';
import { Session } from './session';
import { paintedQuery } from './trial';
import type { UI } from './ui/ui';
import { pathAt, pathFor } from './window-path';

performance.mark('boot:main');
const query = location.search;
const q = new URLSearchParams(query);
app.bundle = raw as unknown as Bundle;
app.controls = new Controls();
// no key moves anything here, and none is kept from the page the window stands in
app.controls.setPaused(true);
app.window = { at: (ms, tiles, high) => pathAt(pathFor(window.innerWidth, tiles, high), ms) };

/** The hour (minutes of the day) a visit begins at: the game's own day runs on from it. */
const FIRST_MINUTE = Number(q.get('minute') ?? 12 * 60);
/** Where the body the session needs stands, unseen: beside the town and out of the view, so no animal in the view minds it. */
const BESIDE: [number, number] = [9, 4];

/** The page UI the world talks to: there is none here, so every call is a quiet nothing. */
const root = document.getElementById('ui')!;
let game: import('phaser').Game | undefined;
app.ui = new Proxy({} as UI, {
  get: (_t, name) => {
    if (name === 'root') return root;
    if (name === 'blocking') return false;
    if (name === 'worldReady') return begin;
    // the graphics came back empty (context-back.ts): there are no words being typed to wait for
    if (name === 'whenWritten') return (go: () => void) => go();
    if (name === 'coverView') return () => () => undefined;
    return () => undefined;
  },
});

/**
 * The world is built: the day begins. The town's own life (its clock, light, shadows and animals) runs only inside a session, so this one gets a silent one of its own that nobody
 * plays and nothing keeps: a new game in memory, its body unseen beside the town.
 */
function begin(): void {
  const s = Session.fresh(app.bundle, 7);
  s.act({ t: 'start', race: Object.keys(app.bundle.races)[0]!, name: '', look: 0 });
  s.pos = [...BESIDE];
  s.state.player.at = [...BESIDE];
  // a new game's day begins at noon
  s.tick = Math.round((((FIRST_MINUTE - 720 + 1440) % 1440) / 1440) * app.bundle.params.day_length_ms);
  app.session = s;
  app.world!.bind(s);
  performance.mark('window:bound');
  const shown = (): void => {
    const p = app.painted;
    if (!p?.viewLit()) {
      requestAnimationFrame(shown);
      return;
    }
    // the picture comes up once the first lit frame is on the canvas
    requestAnimationFrame(() => requestAnimationFrame(() => {
      performance.mark('window:lit');
      document.documentElement.classList.add('lit');
    }));
  };
  shown();
}

/** The game's code and pictures, then its start: tried again on a network that drops, as the game's own entry does (boot-load.ts). */
const open = (): Promise<void> =>
  loadThenStart(
    async () => {
      const perf = startPerf(query, null);
      if (q.has('cap')) perf.settings = { ...perf.settings, frameCap: Number(q.get('cap')) } as typeof perf.settings;
      const atlas = kitAtlasOf(query);
      const { mountPainted } = await import('./painted');
      const mount = await mountPainted(raw as unknown as Bundle, `${paintedQuery(query)}&view=window`);
      app.painted = mount;
      app.bundle = mount.bundle;
      performance.mark('boot:read');
      app.kitAtlas = await atlas;
      const { startGame } = await import('./game');
      return () => {
        startGame(perf, query);
        game = app.game as import('phaser').Game;
        // the engine starts its loop later, once its own textures are in: only from its first step on can the loop be put to sleep
        game.events.once('step', () => {
          stepped = true;
          rest();
        });
      };
    },
    // the frame stays clear, and what the page shows under it stays
    () => document.documentElement.classList.add('failed'),
  );

/** The loop runs only while the page is seen; the scroll is watched by the browser, not by a listener. */
let seen = false;
let opened = false;
let stepped = false;
function rest(): void {
  const stop = !seen || document.hidden;
  // nothing is fetched before the window is first seen
  if (!stop && !opened) {
    opened = true;
    void open();
  }
  if (!game || !stepped || stop !== game.loop.running) return;
  if (stop) game.loop.sleep();
  else game.loop.wake();
  performance.mark(stop ? 'window:sleep' : 'window:wake');
}
// a reader who asked for less motion gets the page's still: nothing of the game is fetched past this file
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  new IntersectionObserver((es) => {
    seen = es[es.length - 1]!.isIntersecting;
    rest();
  }).observe(document.getElementById('game')!);
  document.addEventListener('visibilitychange', rest);
}
if (q.has('debug')) (window as unknown as { __game: typeof app }).__game = app;
