/**
 * pnpm check | values | bundle
 *
 *   check    validate every content file (schema, references, economy, sprites), NEXT.md's Status lines and the shrink-only lists
 *   values   re-anchor content/values.lock.json (core maintainers only) and print gold per hour of making
 *   lock     re-anchor content/world.lock.json, the opening's legs and pays (G59; only with the owner's yes)
 *   bundle   build game/src/generated/bundle.json, copy the kits for the client and place the painted pictures (painted-store.ts)
 *   credits  write CREDITS.md from the content (--verify: fail when it is stale)
 *   board    write content/board.json, creator points and commits, from the git history
 */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { canonical } from '@game/kernel';
import { readSettings } from './anim/clip';
import { characterCredits } from './anim/sheets';
import { boardIsCurrent, computeBoard, readCommits, readPoints, squashedCommits, writeBoard } from './board';
import { assembleCore, formatIssues, runCheck, runRepoCheck } from './check';
import { LOCK_FILE, REPO_ROOT } from './load';
import { writeLock } from './lock';
import { writeAtlas } from './kit/atlas';
import { edgeCopies } from './kit/own-edge';
import { buildCast, type CastSprite } from './kit/cast-scale';
import { familyOf } from '../../game/src/nodedrawing';
import { formatMaking, makingReport } from './making';
import { PAINTED_CACHE, PAINTED_MANIFESTS, PAINTED_OUT, fetchAll } from './painted-store';
import { buildInventory, checkLine } from './valley-inventory';
import { borrowedLine, readBorrowedWaiting } from './borrowed-pictures';
import { readWaiting, twinLine } from './twins';
import { knownOff, measureRaceSheets, raceHeightLine } from './art/race-height';

const [command, ...args] = process.argv.slice(2);
const json = args.includes('--json');

function check(): ReturnType<typeof runCheck> {
  const result = runRepoCheck();
  if (json) console.log(JSON.stringify({ files: result.files, issues: result.issues, otherGamesSummary: result.otherGamesSummary }, null, 2));
  else {
    console.log(formatIssues(result));
    // one info line, never a failure: what the race height check measured and what it left out
    try {
      console.log(raceHeightLine(measureRaceSheets(), knownOff()));
    } catch (err) {
      console.log(`race heights: not measured (${err instanceof Error ? err.message : String(err)})`);
    }
    // one info line: the twins that still wait for a move or a second drawing (tools/src/twins.ts holds the rule)
    console.log(twinLine(readWaiting(REPO_ROOT)));
    // one info line: the items that still show another item's picture (tools/src/borrowed-pictures.ts holds the rule)
    console.log(borrowedLine(readBorrowedWaiting(REPO_ROOT)));
    // one info line, never a failure: how many things a player meets in the valley are in each art state (docs/design/VALLEY_INVENTORY.md)
    try {
      // as `pnpm valley:inventory` counts it: core content, under the painted base every page mounts
      if (result.assembled.bundle) console.log(checkLine(buildInventory(assembleCore(), { paintedBase: true })));
    } catch (err) {
      console.log(`valley inventory: not counted (${err instanceof Error ? err.message : String(err)})`);
    }
  }
  return result;
}

