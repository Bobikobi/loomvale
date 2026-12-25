/** `pnpm verdict:backfill [--dry-run]` (public #1066, part 2): see `backfill.ts`. Idempotent: a rerun adds nothing. */
import { backfill, defaultOptions, formatReport } from './backfill';
import { loadDrafts, readLedger } from './verdict';
import { orStop } from '../record-home';

const dryRun = process.argv.includes('--dry-run');
const o = { ...orStop(() => defaultOptions()), dryRun, pruneClipNumbers: process.argv.includes('--prune-clip-numbers'), drafts: loadDrafts() };
const report = backfill(o);
console.log(formatReport(report, readLedger(o.ledger)));
process.exit(report.hub.unmapped.length > 0 || report.append.refused.length > 0 ? 1 : 0);
