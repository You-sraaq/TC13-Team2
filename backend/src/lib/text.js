/**
 * Lower case, without accents. Keeps exactly one character per character, so a position found in
 * the result is also valid in the original text.
 */
export const normalize = (text) =>
  Array.from({ length: text.length }, (_, i) => {
    const char = text[i];
    return /\s/.test(char) ? ' ' : char.normalize('NFD')[0].toLowerCase()[0];
  }).join('');

/** The passage of `text` around the first occurrence of `query`, or null. */
export function excerpt(text, searchText, query, around = 80) {
  const at = searchText.indexOf(query);
  if (at < 0) return null;
  const start = Math.max(0, at - around);
  const end = Math.min(text.length, at + query.length + around);
  const passage = text.slice(start, end).replace(/\s+/g, ' ').trim();
  return `${start > 0 ? '…' : ''}${passage}${end < text.length ? '…' : ''}`;
}
