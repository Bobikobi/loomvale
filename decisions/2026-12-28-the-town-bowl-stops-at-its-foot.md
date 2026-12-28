## 2026-12-28 ✅ The town bowl stops her at its drawn foot

- **Was:** the bowl is drawn 26 art px north of its tile's lower edge (`FIRE_LOOKS` in `fires.ts`), and its foot line stood at that edge. From the south she stopped on bare paving, 69 art px under the bowl; from the north she stood drawn over it.
- **Now** the foot, the row it sorts by and its sill follow the offset in `FIRE_LOOKS`, and the bowl's tile (17,8) is ground for her body. From the south she stands on it while the game has her on the tile beside it.
- **Why no test saw it:** `kit-stops.test.ts` measured from the tile's edge as well. It reads the drawn place now, and walks to the bowl from all four sides and feeds it from each stop.
- **Retry when** a second fire gets a drawing of its own: it needs nothing here but its row in `FIRE_LOOKS`.
