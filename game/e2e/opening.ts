/**
 * Plays the whole opening in a real browser, the way a player would: walking
 * tile by tile, the work of one press, dialogue, menus. One race per wake pocket,
 * each under a fixed seed (wakes.ts): the elf on the west bank on a phone screen
 * with touch only (d-pad, A button, taps), the human in the north meadow on a
 * desktop with the keyboard, and the skeleton on the slid bank on a desktop up
 * to the mended bridge. E2E_ONLY=phone|desktop|slid-bank plays one of them; E2E_SKIP=phone
 * plays the others (CI plays the phone run in a job of its own, game/e2e/run.ts).
 *
 *   pnpm build && pnpm e2e [out-dir]
 *   E2E_URL=https://<deployment> pnpm e2e    (play a deployed copy instead)
 *   E2E_VIDEO=<dir> pnpm e2e                (keep every frame, for a video of the run)
 *   E2E_QUERY=rich=none pnpm e2e            (extra query parameters for the game to read)
 *   E2E_UNTIL=bridge pnpm e2e               (stop right after that screenshot, as a pass)
 *   E2E_UNTIL=camp E2E_HOUR=21 pnpm e2e     (and move the game clock before that last shot)
 *
 * Serves game/dist itself, writes screenshots to out-dir (default .scratch/e2e)
 * and exits non-zero on the first step that fails or on any page error.
 */
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Browser, byText, sleep, type Page, type Viewport } from './cdp';
import { DESKTOP, PHONE } from './viewports';
import { openGroundScript } from './open-ground';
import { ART_PX, BODY_BOX, FACE_DISC_RADIUS, FOOT_RADIUS } from '../src/walking';
import { FreeWalk, OPPOSITE, VEC, legsFault, legsNote, type Dir, type LegWalk } from './walk';
import { LUCKY_BOWL, type WakePocket, seedQuery } from './wakes';

const GAME_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(GAME_DIR, 'dist');
const OUT = resolve(process.argv[2] ?? join(GAME_DIR, '..', '.scratch', 'e2e'));
/** In a shop's room (scenes/room.ts): the tile of the counter the keeper stands behind, and the door in the bottom row. */
const COUNTER: readonly [number, number] = [3, 4];
const DOOR_TILE: readonly [number, number] = [2, 8];

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.txt': 'text/plain',
};

function serve(): Promise<{ server: Server; url: string }> {
  return new Promise((ok) => {
    const server = createServer((req, res) => {
      const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0] ?? '/')).replace(/^(\.\.[/\\])+/, '');
      let file = join(DIST, path);
      if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
      if (!file.startsWith(DIST) || !existsSync(file)) {
        res.writeHead(404).end('not found');
        return;
      }
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
      createReadStream(file).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      ok({ server, url: `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}/` });
    });
  });
}

/** Helpers that live in the page, next to the game they read. */
export const IN_PAGE = `
window.__e2eLog = [];
for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'touchstart', 'touchend', 'click']) {
  window.addEventListener(type, (e) => {
    window.__e2eLog.push(type + ' ' + (e.target.className || e.target.tagName) + ' id=' + (e.pointerId ?? '') + ' t=' + Math.round(performance.now()));
    if (window.__e2eLog.length > 40) window.__e2eLog.shift();
  }, true);
}
window.__e2e = (() => {
  const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  const KEY = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };
  const g = () => window.__game;
  const inRect = (x, y, r) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;
  // inside a shop the room scene walks the player on its own tiles; the valley's session waits on the doorstep
  const room = () => { const r = g().world.room; return r && r.ready && !r.leaving ? r : null; };
  // open(x, y, from) asks whether the step from the tile "from" into (x, y) is open: a rock face is crossed only at a crossing (G68), so a
  // search hands on the tile it expands, and with no "from" it is the player's own tile. A shop's room is one level and takes no such tile.
  const walker = () => {
    const r = room(), s = g().session, w = g().world;
    return r ? { pos: r.pos, facing: r.facing, moving: r.moving, open: (x, y) => r.canWalk(x, y) }
      : { pos: s.pos, facing: s.facing, moving: !!w.body.moving, open: (x, y, from) => w.canWalk(s, x, y, from) };
  };
  // The shortest walk to a tile from which a tile of rect is the one in front. canWalk(x, y, from) says whether the step from the tile "from"
  // into (x, y) is open; every step is asked from the tile the search leaves, and a goal tile on its own (from = itself). The walk ends where
  // the last turn can be made (FreeWalk.turnTo): into a closed tile the held input only turns the body, onto an open one (a dig spot is one)
  // the body steps back and returns, which takes the tile behind. A goal with neither would throw, so it is taken only when no walk reaches another.
  // Each of "lands" (footLands) also asks that the feet can pass between two tiles, and prices a tight way; when no such walk is found the tiles alone answer, as before.
  const search = (rect, pos, canWalk, lands = []) => {
    const goals = new Map(), turns = new Map();
    for (let x = rect.x; x < rect.x + rect.w; x++) for (let y = rect.y; y < rect.y + rect.h; y++) {
      for (const [d, [dx, dy]] of Object.entries(DIRS)) {
        const sx = x - dx, sy = y - dy;
        if (inRect(sx, sy, rect)) continue;
        const here = sx === pos[0] && sy === pos[1];
        if (!here && !canWalk(sx, sy, [sx, sy])) continue;
        goals.set(sx + ',' + sy, d);
        if (!canWalk(x, y, [sx, sy]) || canWalk(sx - dx, sy - dy, [sx, sy])) turns.set(sx + ',' + sy, d);
      }
    }
    // the cheapest walk: a step costs 1, and more where the way is tight; at equal price the first found, so without a land it is the shortest walk
    const reach = (ends, land) => {
      const prev = new Map(), price = new Map(), rows = [];
      const offer = (x, y, piece, cost, from) => {
        const k = x + ',' + y + ',' + piece;
        if (price.has(k) && price.get(k) <= cost) return;
        price.set(k, cost);
        prev.set(k, from);
        (rows[cost] = rows[cost] || []).push([x, y, piece]);
      };
      for (const [piece, cost] of land ? land.start(pos) : [[0, 0]]) offer(pos[0], pos[1], piece, cost, null);
      for (let cost = 0; cost < rows.length; cost++) for (const [x, y, piece] of rows[cost] || []) {
        const k = x + ',' + y + ',' + piece, tile = x + ',' + y;
        if (price.get(k) < cost) continue;
        if (ends.has(tile)) {
          const path = [];
          for (let cur = prev.get(k); cur; cur = prev.get(cur[0])) if (cur[1]) path.unshift(cur[1]);
          return { path, face: ends.get(tile), goal: [x, y] };
        }
        for (const [d, [dx, dy]] of Object.entries(DIRS)) {
          const nx = x + dx, ny = y + dy;
          if (!canWalk(nx, ny, [x, y])) continue;
          // a walk to a place does not lead through it: the place would answer on the way
          if (land && inRect(nx, ny, rect) && !inRect(x, y, rect)) continue;
          for (const [np, more] of land ? land.next(x, y, piece, dx, dy) : [[0, 1]]) offer(nx, ny, np, cost + more, [k, d]);
        }
        if (land) for (const [np, more] of land.within(x, y, piece)) offer(x, y, np, cost + more, [k, null]);
      }
      return null;
    };
    // a goal she can turn on, by any ground, before one she cannot: there the walk's last turn would throw
    for (const ends of [turns, goals]) {
      for (const land of lands) {
        const found = reach(ends, land);
        if (found) return found;
      }
      const tiles = reach(ends);
      // the walk may lead through a drawn wall: said, so a red run shows it
      if (tiles && lands.length) tiles.byTiles = true;
      if (tiles) return tiles;
    }
    return null;
  };
  // Where the painted land's foot lines let the feet stand. A wall drawn on the plate stops the feet and shuts no tile, and one that runs through
  // the middle of a tile leaves it in two pieces (the ruined hall's north wall in row 8: the plan went from 26,8 straight down to 26,9, through it). Each tile is
  // read at 16 x 16 points, by the walker's own rule (walking.ts boxFree: a round foot against the lines, the body's box against closed tiles), and its joined points are one piece.
  // "spare" is the room (art px) the feet must have on every side, "room" how many points a side the free ground must be broad inside one tile. A held key has no aim finer than a tile, so the way
  // asked for first is 6 px clear on each side and 3 points (12 px) broad all along: at 18,8 the dead tree leaves only a thread along the tile's edge, the plan went down there, and the held key
  // slid from one side of the tree to the other for ten seconds (the night walk to the threshold, 22.12).
  // Where no such lane leads all the way, the second land has the tighter readings too, each step in them dear, so the walk is tight only where it must be.
  // None in a shop and on the pixel ground, which have no such lines.
  const footLands = () => {
    const painted = g().painted;
    if (room() || !painted || typeof g().world.kitFeet !== 'function') return [];
    const wide = footPieces(6, 3);
    return [priced([wide], [0]), priced([wide, footPieces(2), footPieces(0)], [0, 6, 60])];
  };
  // One land of several readings of the same ground, the roomiest first: "dear" is what a step in each costs over the 1 of any step.
  const priced = (reads, dear) => {
    // a piece is named by its reading and its number in it
    const name = (level, piece) => level * 1000 + piece;
    return {
      start: (pos) => reads.map((r, l) => [name(l, r.start(pos)), dear[l], r.start(pos)]).filter((q) => q[2] >= 0),
      next: (x, y, id, dx, dy) => {
        const l = Math.floor(id / 1000);
        return reads[l].next(x, y, id % 1000, dx, dy).map((p) => [name(l, p), 1 + dear[l]]);
      },
      // the same ground read with more room, or with less, on the tile she stands on
      within: (x, y, id) => {
        const l = Math.floor(id / 1000), mine = reads[l].piecesOf(x, y), found = new Map();
        reads.forEach((r, m) => {
          if (m !== l) r.piecesOf(x, y).forEach((p, i) => { if (p >= 0 && mine[i] === id % 1000) found.set(name(m, p), m > l ? dear[m] : 0); });
        });
        return [...found];
      },
    };
  };
  const footPieces = (spare, room = 1) => {
    const w = g().world, painted = g().painted;
    const N = 16, STEP = ${ART_PX} / N, near = new Map(), tiles = new Map();
    for (const q of w.kitFeet(g().session, painted.trunkDiscs) || []) {
      const far = q.r + ${FOOT_RADIUS} + ${BODY_BOX.w} + spare;
      for (let x = Math.floor((q.x - far) / ${ART_PX}); x <= Math.floor((q.x + far) / ${ART_PX}); x++) for (let y = Math.floor((q.y - far) / ${ART_PX}); y <= Math.floor((q.y + far) / ${ART_PX}); y++) {
        const k = x + ',' + y;
        if (near.has(k)) near.get(k).push(q); else near.set(k, [q]);
      }
    }
    const hits = (px, py, q) => q.r === ${FACE_DISC_RADIUS}
      ? Math.hypot(Math.max(0, Math.abs(px - q.x) - ${BODY_BOX.w / 2}), Math.max(0, Math.abs(py - q.y) - ${BODY_BOX.h / 2})) < q.r + spare
      : Math.hypot(px - q.x, py - q.y) < q.r + ${FOOT_RADIUS} + spare;
    const asked = new Map();
    const open = (x, y, fx, fy) => {
      const k = x + ',' + y + ',' + fx + ',' + fy;
      if (!asked.has(k)) asked.set(k, walker().open(x, y, [fx, fy]));
      return asked.get(k);
    };
    const halfW = ${BODY_BOX.w / 2} + spare, halfH = ${BODY_BOX.h / 2} + spare;
    const boxOpen = (px, py) => {
      const left = Math.floor((px - halfW) / ${ART_PX}), top = Math.floor((py - halfH) / ${ART_PX});
      for (let x = left; x * ${ART_PX} < px + halfW; x++) for (let y = top; y * ${ART_PX} < py + halfH; y++) {
        if (!open(x, y, x, y) || (x > left && !open(x, y, x - 1, y)) || (y > top && !open(x, y, x, y - 1))) return false;
      }
      return true;
    };
    // open ground all round, no step refused: the body's box meets nothing anywhere on the tile, so its points need no look each
    const plain = (x, y) => {
      for (let i = x - 1; i <= x + 1; i++) for (let j = y - 1; j <= y + 1; j++) {
        if (!open(i, j, i, j) || (i >= x && !open(i, j, i - 1, j)) || (j >= y && !open(i, j, i, j - 1))) return false;
      }
      return true;
    };
    // the piece of each point of a tile: -1 where the feet cannot stand
    const piecesOf = (x, y) => {
      const k = x + ',' + y;
      if (tiles.has(k)) return tiles.get(k);
      const discs = near.get(k) || [], of = new Array(N * N).fill(-1);
      if (discs.length === 0 && plain(x, y)) {
        tiles.set(k, of.fill(0));
        return of;
      }
      const stands = of.map((_, i) => {
        const px = x * ${ART_PX} + (i % N + 0.5) * STEP, py = y * ${ART_PX} + (Math.floor(i / N) + 0.5) * STEP;
        return boxOpen(px, py) && !discs.some((q) => hits(px, py, q));
      });
      // only what lies in a free square of "room" points a side, all of it in this tile: a held key cannot follow a thread of ground along a tile's edge
      const free = room === 1 || stands.every(Boolean) ? stands : new Array(N * N).fill(false);
      if (free !== stands) for (let i = 0; i < N * N; i++) {
        if (i % N > N - room || i >= N * (N - room + 1)) continue;
        let whole = true;
        for (let k = 0; whole && k < room * room; k++) whole = stands[i + Math.floor(k / room) * N + k % room];
        for (let k = 0; whole && k < room * room; k++) free[i + Math.floor(k / room) * N + k % room] = true;
      }
      let count = 0;
      for (let i = 0; i < N * N; i++) {
        if (!free[i] || of[i] >= 0) continue;
        of[i] = count;
        for (const todo = [i]; todo.length;) {
          const at = todo.pop(), cx = at % N, cy = Math.floor(at / N);
          for (const [dx, dy] of Object.values(DIRS)) {
            const mx = cx + dx, my = cy + dy, to = my * N + mx;
            if (mx < 0 || my < 0 || mx >= N || my >= N || !free[to] || of[to] >= 0) continue;
            of[to] = count;
            todo.push(to);
          }
        }
        count++;
      }
      tiles.set(k, of);
      return of;
    };
    return {
      piecesOf,
      // the piece the feet stand in: the free point nearest to them, no further than a wall is thick to the round foot (its far side is 26 px away); -1 for none
      start(pos) {
        const of = piecesOf(pos[0], pos[1]), fx = w.body.x - pos[0] * ${ART_PX}, fy = w.body.y - pos[1] * ${ART_PX};
        let best = -1, least = 12 + spare;
        of.forEach((p, i) => {
          const d = Math.hypot((i % N + 0.5) * STEP - fx, (Math.floor(i / N) + 0.5) * STEP - fy);
          if (p >= 0 && d < least) { least = d; best = p; }
        });
        return best;
      },
      // the pieces of the next tile that touch this one across the edge between them, over "room" points side by side: two lanes that meet in one point leave no lane
      next(x, y, piece, dx, dy) {
        const a = piecesOf(x, y), b = piecesOf(x + dx, y + dy), found = new Set();
        for (let i = 0, run = 0, last = -1; i < N; i++) {
          const from = dx ? i * N + (dx > 0 ? N - 1 : 0) : (dy > 0 ? N - 1 : 0) * N + i;
          const to = dx ? i * N + (dx > 0 ? 0 : N - 1) : (dy > 0 ? 0 : N - 1) * N + i;
          const p = a[from] === piece ? b[to] : -1;
          run = p >= 0 && p === last ? run + 1 : 1;
          last = p;
          if (p >= 0 && run >= room) found.add(p);
        }
        return [...found];
      },
    };
  };
  return {
    state() {
      const s = g().session, w = g().world, me = walker(), p = document.querySelector('.prompt');
      // a door under way (the fade out, the room building, the fade back) counts as a step in progress
      const door = !!w.entering || !!(w.room && (!w.room.ready || w.room.leaving));
      return { pos: [...me.pos], facing: me.facing, busy: s.busy, moving: me.moving || door, blocking: g().ui.blocking,
        inside: !!room(), prompt: p && !p.hidden ? p.textContent.slice(1).trim() : '' };
    },
    open(x, y, from) { return walker().open(x, y, from); },
    player() { return g().session.state.player; },
    /** The valley's day number as the kernel last counted it (1 from the wake to the first dawn). */
    day() { return g().session.state.player.day?.n ?? 1; },
    hour() {
      // tick 0 is noon (the kernel's hourOf)
      const s = g().session, day = g().bundle.params.day_length_ms;
      return Math.floor((((s.tick + Math.floor(day / 2)) % day) * 24) / day);
    },
    /** Moves the game clock forward to that hour of the day, for a dusk or night screenshot. */
    setHour(h) {
      const s = g().session, day = g().bundle.params.day_length_ms, q = Math.floor(day / 2);
      let t = s.tick - ((s.tick + q) % day) + Math.round((h / 24) * day);
      if (t < s.tick) t += day;
      window.__pays?.jumps.push({ from: s.tick, to: t });
      s.tick = t;
    },
    /**
     * Criterion 8 (OPENING_REVIEW): writes down every pay with the play clock (the session tick, in ms): a coin or an item gained,
     * a task changed, a place mended or a recipe learned, a box opened. A jump of the clock (setHour) is not a pay: it is kept
     * apart, and the time it skips counts as waiting.
     */
    paysOn() {
      const gen = (window.__paysGen = (window.__paysGen ?? 0) + 1);
      const rec = (window.__pays = { list: [{ t: g().session.tick, k: 'wake' }], jumps: [] });
      let prev = null, boxed = false;
      const frame = () => {
        if (window.__paysGen !== gen) return;
        const s = g().session, p = s.state.player;
        const mark = (k) => rec.list.push({ t: s.tick, k });
        const now = { gold: p.gold, bag: { ...p.bag }, quests: { ...p.quests }, n: p.restored.length + p.recipes.length + p.solved.length + p.visited.length };
        if (prev) {
          if (now.gold > prev.gold) mark('gold');
          for (const [k, v] of Object.entries(now.bag)) if (v > (prev.bag[k] ?? 0)) mark('bag ' + k);
          for (const [k, v] of Object.entries(now.quests)) if (prev.quests[k] !== v) mark('quest ' + k + ' ' + v);
          if (now.n > prev.n) mark('place or recipe');
        }
        const box = !!document.querySelector('.dialog');
        if (box && !boxed) mark('box');
        boxed = box;
        prev = now;
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
      return true;
    },
    paysOff() {
      window.__paysGen = (window.__paysGen ?? 0) + 1;
      return { ...window.__pays, end: g().session.tick };
    },
    slot(id) { return g().bundle.map.slots.find((s) => s.id === id); },
    prop(id) { const p = g().bundle.map.props.find((x) => x.id === id); return p && { x: p.x, y: p.y, w: p.w, h: p.h }; },
    /** True while the task glint stands over the tile; with no motion (?rich=none) nothing glints, so nothing to wait for. */
    glint(x, y) { return !g().rich?.motion || JSON.parse(g().world.glintKey || '[]').some((t) => t.x === x && t.y === y); },
    nodes(source) {
      const s = g().session;
      return Object.entries(g().bundle.instances).filter(([, i]) => i.source === source)
        .map(([id, i]) => ({ id, x: i.x, y: i.y, ready: (s.state.nodes[id]?.readyAt ?? 0) <= s.tick }));
    },
    /** Shortest walk to a tile from which a tile of rect is the one in front; each step is asked from the tile it leaves, so a rock face is crossed only at a crossing (G68). "tiles": by tiles alone, cheap enough for a recorder's window, whose walk makes its own way round the feet (valley-walk.ts leg). */
    plan(rect, tiles = false) {
      const me = walker();
      return search(rect, me.pos, (x, y, from) => me.open(x, y, from), tiles ? [] : footLands());
    },
    /** Whether a walk from here can stand on a tile of rect (plan's walk only reaches a tile facing it, which open ground beside a shut place has). */
    reaches(rect) {
      const me = walker();
      const seen = new Set([me.pos[0] + ',' + me.pos[1]]);
      const queue = [[me.pos[0], me.pos[1]]];
      for (let i = 0; i < queue.length; i++) {
        const [x, y] = queue[i];
        if (inRect(x, y, rect)) return true;
        for (const [dx, dy] of Object.values(DIRS)) {
          const nx = x + dx, ny = y + dy;
          if (seen.has(nx + ',' + ny) || !me.open(nx, ny, [x, y])) continue;
          seen.add(nx + ',' + ny);
          queue.push([nx, ny]);
        }
      }
      return false;
    },
    /**
     * What shuts the way to rect when plan finds none: a plant, stone or log that is ready stands in the way as a wall does, and its tile opens
     * once it is taken. The shortest walk that may pass ready nodes, and the first node on it ({ id, source, x, y }); null when no walk of
     * that kind gets there either, and inside a shop.
     */
    blocker(rect) {
      if (room()) return null;
      const s = g().session, w = g().world, b = g().bundle;
      // the same player with every node taken: the one thing this search forgets
      const taken = { pos: s.pos, tick: s.tick, state: { ...s.state, nodes: Object.fromEntries(Object.keys(b.instances).map((id) => [id, { readyAt: Infinity, draws: 0 }])) } };
      const found = search(rect, s.pos, (x, y, from) => w.canWalk(taken, x, y, from));
      if (!found) return null;
      let at = [s.pos[0], s.pos[1]];
      for (const d of found.path) {
        const from = at;
        at = [at[0] + DIRS[d][0], at[1] + DIRS[d][1]];
        if (w.canWalk(s, at[0], at[1], from)) continue;
        const hit = Object.entries(b.instances).find(([, i]) => i.kind === 'resource' && i.x === at[0] && i.y === at[1]);
        if (hit) return { id: hit[0], source: hit[1].source, x: at[0], y: at[1] };
      }
      return null;
    },
    /** What the player's sprite shows: the sheet, the frame, whether it is mirrored, and whether a step is under way. */
    look() {
      const w = g().world, p = w.player;
      return { key: p.texture.key, frame: Number(p.frame.name), flip: p.flipX, moving: !!w.body.moving, x: p.x, y: p.y };
    },
    /** Starts or stops writing down what the player's sprite shows at every frame. */
    watchLook(on) {
      window.__lookGen = (window.__lookGen ?? 0) + 1;
      const gen = window.__lookGen;
      if (!on) return window.__looks ?? [];
      window.__looks = [];
      const tick = () => {
        if (window.__lookGen !== gen) return;
        window.__looks.push(this.look());
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      return [];
    },
    working() { return g().world.working; },
    soundState() {
      return g().sound ? g().sound.state() : null;
    },
    soundLevel() {
      return g().sound.level();
    },
    setMuted(muted) {
      g().sound.setMuted(muted);
    },
    sfx(id) {
      g().sound.sfx(id);
    },
    dialog() {
      const d = document.querySelector('.dialog');
      if (!d) return null;
      const o = d.querySelector('.dialog-options');
      return { text: d.querySelector('.dialog-text')?.textContent ?? '',
        typed: !d.querySelector('.dialog-arrow')?.hidden || !!(o && !o.hidden),
        options: o && !o.hidden ? [...o.querySelectorAll('button')].map((b) => b.textContent) : [] };
    },
  };
})();
true`;


interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface State {
  pos: [number, number];
  facing: Dir;
  busy: boolean;
  moving: boolean;
  blocking: boolean;
  prompt: string;
  inside: boolean;
}
interface SoundSnap {
  unlocked: boolean;
  muted: boolean;
  asked: Record<string, number>;
  counts: Record<string, number>;
  beds: Record<string, number>;
}

interface Plan {
  path: Dir[];
  face: Dir;
  goal: [number, number];
  /** the painted land's foot lines leave no way, so the tiles alone gave this one */
  byTiles?: boolean;
}
/** A ready plant, stone or log that shuts the way (__e2e.blocker). */
interface Blocker {
  id: string;
  source: string;
  x: number;
  y: number;
}

/** Thrown by snap() right after the screenshot E2E_UNTIL names: the run ends there, as a pass. */
class Stop extends Error {}

/** Where the phone's opening stops on the pixel ground (CI, `VITE_PAINTED_GROUND=off`): the last step that passes there reliably. */
const PIXEL_GROUND_END = 'the bridge mended and the four walk cycles';

/** One player, on one device. */
class Player {
  private shot = 0;
  /** how many A presses talkThrough made while a dialogue was open */
  talkPresses = 0;
  /** the free walk: the input is held until the feet stand on a tile, not pressed a tile at a time (NEXT 22 d) */
  private readonly walk: FreeWalk;
  constructor(
    readonly page: Page,
    readonly touch: boolean,
    readonly name: string,
  ) {
    this.walk = new FreeWalk(page, touch);
  }

  state(): Promise<State> {
    return this.page.eval<State>('__e2e.state()');
  }

  sound(): Promise<SoundSnap> {
    return this.page.eval<SoundSnap>('__e2e.soundState()');
  }

  /** Waits (the beds follow the player every quarter second) until a bed's level meets a test, and returns all levels. */
  async bedWhen(bed: 'fire' | 'stream' | 'dread', test: (level: number) => boolean, what: string): Promise<Record<string, number>> {
    const end = Date.now() + 8000;
    for (;;) {
      const { beds } = await this.sound();
      if (test(beds[bed] ?? 0)) return beds;
      if (Date.now() > end) throw new Error(`timed out waiting for ${what}: beds ${JSON.stringify(beds)}`);
      await sleep(100);
    }
  }

  bag(item: string): Promise<number> {
    return this.page.eval<number>(`__e2e.player().bag[${JSON.stringify(item)}] ?? 0`);
  }

  /** The small cells one footprint of an item takes (its size, 2 x 2 when the content names none): the room a new kind of thing needs. */
  cellsOf(item: string): Promise<number> {
    return this.page.eval<number>(`(() => { const [w, h] = __game.bundle.items[${JSON.stringify(item)}]?.size ?? [2, 2]; return w * h; })()`);
  }

  /** The bag's free places as the HUD's chip shows them ("used / places", counted in small cells). */
  async bagRoom(): Promise<{ free: number; text: string }> {
    const text = await this.page.eval<string>(`document.querySelector('[data-load] .load-count')?.textContent ?? ''`);
    const [used, places] = text.split('/').map((n) => Number(n.trim()));
    if (!Number.isFinite(used) || !Number.isFinite(places)) throw new Error(`the bag's count could not be read from the HUD: "${text}"`);
    return { free: places! - used!, text };
  }

  /**
   * Makes room the way a player does, through the bag window: puts pottery shards down, one press each, until `need` small cells are
   * free (`cellsOf` gives a thing's footprint) (a dig for a whole bowl can leave seven of them, and the grove's mushrooms then have no place: the phone run on a GPU, 19.12).
   * No state is edited; with nothing to put down the run says so.
   */
  async makeRoom(need: number, what: string, junkList: string[] = ['core/pottery-shard']): Promise<void> {
    if ((await this.bagRoom()).free >= need) return;
    if (this.touch) await this.page.tap('.tbtn.bag');
    else await this.page.press('KeyI');
    try {
      for (let drops = 0; (await this.bagRoom()).free < need; drops++) {
        let junk = junkList[0]!;
        for (const j of junkList) if ((await this.bag(j)) > 0) { junk = j; break; }
        const have = await this.bag(junk);
        if (have < 1 || drops > 40) throw new Error(`no room for ${what} (bag ${(await this.bagRoom()).text}) and nothing of ${junkList.join(', ')} to put down: ${JSON.stringify(await this.page.eval('__e2e.player().bag'))}`);
        await this.page.tap(`.bw-item[data-item="${junk}"]`);
        await this.page.tapWhere(`document.querySelector('[data-drop="${junk}"]')`, 'Put down');
        await this.page.waitFor(`(__e2e.player().bag[${JSON.stringify(junk)}] ?? 0) < ${have}`, 'a shard put down', 5000);
      }
    } finally {
      // the window closes with its own tab on the phone (the controls lie under it: stones.ts does the same), with Escape on the keyboard; the walk must not start under an open window
      if (this.touch) await this.page.tap('.window-menu .window-entry', 'Gear');
      else await this.page.press('Escape');
      await this.page.waitFor(`!document.querySelector('#ui > .layer')`, 'the bag window to close', 5000);
    }
    console.log(`[${this.name}] made room for ${what}: bag ${(await this.bagRoom()).text}`);
  }

