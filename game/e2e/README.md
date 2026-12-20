# e2e and recorders

Scripts here drive the built game in a headless Chrome through `cdp.ts`. Run them through CI (or `~/.claude/tools/heavy.sh` on a laptop).

## Putting the player somewhere

A recorder, a rig or a still script moves the player with `teleport(page, x, y)` from `teleport.ts`, and with nothing else.

Setting `session.pos` alone moves what the checks read and leaves the drawn figure at the spawn. The helper does what the game does (`pos`, then `state.player.at`, then `world.bind(session)`), waits for the sprite to be drawn on the tile, and throws, naming what differs, when it is not. It returns the figure's feet on the screen in CSS px. A new recorder never writes its own `s.pos = ...` line.
