## 2026-12-23 ✅ A light's box is made before the shadows, so its first drawing has them

- **What was wrong:** the night's shadows are made only for lights that have a box, and a drawing made the boxes after the shadows. A new light's first drawing had no shadow, and a scene where nothing moved kept it.
- **What:** `update` makes every light's box first; nothing else changes, and from the second drawing on the picture is the same.
- **Evidence:** `pool-new-light-shadow.test.ts` draws one scene twice with nothing changed: two of two cases differed on develop f77753bd0.
- **Retry when:** a light's box costs enough to be made late. Model: Claude Opus 5.6. Link: #1900.
