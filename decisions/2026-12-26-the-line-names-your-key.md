## 2026-12-26 ✅ The line beside a thing names the key of the device in hand, and Esc with no window open opens the menu

- What was wrong: the line said "A" on every device, and on a keyboard A walks the player away from the thing. Esc with no window open was B: it threw a stone, or said there was none.
- Now: every line that says which key acts asks `Controls.actKey`: Space on a keyboard, A on a touch screen, by the last input, and by the kind of screen before any. A mouse and a name typed on a phone change nothing.
- Esc closes a window as before. With none open it does one thing a press: it takes back a throw under way, else closes the pocket map, else opens the menu. X and Backspace keep the throw (the manager's ruling).
- Evidence: the new tests in `game/test/key-in-hand.test.ts` and `kept-press.test.ts`, six of them red on develop.
- Retry when: the game hears a gamepad, or the player can change the keys.
- Model: Claude Opus 5.6 (#2136).
