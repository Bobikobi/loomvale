import { sweepBlobs } from './blob-store';

const args = process.argv.slice(2);
const dry = args[1] === '--dry';
const dir = process.env.LOOMVALE_BLOB_DIR;
if (args[0] !== '--sweep' || args.length !== (dry ? 2 : 1)) {
  console.error('usage: pnpm blobs --sweep [--dry]');
  process.exitCode = 1;
} else if (!dir) {
  console.error('LOOMVALE_BLOB_DIR must name the blob store');
  process.exitCode = 1;
} else {
  try {
    const { count, bytes } = sweepBlobs(dir, dry);
    console.log(`${count} blobs, ${bytes} bytes`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
