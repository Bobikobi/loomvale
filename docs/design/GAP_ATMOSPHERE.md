# Loomvale against five references - atmosphere layer by layer

Prepared for the owner on 2026-12-05. Loomvale evidence comes from this branch at `c6927145`.
Practice and warnings come from the 05.12 research (Run 1). The source numbers link to the supplied research's URLs.
`(unsourced)` means Run 1 did not supply support for that point.
The four game columns draw on Run 2. Its links have yet to be checked against the source pages.

The target is the owner's **bright painted valley** (22.11), drawn at **64 art px per tile**. The figure and kit keep their
3 px grid. V1 ground and pieces keep their painted pixels (DECISIONS 2026-12-01). A volumetric 3D effect counts as a gap
only where Run 1 gives a 2D equivalent that would help this top-down view. A dark grade from a reference is no reason to
dim our day.

## 1. The references

- **Path of Exile 2** is the owner's reference for fight feel and animation.
- **The owner's closest-game clip** is available as the owner's 23.11 stills. The draft's observations are kept in section 3.
- **Stardew Valley** is here for clock, weather and ambience.
- **Eastward** is here for light and air over pixel art.
- **Hyper Light Drifter** is here for palette and air.

## 2. The checklist

**Have** means the cited path runs in the code. **Partial** means coverage is limited or one of the renderers lacks the effect.
**Missing** means the code search found no implementation for the named layer. **Documented, not built** flags a written
direction without a runtime path. A status records implementation. The owner's visual verdict is separate. Unless a row
names another renderer, read it against the painted valley. Classic is the other 2D renderer.

### 1. Light and shadow

| Layer | Loomvale | Practice | Warning |
| --- | --- | --- | --- |
| Light and shadow | **partial**. Hourly sun, fill and cast shadows run. General material shine is still open (`game/src/painted.ts:3259`, DECISIONS 2026-11-30). | Set the sun and fill before adding local lights. [R5] | Too many small lights cost more and flatten the hierarchy. [R5] |
| Direct light | **have**. Painted ground and pieces take a directional sun over their relief (`game/src/painted.ts:3259`). | Let one key set the main direction. [R2] | Avoid a pure white, overstrong key. [R57] |
| Ambient light | **have**. The hour sets ambient RGB and the shadow floor (`game/src/look.ts:193`, `game/src/painted.ts:3270`). | Set the shade floor with sky fill. [R7] | Avoid turning up the whole sky to light one window. [R8] |
| Cast shadows | **have**. Painted shadow keys come from the sun-up rows. The open question is how well the result reads at each hour (`game/src/painted.ts:3103`, `game/src/scenes/world.ts:2961`). | Use cast silhouettes to anchor pieces. [R5] | Dropping cast shadows sacrifices depth cues. [R5] |
| Contact shadows | **partial**. Painted gives the figure a ground-sensitive 13 x 3 px foot patch. Classic casters get a contact line (`game/src/painted.ts:235`, `game/src/painted.ts:3882`, `game/src/cast-layer.ts:479`). | Ground objects with local shadow. Exact contact-shadow settings are (unsourced). [R5] | Keep baked darks from crushing detail. Specific contact-shadow pitfalls are (unsourced). [R17] |
| Light pools | **partial**. The shared light layer draws fire pools, plus lamp and window pools from 17:00. Painted also has its own held lantern pool and test lamps. Its town evening still needs a pool fit (`game/src/light.ts:329`, `game/src/scenes/world.ts:4148`, DECISIONS 2026-11-29). | Place small bright pools on doors or useful objects. [R7] [R43] | Avoid filling a scene with competing lights. [R5] |
| Dappled shade | **have**. Painted cover projects broken canopy shade along the hour's sun. Classic has grove specks (`game/src/painted-cover.ts:203`, `game/src/painted.ts:1993`, `game/src/scenes/world.ts:2353`). | Break up the sun under dense foliage. Gobo settings are (unsourced). [R2] | Leave detail readable in shadow. Dapple-specific limits are (unsourced). [R17] |
| Bounce light | **partial**. Painted shifts some sun into ambient fill at the hour. This gives a fill effect without sampling light reflected from nearby surfaces (`game/src/painted.ts:3267`). | Use faint fill for a low-cost bounce look. [R13] | Excess bounce multipliers and light leaks flatten or spoil the result. [R5] [R12] |
| Rim light | **have**. Painted sun-facing figure edges take the sun tint (`game/src/painted-sun-edge.ts:153`, `game/src/painted.ts:3718`). | Put a rim on a figure that blends into its backdrop. [R7] | Unmotivated character lights flatten the face. [R5] |
| Wayfinding light | **partial**. Classic uses a light mote along the route to a hidden find. Painted hides that cue (`game/src/scenes/world.ts:3657`, `game/src/painted.ts:4176`). | Give main routes a clear brightness rank. [R7] | More lights can compete with the route cue. [R5] [R7] |
| Gameplay light | **partial**. The shaft and local lights offer focal accents. Dedicated encounter flank lighting was not found (`game/src/scenes/world.ts:2327`, `game/src/light-layer.ts:119`). | Light approaches and flanks so the player reads the encounter. [R7] | Reserve detail lights until the main route and encounter read. [R7] |
| Sprite relief and normal maps | **have**. Painted places ground and pieces with normal maps under the hourly sun (`game/src/painted.ts:1219`, `game/src/painted.ts:4356`). | Use normal maps to light flat sprites. [R14] | Auto-generated maps lack a shared quality measure. [R14] |
| Material gloss and shine | **partial**. Water has moving sun glints. General shine on painted pieces is documented, not built (`game/src/painted.ts:575`, DECISIONS 2026-11-30, sunset grade). | Give glossy surfaces their own highlight layer. [R45] | Full-frame correction can hide errors in the base light. [R5] |

### 2. Fog and air depth

| Layer | Loomvale | Practice | Warning |
| --- | --- | --- | --- |
| Fog and air | **partial**. Classic has banks. Painted has its own three-bank fog and hides the classic air particles (`game/src/look.ts:119`, `game/src/scenes/world.ts:3739`, `game/src/painted.ts:3557`). | Use fog to soften edges and separate planes. [R5] | Set exposure and light contrast before adding fog. [R5] |
| Distance haze | **have**. Painted fog is thicker farther up the frame and thinner near the player (`game/src/painted.ts:644`, `game/src/look.ts:187`). | Fade far forms with a painted colour ramp. [R1] | Check base contrast before letting haze cover it. [R5] |
| Height fog | **have**. Painted low ground holds more fog. Tall pieces rise through it (`game/src/painted.ts:644`, `game/src/painted.ts:1796`). | Use height falloff to separate foreground and background. [R17] | Too much gray fill washes out shadow. [R8] |
| Local fog and fog cards | **have**. Classic uses local banks and slot fog. Painted uses masked fog quads over the land (`game/src/scenes/world.ts:739`, `game/src/painted.ts:1894`). | Place soft fog planes between overlapping shapes. [R17] [R20] | A single flat plane of visible objects hides the focal point. [R17] |
| Volumetric light in fog | **partial**. Painted fog takes the hour's sky colour and thins under high sun. Local lamps do not scatter into that fog (`game/src/painted.ts:1919`, `game/src/painted.ts:3305`). | Light fog with the same sources used by the scene. Painted haze is the 2D option. [R3] [R20] | Fog grids can alias. Gray fill can flatten darks. [R58] [R8] |
| God rays | **partial**. A flat shaft runs in the cloudy late-afternoon window. Painted hides its dust (`game/src/light.ts:525`, `game/src/scenes/world.ts:2327`, `game/src/painted.ts:4176`). | Use a posed translucent beam for a cheap shaft. [R17] | Avoid using shafts to cover weak exposure. [R5] |
| Aerial perspective | **partial**. Fog separates painted values and masks out tall tops. No per-distance painted silhouette ramp was found (`game/src/painted.ts:644`, `game/src/painted.ts:1796`). | Shift the hue and flatten shapes with distance. [R1] | Keep near and far focal shapes distinct. [R17] |

### 3. Weather

| Layer | Loomvale | Practice | Warning |
| --- | --- | --- | --- |
| Weather | **partial**. A seeded region and day choose clear, rain or fog. Painted has the rain wash and hides the drops (`kernel/src/reactions.ts:200`, `game/src/scenes/world.ts:3744`, `game/src/painted.ts:4176`). | Make one weather state drive the senses together. [R3] [R23] | Baking every hour and weather pair grows fast. [R12] |
| Rain streaks | **partial**. Classic has slanted drops. Medium uses 60% of the high count. Painted idles the emitter (`game/src/scenes/world.ts:3134`, `game/src/ambient.ts:55`, `game/src/painted.ts:4176`). | Slant rain and vary its size or layer. [R3] [R11] | Avoid vertical streaks and repeating sheets. [R11] |
| Rain landings and splashes | **partial**. Classic picks marks by ground kind. Painted hides these marks. Roof and prop collision was not found (`game/src/rain.ts:46`, `game/src/scenes/world.ts:3150`, `game/src/painted.ts:4176`). | Let shelter mask rain and place splashes on exposed surfaces. [R11] | A repeatable rain sheet exposes the effect. [R11] |
| Storms | **missing**. No storm sky or lightning reader was found. The sky enum has three entries (`schema/src/index.ts:1212`, `kernel/src/reactions.ts:157`). | Change cloud density over time for a storm. [R21] | Give weather enough time to read. [R12] |
| Snow | **missing**. The sky enum and renderer lack a snow state (`schema/src/index.ts:1212`, `game/src/rain.ts:68`). | Give snowy regions their own look. Accumulation shader settings are (unsourced). [R24] | Avoid baking every climate and hour pair. Snow-specific warnings are (unsourced). [R12] |
| Wetness | **missing**. Rain sets a wash and emits marks. No per-material wet shading was found (`game/src/rain.ts:34`, `game/src/scenes/world.ts:3744`). | Darken the base and raise gloss when the material gets wet. [R25] | Match how different surfaces hold water. [R25] |
| Material porosity | **missing**. Rain marks use ground type. No surface parameter controls how water soaks in (`game/src/rain.ts:46`, `game/src/scenes/world.ts:3150`). | Give each material its own water retention. [R22] [R25] | A uniform response makes distinct materials feel alike. [R25] |
| Puddles | **missing**. Landing marks expire. No surface puddle formation was found (`game/src/rain.ts:27`, `game/src/scenes/world.ts:3150`). | Show water collecting in low areas and cracks. [R25] | Avoid keeping shallow cracks and deep puddles wet for the same time. [R25] |
| Drying | **missing**. The wash and ground marks do not track a drying state (`game/src/rain.ts:27`, `game/src/scenes/world.ts:3744`). | Let cracks dry before deeper puddles. [R25] | Gloss and diffuse darkening should fade at different rates. [R25] |
| Runoff and roof drips | **missing**. The rain system picks ground marks. No roof or wall runoff was found (`game/src/scenes/world.ts:3150`). | Use surface curvature to guide drips down walls. [R11] | Rain needs shelter and surface context. [R11] |
| Cloud movement and shadows | **have**. Classic drifts cloud patches and painted has a separate moving cloud shade (`game/src/scenes/world.ts:2307`, `game/src/painted-cloud-shade.ts:101`). | Vary cloud cover and density as the sky changes. [R21] | Avoid letting a cloud or fog pass mask a bad light balance. [R5] |
| Overcast | **partial**. Classic uses an even cloud state for rain or fog. Painted cloud shade reads clock wind and sun height (`game/src/scenes/world.ts:3722`, `game/src/painted.ts:3571`). | Make the clouded sky dimmer than direct sun. [R8] | Check the exposure before adjusting the weather tint. [R5] |
| Weather changes light | **partial**. Rain adds a cool wash on both views by day. Classic fog days lengthen the bank look. Painted fog reads the hour table (`game/src/scenes/world.ts:3725`, `game/src/scenes/world.ts:3744`, `game/src/painted.ts:3305`). | Let heavy rain soften light and give edges a light haze. [R11] | Match the light response to the weather state before piling on effects. [R5] [R11] |
| Weather changes sound | **missing**. The region selects a bed by day or night. The bed list has no rain or wind (`game/src/scenes/world.ts:3770`, `game/src/audio/beds.ts:10`). | Fade in weather bed layers with the state. [R23] | Leave room in the mix for near cues such as steps. [R32] |
| Seasonal and regional climates | **partial**. Region cards choose odds and look. The wind table has a season slot, currently using the default (`kernel/src/reactions.ts:190`, `game/src/wind.ts:4`). | Give a region its own weather and ground look. [R12] [R24] | Avoid a bake for every weather and hour combination. [R12] |
| Weather transitions | **partial**. The weather state is picked per day. Clock effects fade, but no gradual weather-state blend was found (`kernel/src/reactions.ts:171`, `game/src/scenes/world.ts:3744`). | Move cloud cover and weather weight gradually. [R12] [R21] | Fast changes leave weather little time to register. [R12] |

