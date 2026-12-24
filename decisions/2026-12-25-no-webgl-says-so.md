## 2026-12-25 ✅ A browser with no WebGL is told so and offered no game, and a valley that stops says so

**Rule.** The game is drawn by WebGL alone: with none, the title's frame says what is off and how to turn it on, and neither New game nor Continue is offered (Phaser's Canvas renderer is never used). A frame that throws stops the engine and asks for a reload (one throw ended Phaser's loop with nothing said); the save is written as on any leaving of the page.

**Retry when:** a second renderer for the painted land is wanted. Model: claude-sonnet-5-6. Track: fix desk, private #40.
