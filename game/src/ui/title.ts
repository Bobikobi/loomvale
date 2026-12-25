/** The title screen and the choice of character. */
import { app, joinRemote } from '../app';
import { sound, UI_CUE_GAIN } from '../audio';
import { GAME_TITLE, RICH } from '../config';
import { WireGap, WireRefusal, type RemoteSession } from '../remote';
import { Session, debugSeed } from '../session';
import type { GameSession } from '../session-surface';
import { attributeName, attributeText } from '../text';
import { say } from './dialog';
import { gameServer, offerSignup } from './signup';
import { landscapeOnFirstStart, releaseLandscape, requestLandscape } from './orient';
import { bodyVars } from '../body-rows';
import { uiOriginals } from '../cast-scale-ui';
import { raceFigure, raceRestLoop } from '../figure-base';
import { button, h, playSprite, sprite } from './dom';
import type { UI } from './ui';
import './race-body.css';

/** The second look (the Female tab) on the race cards. Off while the valley is built; the code stays so it can come back. */
const FEMALE_LOOK_SHOWN = false;

/** What the title knows about the game that exists: in this browser, and on the server when signed in. */
export interface TitleState {
  /** a build with a server URL (VITE_GAME_SERVER), so an account is possible */
  server: boolean;
  /** the demo has a save in this browser */
  hasSave: boolean;
  /** the browser is signed in on the server */
  signedIn: boolean;
  /** the account's game on the server has started */
  started: boolean;
}

/**
 * Which buttons the title shows and what it says under them, from what it knows (NEXT 18 e). A started
 * account cannot start again - the server refuses a second start - so New game hides for it.
 */
export function titleActions(state: TitleState): { canContinue: boolean; newGame: boolean; signIn: boolean; note: string } {
  const canContinue = state.hasSave || (state.signedIn && state.started);
  const newGame = !(state.signedIn && state.started);
  const signIn = state.server && !state.signedIn;
  const note = !state.server
    ? 'Demo: your progress is saved in this browser only, and will not move to an account later.'
    : state.signedIn
      ? 'Your game lives on the server and comes with you.'
      : 'Sign in to keep your valley. Until then your progress is saved in this browser.';
  return { canContinue, newGame, signIn, note };
}

/** The screens of the title. */
export type TitleScreen = 'home' | 'confirm' | 'choose';

/**
 * Whether the probe's late answer may redraw the title: only while the home screen it was asked from still
 * shows. On the choice of character it would throw the player back to the buttons mid-choice; the answer is
 * kept all the same, and the start uses it.
 */
export function probeRedraws(screen: TitleScreen, connected: boolean): boolean {
  return connected && screen === 'home';
}

