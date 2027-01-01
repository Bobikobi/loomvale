## 2027-01-01 ✅ The covers near a body are found by row, and a texel's light is read once

- The night pool's gather listed every object of the scene for each body. One index a gather, by rows of four tiles, now gives the near ones in the list's own order: 699 reads a frame become 275 on the test walk, the same covers every time.
- A body lit by one light took each even texel's shade twice, for the mean and for the fill. The fill now takes the mean's own value. A texture that is kept no longer goes through the fill's entry.
- The picture is the same by construction and by test (texture bytes and ordered covers). What it gives in milliseconds is measured on a quiet night and is not claimed here.
- Retry when: the night step is over its budget again. Coarser light steps and a softer shade cut-off were left out because they change pixels.
