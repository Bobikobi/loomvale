## 2026-12-22 ✅ A torch is lit, thrown and burns where it fell (the owner, 2026-11-12 and 22.11; kernel 0.63.0)

**What:** `core/torch` is worn in the hand. `feed` lights it at any burning fire. It flies as `params.torch.flies_as` (the stone), burns `burn_ms` where it rests, and is then nothing; water puts it out. Its flame hurts through `flameAt`; `isSafe` never reads it (G30). Town and safe ground refuse it (`whyNoFireOn`).
**Look (24.12):** one torch of one size, the smaller of two (record `hub:thrown-torch-1224-2:torch`). A thrown thing lies on the drawn fist, leaves the forward hand and comes down at one moment for every race and view (`flightMs`).
**Landing (24.12):** it is first drawn on the ground two thirds of the way to its rest: from the kernel's touch tile it ran faster on the ground (40 screen px a picture) than it flew (17). A stone is owed the same.
**Not built:** any spread (the owner, 22.11), or a flame that burns down in the hand.
**Retry when:** the owner gives the held flame a time, or the spreading fire its rules. Link: #1715.
