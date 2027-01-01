## 2027-01-01 ❌ Finding the covers by row at night saves nothing that can be seen

- Tried: the things near a body are found by row in place of a walk over the scene, and a texel's light is read once (699 cover reads a frame became 275, the same picture).
- Result, woods by night with a torch on a quiet laptop: the night light's script 3.9 to 3.8 ms, the main thread's median 11.1 to 11.5 ms, the card 13.6 to 13.5 ms. Fewer reads did not become time.
- Why (proven for the script): the reads were cheap. The card is the nearer limit: 16.0 ms at p90 in the woods, 14.4 in the town, of the 16.7 a frame has.
- Retry when: the night light's script is again the largest part of a frame over 16.7 ms.
- Tag `attempt/2027-01-night-covers`, #2339.
