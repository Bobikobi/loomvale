/**
 * Everything drawn as page elements over the canvas: the HUD, toasts, the
 * action prompt, dialogue and menus. Layers stack; the
 * top one gets the buttons, and while any is open the game clock stops.
 */
import { offerSignup } from './signup';
import {
  OWN_FIRE,
  type Action,
  type DayLog,
  type GameEvent,
  characterLevel,
  doneLines,
  findSlot,
  holds,
  isNight,
  isSafe,
  minuteOfDay,
  pickRemark,
  rewardItem,
  hpCap,
  skillPoints,
  talkLines,
  questShut,
} from '@game/kernel';
import { app } from '../app';
import { TURN_LOG_KEY, type Button } from '../input';
import { watchLine } from '../line-watch';
import type { RemoteSession } from '../remote';
import { fireWarning, nextLogClock, woodToFeed } from '../fires';
import type { FireAction } from '../fire-laying';
import { toolsLying } from '../mist';
import { shownOf, type GameSession } from '../session-surface';
import {
  activeQuests,
  visibleSteps,
  clock,
  digRiddleOpen,
  forgetLocks,
  gold,
  hudUnlocks,
  itemName,
  nightCountdown,
  questSteps,
  readyToHandIn,
} from '../text';
import { type Toast, type Tone, ToastBand, eventToasts, readTime, urgent } from '../toasts';
import { localMapState, stallNote } from '../places';
import type { BuildingCard } from '../building-names';
import { seaView } from '../sea';
import { say, type Option } from './dialog';
import { STONE_RESTORE, STONE_SPEAKER } from '../stone';
import { Bar, type SharedParts, barGlyph } from './bar';
import { carveName } from './carve';
import { standAside } from './clear-figure';
import { button, h, sprite } from './dom';
import { miniMapSvg } from './map';
import { BANNER_MS, banner, feedback } from './feedback';
import { openLevelUp } from './levelup';
import { FULL_BAG, HEAVY_LINE, NO_ROOM, filledUp, flashFull, loadChip, loadTitle, loadView, paintLoad, turnedHeavy } from './load';
import {
  openBag,
  openCraft,
  openJournal,
  openMap,
  openMenu,
  openShop,
  openSignCard,
  openBuildingCard,
  confirmBuild,
  confirmRestore,
  openDaySummary,
  openOpeningReview,
  openSearch,
} from './panels';
import { NO_GRAPHICS, VALLEY_BROKE, VALLEY_BROKE_UNSAVED, notice } from './notice';
import { showTitle } from './title';
import { mountTouch } from './touch';
import { windowClosed, windowOpened } from './window-motion';
import { type SfxId, sound, UI_CUE_GAIN } from '../audio';
import { DESK_SPOT } from '../work-sounds';

export interface Layer {
  el: HTMLElement;
  menu?: HTMLElement;
  /** what takes the presses beside the window: over the HUD and the world, under the on-screen buttons */
  behind?: HTMLElement;
  windowSound?: boolean;
  /** the sound it opens with in place of the window's own */
  opens?: SfxId;
  /** return true when the layer used the button */
  onButton?: (b: Button) => boolean;
  onClose?: () => void;
  /** a dialogue box: where it covers the toasts (a phone's low band) they wait while it is open */
  holdsToasts?: boolean;
  /** it is read and holds nothing for the bar's places: it takes the whole height and lies over the bar (bar.css) */
  reading?: boolean;
}

/** what the bar's place says once the valley's files did not come after the last try */
export const LOAD_FAILED = 'The valley did not load.';
/** said once, when this browser keeps no save (private mode, or its storage is full) */
export const UNSAVED = 'This browser could not save the game. What you do now may be lost when you close the page.';

const HEALTH_HOLD_MS = 3000;
const TRACKER_HOLD_MS = 6000;
const TRACKER_FADE_MS = 250;
/** how often the task line's time is counted while it is up */
const TRACKER_TICK_MS = 100;

/** The HUD's live elements, built once; renderHud() patches their values. */
interface HudParts {
  meter: HTMLElement;
  bar: HTMLElement;
  num: HTMLElement;
  goldText: Text;
  /** the starter gold chip: shown only while the bound balance is above 0 */
  boundChip: HTMLElement;
  boundText: Text;
  clockChip: HTMLElement;
  clockIcon: HTMLElement;
  clockText: Text;
  /** the countdown to dark (G31), shown only outside a safe place in a world with hazards */
  dark: HTMLElement;
  darkText: Text;
  level: HTMLElement;
  bag: HTMLButtonElement;
  /** the load on the bag button: "14 / 24" and one coloured word (DECISIONS.md, 2026-10-23) */
  load: HTMLElement;
  log: HTMLButtonElement;
  gold: HTMLElement;
  /** what the bar takes from the top HUD on a wide screen (bar.ts) */
  shared: SharedParts;
}

export class UI {
  readonly root: HTMLElement;
  private hud: HTMLElement;
  readonly bar: Bar;
  private slowWalkCue: HTMLElement;
  private tracker: HTMLElement;
  private toasts: HTMLElement;
  private levelUpNotice: HTMLButtonElement;
  private levelUpText: Text;
  private levelUpProfession: string | undefined;
  /** the toasts up and in line (two at most up); its one timer brings it to its next change */
  private band = new ToastBand<HTMLElement>();
  private bandTimer = 0;
  /** each profession's experience as the last batch of events left it (the toasts' second line reads the difference) */
  private xpSeen: Record<string, number> = {};
  private promptEl: HTMLElement;
  /** the crossing card aboard (SEA_CROSSING.md): not a layer, so the clock runs under it and a segment's sailing ends */
  private seaEl: HTMLElement;
  private seaKey = '';
  private layers: Layer[] = [];
  /** what waits for the last window to close, one of a kind (`whenClear`) */
  private waiting = new Map<string, () => void>();
  private clearTimer = 0;
  /** what waits for the words the player is writing in a window (`whenWritten`) */
  private afterWords: (() => void) | undefined;
  /** the level's word now on the screen */
  private cheer: { el: HTMLElement; text: string; up: number } | undefined;
  private loadingEl: HTMLElement | undefined;
  /** the valley's files did not load: the bar's place says so */
  private failed = false;
  private titleOpen = false;
  private titleShown = false;
  /** the world is built and can take a session */
  private ready = false;
  /** starts that came before the world was ready */
  private afterReady: (() => void)[] = [];
  private hudTimer = 0;
  private hudParts: HudParts | undefined;
  private meterHitTimer: ReturnType<typeof setTimeout> | undefined;
  private healthSeen: { hp: number; cap: number } | undefined;
  private healthUntil = 0;
  private hudMap: HTMLButtonElement;
  private mapButton: HTMLButtonElement | undefined;
  private hudMapChart: HTMLElement;
  private hudMapNote: HTMLElement;
  private hudMapKey = '';
  private trackerKey = '';
  private trackerTimer = 0;
  private talkCount = new Map<string, number>();
  /** the morning a dawn brought, waiting to be told: the day that ended and the dawn event, kept until the player stands in a safe place (G16) */
  private morning: { day: DayLog & { n: number }; dawn: GameEvent } | undefined;
  private morningOpen = false;
  private stoneOpen = false;
  /** the phone is held upright and its card is up: the game waits under it */
  private turned = false;
  /** the line over a view whose picture was lost (`coverView`) */
  private covered: HTMLElement | undefined;
  /** words that end the page stand over it (`putNotice`): no button reaches anything under them */
  private ended = false;
  /** the burns (fire and lit tick) whose running-low warning was shown, so it opens once per burn */
  private warnedFires = new Set<string>();
  /** the pace at the last look, so turning heavy is said once */
  private loadSeen: { band?: 'light' | 'steady' | 'heavy' } = {};
  /** the bag at the last look, so becoming full is said once (load.ts) */
  private readonly bagSeen: Parameters<typeof filledUp>[0] = {};

