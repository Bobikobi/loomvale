## 2026-12-26 ✅ Inside a room the fire's recording loses its rumble; the crackles stay

In a house the fire's recording is cut under 180 Hz, twice over (`ROOM_RUMBLE`, `game/src/audio/fire.ts`). Between two crackles 95% of the recording lies under 200 Hz, and in a room where nothing else sounds the owner took it for noise. In the open the fire stays as it is: approved.

- **Evidence:** the shop beside its stove measured "still noise for 4.6 s" by the ear of `game/test/audio/ear.ts`; with one filter it still did, with two it passes, and so do the other spots in the house and the shop. The quiet moments fall by 12 to 14 dB, and the loudest crackles in both rooms stay within about 1 dB.
- **Open:** the 180 Hz, for the owner's ear.
- **Retry when:** a room gets a fire of its own recording. Model: Claude Opus 5.6. Record: hub:valley-sounds-2-1225.
