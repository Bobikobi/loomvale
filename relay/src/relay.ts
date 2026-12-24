/**
 * The relay (docs/design/PRESENCE.md): where each connected player is, kept in memory, and each step passed on to
 * the players near them. It owns no game state and decides nothing that lasts.
 *
 * `tick` builds each cell's frame once and sends the same bytes to every viewer of it. It is synchronous from end
 * to end: the calls to the API are queued in the outbox and sent outside it.
 */
import { randomInt } from 'node:crypto';

import { moveReach } from '@game/kernel';

import { DEFAULT_LIMITS, type Limits } from './config';
import { Outbox, type Api, type MoveReport } from './outbox';
import { readToken, tokenId, type TokenClaims } from './token';
import { CLOSE, type Connection, type Socket } from './transport';
import {
  CHUNK, FLAG_BLOCKED, FLAG_FIRE, REC, decodeClient, encodeBusy, encodeEvents, encodeSnap, encodeSnapshot, encodeView, encodeWelcome, motionByte,
  type EventRecord, type Figure, type Report,
} from './wire';

export interface RelayOptions {
  world: string;
  tokenSecret: string;
  /** the kernel's parameters the reach rule reads */
  reach: { move_reach_max: number };
  /** the fastest a tile is walked (`fastestStepMs`): the relay knows no load, so it refuses nothing the kernel would take */
  stepMs: number;
  api: Api;
  /** milliseconds since 1970: the world's clock is the box's */
  now: () => number;
  limits?: Partial<Limits>;
  /** a whole number under `max`; only the tests give one */
  random?: (max: number) => number;
}

const IDLE = 0;
const WALK = 1;

/** A budget that fills with time: `rate` a second, `burst` at most. */
class Bucket {
  private milli: number;
  private at: number;
  constructor(private rate: number, private burst: number, now: number) {
    this.milli = burst * 1000;
    this.at = now;
  }
  take(now: number): boolean {
    this.milli = Math.min(this.burst * 1000, this.milli + Math.max(0, now - this.at) * this.rate);
    this.at = now;
    if (this.milli < 1000) return false;
    this.milli -= 1000;
    return true;
  }
}

interface Player {
  socket: Socket;
  account: string;
  pid: number;
  card: Pick<TokenClaims, 'name' | 'spr' | 'look' | 'worn'>;
  fire: boolean;
  blocked: Set<string>;
  inbound: Bucket;

  x: number;
  y: number;
  face: number;
  pose: number;
  gait: number;
  /** when the position last changed hands, for the reach rule */
  movedAt: number;
  reportedAt: number;
  /** time to walk with, one budget an axis: a diagonal staircase costs each axis its own tiles */
  creditX: number;
  creditY: number;
  creditAt: number;
  changedAt: number;
  dirty: boolean;
  snap: boolean;

  /** what viewers were last told */
  sent: { key: string; moving: boolean; x: number; y: number } | undefined;
  /** the cell whose 3 by 3 this viewer holds */
  view: { cx: number; cy: number } | undefined;
  /** since when the viewer has been owed everything anew: at its join, after a block, after a full queue */
  staleSince: number | undefined;

  moves: MoveReport[];
  movesSince: number;
}

interface Cell {
  cx: number;
  cy: number;
  members: Set<Player>;
  records: { player: Player | undefined; record: EventRecord }[];
  events?: Uint8Array;
  snapshot?: Uint8Array;
}

const keyOf = (cx: number, cy: number): string => `${cx},${cy}`;
const chunkOf = (tile: number): number => Math.floor(tile / CHUNK);
const local = (tile: number): number => tile - chunkOf(tile) * CHUNK;
const blockedPair = (a: Player, b: Player): boolean => a.blocked.has(b.account) || b.blocked.has(a.account);

export class Relay {
  private limits: Limits;
  private outbox = new Outbox();
  private players = new Map<string, Player>();
  private pids = new Set<number>();
  private cells = new Map<string, Cell>();
  private waiting = new Map<Socket, number>();
  private revoked = new Map<string, number>();
  /** the latest block list of an account, for as long as a token sealed before it can still be alive */
  private blockLists = new Map<string, { blocked: string[]; until: number }>();
  /** the tokens that have opened a socket, until each would have expired anyway */
  private used = new Map<string, number>();
  /** readers found too far behind inside a tick: closed after it, so their leaving reaches the next frame */
  private slow: Socket[] = [];
  private joins: Bucket;
  /** a token sealed before this moment opens nothing: what was held against it went with the old process */
  private startedAt: number;
  private random: (max: number) => number;

  constructor(private options: RelayOptions) {
    this.limits = { ...DEFAULT_LIMITS, ...options.limits };
    this.joins = new Bucket(this.limits.joinsPerSecond, this.limits.joinBurst, options.now());
    this.random = options.random ?? ((max) => randomInt(max));
    this.startedAt = options.now();
  }

