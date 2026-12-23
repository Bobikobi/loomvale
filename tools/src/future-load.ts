/**
 * The `future-load` measuring scene: a frame that already carries the load the game has not yet got (the owner, 21.12.2026: "we have not added clothes, hunting, skills, moves,
 * animations yet - there will be a lot more"; track public #1646). It is a measure only: the page code below is run by the recorder (settleScene in feel-scenes.ts) on a scene that
 * asks for it, in the page it has opened, and nothing of it is in `game/src`, so the live game never carries it.
 *
 * What it puts on the town square in the rain (the scene's own query), round the place she stands:
 *   - 50 person figures walking circuits, each a copy of a sprite the game already draws (hers and the town's people: their own sheets, their own scale and origin). In the LAYERED
 *     variant each figure also carries 3 overlay sprites of its own sheet at its place and depth: stand-in outfits (hat, coat, boots), so a layered outfit is priced as 3 more quads a person.
 *   - 20 wild creatures moving, each a copy of a creature sheet's frame the bundle already holds, walking and turning.
 *   - the skill and fire effects firing: the effect layer's own hit spark, critical hit and landing dust, and its moments (a dodge, a guard, a hurt, a level) played on the figures
 *     on a fixed rhythm, and three camp fire loops lit.
 *   - with `&plants=N` in the page query (default 0, so every other run is as it was), N standing plants: stand-in pieces, each a copy of one of a few small kit pictures the game already
 *     holds, drawn as ordinary lit sprites at their foot depth. They stand for the plants the valley will get (bushes, heather, tufts, flower clusters): the gate of the speed desk is that
 *     300 of them add at most 5 draws a frame to the same scene without them (`&plants=300` against none). A lane that builds the real thing is held to the same number, on its own build against develop's where its plants stand: this scene prices the stand-ins only.
 * The BAKED variant draws the same figures with the outfit baked into one picture per figure: no overlay sprites (a baked sheet is one quad a person). The bake itself is a one-off at
 * load, off the frame, and is not in this scene; what the variants price against each other is the layers a frame draws. `?crowd=baked` in the page query picks it (feel-split's
 * variants carry a `query`); the default is layered.
 *
 * What it does NOT price, so the report says so: the simulation of 50 people and 20 animals (their decisions, their paths), the lighting of each figure as a body at night (the scene
 * is a day in the rain), and the sheets' own texture memory (the copies share the sheets the game loaded). It is the draw side of the crowd.
 *
 * No random call: a figure's circuit is a fixed function of its number, so two builds walk the same crowd (the stepped clock of the counter gate also seeds Math.random, but
 * nothing here asks it).
 */

/** Person figures walking. */
export const FUTURE_PEOPLE = 50;
/** Wild creatures moving. */
export const FUTURE_CREATURES = 20;
/** The overlay sprites a figure carries in the layered variant: its outfit as layers. */
export const FUTURE_OUTFIT_LAYERS = 3;
/** Camp fire loops lit. */
export const FUTURE_FIRES = 3;
/** Stand-in plants in the plants variant (`&plants=300`). */
export const FUTURE_PLANTS = 300;
/** The most distinct pictures the stand-in plants use: a few kinds, as the valley will have, each its own texture. */
export const FUTURE_PLANT_KINDS = 4;
/** Frames between two effects firing. */
export const FUTURE_EFFECT_EVERY = 12;

/** The page expression that is true once the crowd stands (the scene's expects read it): the counts it made, for the refusal's sake. */
export const FUTURE_READY = `!!window.__futureLoad && window.__futureLoad.ready === true`;

/** What the page reports back after the setup: the counts it made, and what it had to leave out. */
export interface FutureLoadReport {
  people: number;
  overlays: number;
  creatures: number;
  fires: number;
  variant: 'layered' | 'baked';
  /** stand-in plants put in (0 unless `&plants=N`) and the kit pictures they copy */
  plants: number;
  plantKeys: string[];
  sheets: string[];
  creatureSheets: string[];
  /** what could not be put in (no creature sheet found, no effect layer): empty when the crowd is whole */
  missing: string[];
}

