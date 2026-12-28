## 2026-12-28 ✅ No grass is drawn over a tool in the hand

- **Seen:** by the oak at 18,18 at 13:00 the axe in the hand had green patches on its blade; with the thread layers in front of it hidden, in the same frozen frame, the blade is whole.
- **Why (proven):** the held tool wears the picture of a thing (`items/...`), so the thread grass took it for one that stands in the meadow and drew the threads rooted south of the feet again in front of it.
- **Rule:** a held tool is part of the body that holds it. `WorkToolView` marks its sprite `held` and the grass's look round (`lookRound`) passes it by, for every tool and every figure.
- **Not:** the feet's own grass mask on the tool too. It would put a filter on a turned sprite and send a new mask with every swing.
- **Retry when:** a tool is held low enough that its missing grass shows. Model: Claude Opus 5.6.