  constructor(root: HTMLElement) {
    this.root = root;
    this.hud = h('div', { class: 'hud', hidden: true });
    this.slowWalkCue = h('span', { class: 'chip hud-slow-walk', hidden: true });
    app.controls.onWalkCue((cue) => {
      this.slowWalkCue.hidden = cue === '';
      if (cue) this.slowWalkCue.textContent = cue;
    });
    this.tracker = h('div', { id: 'hud-tracker', class: 'tracker', hidden: true });
    this.toasts = h('div', { class: 'toasts', 'aria-live': 'polite' });
    this.levelUpText = document.createTextNode('');
    this.levelUpNotice = h(
      'button',
      { class: 'chip levelup-notice', type: 'button', hidden: true, 'aria-keyshortcuts': 'P', 'aria-haspopup': 'dialog', onclick: () => this.openLevelUpNotice() },
      this.levelUpText,
      h('span', { class: 'levelup-key', 'aria-hidden': 'true' }, 'P'),
    );
    this.promptEl = h('div', { class: 'prompt', hidden: true });
    app.controls.onHandChange(() => this.nameKey());
    this.seaEl = h('div', { class: 'sea-card ui-window', role: 'group', 'aria-label': 'The crossing', hidden: true });
    this.hudMapChart = h('span', { class: 'hud-map-chart' });
    this.hudMapNote = h('span', { class: 'hud-map-note', hidden: true });
    this.hudMap = h(
      'button',
      { id: 'hud-minimap', class: 'hud-map', type: 'button', title: 'The valley - open the map', hidden: true, onclick: () => this.panel(() => openMap(this)) },
      h('span', { class: 'hud-map-head' }, h('span', null, 'THE VALLEY'), h('span', null, 'Map')),
      this.hudMapChart,
      this.hudMapNote,
    );
    this.loadingEl = h('div', { class: 'loading' }, h('div', { class: 'loading-title' }, 'Loading the valley'), h('div', { class: 'loading-bar' }, h('i')));
    root.append(h('div', { class: 'top' }, this.hud, this.levelUpNotice, this.tracker, this.toasts), this.promptEl, this.seaEl, this.loadingEl);
    mountTouch(root, (on) => this.holdForTurn(on));
    // over the touch controls, whose stick's half lies under the row of places
    this.bar = new Bar(this, (show) => this.openFromBar(show));
    root.append(this.bar.el);
    window.addEventListener('resize', () => {
      if (this.hudParts) this.bar.layout(this.hudParts.shared);
      if (app.session?.started) this.renderHud();
      this.clearTouchControls();
      if (!this.promptEl.hidden) standAside(this.promptEl, app.world?.figureOnPage?.());
    });
    this.tracker.addEventListener('click', () => this.panel(() => openJournal(this, 'tasks')));
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'KeyP' || e.repeat || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target;
      if (target instanceof HTMLElement && (target.matches('input, textarea, select') || target.isContentEditable)) return;
      if (this.openLevelUpNotice()) e.preventDefault();
    });
  }

  /** A layer is open, or the player is aboard: the boat is the world then, and the walk waits for the landing. */
  get blocking(): boolean {
    return this.boxed || Boolean(app.session?.state.player.aboard);
  }

  /** A window or the title is over the world; aboard the boat nothing is, and the valley goes on. */
  get boxed(): boolean {
    return this.layers.length > 0 || this.titleOpen;
  }

  /** Opens a panel. A unit gathered or dug is taken back first; a craft, a build, a fire's laying, a mend or a dressing waits under it, so a panel reads `shownOf`, never the raw state: it must not show what a step can still take back. */
  private panel(open: () => void): void {
    app.world?.dropWork();
    open();
  }

  /** A window button of the bar, which stays in reach while a window that ends over the bar is open: the new window takes its place, as with the keys. Under a dialogue or the title it does nothing. */
  private openFromBar(show: () => void): void {
    const top = this.layers.at(-1);
    if (!app.session?.started || this.titleOpen || (top && !top.menu)) return;
    if (top) this.pop(top);
    this.panel(show);
  }

  // ------------------------------------------------------------ layers

  push(layer: Layer): void {
    const menu = this.layers.at(-1)?.menu;
    if (menu) menu.hidden = true;
    this.layers.push(layer);
    if (layer.reading) layer.el.classList.add('reading');
    this.coverBar();
    this.holdCheer();
    if (layer.behind) {
      // over a window that is already up it stands right behind the box: that window covers the on-screen buttons anyway
      const controls = this.layers.length > 1 ? null : this.root.querySelector('.touch');
      if (controls) controls.before(layer.behind);
      else this.root.append(layer.behind);
    }
    this.root.append(layer.el);
    windowOpened(layer);
    if (layer.opens) sound.sfx(layer.opens);
    else if (layer.windowSound) sound.sfx('ui', { gain: UI_CUE_GAIN });
    this.closeMinimap();
    app.session?.pause();
    this.bar.windowOpened();
    this.setPrompt('');
    // the hold starts as the box opens: a toast already up keeps the rest of its time for after it
    if (layer.holdsToasts) this.runBand();
  }

  pop(layer: Layer, playClose = true): void {
    const i = this.layers.indexOf(layer);
    if (i < 0) return;
    this.layers.splice(i, 1);
    this.coverBar();
    // a window closed under another goes at once: its leftover would fade out over the one that stays
    if (!windowClosed(layer, playClose && i === this.layers.length)) layer.el.remove();
    layer.behind?.remove();
    if (playClose && layer.windowSound) sound.sfx('back', { gain: UI_CUE_GAIN });
    const menu = this.layers.at(-1)?.menu;
    if (menu) menu.hidden = false;
    app.session?.resume();
    layer.onClose?.();
    if (this.afterWords) this.whenWritten(this.afterWords);
    this.renderHud();
    // toasts held by a box go up once it closes, unless the next box of the same beat opens at once
    this.runBandSoon();
    // the same for what waits on a clear screen: the next box of the beat may open at once
    if (this.waiting.size > 0) {
      window.clearTimeout(this.clearTimer);
      this.clearTimer = window.setTimeout(() => this.runWaiting(), 0);
    }
  }

  /** The bar takes no press and no focus through a window that lies over it. */
  private coverBar(): void {
    this.bar.el.inert = this.layers.some((layer) => layer.reading);
  }

  /** Runs `show` now, or once no window is open: one of each `kind` waits, the last told. */
  whenClear(kind: string, show: () => void): void {
    if (this.layers.length === 0) return show();
    this.waiting.set(kind, show);
  }

  /** Runs `go` now, or once the window with words the player typed is closed: what takes the page away would take them too. */
  whenWritten(go: () => void): void {
    const typed = this.layers.some((layer) => [...layer.el.querySelectorAll<HTMLInputElement>('input, textarea')].some((el) => !['range', 'checkbox', 'radio'].includes(el.type) && el.value !== el.defaultValue));
    this.afterWords = typed ? go : undefined;
    if (!typed) go();
  }

  private runWaiting(): void {
    if (this.layers.length > 0) return;
    const shows = [...this.waiting.values()];
    this.waiting.clear();
    for (const show of shows) show();
  }

  /** A level's word across the screen: never over an open window, whose text it would cover. */
  private levelBanner(text: string): void {
    this.whenClear('level', () => {
      // two levels in one beat: the last one's word, not one over the other
      this.cheer?.el.remove();
      this.cheer = { el: banner(this.root, text, 'level'), text, up: Date.now() };
    });
  }

  /** A window opens on a level's word still standing: the word steps aside, and stands again when the window closes unless it had its time. */
  private holdCheer(): void {
    const up = this.cheer;
    this.cheer = undefined;
    if (!up?.el.isConnected) return;
    up.el.remove();
    // more than half its time up, it has been read: it does not come back
    if (Date.now() - up.up < BANNER_MS.level / 2) this.levelBanner(up.text);
  }

  /** The card that asks for the phone's side went up or came down: it says the valley waits, so the clock does. */
  private holdForTurn(on: boolean): void {
    if (this.turned === on) return;
    this.turned = on;
    if (on) app.session?.pause();
    else app.session?.resume();
  }

  /**
   * The picture was lost on a page too young to load again at once (context-back.ts): the loading line covers the black view, and
   * the clock and the buttons wait under it. It lies beside the page's own windows and those are inert, so a window that opens late, or
   * a button or a box in focus, takes no tap, key or word. Gives back how to take it off.
   */
  coverView(): () => void {
    this.covered = h('div', { class: 'loading over', role: 'status' }, h('div', { class: 'loading-title' }, 'Loading the valley'));
    document.body.append(this.covered);
    this.root.inert = true;
    app.session?.pause();
    return () => {
      this.covered?.remove();
      this.covered = undefined;
      this.root.inert = false;
      app.session?.resume();
    };
  }

  closeAll(): void {
    for (const layer of [...this.layers].reverse()) this.pop(layer);
  }

  /** Buttons from keyboard and touch arrive here first. */
  handle(pressed: Button): boolean {
    if (this.covered || this.ended) return true;
    const top = this.layers[this.layers.length - 1];
    // in a window Esc is B
    const b = top && pressed === 'esc' ? 'b' : pressed;
    if (top) {
      if (top.onButton?.(b)) return true;
      if (b === 'b') this.pop(top);
      const place = placeOf(b);
      if (place !== undefined) this.bar.fill(place, top.el);
      if (top.menu && (b === 'bag' || b === 'journal' || b === 'menu')) {
        this.pop(top);
        if (b === 'bag') this.panel(() => openBag(this));
        if (b === 'journal') this.panel(() => openJournal(this));
        if (b === 'menu') this.panel(() => openMenu(this));
      }
      return true;
    }
    if (this.titleOpen) return true;
    const s = app.session;
    if (!s?.started) return true;
    const place = placeOf(b);
    if (place !== undefined) {
      this.bar.press(place);
      return true;
    }
    // aboard, A sails on: the card's buttons answer the event
    if (s.state.player.aboard) {
      if (b === 'a') void this.sail();
      return true;
    }
    if ((b === 'b' || b === 'esc') && app.world?.cancelLayingFire?.()) return true;
    // pressed a moment before the hands are free: the world keeps it and plays it then
    if ((b === 'a' || b === 'jump' || b === 'b') && app.world?.keepPress?.(b)) return true;
    if (b === 'a') app.world?.interact();
    else if (b === 'jump') app.world?.jump?.();
    else if (b === 'turnLog') app.world?.turnLog?.();
    // B held charges a throw (DECISIONS 2026-11-22): released, the stone leaves at the power reached; with none in hand it says so
    else if (b === 'b') app.world?.throwPress?.();
    else if (b === 'bag') this.panel(() => openBag(this));
    else if (b === 'journal') this.panel(() => openJournal(this));
    else if (b === 'menu') this.panel(() => openMenu(this));
    else if (b === 'esc') this.escape();
    return true;
  }

  /** Esc with no window open, one thing a press: it takes back a throw under way, else closes an open pocket chart, else opens the menu. */
  private escape(): void {
    if (app.world?.throwCancel?.()) return;
    if (!this.hudMap.hidden) this.closeMinimap();
    else this.panel(() => openMenu(this));
  }

  /** A button's key or touch rose: only the throw's charge reads it (B released throws at the power reached). */
  handleUp(b: Button): void {
    if (b === 'b') app.world?.throwRelease?.();
  }

  // ------------------------------------------------------------ boot

  loading(v: number): void {
    const bar = this.loadingEl?.querySelector('i');
    if (bar) (bar as HTMLElement).style.width = `${Math.round(v * 100)}%`;
  }

  /**
   * The title goes up. The pixel door opens it at once, before the engine is even fetched (main.ts), since it draws from the
   * bundle alone; the 3D door opens it when its world is ready (`worldReady`). The loading bar waits behind it as a strip.
   */
  openTitle(kitFeet = false): void {
    if (this.titleShown) return;
    this.titleShown = true;
    this.titleOpen = true;
    document.body.classList.add('at-title');
    this.loadingEl?.classList.add('behind');
    void showTitle(this, kitFeet).then(() => {
      this.titleOpen = false;
      document.body.classList.remove('at-title');
    });
  }

  /** The world is built: the bar goes, the title opens if it is not open yet, and a start that waited goes in. */
  worldReady(): void {
    this.loadingEl?.remove();
    this.loadingEl = undefined;
    this.ready = true;
    this.openTitle();
    for (const go of this.afterReady.splice(0)) go();
  }

  /** The valley's files did not come after the last try (boot-load.ts): the bar says so, with a way to try again. A whole new page, since a browser may keep a failed script. */
  loadFailed(): void {
    const el = this.loadingEl;
    if (!el) return;
    this.failed = true;
    el.classList.add('failed');
    el.replaceChildren(h('div', { class: 'loading-title', role: 'alert' }, LOAD_FAILED), h('div', { class: 'actions' }, button('Try again', () => location.reload())));
  }

  /** The browser gives no WebGL (notice.ts): the title's frame says so, and neither New game nor Continue is offered. */
  noGraphics(): void {
    this.loadingEl?.remove();
    this.loadingEl = undefined;
    this.titleShown = true;
    this.titleOpen = true;
    this.root.querySelector('.title-screen')?.remove();
    document.body.classList.add('at-title');
    this.putNotice(NO_GRAPHICS, 'Try again');
  }

  /** The valley's frame threw and the engine stopped (step-guard.ts). The save is written as on any leaving of the page. */
  valleyBroke(): void {
    this.putNotice(app.session?.unsaved ? VALLEY_BROKE_UNSAVED : VALLEY_BROKE, 'Reload');
  }

  private putNotice(words: string, label: string): void {
    this.ended = true;
    app.session?.pause();
    // whatever was open stays under the words and takes no click, key or focus
    for (const under of this.root.children) (under as HTMLElement).inert = true;
    const el = notice(words, label, () => location.reload());
    this.root.append(el);
    el.querySelector('button')?.focus();
  }

  /** A session is ready (new or loaded): show it, once the world is built (a start that comes first waits on "preparing the valley"). */
  begin(session: GameSession): void {
    if (!this.ready) {
      const bar = this.loadingEl;
      bar?.classList.remove('behind');
      const label = bar?.querySelector('.loading-title');
      if (label && !this.failed) label.textContent = 'Preparing the valley';
      this.afterReady.push(() => this.begin(session));
      return;
    }
    app.session = session;
    forgetLocks();
    // a window opened while the start waited for the world (the waking box) holds this game's clock from its first frame
    for (let i = 0; i < this.layers.length; i++) session.pause();
    if (this.turned) session.pause();
    if (this.covered) session.pause();
    if ('resumeFromServer' in session) watchLine(session as RemoteSession, window);
    this.levelUpProfession = undefined;
    this.healthSeen = undefined;
    this.healthUntil = 0;
    this.trackerKey = '';
    this.hudMapKey = '';
    this.closeMinimap();
    clearTimeout(this.meterHitTimer);
    if (this.hudParts) delete this.hudParts.meter.dataset.hit;
    app.world?.bind(session);
    this.xpSeen = { ...session.state.player.xp };
    this.waiting.clear();
    this.cheer = undefined;
    session.on('events', (events) => {
      // a fall says it all in its one box: the calls to run from a hunt that has ended come down
      if (events.some((e) => e.e === 'fall')) this.clearToasts();
      // what the kernel gave each profession since the last batch: the second line of a gain toast
      const earned: Record<string, number> = {};
      for (const [id, xp] of Object.entries(session.state.player.xp)) if (xp > (this.xpSeen[id] ?? 0)) earned[id] = xp - (this.xpSeen[id] ?? 0);
      this.xpSeen = { ...session.state.player.xp };
      // the dawn is told after the day summary (G16): the summary first, in a safe place, then the morning toast
      const dawn = events.filter((e) => e.e === 'dawn').pop();
      const ended = session.state.player.day?.prev;
      if (dawn && ended) this.morning = { day: ended, dawn };
      for (const t of eventToasts(app.bundle, session.state, events.filter((e) => e.e !== 'dawn'), earned)) this.queueToast(t);
      feedback(this.root, events, (text) => this.levelBanner(text));
      void this.afterEvents(events);
      // after the story beats begin: on a phone a box they opened holds this batch's toasts until it closes
      this.runBand();
    });
    session.on('change', () => this.renderHud());
    session.on('updated', () => this.toast('The valley was updated.', 'info'));
    this.hud.hidden = false;
    this.bar.begin();
    this.hudParts ??= this.buildHud();
    this.bar.layout(this.hudParts.shared);
    this.renderHud();
    window.clearInterval(this.hudTimer);
    this.hudTimer = window.setInterval(() => this.renderHud(), 500);
    if (session.adapted) this.toast('The valley was updated since your last visit.', 'info');
    session.on('unsaved', () => this.toast(UNSAVED, 'bad'));
    if (session.unsaved) this.toast(UNSAVED, 'bad');
    // the stone opened with no name cut (the page closed before the carve): the stone asks again
    const p = session.state.player;
    if (p.race !== '' && p.name === '' && p.restored.includes(STONE_RESTORE)) {
      window.setTimeout(() => void this.stoneBeat(STONE_RESTORE, false), 800);
    }
  }

  // ------------------------------------------------------------ HUD

  renderHud(): void {
    const s = app.session;
    if (!s?.started) return;
    const b = app.bundle;
    const st = shownOf(s);
    const p = this.hudParts ?? (this.hudParts = this.buildHud());
    const cap = hpCap(b, st);
    const sat = st.player.hp;
    const pct = Math.round((sat / cap) * 100);
    const points = skillPoints(b, st);
    const level = characterLevel(b, st);
    const night = isNight(b, s.tick);
    const unlocked = hudUnlocks(st, points);
    const low = sat * 100 <= cap * b.params.hp_low_pct;
    const now = performance.now();
    if (!this.healthSeen || this.healthSeen.hp !== sat || this.healthSeen.cap !== cap) {
      if (this.healthSeen) this.healthUntil = Math.max(this.healthUntil, now + HEALTH_HOLD_MS);
      this.healthSeen = { hp: sat, cap };
    }
    // a box or a panel on top holds the meter's time: it hides 3 s after the player can see it again
    if (this.blocking && now < this.healthUntil) this.healthUntil = now + HEALTH_HOLD_MS;
    const whole = this.bar.form === 'bar';
    // on the bar the meter always stands; over the world it shows when it has something to say
    setHidden(p.meter, !whole && !low && now >= this.healthUntil);
    setClass(p.meter, sat === 0 ? 'meter empty' : low ? 'meter low' : 'meter');
    if (p.meter.dataset.pct !== String(pct)) {
      p.meter.dataset.pct = String(pct);
      p.bar.style.width = `${pct}%`;
    }
    setText(p.num, `${Math.ceil(sat / 1000)}${whole ? ` / ${Math.ceil(cap / 1000)}` : ''}`);
    setText(p.goldText, gold(st.player.gold));
    setHidden(p.boundChip, !(st.player.boundGold > 0));
    setText(p.boundText, gold(st.player.boundGold));
    setTitle(p.clockChip, night ? 'Night' : 'Day');
    setClass(p.clockIcon, night ? 'moon' : 'sun');
    setText(p.clockText, clock(minuteOfDay(b, s.tick)));
    const dark = nightCountdown(b, st, s.pos, s.tick);
    setHidden(p.dark, !dark);
    if (dark) {
      setClass(p.dark, dark.soon ? 'chip dark soon' : 'chip dark');
      setText(p.darkText, dark.text);
    }
    this.warnFireLow(s);
    this.tellMorning();
    this.renderSea(s);
    setClass(p.level, `${whole ? 'bar-level' : 'chip'}${points > 0 ? ' glow' : ''}`);
    setTitle(p.level, points > 0 ? 'A skill point to spend: open the journal' : 'Character level');
    setText(p.level, whole ? String(level) : `Lv ${level}${points > 0 ? ' +' : ''}`);
    this.renderLevelUpNotice(level, points);
    setHidden(p.bag, !unlocked.bag);
    const load = loadView(b, st);
    paintLoad(p.load, load);
    setTitle(p.bag, loadTitle(load));
    this.bar.render(s, load, p.bag, unlocked.log);
    if (turnedHeavy(this.loadSeen, load.band)) this.toast(HEAVY_LINE, 'info');
    if (filledUp(this.bagSeen, s, load)) {
      flashFull(p.bag);
      sound.sfx('bag');
    }
    setHidden(p.log, !unlocked.log);
    this.renderTracker(s);
    this.renderHudMap(s);
    this.placeToasts(s);
  }

  private closeMinimap(): void {
    this.hudMap.hidden = true;
    this.mapButton?.setAttribute('aria-expanded', 'false');
  }

  /** The Map button: over an open window it opens the map in its place, as the other window buttons do. */
  private mapFromBar(): void {
    if (this.layers.length > 0) this.openFromBar(() => openMap(this));
    else this.toggleMinimap();
  }

  private toggleMinimap(): void {
    const s = app.session;
    if (!s?.started || this.blocking) return;
    if (!this.hudMap.hidden) return this.closeMinimap();
    if (!localMapState(s)) return this.panel(() => openMap(this));
    this.hudMap.hidden = false;
    this.mapButton?.setAttribute('aria-expanded', 'true');
    this.renderHudMap(s);
    this.clearTouchControls();
  }

  /** On a phone the open chart ends 8 px above the Sneak button when it would reach it: only its height shrinks, never its width. */
  private clearTouchControls(): void {
    if (this.hudMap.hidden) return;
    this.hudMap.style.removeProperty('--map-chart-h');
    const sneak = document.querySelector<HTMLElement>('.touch-on.landscape .tbtn.sneak');
    if (!sneak) return;
    const box = this.hudMap.getBoundingClientRect();
    const hit = sneak.getBoundingClientRect();
    if (box.right <= hit.left || box.left >= hit.right || box.bottom <= hit.top - 8) return;
    const chart = this.hudMapChart.offsetHeight;
    const room = hit.top - 8 - box.top - (box.height - chart);
    this.hudMap.style.setProperty('--map-chart-h', `${Math.max(24, Math.floor(room))}px`);
  }

  /** The open pocket chart updates as the player walks or moves a stall. */
  private renderHudMap(s: GameSession): void {
    if (this.hudMap.hidden) return;
    const local = localMapState(s);
    if (!local || this.blocking) return this.closeMinimap();
    const key = `${s.pos[0]},${s.pos[1]}|${local.seen.size}|${local.seenChunks.size}|${local.stall ?? ''}`;
    if (key === this.hudMapKey) return;
    this.hudMapKey = key;
    this.hudMapChart.innerHTML = miniMapSvg(app.bundle, { seen: local.seen, chunks: local.seenChunks, at: s.pos, stall: local.stall });
    const note = stallNote(local);
    this.hudMapNote.textContent = note;
    if (this.hudMapNote.hidden !== (note === '')) {
      // a line more or less under the chart: it still ends above the Sneak button
      this.hudMapNote.hidden = note === '';
      this.clearTouchControls();
    }
  }

  /**
   * On a phone the toasts sit low, above the action prompt (style.css). Where the camera stops
   * at the foot of the map the player can stand that low too, and there they go up under the tracker.
   */
  private placeToasts(s: GameSession): void {
    const feet = app.world?.screenOf(s.pos[0], s.pos[1] + 1).y;
    // up past 60% of the height, back down above 55%: a step to and fro on one row does not toss them
    const up = this.toasts.classList.contains('up');
    this.toasts.classList.toggle('up', feet !== undefined && feet > window.innerHeight * (up ? 0.55 : 0.6));
  }

  /** The HUD's elements, once; after that renderHud() patches what changed. */
  private buildHud(): HudParts {
    const bar = h('i');
    const num = h('span', { class: 'meter-num' });
    const meter = h(
      'div',
      { class: 'meter', title: 'Health: hazards and bad food take it, food gives it back. Empty means slower work.' },
      h('span', { class: 'meter-label' }, 'Health'),
      h('span', { class: 'meter-bar' }, bar),
      num,
    );
    const goldText = document.createTextNode('');
    const boundText = document.createTextNode('');
    const boundChip = h('span', { class: 'chip gold', title: 'Starter gold: spent first, and only at the shop', hidden: true }, h('i', { class: 'coin' }), boundText, ' starter gold');
    const clockIcon = h('i', { class: 'sun' });
    const clockText = document.createTextNode('');
    const clockChip = h('span', { class: 'chip', title: 'Day' }, clockIcon, clockText);
    const darkText = document.createTextNode('');
    const dark = h('span', { class: 'chip dark', title: 'Dark falls: be in town or by a burning camp', hidden: true }, h('i', { class: 'moon' }), darkText);
    const level = h('span', { class: 'chip', title: 'Character level' });
    const load = loadChip();
    const label = (text: string) => h('span', { class: 'bar-label' }, text);
    const bag = button([barGlyph('bag'), h('span', { class: 'load-label' }, 'Bag'), load], () => this.openFromBar(() => openBag(this)));
    const log = button([barGlyph('journal'), label('Journal')], () => this.openFromBar(() => openJournal(this)));
    const menu = button([barGlyph('menu'), label('Menu')], () => this.openFromBar(() => openMenu(this)));
    const mapButton = button([barGlyph('map'), label('Map')], () => this.mapFromBar());
    // the key each wears on the bar (bar.css)
    for (const [el, key] of [[bag, 'I'], [log, 'J'], [menu, 'M']] as const) el.dataset.key = key;
    mapButton.setAttribute('aria-controls', this.hudMap.id);
    mapButton.setAttribute('aria-expanded', 'false');
    this.mapButton = mapButton;
    const goldButton = h('button', {
      class: 'chip gold hud-quest', type: 'button', title: 'Gold · Show current quest',
      'aria-controls': this.tracker.id, 'aria-expanded': 'false', onclick: () => this.showTracker(),
    }, h('i', { class: 'coin' }), goldText);
    const shared: SharedParts = {
      meter, gold: goldButton, bound: boundChip, clock: clockChip, dark, cue: this.slowWalkCue, level, bag, log, menu, map: mapButton, chart: this.hudMap,
      hudLeft: h('div', { class: 'hud-left' }), hudRow: h('div', { class: 'hud-row' }), hudRight: h('div', { class: 'hud-right' }), mapAnchor: h('div', { class: 'hud-map-anchor' }),
    };
    this.hud.replaceChildren(shared.hudLeft, shared.hudRight);
    return { meter, bar, num, goldText, boundChip, boundText, clockChip, clockIcon, clockText, dark, darkText, level, bag, load, log, gold: goldButton, shared };
  }

  /**
   * A fire a tend step keeps warns before it goes out (G31): one box, once per burn, in
   * its last `fire.warn_min` game minutes, wherever the player stands (the night is theirs to
   * keep, on screen or not) while no box is open, and only while it still needs wood for the
   * night it keeps (`wantsWood`).
   */
  private warnFireLow(s: GameSession): void {
    if (this.blocking || s.paused) return;
    const w = fireWarning(app.bundle, s.state, s.tick, this.warnedFires);
    if (!w) return;
    this.warnedFires.add(w.key);
    void say(this, null, [`The ${w.name} is burning low.`, 'Wood keeps it: feed it before it goes out.']);
  }

  /** The crossing card: rebuilt only when what it says changes, so a button under a finger is never swapped. */
  private renderSea(s: GameSession): void {
    const view = seaView(app.bundle, s.state);
    const key = view ? JSON.stringify([view, s.busy]) : '';
    if (key === this.seaKey) return;
    this.seaKey = key;
    this.seaEl.hidden = !view;
    if (!view) return this.seaEl.replaceChildren();
    const dots = Array.from({ length: view.segments }, (_, i) => h('i', { class: i < view.segment ? 'on' : '' }));
    this.seaEl.replaceChildren(
      h('div', { class: 'sea-head' }, h('b', null, view.title), h('span', { class: 'muted' }, `${view.segment} / ${view.segments}`)),
      h('div', { class: 'sea-track', 'aria-hidden': 'true' }, dots),
      ...(view.event ? [h('p', { class: 'sea-event' }, h('b', null, view.event), ' ', view.sign!.join(' '))] : []),
      ...(view.clue ? [h('p', { class: 'sea-clue' }, view.clue)] : []),
      ...(view.held ? [h('p', { class: 'sea-held muted' }, `Held ${view.held}`)] : []),
      h(
        'div',
        { class: 'sea-acts' },
        view.answers.map((a) => button(a.label, () => void this.answer(a.choice), 'sea-answer')),
        button(s.busy ? 'Sailing...' : 'Sail on', () => void this.sail(), 'sea-sail', s.busy),
      ),
    );
  }

  private renderTracker(s: GameSession): void {
    const b = app.bundle;
    const st = shownOf(s);
    const ids = activeQuests(b, st);
    let title = 'Explore the valley';
    let more = 0;
    let lines: string[] = [];
    const main = ids[0];
    if (main) {
      const q = b.quests[main]!;
      const giver = q.giver ? b.npcs[q.giver]?.name : undefined;
      title = q.title;
      more = ids.length - 1;
      lines =
        readyToHandIn(b, st, main, s.tick) && giver
          ? [`Bring it to ${giver}`]
          : visibleSteps(b, st, main, s.tick)
              .filter((step) => !step.done)
              .slice(0, 2)
              .map((step) => step.short ?? step.text);
    }
    const tools = lyingToolLines(b, st);
    lines = [...lines, ...tools];
    // rebuilt only when its words change, or after a fall while tools still lie where she woke, not on every tick
    const key = JSON.stringify([ids, title, lines, tools.length > 0 ? st.player.falls : 0]);
    if (key === this.trackerKey) return;
    this.trackerKey = key;
    this.tracker.replaceChildren(
      h('div', { class: 'tracker-title' }, title, more > 0 ? h('span', { class: 'more' }, ` +${more}`) : null),
      ...lines.map((text) => h('div', { class: 'tracker-step' }, text)),
    );
    this.showTracker();
  }

  private showTracker(): void {
    const toggle = this.hudParts?.gold;
    window.clearTimeout(this.trackerTimer);
    this.tracker.hidden = false;
    this.tracker.classList.remove('fading');
    toggle?.setAttribute('aria-expanded', 'true');
    const fade = (): void => {
      this.tracker.classList.add('fading');
      this.trackerTimer = window.setTimeout(() => {
        this.tracker.hidden = true;
        toggle?.setAttribute('aria-expanded', 'false');
      }, TRACKER_FADE_MS);
    };
    // only the time in which the player can see the line counts: a box or a panel, the upright phone's card, the valley
    // coming back over a lost picture or a page in the background holds the count, and it goes on after
    let left = TRACKER_HOLD_MS;
    let last = performance.now();
    const count = (): void => {
      // the time that went by, since a busy page fires a tick late; a long stall painted nothing, so it counts for little
      const now = performance.now();
      const went = Math.min(now - last, TRACKER_TICK_MS * 5);
      last = now;
      // `boxed`, not `blocking`: aboard the boat nothing stands over the line
      if (!this.boxed && !this.turned && !this.covered && !document.hidden) left -= went;
      if (left > 0) this.trackerTimer = window.setTimeout(count, TRACKER_TICK_MS);
      else fade();
    };
    this.trackerTimer = window.setTimeout(count, TRACKER_TICK_MS);
  }

  /**
   * The health meter's own reaction to a bite (the threat telegraph's act, NEXT.md 12 c): its frame and fill turn
   * the warning colour for `ms`, and nothing moves, so it stays under reduced motion.
   */
  meterHit(ms: number): void {
    const meter = this.hudParts?.meter;
    if (!meter) return;
    this.healthUntil = Math.max(this.healthUntil, performance.now() + Math.max(HEALTH_HOLD_MS, ms));
    setHidden(meter, false);
    meter.dataset.hit = '';
    clearTimeout(this.meterHitTimer);
    this.meterHitTimer = setTimeout(() => delete meter.dataset.hit, ms);
  }

  private promptLabel = '';
  private logTurnPrompt = false;

  setPrompt(label: string, turnLog = false): void {
    this.promptLabel = label;
    this.logTurnPrompt = turnLog;
    this.promptEl.hidden = label === '';
    this.promptEl.replaceChildren(h('b', null, app.controls.actKey), ' ', label);
    if (turnLog && app.controls.hand === 'touch') {
      const turn = h('button', { class: 'turn-log', type: 'button' }, 'Turn log');
      turn.addEventListener('click', () => this.handle('turnLog'));
      this.promptEl.append(' ', turn);
    } else if (turnLog) {
      this.promptEl.append(' · ', h('b', null, TURN_LOG_KEY), ' Turn log');
    }
    if (label) this.placePrompt();
  }

  /** The player went from the keys to the screen or back: the line that stands names the other key. */
  private nameKey(): void {
    if (this.promptEl.hidden) return;
    const key = this.promptEl.querySelector('b');
    if (key) key.textContent = app.controls.actKey;
    if (this.logTurnPrompt) this.setPrompt(this.promptLabel, true);
    else this.placePrompt();
  }

  private placePrompt(): void {
    // after a frame: the camera of a room just entered writes its view when it first draws
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => standAside(this.promptEl, app.world?.figureOnPage?.()));
  }

  toast(text: string, tone: Tone = 'info', icon?: string): void {
    // a refusal has no event to sound for it; what a step left behind is sounded by its event (feedback.ts)
    if (NO_ROOM.test(text)) sound.sfx('bag');
    this.queueToast({ lines: [text], tone, ...(icon ? { icon } : {}) });
    this.runBand();
  }

  /**
   * The day summary and then the morning toast, once the valley's day has ended (G16): they wait until the player stands in a
   * safe place (G30) with nothing open, so a box or a hunt is never cut by them. Asked on every batch of events and on the HUD's tick.
   */
  private tellMorning(): void {
    const s = app.session;
    const m = this.morning;
    if (!m || !s?.started || this.morningOpen || this.layers.length > 0 || this.titleOpen) return;
    // a night in a bed passes behind the dark first: the summary opens on the lit room
    if (app.world?.room?.sleeping) return;
    // and a torch on its way to the town's hoop is seen to hang
    if (app.world?.hangsTorch) return;
    if (!isSafe(app.bundle, s.state, s.state.player.at)) return;
    this.morning = undefined;
    this.morningOpen = true;
    void openDaySummary(this, m.day).then(() => {
      this.morningOpen = false;
      for (const t of eventToasts(app.bundle, s.state, [m.dawn])) this.queueToast(t);
      this.runBand();
    });
  }

  /** A toast joins the line (toasts.ts): two at most stand at once, a bad one goes ahead, and none is dropped. */
  private queueToast(t: Toast): void {
    if (t.lines.some((l) => FULL_BAG.test(l))) flashFull(this.hudParts?.bag);
    const el = h('div', { class: `toast ${t.tone}` }, t.icon ? sprite(app.bundle, t.icon, 1) : null, h('span', { class: 'toast-text' }, t.lines.join('\n')));
    this.band.add(el, { urgent: urgent(t), read: readTime(t) });
  }

  /** Puts toasts up, fades them and takes them down as the band says, then waits for its next change. */
  private runBand(): void {
    window.clearTimeout(this.bandTimer);
    const now = performance.now();
    const step = this.band.run(now, this.held());
    for (const el of step.remove) el.remove();
    for (const el of step.show) this.toasts.append(el);
    for (const el of step.fade) el.classList.add('out');
    if (step.next !== undefined) this.bandTimer = window.setTimeout(() => this.runBand(), step.next - now);
  }

  /** The band at the end of this turn, once every box this turn opens is open. */
  private runBandSoon(): void {
    window.clearTimeout(this.bandTimer);
    this.bandTimer = window.setTimeout(() => this.runBand(), 0);
  }

  /** A dialogue box covers the toasts where they sit low (a phone, style.css): while one is open there, they wait. */
  private held(): boolean {
    return this.layers.some((l) => l.holdsToasts) && getComputedStyle(this.toasts).position === 'fixed';
  }

  private clearToasts(): void {
    this.band.clear();
    this.toasts.replaceChildren();
  }

  aboutDemo(): void {
    void say(this, null, [
      'This is a demo of a game the community builds together.',
      'Your progress is saved in this browser only. It will not move to an account when accounts arrive - players of the demo get a title and a cosmetic item instead.',
    ]);
  }

  // ------------------------------------------------------------ the story

  /** Show the latest level in the HUD while the world and any story beats carry on. */
  private afterEvents(events: readonly GameEvent[]): Promise<void> {
    const level = events.findLast((e) => e.e === 'level');
    const s = app.session;
    if (level && s) {
      const b = app.bundle;
      this.levelUpProfession = level.profession;
      this.renderLevelUpNotice(characterLevel(b, s.state), skillPoints(b, s.state));
    }
    return this.storyBeats(events);
  }

  private renderLevelUpNotice(level: number, points: number): void {
    if (points <= 0) this.levelUpProfession = undefined;
    setHidden(this.levelUpNotice, this.levelUpProfession === undefined);
    if (this.levelUpNotice.hidden) return;
    setText(this.levelUpText, points === 1 ? `Level ${level}. 1 skill point available.` : `Level ${level}. ${points} skill points available.`);
  }

  private openLevelUpNotice(): boolean {
    const s = app.session;
    const profession = this.levelUpProfession;
    if (profession === undefined || !s?.started || s.paused || this.blocking || this.root.querySelector('.orientation-card-layer')) return false;
    this.levelUpProfession = undefined;
    this.levelUpNotice.hidden = true;
    this.panel(() => void openLevelUp(this, profession));
    return true;
  }

  /** The content's words when a place is mended or a quest handed in (GRUNT S-2): the narrator, then the giver. */
  private async storyBeats(events: readonly GameEvent[]): Promise<void> {
    const s = app.session;
    const b = app.bundle;
    if (!s) return;
    for (const e of events) {
      if (e.e === 'restore') {
        const done = b.restores[e.restore]?.done;
        if (done) await say(this, null, named(done));
        if (e.restore === STONE_RESTORE) await this.stoneBeat(e.restore);
      }
      if (e.e === 'quest' && e.state === 'done') {
        const q = b.quests[e.quest];
        const giver = q?.giver ? b.npcs[q.giver] : undefined;
        // a quest a predator bit the player on has the giver's other line, when the content wrote one
        const done = doneLines(b, s.state, e.quest);
        if (done) await say(this, giver?.name ?? null, named(done));
      }
      // a fall is one plain box (G33): what happened and what it cost, never where it was
      if (e.e === 'fall') await say(this, null, fallLines(b, s.state.player.town, e.lost));
      // the crossing's words: as the boat pulls away, when its event is met or missed, and as it puts in
      const passage = 'passage' in e ? b.passages[e.passage] : undefined;
      if (passage && e.e === 'board') await say(this, null, named(passage.board));
      if (passage && e.e === 'sea' && e.outcome !== 'held') {
        const ev = passage.events.find((x) => x.id === e.event);
        if (ev) await say(this, null, named(e.outcome === 'met' ? ev.met : ev.missed));
      }
      if (passage && e.e === 'land') await say(this, null, named(e.back ? passage.back : passage.land));
      // the threshold of the night ruins is a place, not a mend or a task: the opening's last words
      if (e.e === 'visit' && e.slot === 'core/night-threshold') {
        await say(this, null, [
          'Past the arch the ruins go on, darker and deeper than by day. Far below, a bell rings once.',
          'Not tonight. The way stays open.',
        ]);
        void openOpeningReview(this).then(() => offerSignup(this));
      }
    }
  }

  // ------------------------------------------------------------ actions from the world

  async talk(npcId: string): Promise<void> {
    const s = app.session;
    const b = app.bundle;
    const npc = b.npcs[npcId];
    if (!s || !npc) return;
    const rep = s.state.player.rep[npcId] ?? 0;
    const n = this.talkCount.get(npcId) ?? 0;
    this.talkCount.set(npcId, n + 1);

    // Save this before opening dialogue, so a reload cannot replay the monologue.
    const first = s.meet(npcId);
    const firstLines = first && rep === 0 ? (npc.dialogue.first ?? []) : [];

    const tier = rep >= 60 ? 'family' : rep >= 30 ? 'friend' : rep >= 10 ? 'acquaintance' : 'stranger';
    const tierLines = npc.dialogue[tier] ?? npc.dialogue.stranger;
    // a remark the world has earned is said once, in place of the standing line (GRUNT S-1)
    const remark = first ? undefined : pickRemark(b, s.state, npcId, s.heard, s.tick);
    if (remark) s.hear(remark.key);
    const lines = firstLines.length
      ? firstLines
      : remark
        ? named(remark.say)
        : [tierLines[n % tierLines.length] ?? '...'];

    const options: Option[] = [];
    if (!first) {
      // the topics the world has opened, the ones not yet asked first, four at most
      const open = (npc.topics ?? [])
        .map((topic, index) => ({ topic, index, asked: s.heard.has(`${npcId}?${index}`) }))
        .filter(({ topic }) => !topic.when || holds(b, s.state, topic.when, s.tick));
      open.sort((x, y) => Number(x.asked) - Number(y.asked) || x.index - y.index);
      for (const { topic, index } of open.slice(0, 4)) options.push({ label: topic.ask, value: `topic:${index}` });
    }
    for (const [id, q] of Object.entries(b.quests).sort(([x], [y]) => x.localeCompare(y))) {
      if (q.giver !== npcId) continue;
      const state = s.state.player.quests[id];
      if (state === 'active') {
        options.push({ label: q.title, value: `quest:${id}` });
      } else if (!state && !questShut(q) && (q.requires ?? []).every((r) => s.state.player.quests[r] === 'done')) {
        options.push({ label: q.title, value: `quest:${id}` });
      }
    }
    if (npc.shop) options.push({ label: 'Trade', value: 'trade' });
    options.push({ label: 'Goodbye', value: 'bye' });

    const choice = await say(this, npc.name, lines, options);
    if (!choice || choice === 'bye') return;
    if (choice.startsWith('topic:')) {
      const index = Number(choice.slice(6));
      const topic = npc.topics?.[index];
      if (topic) {
        s.hear(`${npcId}?${index}`);
        await say(this, npc.name, named(topic.lines));
      }
      return;
    }
    if (choice === 'trade' && npc.shop) return openShop(this, npcId);
    if (choice.startsWith('quest:')) return this.questTalk(npcId, choice.slice(6));
  }


  private async questTalk(npcId: string, questId: string): Promise<void> {
    const s = app.session!;
    const b = app.bundle;
    const q = b.quests[questId]!;
    const npc = b.npcs[npcId]!;
    const state = s.state.player.quests[questId];
    const rewards = rewardText(questId);
    if (!state) {
      const pick = await say(this, npc.name, [...named(talkLines(b, s.state, questId, 'offer', s.tick) ?? [q.summary]), `Reward: ${rewards}.`], [
        { label: 'I will do it', value: 'yes' },
        { label: 'Not now', value: 'no' },
      ]);
      if (pick !== 'yes') return;
      const r = await s.act({ t: 'accept', quest: questId, at: s.pos });
      if (!r.ok) this.toast(r.error, 'bad');
      return;
    }
    if (readyToHandIn(b, s.state, questId, s.tick)) {
      const r = await s.act({ t: 'turnin', quest: questId, at: s.pos });
      if (!r.ok) this.toast(r.error, 'bad');
      return;
    }
    const left = questSteps(b, s.state, questId, s.tick).filter((st) => !st.done).map((st) => st.text);
    await say(this, npc.name, [...named(talkLines(b, s.state, questId, 'waiting', s.tick) ?? [q.summary]), `Still needed: ${left.join('; ')}.`]);
  }

  /** A click on a node starts the work; the world runs it on, one unit after another, until the player stops (DECISIONS.md, 2026-11-20). */
  async gather(nodeId: string): Promise<void> {
    const s = app.session;
    if (!s) return;
    const why = s.check({ t: 'gather', node: nodeId, at: s.pos });
    if (why) return this.toast(why, 'bad');
    return app.world?.startWork(nodeId);
  }

  /** Pick a thing put down back up, from the tile the player stands on. */
  async pickUp(itemId: string): Promise<void> {
    const s = app.session;
    if (!s) return;
    const r = await s.act({ t: 'pickup', item: itemId, at: s.pos });
    if (!r.ok) this.toast(r.error, 'bad');
  }

  async hunt(action: Action): Promise<void> {
    const s = app.session;
    if (!s) return;
    const r = await s.act(action);
    if (!r.ok) this.toast(r.error, 'bad');
  }

  async dig(spotId: string): Promise<void> {
    const s = app.session;
    if (!s) return;
    const why = s.check({ t: 'dig', spot: spotId, at: s.pos });
    if (why) return this.toast(why, 'bad');
    // the catch (G6) is said once the hands stop
    return app.world?.startWork(spotId, () => this.digCatch(spotId));
  }

  /** Look inside a searchable: the kernel draws or keeps today's contents, and a small window shows them (docs/design/SEARCH.md). */
  async search(spotId: string): Promise<void> {
    const s = app.session;
    if (!s) return;
    const r = await s.act({ t: 'search', spot: spotId, at: s.pos });
    if (!r.ok) return this.toast(r.error, 'bad');
    if (spotId === DESK_SPOT) sound.sfx('drawer');
    openSearch(this, spotId);
  }

  /** Lie down in a home's bed (DECISIONS 2026-12-22): the kernel decides every refusal (the key, the hour, safe ground); on a yes the night passes and the health comes back. True when the night was slept. */
  async sleep(placeId: string): Promise<boolean> {
    const s = app.session;
    if (!s) return false;
    const r = await s.act({ t: 'sleep', place: placeId, at: s.pos });
    if (!r.ok) {
      this.toast(r.error, 'bad');
      return false;
    }
    this.toast('You sleep until morning.', 'info');
    this.renderHud();
    return true;
  }

  /** Board a passage's boat from its jetty (SEA_CROSSING.md): the kernel draws the crossing's event and decides every refusal. */
  async board(passageId: string): Promise<void> {
    const s = app.session;
    if (!s) return;
    app.world?.dropWork();
    const r = await s.act({ t: 'board', passage: passageId, at: s.pos });
    if (!r.ok) this.toast(r.error, 'bad');
    this.renderHud();
  }

  /** One act, one segment. */
  async sail(): Promise<void> {
    const s = app.session;
    if (!s?.state.player.aboard || s.busy) return;
    const r = await s.act({ t: 'sail' });
    if (!r.ok) this.toast(r.error, 'bad');
    this.renderHud();
  }

  /** Answer the event aboard: a riddle names its choice. */
  async answer(choice?: number): Promise<void> {
    const s = app.session;
    if (!s?.state.player.aboard) return;
    const r = await s.act(choice === undefined ? { t: 'answer' } : { t: 'answer', choice });
    if (!r.ok) this.toast(r.error, 'bad');
    this.renderHud();
  }

  /** The catch (G6): while a riddle waits on a dig somewhere else, a dig here says so once the hands stop. */
  private digCatch(spotId: string, busy?: GameEvent): void {
    const s = app.session;
    if (!s || !digRiddleOpen(app.bundle, s.state, app.bundle.instances[spotId]!.source)) return;
    window.setTimeout(() => this.toast('Not here. Read the stones again.', 'info'), busy?.e === 'busy' ? busy.ms : 0);
  }

  craft(station: string): void {
    openCraft(this, station);
  }

  campInfo(campId: string): void {
    const c = app.bundle.camps[campId];
    if (!c) return;
    const extra = c.bag_rows ? ` It gives your bag ${c.bag_rows} more row${c.bag_rows === 1 ? '' : 's'}.` : '';
    void say(this, null, [`Your ${c.title}.${extra}`]);
  }

  build(campId: string): void {
    confirmBuild(this, campId);
  }

  restore(restoreId: string): void {
    if (app.bundle.restores[restoreId]?.work && app.world?.startClearing) return void app.world.startClearing(restoreId);
    confirmRestore(this, restoreId);
  }

  /** Feed a fire one piece of wood: a log first when the bag holds one; a refusal shows like any other. */
  async feed(fireId: string): Promise<void> {
    const s = app.session;
    if (!s) return;
    const item = woodToFeed(app.bundle, s.state);
    if (!item) return this.toast('You have no wood.', 'bad');
    const r = await s.act({ t: 'feed', fire: fireId, item, at: s.pos });
    if (r.ok) return;
    // a fire too full for a whole log refuses it: say when one fits, as the journal does.
    // The player's own fire tells no clock (NEXT 21b): its log is shorter on deeper ground.
    const at = fireId === OWN_FIRE ? undefined : nextLogClock(app.bundle, s.state, fireId, s.tick);
    this.toast(at === undefined ? r.error : `${r.error} A log fits at ${at}.`, 'bad');
  }

  async fireAction(action: FireAction): Promise<boolean> {
    const s = app.session;
    if (!s) return false;
    const r = await s.act(action);
    if (!r.ok) this.toast(r.error, 'bad');
    return r.ok;
  }

  /**
   * The bridge's stone after the mend (NEXT 16 e): the camera comes down to it while the stone speaks of the purse,
   * then the name is cut, last. Every start comes here with no name: the player is asked, and may leave it to the
   * stone's default (a saved game that already holds a name keeps it). The camera is always let go.
   */
  private async stoneBeat(restoreId: string, pay = true): Promise<void> {
    const s = app.session;
    const def = app.bundle.restores[restoreId];
    const slot = def?.place.slot;
    if (!s || !slot || !def.stone || this.stoneOpen) return;
    this.stoneOpen = true;
    const glide = app.world?.stoneStop?.(slot);
    try {
      if (pay) await say(this, STONE_SPEAKER, def.stone.purse);
      await glide;
      if (s.state.player.name === '') {
        const r = await s.act({ t: 'carve', name: await carveName(this, def.stone.default_name) });
        if (!r.ok) return this.toast(r.error, 'bad');
      }
      await say(this, null, [`You cut ${s.state.player.name} into the last line.`]);
    } finally {
      this.stoneOpen = false;
      app.world?.stoneRelease?.();
    }
  }

  async sign(slotId: string): Promise<void> {
    const info = app.world?.signText(slotId);
    if (!info) return;
    if (info.creator) return openSignCard(this, info);
    await say(this, info.title, info.lines);
  }

  /** A building's card (building-names.ts): its name, its words, one quiet bottom line. */
  building(card: BuildingCard): void {
    openBuildingCard(this, card);
  }

  note(text: string, title?: string): void {
    void say(this, title ?? null, [text]);
  }
}

