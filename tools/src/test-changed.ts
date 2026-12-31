import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { isAbsolute, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import { JSON_PATH as ANGLES_JSON, MD_PATH as ANGLES_MD } from './angles/valley-angles.js';
import { GAPS_MD } from './art/tags-pages.js';
import { DECISIONS_DIR, DECISIONS_FILE } from './decisions/entry-cap.js';
import { JSON_PATH as INV_JSON, MD_PATH as INV_MD } from './valley-inventory.js';

export type Stage = 'build' | 'handover' | 'all';

export type TestRun = {
  id: string;
  command: string;
  args: string[];
  reason: string;
};

type ReadTestSources = () => Iterable<[string, string]>;

const ROOT_TESTS = ['kernel', 'tools', 'schema', 'mcp', 'game', 'server', 'relay'] as const;
const ROOT_SOURCE = new Set(ROOT_TESTS);
const TEST_FILE = /(?:^|\/)test\/.*\.test\.[cm]?[jt]sx?$/;
// Inputs and outputs checked by generated-docs-fresh.test.ts.
const GENERATED_DOC_PATHS = new Set([
  ANGLES_JSON, ANGLES_MD, INV_JSON, INV_MD, GAPS_MD,
]);

function* readTestSources(root = process.cwd()): Iterable<[string, string]> {
  for (const pkg of [...ROOT_TESTS, 'web']) {
    const dir = join(root, pkg, 'test');
    if (!existsSync(dir)) continue;
    for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
      const path = join(entry.parentPath, entry.name);
      const rel = relative(root, path);
      if (entry.isFile() && TEST_FILE.test(rel)) yield [rel, readFileSync(path, 'utf8')];
    }
  }
}

