import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { expect, test } from 'vitest';

// Put a voice here only when it is being kept for a named future use.
const reservedVoices: Readonly<Record<string, string>> = {};

test('each synthesized effect is called by the game or reserved for a named use', () => {
  const root = fileURLToPath(new URL('../../src/', import.meta.url));
  const voiceFile = 'audio/sfx.ts';
  // These tables supply the names to dynamic sfx calls.
  const cueFields = new Map([
    ['cues.ts', 'sfx'],
    ['ui/feedback.ts', 'sfx'],
    ['telegraph.ts', 'far'],
    ['fight-feel.ts', 'id'],
  ]);
  const voices = new Set<string>();
  const called = new Set<string>();
  const add = (node: ts.Node | undefined, names: Set<string>) => {
    if (node && ts.isStringLiteral(node)) names.add(node.text);
  };

  for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.ts')) continue;
    const file = join(entry.parentPath, entry.name);
    const name = file.slice(root.length);
    const source = ts.createSourceFile(name, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    const visit = (node: ts.Node) => {
      if (name === voiceFile) {
        if (ts.isCaseClause(node)) add(node.expression, voices);
      } else if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'sfx') {
        add(node.arguments[0], called);
      } else if (ts.isPropertyAssignment(node) && ts.isIdentifier(node.name) && node.name.text === cueFields.get(name)) {
        add(node.initializer, called);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }

  expect(voices.size).toBeGreaterThan(0);
  expect([...voices].filter((id) => !called.has(id) && !Object.hasOwn(reservedVoices, id))).toEqual([]);
  expect(Object.keys(reservedVoices).filter((id) => !voices.has(id) || called.has(id))).toEqual([]);
});
