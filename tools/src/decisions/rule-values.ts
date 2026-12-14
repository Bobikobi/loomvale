import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { Issue } from '../load';
import table from './rule-values.json';

interface RuleValue {
  id: string;
  value: string;
  decision: string;
  /** Format slots read dotted JSON paths or numeric exported TypeScript constants. */
  source?: { file: string; format: string };
  stale: readonly string[];
}

/** Dated audit records, kept as written like DECISIONS.md: their "left after this page" lists name the values of their day. */
const RECORD_PAGES: ReadonlySet<string> = new Set(['docs/design/FOUNDATIONS_ALIGNMENT.md']);

function* rulePages(repo: string, dir: string): Generator<string> {
  if (dir === 'docs/design/frames' || !existsSync(join(repo, dir))) return;
  for (const entry of readdirSync(join(repo, dir), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const file = `${dir}/${entry.name}`;
    if (entry.isDirectory()) yield* rulePages(repo, file);
    if (entry.isFile() && entry.name.endsWith('.md')) yield file;
  }
}

function recordsOlderValue(line: string, match: RegExpMatchArray, date: string): boolean {
  const dates = line.matchAll(/\bDECISIONS(?:\.md)?(?:#|[ ,]+)(\d{4}-\d{2}-\d{2})\b/gi);
  if (![...dates].some((citation) => citation[1]! < date)) return false;
  if (/^\s*-\s+DECISIONS\b/i.test(line)) return true;
  const start = match.index!;
  const before = line.slice(0, start).split(/[.!?;)]\s+/).at(-1)!.slice(-90);
  const throughMatch = before + match[0];
  const after = line.slice(start + match[0].length);
  return /\b(?:was|until|supersedes?|superseded|superseding|the record|trial)\b/i.test(throughMatch)
    || /^[\s,]+(?:(?:was|is) superseded|was the rule|in the trial|in the record|until DECISIONS)\b/i.test(after);
}

function sourceValue(repo: string, source: NonNullable<RuleValue['source']>): string {
  const text = readFileSync(join(repo, source.file), 'utf8');
  const isJson = source.file.endsWith('.json');
  const json: unknown = isJson ? JSON.parse(text) : undefined;
  return source.format.replace(/\{([\w.]+)\}/g, (_, path: string) => {
    let value: unknown = json;
    if (isJson) {
      for (const key of path.split('.')) {
        value = value && typeof value === 'object' ? (value as Record<string, unknown>)[key] : undefined;
      }
    } else if (/^\w+$/.test(path)) {
      value = new RegExp(`^export const ${path}\\s*=\\s*(-?\\d+(?:\\.\\d+)?)\\s*;`, 'm').exec(text)?.[1];
    }
    if (typeof value !== 'number' && typeof value !== 'string') throw new Error(`missing value for ${path}`);
    return String(value);
  });
}

export function ruleValueIssues(
  repo: string,
  rules: readonly RuleValue[] = table,
  { sources = true }: { sources?: boolean } = {},
): Issue[] {
  const issues: Issue[] = [];
  const compiled = rules.map((rule) => ({
    ...rule, date: rule.decision.slice(0, 10),
    patterns: rule.stale.map((pattern) => new RegExp(pattern, 'gi')),
  }));
  for (const file of ['AGENTS.md', 'CONTRIBUTING.md', 'README.md', ...rulePages(repo, 'docs')]) {
    if (['DECISIONS.md', 'CHANGELOG.md'].includes(basename(file)) || RECORD_PAGES.has(file) || !existsSync(join(repo, file))) continue;
    let lastProse = '';
    let fence: string | undefined;
    let trialBlock = false;
    for (const [index, line] of readFileSync(join(repo, file), 'utf8').split(/\r?\n/).entries()) {
      const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
      if (marker && !fence) {
        fence = marker;
        // A dated trial can explicitly introduce a retained command example.
        trialBlock = /DECISIONS \d{4}-\d{2}-\d{2}.*\btrial commands follow\.?$/i.test(lastProse);
      } else if (fence && line.trim() === fence) {
        fence = undefined;
        trialBlock = false;
      } else if (!fence && line.trim()) {
        lastProse = line.trim();
      }
      if (trialBlock) continue;
      for (const { patterns, value, date } of compiled) {
        for (const pattern of patterns) {
          for (const match of line.matchAll(pattern)) {
            if (recordsOlderValue(line, match, date)) continue;
            issues.push({
              file, where: `rules.values:${index + 1}`, level: 'warning',
              message: `says "${match[0]}" - current: ${value} (DECISIONS ${date})`,
            });
          }
        }
      }
    }
  }
  if (sources) {
    for (const { id, value, date, source } of compiled) {
      if (!source) continue;
      let problem: string;
      try {
        const actual = sourceValue(repo, source);
        if (actual === value) continue;
        problem = `reads "${actual}"`;
      } catch (error) {
        problem = `cannot read ${id}: ${(error as Error).message}`;
      }
      issues.push({
        file: source.file, where: `rules.values:${id}`, level: 'warning',
        message: `${problem} - current: ${value} (DECISIONS ${date})`,
      });
    }
  }
  return issues;
}
