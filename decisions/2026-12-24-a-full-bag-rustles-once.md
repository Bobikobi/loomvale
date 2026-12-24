## 2026-12-24 ✅ A full bag rustles once; a step never sounds of the load

- The rule: a step does not change with what is carried. The bag is heard once when the thing that fills it goes in, and when something is taken and finds no room; never at a step and never in a loop. Sneaking is almost silent. Record: chat:2026-12-24:8f51946c25.
- What was wrong: the moment the bag became full showed only its count ("24 / 24") and had no sound, and a sneaking step was as loud as a walking one.
- The sound has its twin on the screen (G27): the "Full" sign that blinks by the bag button on a refusal now blinks at the filling too. It comes again only after room was made (`filledUp`, ui/load.ts). A refusal with places still free ("No room for the log.") rustles beside its own line, without "Full".
- The voice is made in the page (`bag`, audio/sfx.ts), and takes the place of the plain blip a full bag had. How it sounds and how loud, and the sneaking step's 0.2, stay open until the owner has heard them.
- Retry when: the splash of a step in a puddle, after #1850. Model: Claude Opus 5.6. Link: #2015.