/** The setup, a page expression: builds the crowd, hooks its per-frame update on the world scene, returns the report as JSON. */
export function futureLoadSetup(o: { people?: number; creatures?: number; layers?: number; fires?: number; every?: number } = {}): string {
  const cfg = JSON.stringify({ people: o.people ?? FUTURE_PEOPLE, creatures: o.creatures ?? FUTURE_CREATURES, layers: o.layers ?? FUTURE_OUTFIT_LAYERS, fires: o.fires ?? FUTURE_FIRES, every: o.every ?? FUTURE_EFFECT_EVERY });
  return `(() => {
  const cfg = ${cfg};
  const w = window.__game.world, bundle = window.__game.bundle;
  const baked = new URLSearchParams(location.search).get('crowd') === 'baked';
  const missing = [];
  const plantsWanted = Math.max(0, Math.min(2000, Number(new URLSearchParams(location.search).get('plants')) || 0));
  // a circuit is a fixed function of the figure's number: a small linear generator, no random call
  let seed = 20261221;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const hero = w.player;
  const cx = hero.x, cy = hero.y;
  const unit = Math.max(8, hero.displayHeight || 48);
  // sheets for the people: hers, and every town person's own (each a sprite the world already draws, so its scale and origin are the game's own)
  const sources = [hero, ...(w.people || [])].filter((s) => s && s.texture && s.frame && s.texture.key !== '__MISSING');
  const sheets = [...new Set(sources.map((s) => s.texture.key))];
  // the creatures: sheets of the bundle that carry a creature clip, taken in the bundle's own order, cut to their first frame
  const creatureKeys = Object.entries(bundle.sprites || {}).filter(([k, v]) => v && v.creature_clip && w.textures.exists(k)).map(([k]) => k).sort();
  if (creatureKeys.length === 0) missing.push('no creature sheet in the bundle');
  const figures = [];
  const place = (src, x, y, depthPlus) => {
    const s = w.add.sprite(x, y, src.texture.key, src.frame.name);
    s.setOrigin(src.originX, src.originY).setScale(src.scaleX, src.scaleY).setDepth(y + depthPlus);
    if (src.flipX) s.setFlipX(true);
    // lit as the one it copies is: a lit piece beside an unlit one ends the batch, which the game's own crowd does not do
    if (s.setLighting) s.setLighting(!!src.lighting);
    return s;
  };
  let overlays = 0;
  for (let i = 0; i < cfg.people; i++) {
    const src = sources[i % sources.length];
    const home = { x: cx + (rnd() - 0.5) * unit * 16, y: cy + (rnd() - 0.5) * unit * 9 };
    const f = { kind: 'person', home, r: unit * (0.6 + rnd() * 1.6), w: 0.4 + rnd() * 0.9, ph: rnd() * 6.283, src, body: place(src, home.x, home.y, 0), layers: [] };
    if (!baked) for (let k = 0; k < cfg.layers; k++) { f.layers.push(place(src, home.x, home.y, 0.001 * (k + 1))); overlays++; }
    figures.push(f);
  }
  // stand-in plants: pieces of the kit's own pictures, standing on the ground over the view, lit, at their foot depth. The kinds: one picture of each plant family by name (bush, flowers),
  // then more pictures of those families, then the kit's smallest pieces. They draw from a generator of their own, so the crowd and the creatures walk the same circuits with and without them.
  const plantKeys = [];
  if (plantsWanted > 0) {
    let plantSeed = 20261222;
    const prnd = () => ((plantSeed = (Math.imul(plantSeed, 1664525) + 1013904223) >>> 0) / 4294967296);
    const byKey = (a, b) => (a.k < b.k ? -1 : 1);
    const small = w.textures.getTextureKeys().filter((k) => k.startsWith('core/base-kit:props/') && !/flame|fire|cold|base$|_n$/.test(k)).map((k) => ({ k, h: w.textures.get(k).getSourceImage().height })).filter((e) => e.h >= 6 && e.h <= 96);
    const isPlant = (e) => /bush|shrub|tuft|flower|heather|grass|plant|weed|fern|herb/.test(e.k);
    const named = small.filter(isPlant).sort(byKey);
    const family = (e) => e.k.split('props/')[1].split('_')[0];
    const first = named.filter((e, i) => named.findIndex((o) => family(o) === family(e)) === i);
    const rest = small.filter((e) => !isPlant(e)).sort((a, b) => a.h - b.h || byKey(a, b));
    for (const e of [...first, ...named.filter((o) => !first.includes(o)), ...rest].slice(0, ${FUTURE_PLANT_KINDS})) plantKeys.push(e.k);
    if (plantKeys.length === 0) missing.push('no small kit picture to stand in for a plant');
    for (let i = 0; plantKeys.length > 0 && i < plantsWanted; i++) {
      const key = plantKeys[i % plantKeys.length];
      const x = cx + (prnd() - 0.5) * unit * 16, y = cy + (prnd() - 0.5) * unit * 9;
      const sp = w.add.sprite(x, y, key).setOrigin(0.5, 1).setDepth(y);
      sp.setScale((unit * 0.5) / Math.max(1, sp.height));
      if (sp.setLighting) sp.setLighting(true);
    }
  }
  const animals = [];
  for (let i = 0; i < (creatureKeys.length ? cfg.creatures : 0); i++) {
    const key = creatureKeys[i % creatureKeys.length];
    const tex = w.textures.get(key);
    const frame = tex.getFrameNames ? (tex.getFrameNames()[0] ?? 0) : 0;
    const fr = tex.get(frame);
    const sc = (unit * 0.55) / Math.max(1, fr.height);
    const home = { x: cx + (rnd() - 0.5) * unit * 16, y: cy + (rnd() - 0.5) * unit * 9 };
    const s = w.add.sprite(home.x, home.y, key, frame).setOrigin(0.5, 1).setScale(sc).setDepth(home.y);
    if (s.setLighting) s.setLighting(!!hero.lighting);
    animals.push({ kind: 'animal', home, r: unit * (1 + rnd() * 2.2), w: 0.7 + rnd() * 1.1, ph: rnd() * 6.283, body: s, frames: tex.getFrameNames ? tex.getFrameNames() : [0], key });
  }
  // camp fire loops (the effect layer's own loop, the way the world keeps a lit fire)
  const fx = w.effects;
  const fires = [];
  if (!fx) missing.push('no effect layer on the world');
  else for (let i = 0; i < cfg.fires; i++) {
    const x = cx + (i - 1) * unit * 3.2, y = cy - unit * 1.6;
    const spr = fx.make('campfire', x, y, y);
    if (spr) fires.push({ spr, ph: i * 0.37 });
  }
  if (fx && fires.length < cfg.fires) missing.push('the camp fire effect did not load');
  const MOMENTS = ['dodge', 'guard', 'hurt', 'level', 'foe-hurt', 'hard-landing'];
  const ONE_SHOTS = ['hit-spark', 'crit-hit', 'landing-dust'];
  let n = 0;
  const onUpdate = (time) => {
    const t = time / 1000;
    for (const f of figures) {
      const x = f.home.x + Math.cos(f.ph + t * f.w) * f.r, y = f.home.y + Math.sin(f.ph + t * f.w * 0.8) * f.r * 0.5;
      const bob = Math.abs(Math.sin(t * 6 + f.ph)) * 1.5;
      f.body.setPosition(x, y - bob).setDepth(y);
      if (Math.cos(f.ph + t * f.w) < 0 !== f.body.flipX) f.body.setFlipX(Math.cos(f.ph + t * f.w) < 0);
      for (let k = 0; k < f.layers.length; k++) f.layers[k].setPosition(x, y - bob).setDepth(y + 0.001 * (k + 1)).setFlipX(f.body.flipX);
    }
    for (const a of animals) {
      const x = a.home.x + Math.cos(a.ph + t * a.w) * a.r, y = a.home.y + Math.sin(a.ph + t * a.w * 1.3) * a.r * 0.6;
      a.body.setPosition(x, y).setDepth(y).setFlipX(Math.cos(a.ph + t * a.w) < 0);
      if (a.frames.length > 1) a.body.setFrame(a.frames[Math.floor(t * 8 + a.ph) % a.frames.length]);
    }
    if (fx) {
      for (const fr of fires) fx.loop(fr.spr, 'campfire', time, fr.ph * 1000);
      if (++n % cfg.every === 0) {
        const f = figures[(n / cfg.every) % figures.length | 0] || figures[0];
        if (f) {
          const bx = f.body.x, by = f.body.y;
          if ((n / cfg.every) % 2 === 0) fx.play(ONE_SHOTS[((n / cfg.every) / 2 | 0) % ONE_SHOTS.length], bx, by - unit * 0.5, time);
          else fx.moment(MOMENTS[(((n / cfg.every) - 1) / 2 | 0) % MOMENTS.length], { x: bx, y: by, body: f.body }, time, true);
        }
      }
    }
  };
  w.events.on('update', (time) => onUpdate(time));
  const report = { people: figures.length, overlays, creatures: animals.length, fires: fires.length, variant: baked ? 'baked' : 'layered', plants: plantKeys.length ? plantsWanted : 0, plantKeys, sheets, creatureSheets: [...new Set(animals.map((a) => a.key))], missing, ready: missing.length === 0 && figures.length === cfg.people && overlays === (baked ? 0 : cfg.people * cfg.layers) };
  window.__futureLoad = report;
  return JSON.stringify(report);
})()`;
}
