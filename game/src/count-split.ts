/** The counting build of plan 1a, step 0: what one frame of the night pool makes, in parts. Never lands. `window.__sp.timers` turns the clock reads on; the counts run either way. */
export const SP = {
  timers: false,
  f: {} as Record<string, number>,
  bodies: [] as { n: number; box: number; lights: number; steady: boolean; her: boolean; why: string; key: string }[],
};
(globalThis as unknown as { __sp: typeof SP }).__sp = SP;
export const spNow = (): number => (SP.timers ? performance.now() : 0);
export const spAdd = (k: string, v: number): void => {
  SP.f[k] = (SP.f[k] ?? 0) + v;
};
/** the time since `t` added to part `k`; returns now, so parts follow one another */
export const spLap = (k: string, t: number): number => {
  const now = spNow();
  spAdd(k, now - t);
  return now;
};
const seen = new WeakSet<object>();
/** a sheet of colours and relief the pool meets for the first time: its bytes on a shared page */
export const spMaps = (m: object, bytes: number): void => {
  if (seen.has(m)) return;
  seen.add(m);
  spAdd('newMaps', 1);
  spAdd('newMapBytes', bytes);
};
