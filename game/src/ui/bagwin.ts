/**
 * The bag part of the Gear window (owner's pick of 19.12, DECISIONS 2026-12-19): the bag drawn from the kernel's own layout
 * (`bagLayout`), each thing at its footprint on squared paper and every cell not under a thing empty, so the empty cells shown are the
 * cells the foot counts free. On a desktop a thing is dragged to a spot; on a phone it is tapped to lift and a spot tapped to put it down.
 * `Sort` repacks the bag. The pure sizing lives in `bagwin-fit.ts`.
 */
import { arrangeEntry, bagCapacity, bagGrid, bagLayout, bagUsed, frameRect, itemSize, type Action, type Bundle, type PublicState } from '@game/kernel';
import { app } from '../app';
import { loadChipFor } from './load';
import { bagGroups } from '../text';
import { uiOriginals } from '../cast-scale-ui';
import { h, sprite, spriteStyle } from './dom';
import { cellOf, dropSpot, fitSprite, ghostItemFor, heldCell, nearestSpot, nearestThing, placementTransform, tapSpot, type ContentBox, type Spot } from './bagwin-fit';

/** A dim drawing of the kind for an empty outfit slot: an item that goes in it and has a picture of its own; none, and the slot shows its name only. */
export function ghostFor(b: Bundle, slot: string, look: boolean): HTMLElement | null {
  const id = ghostItemFor(b.items, slot, look);
  return id ? sprite(b, b.items[id]!.sprite, 2, 0, 'ghost') : null;
}

/**
 * On a phone a worn thing's own picture fills its slot (the slot's name leaves; it shows on a press, in the thing's card): centred by its
 * opaque box, as large as the slot's room allows. Called once the slots have their size.
 */
export function fillSlot(btn: HTMLElement, ref: string): void {
  const sp = btn.querySelector<HTMLElement>('.sprite.slot-fill');
  const info = uiOriginals.get(ref) ?? app.bundle.sprites[ref];
  if (!sp || !info) return;
  void contentBox(ref).then((box) => {
    const fw = info.w / info.density, fh = info.h / info.density;
    const bx = box ?? { x: 0, y: 0, w: fw, h: fh, fw, fh };
    const p = fitSprite(bx, btn.clientWidth - 8, btn.clientHeight - 8, 2);
    sp.setAttribute('style', `${spriteStyle(info, p.k)};transform:${placementTransform(p)}`);
    sp.dataset.k = p.k.toFixed(2);
  });
}

/** A thing moved by the keyboard is lifted again, and focused, in the window that is drawn after the move. */
let keepLift: { item: string; at: Spot } | undefined;

/** The phone's layout: under 900 px wide (the same line as the kit's short-screen rules). */
export const phoneView = (): boolean => window.innerWidth < 900;

/** What a drag of a bag thing carries inside the grid: where it was lifted from and which of its cells was held. */
export const BAG_MOVE = 'application/x-loomvale-bag-move';
/** What a drag of a bag thing to an outfit slot carries, and what a drag of a worn thing to the bag carries. */
export const BAG_ITEM = 'application/x-loomvale-item';
/** What a drag of any bag thing to a place on the bar carries (bar.ts). */
export const BAR_ITEM = 'application/x-loomvale-bar-item';
export const WORN_SLOT = 'application/x-loomvale-worn-slot';

type Box = ContentBox;
const boxes = new Map<string, Promise<Box | undefined>>();
/** The opaque part of a picture's first frame, in art pixels: so a thing is centred and a long one can be turned to fill its space. */
function contentBox(ref: string): Promise<Box | undefined> {
  const info = uiOriginals.get(ref) ?? app.bundle.sprites[ref];
  if (!info) return Promise.resolve(undefined);
  let p = boxes.get(info.url);
  if (!p) {
    p = new Promise<Box | undefined>((ok) => {
      const img = new Image();
      img.onload = () => {
        const f = frameRect(info, 0);
        const c = document.createElement('canvas');
        c.width = f.w; c.height = f.h;
        const g = c.getContext('2d', { willReadFrequently: true })!;
        g.drawImage(img, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h);
        const d = g.getImageData(0, 0, f.w, f.h).data;
        let x0 = f.w, y0 = f.h, x1 = -1, y1 = -1;
        for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) if (d[(y * f.w + x) * 4 + 3]! > 24) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
        const k = info.density;
        ok(x1 < 0 ? undefined : { x: x0 / k, y: y0 / k, w: (x1 - x0 + 1) / k, h: (y1 - y0 + 1) / k, fw: f.w / k, fh: f.h / k });
      };
      img.onerror = () => {
        boxes.delete(info.url);
        ok(undefined);
      };
      img.src = info.url;
    });
    boxes.set(info.url, p);
  }
  return p;
}