### 4. Wind

| Layer | Loomvale | Practice | Warning |
| --- | --- | --- | --- |
| Wind field and gusts | **have**. The painted hour supplies a shared wind to trees, grass and mist (`game/src/painted.ts:3264`, `game/src/painted.ts:3556`, `game/src/painted.ts:625`). | Use a strong common direction with local swirls. [R6] | Favor clear gusts over costly exact simulation. [R6] |
| Vegetation sway | **have**. Painted uses baked lean frames and grass bend. Classic can use a palette sway pass (`game/src/painted.ts:3579`, `game/src/scenes/world.ts:776`). | Change grass height and sway with exposure. [R27] | Static grass can leave detailed pixel maps flat. [R27] |
| Wind-carried particles | **partial**. Painted banks drift with the gust. Classic smoke and embers drift. Painted hides those particles (`game/src/painted.ts:625`, `game/src/scenes/world.ts:3049`, `game/src/painted.ts:4176`). | Carry leaves over terrain with a simple height lookahead. [R6] | Full collision can cost more than the motion needs. [R6] |
| Cloth response | **missing**. Clothing draws as layers, with no wind input found. The built sway targets vegetation and flagged props (DECISIONS 2026-11-20, 2026-11-02, `game/src/scenes/world.ts:1750`). | Use cheap spring or Verlet motion for cloth. [R6] | Full matrix inversion can spend the frame budget. [R6] |
| Water response to wind | **partial**. Classic sways water dashes with the gust. Painted has its own wave and foam motion. A wind input to those painted waves was not found (`game/src/scenes/world.ts:409`, `game/src/waterstill.ts:201`). | Rain can perturb the water surface. Wind-wave settings are (unsourced). [R3] | Wind-specific water warnings are (unsourced). |

### 5. Living motion

| Layer | Loomvale | Practice | Warning |
| --- | --- | --- | --- |
| Living motion | **partial**. Painted wind and water run. Classic has lite counts on medium. Painted hides classic air effects (`game/src/painted.ts:3557`, `game/src/settings.ts:138`, `game/src/ambient.ts:55`). | Stage motion across depth planes. [R17] | A flat field of equally busy motion obscures the player. [R17] |
| Idle props | **have**. Shared prop frames cycle and fires flicker when motion is enabled (`game/src/scenes/world.ts:2999`, `game/src/scenes/world.ts:3036`). | Give a place small recurring motion, such as a pulsing plant. [R17] | Stage secondary prop motion out of the way of the main subject. [R17] |
| Reactive vegetation | **have**. Painted cover bends away from the figure and eases back (`game/src/painted.ts:3592`). | Let plants react as the player brushes past. [R10] | Keep secondary motion from obscuring the action. [R17] |
| Water flow | **have**. Painted river flow and moving water highlights read from the water layers (`game/src/painted.ts:50`, `game/src/painted.ts:575`). | Give streams movement that shows their direction. [R11] | Avoid expensive reflection and refraction passes where simple 2D effects work. [R45] |
| Water surface ripples | **have**. Painted water animates bands and swells at the surface (`game/src/painted.ts:575`, `game/src/waterstill.ts:201`). | Add localized ripples and moving surface detail. [R3] | Avoid visible repeats in moving surface textures. [R11] |
| Shore foam | **have**. Painted shoreline foam changes width along the moving swell (`game/src/waterstill.ts:201`). | Separate a bank-edge effect from the rest of the water. Foam-specific practice is (unsourced). [R45] | Avoid regular repeats. A foam-specific warning is (unsourced). [R11] |
| Water depth | **have**. Painted still water draws from a depth field and its own ramp (`game/src/waterstill-layers.ts:137`). | Give base water and surface light their own passes. [R45] | Budget refraction before using it to sell depth. [R45] |
| Water reflections | **have**. Painted computes a reflection tint from the hour and draws from the river reflection layer (`game/src/look.ts:205`, `game/src/painted.ts:50`). | Put reflection and gloss in their own controlled layer. [R45] | Reflection and blur have a cost even in 2D. [R45] |
| Waterfall motion | **missing**. The painted water layers run on the river and still water. No waterfall renderer was found (`game/src/painted.ts:1263`, `game/src/waterlayers.ts:7`). | Make flowing water show its direction. Waterfall motion settings are (unsourced). [R11] | Budget costly water effects such as reflection and refraction. [R45] |
| Underwater caustics | **missing**. Painted water uses depth colour, foam and surface highlights. No caustic light pattern on submerged ground was found (`game/src/waterstill.ts:138`, `game/src/waterlayers.ts:7`). | Cast moving light patterns onto shallow bottoms. [R29] | Budget reflection and refraction effects early in 2D. [R45] |
| Dust and motes | **partial**. Classic has day motes, shaft dust and ground-colour steps. Painted hides the classic particles (`game/src/scenes/world.ts:2194`, `game/src/scenes/world.ts:3503`, `game/src/painted.ts:4176`). | Use soft dust motion to give a quiet scene depth. [R27] [R72] | Keep the foreground clear of competing motion. [R17] |
| Pollen | **missing**. The air list has generic motes. No pollen source or timing was found (`game/src/ambient.ts:23`). | Pollen-specific practice is (unsourced). | Pollen-specific warnings are (unsourced). |
| Leaves | **partial**. Classic has drifting leaves in groves. Painted idles the emitter (`game/src/scenes/world.ts:3197`, `game/src/painted.ts:4176`). | Let loose leaves show wind direction. [R6] | Keep the particle path clear without a full solver. [R6] |
| Fireflies | **partial**. Classic changes to fireflies at night. Painted hides them (`game/src/scenes/world.ts:3758`, `game/src/painted.ts:4176`). | Use a few lights near a night focal point. [R72] [R74] | Keep moving accents behind the main focus. [R17] |
| Embers | **partial**. Classic caps and drifts fire embers. Painted idles the particles (`game/src/ambient.ts:49`, `game/src/scenes/world.ts:3049`, `game/src/painted.ts:4176`). | Ember-specific budgets are (unsourced). | Ember-specific warnings are (unsourced). |
| Smoke | **partial**. Classic has local smoke and a chimney cue. Painted hides those effects (`game/src/scenes/world.ts:3049`, `game/src/scenes/world.ts:3689`, `game/src/painted.ts:4176`). | Let haze or smoke divide depth planes. [R3] [R17] | Keep the main silhouette legible through it. [R17] |
| Sparkle and glints | **partial**. Painted has water glints. Classic find glints are hidden there (`game/src/painted.ts:575`, `game/src/ambient.ts:37`, `game/src/painted.ts:4176`). | Use small specular glints on the surface that owns them. [R1] [R45] | Read the base lighting before applying broad glow. [R5] |
| Birds | **partial**. Classic shows flyovers and startled flocks. Painted hides those sprites. Synth bird calls remain (`game/src/scenes/world.ts:3211`, `game/src/scenes/world.ts:3263`, `game/src/audio/ambience.ts:73`, `game/src/painted.ts:4176`). | Pair bird movement with occasional calls. [R4] [R75] | Stage background creatures away from the main read. [R17] |
| Insects | **partial**. Classic shows meadow butterflies and plays night insects. Painted hides the butterfly emitter (`game/src/scenes/world.ts:3194`, `game/src/audio/ambience.ts:116`, `game/src/painted.ts:4176`). | Use small insect sounds as part of a place bed. [R35] | Avoid a conspicuously repeated bed. [R4] |
| Creature idle and locomotion | **have**. The scene draws animals from the kernel's local world, with walk and idle clips (`game/src/scenes/world.ts:734`, `kernel/src/wild/valley.ts:148`, `schema/src/index.ts:2094`). | Give background creatures time and room to be watched. [R30] | Keep secondary creatures from competing with the focal plane. [R17] |
| Creature reactions | **partial**. The animal step responds to what is nearby. The clip format has walk and idle only (`kernel/src/wild/valley.ts:148`, `schema/src/index.ts:2094`). | Let the world startle nearby animals. [R6] | Stage visible reaction motion around the player's focus. [R17] |
| Ambient NPCs and idle life | **partial**. Placed NPCs blink, breathe and speak. No ambient crowd bed was found (`game/src/scenes/world.ts:1890`, `game/src/scenes/world.ts:3013`, `game/src/audio/beds.ts:10`). | Place faint camp sounds to suggest life beyond the frame. Visual idle schedules are (unsourced). [R31] | Leave space for the focal action. Crowd-specific limits are (unsourced). [R17] |

