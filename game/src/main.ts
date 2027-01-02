/** Boot: the bundle, the controls, the page UI, then the Phaser game. */
import type { Bundle } from '@game/kernel';
import { app } from './app';
import { loadThenStart } from './boot-load';
import raw from './generated/bundle.json';
import { sound } from './audio';
import { RICH } from './config';
import { COUNTS_DOOR, startPerf } from './perf';
import { applyDisplay } from './settings-apply';
import { settingsStorage } from './settings';
import { calmWalkDrawn } from './figure-base';
import { Controls } from './input';
import { kitAtlasOf } from './kit-atlas';
import { giveWayOnReturn, saveOnLeave } from './page-life';
import { Session } from './session';
import { paintedOff, paintedQuery } from './trial';
import { hasWebGL } from './ui/notice';
import { UI } from './ui/ui';
import { walkPaceOf } from './walkfeel';
import './style.css';

// the boot's steps as marks a measure reads (game/e2e/stream.ts): where a phone's first minute goes
performance.mark('boot:main');
app.bundle = raw as unknown as Bundle;
// TRIAL, never landed: `?inprops` stands two props on bare sand and two on bare paving for the stills
if (new URLSearchParams(location.search).has('inprops')) {
  const at = [['standing_stone', 25, 12], ['log_mossy', 27, 12], ['rock_mossy', 19, 8], ['rubble', 17, 9]] as const;
  for (const [n, x, y] of at) app.bundle.map.props.push({ sprite: `core/base-kit:props/${n}`, w: 1, h: 1, solid: true, x, y });
}
app.controls = new Controls();
app.ui = new UI(document.getElementById('ui')!);
app.sound = sound;
app.controls.onButton((b) => app.ui.handle(b));
app.controls.onButtonUp((b) => app.ui.handleUp(b));

const query = location.search;

/**
 * The painted valley (painted.ts), the game's first place: every page mounts it (trial.ts). It comes from a dynamic import, so the painted code is its own file
 * fetched behind the title, and the mount comes before the engine starts (the scenes read `app.painted` and the bundle it adapts).
 */
async function mountTrial(): Promise<void> {
  // CI's browser tests only: built with the painted ground off (trial.ts `paintedOff`); a deploy never sets it
  if (paintedOff()) return;
  // the private preview (`?preview`): the valley as it starts, a way out of its east lane, and the painted block beyond it; the light at the device's hour
  const preview = new URLSearchParams(query).has('preview');
  const { mountPainted, PREVIEW_QUERY } = await import('./painted');
  const mount = await mountPainted(app.bundle, preview ? `${query}&${PREVIEW_QUERY.slice(1)}` : paintedQuery(query));
  app.painted = mount;
  app.bundle = mount.bundle;
  performance.mark('boot:read');
}
const perf = startPerf(query, settingsStorage());
applyDisplay(document.documentElement, perf.settings);
app.controls.setWalkPace(walkPaceOf(query, perf.settings.walkPace));
app.controls.setCalmDrawn(() => !app.session || calmWalkDrawn(app.bundle, app.session.state, query));
app.controls.setHunted(() => (app.session?.state.player.chase ?? null) !== null);
/** The title and, behind it, the game. */
function start(): void {
  // the title first: it draws from the bundle alone, so it goes up before the engine is fetched; the engine and the world follow
  // behind it (game.ts), and a start pressed before the world is ready waits on a "preparing the valley" bar (ui.ts `begin`)
  app.ui.openTitle(!paintedOff());
  // the kit's atlas sheets start behind the title, beside the engine's download (kit-atlas.ts); the boot cuts them into the sprites' own textures
  const atlas = kitAtlasOf(query);
  requestAnimationFrame(() =>
    requestAnimationFrame(() =>
      setTimeout(
        () =>
          void loadThenStart(
            async () => {
              // once only: when a later file failed and the load is tried again, the land is mounted and the bundle is its own already
              if (!app.painted) await mountTrial();
              app.kitAtlas = await atlas;
              const { startGame } = await import('./game');
              return () => startGame(perf, query);
            },
            () => app.ui.loadFailed(),
          ),
        0,
      ),
    ),
  );
}
// no graphics engine, no game: nothing is offered and nothing of the game is loaded
if (hasWebGL(document)) start();
else app.ui.noGraphics();

saveOnLeave(document, window, () => app.session?.save());
giveWayOnReturn(document, () => (app.session instanceof Session ? app.session : undefined), (go) => app.ui.whenWritten(go), () => location.reload());

// test and support hook: ?debug exposes the running game to the console, with the ?rich= groups it drew
if (new URLSearchParams(location.search).has('debug')) {
  (window as unknown as { __game: typeof app }).__game = Object.assign(app, { rich: RICH, ...COUNTS_DOOR });
}

// the GPU body light's parity check, for the browser test game/e2e/gpu-parity.ts (`?gpuparity`): its own file, fetched only when asked
if (new URLSearchParams(location.search).has('gpuparity'))
  (window as unknown as { __gpuParity: () => Promise<unknown> }).__gpuParity = () => import('./gpu-parity').then((m) => m.runParity());
