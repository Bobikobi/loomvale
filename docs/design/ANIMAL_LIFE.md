# Animal life in the valley

Design proposal for public #1027. The birds are the first proof.

Tree: none: this page proposes animal defaults and adds no player growth. The noise tells serve Hunting's planned `quiet_step` effect. They let a player read the result of moving quietly with or without that effect. [Progression map](PROGRESSION.md#42-the-catalogue-proposed-names-the-five-built-schools-keep-theirs).

## Inventory on develop

The 43 live spots in the core map hold five kinds. The sixth kind, wolf, has three night hazard props. The bank wolf has a ten-tile round. The ruins and camp wolves have fixed positions. The group settings on a kind describe a preference. A spot gives the live world one animal. [Core map](../../content/core/map.json).

All six kinds have eight-frame `idle` and `walk` sheets in left, front and back views. Right mirrors left. The kit also holds the old four-frame `roe.png` and the wolf hazard sprite. See [the kit manifest](../../content/kit/core/kit.json) and [the creature sheets](../../content/kit/core/creatures/).

| Kind, map look and presence | Kernel states live today | Clip verbs and views today | Main gaps |
| --- | --- | --- | --- |
| Carrion crow, `core/crow`, `bird`, 9 spots | IDLE, WANDER, GRAZE, ALERT, FLEE, RETURN, hidden SLEEP. FLEE can cross any in-bounds tile and end in a look-back ALERT. | idle, walk, each L/F/B | Perch slots and height, ordinary flight, take-off and landing, flight alarm and return, peck, drink, bathe, preen and caw. |
| Sparrow, `core/sparrow`, `bird`, 10 spots | IDLE, WANDER, GRAZE, ALERT, FLEE, RETURN, hidden SLEEP. FLEE can cross any in-bounds tile. | idle, walk, each L/F/B | Small flock routes, branch and roof perches, hop, seed peck, bath, drink, preen, calls and flight clips. |
| Roe deer, `core/roe`, `deer`, 7 spots | IDLE, WANDER, GRAZE, DRINK, ALERT, FLEE, RETURN, hidden SLEEP. DRINK routes to water, holds for 7 thinks, then routes back. FLEE can end in a look-back ALERT. | idle, walk, each L/F/B, plus old roe sheet | Browse and chew, true drink and alert poses, a bound and look-back clip, groom, bed down and individual timing at the bank. |
| Hare, `core/hare`, `rabbit`, 10 spots | IDLE, WANDER, GRAZE, ALERT, FLEE, RETURN, hidden SLEEP. It can go under at its anchor in flight. | idle, walk, each L/F/B | A shallow form in grass, freeze and ear turns, nibble, drink, wash, sit, dash and a stop under cover. |
| Trout, `core/trout`, `fish`, 7 spots | IDLE, WANDER, GRAZE, ALERT, FLEE, RETURN, hidden SLEEP. Movement stays in water. | idle, walk, each L/F/B | Hold in current, swim and dart at distinct depths, feed and rise, visible low rest and water-borne alarm. |
| Wolf, `core/wolf`, `canid`, 0 wild spots, 3 hazards | No live wild brain instance. The hazard path runs a night window, round or fixed tile, watch, chase and disengage. The wild brain has DEFEND, STALK and CHASE branches behind its fight input. | idle, walk, each L/F/B, plus hazard still | Quiet poses on the hazard route, sniff, drink, groom, rest and howl. Per-kind noise response outside the chase. |

WANDER is the wild brain's moving state. The classic draw layer plays walk while an animal moves. It plays that sheet faster in flight. GRAZE and DRINK dip the idle pose, and ALERT faces its source on an idle frame. Think phases, keyed quiet choices, idle frame phases, small standing turns and idle pace variation already exist. The source map still gives both birds `drinks: false`. [Wild states](../../kernel/src/wild/types.ts), [wild brain](../../kernel/src/wild/brain.ts), [valley step](../../kernel/src/wild/valley.ts), [draw layer](../../game/src/scenes/wildlife.ts).

`birds_lift` plays near an unseen find in daylight. `fish_rise` plays by water during 18:00-21:00. The classic cue layer has three painted bird shapes with fixed stagger and wings sound, and a ring with a plop. Neither cue names a species or adds a spot. The cards use different calls and flight staging so the find cue keeps its own meaning. [Bird reaction](../../content/core/reactions/birds-over-a-find.json), [fish reaction](../../content/core/reactions/fish-at-dusk.json), [reaction rules](../../kernel/src/reactions.ts), [cue layer](../../game/src/cues.ts).

The six deferred small kinds and the rim monsters are outside the current inventory. [Valley fauna proposal](VALLEY_FAUNA.md).

## Rules shared by the cards

