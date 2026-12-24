## 2026-12-24 ✅ A front walk of many close drawings may show 60 drawings a second; every other sheet stays at 30

- **Rule:** a front walk may show up to 60 drawings a second when no drawing blinks (at most 10 % of the figure) and no hand or foot jumps (at most 5 px), and it enters the game only with the speed session's yes. Every other sheet stays at 30 (the owner's decision, private record chat:2026-12-24:adc7c5de70).
- **Result:** a walk that drops 1 px for one drawing reads 22.8 % and is refused; mended, 4.8 % and 3.0 px, it passes. A round joined from two drawings reads 8.1 px and is refused.
- **Why:** a drawing seen for one frame flickers only when it differs from both its neighbours (proven on the numbers, not yet by eye).
- **In the game:** the sheet names a `hold_ms`; none does yet. `pnpm clip:gate` and `pnpm check` read both numbers.
- **Retry when** a bad and a good side sheet can be measured (a good side jog blinks 20.7 %).
- Model: Claude Opus 5.6 · #2041 · Tree: none.
