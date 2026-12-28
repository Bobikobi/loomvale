# Human playtest: one first-time player, one page

The checks read the content and the review skills read text and pictures. None of them can say whether a person who has
never seen the valley understands it. This page is for that: one sitting, one player, one record.

## The sitting

- The player has never played Loomvale and has not been told what it is. One player at a time, on their own kind of
  device, with sound on.
- Say only: "Play as you like, and say aloud what you think you are doing." Then stay silent. If they ask, answer:
  "What would you try?" Help only when they want to stop, and write down the minute: that is where the game lost them.
- Watch at least the first 5 minutes; 15 is better. Write what they did and said, not what you think they meant.
- Record no name, face, voice or contact detail: "player 1" and the kind of device are enough. With a child, a parent
  agrees first and stays in the room.

## The record

Copy this into the issue or the pull request that the sitting was for.

```text
Build: <version or preview>   Device: <phone | tablet | computer>   Start: <where the character woke>
Plays games: <never | sometimes | often>   Minutes played: <n>   Helped at: <minute, or never>

After 5 minutes, in the player's own words (ask, do not prompt):
  Who are you here, and where?
  What are you trying to do now?
  What can you do in this world?
  What would you do next?

Findings, worst first:
| Minute | What happened (seen or said) | Kind | How bad | Rule |
|---|---|---|---|---|
| 3:20 | walked past the cold fire twice, "is this just decoration?" | confused | 2 | G11 |

Would you go on playing? <yes | no>, because: <their words>
```

- **Kind:** `stuck` (did not know what to do next), `confused` (understood something wrong), `bored`, `delighted`.
  Write the delights too: they are what a later change must not break.
- **How bad:** 3 = stopped, or needed help. 2 = lost more than a minute, or went on with a wrong idea. 1 = noticed it and
  went on. 0 = a delight.
- **Rule:** the pillar or G rule of [GAME_RULES.md](../design/GAME_RULES.md) it touches, or `none`. A `none` rated 2 or 3
  may be a rule that is missing: it goes to the owner (section 6 there).

## What happens with it

- A 3 from one player is looked at now. A 2 is looked at when a second player meets it. A 1 waits.
- The observer reports what happened; a fix is a separate step, so the first idea in the room does not become the plan.
- One player is one player. Say "1 of 1" or "3 of 4", never "players think".
- A playtest that contradicts an entry of [DECISIONS.md](../../DECISIONS.md) is the evidence its "Retry when" line waits
  for: name the entry in the record.
