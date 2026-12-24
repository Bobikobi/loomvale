# The elf's own light, and the node that improves it (proposal, 24.12)

The owner, 24.12: outside the town at night only a player who took a torch has light, except the elves, who have a natural glow they can improve, and it is weaker. The light itself is built behind a trial switch; the node below is not built.

## 1. The light every elf has

A trait of the race, not a node: an elf has it from the first night, and pays no point for it. It lies on the ground around the body, steady, narrower and weaker than a torch. It goes out inside a lamp's or a fire's light, and while a torch is in the hand. How strong it is waits for the owner's pick on the pictures.

## 2. The node

The place is the Survival school (PROGRESSION 4.2), beside `dark_sight`, as the elf's corner node: a corner is where a race meets a school (4.3), needs the school's first major, and costs 3 points.

| Band | id | Name | Size | Needs | Effect | Value | Text | Waits on |
|---|---|---|---|---|---|---|---|---|
| 2 (elf) | `inner-light` | Inner light | corner | the school's first major | `own_light` | 1, slot | The light you carry within reaches a little further into the dark. | the Survival school's file |

In the school file's format:

```json
{
  "id": "inner-light",
  "name": "Inner light",
  "text": "The light you carry within reaches a little further into the dark.",
  "size": "corner",
  "needs": ["<the first major of Survival>"],
  "effect": "own_light",
  "value": 1,
  "slot": true,
  "race": "core/elf",
  "icon": "<open>"
}
```

- **The effect.** `own_light` is a new name in the closed list (4.4), so it arrives with its kernel line, its property test and its check row in one pull request. Its value is a step, 0 or 1, and picks the row of the light (`elf`, `elf_grown` in `game/src/light.ts`). The light changes once, when the node is learned.
- **The bound.** The improved light stays narrower and weaker than a torch. `game/test/race-fx.test.ts` holds that for the numbers of today.
- **Beside `dark_sight`.** That one lengthens any race's own sight and puts no light on the ground. This one is light on the ground. An elf may take both.
- **The torch stays worth carrying.** It is wider, stronger and warm, and any race can take one.

## 3. Open

1. How strong the light is, and how much the node adds: the owner, on the pictures.
2. That the improved light stays under the torch is the team's reading of "weaker"; the owner has not seen it yet.
3. The other two corners of Survival, for the human and the skeleton. A corner for one race alone would leave the school lopsided, so all three are designed together with the school.
4. Whether a creature of the night sees an elf sooner because of the light. Today it changes nothing in the kernel.
5. Whether other players see an elf's light. As built, only the player's own body has it.
