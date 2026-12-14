/**
 * The kernel's version moves with its shape (DECISIONS 2026-12-14). A pull request that changes the `State` type or one of
 * the types it is made of (every exported interface and type of kernel/src/state.ts), or the `Action` union (kernel/src/step.ts),
 * must move `KERNEL_VERSION` in kernel/src/state.ts, or say in its body why not, in one line:
 *   `Kernel: no bump: <why the shape change needs no new version>`
 * Grep level on purpose: the declarations are read as text, comments and spacing are ignored, and a change inside a function body
 * is not seen (a rule that changes behaviour with no new type moves the version by hand, as 0.46.0 to 0.48.0 did). #1256 changed
 * `player.layout` and added the `arrange` and `sort` actions and left the version at 0.49.0; this is the check that would have said so.
 * The decision is a pure function of the two versions of the two files and the body; tools/src/pr-rules-cli.ts feeds it.
 */
import { labelled } from './pr-rules';

/** The two kernel files the rule reads, as text. */
export interface KernelFiles {
  state: string;
  step: string;
}

/** The text with its comments taken out (strings are kept whole, so a `//` inside a string literal is not a comment). */
export function stripComments(src: string): string {
  let out = '';
  for (let i = 0; i < src.length; ) {
    const c = src[i]!;
    const two = src.slice(i, i + 2);
    if (c === "'" || c === '"' || c === '`') {
      let j = i + 1;
      while (j < src.length && src[j] !== c) j += src[j] === '\\' ? 2 : 1;
      out += src.slice(i, j + 1);
      i = j + 1;
    } else if (two === '//') {
      while (i < src.length && src[i] !== '\n') i++;
    } else if (two === '/*') {
      const end = src.indexOf('*/', i + 2);
      i = end < 0 ? src.length : end + 2;
      out += ' ';
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

/**
 * Every top-level `export interface X {...}` and `export type X = ...;` of the text, by name, comments out and spaces collapsed.
 * A declaration ends where its braces, brackets and parentheses are balanced and a closing brace or a semicolon comes.
 */
export function declarations(src: string): Map<string, string> {
  const text = stripComments(src);
  const found = new Map<string, string>();
  const head = /^export\s+(?:interface|type)\s+([A-Za-z0-9_]+)/gm;
  for (let m = head.exec(text); m; m = head.exec(text)) {
    const isInterface = /^export\s+interface/.test(m[0]);
    let depth = 0;
    let end = text.length;
    for (let i = m.index + m[0].length; i < text.length; i++) {
      const c = text[i]!;
      if (c === "'" || c === '"' || c === '`') {
        i++;
        while (i < text.length && text[i] !== c) i += text[i] === '\\' ? 2 : 1;
      } else if ('{[('.includes(c)) depth++;
      else if ('}])'.includes(c)) {
        depth--;
        if (depth === 0 && c === '}' && isInterface) {
          end = i + 1;
          break;
        }
      } else if (c === ';' && depth === 0) {
        end = i + 1;
        break;
      }
    }
    found.set(m[1]!, text.slice(m.index, end).replace(/\s+/g, ' ').trim());
  }
  return found;
}

/** The shape the rule watches: state.ts's declarations, and `Action` of step.ts. */
export function kernelShape(files: KernelFiles): Map<string, string> {
  const shape = new Map<string, string>();
  for (const [name, text] of declarations(files.state)) shape.set(`state.ts ${name}`, text);
  const action = declarations(files.step).get('Action');
  if (action !== undefined) shape.set('step.ts Action', action);
  return shape;
}

/** The names of the declarations that differ between the two (added, removed or changed). */
export function shapeChanges(base: KernelFiles, head: KernelFiles): string[] {
  const a = kernelShape(base);
  const b = kernelShape(head);
  const names = new Set([...a.keys(), ...b.keys()]);
  return [...names].filter((n) => a.get(n) !== b.get(n)).sort();
}

/** `KERNEL_VERSION` of kernel/src/state.ts. */
export function kernelVersion(state: string): string | undefined {
  return /export const KERNEL_VERSION\s*=\s*['"]([^'"]+)['"]/.exec(state)?.[1];
}

/** The escape: a body line `Kernel: no bump: <why>` with a reason of words. */
export function noBumpReason(body: string): string | undefined {
  const line = labelled(body, 'Kernel');
  const m = /^no bump:[ \t]*(.*)$/i.exec(line ?? '');
  const why = m?.[1]?.trim() ?? '';
  return /[a-z]{3}/i.test(why) && !why.startsWith('<') ? why : undefined;
}

/** The problem to fail the run with, or undefined when the version moved with the shape, or the body names why not. */
export function kernelBumpProblem(base: KernelFiles, head: KernelFiles, body: string): string | undefined {
  const changed = shapeChanges(base, head);
  if (changed.length === 0) return undefined;
  const before = kernelVersion(base.state);
  const after = kernelVersion(head.state);
  if (after !== undefined && after !== before) return undefined;
  if (noBumpReason(body) !== undefined) return undefined;
  const list = `${changed.slice(0, 4).join(', ')}${changed.length > 4 ? ', ...' : ''}`;
  return (
    `This pull request changes the kernel's shape (${list}) and leaves KERNEL_VERSION at ${after ?? 'unknown'} in kernel/src/state.ts. ` +
    `A saved state and the server read the version to adapt older saves, so a new field or a new action moves it by a minor step ` +
    `(and the pinned test, kernel/test/height-walk.test.ts, moves with it). If this change needs no new version, say why in one line of the body: ` +
    `"Kernel: no bump: <why>".`
  );
}
