import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { filmOf, filmsHome, picturesOf } from '../src/film-pictures';

let root: string;
beforeEach(() => void (root = mkdtempSync(join(tmpdir(), 'film-'))));
afterEach(() => rmSync(root, { recursive: true, force: true }));

const pictures = (dir: string, n: number) => {
  mkdirSync(dir, { recursive: true });
  for (let i = 0; i < n; i++) writeFileSync(join(dir, `${String(i).padStart(4, '0')}.jpg`), 'x');
};
/** ffmpeg and ffprobe as they answer: a film is written, and it holds `count` pictures. */
const tools = (count: number, status = 0) => (command: string, args: readonly string[]) => {
  if (command === 'ffmpeg' && status === 0) writeFileSync(args.at(-1)!, 'film');
  return { status: command === 'ffmpeg' ? status : 0, stdout: command === 'ffprobe' ? `${count}\n` : '', stderr: status === 0 ? '' : 'broken' };
};

describe('a film rig cleans up after itself', () => {
  it('removes the pictures once the film holds them all', () => {
    const dir = join(root, 'a-film');
    pictures(dir, 5);
    expect(filmOf({ dir, fps: 10, out: `${dir}.mp4` }, tools(5))).toBeUndefined();
    expect(existsSync(dir)).toBe(false);
    expect(existsSync(`${dir}.mp4`)).toBe(true);
  });

  it('keeps the pictures of a film that came out short, of one that failed, and of a rig that asks for them', () => {
    const dir = join(root, 'a-film');
    pictures(dir, 5);
    expect(filmOf({ dir, fps: 10, out: `${dir}.mp4` }, tools(4))).toBe('the film holds 4 of 5 pictures');
    expect(filmOf({ dir, fps: 10, out: `${dir}.mp4` }, tools(5, 1))).toBe('broken');
    expect(filmOf({ dir, fps: 10, out: `${dir}.mp4`, keep: true }, tools(5))).toBeUndefined();
    expect(readdirSync(dir)).toHaveLength(5);
  });

  it('keeps the pictures where a tool cannot start', () => {
    const dir = join(root, 'a-film');
    pictures(dir, 5);
    for (const missing of ['ffmpeg', 'ffprobe']) {
      const some = (command: string, args: readonly string[]) => (command === missing ? { status: null, stdout: null, stderr: null, error: new Error(`spawnSync ${missing} ENOENT`) } : tools(5)(command, args));
      expect(filmOf({ dir, fps: 10, out: `${dir}.mp4` }, some)).toContain(`${missing} ENOENT`);
    }
    expect(readdirSync(dir)).toHaveLength(5);
  });

  it('leaves what is not a picture of the film where it is', () => {
    const dir = join(root, 'frames');
    pictures(dir, 3);
    writeFileSync(join(dir, 'take.json'), '{}');
    expect(filmOf({ dir, fps: 10, out: join(root, 'clip.mp4') }, tools(3))).toBeUndefined();
    expect(readdirSync(dir)).toEqual(['take.json']);
  });

  it('refuses a folder with a picture missing or with two kinds', () => {
    expect(picturesOf(['0000.jpg', '0002.jpg'])).toBe('picture 1 is missing');
    expect(picturesOf(['0000.jpg', '0001.png'])).toBe('pictures of two kinds');
    expect(picturesOf(['notes.md'])).toBe('no pictures');
    expect(picturesOf(['00001.jpg', '00000.jpg'])).toEqual({ pattern: '%05d.jpg', count: 2 });
  });

  it('puts the films of a run together when they come home, by the rate their scene names', () => {
    pictures(join(root, 'camp-film'), 4);
    pictures(join(root, 'lost-film'), 4);
    writeFileSync(join(root, 'camp.png'), 'x');
    const said = filmsHome(root, (s) => (s === 'camp' ? 10 : undefined), tools(4));
    expect(said).toEqual([`film: ${join(root, 'camp-film.mp4')}`, 'lost-film: no film was put together (its scene names no rate); its pictures are kept']);
    expect(readdirSync(root).sort()).toEqual(['camp-film.mp4', 'camp.png', 'lost-film']);
    expect(filmsHome(join(root, 'nowhere'), () => 10)).toEqual([]);
  });

  it.runIf(spawnSync('ffprobe', ['-version']).status === 0 && spawnSync('ffmpeg', ['-version']).status === 0)('the real ffmpeg: every picture is in the film', () => {
    const dir = join(root, 'real-film');
    mkdirSync(dir);
    spawnSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=65x64:rate=10:duration=1', '-start_number', '0', join(dir, '%04d.png')]);
    expect(readdirSync(dir)).toHaveLength(10);
    expect(filmOf({ dir, fps: 10, out: `${dir}.mp4` })).toBeUndefined();
    expect(readdirSync(root)).toEqual(['real-film.mp4']);
  });
});