  private levelUpSeen = false;

  async snap(label: string): Promise<void> {
    this.shot++;
    const last = process.env.E2E_UNTIL === label;
    if (last && process.env.E2E_HOUR) {
      // E2E_HOUR=<h> with E2E_UNTIL: the clock moves before the last screenshot (dusk, night)
      await this.page.eval(`__e2e.setHour(${Number(process.env.E2E_HOUR)})`);
      await sleep(900);
    }
    await this.page.screenshot(join(OUT, `${this.name}-${String(this.shot).padStart(2, '0')}-${label}.png`));
    // E2E_UNTIL=<label> ends the run right after that screenshot, as a pass
    if (last) throw new Stop(label);
  }

  /** when the last A press went out (Date.now()), 0 before the first: `expectWorking` reports the gap from the walk's lift to it */
  private pressedAt = 0;

  /** The A button: Enter on a keyboard, the round A on a phone. */
  async a(): Promise<void> {
    await this.settle();
    // the walk's finger comes off first, so the press acts on the tile the walk stopped at and faces (walk.ts `lift`)
    this.walk.liftedAt = 0; // a lift of an earlier walk is not this press's
    await this.walk.lift();
    this.pressedAt = Date.now();
    if (this.touch) await this.page.tap('.tbtn.a');
    else await this.page.press('Enter');
  }

  /**
   * One tile in a direction, or just a turn when the way is blocked, holding the input until the feet stand on
   * the tile and letting go there (NEXT 22 d). True when the player moved.
   */
  async step(dir: Dir): Promise<boolean> {
    await this.settle();
    const before = await this.state();
    const want: [number, number] = [before.pos[0] + VEC[dir][0], before.pos[1] + VEC[dir][1]];
    const open = await this.page.eval<boolean>(`__e2e.open(${want[0]}, ${want[1]})`);
    if (!open) {
      // toward a wall the player does not yet face, the held input only turns it
      await this.walk.turnTo(dir, before.pos, `the ${dir} way out of ${before.pos.join(',')}`);
      return false;
    }
    // a box can open by itself under a walk (the night's warning): it holds the body where it stands, so it
    // is tapped away and the step taken again, twice at most; a box that is the test's own stops the step
    for (let attempt = 0; attempt < 3; attempt++) {
      await this.walk.holdTo(want, `the ${dir} tile from ${(await this.state()).pos.join(',')}`);
      const after = (await this.state()).pos;
      if (after[0] !== before.pos[0] || after[1] !== before.pos[1]) return true;
      // the lantern warning is read where dark finds the player (pastDusk), not tapped away unread
      if (await this.lanternOpen()) {
        await this.readLantern(`the ${dir} tile from ${before.pos.join(',')}`);
        continue;
      }
      if (!(await this.walk.closeBox())) return false;
    }
    return false;
  }

  private async planTo(rect: Rect, what: string): Promise<Plan> {
    for (let cleared = 0; ; cleared++) {
      const plan = await this.page.eval<Plan | null>(`__e2e.plan(${JSON.stringify(rect)})`);
      if (plan?.byTiles) console.log(`[${this.name}] the way to ${what} is planned by tiles: no way by the feet was found`);
      if (plan) return plan;
      // a ready plant, stone or log stands in the way as a wall does and opens its tile once it is taken (the road to the collapsed hall
      // runs down the east side of the night ruins past the lone log at 45,25): the player takes what shuts the road, as a player does
      const block = cleared < 3 ? await this.page.eval<Blocker | null>(`__e2e.blocker(${JSON.stringify(rect)})`) : null;
      if (!block) throw new Error(`no way to reach ${what}`);
      await this.clear(block);
    }
  }

  /** Takes the one node that shuts the way, walking up to it as `gather` does; a log or tree is felled, anything else gathered or mined. */
  private async clear(node: Blocker): Promise<void> {
    const deadline = Date.now() + 150_000;
    while (Date.now() < deadline) {
      const now = (await this.page.eval<{ id: string; ready: boolean }[]>(`__e2e.nodes(${JSON.stringify(node.source)})`)).find((n) => n.id === node.id);
      if (!now?.ready) {
        console.log(`[${this.name}] took ${node.id} at ${node.x},${node.y}: it stood in the way`);
        return;
      }
      await this.walkTo({ x: node.x, y: node.y, w: 1, h: 1 }, node.id);
      await this.expectPrompt(/^(Fell tree|Gather |Mine )/, node.id);
      await this.a();
      // every work runs by itself after the press, to the node's end
      await this.watchWork(node.id);
      await this.idle(`taking ${node.id}`);
    }
    throw new Error(`${node.id} at ${node.x},${node.y} still stands in the way`);
  }

  /** Walks a planned path; false at the first step that does not move the player. */
  private async follow(path: Dir[]): Promise<boolean> {
    // the tiles the plan named, counted from where the walk starts: the body holds toward a tile, not a distance
    let at = (await this.state()).pos;
    for (const d of path) {
      const next: [number, number] = [at[0] + VEC[d][0], at[1] + VEC[d][1]];
      const open = await this.page.eval<boolean>(`__e2e.open(${next[0]}, ${next[1]})`);
      if (!open) return false;
      await this.walk.roundTo(next, `the ${d} tile of the way`);
      const now = (await this.state()).pos;
      if (now[0] !== next[0] || now[1] !== next[1]) return false;
      at = next;
    }
    return true;
  }

  async walkTo(rect: Rect, what: string): Promise<void> {
    // a plan is the way as it stands when the walk starts: a bush or stone that grows back on it
    // closes it (picked bell bushes return after 90 s, mid-walk when frames are slow), so a step
    // that does not move the player plans again from where they stand, three times at most
    let plan = await this.planTo(rect, what);
    for (let again = 0; !(await this.follow(plan.path)) && again < 3; again++) plan = await this.planTo(rect, what);
    const at = await this.state();
    if (at.pos.join(',') !== plan.goal.join(',')) throw new Error(`walking to ${what} ended at ${at.pos.join(',')}, not ${plan.goal.join(',')}`);
    // the action reads the tile in front of the feet, so the last turn faces what was walked to
    if (at.facing !== plan.face) await this.walk.turnTo(plan.face, plan.goal, what);
  }

  /** the lantern warning's lines, once dark has found the player on the way (pastDusk) */
  lantern: string[] = [];

  /**
   * Runs a step of the run that can meet 20:00. The game clock runs while the run plays, so a slow
   * machine can meet dark on the road: the lantern warning (G31) then opens and holds every step
   * (CI, 22.10). It is read where dark finds the player, as a player would, and the step runs again;
   * once only, and only that box at a dark hour: any other dialog, or a failure for another reason,
   * throws as it was.
   */
  async pastDusk(what: string, act: () => Promise<void>): Promise<void> {
    for (let readOnRoad = false; ; readOnRoad = true) {
      try {
        await act();
        return;
      } catch (err) {
        if (readOnRoad || !(await this.lanternOpen())) throw err;
        await this.readLantern(what);
      }
    }
  }

  /**
   * Whether the box open now is the lantern warning, at a dark hour (G31). The box types its line out, and a
   * held walk (NEXT 22 d) gives up on the tile the moment the box stops the feet, so the line is first let finish:
   * read half typed ("Dark. Your lan"), the warning was taken for another box (CI, 23.10).
   */
  private async lanternOpen(): Promise<boolean> {
    let text = '';
    for (let i = 0; i < 30; i++) {
      const now = await this.page.eval<string | null>('__e2e.dialog()?.text ?? null');
      if (now === null) return false;
      if (now === text && now !== '') break;
      text = now;
      await sleep(150);
    }
    return text.includes('lantern is lit') && (await this.page.eval<boolean>('__e2e.hour() >= 20 || __e2e.hour() < 5'));
  }

  /**
   * Reads the lantern warning where dark found the player, as a player would, and keeps its lines for the
   * arch's check. A held walk (NEXT 22 d) meets it inside a step, where any other box that opened by itself
   * is tapped away; this one is read, so the night's one warning is never lost on the road.
   */
  private async readLantern(what: string): Promise<void> {
    this.lantern = await this.talkThrough();
    await this.idle('the lantern warning');
    console.log(`[${this.name}] dark came on the way to ${what}, at ${(await this.state()).pos.join(',')}: the lantern warning was read there`);
  }

  /** walkTo for a walk that can meet 20:00 on the road (pastDusk). */
  walkPastDusk(rect: Rect, what: string): Promise<void> {
    return this.pastDusk(what, () => this.walkTo(rect, what));
  }

  /**
   * Into a shop through its door, from the step in front of it: pushing up into the door, or the A button on the
   * "Enter" prompt. Then up the runner to the counter, where the keeper can be talked to across it.
   */
  async enterShop(door: readonly [number, number], how: 'walk' | 'a'): Promise<void> {
    const step: [number, number] = [door[0], door[1] + 1];
    // already inside (a dusk warning read on the way ran this step again): only the counter is left
    if (!(await this.state()).inside) {
      if (how === 'a') {
        // the A button's way: onto the step, then a tap toward the door, so that she stands facing it with no input held. The step in a town
        // wall can be reached only from the side, and a turn held until the facing arrives walks her in (world.ts, "pushing up into a shop's
        // door"): the old route held it, on the painted town, where the phone's walk comes to the step from the side
        await this.walkTo({ x: step[0], y: step[1], w: 1, h: 1 }, 'the step in front of the shop door');
        if ((await this.state()).pos.join(',') !== step.join(',')) await this.walk.holdTo(step, 'the shop step');
        await this.walk.tapTurn('up', 'the shop door');
        const at = (await this.state()).pos;
        if (at.join(',') !== step.join(',')) throw new Error(`the shop step is ${step.join(',')}, but the walk ended at ${at.join(',')}`);
        try {
          await this.expectPrompt(/^Enter /, 'the shop door');
        } catch (err) {
          const now = await this.page
            .eval<unknown>(`(() => { const s = __e2e.state(); return { pos: s.pos, facing: s.facing, inside: s.inside, entering: !!__game.world.entering, room: !!__game.world.room, moving: s.moving }; })()`)
            .catch(() => 'nothing (the page could not be read)');
          throw new Error(`${(err as Error).message}; the page held ${JSON.stringify(now)}`, { cause: err });
        }
        await this.a();
      } else {
        // the step in front of the door is the one tile from which the door is the tile ahead
        await this.walkTo({ x: door[0], y: door[1], w: 1, h: 1 }, 'the shop door');
        // a door whose sides are open ground (the painted town) can be reached from beside it: a player then steps
        // onto the step in front and faces the door
        if ((await this.state()).pos.join(',') !== step.join(',')) await this.walk.turnTo('up', step, 'the shop door');
        const at = (await this.state()).pos;
        if (at.join(',') !== step.join(',')) throw new Error(`the shop step is ${step.join(',')}, but the walk ended at ${at.join(',')}`);
        await this.walk.pushUntil('up', '!!(__game.world.entering || __game.world.room)', 'the door to open');
      }
      await this.page.waitFor('__e2e.state().inside && !__e2e.state().moving', 'the room to open', 5000);
      await sleep(300); // the room fades in
    }
    await this.walkTo({ x: COUNTER[0], y: COUNTER[1], w: 1, h: 1 }, 'the counter');
    // the prompt follows the feet by a frame: an A pressed before it shows finds nothing to talk to
    await this.expectPrompt(/^Talk to /, 'the keeper across the counter');
  }

  /** Back down the runner and out through the door, which puts the valley back on the doorstep. */
  async leaveShop(): Promise<void> {
    // the tile above the door is the last one inside the room that is not the door itself
    await this.walkTo({ x: DOOR_TILE[0], y: DOOR_TILE[1], w: 1, h: 1 }, 'the door');
    // the door has open floor beside it, so the walk may end there with the door at the side (3,8 on the desktop): the push down needs the tile above
    const above: [number, number] = [DOOR_TILE[0], DOOR_TILE[1] - 1];
    if ((await this.state()).pos.join(',') !== above.join(',')) await this.walk.holdTo(above, 'the tile above the door');
    await this.walk.pushUntil('down', '!!(__game.world.room && __game.world.room.leaving) || !__game.world.room', 'the door to open');
    await this.page.waitFor('!__game.world.room && !__e2e.state().moving', 'the valley to come back', 5000);
    await this.idle('leaving the shop');
  }

  async expectPrompt(pattern: RegExp, what: string): Promise<void> {
    const st = await this.page.waitFor<State>(`(() => { const s = __e2e.state(); return s.prompt ? s : null; })()`, `a prompt for ${what}`, 3000);
    if (!pattern.test(st.prompt)) throw new Error(`expected a prompt like ${pattern} for ${what}, got "${st.prompt}"`);
  }