  accept(socket: Socket): Connection {
    let player: Player | undefined;
    if (this.waiting.size >= this.limits.maxPending) {
      socket.close(CLOSE.busy, 'busy');
      return { message: () => {}, closed: () => {} };
    }
    this.waiting.set(socket, this.options.now() + this.limits.helloDeadlineMs);
    return {
      message: (data) => {
        if (player) {
          if (this.players.get(player.account) === player) this.heard(player, data);
          return;
        }
        if (!this.waiting.delete(socket)) return;
        player = this.hello(socket, data);
      },
      closed: () => {
        this.waiting.delete(socket);
        if (player && this.players.get(player.account) === player) {
          this.remove(player);
          this.flush(player);
          const account = player.account;
          this.outbox.push(account, () => this.options.api.disconnect(account), false);
        }
      },
    };
  }

  private hello(socket: Socket, data: Uint8Array): Player | undefined {
    const now = this.options.now();
    const message = decodeClient(data);
    if (message?.kind !== 'hello') {
      socket.close(CLOSE.bad, 'expected a token');
      return undefined;
    }
    const claims = readToken(this.options.tokenSecret, this.options.world, now, this.limits.maxTokenMs, message.token);
    // a token signed before a revocation expires before the mark does: a later one is the API letting the account back
    const id = tokenId(message.token);
    // one token, one socket: a copy of it opens nothing
    if (!claims || claims.iat < this.startedAt || claims.exp <= (this.revoked.get(claims.acc) ?? 0) || this.used.has(id)) {
      socket.close(CLOSE.refused, 'token refused');
      return undefined;
    }
    const old = this.players.get(claims.acc);
    if ((!old && this.players.size >= this.limits.maxPlayers) || !this.joins.take(now)) {
      // spread the return: after a restart everyone asks at once
      socket.send(encodeBusy(1000 + this.random(4000)));
      socket.close(CLOSE.busy, 'busy');
      return undefined;
    }
    this.used.set(id, claims.exp);
    // a token sealed before the latest change of the list does not bring the old one back
    const changed = this.blockLists.get(claims.acc);
    const blocked = changed && claims.exp <= changed.until ? changed.blocked : claims.blk;
    if (old) {
      this.remove(old);
      this.flush(old);
      old.socket.close(CLOSE.replaced, 'opened elsewhere');
    }
    let pid = 0;
    while (pid === 0 || this.pids.has(pid)) pid = this.random(2 ** 32);
    const tile = this.options.stepMs;
    // a player still here has walked past the tile the token was sealed with, and a new socket refills no budget
    const [x, y] = old ? [old.x, old.y] : claims.at;
    const reach = old ?? { movedAt: now, creditX: 2 * tile, creditY: 2 * tile, creditAt: now };
    const player: Player = {
      socket, account: claims.acc, pid,
      card: { name: claims.name, spr: claims.spr, look: claims.look, worn: claims.worn },
      fire: claims.fire,
      blocked: new Set(blocked),
      inbound: new Bucket(this.limits.inboundPerSecond, this.limits.inboundBurst, now),
      x, y, face: 4, pose: IDLE, gait: 0,
      movedAt: reach.movedAt, reportedAt: now, creditX: reach.creditX, creditY: reach.creditY, creditAt: reach.creditAt, changedAt: now,
      dirty: false, snap: false, sent: undefined, view: undefined, staleSince: now,
      moves: [], movesSince: now,
    };
    this.players.set(claims.acc, player);
    this.pids.add(pid);
    socket.send(encodeWelcome(pid, now >>> 0));
    if (!old) this.outbox.push(claims.acc, () => this.options.api.connect(claims.acc), false);
    return player;
  }

  private heard(player: Player, data: Uint8Array): void {
    const now = this.options.now();
    if (!player.inbound.take(now)) {
      player.socket.close(CLOSE.flood, 'too many messages');
      return;
    }
    const message = decodeClient(data);
    if (message?.kind !== 'report') {
      player.socket.close(CLOSE.bad, 'not a report');
      return;
    }
    this.report(player, message, now);
  }

