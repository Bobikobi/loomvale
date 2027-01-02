/**
 * Measuring switches, off by default, for what the GPU split could not name (`?hold=nofootrow,nopools,groundflat,waterstale`, with the other `hold=` levers of painted.ts's header). A player never sets them, and
 * a build with none set draws exactly what it drew before they existed.
 *
 * - `nofootrow`: nothing whose depth is a foot's row is drawn: the painted pieces, the woods' trees, the kit's props, people, creatures and her, and what is laid at their rows with them (strips in front of
 *   a body, blades, contact patch, rim, ground circle, flecks, shine, lit windows, the air sorted by row). Their targets for a see-through window go too. They stay `visible`, so the shadows they cast, the pool's light on them and every
 *   read of them go on: what is saved is their draw alone. The wood's mass and the ground's threads lie under the rows (3.6 on a land that starts at the map's top), a fire at night lies over them, and all three stay.
 *   It takes the off-view cull off too (both use the camera's bit), so since #1596 (21.12) the main thread walks the whole list under it and its main-thread saving reads too small; draws and GPU time are not touched.
 * - `nopools`: the night pools whole: the light map, the bodies lit by it and its passes over the view. The pool is given no light, so it does what it does where no lamp burns: the night shadows it lays go with it,
 *   the fires and lamps burn on without lighting the ground, and the lamps' added light (light-layer.ts) stays. Set it from the page's query, not in a running page.
 * - `groundflat`: a streamed land's ground units drawn unlit, without their relief, the light's loop or the meadow's program: each pixel is the plate's own colour, so the picture is wrong (too bright or too dark
 *   for the hour). What is saved is the most a ground lit once and kept (one read a pixel, no light) could save, plus the meadow's bend at the meadow (`grass` alone measures that). Set it from the page's query.
 *   The meadow's mask is still read, so the grass blades stand as ever. Until 21.12 the lever skipped the mask too and took the blades off with it
 *   (-47 draws, the GPU clock down to 600-700 MHz): the night of 20-21.12 read 8.1 and 5.7 Mcycles from it, which is no ceiling of the ground (DECISIONS 2026-12-21).
 * - `waterstale`: the still water's cell route (#1484) works its cells out into the two targets on the first frame only; after that the targets are neither cleared, drawn nor rendered, and the quads that show them
 *   read what is left there, placed as every frame. The water stands still and goes wrong as the view moves. What is saved is the per-frame shader, the clears and the targets' framebuffers: the most any bake of
 *   the shader could save (`nowater` takes the whole water, the quads that show it and the shadows' copies too). No effect under `hold=nocellwater`.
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

export const GROUND_FLAT_LEVER = 'groundflat';
export const WATER_STALE_LEVER = 'waterstale';
/** `hold=seewater`: the still water's two layers as light through water over a stand-in bed (waterstill.ts SEE). Read once, when a streamed land's water is made. */
export const SEE_WATER_LEVER = 'seewater';

/** Whether a streamed land's ground unit is drawn lit (and with the meadow's program): yes, unless `hold=groundflat`. */
export const groundLit = (hold: ReadonlySet<string>): boolean => !hold.has(GROUND_FLAT_LEVER);

/** Whether the still water's cells are worked out this frame: always, except under `hold=waterstale` once they have been drawn into this same target (a new or resized target, or a first frame with no cell in view, draws again). */
export const cellsDue = (stale: boolean, drawnHere: boolean): boolean => !stale || !drawnHere;
