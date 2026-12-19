/**
 * Three measuring switches, off by default, for what the GPU split could not name (`?hold=nofootrow,nopools,fogflat`, with the other `hold=` levers of painted.ts's header). A player never sets them, and
 * a build with none set draws exactly what it drew before they existed.
 *
 * - `nofootrow`: nothing whose depth is a foot's row is drawn: the painted pieces, the woods' trees, the kit's props, people, creatures and her, and what is laid at their rows with them (strips in front of
 *   a body, blades, contact patch, rim, ground circle, flecks, shine, lit windows, the air sorted by row). Their targets for a see-through window go too. They stay `visible`, so the shadows they cast, the pool's light on them and every
 *   read of them go on: what is saved is their draw alone. The wood's mass and the ground's threads lie under the rows (3.6 on a land that starts at the map's top), a fire at night lies over them, and all three stay.
 * - `nopools`: the night pools whole: the light map, the bodies lit by it and its passes over the view. The pool is given no light, so it does what it does where no lamp burns: the night shadows it lays go with it,
 *   the fires and lamps burn on without lighting the ground, and the lamps' added light (light-layer.ts) stays. Set it from the page's query, not in a running page.
 * - `fogflat`: the lit fog without its drifting noise: one even bank value in its place, the rest of its shader and its quads as they are. What is saved is the noise's twelve texture reads a pixel and their sums, the most that
 *   working the noise out once a block could save. The fog looks even under it; `nofog` takes the whole fog off. The program is made with the quad, so set it from the page's query.
 */
export const ROWS_LEVER = 'nofootrow';
export const POOLS_LEVER = 'nopools';

interface Drawn {
  depth: number;
  /** Phaser's own per-camera switch: a bit of a camera's id here and that camera does not draw the object, which stays `visible` */
  cameraFilter: number;
}

/** Keeps the things on the foot rows off one camera. One per scene; `step` runs before each render, because things are made, and move on and off the rows, at any time. */
export class FootRows {
  /** what this lever took off: it gives back only these, so another part's own ignore stands */
  private readonly taken = new WeakSet<Drawn>();
  constructor(private readonly from: number, private readonly to: number) {}

  step(list: readonly Drawn[], cameraId: number): void {
    for (const o of list) {
      const row = o.depth >= this.from && o.depth < this.to;
      if (row && !(o.cameraFilter & cameraId)) {
        o.cameraFilter |= cameraId;
        this.taken.add(o);
      } else if (!row && this.taken.delete(o)) o.cameraFilter &= ~cameraId;
    }
  }
}

/** The lights the night pool is given: all of them, or none under `hold=nopools`. */
export const poolLightsUnder = <L>(hold: ReadonlySet<string>, lights: readonly L[]): readonly L[] => (hold.has(POOLS_LEVER) ? [] : lights);

export const FOG_FLAT_LEVER = 'fogflat';
/** The bank value that stands for the noise: between the two ends the shader's banks are cut at (painted.ts `fogBank`), so the fog is drawn at about half its strength and its later sums still run. */
export const FOG_FLAT_VALUE = 0.36;

/** The fog's shader with its noise line taken out, not skipped by a branch: the reads are gone from the program. Throws when the line is not there once, so the lever can never measure nothing. */
export function flatFog(source: string, noise: string): string {
  const parts = source.split(noise);
  if (parts.length !== 2) throw new Error(`hold=${FOG_FLAT_LEVER}: the fog's noise is in its shader ${parts.length - 1} times, not once`);
  return parts.join(`f = ${FOG_FLAT_VALUE.toFixed(2)};`);
}
