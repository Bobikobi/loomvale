## 2026-12-28 ✅ A film rig removes its pictures once the film holds every one

A rig that films writes one picture a frame. `filmOf` in `tools/src/film-pictures.ts` puts them together, counts the film's pictures with ffprobe and only then removes them; a film that came out short, or a machine with no ffmpeg, leaves them and says why.

- **Why:** the pictures weigh about twenty times the film. Left behind they were 60 GB of a 936 GB machine, 21.6 GB of it from two days (measured 28.12.2026; the ratio is 18 over 79 films).
- **Who uses it:** `pnpm stills`, `pnpm remote stills` (its films come home as pictures and are put together there) and the three walk rigs in `game/e2e`, where `KEEP_FRAMES=1` leaves the pictures.
- **Test:** `tools/test/film-pictures.test.ts`: a short film, a failed one, a missing picture and a file that is no picture all stay.
- **Retry when:** a rig needs its pictures afterwards by default: pass `keep`.
- **Model:** Claude Opus 5.6.
