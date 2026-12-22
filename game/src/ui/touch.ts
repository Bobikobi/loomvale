/**
 * On-screen controls for phones, in two layouts.
 *
 * Portrait: the fixed pad and the A/B buttons. The pad is a stick: the finger's offset from its center is the walk's
 * direction at any angle, and its length the speed, from nothing inside the dead zone to full speed (`stickFrom`)
 * (NEXT 22 b).
 *
 * Landscape (the owner, 30.10, a floating-stick landscape layout): a floating stick that rises where the left thumb lands in
 * the left half below the HUD's band and fades when it lifts (`FloatingStick`), and on the right the big A, B left of
 * it, Sneak above-left, and the bag, journal and menu in a small arc above A. The body's `landscape` class comes from
 * the orientation query, never from the user agent; the stylesheet shows one layout or the other.
 *
 * Settings may mirror the two sides and scale the action buttons and stick ring. The choices arrive as data
 * attributes from settings-apply.ts; the stylesheet mirrors, and the layout here responds without a reload.
 *
 * Shown on touch screens, and on any device after its first touch.
 */
import { app } from '../app';
import { type Button, type Dir, stickFrom } from '../input';
import { BUTTON_SCALE, BUTTON_SIZES, type StickSide } from '../settings';
import { h } from './dom';
import { TAP, buzz } from './haptics';
import { type ControlsLayout, FloatingStick, type Placed, controlsLayout, stickZone } from './stick';

export const LANDSCAPE_CARD = 'Turn your phone on its side';

/** Touch is the device signal: a tall desktop window must keep playing normally. */
export function needsLandscapeCard(width: number, height: number, touch: boolean): boolean {
  return touch && width < height;
}

/** The column's glyphs, drawn in the button's own colour: a satchel, a bound book, the menu's three lines. */
const ICONS = {
  bag: svg('<path d="M5 9h14l-1.2 11H6.2z"/><path d="M9 9V7a3 3 0 0 1 6 0v2"/>'),
  journal: svg('<path d="M6 4h11a1 1 0 0 1 1 1v15H7a1 1 0 0 1-1-1z"/><path d="M9 4v16"/><path d="M12 9h3"/>'),
  menu: svg('<path d="M5 7h14"/><path d="M5 12h14"/><path d="M5 17h14"/>'),
  jump: svg('<path d="M4 18c2-9 14-9 16 0"/><path d="M16 14l4 4 4-3" transform="translate(-4 0)"/>'),
};