  /**
   * Reads through the dialogue on screen. With `pick`, reads until the options
   * appear and picks the one containing it; without, reads until no dialogue
   * is left (a reply can open the next one right away).
   */
  async talkThrough(pick?: string): Promise<string[]> {
    const seen: string[] = [];
    for (let i = 0; i < 80; i++) {
      let d = await this.page.eval<{ text: string; typed: boolean; options: string[] } | null>('__e2e.dialog()');
      if (!d) {
        for (let wait = 0; !d && wait < 20; wait++) {
          await sleep(150);
          d = await this.page.eval<{ text: string; typed: boolean; options: string[] } | null>('__e2e.dialog()');
        }
      }
      if (!d) {
        if (pick) throw new Error(`expected a choice "${pick}", but no dialogue is open`);
        await sleep(200);
        if (!(await this.page.eval('__e2e.dialog()'))) return seen;
        continue;
      }
      // the box types its line out; a slow runner reads it half typed ("Not tonigh", "gathered nothing out").
      // The box shows its arrow (or its options) only when the line is whole: wait for that, no tap, then record.
      for (let k = 0; k < 100 && !d.typed; k++) {
        await sleep(80);
        const again = await this.page.eval<{ text: string; typed: boolean; options: string[] } | null>('__e2e.dialog()');
        if (!again) break;
        d = again;
      }
      if (d.text && seen[seen.length - 1] !== d.text) seen.push(d.text);
      if (d.options.length > 0) {
        const want = pick ? d.options.findIndex((o) => o.includes(pick)) : -1;
        if (want < 0) {
          if (!pick) return seen;
          throw new Error(`no option "${pick ?? ''}" in [${d.options.join(' | ')}] after: ${seen.join(' / ')}`);
        }
        if (this.touch) await this.page.tap('.dialog-options button', d.options[want]);
        else {
          await this.page
            .waitFor('!!(document.activeElement && document.querySelector(".dialog-options")?.contains(document.activeElement))', 'option focus', 3000)
            .catch(() => undefined);
          for (let k = 0; k < want; k++) await this.page.press('ArrowDown');
          await this.page.press('Enter');
        }
        await sleep(300);
        return seen;
      }
      const fresh = await this.page.eval<{ text: string; options: string[] } | null>('__e2e.dialog()');
      if (fresh && fresh.options.length > 0) continue;
      this.talkPresses++;
      await this.a();
      await sleep(90);
    }
    throw new Error(`the dialogue never ended: ${seen.join(' / ')}`);
  }

  /** One step in a direction while writing down the sprite at every frame: the sheet must be that direction's, mirrored for right. `poses` collects its frames (`legsFault`). */
  async walkLook(dir: Dir, poses: LegWalk[]): Promise<string> {
    const stem = dir === 'right' ? 'left' : dir;
    // the step before may still be drawing its last moving frames (its own facing): record from rest, so every
    // moving frame written down is this step's
    await this.page.waitFor('!__game.world.body.moving', `the body at rest before stepping ${dir}`, 5000, false);
    await this.page.eval('__e2e.watchLook(true)');
    const moved = await this.step(dir);
    const looks = await this.page.eval<{ key: string; frame: number; flip: boolean; moving: boolean; x: number; y: number }[]>('__e2e.watchLook(false)');
    if (!moved) return `${dir}: blocked`;
    const striding = looks.filter((l) => l.moving);
    if (striding.length === 0) throw new Error(`no frame was drawn while stepping ${dir}`);
    for (const l of striding) {
      // the old walk sheets end in the direction's stem; the normal gait's verb-view clips (human_jog_back/front/left) in its view name
      const view = ({ up: 'back', down: 'front', left: 'left', right: 'left' } as Record<Dir, string>)[dir];
      if (!l.key.endsWith(`_${stem}`) && !l.key.endsWith(`_${view}`) && !(dir === 'down' && /_down$|player$|woman$/.test(l.key))) throw new Error(`stepping ${dir} drew ${l.key}`);
      if (l.flip !== (dir === 'right')) throw new Error(`stepping ${dir} drew flip=${l.flip}`);
    }
    poses.push({ dir, poses: striding.map((l) => l.frame), px: Math.hypot(striding[striding.length - 1]!.x - striding[0]!.x, striding[striding.length - 1]!.y - striding[0]!.y) });
    const frames = [...new Set(striding.map((l) => l.frame))].sort();
    return `${dir}: ${striding[0]!.key.split('/').pop()}${dir === 'right' ? ' mirrored' : ''}, frames ${frames.join('/')}`;
  }

  /** The work started by one press: no pop-up, no bar, the hands busy, and the node still standing. */
  async expectWorking(what: string): Promise<void> {
    try {
      await this.page.waitFor('__e2e.working()', `${what} to start by itself`, 3000);
    } catch (e) {
      // the work never started: say why, from the page as it stands (phone-dig-by-itself, 19.12: the cause was a guess between a refusal
      // and a press that came too soon after the stick came off). Reads only; nothing in the game build changes.
      const toasts = await this.page.eval<string>(`document.querySelector('.toasts')?.textContent ?? ''`).catch(() => '?');
      const bag = await this.bagRoom().then((r) => r.text, () => '?');
      const gap = this.walk.liftedAt > 0 && this.pressedAt > 0 ? `${this.pressedAt - this.walk.liftedAt} ms` : 'no lift before the press';
      throw new Error(`${(e as Error).message}\n  the game's last words (toasts): "${toasts}"\n  bag ${bag}; the press came ${gap} after the walk's finger came off`, { cause: e });
    }
    const pop = await this.page.eval<boolean>('!!document.querySelector(".minigame-layer, .minigame")');
    if (pop) throw new Error(`${what} opened a minigame`);
  }

  /** Watches the work one press started run to the node's end with no input at all (QUARRYING 10): the player only looks. */
  async watchWork(what: string): Promise<void> {
    await this.expectWorking(what);
    await this.page.waitFor('!__e2e.working()', `${what} to run out`, 60_000);
  }

  /** Open the point choices from the HUD when no other window is up. */
  async settle(): Promise<void> {
    if (!(await this.page.eval<boolean>('!__game.ui.blocking && !!document.querySelector(".levelup-notice:not([hidden])")'))) return;
    if (!this.levelUpSeen) await this.snap('levelup-notice');
    await this.page.tap('.levelup-notice:not([hidden])');
    await this.page.waitFor('!!document.querySelector(".levelup-layer")', 'the level-up window', 3000);
    await this.handleLevelUp();
    // the page is busy for a moment after the window closes; a step held through that lag
    // lasts longer than one tile and walks two (seen on CI)
    await sleep(400);
  }

  /** Handles the level-up window if open: spends every point on the first open choice, then closes it. */
  async handleLevelUp(): Promise<boolean> {
    if (!(await this.page.eval<boolean>('!!document.querySelector(".levelup-layer")'))) return false;
    if (!this.levelUpSeen) {
      this.levelUpSeen = true;
      await this.snap('levelup');
    }
    for (let i = 0; i < 12; i++) {
      if (!(await this.page.eval<boolean>('!!document.querySelector(".levelup-layer")'))) return true;
      if (this.touch) {
        const choice = await this.page.eval<boolean>('!!document.querySelector(".levelup button.choice:not(:disabled)")');
        const button = choice ? '.levelup button.choice:not(:disabled)' : '.levelup-actions button';
        // the window closes by itself a moment after the last point is spent (ui/levelup.ts): gone is done, not a miss
        const tapped = await this.page.tapWhere(byText(button), button, 15_000, '!document.querySelector(".levelup-layer")');
        if (!tapped) return true;
      } else {
        await this.page.press('Enter');
      }
      await sleep(150);
    }
    throw new Error('the level-up window never closed');
  }

  /** Waits for the current action to finish; dialogue it opens stays open. */
  async done(what: string, timeoutMs = 20_000): Promise<void> {
    await this.page.waitFor('(() => { const s = __e2e.state(); return !s.busy && !s.moving && !__e2e.working(); })()', what, timeoutMs);
    await sleep(60);
  }

  /** Taps the button labelled `label` in the panel row that mentions `row`. */
  async tapInRow(row: string, label: string): Promise<void> {
    await this.page.tapWhere(
      `(() => {
        for (const r of document.querySelectorAll('.panel .row')) {
          if (!r.textContent.includes(${JSON.stringify(row)})) continue;
          const b = [...r.querySelectorAll('button')].find((x) => x.textContent.includes(${JSON.stringify(label)}) && !x.disabled);
          if (b) return b;
        }
        return null;
      })()`,
      `"${label}" next to ${row}`,
    );
  }

  async idle(what: string, timeoutMs = 20_000): Promise<void> {
    await this.page.waitFor('(() => { const s = __e2e.state(); return !s.busy && !s.moving && !__e2e.working(); })()', what, timeoutMs);
    await this.settle();
    await this.page.waitFor('(() => { const s = __e2e.state(); return !s.busy && !s.blocking && !s.moving && !__e2e.working(); })()', what, timeoutMs);
  }

  /** Gathers from a resource's nodes until the bag holds `want` of its item. */
  /**
   * The game's own answer to the press about to be made: the check the HUD makes before it sends a gather (ui.ts `gather`) is asked
   * first, and a refusal is the failure, in the game's words with the bag beside it, not a work that "never started" three seconds later.
   */
  async expectAccepted(node: string): Promise<void> {
    const why = await this.page.eval<string | null>(`(() => { const s = __game.session; return s.check({ t: 'gather', node: ${JSON.stringify(node)}, at: s.pos }) ?? null; })()`);
    if (!why) return;
    const bag = await this.page.eval<unknown>('__e2e.player().bag');
    throw new Error(`${node} refused the press: "${why}" (bag ${(await this.bagRoom()).text}, ${JSON.stringify(bag)})`);
  }

  async gather(source: string, item: string, want: number): Promise<void> {
    // a node another unit emptied needs its respawn: wait it out (up to 90 s of game time) on a slow machine
    const deadline = Date.now() + 150_000;
    while (Date.now() < deadline && (await this.bag(item)) < want) {
      const nodes = await this.page.eval<{ id: string; x: number; y: number; ready: boolean }[]>(`__e2e.nodes(${JSON.stringify(source)})`);
      const ready = nodes.filter((n) => n.ready);
      if (ready.length === 0) {
        await sleep(3000);
        continue;
      }
      for (const n of ready) {
        if ((await this.bag(item)) >= want) return;
        try {
          await this.walkTo({ x: n.x, y: n.y, w: 1, h: 1 }, n.id);
        } catch (err) {
          // a walk to the exact tile can fail where she already stands at a place the kernel lets her act from (the phone run, 19.12: the feet on 16,23
          // facing the mushrooms, "no route" to 17,22): the offer counts when the prompt reads "Gather" and the game's own check passes
          const prompt = await this.page.eval<string>('(__e2e.state().prompt ?? "")');
          if (source === 'core/oak-trees' || !/^Gather /.test(prompt)) throw err;
          await this.expectAccepted(n.id);
          console.log(`[${this.name}] ${n.id}: the walk failed, the prompt "${prompt}" stands where she is and the game accepts it`);
        }
        // a tree is felled, anything else gathered: the prompt must say which
        await this.expectPrompt(source === 'core/oak-trees' ? /^Fell tree/ : /^Gather /, n.id);
        await this.expectAccepted(n.id);
        await this.a();
        await this.watchWork(n.id);
        await this.idle(`gathering ${n.id}`);
      }
    }
    const have = await this.bag(item);
    if (have < want) throw new Error(`only ${have} of ${want} ${item} after gathering`);
  }

  /**
   * Picks a task from an elder or a trader and confirms it. On a loaded machine the confirmation can be late,
   * or the quest already counted as taken by the time the test looks for it, so the confirmation is asked for
   * only while the quest is still not active, and a late one gets a second look before the run fails.
   */
  async acceptTask(pickTitle: string, quest: string): Promise<void> {
    await this.talkThrough(pickTitle);
    for (let tries = 0; tries < 2; tries++) {
      if ((await this.quest(quest)) === 'active') return;
      try {
        await this.talkThrough('I will do it');
        return;
      } catch (err) {
        if ((await this.quest(quest)) === 'active') return;
        if (tries === 1) throw err;
        await sleep(1000);
      }
    }
  }

  async quest(id: string): Promise<string | undefined> {
    return this.page.eval<string | undefined>(`__e2e.player().quests[${JSON.stringify(id)}]`);
  }
}

/** The minute of the game day, 0 to 1439 (tick 0 is noon), as an in-page expression. */
const DAY_MINUTE = '(() => { const s = __game.session, day = __game.bundle.params.day_length_ms; return Math.floor((((s.tick + Math.floor(day / 2)) % day) * 1440) / day); })()';
/**
 * The latest stew hand-in that still leaves the walk to the hill, the dig and the walk back to Maru before 20:00:
 * those take about 40 game minutes on a laptop (19:00 to 19:39), so 19:10 leaves a slower machine a quarter more.
 */
const LATEST_HILL_MINUTE = 19 * 60 + 10;

/**
 * OPENING_REVIEW criterion 8: the longest stretch of play clock between two pays. A jump the run itself made (the wait for the
 * next dusk after a late stew, `__e2e.setHour`) is not play: it is taken out of the stretch it falls in, and logged as skipped.
 */
const LONGEST_STRETCH_MS = 90_000;
async function stretches(page: Page, log: (msg: string) => void, who: string, until: string): Promise<{ ms: number; from: string; to: string }[]> {
  const r = await page.eval<{ list: { t: number; k: string }[]; jumps: { from: number; to: number }[]; end: number }>('__e2e.paysOff()');
  const gaps: { ms: number; from: string; to: string }[] = [];
  const played = (a: number, b: number) => b - a - r.jumps.reduce((n, j) => n + Math.max(0, Math.min(b, j.to) - Math.max(a, j.from)), 0);
  for (let i = 1; i < r.list.length; i++) gaps.push({ ms: played(r.list[i - 1]!.t, r.list[i]!.t), from: r.list[i - 1]!.k, to: r.list[i]!.k });
  const last = r.list[r.list.length - 1]!;
  gaps.push({ ms: played(last.t, r.end), from: last.k, to: until });
  gaps.sort((a, b) => b.ms - a.ms);
  const skipped = r.jumps.reduce((n, j) => n + (j.to - j.from), 0);
  log(`${who}: ${r.list.length} pays to ${until} in ${Math.round(r.end / 1000)} s of play clock, ${Math.round(skipped / 1000)} s of it skipped by the run`);
  for (const g of gaps.slice(0, 3)) log(`${who}: stretch ${(g.ms / 1000).toFixed(1)} s from "${g.from}" to "${g.to}"`);
  // reported, not thrown: the phone run is over the ceiling while the owner decides what to shorten (criterion 8)
  log(`${who}: criterion 8 ${gaps[0]!.ms <= LONGEST_STRETCH_MS ? 'PASS' : 'FAIL'}: the longest stretch is ${(gaps[0]!.ms / 1000).toFixed(1)} s against ${LONGEST_STRETCH_MS / 1000} s`);
  return gaps;
}

