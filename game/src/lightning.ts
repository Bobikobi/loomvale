import { nextThunderStrike, SHELTERED_STORM_LEVEL, STRIKE_DISTANCE, THUNDER_CHARGE, thunderDelayMs, type ThunderStrike } from './audio/nature-schedule';
import { falloff } from './audio/spatial';
import { seeded } from './flicker';
import look from './lightning-look.json';

export { look as LIGHTNING_LOOK };

const FLASH_WINDOW_MS = 1_000;
const MAX_STROKES = 4;
const MAX_CONTINUOUS_STEP_MS = 1_000;
const MIN_STROKE_GAP_MS = 50;
const MAX_STROKE_GAP_MS = 400;
const MAX_STROKE_MS = Math.floor(thunderDelayMs(STRIKE_DISTANCE[0])) - (MAX_STROKES - 1) * MAX_STROKE_GAP_MS;

interface Stroke {
  offsetMs: number;
  durationMs: number;
  lift: number;
}

/** The onset gaps are seeded. Four strokes span over a second even from the first stroke's end. */
export function lightningStrokes(strike: ThunderStrike): Stroke[] {
  const draw = seeded(strike.seed ^ 0x1a43b7e1);
  const count = 1 + Math.floor(draw() * MAX_STROKES);
  const strokeMs = Math.min(look.strokeMs, MAX_STROKE_MS);
  const safeGap = count === MAX_STROKES ? Math.ceil((FLASH_WINDOW_MS + strokeMs + 1) / (MAX_STROKES - 1)) : MIN_STROKE_GAP_MS;
  const minGap = Math.max(safeGap, Math.min(MAX_STROKE_GAP_MS, look.minGapMs));
  const maxGap = Math.max(minGap, Math.min(MAX_STROKE_GAP_MS, look.maxGapMs));
  const strokes: Stroke[] = [];
  let offsetMs = 0;
  for (let index = 0; index < count; index++) {
    const gap = minGap + Math.floor(draw() * (maxGap - minGap + 1));
    strokes.push({
      offsetMs,
      durationMs: Math.min(strokeMs * (look.minStrokeScale + (1 - look.minStrokeScale) * draw()), gap - 1),
      lift: index === 0 ? 1 : look.minFollowupLift + draw() * (look.maxFollowupLift - look.minFollowupLift),
    });
    offsetMs += gap;
  }
  return strokes;
}

/** Extra scene light at a strike's time, before the renderer applies its grade or exposure. */
export function flashAt(
  strike: ThunderStrike, tMs: number, sheltered = false, reducedMotion = false,
  strokes = lightningStrokes(strike),
): number {
  if (reducedMotion) return 0;
  const elapsed = tMs - strike.atMs;
  const stroke = strokes.find(({ offsetMs, durationMs }) => elapsed >= offsetMs && elapsed < offsetMs + durationMs);
  if (!stroke) return 0;
  const age = elapsed - stroke.offsetMs;
  const rise = Math.min(look.riseMs, stroke.durationMs / 2);
  const pulse = age < rise ? look.onsetLift + (1 - look.onsetLift) * age / rise : 1 - (age - rise) / (stroke.durationMs - rise);
  const distance = falloff(strike.distanceMetres, ...STRIKE_DISTANCE);
  const peak = look.farLift + (look.nearLift - look.farLift) * distance ** look.falloffPower;
  return stroke.lift * pulse * peak * (sheltered ? SHELTERED_STORM_LEVEL : 1);
}

interface ActiveStrike {
  strike: ThunderStrike;
  strokes: Stroke[];
  started: number;
  flash: boolean;
}

/** The game clock picks the strike. The same real-time timeline drives its strokes and sound. */
export class LightningClock {
  private seed: number | undefined;
  private tick: number | undefined;
  private upcoming: ThunderStrike | undefined;
  private active: ActiveStrike | undefined;
  private flashAfter = -Infinity;
  /** how many thunders have come so far, heard or muted: whoever stands outside answers one when this grows */
  rolls = 0;

  get nextStrike(): ThunderStrike | undefined {
    return this.upcoming;
  }

  reset(): void {
    this.tick = undefined;
    this.upcoming = this.active = undefined;
  }

  /** This frame's light, and the strike that falls in it: its sound is laid ahead from here (audio/thunder.ts), to arrive when `rolls` grows. */
  update(seed: number, tick: number, charge: number, now: number, sheltered: boolean, reducedMotion: boolean): { lift: number; struck?: ThunderStrike } {
    const previous = this.tick;
    const continuous = this.seed === seed && previous !== undefined && tick >= previous && tick - previous <= MAX_CONTINUOUS_STEP_MS;
    if (!continuous) this.reset();
    this.seed = seed;
    this.tick = tick;
    this.upcoming ??= nextThunderStrike(seed, charge, continuous ? previous : tick);
    const next = this.upcoming;
    let struck: ThunderStrike | undefined;
    if (next && next.atMs <= tick) {
      this.upcoming = nextThunderStrike(seed, charge, tick);
      if (charge >= THUNDER_CHARGE) {
        const strokes = lightningStrokes(next);
        const flash = !reducedMotion && now >= this.flashAfter;
        this.active = { strike: next, strokes, started: now, flash };
        struck = next;
        const last = strokes.at(-1)!;
        if (flash) this.flashAfter = now + last.offsetMs + last.durationMs + FLASH_WINDOW_MS;
      }
    }
    const active = this.active;
    if (!active) return { lift: 0 };
    if (reducedMotion) active.flash = false;
    const { strike, strokes, started } = active;
    const strikeTime = strike.atMs + (now - started);
    if (strikeTime >= strike.soundAtMs) {
      this.rolls++;
      this.active = undefined;
      return { lift: 0, struck };
    }
    return { lift: active.flash ? flashAt(strike, strikeTime, sheltered, false, strokes) : 0, struck };
  }
}