### 6. Sound beds and spot sounds

| Layer | Loomvale | Practice | Warning |
| --- | --- | --- | --- |
| Sound | **partial**. The game runs procedural beds and one-shots. Weather audio and room acoustics are gaps (`game/src/audio/index.ts:52`, `game/src/audio/beds.ts:10`, `game/src/audio/heard.ts:95`). | Mix beds and one-shots together from the first sound. [R9] | Leaving the whole mix until the end costs time and clarity. [R9] |
| Environmental ambience beds | **have**. Day birds and night insects sit over world beds with soft transitions (`game/src/audio/ambience.ts:14`, `game/src/audio/ambience.ts:73`, `game/src/audio/ambience.ts:116`). | Start with a place's quiet floor, then add characteristic sounds. [R4] | Keep a quiet bed under the gaps. [R35] |
| Abstract ambience beds | **have**. Dread near the ruins and prowl near a threat sit on the ambience bus (`game/src/soundscape.ts:86`, `game/src/scenes/world.ts:3610`, `game/src/audio/beds.ts:10`). | Use an abstract layer to carry emotion under the place sound. [R4] | Keep the mix clear enough for a sound to have a purpose. [R9] |
| Regional beds and transitions | **partial**. Place cards choose from two hour beds. Nearby fire and river get their own layers (`game/src/scenes/world.ts:3557`, `game/src/scenes/world.ts:3770`). | Crossfade beds across regional boundaries. [R23] [R38] | Hard cuts expose the seam. [R34] |
| Spatial sound and attenuation | **have**. Spot gain drops with distance, with stereo pan and an offscreen low-pass (`game/src/audio/spatial.ts:4`, `game/src/audio/heard.ts:77`, `game/src/audio/sfx.ts:33`). | Let sound lose level and detail as the listener moves away. [R31] | Protect key dialogue from excessive filtering. [R9] |
| Spot sounds | **have**. The game has short cues and a local fire crackle (`game/src/audio/sfx.ts:4`, `game/src/soundscape.ts:96`). | Scatter occasional spot sounds over a steady bed. [R4] | Avoid cues that repeat so often they dominate the mix. [R4] [R9] |
| Footsteps by surface | **partial**. A generic step cue plays on events such as a hop. Walking picks dust by ground tag, with no audio selector (`game/src/audio/sfx.ts:74`, `game/src/scenes/world.ts:3404`, `game/src/scenes/world.ts:4619`). | Play brief foley keyed to the material underfoot. [R38] [R33] [R34] | Keep the step short and leave it room in the mix. [R34] [R32] |
| Weather beds and spot sounds | **missing**. The four local beds and one-shot list have no rain, wind or thunder (`game/src/audio/beds.ts:10`, `game/src/audio/sfx.ts:4`). | Blend rain and wind with the region and its current weather. [R23] | Avoid swallowing nearby footsteps with the weather bed. [R32] |
| Reverb by space | **missing**. Runtime sound uses gain, pan and filters. No reverb zone or room response was found (`game/src/audio/index.ts:52`, `game/src/audio/sfx.ts:33`). | Give tight rooms and open spaces distinct tails. [R31] [R53] | Set priorities when zones overlap and fade the tails. [R31] [R34] |
| Obstruction | **missing**. The one-shot filter reads offscreen state. It does not check an intervening object (`game/src/audio/heard.ts:95`). | Muffle direct sound behind an object while keeping its tail. [R4] | Keep important dialogue intelligible. [R9] |
| Acoustic occlusion | **missing**. Attenuation reads distance or offscreen state. No wall check for sound was found (`game/src/audio/heard.ts:95`, `game/src/soundscape.ts:62`). | Filter both the signal and tail across a wall. [R4] | Avoid physically exact muting that loses a useful cue. [R9] |
| Acoustic rooms and portals | **missing**. Place beds use distance and zone hints. No doors or windows route sound (`game/src/soundscape.ts:62`). | Connect rooms so sound comes through the nearest opening. [R4] | Make room priorities explicit where listening zones overlap. [R31] |
| Listener perspective | **have**. Positions are mixed from the player's location (`game/src/scenes/world.ts:3557`, `game/src/soundscape.ts:62`). | Set ambience balance from where the listener stands. [R4] | Avoid snapping the microphone perspective on every visual cut. [R9] |

### 7. Music

| Layer | Loomvale | Practice | Warning |
| --- | --- | --- | --- |
| Adaptive music | **partial**. Valley, night and chase tracks crossfade. Live stem changes were not found (`game/src/scenes/world.ts:4120`, `game/src/audio/player.ts:46`). | Change tracks or add stems as tension changes. [R36] [R38] | Check that layered stems share a compatible harmony. [R38] |
| In-world music | **missing**. The track selector follows hour and chase. No positioned performer or in-world music handoff was found (`game/src/scenes/world.ts:4120`, `game/src/audio/beds.ts:10`). | Hand off between an audible world source and the score. [R36] | Keep continuity across the handoff. [R35] |
| Silence | **documented, not built**. G26 allows quiet. The runtime song selector always picks a track in play (`docs/design/GAME_RULES.md:275`, `game/src/scenes/world.ts:4120`). | Leave stretches without score while the place stays audible. [R39] [R40] | Avoid taking the entire soundscape to dead silence. [R35] |
| Dynamic range and ducking | **partial**. Music ducks under a jingle. Authored quiet sections with scene-specific mix dynamics were not found (`game/src/audio/player.ts:83`, `game/src/scenes/world.ts:4120`). | Keep quiet detail and loud beats far enough apart to feel distinct. [R9] [R39] | Continuous loud music dulls the effect of peaks. [R38] [R41] |
| Stingers | **have**. Level, quest and found jingles play over a ducked score (`game/src/audio/songs.ts:117`, `game/src/audio/player.ts:83`). | Use brief musical accents for moments that deserve them. [R37] | Overuse and poor levels make accents intrusive. [R86] |
| Score instrumentation | **documented, not built**. The sampled default is decided. Runtime voices are pulse, wave and noise (DECISIONS 2026-10-30, `game/src/audio/songs.ts:5`, `game/src/audio/synth.ts:129`). | Use orchestration and instrumental changes to support scene state. [R36] | Keep the resulting music from filling every quiet space. [R39] |

### 8. Time of day and night

| Layer | Loomvale | Practice | Warning |
| --- | --- | --- | --- |
| Day, night and grade | **partial**. Day, sunset and evening have fitted grades. Late night takes the engine's light. The latest owner verdicts leave the fits open (`game/src/painted-light.json:1324`, `game/src/painted-light.json:1656`, DECISIONS 2026-11-30). | Use distinct lighting states for the same space. [R20] [R24] | Lock the light before relying on the grade. [R5] |
| Day clock | **have**. A 20-minute configured cycle maps to the in-world clock (`content/core/params.json:171`, `kernel/src/state.ts:1046`). | Give the hours time to register. [R12] | A fast clock can rush dawn, dusk and rain. [R67] |
| Lighting by hour | **have**. Painted interpolates its hourly rows and updates sun and fill from the minute (`game/src/painted-table.ts:45`, `game/src/painted.ts:3260`). | Change scene light over the cycle and key it to the sky. [R20] [R87] | Unlocked auto exposure can make the same effect vary wildly across hours. [R5] |
| Colour temperature by hour | **have**. Hour rows change sun, ambient and shadow colour in RGB (`game/src/painted-light.json:1354`, `game/src/painted.ts:3270`). | Use warm shelter and cooler exterior night tones. [R2] | Avoid a cold gray wash that removes the contrast. [R8] |
| Exposure and adaptation | **have**. The 2D equivalent is explicit sun and ambient levels keyed to the clock. The grade reads the same hour (`game/src/painted.ts:3261`, `game/src/scenes/world.ts:2433`). | Anchor the scene's exposure before fine tuning. [R5] | Unclamped adaptation can make night read as daylight. [R8] |
| Emissive readability across hours | **partial**. Lit windows and lamps are gated by hour. No general emissive compensation for bright and dark hours was found (`game/src/light.ts:319`, `game/src/light-layer.ts:119`). | Keep a flame or magical light legible over both day and night. [R42] | Unlocked exposure can make one effect disappear by day and blow out at night. [R5] [R42] |
| Night readability | **partial**. Classic has a local readability floor and lit pools. Painted has hour darkness and a held pool. Evening and night still need an owner eye (`game/src/light-layer.ts:113`, `game/src/scenes/world.ts:4153`, DECISIONS 2026-11-29). | Keep useful foreground pools visible on a dark backdrop. [R43] | Avoid lifting the whole map to recover one dark detail. [R8] |

### 9. Colour grade and post processing

| Layer | Loomvale | Practice | Warning |
| --- | --- | --- | --- |
| Frame colour grade | **have**. Painted applies a matrix, gamma, contrast, saturation and hue bands. The latest result still needs owner review (`game/src/grade-shader.ts:135`, `game/src/scenes/world.ts:2411`, DECISIONS 2026-11-30). | Set the grade after lighting to unify a scene. [R5] | An early colour pass can mask exposure problems. [R5] |
| Look-up tables (LUTs) | **partial**. Fitted grade parameters blend by hour. No colour LUT is applied (`game/src/grade-shader.ts:85`, `tools/src/light/grade-fit.ts:1`). | Keep one coherent grade workflow across displays. [R44] [R92] | Avoid letting a look correction stand in for exposure. [R5] |
| Tone mapping | **partial**. Painted shapes values with gamma and an S-curve. The 3D door uses ACES. A 2D HDR display transform was not found (`game/src/grade-shader.ts:135`, `game/src/play3d/world3d.ts:296`). | Tune the dark end of the curve before grading a dark room. [R8] [R93] | Watch for lifted shadows or crushed dark detail. [R8] [R17] |
| Bloom | **partial**. Painted has local pools and edge or halo glow. A bright-pass bloom filter was not found (`game/src/painted.ts:3922`, `game/src/painted-pool.ts:141`, `game/src/scenes/world.ts:2397`). | Reserve a soft glow for bright focal areas. [R1] [R5] | Wide blur and bloom can be expensive in 2D. [R45] |
| Vignette | **have**. A dark frame favours the edges by day and closes in at night (`game/src/light.ts:264`, `game/src/scenes/world.ts:2453`). | Use a soft edge to support a focused view. [R1] | Heavy post work can mask a weak base light. [R5] |
| Depth of field | **missing**. Foreground concealment is handled by a local see-through mask. No live near or far blur was found (`game/src/painted.ts:3983`, `game/src/scenes/world.ts:2397`). | Use restrained near and far blur for a staged miniature look. [R1] | Blur is expensive in 2D. [R45] |
| Film grain | **missing**. No film grain pass was found in the camera filter stack (`game/src/scenes/world.ts:2397`). | Use a controlled grain when the look calls for it. [R5] | Screen-fixed patterns can swim against moving art. [R1] |
| Lens flare | **missing**. No lens flare is wired in the camera filter stack (`game/src/scenes/world.ts:2397`). | Use flare for a deliberate, stylized light event. [R5] | Get exposure right before adding a lens effect. [R5] |
| Chromatic aberration | **missing**. No channel offset is wired in the camera filter stack (`game/src/scenes/world.ts:2397`). | Treat colour fringing as an authored lens effect. [R5] | Do post work after the basic lighting is set. [R5] |
| Dither | **have**. Classic fog has a dithered edge and local light pools use ordered steps (`game/src/scenes/world.ts:2031`, `game/src/light.ts:310`). | Anchor a pattern so it moves with the intended frame or surface. [R1] | Screen-space dithering can swim as the view moves. [R1] |
| Local post effects and halftones | **partial**. A soft grade lift follows the player. No zone halftone pass was found (`game/src/grade-shader.ts:50`, `game/src/scenes/world.ts:2433`). | Let a local volume change the effect for a particular area. [R15] | Check pattern stability with a moving camera. [R1] |
| Colour script | **partial**. The painted hour targets form a short palette sequence. No multi-act colour script was found (DECISIONS 2026-11-29, `game/src/painted-light.json:1281`). | Change the palette with the emotional arc. Formal production steps are (unsourced). [R56] [R98] | Choose colours for the scene's mood. A formal script-specific warning is (unsourced). [R56] |

