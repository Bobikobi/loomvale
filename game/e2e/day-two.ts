/**
 * Where the opening's player hears Maru's line of day 2, the one he opens the first talk after a dawn with, once.
 * A run that waited in town through a dawn (`dawnSeen`) heard it in one of the talks since, and by the end of the first night it is still dark: with his key in the bag
 * Maru is at home then (home-hours.ts), so nobody looks for him outside. Any other run sees its first dawn now and goes to him (`visit`).
 */
export async function dayTwoTalk(dawnSeen: boolean, earlier: readonly string[], visit: () => Promise<string[]>): Promise<readonly string[]> {
  return dawnSeen ? earlier : visit();
}

/** Whether Maru said his line of day 2 in these lines. */
export const saidDayTwo = (lines: readonly string[]): boolean => lines.some((l) => l.includes('The bell rang again in the night'));
