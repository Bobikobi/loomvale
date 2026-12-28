/**
 * A film rig cleans up after itself. The rigs write one picture a frame and put them together with ffmpeg; the pictures of a ten second film
 * weigh about twenty times the film, and left behind they filled the machine's disk (28.12.2026: 60 GB of them). `filmOf` puts the pictures together
 * and removes them once the film holds every one. A film that did not come out whole leaves the pictures where they are, and its line says why.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, rmdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

export interface FilmAsk {
  /** The folder of pictures named by their number (`0000.jpg`), from 0 with none missing. */
  dir: string;
  fps: number;
  out: string;
  /** x264's constant quality; the rigs' own is 12. */
  crf?: number;
  /** The pictures stay (a rig that is asked for them). */
  keep?: boolean;
}

type Ended = { status: number; stdout: string; stderr: string; error?: Error } | { status: null; stdout: string | null; stderr: string | null; error?: Error };
type Tool = (command: string, args: readonly string[]) => Ended;
const tool: Tool = (command, args) => spawnSync(command, args, { encoding: 'utf8' }) as Ended;

const PICTURE = /^(\d+)\.(jpg|png)$/;

/** The folder's pictures in their order, or why they are not one film. */
export function picturesOf(names: readonly string[]): { pattern: string; count: number } | string {
  const pics = names.map((n) => PICTURE.exec(n)).filter((m) => m !== null);
  const first = pics[0];
  if (!first) return 'no pictures';
  const digits = first[1]!.length;
  if (pics.some((m) => m[1]!.length !== digits || m[2] !== first[2])) return 'pictures of two kinds';
  const numbers = new Set(pics.map((m) => Number(m[1])));
  for (let i = 0; i < pics.length; i++) if (!numbers.has(i)) return `picture ${i} is missing`;
  return { pattern: `%0${digits}d.${first[2]}`, count: pics.length };
}

/** Makes the film and removes its pictures. `undefined` when all went well, else why the pictures are kept. */
export function filmOf(ask: FilmAsk, run: Tool = tool): string | undefined {
  const pics = picturesOf(readdirSync(ask.dir));
  if (typeof pics === 'string') return pics;
  const made = run('ffmpeg', ['-loglevel', 'error', '-y', '-framerate', String(ask.fps), '-i', join(ask.dir, pics.pattern), '-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2', '-c:v', 'libx264', '-crf', String(ask.crf ?? 12), '-pix_fmt', 'yuv420p', ask.out]);
  if (made.status !== 0) return made.error?.message ?? (made.stderr?.trim() || `ffmpeg ended with ${made.status}`);
  const seen = run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-count_packets', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', ask.out]);
  // a tool that could not start has no output at all
  if (seen.status !== 0) return `the film could not be counted: ${seen.error?.message ?? (seen.stderr?.trim() || `ffprobe ended with ${seen.status}`)}`;
  const count = Number(seen.stdout.replace(/\D/g, ''));
  if (count !== pics.count) return `the film holds ${count} of ${pics.count} pictures`;
  if (ask.keep) return undefined;
  for (const n of readdirSync(ask.dir)) if (PICTURE.test(n)) rmSync(join(ask.dir, n));
  if (readdirSync(ask.dir).length === 0) rmdirSync(ask.dir);
  return undefined;
}

/**
 * The films of a run that came home from a machine with no ffmpeg: every `NAME-film` folder of `stills` becomes `NAME-film.mp4`.
 * `fpsOf` names a scene's rate; a scene it does not know keeps its pictures. One line a film.
 */
export function filmsHome(stills: string, fpsOf: (scene: string) => number | undefined, run: Tool = tool): string[] {
  if (!existsSync(stills)) return [];
  return readdirSync(stills, { withFileTypes: true })
    .filter((e) => e.isDirectory() && e.name.endsWith('-film'))
    .map((e) => {
      const fps = fpsOf(e.name.slice(0, -'-film'.length));
      const out = join(stills, `${e.name}.mp4`);
      const why = fps === undefined ? 'its scene names no rate' : filmOf({ dir: join(stills, e.name), fps, out }, run);
      return why === undefined ? `film: ${out}` : `${e.name}: no film was put together (${why}); its pictures are kept`;
    });
}
