## 2026-12-25 ✅ A tree reads the crowns in front of it at rest, so a crown's lean leaves no bright line along their cut

- **Fault:** by a torch in the wood a thin yellow line, 1 art px wide, came and went along the cut between two crowns. The light is laid for trees at rest, and the crown in front was read as it leaned: the column it had left was in neither tree's light, so the ground's bright light showed there.
- **Now:** a steady piece reads a leaning tree's own frame at rest (`restFrameOf`; not a plant of the ground cover, which takes no light of its own), as it already read a blade of grass without its lean. In the test on the real cut between two trees, 42 texels were bare at a lean of 1 and are 0 now, at a lean of -1, 0 and 1.
- **Not this:** the 2 px rim on every cut was mended by #2051.
- **Retry when:** the light follows a tree's lean instead of lying at rest. Model: Claude Opus 5.6. Link: #2110.
