import { readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { createRequire, isBuiltin } from 'node:module';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const functions = resolve(process.argv[2] ?? '.vercel/output/functions');
const jsFile = /\.[cm]?js$/;

function* directories(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const path = join(dir, entry.name);
    if (entry.name.endsWith('.func')) yield path;
    else yield* directories(path);
  }
}

function* javascript(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* javascript(path);
    else if (entry.isFile() && jsFile.test(entry.name)) yield path;
  }
}

function isBundled(dir: string, path: string): boolean {
  const target = realpathSync(path);
  const name = relative(dir, target);
  return name !== '..' && !name.startsWith(`..${sep}`) && !isAbsolute(name) && statSync(target).isFile();
}

function resolveBundledImport(dir: string, importer: string, specifier: string, require: boolean): string | undefined {
  try {
    // The Node CLI flag allows ESM resolution from the importer rather than from this script.
    const target = require
      ? createRequire(importer).resolve(specifier)
      : fileURLToPath(import.meta.resolve(specifier, pathToFileURL(importer)));
    return isBundled(dir, target) ? target : undefined;
  } catch {
    return undefined;
  }
}

function imports(file: string, source: string) {
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
  const references: { specifier: string; require: boolean }[] = [];
  function visit(node: ts.Node): void {
    let name: ts.Node | undefined;
    let require = false;
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      name = node.moduleSpecifier;
    } else if (ts.isCallExpression(node)) {
      require = ts.isIdentifier(node.expression) && node.expression.text === 'require';
      if (require || node.expression.kind === ts.SyntaxKind.ImportKeyword) name = node.arguments[0];
    }
    if (name && ts.isStringLiteralLike(name)) references.push({ specifier: name.text, require });
    ts.forEachChild(node, visit);
  }
  visit(ast);
  return references;
}

function routeSources(
  file: string,
  importedBy: Map<string, Set<string>>,
  routes: Map<string, string[]>,
): string[] {
  const sources = new Set<string>();
  const files = new Set([file]);
  for (const importer of files) {
    for (const route of routes.get(importer) ?? []) sources.add(route);
    for (const parent of importedBy.get(importer) ?? []) files.add(parent);
  }
  return [...sources].sort();
}

function checkFunction(dir: string): string[] {
  // The adapter copies its trace into the .func directory and records the handler here.
  const { handler } = JSON.parse(readFileSync(join(dir, '.vc-config.json'), 'utf8'));
  if (typeof handler !== 'string' || !isBundled(dir, resolve(dir, handler))) {
    throw new Error(`No bundled handler in ${relative(functions, dir)}`);
  }

  const importedBy = new Map<string, Set<string>>();
  const routes = new Map<string, string[]>();
  const missing = new Map<string, Set<string>>();
  for (const file of javascript(dir)) {
    const source = readFileSync(file, 'utf8');
    routes.set(file, Array.from(source.matchAll(/^\/\/#region (src\/pages\/api\/.*\.ts)$/gm), match => match[1]!));
    for (const { specifier, require } of imports(file, source)) {
      const relativeImport = specifier.startsWith('./') || specifier.startsWith('../');
      if (!relativeImport && (/^(?:[./#]|[\w+.-]+:)/.test(specifier) || isBuiltin(specifier))) continue;

      const target = relativeImport
        ? fileURLToPath(new URL(specifier, pathToFileURL(file)))
        : resolveBundledImport(dir, file, specifier, require);
      if (target) {
        const importers = importedBy.get(target) ?? new Set<string>();
        importers.add(file);
        importedBy.set(target, importers);
      } else {
        const importers = missing.get(specifier) ?? new Set<string>();
        importers.add(file);
        missing.set(specifier, importers);
      }
    }
  }

  return [...missing.keys()].sort().flatMap(specifier => [
    specifier,
    ...[...missing.get(specifier)!].sort().map(file => {
      const sourceRoutes = routeSources(file, importedBy, routes);
      const sources = sourceRoutes.length ? ` (routes: ${sourceRoutes.join(', ')})` : '';
      return `  imported by ${relative(functions, file)}${sources}`;
    }),
  ]);
}

try {
  const bundles = [...directories(realpathSync(functions))];
  if (!bundles.length) throw new Error(`No .func directories in ${functions}`);

  const missing = bundles.flatMap(checkFunction);
  if (missing.length) {
    console.error('Missing packages in the Vercel function bundle:\n' + missing.join('\n'));
    console.error('Fix: add it to vite.ssr.noExternal in web/astro.config.mjs');
    process.exitCode = 1;
  } else {
    console.log(`Checked imports in ${bundles.length} Vercel function bundle(s).`);
  }
} catch (error) {
  console.error(`Could not check the Vercel function bundle: ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
}