/** A content line with the player's name where it says "{name}". */
function named(lines: readonly string[]): string[] {
  const name = app.session?.state.player.name ?? '';
  return lines.map((line) => line.replaceAll('{name}', name));
}

function rewardText(questId: string): string {
  const b = app.bundle;
  const r = b.quests[questId]!.reward;
  const pocket = app.session?.state.player.pocket ?? '';
  const parts: string[] = [];
  if (r.gold_mg) parts.push(`${gold(r.gold_mg)} gold`);
  // what this wake gets: a reward its pocket's ground already laid is swapped for one it lacks
  for (const it of r.items ?? []) parts.push(`${it.qty} ${itemName(b, rewardItem(b, pocket, it))}`);
  for (const rc of r.recipes ?? []) parts.push(`the ${b.recipes[rc]?.title ?? rc} recipe`);
  for (const o of r.opens ?? []) parts.push(`a way through the ${b.restores[o]?.title ?? o}`);
  if (r.rep) parts.push('their trust');
  return parts.join(', ') || 'their thanks';
}

/**
 * The box after a fall (G33; the words are TONE.md section 4, the owner's of 19.10): "You died.", where the player woke, and what the
 * outing left. What it gathered lies where the body fell as a pack (G81), so the box says that and not what is in it, and never where it is.
 */
