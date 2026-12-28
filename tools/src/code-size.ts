// Files already this large should shrink as the work around them grows.
export const LARGE = 2_000;
// A few lines are the call into a file of its own, which is what the note asks for. On 2026-12-28, 18 of the 42
// places where an open pull request makes such a file longer were under this.
export const GROWTH_MIN = 20;
// New files should be small enough to split before they become hard to share.
export const NEW_MAX = 1_000;
export const NOTE_ENDS = '2027-01-11';

export interface CodeSizeChange {
  status: string;
  path: string;
  // Zero lines for the absent side of an addition or deletion. Undefined means unreadable.
  before: number | undefined;
  after: number | undefined;
}

export function codeSizeNotes(changes: readonly CodeSizeChange[], now: Date): string[] {
  const reminder = now.toISOString().slice(0, 10) > NOTE_ENDS
    ? " This note's trial is over: keep it, with what it caught, or take it out."
    : '';
  const notes: string[] = [];
  for (const { status, path, before, after } of changes) {
    if (before === undefined || after === undefined || status.startsWith('D')) continue;
    if (status.startsWith('A') || status.startsWith('C')) {
      if (after >= NEW_MAX) notes.push(`${path} is a new file of ${after} lines. Split it into smaller files.${reminder}`);
    } else if (before >= LARGE && after - before >= GROWTH_MIN) {
      notes.push(`${path} grew from ${before} to ${after} lines (+${after - before}). A new thing gets its own file.${reminder}`);
    }
  }
  return notes;
}