export function showTitle(ui: UI, kitFeet = false): Promise<void> {
  return new Promise((resolve) => {
    // a save from before the new opening is dropped once, and said so once (CR-62)
    let dropped = Session.dropOld();
    const server = gameServer();
    const el = h('div', { class: 'title-screen' });
    sound.installUnlock();
    // Capture the press before the button replaces the screen. The audio graph gates playback until a gesture unlocks it.
    el.addEventListener('click', (event) => {
      if (event.target instanceof Element && event.target.closest('button:not(:disabled)')) sound.sfx('ui', { gain: UI_CUE_GAIN });
    }, true);
    ui.root.append(el);
    const done = () => {
      el.remove();
      resolve();
    };

    // who will wake: the world brings her sheets in while the title is read, so the waking does not wait for them
    const askFigure = (who: { race: string; look?: number } | undefined) => {
      if (!kitFeet || !who?.race) return;
      app.picked = { race: who.race, look: who.look ?? 0 };
      app.world?.askFigure?.(app.picked.race, app.picked.look);
    };

    // the save's note, or the line's: the drop note wears a marker so a line note never lands on it
    const note = (text: string) => {
      const box = el.querySelector('.demo-note:not([data-save-reset])');
      if (box) box.textContent = text;
    };

    // the account's game once the probe knows: set by the probe and by a Continue that joined the server
    let remote: RemoteSession | undefined;
    // the probe's answer while it is on its way, so a start that comes first waits for it
    let probe: Promise<RemoteSession | undefined> | undefined;
    // the screen the title shows: a probe that answers late redraws only the home screen it was asked from
    let screen: TitleScreen = 'home';
    let leavePlay: (() => void) | undefined;
    const askLandscape = landscapeOnFirstStart(
      () => document.body.classList.contains('touch-on'),
      () => {
        // one controller per request: a left play aborts its own, and the next tap starts a fresh one
        const orientation = new AbortController();
        leavePlay = () => {
          orientation.abort();
          releaseLandscape(window.screen);
          leavePlay = undefined;
          askLandscape.rearm();
        };
        window.addEventListener('pagehide', leavePlay, { signal: orientation.signal });
        void requestLandscape(document, window.screen, orientation.signal);
      },
    );
    const enterPlay = (event: MouseEvent) => askLandscape((event as PointerEvent).pointerType);

    const render = (state: TitleState) => {
      screen = 'home';
      const actions = titleActions(state);
      el.replaceChildren(
        h(
          'div',
          { class: 'title-box ui-window' },
          h('h1', { class: 'logo' }, GAME_TITLE),
          h('p', { class: 'tagline' }, 'A valley the players rebuild together'),
          h(
            'div',
            { class: 'title-actions' },
            actions.canContinue ? button('Continue', (event) => void resume(event), 'big') : null,
            actions.newGame ? button('New game', () => (actions.canContinue ? confirmNew() : choose()), actions.canContinue ? '' : 'big') : null,
            actions.signIn ? button('Sign in', () => offerSignup(ui)) : null,
          ),
          dropped ? h('p', { class: 'demo-note', 'data-save-reset': '' }, 'The valley has a new opening, so the game saved in this browser starts over. Thank you for playing the demo early.') : null,
          h('p', { class: 'demo-note' }, actions.note),
          h('a', { class: 'btn small site-link', href: '../' }, 'Site'),
        ),
      );
      dropped = false;
      (el.querySelector('button') as HTMLElement | null)?.focus();
    };

    // the local picture first; where a server is named, a probe replaces it with the account's game
    const home = () => {
      leavePlay?.();
      render({ server: server !== undefined, hasSave: Session.hasSave(), signedIn: false, started: false });
      askFigure(Session.savedFigure());
      if (server !== undefined) {
        // the line is down: the local picture stands, and the buttons ask again
        const asked = joinRemote(app.bundle, server).catch(() => undefined);
        probe = asked;
        void asked.then((joined) => {
          if (!joined) return;
          remote = joined;
          if (screen === 'home' && joined.started) askFigure(joined.state.player);
          if (probeRedraws(screen, el.isConnected)) render({ server: true, hasSave: Session.hasSave(), signedIn: true, started: joined.started });
        });
      }
      // back from Google or the email link: the sign-up form waits (NEXT 18 d), without another tap
      if (window.location.hash === '#signin=signup') offerSignup(ui);
    };

    // one Continue at a time: a second tap while the server answers would begin a second session over the first
    let resuming = false;
    const resume = async (event: MouseEvent) => {
      if (resuming) return;
      resuming = true;
      try {
        await join(event);
      } finally {
        resuming = false;
      }
    };

    /** Continue: the server's game where the build names a server and the browser is signed in, else the demo's save. */
    const join = async (event: MouseEvent) => {
      // the full view is asked inside the tap itself: a browser refuses it once the server's answer has outlasted the tap
      enterPlay(event);
      if (server === undefined) {
        resumeLocal();
        return;
      }
      let joined: RemoteSession | undefined;
      try {
        joined = await joinRemote(app.bundle, server);
      } catch (error) {
        leavePlay?.();
        note(error instanceof WireGap ? 'Waiting for the connection.' : error instanceof WireRefusal ? error.message : 'The game server could not be reached.');
        return;
      }
      // not signed in (401), or an account with no game yet (404): the demo in this browser is the game
      if (!joined) {
        resumeLocal();
        return;
      }
      remote = joined;
      if (!joined.started) {
        choose();
        return;
      }
      done();
      ui.begin(joined);
      // back from Google or the email link: the sign-up form waits (NEXT 18 d)
      if (window.location.hash === '#signin=signup') offerSignup(ui);
    };

    const resumeLocal = () => {
      const session = Session.restore(app.bundle, kitFeet);
      if (!session) {
        leavePlay?.();
        note('That save could not be read. Start a new game.');
        return;
      }
      done();
      ui.begin(session);
      // back from Google or the email link: the sign-up form waits (NEXT 18 d)
      if (window.location.hash === '#signin=signup') offerSignup(ui);
    };

    const confirmNew = () => {
      screen = 'confirm';
      el.replaceChildren(
        h(
          'div',
          { class: 'title-box ui-window' },
          h('p', null, 'A new game replaces the one saved in this browser.'),
          h('div', { class: 'title-actions' }, button('Start a new game', () => choose(), 'danger'), button('Back', () => home())),
        ),
      );
    };

    const choose = () => {
      screen = 'choose';
      const b = app.bundle;
      // the races, in id order; the wake pocket is drawn by the world's seed, never chosen here
      const races = Object.entries(b.races).sort(([x], [y]) => x.localeCompare(y));
      let picked = races[0]?.[0] ?? '';
      let look = 0;
      const error = h('p', { class: 'error' });
      const cards = h('div', { class: 'cards' });
      const lookToggle = h('div', { class: 'tabs look-toggle' });

      // a race with one figure (no second sheet) has no look to pick: the toggle hides. The second look is
      // hidden for every race while the valley is built (owner, 2026-12-07: the figures may be replaced after the
      // valley, no point labouring on a temporary style); turn FEMALE_LOOK_SHOWN on to bring the toggle back
      const drawToggle = () => {
        const one = !FEMALE_LOOK_SHOWN || !b.races[picked]?.sprite_alt;
        lookToggle.hidden = one;
        if (one) look = 0;
        lookToggle.replaceChildren(
          h('span', null, 'Look'),
          button('Male', () => { look = 0; drawCards(); drawToggle(); }, `tab ${look === 0 ? 'on' : ''}`),
          button('Female', () => { look = 1; drawCards(); drawToggle(); }, `tab ${look === 1 ? 'on' : ''}`),
        );
      };

      // as many pips as the highest number any race holds: the skeleton's stamina 4 shows whole (DECISIONS.md, 2026-10-23)
      const pipCount = Math.max(3, ...races.flatMap(([, r]) => Object.values(r.attributes)));
      const drawCards = () => {
        // she stands on these the moment she wakes
        askFigure({ race: picked, look });
        cards.replaceChildren(
          ...races.map(([id, st]) => {
            // the figure the valley spawns for this race and look, by the world's own rule (`raceFigure`): the window shows what she will be
            const fig = raceFigure(b, id, look, kitFeet, window.location.search);
            // and what she does there: the valley's idle on the card, at the sheet's pace (still when motion is off)
            const rest = RICH.motion ? raceRestLoop(b, id, look, kitFeet, window.location.search) : undefined;
            const face = sprite(b, fig.ref, 3, fig.frame);
            const info = uiOriginals.get(fig.ref) ?? b.sprites[fig.ref];
            if (rest) playSprite(b, face, rest, 3);
            return h(
              'button',
              {
                class: `card race ${picked === id ? 'on' : ''}`,
                type: 'button',
                style: info ? bodyVars(fig.ref, info.h, 3 / info.density) : '',
                'data-race': id,
                onclick: () => ((picked = id), drawToggle(), drawCards()),
              },
              face,
              h('b', null, st.name),
              h('p', null, st.about),
              h(
                'div',
                { class: 'mini-attrs' },
                Object.entries(st.attributes).map(([a, v]) =>
                  h('div', { title: attributeText(app.bundle, a) }, h('span', null, attributeName(app.bundle, a)), h('span', { class: 'pips' }, Array.from({ length: pipCount }, (_, i) => h('i', { class: i < v ? 'on' : '' })))),
                ),
              ),
              // the race's one body fact, in words on the card (DECISIONS.md, 2026-10-23)
              ...(st.body ? [h('p', { class: 'race-body', 'data-body': st.body.name }, h('b', null, st.body.name), ` - ${st.body.about}`)] : []),
            );
          }),
        );
      };
      drawToggle();
      drawCards();
      let starting = false;
      // no name here: the player cuts it on the stone at the bridge, the only place a name is chosen
      const start = async (event: MouseEvent) => {
        // one start at a time: a second tap or Enter while the first waits starts nothing more
        if (starting) return;
        starting = true;
        enterPlay(event);
        // a start that comes before the probe's answer waits for it, so a signed-in account never starts in the browser
        if (!remote && probe) {
          error.textContent = 'Waiting for the connection.';
          remote = await probe;
          error.textContent = '';
        }
        // a signed-in account starts on the server, so the account keeps it; the demo starts in this browser
        let session: GameSession;
        if (remote) {
          const answer = await remote.act({ t: 'start', race: picked, name: '', look });
          if (!answer.ok) {
            error.textContent = answer.error;
            starting = false;
            return;
          }
          session = remote;
        } else {
          Session.erase();
          const fresh = Session.fresh(b, debugSeed());
          const answer = fresh.act({ t: 'start', race: picked, name: '', look });
          if (!answer.ok) {
            error.textContent = answer.error;
            starting = false;
            return;
          }
          session = fresh;
        }
        done();
        ui.begin(session);
        // the narrator speaks for the pocket the seed drew
        void intro(ui, b.pockets[session.state.player.pocket]?.intro);
      };
      el.replaceChildren(
        h(
          'div',
          { class: 'title-box wide ui-window' },
          h('h2', null, 'Who wakes up by the river?'),
          lookToggle,
          cards,
          error,
          h('div', { class: 'title-actions' }, button('Wake up', start, 'big'), button('Back', () => home())),
        ),
      );
      (el.querySelector('.title-actions button') as HTMLElement | null)?.focus();
    };

    home();
    // Give the browser a paint opportunity before recording when the title is on screen.
    requestAnimationFrame(() => requestAnimationFrame(() => performance.mark('title')));
  });
}

/** What the narrator says as the character wakes: the wake pocket's own lines, or the game's. */
async function intro(ui: UI, lines: string[] | undefined): Promise<void> {
  const waking = lines ?? [
    'You wake up in the tall grass beside a river. The sun stands high.',
    'Across the water, smoke rises over a town. An old bridge leads there.',
  ];
  // two lines or fewer are one box and one tap (OPENING_REVIEW criterion 7); a longer start keeps paging
  await say(ui, null, waking, [], { page: waking.length <= 2 });
  const touch = matchMedia('(pointer: coarse)').matches;
  ui.toast(touch ? 'Walk with the pad. Press A next to things.' : 'Walk with the arrows or WASD. Press Space next to things.', 'info');
}
