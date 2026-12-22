import type { FogData } from './look';
import type { MistLevel } from './mist-form';

/**
 * The measuring levers of the painted land's lit fog (public #1307, the valley's mist), off by default: a page that sets none draws what it drew before they existed, and a player never sets them.
 * They sit in the `hold=` list of painted.ts beside the others, comma-separated, each with its value after `=`:
 * - `fogrow=<minute>`: the fog's numbers (bottom, top) of the land's light table AT THAT MINUTE (0 to 1439, between two rows as the hour does), held at every hour; the hour's light and colour stay the hour's.
 *   `hold=fogrow=1170` at 10:00 is the valley's own 19:30 fog on the morning's light.
 * - `fogset=<bottom>:<top>`: the numbers themselves, each 0 to 1 (the shader multiplies them by FOG_FORM.gain and caps the density at FOG_FORM.cap, so a bottom of 0.046 or more sits at the cap).
 *   `fogset` wins over `fogrow` when both are given.
 * - `fogclear=<tiles>`: the radius of the circle round her that the fog leaves clear, 0 to 30 tiles (as built: FOG_CLEAR.clear, 3; the ring that thickens it to the fog stays FOG_CLEAR.ring).
 * - `fogring=<tiles>`: the width of the ring that thickens the fog from the clear circle to the fog, 0.05 to 30 tiles (as built: FOG_CLEAR.ring, 3). The view at the game's zoom is 10 x 5.6 tiles (192 px a tile), so the fog is full at `clear + ring` tiles from her.
 * - `fogmix=veil` or `fogmix=veil:<hex>`: the lit fog laid as a veil toward a grey (the premultiplied NORMAL blend, same quad and pass) and not as light added by SCREEN. `veil` alone is the owner's pick of 20.10 (DECISIONS l.1988): #f5f4ef at the banks' heart over #c6cad6 at the rim; `veil:<hex>` (six digits) one colour for both. A trial of a look: the lit fog as built never darkens a pixel, a veil can.
 * - `fogrise=<0 to 1>`: how much of the baked mask of the tall pieces the fog obeys (as built: 1). The exporter's fog mask clears 85% of the fog over a tree's crown above a line at a third of its height and leaves the trunk in it, a straight step through every silhouette (look.ts fogLetThrough, painted-wind.ts fogUp). It is invisible in the thin fog the valley has today and shows as bands in the thick fog of a covering mist; `fogrise=0` puts every tree wholly in the fog, in between the step is that much smaller.
 * - `fogmix=hour`: the veil in the hour's own fog colour from the land's light table: the sky the lit fog moves toward (fogform.ts fogSkyOf of look.ts fogColour), one colour for the banks and the gaps, the shape of a bank
 *   coming from its density. `fogmix=hourraw` is the same colour before fogSkyOf brightens it (fogColour: the light that falls on the fog, darker).
 * - `fogcap=<0 to 1>`: the highest density a bank reaches (as built: FOG_FORM.cap, 0.64). `fogbank=<lo>:<hi>`: where the noise turns into a bank (as built, the river world: 0.38:0.5; lower numbers, more of the land under a bank).
 *   `fogridge=<0 to 1>`: how much of the density a dry ridge keeps (as built: FOG_HOLLOW.ridge, 0.65).
 * - `fogmist=<cut>:<peak>:<haze>`: the valley's mist in its own form (mist-form.ts MistLevel) in place of the lit fog's maths, on the same quad: the cut in spreads from the noise's mean (-3 to 3, lower is more mist), the
 *   highest density of a bank and the haze between banks (0 to 1). Its colours are the hour's (mistTones); none of the other levers acts on it.
 * The veil of `fogmix=veil` follows the hour: its colours are the pair at noon, times the hour's own sky over the noon sky per channel, squared (`veilAtHour`).
 * `hold=noburn` (painted.ts) is the other lever the stills use: the high sun's burning off of the fog.
 */
export interface FogLevers {
  row?: number;
  set?: FogData;
  clear?: number;
  ring?: number;
  rise?: number;
  /** the veil's two colours, each 0 to 1 per channel: the banks' heart and the rim */
  veil?: { heart: [number, number, number]; rim: [number, number, number]; /** the hour's own colour (`sky`: fogSkyOf, `raw`: fogColour), the pair above ignored */ hour?: 'sky' | 'raw' };
  cap?: number;
  bank?: [number, number];
  ridge?: number;
  mist?: MistLevel;
}

/** The owner's veil of 20.10 (DECISIONS 2026-10-20): `#f5f4ef` at its heart over a `#c6cad6` rim. */
export const VEIL_HEART = '#f5f4ef';
export const VEIL_RIM = '#c6cad6';

