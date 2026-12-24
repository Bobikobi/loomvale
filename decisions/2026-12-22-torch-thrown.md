## 2026-12-22 ✅ A torch is lit, thrown and burns where it fell (the owner, 2026-11-12 and 22.11; kernel 0.62.0)

**What:** `core/torch` is worn in the hand, so it takes no bag cell. `feed` lights it at any burning fire. It flies as `params.torch.flies_as` (the stone) and burns `burn_ms` (100,000 ticks) where it rests; water puts it out. Its flame hurts through `flameAt`; `isSafe` never reads it (G30).
**Chosen:** burnt, it is nothing: a burnt stick would be an item with no use. The town and safe ground refuse it by the rule `kindle` reads (`whyNoFireOn`). A `pickup` names it by its fire id, so an unlit one underfoot is never mistaken for it.
**Not built:** any spread (the owner, 22.11).
**Not chosen:** a flame that burns down in the hand: the decision times the ground only.
**How it looks (24.12):** one torch, of one size for every figure, in the air and lying: as long as the one in the hand, of two sizes the smaller (record `hub:thrown-torch-1224-2:torch`).
**In the throw (24.12):** what the hand holds lies on the drawn fist in every picture, and is hidden with it where the body hides it (`hand_hidden` beside the clip); its light stays. Where it comes down it raises no dust; a stone does. Any thing thrown leaves the forward hand, and comes down at one moment for every race and view: a hand that holds longer flies shorter (`flightMs`).
**The landing (24.12):** the torch is first drawn on the ground two thirds of the way from the hand to its rest, not at the kernel's touch tile: from that tile it ran faster on the ground than it had flown. Its rest, its time and what the animals hear are the kernel's. A stone still has the old landing and is owed the same, with its dust.
**Retry when:** the owner gives the held flame a time, or writes the spreading fire's rules. Link: #1715.
