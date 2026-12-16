import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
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

function textFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.name.includes('.bak') && !entry.name.endsWith('.log'))
    .map((entry) => join(dir, entry.name))
    .filter((file) => statSync(file).size <= MAX_BYTES);
}

/** Every file a job place or a unit's `EnvironmentFile=` line leads to, with the units that lead to it. */
function jobFiles(): Map<string, string[]> {
  const files = new Map<string, string[]>();
  for (const dir of PLACES()) for (const file of textFiles(dir)) files.set(file, []);
  for (const file of [...files.keys()]) {
    if (!/\.(service|timer)$/.test(file)) continue;
    for (const line of expanded(readFileSync(file, 'utf8')).split('\n')) {
      const named = /^\s*EnvironmentFile\s*=\s*-?(\S+)/.exec(line)?.[1];
      if (named && existsSync(named) && statSync(named).isFile() && statSync(named).size <= MAX_BYTES) files.set(named, [...(files.get(named) ?? []), basename(file)]);
    }
  }
  return files;
}

/** The job files that name one of these folders (the usual path of a worktree and the real one behind its link), each as "file (the job it belongs to)". A name that only starts the same is no match. */
export function heldBy(folders: string[]): string[] {
  const named: string[] = [];
  for (const [file, units] of [...jobFiles()].sort(([a], [b]) => a.localeCompare(b))) {
    for (const line of expanded(readFileSync(file, 'utf8')).split('\n')) {
      const hit = [...new Set(folders)].find((folder) => {
        for (let at = line.indexOf(folder); at !== -1; at = line.indexOf(folder, at + 1)) if (!/[\w.-]/.test(line[at + folder.length] ?? '')) return true;
        return false;
      });
      if (!hit) continue;
      const job = basename(file) === 'holds.txt' ? line.slice(line.indexOf(hit) + hit.length).trim() : units.join(' ');
      named.push(job ? `${file} (${job})` : file);
      break;
    }
  }
  return named;
}
