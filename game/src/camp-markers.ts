/**
 * Which unbuilt camp pieces show their marker, the half-clear picture that says "this can be built here".
 *
 * Several pieces may share a slot: a first piece and the upgrades built over it, one after the other. They stand on one
 * tile, so a slot shows one marker at most: the piece a player can build on the empty slot now, which is the one that
 * upgrades nothing. A slot with any piece built shows none. The "Build:" action offers the same piece, so the picture and the words never name two. Both doors read this (scenes/world.ts, play3d/world3d.ts).
 */
import type { Bundle } from '@game/kernel';

/** The ids that show their marker, for the pieces `built`. Of two first pieces in a slot, the lower tier shows, then the lower id. */
export function campMarkers(camps: Bundle['camps'], built: readonly string[]): Set<string> {
  const taken = new Set(built.map((id) => camps[id]?.slot));
  const first = new Map<string, string>();
  for (const id of Object.keys(camps).sort()) {
    const c = camps[id]!;
    if (c.upgrades !== undefined || taken.has(c.slot)) continue;
    const other = first.get(c.slot);
    if (other === undefined || (c.tier ?? 1) < (camps[other]!.tier ?? 1)) first.set(c.slot, id);
  }
  return new Set(first.values());
}