/** A `#rrggbb` or `rrggbb` colour as 0 to 1 per channel. */
export function rgbOfHex(hex: string): [number, number, number] {
  const h = hex.replace(/^#/, '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
}

const NUM = '(\\d+(?:\\.\\d+)?|\\.\\d+)';
const ROW = /^fogrow=(\d{1,4})$/;
const SET = new RegExp(`^fogset=${NUM}:${NUM}$`);
const CLEAR = new RegExp(`^fogclear=${NUM}$`);
const RING = new RegExp(`^fogring=${NUM}$`);
const RISE = new RegExp(`^fogrise=${NUM}$`);
const MIX = /^fogmix=(?:veil(?::#?([0-9a-fA-F]{6}))?|(hour|hourraw))$/;
const CAP = new RegExp(`^fogcap=${NUM}$`);
const BANK = new RegExp(`^fogbank=${NUM}:${NUM}$`);
const RIDGE = new RegExp(`^fogridge=${NUM}$`);
const MISTY = new RegExp(`^fogmist=(-?)${NUM}:${NUM}:${NUM}$`);

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** The fog levers a `hold` set carries; a malformed one is ignored (the page keeps the fog as built), the last of a kind wins. */
export function fogLeversOf(hold: ReadonlySet<string>): FogLevers {
  const out: FogLevers = {};
  for (const token of hold) {
    const row = ROW.exec(token);
    if (row) out.row = clamp(Number(row[1]), 0, 1439);
    const set = SET.exec(token);
    if (set) out.set = { bottom: clamp(Number(set[1]), 0, 1), top: clamp(Number(set[2]), 0, 1) };
    const clear = CLEAR.exec(token);
    if (clear) out.clear = clamp(Number(clear[1]), 0, 30);
    const ring = RING.exec(token);
    if (ring) out.ring = clamp(Number(ring[1]), 0.05, 30);
    const rise = RISE.exec(token);
    if (rise) out.rise = clamp(Number(rise[1]), 0, 1);
    const mix = MIX.exec(token);
    if (mix && mix[2]) out.veil = { heart: [0, 0, 0], rim: [0, 0, 0], hour: mix[2] === 'hour' ? 'sky' : 'raw' };
    else if (mix) out.veil = mix[1] ? { heart: rgbOfHex(mix[1]), rim: rgbOfHex(mix[1]) } : { heart: rgbOfHex(VEIL_HEART), rim: rgbOfHex(VEIL_RIM) };
    const cap = CAP.exec(token);
    if (cap) out.cap = clamp(Number(cap[1]), 0, 1);
    const bank = BANK.exec(token);
    if (bank) {
      const lo = clamp(Number(bank[1]), 0, 1);
      out.bank = [lo, Math.max(lo + 0.01, clamp(Number(bank[2]), 0, 1))];
    }
    const ridge = RIDGE.exec(token);
    if (ridge) out.ridge = clamp(Number(ridge[1]), 0, 1);
    const mist = MISTY.exec(token);
    if (mist) out.mist = { cut: clamp(Number(mist[2]) * (mist[1] ? -1 : 1), -3, 3), peak: clamp(Number(mist[3]), 0, 1), haze: clamp(Number(mist[4]), 0, 1) };
  }
  return out;
}

/** The numbers the fog is laid with: a lever's, else the hour's own (`atRow`: the table's fog at a minute, asked only when `fogrow` is set). */
export function fogNumbers(levers: FogLevers, hour: FogData | undefined, atRow: (minute: number) => FogData | undefined): FogData | undefined {
  if (levers.set) return levers.set;
  if (levers.row !== undefined) return atRow(levers.row) ?? hour;
  return hour;
}

/**
 * The veil's colours at an hour: the pair at noon times (the hour's sky / the noon sky)^2 per channel, never above the pair. The sky is the one the lit fog moves toward (fogform.ts fogSkyOf),
 * so at the noon row the veil is the owner's pair of 20.10 and as the light falls it goes darker and takes the hour's colour, and a veil never lifts a dusk ground to a noon brightness.
 */
export function veilAtHour(
  veil: NonNullable<FogLevers['veil']>,
  sky: readonly [number, number, number],
  noonSky: readonly [number, number, number],
): NonNullable<FogLevers['veil']> {
  const k = (i: number): number => Math.min(1, (sky[i]! / Math.max(noonSky[i]!, 1e-3)) ** 2);
  const at = (c: readonly [number, number, number]): [number, number, number] => [c[0] * k(0), c[1] * k(1), c[2] * k(2)];
  return { heart: at(veil.heart), rim: at(veil.rim) };
}
