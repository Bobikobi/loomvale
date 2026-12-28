/**
 * `pnpm standards:recompute [--tool <id>] [--check]` (public #1066, part 4).
 *
 * `--check` is what `pnpm verify` runs, and it needs nothing but this repo: every example of each public standard (`tools/standards/<tool>.json`) is
 * scored again and held to its side of the threshold (`public-numbers.ts`). Exit 1 when one is not.
 *
 * Without `--check` each whole standard is rebuilt from the verdict ledger, in the private production record, and its numbers are written here. A liked
 * result that beats the bar becomes the default recipe, a rejection joins the must-fail set, and a verdict the scorer cannot hold prints
 * `SCORER MISS <tool> <row id>`. Exit 0: every standard is built and holds. Exit 3: a new verdict the scorer cannot hold (the standard is written all
 * the same, with the rejection in its must-fail set). Exit 2: a bad flag, a tool with no standard, or no record on this machine.
 */
import { RecordMissing, orStop } from '../record-home';
import { STANDARD_TOOLS, loadClipCtx, loadGradeCtx, recomputeTool } from './adapters';
import { publicNumbers, publicProblems, readPublic, writePublic, type PublicStandard } from './public-numbers';
import { writeStandard } from './standard';
import { TOOLS, readLedger, type ToolId } from './verdict';

const args = process.argv.slice(2);
const ti = args.indexOf('--tool');
const only = ti >= 0 ? args[ti + 1] : undefined;
if (only !== undefined && !STANDARD_TOOLS.includes(only as ToolId)) {
  console.log(`no standard for "${only}": ${STANDARD_TOOLS.join(', ')}${only in TOOLS ? ' (a standard for it is built when its verdicts have numbers)' : ''}`);
  process.exit(2);
}
const tools = STANDARD_TOOLS.filter((t) => only === undefined || t === only);

function check(): number {
  let code = 0;
  for (const tool of tools) {
    const s = readPublic(tool);
    const problems = s === null ? ['is missing'] : publicProblems(tool, s);
    for (const p of problems) console.log(`${tool}: tools/standards/${tool}.json ${p}`);
    if (problems.length > 0) { code = 1; continue; }
    const { threshold, liked, must_fail, blind_spots } = s as PublicStandard;
    console.log(`${tool}: threshold ${threshold}; ${liked.length} liked, ${must_fail.length} must-fail and ${blind_spots.length} blind spots score as written`);
  }
  return code;
}

function rebuild(): number {
  let code = 0;
  const rows = readLedger();
  if (rows.length === 0) throw new RecordMissing('the verdict ledger, with a row in it,'); // never write empty standards over good ones
  // one folder for both (a test's own): the whole standard stays the one that is read back
  const apart = process.env['VERDICT_STANDARDS_DIR'] === undefined;
  for (const tool of tools) {
    const r = recomputeTool(tool, rows);
    const s = r.standard;
    if (r.changed) writeStandard(s);
    const wrote = apart && writePublic(publicNumbers(s, { rows, grade: loadGradeCtx(), clips: loadClipCtx().table }));
    console.log(`${tool}: threshold ${s.threshold} (${s.threshold_rule}); liked ${s.liked.length}, must-fail ${s.must_fail.length}, unscored ${s.unscored.length}, blind spots ${s.blind_spots.length}; default recipe ${s.default_recipe_row ?? 'none'}`);
    console.log(`${tool}: ${s.finding}`);
    if (wrote) console.log(`${tool}: the public numbers changed, commit tools/standards/${tool}.json`);
    for (const m of r.misses) {
      console.log(`SCORER MISS ${tool} ${m.id}${m.known ? ' (known)' : ''}: ${m.why}`);
      if (!m.known) code = 3;
    }
  }
  return code;
}

process.exitCode = args.includes('--check') ? check() : orStop(rebuild);
