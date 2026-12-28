/** The kinds of sound that are recordings played by takes.ts, their files and their levels; what each was cut from is in game/public/sounds/LICENSE.txt. */
import type { Bird } from './nature-schedule';
import type { NatureVoice } from './nature-voices';
import { RECORDED_ONLY, type SfxId } from './sfx';
import { TakePlayer, type TakeSet } from './takes';
import type { WildVoice } from './wild-calls';

export const RECORDED = {
  'step-stone': { file: 'sounds/step-stone.mp3', gain: 0.0795, pace: 0.05, takes: [[0.1, 0.344], [0.55, 0.349], [1, 0.35], [1.45, 0.345], [1.9, 0.35], [2.35, 0.349], [2.8, 0.349], [3.25, 0.346]] },
  'step-earth': { file: 'sounds/step-earth.mp3', gain: 0.0526, pace: 0.05, takes: [[0.1, 0.344], [0.55, 0.343], [1, 0.344], [1.45, 0.346], [1.9, 0.345], [2.35, 0.347], [2.8, 0.344], [3.25, 0.346]] },
  'step-grass': { file: 'sounds/step-grass.mp3', gain: 0.0623, pace: 0.05, takes: [[0.1, 0.345], [0.55, 0.339], [1, 0.35], [1.45, 0.31], [1.9, 0.41], [2.45, 0.35], [2.95, 0.35], [3.4, 0.35]] },
  /** boards ring out in a room: twice the level the takes were cut at (the owner, 27.12) */
  'step-wood': { file: 'sounds/step-wood.mp3', gain: 0.1744, pace: 0.05, takes: [[0.1, 0.348], [0.55, 0.346], [1, 0.343], [1.45, 0.347], [1.9, 0.363], [2.4, 0.365], [2.9, 0.345], [3.35, 0.383]] },
  /** feet through dry leaves: a little under the level they were cut at, to stand among the other grounds */
  'step-leaves': { file: 'sounds/step-leaves.mp3', gain: 0.0754, pace: 0.05, takes: [[0.1, 0.435], [0.65, 0.45], [1.25, 0.397], [1.75, 0.487], [2.35, 0.382], [2.85, 0.396], [3.35, 0.391], [3.85, 0.408]] },
  axe: { file: 'sounds/axe.mp3', gain: 0.3228, pace: 0.05, takes: [[0.1, 0.443], [0.65, 0.444], [1.2, 0.44], [1.75, 0.439], [2.3, 0.494], [2.9, 0.435], [3.45, 0.433], [4, 0.438], [4.55, 0.434], [5.1, 0.442]] },
  branch: { file: 'sounds/branch.mp3', gain: 0.3254, pace: 0.05, takes: [[0.1, 0.344], [0.55, 0.334], [1, 0.448], [1.55, 0.35], [2, 0.388], [2.5, 0.338], [2.95, 0.35], [3.4, 0.35]] },
  /** a twig that breaks under a wolf nearby: takes of the branches, played under the wolf's own bed level */
  twig: { file: 'sounds/branch.mp3', gain: 0.62, pace: 0.05, takes: [[0.1, 0.344], [0.55, 0.334], [1, 0.448], [2, 0.388], [3.4, 0.35]] },
  shovel: { file: 'sounds/shovel.mp3', gain: 0.1441, pace: 0.05, takes: [[0.1, 0.763], [1, 0.793], [1.9, 0.753], [2.8, 0.769], [3.7, 0.757]] },
  /** a tree starts to go: the trunk breaks, and creaks on its way down; as long as the fall */
  treebreak: { file: 'sounds/treebreak.mp3', gain: 0.3095, pace: 0.03, takes: [[0.1, 0.68], [0.9, 0.66], [1.7, 0.51]] },
  /** the trunk lands: its hit opens the take, its boughs follow; the take of the same number as the break before it */
  treehit: { file: 'sounds/treehit.mp3', gain: 0.7649, pace: 0.05, takes: [[0.1, 1.75], [1.95, 1.6], [3.65, 1.8]] },
  /** a wolf far off; the telegraph asks for it at half its level (`howl_pct`) */
  howl: { file: 'sounds/howl.mp3', gain: 0.398, pace: 0.03, takes: [[0.1, 5.358], [5.6, 5.561], [11.3, 2.157]] },
  /** a wolf about to leap, asked for at 0.8; the last take, the owner's pick, is its own growl and comes about every second time */
  snarl: { file: 'sounds/snarl.mp3', gain: 0.5453, pace: 0.05, lastOften: true, takes: [[0.1, 1.574], [1.8, 1.569], [3.5, 2.245], [5.85, 2.044], [8, 1.8]] },
  /** the wolf has seen her: one take, a large dog over its food */
  growl: { file: 'sounds/growl.mp3', gain: 0.2456, pace: 0.06, takes: [[0.1, 2.07]] },
  /** her lamp: a flint and the wick that takes */
  'lamp-light': { file: 'sounds/lamp-light.mp3', gain: 0.1922, pace: 0.05, takes: [[0.1, 0.75], [0.95, 1.17], [2.25, 0.85], [3.2, 0.85], [4.15, 0.85]] },
  'lamp-out': { file: 'sounds/lamp-out.mp3', gain: 0.042, pace: 0.05, takes: [[0.1, 0.5], [0.7, 0.5], [1.3, 0.5]] },
  bed: { file: 'sounds/bed.mp3', gain: 0.0644, pace: 0.06, swell: 0.1, takes: [[0.1, 1.2], [1.4, 1.05]] },
  /** Maru's desk */
  drawer: { file: 'sounds/drawer.mp3', gain: 0.0869, pace: 0.06, swell: 0.1, takes: [[0.1, 0.75], [0.95, 0.6]] },
  /** the map on the wall */
  papers: { file: 'sounds/papers.mp3', gain: 0.0636, pace: 0.1, swell: 0.15, takes: [[0.1, 1.2]] },
  /** one take: its pace and its level wander wider, so a row of steps is no stamp */
  'step-water': { file: 'sounds/step-water.mp3', gain: 0.0997, pace: 0.12, swell: 0.2, takes: [[0.1, 0.42]] },
  /** a stem or a berry taken */
  gather: { file: 'sounds/pluck.mp3', gain: 0.2338, pace: 0.06, swell: 0.1, takes: [[0.1, 0.5], [0.7, 0.5]] },
  /** meat, fish, mushrooms, mash: many small crunches */
  'eat-soft': { file: 'sounds/eat.mp3', gain: 0.1733, pace: 0.1, swell: 0.15, takes: [[0.1, 0.45]] },
  /** a berry or a fig */
  'eat-crisp': { file: 'sounds/eat.mp3', gain: 0.1733, pace: 0.1, swell: 0.15, takes: [[0.65, 0.3]] },
  /** a thing put down */
  drop: { file: 'sounds/drop.mp3', gain: 0.0698, pace: 0.06, swell: 0.1, takes: [[0.1, 0.3], [0.5, 0.3]] },
  /** heavy boards */
  hammer: { file: 'sounds/hammer.mp3', gain: 0.1858, pace: 0.06, swell: 0.1, takes: [[0.1, 0.24], [0.45, 0.24]] },
  /** a chest, a campfire */
  'hammer-light': { file: 'sounds/hammer.mp3', gain: 0.1858, pace: 0.1, swell: 0.15, takes: [[0.8, 0.24]] },
  /** stone set */
  mallet: { file: 'sounds/mallet.mp3', gain: 0.1377, pace: 0.05, takes: [[0.1, 0.3], [0.5, 0.3], [0.9, 0.3]] },
  /** a lying log gives and drops */
  'log-drop': { file: 'sounds/log-drop.mp3', gain: 0.1967, pace: 0.06, swell: 0.1, takes: [[0.1, 0.5], [0.7, 0.65]] },
  /** a fire that was out takes */
  'fire-lit': { file: 'sounds/fire-lit.mp3', gain: 0.0644, pace: 0.1, swell: 0.15, takes: [[0.1, 0.85]] },
  /** a fire goes out */
  douse: { file: 'sounds/fire-out.mp3', gain: 0.1475, pace: 0.1, swell: 0.15, takes: [[0.1, 1.1]] },
  pick: { file: 'sounds/pick.mp3', gain: 0.133, pace: 0.05, takes: [[0.1, 0.4], [0.6, 0.4], [1.1, 0.4]] },
  'stone-split': { file: 'sounds/stone-split.mp3', gain: 0.1581, pace: 0.06, swell: 0.1, takes: [[0.1, 0.85], [1.05, 0.8]] },
  /** a thrown stone comes down on wood, on stone, on soft ground: a large one's level, unvaried in pace and level as the owner heard them (28.12); a small one's is in throw-charge.ts */
  'stone-wood': { file: 'sounds/stone-wood.mp3', gain: 0.2535, pace: 0, takes: [[0.1, 0.32], [0.55, 0.35], [1, 0.35], [1.45, 0.4]] },
  'stone-stone': { file: 'sounds/stone-stone.mp3', gain: 0.3002, pace: 0, takes: [[0.1, 0.32], [0.55, 0.32], [1, 0.32], [1.45, 0.32]] },
  'stone-ground': { file: 'sounds/stone-ground.mp3', gain: 0.3034, pace: 0, takes: [[0.1, 0.4], [0.6, 0.35], [1.05, 0.32], [1.5, 0.32]] },
  /** the map unfolds */
  map: { file: 'sounds/map.mp3', gain: 0.102, pace: 0.05, takes: [[0.1, 0.45], [0.65, 0.3], [1.05, 0.35]] },
  'tool-break': { file: 'sounds/tool-break.mp3', gain: 0.05, pace: 0.06, swell: 0.1, takes: [[0.1, 0.5], [0.7, 0.45]] },
  /** small birds lift */
  wings: { file: 'sounds/birds-lift.mp3', gain: 0.0588, pace: 0.1, swell: 0.15, takes: [[0.1, 0.8]] },
  /** a fish is drawn out of the water */
  fishout: { file: 'sounds/fish-out.mp3', gain: 1.6552, pace: 0.05, takes: [[0.1, 0.9], [1.1, 1.0], [2.2, 0.42], [2.75, 0.34]] },
  /** a fish on the line */
  tug: { file: 'sounds/fish-tug.mp3', gain: 0.0811, pace: 0.06, swell: 0.1, takes: [[0.1, 0.7], [0.9, 0.6]] },
  /** a skeleton's foot, over the ground's own step */
  'bone-click': { file: 'sounds/bone-click.mp3', gain: 0.1991, pace: 0.05, takes: [[0.1, 0.14], [0.35, 0.2], [0.65, 0.18]] },
  swing: { file: 'sounds/swing.mp3', gain: 0.0581, pace: 0.06, swell: 0.1, takes: [[0.1, 0.4], [0.6, 0.34]] },
  blow: { file: 'sounds/blow.mp3', gain: 0.1158, pace: 0.05, takes: [[0.1, 0.42], [0.65, 0.36], [1.15, 0.34]] },
  /** a wolf bites */
  snap: { file: 'sounds/bite.mp3', gain: 0.1562, pace: 0.1, swell: 0.15, takes: [[0.1, 0.4]] },
  /** the bag is full: a leather bag, then a packed backpack */
  bag: { file: 'sounds/bag.mp3', gain: 0.75, pace: 0.05, takes: [[0.1, 1.513], [1.75, 1.589], [3.45, 1.705], [5.3, 1.513], [6.95, 1.749], [8.8, 1.589]] },
  /** a piece of clothing goes on or comes off */
  cloth: { file: 'sounds/cloth.mp3', gain: 0.2013, pace: 0.05, takes: [[0.1, 1.2], [1.45, 1.199], [2.75, 1.135]] },
  /** a house door: three that shut, and two long creaks of a slow old door that come seldom */
  latch: { file: 'sounds/latch.mp3', gain: 0.2677, pace: 0.04, seldom: 2, takes: [[0.1, 0.7], [0.9, 0.89], [1.9, 0.854], [2.9, 3.179], [6.2, 3.974]] },
} as const satisfies Record<string, TakeSet>;
export type RecordedId = keyof typeof RECORDED;
export const isRecorded = (id: string): id is RecordedId => Object.hasOwn(RECORDED, id);
/** The ones no made sound ever stands in for: every one of them has its row above, or this does not compile. */
export type RecordedOnlyId = (typeof RECORDED_ONLY)[number] & RecordedId;
const ALONE: ReadonlySet<SfxId> = new Set<(typeof RECORDED_ONLY)[number] & RecordedId>(RECORDED_ONLY);
export const isRecordedOnly = (id: SfxId): id is RecordedOnlyId => ALONE.has(id);