switch (command) {
  case 'check': {
    const result = check();
    process.exit(result.issues.some((i) => i.level === 'error') ? 1 : 0);
    break;
  }
  case 'values': {
    const { assembled } = runCheck();
    const b = assembled.bundle;
    if (!b) {
      console.error('The content does not assemble; run "pnpm check" first.');
      process.exit(1);
    }
    const sorted = Object.fromEntries(Object.keys(b.values).sort().map((k) => [k, b.values[k]]));
    writeFileSync(LOCK_FILE, `${JSON.stringify({ format: 1, note: 'Value anchor (rule R11). Re-anchored only by core maintainers.', values: sorted }, null, 2)}\n`);
    console.log(`anchored ${Object.keys(sorted).length} values in content/values.lock.json`);
    console.log(`\ngold per hour of making, an average try at the recipe's own level (CR-22):\n${formatMaking(makingReport(b))}`);
    break;
  }
  case 'lock': {
    const b = runCheck().assembled.bundle;
    if (!b) {
      console.error('The content does not assemble; run "pnpm check" first.');
      process.exit(1);
    }
    const lock = writeLock(b);
    const lost = Object.entries(lock.legs).filter(([, leg]) => leg.steps < 0);
    for (const [id, leg] of Object.entries(lock.legs)) console.log(`${id}: ${leg.from} to ${leg.to}, ${leg.steps < 0 ? 'no walk' : `${leg.steps} steps`}`);
    console.log(`anchored ${Object.keys(lock.legs).length} legs and ${Object.keys(lock.pays).length} pays in content/world.lock.json`);
    if (lost.length > 0) {
      console.error(`\n${lost.length} leg(s) cannot be walked: fix the map before committing the lock.`);
      process.exit(1);
    }
    break;
  }
  case 'bundle': {
    const result = runCheck();
    const errors = result.issues.filter((i) => i.level === 'error');
    const b = result.assembled.bundle;
    if (errors.length > 0 || !b) {
      console.log(formatIssues(result));
      console.error('\nNot bundling: fix the errors above.');
      process.exit(1);
    }
    const generated = join(REPO_ROOT, 'game', 'src', 'generated');
    mkdirSync(generated, { recursive: true });
    // canonical() proves the bundle holds integers only before the client sees it
    canonical(b);
    writeFileSync(join(generated, 'bundle.json'), JSON.stringify(b));
    const kitOut = join(REPO_ROOT, 'game', 'public', 'kit');
    rmSync(kitOut, { recursive: true, force: true });
    for (const [kitId, kit] of Object.entries(result.assembled.kits)) {
      cpSync(kit.dir, join(kitOut, kitId), { recursive: true, filter: (src) => !src.endsWith('.json') });
    }
    // the things on the ground wear a thin edge of their own colour, made on the copies before anything reads them (tools/src/kit/own-edge.ts)
    const edged = edgeCopies(b.sprites, join(REPO_ROOT, 'game', 'public'));
    // the boot's sprites in a few sheets beside the loose files (tools/src/kit/atlas.ts)
    const publicDir = join(REPO_ROOT, 'game', 'public');
    const atlas = writeAtlas(b.sprites, publicDir);
    // the painted lands' cast and kit objects at their native sheets (tools/src/kit/cast-scale.ts): the overlay the painted mount lays on the bundle's sprites says only how
    // large each stands (its density); the sheets are the kit's own, so the one atlas above serves both grounds
    const cast = buildCast(b.sprites as unknown as Record<string, CastSprite>, publicDir, (ref) => familyOf(b, ref));
    writeFileSync(join(generated, 'cast-scale.json'), JSON.stringify(cast.overlay));
    console.log(`bundle ${b.tag}: ${Object.keys(b.items).length} items, ${Object.keys(b.instances).length} placed nodes, ${Object.keys(b.sprites).length} sprites`);
    console.log(`own edge: ${edged.pixels} line pixels in ${edged.pictures} pictures`);
    console.log(`kit atlas: ${atlas.files} files in ${atlas.sheets} sheets${atlas.left ? `, ${atlas.left} too big for a sheet (loaded loose)` : ''}`);
    console.log(`cast scale: ${cast.report.sprites} sprites at their native sheets, ${Object.keys(cast.report.cut).length} hand-cut`);
    // the painted lands' pictures beside the page, each verified against its manifest (tools/src/painted-store.ts); a byte that does not match stops the bundle
    try {
      for (const line of await fetchAll({ manifestDir: PAINTED_MANIFESTS, cache: PAINTED_CACHE, out: PAINTED_OUT, store: process.env.PAINTED_STORE, required: process.env.PAINTED_REQUIRED === '1' })) console.log(line);
    } catch (e) {
      console.error(`\nNot bundling the painted pictures: ${e instanceof Error ? e.message : String(e)}`);
      process.exit(1);
    }
    break;
  }
  case 'board': {
    const b = runCheck().assembled.bundle;
    if (!b) {
      console.error('The content does not assemble; run "pnpm check" first.');
      process.exit(1);
    }
    // --base <ref>: the board develop gets once this branch lands on <ref> as one commit (CI passes HEAD^1,
    // the pull request's base); --verify: compare with the committed file instead of writing it
    const baseAt = args.indexOf('--base');
    const base = baseAt >= 0 ? args[baseAt + 1] : undefined;
    if (baseAt >= 0 && (!base || base.startsWith('--'))) {
      console.error('usage: tsx tools/src/cli.ts board [--base <ref>] [--verify]');
      process.exit(2);
    }
    const points = readPoints();
    const board = computeBoard(base ? squashedCommits(base) : readCommits(), b.credits, points);
    if (args.includes('--verify')) {
      if (!boardIsCurrent(board)) {
        console.error(
          base
            ? 'content/board.json is not the board the merged history gives (stale, or edited by hand): git fetch origin && pnpm board --base origin/develop, then commit it.'
            : 'content/board.json is out of date: run "pnpm board" and commit it.',
        );
        process.exit(1);
      }
      console.log('content/board.json is current');
      break;
    }
    writeBoard(board);
    for (const [who, e] of Object.entries(board)) console.log(`${who}: ${e.points} points, ${e.records} records, ${e.commits} commits`);
    break;
  }
  case 'credits': {
    const b = runCheck().assembled.bundle;
    if (!b) {
      console.error('The content does not assemble; run "pnpm check" first.');
      process.exit(1);
    }
    const file = join(REPO_ROOT, 'CREDITS.md');
    const text = creditsText(b.credits);
    if (args.includes('--verify')) {
      if (!existsSync(file) || readFileSync(file, 'utf8') !== text) {
        console.error('CREDITS.md is out of date: run "pnpm credits" and commit it.');
        process.exit(1);
      }
      console.log('CREDITS.md is current');
      break;
    }
    writeFileSync(file, text);
    console.log(`wrote CREDITS.md: ${b.credits.length} files by ${new Set(b.credits.map((c) => c.creator)).size} creators`);
    break;
  }
  default:
    console.error('usage: tsx tools/src/cli.ts check [--json] | values | bundle | board [--base <ref>] [--verify] | credits [--verify]');
    process.exit(2);
}

