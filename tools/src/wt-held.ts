import { type Dirent, readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, delimiter, join } from 'node:path';

/**
 * A worktree a machine's job needs (16.12: two nightly jobs found their folders gone after a retire, because a retire judges a worktree by
 * its git state and its stray art only). A folder is held when a text file in a job place names it:
 * the systemd user units, the env files they read (`EnvironmentFile=`), the maintenance scripts, and `holds.txt`, a plain list
 * (folder, then the job that needs it) for a job whose own code holds the path.
 * WT_HELD_DIRS (paths joined with the platform's delimiter) moves the places, tests only.
 */
const PLACES = () => (process.env.WT_HELD_DIRS ? process.env.WT_HELD_DIRS.split(delimiter) : [join(homedir(), '.config/systemd/user'), join(homedir(), '.claude/maintenance')]);

const MAX_BYTES = 1024 * 1024;

/** `%h`, `$HOME`, `${HOME}` and a leading `~` read as the home folder, the way a unit or a script reads them. */
function expanded(text: string): string {
  const home = homedir();
  return text.replaceAll('%h', home).replaceAll('${HOME}', home).replaceAll('$HOME', home).replace(/(^|[\s=:"'])~\//g, `$1${home}/`);
}

function textFiles(dir: string, depth = 0): string[] {
  let entries: Dirent[];
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const found: string[] = [];
  for (const entry of entries) {
    if (entry.name.includes('.bak') || /\.(log|jsonl)$/.test(entry.name)) continue;
    const file = join(dir, entry.name);
    try {
      const info = statSync(file); // follows a link: a unit or a script is often one into a dotfiles repo
      if (info.isDirectory() && depth < 3) found.push(...textFiles(file, depth + 1)); // `x.service.d/` drop-ins, `x.wants/`, a subfolder of scripts
      else if (info.isFile() && info.size <= MAX_BYTES) found.push(file);
    } catch {
      // gone between the listing and the read, or a dangling link: nothing to read
    }
  }
  return found;
}

/** A file's text, or nothing when it cannot be read (a retire is never stopped by an unreadable job file). */
function readText(file: string): string {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}

/** Every file a job place or a unit's `EnvironmentFile=` line leads to, with the units that lead to it. */
function jobFiles(): Map<string, string[]> {
  const files = new Map<string, string[]>();
  for (const dir of PLACES()) for (const file of textFiles(dir)) files.set(file, []);
  for (const file of [...files.keys()]) {
    if (!/\.(service|timer|conf)$/.test(file)) continue;
    for (const line of expanded(readText(file)).split('\n')) {
      const named = /^\s*EnvironmentFile\s*=\s*-?(\S+)/.exec(line)?.[1];
      if (named && readText(named)) files.set(named, [...(files.get(named) ?? []), basename(file)]);
    }
  }
  return files;
}

/** The job files that name one of these folders (the usual path of a worktree and the real one behind its link), each as "file (the job it belongs to)". A name that only starts the same is no match. */
export function heldBy(folders: string[]): string[] {
  const named: string[] = [];
  for (const [file, units] of [...jobFiles()].sort(([a], [b]) => a.localeCompare(b))) {
    for (const line of expanded(readText(file)).split('\n')) {
      if (/^\s*[#;]/.test(line)) continue; // a commented-out line holds nothing
      let hit: string | undefined;
      let end = 0;
      for (const folder of new Set(folders)) {
        for (let at = line.indexOf(folder); at !== -1 && !hit; at = line.indexOf(folder, at + 1)) {
          if (!/[\w.-]/.test(line[at + folder.length] ?? '') && !/[\w./-]/.test(line[at - 1] ?? ' ')) {
            hit = folder;
            end = at + folder.length;
          }
        }
      }
      if (!hit) continue;
      const job = basename(file) === 'holds.txt' ? line.slice(end).trim() : units.join(' ');
      named.push(job ? `${file} (${job})` : file);
      break;
    }
  }
  return named;
}
