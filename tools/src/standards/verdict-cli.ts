/** `pnpm verdict add|list` (public #1066 part 1): see `verdict.ts`. */
import { orStop } from '../record-home';
import { loadDrafts, runCli } from './verdict';

const argv = process.argv.slice(2);
// the draft index is read only when a shown picture is a path, so `list` stays instant
const drafts = argv[0] === 'add' && argv.includes('--shown') ? loadDrafts() : undefined;
const { code, out } = orStop(() => runCli(argv, undefined, drafts));
console.log(out);
process.exit(code);
