## 2026-12-24 ✅ The painted rain stands on one scale from light to a downpour, and no drop lands on the front of a step

- **The owner, 24.12:** he wants the rain he had, the stronger one he took that day, and a stronger and denser one above them, rising and falling like the weather; and the drops looked flat on the stairs.
- **The scale** (`game/src/rain-scale.ts`): one line over the air's own rain number, 0 to 1, no switch. LIGHT 0.35 is the rain before that day, FULL 0.65 the one he took, 1 the downpour. Between them the number of drops, a streak's strength and width and the marks go straight. The sound and the fires follow it too.
- **The downpour** asks for at most 1700 of the pool's 1800 drops on a full screen, a streak never over 3 px. Toward it the splashes on stone grow and at night come up to the streaks' strength; damp spots stay quiet.
- **Tried and left:** 2400 drops (in a still nobody could tell it from 1700) and a thicker haze in the mist (the mist already hides the far land).
- **The stairs:** the cause was that the game knew a step as flat stone, so a splash meant for the ground lay on the upright front. The ground list now holds each front's rows of the four painted stairs (`steps`), and a drop that would end on a front, or so near that its mark crosses the edge, comes to rest on the top below; a step takes only the smallest splash. The stone bridge's ends were listed as grass and earth and are stone (`patches`).
- **Not built:** the wooden deck and the platform (no wood landing yet).
- **Retry when:** the air's darker light by day is drawn: read noon at 1 again with both.
- Opus 5.6, feat/rain-scale.
