import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';
import { expect, it } from 'vitest';

const root = fileURLToPath(new URL('../src/', import.meta.url));
const owners = new Set(['air.ts', 'day-air.ts']);
const comparisons = new Set([
  ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken,
]);

function weatherWord(node: ts.Node): boolean {
  return ts.isStringLiteralLike(node) && (node.text === 'rain' || node.text === 'fog');
}

it('keeps weather-word decisions inside the air model', () => {
  const found: string[] = [];
  for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !/\.tsx?$/.test(entry.name)) continue;
    const path = join(entry.parentPath, entry.name);
    const name = relative(root, path);
    if (owners.has(name)) continue;
    const source = ts.createSourceFile(name, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
    const visit = (node: ts.Node): void => {
      const compares = ts.isBinaryExpression(node) && comparisons.has(node.operatorToken.kind) && (weatherWord(node.left) || weatherWord(node.right));
      const switches = ts.isCaseClause(node) && weatherWord(node.expression);
      if (compares || switches) found.push(`${name}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`);
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  expect(found.sort()).toEqual([]);
});