- Read hours from the valley clock. Hours say when a behaviour is eligible. The spans include their start and exclude their end. A span can wrap midnight. Timers use whole `wild.tick_ms` ticks, 100 ms today. The current wild brain thinks every eight of those ticks. The card timers below are play values and each range includes both ends.
- Give each animal a stable phase of 0-7 ticks and its own 0-20 tick offset from each hour boundary. Draw both by animal identity. Vary duration, facing and destination. Give each body a clip phase and draw its loop rate from 85-115% of the sheet rate. Use keyed draws by animal, valley day and action counter. Keep the clock and draws when the camera pans. The same nearby state and event sequence should replay the same way in either door. Settle within the current hour band on a long absence with a fresh per-animal beat. Avoid a whole valley waking or entering IDLE together.
- Activity tables give each behaviour a duration and a percent chance. Whenever a quiet animal is free, wait a drawn 8-24 ticks, choose one eligible action, then roll its chance. A failed roll waits for the next decision. Eligibility includes hour, terrain, and room for the action. Draw a duration on each entry. The body may finish its current quiet pose at a window edge. Following a route has a drawn time limit and ends early on arrival. A blocked route returns to a safe pose.
- A disturbance takes precedence over a quiet beat. Alert, escape, recovery and sleep are certain when their gates hold. The timer ranges below cover the whole beat. A danger gate runs on the next personal think. Once the alarm starts, order group mates by distance to the first animal, then by id. Each adds its own delay after the previous lift or bolt. Use the 100 ms pulse. An eight-tick think would round away the birds' 1-3 tick delays. Direct danger can interrupt the queue. Repeated danger can extend recovery. Resume using the disturbed patch only after the quiet wait. At the safe site an animal can scan, turn or groom while that wait runs. Use different perches, cover or deeper water.
- Derive groups from nearby existing spots. Keep membership stable through a flight and reunion. Each member keeps its identity, home habitat, own action choices and escape angle. Share a destination when it suits the kind. Keep the map's animal count and the live budget from `content/core/params.json`. Today the runner steps up to 44 animals within 40 tiles. Use a solo or smaller group if a cluster lacks members. Derive perch slots from placed trees, fences and roofs. A slot names a tile, a height and a free space for the body. Share this placement and flight path in both doors. The classic and painted views use sprites and depth masking. The 3D view uses its own bodies and motions on the same paths. (The 3D door is locked, 2026-12-24: nothing there is owed.)
- Use nearby terrain and the approved body colours for cover. A small bird may read first as a twitch in leaves. An alarm still reads in silhouette and with the sound muted. Reduced motion can hold the alert and landing silhouettes. Audio follows visible actions and respects mute. Preserve the separate clue cue and its riddle clearance. Keep food pecks, browsing and scavenging as poses. They take no resources or spoilage time and pay no experience, goods or rewards.

### Disturbance distances

Numbers are proposed radii in tiles from the source. A player may also be seen under the existing sight rules. Still, sneak, walk and run use the gait noise table and each kind's hearing where it makes sense. A normal footstep or a door closing starts an alert. A run, nearby strike or stone impact starts escape for prey. Continued steps inside the radius turn an alert into escape when the alert timer ends. Give up the alert if the source has gone quiet. A door counted here is a door that actually opens or shuts. A thrown stone is measured from its landing tile. Where the current rules yield a direct hit, it interrupts the animal at once. Apply an animal radius to an approaching predator or the stated alarm, using sight for the predator and hearing for the call. A harmless neighbour can pass.