function docScanFolders(path: string, source: string): { folders: Set<string>; unresolved: boolean } {
  const folders = new Set<string>();
  const resolvedTokens = new Set<ts.Node>();
  const docTokens: ts.Node[] = [];
  const scanTargets: ts.Expression[] = [];
  const bindings = new Map<string, ts.Expression | undefined>();
  let unresolvedScan = false;
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest);
  const scans = new Set(['readdir', 'readdirSync', 'glob', 'globSync', 'fastGlob']);
  for (const statement of file.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier) || statement.moduleSpecifier.text !== 'fast-glob') continue;
    const binding = statement.importClause?.name ?? statement.importClause?.namedBindings;
    if (binding && (ts.isIdentifier(binding) || ts.isNamespaceImport(binding))) {
      scans.add(ts.isIdentifier(binding) ? binding.text : binding.name.text);
    }
  }

  function readFolder(value: string, tokens: readonly ts.Node[]): boolean {
    // A glob scans from the last literal directory before its first wildcard.
    const folder = value.replace(/^(?:\.\.?\/)+/, '').replace(/(?:^|\/)[^/]*[*?[{].*$/, '').replace(/\/+$/, '');
    if (!folder || isAbsolute(folder) || /\.(?:md|txt)$/i.test(folder)) return false;
    if (folder === 'docs' || folder.startsWith('docs/')) folders.add(folder);
    tokens.forEach((token) => resolvedTokens.add(token));
    return true;
  }

  function readFolders(node: ts.Node): boolean {
    if (ts.isStringLiteralLike(node)) {
      return readFolder(node.text, [node]);
    }
    if (ts.isArrayLiteralExpression(node)) return node.elements.map(readFolders).every(Boolean);
    if (ts.isCallExpression(node) && /(?:^|\.)(?:join|resolve)$/.test(node.expression.getText(file))) {
      const parts = [...node.arguments];
      if (parts[0] && !ts.isStringLiteralLike(parts[0])) parts.shift();
      if (parts.every(ts.isStringLiteralLike)) return readFolder(parts.map((part) => part.text).join('/'), parts);
    }
    return false;
  }

  function rememberBinding(name: ts.Identifier, value: ts.Expression): void {
    bindings.set(name.text, bindings.has(name.text) ? undefined : value);
  }

  function temporaryPath(node: ts.Expression, seen = new Set<string>()): boolean {
    if (ts.isIdentifier(node)) {
      const value = bindings.get(node.text);
      if (!value || seen.has(node.text)) return false;
      seen.add(node.text);
      return temporaryPath(value, seen);
    }
    if (!ts.isCallExpression(node)) return false;
    const call = node.expression.getText(file);
    if (/(?:^|\.)tmpdir$/.test(call)) return true;
    const [base, ...parts] = node.arguments;
    // A walk rooted in a test's temporary directory cannot name a repo docs folder.
    return base !== undefined && /(?:^|\.)(?:join|mkdtempSync)$/.test(call) &&
      !parts.some((part) => ts.isStringLiteralLike(part) && part.text.split('/').includes('..')) &&
      temporaryPath(base, seen);
  }

  function visit(node: ts.Node): void {
    if ((ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node)) && /docs|\.md|\.txt/i.test(node.text)) docTokens.push(node);
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) rememberBinding(node.name, node.initializer);
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isIdentifier(node.left)) rememberBinding(node.left, node.right);
    if (ts.isCallExpression(node)) {
      const callee = ts.isPropertyAccessExpression(node.expression) ? node.expression.name : node.expression;
      const [first, second] = node.arguments;
      if (ts.isIdentifier(callee) && first) {
        const receiver = ts.isPropertyAccessExpression(node.expression) ? node.expression.expression.getText(file) : '';
        if (scans.has(callee.text) || (callee.text === 'sync' && scans.has(receiver))) {
          const target = readFolders(first);
          let cwd = false;
          if (second && ts.isObjectLiteralExpression(second)) {
            for (const option of second.properties) {
              if (ts.isPropertyAssignment(option) && option.name.getText(file).replace(/['"]/g, '') === 'cwd') cwd = readFolders(option.initializer);
            }
          }
          if (!(target || cwd)) scanTargets.push(first);
        } else if (/^(?:execFile|spawn)(?:Sync)?$/.test(callee.text) && ts.isStringLiteralLike(first) && first.text === 'git' && second && ts.isArrayLiteralExpression(second)) {
          const command = second.elements.findIndex((arg) => ts.isStringLiteralLike(arg) && arg.text === 'ls-files');
          if (command !== -1) {
            const targets = second.elements.slice(command + 1).filter((arg) => !ts.isStringLiteralLike(arg) || !arg.text.startsWith('-'));
            const resolved = targets.map(readFolders).every(Boolean);
            unresolvedScan ||= targets.length === 0 || !resolved;
          }
        } else if (/^exec(?:Sync)?$/.test(callee.text) && /\bls-files\b/.test(first.getText(file))) {
          const command = ts.isStringLiteralLike(first) ? /^git\s+ls-files\s+(.+)$/.exec(first.text) : null;
          const resolved = command && [...command[1]!.matchAll(/"([^"]*)"|'([^']*)'|([^\s]+)/g)]
            .map((arg) => arg[1] ?? arg[2] ?? arg[3]!).filter((arg) => !arg.startsWith('-'))
            .map((target) => readFolder(target, [first])).some(Boolean);
          unresolvedScan ||= !resolved;
        }
      }
    }
    node.forEachChild(visit);
  }

  visit(file);
  unresolvedScan ||= scanTargets.some((target) => !temporaryPath(target));
  return { folders, unresolved: unresolvedScan && docTokens.some((token) => !resolvedTokens.has(token)) };
}

function testsReadingDocs(paths: string[], readTests: ReadTestSources): string[] {
  if (paths.length === 0) return [];
  // an entry in decisions/ is part of the log: a test that reads the log reads it too
  const named = paths.some((path) => path.startsWith(`${DECISIONS_DIR}/`)) ? [...paths, DECISIONS_FILE] : paths;
  const names = unique(named.flatMap((path) => {
    const parts = path.split('/');
    return parts.map((_, start) => parts.slice(start).join('/'));
  }));
  const quotedNames = names.flatMap((name) => ["'", '"', '`'].map((quote) => `${quote}${name}${quote}`));
  const docsPaths = paths.filter((path) => path.startsWith('docs/'));
  const matches: string[] = [];
  for (const [path, source] of readTests()) {
    if (quotedNames.some((name) => source.includes(name))) {
      matches.push(path);
    } else if (/\b(?:readdir(?:Sync)?|glob(?:Sync)?|fastGlob|fast-glob|ls-files)\b/.test(source)) {
      const { folders, unresolved } = docScanFolders(path, source);
      if (unresolved || [...folders].some((folder) => docsPaths.some((doc) => doc.startsWith(`${folder}/`)))) matches.push(path);
    }
  }
  return unique(matches);
}

/** An extension's own files and a creator's own kit folder; the core kit is not one. */
const CREATOR_CONTENT = /^content\/(?:extensions\/|kit\/(?!core\/)[^/]+\/)/;
/**
 * A test that reads the repository's own content, by the calls and paths it names. A test that only takes the whole world
 * from `tools/test/helpers/world.ts` to play the rules on it is not a content test: those are most of the suite, so with
 * them a creator would wait nearly as long as for all of it. CI runs them.
 */
const READS_CONTENT = /\brunCheck\(\s*\)|\brunRepoCheck\(|\bloadAll\(\s*\)|\breadBoard\(|\bCONTENT_DIR\b|['"`]content(?:['"`]|\/['"`$])|content\/(?:extensions|kit)\/|generated\/(?:bundle|cast-scale)/;

function contentRuns(readTests: ReadTestSources): TestRun[] {
  const reason = 'every changed file is an extension or a creator kit: the check and the tests that read the content';
  const tests = unique([...readTests()].filter(([, source]) => READS_CONTENT.test(source)).map(([path]) => path));
  const root = tests.filter((path) => !path.startsWith('web/'));
  const web = tests.filter((path) => path.startsWith('web/')).map((path) => path.slice(4));
  const runs: TestRun[] = [
    { id: 'content:check', command: 'pnpm', args: ['check'], reason },
    // some of the tests import the bundle, which a fresh clone has not built
    { id: 'content:bundle', command: 'pnpm', args: ['bundle'], reason },
  ];
  if (root.length > 0) runs.push({ id: 'root:content', command: 'pnpm', args: ['exec', 'vitest', 'run', ...root, '--maxWorkers=1'], reason });
  if (web.length > 0) runs.push({ id: 'web:content', command: 'pnpm', args: ['--filter', '@game/web', 'exec', 'vitest', 'run', ...web, '--maxWorkers=1'], reason });
  return runs;
}

function unique(paths: readonly string[]): string[] {
  return [...new Set(paths)].sort();
}

function allRuns(reason: string): TestRun[] {
  return [
    { id: 'root:all', command: 'pnpm', args: ['exec', 'vitest', 'run', '--maxWorkers=1'], reason },
    { id: 'web:all', command: 'pnpm', args: ['--filter', '@game/web', 'exec', 'vitest', 'run', '--maxWorkers=1'], reason },
  ];
}

export function routeChangedTests(changedPaths: readonly string[], stage: Stage, readTests: ReadTestSources = readTestSources): TestRun[] {
  const paths = unique(changedPaths);
  if (stage === 'all') return allRuns('stage all runs every Vitest suite');
  if (paths.length === 0) return [];
  if (paths.every((path) => CREATOR_CONTENT.test(path))) return contentRuns(readTests);

  const packages = new Set<string>();
  const relatedRoot: string[] = [];
  const relatedWeb: string[] = [];
  const directRoot: string[] = [];
  const directWeb: string[] = [];
  const unknown: string[] = [];
  const docs: string[] = [];

  for (const path of paths) {
    if (path.startsWith('docs/') || /\.(?:md|txt)$/i.test(path)) {
      docs.push(path);
      continue;
    }
    const [top] = path.split('/');
    const isTest = TEST_FILE.test(path);
    if (top === 'web') {
      packages.add('web');
      if (stage === 'build') (isTest ? directWeb : relatedWeb).push(path);
    } else if (top !== undefined && ROOT_SOURCE.has(top as (typeof ROOT_TESTS)[number])) {
      packages.add(top);
      if (stage === 'build') (isTest ? directRoot : relatedRoot).push(path);
    } else {
      unknown.push(path);
    }
  }

  if (unknown.length > 0) {
    return allRuns(`${unknown.length} changed path(s) have no known test link; widening the run`);
  }

  const docTests = testsReadingDocs(docs, readTests);
  if (paths.some((path) => GENERATED_DOC_PATHS.has(path))) docTests.push('tools/test/generated-docs-fresh.test.ts');
  const runs: TestRun[] = [];
  if (stage === 'handover') {
    const rootPackages = [...packages].filter((name) => name !== 'web').sort();
    if (rootPackages.length > 0) {
      runs.push({
        id: 'root:packages',
        command: 'pnpm',
        args: ['exec', 'vitest', 'run', ...rootPackages.map((name) => `${name}/test`), '--maxWorkers=1'],
        reason: `handover runs the full suite of touched package(s): ${rootPackages.join(', ')}`,
      });
    }
    if (packages.has('web')) {
      runs.push({
        id: 'web:package',
        command: 'pnpm',
        args: ['--filter', '@game/web', 'exec', 'vitest', 'run', '--maxWorkers=1'],
        reason: 'handover runs the full suite of touched package: web',
      });
    }
  }

  for (const path of docTests) {
    if (stage === 'handover' && packages.has(path.split('/')[0]!)) continue;
    (path.startsWith('web/') ? directWeb : directRoot).push(path);
  }

  if (directRoot.length > 0) {
    runs.push({ id: 'root:changed-tests', command: 'pnpm', args: ['exec', 'vitest', 'run', ...unique(directRoot), '--maxWorkers=1'], reason: 'root test files selected by changed paths run directly' });
  }
  if (relatedRoot.length > 0) {
    runs.push({ id: 'root:related', command: 'pnpm', args: ['exec', 'vitest', 'related', ...relatedRoot, '--run', '--maxWorkers=1'], reason: 'build runs tests related to changed root source files' });
  }
  if (directWeb.length > 0) {
    runs.push({ id: 'web:changed-tests', command: 'pnpm', args: ['--filter', '@game/web', 'exec', 'vitest', 'run', ...unique(directWeb).map((path) => path.slice(4)), '--maxWorkers=1'], reason: 'web test files selected by changed paths run directly' });
  }
  if (relatedWeb.length > 0) {
    runs.push({ id: 'web:related', command: 'pnpm', args: ['--filter', '@game/web', 'exec', 'vitest', 'related', ...relatedWeb.map((path) => path.slice(4)), '--run', '--maxWorkers=1'], reason: 'build runs tests related to changed web source files' });
  }
  return runs;
}

/** One worker is the laptop's share; a machine with nothing else to do names its own number in TEST_WORKERS (.github/workflows/remote.yml). */
export function withWorkers(runs: readonly TestRun[], workers: string | undefined): TestRun[] {
  if (!workers || !/^[1-9]\d*$/.test(workers)) return [...runs];
  return runs.map((run) => ({ ...run, args: run.args.map((arg) => (arg === '--maxWorkers=1' ? `--maxWorkers=${workers}` : arg)) }));
}

export function parseStage(argv: readonly string[]): { stage: Stage; planOnly: boolean } {
  let stage: Stage = 'build';
  let planOnly = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === '--plan') planOnly = true;
    else if (arg === '--stage' || arg.startsWith('--stage=')) {
      const value = arg === '--stage' ? argv[++i] : arg.slice('--stage='.length);
      if (value !== 'build' && value !== 'handover' && value !== 'all') throw new Error('stage must be build, handover or all');
      stage = value;
    } else throw new Error(`unknown argument: ${arg}`);
  }
  return { stage, planOnly };
}

/** The files this branch changed since it left develop (the merge base, so what landed on develop since is not counted), with the uncommitted and the new ones. */
export function changedPaths(root = process.cwd()): string[] {
  const tracked = execFileSync('git', ['diff', '--name-only', '--no-renames', '--diff-filter=ACMRD', '--merge-base', 'origin/develop', '--'], { cwd: root, encoding: 'utf8' });
  const untracked = execFileSync('git', ['ls-files', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' });
  return unique([...tracked.split('\n'), ...untracked.split('\n')].filter(Boolean));
}

function show(run: TestRun): string {
  return `${run.id}: ${run.command} ${run.args.join(' ')} — ${run.reason}`;
}

export function main(argv = process.argv.slice(2), root = process.cwd()): number {
  const { stage, planOnly } = parseStage(argv);
  const paths = changedPaths(root);
  const selected = routeChangedTests(paths, stage, () => readTestSources(root));
  // The remote runner already bundled before building the dist it will upload.
  const runs = withWorkers(process.env.TEST_BUNDLE_READY === '1'
    ? selected.filter((run) => run.id !== 'content:bundle') : selected, process.env.TEST_WORKERS);
  if (runs.length === 0) {
    const reason = paths.length === 0 ? 'no changed paths' : 'only documentation paths changed';
    const outcome = stage === 'handover' && paths.length > 0 ? 'no test names these docs' : 'No test suites selected';
    console.log(`test:changed stage=${stage}, ${reason}. ${outcome}.`);
    return 0;
  }
  console.log(`test:changed stage=${stage}, ${paths.length} changed path(s) against origin/develop`);
  for (const run of runs) console.log(show(run));
  if (planOnly) return 0;
  for (const run of runs) {
    const result = spawnSync(run.command, run.args, { cwd: root, stdio: 'inherit' });
    if (result.error) throw result.error;
    if (result.status !== 0) return result.status ?? 1;
  }
  return 0;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
