/**
 * Escapes `%`, `_`, and `\` for SQL LIKE/ILIKE queries with `ESCAPE '\'`.
 */
export function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, '\\$&');
}
