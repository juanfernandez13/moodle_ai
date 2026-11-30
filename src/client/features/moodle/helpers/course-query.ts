/** Longest query the lookup accepts (the server refuses more). */
export const COURSE_QUERY_MAX = 100;

/**
 * What to send for what was typed, or null while it is not worth a request: any number, or at least three letters.
 * Spaces are collapsed and control characters dropped, so the server never has to refuse a paste.
 */
export function searchableQuery(text: string): string | null {
  const query = text.replace(/\p{Cc}/gu, " ").replace(/\s+/g, " ").trim();
  if (!query || query.length > COURSE_QUERY_MAX) return null;
  if (/^\d+$/.test(query)) return query.length <= 10 ? query : null;
  const letters = [...query].filter((character) =>
    /[\p{L}\p{N}]/u.test(character),
  ).length;
  return letters >= 3 ? query : null;
}
