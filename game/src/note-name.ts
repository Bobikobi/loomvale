/**
 * What a prop with a note is called in its prompt, read from its picture's file name: "props/lantern_post_stone_c" -> "lantern post". A file name carries
 * what no person says of the thing: the variant's letter, and the material of a thing drawn without it too (`has`: "props/lantern_post" is a picture, so
 * the stone one is a lantern post; no "props/standing" exists, so a standing stone keeps its stone).
 */
export function noteName(ref: string, has: (ref: string) => boolean): string {
  const bare = ref.replace(/_[a-z]$/, '');
  const plain = bare.replace(/_(stone|wood|iron)$/, '');
  const named = plain !== bare && has(plain) ? plain : bare;
  return (named.split('/').pop() ?? named).replace(/_/g, ' ');
}
