## 2026-12-28 ✅ No grass is drawn over a tool in the hand

- **Seen:** by the oak at 18,18 at 13:00 the axe in the hand had green patches on its blade; with every thread layer in front of it hidden, in the same frozen frame, the blade is whole.
- **Rule:** a held tool is part of the body that holds it. Grass that stands before a thing in front of her stands before the tool too; no other thread does, and her feet keep all their grass. It holds for every tool and every figure.
- **Why, three causes:** (1) the held tool wears a thing's picture, so the grass sorted threads against it; (2) threads that only have to stand before a thing behind her share a layer that lies at the foremost of them, over the tool; (3) the layer that draws the grass over her feet again lies over a tool held low beside them.
- **How:** (1) `lookRound` passes a sprite marked `held` by; (2) while a tool is out, `overHeld` closes the windows of the threads round her at the tool, for one making of the front layers when it comes and one when it goes; (3) `toolCuts` leaves the threads in the tool's columns beside her body out of the feet's layer.
- **Failed first:** (1) alone, at 749a28a84. Its unit test was green and the stills still showed the patches: a test that reads one cause proves one cause.
- **Not:** the feet's own grass mask on the tool too. It would put a filter on a turned sprite and send a new mask with every swing.
- **Retry when:** a tool is held in tall grass and its missing grass shows. Model: Claude Opus 5.6.
