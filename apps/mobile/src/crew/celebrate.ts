/** JOY-08: which crew moment to celebrate now. Pure, so it is tested without a phone. */

export interface CrewMoment {
  id: string;
  kind: "nights" | "anniversary" | "firstConquest";
  value: number | null;
  /** YYYY-MM-DD, the crew's night. */
  night: string;
  venueName?: string;
  userId?: string;
  name?: string;
}

/** A moment older than this is history: listed, never celebrated. */
export const CELEBRATE_WITHIN_DAYS = 14;
/** On a phone that knows nothing of this crew yet, only what just happened is news. */
const FIRST_LOOK_DAYS = 2;
const DAY_MS = 86_400_000;
/** From noon on a night's date to the next morning, when that night is over. */
const NIGHT_LEFT_MS = 18 * 3_600_000;

/**
 * The most recent moment not celebrated yet on this phone, if it happened in the last two weeks.
 * Several new at once (a phone back after a while) give one celebration, the latest; the others
 * are marked seen with it so they never pop up one after another. What the crew did before
 * `joinedAt` is not the newcomer's to celebrate.
 */
export function momentToCelebrate(moments: readonly CrewMoment[], seen: readonly string[] | undefined, now: number, joinedAt = 0): CrewMoment | null {
  const done = new Set(seen);
  const within = (seen ? CELEBRATE_WITHIN_DAYS : FIRST_LOOK_DAYS) * DAY_MS;
  const noonOf = (m: CrewMoment) => Date.parse(`${m.night}T12:00:00Z`);
  const fresh = moments.filter((m) => !done.has(m.id) && now - noonOf(m) <= within && noonOf(m) + NIGHT_LEFT_MS > joinedAt);
  return [...fresh].sort((a, b) => b.night.localeCompare(a.night))[0] ?? null;
}