Fire here means a ground fire. For prey that avoids it, 4/6 means four tiles by day and six by night. It is a space to skirt. A new fire inside that space makes the animal move away. A wolf uses the existing safe boundary. A carried light has no wildlife effect. All terrain, safety and chase rules still apply. [Creature behaviour](CREATURE_BEHAVIOUR.md#2-the-stimuli-beyond-the-player).

| Kind | Still / sneak / walk / run | Work strike / thrown impact / door | Ground fire | Other animals |
| --- | --- | --- | --- | --- |
| Crow | 2 / 3 / 5 / 8 | 8 / 8 / 4 | 0 steady, 4 flare or snap | Predator in sight 7, flock alarm 5 |
| Sparrow | 2 / 3 / 5 / 8 | 8 / 8 / 3 | 0 steady, 3 flare or snap | Predator in sight 5, flock alarm 5 |
| Roe | 4 / 5 / 7 / 10 | 10 / 10 / 5 | 4 / 6 | Predator in sight 8, herd alarm 4. A fleeing herd member within 8 can start a bolt. |
| Hare | 4 / 5 / 7 / 10 | 10 / 10 / 5 | 4 / 6 | Predator in sight 6, nearby bird alarm 5 |
| Trout | 0 / 0 / 0 / 0 on dry land | 2 coupled to the bank / 6 if it splashes / 0 | 0 | A bird shadow over water within 2, or a fish dart within 2 |
| Wolf | 2 / 3 / 5 / 8 for quiet poses | 10 / 10 / 5 for quiet poses | Existing safe edge, currently 1 tile at the player's burning camp | 0 for quiet response to ordinary nearby animals |

For trout also use wading or a heavy splash within 4 tiles of connected water. A quiet splash prompts a turn, a heavy one a dive. For the wolf an unexpected loud sound away from a hunt prompts a look or a pause in its quiet pose. It then resumes the round or fixed watch. Its existing night hazard rules decide what happens when it detects the player. The listed distances do not add a way to drive it away.

## Life cards

### Carrion crow

Carrion crows forage alone or in pairs and may gather at food. They perch above the ground, bathe and preen. Strong wingbeats can lead into a short glide (from general knowledge).

- **Group.** Alone, pair, or 3-4 at food. Usually leave one bird watching from above. At first light a group can split into pairs. A solo bird can keep its own route.
- **Place.** The grove crowns and outer branches, a fence post or town roof ridge, nearby short grass and a shallow river edge. Let a dark back blend into shade. Keep a legible edge when it lands on a branch.
- **Hours.** 05:00-08:00 leave the roost, fly and feed. 08:00-11:00 forage and make short flights. 11:00-15:00 perch, drink, bathe and preen. 15:00-19:00 feed and cross between trees. 19:00-20:00 collect in crowns and settle. 20:00-05:00 sleep in a high roost.
- **Quiet actions.** Perch 18-60 ticks at 80%, walk 10-32 at 60%, peck or probe food 9-28 at 80%, branch hop 3-9 at 55%, and scan 6-18 at 45%. Drink 5-14 at 60%, bathe in shallow water 10-28 at 30%, then preen 14-45 at 75% when wet. A caw lasts 4-9 at 22%. Ordinary flight lasts 10-36 at 65%. Use a few deep strokes, a glide and a broad bank to the next perch. Choose a single broad approach circle on 25% of ordinary flights with room for it.
- **Flight and rest.** Use a 4-9 tick alert. The nearest bird gives an alarm caw. It lifts in 3-6 ticks. A flock mate within the alarm radius starts after its own 1-3 tick lag. Fly clear for 16-40 ticks on separate arcs. Land feet first in 3-7 ticks. Wait 300-600 ticks in a crown or on a roof before revisiting the flush point. A midday rest holds for 80-180 ticks at 85%. A night roost holds for 80-180 ticks per beat at 100%.
- **Reading it.** A distant bird often reads first as a silhouette and a wingbeat (common practice in field guides). Give the crow time to be read that way.

### Sparrow

House sparrows often feed in small groups. They hop on the ground, take seeds, feed insects to young, and use bushes and buildings for shelter. They take shallow water baths and dust baths (from general knowledge).

- **Group.** Flocks of 3-6, with pairs on short feeding trips. Give each bird its own gap, perch and landing spot.
- **Place.** Meadow seed heads, low branches and hedges by town, roof eaves and shallow puddles or a sheltered bank. Use brown against seed heads and hedge shade.
- **Hours.** 05:00-09:00 feed on the ground and call from cover. 09:00-12:00 feed and shuttle along the hedge. 12:00-15:00 rest, drink, bathe and preen. 15:00-19:00 feed in loose groups. 19:00-20:00 gather in hedge and eave roosts. 20:00-05:00 sleep.
- **Quiet actions.** Perch 10-40 ticks at 65%, hop 3-10 at 80%, peck seed or an insect 5-16 at 85%, scratch or dust bathe 8-24 at 25%, drink 4-11 at 65%, splash bathe 8-19 at 35%, preen 10-28 at 60%, and chirp 3-9 at 35%. Short flight lasts 7-22 at 75%. Use rapid bursts and short dips to a hedge or eave. Give it a quick fold of the wings before it lands.
- **Flight and rest.** Alert for 2-6 ticks when there is time. Lift in 2-4 ticks. Nearby flock mates lift after 1-3 ticks each. Scatter into nearby hedges or branches over 10-24 ticks. Land in 2-5 ticks. Wait 150-350 ticks under cover before the flock reforms in twos and threes. Sleep and long rests use 55-150 tick beats.
- **Reading it.** A sudden cluster of small birds lifting off ahead of a walker makes a field feel lived in (common practice in nature documentaries). Carry those same birds to visible cover.

### Roe deer

Roe deer browse shoots, leaves and herbs. They are often active at dawn and dusk, rest under cover and may gather in small winter groups. A startled roe can bound away, pause to look back or bark (from general knowledge).

- **Group.** Alone or in a pair. Use 3-4 in winter where the existing spots can support a group. Keep a few body lengths between them on the bank.
- **Place.** Meadow margins, grove edges, low brush and reachable riverbanks. Select sheltered beds beside scrub in the same part of the valley. Use broken shade and the body colour against warm grass.
- **Hours.** 05:00-08:00 browse and walk to a drink. 08:00-11:00 feed and move along the edge. 11:00-16:00 bed, chew and groom. 16:00-17:00 rise and browse. 17:00-20:00 browse and take the evening drink. 20:00-22:00 feed less and return to cover. 22:00-05:00 sleep.
- **Quiet actions.** Stand 16-48 ticks at 70%, walk 16-50 at 70%, browse 24-64 at 90%, chew 12-40 at 75%, bed down 60-180 at 85% and groom 9-30 at 40%. Try one drink per water window if there is a reachable edge. Start after a personal offset of 40-420 ticks, with a 100% chance at that slot. Walk up to 24-96 ticks to the bank. Drink for 40-72 ticks, then leave the water edge.
- **Flight and rest.** Alert for 8-24 ticks and face the source. Hold the alert pose, with a bark on 35% of alerts. Bound into brush over 24-64 ticks. Nearby herd members can follow after 2-8 ticks each. Look back for 12-24 ticks at 100% once clear. Wait 380-620 ticks before using the same feeding patch again. Return through cover in 20-92 ticks. Use 80-220 tick sleep beats.
- **Reading it.** A feeding deer lifts its head before it bolts (common practice in field guides). Hold the raised head long enough to read before a quiet approach becomes a chase.

### Hare

A European hare often beds in a shallow form above ground. It feeds mainly from dusk through the night, freezes under cover and runs fast with turns when flushed. A hare washes its face with its forepaws (from general knowledge).

- **Group.** One most of the time. A loose pair can feed on adjoining patches in spring. Give each its own form.
- **Place.** Rough grass, meadow edges and scrub strips away from town. Lie low in a shallow form, with ears flat in cover. Use reachable gaps to turn across the slope or field edge.
- **Hours.** 04:00-07:00 feed at dawn. 07:00-09:00 graze a little and find cover. 09:00-16:00 doze in the form and groom on waking. 16:00-19:00 sit up and feed. 19:00-23:00 feed and move most. 23:00-04:00 rest in cover with short feeding trips. Check the longer twilight window against the current 05:00-20:00 opening schedule in play.
- **Quiet actions.** Crouch 12-48 ticks at 75%, turn ears or sit up 6-22 at 55%, hop 7-20 at 75%, nibble grass 10-36 at 85%, scratch and wash 10-32 at 55%, and drink at a calm edge 5-15 at 20%. Rest in the form 75-210 at 90%. On close, clear evenings in spring, a pair can briefly chase in a loop for 10-34 at 15%.
- **Flight and rest.** Freeze for 4-16 ticks on a weak disturbance. Bolt for 18-58 ticks on a loud or close one. Use one or two wide changes of angle before dropping low in a reachable second patch. Start from the old hidden refuge when the current map gives only that safe destination. Wait 210-450 ticks before returning to the flushed patch. Return over 16-66 ticks. Use 100-260 tick sleep beats within the rest band.
- **Reading it.** A small animal darts out of grass and vanishes into it again (common practice in nature documentaries). Give the crouched hare a short moment to read before the dash.

### Trout

Stream trout can hold facing the current and dart out to take passing insects. They can shelter in deeper water, behind stones or under a bank. A surface rise can follow insects on the water and varies with the stream and season (from general knowledge).

- **Group.** Usually one to a feeding station. Two or three can use the same pool at different depths and face upstream from separate positions.
- **Place.** The valley river, with holding lanes behind stones, insect lanes near the surface and refuge under shaded banks. The body darkens or disappears with depth. Do not place a fish on the bank.
- **Hours.** 05:00-08:00 hold and feed. 08:00-16:00 alternate holding and short feeding darts. Rest deeper at the brightest hour. 16:00-18:00 feed on the current seam. 18:00-21:00 rise for insects more often. 21:00-22:00 sink to cover. 22:00-05:00 hold deep at low activity.
- **Quiet actions.** Hold in current 18-65 ticks at 85%, swim upstream or fall back 10-35 at 65%, dart to intercept an insect 4-11 at 70%, rise and break the surface 4-12 at 35% in the dusk window, and hold deep 50-170 at 75%. Show one ring on a real surface break.
- **Escape and rest.** Turn or freeze for 3-8 ticks on a small splash. Dive and dart toward the bank or a deeper tile for 8-24 ticks. Nearby fish may follow after 2-6 ticks. Wait 100-260 ticks before resuming a visible station. Return over 12-44 ticks. Let low-activity holds run for 70-220 ticks overnight.
- **Reading it.** A fish seen from the bank is often a shadow whose turn and short dart show through the surface (common practice in nature documentaries). Use a readable turn and a fading shadow at depth.

### Wolf

Wolves commonly live in family packs, and lone dispersers travel alone. They rest, scent-mark, groom and communicate by howl. Their activity can shift with prey and human disturbance (from general knowledge).

- **Group.** One animal per existing hazard. A lone bank wolf fits its round. A future pack belongs to its own hazard review.
- **Place.** The bank round, its den and the quiet side of the ruins and camp hazard tiles. Give a quiet wolf a sniff or turn towards cover on its own tile. A drink pose uses a reachable water edge already on the route, or a cosmetic drink anchor beside the feet if the water is adjacent.
- **Hours.** 05:00-19:00 rest in the day refuge. 19:00-20:00 stir under cover. 20:00-23:00 patrol or watch. 23:00-02:00 patrol with more sniffing, quiet stops and the occasional howl. 02:00-05:00 patrol with brief grooming or a drink in a quiet beat. The night hazard window takes priority.
- **Quiet actions.** Walk or watch on the existing beat, using a 12-40 tick animation beat at 100%. Show a sniff for 6-18 ticks at 55%, scent mark for 7-15 at 25%, groom for 8-24 at 30%, drink for 8-20 at 40% and howl for 10-22 at 12%. Sleep or rest in a 90-240 tick beat. Queue a low-priority pose only where it can finish without hiding a danger tell. A 240-620 tick call cooldown keeps howls from answering each other in a loop.
- **Disturbance.** A surprise sound outside a hunt can turn its head for 5-15 ticks at 100%, followed by 30-75 ticks before the same quiet pose returns. It holds outside safe ground, then returns along its existing round. Use the hazard's existing chase, recovery and safety timing. A quiet pose ends at once if the hazard needs the body to watch or chase.
- **Reading it.** A howl can place a wolf before it is seen (common practice in field guides). Keep the valley's current danger tell legible even with sound muted.

## Proposed data

Put `life` on each entry in `map.creatures.kinds` in `content/core/map.json`. The spot, current senses, hunt and life card then resolve through one kind id. Keep one authority for each value. When a kind moves to `life`, it owns group size, the day schedule, quiet choices and drink timing. Migrate those parts of `hours`, `return_s` and `behaviour` in the builder's change. Keep existing readers working until their callers have moved. The examples show only the added block for two map entries. [Core map](../../content/core/map.json).

Each `rhythm` row gives an hour span and the keys of the eligible quiet behaviours. Their union covers one day. `on` selects a registered trigger. A timed or triggered action with `chance_pct: 100` runs when due and safe. A drink window also sets a per-animal offset and a maximum of one visit. `duration_ticks` is a range wherever the life card sets a timer. `phase_ticks`, `hour_offset_ticks`, `choice_wait_ticks`, `offset_ticks` and the group `response_delay_ticks` are also ranges. The integer `clip_rate_pct` range scales quiet loop playback. Clip frame timing stays in the kit.

`sites` maps short keys to registered surfaces and tile tags. The map builder finds actual support for the surface at that site. An empty tag list accepts any tag the surface allows. A `branch` needs a tree branch slot with a height. A `shallow_water` surface needs a bird-sized entry and a way back out. An `air` route may cross water and must end at a valid landing site. Every action has a dispatchable kernel state and one named clip for each required view. One state may serve several actions if its handler really supports them. The crow can walk to food in WANDER and peck there in GRAZE. Its air path still needs its own flight states. A clip plays when the indicated part of the action starts. For DRINK that is arrival at the water. The approach and exit use walk.

`sizes` lists group ranges with weights out of 100. Zero is a legal fire or disturbance radius and means ignored. `ground_fire_day_night_tiles` gives two radii, in day then night order. `predator_tiles` is a sight radius. If present, `kin_flee_tiles` is the distance to a fleeing group mate. The wolf can use the same card shape with a hazard binding and registered hazard pose states. The binding leaves the hazard in charge of its own timing, route and safe boundary.

### Roe example

```json
{
  "core/roe": {
    "life": {
      "phase_ticks": [0, 7],
      "hour_offset_ticks": [0, 20],
      "choice_wait_ticks": [8, 24],
      "clip_rate_pct": [85, 115],
      "group": {
        "class": "herd",
        "sizes": [{"size": [1, 1], "weight_pct": 55}, {"size": [2, 2], "weight_pct": 45}],
        "winter_sizes": [{"size": [1, 2], "weight_pct": 60}, {"size": [3, 4], "weight_pct": 40}],
        "response_delay_ticks": [2, 8]
      },
      "sites": {
        "feed": {"surfaces": ["ground"], "tags": ["meadow", "grove"]},
        "cover": {"surfaces": ["brush", "bed"], "tags": ["meadow", "grove"]},
        "bank": {"surfaces": ["water_edge"], "tags": ["riverbank"]}
      },
      "rhythm": [
        {"hours": [5, 8], "allow": ["stand", "walk", "browse", "drink"]},
        {"hours": [8, 11], "allow": ["stand", "walk", "browse"]},
        {"hours": [11, 16], "allow": ["bed", "chew", "groom"]},
        {"hours": [16, 17], "allow": ["stand", "walk", "browse"]},
        {"hours": [17, 20], "allow": ["stand", "walk", "browse", "drink"]},
        {"hours": [20, 22], "allow": ["walk", "browse", "return"]},
        {"hours": [22, 5], "allow": ["return", "sleep"]}
      ],
      "disturbance": {
        "step_tiles": {"still": 4, "sneak": 5, "walk": 7, "run": 10},
        "strike_tiles": 10, "impact_tiles": 10, "door_tiles": 5,
        "ground_fire_day_night_tiles": [4, 6],
        "predator_tiles": 8, "heard_alarm_tiles": 4, "kin_flee_tiles": 8
      },
      "behaviours": {
        "stand": {"on": "choice", "state": "IDLE", "clip": "idle", "sites": ["feed", "cover"], "duration_ticks": [16, 48], "chance_pct": 70},
        "walk": {"on": "choice", "state": "WANDER", "clip": "walk", "sites": ["feed", "cover"], "duration_ticks": [16, 50], "chance_pct": 70},
        "browse": {"on": "choice", "state": "GRAZE", "clip": "browse", "sites": ["feed"], "duration_ticks": [24, 64], "chance_pct": 90},
        "chew": {"on": "choice", "state": "CHEW", "clip": "chew", "sites": ["cover"], "duration_ticks": [12, 40], "chance_pct": 75},
        "bed": {"on": "choice", "state": "REST", "clip": "bed", "sites": ["cover"], "duration_ticks": [60, 180], "chance_pct": 85},
        "groom": {"on": "choice", "state": "GROOM", "clip": "groom", "sites": ["cover"], "duration_ticks": [9, 30], "chance_pct": 40},
        "drink": {
          "on": "hour_slot", "state": "DRINK", "clip": "drink", "sites": ["bank"], "duration_ticks": [40, 72], "chance_pct": 100,
          "windows": [[5, 8], [17, 20]], "offset_ticks": [40, 420],
          "approach": {"state": "DRINK", "clip": "walk", "duration_ticks": [24, 96]}
        },
        "alert": {"on": "notice", "state": "ALERT", "clip": "alert", "sites": ["feed", "cover", "bank"], "duration_ticks": [8, 24], "chance_pct": 100, "sound": {"id": "roe_bark", "chance_pct": 35}},
        "bolt": {"on": "danger", "state": "FLEE", "clip": "bound", "sites": ["cover"], "duration_ticks": [24, 64], "chance_pct": 100},
        "look_back": {"on": "escape_clear", "state": "ALERT", "clip": "alert", "sites": ["cover"], "duration_ticks": [12, 24], "chance_pct": 100},
        "wait_safe": {"on": "after_look_back", "state": "RECOVER", "clip": "idle", "sites": ["cover"], "duration_ticks": [380, 620], "chance_pct": 100},
        "return": {"on": "return_due", "state": "RETURN", "clip": "walk", "sites": ["cover"], "duration_ticks": [20, 92], "chance_pct": 100},
        "sleep": {"on": "sleep_band", "state": "SLEEP", "clip": "sleep", "sites": ["cover"], "duration_ticks": [80, 220], "chance_pct": 100}
      }
    }
  }
}
```

`riverbank` is the map's bank tag. The site still needs a walkable cell. The `water_edge` surface also finds walkable shore cells next to water when the bank paint uses a different ground tag. Its route must stay inside the roe's roam. The return from the bank uses the walk phase and the return range. If the drawn slot is blocked, the animal can try another bank in that window within the same route budget.

### Crow example

```json
{
  "core/crow": {
    "life": {
      "phase_ticks": [0, 7],
      "hour_offset_ticks": [0, 20],
      "choice_wait_ticks": [8, 24],
      "clip_rate_pct": [85, 115],
      "group": {
        "class": "flock",
        "sizes": [{"size": [1, 1], "weight_pct": 10}, {"size": [2, 2], "weight_pct": 50}, {"size": [3, 4], "weight_pct": 40}],
        "response_delay_ticks": [1, 3]
      },
      "sites": {
        "feed": {"surfaces": ["ground"], "tags": ["meadow", "grove", "town"]},
        "perch": {"surfaces": ["crown", "branch", "fence_post", "roof"], "tags": ["grove", "town"]},
        "roost": {"surfaces": ["crown", "branch"], "tags": ["grove"]},
        "bank": {"surfaces": ["water_edge", "shallow_water"], "tags": ["riverbank", "water"]},
        "air": {"surfaces": ["air"], "tags": []}
      },
      "rhythm": [
        {"hours": [5, 8], "allow": ["flight", "walk", "peck", "caw"]},
        {"hours": [8, 11], "allow": ["perch", "flight", "walk", "peck", "hop", "scan", "caw"]},
        {"hours": [11, 15], "allow": ["perch", "rest", "drink", "bathe", "preen", "scan", "caw"]},
        {"hours": [15, 19], "allow": ["perch", "flight", "walk", "peck", "hop", "scan", "caw"]},
        {"hours": [19, 20], "allow": ["flight", "perch", "rest"]},
        {"hours": [20, 5], "allow": ["sleep"]}
      ],
      "disturbance": {
        "step_tiles": {"still": 2, "sneak": 3, "walk": 5, "run": 8},
        "strike_tiles": 8, "impact_tiles": 8, "door_tiles": 4,
        "ground_fire_day_night_tiles": [0, 0], "flare_tiles": 4,
        "predator_tiles": 7, "heard_alarm_tiles": 5
      },
      "behaviours": {
        "perch": {"on": "choice", "state": "PERCH", "clip": "perch", "sites": ["perch"], "duration_ticks": [18, 60], "chance_pct": 80},
        "walk": {"on": "choice", "state": "WANDER", "clip": "walk", "sites": ["feed"], "duration_ticks": [10, 32], "chance_pct": 60},
        "peck": {"on": "choice", "state": "GRAZE", "clip": "peck", "sites": ["feed"], "duration_ticks": [9, 28], "chance_pct": 80},
        "hop": {"on": "choice", "state": "HOP", "clip": "hop", "sites": ["perch"], "duration_ticks": [3, 9], "chance_pct": 55},
        "scan": {"on": "choice", "state": "PERCH", "clip": "scan", "sites": ["perch"], "duration_ticks": [6, 18], "chance_pct": 45},
        "drink": {"on": "choice", "state": "DRINK", "clip": "drink", "sites": ["bank"], "duration_ticks": [5, 14], "chance_pct": 60},
        "bathe": {"on": "choice", "state": "BATHE", "clip": "bathe", "sites": ["bank"], "duration_ticks": [10, 28], "chance_pct": 30},
        "preen": {"on": "choice_if_wet", "state": "PREEN", "clip": "preen", "sites": ["bank", "perch"], "duration_ticks": [14, 45], "chance_pct": 75},
        "caw": {"on": "choice", "state": "CALL", "clip": "caw", "sites": ["feed", "perch"], "duration_ticks": [4, 9], "chance_pct": 22, "sound": {"id": "crow_caw", "chance_pct": 100}},
        "rest": {"on": "choice", "state": "REST", "clip": "perch", "sites": ["perch", "roost"], "duration_ticks": [80, 180], "chance_pct": 85},
        "alert": {"on": "notice", "state": "ALERT", "clip": "alert", "sites": ["feed", "perch", "roost", "bank"], "duration_ticks": [4, 9], "chance_pct": 100, "sound": {"id": "crow_alarm", "chance_pct": 100}},
        "take_off": {"on": "flight_start", "state": "TAKE_OFF", "clip": "take_off", "sites": ["feed", "perch", "roost", "bank"], "duration_ticks": [3, 6], "chance_pct": 100},
        "flight": {"on": "choice", "state": "FLY", "clip": "fly", "sites": ["air", "perch", "feed", "bank", "roost"], "pattern": "crow_flap_glide_bank", "glide_clip": "glide", "circle_chance_pct": 25, "duration_ticks": [10, 36], "chance_pct": 65},
        "escape": {"on": "danger", "state": "FLEE", "clip": "fly", "sites": ["air", "perch"], "pattern": "crow_flap_glide_bank", "glide_clip": "glide", "duration_ticks": [16, 40], "chance_pct": 100},
        "land": {"on": "flight_arrival", "state": "LAND", "clip": "land", "sites": ["perch", "feed", "bank", "roost"], "duration_ticks": [3, 7], "chance_pct": 100},
        "wait_safe": {"on": "after_escape_landing", "state": "RECOVER", "clip": "perch", "sites": ["perch"], "duration_ticks": [300, 600], "chance_pct": 100},
        "sleep": {"on": "sleep_band", "state": "SLEEP", "clip": "roost", "sites": ["roost"], "duration_ticks": [80, 180], "chance_pct": 100}
      }
    }
  }
}
```

For an action at another site, the crow first takes the existing walk route if one fits, or queues the flight sequence to that site. A quiet crow lands where its chosen activity can start. A 19:00 flight favours the roost. The sleep transition first reaches a suitable roost. If a loud noise skips the alert beat, the first bird starts the take-off with the alarm sound. Keep the flock spread and each bird's arrival separate. The flight budget includes flap and glide. The pattern decides where to change clips without adding another independent timer.

## Proposed pnpm check rule

Extend the creature checks in `tools/src/assemble.ts` and `tools/src/check.ts`. Reuse the existing index keyed by kind, verb and view. Run these as errors in `pnpm check` once the cards are ready to ship. [Assembly checks](../../tools/src/assemble.ts), [content checks](../../tools/src/check.ts).

1. Read `content/core/map.json` and the other assembled map or chunk records that name creature spots. Require a `life` block for each animal kind, even with zero spots. Give a hazard animal such as the wolf an explicit kind binding and require its card there. Use a kind class to distinguish future monsters. Read the reaction files through the existing reaction loader. A clue or splash cue by itself creates no kind.
2. Validate the proposed fields via `schema/src/index.ts`. Generate the map and kit schemas from it in the builder's change. Check integer bounds for every timer, tile radius, chance and playback rate. Check ordered ranges, group weights, full hour coverage, behaviour keys, and valid surfaces and transitions. Validate route bindings against map tags and support slots. Check that the maximum start offset, route and hold fit in a timed window. Read the pulse and live limits from `content/core/params.json`. [Schema source](../../schema/src/index.ts), [core parameters](../../content/core/params.json).
3. Import the proposed typed dispatch table from `kernel/src/wild/brain.ts` and its state ids from `kernel/src/wild/types.ts`. Check that the named trigger can enter the state and the chosen movement and surface mode has a handler. For the wolf also read a quiet-pose capability table exported by its hazard adapter in `kernel/src/danger.ts`. A state name on a type union alone is insufficient.
4. Read `content/kit/core/kit.json`, any other loaded `content/kit/*/kit.json` and the PNGs named in their entries. Every behaviour and subphase must resolve to a registered clip for left, front and back for its own kind. Permit right to mirror left under the existing rule. A held or occluded pose still has a named clip or pose sheet. A reaction effect, old fallback still or generic fast walk does not fill a missing verb by accident. Also verify any explicitly shared clip, such as `alert` for `look_back`, supports that phase. Check audio ids against the effects keys in `game/src/audio/sfx.ts` if an action names one. [Effects keys](../../game/src/audio/sfx.ts).
5. Report the kind, behaviour or subphase, and missing state, handler or view. A missing front crow landing sheet would name `core/crow.life.behaviours.land.clip` and the `front` view. Land the hard completeness check with the last card and its assets, or keep unfinished cards in draft design during the bird proof.

## Builder work, in order

Sizes are rough. L/F/B means left, front and back for each new verb, with right mirrored. A sheet count is three times the number of new verbs. A sheet can be a held pose when the action calls for it. Counts leave room to reuse an approved sheet where the body reads the same.

| Order | Kernel and world work | Classic clips to add, L/F/B | Sound work | Rough size |
| --- | --- | --- | --- | --- |
| 1. Bird foundation | Add per-kind actions, phase, offsets and bounded group membership. Add real perch slots, lane height and landing clearance. Feed strike, impact, door, fire and sight events into the same alert logic in both doors (the 3D door is locked, 2026-12-24). Keep clue effects separate. | Reuse the birds' existing idle and walk. Add verb dispatch and support depth and occlusion before making the flight set. | Add a shared positional event path and a short flap burst for a live bird. | Large. About 2-3 builder days for the first flight route and stimulus proof. |
| 2. Crow | Add perch, hop, bath, preen, call and recover. Extend drink and graze to shore and peck targets. Add take-off, fly, glide, bank and land paths. Prove solo, pair and small-group flights. | perch, scan, hop, peck, drink, bathe, preen, caw, alert, take_off, fly, glide, land, roost. Reuse perch for quiet rests. | Low caw, sharper alarm, heavy wingbeats, light splash. | Large. Up to 42 sheets and 3-5 builder days for integration and clip review, plus any new art production. |
| 3. Sparrow | Reuse bird states with shorter burst flight, short scatter routes, eaves and hedge slots, and small flock reunion. Add ground scratch and dust bath. | perch, hop, peck, scratch, dust_bathe, drink, bathe, preen, chirp, alert, take_off, fly, land, roost. | Short chips, a sharp alarm, small wing flutter and bath flick. | Large. Up to 42 sheets and 2-4 builder days after the crow path works, plus new art. |
| 4. Roe | Reuse ALERT, GRAZE, DRINK, RETURN and SLEEP. Add bed, chew, groom and quiet recovery, and stagger drink starts. Let the head look back at the end of a bound. | browse, chew, bed, groom, drink, alert, bound, sleep. Reuse walk and idle in approach and recovery. | Soft steps under cover, water lapping, optional stamp or bark, brush on a bound. | Medium. Up to 24 sheets and 2-3 builder days, plus new art. |
| 5. Hare | Reuse graze, alert and flee. Add a shallow form, a timed freeze, a route with wide turns, drink, wash and optional chase play. Keep the old refuge safe while the form is validated. | crouch, sit_up, hop, nibble, wash, drink, dash, rest. Reuse dash or hop for the brief chase. | Grass tick, light foot patter and a stronger burst through brush. | Medium. Up to 24 sheets and 2-4 builder days, plus new art. |
| 6. Trout | Add current lanes and depth. Reuse the water-only route and add hold, surface feed, dive, dart and settle. Read wading and surface strikes through connected water. | hold, swim, dart, rise, dive, deep_rest. First test whether the old swim-like walk or idle sheet can serve swim or hold. | Reuse plop if it reads at the lower wildlife level. Add a soft tail splash. | Medium. Up to 18 sheets and 2-4 builder days, plus new art. |
| 7. Wolf | Bind the quiet life card to the hazard. Add pose windows for sniff, mark, drink, groom, howl and rest. Yield to the watch and chase at once. Keep both static wolves and the walking wolf readable. | sniff, mark, drink, groom, howl, rest, alert. Use the watch and chase drawings already in the game while their rules are active. | Reuse the existing howl and growl if they fit. Add low breath and quiet paws. | Medium. Up to 21 sheets and 2-4 builder days, plus new art. |
| 8. Second door and completeness | After the pixel proof for each kind, connect the same state, event, perch and water data to `game/src/play3d/` with model motions. Turn on the hard card and clip check when every kind is ready. | Inspect the same action in front, back and side. Check both pixel ground renderings at crowns, roofs and banks. | Verify shared sound timing, mute and any visual tell in each door. | Large. About 1-2 builder days per kind to wire and verify after models and actions are ready. (The 3D door is locked, 2026-12-24: nothing there is owed.) |

Start art searches with the animation index and the six pack manifests under `tools/anim/creature/`. Follow the reuse rules. The local `art/hare-crow-living` and `art/hare-crow-loops` refs contain candidate crow and hare motion, including crow take-off and preen and hare graze and run. They are candidates for review and reuse. Check the separate #1027 layer B work for roe graze, drink and alert before drawing them again. The audited kit still contains the two live verbs. [Animation index](../art/ANIM_INDEX.md), [pack manifests](../../tools/anim/creature/), [reuse rules](../art/REUSE.md).

For the bird proof, watch a solo crow, a crow pair and a sparrow flock over several quiet minutes. Check a branch landing, a roof landing and a bath at the bank. Walk past, run past, strike a work node, close a door and throw a stone nearby. Watch one flock lift in steps, spread, settle on more than one perch and return after quiet. Test a cluster near the live budget and a return after leaving the area. Compare both doors with the sound muted as well as on. Confirm that a nearby find still gives its own cue.