/** The voices of the land and its animals. */
export type VoiceId = Exclude<NatureVoice, 'insects' | 'leaves'> | WildVoice | Bird | 'cricket' | 'purr';
/** Their recordings, each added here once the owner has approved it, with no other change; any other voice is silent. Their gains take back the ambience bus, and the owl's its 0.55 (nature-player.ts). */
export const VOICES: Partial<Record<VoiceId, TakeSet>> = {
  owl: { file: 'sounds/owl.mp3', gain: 0.5792, pace: 0.03, takes: [[0.1, 3.863], [4.1, 2.755], [7, 1.365], [8.5, 2.416]] },
  songbird: { file: 'sounds/songbird.mp3', gain: 0.3186, pace: 0.03, takes: [[0.1, 3.054], [3.3, 3.591], [7, 3.575]] },
  frog: { file: 'sounds/frog.mp3', gain: 0.3183, pace: 0.05, takes: [[0.1, 2.145], [2.35, 4.895]] },
  cricket: { file: 'sounds/cricket.mp3', gain: 0.1603, pace: 0.03, takes: [[0.1, 3.169], [3.4, 2.945]] },
  // the drawn animals and the cat play on the effects bus, and their gains take back that one
  /** the last take is two that answer each other */
  crow: { file: 'sounds/crow.mp3', gain: 0.5229, pace: 0.03, takes: [[0.1, 0.842], [1.05, 0.598], [1.75, 0.491], [2.35, 0.844], [3.3, 0.435], [3.85, 5.6]] },
  /** the quiet chirps alone: the owner refused the loud ones */
  sparrow: { file: 'sounds/sparrow.mp3', gain: 0.1529, pace: 0.03, takes: [[0.1, 0.35], [0.55, 0.349], [1, 0.329], [1.45, 0.346], [1.9, 0.338], [2.35, 1.873]] },
  roe: { file: 'sounds/fawn.mp3', gain: 0.242, pace: 0.03, takes: [[0.1, 0.379], [0.6, 0.387]] },
  'hare-thump': { file: 'sounds/hare-thump.mp3', gain: 0.5212, pace: 0.05, takes: [[0.1, 0.328], [0.55, 0.308]] },
  /** one loop in two stretches that take turns, each fading in over the end of the other (`PURR`, room-sound.ts): at its own pace, or the seams open */
  purr: { file: 'sounds/purr.mp3', gain: 0.5071, pace: 0, takes: [[0.1, 2.401], [2.65, 2.401]] },
};

const START: Partial<Record<RecordedId, RecordedId>> = { treehit: 'treebreak' };

/** One player a kind, made when the kind is first asked for. */
export class Recordings {
  private readonly players = new Map<RecordedId, TakePlayer>();
  private readonly voices = new Map<VoiceId, TakePlayer>();

  constructor(private readonly context: BaseAudioContext) {}

  /** The player of a voice; none while it has no recording. */
  voice(id: VoiceId): TakePlayer | undefined {
    const set = VOICES[id];
    let player = this.voices.get(id);
    if (!player && set) this.voices.set(id, (player = new TakePlayer(this.context, set)));
    return player;
  }

  of(id: RecordedId): TakePlayer {
    let player = this.players.get(id);
    if (!player) {
      const start = START[id];
      player = new TakePlayer(this.context, RECORDED[id], undefined, undefined, start && this.of(start));
      this.players.set(id, player);
    }
    return player;
  }
}
