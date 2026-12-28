/** The relay's calls to the API, on the private network. The API's side of them is not built yet (PRESENCE 7 b). */
import type { Api } from './outbox';

const TIMEOUT_MS = 5000;

export function httpApi(base: string, secret: string, send: typeof fetch = fetch): Api {
  const post = async (path: string, body: unknown): Promise<void> => {
    const response = await send(`${base}/internal/${path}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // only the status is read: an unread body would hold its connection
    await response.body?.cancel();
    if (!response.ok) throw new Error(`the API answered ${response.status} to ${path}`);
  };
  return {
    connect: (account) => post('connect', { account }),
    disconnect: (account) => post('disconnect', { account }),
    moves: (account, moves) => post('moves', { account, moves }),
  };
}
