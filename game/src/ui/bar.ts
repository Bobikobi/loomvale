/**
 * The bar on the bottom edge (decisions/2027-01-02-the-bar-on-the-bottom-edge.md): the way to the next level on its top edge, level,
 * health, breath, gold and the clock at the left, the eight quick places in the middle, the windows at the right. Health, gold, clock,
 * level and the Bag, Journal, Menu and Map buttons are the HUD's own elements (ui.ts builds and patches them): on a phone or a narrow
 * window they go back to the top HUD and only a row of places stays here. Nothing is written on the page unless a value changed.
 */
import { QUICK_PLACES, skillPoints, type Action, type Bundle, type PublicState } from '@game/kernel';
import { app } from '../app';
import { uiOriginals } from '../cast-scale-ui';
import { shownOf, type GameSession } from '../session-surface';
import { itemName } from '../text';
import { BAR_ITEM } from './bagwin';
import { type BarForm, type BreathView, barForm, fightBreath, nextLevel, placeAct, walkBreath } from './bar-rules';
import { h, sprite } from './dom';
import type { LoadView } from './load';
import { clothSounds, openJournal, openSkills } from './panels';
import type { UI } from './ui';
import './bar.css';

/** What a drag of a place carries. */
const BAR_PLACE = 'application/x-loomvale-bar-place';

const NAME_MS = 2000;
/** how long a place waits for the second press of a thing that is spent or put away: after it the next press is a first one again */
const AGAIN_MS = 3000;
/** the breath's number moves this often at most while it comes back */
const BREATH_NUMBER_MS = 1000;
/** a place's picture, 1:1 (bar.css makes it smaller in whole steps where the bar is lower) */
const PICTURE_PX = 64;

const glyph = (body: string): string =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

const GLYPHS = {
  self: glyph('<circle cx="12" cy="7.5" r="3.5"/><path d="M5 20c0-4 3-6.5 7-6.5s7 2.5 7 6.5"/>'),
  bag: glyph(
    '<defs><clipPath id="bar-bag"><path d="M5 9h14l-1.2 11H6.2z"/></clipPath></defs><g clip-path="url(#bar-bag)"><rect class="bar-fill" x="4" y="9" width="16" height="11" stroke="none"/></g><path d="M5 9h14l-1.2 11H6.2z"/><path d="M9 9V7a3 3 0 0 1 6 0v2"/>',
  ),
  skills: glyph('<path d="M12 21v-9"/><path d="M12 15l-5-3"/><path d="M12 13l5-3"/><circle cx="12" cy="6" r="3"/><circle cx="5.5" cy="11" r="2"/><circle cx="18.5" cy="9" r="2"/>'),
  journal: glyph('<path d="M6 4h11a1 1 0 0 1 1 1v15H7a1 1 0 0 1-1-1z"/><path d="M9 4v16"/><path d="M12 9h3"/>'),
  map: glyph('<path d="M4 6l5-2 6 2 5-2v14l-5 2-6-2-5 2z"/><path d="M9 4v14"/><path d="M15 6v14"/>'),
  menu: glyph('<path d="M5 7h14"/><path d="M5 12h14"/><path d="M5 17h14"/>'),
};

/** A window button's drawing, which only the bar shows (bar.css hides it in the top HUD). */
export function barGlyph(of: keyof typeof GLYPHS): HTMLElement {
  const face = h('span', { class: 'bar-glyph', 'aria-hidden': 'true' });
  face.innerHTML = GLYPHS[of];
  return face;
}

/** The top HUD's parts that stand on the bar in its whole form, and where they go back to. */
export interface SharedParts {
  meter: HTMLElement;
  gold: HTMLElement;
  bound: HTMLElement;
  clock: HTMLElement;
  /** the dark warning and the slow walk's cue: always in the top HUD, after the clock and after the level */
  dark: HTMLElement;
  cue: HTMLElement;
  level: HTMLElement;
  bag: HTMLElement;
  log: HTMLElement;
  menu: HTMLElement;
  map: HTMLElement;
  chart: HTMLElement;
  hudLeft: HTMLElement;
  hudRow: HTMLElement;
  hudRight: HTMLElement;
  mapAnchor: HTMLElement;
}