### 10. Camera feel

| Layer | Loomvale | Practice | Warning |
| --- | --- | --- | --- |
| Framing | **have**. The camera follows the figure, stays inside the map and picks a painted zoom for the screen (`game/src/scenes/world.ts:770`, `game/src/scenes/world.ts:2564`, `game/src/scenes/world.ts:5183`). | Frame a visible destination on one screen where it helps orientation. [R24] | Avoid showing every focal object at once. [R17] |
| Follow and transitions | **have**. Standard play follows the figure. Special framing can lerp and restores normal follow (`game/src/scenes/world.ts:2564`, `game/src/scenes/world.ts:5257`, `game/src/scenes/world.ts:5293`). | Stage the frame for the subject and destination. [R24] [R46] | Keep audio perspective steady at cuts. [R9] |
| Camera shake | **have**. Short jolts accent actions such as splitting stone (`game/src/scenes/world.ts:4476`, `game/src/scenes/world.ts:4542`). | Put small action-driven shake on its own layer. [R46] | Shake decay limits for a top-down pixel camera are (unsourced). |
| Field of view and 2D crop | **have**. 2D uses framed zoom and a clamped map. The 3D door sets perspective FOV by orientation (`game/src/scenes/world.ts:772`, `game/src/scenes/world.ts:5183`, `game/src/play3d/world3d.ts:262`). | Match the visible area to the motion and what the player needs to read. [R24] [R47] | A wide moving VR view can hurt comfort. A 2D angle limit is (unsourced). [R47] |
| Depth cues | **have**. Foot-based sorting, shadow, height and a local see-through mask separate objects from the figure (`game/src/painted-depth.ts:36`, `game/src/painted.ts:3882`, `game/src/painted.ts:3983`). | Stage near, middle and far objects with distinct values and silhouettes. [R17] | Avoid mixing all focal props on one visual plane. [R17] |
| Parallax staging | **partial**. Painted uses layered occlusion and fog. No scenery parallax was found in the top-down view (`game/src/painted.ts:54`, `game/src/painted.ts:644`). | Use separate planes where their motion helps read depth. [R16] | A composition with competing planes can lose its main subject. [R17] |

### 11. UI restraint

| Layer | Loomvale | Practice | Warning |
| --- | --- | --- | --- |
| HUD restraint | **have**. Health and quest hints are conditional, and the map starts closed (`game/src/ui/ui.ts:81`, `game/src/ui/ui.ts:370`, DECISIONS 2026-11-29). | Let in-world cues carry some of the HUD's work. [R6] [R7] | Keep a usable readout when the world cue is unclear. [R48] |
| Diegetic UI | **partial**. The classic view uses signs and find light. The HUD still supplies health, quests and map access (`game/src/scenes/world.ts:3657`, `game/src/ui/ui.ts:370`). | Put information in the world when the player can read it there. [R48] | A hard-to-read world widget also breaks immersion. [R48] |
| Environmental wayfinding | **partial**. Paths, signs and a maze landmark peek exist. Some classic glow cues are hidden on painted (`content/core/map.json:656`, `game/src/peek.ts:65`, `game/src/painted.ts:4176`). | Let gaps, landmarks and bright routes guide the eye. [R110] [R7] | Keep the route cue distinct from secondary detail. [R7] [R17] |
| Spatial feedback | **have**. Classic bird lifts and other spot cues attach to a tile. Painted retains world-space aim and foe feedback (`game/src/scenes/world.ts:3258`, `game/src/scenes/world.ts:4734`, `game/src/scenes/world.ts:765`). | Give feedback a world source where it makes sense. [R52] | Preserve a readable signal when a diegetic cue is faint. [R48] |
| UI sound restraint | **have**. Player-only cues and gain and batching rules limit small sounds (`game/src/audio/sfx.ts:22`, `game/src/audio/heard.ts:30`, `game/src/audio/heard.ts:74`). | Keep world sound and head-locked UI cues distinct. [R52] | Avoid loud or frequent musical UI accents. [R52] |

### 12. Space, shape and palette

| Layer | Loomvale | Practice | Warning |
| --- | --- | --- | --- |
| Spatial architecture | **have**. The map defines town, paths, banks and gates. The plan check measures winding paths (`content/core/map.json:154`, `content/core/map.json:656`, `tools/src/mapplan.ts:77`). | Make the layout clear before polishing it with light. [R13] | Early finish work is wasted if the geometry changes. [R13] |
| Scale | **have**. The kit checks drawn scale and painted figures use calibrated camera zoom (`tools/src/kit/scale.ts:1`, `game/src/contact.ts:82`). | Use emptiness and a clear focal object to convey scale. [R54] | Avoid crowding the foreground with equally prominent shapes. [R17] |
| Silhouette | **have**. The painted figure gets a sun-side edge and local see-through against tall scenery (`game/src/painted.ts:3718`, `game/src/painted.ts:3983`). | Lock a character's silhouette early and separate it from its backdrop. [R99] [R13] | A busy backdrop can swallow the silhouette. [R17] |
| Readable shapes | **have**. Foot lines put the right part of a prop in front, and the figure is locally revealed behind it (`game/src/painted-depth.ts:36`, `game/src/painted.ts:3983`). | Keep a readable main contour and group secondary forms. [R99] [R17] | Avoid overlaying several large shapes on the same focal plane. [R17] |
| Negative space | **partial**. The map sets open meadow, water and town spaces. The approved grove and things layer supply composition evidence. The final camera view has no clear-space check found (`content/core/map.json:246`, `content/core/map.json:306`, DECISIONS 2026-12-01). | Put empty space where it helps pace attention. [R54] | Foreground clutter can bury the focal silhouette. [R17] |
| Density of detail | **partial**. The painted things layer sets place-specific detail. The map distinguishes built town and open land. The player's view still needs a read (DECISIONS 2026-12-01, `content/core/map.json:306`, `content/core/map.json:328`). | Make domestic and exposed places differ in prop density. [R53] | Excess foreground detail competes with the main subject. [R17] |
| Spatial contrast | **have**. The plan puts the bridge, town shelf and descent on different kinds of space (`content/core/map.json:328`, `content/core/map.json:546`, `content/core/map.json:656`). | Sequence tight and open spaces for a change in mood. [R53] | Plan the route before adding fine detail. [R13] |
| Tonal contrast | **have**. Painted sets different daylight and night values. Pools keep warmth local (`game/src/painted-light.json:1212`, `game/src/painted-light.json:1656`, `game/src/painted-pool.ts:141`). | Put warm refuge and cool outside space near enough to feel the change. [R53] | Keep shadow detail and protect the bright focal spot. [R17] [R5] |
| Acoustic contrast | **partial**. River and ruin beds differ. No contrasting room treatments were found (`game/src/soundscape.ts:74`, `game/src/soundscape.ts:86`). | Change tails and bed character as the space changes. [R53] | Let the previous bed tail off at transitions. [R34] |
| Landmarks | **have**. The map places the bridge and gates. The maze has a landmark reader (`content/core/map.json:2893`, `content/core/map.json:2969`, `game/src/peek.ts:65`). | Put distinct shapes at route decisions and in distant views. [R110] [R55] | Keep competing focal shapes out of the same view. [R17] |
| Environmental storytelling and clue order | **have**. Finds and the bridge glint are placed in specific map slots (`content/core/map.json:2637`, `content/core/quests/glint-by-the-bridge.json:1`). | Reveal character clues, event clues and payoffs along the route. [R53] | Giving all clues at once flattens their effect. [R53] |
| Signature palette | **have**. The kit uses checked shared ramps. The painted valley follows its approved material colours and day targets (`tools/src/kit/palette.ts:1`, DECISIONS 2026-11-29, 2026-12-01). | Draw a palette from concept art and restrict its ramps. [R56] [R99] | Highly saturated base colours can starve bounce or bury a focal hue. [R2] [R56] |
| Albedo and material consistency | **partial**. Painted has colour and relief inputs. No calibrated physical albedo limits were found for its painted pieces (`game/src/painted.ts:4356`, DECISIONS 2026-12-01). | Keep base colour consistent and gloss separate. [R2] [R45] | Very dark diffuse colours mute reflected light. [R2] |

## 3. Reference comparisons

The owner's closest-game clip column keeps the 23.11 observations. The game columns use `no source found`
where Run 2 gives no source for the layer. `(breakdown)` marks third-party analysis.

