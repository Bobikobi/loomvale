/**
 * The birds that are not drawn, each in a tree of its own. The trees of the map are shared out among grounds of a few tiles, one bird a ground: it sings from one tree for a spell, then moves to another
 * tree of its ground. Which tree, which bird and whether it sings at all come from the map's seed and the game's clock alone, so two players hear the same bird from the same tree. Pure: nature-player.ts
 * asks four times a second who calls now.
 */
import { seeded } from '../flicker';
import type { SoundRow } from './distance';
import type { Spot } from './nature-schedule';

export interface SingerCard {
  /** the side of a bird's ground, tiles */
  ground: number;
  /** the mean length of a spell, ms; one lasts from half of it to half as much again */
  spell: number;
  /** at most so many are heard at once */
  most: number;
}
/** Start values (OPEN: the owner's ear): a small bird sings 1 to 3 minutes from a tree, an owl 1.5 to 4.5. */
export const SONGBIRDS: SingerCard = { ground: 12, spell: 120_000, most: 3 };
export const OWLS: SingerCard = { ground: 24, spell: 180_000, most: 1 };
/** A bird right over her keeps silent: no call begins with her this near its tree, tiles. */
export const UNDER = 1.2;

export interface Singer {
  tree: Spot;
  /** 0 to 1, the same for the whole spell: which kind of bird it is */
  kind: number;
}

export interface SingersLook {
  /** the same list every time: it is shared out once */
  trees: readonly Spot[];
  at: readonly [number, number];
  seed: number;
  tick: number;
  row: SoundRow;
  /** the share of the birds that sing at this hour, 0 to 1 */
  share: number;
  /** the least and the most seconds between two calls of one bird */
  gap: readonly [number, number];
  /** at most so many calls begin in this look; one that is due waits for its turn. Left out, all of them. */
  room?: number;
  /** seconds since the last look */
  seconds: number;
}

interface Ground {
  id: number;
  trees: Spot[];
  spell: number | undefined;
  singer: Singer;
  /** its bird sings in this spell while the hour's share is over it */
  wake: number;
  /** seconds to its next call; undefined while it is not heard */
  wait: number | undefined;
}

/** Three numbers mixed into one draw, 0 to 1. */
const drawOf = (seed: number, ground: number, spell: number): (() => number) => {
  let h = seed ^ Math.imul(ground + 1, 0x9e3779b1) ^ Math.imul(spell + 1, 0x85ebca77);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x297a2d39);
  return seeded((h ^ (h >>> 15)) >>> 0);
};

/** The number of the spell a ground is in: each begins up to half a mean spell after its turn of the clock. */
export function spellAt(seed: number, ground: number, tick: number, mean: number): number {
  const turn = Math.floor(tick / mean);
  return tick < (turn + drawOf(seed ^ 0x51f15e, ground, turn)() / 2) * mean ? turn - 1 : turn;
}

export class Singers {
  private of: readonly Spot[] | undefined;
  private seed: number | undefined;
  private grounds: Ground[] = [];
  /** Whether one of them sings in reach of her, by the last look. */
  inReach = false;

  /** `lives`: whether a bird of this kind is at home in a tree; the others are left out as the trees are shared out. */
  constructor(private readonly card: SingerCard, private readonly draw: () => number = Math.random, private readonly lives: (tree: Spot) => boolean = () => true) {}

  /** A load, a jump of the clock, or the end of their hours: every bird waits afresh. The trees they sing from stay the clock's. */
  reset(): void {
    this.inReach = false;
    for (const g of this.grounds) g.wait = undefined;
  }

  /** Those that call now. */
  look({ trees, at, seed, tick, row, share, gap, seconds, room = Infinity }: SingersLook): Singer[] {
    if (trees !== this.of || seed !== this.seed) this.shareOut(trees, seed);
    const reach: { g: Ground; tiles: number }[] = [];
    for (const g of this.grounds) {
      const spell = spellAt(seed, g.id, tick, this.card.spell);
      if (spell !== g.spell) this.begin(g, spell, seed);
      const { x, y } = g.singer.tree;
      const tiles = Math.hypot(x + 0.5 - at[0], y + 0.5 - at[1]);
      if (g.wake < share && tiles < row.gone) reach.push({ g, tiles });
      else g.wait = undefined;
    }
    this.inReach = reach.length > 0;
    // who is heard already stays; a free place goes to the nearest of the others
    reach.sort((a, b) => Number(a.g.wait === undefined) - Number(b.g.wait === undefined) || a.tiles - b.tiles);
    const calls: Singer[] = [];
    for (const [i, { g, tiles }] of reach.entries()) {
      if (i >= this.card.most) {
        g.wait = undefined;
        continue;
      }
      g.wait = (g.wait ?? this.draw() * gap[0]) - seconds;
      if (g.wait > 0 || (calls.length >= room && tiles >= UNDER)) continue;
      g.wait = gap[0] + this.draw() * (gap[1] - gap[0]);
      if (tiles >= UNDER) calls.push(g.singer);
    }
    return calls;
  }

  private shareOut(trees: readonly Spot[], seed: number): void {
    this.of = trees;
    this.seed = seed;
    const grounds = new Map<number, Ground>();
    for (const tree of trees) {
      if (!this.lives(tree)) continue;
      const id = Math.floor(tree.y / this.card.ground) * 4_096 + Math.floor(tree.x / this.card.ground);
      let g = grounds.get(id);
      if (!g) grounds.set(id, (g = { id, trees: [], spell: undefined, singer: { tree, kind: 0 }, wake: 1, wait: undefined }));
      g.trees.push(tree);
    }
    this.grounds = [...grounds.values()];
  }

  /** The one place a tree is picked: once a spell. Odd spells take from every second tree and even ones from the rest, so it always moves where it can. */
  private begin(g: Ground, spell: number, seed: number): void {
    const draw = drawOf(seed, g.id, spell);
    const odd = g.trees.length > 1 ? spell & 1 : 0;
    const count = g.trees.length > 1 ? (g.trees.length + 1 - odd) >> 1 : 1;
    g.spell = spell;
    g.singer = { tree: g.trees[odd + 2 * Math.floor(draw() * count)]!, kind: draw() };
    g.wake = draw();
    g.wait = undefined;
  }
}
