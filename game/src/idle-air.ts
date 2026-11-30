const idled = new WeakSet<object>();

/**
 * An emitter nobody can see is taken off the scene's update list (no `preUpdate` a frame), cleared, and made unable to emit: a burst
 * (`effects.ts`, `effect-layer.ts` `explode`) stays callable and does nothing. Once per emitter. Only the painted page calls it: the pixel
 * ground draws its air and steps it as before.
 */
export function idleEmitter(scene: { sys: { updateList: { remove(o: unknown): unknown } } }, obj: unknown): void {
  const e = obj as Partial<EmitterShape> | null;
  // an emitter is told by what it can do: the particle emitter alone has `killAll` and `emitParticle`
  if (!e || typeof e.killAll !== 'function' || typeof e.emitParticle !== 'function' || idled.has(e)) return;
  idled.add(e);
  scene.sys.updateList.remove(e);
  e.stop?.();
  e.killAll();
  e.emitParticle = () => undefined;
}

interface EmitterShape {
  stop(): unknown;
  killAll(): unknown;
  emitParticle(count?: number, x?: number, y?: number): unknown;
}