| Layer | Path of Exile 2 | The owner's closest-game clip | Stardew Valley | Eastward | Hyper Light Drifter |
| --- | --- | --- | --- | --- | --- |
| Light and shadow | Radiance Cascades updates indirect light on the same frame. [P1] | Day: no hard sun shadow, the dark comes from canopy mass and the ground under the trees. Night: one warm torch pool, the rest near black | Held lanterns light the player and window glows have their own emitters. [S27] [S9] | Painted 2D sprites sit under 3D lights and simulated ambient occlusion. [E6] [E37] | no source found |
| Fog and air | no source found | Day: air clear but muted. Swamp: low dark air over black water | no source found | no source found | no source found |
| Weather | no source found | Not shown in the stills | Rain keeps farmhouse lights on and gives the room a moodier look. [S9] | no source found | no source found |
| Living motion | A rebuilt water system and GPU-simulated skill particles. [P15] [P4] | A bear and wolves, dense tufts and flowers, lily pads, glowing marks on the wolves | Flowing water and seagulls animate the beach. Townsfolk follow schedules. [S32] [S31] [S30] | Moving scenery and lively characters fill the decaying streets. [E6] | no source found |
| Sound | Recorded physical sounds for effects, including a face dipped in water. [P16] [P2] | Not available from stills | Seasonal outdoor tracks leave room for ambient sound between songs. [S5] | The score uses a mix of modern and retro sounds with simple, clear melodies. [E36] | A stethoscope recording gives a dark hallway its background sound. The score shifts in intensity. [H43] [H7] |
| Day, night and grade | Tone mapping works across linear and gamma spaces (breakdown). [P21] | Day: olive, low contrast. Night: near black outside the torch pool | Winter darkens an hour earlier and interiors fade to night over two hours. [S9] | LUT textures soften the colours, with a blurred CRT filter for a retro look. [E6] | The hand-picked palette mixes bright neon and muted hues. [H41] [H7] |

### 1. Light and shadow

| Layer | Path of Exile 2 | Stardew Valley | Eastward | Hyper Light Drifter |
| --- | --- | --- | --- | --- |
| Direct light | no source found | no source found | no source found | no source found |
| Ambient light | no source found | no source found | no source found | no source found |
| Cast shadows | Real-time shadow rendering features in the engine talk. [P1] | no source found | no source found | no source found |
| Contact shadows | no source found | no source found | Simulated screen-space ambient occlusion adds local shade to the pixel art. [E6] | no source found |
| Light pools | no source found | Held lanterns and window emitters give local light at night. [S27] [S9] | no source found | no source found |
| Dappled shade | no source found | no source found | no source found | no source found |
| Bounce light | Radiance Cascades computes indirect light each frame. [P1] | no source found | no source found | no source found |
| Rim light | no source found | no source found | no source found | no source found |
| Wayfinding light | Rogers favours reading the world over widening light radius for the minimap. [P22] | no source found | no source found | no source found |
| Gameplay light | Skill light appears and disappears on the frame of the effect. [P1] | no source found | no source found | no source found |
| Sprite relief and normal maps | no source found | no source found | no source found | no source found |
| Material gloss and shine | no source found | no source found | no source found | no source found |

### 2. Fog and air depth

| Layer | Path of Exile 2 | Stardew Valley | Eastward | Hyper Light Drifter |
| --- | --- | --- | --- | --- |
| Distance haze | no source found | no source found | no source found | no source found |
| Height fog | no source found | no source found | no source found | no source found |
| Local fog and fog cards | no source found | no source found | no source found | no source found |
| Volumetric light in fog | no source found | no source found | no source found | no source found |
| God rays | no source found | no source found | no source found | no source found |
| Aerial perspective | no source found | no source found | no source found | no source found |

### 3. Weather

| Layer | Path of Exile 2 | Stardew Valley | Eastward | Hyper Light Drifter |
| --- | --- | --- | --- | --- |
| Rain streaks | no source found | no source found | no source found | no source found |
| Rain landings and splashes | no source found | no source found | no source found | no source found |
| Storms | no source found | Occasional thunder cracks punctuate the rain loop (breakdown). [S10] | no source found | no source found |
| Snow | no source found | no source found | no source found | no source found |
| Wetness | no source found | no source found | no source found | no source found |
| Material porosity | no source found | no source found | no source found | no source found |
| Puddles | no source found | no source found | no source found | no source found |
| Drying | no source found | no source found | no source found | no source found |
| Runoff and roof drips | no source found | no source found | no source found | no source found |
| Cloud movement and shadows | no source found | no source found | no source found | no source found |
| Overcast | no source found | no source found | no source found | no source found |
| Weather changes light | no source found | The farmhouse takes a moodier tone with lights on all day in rain. [S9] | no source found | no source found |
| Weather changes sound | no source found | A looping rain bed signals rain, with occasional thunder (breakdown). [S10] | no source found | no source found |
| Seasonal and regional climates | no source found | no source found | no source found | no source found |
| Weather transitions | no source found | no source found | no source found | no source found |

### 4. Wind

| Layer | Path of Exile 2 | Stardew Valley | Eastward | Hyper Light Drifter |
| --- | --- | --- | --- | --- |
| Wind field and gusts | no source found | no source found | no source found | no source found |
| Vegetation sway | no source found | no source found | no source found | no source found |
| Wind-carried particles | no source found | no source found | no source found | no source found |
| Cloth response | no source found | no source found | no source found | no source found |
| Water response to wind | no source found | no source found | no source found | no source found |

### 5. Living motion

| Layer | Path of Exile 2 | Stardew Valley | Eastward | Hyper Light Drifter |
| --- | --- | --- | --- | --- |
| Idle props | no source found | no source found | Moving environmental elements enliven densely dressed scenes. [E6] | no source found |
| Reactive vegetation | no source found | no source found | no source found | no source found |
| Water flow | no source found | Barone redrew the beach with flowing water. [S32] [S31] | no source found | no source found |
| Water surface ripples | no source found | no source found | no source found | no source found |
| Shore foam | no source found | no source found | no source found | no source found |
| Water depth | no source found | no source found | no source found | no source found |
| Water reflections | no source found | no source found | no source found | no source found |
| Waterfall motion | no source found | no source found | no source found | no source found |
| Underwater caustics | no source found | no source found | no source found | no source found |
| Dust and motes | no source found | no source found | no source found | no source found |
| Pollen | no source found | no source found | no source found | no source found |
| Leaves | no source found | no source found | no source found | no source found |
| Fireflies | no source found | no source found | no source found | no source found |
| Embers | no source found | no source found | no source found | no source found |
| Smoke | no source found | no source found | no source found | no source found |
| Sparkle and glints | no source found | no source found | no source found | no source found |
| Birds | no source found | Seagulls give the beach ambient life. [S32] [S31] | no source found | no source found |
| Insects | Ambient cockroaches are GPU-rendered, per an interview summary. [P12] | no source found | no source found | no source found |
| Creature idle and locomotion | no source found | no source found | no source found | no source found |
| Creature reactions | no source found | no source found | no source found | no source found |
| Ambient NPCs and idle life | no source found | Over 30 townsfolk follow schedules. Children and farm pets add life. [S30] [S28] | Pixpil fills decaying urban spaces with lively characters. [E6] | no source found |

### 6. Sound beds and spot sounds

| Layer | Path of Exile 2 | Stardew Valley | Eastward | Hyper Light Drifter |
| --- | --- | --- | --- | --- |
| Environmental ambience beds | no source found | Seasonal outdoor ambience takes over between tracks. [S5] | no source found | no source found |
| Abstract ambience beds | no source found | no source found | no source found | A stethoscope recording of the sound designer's bloodstream underpins a dark hallway. [H43] [H8] |
| Regional beds and transitions | no source found | no source found | no source found | no source found |
| Spatial sound and attenuation | no source found | no source found | no source found | no source found |
| Spot sounds | Physical foley and dedicated skill sound design give effects their sound. [P16] [P17] | no source found | no source found | Weapon effects layer high and low stems. A processed pig squeal becomes a boss scream. [H43] [H8] |
| Footsteps by surface | no source found | no source found | no source found | no source found |
| Weather beds and spot sounds | no source found | A short rain sample loops under occasional thunder cracks (breakdown). [S10] | no source found | no source found |
| Reverb by space | no source found | no source found | no source found | no source found |
| Obstruction | no source found | no source found | no source found | no source found |
| Acoustic occlusion | no source found | no source found | no source found | no source found |
| Acoustic rooms and portals | no source found | no source found | no source found | no source found |
| Listener perspective | no source found | no source found | no source found | no source found |

### 7. Music

| Layer | Path of Exile 2 | Stardew Valley | Eastward | Hyper Light Drifter |
| --- | --- | --- | --- | --- |
| Adaptive music | no source found | Outdoor tracks change with the season, with separate festival and underground music. [S5] | no source found | no source found |
| In-world music | no source found | no source found | no source found | no source found |
| Silence | no source found | Outdoor songs leave gaps for the ambient soundscape. [S5] | no source found | no source found |
| Dynamic range and ducking | no source found | no source found | no source found | no source found |
| Stingers | no source found | no source found | no source found | no source found |
| Score instrumentation | Act One mixes folk, tribal and industrial sounds. [P19] | Barone built instruments and sequenced seasonal themes in Reason. [S5] | Corelitz mixes modern and retro sounds in simple arrangements. [E36] | Disasterpeace dropped cassette recording after layers drifted out of sync and distorted. [H43] [H8] |

### 8. Time of day and night

| Layer | Path of Exile 2 | Stardew Valley | Eastward | Hyper Light Drifter |
| --- | --- | --- | --- | --- |
| Day clock | no source found | no source found | no source found | no source found |
| Lighting by hour | no source found | Indoors, light fades from day to night over two hours. Winter darkens earlier. [S9] | no source found | no source found |
| Colour temperature by hour | no source found | no source found | no source found | no source found |
| Exposure and adaptation | no source found | no source found | no source found | no source found |
| Emissive readability across hours | no source found | Window glows use dedicated emitters, and TVs and Winter Star trees light up at night. [S9] | no source found | no source found |
| Night readability | no source found | Held lanterns give local light and town lamps come on an hour earlier in 1.6. [S27] [S9] | no source found | no source found |

### 9. Colour grade and post processing

| Layer | Path of Exile 2 | Stardew Valley | Eastward | Hyper Light Drifter |
| --- | --- | --- | --- | --- |
| Frame colour grade | no source found | no source found | LUT textures soften the overall colour. [E6] | no source found |
| Look-up tables (LUTs) | no source found | no source found | The custom MOAI renderer uses LUT textures to soften colours. [E6] | no source found |
| Tone mapping | The rendering talk notes describe mapping in linear and gamma spaces (breakdown). [P21] | no source found | no source found | no source found |
| Bloom | no source found | no source found | no source found | no source found |
| Vignette | no source found | no source found | no source found | no source found |
| Depth of field | no source found | no source found | no source found | no source found |
| Film grain | no source found | no source found | no source found | no source found |
| Lens flare | no source found | no source found | no source found | no source found |
| Chromatic aberration | no source found | no source found | no source found | no source found |
| Dither | no source found | no source found | no source found | no source found |
| Local post effects and halftones | no source found | no source found | no source found | no source found |
| Colour script | no source found | no source found | no source found | no source found |

### 10. Camera feel

