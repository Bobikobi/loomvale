/** What a prop with a note is called in its prompt, read from its picture: "core/base-kit:props/standing_stone" -> "standing stone". */
export function noteName(ref: string): string {
  return (ref.split('/').pop() ?? ref).replace(/_/g, ' ');
}
