# What your drawings sound like

Nothing drawn enters the game before it has been asked what it sounds like. A kit answers in a file beside its `kit.json`: `content/kit/<your handle>/sounds.json`. `pnpm check` names every kind without an answer. For a creator's kit that is a warning today and becomes an error with the next format step; for the core kit it is an error already.

## Copy this

```json
{
  "$schema": "../../../schema/json/sounds.schema.json",
  "format": 1,
  "type": "sounds",
  "id": "yourhandle/sounds",
  "title": "What my kit sounds like",
  "creator": "yourhandle",
  "sounds": {
    "items/fig": { "acted": "sfx:pickup", "falls": "sfx:drop" },
    "items/dried_fig": { "same": "items/fig" },
    "props/fig_tree": { "acted": "sfx:gather" },
    "props/fig_tree_empty": { "silent": "a picked tree, with nothing left to gather" }
  }
}
```

## A kind

One row for one thing, whatever the number of its drawings: `props/fig_tree` covers `fig_tree`, `fig_tree_b` and `fig_tree_c`. The families are `items/`, `props/`, `tiles/`, `creatures/` (by the creature, `creatures/roe`), `bodies/` (`bodies/human`) and `moves/` (the verb of a clip, `moves/dig`). The core table also answers for the painted lands (`painted/oak`) and the painted rooms (`rooms/stone_hearth`).

## A moment

| Moment | What happens to the thing | Asked of |
|---|---|---|
| `lives` | a call, a flame, running water | every creature, water, a fire the game plays |
| `moves` | a step, a run, a take-off, a sway | every creature, every move, a body that walks |
| `acted` | hit, opened, picked, lifted, stepped on | whatever the game lets the player do something to |
| `falls` | it falls or lands | a felled tree, a dropped item |

A lamp, a candle or a lantern answers for a moment (lit, put out, touched), never for a sound that lasts while it burns: a sound that lasts waits for a real recording (DECISIONS, 2026-12-26).

A moment the game cannot produce for a kind is not asked. A kind with no moment at all still needs its row.

## An answer

- A sound the game plays for this kind: an effect of `game/src/audio/sfx.ts` as `sfx:<id>`, the recorded voice of an animal as `voice:<id>` (`VOICES`, `game/src/audio/recorded.ts`), or `fire` (the fire's recording), `steps` (a body's footsteps), `step:<ground>` (the step on a ground), `creak` (a hanging sign), `rain` (the rain a room hears through its walls), and `stream` and `leaves` once those voices are switched on. Naming a sound no code plays for the kind is refused.
- An item's `acted` is the sound of picking it up, and the item's own data decides which: a tool, a weapon, a torch or a thing one wears is `sfx:pickup-tool`, every material is `sfx:pickup`.
- `"silent: <why>"` for one moment, or `"silent": "<why>"` for the whole kind, with the reason in words.
- `"same": "items/fig"`: the whole row of another kind, of your kit or the core's.

## What waits

What the core kit draws and does not sound yet stands by name in `tools/src/sound/owed.ts`. The list only gets shorter: give the thing its sound, write the row, and take the name off. Nothing is added to it.

## What the check cannot see

It reads which sounds the code and the content tie to a kind (`tools/src/sound/heard.ts`). It does not know whether the sound reaches the ear (level, distance, a shut room), whether it sounds like the thing, or whether a line of the game still runs at the right moment. Those belong to the owner's ear and the sound watch.
