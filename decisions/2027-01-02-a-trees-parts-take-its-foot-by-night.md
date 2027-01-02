## 2027-01-02 ✅ A part the cut took off a painted tree is lit as the tree by night
- **Was:** the trees file joins four such parts to three oaks (leaves 133, 227 and 240, root 245), but the cut gave them the kind `rock`. The night light took them for built things and lit them whole, a plant half, and read each from its own last row. By a torch at the lake (tile 12,18) the top left leaves stood as a bright yellow patch with a hard edge.
- **Now:** a part of a joined tree is no built thing (`pieceIsBuilt`), and one that ends more than 3 rows from its tree's foot is lit from that foot (`treePart`): 133 by 87 rows, 227 by 79, 240 by 82. The root keeps its row.
- **Evidence:** part against the crown or trunk beside it, mean brightness by torch at 23:00: 1.12 to 0.99, 0.72 to 1.21, 1.51 to 1.20, root 1.11 to 0.96. The leaves are painted lighter than their crowns, so some of it stays. `game/test/tree-parts-by-night.test.ts` fails on develop.
- ❌ **The foot row alone:** the patch at the lake stayed (1.09) and the big oak's leaves came out brighter than before (1.48).
- **Retry when:** the painting is cut again with these trees whole. Model: Claude Opus 5.6.
