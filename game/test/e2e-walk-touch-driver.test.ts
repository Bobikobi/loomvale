/**
 * The phone walk's finger (`game/e2e/walk.ts`, FreeWalk.lift and the stick's return to the middle) against a browser that keeps one touch state: a tap by anything else
 * (cdp.ts tapAt, a `touchEnd` with no points) ends every finger, and a later `touchEnd` or `touchMove` with none down is refused with "Must send a TouchStart first to start a
 * new touch". The opening's phone run on a loaded laptop (#1498) went red on that refusal at the lantern dig, after a bag tap landed between a walk and its lift.
 */
import { describe, expect, it } from 'vitest';
import type { Page } from '../e2e/cdp';
import { FreeWalk } from '../e2e/walk';

function touchPage() {
  let down = false;
  const sent: string[] = [];
  const page = {
    async send(method: string, params: { type: string }) {
      sent.push(`${method}:${params.type}`);
      if (params.type === 'touchStart') down = true;
      else if (!down) throw new Error('Must send a TouchStart first to start a new touch.');
      else if (params.type === 'touchEnd') down = false;
    },
    async eval() {
      return { x: 170, y: 200 };
    },
  };
  return { page: page as unknown as Page, sent, tap: () => void (down = false) };
}

describe('the walk finger when another tap has already ended every finger', () => {
  it('still fails on any other refusal of the browser', async () => {
    const page = { async send() { throw new Error('Target closed'); } } as unknown as Page;
    const walk = new FreeWalk(page, true);
    (walk as unknown as { fingerDown: boolean }).fingerDown = true;
    await expect(walk.lift()).rejects.toThrow('Target closed');
  });

  it('lifts without the browser refusing a second end', async () => {
    const { page, tap } = touchPage();
    const walk = new FreeWalk(page, true);
    await (walk as unknown as { push(x: number, y: number): Promise<void> }).push(1, 0);
    tap();
    await expect(walk.lift()).resolves.toBeUndefined();
  });

  it('stops a push without the browser refusing a move, and lands the finger again at the next push', async () => {
    const { page, sent, tap } = touchPage();
    const walk = new FreeWalk(page, true);
    const push = (x: number, y: number) => (walk as unknown as { push(x: number, y: number): Promise<void> }).push(x, y);
    await push(1, 0);
    tap();
    await expect(push(0, 0)).resolves.toBeUndefined();
    await push(0, 1);
    expect(sent.filter((m) => m.endsWith('touchStart'))).toHaveLength(2);
  });
});