| Layer | Path of Exile 2 | Stardew Valley | Eastward | Hyper Light Drifter |
| --- | --- | --- | --- | --- |
| Framing | A fixed isometric view sets how much texture detail the player can see. [P3] | no source found | no source found | no source found |
| Follow and transitions | no source found | no source found | no source found | no source found |
| Camera shake | no source found | no source found | no source found | no source found |
| Field of view and 2D crop | The fixed isometric camera rules out a closer zoom. [P3] | no source found | no source found | no source found |
| Depth cues | The engine talk shows contact parallax for surface depth. [P1] | no source found | Staircases lead behind buildings while keeping the player in view. [E38] | Top-down floor tiles, oblique blocks and side-on figures share the frame (breakdown). [H45] |
| Parallax staging | no source found | no source found | no source found | no source found |

### 11. UI restraint

| Layer | Path of Exile 2 | Stardew Valley | Eastward | Hyper Light Drifter |
| --- | --- | --- | --- | --- |
| HUD restraint | no source found | A quiet quest log lets players ignore quests without penalty. [S30] | no source found | Wordless menus and cutscenes keep text off those screens. [H46] [H7] |
| Diegetic UI | no source found | no source found | no source found | A companion drone handles inventory and points out secrets (breakdown). [H42] |
| Environmental wayfinding | Rogers asks players to read cues in the world. [P22] | no source found | Staircases guide players behind buildings without hiding them. [E38] | The companion drone points out hidden things (breakdown). [H42] |
| Spatial feedback | no source found | no source found | no source found | The companion drone points to secrets in the world (breakdown). [H42] |
| UI sound restraint | no source found | no source found | no source found | no source found |

### 12. Space, shape and palette

| Layer | Path of Exile 2 | Stardew Valley | Eastward | Hyper Light Drifter |
| --- | --- | --- | --- | --- |
| Spatial architecture | no source found | no source found | Staircases route paths behind buildings without obscuring the player. [E38] | no source found |
| Scale | no source found | no source found | no source found | no source found |
| Silhouette | no source found | no source found | no source found | no source found |
| Readable shapes | no source found | no source found | no source found | no source found |
| Negative space | no source found | no source found | no source found | no source found |
| Density of detail | no source found | no source found | Pixpil packs decaying urban spaces with small objects and movement. [E6] | no source found |
| Spatial contrast | Corrupted Ogham and the colourful markets of Utzaal get distinct looks. [P11] | no source found | no source found | no source found |
| Tonal contrast | no source found | no source found | no source found | no source found |
| Acoustic contrast | no source found | no source found | no source found | no source found |
| Landmarks | no source found | no source found | no source found | no source found |
| Environmental storytelling and clue order | no source found | Players inspect objects such as letters on desks to learn about the place. [S30] | no source found | Art and wordless cutscenes tell the story. [H7] [H41] |
| Signature palette | no source found | no source found | Soft colours and warm lighting evoke 1990s Japanese animation. [E6] [E35] | Preston mixes bright, neon and muted colours in native 480p pixel art. [H7] [H41] |
| Albedo and material consistency | no source found | no source found | no source found | no source found |

## 4. Proposed close order

| Order | Proposal | Why a player would notice | State |
|---|---|---|---|
| 1 | Tune ground contact and daylight contrast. Check the figure, tree bases, walls and canopy gaps at noon and golden hour. Keep the existing hourly shadows and judge their shape and strength. | Grounding and clear silhouettes show in every step, even under a clear sky. | OPEN |
| 2 | Give selected painted materials their own shine. Compare the roof, stone and river edge against the daylight and golden-hour targets. | A few material highlights can make those surfaces read distinctly without lifting the whole frame. | OPEN |
| 3 | Walk the approach to the bridge and town at the normal zoom. Check that landmarks, open space and the path still read through the canopy and haze. | A player sees where to go before they study the individual effects. | OPEN |
| 4 | Tune evening fog density and the town pools, then refit the evening grade. Review the wild night with its held light as its own frame. | The first walk home at dusk needs readable shelter and a clear figure. | OPEN |
| 5 | Restore a small set of painted air accents at 64 px scale. Try leaves and dust in daytime, birds above the route and a few fireflies after dark. | A little motion at different depths is visible on a normal walk. | OPEN |
| 6 | Give walks surface sounds and test a quiet music stretch over the river or grove bed. | A change of ground and a change of place are heard on the first walk. | OPEN |
| 7 | Pair occasional painted rain streaks and ground marks with a soft weather bed. Keep the owner's rain wash and the fire rule. | The first rainy visit should feel distinct by eye and ear. | OPEN |
| 8 | Check creature alert and flee poses, then try small idle cues near town. | A nearby reaction makes the place feel alive when the player approaches. | OPEN |
| 9 | Compare the decided sampled score with the running synth and check the handoff into dusk and chase. | Instrument colour matters once the beds, transitions and quiet stretches can be heard. | OPEN |

## 5. Decisions and open checks

- Keep the bright clear day (2026-11-22 and 2026-11-29). The 2026-11-30 verdict leaves day and sunset as "needs work" and
  rejects the evening samples. Six river light rows are still marked as untuned. Their visible impact is OPEN.
- Keep the wild dark and light the town locally (2026-10-18). The night can use the hour table while its colour grade stays
  off. The owner review of a complete night frame is OPEN.
- Weather never changes a fire's burn (2026-10-19). Keep the chosen rain wash (2026-11-29). The code leaves the wash visible
  by day and hides the painted streaks and landing emitters. A forced-rain frame on the target phone preset is OPEN.
- The painted air cut stays in effect until air art exists at the rich scale (2026-11-30). The perspective lean trial for
  trees was refused on the same date. The existing wind sway is a separate effect.
- Judge the painted look at the medium preset selected by Auto on the charter's mid phone. Medium runs classic motion at
  lite counts. Painted wind and water have their own path. The 3D door uses its own fog, perspective and tone mapper when
  relevant (`game/src/play3d/scenery.ts:739`, `game/src/play3d/world3d.ts:262`, `game/src/play3d/world3d.ts:296`).

## 6. Links by layer and game

### Light and shadow

- [R5] media.gdcvault.com Recalibrating our Limits - Lighting on Ratchet and Clank: Rift Apart
- [R2] scribd.com Crysis 3 Lighting Techniques Explained - PDF - Texture Mapping
- [R57] gamedeveloper.com Simple Lighting Techniques Used in HyperFast - Game Developer
- [R7] book.leveldesignbook.com Lighting - The Level Design Book
- [R8] skills-hub.ai Scenario Unreal Lighting Rendering - Skills Hub
- [R17] 80.lv Lighting, Mood & Composition in Environments - 80 Level
- [R43] gamedeveloper.com Where Colour meets Design - Colour Palettes and Game Design
- [R13] scribd.com Lighting Techniques for Game Levels - PDF - Scribd
- [R12] media.gdcvault.com Scalable Real-time Global Illumination for Large Scenes - GDC Vault
- [R14] gamedeveloper.com Insights from a Year-Long Study on 2D-Normal Map Generators
- [R45] media.gdcvault.com Advanced Visual Effects in 2D Games - GDC Vault

### Fog and air depth

- [R5] media.gdcvault.com Recalibrating our Limits - Lighting on Ratchet and Clank: Rift Apart
- [R1] csarko.sh Stylized shader looks: how games build a visual identity
- [R17] 80.lv Lighting, Mood & Composition in Environments - 80 Level
- [R8] skills-hub.ai Scenario Unreal Lighting Rendering - Skills Hub
- [R20] media.gdcvault.com Tech Art Daniel van Leeuwen - GDC Vault
- [R3] bartwronski.com Assassin's Creed 4: Black Flag - Bart Wronski
- [R58] naughtydog.com Naughty Dog at SIGGRAPH 2020

### Weather

- [R3] bartwronski.com Assassin's Creed 4: Black Flag - Bart Wronski
- [R23] gdcvault.com Designing a Scalable Ambience System for 'Ghost of Tsushima'
- [R12] media.gdcvault.com Scalable Real-time Global Illumination for Large Scenes - GDC Vault
- [R11] fxguide.com Game environments - Part B: rain - fxguide
- [R21] gdcvault.com Realistic Real-Time Sky Dome Rendering in 'Gran Turismo 7'
- [R24] unrealengine.com Octopath Traveler II builds a bigger, bolder world in its stunning HD
- [R25] seblagarde.wordpress.com Water drop 1 - Observe rainy world - Sébastien Lagarde
- [R22] scribd.com Dynamic Weather System in Far Cry 6 - PDF - Scribd
- [R5] media.gdcvault.com Recalibrating our Limits - Lighting on Ratchet and Clank: Rift Apart
- [R8] skills-hub.ai Scenario Unreal Lighting Rendering - Skills Hub
- [R32] github.com Sound design for first-person AI walks - where to source ... - GitHub

### Wind

- [R6] gamedeveloper.com Using vorticles to simulate wind in Ghost of Tsushima
- [R27] apartment507.com Untold Stories of Octopath Traveler Development - Apartment 507
- [R3] bartwronski.com Assassin's Creed 4: Black Flag - Bart Wronski

### Living motion

- [R17] 80.lv Lighting, Mood & Composition in Environments - 80 Level
- [R10] media.gdcvault.com simulating wind in ghost of tsushima - GDC Vault
- [R11] fxguide.com Game environments - Part B: rain - fxguide
- [R45] media.gdcvault.com Advanced Visual Effects in 2D Games - GDC Vault
- [R3] bartwronski.com Assassin's Creed 4: Black Flag - Bart Wronski
- [R29] 80.lv How to Build Atmospheric Lighthouse Scene with Custom Modular Set
- [R27] apartment507.com Untold Stories of Octopath Traveler Development - Apartment 507
- [R72] gamedeveloper.com Creating a sense of magical realism through in-game lighting
- [R6] gamedeveloper.com Using vorticles to simulate wind in Ghost of Tsushima
- [R74] 80.lv The Tree of Life: Creating an Organic Scene in UE4 & SpeedTree
- [R1] csarko.sh Stylized shader looks: how games build a visual identity
- [R5] media.gdcvault.com Recalibrating our Limits - Lighting on Ratchet and Clank: Rift Apart
- [R4] gameaudiolearning.com How To Make Ambiences For Games - Game Audio Learning Portal
- [R75] uploadvr.com The 6 Most Important VR Experiences At GDC - UploadVR
- [R35] dokumen.pub The Game Audio Strategy Guide: A Practical Course 1138498335
- [R30] gamedeveloper.com Take It All In: Imbuing Video Games With a Potent Atmosphere
- [R31] gamedeveloper.com The Next Big Steps In Game Sound Design - Game Developer

### Sound beds and spot sounds

