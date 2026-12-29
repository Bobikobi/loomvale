## 2026-12-28 ✅ Note growth in large code files

Pull requests get a notice when a code file already at 2,000 lines grows by 20 or more, or a new code file reaches 1,000 lines.
Since 28 November, `game/src/scenes/world.ts` grew from 5,270 to 9,132 lines and `game/src/painted.ts` from 4,192 to 7,726. Of 70 open pull requests, 36 touch one of the two, and those collide with others twice as often as the rest. Taking pieces out of the two files is the way out; the note keeps them from growing meanwhile.
The trial runs through 11.1.2027. Retry when the notices show which additions could move into their own files and which would have been unreasonable to stop.
