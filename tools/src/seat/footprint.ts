/** Source-frame art pixels, measured from the top left. Ranges include both ends. */
export type ContactPoint = readonly [column: number, row: number];
export type Support = readonly [firstColumn: number, lastColumn: number];

export interface FootprintOptions {
  rest?: 'standing' | 'rooted' | 'round' | 'lying' | 'embedded';
  /** Existing painted lower edge, with one polyline per uninterrupted run. */
  footLine?: readonly (readonly ContactPoint[])[];
  /** Columns of individual legs or posts, in the already placed pose. */
  supports?: readonly Support[];
  /** Override the depth of the contact band for this pose, in art pixels. */
  depth?: number;
}

function lineRows(width: number, lines: NonNullable<FootprintOptions['footLine']>): Int32Array {
  const rows = new Int32Array(width).fill(-1);
  for (const line of lines) {
    for (let i = 0; i < line.length; i++) {
      const [x, y] = line[i]!;
      if (x >= 0 && x < width) rows[x] = y;
      const next = line[i + 1];
      if (!next) continue;
      const span = next[0] - x;
      for (let step = Math.max(1, -x); step < span && x + step < width; step++) {
        const sum = y * (span - step) + next[1] * step;
        rows[x + step] = Math.floor((sum + Math.floor(span / 2)) / span);
      }
    }
  }
  return rows;
}

/**
 * Read the lowest solid pixel in each supported column of a pose already at art scale.
 * A standing pose uses only a short band above the sole. Widely staggered feet
 * need separate support ranges so a rear foot can sit higher than a rail or skirt.
 * Painted foot lines are smoothed over five columns. Allow that smoothing across
 * a steep edge, then keep the source alpha row and the line's actual column gaps.
 */
export function footprint(
  width: number,
  height: number,
  alphaAt: (x: number, y: number) => number,
  options: FootprintOptions = {},
): ContactPoint[] {
  const line = options.footLine && lineRows(width, options.footLine);
  const bottoms = new Int32Array(width).fill(-1);
  for (let x = 0; x < width; x++) {
    if (line && line[x] === -1) continue;
    let y = height - 1;
    while (y >= 0 && alphaAt(x, y) < 128) y--;
    if (y < 0) continue;
    if (line) {
      let near = false;
      for (let offset = -2; offset <= 2; offset++) {
        const row = line[x + offset] ?? -1;
        if (row >= 0 && Math.abs(row - y) <= 5) near = true;
      }
      if (!near) continue;
    }
    bottoms[x] = y;
  }

  const rest = options.rest ?? 'standing';
  const full = rest === 'lying' || rest === 'embedded';
  const depth = options.depth ?? (full ? height : rest === 'rooted' ? 14 : rest === 'round' ? 12 : 8);
  const contacts = new Int32Array(width).fill(-1);
  for (const [first, last] of options.supports ?? [[0, width - 1]]) {
    const start = Math.max(first, 0), end = Math.min(last, width - 1);
    let sole = -1;
    for (let x = start; x <= end; x++) sole = Math.max(sole, bottoms[x]!);
    for (let x = start; x <= end; x++) {
      const y = bottoms[x]!;
      if (y >= 0 && sole - y <= depth) contacts[x] = y;
    }
  }
  const points: ContactPoint[] = [];
  for (let x = 0; x < width; x++) {
    const y = contacts[x]!;
    if (y >= 0) points.push([x, y]);
  }
  return points;
}

/** Integer thickness of the ground over each column of a placed foot. */
export function coveringDepths(
  points: readonly ContactPoint[],
  visibleHeight: number,
  placementSeed: number,
  minDepth = Math.min(6, Math.max(2, Math.round(visibleHeight * 8 / 100))),
  maxDepth = Math.min(8, Math.max(minDepth + 1, Math.round(visibleHeight * 18 / 100))),
): number[] {
  let seed = placementSeed >>> 0;
  const draw = (range: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed >>> 16) % range;
  };
  let previousX = -2;
  let previousEdge = -1;
  let flat = 0;
  let depth = minDepth;
  let remaining = 0;
  return points.map(([x, row]) => {
    const adjacent = x === previousX + 1;
    if (!adjacent || remaining === 0) {
      depth = minDepth + draw(maxDepth - minDepth + 1);
      remaining = 1 + draw(4);
    }
    remaining--;
    if (adjacent && flat === 5 && row - depth === previousEdge) {
      depth += depth === maxDepth ? -1 : 1;
    }
    const edge = row - depth;
    flat = adjacent && edge === previousEdge ? flat + 1 : 1;
    previousX = x;
    previousEdge = edge;
    return depth;
  });
}
