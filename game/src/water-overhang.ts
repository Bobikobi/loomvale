/**
 * What hangs over a painted land's still water: a bridge's deck and arch, a jetty's planks. They are painted into the ground and joined to the banks, so the baked field (waterfield.ts waterFieldOf)
 * takes them for a shore, and the foam, the wet band and the shallows ran along the inside of the arch. The land says which drawn things hang (`game/painted/<scene>.overhangs.json`), and the same
 * file keeps the texels of the field and the ramp that come out otherwise when the water goes on under them (water-overhang-bake.ts, `pnpm painted:overhangs`). Here they are laid in as the pictures load.
 */

/** an overhang's outline, scene px */
export type Outline = readonly (readonly [number, number])[];

/** The texels of the field and the ramp (`w` x `h`) that change: `skip` is how far each lies past the one before, rows from the top; the other lists hold a value for each. */
export interface Reopened {
  w: number;
  h: number;
  skip: number[];
  /** the field's red and green: the distance to the nearest shore, and to the nearest thing that stands in the water */
  shore: number[];
  things: number[];
  /** the ramp's red */
  depth: number[];
  /** the ramp's blue, which nothing else uses: 1 where the nearest dry texel was the overhang, so the shader ends the water on the drawn stone and not on a bank */
  hung: number[];
}

export interface Overhangs {
  format: 1;
  scene: string;
  /** each: the outline of its dry texels, scene px; what stands in the water (a foot, a post) is outside it */
  hangs: { id: string; pts: [number, number][] }[];
  /** the baked pictures and the outlines (as JSON) the texels were worked out from, by sha256 */
  from: { field: string; ramp: string; pts: string };
  open: Reopened;
}

/** The land's reopened texels, undefined when the file is missing, not this land's, or its lists do not match. */
export function reopenedIn(raw: unknown, scene: string): Reopened | undefined {
  const f = raw as Partial<Overhangs> | null | undefined;
  const o = f?.open;
  if (!f || f.format !== 1 || f.scene !== scene || !o || !Array.isArray(o.skip) || !o.skip.length) return undefined;
  return [o.shore, o.things, o.depth, o.hung].every((l) => Array.isArray(l) && l.length === o.skip.length) ? o : undefined;
}

/** Lays the reopened texels into the field and the ramp (RGBA), in place. */
export function layReopened(field: Uint8ClampedArray, ramp: Uint8ClampedArray, o: Reopened): void {
  let i = 0;
  for (let n = 0; n < o.skip.length; n++) {
    i += o.skip[n]!;
    const k = i * 4;
    field[k] = o.shore[n]!;
    field[k + 1] = o.things[n]!;
    ramp[k] = o.depth[n]!;
    if (o.hung[n]) ramp[k + 2] = 255;
  }
}
