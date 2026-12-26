## 2026-12-25 ✅ A tree to fell sorts by the foot it is drawn on, not by its tile's lower edge

An oak to fell is drawn 11 art px over its tile's lower edge and sorted by the edge, so whoever stood before its foot was drawn under the tree. The picture and its circles now name the drawn foot's row (`resourceRow`), at every stage; the falling copy stays over the stump.
Evidence: over the 166,645 places of the walk the trees to fell covered somebody with soles past their foot at 209 places, now at 1. Two places are new beside the painted oak 89d80a75b9ce (the neighbour's pull, known at 145 places).
Why (proven): `game/test/drawn-over-her.test.ts` fails on the old row. Props and small plants keep their tile's edge.
Retry when: a prop is found drawn as far over its tile's edge as the oaks. Model: opus. PR #2109.
