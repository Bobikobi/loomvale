/**
 * A sheet's colours (SheetColours), pure and free of the page: the night's pool reads them (pool-casters.ts), and the torch's worker makes them off the main thread
 * (torch-worker.ts), so this file imports nothing.
 */

/**
 * A sheet's colours as one index a pixel and the table they point into (three bytes a colour). The kit is drawn in its palette, so a sheet holds a few dozen colours:
 * a byte a pixel up to 256 of them, two past that, against the four of the sheet's RGBA (a figure's clip sheet is 4.2 MB of RGBA; the code review of #1259).
 */
export interface SheetColours {
  idx: Uint8Array | Uint16Array;
  pal: Uint8Array;
}

/**
 * The colours of the first `n` pixels of an RGBA sheet (SheetColours); none past 65536 colours, and then no pixel is held back. A generator that yields after each `chunk` pixels, so a
 * caller can spread a big sheet over frames (held-torch.ts); `coloursOf` runs it whole.
 */
export function* coloursSteps(rgba: ArrayLike<number>, n: number, chunk = 65536): Generator<void, SheetColours | undefined> {
  const at = new Map<number, number>();
  const list: number[] = [];
  const wide = new Uint16Array(n);
  for (let i = 0; i < n; i++) {
    const c = (rgba[i * 4]! << 16) | (rgba[i * 4 + 1]! << 8) | rgba[i * 4 + 2]!;
    let k = at.get(c);
    if (k === undefined) {
      if (list.length === 65536) return undefined;
      k = list.length;
      at.set(c, k);
      list.push(c);
    }
    wide[i] = k;
    if ((i + 1) % chunk === 0) yield;
  }
  const pal = new Uint8Array(list.length * 3);
  list.forEach((c, k) => pal.set([c >>> 16, (c >>> 8) & 0xff, c & 0xff], k * 3));
  return { idx: list.length <= 256 ? Uint8Array.from(wide) : wide, pal };
}

/** The colours of the first `n` pixels of an RGBA sheet (SheetColours); none past 65536 colours, and then no pixel is held back. */
export function coloursOf(rgba: ArrayLike<number>, n: number): SheetColours | undefined {
  const steps = coloursSteps(rgba, n, Math.max(1, n));
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}