export function fallLines(b: typeof app.bundle, town: string, lost: readonly { item: string; qty: number }[]): string[] {
  const label = findSlot(b.map, town)?.label;
  return [
    'You died.',
    `You wake ${label ? `in the ${label.toLowerCase()}` : 'where you started'}.`,
    lost.length > 0 ? 'Your pack lies where you died.' : 'You had gathered nothing out there, so nothing is lost.',
  ];
}

/** The tracker's counts for the start's own tools while they lie on the ground, one line a tool, gone when picked up: a player who fell and woke in town still reads them. */
export function lyingToolLines(b: typeof app.bundle, st: Parameters<typeof toolsLying>[1]): string[] {
  return toolsLying(b, st).map((t) => `${b.items[t.item]?.name ?? t.item} 0/1`);
}

function setText(node: Text | HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

function setHidden(el: HTMLElement, hidden: boolean): void {
  if (el.hidden !== hidden) el.hidden = hidden;
}

/** The quick place a key names, 0 to 7. */
function placeOf(b: Button): number | undefined {
  return b.startsWith('place') ? Number(b.slice(5)) - 1 : undefined;
}

function setClass(el: HTMLElement, cls: string): void {
  if (el.className !== cls) el.className = cls;
}

function setTitle(el: HTMLElement, title: string): void {
  if (el.title !== title) el.title = title;
}
