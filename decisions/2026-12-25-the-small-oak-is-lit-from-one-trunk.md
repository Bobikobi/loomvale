## 2026-12-25 ✅ A small crown cut down its middle is lit at night from its own trunk's foot row, in both pictures

- **Fault:** by a torch at tile 25,15 an upright edge stood in the leaves (land x 1556). The painting's cut gave the left half of the small tree 340 to the picture of the big tree 385, which is lit from a foot 128 art px further down. In the test the left half had 0.35 to 0.43 of the right half's light.
- **Why it was seen only now (from the frames and the code):** until #2043 a tree waiting for its turn showed the ground's bright light, and 385 was mostly waiting while the player walked. That hid the edge under a yellow glare.
- **Now:** `CUT_CROWNS` may name boxes in a picture, and 385's top right corner reads 340's foot row. The left half has 0.83 to 1.09 of the right half's light in the same test. Through the leaf cluster under it the row goes over to the big tree's 3 art px at a time (`fade`), so the light runs out over 36 rows.
- **Tried first:** the box alone, ending on one row at land y 942. The upright edge went and a level one came in its place, just as hard (the walk's pictures, seat 27's no). So a box that ends in mid leaf needs a fade under it.
- **Not done:** taking #2043 out (the yellow and the flashing come back). In 69 pairs of trees that share a cut of 15 art px or more the feet are 40 or more apart; three more of them have an upright run of 15 or longer (591/599, 435/454, 528/554) and wait for a look of their own.
- **Retry when:** the painting is cut again with these trees whole: then the table goes. Model: Claude Opus 5.6.