interface Place {
  el: HTMLButtonElement;
  picture: HTMLElement;
  count: HTMLElement;
  id: string | null;
  have: number;
}

export class Bar {
  readonly el: HTMLElement;
  form: BarForm = 'row';
  private laidOut: BarForm | undefined;
  private readonly name: HTMLElement;
  private readonly places: Place[];
  private chosen: { place: number; id: string | null } | undefined;
  private nameTimer = 0;
  /** the chosen place waits for its second press */
  private armed = false;
  private armTimer = 0;
  private readonly left = h('div', { class: 'bar-left' });
  private readonly bars = h('div', { class: 'bar-bars' });
  private readonly purse = h('div', { class: 'bar-purse' });
  private readonly wins = h('div', { class: 'bar-wins' });
  private readonly xp: HTMLElement;
  private readonly xpFill = h('i');
  private xpSeen = '';
  private readonly breath: HTMLElement;
  private readonly breathFill = h('i');
  private readonly breathNum = h('span', { class: 'meter-num' });
  private breathSeen = { number: '', at: 0, left: 0, cap: 0, moving: false, body: '' };
  private breathRun: Animation | undefined;
  private readonly self: HTMLButtonElement;
  private readonly skills: HTMLButtonElement;
  private readonly dot = h('i', { class: 'bar-dot', hidden: true });
  private bagSeen = '';

  constructor(
    private readonly ui: UI,
    /** opens a window the way the window keys do: over the world, or in place of the window that is open */
    private readonly open: (show: () => void) => void,
  ) {
    this.xp = h('div', { class: 'bar-xp', role: 'img' }, this.xpFill);
    this.breath = h(
      'div',
      { class: 'meter bar-breath', title: 'Breath: a jump and a fight spend it, and it comes back by itself.' },
      h('span', { class: 'meter-label' }, 'Breath'),
      h('span', { class: 'meter-bar' }, this.breathFill),
      this.breathNum,
    );
    this.self = this.windowButton('self', 'Self', () => openJournal(ui, 'skills'));
    this.skills = this.windowButton('skills', 'Skills', () => openSkills(ui));
    this.skills.append(this.dot);
    this.places = Array.from({ length: QUICK_PLACES }, (_, i) => this.buildPlace(i));
    this.name = h('div', { class: 'bar-name', 'aria-live': 'polite' });
    this.el = h(
      'section',
      { class: 'bar', 'aria-label': 'Quick places', hidden: true },
      this.xp,
      this.left,
      h('div', { class: 'bar-places', role: 'group', 'aria-label': 'Places' }, this.places.map((p) => p.el)),
      this.wins,
      this.name,
    );
    // the game's clock stands while the page is hidden, and so does the breath (the event climbs from the document to the window)
    window.addEventListener('visibilitychange', () => { if (app.session?.started) this.renderBreath(app.session); });
  }

