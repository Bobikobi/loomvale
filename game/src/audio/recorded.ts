/** The kinds of sound that are recordings played by takes.ts, their files and their levels; what each was cut from is in game/public/sounds/LICENSE.txt. */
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
  /** the trunk lands: its hit is a hundredth of a second into the take, its boughs follow; the take of the same number as the break before it */
  treehit: { file: 'sounds/treehit.mp3', gain: 0.4275, pace: 0.05, takes: [[0.1, 1.809], [2.05, 1.516], [3.7, 2]] },
} as const satisfies Record<string, TakeSet>;
export type RecordedId = keyof typeof RECORDED;
export const isRecorded = (id: string): id is RecordedId => Object.hasOwn(RECORDED, id);

/** The voices of the land and its animals. */
export type VoiceId = Exclude<NatureVoice, 'insects' | 'leaves'> | WildVoice | 'songbird' | 'woodpecker' | 'cricket' | 'purr';
/** Their recordings, each added here once the owner has approved it, with no other change. Until then the owl, the frogs and the birds in the trees are made by code, and any other voice is silent. */
export const VOICES: Partial<Record<VoiceId, TakeSet>> = {};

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
