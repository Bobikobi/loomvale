/**
 * The real transport: one listener for the players, which upgrades `/live` and serves nothing else, and a second
 * one, on the private network, for the API's calls.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocketServer, type WebSocket } from 'ws';

import { ROUTES } from './routes';
import type { Connection, Socket, Transport } from './transport';

export interface WsOptions {
  port: number;
  host: string;
  internalPort: number;
  internalHost: string;
  /** a browser says which page opened a socket: any other page is turned away. A caller that names none is no browser */
  origins: string[];
  internal: (method: string, path: string, authorization: string, body: string) => number;
  /** the longest message a player may send: the first carries the token with its block list */
  maxMessageBytes?: number;
  maxConnections?: number;
  pingMs?: number;
}

const INTERNAL_BODY_BYTES = 64 * 1024;
/** how long a closing handshake may take before the socket is cut */
const CUT_MS = 2000;

export class WsTransport implements Transport {
  private live: Server;
  private inner: Server;
  private sockets: WebSocketServer;
  private alive = new Set<WebSocket>();
  private ping: NodeJS.Timeout | undefined;

  constructor(private options: WsOptions) {
    this.live = createServer((_request, response) => void response.writeHead(404).end());
    this.live.maxConnections = options.maxConnections ?? 1500;
    this.live.headersTimeout = 5000;
    this.sockets = new WebSocketServer({ noServer: true, maxPayload: options.maxMessageBytes ?? 32 * 1024, perMessageDeflate: false });
    this.inner = createServer((request, response) => {
      const chunks: Buffer[] = [];
      let size = 0;
      request.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > INTERNAL_BODY_BYTES) request.destroy();
        else chunks.push(chunk);
      });
      request.on('end', () => {
        const status = options.internal(request.method ?? '', request.url ?? '', request.headers.authorization ?? '', Buffer.concat(chunks).toString('utf8'));
        response.writeHead(status).end();
      });
    });
  }

  get port(): number {
    return (this.live.address() as AddressInfo).port;
  }

  get internalPort(): number {
    return (this.inner.address() as AddressInfo).port;
  }

  async listen(accept: (socket: Socket) => Connection): Promise<void> {
    this.live.on('upgrade', (request, stream, head) => {
      stream.on('error', () => stream.destroy());
      const origin = request.headers.origin;
      if (request.url !== ROUTES.live.path || (origin !== undefined && !this.options.origins.includes(origin))) {
        stream.destroy();
        return;
      }
      this.sockets.handleUpgrade(request, stream, head, (ws) => this.serve(ws, accept));
    });
    // a phone that vanished says nothing: ask, and cut the ones that do not answer
    this.ping = setInterval(() => {
      for (const ws of this.sockets.clients) {
        if (!this.alive.delete(ws)) ws.terminate();
        else ws.ping();
      }
    }, this.options.pingMs ?? 10_000);
    await new Promise<void>((resolve) => this.live.listen(this.options.port, this.options.host, resolve));
    await new Promise<void>((resolve) => this.inner.listen(this.options.internalPort, this.options.internalHost, resolve));
  }

  private serve(ws: WebSocket, accept: (socket: Socket) => Connection): void {
    // eslint-disable-next-line prefer-const -- `accept` may close the socket before it has returned
    let connection: Connection | undefined;
    let done = false;
    const end = (): void => {
      if (done) return;
      done = true;
      this.alive.delete(ws);
      connection?.closed();
    };
    this.alive.add(ws);
    ws.on('pong', () => {
      if (!done) this.alive.add(ws);
    });
    ws.on('close', end);
    // `ws` closes the socket itself after an error
    ws.on('error', () => {});
    connection = accept({
      send: (data) => {
        if (ws.readyState === ws.OPEN) ws.send(data);
      },
      close: (code, reason) => {
        ws.close(code, reason);
        setTimeout(() => ws.terminate(), CUT_MS).unref();
        // the relay counts it gone now, not when the other side answers
        end();
      },
      buffered: () => ws.bufferedAmount,
    });
    if (done) connection.closed();
    ws.on('message', (data, binary) => {
      if (done) return;
      connection.message(binary ? new Uint8Array(data as Buffer) : new Uint8Array());
    });
  }

  async stop(): Promise<void> {
    clearInterval(this.ping);
    for (const ws of this.sockets.clients) ws.terminate();
    await Promise.all([this.live, this.inner].map((server) => new Promise<void>((resolve) => server.close(() => resolve()))));
  }
}