  private windowButton(of: 'self' | 'skills', label: string, show: () => void): HTMLButtonElement {
    const el = h('button', { class: 'bar-win', type: 'button', title: label, 'aria-label': label }, barGlyph(of), h('span', { class: 'bar-label' }, label));
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      this.open(show);
    });
    return el;
  }

  private buildPlace(i: number): Place {
    const picture = h('span', { class: 'bar-picture' });
    const count = h('span', { class: 'bar-count' });
    const el = h('button', {
      class: 'bar-place',
      type: 'button',
      'aria-label': `Place ${i + 1}, empty`,
      'aria-keyshortcuts': String(i + 1),
      'aria-pressed': 'false',
      onclick: (e: MouseEvent) => {
        e.stopPropagation();
        this.press(i);
      },
      oncontextmenu: (e: MouseEvent) => {
        e.preventDefault();
        this.empty(i);
      },
      ondragstart: (e: DragEvent) => this.dragPlace(e, i),
      ondragover: (e: DragEvent) => {
        const types = e.dataTransfer?.types ?? [];
        if (types.includes(BAR_ITEM) || types.includes(BAR_PLACE)) e.preventDefault();
      },
      ondrop: (e: DragEvent) => {
        const from = e.dataTransfer?.getData(BAR_PLACE);
        const id = from ? this.places[Number(from)]?.id : e.dataTransfer?.getData(BAR_ITEM);
        if (!id) return;
        e.preventDefault();
        e.stopPropagation();
        this.put(i, id);
      },
    }, h('span', { class: 'bar-key', 'aria-hidden': 'true' }, String(i + 1)), picture, count);
    return { el, picture, count, id: null, have: 0 };
  }

  /** A place dragged off the bar is emptied where it is let go. Esc takes the drag back: it sends no drop, and the place stays as it was. */
  private dragPlace(e: DragEvent, i: number): void {
    if (!e.dataTransfer || this.places[i]!.id === null) return;
    e.dataTransfer.setData(BAR_PLACE, String(i));
    e.dataTransfer.effectAllowed = 'move';
    const over = (ev: DragEvent): void => ev.preventDefault();
    const drop = (ev: DragEvent): void => {
      ev.preventDefault();
      if (!this.el.contains(ev.target as Node)) this.empty(i);
    };
    document.addEventListener('dragover', over);
    document.addEventListener('drop', drop);
    window.addEventListener('dragend', () => {
      document.removeEventListener('dragover', over);
      document.removeEventListener('drop', drop);
    }, { once: true });
  }

  // ------------------------------------------------------------ the two forms

  /** Puts the shared parts on the bar or back in the top HUD, as the screen asks; nothing moves while the form stays. */
  layout(p: SharedParts): void {
    this.form = barForm(window.innerWidth, document.body.classList.contains('touch-on'));
    const whole = this.form === 'bar';
    const shown = !this.el.hidden;
    document.body.classList.toggle('bar-on', shown && whole);
    document.body.classList.toggle('row-on', shown && !whole);
    if (this.laidOut === this.form) return;
    this.laidOut = this.form;
    this.bagSeen = '';
    this.freshBreath();
    this.el.className = whole ? 'bar' : 'bar row';
    p.gold.className = whole ? 'bar-gold hud-quest' : 'chip gold hud-quest';
    p.bound.className = whole ? 'bar-gold' : 'chip gold';
    p.clock.className = whole ? 'bar-clock' : 'chip';
    for (const [el, name] of [[p.bag, 'hud-bag'], [p.log, 'hud-journal'], [p.menu, 'hud-menu'], [p.map, 'hud-map-button']] as const) {
      el.className = whole ? `bar-win ${name}` : `btn small ${name}`;
    }
    this.bars.replaceChildren(...(whole ? [p.meter, this.breath] : []));
    this.purse.replaceChildren(...(whole ? [p.gold, p.bound, p.clock] : []));
    this.left.replaceChildren(...(whole ? [p.level, this.bars, this.purse] : []));
    this.wins.replaceChildren(...(whole ? [this.self, p.bag, this.skills, p.log, p.map, p.menu] : []));
    p.hudLeft.replaceChildren(...(whole ? [p.hudRow] : [p.meter, p.hudRow]));
    p.hudRow.replaceChildren(...(whole ? [p.dark, p.cue] : [p.gold, p.bound, p.clock, p.dark, p.level, p.cue]));
    p.hudRight.replaceChildren(...(whole ? [p.mapAnchor] : [p.bag, p.log, p.menu, p.mapAnchor]));
    p.mapAnchor.replaceChildren(...(whole ? [p.chart] : [p.map, p.chart]));
  }

  // ------------------------------------------------------------ what it shows

  /** A new session: what was chosen and seen in the last one is gone. */
  begin(): void {
    this.el.hidden = false;
    this.choose(undefined);
    this.freshBreath();
  }

  /** A window opened over the world: a place that waited for its second press waits no more, and the breath stands with the clock. */
  windowOpened(): void {
    if (this.armed) this.choose(undefined);
    if (app.session?.started) this.renderBreath(app.session);
  }

  /** `known`: the journal is there, and Self and Skills come with it. */
  render(s: GameSession, load: LoadView, bag: HTMLElement, known: boolean): void {
    const b = app.bundle;
    const st = shownOf(s);
    this.renderPlaces(b, st);
    if (this.form !== 'bar') return;
    const { share, profession } = nextLevel(b, st);
    const pct = `${Math.floor(share * 100)}%`;
    const words = profession ? `To the next level: ${pct}, by ${profession}` : 'Every profession is at its highest level';
    if (words !== this.xpSeen) {
      this.xpSeen = words;
      this.xpFill.style.width = pct;
      this.xp.title = words;
      this.xp.setAttribute('aria-label', words);
    }
    for (const el of [this.self, this.skills]) if (el.hidden === known) el.hidden = !known;
    const point = skillPoints(b, st) > 0;
    if (this.dot.hidden === point) {
      this.dot.hidden = !point;
      this.skills.title = point ? 'Skills: a skill point to spend' : 'Skills';
      this.skills.setAttribute('aria-label', this.skills.title);
    }
    const fill = Math.min(1, load.used / Math.max(1, load.places)).toFixed(3);
    if (fill !== this.bagSeen) {
      this.bagSeen = fill;
      bag.setAttribute('style', `--fill:${fill}`);
      bag.classList.toggle('full', load.used >= load.places);
    }
    this.renderBreath(s);
  }

  private freshBreath(): void {
    this.breathRun?.cancel();
    this.breathRun = undefined;
    this.breathSeen = { number: '', at: 0, left: 0, cap: 0, moving: false, body: '' };
  }

  /**
   * The breath moves by one animation from where it stands to whole, started when it is spent: nothing is written while it runs but the
   * number, once a second at most. It stands while the game's clock does (a window, a hidden page), and goes on from the kernel's number.
   */
  renderBreath(s: GameSession): void {
    if (this.form !== 'bar' || !this.laidOut) return;
    const b = app.bundle;
    const fighter = app.world?.fighter;
    const v: BreathView = fighter ? fightBreath(b, fighter, s.tick) : walkBreath(b, shownOf(s), s.tick);
    const seen = this.breathSeen;
    const body = fighter ? 'fight' : String(shownOf(s).player.breath?.at);
    const whole = v.left >= v.cap;
    const moving = !whole && !s.paused && !document.hidden;
    // spent again, a new cap, in or out of a fight, or the clock goes on
    const anew = body !== seen.body || v.cap !== seen.cap || v.left < seen.left || (moving && !seen.moving);
    if (whole || anew) {
      this.breathRun?.cancel();
      this.breathRun = undefined;
    }
    if (!whole && anew) {
      this.breathRun = this.breathFill.animate(
        [{ transform: `scaleX(${(v.left / v.cap).toFixed(3)})` }, { transform: 'scaleX(1)' }],
        { duration: v.fill, delay: v.wait, fill: 'both' },
      );
    }
    if (!moving && (anew || seen.moving)) this.breathRun?.pause();
    const turned = anew || moving !== seen.moving;
    Object.assign(seen, { body, left: v.left, cap: v.cap, moving });
    const text = `${v.left} / ${v.cap}`;
    const now = performance.now();
    if (text === seen.number || (!turned && !whole && now - seen.at < BREATH_NUMBER_MS)) return;
    Object.assign(seen, { number: text, at: now });
    this.breathNum.textContent = text;
  }

  private renderPlaces(b: Bundle, st: PublicState): void {
    const at = st.player.quick?.at;
    this.places.forEach((p, i) => {
      const id = at?.[i] ?? null;
      const have = id === null ? 0 : (st.player.bag[id] ?? 0);
      if (id === p.id && have === p.have) return;
      if (id !== p.id) {
        p.picture.replaceChildren(...(id === null ? [] : [this.picture(b, id)]));
        p.el.setAttribute('draggable', String(id !== null));
        // another thing stands here now: what was chosen is not this
        if (this.chosen?.place === i && this.chosen.id !== id) this.choose(undefined);
      }
      p.id = id;
      p.have = have;
      p.count.textContent = id !== null && have !== 1 ? String(have) : '';
      p.el.classList.toggle('none', id !== null && have === 0);
      p.el.setAttribute('aria-label', id === null ? `Place ${i + 1}, empty` : `Place ${i + 1}: ${itemName(b, id)}, ${have}`);
    });
  }

  private picture(b: Bundle, id: string): HTMLElement {
    const ref = b.items[id]!.sprite;
    const info = uiOriginals.get(ref) ?? b.sprites[ref];
    return sprite(b, ref, info ? (PICTURE_PX * info.density) / Math.max(info.w, info.h) : 4);
  }

  // ------------------------------------------------------------ what a press does

  private choose(chosen: { place: number; id: string | null } | undefined): void {
    const was = this.chosen;
    this.chosen = chosen;
    if (was?.place !== chosen?.place) {
      for (const [place, on] of [[was?.place, false], [chosen?.place, true]] as const) {
        if (place === undefined) continue;
        this.places[place]!.el.classList.toggle('on', on);
        this.places[place]!.el.setAttribute('aria-pressed', String(on));
      }
    }
    window.clearTimeout(this.nameTimer);
    window.clearTimeout(this.armTimer);
    this.armed = false;
    const name = chosen?.id ? itemName(app.bundle, chosen.id) : '';
    if (this.name.textContent !== name) this.name.textContent = name;
    if (name) this.nameTimer = window.setTimeout(() => { this.name.textContent = ''; }, NAME_MS);
  }

  /** A key, a click or a tap on a place: it is chosen, and the thing does what it does from the bag. */
  press(place: number): void {
    const s = app.session;
    if (!s?.started || this.ui.boxed) return;
    const id = this.places[place]!.id;
    const same = this.chosen?.place === place && this.chosen.id === id;
    const again = same && this.armed;
    if (!same) app.world?.cancelLayingFire?.();
    this.choose({ place, id });
    if (id === null) return;
    const canLay = app.world?.startLayingFire !== undefined && !app.world.room && !s.state.player.aboard;
    const does = placeAct(app.bundle, s, id, canLay);
    if (!does) return;
    if ('act' in does && does.again) {
      this.armed = true;
      this.armTimer = window.setTimeout(() => this.choose(undefined), AGAIN_MS);
    }
    if ('refuse' in does) this.ui.toast(does.refuse, 'bad');
    else if ('lay' in does) {
      app.world?.dropWork();
      app.world?.startLayingFire?.(does.lay);
    } else if (!does.again || again) {
      app.world?.dropWork();
      void this.act(does.act, does.done);
    }
  }

  private async act(action: Action, done?: string): Promise<void> {
    const r = await app.session!.act(action);
    if (!r.ok) return this.ui.toast(r.error, 'bad');
    clothSounds(app.bundle, action);
    if (done) this.ui.toast(done, 'good');
  }

  put(place: number, item: string): void {
    if (this.places[place]!.id !== item) void this.act({ t: 'quick', place, item });
  }

  private empty(place: number): void {
    if (this.places[place]!.id !== null) void this.act({ t: 'quick', place, item: null });
  }

  /**
   * The line of the bag's item card in the row form, where nothing can be dragged: a number puts the thing in that place, and the
   * lit number, its own, takes it out. Undefined on the whole bar and for a thing no place can hold.
   */
  placeLine(s: GameSession, item: string): HTMLElement | undefined {
    if (this.form !== 'row' || s.check({ t: 'quick', place: 0, item }) !== undefined) return undefined;
    const numbers = this.places.map((_, place) => h('button', {
      class: 'bar-to',
      type: 'button',
      onclick: () => void this.act({ t: 'quick', place, item: shownOf(s).player.quick?.at[place] === item ? null : item }).then(paint),
    }, String(place + 1)));
    const paint = (): void => numbers.forEach((el, place) => {
      const id = shownOf(s).player.quick?.at[place] ?? null;
      el.classList.toggle('taken', id !== null);
      el.setAttribute('aria-pressed', String(id === item));
      el.setAttribute('aria-label', `Place ${place + 1}${id === null ? ', empty' : `: ${itemName(app.bundle, id)}`}`);
    });
    paint();
    return h('div', { class: 'bar-line', role: 'group', 'aria-label': 'Place on the bar' }, h('span', null, 'Place'), numbers);
  }

  /** A place's key over an open bag: the thing under the pointer, or the one in focus, goes there. */
  fill(place: number, window: HTMLElement): void {
    const at = window.querySelector<HTMLElement>('.bw-item:hover') ?? window.querySelector<HTMLElement>('.bw-item:focus');
    if (at?.dataset.item) this.put(place, at.dataset.item);
  }
}
