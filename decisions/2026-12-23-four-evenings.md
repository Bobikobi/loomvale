## 2026-12-23 ✅ Four evenings, chosen by the day's weather and its number; even and odd days choose from pairs that never meet

- **Rule:** the calm sunset is for clear days only; grey and cold for overcast ones, after rain for a rain day, haze for a still one. Two evenings in a row differ. Records: `hub:evening-tones-1223:grey`, `:rain`, `:haze`.
- **Chosen:** even days take rain or haze, odd days cold or calm (`game/src/evening.ts`), because a phone in the shared world is told today's sky alone and cannot look at yesterday's. A run of clear days so alternates haze and calm. Each evening holds its grade from 18:30 to 19:30 and is held once it shows.
- **Not taken:** remembering the last evening (players who joined on different days would differ).
- **Retry when:** the server sends more than today's sky, a weather ends inside a day (today it lasts from noon to noon, so "after rain" is the evening of the rain day itself), or seasons come (their place is `EVENINGS`).
- **Open:** the 3D game has its own light and still has one sunset; the choice is pure and can be read there.
- Model: claude-opus-5-6
