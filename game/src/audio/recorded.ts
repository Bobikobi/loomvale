/** The kinds of sound that are recordings played by takes.ts, their files and their levels; what each was cut from is in game/public/sounds/LICENSE.txt. */
import type { Bird } from './nature-schedule';
import type { NatureVoice } from './nature-voices';
import { TakePlayer, type TakeSet } from './takes';
import type { WildVoice } from './wild-calls';

export const RECORDED = {
  'step-stone': { file: 'sounds/step-stone.mp3', gain: 0.0795, pace: 0.05, takes: [[0.1, 0.344], [0.55, 0.349], [1, 0.35], [1.45, 0.345], [1.9, 0.35], [2.35, 0.349], [2.8, 0.349], [3.25, 0.346]] },
  'step-earth': { file: 'sounds/step-earth.mp3', gain: 0.0526, pace: 0.05, takes: [[0.1, 0.344], [0.55, 0.343], [1, 0.344], [1.45, 0.346], [1.9, 0.345], [2.35, 0.347], [2.8, 0.344], [3.25, 0.346]] },
  'step-grass': { file: 'sounds/step-grass.mp3', gain: 0.0623, pace: 0.05, takes: [[0.1, 0.345], [0.55, 0.339], [1, 0.35], [1.45, 0.31], [1.9, 0.41], [2.45, 0.35], [2.95, 0.35], [3.4, 0.35]] },
  'step-wood': { file: 'sounds/step-wood.mp3', gain: 0.0872, pace: 0.05, takes: [[0.1, 0.348], [0.55, 0.346], [1, 0.343], [1.45, 0.347], [1.9, 0.363], [2.4, 0.365], [2.9, 0.345], [3.35, 0.383]] },
  /** feet through dry leaves: a little under the level they were cut at, to stand among the other grounds */
  'step-leaves': { file: 'sounds/step-leaves.mp3', gain: 0.0754, pace: 0.05, takes: [[0.1, 0.435], [0.65, 0.45], [1.25, 0.397], [1.75, 0.487], [2.35, 0.382], [2.85, 0.396], [3.35, 0.391], [3.85, 0.408]] },
  axe: { file: 'sounds/axe.mp3', gain: 0.3228, pace: 0.05, takes: [[0.1, 0.443], [0.65, 0.444], [1.2, 0.44], [1.75, 0.439], [2.3, 0.494], [2.9, 0.435], [3.45, 0.433], [4, 0.438], [4.55, 0.434], [5.1, 0.442]] },
  branch: { file: 'sounds/branch.mp3', gain: 0.3254, pace: 0.05, takes: [[0.1, 0.344], [0.55, 0.334], [1, 0.448], [1.55, 0.35], [2, 0.388], [2.5, 0.338], [2.95, 0.35], [3.4, 0.35]] },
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
} as const satisfies Record<string, TakeSet>;
export type RecordedId = keyof typeof RECORDED;
export const isRecorded = (id: string): id is RecordedId => Object.hasOwn(RECORDED, id);

/** The voices of the land and its animals. */
export type VoiceId = Exclude<NatureVoice, 'insects' | 'leaves'> | WildVoice | Bird | 'cricket' | 'purr';
/** Their recordings, each added here once the owner has approved it, with no other change; any other voice is silent. Their gains take back the ambience bus, and the owl's its 0.55 (nature-player.ts). */
export const VOICES: Partial<Record<VoiceId, TakeSet>> = {
  owl: { file: 'sounds/owl.mp3', gain: 0.5792, pace: 0.03, takes: [[0.1, 3.863], [4.1, 2.755], [7, 1.365], [8.5, 2.416]] },
  songbird: { file: 'sounds/songbird.mp3', gain: 0.3186, pace: 0.03, takes: [[0.1, 3.054], [3.3, 3.591], [7, 3.575]] },
  frog: { file: 'sounds/frog.mp3', gain: 0.2253, pace: 0.05, takes: [[0.1, 2.145], [2.35, 4.895]] },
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
