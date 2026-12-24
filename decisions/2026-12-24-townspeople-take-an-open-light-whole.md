## 2026-12-24 ✅ Townspeople take a hand light and an open fire whole, as the ground at their feet does (amends #1618)

- **Rule:** a townsperson's mean share of the night's light goes from `CASTER_LIGHT.mean` (half) toward the whole by how much of the light at their feet is a light the player holds or a fire (`openShare`). Street lamps and windows, the player, animals and plants stay as they were.
- **Why:** the half was set beside a street lamp and held for every light, so beside a lantern a person took 0.5 of the light the ground at their feet took; now 1 (`townspeople-open-light.test.ts`). The pictures are in #1995.
- **Retry when:** a townsperson glows beside a fire. Model: Claude Opus 5.6.
