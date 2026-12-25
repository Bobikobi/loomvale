/**
 * Where a loose large stone may lie. A large stone blocks no path (DECISIONS), so a figure walks onto it: on a stair or in a
 * narrow passage that reads as a body standing on a rock. `pnpm check` says so; it does not refuse the map.
 */
import { levelAt, makeStepRule, staticSolid, type Bundle } from '@game/kernel';

const LARGE = 'core/large-stone';
/** A way this many tiles wide or less is narrow. */
const NARROW = 3;

export function largeStoneProblems(bundle: Bundle): { where: string; message: string }[] {
  const map = bundle.map;
  const solid = staticSolid(map);
  const step = makeStepRule(bundle);
  const open = (x: number, y: number) => x >= 0 && y >= 0 && x < map.width && y < map.height && !solid[y * map.width + x];
  const crossings = map.props.filter((p) => p.crossing === true);
  const onStair = (x: number, y: number) =>
    [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => crossings.some((p) => x + dx! >= p.x && x + dx! < p.x + p.w && y + dy! >= p.y && y + dy! < p.y + p.h));
  /** how many tiles side by side a body can stand on, through (x, y) and along (dx, dy) */
  const run = (x: number, y: number, dx: number, dy: number) => {
    let n = 1;
    for (const s of [1, -1]) {
      for (let k = 1; k <= NARROW; k++) {
        const [px, py, cx, cy] = [x + dx * s * (k - 1), y + dy * s * (k - 1), x + dx * s * k, y + dy * s * k];
        if (!open(cx, cy) || levelAt(map, cx, cy) !== levelAt(map, px, py) && !step(px, py, cx, cy)) break;
        n++;
      }
    }
    return n;
  };
  /** narrow across (dx, dy) here, and as narrow one tile before and one after: a way, and not a nook or a gap between two lone things */
  const narrowWay = (x: number, y: number, dx: number, dy: number) =>
    [-2, -1, 0].some((from) => [0, 1, 2].every((i) => open(x + dy * (from + i), y + dx * (from + i)) && run(x + dy * (from + i), y + dx * (from + i), dx, dy) <= NARROW));
  const out: { where: string; message: string }[] = [];
  (map.stones?.spots ?? []).forEach((s, i) => {
    if (s.kind !== LARGE) return;
    const why = onStair(s.x, s.y) ? 'on a stair' : narrowWay(s.x, s.y, 1, 0) || narrowWay(s.x, s.y, 0, 1) ? `in a passage ${NARROW} tiles wide or less` : undefined;
    if (why) out.push({ where: `map.stones.spots.${i}`, message: `the large stone on ${s.x},${s.y} lies ${why}: a figure walks up onto it, so move it to open ground` });
  });
  return out;
}
