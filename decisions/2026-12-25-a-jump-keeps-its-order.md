## 2026-12-25 ✅ A jump changes the order beside a thing only where it crosses the thing's row

At the places where whoever stands in front of a thing is drawn before it, a jump went behind the thing and came back on landing: in the air the soles counted for nothing.
**Rule:** the ground point under the player keeps the order in the air as on the ground. A flight on one side of a thing never changes it; one across the row changes it once, there.
**In the air besides** (`IN_AIR`): a thing counts from 16 px further to the side, because a flight passes a post's lamp or board where no body stands, and soles on the row are past it. Without the two, 14 of 85,276 jumps still went behind and back; with them none, and 145 before (GitHub runs 51714321492 and 51714834998). `game/test/drawn-over-her.test.ts` holds it.
**Not used:** remembering the order of the take-off: a jump southward over a thing would change only at its landing.
**Retry when:** a flight no longer goes in a straight line. Opus 5.6.
