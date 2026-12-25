## 2026-12-25 ✅ A small crown cut down its middle is lit at night from its own trunk's foot row, in both pictures

- **Fault:** by a torch at tile 25,15 an upright edge stood in the leaves (land x 1556). The painting's cut gave the left half of the small tree 340 to the picture of the big tree 385, which is lit from a foot 128 art px further down. In the test the left half had 0.35 to 0.43 of the right half's light.
- **Why it was seen only now (from the frames and the code):** until #2043 a tree waiting for its turn showed the ground's bright light, and 385 was mostly waiting while the player walked. That hid the edge under a yellow glare.
- **Now:** `CUT_CROWNS` may name a box in a picture, and 385's top right corner reads 340's foot row. The left half has 0.67 to 0.99 of the right half's light in the same test. Each picture is still lit as a body of its own, so the two halves are close and not equal.
- **Not done:** taking #2043 out (the yellow and the flashing come back). In 69 pairs of trees that share a cut of 15 art px or more the feet are 40 or more apart; three more of them have an upright run of 15 or longer (591/599, 435/454, 528/554) and wait for a look of their own.
- **Retry when:** the painting is cut again with these trees whole: then the table goes. Model: Claude Opus 5.6.