interface Options {
  state: PublicState;
  laidLog?: string;
  pick: (e: MouseEvent, id: string) => void;
  preview: (anchor: HTMLElement, id: string) => void;
  leave: () => void;
  dragstart: (e: DragEvent, id: string) => void;
  /** Something worn, dropped on the bag, comes off. */
  unwear: (slot: string) => void;
  /** The kernel's own refusal for an action, or undefined. */
  check: (action: Action) => string | undefined;
  /** Do an action, show a refusal as a toast and draw the window again. */
  act: (action: Action) => Promise<void>;
  /** Tell the player why a move was refused. */
  refuse: (why: string) => void;
}

/**
 * One empty cell of the squared paper, the only place one is made: its fill is the `.bw-cell` rule's `--cell-fill` (bagwin.css), so a picture
 * can take the fill's place later without touching the window.
 */
function emptyCell(x: number, y: number, tap: (ev: MouseEvent) => void): HTMLElement {
  return h('div', { class: 'bw-cell empty', style: `grid-column:${x + 1};grid-row:${y + 1}`, 'data-cell': `${x},${y}`, onclick: tap });
}

/** The bag part of the window: filter strip, the grid, the foot. `fit` sizes the cells once the part is on the page. */
export function bagwinBag(o: Options): { el: HTMLElement; fit: () => void; hung: HTMLElement; hungInStrip: boolean; foot: HTMLElement; footInStage: boolean; phone: boolean } {
  const b = app.bundle;
  const s = o.state;
  const [cols, rows] = bagGrid(b, s);
  const result = bagLayout(b, s);
  const covered = new Set<string>();
  for (const e of result.layout) {
    const [w, hh] = itemSize(b, e.item);
    for (let dx = 0; dx < w; dx++) for (let dy = 0; dy < hh; dy++) covered.add(`${e.at[0] + dx},${e.at[1] + dy}`);
  }
  const ids = Object.keys(s.player.bag).filter((id) => result.layout.some((e) => e.item === id));
  const groups = bagGroups(b, ids);
  let filter = 'All';
  const cap = bagCapacity(b, s);
  const used = bagUsed(b, s);

  /** The thing lifted by a tap (a phone) and the thing being dragged (a desktop): where it lies, its size and which of its cells is held. */
  let lifted: { at: Spot; item: string } | undefined;
  let focusBtn: HTMLElement | undefined;
  const keep = keepLift;
  keepLift = undefined;
  let dragging: { at: Spot; size: Spot; held: Spot } | undefined;
  const hintEl = h('div', { class: 'bw-hint', hidden: true });

  /** The cell under a point, or undefined outside the grid. */
  function cellAt(x: number, y: number): Spot | undefined {
    const r = grid.getBoundingClientRect();
    return cellOf(x, y, { x: r.left, y: r.top, w: r.width, h: r.height }, cols, rows);
  }

  /** The top left cell a drag would put the held thing on. */
  function target(e: DragEvent): Spot | undefined {
    const c = cellAt(e.clientX, e.clientY);
    return c && dragging ? dropSpot(c, dragging.held) : undefined;
  }

  /** A spot drawn at the size of the thing: green where the kernel takes it, red where it refuses. */
  function showHint(to: Spot | undefined, size: readonly [number, number], bad: () => boolean): void {
    if (!to || to[0] < 0 || to[1] < 0 || to[0] + size[0] > cols || to[1] + size[1] > rows) {
      hintEl.hidden = true;
      return;
    }
    hintEl.hidden = false;
    hintEl.style.gridColumn = `${to[0] + 1} / span ${size[0]}`;
    hintEl.style.gridRow = `${to[1] + 1} / span ${size[1]}`;
    hintEl.classList.toggle('bad', bad());
  }

  /** The spot a drag is over. */
  function hint(to: Spot | undefined): void {
    showHint(to, dragging?.size ?? [1, 1], () => dragging !== undefined && to !== undefined && o.check({ t: 'arrange', from: dragging.at, to }) !== undefined);
  }

  /**
   * The phone's two rules for a thing lifted by a tap (DECISIONS 2026-12-19; a desktop keeps its own: a drop lands where the pointer is, and the
   * hint is red where the kernel refuses):
   * - the spot for a lifted thing is the nearest one the kernel takes, to the finger, drawn from the moment the finger is down and moving until it lets go;
   * - a tap that meets an empty cell with nothing lifted takes the nearest thing whose edge is within `REACH_PX` of it, if there is one.
   * The legality is the kernel's own `arrangeEntry`, so the spot shown is never one the action refuses.
   */
  const layoutIn = { grid: [cols, rows] as const, stack: b.params.place_stack, sizeOf: (id: string) => itemSize(b, id), layout: result.layout };
  function nearestLegal(x: number, y: number): Spot | undefined {
    if (!lifted) return undefined;
    const r = grid.getBoundingClientRect();
    const from = lifted.at;
    return nearestSpot(x, y, itemSize(b, lifted.item), [cols, rows], { x: r.left, y: r.top }, r.width / cols, (to) => !('refused' in arrangeEntry(layoutIn, from, to)));
  }
  function fingerHint(ev: PointerEvent): void {
    if (!phoneView() || !lifted || (ev.target as HTMLElement).closest('.bw-item')) {
      hintEl.hidden = true;
      return;
    }
    showHint(nearestLegal(ev.clientX, ev.clientY), itemSize(b, lifted.item), () => false);
  }
  /** A tap on an empty cell. */
  function emptyTap(ev: MouseEvent, at: Spot): void {
    if (!phoneView()) {
      putDown(at);
      return;
    }
    if (lifted) {
      const to = nearestLegal(ev.clientX, ev.clientY);
      if (!to) {
        o.refuse('There is no room for that.');
        return;
      }
      const from = lifted.at;
      lifted = undefined;
      void o.act({ t: 'arrange', from, to });
      return;
    }
    const buttons = [...grid.querySelectorAll<HTMLElement>('.bw-item')];
    const rects = buttons.map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height };
    });
    const near = nearestThing(ev.clientX, ev.clientY, rects);
    if (near !== undefined) buttons[near]!.click();
  }

  function ondragover(e: DragEvent): void {
    const types = e.dataTransfer?.types ?? [];
    if (dragging && types.includes(BAG_MOVE)) {
      e.preventDefault();
      hint(target(e));
    } else if (types.includes(WORN_SLOT)) e.preventDefault();
  }

  function ondrop(e: DragEvent): void {
    const slot = e.dataTransfer?.getData(WORN_SLOT);
    if (slot) {
      e.preventDefault();
      o.unwear(slot);
      return;
    }
    if (!dragging || !e.dataTransfer?.types.includes(BAG_MOVE)) return;
    e.preventDefault();
    const to = target(e);
    const from = dragging.at;
    dragging = undefined;
    hint(undefined);
    if (to) void o.act({ t: 'arrange', from, to });
  }

  /** A tap on a free cell puts the lifted thing down with its top left there (kept inside the grid): a refusal is told and the thing stays lifted. */
  function putDown(at: Spot): void {
    if (!lifted) return;
    const size = itemSize(b, lifted.item);
    const to = tapSpot(at, size, [cols, rows]);
    const from = lifted.at;
    const why = o.check({ t: 'arrange', from, to });
    if (why) {
      o.refuse(why);
      return;
    }
    lifted = undefined;
    void o.act({ t: 'arrange', from, to });
  }

  const grid = h('div', {
    class: 'bw-grid', style: `--cols:${cols};--rows:${rows}`, ondragover, ondrop, ondragleave: () => hint(undefined),
    onpointerdown: fingerHint, onpointermove: fingerHint, onpointercancel: () => { hintEl.hidden = true; }, onpointerleave: () => { if (lifted) hintEl.hidden = true; },
  });
  const sprites: { el: HTMLElement; ref: string; w: number; h: number; hung?: boolean }[] = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (covered.has(`${x},${y}`)) continue;
      grid.append(emptyCell(x, y, (ev) => emptyTap(ev, [x, y])));
    }
  }
  const itemEls = new Map<string, HTMLElement[]>();
  for (const e of result.layout) {
    const item = b.items[e.item]!;
    const [w, hh] = itemSize(b, e.item);
    const spr = sprite(b, item.sprite, 2);
    sprites.push({ el: spr, ref: item.sprite, w, h: hh });
    const btn = h('button', {
      class: `bw-item r-${item.rarity}`,
      type: 'button',
      'data-item': e.item,
      'data-at': `${e.at[0]},${e.at[1]}`,
      'data-size': `${w}x${hh}`,
      'aria-label': `${item.name}, ${e.n}`,
      style: `grid-column:${e.at[0] + 1} / span ${w};grid-row:${e.at[1] + 1} / span ${hh}`,
      draggable: 'true',
      'aria-keyshortcuts': 'M',
      onkeydown: (ev: KeyboardEvent) => {
        const el = ev.currentTarget as HTMLElement;
        const step = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, Spot | undefined>)[ev.key];
        const mine = lifted !== undefined && lifted.at[0] === e.at[0] && lifted.at[1] === e.at[1];
        // M lifts the focused thing (or sets it down again); while it is lifted the arrows move it one cell, and the kernel's answer is told
        if (ev.key === 'm' || ev.key === 'M') {
          ev.preventDefault();
          ev.stopPropagation();
          lifted = mine ? undefined : { at: [e.at[0], e.at[1]], item: e.item };
          for (const l of grid.querySelectorAll('.bw-item.lifted')) l.classList.remove('lifted');
          el.classList.toggle('lifted', !mine);
        } else if (mine && step) {
          ev.preventDefault();
          ev.stopPropagation();
          const to: Spot = [e.at[0] + step[0], e.at[1] + step[1]];
          const why = o.check({ t: 'arrange', from: e.at as Spot, to });
          if (why) o.refuse(why);
          else {
            keepLift = { item: e.item, at: to };
            // the window drawn after the move takes it; a move that did not happen leaves nothing behind
            void o.act({ t: 'arrange', from: [e.at[0], e.at[1]], to }).finally(() => { keepLift = undefined; });
          }
        }
      },
      onclick: (ev: MouseEvent) => {
        const el = ev.currentTarget as HTMLElement;
        if (phoneView()) {
          const [lx, ly] = lifted?.at ?? [-1, -1];
          // a thing is lifted and another is tapped: it joins that one when it is a stack of its kind, else this one is lifted instead
          if (lifted && (lx !== e.at[0] || ly !== e.at[1]) && o.check({ t: 'arrange', from: lifted.at, to: e.at }) === undefined) {
            const from = lifted.at;
            lifted = undefined;
            void o.act({ t: 'arrange', from, to: e.at });
            return;
          }
          const same = lx === e.at[0] && ly === e.at[1];
          lifted = same ? undefined : { at: [e.at[0], e.at[1]], item: e.item };
          for (const l of grid.querySelectorAll('.bw-item.lifted')) l.classList.remove('lifted');
          el.classList.toggle('lifted', !same);
        }
        o.pick(ev, e.item);
      },
      onpointerenter: (ev: PointerEvent) => {
        if (ev.pointerType === 'mouse' && ev.buttons === 0) o.preview(ev.currentTarget as HTMLElement, e.item);
      },
      onpointerleave: o.leave,
      ondragstart: (ev: DragEvent) => {
        const c = cellAt(ev.clientX, ev.clientY);
        const held: Spot = c ? heldCell(e.at, [w, hh], c) : [0, 0];
        dragging = { at: [e.at[0], e.at[1]], size: [w, hh], held };
        if (ev.dataTransfer) {
          ev.dataTransfer.setData(BAG_MOVE, `${e.at[0]},${e.at[1]}`);
          ev.dataTransfer.effectAllowed = 'move';
        }
        o.dragstart(ev, e.item);
      },
      ondragend: () => {
        dragging = undefined;
        hint(undefined);
      },
    }, spr, e.n > 1 ? h('span', { class: 'count' }, String(e.n)) : null);
    if (keep && keep.item === e.item && keep.at[0] === e.at[0] && keep.at[1] === e.at[1]) {
      lifted = { at: [e.at[0], e.at[1]], item: e.item };
      btn.classList.add('lifted');
      focusBtn = btn;
    }
    itemEls.set(e.item, [...(itemEls.get(e.item) ?? []), btn]);
    grid.append(btn);
  }
  grid.append(hintEl);

  // tools in the hand and at the belt take no cell (the kernel's `looseCounts`): shown at the end of the strip, never dropped
  const placed: Record<string, number> = {};
  for (const e of result.layout) placed[e.item] = (placed[e.item] ?? 0) + e.n;
  const onBody: Record<string, number> = {};
  for (const layer of [s.player.worn, s.player.looks]) for (const id of Object.values(layer)) if (id !== undefined) onBody[id] = (onBody[id] ?? 0) + 1;
  const hungNames = s.player.worn.hand === undefined ? ['Hand', 'Belt'] : ['Belt'];
  const hung: string[] = [];
  for (const id of Object.keys(s.player.bag).sort()) {
    const n = (s.player.bag[id] ?? 0) - (onBody[id] ?? 0) - (placed[id] ?? 0) - (result.unplaced[id] ?? 0);
    for (let i = 0; i < n; i++) hung.push(id);
  }
  const hungBox = h('div', { class: 'bw-hung', 'aria-label': 'In hand and at the belt' }, hung.map((id, i) => {
    const item = b.items[id]!;
    const spr = sprite(b, item.sprite, 2);
    sprites.push({ el: spr, ref: item.sprite, w: 0, h: 0, hung: true });
    const where = hungNames[i] ?? 'Belt';
    // the small box by the figure is named by the tool it holds when it is the hand's (a second "Hand" would read as the slot)
    const label = where === 'Hand' ? item.name : where;
    return h('div', { class: 'bw-hwrap' }, h('button', {
      class: `bw-item bw-hunged r-${item.rarity}`, type: 'button', 'data-item': id, 'data-held': where, title: `${item.name} (${where.toLowerCase()})`, 'aria-label': `${item.name}, ${where.toLowerCase()}`,
      draggable: 'true',
      ondragstart: (ev: DragEvent) => o.dragstart(ev, id),
      onclick: (ev: MouseEvent) => o.pick(ev, id),
      onpointerenter: (ev: PointerEvent) => { if (ev.pointerType === 'mouse' && ev.buttons === 0) o.preview(ev.currentTarget as HTMLElement, id); },
      onpointerleave: o.leave,
    }, spr), h('span', { class: 'bw-hlab' }, label));
  }));
  // a save that holds more than its grid fits keeps it (the kernel takes nothing new until there is room): what has no cell is shown, never lost
  for (const [id, n] of Object.entries(result.unplaced)) {
    if (n < 1) continue;
    const item = b.items[id]!;
    const spr = sprite(b, item.sprite, 2);
    sprites.push({ el: spr, ref: item.sprite, w: 0, h: 0, hung: true });
    hungBox.append(h('div', { class: 'bw-hwrap' }, h('button', {
      class: `bw-item bw-hunged r-${item.rarity}`, type: 'button', 'data-item': id, 'data-held': 'Over', title: `${item.name} (no cell)`, 'aria-label': `${item.name}, ${n}, no cell`,
      draggable: 'true',
      ondragstart: (ev: DragEvent) => o.dragstart(ev, id),
      onclick: (ev: MouseEvent) => o.pick(ev, id),
      onpointerenter: (ev: PointerEvent) => { if (ev.pointerType === 'mouse' && ev.buttons === 0) o.preview(ev.currentTarget as HTMLElement, id); },
      onpointerleave: o.leave,
    }, spr, n > 1 ? h('span', { class: 'count' }, String(n)) : null), h('span', { class: 'bw-hlab' }, 'Over')));
  }
  // A laid log can have left the last cell while the pile is still out in the world.
  if (o.laidLog) {
    const id = o.laidLog;
    const item = b.items[id]!;
    const spr = sprite(b, item.sprite, 2);
    sprites.push({ el: spr, ref: item.sprite, w: 0, h: 0, hung: true });
    hungBox.append(h('div', { class: 'bw-hwrap' }, h('button', {
      class: `bw-item bw-hunged r-${item.rarity}`, type: 'button', 'data-item': id, 'aria-label': `${item.name}, laid`,
      onclick: (ev: MouseEvent) => o.pick(ev, id),
    }, spr), h('span', { class: 'bw-hlab' }, 'Laid')));
  }
  const strip = h('div', { class: 'bw-strip', role: 'group', 'aria-label': 'Filter the bag' });
  const paintFilter = () => {
    for (const [id, els] of itemEls) {
      const group = filter === 'All' ? undefined : groups.find((g) => g.label === filter);
      for (const el of els) el.classList.toggle('dim', group !== undefined && !group.ids.includes(id));
    }
    for (const c of strip.querySelectorAll('.bw-filter')) c.classList.toggle('on', (c as HTMLElement).dataset.filter === filter);
  };
  const chip = (label: string, glyph: HTMLElement | string) => h('button', {
    class: 'bw-filter', type: 'button', title: label, 'aria-label': label, 'data-filter': label,
    onclick: () => { filter = label; paintFilter(); },
  }, glyph);
  // the filters sit in a box of their own that scrolls sideways when there are more kinds than room; the tool boxes beside it stay put
  const filters = h('div', { class: 'bw-filters' });
  strip.append(filters);
  filters.append(chip('All', 'All'));
  for (const g of groups) {
    const first = b.items[g.ids[0]!]!;
    filters.append(chip(g.label, sprite(b, first.sprite, 2)));
  }

  // on a phone the stage has no room beside the slots: the tool boxes and the Sort button are the column right of the grid
  const sort = h('button', { class: 'bw-sort', type: 'button', title: 'Pack the bag tight', onclick: () => void o.act({ t: 'sort' }) }, 'Sort');
  const hungInStrip = phoneView();
  if (hungInStrip) strip.append(hungBox, sort);

  const free = Math.max(0, cap - used);
  const foot = h('div', { class: 'bw-foot' },
    loadChipFor(b, s),
    h('span', { class: 'kit-bar' }, h('i', { style: `width:${Math.round((used / Math.max(1, cap)) * 100)}%` })),
    h('span', { class: 'bw-free', 'data-free': String(free) }, `${free} free`),
    hungInStrip ? null : sort,
  );
  // on a phone the foot is one thin line under the outfit's stage, so the grid takes the whole height
  const footInStage = phoneView();
  const el = h('section', { class: 'bw-bag', 'aria-label': 'Bag', 'data-cap': String(cap), 'data-used': String(used) }, strip, h('div', { class: 'bw-room' }, grid), footInStage ? null : foot);
  paintFilter();

  const layoutCells = () => {
    const room = el.querySelector<HTMLElement>('.bw-room')!;
    const stage = el.closest('.panel-body')?.querySelector<HTMLElement>('.bw-stage') ?? undefined;
    const roomy = !phoneView() && stage !== undefined;
    // what the bag cannot use below its grid is given to the stage, so no band is left empty
    if (roomy) stage.style.minHeight = '';
    const w = room.clientWidth;
    const hh = room.clientHeight;
    // every row is shown without a scroll: the cell is bounded by the width and by the room's height
    const cell = Math.max(8, Math.min(Math.floor(w / cols), Math.floor(hh / rows)));
    grid.style.setProperty('--cell', `${cell}px`);
    if (roomy) {
      const spare = hh - rows * cell - 1;
      if (spare > 1) stage.style.minHeight = `${stage.offsetHeight + spare}px`;
    }
    const hungInner: [number, number] = phoneView() ? [40, 26] : [42, 42];
    for (const sp of sprites) {
      const info = uiOriginals.get(sp.ref) ?? b.sprites[sp.ref];
      if (!info) continue;
      void contentBox(sp.ref).then((box) => {
        const fw = info.w / info.density, fh = info.h / info.density;
        const bx = box ?? { x: 0, y: 0, w: fw, h: fh, fw, fh };
        // a thing's room is its cells less its line and the inset's shade: 4 px each side, and the picture keeps 2 px of air beyond that
        const [iw, ih] = sp.hung ? hungInner : [sp.w * cell - 8, sp.h * cell - 8];
        const p = fitSprite(bx, iw, ih, 2);
        sp.el.setAttribute('style', `${spriteStyle(info, p.k)};transform:${placementTransform(p)}`);
        sp.el.dataset.turned = p.turn ? '1' : '';
        sp.el.dataset.k = p.k.toFixed(2);
        sp.el.dataset.air = p.air.toFixed(1);
      });
    }
  };

  /** The filters' column fades at an edge that has more kinds beyond it. */
  const paintMore = () => {
    const f = filters;
    f.classList.toggle('more-below', f.scrollHeight > f.clientHeight + 1 && f.scrollTop + f.clientHeight < f.scrollHeight - 1);
    f.classList.toggle('more-above', f.scrollTop > 1);
  };
  filters.addEventListener('scroll', paintMore);

  const fit = () => {
    // after a move by the keyboard the moved thing is focused again, once, so the next arrow moves it on
    focusBtn?.focus({ preventScroll: true });
    focusBtn = undefined;
    layoutCells();
    paintMore();
  };
  return { el, fit, hung: hungBox, hungInStrip, foot, footInStage, phone: phoneView() };
}
