export function fisherYatesShuffle<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Builds a non-repeating shuffle queue cycle over `poolPaths`.
 * Every unique path appears once before repeating, and the track immediately
 * matching `avoidFirstPath` is never placed first when 2+ tracks exist.
 */
export function buildShuffleCycle(
  poolPaths: readonly string[],
  avoidFirstPath?: string | null
): string[] {
  const unique = Array.from(new Set(poolPaths.filter(Boolean)));
  if (unique.length === 0) return [];
  const filtered = avoidFirstPath && unique.length > 1
    ? unique.filter((p) => p !== avoidFirstPath)
    : unique;
  return fisherYatesShuffle(filtered);
}
