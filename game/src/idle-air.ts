/** The sprites the painted page does not hide with the 16 px air: their sheet is drawn at the rich pixel size (the wolf's landing dust). */
export const keptInPainted = new WeakSet<object>();

const idled = new WeakSet<object>();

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

/** The sprites whose paws are off the ground now (the leaping wolf): the painted grass lays no skirt round them, or it rose with them. */
export const offTheGround = new WeakSet<object>();
