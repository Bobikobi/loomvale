## 2026-12-24 ✅ The painted rain stands on one scale from light to a downpour, and no drop lands on the front of a step

- **The owner, 24.12:** he wants the rain he had, the stronger one he took that day, and a stronger and denser one above them, rising and falling like the weather; and the drops looked flat on the stairs.
- **The scale** (`game/src/rain-scale.ts`): one line over the air's own rain number, 0 to 1, no switch. LIGHT 0.35 is the rain before that day, FULL 0.65 the one he took, 1 the downpour. Between them the number of drops, a streak's strength and width and the marks go straight. The drops ease as before; the sound and the fires follow the same number.
- **The downpour** asks for at most 1700 of the pool's 1800 drops on a full screen (1.77 times FULL at night), a streak never over 3 px. By day FULL already draws a streak at its texture's full strength, so the downpour adds drops only.
- **The stairs:** the cause was that the game knew a step as flat stone, so a splash meant for the ground lay on the upright front. The ground list now holds each front's rows of the four painted stairs (`steps`), and a drop that would end on a front, or so near that its mark crosses the edge, comes to rest on the top below. The stone bridge's ends were listed as grass and earth and are stone (`patches`).
- **Not built:** the wooden deck and the platform (no wood landing yet).
- **Retry when:** the pool's 1800 reads too thin for a downpour; a fuller one (2400) needs its night measurement first.
- Opus 5.6, feat/rain-scale.
