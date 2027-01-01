## 2027-01-01 ❌ Finding the covers by row at night saves nothing that can be seen

- Tried: the things near a body are found by row in place of a walk over the scene, and a texel's light is read once (699 cover reads a frame became 275, the same picture).
- Result, woods by night with a torch on a quiet laptop: the night light's script 3.9 to 3.8 ms, the main thread's median 11.1 to 11.5 ms, the card 13.6 to 13.5 ms. Fewer reads did not become time.
- Why (proven for the script): the reads were cheap. The processor is the nearer limit: 11.5 ms at the median; the card's own drawing takes 10.6 (12.5 at p90), and at half the canvas it runs at 517 MHz in place of 1167. The card's timer round the whole step reads higher because it counts the script too.
- Retry when: the night light's script is again the largest part of a frame over 16.7 ms.
- Tag `attempt/2027-01-night-covers`, #2339.
