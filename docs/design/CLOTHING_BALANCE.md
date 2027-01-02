# Clothing balance in Loomvale (2026-11-21)

Measurements and proposals from #769.

| Measure | Loomvale |
|---|---|
| First worn piece | 3.6 minutes of active play (4.4 pass, 0.8 of them waiting on a node). With the planned day of curing, 24 minutes have passed |
| First outfit | the tier-1 kit takes 7.4 minutes of active play (8.7 pass). The first bonus set takes 13 to 16 minutes of play, and 64 minutes pass (median) when its recipes are dug up |
| Ways to get a piece | making only. Buying and finding are missing |
| Pieces per body place by the end of tier 2 | 1.8: thin. The hands have none |
| Clothing against the other families | the same levels and the same minutes to each tier. A tier-1 leather piece has one step more, 2.4 to 2.8 times the work of another tier-1 Handcraft good, and 3 to 4 times its value. One step less (P3) brings the work inside twice its tier; most of the value gap is the hide, that is the hunt |

## 1. How it was measured

- **Timing.** Passed time covers the morning after the opening onward, including waits on nodes and the night. Active time leaves out those waits.
- **Loomvale's row.** The route was played on the kernel itself by `pnpm exec tsx tools/src/balance/clothing-route-cli.ts [--seeds 1,2,3] [--found]` (tools/src/balance/clothing-route.ts). It is a measuring tool. It reads the tier-1 hide chain from the content, adds only the tier-2 rows that are still a proposal to a copy of the world (their values from the calculator), lays the carcass as the hunt fields state (the route plays the take as the animal's `take_s` at its spot; the thrown stone of #827 takes small game in the game, and the route does not play it yet), and plays every other step through `step`: walking tile by tile, gathering, building, crafting with its chance and misses, dressing and wearing. It writes nothing. Values come from the calculator (kernel/src/values.ts, through `pnpm check`).
- **The run.** The route starts the morning after the opening: the forager's opening takes 7.0 minutes, then the night is waited out (8.3 minutes), because a camp wolf kills at night. Then it goes on to:
  - the first piece: the hare-leather shoes
  - the tier-1 kit: hood, jerkin, leggings and shoes
  - the first bonus set: "digger leathers", a boiled-leather cap and boots
  
  Without `--found` the tier-2 recipes are known from the start. With it they are dug up at the gate rubble as CLOTHING 6 designs: four scrap rows at chance 5, a trowel bought again when one wears out, the shards and coins sold to pay for it.

## 3. Where Loomvale stands, link by link

Seed 1, from the morning after the opening (`clothing-route-cli.ts --seeds 1,2,3,4,5`; seeds 1 to 5 agree within 0.2 minute):

