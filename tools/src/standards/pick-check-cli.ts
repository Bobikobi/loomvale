/** Check a hub spec's choice labels before publishing the card. */
import { readFileSync } from 'node:fs';
import { RecordMissing } from '../record-home';
import { UnmappedPick, pickVerdict } from './backfill';

interface Item {
  id: string;
  kind?: string;
  options?: (string | { label: string })[];
}

interface Spec {
  id?: string;
  name?: string;
  cards?: Item[];
  items?: Item[];
}

function check(path: string | undefined): number {
  if (!path) throw new Error('usage: pnpm verdict:pick-check <spec.json>');
  const spec = JSON.parse(readFileSync(path, 'utf8')) as Spec;
  const id = spec.id ?? spec.name;
  const items = spec.cards ?? spec.items;
  if (!id || !Array.isArray(items)) throw new Error('expected a hub spec with an id and cards or items');

  let options = 0;
  let unmapped = false;
  for (const item of items) {
    if (item.kind !== 'choice') continue;
    if (!item.id || !Array.isArray(item.options)) {
      throw new Error(`expected a choice with an id and options in card ${id}`);
    }
    for (const option of item.options) {
      const label = typeof option === 'string' ? option : option?.label;
      if (typeof label !== 'string') throw new Error(`expected an option label in card ${id}, key ${item.id}`);
      options += 1;
      try {
        pickVerdict(label, id, item.id, false, items.map((i) => i.id));
      } catch (error) {
        if (!(error instanceof UnmappedPick)) throw error;
        console.log(`UNMAPPED ${JSON.stringify(error.pick)} (card ${error.card}, key ${error.key})`);
        unmapped = true;
      }
    }
  }
  if (unmapped) return 1;
  console.log(`pick-check: ${options} options, all mapped`);
  return 0;
}

try {
  process.exitCode = check(process.argv[2]);
} catch (error) {
  console.error(`pick-check: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = error instanceof RecordMissing ? 2 : 1; // 2: no record here, nothing is said of the labels
}