function svg(body: string): string {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

/** `onCard` hears, on every look at the screen, whether the card that asks for the phone's side is up. */
export function mountTouch(root: HTMLElement, onCard: (up: boolean) => void): void {
  const pad = h('div', { class: 'pad', 'aria-label': 'Direction pad' }, h('i', { class: 'up' }), h('i', { class: 'right' }), h('i', { class: 'down' }), h('i', { class: 'left' }));
  const a = h('button', { class: 'tbtn a', type: 'button', 'aria-label': 'A' }, 'A');
  const sneak = h('button', { class: 'tbtn sneak', type: 'button', 'aria-pressed': 'false' }, 'Sneak');
  const b = h('button', { class: 'tbtn b', type: 'button', 'aria-label': 'B' }, 'B');
  // the jump (DECISIONS 2026-11-22): on the ability arc beside Sneak; one tap is one hop ahead, or across a gap
  const jump = h('button', { class: 'tbtn jump', type: 'button', 'aria-label': 'Jump' });
  jump.innerHTML = ICONS.jump;
  // the landscape arc above A: the HUD's own buttons, for the right thumb
  const bag = h('button', { class: 'tbtn nav bag', type: 'button', 'aria-label': 'Bag' });
  const journal = h('button', { class: 'tbtn nav journal', type: 'button', 'aria-label': 'Journal' });
  const menu = h('button', { class: 'tbtn nav menu', type: 'button', 'aria-label': 'Menu' });
  // the column's buttons are too small for a word at 16 px (G29): each wears a line glyph, its name in its label
  bag.innerHTML = ICONS.bag;
  journal.innerHTML = ICONS.journal;
  menu.innerHTML = ICONS.menu;
  const knob = h('i', { class: 'stick-knob' });
  const stick = h('div', { class: 'stick', 'aria-hidden': 'true' }, knob);
  const zone = h('div', { class: 'stick-zone', 'aria-label': 'Walk: touch and slide' });
  const el = h('div', { class: 'touch' }, zone, stick, pad, h('div', { class: 'tbtns' }, sneak, jump, b, a, bag, journal, menu));
  root.append(el);

  const show = () => {
    document.body.classList.add('touch-on');
    window.dispatchEvent(new Event('resize'));
  };
  if (matchMedia('(pointer: coarse)').matches) show();
  window.addEventListener('touchstart', show, { once: true, passive: true });

  const orientationCard = h(
    'div',
    { class: 'layer panel-layer orientation-card-layer' },
    h(
      'section',
      { class: 'panel ui-window orientation-card', role: 'dialog', 'aria-modal': 'true', 'aria-label': LANDSCAPE_CARD },
      h('header', null, h('div', { class: 'panel-head' }, h('h2', { class: 'ui-plaque' }, LANDSCAPE_CARD))),
      h('div', { class: 'panel-body' }, h('p', null, 'The valley waits while you do.')),
    ),
  );
  const floating = new FloatingStick();
  const rootData = document.documentElement.dataset;
  const side = (): StickSide => (rootData.stickSide === 'right' ? 'right' : 'left');
  const scale = (): number => BUTTON_SCALE[BUTTON_SIZES.find((v) => v === rootData.buttonSize) ?? 'medium'];
  const placed: [HTMLElement, keyof ControlsLayout][] = [[a, 'a'], [b, 'b'], [sneak, 'sneak'], [jump, 'jump'], [bag, 'bag'], [journal, 'journal'], [menu, 'menu']];
  // every size of the landscape controls is a share of the screen's height (controlsLayout)
  const layOut = () => {
    const at = controlsLayout(window.innerHeight, scale());
    for (const [btn, name] of placed) {
      const p = at[name] as Placed;
      btn.style.setProperty('--cx', `${p.right}px`);
      btn.style.setProperty('--cy', `${p.bottom}px`);
      btn.style.setProperty('--d', `${p.d}px`);
    }
    el.style.setProperty('--ring', `${at.ring}px`);
    el.style.setProperty('--knob', `${at.knob}px`);
    el.style.setProperty('--btn-scale', String(scale()));
    document.body.style.setProperty('--cluster', `${at.cluster}px`);
    document.body.style.setProperty('--column-clear', `${Math.ceil(at.bag.right + at.bag.d / 2 + 8)}px`);
    floating.ring = at.ring;
  };

  const landscape = matchMedia('(orientation: landscape)');
  const setLandscape = () => {
    document.body.classList.toggle('landscape', landscape.matches);
    const blocked = needsLandscapeCard(window.innerWidth, window.innerHeight, document.body.classList.contains('touch-on'));
    // mounted only while it is asked for: a hidden layer left in #ui would still be the top window and take A (input.ts topWindow)
    if (blocked) root.append(orientationCard);
    else orientationCard.remove();
    app.controls.setPaused(blocked);
    onCard(blocked);
    layOut();
  };
  landscape.addEventListener('change', setLandscape);
  window.addEventListener('resize', setLandscape);
  new MutationObserver(layOut).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-stick-side', 'data-button-size'],
  });
  setLandscape();

  const setStick = (v: readonly [number, number] | null) => {
    app.controls.setStick(v);
    // the arrow the stick leans on lights, as the pad's arrows did
    const [x, y] = v ?? [0, 0];
    const lean: Dir | '' = x === 0 && y === 0 ? '' : Math.abs(x) >= Math.abs(y) ? (x > 0 ? 'right' : 'left') : y > 0 ? 'down' : 'up';
    pad.dataset.dir = lean;
  };

  // portrait: the fixed pad
  let active: number | null = null;
  const stickAt = (e: PointerEvent): [number, number] => {
    const r = pad.getBoundingClientRect();
    return stickFrom(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2), r.width);
  };
  pad.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    active = e.pointerId;
    pad.setPointerCapture(e.pointerId);
    setStick(stickAt(e));
  });
  pad.addEventListener('pointermove', (e) => {
    if (e.pointerId === active) setStick(stickAt(e));
  });
  const release = (e: PointerEvent) => {
    if (e.pointerId !== active) return;
    active = null;
    setStick(null);
  };
  pad.addEventListener('pointerup', release);
  pad.addEventListener('pointercancel', release);

  // landscape: the floating stick, raised where the thumb lands below the HUD's band
  const bandBottom = () => {
    let bottom = 0;
    for (const part of root.querySelectorAll('.top > .hud, .top > .tracker')) {
      const r = part.getBoundingClientRect();
      if (r.height > 0) bottom = Math.max(bottom, r.bottom);
    }
    return bottom;
  };
  const drawKnob = (x: number, y: number) => {
    const k = floating.knob(x, y);
    knob.style.transform = `translate(${k.x}px, ${k.y}px)`;
  };
  zone.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (!floating.down(e.pointerId, e.clientX, e.clientY, stickZone(window.innerWidth, window.innerHeight, bandBottom(), side()))) return;
    zone.setPointerCapture(e.pointerId);
    stick.style.left = `${e.clientX}px`;
    stick.style.top = `${e.clientY}px`;
    drawKnob(e.clientX, e.clientY);
    stick.classList.add('on');
    setStick([0, 0]);
  });
  zone.addEventListener('pointermove', (e) => {
    const v = floating.move(e.pointerId, e.clientX, e.clientY);
    if (!v) return;
    drawKnob(e.clientX, e.clientY);
    setStick(v);
  });
  const lift = (e: PointerEvent) => {
    if (!floating.up(e.pointerId)) return;
    stick.classList.remove('on');
    setStick(null);
  };
  zone.addEventListener('pointerup', lift);
  zone.addEventListener('pointercancel', lift);

  const tap = (btn: HTMLElement, name: Button) =>
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      btn.classList.add('down');
      buzz(TAP);
      app.controls.press(name);
      window.setTimeout(() => btn.classList.remove('down'), 120);
    });
  tap(a, 'a');
  tap(jump, 'jump');
  tap(bag, 'bag');
  tap(journal, 'journal');
  tap(menu, 'menu');

  // B held and dragged charges the throw and aims it (DECISIONS 2026-11-22): a tap still throws at once
  let bDown: { x: number; y: number } | null = null;
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    b.classList.add('down');
    buzz(TAP);
    bDown = { x: e.clientX, y: e.clientY };
    b.setPointerCapture(e.pointerId);
    app.controls.press('b');
  });
  b.addEventListener('pointermove', (e) => {
    if (!bDown) return;
    app.world?.throwDrag?.(e.clientX - bDown.x, e.clientY - bDown.y);
  });
  const bLift = () => {
    if (!bDown) return;
    bDown = null;
    b.classList.remove('down');
    app.controls.release('b');
  };
  b.addEventListener('pointerup', bLift);
  b.addEventListener('pointercancel', bLift);

  // the arc's bag and journal come with the HUD's: hidden until the hook ladder opens them
  const hud = root.querySelector('.hud');
  const mirror = () => {
    bag.hidden = !!hud?.querySelector<HTMLElement>('.hud-bag')?.hidden;
    journal.hidden = !!hud?.querySelector<HTMLElement>('.hud-journal')?.hidden;
  };
  if (hud) new MutationObserver(mirror).observe(hud, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] });
  mirror();

  // sneak is a toggle for the thumb that is steering: one tap on, one tap off
  sneak.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const on = !app.controls.sneak;
    app.controls.setSneak(on);
    sneak.setAttribute('aria-pressed', String(on));
    buzz(TAP);
  });

  // A acts on pointerdown, so the browser's click that follows the finger
  // lifting would land on the window A just opened (and close it)
  for (const el of [pad, zone, a, b, sneak, jump, bag, journal, menu]) el.addEventListener('touchend', (e) => e.preventDefault(), { passive: false });
  // Phaser takes a touch that starts on the page outside its canvas (its window listener) but drops the end of one whose default is prevented,
  // which is the end just above: the one touch pointer stayed down on the button, and the next tap on the canvas (a find on the ground) never
  // started. A touch that begins on a button is the button's alone.
  for (const el of [pad, zone, a, b, sneak, jump, bag, journal, menu]) el.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
}
