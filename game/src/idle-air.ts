/** The sprites the painted page does not hide with the 16 px air: their sheet is drawn at the rich pixel size (a hit, a landing's dust), or they are a smooth light. */
export const keptInPainted = new WeakSet<object>();

/** Dust a painted land shows: kept from its cut, and lit by the hour from its first frame (unlit it glowed white in the night). */
export function litInPainted<S extends { setLighting(on: boolean): unknown }>(spr: S | undefined): S | undefined {
  if (!spr) return undefined;
  keptInPainted.add(spr);
  spr.setLighting(true);
  return spr;
}

/** An effect that is itself a light (a hit's spark, a burst) on a painted land: kept from its cut and drawn in its own colours at every hour; lit by the hour it turned a dull blue at night. */
export function glowsInPainted<S extends object>(spr: S | undefined): S | undefined {
  if (spr) keptInPainted.add(spr);
  return spr;
}

const idled = new WeakSet<object>();

/** The air that is light or gas, drawn smooth at the screen's pixels (air-core.ts): its textures carry this prefix, and the painted page's cut lets it through. */
export const AIR_PREFIX = 'fx-air-';

/** Whether the painted page hides what wears this texture: the 16 px effects and senses, not the smooth air. A sprite in `keptInPainted` shows whatever its key. */
export function cutFromPainted(key: string): boolean {
  return (key.startsWith('fx-') || key.startsWith('senses-')) && !key.startsWith(AIR_PREFIX);
}

/**
 * An emitter nobody can see is taken off the scene's update list (no `preUpdate` a frame), cleared, and made unable to emit: a burst
 * (`effects.ts`, `effect-layer.ts` `explode`) stays callable and does nothing. Once per emitter; true when it was made idle just now. Only the painted page calls it: the pixel
 * ground draws its air and steps it as before.
 */
export function idleEmitter(scene: { sys: { updateList: { remove(o: unknown): unknown } } }, obj: unknown): boolean {
  const e = obj as Partial<EmitterShape> | null;
  // an emitter is told by what it can do: the particle emitter alone has `killAll` and `emitParticle`
  if (!e || typeof e.killAll !== 'function' || typeof e.emitParticle !== 'function' || idled.has(e)) return false;
  idled.add(e);
  scene.sys.updateList.remove(e);
  e.stop?.();
  e.killAll();
  e.emitParticle = () => undefined;
  return true;
}

interface EmitterShape {
  stop(): unknown;
  killAll(): unknown;
  emitParticle(count?: number, x?: number, y?: number): unknown;
}

/** The sprites whose paws are off the ground now (the leaping wolf, a bird on a roof): the painted grass does not cut them, or the cut rose with them. */
export const offTheGround = new WeakSet<object>();
