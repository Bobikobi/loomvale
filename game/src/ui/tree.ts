/**
 * The skill tree screen (frame S1 "a tree of wings", DECISIONS 2026-10-23 "The skill tree screen",
 * "The tree is data" and "Platform priority"). The race is the trunk in the middle, each school a wing
 * around it, and the tree can grow to hundreds of nodes: it is a map to pan and zoom, and only what is
 * on screen is drawn.
 *
 * Made for a computer first: the wheel zooms where the pointer is, a drag pans, a node shows a card
 * while the pointer rests on it, and the keys move between nodes (arrows), pan the map (Shift and an
 * arrow, Home back to the trunk), zoom (+ and -), show the
 * whole tree (0) or one wing (1 to 9), learn the chosen node (L) and show its number (V). A phone keeps
 * working: a drag pans, two fingers zoom, a tap chooses a node and a long press shows its number, and
 * at the starting zoom every node takes a tap 48 px wide. No number is written on the tree: a node says
 * its name and one sentence, and its number shows only when asked for.
 *
 * Every change goes through session.act(), and the reasons a node cannot be learned are the kernel's
 * own words (session.check()).
 */
import { ATTRIBUTES, attrAt, characterLevel, nodeCost, skillPoints, slotsOpen, treeNode, type Bundle } from '@game/kernel';
import { app } from '../app';
import { shownOf, type GameSession } from '../session-surface';
import { ATTRIBUTE_MAX, attributeName } from '../text';
import { TREE_GAP, TRUNK_RADIUS, layoutTree, type Box, type PlacedNode, type TreeLayout } from '../treelayout';
import { COMBAT_SPOKES } from '../treeplanned';
import { HUB_AT, HUB_RADIUS, SPOKE_LENGTH, TRUNK_FADE, iconScale, lookOf, nodeState, sceneFor, schoolArc, spokeAngles, type NodeState } from '../treelook';
import { boxesMeet } from '../signature';
import { button, h, sprite } from './dom';
import { paintCentre, paintGhost, paintHub, paintLine, paintLock, paintMedallion, readColours } from './tree-paint';
import { loadScene, runScene, type SceneRun } from './tree-scene';
import type { UI } from './ui';

/** Pixels in one step of the layout at zoom 1. */
export const TREE_UNIT = 56;
export const TREE_ZOOM_MIN = 0.12;
export const TREE_ZOOM_MAX = 2.5;
/** A tap on a phone is at least this wide at the starting zoom. */
export const TREE_TAP = 48;
/** How long a press is held before it shows the node's number. */
const LONG_PRESS_MS = 450;
/** How far a press moves before it is a drag and no longer a tap. */
const DRAG_PX = 6;

/** What the screen keeps while the screen stays open: where it looks, the node chosen, whether its number shows. */
export interface TreeMemo {
  cam?: { x: number; y: number; zoom: number };
  touched?: string;
  reveal?: boolean;
  /** the last change came from the keys: the chosen node takes the focus back after the page is drawn again */
  keys?: boolean;
  keysOpen?: boolean;
  cache?: { schools: Bundle['schools']; race: string; tree: TreeLayout };
}

/** The words for each effect a node can carry, for the number shown when asked for. */
const EFFECT_WORDS: Record<string, string> = {
  see_ripe: 'Ripe plants show after dark',
  second_hint: 'A second hint, further away',
  rare_find_pct: 'Rare finds',
  craft_speed_pct: 'Making speed',
  meal_fill_pct: 'Meals fill more',
  gather_speed_pct: 'Gathering speed',
  dig_speed_pct: 'Digging speed',
  craft_chance_pct: 'Making chance',
};

const SIZE_WORDS: Record<string, string> = { small: 'Small', major: 'Major', corner: 'Corner', keystone: 'Keystone' };

/** A node's number in words, shown only when asked for. */
export function nodeNumber(effect: string, value: number): string {
  const words = EFFECT_WORDS[effect] ?? effect.replaceAll('_', ' ');
  if (effect.endsWith('_pct')) return `${words} +${value}%`;
  return `${words} (${value})`;
}

const costWords = (n: number) => (n === 1 ? '1 point' : `${n} points`);

/** The layout of this player's tree, made again only when the schools or the race change; a new tree drops the old camera. */
function layoutFor(memo: TreeMemo, b: Bundle, race: string): TreeLayout {
  if (memo.cache?.schools !== b.schools || memo.cache.race !== race) {
    memo.cache = { schools: b.schools, race, tree: layoutTree(b, race) };
    memo.cam = undefined;
  }
  return memo.cache.tree;
}