- [R9] audiogang.org The Mix in The Last of Us - Game Audio Network Guild
- [R4] gameaudiolearning.com How To Make Ambiences For Games - Game Audio Learning Portal
- [R35] dokumen.pub The Game Audio Strategy Guide: A Practical Course 1138498335
- [R23] gdcvault.com Designing a Scalable Ambience System for 'Ghost of Tsushima'
- [R38] diva-portal.org Adaptive Mood Audio - DiVA portal
- [R34] gameanalytics.com Our 9 Sound Design Tips to Improve your Game's Audio
- [R31] gamedeveloper.com The Next Big Steps In Game Sound Design - Game Developer
- [R33] asoundeffect.com Crafting Captivating Game Audio for 'Ghost of Yōtei' - A Sound Effect
- [R32] github.com Sound design for first-person AI walks - where to source ... - GitHub
- [R53] altheragames.com Environmental Storytelling in Horror Game Design - Althera Games

### Music

- [R36] media.gdcvault.com Season 1' 4 games in 4 years Audio Systems for Narrative Horror
- [R38] diva-portal.org Adaptive Mood Audio - DiVA portal
- [R35] dokumen.pub The Game Audio Strategy Guide: A Practical Course 1138498335
- [R39] scribd.com Game Music Toolbox: Composition Techniques - PDF - Scribd
- [R40] pitchbends.webflow.io INSIDE Sound Design: Game Audio Deep Dive - Pitchbends
- [R9] audiogang.org The Mix in The Last of Us - Game Audio Network Guild
- [R41] reddit.com What were the moments in gaming where a games Audio design
- [R37] asoundeffect.com Game Audio Explained: How Sound For Games Is Made
- [R86] api.pageplace.de The Game Audio Tutorial

### Time of day and night

- [R20] media.gdcvault.com Tech Art Daniel van Leeuwen - GDC Vault
- [R24] unrealengine.com Octopath Traveler II builds a bigger, bolder world in its stunning HD
- [R5] media.gdcvault.com Recalibrating our Limits - Lighting on Ratchet and Clank: Rift Apart
- [R12] media.gdcvault.com Scalable Real-time Global Illumination for Large Scenes - GDC Vault
- [R67] reddit.com Dynamic Weather Systems are one of the coolest things in game
- [R87] slideshare.net Lighting the City of Glass - PPTX - Slideshare
- [R2] scribd.com Crysis 3 Lighting Techniques Explained - PDF - Texture Mapping
- [R8] skills-hub.ai Scenario Unreal Lighting Rendering - Skills Hub
- [R42] dev.to Balancing Physically Accurate Lighting and Symbolic VFX in Unreal
- [R43] gamedeveloper.com Where Colour meets Design - Colour Palettes and Game Design

### Colour grade and post processing

- [R5] media.gdcvault.com Recalibrating our Limits - Lighting on Ratchet and Clank: Rift Apart
- [R44] media.gdcvault.com Not-So-Little Light: Bringing Destiny 2 to HDR Displays - GDC Vault
- [R92] gdcvault.com High Dynamic Range Color Grading and Display in Frostbite
- [R8] skills-hub.ai Scenario Unreal Lighting Rendering - Skills Hub
- [R93] youtube.com Lighting, Atmosphere, and Tonemapping in Ghost of Tsushima
- [R17] 80.lv Lighting, Mood & Composition in Environments - 80 Level
- [R1] csarko.sh Stylized shader looks: how games build a visual identity
- [R45] media.gdcvault.com Advanced Visual Effects in 2D Games - GDC Vault
- [R15] media.gdcvault.com Toon Rendering in Hi-Fi RUSH - GDC Vault
- [R56] media.gdcvault.com Building an Environment to tell a Story - Robert Briscoe - GDC Vault
- [R98] media.gdcvault.com Game Narrative Review - GDC Vault

### Camera feel

- [R24] unrealengine.com Octopath Traveler II builds a bigger, bolder world in its stunning HD
- [R17] 80.lv Lighting, Mood & Composition in Environments - 80 Level
- [R46] gdcvault.com The Cameras of Uncharted 3 - GDC Vault
- [R9] audiogang.org The Mix in The Last of Us - Game Audio Network Guild
- [R47] media.gdcvault.com Rob Jagnow, Software Engineer Google Daydream ... - GDC Vault
- [R16] reddit.com What's your actual pipeline for an Octopath/Triangle Strategy-style

### UI restraint

- [R6] gamedeveloper.com Using vorticles to simulate wind in Ghost of Tsushima
- [R7] book.leveldesignbook.com Lighting - The Level Design Book
- [R48] gdcvault.com Cutting Apart The Diegetic Interface of 'Hardspace: Shipbreaker'
- [R110] scribd.com 【GDC分享】如何用关卡布局自然地引导玩家DShaver GDC - Scribd
- [R17] 80.lv Lighting, Mood & Composition in Environments - 80 Level
- [R52] scribd.com Leading with Sound Practices in Video Game Development - Scribd

### Space, shape and palette

- [R13] scribd.com Lighting Techniques for Game Levels - PDF - Scribd
- [R54] gdcvault.com The Importance of Nothing: Using Negative Space in Level Design
- [R17] 80.lv Lighting, Mood & Composition in Environments - 80 Level
- [R99] media.gdcvault.com Hi everyone, welcome to the Technical Artists Boot Camp at
- [R53] altheragames.com Environmental Storytelling in Horror Game Design - Althera Games
- [R5] media.gdcvault.com Recalibrating our Limits - Lighting on Ratchet and Clank: Rift Apart
- [R34] gameanalytics.com Our 9 Sound Design Tips to Improve your Game's Audio
- [R110] scribd.com 【GDC分享】如何用关卡布局自然地引导玩家DShaver GDC - Scribd
- [R55] medium.com Finding The Look of Open Game Environments - by 80Level - Medium
- [R56] media.gdcvault.com Building an Environment to tell a Story - Robert Briscoe - GDC Vault
- [R2] scribd.com Crysis 3 Lighting Techniques Explained - PDF - Texture Mapping
- [R45] media.gdcvault.com Advanced Visual Effects in 2D Games - GDC Vault

[R1]: https://csarko.sh/research/stylized-shader-looks
[R2]: https://www.scribd.com/document/178086497/GDCE-2013-Shining-the-Light-on-Crysis-3
[R3]: https://bartwronski.com/wp-content/uploads/2014/05/assassin_s-creed-4-digital-dragons-2014-no_notes.pdf
[R4]: https://www.gameaudiolearning.com/knowledgebase/how-to-make-ambiences-for-games
[R5]: https://media.gdcvault.com/GDC+2022/Speaker+Slides/RecalibratingOurLimits_Mullen_Brian.pdf
[R6]: https://www.gamedeveloper.com/design/using-vorticles-to-simulate-wind-in-i-ghost-of-tsushima-i-
[R7]: https://book.leveldesignbook.com/process/lighting
[R8]: https://skills-hub.ai/skills/scenario-labs-skills-scenario-unreal-lighting-rendering
[R9]: https://www.audiogang.org/the-mix-in-the-last-of-us/
[R10]: https://media.gdcvault.com/GDC+2021/Rockenbeck-Bill-Blowing+from+the+West.pdf
[R11]: https://www.fxguide.com/fxfeatured/game-environments-partb/
[R12]: https://media.gdcvault.com/gdc2019/presentations/Yudintsev_Anton_Scalable_Realtime_Global.pdf
[R13]: https://www.scribd.com/document/655730114/GDC-2018-Level-Design-Workshop-How-To-Light-A-Level-speaker-notes
[R14]: https://www.gamedeveloper.com/art/inefficient-or-unexplored-insights-from-a-year-long-study-on-2d-normal-map-generators
[R15]: https://media.gdcvault.com/gdc2024/Slides/GDC+slide+presentations/Tanaka_Kosuke_3D_Toon_Rendering.pdf
[R16]: https://www.reddit.com/r/aigamedev/comments/1xgxrw0/whats_your_actual_pipeline_for_an/
[R17]: https://80.lv/articles/lighting-mood-composition-in-environments
[R20]: https://media.gdcvault.com/GDC+2021/GDC_Presentation.pdf
[R21]: https://www.gdcvault.com/play/1029434/Advanced-Graphics-Summit-Realistic-Real
[R22]: https://www.scribd.com/document/579302694/Gdc22-Farcry6-SimulatingTropicalWeather-Weick-Colin-Zhou-Emily
[R23]: https://www.gdcvault.com/play/1026976/Big-World-Small-Team-Designing
[R24]: https://www.unrealengine.com/developer-interviews/octopath-traveler-ii-builds-a-bigger-bolder-world-in-its-stunning-hd-2d-style
[R25]: https://seblagarde.wordpress.com/2012/12/10/observe-rainy-world/
[R27]: https://www.apartment507.com/blogs/japan-gaming/untold-stories-of-octopath-traveler-development-surpassing-the-deified-pixel-art
[R29]: https://80.lv/articles/how-to-build-an-atmospheric-stylized-lighthouse-scene-with-a-custom-modular-set
[R30]: https://www.gamedeveloper.com/design/take-it-all-in-imbuing-video-games-with-a-potent-atmosphere
[R31]: https://www.gamedeveloper.com/audio/the-next-big-steps-in-game-sound-design
[R32]: https://github.com/orgs/community/discussions/214276
[R33]: https://www.asoundeffect.com/ghost-of-yotei-game-audio/
[R34]: https://www.gameanalytics.com/blog/9-sound-design-tips-to-improve-your-games-audio
[R35]: https://dokumen.pub/the-game-audio-strategy-guide-a-practical-course-1138498335-9781138498334.html
[R36]: https://media.gdcvault.com/gdc2023/Slides/Dark+Pictures+Season+1+4+games+in+4+years+Audio+Systems+for+Narrative+Horror.pdf
[R37]: https://www.asoundeffect.com/gameaudioexplained/
[R38]: https://www.diva-portal.org/smash/get/diva2:830164/FULLTEXT01.pdf
[R39]: https://www.scribd.com/document/787324182/The-Game-Music-Toolbox
[R40]: https://pitchbends.webflow.io/posts/inside-game-sound-design
[R41]: https://www.reddit.com/r/gaming/comments/1dvaqbq/what_were_the_moments_in_gaming_where_a_games/
[R42]: https://dev.to/taku25/balancing-physically-accurate-lighting-and-symbolic-vfx-in-unreal-engine-3fn3
[R43]: https://www.gamedeveloper.com/design/where-colour-meets-design-colour-palettes-and-game-design
[R44]: https://media.gdcvault.com/gdc2019/presentations/Todisco_Kevin_Not-So-Little.pdf
[R45]: https://media.gdcvault.com/gdc2015/presentations/ViktorLidholt_Advanced_Visual_Effects_in_2D_Games.pdf
[R46]: https://gdcvault.com/play/1015933/The-Cameras-of-Uncharted
[R47]: https://media.gdcvault.com/vrdc2016/Jagnow_Rob_50_Lessons_Learned.pdf
[R48]: https://gdcvault.com/play/1027036/Cutting-Apart-The-Diegetic-Interface
[R52]: https://www.scribd.com/document/616500927/Leading-with-Sound-Proactive-Sound-Practices-in-Video-Game-Development-Rob-Bridgett
[R53]: https://altheragames.com/en/blog/environmental-storytelling-horror-games
[R54]: https://gdcvault.com/play/1020169/The-Importance-of-Nothing-Using
[R55]: https://medium.com/@EightyLevel/finding-the-look-of-open-game-environments-5567d80325c2
[R56]: https://media.gdcvault.com/gdc2012/slides/Missing%20Presentations/Added%20March%2026/RobertBriscoe_VisualArts_EnvArtStory.pdf
[R57]: https://www.gamedeveloper.com/design/simple-lighting-techniques-used-in-hyperfast
[R58]: https://www.naughtydog.com/blog/naughty_dog_at_siggraph_2020
[R67]: https://www.reddit.com/r/patientgamers/comments/ojzfry/dynamic_weather_systems_are_one_of_the_coolest/
[R72]: https://www.gamedeveloper.com/art/creating-a-sense-of-magical-realism-through-in-game-lighting
[R74]: https://80.lv/articles/the-tree-of-life-creating-an-organic-scene-in-ue4-speedtree
[R75]: https://www.uploadvr.com/the-6-most-important-vr-experiences-at-gdc/
[R86]: https://api.pageplace.de/preview/DT0400.9781136127021_A23812740/preview-9781136127021_A23812740.pdf
[R87]: https://www.slideshare.net/slideshow/lighting-the-city-of-glass/60383382
[R92]: https://gdcvault.com/play/1024466/High-Dynamic-Range-Color-Grading
[R93]: https://www.youtube.com/watch?v=GOee6lcEbWg
[R98]: https://media.gdcvault.com/gdc2013/GameNarrativeReview/Glenn%20Winters_JourneyNarrativeReviewFinal_GJW.pdf
[R99]: https://media.gdcvault.com/gdc2012/slides/1_Visual%20Arts%20Track/Pletcher_Adam_Technical_Artist_Bootcamp.pdf
[R110]: https://www.scribd.com/document/1008000659/GDC%E5%88%86%E4%BA%AB-%E5%A6%82%E4%BD%95%E7%94%A8%E5%85%B3%E5%8D%A1%E5%B8%83%E5%B1%80%E8%87%AA%E7%84%B6%E5%9C%B0%E5%BC%95%E5%AF%BC%E7%8E%A9%E5%AE%B6-DShaver-GDC-1

