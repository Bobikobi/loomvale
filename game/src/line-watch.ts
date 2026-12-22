import { WireRefusal, type RemoteSession } from './remote';

const FIRST_TRY_MS = 1_000;
const LONGEST_WAIT_MS = 30_000;

/**
 * A dropped line pauses the game until the state is read again (NEXT 18 a). This asks for it: soon after the drop, then at
 * growing waits, and at once when the browser says it is online. A refusal (signed out, no game) is an answer, so it asks no more.
 */
export function watchLine(session: Pick<RemoteSession, 'connected' | 'on' | 'resumeFromServer'>, win: Pick<Window, 'addEventListener'>): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let wait = FIRST_TRY_MS;
  let asking = false;
  let refused = false;
  const look = () => {
    if (session.connected || asking || refused || timer !== undefined) return;
    timer = setTimeout(ask, wait);
    wait = Math.min(LONGEST_WAIT_MS, wait * 2);
  };
  const ask = () => {
    clearTimeout(timer);
    timer = undefined;
    if (session.connected || asking || refused) return;
    asking = true;
    void session.resumeFromServer().then(
      () => { wait = FIRST_TRY_MS; },
      (error: unknown) => { refused = error instanceof WireRefusal; },
    ).then(() => {
      asking = false;
      look();
    });
  };
  session.on('change', look);
  win.addEventListener('online', ask);
  look();
}
