## 2026-12-22 ✅ Maru's room: a shelf and a barrel from the kit, stairs to a private cellar, the bed there (public #1521, PR 3b)

The manager picked `props/shelf` and `props/pear_barrel` (not the chest: players try to open it). `homeBlocked` in `room-home.ts` is the one list the scene and the test read, and a test walks the room's grid from the door to the desk, the map, the stairs and the bed.
A home with `bed` gets stairs on the left wall; the cellar is the same room scene again (`cellar`), a bed on the back wall, the stairs up where the door is. The client carries its clock to dawn on the `sleep` event (local and remote). `elder.json` gets `bed: true`.
The bed and the stairs are drawn (`tools/kit-gen/maru-cellar.json`). The night passes behind a short dark, and a sleeper whose page closes or whose answer is lost wakes at that dawn, not at the evening the server's state still stands at. **Retry when:** the cellar's walk-through is judged. Model: claude-sonnet-5-5.
