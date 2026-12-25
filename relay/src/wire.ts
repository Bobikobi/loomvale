/**
 * The bytes of the live socket, both ways. Byte 0 is the version, byte 1 the kind; integers only, little end first.
 * A cell is a chunk of 64 by 64 tiles: a tile inside it takes one byte an axis.
 */

export const WIRE_VERSION = 1;
export const CHUNK = 64;

export const C = { hello: 1, report: 2 } as const;
export const S = { welcome: 1, view: 2, snapshot: 3, events: 4, snap: 5, busy: 6 } as const;
export const REC = { enter: 1, start: 2, turn: 3, stop: 4, leave: 5 } as const;
export const POSES = ['idle', 'walk', 'work', 'fall', 'rest'] as const;
/** the gaits of the kernel, in its order: walk, run, sneak, slow walk */
export const GAIT_COUNT = 4;
export const FLAG_FIRE = 1;
export const FLAG_BLOCKED = 2;

/** pose in the low three bits, gait in the two above */
export const motionByte = (pose: number, gait: number): number => pose | (gait << 3);

export interface Figure {
  pid: number;
  x: number;
  y: number;
  face: number;
  motion: number;
  flags: number;
  sprite: number;
  look: number;
  worn: number[];
  name: string;
}

export type EventRecord =
  | { kind: typeof REC.enter; figure: Figure }
  | { kind: typeof REC.start | typeof REC.turn | typeof REC.stop; pid: number; age: number; x: number; y: number; face: number; motion: number; flags: number }
  | { kind: typeof REC.leave; pid: number };

class Writer {
  private bytes: number[] = [];
  constructor(kind: number) {
    this.u8(WIRE_VERSION).u8(kind);
  }
  u8(v: number): this {
    this.bytes.push(v & 0xff);
    return this;
  }
  u16(v: number): this {
    return this.u8(v).u8(v >>> 8);
  }
  u32(v: number): this {
    return this.u16(v).u16(v >>> 16);
  }
  raw(data: Uint8Array): this {
    for (const b of data) this.bytes.push(b);
    return this;
  }
  done(): Uint8Array {
    return Uint8Array.from(this.bytes);
  }
}

class Reader {
  private at = 0;
  private view: DataView;
  constructor(private data: Uint8Array) {
    this.view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  }
  private take(n: number): number {
    const from = this.at;
    this.at += n;
    if (this.at > this.data.length) throw new RangeError('short message');
    return from;
  }
  u8(): number {
    return this.view.getUint8(this.take(1));
  }
  u16(): number {
    return this.view.getUint16(this.take(2), true);
  }
  i16(): number {
    return this.view.getInt16(this.take(2), true);
  }
  u32(): number {
    return this.view.getUint32(this.take(4), true);
  }
  i32(): number {
    return this.view.getInt32(this.take(4), true);
  }
  raw(n: number): Uint8Array {
    const from = this.take(n);
    return this.data.subarray(from, this.at);
  }
  end(): void {
    if (this.at !== this.data.length) throw new RangeError('long message');
  }
}

function writeFigure(w: Writer, f: Figure): void {
  const name = new TextEncoder().encode(f.name);
  w.u32(f.pid).u8(f.x).u8(f.y).u8(f.face).u8(f.motion).u8(f.flags).u16(f.sprite).u8(f.look).u8(f.worn.length);
  for (const id of f.worn) w.u16(id);
  w.u8(name.length).raw(name);
}

function readFigure(r: Reader): Figure {
  const head = { pid: r.u32(), x: r.u8(), y: r.u8(), face: r.u8(), motion: r.u8(), flags: r.u8(), sprite: r.u16(), look: r.u8() };
  const worn = Array.from({ length: r.u8() }, () => r.u16());
  return { ...head, worn, name: new TextDecoder().decode(r.raw(r.u8())) };
}

export const encodeWelcome = (pid: number, clock: number): Uint8Array => new Writer(S.welcome).u32(pid).u32(clock).done();

/** The viewer's cell: the client forgets every figure outside the 3 by 3 around it, or with `reset` every figure. */
export const encodeView = (clock: number, cx: number, cy: number, reset: boolean): Uint8Array =>
  new Writer(S.view).u32(clock).u16(cx).u16(cy).u8(reset ? 1 : 0).done();

/** Everyone in a cell: it replaces what the client held in that cell. */
export function encodeSnapshot(clock: number, cx: number, cy: number, figures: Figure[]): Uint8Array {
  const w = new Writer(S.snapshot).u32(clock).u16(cx).u16(cy).u16(figures.length);
  for (const f of figures) writeFigure(w, f);
  return w.done();
}

