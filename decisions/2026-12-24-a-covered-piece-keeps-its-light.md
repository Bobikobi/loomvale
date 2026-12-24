## 2026-12-24 ✅ A painted piece behind the player keeps its night light while she breathes, and the pieces that waited are lit first

- **Tried:** a steady piece's texture was let go whenever anything standing before it changed, her idle frame too. Two pieces are lit a frame, always the first two of the list, and one that waited was drawn without light.
- **Result:** in the test, six pieces behind her drew without light in 14% of their drawings where her frame holds for seven, and in 67% where every drawing shows another; with 17 pieces, half and 85%, and the last ones were never lit. Two night stills (the pines at 3,11 and the wood at 14,10) never came to rest for it. Now 0 in every case.
- **Why (proven by the test):** a waiting piece keeps the texture it was lit with, under the covers of that frame, and the pieces that waited in the drawing before go first, so each gets its turn (17 pieces: within 15 drawings). A cover that takes the very pixels it took costs no turn; four pieces a drawing are looked at for that, the rest wait with their light on.
- **Retry when:** the pieces' light no longer comes from a texture filled a piece at a time.
- Model: claude-opus-5-6.