/** One opening run: its device, the race it picks on the title, the pocket its seed wakes it in, and whether it ends at its first task (the axe in hand). */
interface Run {
  name: string;
  viewport: Viewport;
  race: string;
  pocket: WakePocket;
  toAxe?: boolean;
  /** The lucky digger: a seed whose first hall dig gives the whole bowl; the run ends at Maru's stew. Played only by name. */
  lucky?: boolean;
}

/** Plays through the first dawn in a safe place (G16) and checks the summary before the morning toast. */
async function checkFirstDawn(me: Player, viewport: Viewport, log: (msg: string) => void): Promise<void> {
  const { page } = me;
  // The clock may have reached 05:00 on its own. In that case, wait for the summary already due.
  await page.eval(`(() => {
    const hour = __e2e.hour();
    if (__e2e.day() === 1 && (hour >= 19 || hour < 5)) __e2e.setHour(5);
  })()`);
  await page.waitFor(`!!document.querySelector('.panel.day-summary')`, 'the day summary', 15_000);
  const sumProbe = `(() => {
    const p = document.querySelector('.panel.day-summary');
    const lines = [...p.querySelectorAll('.day-rows li, .day-door')];
    const r = p.getBoundingClientRect();
    return { title: p.querySelector('h2').textContent,
      rows: [...p.querySelectorAll('.day-rows li')].map((li) => ({ kind: li.dataset.kind, count: Number(li.dataset.count), text: li.textContent })),
      door: p.querySelector('.day-door').textContent, minPx: Math.min(...lines.map((e) => parseFloat(getComputedStyle(e).fontSize))),
      box: { left: r.left, top: r.top, right: r.right, bottom: r.bottom }, vw: innerWidth, vh: innerHeight };
  })()`;
  type SumView = { title: string; rows: { kind: string; count: number; text: string }[]; door: string; minPx: number; box: { left: number; top: number; right: number; bottom: number }; vw: number; vh: number };
  const fits = (v: SumView, where: string) => {
    if (v.minPx < 16) throw new Error(`the day summary text is ${v.minPx} px at ${where}, under 16`);
    if (v.box.left < 0 || v.box.top < 0 || v.box.right > v.vw || v.box.bottom > v.vh) throw new Error(`the day summary is clipped at ${where}: ${JSON.stringify(v.box)} in ${v.vw} x ${v.vh}`);
  };
  const sum = await page.eval<SumView>(sumProbe);
  if (sum.title !== 'Day 1') throw new Error(`expected the Day 1 summary, got "${sum.title}"`);
  for (const kind of ['found', 'built', 'learned']) {
    if (!((sum.rows.find((r) => r.kind === kind)?.count ?? 0) > 0)) throw new Error(`the day summary counts no ${kind}: ${JSON.stringify(sum.rows)}`);
  }
  if (sum.door.trim().length < 12) throw new Error(`the day summary names no open door: "${sum.door}"`);
  fits(sum, `${sum.vw} x ${sum.vh}`);
  await me.snap('day-summary');
  // the same window at the full desktop frame, then back to the run's own size
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await sleep(700);
  fits(await page.eval<SumView>(sumProbe), '1920 x 1080');
  await me.snap('day-summary-1920');
  await page.send('Emulation.setDeviceMetricsOverride', { width: viewport.width, height: viewport.height, deviceScaleFactor: viewport.scale ?? 1, mobile: viewport.mobile });
  await sleep(700);
  if (/Day 2/.test(await page.eval<string>(`document.querySelector('.toasts')?.textContent ?? ''`))) throw new Error('the morning toast came before the day summary');
  log(`day summary "${sum.title}": ${sum.rows.map((r) => r.text).join(' | ')} | ${sum.door} (text ${sum.minPx} px)`);
  await page.eval(`[...document.querySelectorAll('.panel.day-summary .btn')].find((b) => b.textContent === 'On we go').click()`);
  await page.waitFor(`/Day 2/.test(document.querySelector('.toasts')?.textContent ?? '')`, 'the morning toast', 15_000);
  const morning = await page.eval<string>(`document.querySelector('.toasts')?.textContent ?? ''`);
  if (!morning.includes('is ready again')) throw new Error(`the morning toast does not name what is ready: "${morning}"`);
  if (!morning.includes('bell')) throw new Error(`the morning toast does not name the bell: "${morning}"`);
  const toastPx = `Math.min(...[...document.querySelectorAll('.toasts *')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())).map((e) => parseFloat(getComputedStyle(e).fontSize)))`;
  const toastBox = `(() => { const r = document.querySelector('.toasts').getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; })()`;
  const small = await page.eval<number>(toastPx);
  if (small < 16) throw new Error(`the morning toast text is ${small} px, under 16`);
  if (!(await page.eval<boolean>(toastBox))) throw new Error('the morning toast is clipped');
  await me.snap('morning');
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await sleep(700);
  if (/Day 2/.test(await page.eval<string>(`document.querySelector('.toasts')?.textContent ?? ''`))) {
    if ((await page.eval<number>(toastPx)) < 16 || !(await page.eval<boolean>(toastBox))) throw new Error('the morning toast is small or clipped at 1920 x 1080');
    await me.snap('morning-1920');
  }
  await page.send('Emulation.setDeviceMetricsOverride', { width: viewport.width, height: viewport.height, deviceScaleFactor: viewport.scale ?? 1, mobile: viewport.mobile });
  await sleep(700);
  // the shipped waits stay: the grove nodes the run gathered are ready at the dawn
  const grove = await page.eval<{ id: string; ready: boolean }[]>(`[...__e2e.nodes('core/forest-mushrooms'), ...__e2e.nodes('core/fallen-logs')]`);
  if (grove.some((n) => !n.ready)) throw new Error(`grove nodes are not ready at the dawn: ${grove.filter((n) => !n.ready).map((n) => n.id).join(', ')}`);
  if ((await page.eval<number>('__e2e.day()')) !== 2) throw new Error('the kernel did not count day 2');
  log(`day 2: "${morning}"`);
}

