/**
 * The relay as it would run on a machine. Nothing starts it: no script, no container, no default. It refuses to
 * start without RELAY=on (config.ts), before it reads a file or opens a port.
 */
import { readFileSync } from 'node:fs';

import { fastestStepMs, type Bundle } from '@game/kernel';

import { httpApi } from './api-client';
import { DEFAULT_LIMITS, RelayBootError, configFromEnv, type RelayEnv } from './config';
import { Relay } from './relay';
import { handleInternal } from './routes';
import { WsTransport } from './ws-transport';

let config: RelayEnv;
try {
  config = configFromEnv(process.env);
} catch (error) {
  if (!(error instanceof RelayBootError)) throw error;
  console.error(`loomvale relay refuses to start: ${error.message}`);
  process.exit(1);
}

const bundle = JSON.parse(readFileSync(config.bundlePath, 'utf8')) as Bundle;
const relay = new Relay({
  world: config.world,
  tokenSecret: config.tokenSecret,
  reach: bundle.params,
  stepMs: fastestStepMs(bundle),
  api: httpApi(config.apiUrl, config.internalSecret),
  now: () => Date.now(),
});
const transport = new WsTransport({
  port: config.port,
  host: '127.0.0.1',
  internalPort: config.internalPort,
  internalHost: config.internalHost,
  origins: config.origins,
  internal: (method, path, authorization, body) => handleInternal(relay, config.internalSecret, method, path, authorization, body),
  maxConnections: DEFAULT_LIMITS.maxPlayers + DEFAULT_LIMITS.maxPending,
});
await transport.listen((socket) => relay.accept(socket));
setInterval(() => relay.tick(), DEFAULT_LIMITS.tickMs);
