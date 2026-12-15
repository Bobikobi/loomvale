import { execFileSync, spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

export type Stage = 'build' | 'handover' | 'all';

export type TestRun = {
  id: string;
  command: string;
  args: string[];
  reason: string;
};

type ReadTestSources = () => Iterable<[string, string]>;

const ROOT_TESTS = ['kernel', 'tools', 'schema', 'mcp', 'game', 'server'] as const;
const ROOT_SOURCE = new Set(ROOT_TESTS);
const TEST_FILE = /(?:^|\/)test\/.*\.test\.[cm]?[jt]sx?$/;

function* readTestSources(): Iterable<[string, string]> {
  for (const pkg of [...ROOT_TESTS, 'web']) {
    for (const entry of readdirSync(`${pkg}/test`, { recursive: true, withFileTypes: true })) {
      const path = join(entry.parentPath, entry.name);
      if (entry.isFile() && TEST_FILE.test(path)) yield [path, readFileSync(path, 'utf8')];
    }
  }
}

function docScanFolders(path: string, source: string): Set<string> {
  const folders = new Set<string>();
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest);

  function addFolder(value: string): void {
    // A glob scans from the last literal directory before its first wildcard.
    const folder = value.replace(/^(?:\.\.?\/)+/, '').replace(/(?:^|\/)[^/]*[*?[{].*$/, '').replace(/\/+$/, '');
    if (folder === 'docs' || folder.startsWith('docs/')) folders.add(folder);
  }

  function readFolders(node: ts.Node): void {
    if (ts.isStringLiteralLike(node)) {
      addFolder(node.text);
    } else if (ts.isArrayLiteralExpression(node)) {
      node.elements.forEach(readFolders);
    } else if (ts.isCallExpression(node) && /(?:^|\.)(?:join|resolve)$/.test(node.expression.getText(file))) {
      const parts: string[] = [];
      for (const arg of node.arguments) {
        if (ts.isStringLiteralLike(arg)) parts.push(arg.text);
        else parts.length = 0;
      }
      addFolder(parts.join('/'));
    }
  }

  function visit(node: ts.Node): void {
    if (ts.isCallExpression(node)) {
      const callee = ts.isPropertyAccessExpression(node.expression) ? node.expression.name : node.expression;
      const [first, second] = node.arguments;
      if (ts.isIdentifier(callee) && first) {
        if (callee.text === 'readdirSync' || callee.text === 'globSync') {
          readFolders(first);
          if (callee.text === 'globSync' && second && ts.isObjectLiteralExpression(second)) {
            for (const option of second.properties) {
              if (ts.isPropertyAssignment(option) && option.name.getText(file).replace(/['"]/g, '') === 'cwd') readFolders(option.initializer);
            }
          }
        } else if (/^(?:execFile|spawn)(?:Sync)?$/.test(callee.text) && ts.isStringLiteralLike(first) && first.text === 'git' && second && ts.isArrayLiteralExpression(second)) {
          const [command, ...args] = second.elements;
          if (command && ts.isStringLiteralLike(command) && command.text === 'ls-files') args.forEach(readFolders);
        } else if (/^exec(?:Sync)?$/.test(callee.text) && ts.isStringLiteralLike(first)) {
          const command = /^git\s+ls-files\s+(.+)$/.exec(first.text);
          if (command) {
            for (const arg of command[1]!.matchAll(/"([^"]*)"|'([^']*)'|([^\s]+)/g)) {
              addFolder(arg[1] ?? arg[2] ?? arg[3]!);
            }
          }
        }
      }
    }
    node.forEachChild(visit);
  }

  visit(file);
  return folders;
}

function testsReadingDocs(paths: string[], readTests: ReadTestSources): string[] {
  if (paths.length === 0) return [];
  const names = unique(paths.flatMap((path) => [path, basename(path)]));
  const quotedNames = names.flatMap((name) => ["'", '"', '`'].map((quote) => `${quote}${name}${quote}`));
  const docsPaths = paths.filter((path) => path.startsWith('docs/'));
  const matches: string[] = [];
  for (const [path, source] of readTests()) {
    if (quotedNames.some((name) => source.includes(name))) {
      matches.push(path);
    } else if (docsPaths.length > 0 && /\breaddirSync\b|\bglobSync\b|\bls-files\b/.test(source)) {
      const folders = [...docScanFolders(path, source)];
      if (folders.some((folder) => docsPaths.some((doc) => doc.startsWith(`${folder}/`)))) matches.push(path);
    }
  }
  return unique(matches);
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

export function changedPaths(root = process.cwd()): string[] {
  const tracked = execFileSync('git', ['diff', '--name-only', '--diff-filter=ACMRD', 'origin/develop', '--'], { cwd: root, encoding: 'utf8' });
  const untracked = execFileSync('git', ['ls-files', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' });
  return unique([...tracked.split('\n'), ...untracked.split('\n')].filter(Boolean));
}

function show(run: TestRun): string {
  return `${run.id}: ${run.command} ${run.args.join(' ')} — ${run.reason}`;
}

export function main(argv = process.argv.slice(2)): number {
  const { stage, planOnly } = parseStage(argv);
  const paths = changedPaths();
  const runs = routeChangedTests(paths, stage);
  if (runs.length === 0) {
    const reason = paths.length === 0 ? 'no changed paths' : 'only documentation paths changed';
    console.log(`test:changed stage=${stage}, ${reason}. No test suites selected.`);
    return 0;
  }
  console.log(`test:changed stage=${stage}, ${paths.length} changed path(s) against origin/develop`);
  for (const run of runs) console.log(show(run));
  if (planOnly) return 0;
  for (const run of runs) {
    const result = spawnSync(run.command, run.args, { stdio: 'inherit' });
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