/** What changed in a cell. A `leave` removes the figure only if the client holds it in this cell. */
export function encodeEvents(clock: number, cx: number, cy: number, records: EventRecord[]): Uint8Array {
  const w = new Writer(S.events).u32(clock).u16(cx).u16(cy).u16(records.length);
  for (const rec of records) {
    w.u8(rec.kind);
    if (rec.kind === REC.enter) writeFigure(w, rec.figure);
    else if (rec.kind === REC.leave) w.u32(rec.pid);
    else w.u32(rec.pid).u8(rec.age).u8(rec.x).u8(rec.y).u8(rec.face).u8(rec.motion).u8(rec.flags);
  }
  return w.done();
}

export const encodeSnap = (x: number, y: number): Uint8Array => new Writer(S.snap).u32(x).u32(y).done();
export const encodeBusy = (retryMs: number): Uint8Array => new Writer(S.busy).u16(retryMs).done();

export type ServerMessage =
  | { kind: 'welcome'; pid: number; clock: number }
  | { kind: 'view'; clock: number; cx: number; cy: number; reset: boolean }
  | { kind: 'snapshot'; clock: number; cx: number; cy: number; figures: Figure[] }
  | { kind: 'events'; clock: number; cx: number; cy: number; records: EventRecord[] }
  | { kind: 'snap'; x: number; y: number }
  | { kind: 'busy'; retryMs: number };

/** The client's side of the wire; the tests read with it. */
export function decodeServer(data: Uint8Array): ServerMessage {
  const r = new Reader(data);
  if (r.u8() !== WIRE_VERSION) throw new RangeError('unknown version');
  const kind = r.u8();
  let message: ServerMessage;
  if (kind === S.welcome) message = { kind: 'welcome', pid: r.u32(), clock: r.u32() };
  else if (kind === S.view) message = { kind: 'view', clock: r.u32(), cx: r.i16(), cy: r.i16(), reset: r.u8() === 1 };
  else if (kind === S.snapshot) {
    const head = { clock: r.u32(), cx: r.i16(), cy: r.i16() };
    message = { kind: 'snapshot', ...head, figures: Array.from({ length: r.u16() }, () => readFigure(r)) };
  } else if (kind === S.events) {
    const head = { clock: r.u32(), cx: r.i16(), cy: r.i16() };
    const records = Array.from({ length: r.u16() }, (): EventRecord => {
      const rec = r.u8();
      if (rec === REC.enter) return { kind: REC.enter, figure: readFigure(r) };
      if (rec === REC.leave) return { kind: REC.leave, pid: r.u32() };
      if (rec !== REC.start && rec !== REC.turn && rec !== REC.stop) throw new RangeError('unknown record');
      return { kind: rec, pid: r.u32(), age: r.u8(), x: r.u8(), y: r.u8(), face: r.u8(), motion: r.u8(), flags: r.u8() };
    });
    message = { kind: 'events', ...head, records };
  } else if (kind === S.snap) message = { kind: 'snap', x: r.i32(), y: r.i32() };
  else if (kind === S.busy) message = { kind: 'busy', retryMs: r.u16() };
  else throw new RangeError('unknown kind');
  r.end();
  return message;
}

export const encodeHello = (token: string): Uint8Array => new Writer(C.hello).raw(new TextEncoder().encode(token)).done();

export interface Report {
  x: number;
  y: number;
  /** eight facings */
  face: number;
  pose: number;
  gait: number;
}

export const encodeReport = (r: Report): Uint8Array => new Writer(C.report).u32(r.x).u32(r.y).u8(r.face).u8(motionByte(r.pose, r.gait)).done();

export type ClientMessage = { kind: 'hello'; token: string } | ({ kind: 'report' } & Report);

/** A client's message, or `undefined` for anything that is not one. */
export function decodeClient(data: Uint8Array): ClientMessage | undefined {
  try {
    const r = new Reader(data);
    if (r.u8() !== WIRE_VERSION) return undefined;
    const kind = r.u8();
    if (kind === C.hello) return { kind: 'hello', token: new TextDecoder().decode(r.raw(data.length - 2)) };
    if (kind !== C.report) return undefined;
    const x = r.i32();
    const y = r.i32();
    const face = r.u8();
    const motion = r.u8();
    r.end();
    const pose = motion & 7;
    const gait = motion >> 3;
    if (face > 7 || pose >= POSES.length || gait >= GAIT_COUNT) return undefined;
    return { kind: 'report', x, y, face, pose, gait };
  } catch {
    return undefined;
  }
}