async function play(browser: Browser, url: string, run: Run): Promise<void> {
  const { name, viewport } = run;
  const page = await browser.newPage(viewport);
  // E2E_VIDEO=<dir> keeps every frame of the run, for a video of the opening
  if (process.env.E2E_VIDEO) await page.record(join(process.env.E2E_VIDEO, name));
  const me = new Player(page, viewport.mobile, name);
  const log = (msg: string) => console.log(`[${name}] ${msg}`);
  try {
    // E2E_QUERY=a=1&b=2 rides behind ?debug: the static server drops the query, the game reads it
    const extra = process.env.E2E_QUERY ? `&${process.env.E2E_QUERY}` : '';
    // the seed draws the wake pocket (DECISIONS.md, 2026-10-22): fixed, so the run wakes where it means to
    await page.goto(`${url}?debug${run.lucky ? `&seed=${LUCKY_BOWL.seed}` : seedQuery(run.pocket)}${extra}`);
    await page.waitFor(`!!document.querySelector('.title-screen button')`, 'the title screen', 30_000);
    await page.eval(IN_PAGE);
    await me.snap('title');

    // 1. pick a race; where it wakes is the seed's draw, not a choice
    await page.tap('.title-screen button', 'New game');
    // a save from an earlier run asks first
    const ask = await page.waitFor<string>(
      `document.querySelector('.card.race') ? 'cards' : [...document.querySelectorAll('.title-screen button')].some((b) => b.textContent.includes('Start a new game')) ? 'ask' : ''`,
      'the race cards',
    );
    if (ask === 'ask') await page.tap('.title-screen button', 'Start a new game');
    await page.waitFor(`!!document.querySelector('.card.race')`, 'the race cards');
    const cards = await page.eval<number>(`document.querySelectorAll('.card.race').length`);
    if (cards !== 3) throw new Error(`${cards} race cards on the title, not three`);
    await page.tap('.card.race', run.race);
    // the second look is hidden for every race while the valley is built (owner 2026-12-07), the skeleton has one figure anyway
    const toggle = await page.eval<boolean>(`!document.querySelector('.look-toggle').hidden`);
    if (toggle) throw new Error(`the look toggle is shown for the ${run.race}`);
    // the title has no name field: the name is chosen on the stone, the only place (DECISIONS 2026-10-25)
    if (await page.eval<boolean>(`!!document.querySelector('.title-screen input')`)) throw new Error('the title still asks for a name');
    await me.snap('choose');
    await page.tap('.title-screen button', 'Wake up');

    // 2. wake up by the bridge, whole from the first frame
    const clicks0 = (await me.sound()).asked.click ?? 0;
    await page.eval('__e2e.paysOn()');
    const intro = await me.talkThrough();
    // criterion 7 (OPENING_REVIEW): the first box is one box of at most two lines of 80 characters, one tap to the first move
    const waking = (intro[0] ?? '').split('\n');
    if (intro.length !== 1 || waking.length > 2 || waking.some((l) => l.length > 80)) throw new Error(`the waking box is not one box of two short lines: ${JSON.stringify(intro)}`);
    if (!waking[0]?.includes('mist')) throw new Error(`the waking box does not open on the mist: ${JSON.stringify(intro)}`);
    if (me.talkPresses > 1) throw new Error(`${me.talkPresses} taps before the first move, not at most one`);
    // the bridge is whole: no bridge task and no keystone are in the tracker at the wake
    if ((await me.quest('core/fix-the-bridge')) !== undefined) throw new Error('the bridge task is in the tracker at the wake: the bridge is whole');
    // 4b criterion: the click plays exactly once per advance of the dialogue
    const clicks = ((await me.sound()).asked.click ?? 0) - clicks0;
    if (clicks !== me.talkPresses) throw new Error(`${me.talkPresses} presses of A on the intro made ${clicks} clicks, not one each`);
    log(`dialogue click: ${clicks} clicks for ${me.talkPresses} advances`);
    const atBridge = await me.bedWhen('stream', (l) => l > 0.3, 'the stream heard from the riverbank where the player wakes');
    await me.snap('wake');
    log('woke up by the river');

    const menu = viewport.mobile ? '.tbtn.nav.menu' : '.hud-menu';
    await page.tap(menu);
    await page.tap('.panel.menu .menu-list button', 'Feedback');
    await page.waitFor(`!!document.querySelector('.panel.report textarea')`, 'Feedback from the Menu');
    await page.tap('.panel.report button', 'Close');
    await page.tap(menu);
    await page.tap('.panel.menu .menu-list button', 'Demo');
    const demo = await me.talkThrough();
    if (!demo.some((line) => line.includes('This is a demo'))) throw new Error('Demo in the Menu did not open the demo explanation');
    log('Feedback and Demo both open from the Menu');

    // check audio state
    const audio = await page.eval<{ song: string | null; unlocked: boolean } | null>('__e2e.soundState()');
    if (!audio) throw new Error('no audio state');
    if (audio.song !== 'valley') throw new Error(`expected song "valley", got "${audio.song}"`);
    if (typeof audio.unlocked !== 'boolean') throw new Error(`invalid audio unlock state: ${audio.unlocked}`);
    log(`audio state verified: song=${audio.song}, unlocked=${audio.unlocked}`);

    // the first day starts at noon, so the first dusk falls inside the first session
    const noon = await page.eval<number>('__e2e.hour()');
    if (noon !== 12) throw new Error(`the first day starts at ${noon}:00, not at noon`);

    // 2a. the race picked, the pocket drawn; the pocket's tools lie on the ground by the wake, found by hand and not worn
    const who = await page.eval<{ race: string; pocket: string; worn: Record<string, string> }>('__e2e.player()');
    if (who.pocket !== run.pocket) throw new Error(`the seed woke the character in ${who.pocket}, not ${run.pocket}`);
    if (who.race !== `core/${run.race.toLowerCase()}`) throw new Error(`the character is ${who.race}, not the ${run.race}`);
    const ground = await page.eval<{ source: string; item: string }[]>(`(() => {
      const b = __game.bundle, p = __e2e.player().pocket, lays = (b.pockets[p]?.ground ?? []).map((k) => k.item);
      return Object.entries(b.treasures)
        .filter(([, t]) => t.pocket === p && !t.tool && t.finds.every((f) => lays.includes(f.item)))
        .map(([id, t]) => ({ source: id, item: t.finds[0].item }));
    })()`);
    const lays = await page.eval<number>(`(__game.bundle.pockets[__e2e.player().pocket]?.ground ?? []).length`);
    if (ground.length === 0 || ground.length !== lays) throw new Error(`${ground.length} spots lay the ${lays} tools of ${run.pocket}`);
    for (const g of ground) {
      if ((await me.bag(g.item)) !== 0) throw new Error(`${g.item} is in the bag at the wake: it should lie on the ground`);
      const [spot] = await page.eval<{ id: string; x: number; y: number }[]>(`__e2e.nodes(${JSON.stringify(g.source)})`);
      if (!spot) throw new Error(`no ${g.source} by the wake`);
      await me.walkTo({ x: spot.x, y: spot.y, w: 1, h: 1 }, g.source);
      await me.expectPrompt(/^Pick up/, g.source);
      await me.a();
      await me.idle(`picking up ${g.item}`);
      if ((await me.bag(g.item)) !== 1) throw new Error(`no ${g.item} in the bag after ${g.source}`);
      const worn = await page.eval<string[]>('Object.values(__e2e.player().worn)');
      if (worn.includes(g.item)) throw new Error(`${g.item} was put on: a found tool goes into the bag`);
    }
    await me.snap('ground');
    log(`${run.race} woke in ${run.pocket} and picked up ${ground.map((g) => g.item).join(' and ')}`);

    // 2b. each pocket its own first task: the west bank's herbs
    if (run.pocket === 'core/west-bank') {
      await me.gather('core/bank-herbs', 'core/herb', 2);
      if ((await me.quest('core/first-pickings')) !== 'done') throw new Error('first-pickings is not done');
      log('picked 2 herbs on the west bank');
    }

    // 2c. the north meadow's glint leads to an axe in the grass by the bridge, picked up by hand, before the first tree
    if (run.pocket === 'core/north-meadow') {
      const [glint] = await page.eval<{ id: string; x: number; y: number }[]>('__e2e.nodes("core/bridge-glint")');
      if (!glint) throw new Error('no glint by the bridge');
      await me.walkTo({ x: glint.x, y: glint.y, w: 1, h: 1 }, 'the glint by the bridge');
      await me.expectPrompt(/^Pick up/, 'the glint by the bridge');
      await me.snap('senses');
      await me.a();
      await me.idle('picking up the axe');
      if ((await me.bag('core/axe')) !== 1) throw new Error('no axe after the glint by the bridge');
      if ((await me.quest('core/glint-by-the-bridge')) !== 'done') throw new Error('glint-by-the-bridge is not done');
      log('picked up the axe by the bridge');
    }

    // 2d. the slid bank: the trowel found by the wake digs the axe out of the bank that slid
    if (run.pocket === 'core/slid-bank') {
      const [bank] = await page.eval<{ id: string; x: number; y: number }[]>('__e2e.nodes("core/slid-bank-dig")');
      if (!bank) throw new Error('no slid bank to dig');
      await me.walkTo({ x: bank.x, y: bank.y, w: 1, h: 1 }, 'the slid bank');
      await me.expectPrompt(/^Dig here/, 'the slid bank');
      await me.snap('slid-bank');
      await me.a();
      await me.expectWorking('digging the slid bank');
      await me.idle('digging the slid bank');
      if ((await me.bag('core/axe')) !== 1) throw new Error('no axe out of the slid bank');
      if ((await me.quest('core/buried-axe')) !== 'done') throw new Error('buried-axe is not done');
      log('dug the axe out of the slid bank');
    }

    // the slid bank's run ends here: the axe is in hand, and the walk, the first tree and the fire are the same for every pocket and run twice above
    if (run.toAxe) {
      if (page.errors.length > 0) throw new Error(`page errors:\n${page.errors.join('\n')}`);
      log('the slid bank run ends with the axe in hand');
      return;
    }

    // 3. game feel: the four walks, one press fells a tree on its own, and a step away stops the work
    const walks: string[] = [];
    const room = await me.state();
    // a tile whose four neighbours are all open and none a resource's home, so each direction can be walked and walked back (open-ground.ts)
    const clear = await page.eval<[number, number] | null>(openGroundScript(room.pos));
    if (!clear) throw new Error('no open ground to show the four walks on');
    await me.walkTo({ x: clear[0], y: clear[1], w: 1, h: 1 }, 'open ground for the walk cycles');
    await me.step((await me.state()).facing); // the walk stops beside it, one step more stands on it
    const stood = (await me.state()).pos;
    if (stood.join(',') !== clear.join(',')) throw new Error(`wanted to stand on ${clear.join(',')} for the walks, stand on ${stood.join(',')}`);
    const poses: LegWalk[] = [];
    for (const d of ['left', 'right', 'up', 'down'] as Dir[]) {
      walks.push(await me.walkLook(d, poses));
      await me.snap(`walk-${d}`);
    }
    log(`walk cycles: ${walks.join(' | ')}`);
    if (walks.some((w) => w.endsWith('blocked'))) throw new Error(`not all four walks could be drawn from ${room.pos.join(',')}: ${walks.join(' | ')}`);
    const legs = legsFault(poses);
    if (legs) throw new Error(legs);
    const note = legsNote(poses);
    if (note) log(note);
    await me.snap('walk');
    // CI's fixed point (PIXEL_GROUND_END): on the pixel ground the phone's opening stops here, after the bridge and the four walks.
    // Past it, a body pushed into a closed tile slides round it where the planner reads the tile open (the oak's felling, the town
    // lantern, Pell's door), a ground no player plays. The whole opening is proved on the painted ground by the status "e2e on a GPU"
    // on the same head (DECISIONS 2026-11-28).
    if (name === 'phone' && (await page.eval<boolean>('!window.__game.painted'))) {
      if (page.errors.length > 0) throw new Error(`page errors:\n${page.errors.join('\n')}`);
      log(`pixel ground: stopped at "${PIXEL_GROUND_END}"; the rest of the opening is the GPU status's`);
      return;
    }
    const oaks = await page.eval<{ id: string; x: number; y: number; ready: boolean }[]>('__e2e.nodes("core/oak-trees")');
    const oak = oaks.find((n) => n.ready);
    if (!oak) throw new Error('no ready oak');
    const logs0 = await me.bag('core/log');
    await me.walkTo({ x: oak.x, y: oak.y, w: 1, h: 1 }, oak.id);
    await me.expectPrompt(/^Fell tree/, oak.id);
    await me.a();
    await me.expectWorking('the first swings');
    await sleep(1100);
    await me.snap('swing');
    // a step away: the work stops, what was cut stays, the tree stands for the rest
    const facing = (await me.state()).facing;
    const away = [OPPOSITE[facing], ...(Object.keys(VEC) as Dir[]).filter((d) => d !== facing && d !== OPPOSITE[facing])];
    let left = false;
    for (const d of away) {
      const here = (await me.state()).pos;
      const open = await page.eval<boolean>(`__game.world.canWalk(__game.session, ${here[0] + VEC[d][0]}, ${here[1] + VEC[d][1]})`);
      if (open && (await me.step(d))) {
        left = true;
        break;
      }
    }
    if (!left) throw new Error('no free tile to step away to from the tree');
    if (await page.eval<boolean>('__e2e.working()')) throw new Error('the work went on after a step away');
    // what was cut before the step stays in the bag (the tree is not given in one lump), and the tree is not all down
    const kept = (await me.bag('core/log')) - logs0;
    if (kept < 0 || kept >= 3) throw new Error(`a step away left ${kept} logs of a tree that holds 3`);
    await sleep(1500);
    if ((await me.bag('core/log')) - logs0 !== kept) throw new Error('logs kept coming after a step away');
    if (!(await page.eval<{ id: string; ready: boolean }[]>('__e2e.nodes("core/oak-trees")')).find((n) => n.ready && n.id === oak.id)) throw new Error('the tree is not ready after a step away');
    log(`a step away stopped the felling: ${kept} logs kept, the tree still standing`);
    // one press, no further input: the tree comes down and its logs are in the bag
    await me.walkTo({ x: oak.x, y: oak.y, w: 1, h: 1 }, oak.id);
    await me.expectPrompt(/^Fell tree/, oak.id);
    await me.a();
    await me.expectWorking('the felling');
    await page.waitFor(`__e2e.player().bag['core/log'] >= ${logs0 + 3}`, 'the tree to fall by itself', 15_000);
    await me.idle('the felling');
    if ((await me.bag('core/log')) !== logs0 + 3) throw new Error(`one tree gave ${(await me.bag('core/log')) - logs0} logs, not 3`);
    log('one press felled the tree by itself: 3 logs, no pop-up');

    // 5. a fire before dark, from a felled tree
    // the first tree paid level 1 and its skill point; idle() spends the point in the level-up window
    await me.idle('the first tree');
    const known = (await page.eval<{ recipes: string[] }>('__e2e.player()')).recipes.length;
    await me.gather('core/oak-trees', 'core/log', 2);
    const fire = await page.eval<[number, number]>(`(() => { const c = __e2e.slot('core/camp'); return [c.x + 2, c.y + 2]; })()`);
    await me.walkTo({ x: fire[0], y: fire[1], w: 1, h: 1 }, 'the fire spot');
    await me.expectPrompt(/^Build: Campfire/, 'the fire spot');
    await me.a();
    await me.talkThrough('Build it');
    await me.done('building the fire');
    // the fire opens the old bridge's story: the purse lines, then the stone's box with its empty line (the name is cut here, for every start)
    const purseLines = await me.talkThrough();
    await page.waitFor(`!!document.querySelector('.dialog input.name')`, 'the stone asks for a name', 10_000);
    const stoneAsk = await page.eval<string>(`document.querySelector('.dialog .dialog-text').textContent`);
    if (!stoneAsk.includes('Cut your name there')) throw new Error(`the stone's box does not say the name is the player's: "${stoneAsk}"`);
    await page.tap('.dialog input.name');
    await page.type('Tess');
    await page.tap('.dialog-options button', 'Cut it');
    const cut = await me.talkThrough();
    const mended = [...purseLines, ...cut];
    await me.idle('the bridge story');
    if ((await me.quest('core/first-fire')) !== 'done') throw new Error('first-fire is not done');
    if (!mended.some((l) => l.includes('You cut Tess into the last line'))) throw new Error(`no cut name "Tess" after the fire: ${mended.join(' / ')}`);
    if (!(await page.eval<boolean>(`__e2e.player().restored.includes('core/old-bridge')`))) throw new Error('the first fire did not open the old bridge');
    const journal = await page.eval<number>('__e2e.player().journal.length');
    if (journal < 1) throw new Error('no journal entry after the fire');
    const purse = await page.eval<{ gold: number; recipes: string[] }>('__e2e.player()');
    if (purse.gold !== 30_000) throw new Error(`the fire paid ${purse.gold} mg, not the price of one tool`);
    if (purse.recipes.length !== known) throw new Error('the purse under the stone taught a recipe: it holds gold only');
    await me.snap('camp');
    log('felled a tree and built a fire');

    // 5b. sound by place (4b): the fire is loudest beside it, the output is real, and the mute silences it all
    const atFire = await me.bedWhen('fire', (l) => l > 0.9, 'the crackle beside the fire');
    const heardAtFire = await me.sound();
    log(`beds beside the fire: ${JSON.stringify(atFire)}`);
    if (heardAtFire.unlocked) {
      const heard = await page.waitFor<number>(`(() => { const l = __e2e.soundLevel(); return l > 0.0005 ? l : 0; })()`, 'sound leaving the speakers beside the fire', 6000);
      const before = (await me.sound()).counts.click ?? 0;
      await page.eval('__e2e.setMuted(true)');
      await sleep(400);
      const quiet = await page.eval<number>('__e2e.soundLevel()');
      await page.eval(`__e2e.sfx('click')`);
      const after = await me.sound();
      if (quiet > 0.0001) throw new Error(`muted, but the output is still ${quiet}`);
      if ((after.counts.click ?? 0) !== before) throw new Error('a click sounded while muted');
      await page.eval('__e2e.setMuted(false)');
      log(`mute: output ${heard.toFixed(4)} unmuted, ${quiet.toFixed(6)} muted, no effect sounded while muted`);
    } else {
      log('audio context is not running here: output level and mute measured on the state only');
      await page.eval('__e2e.setMuted(true)');
      await page.eval(`__e2e.sfx('click')`);
      if (((await me.sound()).counts.click ?? 0) !== 0) throw new Error('a click sounded while muted');
      await page.eval('__e2e.setMuted(false)');
    }

    // 6. the town: the creators' signs, and the real choice of the opening, whom to help first
    // the walk stops beside the square and one step enters it, since the word in town stops the walk
    const square = await page.eval<Rect>(`__e2e.slot('core/town-square')`);
    await me.walkTo(square, 'the town square');
    await me.step((await me.state()).facing);
    const town = await me.talkThrough();
    await me.idle('arriving in town');
    if ((await me.quest('core/into-town')) !== 'done') throw new Error('into-town is not done');
    if (!town.some((l) => l.includes('Whom you help first'))) throw new Error(`no word of whom to help first: ${town.join(' / ')}`);
    log('reached the town: Maru and Pell could use a hand');
    // 4b criterion: each source is quieter the farther you stand from it. The feet walk freely (NEXT 22) and
    // rest anywhere inside the square's tile, so the fire's edge (12 tiles) can fall a hair inside it (a level of
    // 0.0000015 on CI, 23.10): out of earshot is under a thousandth, 60 dB down, not an exact zero
    const inTown = await me.bedWhen('fire', (l) => l < 0.001, 'the fire out of earshot in town');
    if (!(atFire.fire! > inTown.fire!)) throw new Error('the fire is not quieter in town');
    await me.bedWhen('stream', (l) => l < atBridge.stream!, 'the stream quieter than at the bridge');
    log(`beds in town: ${JSON.stringify(inTown)}; fire ${atFire.fire} -> ${inTown.fire}`);

    // 7. whom to help first: the phone helps Maru (his bells, for his old trowel), the desktop helps Pell (her herbs, for a recipe and coin)
    const elder = await page.eval<[number, number]>(`(() => { const s = __e2e.slot('core/elder-house'); return [s.x + 1, s.y + 1]; })()`);
    // Pell trades inside her shop: her place on the map is its door (the shop interior)
    const trader = await page.eval<[number, number]>(`(() => { const s = __e2e.slot('core/trader-stall'); return [s.x, s.y]; })()`);
    const first = viewport.mobile ? 'Where the bells rang' : 'Herbs for Pell';
    if (viewport.mobile) {
      await me.walkTo({ x: elder[0], y: elder[1], w: 1, h: 1 }, 'Elder Maru');
      await me.expectPrompt(/^Talk to Elder Maru/, 'the elder');
    } else {
      // the desktop walks in through the door, and the scene changes to the room
      await me.enterShop(trader, 'walk');
      await me.snap('shop-inside');
      await me.expectPrompt(/^Talk to Pell/, 'the trader across the counter');
    }
    await me.a();
    await me.acceptTask(first, viewport.mobile ? 'core/three-fruits' : 'core/herbs-for-pell');
    await me.idle('accepting the task');
    const taken = viewport.mobile ? 'core/three-fruits' : 'core/herbs-for-pell';
    if ((await me.quest(taken)) !== 'active') throw new Error(`${taken} was not accepted`);
    const tracker = await page.eval<string>(`document.querySelector('.tracker')?.textContent ?? ''`);
    if (/\d+\/\d+/.test(tracker)) throw new Error(`the tracker counts instead of hinting: "${tracker}"`);
    if (!viewport.mobile && !tracker.includes('mist is thin at noon')) throw new Error(`the tracker does not show the clue: "${tracker}"`);
    log(`helps ${viewport.mobile ? 'Maru' : 'Pell'} first: ${first}`);

    // 8. the desktop spends the bridge's purse on a basket, and the shop says what it opens (G12)
    let paid = 0;
    if (!viewport.mobile) {
      if (!(await me.state()).inside) throw new Error('the task was taken outside the shop');
      await me.expectPrompt(/^Talk to Pell/, 'the trader across the counter');
      await me.a();
      await me.talkThrough('Trade');
      await page.waitFor(`!!document.querySelector('.panel .row')`, 'the shop');
      const opens = await page.eval<string>(
        `(() => { for (const r of document.querySelectorAll('.panel .row')) if (r.querySelector('b')?.textContent === 'Basket') return r.querySelector('[data-opens]')?.textContent ?? ''; return ''; })()`,
      );
      // both neighbours' roads, since whom to help first is the player's
      for (const road of ['Herbs for Pell', 'Where the bells rang']) {
        if (!opens.includes(road)) throw new Error(`the shop does not say the basket opens "${road}": "${opens}"`);
      }
      await me.snap('shop');
      await me.tapInRow('Basket', 'Buy');
      await page.waitFor(`(__e2e.player().bag['core/basket'] ?? 0) > 0`, 'a basket in the bag', 3000);
      await page.tapAt(16, Math.floor(viewport.height / 2));
      await me.idle('closing the shop');
      paid = await page.eval<number>('__e2e.player().gold');
      await me.leaveShop();
      const out = await me.state();
      if (out.pos.join(',') !== `${trader[0]},${trader[1] + 1}` || out.facing !== 'down') throw new Error(`out of the shop at ${out.pos.join(',')} facing ${out.facing}, not on its step facing out`);
      log(`bought a basket inside Pell's shop and walked out: ${opens}`);
    }

    // 9. a ruin in the mist at the edge of town, waiting for a creator (no way into the developers' pages from the game: DECISIONS 2026-10-11)
    const ruin = await page.eval<Rect>(`__e2e.slot('core/town-edge')`);
    await me.walkTo(ruin, 'the ruined house');
    await me.expectPrompt(/^(Look at|Read the sign)/, 'the ruined house');
    await me.snap('ruin');
    await me.a();
    const sign = await me.talkThrough();
    // the held slot shows one of the four echoes of an empty place (lore.ts ECHOES), picked at random
    const echoes = ['The walls are cracked, but they still stand. Someone could mend this.', 'Dust and silence. This place is waiting for a reason to wake.', 'You can see where a door once hung. The frame is still good.', 'Nothing here but echoes. But echoes mean something was here before.'];
    if (!sign.some((l) => echoes.includes(l))) throw new Error(`the held ruin (core/town-edge, NAME_HELD) does not say one of the empty place's echoes: ${sign.join(' / ')}`);
    if (await page.eval<boolean>(`!!document.querySelector('.dialog-options button')`)) throw new Error('the ruin sign offers an option');
    await me.snap('ruin-sign');
    log('pressed the ruin: it says one echo of an empty place, with no guide');

    // 10. Maru's bells, then his coin by the trowel's road toward the first night (phone); Pell's herbs (desktop)
    if (viewport.mobile) {
      const hour = await page.eval<number>('__e2e.hour()');
      if (hour < 5 || hour >= 20) throw new Error(`the bell bushes are closed at ${hour}:00: the run took too long to reach the garden`);
      await me.gather('core/bell-bushes', 'core/bellberry', 1);
      await me.walkTo({ x: elder[0], y: elder[1], w: 1, h: 1 }, 'Elder Maru');
      await me.a();
      await me.talkThrough('Where the bells rang');
      const thanks = await me.talkThrough();
      await me.idle('the thanks');
      if (!thanks.some((l) => l.includes('a tool of mine'))) throw new Error(`the elder never gives a tool of his: ${thanks.join(' / ')}`);
      if ((await me.bag('core/trowel')) < 1) throw new Error('no trowel from Maru');
      log('handed in the bellberry: Maru gave his old trowel');
      await me.walkTo({ x: elder[0], y: elder[1], w: 1, h: 1 }, 'Elder Maru');
      await me.expectPrompt(/^Talk to Elder Maru/, 'the elder');
      await me.a();
      await me.acceptTask('The coin under the lantern', 'core/a-coin-for-maru');
      await me.idle('accepting the coin');
      if ((await me.quest('core/a-coin-for-maru')) !== 'active') throw new Error('a-coin-for-maru was not accepted');
      for (const id of ['core/marked-stone', 'core/town-lantern', 'core/hill-lantern']) {
        const prop = await page.eval<Rect>(`__e2e.prop(${JSON.stringify(id)})`);
        await me.walkTo(prop, id);
        await me.expectPrompt(/^Look at/, id);
        await me.a();
        const read = await me.talkThrough();
        await me.idle(`reading ${id}`);
        if (read.length === 0) throw new Error(`nothing to read on ${id}`);
      }
      await me.snap('stones');
      const spot = (await page.eval<{ id: string; x: number; y: number; ready: boolean }[]>('__e2e.nodes("core/lantern-foot")'))[0];
      if (!spot) throw new Error('no dig spot under the hill lantern');
      // the wait for dusk is filled by Pell's herbs, open from noon (OPENING_REVIEW Q2): take them, pick one, hand it in
      await me.enterShop(trader, 'walk');
      await me.expectPrompt(/^Talk to Pell/, 'the trader across the counter');
      await me.a();
      await me.acceptTask('Herbs for Pell', 'core/herbs-for-pell');
      await me.idle('accepting the herbs');
      await me.leaveShop();
      if ((await me.quest('core/herbs-for-pell')) !== 'active') throw new Error('herbs-for-pell was not accepted');
      await me.gather('core/sun-herbs', 'core/sunleaf', 1);
      // in again, by the A button on the door this time
      await me.enterShop(trader, 'a');
      await me.a();
      await me.talkThrough('Herbs for Pell');
      await me.talkThrough();
      await me.idle('handing in the herbs');
      await me.leaveShop();
      if ((await me.quest('core/herbs-for-pell')) !== 'done') throw new Error('herbs-for-pell is not done');
      log('helped Pell as well: the herbs and the stew while the day runs out');
      // the afternoon is played, not skipped (criterion 8): Pell's whole bowl, a gamble in the collapsed hall, then Maru's stew,
      // whose mushrooms open when the grove cools at 17:00
      await me.enterShop(trader, 'walk');
      await me.expectPrompt(/^Talk to Pell/, 'the trader across the counter');
      await me.a();
      await me.acceptTask('A whole one', 'core/a-whole-one');
      await me.idle('accepting the bowl');
      await me.leaveShop();
      if ((await me.quest('core/a-whole-one')) !== 'active') throw new Error('a-whole-one was not accepted');
      let digs = 0;
      const hallBy = Date.now() + 300_000;
      while ((await me.bag('core/whole-bowl')) < 1) {
        if (Date.now() > hallBy) throw new Error(`no whole bowl after ${digs} digs in the collapsed hall`);
        if ((await me.bag('core/trowel')) < 1) throw new Error(`the trowel wore out after ${digs} digs in the collapsed hall`);
        const ready = (await page.eval<{ id: string; x: number; y: number; ready: boolean }[]>('__e2e.nodes("core/ruins-hall")'))
          .filter((n) => n.ready && (!run.lucky || n.id === LUCKY_BOWL.spot));
        if (ready.length === 0) {
          await sleep(1000);
          continue;
        }
        const n = ready[0]!;
        await me.walkTo({ x: n.x, y: n.y, w: 1, h: 1 }, n.id);
        await me.expectPrompt(/^Dig here/, n.id);
        await me.a();
        await me.expectWorking(`digging ${n.id}`);
        await me.idle(`digging ${n.id}`);
        digs += 1;
      }
      if (run.lucky && digs !== 1) throw new Error(`the lucky seed took ${digs} digs for the bowl, not one`);
      await me.enterShop(trader, 'walk');
      await me.a();
      await me.talkThrough('A whole one');
      const bowl = await me.talkThrough();
      await me.idle('handing in the bowl');
      await me.leaveShop();
      if ((await me.quest('core/a-whole-one')) !== 'done') throw new Error('a-whole-one is not done');
      if ((await me.bag('core/reed-basket')) < 1) throw new Error('no reed basket from Pell');
      if (!bowl.some((l) => l.includes('A reed basket'))) throw new Error(`Pell's done line does not name the basket: ${bowl.join(' / ')}`);
      log(`dug the collapsed hall ${digs} times for a whole bowl: Pell gave a reed basket`);
      await me.walkTo({ x: elder[0], y: elder[1], w: 1, h: 1 }, 'Elder Maru');
      await me.expectPrompt(/^Talk to Elder Maru/, 'the elder');
      await me.a();
      await me.acceptTask('Something warm for the night', 'core/something-warm');
      await me.idle('accepting the stew');
      if ((await me.quest('core/something-warm')) !== 'active') throw new Error('something-warm was not accepted');
      const fireAt = await page.eval<[number, number]>(`(() => { const c = __e2e.slot('core/camp'); return [c.x + 2, c.y + 2]; })()`);
      const basketWorn = await page.eval<number>(`__e2e.player().wear['core/reed-basket'] ?? 0`);
      for (let tries = 0; tries < 3 && !(await page.eval<boolean>(`(__e2e.player().made['core/herb-stew'] ?? 0) > 0`)); tries++) {
        await me.gather('core/berry-bushes', 'core/berry', 1);
        await me.gather('core/wild-herbs', 'core/herb', 2);
        if ((await me.bag('core/mushroom')) < 2) {
          // the grove opens its mushrooms at 17:00: the player waits beside it, and the wait counts
          await me.makeRoom(await me.cellsOf('core/mushroom'), 'the grove\'s mushrooms');
          await me.walkPastDusk(await page.eval<Rect>(`__e2e.slot('core/forest-mushrooms')`), 'the grove');
          await page.waitFor('__e2e.hour() >= 17 || __e2e.hour() < 5', 'the grove to cool at 17:00', 300_000);
          await me.gather('core/forest-mushrooms', 'core/mushroom', 2);
        }
        await me.walkPastDusk({ x: fireAt[0], y: fireAt[1], w: 1, h: 1 }, 'the fire');
        await me.expectPrompt(/^Cook at the/, 'the fire');
        await me.a();
        await page.waitFor(`!!document.querySelector('.panel .row')`, 'the cooking panel');
        await me.tapInRow('Herb stew', 'Cook');
        await me.idle('cooking the stew');
      }
      if (!(await page.eval<boolean>(`(__e2e.player().made['core/herb-stew'] ?? 0) > 0`))) throw new Error('no herb stew after three tries');
      if ((await page.eval<number>(`__e2e.player().wear['core/reed-basket'] ?? 0`)) <= basketWorn) throw new Error("Pell's reed basket was not used for the stew");
      const branches = await me.bag('core/branch');
      await me.walkPastDusk({ x: elder[0], y: elder[1], w: 1, h: 1 }, 'Elder Maru');
      await me.a();
      await me.talkThrough('Something warm for the night');
      const warm = await me.talkThrough();
      await me.idle('handing in the stew');
      if ((await me.quest('core/something-warm')) !== 'done') throw new Error('something-warm is not done');
      if ((await me.bag('core/branch')) !== branches + 2) throw new Error('no dry branches from Maru');
      if (!warm.some((l) => l.includes('a fire of your own'))) throw new Error(`Maru's done line does not point to the night: ${warm.join(' / ')}`);
      log(`cooked a herb stew for Maru at ${await page.eval<number>('__e2e.hour()')}:00: dry branches, and the long night opens`);
      // the lucky digger reaches the grove earliest: its wait is the longest the fillers leave (criterion 8); the rest is the phone run's
      if (run.lucky) {
        await stretches(page, log, name, "Maru's stew");
        if (page.errors.length > 0) throw new Error(`page errors:\n${page.errors.join('\n')}`);
        return;
      }
      // the hill is dug at dusk and left before dark, when the night hunts on it. A slow machine can hand in the stew too late
      // for that (CI, 22.10: the stew at 19:3x, dark on the road to the hill, a fall at the dig): then the player stays in town
      // for the next dusk, as a player would. The jumps are skips of the run, counted as waiting (criterion 8)
      const stewAt = await page.eval<number>(DAY_MINUTE);
      const lateStew = stewAt >= LATEST_HILL_MINUTE || stewAt < 5 * 60;
      if (lateStew) {
        log(`WARN the stew came at ${Math.floor(stewAt / 60)}:${String(stewAt % 60).padStart(2, '0')}, too late to dig before dark: the player waits in town for the next dusk`);
        // Stop at 05:00 to see and dismiss Day 1's summary before waiting for 19:00.
        await checkFirstDawn(me, viewport, log);
        await page.eval('__e2e.setHour(19)');
      }
      // at dusk the hill lantern lights the tile to dig: the player waits beside it, and the wait counts.
      // From the stew on, every step that can meet 20:00 on a slow machine reads the lantern warning where it opens (pastDusk)
      await me.walkPastDusk({ x: spot.x, y: spot.y, w: 1, h: 1 }, 'the spot under the hill lantern');
      await page.waitFor('__e2e.hour() >= 19 || __e2e.hour() < 5', 'dusk at 19:00', 300_000);
      await page.waitFor(`__e2e.glint(${spot.x}, ${spot.y})`, 'the lantern to light the spot at dusk', 5000);
      for (let tries = 0; tries < 3 && (await me.bag('core/maru-coin')) < 1; tries++) {
        await page.waitFor('__e2e.nodes("core/lantern-foot")[0].ready', 'the spot under the lantern to be ready', 90_000);
        // the kernel refuses a dig with "Your bag is full." when no find fits (step.ts dig): by dusk the stew's branches and the day's finds have filled the bag again
        await me.makeRoom(await me.cellsOf('core/maru-coin'), 'the coin under the lantern', ['core/pottery-shard', 'core/branch']);
        await me.pastDusk('the spot under the hill lantern', async () => {
          await me.walkTo({ x: spot.x, y: spot.y, w: 1, h: 1 }, 'the spot under the hill lantern');
          await me.expectPrompt(/^Dig here/, 'the spot under the hill lantern');
        });
        if (tries === 0) await me.snap('dusk');
        await me.a();
        await me.expectWorking('digging under the lantern');
        await me.pastDusk('the end of the dig', () => me.idle('digging under the lantern'));
      }
      if ((await me.bag('core/maru-coin')) < 1) throw new Error('no coin after three digs under the hill lantern');
      const solved = await page.eval<string[]>('__e2e.player().solved');
      if (!solved.includes('core/a-coin-for-maru#0')) throw new Error(`the riddle is not solved: [${solved.join(', ')}]`);
      await me.snap('riddle');
      await me.walkPastDusk({ x: elder[0], y: elder[1], w: 1, h: 1 }, 'Elder Maru');
      const unpaid = await page.eval<number>('__e2e.player().gold');
      await me.a();
      // on a late stew the player has waited through the dawn, so Maru's day-2 remark is already due and opens this talk:
      // it is heard here, once, and the check at step 13 counts it
      const coinOpening = await me.talkThrough('The coin under the lantern');
      const coin = await me.talkThrough();
      await me.idle('handing in the coin');
      if ((await me.quest('core/a-coin-for-maru')) !== 'done') throw new Error('a-coin-for-maru is not done');
      // the coin pays the herb tea and the key to Maru's house, no gold and no basket: every start holds one by now
      const coinPaid = (await page.eval<number>('__e2e.player().gold')) - unpaid;
      if (coinPaid !== 0) throw new Error(`the coin paid ${coinPaid} mg, not the key alone`);
      if ((await me.bag('core/maru-house-key')) !== 1) throw new Error('no key to Maru\'s house after the coin');
      if ((await me.bag('core/basket')) !== 1) throw new Error('a second basket after the coin');
      if (!(await page.eval<string[]>('__e2e.player().recipes')).includes('core/herb-tea')) throw new Error('the herb-tea recipe was not learned');
      if (!coin.some((l) => l.includes('arch'))) throw new Error(`the elder never mentions the arch: ${coin.join(' / ')}`);
      if ((await me.quest('core/the-night-arch')) !== 'active') throw new Error('the-night-arch did not start');
      log('read the three stones, dug under the hill lantern, handed in the coin');

      // 11. the first night: the broken arch shows a way, and it leads to the threshold of the night ruins
      const mouth = await page.eval<Rect>(`__e2e.slot('core/arch-mouth')`);
      const threshold = await page.eval<Rect>(`__e2e.slot('core/night-threshold')`);
      // a walk to a place stops beside it, never through it, so the arch is entered only by the step below.
      // A slow machine can meet 20:00 before the arch: the lantern warning was then read on the road (pastDusk)
      await me.walkPastDusk(mouth, 'the broken arch');
      let lantern = me.lantern;
      // no foot stands on the threshold before the arch opens (on the painted valley open ground runs up beside it, so a walk can face it)
      if (await page.eval<boolean>(`__e2e.reaches(${JSON.stringify(threshold)})`)) throw new Error('the night ruins are open before the arch');
      // dark comes at 20:00; the player waits for it at the arch, and the wait counts (criterion 8)
      await page.waitFor('__e2e.hour() >= 20 || __e2e.hour() < 5', 'dark at 20:00', 300_000);
      // dark finds the player outside a safe place: the lantern is lit, with its one box a night (G31)
      if (lantern.length === 0) {
        await page.waitFor('!!__e2e.dialog()', 'the lantern warning', 5000);
        lantern = await me.talkThrough();
        await me.idle('the lantern warning');
      }
      if (!lantern.some((l) => l.includes('lantern is lit'))) throw new Error(`no lantern warning at dark: ${lantern.join(' / ')}`);
      const lit = { x: mouth.x + Math.floor(mouth.w / 2), y: mouth.y + mouth.h - 1 };
      await page.waitFor(`__e2e.glint(${lit.x}, ${lit.y})`, 'the arch to show its way at night', 5000);
      await me.snap('arch');
      await me.step((await me.state()).facing);
      const opened = await me.talkThrough();
      await me.idle('the arch opening');
      if (!opened.some((l) => l.includes('way runs under the broken arch'))) throw new Error(`no word of the way under the arch: ${opened.join(' / ')}`);
      if ((await me.quest('core/the-night-arch')) !== 'done') throw new Error('the-night-arch is not done');
      const restored = await page.eval<string[]>('__e2e.player().restored');
      if (!restored.includes('core/arch-way')) throw new Error(`the arch way did not open: [${restored.join(', ')}]`);
      const stone = await page.eval<Rect>(`__e2e.prop('core/arch-stone')`);
      await me.walkTo(stone, 'the stone by the arch');
      await me.expectPrompt(/^Look at/, 'the stone by the arch');
      await me.a();
      const cut = await me.talkThrough();
      await me.idle('reading the stone by the arch');
      if (!cut.some((l) => l.includes('by night the way'))) throw new Error(`the stone by the arch says: ${cut.join(' / ')}`);
      await me.walkTo(threshold, 'the threshold of the night ruins');
      await me.step((await me.state()).facing);
      const below = await me.talkThrough();
      // the one-time development review follows the last words; skip it, as a player may
      await page.waitFor(`!!document.querySelector('.panel.review')`, 'the development review', 5000);
      await page.eval(`[...document.querySelectorAll('.panel.review .btn')].find((b) => b.textContent === 'Skip').click()`);
      await me.idle('the threshold');
      if (!below.some((l) => l.includes('Not tonight'))) throw new Error(`no door left open at the threshold: ${below.join(' / ')}`);
      const visited = await page.eval<string[]>('__e2e.player().visited');
      if (!visited.includes('core/night-threshold')) throw new Error('the threshold was not reached');
      await me.snap('threshold');
      log(`walked under the arch at ${await page.eval<number>('__e2e.hour()')}:00 and reached the threshold of the night ruins`);
      await stretches(page, log, name, 'the threshold');

      // 12. the threshold is safe and the danger starts one step past it: the pit, 30% of the health each time she steps in.
      // No wolf hunts beside the arch (tools/test/first-night.test.ts), so she steps in and back until the pit fells her.
      // The safe threshold has just closed the outing, so the fall takes nothing back: the bag and the quests stay.
      const kept = await page.eval<string>('JSON.stringify({ bag: __e2e.player().bag, quests: __e2e.player().quests })');
      const pit = await page.eval<Rect>(`__e2e.prop('core/doorstep-pit')`);
      if ((await me.state()).pos[0] !== pit.x) await me.step('left');
      const crossings = await page.eval<number>('Math.ceil(100 / __game.bundle.params.hazard.pit.harm_pct)');
      for (let k = 1; k <= crossings; k++) {
        const hp = await page.eval<number>('__e2e.player().hp');
        if (!(await me.step('down')) && k < crossings) throw new Error('no step past the threshold');
        if (k === crossings) break;
        await page.waitFor(`__e2e.player().hp < ${hp}`, 'the pit to hurt one step past the threshold', 5000);
        if (!(await me.step('up'))) throw new Error('no step back to the threshold');
      }
      await page.waitFor('__e2e.player().falls > 0', `the fall in the pit after ${crossings} steps into it`, 15_000);
      await page.waitFor('!!__e2e.dialog()', 'the fall box', 5000);
      const fell = await me.talkThrough();
      await me.idle('the fall');
      await page.waitFor('!__game.world.falling', 'the wake in town', 5000);
      const calls = await page.eval<string>(`document.querySelector('.toasts')?.textContent ?? ''`);
      if (calls.includes('Run for a safe place')) throw new Error(`a call to run still shows after the fall: "${calls}"`);
      if (!fell.some((l) => l.includes('You died.'))) throw new Error(`no fall box: ${fell.join(' / ')}`);
      if (!fell.some((l) => l.includes('nothing is lost'))) throw new Error(`the fall box names a loss after a safe threshold: ${fell.join(' / ')}`);
      const woke = (await me.state()).pos;
      const cobble = await page.eval<boolean>(`__game.bundle.map.ground[${woke[1]}][${woke[0]}] === '='`);
      if (!cobble) throw new Error(`woke at (${woke[0]}, ${woke[1]}), not in town`);
      if ((await page.eval<string>('JSON.stringify({ bag: __e2e.player().bag, quests: __e2e.player().quests })')) !== kept) throw new Error('the fall changed the bag or the quests');
      if ((await me.bag('core/basket')) !== 1) throw new Error('the basket went with the fall');
      await me.snap('fall');
      log(`stepped past the threshold at night, fell, and woke in town at (${woke[0]}, ${woke[1]}) with the bag whole`);

      // 13. Play through the first dawn after the ruins, unless waiting in town already took us through it.
      if (!lateStew) await checkFirstDawn(me, viewport, log);
      // Maru has one line only from day 2, in a speaker's mouth
      await me.walkTo({ x: elder[0], y: elder[1], w: 1, h: 1 }, 'Elder Maru');
      await me.expectPrompt(/^Talk to Elder Maru/, 'the elder');
      await me.a();
      const second = await me.talkThrough();
      await me.talkThrough('Goodbye');
      await me.idle('Maru on day 2');
      const day2Heard = lateStew ? [...coinOpening, ...coin, ...second] : second;
      if (!day2Heard.some((l) => l.includes('The bell rang again in the night'))) throw new Error(`Maru has no day-2 line: ${day2Heard.join(' / ')}`);
      // Pell's shop says what each tool opens (content, read from the bundle)
      const tools = await page.eval<string[]>(`(__game.bundle.npcs['core/trader'].topics ?? []).filter((t) => t.ask === 'What each tool opens').flatMap((t) => t.lines)`);
      for (const tool of ['Basket', 'Trowel', 'Axe', 'Staff']) if (!tools.some((l) => l.startsWith(tool))) throw new Error(`Pell's tool line has no ${tool}`);
      log('Maru said the day-2 line; Pell holds the line of what each tool opens');
    } else {
      const hour = await page.eval<number>('__e2e.hour()');
      log(`game hour ${hour}:00 before the sun bank; sunleaf opens 12:00 to 20:00`);
      if (hour < 12 || hour >= 20) throw new Error(`the sunleaf is closed at ${hour}:00: the run took too long to reach the bank`);
      await me.gather('core/sun-herbs', 'core/sunleaf', 1);
      // the walk back to town can meet 20:00 on a slow machine (pastDusk)
      await me.pastDusk('Pell', () => me.enterShop(trader, 'walk'));
      await me.a();
      await me.talkThrough('Herbs for Pell');
      await me.talkThrough();
      await me.idle('handing in the herbs');
      await me.leaveShop();
      if ((await me.quest('core/herbs-for-pell')) !== 'done') throw new Error('herbs-for-pell is not done');
      const p = await page.eval<{ gold: number; recipes: string[] }>('__e2e.player()');
      if (p.gold !== paid + 30_000) throw new Error(`gold is ${p.gold} mg after the herbs, not ${paid + 30_000}`);
      if (!p.recipes.includes('core/herb-stew')) throw new Error('the herb-stew recipe was not learned');
      log(`handed the sunleaf to Pell: the herb stew and ${p.gold} mg`);
      await stretches(page, log, name, "Pell's hand-in");
    }

    if (page.errors.length > 0) throw new Error(`page errors:\n${page.errors.join('\n')}`);
  } catch (err) {
    if (err instanceof Stop) {
      log(`stopped after the "${err.message}" screenshot (E2E_UNTIL)`);
      return;
    }
    await me.snap('failed').catch(() => undefined);
    const where = await page
      .eval<string>(`(() => {
        const a = document.querySelector('.tbtn.a')?.getBoundingClientRect();
        const hit = a ? document.elementFromPoint(a.left + a.width / 2, a.top + a.height / 2) : null;
        const before = { state: __e2e.state(), layers: [...document.querySelectorAll('#ui > .layer')].map((l) => l.className), bag: __e2e.player().bag,
          hit: hit ? hit.tagName + '.' + hit.className : null, focus: document.activeElement?.tagName + '.' + document.activeElement?.className };
        __game.ui.handle('a');
        return JSON.stringify({ ...before, afterA: [...document.querySelectorAll('#ui > .layer')].map((l) => l.className) });
      })()`)
      .catch(() => 'no state');
    console.error(`[${name}] ${where}`);
    console.error(`[${name}] input log:\n${(await page.eval<string[]>('window.__e2eLog').catch(() => [])).join('\n')}`);
    if (page.errors.length) console.error(`[${name}] page errors:\n${page.errors.join('\n')}`);
    throw err;
  } finally {
    page.close();
  }
}