  /** The live check (G56): the kernel's reach from the last accepted tile, and no more tiles over time than a run makes. */
  private report(p: Player, r: Report, now: number): void {
    const step = this.options.stepMs;
    const most = this.options.reach.move_reach_max * step;
    const idle = Math.max(0, now - p.creditAt);
    p.creditX = Math.min(most, p.creditX + idle);
    p.creditY = Math.min(most, p.creditY + idle);
    p.creditAt = now;
    const dx = Math.abs(r.x - p.x);
    const dy = Math.abs(r.y - p.y);
    const reach = moveReach(this.options.reach, now - p.movedAt, step);
    if (Math.max(dx, dy) > reach || dx * step > p.creditX || dy * step > p.creditY) {
      p.snap = true;
      return;
    }
    p.creditX -= dx * step;
    p.creditY -= dy * step;
    p.movedAt = now;
    p.reportedAt = now;
    if (dx !== 0 || dy !== 0) {
      p.x = r.x;
      p.y = r.y;
      if (p.moves.length === 0) p.movesSince = now;
      p.moves.push({ at: [r.x, r.y], ms: now, gait: r.gait });
      if (p.moves.length >= this.limits.batchMax) this.flush(p);
    }
    const moving = r.pose === WALK;
    const changed = r.pose !== p.pose || r.face !== p.face || (moving && r.gait !== p.gait);
    const drifted = moving && p.sent !== undefined && Math.max(Math.abs(p.x - p.sent.x), Math.abs(p.y - p.sent.y)) >= this.limits.refreshTiles;
    // a figure standing still is only told of a move it did not walk
    const shifted = !moving && (dx !== 0 || dy !== 0);
    p.face = r.face;
    p.pose = r.pose;
    p.gait = r.gait;
    if (changed || drifted || shifted) {
      p.dirty = true;
      p.changedAt = now;
    }
  }

  private flush(p: Player): void {
    if (p.moves.length === 0) return;
    const moves = p.moves;
    const account = p.account;
    p.moves = [];
    this.outbox.push(account, () => this.options.api.moves(account, moves), true);
  }

  /**
   * The API's word on a player: the tile the kernel has them on after an action, their fire, or with `snap` that it
   * refused their walk, and then the steps not yet sent start from a tile it does not have.
   */
  placed(account: string, at: [number, number] | undefined, options: { fire?: boolean; snap?: boolean } = {}): void {
    const p = this.players.get(account);
    if (!p) return;
    const now = this.options.now();
    if (at) {
      [p.x, p.y] = at;
      p.movedAt = now;
    }
    if (options.fire !== undefined) p.fire = options.fire;
    if (options.snap) {
      p.moves = [];
      p.snap = true;
    }
    p.changedAt = now;
    p.dirty = true;
  }

  /** The account's whole block list, anew. Everyone it names or named is owed their view again. */
  blocks(account: string, blocked: string[]): void {
    const now = this.options.now();
    this.blockLists.set(account, { blocked, until: now + this.limits.maxTokenMs });
    const p = this.players.get(account);
    if (!p) return;
    const touched = [account, ...p.blocked, ...blocked];
    p.blocked = new Set(blocked);
    for (const other of touched) {
      const q = this.players.get(other);
      if (q) q.staleSince ??= now;
    }
  }

  /** An account held or closed: its socket goes, and no token signed until now opens another. */
  revoke(account: string): void {
    this.revoked.set(account, this.options.now() + this.limits.maxTokenMs);
    this.players.get(account)?.socket.close(CLOSE.revoked, 'revoked');
  }

  private cell(cx: number, cy: number): Cell {
    const key = keyOf(cx, cy);
    let cell = this.cells.get(key);
    if (!cell) this.cells.set(key, (cell = { cx, cy, members: new Set(), records: [] }));
    return cell;
  }

  private remove(p: Player): void {
    this.players.delete(p.account);
    this.pids.delete(p.pid);
    if (!p.sent) return;
    const cell = this.cells.get(p.sent.key)!;
    cell.members.delete(p);
    cell.records.push({ player: undefined, record: { kind: REC.leave, pid: p.pid } });
  }

  private figure(p: Player): Figure {
    return {
      pid: p.pid, x: local(p.x), y: local(p.y), face: p.face, motion: motionByte(p.pose, p.gait), flags: p.fire ? FLAG_FIRE : 0,
      sprite: p.card.spr, look: p.card.look, worn: p.card.worn, name: p.card.name ?? '',
    };
  }

  /** A blocked pair sees a figure with no name and no look, and nothing of its fire. */
  private seenBy(viewer: Player, other: Player, figure: Figure): Figure {
    return blockedPair(viewer, other) ? { ...figure, flags: FLAG_BLOCKED, sprite: 0, look: 0, worn: [], name: '' } : figure;
  }

  private eventsFor(viewer: Player, cell: Cell, clock: number): Uint8Array | undefined {
    if (cell.records.length === 0) return undefined;
    const own = cell.records.some(({ player, record }) => player !== undefined && record.kind !== REC.leave && blockedPair(viewer, player));
    if (!own) return (cell.events ??= encodeEvents(clock, cell.cx, cell.cy, cell.records.map((r) => r.record)));
    const records = cell.records.map(({ player, record }): EventRecord => {
      if (!player || !blockedPair(viewer, player)) return record;
      if (record.kind === REC.enter) return { kind: REC.enter, figure: this.seenBy(viewer, player, record.figure) };
      return record.kind === REC.leave ? record : { ...record, flags: FLAG_BLOCKED };
    });
    return encodeEvents(clock, cell.cx, cell.cy, records);
  }

