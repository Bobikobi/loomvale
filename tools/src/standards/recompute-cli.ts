/**
 * `pnpm standards:recompute [--tool <id>] [--check]` (public #1066, part 4): rebuild each tool's standard from the verdict ledger.
 *
 * A liked result that beats the bar becomes the default recipe, a rejection joins the must-fail set, and a verdict the scorer cannot hold prints
 * `SCORER MISS <tool> <row id>`. Exit 0: every standard is built and holds. Exit 3: a new verdict the scorer cannot hold (the standard is written all
 * the same, with the rejection in its must-fail set). Exit 2: a bad flag or a tool with no standard. `--check` writes nothing and exits 1 when a standard
 * on disk is not what the ledger gives, so CI can hold the standards to the ledger.
 */
import { STANDARD_TOOLS, recomputeTool } from './adapters';
import { writeStandard } from './standard';
import { TOOLS, readLedger, type ToolId } from './verdict';

const args = process.argv.slice(2);
const check = args.includes('--check');
const ti = args.indexOf('--tool');
const only = ti >= 0 ? args[ti + 1] : undefined;
if (only !== undefined && !STANDARD_TOOLS.includes(only as ToolId)) {
  console.log(`no standard for "${only}": ${STANDARD_TOOLS.join(', ')}${only in TOOLS ? ' (a standard for it is built when its verdicts have numbers)' : ''}`);
  process.exit(2);
}
const rows = readLedger();
let code = 0;
for (const tool of STANDARD_TOOLS.filter((t) => only === undefined || t === only)) {
  const r = recomputeTool(tool, rows);
  const s = r.standard;
  if (check) {
    if (r.changed) { console.log(`${tool}: tools/standards/${tool}.json is not what the ledger gives; run pnpm standards:recompute --tool ${tool}`); code = Math.max(code, 1); }
  } else if (r.changed) writeStandard(s);
  console.log(`${tool}: threshold ${s.threshold} (${s.threshold_rule}); liked ${s.liked.length}, must-fail ${s.must_fail.length}, unscored ${s.unscored.length}, blind spots ${s.blind_spots.length}; default recipe ${s.default_recipe_row ?? 'none'}`);
  console.log(`${tool}: ${s.finding}`);
  for (const m of r.misses) {
    console.log(`SCORER MISS ${tool} ${m.id}${m.known ? ' (known)' : ''}: ${m.why}`);
    if (!m.known && !check) code = 3;
  }
}
process.exit(code);
