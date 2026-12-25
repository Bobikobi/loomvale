/**
 * What a prop with a note is called in its prompt, read from its picture's file name: "props/lantern_post_stone_c" -> "lantern post". A file name carries
 * what no person says of the thing: the variant's letter, and the material after a name of two words or more ("standing stone" keeps its stone).
 */
export function noteName(ref: string): string {
  const words = (ref.split('/').pop() ?? ref).split('_');
  if (words.length > 1 && words.at(-1)!.length === 1) words.pop();
  if (words.length > 2 && ['stone', 'wood', 'iron'].includes(words.at(-1)!)) words.pop();
  return words.join(' ');
}
