/** Every n-th frame of a clip as RGB frames, for the annulus fit (`annulus.ts`): ffmpeg decodes, nothing is written to disk. */
import { execFileSync, spawn } from 'node:child_process';
import { METHOD, type Frame } from './annulus';

/** The size of the clip's first video stream. */
export function clipSize(clip: string): { w: number; h: number } {
  const out = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0:s=x', clip], { encoding: 'utf8' }).trim();
  const m = /^(\d+)x(\d+)$/.exec(out);
  if (m === null) throw new Error(`cannot read the size of ${clip}: ffprobe said "${out}"`);
  return { w: Number(m[1]), h: Number(m[2]) };
}

/** Frames 0, n, 2n, ... of the clip, in their own size (a 1080p clip is 6 MB a frame: pass `max` to stop early). */
export async function sampleFrames(clip: string, every: number = METHOD.every, max = Infinity): Promise<Frame[]> {
  const { w, h } = clipSize(clip);
  const size = w * h * 3;
  const args = ['-v', 'error', '-threads', '1', '-i', clip, '-vf', `select='not(mod(n\\,${every}))'`, '-fps_mode', 'passthrough', ...(Number.isFinite(max) ? ['-frames:v', String(max)] : []), '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'];
  const child = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] });
  const frames: Frame[] = [];
  let pending: Buffer = Buffer.alloc(0);
  let err = '';
  child.stderr.on('data', (d: Buffer) => (err += d.toString()));
  child.stdout.on('data', (d: Buffer) => {
    pending = pending.length === 0 ? d : Buffer.concat([pending, d]);
    while (pending.length >= size) {
      frames.push({ w, h, rgb: Buffer.from(pending.subarray(0, size)) });
      pending = pending.subarray(size);
    }
  });
  const code = await new Promise<number | null>((resolve, reject) => {
    child.on('error', reject);
    child.on('close', resolve);
  });
  if (code !== 0) throw new Error(`ffmpeg could not read ${clip}: ${err.trim().slice(0, 300)}`);
  return frames;
}
