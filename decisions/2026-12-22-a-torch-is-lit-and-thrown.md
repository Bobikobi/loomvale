## 2026-12-22 ✅ A torch is lit, thrown and burns where it fell (the owner, 2026-11-12 and 22.11; kernel 0.57.0)

**What:** `core/torch` is worn in the hand, so it takes no bag cell. `feed` lights it at any burning fire. It flies as `params.torch.flies_as` (the stone) and burns `burn_ms` (100,000 ticks) where it rests; water puts it out. Its flame hurts through `flameAt`; `isSafe` never reads it (G30).
**Chosen:** burnt, it is nothing: a burnt stick would be an item with no use. The town and safe ground refuse it by the rule `kindle` reads (`whyNoFireOn`). A `pickup` names it by its fire id, so an unlit one underfoot is never mistaken for it.
**Not built:** any spread (the owner, 22.11).
**Not chosen:** a flame that burns down in the hand: the decision times the ground only.
**Retry when:** the owner gives the held flame a time, or writes the spreading fire's rules. Link: this pull request.