### Run 2 links by game

#### Path of Exile 2

- [P1] ExileCon 2023 - Rendering Path of Exile 2 (Alexander Sannikov)
- [P15] ExileCon 2023 Rendering Presentation Forum Thread
- [P13] Radiance Cascades Wiki
- [P14] Radiance Cascades Academic Paper (DiVA Portal)
- [P4] OutputLag Coverage of Sannikov's ExileCon 2026 Engine Talk
- [P12] Alexander Sannikov Russian Interview Summary (Reddit)
- [P21] Developer Notes on ExileCon 2023 Rendering Talk
- [P23] ExileCon Engine Talk Community Summary (Reddit)
- [P16] ExileCon 2023 - Sound Design and Music of Path of Exile 2 (Kane Bennett & Kamil Orman-Janowski)
- [P17] ExileCon 2023 Sound Design and Music Forum Post
- [P18] Kane Bennett Audio Interview & Skill Sound Design Reference
- [P2] MMOBomb Coverage of ExileCon 2023 Sound Design Talk
- [P19] GamingAudioNews Interview with Kamil Orman-Janowski
- [P20] Maxroll ExileCon 2023 Wrapup
- [P3] Scene Gamers Interview with Jonathan Rogers on Fixed Camera Optimization
- [P22] Jonathan Rogers on Light Radius and UI
- [P11] Path of Exile 2 Environment Art Showcase

#### Stardew Valley

- [S27] ConcernedApe - Night, Lighting, and Lanterns
- [S9] Stardew Valley 1.6 Update Full Changelog
- [S26] Stardew Valley Media / Patch Changelog Archive
- [S32] Stardew Valley Mini Dev Update #8
- [S31] Stardew Valley Dev Update #10
- [S29] Stardew Valley Dev Update #15 Archive
- [S5] Stardew Valley Dev Update #16
- [S28] Stardew Valley Dev Update #25
- [S30] Stardew Valley Dev Update #29
- [S24] Road to the IGF: ConcernedApe's Stardew Valley (Game Developer)
- [S25] The Guardian Interview with Eric Barone
- [S34] IGN 10th Anniversary ConcernedApe Interview
- [S33] The Sounds of Stardew Valley (with Eric Barone)
- [S10] MyZenZone Acoustic Breakdown of Stardew Valley's Rain Sounds

#### Eastward

- [E6] 80.lv Feature - Eastward: Charming Chinese Pixel Art Adventure
- [E35] Siliconera - Eastward Made to Resemble '90s Japanese Animation
- [E37] Chucklefish Blog - Introducing Eastward by Pixpil
- [E39] Eastward Official Media Page
- [E36] Road to the IGF: Pixpil's Eastward (Game Developer)
- [E38] Game Developer Interview with Tommo Zhou
- [E40] Red Bull Interview with Pixpil

#### Hyper Light Drifter

- [H43] GDC 2017 - The Sound and Music of Hyper Light Drifter (Akash Thakkar & Disasterpeace)
- [H8] Designing Sound - GDC 2017 Takeaways (Sound and Music of Hyper Light Drifter)
- [H44] Game Developer - Composing the Music and Sound of Hyper Light Drifter
- [H41] Road to the IGF: Heart Machine's Hyper Light Drifter (Game Developer)
- [H7] GamingBolt Interview with Alex Preston
- [H46] Gamereactor Interview (Referencing Teddy Dief's "A Menu Without Words")
- [H42] Visual Storytelling of Hyper Light Drifter (Citing Alex Preston in The Guardian)
- [H45] Three.js Forum Visual Perspective Breakdown

[P1]: https://www.youtube.com/watch?v=ShiFEvlzbew
[P15]: https://www.pathofexile.com/forum/view-thread/3447463
[P13]: https://radiance.wiki/
[P14]: https://www.diva-portal.org/smash/get/diva2:2007296/FULLTEXT01.pdf
[P4]: https://outputlag.com/news/path-of-exile-2s-lighting-algorithm-ended-up-in-a-solar-physics-paper/
[P12]: https://www.reddit.com/r/PathOfExile2/comments/19epj9n/interview_with_ggg_alexander_russian/
[P21]: https://www.lfzxb.top/poe-developer-notes/
[P23]: https://www.reddit.com/r/PathOfExile2/comments/1xqieur/the_engine_talk_at_exilecon_made_me_appreciate/
[P16]: https://www.youtube.com/watch?v=zflIzQYLFA0
[P17]: https://www.pathofexile.com/forum/view-thread/3446061
[P18]: https://www.youtube.com/watch?v=c6gHGsxjyfI
[P2]: https://www.mmobomb.com/news/path-of-exile-2-sound-design-includes-one-dev-putting-his-face-bowl-of-water
[P19]: https://gamingaudionews.com/2020/04/23/path-of-exile-2-composer-on-soundtrack-direction-inspiration/
[P20]: https://maxroll.gg/poe/news/exilecon-wrapup-new-guides-and-expansion
[P3]: https://www.scenegamers.com/en/artikel/path-of-exile-2-kamera-trick-spart-30-gb-speicherplatz.html
[P22]: https://m.youtube.com/shorts/0wugQOwHTKg
[P11]: https://www.pathofexile.com/forum/view-thread/3786417
[S27]: https://www.youtube.com/watch?v=W5o1IPU4XBA
[S9]: https://www.stardewvalley.net/stardew-valley-1-6-update-full-changelog/
[S26]: https://www.stardewvalley.net/category/media/
[S32]: https://www.stardewvalley.net/mini-dev-update-8/
[S31]: https://www.stardewvalley.net/dev-update-10/
[S29]: https://www.stardewvalley.net/category/media/featured/page/2/
[S5]: https://www.stardewvalley.net/dev-update-16/
[S28]: https://www.stardewvalley.net/dev-update-25/
[S30]: https://www.stardewvalley.net/dev-update-29/
[S24]: https://www.gamedeveloper.com/design/road-to-the-igf-concernedape-s-i-stardew-valley-i-
[S25]: https://www.theguardian.com/culture/2022/dec/16/stardew-valley-eric-barone-interview-soundtrack-seasons-high-scores
[S34]: https://www.ign.com/articles/stardew-valley-turns-10-the-big-concernedape-interview
[S33]: https://www.youtube.com/watch?v=ipxnN2HKcNs
[S10]: https://myzenzone.app/blog/stardew-valley-s-rain-sounds-explained-and-why-people-fall-asleep-to-t
[E6]: https://80.lv/articles/eastward-charming-chinese-pixel-art-adventure
[E35]: https://www.siliconera.com/eastward-is-being-made-to-resemble-90s-japanese-animation/
[E37]: https://chucklefish.org/blog/introducing-eastward-by-pixpil/
[E39]: https://eastwardgame.com/media/
[E36]: https://www.gamedeveloper.com/business/road-to-the-igf-pixpil-s-i-eastward-i-
[E38]: https://www.gamedeveloper.com/art/eastward-s-creators-share-insights-on-making-pixel-art-adventures
[E40]: https://www.redbull.com/int-en/eastward-interview
[H43]: https://www.youtube.com/watch?v=k1b9xKRC74E
[H8]: https://designingsound.org/2017/03/13/gdc-takeaways-be-the-change/
[H44]: https://www.gamedeveloper.com/audio/video-composing-the-music-and-sound-of-i-hyper-light-drifter-i-
[H41]: https://www.gamedeveloper.com/design/road-to-the-igf-heart-machine-s-i-hyper-light-drifter-i-
[H7]: https://gamingbolt.com/hyper-light-drifter-interview-everything-you-need-to-know-about-heart-machines-2d-action-rpg
[H46]: https://www.youtube.com/watch?v=xkF6Rz3E2DM
[H42]: https://medium.com/@channelthecuz/the-visual-storytelling-of-hyper-light-drifter-c29570c4be4a
[H45]: https://discourse.threejs.org/t/what-camera-settings-are-these/52979