const RUNS: Run[] = [
  { name: 'phone', viewport: PHONE, race: 'Elf', pocket: 'core/west-bank' },
  { name: 'desktop', viewport: DESKTOP, race: 'Human', pocket: 'core/north-meadow' },
  { name: 'slid-bank', viewport: DESKTOP, race: 'Skeleton', pocket: 'core/slid-bank', toAxe: true },
  // E2E_ONLY=phone-lucky: the phone run on the lucky-bowl seed, to the stew
  { name: 'phone-lucky', viewport: PHONE, race: 'Elf', pocket: LUCKY_BOWL.pocket, lucky: true },
];

async function main(): Promise<void> {
  const remote = process.env.E2E_URL;
  if (!remote && !existsSync(join(DIST, 'index.html'))) throw new Error('no game/dist: run "pnpm build" first');
  mkdirSync(OUT, { recursive: true });
  const local = remote ? null : await serve();
  const url = remote ?? local?.url ?? '';
  const browser = await Browser.launch();
  const only = process.env.E2E_ONLY;
  const skip = (process.env.E2E_SKIP ?? '').split(',');
  try {
    for (const run of RUNS) {
      if (only ? only !== run.name : run.lucky || skip.includes(run.name)) continue;
      const t0 = Date.now();
      await play(browser, url, run);
      console.log(`[${run.name}] opening finished in ${Math.round((Date.now() - t0) / 1000)} s`);
    }
  } finally {
    await browser.close();
    local?.server.close();
  }
  console.log(`screenshots in ${OUT}`);
}

// valley-walk.ts imports IN_PAGE for the planner and sets E2E_NO_MAIN first; every other caller plays the opening, as it always did
if (!process.env.E2E_NO_MAIN) {
  main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
