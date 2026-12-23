/** RANK-05: what a ranking may say. A figure of 0 is no result, and nobody is first when nobody is behind. */

/** On Monday morning everybody has 0: that is an empty ranking, not a tie for first place. */
export function isEmptyBoard(rows: readonly { value: number }[]): boolean {
  return !rows.some((row) => row.value > 0);
}

/** The place to print next to a row, none for someone who has not scored. */
export function shownRank(row: { rank: number; value: number }): number | null {
  return row.value > 0 ? row.rank : null;
}

/** Which parts of a crew's figures have something to say: its first week is one line, not a page of zeros. */
export function crewFigures(stats: { allNights?: number; totalNights: number; honours: readonly { badges: readonly unknown[] }[] }): { nights: boolean; honours: boolean } {
  const nights = (stats.allNights ?? stats.totalNights) > 0;
  return { nights, honours: nights || stats.honours.some((h) => h.badges.length > 0) };
}

export interface BoardRow<T> {
  row: T;
  rank: number;
  text: string;
}

const PLACES = 3;

/**
 * The first three places of a small board. Figures that read the same share a place, and a tie is
 * never cut in the middle. Empty with fewer than two people, or when nobody is ahead.
 */
export function rankedBoard<T>(rows: readonly T[], pick: (row: T) => number | null | undefined, format: (value: number) => string, ascending = false): BoardRow<T>[] {
  const scored = rows
    .map((row) => ({ row, value: pick(row) }))
    .filter((r): r is { row: T; value: number } => typeof r.value === "number" && r.value > 0)
    .sort((a, b) => (ascending ? a.value - b.value : b.value - a.value))
    .map(({ row, value }) => ({ row, text: format(value) }));
  if (new Set(scored.map((r) => r.text)).size < 2) return [];
  const ranked: BoardRow<T>[] = [];
  scored.forEach((r, index) => {
    const before = ranked[index - 1];
    ranked.push({ ...r, rank: before?.text === r.text ? before.rank : index + 1 });
  });
  return ranked.filter((r) => r.rank <= PLACES);
}
