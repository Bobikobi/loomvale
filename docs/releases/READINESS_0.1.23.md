# Is `develop` fit to become 0.1.23?

A reading of `v0.1.22` (5548c612) against `develop` at `54844758`, 22.12.2026: 61 merges, 79 changes (three batches opened up; the list, one line each, is in the body of this page's pull request). What lands later is not read. No graphics card here: nothing below speaks of how a thing looks.

**Answer: yes, after one privacy sentence.** A returning demo player loses nothing. The openings that would be lost bite only when accounts open.

## Must be mended before the release

1. **The privacy page does not cover the new music choice, and makes a promise the code does not keep.** `web/src/pages/privacy/index.astro:24`. The release ships `openfold.music.1` (LC-9, still PENDING in `docs/legal/DATA_INVENTORY.md:63`; retention: until cleared), and the page says "your sound choice". It also says all of it "stays until you press "start over"", but `Session.erase()` (`game/src/session.ts:362`) removes only the save and the review flag; that half is older than this range.
   *Proposed:* "The demo keeps your save, your settings, your sound and music choices and a few small flags in your browser's own storage (`localStorage`). ... Pressing "start over" removes your save; your settings, sound and music choices and flags stay until you clear this site's data in your browser." Then LC-9 to LIVE.

## Should be known

2. **Some 0.1.22 openings cannot be handed to an account.** The save is whole and only the log is refused, so it costs a player their opening at a sign-up, which is not open to players (`deploy/RUNBOOK.md:33`). The phone keeps its log, so a mend after the release still saves them; it should land before accounts open. Real logs, `server/test/openings-0.1.22.test.ts`, "measured loss":
   - **A step on 12,2**, open ground beside Maru until #1638 stood him there: "You cannot stand there." *Mend:* a `moved_npcs` list beside `moved_nodes` in `content/core/map.json`, read under `replay` by `walkableFor` in `kernel/src/step.ts`. With his slot put back, the same logs are kept.
   - **A fire lit on a tile that has a slot now** (up to 15 tiles outside the town, tested on 5,12; #1662): "A fire has no place here.", `kernel/src/step.ts:1088`. *Mend:* under `replay`, skip the slots the release added.
   - **A stay on their own flame, then a reload on 0.1.23**: "the replay does not land on the phone's state", as the copy now names today's kernel (`server/src/handover.ts`, `phoneCopyAgrees`). *Mend:* the phone keeps the kernel its log began under and sends it. Without the reload it is kept, with less health. DECISIONS 2026-12-20 allows a loss when a rule changes.
3. **Old client, new server (read, not run as a pair).** A step onto 12,2 is refused and the client takes the server's tile back (`game/src/remote.ts:406`). A flame's hurt has no line of its own in the old client, which shows its general one. **New client, old server:** Maru's desk answers "There is nothing to search here." and flames do not hurt. A server older than a state answers 503 (`server/src/api.ts:439`): deploy the server first. The live demo has no server.
4. **The prompt reads "Look at the Elder Maru's house"** (seen in the built game at 14,3; #1575). `game/src/scenes/world.ts:6869`: drop "the" for a building's name.
5. **Weight.** Built client 55.7 to 58.5 MB. First visit to about 20 s of play, sent bytes, one run each: 31.8 to 33.3 MB; pictures 30.71 to 30.84 MB; before "New game", 29.9 to 30.0 MB. Five largest growths: `music/routine.ogg` +1.30 MB (streams once play starts, on phones too), `kit/atlas-4.png` +0.33 (atlas-3 falls 0.17), `music/night.ogg` +0.32, `music/combat.ogg` +0.29, `music/hunting.ogg` +0.27. The last three load only when their state comes.
6. **Two texts are behind the code.** `docs/design/GAME_RULES.md`, "Sound and music", still says two synthesized songs (#1682 ships sampled ones). DV-10 is PENDING in the inventory though its code is on `develop`, off: by the file's own key it is BUILT. Its page sentence and retention (90 and 180 days) are in.

## Fine

- **A returning save.** Seven games played by the real 0.1.22 come through with bag, gold, quests, recipes, health and nodes unchanged, nothing paid twice, nobody stuck; one who stood on 12,2 wakes on 12,1; Maru's old key opens his desk (same test file, and `game/test/save-0.1.22.test.ts` through `Session.restore`). A 0.1.22 save also continued in the built game in Chromium with no page error. No item, quest, recipe, node or NPC id is gone; 20 nodes moved, all in `moved_nodes`; the removed ring is in `retired_fires`.
- **Accounts on staging.** The crossing row restarts the proof, so none of the losses in 2 reach it (same test file).
- **What a player's browser sends (CT-4).** Once per session, after about half a minute of play, it sends the site twelve counts of frame times, a class of graphics chip and a class of window size, with no name or id. The privacy page says so (line 28). #1687 changed only what the developer area shows.
- **The four sweeps.** No store, host or script outside the inventory; `tools/test/privacy-inventory.test.ts` green. The privacy keeper over the range: fail, on finding 1 alone.
- **Rules.** `pnpm check`: 0 errors. `pnpm quests` prints the same as at the tag. The opening is as long: the same walk through Maru's two tasks takes 99.8 s of game time against 97.7, legs move by one step (17 to 18, 55 to 54), pays are unchanged (`content/world.lock.json`); `opening`, `starts`, `lock` and `clothing-route` tests green. A flame takes a full bar in 15 s (G32); nothing else hunts or hurts more.

## Changelog, as a proposal

```markdown
## v0.1.23 - <date>

What players notice
- The valley has a score. Five pieces on sampled instruments follow the day, the night, a hunt, a fight and a near death; Settings, under Sound, brings the synth back (#1682).
- Elder Maru's house opens. The coin he asks for comes back with his key, and the key opens a room with a desk to search each day and a map to read (#1640, #1647, #1654). He stands one tile further west (#1638) and has something to say about the bell (#1613).
- Buildings say their own names when you come near, and a press opens a card. The town keeps one sign (#1575).
- A flame hurts while you stand in it, slowly; step off and it stops (#1615). The unlit ring of stones in town is gone (#1606).
- Lamps, windows and fires light the ground from their own hour, at dusk too (#1609), and a person's light at night follows the ground's (#1618).
- Twenty-four items have a picture of their own (#1565, #1649).
- She slows and nearly turns on the spot in a sharp turn (#1580). Wide bushes sway in clumps (#1543). The yard by the hut has a new fence that stops her (#1574).
- Things you gather no longer hide behind tree crowns (#1662), fish keep to the drawn water (#1663), and what stands up covers a body behind it (#1683).
- The first level window fits a small laptop (#1686), the prompts wear the game's own frame (#1684), Controls lists the jump (#1677), and a camp spot shows one build marker (#1685).
- Less work each frame (#1588, #1596, #1598), and three unused poses are no longer downloaded (#1688).

What creators notice
- A home may carry a door, a note, a desk and a bed, the bed not used yet (#1640, #1647, #1653, #1680). A node may wear several drawings (#1681); a hanging board may swing (#1589).
- `pnpm check` refuses a node behind a painted crown (#1662). Comment "I take this" on a task issue to hold it for seven days (#1617, #1627, #1629).

What changed underneath
- Kernels 0.54.0 and 0.55.0: flame contact, and a desk searched from a home's door. A guest's opening is kept across a release where its steps still play (#1584, #1606, #1662).
- The developer area shows how late players' frames come (#1687). Tests can run on GitHub's machine (#1670), and a draft skips the browser tests (#1696).
```
