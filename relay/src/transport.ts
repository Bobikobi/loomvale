/**
 * What the relay needs of a socket, and nothing else: the real one is a WebSocket, the tests' one is in memory.
 */

export interface Socket {
  send(data: Uint8Array): void;
  close(code: number, reason: string): void;
  /** bytes sent here that have not left the box yet */
  buffered(): number;
}

export interface Connection {
  message(data: Uint8Array): void;
  closed(): void;
}

export interface Transport {
  listen(accept: (socket: Socket) => Connection): Promise<void>;
  stop(): Promise<void>;
}

export const CLOSE = { shutdown: 1001, busy: 1013, bad: 4000, replaced: 4001, refused: 4002, flood: 4003, revoked: 4004, slow: 4005, late: 4006 } as const;

/** One end of an in-memory socket. `reading = false` is a phone that has stopped taking bytes. */
export class MemoryClient implements Socket {
  inbox: Uint8Array[] = [];
  /** what a client that is not reading has not taken */
  waiting: Uint8Array[] = [];
  reading = true;
  closedWith: number | undefined;
  private connection!: Connection;

  attach(connection: Connection): void {
    this.connection = connection;
  }

  send(data: Uint8Array): void {
    if (this.closedWith !== undefined) return;
    (this.reading ? this.inbox : this.waiting).push(data);
  }

  close(code: number): void {
    if (this.closedWith !== undefined) return;
    this.closedWith = code;
    this.connection?.closed();
  }

  buffered(): number {
    return this.waiting.reduce((sum, data) => sum + data.length, 0);
  }

  /** the client's side */
  say(data: Uint8Array): void {
    if (this.closedWith === undefined) this.connection.message(data);
  }

  resume(): void {
    this.reading = true;
    this.inbox.push(...this.waiting);
    this.waiting = [];
  }

  drain(): Uint8Array[] {
    return this.inbox.splice(0);
  }
}

export class MemoryTransport implements Transport {
  private accept: ((socket: Socket) => Connection) | undefined;

  listen(accept: (socket: Socket) => Connection): Promise<void> {
    this.accept = accept;
    return Promise.resolve();
  }

  stop(): Promise<void> {
    this.accept = undefined;
    return Promise.resolve();
  }

  connect(): MemoryClient {
    if (!this.accept) throw new Error('nothing is listening');
    const client = new MemoryClient();
    client.attach(this.accept(client));
    return client;
  }
}
