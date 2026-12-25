## 2026-12-25 ✅ A tree to fell sorts by the foot it is drawn on, not by its tile's lower edge

An oak to fell is drawn 11 art px over its tile's lower edge and sorted by the edge, so whoever stood before its foot with their soles in that strip was drawn under the tree. The picture's row and the row its circles name are now both the drawn foot (`resourceRow`), at every stage: the stump and the sapling have a foot of their own.
Evidence: over the 166,645 places of the walk the trees to fell covered somebody with soles past their foot at 209 places at 17 trees, now at 1. Two places are new, beside the painted oak 89d80a75b9ce, where the old row had pulled the body before both trees (the neighbour's pull, already known at 145 places).
Why (proven): `game/test/drawn-over-her.test.ts` fails on the old row. Props and small plants keep their tile's edge.
Retry when: a prop is found with a drawn foot as far over its tile's edge as the oaks'. Model: opus.
