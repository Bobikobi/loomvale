## 2026-12-25 ✅ A press a moment early is kept: act, jump and throw pressed up to 300 ms before her hands are free are played then, once

- **Rule:** while a jump, a lift, a throw or a work still holds her hands, the last press of act, jump or throw waits (`PRESS_KEPT_MS`, `game/src/kept-press.ts`) and is played in the first frame she is free. A direction pressed since wins over an act; a jump or a throw goes the new way. A window, a door, a fall, a waking or sleep drops it, even one that is over before her hands are free.
- **A throw** let go early leaves at the power of its own hold; one still held starts to charge when her hands are free.
- **One door:** keys and the phone's buttons both come through `ui.ts` `handle`, which asks the world first; the mouse's throw asks the same. The game reads no gamepad yet.
- **Numbers, `game/test/kept-press.test.ts`, 36 presses 100, 200 and 300 ms early (three buttons, the end of a jump, a lift, a throw and a work):** before, 36 lost; after, 0 lost and 0 played twice.
- **Retry when:** a gamepad is read (its buttons call `controls.press`), or 300 ms proves long for a hand that has changed its mind. Model: Claude Opus 5.6.
