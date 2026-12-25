## 2026-12-25 ❌ Feet further apart along a drawn line, to make the first walk outline cheaper

A drawn foot line is a chain of round feet, one every radius (`chainOf`, painted-blocks.ts). Two wider spacings were tried on every line, for fewer feet at the mount.
**2 radii:** the walk tests fail: she hangs at the scarecrow's ring, the well's fence, a stump and a log, and the shore's tests fail too. **1.5 radii** (GitHub run 51703235168): 12 failed, 533 passed; she hangs at a barrel by the well, a stump and the ruin's gate, one new pocket opens and one more sole gets into the water.
**Why (proven):** between two feet set wide the chain dips, and a body sliding along it is caught in the dip.
**Retry when:** the outline is made from the line itself and not from round feet. If the first outline is still slow on a quiet laptop, compare each foot only with those near it instead. Opus 5.6.