  private snapshotFor(viewer: Player, cell: Cell, clock: number): Uint8Array | undefined {
    if (cell.members.size === 0) return undefined;
    const members = [...cell.members];
    if (!members.some((p) => blockedPair(viewer, p))) return (cell.snapshot ??= encodeSnapshot(clock, cell.cx, cell.cy, members.map((p) => this.figure(p))));
    return encodeSnapshot(clock, cell.cx, cell.cy, members.map((p) => this.seenBy(viewer, p, this.figure(p))));
  }

  /** What changed for one player since the last frame: at most one change of cell or one motion record. */
  private record(p: Player, now: number): void {
    const cx = chunkOf(p.x);
    const cy = chunkOf(p.y);
    const key = keyOf(cx, cy);
    const moving = p.pose === WALK;
    const was = p.sent;
    if (was?.key !== key) {
      if (was) {
        const from = this.cells.get(was.key)!;
        from.members.delete(p);
        from.records.push({ player: p, record: { kind: REC.leave, pid: p.pid } });
      }
      const to = this.cell(cx, cy);
      to.members.add(p);
      to.records.push({ player: p, record: { kind: REC.enter, figure: this.figure(p) } });
    } else if (p.dirty) {
      const kind = !moving ? REC.stop : was.moving ? REC.turn : REC.start;
      this.cells.get(key)!.records.push({
        player: p,
        record: { kind, pid: p.pid, age: Math.min(255, now - p.changedAt), x: local(p.x), y: local(p.y), face: p.face, motion: motionByte(p.pose, p.gait), flags: p.fire ? FLAG_FIRE : 0 },
      });
    } else return;
    p.dirty = false;
    p.sent = { key, moving, x: p.x, y: p.y };
  }

  private send(viewer: Player, now: number, clock: number): void {
    const cx = chunkOf(viewer.x);
    const cy = chunkOf(viewer.y);
    const { queueLimitBytes: limit, staleCloseMs } = this.limits;
    const queued = viewer.socket.buffered();
    if (viewer.snap && queued <= limit) {
      viewer.socket.send(encodeSnap(viewer.x, viewer.y));
      viewer.snap = false;
    }
    const reset = viewer.staleSince !== undefined;
    if (reset && queued > limit / 4) {
      if (now - viewer.staleSince! > staleCloseMs) this.slow.push(viewer.socket);
      return;
    }
    const out: Uint8Array[] = [];
    const moved = !viewer.view || viewer.view.cx !== cx || viewer.view.cy !== cy;
    if (reset || moved) out.push(encodeView(clock, cx, cy, reset));
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const cell = this.cells.get(keyOf(cx + dx, cy + dy));
        if (!cell) continue;
        const held = !reset && viewer.view !== undefined && Math.abs(cell.cx - viewer.view.cx) <= 1 && Math.abs(cell.cy - viewer.view.cy) <= 1;
        const frame = held ? this.eventsFor(viewer, cell, clock) : this.snapshotFor(viewer, cell, clock);
        if (frame) out.push(frame);
      }
    }
    // a snapshot goes to an emptied queue whatever its size; changes go only while there is room
    if (!reset && queued + out.reduce((sum, f) => sum + f.length, 0) > limit) {
      viewer.staleSince = now;
      return;
    }
    viewer.view = { cx, cy };
    viewer.staleSince = undefined;
    for (const frame of out) viewer.socket.send(frame);
  }

  tick(): void {
    const now = this.options.now();
    const clock = now >>> 0;
    for (const [socket, deadline] of this.waiting) {
      if (now < deadline) continue;
      this.waiting.delete(socket);
      socket.close(CLOSE.late, 'no token');
    }
    for (const [account, until] of this.revoked) if (now >= until) this.revoked.delete(account);
    for (const [account, { until }] of this.blockLists) if (now >= until) this.blockLists.delete(account);
    for (const [id, exp] of this.used) if (now >= exp) this.used.delete(id);
    for (const p of this.players.values()) {
      if (p.pose === WALK && now - p.reportedAt >= this.limits.idleStopMs) {
        p.pose = IDLE;
        p.dirty = true;
        p.changedAt = now;
      }
      if (p.moves.length > 0 && now - p.movesSince >= this.limits.batchMs) this.flush(p);
      this.record(p, now);
    }
    for (const p of [...this.players.values()]) this.send(p, now, clock);
    for (const [key, cell] of this.cells) {
      cell.records = [];
      cell.events = undefined;
      cell.snapshot = undefined;
      if (cell.members.size === 0) this.cells.delete(key);
    }
    for (const socket of this.slow.splice(0)) socket.close(CLOSE.slow, 'too slow');
  }
}