*Re-measured 22.11 (#769), after the hide chain was built (#788, #797).* The first run of this page played a copy of the chain kept inside the route's own code (scrape 6 s, then tan 4 s). The route now reads the chain from the content: scrape and tan are one 6 s action, and the roe jerkin and leggings take one thread. The route also sets out only in the hours of the day (the bank wolf walks the road by night), so the first set now passes one night. What moved: the kit 9.0 to 8.7 (active 7.7 to 7.4), the known set 21.3 to 24.3 (active 13.4 to 13.1), the dug-up median 64.1 to 64.2. The first piece is unchanged.

*Checked again 23.11 (#769), after early hunting landed (#827, 520e3444).* Nothing moved: the first piece 4.4, the kit 8.7 (7.4 active) and the known set 24.2 to 24.4 on seeds 1 to 5 (24.3 on seed 1), seed 16 found 39.8, and the dug-up median 64.2 (28.9 to 208.6) on seeds 1 to 20, all as before. The reason is that the route still takes an animal the way the hunt fields state it, standing at its spot for its `take_s`; it does not throw the stone or set the snare. A route that throws at the hare (40 s at its spot today) may well be shorter, so the figures stand as the route of the hunt fields, not yet of the thrown stone; the roe (a medium animal, 90 s) is not taken by the stone.

*Re-measured 12.12 on the bag grid (#1256, DECISIONS 2026-12-09 "The bag is a grid"): the route now walks the real trips from a bare back (no bag 4 x 3 cells), so a stone, a bundle of logs or a hide takes the cells its size says, and the satchel (6 x 4) comes before the kit.* The work stone, the workbench and the satchel are made first, and the kit now crosses a night (a 9.2 minute wait). On seed 1 the first piece is unchanged at 4.9 minutes passed (4.1 active); the kit is 22.5 (12.1 active), was 9.4 (8.2); the known set is 28.1 (17.2 active), was 25.8 (14.6); seed 16 found is 47.3, was 29.1. Medians over seeds 1 to 5, known from the start: the kit 22.5 (12.0 active), range to 27.2 (16.7), was 9.4 (8.2); the set 28.0 (17.1 active), range to 41.2 (22.0), was 25.8 (14.6). Dug-up median over seeds 1 to 20: 48.0 (19.9 active), range 40.3 to 145.3, was 44.6 (16.2), range 29.1 to 129.4 (the same map, the old route in a wide bag). All 25 runs finish. No rung of the opening's first ten minutes moves (GAME_RULES, the ladder): the kit's later minute is outside it. The tables below are the pixel valley's and the earlier lines' figures, and stay as they were.

*Re-measured 19.12, the camp's storage and workshop spots moved off the two oak trunks (DECISIONS 2026-12-19):* seed 1 is now 4.9 / 22.3 / 27.8 minutes passed (4.1 / 11.8 / 16.8 active), was 4.9 / 22.5 / 28.1 (4.1 / 12.1 / 17.2), and seed 16 found is 47.5, was 47.3. The medians over seeds above are as measured on 12.12 and not re-run.
*Re-measured 20.12 on the halved bag cells (#1557, DECISIONS 2026-12-19):* seed 1 is 4.9 / 22.2 / 27.7 minutes passed (4.1 / 11.8 / 16.8 active), was 4.9 / 22.3 / 27.8 (4.1 / 11.8 / 16.8) in the line above; the owner accepted the kit's active 11.8 on 20.12 (the test had held 11.7).
*Re-measured 21.12, Maru stands one tile west of his door's step (public #1521, DECISIONS 2026-12-21):* seed 1 is 4.9 / 21.4 / 26.9 minutes passed (4.1 / 11.8 / 16.8 active), was 4.9 / 22.2 / 27.7 (4.1 / 11.8 / 16.8 active), and seed 16 found is 45.7 (23.9 active), was 47.4. The active minutes do not move: the walks to Maru change by a step or two, and the night's wait comes sooner. The medians above are not re-run.

*Re-measured 22.12, the nodes behind painted crowns moved (public #1553, DECISIONS 2026-12-22):* seed 1 is 4.8 / 21.2 / 26.7 minutes passed (4.0 / 11.5 / 16.5 active), was 4.9 / 21.4 / 26.9 (4.1 / 11.8 / 16.8 active), and seed 16 found is 45.4, was 45.7. The walks to the bushes and logs are a little shorter. The medians above are not re-run.

*Re-measured 22.12, the town sign left the head of the second stair (#1722, DECISIONS 2026-12-22):* seed 1 is 4.8 / 22.1 / 27.5 minutes passed (4.0 / 11.5 / 16.5 active, unchanged), was 4.8 / 21.2 / 26.7, and seed 16 found is 47.2, was 45.4. No walk is longer and nothing to pick is gone. The opening ends 6.9 seconds sooner, and the route waits for the morning in whole game hours (50 seconds each), so it sets out at 06:53 instead of 06:02. A start 6.9 seconds later gives the earlier numbers again. The medians above are not re-run.

*Re-measured 02.01, Maru stands inside the town wall on 13,8 (DECISIONS 2027-01-02):* seed 1 is 4.8 / 22.1 / 27.5 minutes passed (4.0 / 11.5 / 16.5 active, unchanged), was 4.8 / 21.2 / 26.7, and seed 16 found is 47.2 (23.3 active, unchanged), was 45.6. The opening ends 3.2 seconds sooner (448.7 s, was 451.9), and the wait for the morning is counted in whole game hours, so it is 500 seconds and not 450. The medians above are not re-run.


*Re-measured 07.12, five roe and hare spots moved off shared columns:* seed 1's kit is 9.4 minutes passed (8.2 active), was 9.3 (8.1); the first piece, the set and seed 16 found are as on 05.12. *Re-measured 05.12 on V1, the hand-drawn valley (39 x 28 tiles, the opening's legs shortened: north-meadow 17 to 7 steps):* seed 1 gives the first piece 4.9 minutes passed (4.1 active), the kit 9.3 (8.1 active), the known set 25.8 (14.6 active), and seed 16 found 29.1. The 29.11 and 28.11 lines below are the first painted valley's. *Re-measured 29.11 at the owner's pace pick c (364 ms a tile empty-handed, 406 walking, 492 heavy; hub card figure-pace-trial):* the walks are slower, the waits are not, so on seed 1 the first piece is 4.9 minutes passed (4.1 active), the kit 9.5 (8.3 active), the known set 25.9 (14.8 active), and seed 16 found 29.3. The figures below and the 28.11 line after this one are the jog's of 170 ms. *Re-measured 28.11 on the painted valley (public #919).* The valley's map changed (41 x 30 tiles, every spot and node re-laid), so the walks changed: the first piece 4.5 (3.6 active), the kit 8.7 (7.5 active), the known set 24.4 (13.1 active) on seed 1, and seed 16 found 28.5 (13.6 active). *Again 28.11 (public #963), with taken animals returning in minutes of play (HUNTING 8):* the known set stays 24.4 passed and 13.2 active (was 13.1), seed 16 found 28.6 (was 28.5); the first piece (4.5) and the kit (8.7) are as before. The tables below still give the pixel valley's figures. The route also learned that two kinds may share a tile (the painted map lays a hare and a roe on 4,9 and 4,16): a spot is taken by kind and tile, so a hare taken there no longer uses up the roe beside it. On the pixel valley no two spots share a tile, so its figures do not move.

*Re-measured 26.11 (#871), when the dig rule landed (DECISIONS 2026-10-10: a dig draws only among recipes neither known nor carried).* A scrap of a recipe already known is now skipped and its chance goes to the other rows, so the dug-up set comes sooner: seed 16 found 28.5 (was 39.8), and the dug-up median 42.3 (28.5 to 129.2) on seeds 1 to 20 (was 64.2, 28.9 to 208.6).

| Milestone | Minutes passed (active) | Where the time went |
|---|---|---|
| First piece worn (hare-leather shoes) | 4.4 (3.6 active) | hunt 2.6, walk 0.3, gather 0.3, craft 0.4, waiting on a node 0.8; Handcraft level 2 |
| Tier-1 kit worn (4 pieces) | 8.7 (7.4 active) | hunt 5.2, walk 0.6, gather 0.6, craft 1.0, node 1.2 |
| First set worn, recipes known from the start | 24.3 (13.1 active) | hunt 8.8, walk 1.2, gather 1.0, craft 2.0, node 2.1, night 9.2: 13.1 active |
| First set worn, recipes dug up (`--found`, seeds 1 to 20) | median 42.3 (28.5 to 129.2) | active median 14.4 (13.6 to 20.4); waiting on the rubble median 11.3; night median 18.3; digs median 16 (7 to 95) |

| Link | Loomvale |
|---|---|
| Prep steps to the first piece | 4 on the main line: hunt, take, scrape and tan (one action since step C, #797), sew. Two side steps: knap flakes, twist sinew thread |
| Stations | the work stone (tier 1); the workbench (tier 2) |
| First piece | 3.6 active (4.4 passed, 0.8 of it waiting on a node) |
| First outfit | tier-1 kit 7.4 active (8.7 passed, 1.2 of it waiting on a node); bonus set 13.1 (known) or 14.4 active (found, median) |
| First bonus set, minutes passed | 24.3 (known); 42.3 median (found) |
| Waits | the hide's day of curing, 20 real minutes (DECISIONS 2026-11-19; not built, so not in the run) |
| Travel | 0.3 to 1.2 minutes of walking |
| Shop price against make cost | a shop price is at least 10 times the value (R8; the satchel is sold at exactly 10). But no garment is sold |

**Work and levels.** Each Loomvale step is a few seconds: scrape and tan together are one 6 s action (two, 6 s and 4 s, before step C), a sewing 5 to 7 s (CLOTHING appendix). Loomvale's tier-1 recipes sit at levels 1 to 2 by the band rule (`tier_min_level` [1, 3, 6], content/core/params.json). Handcraft reaches level 3 after 0.7 minutes of crafting and level 6 after 12 (content/core/professions/handcraft.json, `xp_levels`). The whole valley runs on this short clock. A cooked dish is worth 4 to 8 seconds of play, a tier-3 stone trowel 31.

**What the run leaves out.**
- The take verb: the run stands by the spot for the hunt's `take_s`. When combat opens, the hunt may include a fight and grow longer.
- The day of curing.
- The quest that opens the gate.

All three lengthen the route, so the measure is a lower bound.

## 4. Make, buy, find

### 4.5 Loomvale, as designed and as built

| Route | As built (develop 16445813) | As designed (CLOTHING) |
|---|---|---|
| Make | reed hat and sandals (tier 2, known from the start), the lucky charm, the satchel, the traveller's cap (a look) | the hide chain: 4 tier-1 pieces (known, behind the combat gate), 3 tier-2 and 2 tier-3 (dug up), the woven reed coat (tier 3, dug up) |
| Buy | the satchel (a bag) at 10 times its value; no garment | none |
| Find or given | each race's start outfit (work clothes, light cloak, sandals, work boots, herb pouch, remnant amulet); no garment is found, only recipe scraps | none |

Two rules stand behind this:
- The trader pays 7.5 times the value for a made good and 5 times for a raw one, and refuses hunt goods raw (kernel/src/step.ts, the sell rule).
- A shop price is at least 10 times the value (R8, tools/src/check.ts).

A garment sold at the floor would cost 10 times its value and bring 7.5 times its value when sold back.

### 4.6 Proposals for the routes (before -> after)

| # | Before | After | Needs |
|---|---|---|---|
| R1 | No garment is sold | Pell sells one plain tier-1 piece per body place (head, top, legs, feet), at the shop floor, 10 times its value. | a price written into the shop file by hand: **owner question 1** |
| R2 | No garment is found | When the fight opens, the hunter's first task pays one plain tier-1 leather piece, the same item a crafter makes. | a quest pitch through the quest-designer skill when the gate opens; the owner picks among the pitches as usual. It moves no locked value |
| R3 | The tier-2 recipes are designed as dug up at the gate rubble, re-splitting its shares | The same, kept: it is the found route that brings the first set to a median of 42.3 minutes in the route measurement (section 3) | moves the shard, the coin and the stew scrap by up to 5%: **owner question 2** |
| R4 | (not written) | A found or bought piece is the same item as the made one, never better. That keeps making alive by choice and by growing. | nothing: a rule for the content pull requests (CLOTHING 6) |

## 5. Variety of making

### 5.1 Body place by family by tier: Loomvale after the wave

Made pieces with a worn effect, from CLOTHING's appendix and the built content. The traveller's cap is a look, counted apart.

| Place | Tier 1 | Tier 2 | Tier 3 | By the end of tier 2 |
|---|---|---|---|---|
| Head | hare-fur hood (fur) | reed hat (reed), boiled-leather cap (leather) | - | 3 |
| Top | roe-leather jerkin (leather) | fur-lined cloak (fur) | hardened jerkin (leather), woven reed coat (reed) | 2 |
| Legs | roe-leather leggings (leather) | - | hardened breeches (leather) | 1 |
| Feet | hare-leather shoes (leather) | reed sandals (reed), boiled-leather boots (leather) | - | 3 |
| Hands | - | - | - | **0** |
| **Total** | 4 | 5 | 3 | **9 over 5 places: 1.8 a place** |

By family to the end of tier 2:

| Family | Pieces | Places |
|---|---|---|
| Leather | 5 | 4: head, top, legs, feet |
| Fur | 2 | head, top |
| Reed | 2 | head, feet; no tier-1 piece at all |

### 5.3 What multiplies a piece without a new recipe

| Multiplier | Loomvale |
|---|---|
| Colour, dye | a hide's colour is final (owner, 12.11); dyed cord is built as a material; earth-dyed cord waits (CLOTHING 10) |
| Quality | waits for `quality_pct` (CLOTHING 9) |
| Sets | **built**: each set owns its bonus (reed-walker; DECISIONS 2026-11-20) |
| Traits, perks | waits for G34 (CLOTHING 7.6) |
| Coat | the hide's coat per animal (CLOTHING 10), waits for M4 |
| **Count** | **1 built**; 5 when the waits land |

### 5.4 Gaps, and the pieces that would close them (proposal only, ranked)

The gaps: the hands are empty, the legs have one piece to the end of tier 2, reed has no tier-1 piece, and fur covers two places.

| Rank | Piece | Family | Tier | Place | What it needs |
|---|---|---|---|---|---|
| 1 | hare-leather gloves | leather | 1 | hands | hare leather 1, sinew thread 1; known from the start, behind the combat gate. The hands place is built (#753) |
| 2 | woven reed cape | reed | 1 | top | reed cord 3; known from the start. It needs no hunt, so it can land while the fight is off. It would be the reed family's first rung below the tier-2 pair |
| 3 | boiled-leather leggings | leather | 2 | legs | boiled leather 1, sinew thread 1; dug up; a third piece of "digger leathers". The set row (a set never gives more than its pieces) must be checked again: a third piece at 5 may need the set's bonus to drop |
| 4 | hare-fur mittens | fur | 2 | hands | hare fur 1, sinew thread 1; dug up; the cold answer when traits land (G34) |
| 5 | reed leggings | reed | 2 | legs | reed cord 2, woven mat 1; known from the start like the built pair; a third reed-walker piece, with the same set-row check |

With ranks 1 to 3 the count would be 12 over 5 places, or 2.4 a place. With all five it would be 14, or 2.8 a place.

## 7. Parity: clothing against the built families

The owner, 21.11: "לגבי הפער של עיצוב הביגוד זה עץ נחמד אבל הוא לא יכול להיות קשה מידי לפיתוח לעומת שאר המשפחות". Measured by the calculator and the profession files.

| Family (profession) | Level for tier 2 / tier 3 | Minutes of that profession's work to tier 2 / tier 3 | Steps to its first tier-1 good | Value of a tier-1 good | Its tier-1 worn piece | Tree nodes in reach |
|---|---|---|---|---|---|---|
| Clothing, leather (Handcraft) | 3 / 6 | 0.7 / 12.0 | 4 recipe steps (flakes, scrape, tan, sew), the take, the thread | 32,390 to 44,500 per piece | 4 pieces (designed) | 7 of Handcraft's school + 4 proposed family nodes (held) |
| Clothing, reed (Handcraft) | 3 / 6 | 0.7 / 12.0 | 2 to 3 (cord, then the piece) | the tier-2 pair 15,200 and 20,932 | none at tier 1 | 7 of Handcraft's school |
| Stone tools and baskets (Handcraft) | 3 / 6 | 0.7 / 12.0 | 1 to 2 | 3,400 to 11,600 | the traveller's cap 10,500 (a look) | 7 of Handcraft's school |
| Food (Cooking) | 3 / 6 | 0.7 / 12.0 | 1 to 2 | 600 to 8,040 | - | 7 |
| Digging | 3 / 6 | 1.5 / 15.0 | - | - | - | 9 |
| Foraging | 3 / 6 | 1.0 / 13.3 | - | - | - | 7 |
| Fishing, woodcutting | 3 / 6 | 1.3 / 13.7 | - | - | - | 7 each |

**Reading it.**
- **Levels and minutes are equal.** Clothing is Handcraft, so its tiers open at the same levels and after the same minutes as stone and baskets, and as Cooking.
- **The craft side is heavy for its tier.** The Handcraft actions in a pair of leather shoes take 19.5 s: knapping the flakes 3, a scrape of 6, a tan of 4, half a thread of 1.5, a sewing of 5. The jerkin and the leggings take 22 s. Handcraft's other tier-1 goods take 2 to 10.5 s, with a median of 8 s: the hammerstone, the fishing rod, the knapped pick, the bandage and the traveller's cap. A cooked dish takes 3 to 6 s. So a tier-1 leather piece is 2.4 to 2.8 times a tier-1 Handcraft good in work, and as heavy as the built tier-2 reed pieces (14 to 19 s). (Sums of `active_ms` down each recipe's inputs, per unit made.)
- **The gap is in the hide.** The hide is 36 to 44% of a tier-1 leather piece's value. A hare-hide is worth 11,760 and a roe-hide 19,440, because the hunt's take takes 40 or 90 seconds (content/core/map.json, `creatures`). So a tier-1 leather piece is worth 3 to 4 times the built tier-1 worn piece and about as much as a tier-3 stone trowel. That number belongs to the hunt, and it is measured again when the gate opens (HUNTING).
- **Steps.** Leather has 4 to 5 steps, against 1 to 3 for every other family.
- **The cure for both: one step less (P3).** If scrape and tan become one 6 s action of the workshop, the shoes take 15.5 s (1.9 times the tier-1 median) and leather has 3 recipe steps (flakes, scrape-and-tan, sew). That brings it inside twice its tier's median. A hare leather would then be worth 21,560 instead of 24,760, and the shoes 29,190 instead of 32,390. The rest of the gap is the hide.
- **Nodes.** With its four family nodes, Handcraft would hold 11 nodes against 7 for Cooking and 9 for Digging. The family set of SKILL_FAMILIES gives every family the same count, so no family needs more points than another to reach its top.

## 8. Proposals for CLOTHING.md (before -> after)

None moves a locked value or writes a price. They are applied to CLOTHING.md in this pull request.

| # | Section | Before | After |
|---|---|---|---|
| P1 | 6, "Known or found" | Tier 1 known from the start, tiers 2 and 3 dug up, by DECISIONS 2026-10-10 | The same split, now measured: the median for the first found set is 42.3 minutes. It is kept under the owner's teach rule of 2026-11-12 (every route open, difficulty matched to the grade). The found hide recipes cannot carry the combat gate: the check row of #776 keeps gated recipes known from the start, so their scraps could be dug while the fight is off. So the tier-2 and tier-3 hide recipes and their scrap rows land when the gate opens, not with the tier-1 chain |
| P2 | 6.1 | Four family nodes proposed | Held until the owner picks a family set (SKILL_FAMILIES). The two majors also wait for `quality_pct` |
| P3 (built in step C, #797) | 4.2 and the appendix | Scrape (6 s), then tan (4 s): two actions | One action of the workshop, "scrape and tan": hide, flakes and herb in, the leather or the fur out, 6 s. It applies if the owner's family set keeps a parity check on work per tier (SKILL_FAMILIES); until then it stays a proposal, and the tier-1 chain of pull request E is built either way from one table |
| P4 | 5 and the appendix's Waits | No piece for the hands; reed starts at tier 2 | The ranked gap list of section 5.4, as proposals. The hare-leather gloves join the tier-1 chain behind the gate; the woven reed cape can land now |
| P5 | 6 (a new line) | (not written) | A found or bought piece is the same item as the made one, never better (R4) |
| P6 | 18 | Five questions | Two more, this page's questions 1 and 2 |
| P7 | 17 | Row 2: "the three families from tier 2 are found" | Dropped by the owner's teach rule of 2026-11-12. The other five rows are built (#776) |

## 9. Owner questions

1. **Pell's shelf.** *A new player reaches Pell with a few coins and their race's clothes, and on the shelf lies a pair of plain hare-leather shoes.* Should Pell sell one plain tier-1 piece for each body place, at 10 times its value? That is the same rule as the satchel, but the price is written into the shop file by hand. **Answered 21.11: yes** (the owner on the card `clothing-routes-1121`: "קניה ומציאה- כן"). The price is the R8 floor times the item's worth, never written by hand (the manager, 21.11).
2. **The torn page in the rubble.** *A player digging the gate rubble for coins and shards turns up, once in about twenty digs, a torn page: how to boil leather.* Should the four tier-2 hide scraps join the gate rubble? The shard, the coin and the stew scrap would each lose up to 5% of their worth: inside the drift rule (R11, 10%), but locked values move. **Answered 21.11: yes** (the same card and words). A found recipe cannot carry the combat gate (CLOTHING 6), so how the pages stay closed while the fight is off goes to the manager before they are built.

## 10. What is not built here

- The route tool is a measure. It adds the hide chain only to a copy of the world.
- The hide chain lands in pull request E, behind the combat gate:
  - the tier-1 pieces only
  - the found tiers with the gate's opening (P1)
  - the gloves with them if the owner agrees (P4)
- The family nodes: the owner picked set A on 21.11 (docs/design/SKILL_FAMILIES.md), so Handcraft gets a `wear` group of 4 (CLOTHING 6.1), built after #776 (P2).
- R1 and R3 were answered yes by the owner on 21.11 (section 9) and are built in pull requests of their own. R2 waits for the quest-designer when the fight opens.

## 11. Sources

Ours: CLOTHING (sections 3 to 8, 17, 18 and the appendix); DECISIONS 2026-10-10 "First-tier recipes are known from the start; higher tiers are dug up", 2026-11-12 "Clothing: a tenth place for gloves, a hide's colour is final, a set gives its own bonus, cloth is queued" and "Materials: a hide dries for a game day, clothes never wear...", 2026-11-19 "Gear hands, a one-day hide cure...", 2026-11-20 "Every clothing set owns its bonus"; GAME_RULES R8, R11, G41; content/core/params.json (`tier_min_level`, `drift_budget_permille`); content/core/professions/*.json (`xp_levels`); content/core/shops/trader-shop.json; content/core/treasures/ruins-gate.json; kernel/src/values.ts; tools/src/balance/clothing-route.ts.