function creditsText(credits: { title: string; type: string; creator: string; file: string; ai_tools: string[] }[]): string {
  const lines = [
    '# Credits',
    '',
    'Everyone whose work is in the valley. Written by `pnpm credits` from the content files; CI fails when it is stale, so do not edit it by hand.',
    '',
  ];
  const creators = [...new Set(credits.map((c) => c.creator))].sort((a, b) => (a === 'core' ? -1 : b === 'core' ? 1 : a.localeCompare(b)));
  for (const creator of creators) {
    const mine = credits.filter((c) => c.creator === creator).sort((a, b) => a.file.localeCompare(b.file));
    lines.push(`## ${creator === 'core' ? 'The core team' : `[${creator}](https://github.com/${creator})`}`, '');
    for (const c of mine) lines.push(`- ${c.title} (${c.type}) - \`${c.file}\``);
    const tools = [...new Set(mine.flatMap((c) => c.ai_tools))].sort();
    if (tools.length > 0) lines.push('', `AI tools: ${tools.join('; ')}.`);
    lines.push('');
  }
  lines.push(
    '## Characters',
    '',
    'The bodies of the three races, posed and drawn to pixels by `tools/anim` (`pnpm anim sheets`); each line is the credit of the model it starts from.',
    '',
    ...characterCredits(readSettings()),
    '',
    '## Libraries and fonts',
    '',
    '- [Phaser](https://phaser.io) game framework - MIT license.',
    '- [Pixelify Sans](https://github.com/eifetx/Pixelify-Sans) by Stefie Justprince - SIL Open Font License 1.1 (`game/public/fonts/OFL.txt`).',
    '- [Atkinson Hyperlegible Next](https://github.com/googlefonts/atkinson-hyperlegible-next) by the Braille Institute of America - SIL Open Font License 1.1 (`game/public/fonts/atkinson-hyperlegible-next/OFL.txt`).',
    '- [Jersey 15](https://github.com/scfried/soft-type-jersey) by The Soft Type Project Authors - SIL Open Font License 1.1 (`game/public/fonts/jersey-15/OFL.txt`).',
    '',
    '## Music',
    '',
    '- The music by state: our own tunes, played on the [FluidR3_GM](https://github.com/gleitz/midi-js-soundfonts) soundfont by Frank Wen - Creative Commons Attribution 3.0 (`game/public/music/LICENSE.txt`).',
    '',
    '## Sounds',
    '',
    '- The fire: cut from [fire in fireplace close1](https://freesound.org/people/kyles/sounds/454016/) by kyles - CC0 1.0 (`game/public/sounds/LICENSE.txt`).',
    '- The thunder, each cut from its recording: [14May2008ClosestLightningStrike](https://freesound.org/people/csengeri/sounds/53505/) and [thunder20010505](https://freesound.org/people/csengeri/sounds/27074/) by csengeri, [Very close lightning](https://freesound.org/people/JoniHeinonen/sounds/169155/) by JoniHeinonen and [Sharp Clap of Thunder](https://freesound.org/people/lonemonk/sounds/239489/) by lonemonk - [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/); [Thunder](https://freesound.org/people/Xythe/sounds/37299/) by Xythe, [thunder boom](https://freesound.org/people/cognito%20perceptu/sounds/347855/) by cognito perceptu, [Distant Thunder Clap, Gentle](https://freesound.org/people/mikala_oidua/sounds/347562/) by mikala_oidua and [Distant Thunder](https://freesound.org/people/sarson/sounds/195522/) by sarson - CC0 1.0 (`game/public/sounds/LICENSE.txt`).',
    '- The rain: cut from [Rain In An English Garden](https://freesound.org/people/Leafs67/sounds/379340/) by Leafs67, [Regn som droppar](https://freesound.org/people/Ryding/sounds/96728/) by Ryding and [Heavy rain](https://freesound.org/people/macdaddyno1/sounds/320063/) by macdaddyno1 - CC0 1.0 (`game/public/sounds/LICENSE.txt`).',
    '- What falls into water: small stones cut from [Water splash 2, 3, 5 and 6](https://freesound.org/people/Adam_N/sounds/164593/) by Adam_N - CC0 1.0; large ones from [splash 2](https://freesound.org/people/sforsman/sounds/384201/), [splash 3](https://freesound.org/people/sforsman/sounds/384200/) and [splash 4](https://freesound.org/people/sforsman/sounds/384199/) by sforsman (cut, faded, their level set, over a low layer from [a rock under water](https://freesound.org/people/bsumusictech/sounds/83740/) by bsumusictech, CC0 1.0), [Splash](https://freesound.org/people/Kayyy/sounds/61015/) by Kayyy and [Big Splash](https://freesound.org/people/darcydunes/sounds/273834/) by darcydunes, both cut, their level set and their tallest spikes held - [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/); a fish that rises from three splashes by [jamesabels](https://freesound.org/people/jamesabels/sounds/166969/) and a fish drawn out from two by [morganveilleux](https://freesound.org/people/morganveilleux/sounds/389987/) - CC0 1.0 (`game/public/sounds/LICENSE.txt`).',
    '- Steps: cut from [paving](https://freesound.org/people/sturmankin/sounds/273116/) and [soil](https://freesound.org/people/sturmankin/sounds/278930/) by sturmankin, [grass footsteps fast](https://freesound.org/people/DSOADigital/sounds/362249/) by DSOADigital, [Footsteps On Wood](https://freesound.org/people/JordanWoodland/sounds/407450/) by JordanWoodland, and leaves by [13F_Panska_Petruzelova_Anna](https://freesound.org/people/13F_Panska_Petruzelova_Anna/sounds/379175/), [ahill86](https://freesound.org/people/ahill86/sounds/207125/) and [markbolden](https://freesound.org/people/markbolden/sounds/421791/) - CC0 1.0.',
    '- The axe: cut, faded, its level set, from [Axe Chopping](https://freesound.org/people/yadronoff/sounds/320376/) by yadronoff and [Chopping Wood 01](https://freesound.org/people/Jagadamba/sounds/258040/) by Jagadamba - [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/); and from [woodcutter](https://freesound.org/people/vikend_ratnik/sounds/265035/) by vikend_ratnik and [Chopping wood](https://freesound.org/people/14FPanskaSilovsky_Petr/sounds/419928/) by 14FPanskaSilovsky_Petr - CC0 1.0.',
    '- A breaking branch: cut, faded, its level set, from [Tree Branch breaking_1](https://freesound.org/people/speedygonzo/sounds/257652/) by speedygonzo - [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/); and from recordings by [Bini_trns](https://freesound.org/people/Bini_trns/sounds/354099/), [SoundCollectah](https://freesound.org/people/SoundCollectah/sounds/109359/) and [Adam_N](https://freesound.org/people/Adam_N/sounds/164472/) - CC0 1.0.',
    '- A falling tree, its break: built from recordings by [Department64](https://freesound.org/people/Department64/sounds/95264/), [Bini_trns](https://freesound.org/people/Bini_trns/sounds/354104/) and [Diramus](https://freesound.org/people/Diramus/sounds/351422/) - CC0 1.0.',
    '- A falling tree, its landing: cut, mixed, its level set, from [Thud-dry](https://freesound.org/people/juskiddink/sounds/108617/) by juskiddink and [Falling logs 01](https://freesound.org/people/Jagadamba/sounds/258042/) by Jagadamba - [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/); and from the USC Sound Effect Archive ([falling trees](https://archive.org/details/Red_Library_Nature_Rain), [a falling structure](https://archive.org/details/Red_Library_Crashes), [tree crashes](https://archive.org/details/GOLD_TAPE_26_Crashes)), maker unknown - CC0 1.0.',
    '- The shovel: built from a thump on soil by [kessir](https://freesound.org/people/kessir/sounds/386007/) and steps on gravel by [monte32](https://freesound.org/people/monte32/sounds/353799/) - CC0 1.0 (`game/public/sounds/LICENSE.txt`).',
    '- The wolf: its warning cut, faded, its level set, from [Audio S3 (large dog, food guarding), PLoS ONE 5(12): e15175](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0015175) by Tamás Faragó, Péter Pongrácz, Ádám Miklósi, Ludwig Huber, Zsófia Virányi and Friederike Range - [CC BY 2.5](https://creativecommons.org/licenses/by/2.5/); its howl from [Howl_Echo](https://freesound.org/people/taure/sounds/380156/) by taure and [dog howling](https://freesound.org/people/simcotter/sounds/115357/) by simcotter, its snarl from dogs by [klangfabrik](https://freesound.org/people/klangfabrik/sounds/434049/), [vollkornbrot](https://freesound.org/people/vollkornbrot/sounds/256646/), [strongbot](https://freesound.org/people/strongbot/sounds/341090/) and [ThaisMontanariCabral](https://freesound.org/people/ThaisMontanariCabral/sounds/266394/) - CC0 1.0.',
    '- The animals, each cut, faded, its level set: crows from [Carrion Crows](https://freesound.org/people/Benboncan/sounds/96950/) by Benboncan and [crows](https://freesound.org/people/soundbytez/sounds/108766/) by soundbytez, sparrows from [sparrows.in.the.open](https://freesound.org/people/dobroide/sounds/4221/) by dobroide and [sparrows](https://freesound.org/people/ERH/sounds/30338/) by ERH, a fawn from [young roe deer](https://archive.org/details/aporee_51253_58493) by david m, a cat from [catpurr_hatzebi](https://freesound.org/people/arndklotz/sounds/42959/) by arndklotz - [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/); crows by [cfrooos](https://freesound.org/people/cfrooos/sounds/181088/), [16coreyn](https://freesound.org/people/16coreyn/sounds/389609/) and [trouxel](https://freesound.org/people/trouxel/sounds/250094/), and a hare from a rabbit by [kessir](https://freesound.org/people/kessir/sounds/386007/) - CC0 1.0 (`game/public/sounds/LICENSE.txt`).',
    '- The voices of the land: owls by [nigelcoop](https://freesound.org/people/nigelcoop/sounds/72718/), [Anthousai](https://freesound.org/people/Anthousai/sounds/398734/) and [howebzar](https://freesound.org/people/howebzar/sounds/415153/); songbirds by [urupin](https://freesound.org/people/urupin/sounds/122618/), [mariona sagarra](https://freesound.org/people/mariona%20sagarra/sounds/394780/) and [swiftoid](https://freesound.org/people/swiftoid/sounds/182501/); frogs by [kayceemixer](https://freesound.org/people/kayceemixer/sounds/251495/) and [olliehahn12](https://freesound.org/people/olliehahn12/sounds/262001/); crickets by [kvgarlic](https://freesound.org/people/kvgarlic/sounds/134772/) and [alyceobvious](https://freesound.org/people/alyceobvious/sounds/112339/) - CC0 1.0 (`game/public/sounds/LICENSE.txt`).',
    '- The birds of each area, each cut, faded, its steady background taken down, its level set: a song thrush by [Emily Roberts](https://www.inaturalist.org/observations/14859111), a skylark by [Nick Brodin](https://www.inaturalist.org/observations/161851707), a corn bunting by [Daniela Costa](https://www.inaturalist.org/observations/164422812), a sandpiper by [tomisc](https://www.inaturalist.org/observations/170627598), a coot by [Andrew Skotnicki](https://www.inaturalist.org/observations/265448360), a rock thrush by [zm77](https://www.inaturalist.org/observations/254897252), a nightingale by [Gianni Del Bufalo bygdb](https://www.inaturalist.org/observations/286251395), a woodpecker from [Bigger woodpecker chop](https://freesound.org/people/straget/sounds/423749/) by straget and a black redstart from [1165black_ redstart.wav](https://freesound.org/people/reinsamba/sounds/56302/) by reinsamba - [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); a woodpecker by [AlanCat](https://freesound.org/people/AlanCat/sounds/389304/), a wood pigeon by [squashy555](https://freesound.org/people/squashy555/sounds/319512/) and a blackbird by [tinga](https://freesound.org/people/tinga/sounds/189522/) - CC0 1.0 (`game/public/sounds/LICENSE.txt`).',
    '- The full bag: [Belt Buckle](https://freesound.org/people/IndigoRay/sounds/331719/) by IndigoRay, played slower, over [Game Carrying Equipment](https://freesound.org/people/CapsLok/sounds/181924/) by CapsLok - CC0 1.0; or over [Tools_Backpack_RattleMovement_001](https://freesound.org/people/duckduckpony/sounds/204049/) by duckduckpony - [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); cut, mixed, their level set (`game/public/sounds/LICENSE.txt`).',
    '- A fish on the line: cut, faded, its level set, from [eel fishing 1](https://freesound.org/people/mystiscool/sounds/7053/) and [eel fishing 2](https://freesound.org/people/mystiscool/sounds/7054/) by mystiscool; a swing: from [Ropeswoosh 4](https://freesound.org/people/Benboncan/sounds/78248/) and [Ropeswoosh 5](https://freesound.org/people/Benboncan/sounds/78249/) by Benboncan - [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) (`game/public/sounds/LICENSE.txt`).',
    '- The house, the work, the food and the fight: cut, faded, their level set, from CC0 1.0 recordings, each named in `game/public/sounds/LICENSE.txt`.',
    '',
  );
  return lines.join('\n');
}