/** The skill tree page: the map of the tree, the chosen node's card, the build and the keys. */
export function treeScreen(ui: UI, memo: TreeMemo, after: () => void): HTMLElement {
  const s = app.session;
  const b = app.bundle;
  if (!s) return h('p', { class: 'kit-hint' }, 'No character yet.');
  const st = shownOf(s);
  const race = st.player.race;
  const tree = layoutFor(memo, b, race);
  const learned = new Set(st.player.nodes ?? []);
  const build = st.player.build ?? [];
  const points = skillPoints(b, st);
  const wide = window.matchMedia('(min-width: 900px)').matches;
  // how far a node's card stays from the view's sides and foot, and from its top. On a phone the tree runs under the frame's 12 px cord; elsewhere the
  // crest hangs into the view by its height less the window's padding: 76 - 24 px, and 38 - 12 on a short screen (kit.css, the carved theme).
  // `cross`: the square the window's cross keeps in the top right corner
  const corded = window.matchMedia('(max-height: 520px) and (orientation: landscape), (max-width: 899px)');
  const short = window.matchMedia('(max-height: 960px)');
  const clearOf = (): { side: number; top: number; cross: number } => (corded.matches ? { side: 20, top: 20, cross: 80 } : { side: 8, top: short.matches ? 30 : 56, cross: 64 });
  // a phone: a finger on a narrow screen; the computer's wide window is the layout the tree is made for
  const coarse = window.matchMedia('(pointer: coarse)').matches || !wide;
  const stateOf = (p: PlacedNode): NodeState => nodeState(p.key, p.needs, learned);
  const tintOf = (school: string) => tree.schools.find((sc) => sc.id === school)?.tint ?? 'wood';
  const firstRoot = tree.nodes.find((p) => p.key === tree.schools[0]?.roots[0]);
  const why = (p: PlacedNode): string | undefined => s.check({ t: 'learn_node', node: p.key, at: s.pos });

  const act = async (action: Parameters<GameSession['act']>[0], keys = false) => {
    memo.keys = keys;
    const r = await s.act(action);
    if (!r.ok) ui.toast(r.error, 'bad');
    after();
  };
  const learn = (key: string | undefined, keys = false) => {
    if (key) void act({ t: 'learn_node', node: key, at: s.pos }, keys);
  };

  // ------------------------------------------------------------ the camera
  const fresh = memo.cam === undefined;
  const cam = memo.cam ?? { x: 0, y: 0, zoom: 1 };
  memo.cam = cam;
  let vw = 0;
  let vh = 0;
  const px = () => TREE_UNIT * cam.zoom;
  const toScreen = (x: number, y: number) => ({ x: (x - cam.x) * px() + vw / 2, y: (y - cam.y) * px() + vh / 2 });
  const toWorld = (x: number, y: number) => ({ x: (x - vw / 2) / px() + cam.x, y: (y - vh / 2) / px() + cam.y });
  const clampZoom = (z: number) => Math.min(TREE_ZOOM_MAX, Math.max(TREE_ZOOM_MIN, z));

  // ------------------------------------------------------------ the map's parts
  const canvas = h('canvas', { class: 'tree-lines', 'aria-hidden': 'true' });
  // the race's own scene behind the map (a sibling of the view, so the lines canvas stays the first canvas in the view) and the spark's canvas above it
  const sceneKey = sceneFor(race);
  const plateCanvas = h('canvas');
  const effectsCanvas = h('canvas');
  const sceneHost = sceneKey ? h('div', { class: 'tree-scene', 'aria-hidden': 'true', 'data-scene': sceneKey }, plateCanvas, effectsCanvas) : null;
  const sparkCanvas = h('canvas', { class: 'tree-spark', 'aria-hidden': 'true' });
  let run: SceneRun | undefined;
  const layer = h('div', { class: 'tree-layer' });
  const hover = h('div', { class: 'tree-hover kit-paper', hidden: true, role: 'tooltip' });
  let hovered: PlacedNode | undefined;
  let chosen: HTMLElement | undefined;
  const raceName = b.races[race]?.name ?? 'You';
  const trunk = h('div', { class: 'tree-trunk', 'aria-hidden': 'true' }, h('b', { class: 'tree-level' }, String(characterLevel(b, st))), h('span', { class: 'tree-race' }, raceName));
  const labels = tree.schools.map((sc) => h('div', { class: `tree-label kit-plate tint-${sc.tint}`, 'aria-hidden': 'true' }, sc.name));
  // the combat spokes, closed: a name and a lock, nothing to learn yet (treeplanned.ts)
  const spokeLabels = COMBAT_SPOKES.map((sp) => h('div', { class: 'tree-label tree-spoke kit-plate tint-grey', 'aria-hidden': 'true' }, sp.name));
  layer.append(trunk, ...labels, ...spokeLabels);
  const view = h(
    'div',
    {
      class: 'tree-view',
      tabindex: '0',
      role: 'group',
      'aria-label': 'The skill tree. Arrow keys move between nodes, Shift and an arrow pan, plus and minus zoom, 0 shows the whole tree, 1 to 9 a school, L learns the chosen node, V shows its number.',
    },
    canvas,
    layer,
    sparkCanvas,
    hover,
  );

  const pool = new Map<string, { el: HTMLButtonElement; icon: number }>();
  let queued = 0;
  let suppressClick = false;

  const nodeEl = (p: PlacedNode): HTMLButtonElement => {
    const el = h('button', { class: `tree-node kit-node size-${p.node.size} tint-${tintOf(p.school)}`, type: 'button', tabindex: '-1', 'data-node': p.key });
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!suppressClick) touch(p.key);
    });
    el.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse' && !view.classList.contains('dragging')) showHover(p);
    });
    el.addEventListener('pointerleave', () => hideHover());
    return el;
  };

  const label = (p: PlacedNode, state: NodeState): string =>
    `${p.node.name}, ${(SIZE_WORDS[p.node.size] ?? p.node.size).toLowerCase()}, ${state === 'learned' ? 'learned' : state === 'open' ? 'can be learned' : 'locked'}`;

  /** Draws what is on screen: the lines on the canvas, a button for each node in view and no other, the trunk, the names. */
  let tokens: ReturnType<typeof readColours> | undefined;
  const draw = () => {
    queued = 0;
    if (!view.isConnected) return;
    const t0 = performance.now();
    vw = view.clientWidth;
    vh = view.clientHeight;
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(vw * dpr) || canvas.height !== Math.round(vh * dpr)) {
      canvas.width = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);
    }
    const margin = 1;
    const tl = toWorld(0, 0);
    const br = toWorld(vw, vh);
    const boxIn = (x0: number, y0: number, x1: number, y1: number) => x1 >= tl.x - margin && x0 <= br.x + margin && y1 >= tl.y - margin && y0 <= br.y + margin;
    const ctx = canvas.getContext('2d');
    // the theme's tokens, read once a page (a draw runs on every pan frame)
    if (ctx && !tokens) tokens = readColours(view);
    const col = ctx ? tokens : undefined;
    const pxr = px();
    const edges = Math.max(1, Math.min(1.6, 0.9 + cam.zoom * 0.5));
    if (ctx && col) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, vw, vh);
      const there = toScreen(0, 0);
      const wingDirs = tree.schools.map((sc) => ({ sc, dx: Math.cos((sc.angle * Math.PI) / 180), dy: Math.sin((sc.angle * Math.PI) / 180) }));
      // past each wing's tip its trunk goes on and fades into the scene, with the first places it has not been built to yet
      for (const { sc, dx, dy } of wingDirs) {
        const reach = Math.hypot(sc.label.x, sc.label.y);
        const near = toScreen(dx * (reach - 0.3), dy * (reach - 0.3));
        const far = toScreen(dx * (reach + TRUNK_FADE), dy * (reach + TRUNK_FADE));
        if (!boxIn(Math.min(dx * (reach - 0.3), dx * (reach + TRUNK_FADE)), Math.min(dy * (reach - 0.3), dy * (reach + TRUNK_FADE)), Math.max(dx * (reach - 0.3), dx * (reach + TRUNK_FADE)), Math.max(dy * (reach - 0.3), dy * (reach + TRUNK_FADE)))) continue;
        paintLine(ctx, near.x, near.y, far.x, far.y, col.tintInk(sc.tint), { alpha: 0.55, glow: 4, width: edges, fadeTo: 0 });
        [1.1, 2.1].forEach((d, i) => {
          const g = toScreen(dx * (reach + d), dy * (reach + d));
          paintGhost(ctx, col, g.x, g.y, 0.26 * pxr, sc.tint, 0.4 - i * 0.2);
        });
      }
      // the combat spokes, closed: a dashed line to a lock; they join the tree when combat opens
      const spokes = spokeAngles(tree.schools.map((sc) => sc.angle));
      spokes.forEach((angle, i) => {
        const dx = Math.cos((angle * Math.PI) / 180);
        const dy = Math.sin((angle * Math.PI) / 180);
        const from = toScreen(dx * TRUNK_RADIUS, dy * TRUNK_RADIUS);
        const to = toScreen(dx * SPOKE_LENGTH, dy * SPOKE_LENGTH);
        paintLine(ctx, from.x, from.y, to.x, to.y, col.brass, { alpha: 0.5, glow: 3, width: edges, dashed: true });
        paintLock(ctx, col, to.x, to.y, Math.max(4, 0.15 * pxr));
        const label = spokeLabels[i]!;
        const at = toScreen(dx * (SPOKE_LENGTH + 0.55), dy * (SPOKE_LENGTH + 0.55));
        const ax = Math.round(-50 + 50 * dx);
        const ay = Math.round(-50 + 50 * dy);
        label.style.transform = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px) translate(${ax}%, ${ay}%)`;
      });
      // the lines: a learned path in its school's colour with a soft light, a way that can be taken next dimmer, the rest quiet; a need across wings dashed in brass
      const lineOf = (ax: number, ay: number, bx: number, by: number, from: PlacedNode | undefined, to: PlacedNode | undefined, tint: string, crossing: boolean, lit = false) => {
        if (!boxIn(Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by))) return;
        const a = toScreen(ax, ay);
        const c = toScreen(bx, by);
        const fromLearned = from ? learned.has(from.key) : true;
        const toLearned = lit || (to ? learned.has(to.key) : false);
        if (crossing) paintLine(ctx, a.x, a.y, c.x, c.y, col.brass, { alpha: 0.6, width: edges, dashed: true });
        else if (fromLearned && toLearned) paintLine(ctx, a.x, a.y, c.x, c.y, col.tintInk(tint), { alpha: 0.95, glow: 5, width: edges });
        else if (fromLearned && to && stateOf(to) === 'open') paintLine(ctx, a.x, a.y, c.x, c.y, col.tint(tint), { alpha: 0.8, glow: 3, width: edges });
        else paintLine(ctx, a.x, a.y, c.x, c.y, col.ink, { alpha: 0.2, width: edges });
      };
      for (const { sc, dx, dy } of wingDirs) {
        const arc = schoolArc(b, sc.id, learned);
        const hub = { x: dx * HUB_AT, y: dy * HUB_AT };
        lineOf(dx * TRUNK_RADIUS, dy * TRUNK_RADIUS, dx * (HUB_AT - HUB_RADIUS * 1.5), dy * (HUB_AT - HUB_RADIUS * 1.5), undefined, undefined, sc.tint, false, arc.learned > 0);
        for (const k of sc.roots) {
          const p = tree.byKey.get(k);
          if (p) lineOf(hub.x + dx * HUB_RADIUS * 1.5, hub.y + dy * HUB_RADIUS * 1.5, p.x, p.y, undefined, p, sc.tint, false);
        }
        if (boxIn(hub.x - 0.5, hub.y - 0.5, hub.x + 0.5, hub.y + 0.5) && HUB_RADIUS * pxr >= 3) {
          const at = toScreen(hub.x, hub.y);
          paintHub(ctx, col, at.x, at.y, HUB_RADIUS * pxr, sc.tint, arc.share, arc.learned > 0);
        }
      }
      for (const p of tree.nodes) {
        for (const k of p.needs) {
          const q = tree.byKey.get(k);
          if (q) lineOf(q.x, q.y, p.x, p.y, q, p, tintOf(p.school), q.school !== p.school);
        }
      }
      paintCentre(ctx, col, there.x, there.y, Math.max(16, TRUNK_RADIUS * pxr));
    }
    // the trunk and the schools' names
    const t = toScreen(0, 0);
    const tr = Math.max(16, TRUNK_RADIUS * px());
    trunk.style.width = trunk.style.height = `${Math.round(tr * 2)}px`;
    trunk.classList.toggle('compact', tr < 44);
    trunk.style.transform = `translate(${Math.round(t.x - tr)}px, ${Math.round(t.y - tr)}px)`;
    tree.schools.forEach((sc, i) => {
      const at = toScreen(sc.label.x, sc.label.y);
      // the plate's near edge sits on the wing's axis, so a long name grows away from the tree, never over it
      const rad = (sc.angle * Math.PI) / 180;
      const ax = Math.round(-50 + 50 * Math.cos(rad));
      const ay = Math.round(-50 + 50 * Math.sin(rad));
      labels[i]!.style.transform = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px) translate(${ax}%, ${ay}%)`;
    });
    // the nodes in view, each a button; a phone's tap reaches a little past a small node, never into the next one
    const reach = coarse ? Math.min(TREE_TAP, TREE_GAP * px() * 0.9) : 0;
    const seen = new Set<string>();
    for (const p of tree.nodes) {
      if (!boxIn(p.x - p.r, p.y - p.r, p.x + p.r, p.y + p.r)) continue;
      seen.add(p.key);
      let entry = pool.get(p.key);
      if (!entry) {
        entry = { el: nodeEl(p), icon: -1 };
        pool.set(p.key, entry);
        layer.append(entry.el);
      }
      const size = Math.max(8, Math.round(p.r * 2 * px()));
      const at = toScreen(p.x, p.y);
      const el = entry.el;
      el.style.width = el.style.height = `${size}px`;
      el.style.transform = `translate(${Math.round(at.x - size / 2)}px, ${Math.round(at.y - size / 2)}px)`;
      el.style.setProperty('--tap', `${Math.max(0, Math.ceil((reach - size) / 2))}px`);
      const state = stateOf(p);
      el.classList.toggle('learned', state === 'learned');
      el.classList.toggle('open', state === 'open');
      el.classList.toggle('locked', state === 'locked');
      el.classList.toggle('touched', memo.touched === p.key);
      el.classList.toggle('in-build', build.includes(p.key));
      el.setAttribute('aria-label', label(p, state));
      if (ctx && col) {
        paintMedallion(ctx, col, at.x, at.y, Math.max(4, size / 2), { size: p.node.size, look: lookOf(state), tint: tintOf(p.school), touched: memo.touched === p.key, inBuild: build.includes(p.key) });
      }
      // the item's picture inside, at the largest scale that stays off the ring
      const scale = iconScale(size);
      if (entry.icon !== scale) {
        entry.icon = scale;
        const item = p.node.icon ? b.items[p.node.icon] : undefined;
        el.replaceChildren(scale > 0 && item ? sprite(b, item.sprite, scale) : '');
      }
    }
    for (const [key, entry] of pool) {
      if (seen.has(key) || entry.el === document.activeElement) continue;
      entry.el.remove();
      pool.delete(key);
    }
    if (run && col) {
      if (sparkCanvas.width !== canvas.width) sparkCanvas.width = canvas.width;
      if (sparkCanvas.height !== canvas.height) sparkCanvas.height = canvas.height;
      const path = sparkPath();
      run.setPath(path?.points.map(([x, y]) => [x * dpr, y * dpr] as [number, number]), path ? col.tintInk(path.tint) : col.ink);
    }
    const at = memo.touched ? tree.byKey.get(memo.touched) : undefined;
    if (chosen && at) positionPlaque(chosen, at);
    if (hovered) positionPlaque(hover, hovered);
    view.dataset.drawn = String(pool.size);
    view.dataset.zoom = cam.zoom.toFixed(3);
    view.dataset.cam = `${cam.x.toFixed(3)},${cam.y.toFixed(3)}`;
    // how long a draw takes, the last and the longest, for the tests that hold a big tree to a frame
    const ms = performance.now() - t0;
    view.dataset.drawMs = ms.toFixed(1);
    view.dataset.drawMax = Math.max(ms, Number(view.dataset.drawMax ?? 0)).toFixed(1);
  };
  const redraw = () => {
    if (!queued) queued = requestAnimationFrame(draw);
  };

  /**
   * The line a spark runs along every few seconds: from the centre through the school's medallion and down its path to the node the player
   * can learn next (else the newest one learned), in screen pixels.
   */
  const sparkPath = (): { points: [number, number][]; tint: string } | undefined => {
    const open = tree.nodes.filter((p) => stateOf(p) === 'open').sort((x, y) => x.depth - y.depth || x.key.localeCompare(y.key));
    const known = tree.nodes.filter((p) => stateOf(p) === 'learned').sort((x, y) => y.depth - x.depth || y.key.localeCompare(x.key));
    const target = open[0] ?? known[0] ?? firstRoot;
    const sc = target && tree.schools.find((c) => c.id === target.school);
    if (!target || !sc) return undefined;
    const chain = [target];
    for (let i = 0; i < 40; i++) {
      const before = chain[0]!.needs.map((k) => tree.byKey.get(k)).find((q) => q && q.school === target.school);
      if (!before || chain.includes(before)) break;
      chain.unshift(before);
    }
    const rad = (sc.angle * Math.PI) / 180;
    const world: [number, number][] = [[0, 0], [Math.cos(rad) * HUB_AT, Math.sin(rad) * HUB_AT], ...chain.map((p): [number, number] => [p.x, p.y])];
    return { points: world.map(([x, y]) => { const at = toScreen(x, y); return [at.x, at.y] as [number, number]; }), tint: sc.tint };
  };

  const zoomAt = (factor: number, sx = vw / 2, sy = vh / 2) => {
    const before = toWorld(sx, sy);
    cam.zoom = clampZoom(cam.zoom * factor);
    const now = toWorld(sx, sy);
    cam.x += before.x - now.x;
    cam.y += before.y - now.y;
    redraw();
  };
  const fit = (box: Box) => {
    vw = view.clientWidth || vw;
    vh = view.clientHeight || vh;
    const pad = 0.8;
    const w = (box.x1 - box.x0 + pad * 2) * TREE_UNIT;
    const hgt = (box.y1 - box.y0 + pad * 2) * TREE_UNIT;
    cam.zoom = clampZoom(Math.min(vw / Math.max(1, w), vh / Math.max(1, hgt)));
    cam.x = (box.x0 + box.x1) / 2;
    cam.y = (box.y0 + box.y1) / 2;
    redraw();
  };
  /** Brings a node into view when it is near an edge or past it. */
  const bringIn = (p: PlacedNode) => {
    const at = toScreen(p.x, p.y);
    const edge = 56;
    if (at.x < edge || at.x > vw - edge || at.y < edge || at.y > vh - edge) {
      cam.x = p.x;
      cam.y = p.y;
    }
  };

  // ------------------------------------------------------------ the hover card and the card
  const showHover = (p: PlacedNode) => {
    if (memo.touched === p.key) return;
    hovered = p;
    const state = stateOf(p);
    hover.replaceChildren(
      h('b', null, p.node.name),
      h('span', { class: 'tree-size' }, `${SIZE_WORDS[p.node.size]} - ${costWords(nodeCost(b, p.node))}`),
      h('p', null, p.node.text),
      state === 'learned' ? h('p', { class: 'tree-ok' }, build.includes(p.key) ? 'Learned, in your build.' : 'Learned.') : h('p', { class: 'tree-why' }, why(p) ?? 'You can learn this now.'),
    );
    positionPlaque(hover, p);
  };
  const hideHover = () => {
    hovered = undefined;
    hover.hidden = true;
  };

  function positionPlaque(el: HTMLElement, p: PlacedNode): void {
    const at = toScreen(p.x, p.y);
    const r = Math.max(4, p.r * px());
    el.hidden = at.x < 0 || at.x > vw || at.y < 0 || at.y > vh;
    if (el.hidden) return;
    const { side, top: under, cross } = clearOf();
    const w = Math.min(300, vw - 2 * side);
    el.style.width = `${w}px`;
    const right = at.x + r + 10;
    const x = right + w + side <= vw ? right : Math.max(side, at.x - r - w - 10);
    // in the corner of the window's cross it opens below the cross
    const top = x + w > vw - cross ? Math.max(under, cross) : under;
    el.style.maxHeight = `${vh - top - side}px`;
    const y = Math.max(top, Math.min(vh - el.offsetHeight - side, at.y - r));
    el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  const card = (p: PlacedNode): HTMLElement => {
    const state = stateOf(p);
    const refusal = state === 'learned' ? undefined : why(p);
    const technique = p.node.slot === true;
    const inBuild = build.includes(p.key);
    const open = slotsOpen(b, st);
    const actions: HTMLElement[] = [];
    if (state !== 'learned') actions.push(button('Learn', () => learn(p.key), 'kit-btn tree-learn', refusal !== undefined));
    if (state === 'learned' && technique && !inBuild) {
      actions.push(button('Put in the build', () => void act({ t: 'equip', node: p.key, slot: Math.min(build.length, open), at: s.pos }), 'kit-btn tree-equip', build.length >= open));
    }
    if (inBuild) actions.push(button('Take it out', () => void act({ t: 'unequip', slot: build.indexOf(p.key), at: s.pos }), 'kit-btn tree-unequip'));
    const school = b.schools[p.school];
    const cluster = school?.clusters?.find((c) => c.id === p.node.cluster);
    return h(
      'section',
      { class: 'tree-card tree-hover kit-paper', 'aria-label': p.node.name, 'data-card': p.key },
      h('div', { class: 'tree-card-head' }, h('b', null, p.node.name), h('span', { class: 'tree-size' }, `${SIZE_WORDS[p.node.size]} - ${costWords(nodeCost(b, p.node))}`)),
      h('p', { class: 'tree-where' }, [school?.name, cluster?.name].filter(Boolean).join(' - ')),
      h('p', null, p.node.text),
      memo.reveal ? h('p', { class: 'tree-number' }, nodeNumber(p.node.effect, p.node.value)) : null,
      state === 'learned'
        ? h('p', { class: 'tree-ok' }, technique ? (inBuild ? 'Learned, and in your build.' : 'Learned. It works while it sits in the build.') : 'Learned. It always works.')
        : h('p', { class: refusal ? 'tree-why' : 'tree-ok' }, refusal ?? 'You can learn this now.'),
      actions.length ? h('div', { class: 'actions' }, actions) : null,
    );
  };

  // ------------------------------------------------------------ the build and the keys
  const buildStrip = (): HTMLElement => {
    const levels = b.params.growth?.slot_levels ?? [];
    const open = slotsOpen(b, st);
    return h(
      'section',
      { class: 'tree-build' },
      h('div', { class: 'tree-build-head' }, h('span', null, 'Your build'), h('span', { class: 'tree-build-note' }, 'changed at a fire, a camp or in town')),
      h(
        'div',
        { class: 'tree-slots' },
        levels.map((at, i) => {
          const key = build[i];
          const found = key ? treeNode(b, key) : undefined;
          if (found && key) {
            const item = found.node.icon ? b.items[found.node.icon] : undefined;
            return h(
              'button',
              { class: 'tree-slot filled', type: 'button', 'data-slot': String(i), title: found.node.name, onclick: () => { const node = tree.byKey.get(key); if (node) { bringIn(node); touch(key); } } },
              item ? sprite(b, item.sprite, 2) : null,
              h('span', null, found.node.name),
            );
          }
          return h('div', { class: `tree-slot ${i < open ? 'empty' : 'closed'}`, 'data-slot': String(i) }, i < open ? 'Empty' : `Level ${at}`);
        }),
      ),
    );
  };

  const keysBox = (): HTMLElement =>
    h(
      'details',
      { class: 'tree-keys kit-paper', open: memo.keysOpen, ontoggle: (e: Event) => { memo.keysOpen = (e.currentTarget as HTMLDetailsElement).open; } },
      h('summary', null,
        points > 0 ? `Keys · ${points} to spend` : 'Keys',
        h('span', { class: 'tree-key-values' }, ATTRIBUTES.map((attr) =>
          h('span', null, `${attributeName(b, attr)} ${attrAt(b, st, attr)}`),
        )),
      ),
      h(
        'div',
        { class: 'tree-key-list' },
        ATTRIBUTES.map((attr) => {
          const value = attrAt(b, st, attr);
          const full = st.player.attrs[attr] >= ATTRIBUTE_MAX;
          return h(
            'div',
            { class: 'tree-key' },
            h('span', { class: 'tree-key-name' }, attributeName(b, attr)),
            h('span', { class: 'tree-pips', role: 'img', 'aria-label': `${attributeName(b, attr)} ${value} of ${ATTRIBUTE_MAX}` }, Array.from({ length: ATTRIBUTE_MAX }, (_, i) => h('i', { class: i < value ? 'on' : '' }))),
            points > 0 && !full ? h('button', { class: 'btn kit-btn tree-plus', type: 'button', 'aria-label': `Spend a point on ${attributeName(b, attr)}`, onclick: () => void act({ t: 'spend', attr }) }, '+') : null,
          );
        }),
      ),
    );

  const fillPlaque = () => {
    chosen?.remove();
    const node = memo.touched ? tree.byKey.get(memo.touched) : undefined;
    chosen = node ? card(node) : undefined;
    if (chosen && node) {
      if (chosen.querySelector('button')) chosen.tabIndex = 0;
      view.append(chosen);
      positionPlaque(chosen, node);
    }
  };

  // ------------------------------------------------------------ choosing and moving
  const choose = (key: string) => {
    memo.touched = key;
    memo.reveal = false;
    hideHover();
    fillPlaque();
    redraw();
  };
  const touch = (key: string) => {
    memo.keys = false;
    choose(key);
  };

  /** The node nearest in a direction from the chosen one, for the arrow keys. */
  const nearest = (dx: number, dy: number): PlacedNode | undefined => {
    const from = memo.touched ? tree.byKey.get(memo.touched) : undefined;
    if (!from) return firstRoot;
    let best: PlacedNode | undefined;
    let bestScore = Number.POSITIVE_INFINITY;
    for (const p of tree.nodes) {
      if (p === from) continue;
      const ox = p.x - from.x;
      const oy = p.y - from.y;
      const along = ox * dx + oy * dy;
      if (along <= 0.05) continue;
      const score = along + Math.abs(ox * dy - oy * dx) * 2;
      if (score < bestScore) {
        bestScore = score;
        best = p;
      }
    }
    return best;
  };

  const focusNode = (p: PlacedNode) => {
    bringIn(p);
    memo.keys = true;
    choose(p.key);
    draw();
    pool.get(p.key)?.el.focus({ preventScroll: true });
  };

  const DIRS: Record<string, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
  view.addEventListener('keydown', (e) => {
    if (chosen?.contains(e.target as Node)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key;
    let handled = true;
    const dir = DIRS[k];
    if (dir && e.shiftKey) {
      // Shift and an arrow pan the map a quarter of the view, the keys' way across a tree too big for the screen
      cam.x += (dir[0] * vw) / 4 / px();
      cam.y += (dir[1] * vh) / 4 / px();
      redraw();
    } else if (dir) {
      const p = nearest(dir[0], dir[1]);
      if (p) focusNode(p);
    } else if (k === '+' || k === '=') zoomAt(1.25);
    else if (k === '-' || k === '_') zoomAt(0.8);
    else if (k === '0') fit(tree.bounds);
    else if (/^[1-9]$/.test(k) && tree.schools[Number(k) - 1]) fit(tree.schools[Number(k) - 1]!.bounds);
    else if (k === 'l' || k === 'L') learn(memo.touched, true);
    else if (k === 'v' || k === 'V') {
      memo.reveal = !memo.reveal;
      fillPlaque();
    } else if (k === 'Home') {
      cam.x = 0;
      cam.y = 0;
      redraw();
    } else handled = false;
    // the game's own keys (the arrows walk, X closes) stay out of the tree while it has them
    if (handled) {
      e.preventDefault();
      e.stopPropagation();
    }
  });

  view.addEventListener(
    'wheel',
    (e) => {
      if (chosen?.contains(e.target as Node)) return;
      e.preventDefault();
      const r = view.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015)), e.clientX - r.left, e.clientY - r.top);
    },
    { passive: false },
  );
  view.addEventListener('contextmenu', (e) => e.preventDefault());

  // a drag pans, two fingers zoom, a held press shows the number
  const downs = new Map<number, { x: number; y: number }>();
  let moved = 0;
  let pinch: { d: number; zoom: number } | undefined;
  let held: number | undefined;
  const local = (e: PointerEvent) => {
    const r = view.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  view.addEventListener('pointerdown', (e) => {
    if (chosen?.contains(e.target as Node)) return;
    downs.set(e.pointerId, local(e));
    moved = 0;
    suppressClick = false;
    window.clearTimeout(held);
    if (downs.size === 2) {
      const [a, c] = [...downs.values()];
      pinch = { d: Math.hypot(a!.x - c!.x, a!.y - c!.y), zoom: cam.zoom };
      return;
    }
    const key = (e.target as Element).closest?.('[data-node]')?.getAttribute('data-node');
    if (key) {
      held = window.setTimeout(() => {
        if (moved > DRAG_PX || downs.size !== 1) return;
        suppressClick = true;
        memo.touched = key;
        memo.reveal = true;
        fillPlaque();
        redraw();
      }, LONG_PRESS_MS);
    }
  });
  view.addEventListener('pointermove', (e) => {
    const last = downs.get(e.pointerId);
    if (!last) return;
    const now = local(e);
    downs.set(e.pointerId, now);
    if (downs.size === 2 && pinch) {
      const [a, c] = [...downs.values()];
      const d = Math.hypot(a!.x - c!.x, a!.y - c!.y);
      zoomAt(clampZoom((pinch.zoom * d) / Math.max(1, pinch.d)) / cam.zoom, (a!.x + c!.x) / 2, (a!.y + c!.y) / 2);
      suppressClick = true;
      return;
    }
    moved += Math.hypot(now.x - last.x, now.y - last.y);
    if (moved <= DRAG_PX) return;
    if (!view.classList.contains('dragging')) {
      suppressClick = true;
      window.clearTimeout(held);
      view.setPointerCapture?.(e.pointerId);
      view.classList.add('dragging');
      hideHover();
    }
    cam.x -= (now.x - last.x) / px();
    cam.y -= (now.y - last.y) / px();
    redraw();
  });
  const up = (e: PointerEvent) => {
    downs.delete(e.pointerId);
    if (downs.size < 2) pinch = undefined;
    window.clearTimeout(held);
    view.classList.remove('dragging');
    // the click that ends a drag or a held press is not a choice; the next one is
    if (suppressClick) window.setTimeout(() => (suppressClick = false), 0);
  };
  view.addEventListener('pointerup', up);
  view.addEventListener('pointercancel', up);

  // ------------------------------------------------------------ the page
  const wholeTree = button('Whole tree', () => fit(tree.bounds), 'kit-btn tree-fit');
  const zoomOut = button('-', () => zoomAt(0.8), 'kit-btn tree-zoom-out');
  const zoomIn = button('+', () => zoomAt(1.25), 'kit-btn tree-zoom-in');
  zoomOut.setAttribute('aria-label', 'Zoom out');
  zoomIn.setAttribute('aria-label', 'Zoom in');
  const page = h('div', { class: 'tree-page' },
    h('div', { class: 'tree-frame' }, sceneHost, view),
    keysBox(),
    h('div', { class: 'tree-tools' }, wholeTree, zoomOut, zoomIn),
    build.some(Boolean) ? buildStrip() : null,
  );
  fillPlaque();
  view.addEventListener('click', (e) => {
    if (chosen?.contains(e.target as Node) || suppressClick || !memo.touched) return;
    memo.touched = undefined;
    hideHover();
    fillPlaque();
    redraw();
  });

  // the opening view of a phone sets no spoke's name under the zoom buttons: the tree stands that much higher
  const clearTools = () => {
    const tools = page.querySelector('.tree-tools')?.getBoundingClientRect();
    if (!tools) return;
    let lift = 0;
    for (const label of spokeLabels) {
      const r = label.getBoundingClientRect();
      if (boxesMeet({ l: r.left, t: r.top, r: r.right, b: r.bottom }, { l: tools.left, t: tools.top, r: tools.right, b: tools.bottom })) lift = Math.max(lift, r.bottom - tools.top + 6);
    }
    if (!lift) return;
    cam.y += lift / px();
    // now, not on the next frame: the observer runs before this frame is shown, so no frame shows the name under the buttons
    draw();
  };

  // the first look: the whole tree on a computer; on a phone the trunk and the first nodes, at a size a finger can take
  // (its own flag, not vw === 0: a draw the scene asks for may have measured the view before the observer's first call)
  let observed = false;
  const ro = new ResizeObserver(() => {
    if (!view.isConnected) {
      ro.disconnect();
      return;
    }
    const first = !observed;
    observed = true;
    vw = view.clientWidth;
    vh = view.clientHeight;
    if (first && fresh) {
      if (!wide) {
        cam.zoom = 1;
        cam.x = 0;
        cam.y = 0;
      } else fit(tree.bounds);
    }
    run?.resize();
    draw();
    if (first && fresh && !wide) clearTools();
    if (first && memo.keys && memo.touched) pool.get(memo.touched)?.el.focus({ preventScroll: true });
  });
  ro.observe(view);

  // the scene: the race's own, its pictures read from the store when the tree opens; with none the tree is drawn as it always was
  if (sceneKey && sceneHost) {
    view.dataset.scene = sceneKey;
    void loadScene(sceneKey)
      .then((scene) => {
        const go = (tries: number) => {
          if (!view.isConnected) {
            if (tries < 30) requestAnimationFrame(() => go(tries + 1));
            return;
          }
          run = runScene(sceneHost, plateCanvas, effectsCanvas, sparkCanvas, scene, readColours(view).paper);
          view.dataset.sceneReady = sceneKey;
          redraw();
        };
        go(0);
      })
      .catch(() => undefined);
  }
  return page;
}
